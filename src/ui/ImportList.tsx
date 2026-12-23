import { useSyncExternalStore } from "react";
import type { ImportState } from "../importing/queue.ts";
import { importQueue } from "../services.ts";
import { useViewStore } from "./store.ts";

const LABELS: Record<ImportState, string> = {
  waiting: "대기 중",
  running: "분석 중",
  done: "완료",
  review: "확인 필요",
  skipped: "넣지 않음",
  failed: "실패",
  cancelled: "취소함",
};

export function ImportList() {
  const items = useSyncExternalStore(importQueue.subscribe, importQueue.getSnapshot);
  const select = useViewStore((state) => state.select);
  if (items.length === 0) return null;
  const busy = items.some(({ state }) => state === "waiting" || state === "running");
  return (
    <section className="import-list" aria-label="파일 가져오기">
      <header>
        <strong>{busy ? "논문 분석 중" : "분석이 끝났습니다"}</strong>
        <button type="button" onClick={() => (busy ? importQueue.cancelAll() : importQueue.clearFinished())}>{busy ? "모두 취소" : "닫기"}</button>
      </header>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            {item.paperId ? (
              <button type="button" className="link import-name" title={item.fileName} onClick={() => select(item.paperId)}>{item.fileName}</button>
            ) : (
              <span className="import-name" title={item.fileName}>{item.fileName}</span>
            )}
            <span className={`import-state import-${item.state}`}>
              {LABELS[item.state]}
              {item.state === "running" && ` ${Math.round(item.progress * 100)}%`}
            </span>
            {item.messages.map((message) => <p key={message}>{message}</p>)}
          </li>
        ))}
      </ul>
    </section>
  );
}
