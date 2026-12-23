/**
 * Vitest는 Windows에서 현재 폴더의 드라이브 문자가 소문자(c:)이면 "failed to find the current suite" 오류를 낸다.
 * 드라이브 문자를 대문자로 맞춘 경로에서 실행한다.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..").replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const vitest = path.join(root, "node_modules/vitest/vitest.mjs");
const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
process.exit(result.status ?? 1);
