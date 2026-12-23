import type { ManualCitation, Reference } from "./types.ts";

export interface Citation {
  citingId: string;
  citedId: string;
  origin: "reference" | "manual";
}

/** 연결된 참고문헌과 직접 추가한 관계를 합쳐 그래프의 선을 만든다. 중복과 자기 인용은 뺀다. */
export function buildCitations(references: Reference[], manual: ManualCitation[]): Citation[] {
  const all: Citation[] = [
    ...references.flatMap((reference) =>
      reference.status === "linked" && reference.linkedPaperId
        ? [{ citingId: reference.paperId, citedId: reference.linkedPaperId, origin: "reference" as const }]
        : [],
    ),
    ...manual.map(({ citingId, citedId }) => ({ citingId, citedId, origin: "manual" as const })),
  ];
  const unique = new Map<string, Citation>();
  for (const citation of all) {
    const key = JSON.stringify([citation.citingId, citation.citedId]);
    if (citation.citingId !== citation.citedId && !unique.has(key)) unique.set(key, citation);
  }
  return [...unique.values()];
}
