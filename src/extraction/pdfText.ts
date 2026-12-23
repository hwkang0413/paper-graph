import type * as PdfJs from "pdfjs-dist";

export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotated: boolean;
}

export interface PageText {
  number: number;
  width: number;
  height: number;
  items: TextItem[];
}

/** PDF에서 쪽별 글자와 좌표를 꺼낸다. 브라우저와 Node가 쓰는 pdf.js가 달라 모듈을 인자로 받는다. */
export async function readPdfPages(
  pdfjs: Pick<typeof PdfJs, "getDocument">,
  data: Uint8Array,
  /** 글자를 코드로만 저장한 국문 PDF를 읽는 데 필요한 변환표의 위치 */
  cMapUrl: string,
  signal?: AbortSignal,
): Promise<PageText[]> {
  const task = pdfjs.getDocument({ data, cMapUrl, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const pages: PageText[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: TextItem[] = [];
      for (const item of content.items) {
        if (!("str" in item) || item.str === "") continue;
        const [a, b, , , x, y] = item.transform as number[];
        items.push({
          str: item.str,
          x: x!,
          y: y!,
          width: item.width,
          height: item.height,
          rotated: Math.abs(b!) > Math.abs(a!) * 0.1,
        });
      }
      pages.push({ number, width, height, items });
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
