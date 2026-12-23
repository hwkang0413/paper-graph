import { expect, test } from "vitest";
import { roundedPath, wrapText } from "./geometry.ts";

const measure = (text: string) => text.length;

test("제목을 두 줄로 나누고 넘치면 줄인다", () => {
  expect(wrapText("Attention Is All", 20, 2, measure)).toEqual(["Attention Is All"]);
  expect(wrapText("Attention Is All You Need", 14, 2, measure)).toEqual(["Attention Is", "All You Need"]);
  expect(wrapText("High-Resolution Image Synthesis with Latent Diffusion Models", 16, 2, measure)).toEqual(["High-Resolution", "Image Synthesis…"]);
  expect(wrapText("띄어쓰기없는아주긴제목입니다", 6, 2, measure)).toEqual(["띄어쓰기없는", "아주긴제목…"]);
  expect(wrapText("", 10, 2, measure)).toEqual([]);
});

test("짧은 선분에서도 경로가 되돌아가지 않는다", () => {
  expect(roundedPath([{ x: 0, y: 0 }, { x: 0, y: 4 }, { x: 20, y: 4 }])).toBe("M0 0L0 2Q0 4 7 4L20 4");
});
