import { repository } from "../services.ts";
import { parseJson, toJson } from "../storage/jsonFile.ts";
import { confirm, notify } from "./dialogs/ask.ts";

export async function exportLibrary(): Promise<void> {
  const blob = new Blob([toJson(await repository.load())], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  link.download = `paper-graph-${date}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function importLibrary(file: File): Promise<void> {
  try {
    const library = parseJson(await file.text());
    const { papers } = await repository.load();
    if (papers.length > 0) {
      const agreed = await confirm(
        "지금 데이터를 파일의 내용으로 바꿀까요?",
        [`${file.name}: 논문 ${library.papers.length}편`, `지금 등록된 논문 ${papers.length}편과 메모는 모두 사라집니다. 필요하면 먼저 내보내 주세요.`],
        "바꾸기",
        "danger",
      );
      if (!agreed) return;
    }
    await repository.replaceAll(library);
  } catch (error) {
    await notify("파일을 불러오지 못했습니다", [...(error instanceof Error ? error.message : String(error)).split("\n"), "지금 데이터는 바뀌지 않았습니다."]);
  }
}

export async function clearLibrary(): Promise<void> {
  const agreed = await confirm("모든 데이터를 삭제할까요?", ["등록한 논문, 인용 관계, 메모가 모두 사라지며 되돌릴 수 없습니다.", "필요하면 먼저 내보내 주세요."], "모두 삭제", "danger");
  if (agreed) await repository.clear();
}
