import { describe, expect, test } from "vitest";
import { extractPaper, ScannedPdfError } from "./extractPaper.ts";
import { findArxivId, findDoi, yearFromArxivId } from "./identifiers.ts";
import { collectWords, joinLines } from "./joinLines.ts";
import type { PageText } from "./pdfText.ts";
import { buildLines, composeAccents, type Line } from "./readingOrder.ts";
import { splitReferences } from "./splitReferences.ts";

const line = (text: string, x = 100, y = 0, height = 10, page = 1): Line => ({
  text, x, y, height, page, right: x + 200, pageWidth: 600, inMargin: false,
});
const texts = (entries: Line[][]) => entries.map((entry) => entry.map((l) => l.text).join(" "));

describe("식별자", () => {
  test("DOI 끝의 문장 부호를 뗀다", () => {
    expect(findDoi("https://doi.org/10.1109/CVPR.2016.90.")).toBe("10.1109/cvpr.2016.90");
    expect(findDoi("(doi:10.1016/S0364-0213(99)00005-6)")).toBe("10.1016/s0364-0213(99)00005-6");
    expect(findDoi("pages 10.5/3")).toBeNull();
  });
  test("여러 표기의 arXiv 번호를 찾는다", () => {
    expect(findArxivId("arXiv preprint arXiv:1610.10099v2, 2017")).toBe("1610.10099");
    expect(findArxivId("CoRR, abs/1606.03657, 2016")).toBe("1606.03657");
    expect(findArxivId("https://arxiv.org/abs/hep-th/9901001")).toBe("hep-th/9901001");
    expect(findArxivId("pages 1234.56789")).toBeNull();
  });
  test("arXiv 번호에서 연도를 얻는다", () => {
    expect(yearFromArxivId("1706.03762")).toBe(2017);
    expect(yearFromArxivId("hep-th/9901001")).toBe(1999);
    expect(yearFromArxivId("1799.00001")).toBeNull();
  });
});

describe("줄 잇기", () => {
  test("잘린 단어는 붙이고 원래 있던 하이픈은 남긴다", () => {
    const words = collectWords(["an attention-based model"]);
    expect(joinLines(["image recog-", "nition with attention-", "based models"], words)).toBe("image recognition with attention-based models");
  });
  test("줄이 바뀐 DOI 주소를 잇는다", () => {
    expect(joinLines(["URL https://doi.org/10.", "1177/2053951718819569."], new Set())).toBe("URL https://doi.org/10.1177/2053951718819569.");
  });
  test("따로 기록된 악센트를 합친다", () => {
    expect(composeAccents("Bj¨ orn Universit´e")).toBe("Björn Université");
  });
});

describe("참고문헌 분리", () => {
  test("번호 순서에 맞지 않는 숫자는 새 항목으로 보지 않는다", () => {
    const { method, entries } = splitReferences(["[1] A. One.", "[2] B. Two, vol.", "[7] continued", "[3] C. Three."].map((t) => line(t)));
    expect(method).toBe("number");
    expect(texts(entries)).toEqual(["[1] A. One.", "[2] B. Two, vol. [7] continued", "[3] C. Three."]);
  });
  test("한두 개뿐이면 첫 줄이 1번일 때만 인정한다", () => {
    expect(texts(splitReferences([line("[1] A. One."), line("cont"), line("[2] B. Two.")]).entries)).toEqual(["[1] A. One. cont", "[2] B. Two."]);
    expect(splitReferences([line("Thanks to all."), line("[1] A. One.")]).entries).toEqual([]);
  });
  test("약칭 방식", () => {
    const { method, entries } = splitReferences(["[VLL+10] Vincent.", "more", "[Row98] Roweis.", "[oR16] Regensburg."].map((t) => line(t)));
    expect(method).toBe("label");
    expect(entries).toHaveLength(3);
  });
  test("내어쓰기 방식은 단마다 왼쪽 끝을 따로 구한다", () => {
    const { method, entries } = splitReferences([
      line("Abadi, M.", 55), line("cont", 65), line("Bengio, Y.", 55), line("cont", 65),
      line("cont", 317), line("Chen, X.", 307), line("cont", 317),
    ]);
    expect(method).toBe("indent");
    expect(texts(entries)).toEqual(["Abadi, M. cont", "Bengio, Y. cont cont", "Chen, X. cont"]);
  });
  test("국문 참고문헌을 줄 간격으로 나눈다", () => {
    const { method, entries } = splitReferences([
      line("김민수 (2021). 문서 분류", 100, 700), line("연구. 학회지.", 100, 688), line("이영희 (2020). 추천", 100, 668),
      line("시스템. 학회지.", 100, 656), line("박철수 (2019). 시각화", 100, 636), line("기법. 학회지.", 100, 624),
    ]);
    expect(method).toBe("gap");
    expect(entries).toHaveLength(3);
  });
});

describe("줄 잇기", () => {
  test("단어 중간에서 줄이 바뀐 국문은 문서에 있는 단어일 때만 붙인다", () => {
    const words = collectWords(["실증적 분석의 이해", "학습 방법"]);
    expect(joinLines(["요인에 관한 실증적 분", "석과 학", "습 방법", "연구"], words)).toBe("요인에 관한 실증적 분 석과 학습 방법 연구");
    expect(joinLines(["실증적 분", "석"], words)).toBe("실증적 분석");
  });
});

describe("논문 전체", () => {
  const page = (rows: [string, number, number, number][], number = 1): PageText => ({
    number, width: 600, height: 800,
    items: rows.map(([str, x, y, height]) => ({ str, x, y, height, width: str.length * height * 0.5, rotated: false })),
  });

  test("앞에 섞인 다른 글의 참고문헌은 무시하고 부록 앞에서 끝낸다", () => {
    const paper = extractPaper([
      page([
        ["References", 100, 700, 10], ["[1] Old one.", 100, 690, 8], ["[2] Old two.", 100, 680, 8], ["[3] Old three.", 100, 670, 8], ["[4] Old four.", 100, 660, 8],
        ["A Study of Citation Graphs", 100, 600, 20], ["Jane Doe", 100, 570, 10], ["Abstract", 100, 550, 12], ["We study citation graphs in detail.", 100, 535, 10],
        ["1 Introduction", 100, 510, 12], ["Text of the paper.", 100, 490, 10],
        ["참고문헌", 100, 400, 12], ["[1] New one.", 100, 380, 9], ["[2] New two.", 100, 370, 9], ["[3] New three.", 100, 360, 9],
        ["Appendix", 100, 330, 12], ["Extra text.", 100, 310, 9],
      ]),
    ]);
    expect(paper.header.title).toBe("A Study of Citation Graphs");
    expect(paper.header.abstract).toBe("We study citation graphs in detail.");
    expect(paper.references.map((r) => r.rawText)).toEqual(["[1] New one.", "[2] New two.", "[3] New three."]);
  });
  test.each(["초 록", "요약", "[국문요약]", "<초록>"])("국문 논문의 초록 제목 %s", (heading) => {
    const { header } = extractPaper([
      page([
        ["한국문헌정보학회지, 53(2), 2019", 300, 720, 8], ["인용 네트워크 시각화", 100, 600, 20], ["박 철 수", 100, 570, 10], [heading, 100, 550, 12],
        ["이 연구의 목적은 배치 방법을 살펴보는 것이다.", 100, 535, 10], ["주제어: 인용, 배치", 100, 515, 10], ["Ⅰ. 서 론", 100, 490, 12], ["본문의 내용이 이어진다.", 100, 470, 10],
      ]),
    ]);
    expect(header).toMatchObject({ title: "인용 네트워크 시각화", headerText: "박 철 수", abstract: "이 연구의 목적은 배치 방법을 살펴보는 것이다.", year: 2019 });
  });
  test("2단 편집에서 옆 단의 같은 높이 줄과 섞지 않는다", () => {
    expect(buildLines(page([["left column", 50, 500, 10], ["right column", 320, 500, 10]]))).toHaveLength(2);
  });
  test("글자가 없는 스캔본은 이유를 알린다", () => {
    expect(() => extractPaper([page([["1", 300, 30, 10]])])).toThrow(ScannedPdfError);
  });
});
