import "fake-indexeddb/auto";
import { beforeEach, describe, expect, test } from "vitest";
import { PaperGraphDb } from "./db.ts";
import { parseJson, toJson } from "./jsonFile.ts";
import { Repository, type NewReference } from "./repository.ts";

let repository: Repository;
beforeEach(() => {
  repository = new Repository(new PaperGraphDb(crypto.randomUUID()));
});

const cite = (title: string, author = "Kim"): NewReference => ({
  rawText: `${author}. ${title}. 2020.`, title, authors: [author], year: 2020, doi: null, arxivId: null, parsedBy: "rules",
});
const paper = (title: string, author = "Kim") => ({ title, authors: [author], year: 2020 });
const links = async () => {
  const { papers } = await repository.load();
  const name = (id: string) => papers.find((p) => p.id === id)!.title;
  return (await repository.citations()).map((c) => `${name(c.citingId)}>${name(c.citedId)}`).sort();
};
const referenceOf = async (paperId: string) => (await repository.load()).references.find((r) => r.paperId === paperId)!;

describe("인용 관계", () => {
  test("등록 순서와 관계없이 연결하고, 서로 인용해도 된다", async () => {
    await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    expect(await links()).toEqual([]);
    await repository.addPaper(paper("Beta survey"), [cite("Alpha study")]);
    expect(await links()).toEqual(["Alpha study>Beta survey", "Beta survey>Alpha study"]);
  });
  test("삭제한 자동 관계는 다시 비교해도 되살아나지 않고, 되돌릴 수 있다", async () => {
    const a = await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    const b = await repository.addPaper(paper("Beta survey"));
    await repository.removeCitation(a, b);
    await repository.addPaper(paper("Gamma review"));
    expect(await links()).toEqual([]);
    await repository.resetReference((await referenceOf(a)).id);
    expect(await links()).toEqual(["Alpha study>Beta survey"]);
  });
  test("논문을 삭제하면 참고문헌은 미등록으로 돌아가고, 다시 등록하면 연결된다", async () => {
    const a = await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    const b = await repository.addPaper(paper("Beta survey"));
    await repository.addCitation(b, a);
    await repository.deletePaper(b);
    expect((await referenceOf(a)).status).toBe("unregistered");
    expect((await repository.load()).manualCitations).toEqual([]);
    await repository.addPaper(paper("Beta survey"));
    expect(await links()).toEqual(["Alpha study>Beta survey"]);
  });
  test("같은 관계와 자기 인용은 거부하고 아무것도 바꾸지 않는다", async () => {
    const a = await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    const b = await repository.addPaper(paper("Beta survey"));
    await expect(repository.addCitation(a, b)).rejects.toThrow("이미 등록된");
    await expect(repository.addCitation(a, a)).rejects.toThrow("자기 자신");
    expect((await repository.load()).manualCitations).toEqual([]);
  });
  test("미등록 참고문헌을 논문으로 등록한다", async () => {
    const a = await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    await repository.registerReference((await referenceOf(a)).id);
    expect(await links()).toEqual(["Alpha study>Beta survey"]);
  });
  test("같은 논문이 둘이면 연결하지 않고 확인을 요청한다", async () => {
    const a = await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    await repository.addPaper(paper("Beta survey"));
    await repository.addPaper(paper("Beta survey"));
    const reference = await referenceOf(a);
    expect([reference.status, reference.candidateIds.length]).toEqual(["review", 2]);
  });
});

test("합칠 때 사용자가 고친 항목과 정한 참고문헌을 지킨다", async () => {
  const a = await repository.addPaper({ title: "Alpha study", authors: [], year: null }, [cite("Beta survey"), cite("Old one")]);
  await repository.updatePaper(a, { title: "알파 연구", memo: "메모" });
  await repository.ignoreReference((await referenceOf(a)).id);
  const ignored = (await repository.load()).references.find((r) => r.decidedByUser)!;
  await repository.mergePaper(a, { title: "Alpha study", authors: ["Kim"], year: 2020 }, [cite("Beta survey"), cite("Old one"), cite("New one")]);
  const { papers, references } = await repository.load();
  expect(papers[0]).toMatchObject({ title: "알파 연구", memo: "메모", authors: ["Kim"], year: 2020 });
  expect(references).toHaveLength(3);
  expect(references.find((r) => r.id === ignored.id)?.status).toBe("ignored");
});

describe("JSON 파일", () => {
  test("내보낸 파일을 불러오면 같은 데이터가 된다", async () => {
    await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    await repository.addPaper(paper("Beta survey"));
    const before = await repository.load();
    const other = new Repository(new PaperGraphDb(crypto.randomUUID()));
    await other.replaceAll(parseJson(toJson(before)));
    expect(await other.load()).toEqual(before);
  });
  test("잘못된 곳의 위치를 알린다", async () => {
    const a = await repository.addPaper(paper("Alpha study"), [cite("Beta survey")]);
    const library = await repository.load();
    expect(() => parseJson("{")).toThrow("JSON 형식이 아닙니다");
    expect(() => parseJson(toJson({ ...library, papers: [{ ...library.papers[0]!, year: "2020" as never }] }))).toThrow("papers[0].year");
    expect(() => parseJson(toJson({ ...library, manualCitations: [{ id: "x", citingId: a, citedId: "없음" }] }))).toThrow("manualCitations[0].citedId: 없는 논문");
  });
});
