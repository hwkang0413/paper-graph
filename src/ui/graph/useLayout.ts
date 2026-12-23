import { useEffect, useMemo, useRef, useState } from "react";
import type { Citation } from "../../domain/citations.ts";
import type { Paper } from "../../domain/types.ts";
import type { LayoutRequest, LayoutResponse } from "../../layout/layout.worker.ts";
import type { Direction, GraphLayout, LayoutInput } from "../../layout/types.ts";

interface LayoutState {
  /** 새 배치를 계산하는 동안에는 이전 배치를 그대로 둔다. */
  layout: GraphLayout | null;
  computing: boolean;
  error: string | null;
}

/** 배치를 Worker에서 계산한다. 같은 그래프의 결과는 보관해 두고 다시 쓴다. */
export function useLayout(papers: Paper[], citations: Citation[], direction: Direction): LayoutState {
  const worker = useRef<Worker | null>(null);
  const cache = useRef(new Map<string, GraphLayout>());
  const latest = useRef(0);
  const [state, setState] = useState<LayoutState>({ layout: null, computing: true, error: null });

  // 제목이나 메모가 바뀌어도 배치는 그대로이므로, 배치에 쓰는 값만 비교한다.
  const graphKey = useMemo(
    () =>
      JSON.stringify({
        papers: papers.map(({ id, year }) => ({ id, year })).sort((a, b) => (a.id < b.id ? -1 : 1)),
        citations: citations.map(({ citingId, citedId }) => ({ citingId, citedId })).sort((a, b) => (a.citingId + a.citedId < b.citingId + b.citedId ? -1 : 1)),
      }),
    [papers, citations],
  );

  useEffect(() => {
    const created = new Worker(new URL("../../layout/layout.worker.ts", import.meta.url), { type: "module" });
    worker.current = created;
    return () => {
      created.terminate();
      worker.current = null;
    };
  }, []);

  useEffect(() => {
    const id = ++latest.current;
    const key = `${direction}:${graphKey}`;
    const cached = cache.current.get(key);
    if (cached) {
      setState({ layout: cached, computing: false, error: null });
      return;
    }
    setState((previous) => ({ ...previous, computing: true, error: null }));

    const current = worker.current!;
    const receive = (event: MessageEvent<LayoutResponse>) => {
      if (event.data.id !== id) return;
      if ("error" in event.data) {
        setState((previous) => ({ ...previous, computing: false, error: (event.data as { error: string }).error }));
        return;
      }
      if (cache.current.size >= 6) cache.current.delete(cache.current.keys().next().value!);
      cache.current.set(key, event.data.layout);
      setState({ layout: event.data.layout, computing: false, error: null });
    };
    current.addEventListener("message", receive);
    current.postMessage({ id, input: { ...(JSON.parse(graphKey) as Omit<LayoutInput, "direction">), direction } } satisfies LayoutRequest);
    return () => current.removeEventListener("message", receive);
  }, [graphKey, direction]);

  return state;
}
