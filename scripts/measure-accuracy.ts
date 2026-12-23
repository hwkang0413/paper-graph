/**
 * samples 폴더의 PDF로 단계별 분석 정확도를 측정한다.
 *   npm run measure                  규칙 기반과 기본 LLM
 *   npm run measure -- --rules-only  LLM 없이
 *   npm run measure -- --model=이름   다른 모델
 */
import fs from "node:fs";
import path from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { normalizeText } from "../src/domain/normalize.ts";
import type { ParsedFields } from "../src/domain/types.ts";
import { extractPaper, type ExtractedPaper } from "../src/extraction/extractPaper.ts";
import { readPdfPages } from "../src/extraction/pdfText.ts";
import type { Interpreter } from "../src/interpretation/interpreter.ts";
import { DEFAULT_MODEL, OllamaInterpreter } from "../src/interpretation/ollama.ts";
import { rulesInterpreter } from "../src/interpretation/rules.ts";
import { findUnsupported } from "../src/interpretation/verify.ts";

interface PaperTruth {
  prefix: string;
  referenceCount: number;
  title: string;
  year: number;
  firstAuthor: string;
  lastAuthor: string;
  authorCount: number;
}
interface ReferenceTruth {
  id: string;
  rawText: string;
  title: string | null;
  firstAuthor: string;
  year: number;
  authorCount: number;
}

const root = path.resolve(import.meta.dirname, "..");
const truth = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/accuracy-truth.json"), "utf8")) as {
  papers: PaperTruth[];
  references: ReferenceTruth[];
};
const args = process.argv.slice(2);
const model = args.find((arg) => arg.startsWith("--model="))?.slice(8) ?? DEFAULT_MODEL;

const same = (a: string | null | undefined, b: string | null) => normalizeText(a ?? "") === normalizeText(b ?? "");
const has = (name: string | undefined, surname: string) => normalizeText(name ?? "").includes(normalizeText(surname));

const papers: { truth: PaperTruth; paper: ExtractedPaper }[] = [];
console.log("\n[1] 글자 추출과 참고문헌 분리");
for (const file of fs.readdirSync(path.join(root, "samples")).filter((name) => name.endsWith(".pdf"))) {
  const expected = truth.papers.find((paper) => file.startsWith(paper.prefix));
  if (!expected) continue;
  const started = performance.now();
  const paper = extractPaper(await readPdfPages(pdfjs, new Uint8Array(fs.readFileSync(path.join(root, "samples", file))), `${root}/node_modules/pdfjs-dist/cmaps/`));
  papers.push({ truth: expected, paper });
  const checks = [
    same(paper.header.title, expected.title) ? "제목 O" : `제목 X (${paper.header.title})`,
    paper.header.year === expected.year ? "연도 O" : `연도 X (${paper.header.year})`,
    `참고문헌 ${paper.references.length}/${expected.referenceCount}`,
  ];
  console.log(`  ${file}: ${checks.join(", ")}, ${Math.round(performance.now() - started)}ms`);
}

async function measure(name: string, interpreter: Interpreter) {
  console.log(`\n[2] 해석: ${name}`);
  const score = { title: 0, firstAuthor: 0, year: 0, authorCount: 0 };
  let wrong = 0;
  let caught = 0;
  let falseAlarms = 0;
  let started = performance.now();
  for (const reference of truth.references) {
    let fields: ParsedFields = { title: null, authors: [], year: null };
    let failed = false;
    try {
      fields = await interpreter.parseReference(reference.rawText);
    } catch (error) {
      failed = true;
      console.log(`  ${reference.id} 실패: ${String(error).slice(0, 150)}`);
    }
    const result = {
      title: same(fields.title, reference.title),
      firstAuthor: has(fields.authors[0], reference.firstAuthor),
      year: fields.year === reference.year,
      authorCount: fields.authors.length === reference.authorCount,
    };
    for (const key of Object.keys(score) as (keyof typeof score)[]) score[key] += Number(result[key]);
    const flagged = failed || findUnsupported(fields, reference.rawText).length > 0;
    if (Object.values(result).includes(false)) {
      wrong++;
      if (flagged) caught++;
      const missed = Object.entries(result).filter(([, ok]) => !ok).map(([key]) => key);
      console.log(`  ${reference.id} 틀림(${missed.join(", ")})${flagged ? " [검증에서 걸림]" : ""}: ${JSON.stringify(fields)}`);
    } else if (flagged) falseAlarms++;
  }
  const total = truth.references.length;
  const seconds = (performance.now() - started) / 1000;
  console.log(`  제목 ${score.title}/${total}, 제1저자 ${score.firstAuthor}/${total}, 연도 ${score.year}/${total}, 저자 수 ${score.authorCount}/${total}`);
  console.log(`  틀린 항목 ${wrong}개 중 원문 대조로 걸러진 것 ${caught}개, 잘못된 경고 ${falseAlarms}개, 개당 ${(seconds / total).toFixed(2)}초`);

  started = performance.now();
  let correct = 0;
  for (const { truth: expected, paper } of papers) {
    const authors = await interpreter.parseAuthors(expected.title, paper.header.headerText).catch(() => []);
    const ok = has(authors[0], expected.firstAuthor) && has(authors.at(-1), expected.lastAuthor) && authors.length === expected.authorCount;
    if (ok) correct++;
    else console.log(`  논문 ${expected.prefix} 저자 틀림 (${authors.length}/${expected.authorCount}명): ${authors.join(" | ").slice(0, 200)}`);
  }
  console.log(`  논문 저자 ${correct}/${papers.length}편, 편당 ${((performance.now() - started) / 1000 / papers.length).toFixed(2)}초`);
}

await measure("규칙 기반", rulesInterpreter);
if (!args.includes("--rules-only")) await measure(model, new OllamaInterpreter({ model }));
