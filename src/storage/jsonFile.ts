import { librarySchema, type Library } from "../domain/schema.ts";

export function toJson(library: Library): string {
  return JSON.stringify(library, null, 2);
}

/** 파일 내용을 검사한다. 잘못된 곳이 있으면 위치를 담은 오류를 던진다. */
export function parseJson(content: string): Library {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (error) {
    throw new Error(`JSON 형식이 아닙니다. (${error instanceof Error ? error.message : error})`);
  }
  const result = librarySchema.safeParse(data);
  if (result.success) return result.data;
  const issues = result.error.issues.slice(0, 5).map((issue) => `${formatPath(issue.path)}: ${issue.message}`);
  const rest = result.error.issues.length - issues.length;
  throw new Error(["파일에 잘못된 내용이 있습니다.", ...issues, ...(rest > 0 ? [`그 외 ${rest}곳`] : [])].join("\n"));
}

function formatPath(path: PropertyKey[]): string {
  if (path.length === 0) return "파일 전체";
  return path.map((key, i) => (typeof key === "number" ? `[${key}]` : `${i > 0 ? "." : ""}${String(key)}`)).join("");
}
