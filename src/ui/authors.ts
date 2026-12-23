import type { Paper } from "../domain/types.ts";

/** 화면에 쓰는 짧은 저자와 연도. 예: "Vaswani 외 · 2017" */
export function shortAuthors({ authors, year }: Pick<Paper, "authors" | "year">): string {
  return [surnameOnly(authors), year ?? "연도 미상"].filter(Boolean).join(" · ");
}

function surnameOnly(authors: string[]): string {
  const first = authors[0];
  if (!first) return "";
  const surname = first.includes(",") ? first.split(",")[0]! : /^[가-힣\s]+$/.test(first) ? first : first.trim().split(/\s+/).at(-1)!;
  return authors.length > 1 ? `${surname} 외` : surname;
}
