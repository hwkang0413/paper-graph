/**
 * samples 폴더의 PDF를 실제 가져오기 과정으로 넣고, 만들어진 인용 관계를 정답과 비교한다.
 *   npm run check-links                로컬 LLM 사용
 *   npm run check-links -- --rules-only
 */
import "fake-indexeddb/auto";
import fs from "node:fs";
import path from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readPdfPages, type PageText } from "../src/extraction/pdfText.ts";
import { ImportQueue } from "../src/importing/queue.ts";
import { CombinedInterpreter } from "../src/interpretation/interpretPaper.ts";
import { OllamaInterpreter } from "../src/interpretation/ollama.ts";
import { PaperGraphDb } from "../src/storage/db.ts";
import { Repository } from "../src/storage/repository.ts";

const root = path.resolve(import.meta.dirname, "..");
const { citations: expected } = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/accuracy-truth.json"), "utf8")) as { citations: string[] };
const names = fs.readdirSync(path.join(root, "samples")).filter((name) => /^\d\d_.*\.pdf$/.test(name));
const pages = new Map<string, Promise<PageText[]>>();
const cMapUrl = `${root}/node_modules/pdfjs-dist/cmaps/`;
const useLlm = !process.argv.includes("--rules-only");

async function run(label: string, order: string[]) {
  const started = performance.now();
  const repository = new Repository(new PaperGraphDb(label));
  const interpreter = new CombinedInterpreter(useLlm ? new OllamaInterpreter() : null);
  const queue = new ImportQueue({
    readPages: (data) => {
      const name = new TextDecoder().decode(data);
      if (!pages.has(name)) pages.set(name, readPdfPages(pdfjs, new Uint8Array(fs.readFileSync(path.join(root, "samples", name))), cMapUrl));
      return pages.get(name)!;
    },
    createInterpreter: () => interpreter,
    repository,
    onDuplicate: async () => "merge",
  });
  await queue.add(order.map((name) => ({ name, arrayBuffer: async () => new TextEncoder().encode(name).buffer as ArrayBuffer })));

  const prefix = new Map(queue.getSnapshot().map((item) => [item.paperId, item.fileName.slice(0, 2)]));
  const actual = (await repository.citations()).map((c) => `${prefix.get(c.citingId)}>${prefix.get(c.citedId)}`).sort();
  const { references } = await repository.load();
  console.log(`\n${label}: ${((performance.now() - started) / 1000).toFixed(1)}초`);
  console.log(`  맞은 관계 ${actual.filter((c) => expected.includes(c)).length}/${expected.length}, 잘못 만든 관계 [${actual.filter((c) => !expected.includes(c))}], 놓친 관계 [${expected.filter((c) => !actual.includes(c))}]`);
  for (const reference of references.filter((r) => r.status === "review")) {
    console.log(`  확인 필요 ${prefix.get(reference.paperId)} → ${reference.candidateIds.map((id) => prefix.get(id))}: ${reference.rawText.slice(0, 140)}`);
  }
  console.log(`  LLM으로 해석한 참고문헌 ${references.filter((r) => r.parsedBy === "llm").length}/${references.length}개${interpreter.llmFailure ? `, LLM 오류: ${interpreter.llmFailure}` : ""}`);
  for (const item of queue.getSnapshot()) if (item.messages.length > 0) console.log(`  ${item.fileName} ${item.state}: ${item.messages.join(" ")}`);
}

await run("오래된 순", names);
await run("최신 순", [...names].reverse());
