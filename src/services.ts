import { readPagesInBrowser } from "./importing/browserPdf.ts";
import type { DuplicateChoice } from "./importing/pipeline.ts";
import { ImportQueue } from "./importing/queue.ts";
import { CombinedInterpreter } from "./interpretation/interpretPaper.ts";
import { OllamaInterpreter } from "./interpretation/ollama.ts";
import { useSettings } from "./settings.ts";
import { PaperGraphDb } from "./storage/db.ts";
import { Repository } from "./storage/repository.ts";
import { ask } from "./ui/dialogs/ask.ts";

export const repository = new Repository(new PaperGraphDb());

export const importQueue = new ImportQueue({
  readPages: readPagesInBrowser,
  createInterpreter() {
    const { useLlm, model } = useSettings.getState();
    return new CombinedInterpreter(useLlm ? new OllamaInterpreter({ model }) : null);
  },
  repository,
  onDuplicate: (existing, incoming, signal) =>
    ask<DuplicateChoice>(
      {
        title: "이미 등록된 논문과 같아 보입니다",
        body: [
          `넣은 파일: ${incoming.title}`,
          `등록된 논문: ${existing.title}${existing.year ? ` (${existing.year})` : ""}`,
          "합치면 분석 결과로 기존 논문을 채웁니다. 직접 고친 내용은 그대로 둡니다.",
        ],
        choices: [
          { value: "skip", label: "넣지 않기" },
          { value: "separate", label: "다른 논문으로 추가" },
          { value: "merge", label: "기존 논문에 합치기", tone: "primary" },
        ],
        dismiss: "skip",
      },
      signal,
    ),
});
