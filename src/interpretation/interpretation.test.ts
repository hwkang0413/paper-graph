import { afterEach, describe, expect, test, vi } from "vitest";
import { OllamaInterpreter } from "./ollama.ts";
import { parseReferenceByRules, rulesInterpreter } from "./rules.ts";
import { findUnsupported } from "./verify.ts";

describe("규칙 기반 해석", () => {
  test.each([
    ["[1] Jimmy Lei Ba, Jamie Ryan Kiros, and Geoffrey E Hinton. Layer normalization. arXiv preprint arXiv:1607.06450, 2016.", "Layer normalization", 3, 2016],
    ["Bengio, Y., Ducharme, R., and Jauvin, C. A neural probabilistic language model. JMLR, 3:1137–1155, 2003.", "A neural probabilistic language model", 3, 2003],
    ["Liu, H., Dacon, J., and Tang, J. (2019). Does gender matter? towards fairness in dialogue systems. arXiv.", "Does gender matter? towards fairness in dialogue systems", 3, 2019],
    ["[HNA+17] Hassan Kianinejad, Md. Mostofa Ali Patwary, and Yanqi Zhou. Deep learning scaling is predictable, empirically. 2017.", "Deep learning scaling is predictable, empirically", 3, 2017],
    ["Oord, A. v. d., Li, Y., and Vinyals, O. Representation learning. arXiv:1807.03748, 2018.", "Representation learning", 3, 2018],
    ["[54] Lars M. Mescheder. On the convergence properties of GAN training. CoRR, abs/1801.04406, 2018. 3, 12", "On the convergence properties of GAN training", 1, 2018],
    ["9. G. E. Hinton, S. Osindero, Y. W. Teh, Neural Comput. 18, 1527 (2006).", null, 3, 2006],
    ["[7] 정하늘, 최바다, \"인용 관계 분석을 이용한 연구 동향 시각화,\" 한국정보처리학회 논문지, 제9권, pp. 45-52, 2020.", "인용 관계 분석을 이용한 연구 동향 시각화", 2, 2020],
    ["홍길동 (2018), 「학술 정보 검색 시스템의 평가」, 『한국문헌정보학회지』, 52(1), 101-120.", "학술 정보 검색 시스템의 평가", 1, 2018],
    ["김민수, 이영희, 박철수. (2021). 딥러닝 기반 문서 분류 연구. 정보과학회논문지, 48(3), 215-223.", "딥러닝 기반 문서 분류 연구", 3, 2021],
  ])("%s", (raw, title, authorCount, year) => {
    const fields = parseReferenceByRules(raw);
    expect(fields.title).toBe(title);
    expect(fields.authors).toHaveLength(authorCount);
    expect(fields.year).toBe(year);
  });
});

test("국문 논문의 저자에서 소속과 직함을 빼고, 띄어 쓴 이름을 붙인다", async () => {
  expect(await rulesInterpreter.parseAuthors("", "박 철 수* · 최 지 우**\n* 가나대학교 문헌정보학과 교수\n** 다라대학교 강사")).toEqual(["박철수", "최지우"]);
  expect(await rulesInterpreter.parseAuthors("", "홍길동(한국대학교 교수), 남궁민수(가나연구원)\nJane Doe and John A. Smith")).toEqual(["홍길동", "남궁민수", "Jane Doe", "John A. Smith"]);
});

test("원문에 없는 글자를 찾아낸다", () => {
  const raw = "정하늘, 최바다. 인용 관계 분석. 2020.";
  expect(findUnsupported({ title: "인용 관계 분석", authors: ["정하늘", "최바다"], year: 2020 }, raw)).toEqual([]);
  expect(findUnsupported({ title: "인용 분석", authors: ["정 Harlen", "최바다"], year: 2021 }, raw)).toEqual(["title", "authors", "year"]);
});

describe("Ollama 호출", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (content: string, status = 200) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: { content } }), { status })));

  test("응답을 정리하고 연도는 원문에서 찾는다", async () => {
    reply('{"title":" Adam ","authors":["D. Kingma","and J. Ba*","et al."]}');
    expect(await new OllamaInterpreter().parseReference("D. Kingma and J. Ba. Adam. 2015.")).toEqual({
      title: "Adam", authors: ["D. Kingma", "J. Ba"], year: 2015,
    });
  });
  test("형식이 틀린 응답과 서버 오류는 예외로 알린다", async () => {
    reply('{"title":3}');
    await expect(new OllamaInterpreter().parseReference("x")).rejects.toThrow();
    reply("", 500);
    await expect(new OllamaInterpreter().parseReference("x")).rejects.toThrow("Ollama 요청 실패 (500)");
  });
});
