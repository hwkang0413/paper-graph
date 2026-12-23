import { useEffect, useMemo, useRef, useState } from "react";
import { buildCitations } from "./domain/citations.ts";
import type { Library } from "./domain/schema.ts";
import { exampleLibrary } from "./examples/deepLearning.ts";
import { importQueue, repository } from "./services.ts";
import { ask } from "./ui/dialogs/ask.ts";
import { QuestionHost } from "./ui/dialogs/QuestionHost.tsx";
import type { PaperValues } from "./ui/forms/paperFields.ts";
import { PaperForm } from "./ui/forms/PaperForm.tsx";
import { GraphView } from "./ui/graph/GraphView.tsx";
import { useLayout } from "./ui/graph/useLayout.ts";
import { ImportList } from "./ui/ImportList.tsx";
import { PaperPanel } from "./ui/panels/PaperPanel.tsx";
import { Panel } from "./ui/panels/Panel.tsx";
import { countReviews, ReviewPanel } from "./ui/panels/ReviewPanel.tsx";
import { LlmSettings } from "./ui/settings/LlmSettings.tsx";
import { useOllamaStatus } from "./ui/settings/useOllamaStatus.ts";
import { useViewStore } from "./ui/store.ts";
import { Toolbar } from "./ui/Toolbar.tsx";
import { useAction } from "./ui/useAction.ts";
import { useLibrary } from "./ui/useLibrary.ts";

export function App() {
  const state = useLibrary();
  const { selectedId, select } = useViewStore();
  const { status, refresh } = useOllamaStatus();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [sidePanel, setSidePanel] = useState<"review" | "create" | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 입력하는 중에 눌러 패널이 닫히고 내용이 사라지는 일을 막는다.
      const isTyping = event.target instanceof Element && event.target.matches("input, textarea, select");
      if (event.key === "Escape" && !isTyping) select(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [select]);

  const library = state.state === "ready" ? state.library : null;
  const selected = library?.papers.find((paper) => paper.id === selectedId);
  const addFiles = (files: Iterable<File>) => {
    void refresh();
    void importQueue.add([...files]);
  };
  const openFiles = () => fileInput.current?.click();
  const openPanel = (panel: "review" | "create") => {
    select(null);
    setSidePanel(panel);
  };

  return (
    <div
      className="app"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        addFiles(event.dataTransfer.files);
      }}
    >
      <Toolbar
        hasPapers={(library?.papers.length ?? 0) > 0}
        reviewCount={library ? countReviews(library) : 0}
        llmStatus={status}
        onOpenReview={() => openPanel("review")}
        onOpenSettings={() => {
          void refresh();
          setSettingsOpen(true);
        }}
        onCreatePaper={() => openPanel("create")}
        onOpenFiles={openFiles}
      />
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        data-testid="pdf-input"
        onChange={(event) => {
          addFiles(event.target.files ?? []);
          event.target.value = "";
        }}
      />

      <main>
        <div className="stage">
          <div className="canvas">
            {state.state === "loading" && <p className="notice">불러오는 중…</p>}
            {state.state === "error" && <p className="notice" role="alert">저장된 데이터를 열지 못했습니다. {state.message}</p>}
            {library && (library.papers.length > 0 ? <Graph library={library} /> : <Empty onOpenFiles={openFiles} />)}
          </div>
          <ImportList />
        </div>
        {library && selected ? (
          <PaperPanel key={selected.id} paper={selected} library={library} />
        ) : library && sidePanel === "review" ? (
          <ReviewPanel library={library} onClose={() => setSidePanel(null)} />
        ) : sidePanel === "create" ? (
          <CreatePanel onClose={() => setSidePanel(null)} />
        ) : null}
        {dragging && <div className="drop-hint">여기에 놓으면 논문을 분석합니다</div>}
      </main>

      {settingsOpen && <LlmSettings status={status} onRefresh={() => void refresh()} onClose={() => setSettingsOpen(false)} />}
      <QuestionHost />
    </div>
  );
}

function Graph({ library }: { library: Library }) {
  const direction = useViewStore((state) => state.direction);
  const citations = useMemo(() => buildCitations(library.references, library.manualCitations), [library]);
  const { layout, computing, error } = useLayout(library.papers, citations, direction);
  return (
    <>
      {layout && layout.nodes.length > 0 && <GraphView papers={library.papers} layout={layout} />}
      {computing && <p className="computing" role="status">배치 계산 중…</p>}
      {error && <p className="notice" role="alert">그래프를 배치하지 못했습니다. {error}</p>}
    </>
  );
}

function CreatePanel({ onClose }: { onClose(): void }) {
  const select = useViewStore((state) => state.select);
  const { error, run } = useAction();
  const create = (values: PaperValues) =>
    run(async () => {
      const existing = await repository.findDuplicate(values);
      if (existing) {
        const choice = await ask({
          title: "이미 등록된 논문과 같아 보입니다",
          body: [existing.title],
          choices: [{ value: "open", label: "등록된 논문 보기" }, { value: "add", label: "그래도 추가", tone: "primary" }],
          dismiss: "cancel",
        });
        if (choice === "cancel") return;
        if (choice === "open") {
          onClose();
          select(existing.id);
          return;
        }
      }
      const id = await repository.addPaper(values);
      onClose();
      select(id);
    });
  return (
    <Panel title="논문 직접 추가" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      <PaperForm initial={null} submitLabel="추가" onSubmit={(values) => void create(values)} onCancel={onClose} />
    </Panel>
  );
}

function Empty({ onOpenFiles }: { onOpenFiles(): void }) {
  return (
    <div className="empty">
      <h2>논문 PDF를 넣으면 인용 관계를 그려 드립니다</h2>
      <p>여러 파일을 이 화면에 끌어다 놓으세요. 파일은 이 컴퓨터 안에서만 분석합니다.</p>
      <div>
        <button type="button" className="primary" onClick={onOpenFiles}>PDF 선택</button>
        <button type="button" onClick={() => void repository.replaceAll(exampleLibrary)}>예제 보기</button>
      </div>
    </div>
  );
}
