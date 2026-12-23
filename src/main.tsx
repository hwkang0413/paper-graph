import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { recoverMemos } from "./ui/memo.ts";
import "./ui/styles.css";

// 상세 패널이 옛 메모를 보여 주지 않도록 먼저 되살린다. 실패하면 임시본이 남아 다음에 다시 시도한다.
await recoverMemos().catch((error: unknown) => console.error("메모를 되살리지 못했습니다.", error));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
