import type { Line } from "./readingOrder.ts";
import { splitReferences, type SplitResult } from "./splitReferences.ts";

const HEADING =
  /^(?:(?:\d+|[A-Z]|[IVX]+)[.)]?\s+)?(?:references(?: and notes)?|bibliography|literature cited|works cited|참\s*고\s*문\s*헌|인\s*용\s*문\s*헌)\s*:?$/i;

/**
 * 참고문헌 영역을 찾아 항목별로 나눈다.
 * 한 PDF에 다른 글이 섞여 있을 수 있으므로 논문 제목보다 앞에 있는 제목 줄은 무시하고,
 * 후보가 여럿이면 항목이 가장 많은 영역을 쓴다.
 */
export function extractReferences(lines: Line[], titleIndex = 0): SplitResult {
  let best: SplitResult = { method: "none", entries: [] };
  for (let i = Math.max(0, titleIndex); i < lines.length; i++) {
    if (!HEADING.test(lines[i]!.text)) continue;
    const result = splitReferences(sectionBody(lines, i + 1));
    if (result.entries.length > best.entries.length) best = result;
  }
  return best;
}

/** 본문보다 큰 글자의 제목이 나오면 참고문헌이 끝난 것으로 본다. */
function sectionBody(lines: Line[], start: number): Line[] {
  const size = median(lines.slice(start, start + 12).map((line) => line.height));
  const body: Line[] = [];
  for (const line of lines.slice(start)) {
    const isHeading = line.height > size * 1.08 && (line.text.match(/\p{L}/gu)?.length ?? 0) >= 3;
    if (isHeading || HEADING.test(line.text)) break;
    body.push(line);
  }
  return body;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}
