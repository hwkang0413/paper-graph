import "fake-indexeddb/auto";
import { beforeEach, expect, test, vi } from "vitest";
import type { PageText } from "../extraction/pdfText.ts";
import { CombinedInterpreter } from "../interpretation/interpretPaper.ts";
import type { Interpreter } from "../interpretation/interpreter.ts";
import { PaperGraphDb } from "../storage/db.ts";
import { Repository } from "../storage/repository.ts";
import type { DuplicateChoice, ImportDeps } from "./pipeline.ts";
import { ImportQueue } from "./queue.ts";

const pageOf = (title: string, references: string[]): PageText[] => {
  const rows: [string, number][] = [[title, 20], ["Jane Doe", 10], ["Abstract", 12], ["This paper studies a topic in enough detail.", 10], ["References", 12], ...references.map((r, i): [string, number] => [`[${i + 1}] ${r}`, 9])];
  return [{ number: 1, width: 600, height: 800, items: rows.map(([str, height], i) => ({ str, x: 100, y: 700 - i * 20, height, width: str.length * height * 0.5, rotated: false })) }];
};
const documents: Record<string, PageText[]> = {
  "a.pdf": pageOf("Alpha study of graphs", ["Jane Doe. Beta survey of trees. 2020.", "John Roe. Unknown work one. 2019.", "John Roe. Unknown work two. 2018."]),
  "b.pdf": pageOf("Beta survey of trees", ["John Roe. Unknown work one. 2019.", "John Roe. Unknown work two. 2018.", "John Roe. Unknown work three. 2017."]),
  "scan.pdf": [{ number: 1, width: 600, height: 800, items: [] }],
};
const file = (name: string) => ({ name, arrayBuffer: async () => new TextEncoder().encode(name).buffer as ArrayBuffer });

let repository: Repository;
let deps: ImportDeps;
let choice: DuplicateChoice;
beforeEach(() => {
  repository = new Repository(new PaperGraphDb(crypto.randomUUID()));
  choice = "merge";
  deps = {
    readPages: async (data) => documents[new TextDecoder().decode(data)]!,
    createInterpreter: () => new CombinedInterpreter(null),
    repository,
    onDuplicate: vi.fn(async () => choice),
  };
});

test("한 파일이 실패해도 나머지를 처리하고 이유를 남긴다", async () => {
  const queue = new ImportQueue(deps);
  await queue.add([file("a.pdf"), file("scan.pdf"), file("b.pdf")]);
  expect(queue.getSnapshot().map((item) => item.state)).toEqual(["review", "failed", "review"]);
  expect(queue.getSnapshot()[1]!.messages[0]).toContain("스캔한 이미지");
  expect(queue.getSnapshot()[0]!.messages).toEqual([expect.stringContaining("규칙 기반으로 분석"), "발행 연도를 찾지 못했습니다."]);
  expect(await repository.citations()).toHaveLength(1);
});

test("같은 논문을 다시 넣으면 묻고, 선택에 따라 처리한다", async () => {
  const queue = new ImportQueue(deps);
  await queue.add([file("a.pdf"), file("a.pdf")]);
  expect(deps.onDuplicate).toHaveBeenCalledOnce();
  expect((await repository.load()).papers).toHaveLength(1);
  expect((await repository.load()).references).toHaveLength(3);
  choice = "skip";
  await queue.add([file("a.pdf")]);
  expect(queue.getSnapshot().at(-1)!.state).toBe("skipped");
  choice = "separate";
  await queue.add([file("a.pdf")]);
  expect((await repository.load()).papers).toHaveLength(2);
});

test("처리 중 취소하면 그 파일은 저장하지 않고 다음 파일로 넘어간다", async () => {
  const queue = new ImportQueue(deps);
  const read = deps.readPages;
  deps.readPages = async (data, signal) => {
    const pages = await read(data, signal);
    if (pages === documents["a.pdf"]) queue.cancel(queue.getSnapshot()[0]!.id);
    return pages;
  };
  await queue.add([file("a.pdf"), file("b.pdf")]);
  expect(queue.getSnapshot().map((item) => item.state)).toEqual(["cancelled", "review"]);
  expect((await repository.load()).papers.map((p) => p.title)).toEqual(["Beta survey of trees"]);
});

test("LLM은 의심스러운 참고문헌에만 쓰고, 실패하면 규칙 기반으로 대신한다", async () => {
  const parseReference = vi.fn(async () => ({ title: "Parallel Distributed Processing", authors: ["P. Smolensky"], year: 1986 }));
  const llm: Interpreter = { parseReference, parseAuthors: async () => { throw new Error("연결 끊김"); } };
  const interpreter = new CombinedInterpreter(llm);
  expect((await interpreter.parseReference("Jane Doe. Beta survey of trees. 2020.")).parsedBy).toBe("rules");
  expect(parseReference).not.toHaveBeenCalled();
  const odd = "P. Smolensky, Parallel Distributed Processing, D. E. Rumelhart, Eds. (MIT Press, Cambridge, 1986), pp. 194–281.";
  expect(await interpreter.parseReference(odd)).toMatchObject({ parsedBy: "llm", authors: ["P. Smolensky"] });
  parseReference.mockResolvedValueOnce({ title: "지어낸 제목", authors: ["P. Smolensky"], year: 1986 });
  expect((await interpreter.parseReference(odd)).parsedBy).toBe("rules");
  expect(await interpreter.parseAuthors("T", "Jane Doe")).toEqual({ authors: ["Jane Doe"], parsedBy: "rules" });
  expect(interpreter.llmFailure).toBe("연결 끊김");
});
