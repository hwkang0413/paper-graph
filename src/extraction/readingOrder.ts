import type { PageText, TextItem } from "./pdfText.ts";

export interface Line {
  page: number;
  pageWidth: number;
  text: string;
  x: number;
  right: number;
  y: number;
  height: number;
  /** 쪽의 위아래 여백에 있는 줄(머리말, 꼬리말, 쪽 번호 후보) */
  inMargin: boolean;
}

/**
 * 글자 조각을 줄로 묶는다. 순서는 PDF에 기록된 순서를 따른다.
 * 논문 PDF는 대부분 단 순서대로 기록되므로 2단 편집에서도 좌우 줄이 섞이지 않는다.
 */
export function buildLines(page: PageText): Line[] {
  const lines: Line[] = [];
  let current: Line | null = null;
  let pendingSpace = false;

  for (const item of page.items) {
    if (item.rotated) continue;
    if (item.str.trim() === "") {
      pendingSpace = true;
      continue;
    }
    if (current && continues(current, item)) {
      const gap = item.x - current.right;
      const needsSpace = pendingSpace || gap > item.height * 0.2;
      current.text += (needsSpace ? " " : "") + item.str;
      current.right = Math.max(current.right, item.x + item.width);
      if (item.height > current.height) {
        current.height = item.height;
        current.y = item.y;
      }
    } else {
      current = {
        page: page.number,
        pageWidth: page.width,
        text: item.str,
        x: item.x,
        right: item.x + item.width,
        y: item.y,
        height: item.height,
        inMargin: false,
      };
      lines.push(current);
    }
    pendingSpace = false;
  }

  for (const line of lines) {
    line.text = composeAccents(line.text).replace(/\s+/g, " ").trim();
    line.inMargin = line.y < page.height * 0.08 || line.y > page.height * 0.92;
  }
  return lines;
}

/** 위 첨자처럼 살짝 어긋난 글자도 같은 줄로 보되, 옆 단으로 넘어가면 새 줄로 본다. */
function continues(line: Line, item: TextItem): boolean {
  const size = Math.max(line.height, item.height);
  const gap = item.x - line.right;
  return Math.abs(item.y - line.y) < size * 0.5 && gap > -size * 0.5 && gap < size * 2;
}

const COMBINING: Record<string, string> = {
  "´": "\u0301",
  "¨": "\u0308",
  "ˆ": "\u0302",
  "˜": "\u0303",
  "ˇ": "\u030C",
  "˘": "\u0306",
  "˚": "\u030A",
  "¸": "\u0327",
};

/** 악센트와 글자가 따로 기록된 PDF를 바로잡는다. 예: "Bj¨ orn" → "Björn" */
export function composeAccents(text: string): string {
  return text
    .replace(/([´¨ˆ˜ˇ˘˚¸])\s*(\p{L})/gu, (_, accent: string, letter: string) =>
      (letter === "ı" ? "i" : letter) + COMBINING[accent],
    )
    .normalize("NFC");
}

/** 여러 쪽에 반복되는 머리말·꼬리말과 쪽 번호를 뺀다. */
export function removeRunningText(lines: Line[]): Line[] {
  const pagesByText = new Map<string, Set<number>>();
  const key = (line: Line) => line.text.replace(/\d+/g, "#");
  for (const line of lines) {
    if (!line.inMargin) continue;
    const pages = pagesByText.get(key(line)) ?? new Set();
    pages.add(line.page);
    pagesByText.set(key(line), pages);
  }
  return lines.filter((line) => {
    if (!line.inMargin) return true;
    if (/^\W*\d{1,4}\W*$/.test(line.text)) return false;
    return pagesByText.get(key(line))!.size < 3;
  });
}
