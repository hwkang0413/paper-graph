import { repository } from "../services.ts";

const PREFIX = "paper-graph-memo:";

/** 입력하는 즉시 임시본을 남긴다. 저장되기 전에 창이 닫혀도 다음에 열 때 되살린다. */
export function keepDraft(paperId: string, memo: string): void {
  try {
    localStorage.setItem(PREFIX + paperId, memo);
  } catch {
    // 임시본을 남길 공간이 없어도 곧 정식으로 저장된다.
  }
}

export async function saveMemo(paperId: string, memo: string): Promise<void> {
  await repository.updatePaper(paperId, { memo });
  // 저장하는 사이에 더 입력했으면 새 임시본을 남겨 둔다.
  if (localStorage.getItem(PREFIX + paperId) === memo) localStorage.removeItem(PREFIX + paperId);
}

/** 지난번에 저장하지 못한 메모를 저장한다. 삭제된 논문의 임시본은 버린다. */
export async function recoverMemos(): Promise<void> {
  const ids = Object.keys(localStorage).flatMap((key) => (key.startsWith(PREFIX) ? [key.slice(PREFIX.length)] : []));
  if (ids.length === 0) return;
  const existing = new Set((await repository.load()).papers.map((paper) => paper.id));
  for (const id of ids) {
    if (existing.has(id)) await saveMemo(id, localStorage.getItem(PREFIX + id) ?? "");
    else localStorage.removeItem(PREFIX + id);
  }
}
