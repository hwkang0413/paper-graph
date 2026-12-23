/** DOI를 찾는다. 문장 끝의 마침표나 닫는 괄호는 DOI에 포함하지 않는다. */
export function findDoi(text: string): string | null {
  const match = /\b10\.\d{4,9}\/[^\s"<>“”‘’,;]+/i.exec(text);
  if (!match) return null;
  let doi = match[0].replace(/[.:]+$/, "");
  while (/[)\]]$/.test(doi) && count(doi, /[)\]]/g) > count(doi, /[([]/g)) {
    doi = doi.slice(0, -1).replace(/[.:]+$/, "");
  }
  return doi.toLowerCase();
}

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

/** arXiv 번호를 버전 표시(v1 등) 없이 돌려준다. */
export function findArxivId(text: string): string | null {
  const modern = /(?:arxiv\s*[:.]?\s*(?:preprint\s*)?(?:arxiv\s*:\s*)?|arxiv\.org\/(?:abs|pdf)\/|\babs\/)(\d{4}\.\d{4,5})(?!\d)/i.exec(text);
  if (modern) return modern[1]!;
  const old = /(?:arxiv\s*:\s*|arxiv\.org\/(?:abs|pdf)\/|\babs\/)([a-z-]+(?:\.[a-z]{2})?\/\d{7})(?!\d)/i.exec(text);
  return old ? old[1]!.toLowerCase() : null;
}

/** arXiv 번호의 앞 네 자리(YYMM)에서 최초 등록 연도를 얻는다. */
export function yearFromArxivId(id: string): number | null {
  const digits = /^(\d{2})(\d{2})\./.exec(id) ?? /\/(\d{2})(\d{2})\d{3}$/.exec(id);
  if (!digits) return null;
  const month = Number(digits[2]);
  if (month < 1 || month > 12) return null;
  const yy = Number(digits[1]);
  return yy >= 91 ? 1900 + yy : 2000 + yy;
}
