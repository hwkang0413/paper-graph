import { describe, expect, test } from "vitest";
import { compareWorks, prepare, surnameOf, type Work } from "./score.ts";

const work = (title: string | null, authors: string[], year: number | null, ids: Partial<Work> = {}): Work => ({
  title, authors, year, doi: null, arxivId: null, ...ids,
});
const compare = (a: Work, b: Work) => compareWorks(prepare(a), prepare(b));
const gan = work("Generative Adversarial Nets", ["Ian J. Goodfellow", "Yoshua Bengio"], 2014);

test("성을 뽑는다", () => {
  expect(["Oord, A. v. d.", "Aaron van den Oord", "Hyvärinen, A.", "김민수", "Martin Luther King Jr."].map(surnameOf)).toEqual([
    "oord", "oord", "hyvarinen", "김민수", "king",
  ]);
});

describe("같은 논문 판단", () => {
  test.each<[string, Work, string]>([
    ["표기 차이", work("Generative adversarial nets", ["Goodfellow, I."], 2014), "same"],
    ["제목 일부만 같은 다른 논문", work("Conditional generative adversarial nets", ["Mirza, M."], 2014), "different"],
    ["제목을 포함하는 다른 논문", work("Infogan: Interpretable representation learning by information maximizing generative adversarial nets", ["Xi Chen"], 2016), "different"],
    ["제목은 같고 저자가 다름", work("Generative adversarial nets", ["Jane Doe"], 2014), "maybe"],
    ["비슷한 제목과 같은 저자", work("Generative adversarial networks", ["Goodfellow, I."], 2014), "maybe"],
    ["저자를 모르고 연도가 같음", work("Generative adversarial nets", [], 2014), "same"],
    ["제목 없이 저자와 연도가 같음", work(null, ["I. Goodfellow", "Y. Bengio"], 2014), "maybe"],
    ["제목 없이 연도가 다름", work(null, ["I. Goodfellow", "Y. Bengio"], 2015), "different"],
  ])("%s", (_, other, verdict) => {
    expect(compare(gan, other)).toBe(verdict);
    expect(compare(other, gan)).toBe(verdict);
  });
  test("숫자만 다른 제목은 자동으로 연결하지 않는다", () => {
    const part = (n: string) => work(`A theory of citation graphs and their structure, Part ${n}`, ["Kim"], 2020);
    expect(compare(part("I"), part("II"))).toBe("maybe");
    expect(compare(part("I"), part("I"))).toBe("same");
  });
  test("번호가 같으면 제목이 달라도 같은 논문이다", () => {
    expect(compare(work("A", ["X Y"], 2017, { arxivId: "1706.03762" }), work("B", ["Z W"], 2020, { arxivId: "1706.03762" }))).toBe("same");
  });
});
