import type { LayoutEdge } from "./types.ts";

interface Segment {
  edge: number;
  /** 고정된 좌표(가로 선이면 y, 세로 선이면 x) */
  at: number;
  from: number;
  to: number;
}

const MARGIN = 0.01;

/** 서로 교차하는 선의 목록. 모든 선은 가로와 세로 선분으로만 이루어져 있다. */
export function findCrossings(edges: Pick<LayoutEdge, "points">[]): Set<number>[] {
  const horizontal: Segment[] = [];
  const vertical: Segment[] = [];
  edges.forEach(({ points }, edge) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      if (Math.abs(a.y - b.y) < MARGIN) horizontal.push({ edge, at: a.y, from: Math.min(a.x, b.x), to: Math.max(a.x, b.x) });
      else vertical.push({ edge, at: a.x, from: Math.min(a.y, b.y), to: Math.max(a.y, b.y) });
    }
  });
  vertical.sort((a, b) => a.at - b.at);

  const crossings = edges.map(() => new Set<number>());
  for (const h of horizontal) {
    for (let i = firstAfter(vertical, h.from + MARGIN); i < vertical.length && vertical[i]!.at < h.to - MARGIN; i++) {
      const v = vertical[i]!;
      if (v.edge === h.edge || h.at <= v.from + MARGIN || h.at >= v.to - MARGIN) continue;
      crossings[h.edge]!.add(v.edge);
      crossings[v.edge]!.add(h.edge);
    }
  }
  return crossings;
}

function firstAfter(sorted: Segment[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]!.at <= value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** 교차가 가장 많은 선부터 숨겨 교차를 없앤 뒤, 다시 보여도 교차하지 않는 선은 되살린다. */
export function chooseHiddenEdges(crossings: Set<number>[]): number[] {
  const remaining = crossings.map((others) => new Set(others));
  const hidden = new Set<number>();
  for (;;) {
    let worst = -1;
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i]!.size > (worst < 0 ? 0 : remaining[worst]!.size)) worst = i;
    }
    if (worst < 0) break;
    for (const other of remaining[worst]!) remaining[other]!.delete(worst);
    remaining[worst]!.clear();
    hidden.add(worst);
  }
  for (const edge of [...hidden].reverse()) {
    if ([...crossings[edge]!].every((other) => hidden.has(other))) hidden.delete(edge);
  }
  return [...hidden];
}
