import type { ParsedFields } from "../domain/types.ts";
import { isUntitledStyle } from "./rules.ts";

/** 규칙 기반 결과가 의심스러운 이유. 없으면 null이다. 의심스러운 항목만 로컬 LLM으로 다시 해석한다. */
export function findDoubt(fields: ParsedFields, rawText: string): string | null {
  const { title, authors } = fields;
  if (title === null) return isUntitledStyle(rawText) ? null : "제목 없음";
  if (authors.length === 0) return "저자 없음";
  if (authors.some((name) => !looksLikeName(name))) return "저자 이름이 이상함";
  if (title.replace(/[^\p{L}]/gu, "").length < 4 || title.length > 250) return "제목 길이가 이상함";
  if (/^(?:In|arXiv|CoRR|Proceedings|Journal|pages|pp|vol|URL|https?)\b/.test(title) || /^(?:[(,.]|\d+\s*[,(:])/.test(title)) return "제목 자리에 다른 정보가 있음";
  if (/(?:\p{Lu}[\p{L}-]+ ){1,3}\p{Lu}[\p{L}-]+, and \p{Lu}[\p{L}-]+ \p{Lu}[\p{L}-]+$/u.test(title)) return "제목이 저자 목록처럼 보임";
  return null;
}

function looksLikeName(name: string): boolean {
  if (/[\d():/]/.test(name)) return false;
  const words = name.split(/[\s,]+/).filter(Boolean);
  if (/^[가-힣]{2,5}$/.test(name)) return true;
  // 약어처럼 짧은 낱말 하나는 이름이 잘린 것일 수 있다.
  if (words.length === 1) return /^\p{Lu}[\p{L}'’-]{3,}$/u.test(name);
  return words.length <= 7 && /\p{Lu}/u.test(name);
}
