import { expect, test } from "vitest";
import { buildCitations } from "./citations.ts";
import type { Reference } from "./types.ts";

const reference = (paperId: string, linkedPaperId: string | null, status: Reference["status"] = "linked") =>
  ({ paperId, linkedPaperId, status }) as Reference;

test("연결된 참고문헌과 직접 추가한 관계를 합치고 중복과 자기 인용을 뺀다", () => {
  const citations = buildCitations(
    [reference("a", "b"), reference("a", "b"), reference("a", "a"), reference("a", "c", "ignored"), reference("b", "a")],
    [{ id: "1", citingId: "a", citedId: "b" }, { id: "2", citingId: "c", citedId: "a" }],
  );
  expect(citations.map((c) => `${c.citingId}>${c.citedId}:${c.origin}`)).toEqual(["a>b:reference", "b>a:reference", "c>a:manual"]);
});
