import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { readPdfPages, type PageText } from "../extraction/pdfText.ts";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** 브라우저에서 PDF를 읽는다. pdf.js가 별도 Worker에서 처리하므로 화면이 멈추지 않는다. */
export function readPagesInBrowser(data: Uint8Array, signal?: AbortSignal): Promise<PageText[]> {
  return readPdfPages(pdfjs, data, new URL("cmaps/", document.baseURI).href, signal);
}
