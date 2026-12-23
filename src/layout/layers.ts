import type { LayoutInput } from "./types.ts";

export interface Layers {
  /** 논문이 놓일 층. 0이 가장 최신이다. */
  layerOf: Map<string, number>;
  /** 층마다의 연도. 추정할 근거도 없으면 null */
  years: (number | null)[];
}

/** 연도순으로 층을 정한다. 같은 해의 논문끼리 인용하면 인용한 논문을 더 최신 쪽 층에 둔다. */
export function assignLayers({ papers, citations }: Pick<LayoutInput, "papers" | "citations">): Layers {
  const yearOf = estimateYears(papers, citations);
  const citedInSameYear = new Map<string, string[]>(papers.map(({ id }) => [id, []]));
  for (const { citingId, citedId } of citations) {
    if (yearOf.get(citingId) === yearOf.get(citedId)) citedInSameYear.get(citingId)!.push(citedId);
  }

  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    visiting.add(id);
    let result = 0;
    for (const cited of citedInSameYear.get(id)!) {
      // 서로 인용하는 고리에서는 이미 지나온 논문을 건너뛴다.
      if (!visiting.has(cited)) result = Math.max(result, visit(cited) + 1);
    }
    visiting.delete(id);
    depth.set(id, result);
    return result;
  };

  const keys = new Map(papers.map(({ id }) => [id, { year: yearOf.get(id) ?? null, depth: visit(id) }]));
  const unique = new Map([...keys.values()].map((key) => [`${key.year}:${key.depth}`, key]));
  const ordered = [...unique.values()].sort((a, b) => (b.year ?? -Infinity) - (a.year ?? -Infinity) || b.depth - a.depth);
  const indexOf = new Map(ordered.map((key, i) => [`${key.year}:${key.depth}`, i]));
  return {
    layerOf: new Map([...keys].map(([id, key]) => [id, indexOf.get(`${key.year}:${key.depth}`)!])),
    years: ordered.map((key) => key.year),
  };
}

/** 연도를 모르는 논문은 그 논문이 인용한 가장 최신 논문이나, 그 논문을 인용한 가장 오래된 논문의 해로 추정한다. */
function estimateYears(papers: LayoutInput["papers"], citations: LayoutInput["citations"]): Map<string, number | null> {
  const years = new Map(papers.map(({ id, year }) => [id, year]));
  const unknown = papers.filter(({ year }) => year === null).map(({ id }) => id);
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of unknown) {
      if (years.get(id) !== null) continue;
      const known = (ids: string[]) => ids.map((other) => years.get(other)).filter((year) => year != null);
      const cited = known(citations.filter((c) => c.citingId === id).map((c) => c.citedId));
      const citing = known(citations.filter((c) => c.citedId === id).map((c) => c.citingId));
      const estimate = cited.length > 0 ? Math.max(...cited) : citing.length > 0 ? Math.min(...citing) : null;
      if (estimate === null) continue;
      years.set(id, estimate);
      changed = true;
    }
  }
  return years;
}
