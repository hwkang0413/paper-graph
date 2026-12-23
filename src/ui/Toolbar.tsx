import { useRef, type ReactNode } from "react";
import type { OllamaStatus } from "../interpretation/ollama.ts";
import { useSettings } from "../settings.ts";
import { clearLibrary, exportLibrary, importLibrary } from "./dataFile.ts";
import { describeStatus } from "./settings/LlmSettings.tsx";
import { useViewStore } from "./store.ts";

interface Props {
  hasPapers: boolean;
  reviewCount: number;
  llmStatus: OllamaStatus | null;
  onOpenReview(): void;
  onOpenSettings(): void;
  onCreatePaper(): void;
  onOpenFiles(): void;
}

export function Toolbar({ hasPapers, reviewCount, llmStatus, onOpenReview, onOpenSettings, onCreatePaper, onOpenFiles }: Props) {
  const { direction, hideCrossings, setDirection, setHideCrossings } = useViewStore();
  const llm = describeStatus(useSettings((state) => state.useLlm), llmStatus);
  const jsonInput = useRef<HTMLInputElement>(null);
  return (
    <header className="toolbar">
      <h1>Paper Graph</h1>
      <Options label="그래프 방향" value={direction} options={[["vertical", "세로"], ["horizontal", "가로"]]} onChange={setDirection} />
      <Options
        label="선 표시"
        value={hideCrossings ? "planar" : "all"}
        options={[["all", "모든 선"], ["planar", "교차 없이"]]}
        onChange={(value) => setHideCrossings(value === "planar")}
      />
      <span className="spacer" />
      {reviewCount > 0 && (
        <button type="button" className="review-button" onClick={onOpenReview}>확인 필요 <b>{reviewCount}</b></button>
      )}
      <button type="button" onClick={onOpenSettings}>
        <i className={`dot dot-${llm.tone}`} />로컬 LLM: {llm.label}
      </button>
      <Menu label="데이터">
        <button type="button" onClick={onCreatePaper}>논문 직접 추가</button>
        <button type="button" disabled={!hasPapers} onClick={() => void exportLibrary()}>JSON으로 내보내기</button>
        <button type="button" onClick={() => jsonInput.current?.click()}>JSON 불러오기</button>
        <button type="button" className="danger" disabled={!hasPapers} onClick={() => void clearLibrary()}>모든 데이터 삭제</button>
      </Menu>
      <input
        ref={jsonInput}
        type="file"
        accept="application/json,.json"
        hidden
        data-testid="json-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importLibrary(file);
        }}
      />
      <button type="button" className="primary" onClick={onOpenFiles}>PDF 추가</button>
    </header>
  );
}

function Menu({ label, children }: { label: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const close = () => details.current?.removeAttribute("open");
  return (
    <details
      ref={details}
      className="menu"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest(".menu-items button")) close();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !details.current?.open) return;
        event.stopPropagation();
        close();
      }}
    >
      <summary>{label}</summary>
      <div className="menu-items">{children}</div>
    </details>
  );
}

interface OptionsProps<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  onChange(value: T): void;
}

function Options<T extends string>({ label, value, options, onChange }: OptionsProps<T>) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{text}</button>
      ))}
    </div>
  );
}
