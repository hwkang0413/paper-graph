import type { Paper, Reference } from "../domain/types.ts";
import { compareWorks, prepare, type Work } from "./score.ts";

export type MatchResult = Pick<Reference, "status" | "linkedPaperId" | "candidateIds">;

/**
 * 모든 참고문헌을 모든 등록 논문과 비교한다.
 * 항상 전체를 비교하므로 논문을 등록한 순서가 결과에 영향을 주지 않는다.
 * 사용자가 정한 참고문헌은 결과에 넣지 않는다.
 */
export function matchReferences(papers: Paper[], references: Reference[]): Map<string, MatchResult> {
  const prepared = papers.map((paper) => ({ id: paper.id, work: prepare(paper) })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const results = new Map<string, MatchResult>();
  for (const reference of references) {
    if (reference.decidedByUser) continue;
    const target = prepare(reference);
    const same: string[] = [];
    const maybe: string[] = [];
    for (const paper of prepared) {
      if (paper.id === reference.paperId) continue;
      const verdict = compareWorks(target, paper.work);
      if (verdict === "same") same.push(paper.id);
      else if (verdict === "maybe") maybe.push(paper.id);
    }
    if (same.length === 1) results.set(reference.id, { status: "linked", linkedPaperId: same[0]!, candidateIds: [] });
    else if (same.length + maybe.length > 0) results.set(reference.id, { status: "review", linkedPaperId: null, candidateIds: [...same, ...maybe] });
    else results.set(reference.id, { status: "unregistered", linkedPaperId: null, candidateIds: [] });
  }
  return results;
}

/** 새로 넣는 논문과 같은 논문이 이미 있는지 찾는다. 확실한 것을 먼저 돌려준다. */
export function findDuplicate(work: Work, papers: Paper[]): Paper | null {
  const target = prepare(work);
  const verdicts = papers.map((paper) => ({ paper, verdict: compareWorks(target, prepare(paper)) }));
  return (verdicts.find((v) => v.verdict === "same") ?? verdicts.find((v) => v.verdict === "maybe"))?.paper ?? null;
}
