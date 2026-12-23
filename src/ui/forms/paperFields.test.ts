import { expect, test } from "vitest";
import { changedValues, readFields, toFields, type PaperValues } from "./paperFields.ts";

const paper: PaperValues = { title: "T", authors: ["A", "B"], year: 2020, venue: null, doi: null, arxivId: null, abstract: null };

test("주소로 붙여 넣은 DOI와 arXiv 번호를 정리한다", () => {
  const result = readFields({ ...toFields(paper), doi: "https://doi.org/10.1038/Nature14539", arxivId: "https://arxiv.org/abs/1706.03762v7", authors: " A \n\nB\n" });
  expect(result).toEqual({ values: { ...paper, doi: "10.1038/nature14539", arxivId: "1706.03762" } });
  expect(readFields({ ...toFields(paper), arxivId: "1706.03762" })).toMatchObject({ values: { arxivId: "1706.03762" } });
});

test("잘못된 항목마다 이유를 알린다", () => {
  const result = readFields({ ...toFields(null), year: "20", doi: "abc", arxivId: "abc" });
  expect("errors" in result && Object.keys(result.errors)).toEqual(["title", "year", "doi", "arxivId"]);
});

test("바뀐 항목만 골라낸다", () => {
  expect(changedValues(paper, { ...paper, authors: ["A", "B"], year: 2021 })).toEqual({ year: 2021 });
});
