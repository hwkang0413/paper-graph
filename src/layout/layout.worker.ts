import ELK from "elkjs/lib/elk-api.js";
import elkWorkerUrl from "elkjs/lib/elk-worker.min.js?url";
import { layoutGraph } from "./elkLayout.ts";
import type { GraphLayout, LayoutInput } from "./types.ts";

export interface LayoutRequest {
  id: number;
  input: LayoutInput;
}
export type LayoutResponse = { id: number; layout: GraphLayout } | { id: number; error: string };

const elk = new ELK({ workerFactory: () => new Worker(elkWorkerUrl) });

self.addEventListener("message", async (event: MessageEvent<LayoutRequest>) => {
  const { id, input } = event.data;
  let response: LayoutResponse;
  try {
    response = { id, layout: await layoutGraph(elk, input) };
  } catch (error) {
    response = { id, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
});
