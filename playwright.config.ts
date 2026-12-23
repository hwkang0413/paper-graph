import { defineConfig } from "@playwright/test";

export default defineConfig({
  projects: [
    { name: "e2e", testDir: "tests/e2e" },
    {
      name: "acceptance",
      testDir: "tests/acceptance",
      timeout: 120_000,
      // 이 컴퓨터 밖으로 나가는 연결을 모두 막아, 인터넷 없이 동작하는지도 함께 검사한다.
      use: { launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"], args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] } },
    },
  ],
  timeout: 30_000,
  fullyParallel: true,
  workers: 3,
  // 따로 내려받지 않고 Windows에 설치된 Edge를 쓴다.
  // 스크롤바가 차지하는 폭까지 실제와 같게 검사한다.
  use: { channel: "msedge", launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] }, baseURL: "http://localhost:5199", viewport: { width: 1280, height: 800 } },
  // 실제로 배포할 빌드 결과를 검사한다. 개발 서버보다 화면도 빨리 열린다.
  webServer: { command: "npx vite build && npx vite preview --port 5199 --strictPort", url: "http://localhost:5199", reuseExistingServer: false },
});
