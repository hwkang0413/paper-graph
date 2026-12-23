import { findArxivId, findDoi, yearFromArxivId } from "./identifiers.ts";
import { joinLines } from "./joinLines.ts";
import type { PageText } from "./pdfText.ts";
import type { Line } from "./readingOrder.ts";

export interface PaperHeader {
  title: string | null;
  /** 제목이 시작하는 줄의 위치. 제목을 못 찾으면 0 */
  titleIndex: number;
  /** 제목부터 초록 앞까지. 저자를 해석하는 데 쓴다. */
  headerText: string;
  abstract: string | null;
  doi: string | null;
  arxivId: string | null;
  year: number | null;
}

// \b는 한글을 글자로 보지 않으므로, 뒤에 글자가 이어지는지 직접 검사한다.
const ABSTRACT = /^[[<【〈]?(?:abstract|summary|(?:국\s*문\s*|한\s*글\s*)?(?:초\s*록|요\s*약)문?)(?![\p{L}\p{N}])[\]>】〉]?\s*[.:—–-]?\s*/iu;
const AFTER_ABSTRACT = /^(?:(?:1|I|Ⅰ)[.)]?\s+)?(?:introduction|서\s*론)(?![\p{L}\p{N}])|^[[<【〈]?(?:key\s?words?|index terms|주\s*제\s*어|핵\s*심\s*어|키\s*워\s*드|중\s*심\s*어)(?![\p{L}\p{N}])/iu;

export function readPaperHeader(pages: PageText[], allLines: Line[], lines: Line[], words: Set<string>): PaperHeader {
  const first = lines.filter((line) => line.page === 1);
  const title = findTitle(first);
  const titleIndex = title ? lines.indexOf(title[0]!) : 0;
  const afterTitle = title ? first.slice(first.indexOf(title.at(-1)!) + 1) : first;

  const abstractAt = afterTitle.findIndex((line) => ABSTRACT.test(line.text));
  const headerLines = abstractAt >= 0 ? afterTitle.slice(0, abstractAt) : afterTitle.slice(0, 15);

  // 옆으로 누운 arXiv 도장은 줄에 포함되지 않으므로 원래 글자에서 찾는다.
  const stamp = pages[0]?.items.filter((item) => item.rotated).map((item) => item.str).join("") ?? "";
  const arxivId = findArxivId(stamp) ?? findArxivId(first.find((line) => /^arxiv:/i.test(line.text))?.text ?? "");

  return {
    title: title ? joinLines(title.map((line) => line.text), words) : null,
    titleIndex,
    headerText: headerLines.map((line) => line.text).join("\n").slice(0, 3000),
    abstract: abstractAt >= 0 ? readAbstract(afterTitle.slice(abstractAt), words) : null,
    doi: findDoi(first.filter((line) => /doi/i.test(line.text)).map((line) => line.text).join(" ")),
    arxivId,
    year: (arxivId && yearFromArxivId(arxivId)) || findYear(allLines, title?.[0] ?? null),
  };
}

/** 첫 쪽에서 가장 큰 글자로 쓰인 줄을 제목으로 본다. 장식용 첫 글자처럼 짧은 줄은 뺀다. */
function findTitle(first: Line[]): Line[] | null {
  const candidates = first.filter((line) => (line.text.match(/\p{L}/gu)?.length ?? 0) >= 4);
  if (candidates.length === 0) return null;
  const size = Math.max(...candidates.map((line) => line.height));
  const start = first.findIndex((line) => candidates.includes(line) && line.height > size * 0.97);
  const title: Line[] = [];
  for (const line of first.slice(start)) {
    if (line.height < size * 0.97) break;
    title.push(line);
  }
  return title;
}

function readAbstract(lines: Line[], words: Set<string>): string {
  const body = [lines[0]!.text.replace(ABSTRACT, "")];
  const size = lines[1]?.height ?? 0;
  for (const line of lines.slice(1)) {
    // 본문보다 작은 글자는 각주다.
    if (AFTER_ABSTRACT.test(line.text) || ABSTRACT.test(line.text) || line.height < size * 0.95) break;
    body.push(line.text);
  }
  return joinLines(body, words).slice(0, 4000);
}

/** 학술지 이름과 발행일이 적힌 첫 쪽의 머리말·꼬리말에서 연도를 찾고, 없으면 제목보다 위에 있는 줄에서 찾는다. */
function findYear(lines: Line[], title: Line | null): number | null {
  const first = lines.filter((line) => line.page === 1);
  const aboveTitle = title ? first.slice(0, first.indexOf(title)) : [];
  for (const line of [...first.filter((line) => line.inMargin), ...aboveTitle]) {
    const year = /\b(19[5-9]\d|20[0-4]\d)\b/.exec(line.text);
    if (year) return Number(year[1]);
  }
  return null;
}
