import { normalizeText } from "../domain/normalize.ts";
import type { ParsedFields } from "../domain/types.ts";

export interface Work extends ParsedFields {
  doi: string | null;
  arxivId: string | null;
}

/** same: 같은 논문, maybe: 사용자가 확인해야 함, different: 다른 논문 */
export type Verdict = "same" | "maybe" | "different";

export interface PreparedWork {
  work: Work;
  title: string;
  /** 두 글자씩 묶어 숫자로 바꾸고 정렬한 것. 수백만 번 비교하므로 숫자 배열을 쓴다. */
  bigrams: Uint32Array;
  surnames: string[];
  /** 제목에 든 숫자. "Part I"과 "Part II"를 구분하는 데 쓴다. */
  numerals: string;
}

/** 제목이 사실상 같다고 보는 유사도와, 제1저자가 같을 때 후보로 올리는 유사도 */
const CERTAIN = 0.92;
const POSSIBLE = 0.8;

export function prepare(work: Work): PreparedWork {
  const title = normalizeText(work.title ?? "");
  const bigrams = new Uint32Array(Math.max(0, title.length - 1));
  for (let i = 0; i < bigrams.length; i++) bigrams[i] = title.charCodeAt(i) * 0x10000 + title.charCodeAt(i + 1);
  bigrams.sort();
  return { work, title, bigrams, surnames: work.authors.map(surnameOf).filter(Boolean), numerals: (work.title?.match(/\d+|\b[IVX]+\b/g) ?? []).join() };
}

export function compareWorks(a: PreparedWork, b: PreparedWork): Verdict {
  if (a.work.doi && a.work.doi === b.work.doi) return "same";
  if (a.work.arxivId && a.work.arxivId === b.work.arxivId) return "same";

  const author = compareFirstAuthor(a, b);
  const yearGap = a.work.year !== null && b.work.year !== null ? Math.abs(a.work.year - b.work.year) : null;

  if (!a.title || !b.title) {
    // 제목을 적지 않는 학술지의 참고문헌은 저자와 연도가 모두 맞을 때만 후보로 올린다.
    const sameAuthors = a.surnames.length === b.surnames.length && a.surnames.every((name, i) => sameSurname(name, b.surnames[i]!));
    return author === true && sameAuthors && yearGap === 0 ? "maybe" : "different";
  }

  const similarity = titleSimilarity(a, b, author === true ? POSSIBLE : CERTAIN);
  if (similarity >= CERTAIN) {
    if (a.numerals !== b.numerals) return "maybe";
    if (author === true) return "same";
    if (author === null && yearGap !== null && yearGap <= 1 && similarity === 1) return "same";
    return "maybe";
  }
  return similarity >= POSSIBLE && author === true ? "maybe" : "different";
}

/** 두 글자씩 묶어 비교한 유사도(0~1). minimum에 못 미치는 것이 확실해지면 바로 멈추고 0을 돌려준다. */
export function titleSimilarity(a: PreparedWork, b: PreparedWork, minimum = 0): number {
  if (a.title === b.title) return 1;
  const left = a.bigrams;
  const right = b.bigrams;
  const total = left.length + right.length;
  const allowed = total * (1 - minimum);
  if (Math.abs(left.length - right.length) > allowed) return 0;
  let unmatched = 0;
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    const difference = left[i]! - right[j]!;
    if (difference !== 0 && ++unmatched > allowed) return 0;
    if (difference <= 0) i++;
    if (difference >= 0) j++;
  }
  unmatched += left.length - i + right.length - j;
  return unmatched > allowed ? 0 : 1 - unmatched / total;
}

/** 어느 한쪽의 저자를 모르면 null */
function compareFirstAuthor(a: PreparedWork, b: PreparedWork): boolean | null {
  if (!a.surnames[0] || !b.surnames[0]) return null;
  return sameSurname(a.surnames[0], b.surnames[0]);
}

/** "van den Oord"와 "Oord"처럼 앞말이 빠진 성도 같은 것으로 본다. */
function sameSurname(a: string, b: string): boolean {
  return a === b || (Math.min(a.length, b.length) >= 4 && (a.endsWith(b) || b.endsWith(a)));
}

export function surnameOf(name: string): string {
  const [beforeComma, afterComma] = name.split(",");
  if (afterComma !== undefined) return normalizeText(beforeComma!);
  const words = name.trim().split(/\s+/).filter((word) => !/^(?:Jr|Sr|II|III|IV)\.?$/.test(word));
  return normalizeText(words.at(-1) ?? "");
}
