import type { Line } from "./readingOrder.ts";

export interface SplitResult {
  method: "number" | "label" | "indent" | "gap" | "none";
  /** 항목마다 그 항목을 이루는 줄 */
  entries: Line[][];
}

const LABEL = /^\[[\p{L}+&*'’\- ]{1,14}\d{2,4}[a-z]?\]/u;

/** 번호, 약칭, 들여쓰기, 줄 간격 순으로 시도해 참고문헌을 한 항목씩 나눈다. */
export function splitReferences(lines: Line[]): SplitResult {
  const attempts: [SplitResult["method"], () => Set<number>][] = [
    ["number", () => numberedStarts(lines, /^\[(\d{1,3})\]/)],
    ["number", () => numberedStarts(lines, /^\(?(\d{1,3})[.)]\s/)],
    ["label", () => new Set(lines.flatMap((line, i) => (LABEL.test(line.text) ? [i] : [])))],
    ["indent", () => indentStarts(lines)],
    ["gap", () => gapStarts(lines)],
  ];
  for (const [method, find] of attempts) {
    const starts = find();
    if (starts.size >= 3) return { method, entries: group(lines, starts) };
  }
  // 항목이 한두 개뿐이면 우연히 맞았을 수 있으므로, 첫 줄이 1번일 때만 인정한다.
  for (const [method, find] of attempts.slice(0, 2)) {
    const starts = find();
    if (starts.has(0)) return { method, entries: group(lines, starts) };
  }
  return { method: "none", entries: [] };
}

function group(lines: Line[], starts: Set<number>): Line[][] {
  const entries: Line[][] = [];
  lines.forEach((line, i) => {
    if (starts.has(i)) entries.push([line]);
    else entries.at(-1)?.push(line);
  });
  return entries;
}

/** 1부터 차례로 커지는 번호만 시작으로 인정해, 본문 속 숫자와 구분한다. 한두 개 놓친 번호는 건너뛴다. */
function numberedStarts(lines: Line[], pattern: RegExp): Set<number> {
  const starts = new Set<number>();
  let expected = 1;
  lines.forEach((line, i) => {
    const n = Number(pattern.exec(line.text)?.[1] ?? NaN);
    if (n === expected || (expected > 1 && n > expected && n <= expected + 2)) {
      starts.add(i);
      expected = n + 1;
    }
  });
  return starts;
}

/** 첫 줄만 왼쪽으로 나온 내어쓰기를 이용한다. 단마다 왼쪽 끝을 따로 구한다. */
function indentStarts(lines: Line[]): Set<number> {
  const columnOf = (line: Line) => `${line.page}:${line.x > line.pageWidth * 0.48 ? 1 : 0}`;
  const leftEdge = new Map<string, number>();
  for (const line of lines) {
    const column = columnOf(line);
    leftEdge.set(column, Math.min(leftEdge.get(column) ?? Infinity, line.x));
  }
  const starts = new Set<number>();
  let indented = 0;
  lines.forEach((line, i) => {
    const offset = line.x - leftEdge.get(columnOf(line))!;
    if (offset < 3) starts.add(i);
    else if (offset < 40) indented++;
  });
  return indented >= lines.length * 0.2 ? starts : new Set();
}

/** 항목 사이가 줄 사이보다 넓은 경우에 쓴다. */
function gapStarts(lines: Line[]): Set<number> {
  const gaps = lines.map((line, i) => {
    const previous = lines[i - 1];
    return previous && previous.page === line.page && previous.y > line.y ? previous.y - line.y : null;
  });
  const known = gaps.filter((gap) => gap !== null).sort((a, b) => a - b);
  const usual = known[Math.floor(known.length * 0.3)] ?? 0;
  const starts = new Set<number>([0]);
  gaps.forEach((gap, i) => {
    if (gap !== null && gap > usual * 1.25) starts.add(i);
  });
  return starts.size <= lines.length * 0.8 ? starts : new Set();
}
