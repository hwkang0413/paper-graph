import { normalizeText } from "../domain/normalize.ts";
import type { ParsedFields } from "../domain/types.ts";

/** 해석 결과가 모두 원문에 있는 글자인지 확인하고, 문제가 있는 항목의 이름을 돌려준다. */
export function findUnsupported(fields: ParsedFields, rawText: string): (keyof ParsedFields)[] {
  const source = normalizeText(rawText);
  const problems: (keyof ParsedFields)[] = [];
  if (fields.title !== null && !source.includes(normalizeText(fields.title))) problems.push("title");
  if (!fields.authors.every((author) => authorAppears(author, source))) problems.push("authors");
  if (fields.year !== null && !rawText.includes(String(fields.year))) problems.push("year");
  return problems;
}

/** 성과 이름의 순서는 바뀔 수 있으므로 낱말별로 확인한다. */
function authorAppears(author: string, source: string): boolean {
  const words = author.split(/[\s,.]+/).map(normalizeText).filter(Boolean);
  return words.length > 0 && words.every((word) => source.includes(word));
}
