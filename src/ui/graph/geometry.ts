import type { Point } from "../../layout/types.ts";

/** 꺾이는 곳을 둥글린 SVG 경로 */
export function roundedPath(points: Point[], radius = 7): string {
  const [first, ...rest] = points;
  if (!first) return "";
  let path = `M${first.x} ${first.y}`;
  rest.forEach((point, i) => {
    const next = rest[i + 1];
    const previous = points[i]!;
    if (!next) {
      path += `L${point.x} ${point.y}`;
      return;
    }
    const start = towards(point, previous, radius);
    const end = towards(point, next, radius);
    path += `L${start.x} ${start.y}Q${point.x} ${point.y} ${end.x} ${end.y}`;
  });
  return path;
}

function towards(from: Point, to: Point, distance: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return from;
  const ratio = Math.min(distance, length / 2) / length;
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
}

/** 글자 폭을 재어 두 줄로 나누고, 넘치면 줄임표를 붙인다. */
export function wrapText(text: string, width: number, maxLines: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let rest = text.trim();
  while (rest && lines.length < maxLines) {
    if (measure(rest) <= width) {
      lines.push(rest);
      return lines;
    }
    const isLast = lines.length === maxLines - 1;
    let low = 1;
    let high = rest.length;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (measure(rest.slice(0, middle) + (isLast ? "…" : "")) <= width) low = middle;
      else high = middle - 1;
    }
    if (isLast) {
      lines.push(`${rest.slice(0, low).trimEnd()}…`);
      return lines;
    }
    const space = rest.lastIndexOf(" ", low);
    const cut = space > low * 0.4 ? space : low;
    lines.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  return lines;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

export function boundsOf(points: Point[]): Rect {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
