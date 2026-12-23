import type { ParsedFields } from "../domain/types.ts";

export interface Interpreter {
  parseReference(rawText: string, signal?: AbortSignal): Promise<ParsedFields>;
  /** 논문 첫 쪽의 제목과 초록 사이 글에서 저자를 찾는다. */
  parseAuthors(title: string, headerText: string, signal?: AbortSignal): Promise<string[]>;
}
