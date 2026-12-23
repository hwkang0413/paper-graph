import type { Paper } from "../../domain/types.ts";
import { findArxivId, findDoi } from "../../extraction/identifiers.ts";

export interface PaperFields {
  title: string;
  authors: string;
  year: string;
  venue: string;
  doi: string;
  arxivId: string;
  abstract: string;
}
export type FieldErrors = Partial<Record<keyof PaperFields, string>>;
export type PaperValues = Pick<Paper, keyof PaperFields>;

export function toFields(paper: PaperValues | null): PaperFields {
  return {
    title: paper?.title ?? "",
    authors: paper?.authors.join("\n") ?? "",
    year: paper?.year?.toString() ?? "",
    venue: paper?.venue ?? "",
    doi: paper?.doi ?? "",
    arxivId: paper?.arxivId ?? "",
    abstract: paper?.abstract ?? "",
  };
}

/** 입력한 글을 저장할 값으로 바꾼다. 잘못된 항목이 있으면 이유를 돌려준다. */
export function readFields(fields: PaperFields): { values: PaperValues } | { errors: FieldErrors } {
  const errors: FieldErrors = {};
  const title = fields.title.trim();
  if (!title) errors.title = "제목을 입력해 주세요.";

  const yearText = fields.year.trim();
  const year = yearText ? Number(yearText) : null;
  if (year !== null && !(/^\d{4}$/.test(yearText) && year >= 1500 && year <= 2100)) errors.year = "연도는 네 자리 숫자로 입력해 주세요.";

  const doi = fields.doi.trim() ? findDoi(fields.doi) : null;
  if (fields.doi.trim() && !doi) errors.doi = "DOI 형식이 아닙니다. 예: 10.1038/nature14539";

  const arxivText = fields.arxivId.trim();
  const arxivId = arxivText ? (findArxivId(arxivText) ?? findArxivId(`arXiv:${arxivText}`)) : null;
  if (arxivText && !arxivId) errors.arxivId = "arXiv 번호 형식이 아닙니다. 예: 1706.03762";

  if (Object.keys(errors).length > 0) return { errors };
  return {
    values: {
      title,
      authors: fields.authors.split("\n").map((name) => name.trim()).filter(Boolean),
      year,
      venue: fields.venue.trim() || null,
      doi,
      arxivId,
      abstract: fields.abstract.trim() || null,
    },
  };
}

/** 실제로 바뀐 항목만 골라낸다. 바꾸지 않은 항목은 이후에도 자동 분석이 채울 수 있게 둔다. */
export function changedValues(before: PaperValues, after: PaperValues): Partial<PaperValues> {
  const keys = Object.keys(after) as (keyof PaperValues)[];
  return Object.fromEntries(keys.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])).map((key) => [key, after[key]]));
}
