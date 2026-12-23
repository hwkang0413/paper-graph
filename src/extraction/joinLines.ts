/** 문서에 나온 단어 목록. 줄 끝 하이픈을 없앨지 판단하는 데 쓴다. */
export function collectWords(texts: Iterable<string>): Set<string> {
  const words = new Set<string>();
  for (const text of texts) {
    for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []) words.add(word);
  }
  return words;
}

/** 조사가 붙은 단어도 찾도록 앞부분만 비교한다. */
function startsAnyWord(words: Set<string>, start: string): boolean {
  if (words.has(start)) return true;
  for (const word of words) if (word.startsWith(start)) return true;
  return false;
}

/** 여러 줄을 한 문장으로 잇는다. 줄 끝에서 잘린 단어와 주소를 복원한다. */
export function joinLines(texts: string[], words: Set<string>): string {
  let result = "";
  for (const next of texts) {
    if (result === "") {
      result = next;
      continue;
    }
    const lastToken = /\S*$/.exec(result)![0];
    if (/:\/\/|^10\.\d{4}|^www\./.test(lastToken) && /[/._\-=&?]$/.test(lastToken) && /^[a-z0-9]/.test(next)) {
      result += next;
      continue;
    }
    const head = /([\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*)-$/u.exec(result);
    const tail = /^[\p{L}\p{N}]+/u.exec(next);
    if (head && tail) {
      const hyphenated = `${head[1]}-${tail[0]}`.toLowerCase();
      const joined = `${head[1]}${tail[0]}`.toLowerCase();
      const keepHyphen = !/^\p{Ll}/u.test(tail[0]) || (words.has(hyphenated) && !words.has(joined));
      result = (keepHyphen ? result : result.slice(0, -1)) + next;
      continue;
    }
    // 국문은 단어 중간에서도 줄이 바뀐다. 문서의 다른 곳에 붙여 쓴 단어가 있으면 붙인다.
    const before = /[가-힣]+$/.exec(result);
    const after = /^[가-힣]+/.exec(next);
    const isSplitWord = before && after && startsAnyWord(words, before[0] + after[0]);
    result += isSplitWord ? next : ` ${next}`;
  }
  return result.replace(/\s+/g, " ").trim();
}
