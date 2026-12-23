export type ReadStatus = "unread" | "reading" | "read";
export type ParsedBy = "llm" | "rules" | "manual";
export type ReferenceStatus = "linked" | "review" | "unregistered" | "ignored";

/** 원문에서 해석해 얻는 서지 정보. 알 수 없는 값은 null 또는 빈 배열이다. */
export interface ParsedFields {
  title: string | null;
  authors: string[];
  year: number | null;
}

export interface Paper extends ParsedFields {
  id: string;
  title: string;
  venue: string | null;
  doi: string | null;
  arxivId: string | null;
  abstract: string | null;
  memo: string;
  readStatus: ReadStatus;
  needsReview: boolean;
  /** 사용자가 고친 항목. 자동 분석이 덮어쓰지 않는다. */
  editedFields: string[];
}

export interface Reference extends ParsedFields {
  id: string;
  /** 이 참고문헌이 들어 있는 논문 */
  paperId: string;
  order: number;
  rawText: string;
  doi: string | null;
  arxivId: string | null;
  parsedBy: ParsedBy;
  status: ReferenceStatus;
  linkedPaperId: string | null;
  candidateIds: string[];
  /** true면 자동 비교가 상태를 바꾸지 않는다. */
  decidedByUser: boolean;
}

export interface ManualCitation {
  id: string;
  citingId: string;
  citedId: string;
}
