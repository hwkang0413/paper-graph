import type { Browser } from "@playwright/test";
import { assemble } from "./pdf.ts";

/** 정보과학회논문지처럼 2단이고 번호와 따옴표를 쓰는 양식 */
const NUMBERED = `
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font: 10pt/1.5 "Batang"; margin: 0; }
  .running { font-size: 8pt; } h1 { font-size: 18pt; text-align: center; margin: 8mm 0 2mm; } h1.en { font-size: 13pt; }
  .authors { text-align: center; font-size: 11pt; } .aff { text-align: center; font-size: 9pt; }
  .abstract { margin: 6mm 10mm; font-size: 9pt; } .body { columns: 2; column-gap: 8mm; text-align: justify; }
  h2 { font-size: 12pt; text-align: center; } .ref { font-size: 9pt; padding-left: 7mm; text-indent: -7mm; margin: 0 0 1mm; }
</style>
<div class="running">정보과학회논문지 제48권 제3호 (2021. 3)</div>
<h1>그래프 신경망을 이용한 국문 논문 추천 기법</h1>
<h1 class="en">Korean Paper Recommendation using Graph Neural Networks</h1>
<div class="authors">홍길동<sup>1</sup> · 김영희<sup>2</sup> · 남궁민수<sup>1</sup></div>
<div class="aff">(<sup>1</sup>한국대학교 컴퓨터공학과, <sup>2</sup>가나연구원)</div>
<div class="abstract"><p><b>요 약</b> 본 논문에서는 인용 관계를 그래프로 표현하고 이를 이용하여 논문을 추천하는 기법을 제안한다. 실험 결과 제안한 방법이 기존 방법보다 정확하였다.</p>
<p><b>키워드:</b> 그래프 신경망, 논문 추천</p></div>
<div class="body"><h2>1. 서 론</h2>${"<p>논문의 수가 빠르게 늘어나면서 필요한 논문을 찾기가 어려워지고 있다. 이를 해결하기 위하여 여러 추천 기법이 연구되어 왔으며[1], 최근에는 인용 관계를 함께 이용하는 방법이 주목받고 있다[2].</p>".repeat(9)}
<h2>참 고 문 헌</h2>
<p class="ref">[1] 김민수, 이영희, "한국어 문서 분류를 위한 단어 표현 학습 방법," 정보과학회논문지, 제45권, 제2호, pp. 112-120, 2018.</p>
<p class="ref">[2] 박철수, 최지우, 정하늘, "인용 네트워크 시각화에 관한 연구," 한국컴퓨터종합학술대회 논문집, pp. 801-803, 2019.</p>
<p class="ref">[3] T. Kipf and M. Welling, "Semi-Supervised Classification with Graph Convolutional Networks," Proc. of the ICLR, 2017.</p>
<p class="ref">[4] A. Vaswani, N. Shazeer, N. Parmar, J. Uszkoreit, "Attention is all you need," Advances in NeurIPS, pp. 5998-6008, 2017.</p></div>`;

/** 인문사회 학술지처럼 1단이고 "저자 (연도). 제목." 형태로 내어 쓰는 양식 */
const AUTHOR_YEAR = `
<style>
  @page { size: A4; margin: 25mm; } body { font: 10.5pt/1.7 "Malgun Gothic"; margin: 0; }
  .running { font-size: 8pt; text-align: right; } h1 { font-size: 17pt; text-align: center; } .authors { text-align: right; }
  h2 { font-size: 12pt; text-align: center; } .ref { font-size: 9.5pt; padding-left: 10mm; text-indent: -10mm; margin: 0; }
</style>
<div class="running">한국문헌정보학회지, 53(2), 2019</div>
<h1>인용 네트워크 시각화에 관한 연구</h1>
<div class="authors">박 철 수* · 최 지 우**<br>* 가나대학교 문헌정보학과 교수<br>** 다라대학교 강사</div>
<h2>초 록</h2>
<p>이 연구의 목적은 인용 네트워크를 이해하기 쉽게 시각화하는 방법을 살펴보는 것이다. 이를 위하여 계층형 배치를 적용하고 이용자 평가를 수행하였다.</p>
<p>주제어: 인용 분석, 시각화</p>
<h2>Ⅰ. 서 론</h2>${"<p>인용 네트워크는 학문의 흐름을 보여 주는 중요한 자료이다(김민수, 이영희, 2018). 그러나 논문이 많아지면 선이 겹쳐 읽기 어렵다.</p>".repeat(12)}
<h2>참고문헌</h2>
<p class="ref">김민수, 이영희 (2018). 한국어 문서 분류를 위한 단어 표현 학습 방법. 정보과학회논문지, 45(2), 112-120.</p>
<p class="ref">서지훈 (2015). 공공도서관 이용자의 정보 요구와 자료 이용 행태에 영향을 미치는 요인에 관한 실증적 분석. 한국도서관·정보학회지, 46(1), 25-48.</p>
<p class="ref">윤서연, 한지민 (2016). 학술지 인용 분석의 이해. 서울: 가나출판사.</p>
<p class="ref">Garfield, E. (1972). Citation analysis as a tool in journal evaluation. Science, 178(4060), 471-479.</p>`;

/** 글꼴을 포함하지 않고 완성형 코드로 글자를 저장한, 오래된 국문 PDF 방식 */
export function makeLegacyKoreanPdf(): Buffer {
  const lines: [string, number, number][] = [
    ["한국정보처리학회논문지 2018년 4월", 8, 800],
    ["한국어 문서 분류를 위한 단어 표현 학습 방법", 18, 740],
    ["김민수, 이영희", 11, 710],
    ["요 약", 12, 680],
    ["본 논문은 한국어 문서를 분류하기 위하여 단어의 표현을 학습하는 방법을 제안한다.", 10, 660],
    ["1. 서론", 12, 630],
    ["문서 분류는 자연어 처리의 기본적인 문제로 오랫동안 연구되어 왔다.", 10, 610],
    ["한국어는 조사와 어미가 다양하여 띄어쓰기만으로 단어를 나누기 어렵다.", 10, 595],
    ["참고문헌", 12, 560],
    ["[1] 강감찬, \"형태소 분석기의 설계와 구현,\" 정보과학회지, pp. 1-9, 2010.", 10, 540],
    ["[2] 이순신, \"말뭉치를 이용한 품사 부착,\" 정보과학회지, pp. 10-19, 2012.", 10, 525],
    ["[3] 유관순, \"한국어 개체명 인식,\" 정보과학회지, pp. 20-29, 2014.", 10, 510],
  ];
  const content = lines.map(([text, size, y]) => `BT /F1 ${size} Tf 1 0 0 1 60 ${y} Tm <${toEucKrHex(text)}> Tj ET`).join("\n");
  return assemble([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type0 /BaseFont /Batang /Encoding /KSCms-UHC-H /DescendantFonts [6 0 R] >>",
    "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Batang /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 2 >> /DW 1000 /W [1 95 500] /FontDescriptor 7 0 R >>",
    "<< /Type /FontDescriptor /FontName /Batang /Flags 6 /FontBBox [0 -148 1000 859] /ItalicAngle 0 /Ascent 859 /Descent -148 /CapHeight 859 /StemV 80 >>",
  ]);
}

let eucKr: Map<string, string> | null = null;
function toEucKrHex(text: string): string {
  if (!eucKr) {
    const decoder = new TextDecoder("euc-kr");
    eucKr = new Map();
    for (let high = 0xb0; high <= 0xc8; high++)
      for (let low = 0xa1; low <= 0xfe; low++) eucKr.set(decoder.decode(new Uint8Array([high, low])), high.toString(16) + low.toString(16));
  }
  return [...text].map((char) => eucKr!.get(char) ?? char.charCodeAt(0).toString(16).padStart(2, "0")).join("");
}

/** 브라우저 인쇄로 만든 국문 논문. 글꼴이 파일에 포함된다. */
export async function printKoreanPapers(browser: Browser): Promise<{ numbered: Buffer; authorYear: Buffer }> {
  const page = await browser.newPage();
  const print = async (html: string) => {
    await page.setContent(html);
    return page.pdf({ preferCSSPageSize: true });
  };
  const result = { numbered: await print(NUMBERED), authorYear: await print(AUTHOR_YEAR) };
  await page.close();
  return result;
}
