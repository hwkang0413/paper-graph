import type { Paper } from "../domain/types.ts";
import { extractPaper } from "../extraction/extractPaper.ts";
import type { PageText } from "../extraction/pdfText.ts";
import type { CombinedInterpreter } from "../interpretation/interpretPaper.ts";
import type { NewPaper, NewReference, Repository } from "../storage/repository.ts";

/** merge: 기존 논문에 합치기, separate: 별도 논문으로 등록, skip: 넣지 않기 */
export type DuplicateChoice = "merge" | "separate" | "skip";

export interface ImportDeps {
  readPages(data: Uint8Array, signal?: AbortSignal): Promise<PageText[]>;
  /** 파일마다 새로 만들어, 그 사이 바뀐 설정을 반영한다. */
  createInterpreter(): CombinedInterpreter;
  repository: Repository;
  onDuplicate(existing: Paper, incoming: NewPaper, signal?: AbortSignal): Promise<DuplicateChoice>;
}

export interface ImportResult {
  paperId: string | null;
  /** 사용자가 확인해야 할 내용. 비어 있으면 문제없이 끝난 것이다. */
  warnings: string[];
}

/** PDF 하나를 분석해 저장한다. 저장은 마지막에 한 번만 하므로 중간에 멈추면 아무것도 남지 않는다. */
export async function importPdf(
  fileName: string,
  data: Uint8Array,
  deps: ImportDeps,
  signal?: AbortSignal,
  onProgress: (ratio: number) => void = () => {},
): Promise<ImportResult> {
  const { header, references: rawReferences } = extractPaper(await deps.readPages(data, signal));
  onProgress(0.2);
  const interpreter = deps.createInterpreter();

  const warnings: string[] = [];
  const title = header.title ?? fileName.replace(/\.pdf$/i, "");
  if (!header.title) warnings.push("제목을 찾지 못해 파일 이름을 넣었습니다.");
  const { authors, parsedBy } = await interpreter.parseAuthors(title, header.headerText, signal);
  if (authors.length === 0) warnings.push("저자를 찾지 못했습니다.");
  else if (parsedBy === "rules") warnings.push("로컬 LLM 없이 규칙 기반으로 분석했습니다. 저자가 정확한지 확인해 주세요.");
  if (header.year === null) warnings.push("발행 연도를 찾지 못했습니다.");
  onProgress(0.3);

  const references: NewReference[] = [];
  for (const raw of rawReferences) {
    signal?.throwIfAborted();
    references.push({ ...raw, ...(await interpreter.parseReference(raw.rawText, signal)) });
    onProgress(0.3 + 0.6 * (references.length / rawReferences.length));
  }
  if (references.length === 0) warnings.push("참고문헌을 찾지 못했습니다.");

  const paper: NewPaper = {
    title,
    authors,
    year: header.year,
    doi: header.doi,
    arxivId: header.arxivId,
    abstract: header.abstract,
    needsReview: warnings.length > 0,
  };

  const existing = await deps.repository.findDuplicate({ title, authors, year: header.year, doi: header.doi, arxivId: header.arxivId });
  const choice = existing ? await deps.onDuplicate(existing, paper, signal) : "separate";
  signal?.throwIfAborted();

  let paperId: string | null = null;
  if (existing && choice === "merge") {
    await deps.repository.mergePaper(existing.id, paper, references);
    paperId = existing.id;
  } else if (choice === "separate") {
    paperId = await deps.repository.addPaper(paper, references);
  }
  onProgress(1);
  return { paperId, warnings: paperId ? warnings : [] };
}
