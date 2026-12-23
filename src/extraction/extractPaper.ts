import { findArxivId, findDoi } from "./identifiers.ts";
import { collectWords, joinLines } from "./joinLines.ts";
import { readPaperHeader, type PaperHeader } from "./paperHeader.ts";
import type { PageText } from "./pdfText.ts";
import { buildLines, removeRunningText } from "./readingOrder.ts";
import { extractReferences } from "./referenceSection.ts";
import type { SplitResult } from "./splitReferences.ts";

export interface RawReference {
  rawText: string;
  doi: string | null;
  arxivId: string | null;
}

export interface ExtractedPaper {
  header: PaperHeader;
  splitMethod: SplitResult["method"];
  references: RawReference[];
}

export class ScannedPdfError extends Error {
  constructor() {
    super("글자를 읽을 수 없는 PDF입니다. 스캔한 이미지로만 된 파일은 지원하지 않습니다.");
    this.name = "ScannedPdfError";
  }
}

/** 쪽별 글자에서 논문 정보와 참고문헌 원문을 얻는다. */
export function extractPaper(pages: PageText[]): ExtractedPaper {
  const allLines = pages.flatMap(buildLines);
  const letters = allLines.reduce((sum, line) => sum + line.text.length, 0);
  if (letters < pages.length * 50) throw new ScannedPdfError();

  const lines = removeRunningText(allLines);
  const words = collectWords(lines.map((line) => line.text));
  const header = readPaperHeader(pages, allLines, lines, words);
  const { method, entries } = extractReferences(lines, header.titleIndex);

  return {
    header,
    splitMethod: method,
    references: entries.map((entry) => {
      const rawText = joinLines(entry.map((line) => line.text), words);
      return { rawText, doi: findDoi(rawText), arxivId: findArxivId(rawText) };
    }),
  };
}
