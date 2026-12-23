import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** pdf.js의 글자 변환표를 /cmaps/에서 내려 준다. 외부 주소를 쓰지 않아 인터넷 없이도 동작한다. */
function pdfCMaps(): Plugin {
  const folder = path.resolve(import.meta.dirname, "node_modules/pdfjs-dist/cmaps");
  const names = fs.readdirSync(folder).filter((name) => name.endsWith(".bcmap"));
  return {
    name: "pdf-cmaps",
    configureServer(server) {
      server.middlewares.use("/cmaps/", (request, response, next) => {
        const name = names.find((name) => request.url === `/${name}`);
        if (!name) return next();
        response.setHeader("Content-Type", "application/octet-stream");
        fs.createReadStream(path.join(folder, name)).pipe(response);
      });
    },
    generateBundle() {
      for (const name of names) this.emitFile({ type: "asset", fileName: `cmaps/${name}`, source: fs.readFileSync(path.join(folder, name)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfCMaps()],
  worker: { format: "es" },
  // Worker 안에서만 쓰여 처음 실행할 때 늦게 발견되고, 그때 화면이 새로 고쳐지는 것을 막는다.
  optimizeDeps: { include: ["elkjs/lib/elk-api.js"] },
  test: { include: ["src/**/*.test.ts"] },
});
