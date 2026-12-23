export interface PdfPaper {
  title: string;
  authors: string;
  /** 첫 쪽 맨 위에 적는 arXiv 표기. 연도도 여기서 읽는다. */
  arxiv: string;
  references: string[];
}

const LINE_CHARS = 88;

/** 논문처럼 생긴 한 쪽짜리 PDF를 만든다. 영문과 기본 글꼴만 지원한다. */
export function makePdf({ title, authors, arxiv, references }: PdfPaper): Buffer {
  const lines: [text: string, size: number, x: number][] = [
    [arxiv, 8, 72],
    [title, 18, 72],
    [authors, 11, 72],
    ["Abstract", 12, 72],
    ...wrap("We study a small example that exists only for testing. It has the same parts as a real paper, in the usual order.").map((text): [string, number, number] => [text, 10, 72]),
    ["1 Introduction", 12, 72],
    ...wrap("This section gives the parser some ordinary body text to read, so that the most common font size on the page is the size of the body. Nothing in it matters.").map((text): [string, number, number] => [text, 10, 72]),
    ["References", 12, 72],
    ...references.flatMap((reference, i) => wrap(`[${i + 1}] ${reference}`).map((text, row): [string, number, number] => [text, 10, row === 0 ? 72 : 90])),
  ];
  let y = 760;
  const content = lines
    .map(([text, size, x]) => {
      y -= size * 1.5;
      return `BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${text.replace(/[\\()]/g, "\\$&")}) Tj ET`;
    })
    .join("\n");
  return assemble([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]);
}

/** 객체들을 PDF 파일 하나로 묶는다. */
export function assemble(objects: string[]): Buffer {
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const start = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

function wrap(text: string): string[] {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines.at(-1)!;
    if (last && last.length + word.length + 1 > LINE_CHARS) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}
