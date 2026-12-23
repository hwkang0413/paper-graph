import { importPdf, type ImportDeps } from "./pipeline.ts";

export type ImportState = "waiting" | "running" | "done" | "review" | "skipped" | "failed" | "cancelled";

export interface ImportItem {
  id: string;
  fileName: string;
  state: ImportState;
  /** 0~1 */
  progress: number;
  /** 확인할 내용이나 실패한 이유 */
  messages: string[];
  paperId: string | null;
}

interface Job {
  item: ImportItem;
  file: Pick<File, "arrayBuffer">;
  controller: AbortController;
}

/** 파일을 하나씩 차례로 처리한다. 한 파일이 실패하거나 취소되어도 나머지는 계속한다. */
export class ImportQueue {
  private jobs: Job[] = [];
  private listeners = new Set<() => void>();
  private snapshot: ImportItem[] = [];
  private running: Promise<void> | null = null;
  private readonly deps: ImportDeps;

  constructor(deps: ImportDeps) {
    this.deps = deps;
  }

  /** 추가한 파일을 포함해 대기열이 모두 끝나면 완료되는 Promise를 돌려준다. */
  add(files: Pick<File, "name" | "arrayBuffer">[]): Promise<void> {
    for (const file of files) {
      this.jobs.push({
        item: { id: crypto.randomUUID(), fileName: file.name, state: "waiting", progress: 0, messages: [], paperId: null },
        file,
        controller: new AbortController(),
      });
    }
    this.notify();
    this.running ??= this.run().finally(() => (this.running = null));
    return this.running;
  }

  cancel(id: string): void {
    const job = this.jobs.find((candidate) => candidate.item.id === id);
    if (!job || (job.item.state !== "waiting" && job.item.state !== "running")) return;
    job.controller.abort();
    if (job.item.state === "waiting") this.update(job, { state: "cancelled" });
  }

  cancelAll(): void {
    for (const job of this.jobs) this.cancel(job.item.id);
  }

  clearFinished(): void {
    this.jobs = this.jobs.filter(({ item }) => item.state === "waiting" || item.state === "running");
    this.notify();
  }

  // React의 useSyncExternalStore에 바로 넘길 수 있는 형태
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getSnapshot = (): ImportItem[] => this.snapshot;

  private async run(): Promise<void> {
    for (;;) {
      const job = this.jobs.find(({ item }) => item.state === "waiting");
      if (!job) return;
      await this.process(job);
    }
  }

  private async process(job: Job): Promise<void> {
    const { signal } = job.controller;
    this.update(job, { state: "running" });
    try {
      const data = new Uint8Array(await job.file.arrayBuffer());
      const { paperId, warnings } = await importPdf(job.item.fileName, data, this.deps, signal, (progress) => this.update(job, { progress }));
      this.update(job, { state: paperId === null ? "skipped" : warnings.length > 0 ? "review" : "done", messages: warnings, paperId, progress: 1 });
    } catch (error) {
      if (signal.aborted) this.update(job, { state: "cancelled" });
      else this.update(job, { state: "failed", messages: [describeError(error)] });
    }
  }

  private update(job: Job, changes: Partial<ImportItem>): void {
    job.item = { ...job.item, ...changes };
    this.notify();
  }

  private notify(): void {
    this.snapshot = this.jobs.map(({ item }) => item);
    for (const listener of this.listeners) listener();
  }
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "PasswordException") return "암호가 걸린 PDF입니다.";
  if (error.name === "InvalidPDFException") return "PDF 파일이 아니거나 손상되었습니다.";
  return error.message;
}
