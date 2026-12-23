import { useState } from "react";
import type { Paper, Reference } from "../../domain/types.ts";
import { repository } from "../../services.ts";
import { shortAuthors } from "../authors.ts";
import { PaperPicker } from "../forms/PaperPicker.tsx";

interface Props {
  reference: Reference;
  papers: Paper[];
  run(action: () => Promise<unknown>): Promise<boolean>;
}

/** 어느 논문인지 확실하지 않은 참고문헌 하나. 원문과 후보를 나란히 보여 주고 고르게 한다. */
export function ReferenceReview({ reference, papers, run }: Props) {
  const [picking, setPicking] = useState(false);
  const candidates = papers.filter((paper) => reference.candidateIds.includes(paper.id));
  const link = (paperId: string) => void run(() => repository.linkReference(reference.id, paperId));
  return (
    <div className="review-item">
      <h4>참고문헌 원문</h4>
      <blockquote>{reference.rawText}</blockquote>
      <h4>혹시 이 논문인가요?</h4>
      <ul className="candidates">
        {candidates.map((paper) => (
          <li key={paper.id}>
            <span>{paper.title}<small>{shortAuthors(paper)}</small></span>
            <button type="button" onClick={() => link(paper.id)}>연결</button>
          </li>
        ))}
      </ul>
      {picking ? (
        <PaperPicker
          label="연결할 논문 찾기"
          papers={papers.filter((paper) => paper.id !== reference.paperId)}
          onPick={link}
          onCancel={() => setPicking(false)}
        />
      ) : (
        <div className="actions">
          <button type="button" onClick={() => setPicking(true)}>다른 논문 고르기</button>
          <button type="button" onClick={() => void run(() => repository.ignoreReference(reference.id))}>해당 없음</button>
        </div>
      )}
    </div>
  );
}
