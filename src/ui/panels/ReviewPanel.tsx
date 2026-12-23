import type { Library } from "../../domain/schema.ts";
import { useViewStore } from "../store.ts";
import { useAction } from "../useAction.ts";
import { Panel } from "./Panel.tsx";
import { ReferenceReview } from "./ReferenceReview.tsx";

export function countReviews({ papers, references }: Library): number {
  return papers.filter((paper) => paper.needsReview).length + references.filter((reference) => reference.status === "review").length;
}

export function ReviewPanel({ library, onClose }: { library: Library; onClose(): void }) {
  const select = useViewStore((state) => state.select);
  const { error, run } = useAction();
  const papersToCheck = library.papers.filter((paper) => paper.needsReview);
  const references = library.references.filter((reference) => reference.status === "review");
  const titleOf = (id: string) => library.papers.find((paper) => paper.id === id)?.title ?? "";
  return (
    <Panel title="확인 필요" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {papersToCheck.length + references.length === 0 && <p className="hint">확인할 내용이 없습니다.</p>}
      {papersToCheck.length > 0 && (
        <section>
          <h3>논문 정보</h3>
          <p className="hint">자동으로 읽은 제목, 저자, 연도가 맞는지 확인해 주세요.</p>
          <ul className="links">
            {papersToCheck.map((paper) => (
              <li key={paper.id}><button type="button" className="link" onClick={() => select(paper.id)}>{paper.title}</button></li>
            ))}
          </ul>
        </section>
      )}
      {references.length > 0 && (
        <section>
          <h3>인용 관계</h3>
          {references.map((reference) => (
            <div key={reference.id} className="review-group">
              <p>
                <button type="button" className="link" onClick={() => select(reference.paperId)}>{titleOf(reference.paperId)}</button>의 참고문헌
              </p>
              <ReferenceReview reference={reference} papers={library.papers} run={run} />
            </div>
          ))}
        </section>
      )}
    </Panel>
  );
}
