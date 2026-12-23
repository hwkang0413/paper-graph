import { useMemo, useState } from "react";
import { normalizeText } from "../../domain/normalize.ts";
import type { Paper } from "../../domain/types.ts";
import { shortAuthors } from "../authors.ts";

interface Props {
  label: string;
  papers: Paper[];
  onPick(id: string): void;
  onCancel(): void;
}

const LIMIT = 8;

/** 제목이나 저자로 찾아 논문 하나를 고른다. */
export function PaperPicker({ label, papers, onPick, onCancel }: Props) {
  const [query, setQuery] = useState("");
  const found = useMemo(() => {
    const words = query.split(/\s+/).map(normalizeText).filter(Boolean);
    return papers
      .filter((paper) => {
        const text = normalizeText([paper.title, ...paper.authors, paper.year].join(" "));
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [papers, query]);

  return (
    <div className="picker">
      <input
        autoFocus
        type="search"
        aria-label={label}
        placeholder="제목이나 저자로 찾기"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          onCancel();
        }}
      />
      <ul>
        {found.slice(0, LIMIT).map((paper) => (
          <li key={paper.id}>
            <button type="button" onClick={() => onPick(paper.id)}>
              {paper.title}
              <small>{shortAuthors(paper)}</small>
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="hint">{papers.length === 0 ? "고를 수 있는 논문이 없습니다." : "찾는 논문이 없습니다."}</p>}
      {found.length > LIMIT && <p className="hint">더 있습니다. 검색어를 입력해 좁혀 주세요.</p>}
      <button type="button" onClick={onCancel}>취소</button>
    </div>
  );
}
