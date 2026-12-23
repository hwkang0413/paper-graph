import type { ParsedFields } from "../domain/types.ts";
import type { Interpreter } from "./interpreter.ts";
import { joinKoreanName } from "./names.ts";

const YEAR = /(?<![\d./:-])((?:19|20)\d{2})[a-z]?(?![\d/]|\.\d)/g;
/** "Bengio, Y." 또는 "van der Walt, S. J." 형태의 이름 */
const SURNAME_FIRST = /^\s*(?:and\s+|&\s*)?([\p{L}'’\- {}]{2,40}(?:,? (?:Jr|III|II))?),\s*(\p{Lu}\.[\s-]*(?:\p{L}\.[\s-]*)*)/u;
/** Science처럼 제목 없이 "저자, 학술지 권, 쪽 (연도)"만 적는 양식 */
const UNTITLED = /^((?:(?:\p{Lu}\.[\s-]*)+[\p{L}'’\- ]+,\s*)+)(?:\p{Lu}[\p{L}.]*\s?)+\d+, \w+ \(\d{4}\)\.?$/u;

/** LLM 없이 문장 부호와 패턴으로 해석한다. */
export const rulesInterpreter: Interpreter = {
  async parseReference(rawText) {
    return parseReferenceByRules(rawText);
  },
  async parseAuthors(_title, headerText) {
    return parseAuthorsByRules(headerText);
  },
};

export function isUntitledStyle(rawText: string): boolean {
  return UNTITLED.test(withoutLabel(rawText));
}

function withoutLabel(rawText: string): string {
  return rawText.replace(/^\s*(?:\[[^\]]{1,16}\]|\(?\d{1,3}[.)])\s*/, "").trim();
}

export function parseReferenceByRules(rawText: string): ParsedFields {
  const text = withoutLabel(rawText)
    // CVPR 양식은 참고문헌 끝에 그 문헌을 인용한 쪽 번호를 붙인다.
    .replace(/((?:19|20)\d{2}[a-z]?\.)\s+\d{1,3}(?:, \d{1,3})*$/, "$1")
    .trim();
  const year = findYear(text);

  const untitled = UNTITLED.exec(text);
  if (untitled) return { title: null, authors: splitAuthors(untitled[1]!), year };

  const quoted = /^(.*?)[“"「『‘]\s*(.{4,}?)[,.]?\s*[”"」』’](?=[\s,.]|$)/u.exec(text);
  // 제목 안의 낱말을 강조한 인용 부호와 구분하기 위해, 앞부분이 저자 목록뿐일 때만 제목으로 본다.
  if (quoted && !/\p{L}{2,}\.\s+\p{Lu}\p{L}+ (?:\(|\p{Ll})/u.test(quoted[1]!) && !/\)[.,]?\s+\S+ \S+/.test(quoted[1]!)) return { title: quoted[2]!, authors: splitAuthors(stripYear(quoted[1]!)), year };

  const byYear = /^(.{2,}?)[\s,]*\((\d{4})[a-z]?\)[.,:]?\s+(.+)$/u.exec(text);
  if (byYear) return { title: firstSentence(byYear[3]!), authors: splitAuthors(byYear[1]!), year: Number(byYear[2]) };

  const names = takeSurnameFirstAuthors(text);
  if (names) return { title: cleanTitle(firstSentence(names.rest)), authors: names.authors, year };

  // "Jimmy Lei Ba and Geoffrey E Hinton. Layer normalization. arXiv, 2016." 형태
  const end = sentenceEnd(text);
  const rest = text.slice(end + 1).trim();
  return { title: rest ? cleanTitle(firstSentence(rest)) : null, authors: splitAuthors(text.slice(0, end)), year };
}

/** 괄호 안의 연도를 우선하고, 없으면 주소와 arXiv 번호를 뺀 마지막 연도를 쓴다. */
export function findYear(text: string): number | null {
  const parenthesized = /\(((?:19|20)\d{2})[a-z]?\)/.exec(text);
  if (parenthesized) return Number(parenthesized[1]);
  const withoutLinks = text.replace(/https?:\/\/\S+|arXiv:\S+|abs\/\S+|\b10\.\d{4,}\/\S+/gi, " ");
  const years = [...withoutLinks.matchAll(YEAR)].map((match) => Number(match[1]));
  return years.at(-1) ?? null;
}

function takeSurnameFirstAuthors(text: string): { authors: string[]; rest: string } | null {
  const authors: string[] = [];
  let rest = text;
  for (;;) {
    const match = SURNAME_FIRST.exec(rest);
    if (!match) break;
    authors.push(`${match[1]!.trim()}, ${match[2]!.trim()}`);
    rest = rest.slice(match[0].length).replace(/^,\s*/, "");
  }
  if (authors.length === 0) return null;
  return { authors, rest: rest.replace(/^(?:and\s+)?et al\.\s*/i, "").trim() };
}

/** 이름의 머리글자나 약어 뒤가 아닌, 문장이 끝나는 마침표의 위치 */
function sentenceEnd(text: string): number {
  for (const match of text.matchAll(/[.?!](?=\s|$)/g)) {
    // "Does gender matter? towards ..."처럼 소문자로 이어지면 제목이 계속되는 것이다.
    if (match[0] !== "." && /^.\s+(?!arXiv)\p{Ll}/u.test(text.slice(match.index))) continue;
    const word = /[\p{L}\p{N}]*$/u.exec(text.slice(0, match.index))![0];
    const isAbbreviation = match[0] === "." && (/^\p{Lu}$/u.test(word) || /^(?:al|vs|Md|Jr|Sr|St|Dr|No|Vol|vol|pp)$/.test(word));
    const etAlEnd = word === "al" && /^\.\s+\p{Lu}/u.test(text.slice(match.index));
    if (!isAbbreviation || etAlEnd) return match.index;
  }
  return text.length;
}

function firstSentence(text: string): string {
  const end = sentenceEnd(text);
  return text.slice(0, /[?!]/.test(text[end] ?? "") ? end + 1 : end).trim();
}

/** "Title, 2017"처럼 제목 뒤에 붙은 연도를 뗀다. */
function cleanTitle(title: string): string | null {
  return title.replace(/,\s*(?:\p{Lu}\p{L}+\s+)?(?:19|20)\d{2}[a-z]?$/u, "").trim() || null;
}

function stripYear(text: string): string {
  return text.replace(/\(?(?:19|20)\d{2}[a-z]?\)?/g, "").trim();
}

function splitAuthors(text: string): string[] {
  const names = takeSurnameFirstAuthors(text);
  if (names) return names.authors;
  return text
    .replace(/,?\s*et al\.?\s*$/i, "")
    .split(/\s*[,;·]\s*(?:and\s+|&\s*)?|\s+and\s+|\s*&\s*/)
    .map((name) => name.replace(/[.,\s]+$/, "").trim())
    .filter(Boolean);
}

function parseAuthorsByRules(headerText: string): string[] {
  const isAffiliation = /@|universit|institute|department|dept|school|college|laborator|research|google|deepmind|openai|group|team|inc\b|대학|연구|학과|교수|강사|과정|회원|저자/i;
  return headerText
    // 이름 뒤 괄호 안의 소속
    .replace(/\([^()\n]*\)/g, " ")
    .split("\n")
    .filter((line) => !isAffiliation.test(line))
    .flatMap((line) => line.replace(/[*∗†‡§¶\d]+/g, ",").split(/\s*[,;·]\s*|\s+and\s+/))
    .map((name) => joinKoreanName(name.replace(/\s+/g, " ").trim()))
    .filter((name) => /^[가-힣]{2,4}$/.test(name) || /^\p{Lu}[\p{L}.'’-]*(?: [\p{L}.'’-]+){1,4}$/u.test(name));
}
