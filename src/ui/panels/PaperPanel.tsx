import { useEffect, useMemo, useRef, useState } from "react";
import { buildCitations } from "../../domain/citations.ts";
import type { Library } from "../../domain/schema.ts";
import type { Paper, Reference } from "../../domain/types.ts";
import { repository } from "../../services.ts";
import { shortAuthors } from "../authors.ts";
import { confirm } from "../dialogs/ask.ts";
import { changedValues, type PaperValues } from "../forms/paperFields.ts";
import { PaperForm } from "../forms/PaperForm.tsx";
import { PaperPicker } from "../forms/PaperPicker.tsx";
import { useViewStore } from "../store.ts";
import { keepDraft, saveMemo } from "../memo.ts";
import { useAction } from "../useAction.ts";
import { Panel } from "./Panel.tsx";
import { ReferenceReview } from "./ReferenceReview.tsx";

/** 논문이 바뀌면 key로 새로 만들어 편집 상태를 비운다. */
export function PaperPanel({ paper, library }: { paper: Paper; library: Library }) {
  const select = useViewStore((state) => state.select);
  const [editing, setEditing] = useState(false);
  const { error, run } = useAction();
  const { papers, references, manualCitations } = library;

  const relations = useMemo(() => {
    const byId = new Map(papers.map((item) => [item.id, item]));
    const citations = buildCitations(references, manualCitations);
    const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []).sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    return {
      cites: pick(citations.filter((c) => c.citingId === paper.id).map((c) => c.citedId)),
      citedBy: pick(citations.filter((c) => c.citedId === paper.id).map((c) => c.citingId)),
    };
  }, [papers, references, manualCitations, paper.id]);

  const own = useMemo(
    () => references.filter((reference) => reference.paperId === paper.id).sort((a, b) => a.order - b.order),
    [references, paper.id],
  );
  const withStatus = (status: Reference["status"]) => own.filter((reference) => reference.status === status);

  const save = async (values: PaperValues) => {
    const saved = await run(() => repository.updatePaper(paper.id, { ...changedValues(paper, values), needsReview: false }));
    if (saved) setEditing(false);
  };
  const remove = async () => {
    const agreed = await confirm("논문을 삭제할까요?", [paper.title, "이 논문의 인용 관계와 메모도 함께 삭제되며 되돌릴 수 없습니다."], "삭제", "danger");
    if (agreed && (await run(() => repository.deletePaper(paper.id)))) select(null);
  };

  return (
    <Panel title="논문 정보" onClose={() => select(null)}>
      {error && <p className="error" role="alert">{error}</p>}
      {editing ? (
        <PaperForm initial={paper} submitLabel="저장" onSubmit={(values) => void save(values)} onCancel={() => setEditing(false)} />
      ) : (
        <>
          {paper.needsReview && (
            <div className="review-notice">
              <p>자동으로 읽은 정보가 맞는지 확인해 주세요.</p>
              <button type="button" onClick={() => void run(() => repository.updatePaper(paper.id, { needsReview: false }))}>맞습니다</button>
            </div>
          )}
          <h3 className="paper-heading">{paper.title}</h3>
          <p>{paper.authors.join(", ") || "저자 미상"}</p>
          <p className="hint">{[paper.year ?? "연도 미상", paper.venue].filter(Boolean).join(" · ")}</p>
          <p className="paper-links">
            {paper.doi && <a href={`https://doi.org/${encodeURI(paper.doi)}`} target="_blank" rel="noreferrer">DOI</a>}
            {paper.arxivId && <a href={`https://arxiv.org/abs/${paper.arxivId}`} target="_blank" rel="noreferrer">arXiv</a>}
          </p>
          <div className="actions">
            <button type="button" onClick={() => setEditing(true)}>편집</button>
            <button type="button" className="danger" onClick={() => void remove()}>삭제</button>
          </div>
        </>
      )}

      <Memo paper={paper} />

      {paper.abstract && !editing && (
        <details>
          <summary>초록</summary>
          <p className="abstract">{paper.abstract}</p>
        </details>
      )}

      <Relations
        title="인용한 논문"
        empty="등록된 논문 중에는 없습니다."
        related={relations.cites}
        others={papers.filter((other) => other.id !== paper.id && !relations.cites.includes(other))}
        onAdd={(id) => run(() => repository.addCitation(paper.id, id))}
        onRemove={(id) => run(() => repository.removeCitation(paper.id, id))}
      />
      <Relations
        title="이 논문을 인용한 논문"
        empty="등록된 논문 중에는 없습니다."
        related={relations.citedBy}
        others={papers.filter((other) => other.id !== paper.id && !relations.citedBy.includes(other))}
        onAdd={(id) => run(() => repository.addCitation(id, paper.id))}
        onRemove={(id) => run(() => repository.removeCitation(id, paper.id))}
      />

      {withStatus("review").length > 0 && (
        <section>
          <h3>확인이 필요한 참고문헌</h3>
          {withStatus("review").map((reference) => <ReferenceReview key={reference.id} reference={reference} papers={papers} run={run} />)}
        </section>
      )}
      {withStatus("unregistered").length > 0 && (
        <details className="references">
          <summary>등록되지 않은 참고문헌</summary>
          <p className="hint">논문으로 등록하면 그래프에 나타납니다.</p>
          <ul>
            {withStatus("unregistered").map((reference) => (
              <UnregisteredReference key={reference.id} reference={reference} papers={papers} run={run} />
            ))}
          </ul>
        </details>
      )}
      {withStatus("ignored").length > 0 && (
        <details className="references">
          <summary>연결하지 않기로 한 참고문헌</summary>
          <ul>
            {withStatus("ignored").map((reference) => (
              <li key={reference.id}>
                <span title={reference.rawText}>{reference.title ?? reference.rawText}</span>
                <div className="actions">
                  <button type="button" onClick={() => void run(() => repository.resetReference(reference.id))}>되돌리기</button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

function UnregisteredReference({ reference, papers, run }: { reference: Reference; papers: Paper[]; run(action: () => Promise<unknown>): Promise<boolean> }) {
  const [picking, setPicking] = useState(false);
  return (
    <li>
      <span title={reference.rawText}>
        {reference.title ?? reference.rawText}
        {reference.title && <small>{shortAuthors(reference)}</small>}
      </span>
      {picking ? (
        <PaperPicker
          label="연결할 논문 찾기"
          papers={papers.filter((paper) => paper.id !== reference.paperId)}
          onPick={(id) => void run(() => repository.linkReference(reference.id, id))}
          onCancel={() => setPicking(false)}
        />
      ) : (
        <div className="actions">
          <button type="button" onClick={() => void run(() => repository.registerReference(reference.id))}>논문으로 등록</button>
          <button type="button" onClick={() => setPicking(true)}>기존 논문에 연결</button>
        </div>
      )}
    </li>
  );
}

interface RelationsProps {
  title: string;
  empty: string;
  related: Paper[];
  others: Paper[];
  onAdd(id: string): Promise<boolean>;
  onRemove(id: string): Promise<boolean>;
}

function Relations({ title, empty, related, others, onAdd, onRemove }: RelationsProps) {
  const select = useViewStore((state) => state.select);
  const [adding, setAdding] = useState(false);
  return (
    <section aria-label={title}>
      <div className="section-title">
        <h3>{title}</h3>
        {!adding && <button type="button" onClick={() => setAdding(true)}>추가</button>}
      </div>
      {adding && (
        <PaperPicker
          label={`${title} 찾기`}
          papers={others}
          onPick={(id) => {
            setAdding(false);
            void onAdd(id);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {related.length === 0 && !adding && <p className="hint">{empty}</p>}
      <ul className="links">
        {related.map((paper) => (
          <li key={paper.id}>
            <button type="button" className="link" onClick={() => select(paper.id)}>{paper.title}</button>
            <button type="button" className="icon" aria-label={`인용 관계 삭제: ${paper.title}`} title="인용 관계 삭제" onClick={() => void onRemove(paper.id)}>×</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const MEMO_DELAY = 600;

/** 입력을 멈추거나 다른 논문으로 옮겨 가면 저장한다. */
function Memo({ paper }: { paper: Paper }) {
  const [text, setText] = useState(paper.memo);
  const [failed, setFailed] = useState(false);
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useRef(() => {});
  flush.current = () => {
    clearTimeout(timer.current);
    if (unsaved.current === null) return;
    const memo = unsaved.current;
    unsaved.current = null;
    saveMemo(paper.id, memo).then(() => setFailed(false), () => setFailed(true));
  };
  useEffect(() => () => flush.current(), []);

  return (
    <div className="field">
      <label htmlFor="memo">메모</label>
      <textarea
        id="memo"
        rows={3}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          unsaved.current = event.target.value;
          keepDraft(paper.id, event.target.value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => flush.current(), MEMO_DELAY);
        }}
        onBlur={() => flush.current()}
      />
      {failed && <p className="error" role="alert">메모를 저장하지 못했습니다.</p>}
    </div>
  );
}
