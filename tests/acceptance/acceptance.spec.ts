/**
 * 정의서 7장의 완료 기준을 실제 논문 PDF와 실제 Ollama로 검사한다. samples 폴더의 PDF 10편이 필요하다.
 *   npm run acceptance
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { makeLegacyKoreanPdf, printKoreanPapers } from "../e2e/korean.ts";
import { assemble, makePdf } from "../e2e/pdf.ts";

const root = path.resolve(import.meta.dirname, "../..");
const samples = fs.existsSync(path.join(root, "samples")) ? fs.readdirSync(path.join(root, "samples")).filter((name) => /^\d\d_.*\.pdf$/.test(name)).map((name) => path.join(root, "samples", name)) : [];
const truth = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/accuracy-truth.json"), "utf8")) as { papers: { prefix: string; title: string }[]; citations: string[] };
/** LDM의 참고문헌은 GAN의 제목을 "networks"로 적어, 자동으로 잇지 않고 확인을 받는다. */
const NEEDS_REVIEW = "09>03";
const AUTOMATIC = truth.citations.filter((citation) => citation !== NEEDS_REVIEW).sort();

const pdf = (name: string, buffer: Buffer) => ({ name, mimeType: "application/pdf", buffer });
const imports = (page: Page) => page.getByRole("region", { name: "파일 가져오기" });
const panel = (page: Page) => page.getByRole("complementary");
const dialog = (page: Page) => page.getByRole("dialog");
const fit = (page: Page) => page.getByRole("button", { name: "화면에 맞춤" }).click();
const simplify = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** 이 컴퓨터 밖으로 보내려 한 요청 */
let outside: string[];
test.beforeEach(async ({ page, context }) => {
  outside = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (/^(https?|wss?):$/.test(url.protocol) && url.hostname !== "localhost") outside.push(request.url());
  });
  await page.goto("/");
});
test.afterEach(() => expect(outside).toEqual([]));

async function openMenu(page: Page, item: string) {
  await page.locator(".menu summary").click();
  await page.locator(".menu-items").getByRole("button", { name: item }).click();
}

async function turnOffLlm(page: Page) {
  await page.getByRole("button", { name: /로컬 LLM/ }).click();
  await dialog(page).getByLabel("로컬 LLM 사용").uncheck();
  await dialog(page).getByRole("button", { name: "닫기" }).click();
}

/** 화면에 그려진 그래프를 "09>03" 형태의 관계와 논문 위치로 읽는다. */
async function readGraph(page: Page) {
  await expect(page.locator(".computing")).toHaveCount(0);
  const { nodes, edges } = await page.evaluate(() => ({
    nodes: [...document.querySelectorAll("[data-paper-id]")].map((node) => ({ id: node.getAttribute("data-paper-id")!, title: node.querySelector("title")!.textContent!.split("\n")[0]!, at: node.getAttribute("transform")! })),
    edges: [...document.querySelectorAll("path[data-edge-id]")].map((edge) => edge.getAttribute("data-edge-id")!),
  }));
  const names = new Map(nodes.map(({ id, title }) => [id, truth.papers.find((paper) => simplify(paper.title) === simplify(title))?.prefix ?? title]));
  return {
    papers: [...names.values()].sort(),
    citations: edges.map((edge) => edge.split(">").map((id) => names.get(id)).join(">")).sort(),
    positions: Object.fromEntries(nodes.map(({ id, at }) => [names.get(id)!, at])),
  };
}

/** 그려진 선을 잘게 나누어 겹침 세 가지와 교차를 센다. 배치 코드를 쓰지 않고 화면만 보고 검사한다. */
function inspectDrawing(page: Page) {
  return page.evaluate(() => {
    const STEP = 2;
    const nodes = [...document.querySelectorAll("[data-paper-id]")].map((node) => {
      const [x, y] = node.getAttribute("transform")!.match(/-?[\d.]+/g)!.map(Number) as [number, number];
      const card = node.querySelector<SVGRectElement>(".paper-card")!;
      return { id: node.getAttribute("data-paper-id")!, x, y, right: x + card.width.baseVal.value, bottom: y + card.height.baseVal.value };
    });
    const edges = [...document.querySelectorAll<SVGPathElement>("path[data-edge-id]")].map((path) => {
      const length = path.getTotalLength();
      return { ends: path.getAttribute("data-edge-id")!.split(">"), points: Array.from({ length: Math.ceil(length / STEP) + 1 }, (_, i) => path.getPointAtLength(Math.min(length, i * STEP))) };
    });
    const nodeOverlaps = nodes.flatMap((a, i) => nodes.slice(i + 1).filter((b) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom)).length;
    const throughNodes = edges.filter(({ ends, points }) => nodes.some((node) => !ends.includes(node.id) && points.some((p) => p.x > node.x && p.x < node.right && p.y > node.y && p.y < node.bottom))).length;
    let shared = 0;
    let crossings = 0;
    const side = (a: DOMPoint, b: DOMPoint, c: DOMPoint) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    edges.forEach(({ points: a }, i) => {
      for (const { points: b } of edges.slice(i + 1)) {
        let run = 0;
        let longest = 0;
        let crosses = false;
        for (let j = 0; j + 1 < a.length; j++) {
          const near = b.filter((p) => Math.hypot(p.x - a[j]!.x, p.y - a[j]!.y) < 1.5).length > 0;
          run = near ? run + 1 : 0;
          longest = Math.max(longest, run);
          for (let k = 0; k + 1 < b.length && !crosses; k++) {
            if (Math.abs(b[k]!.x - a[j]!.x) > STEP * 2 || Math.abs(b[k]!.y - a[j]!.y) > STEP * 2) continue;
            crosses = side(a[j]!, a[j + 1]!, b[k]!) * side(a[j]!, a[j + 1]!, b[k + 1]!) <= 0 && side(b[k]!, b[k + 1]!, a[j]!) * side(b[k]!, b[k + 1]!, a[j + 1]!) <= 0;
          }
        }
        // 직각으로 만나면 두세 점만 가깝다. 6px 넘게 붙어 있으면 포개진 것이다.
        if (longest > 4) shared++;
        if (crosses) crossings++;
      }
    });
    return { nodeOverlaps, throughNodes, shared, crossings };
  });
}

/** 보이는 글자와 도움말, 화면 낭독기용 이름까지 모두 살핀다. */
async function expectNoCitationCount(page: Page) {
  const texts = await page.evaluate(() => [
    document.body.innerText,
    ...[...document.querySelectorAll("[title], [aria-label]")].flatMap((element) => [element.getAttribute("title") ?? "", element.getAttribute("aria-label") ?? ""]),
    ...[...document.querySelectorAll("svg title")].map((title) => title.textContent ?? ""),
  ]);
  for (const text of texts) expect(text).not.toMatch(/피인용|인용\s*(횟수|수(?![가-힣]))|인용(한|된)?[^\n.]{0,12}\d+\s*(번|건|편|회|개)|cited by \d/i);
}

/** 그래프 네 끝의 논문이 스크롤로 온전히 보이는지 확인한다. */
async function expectFullScroll(page: Page) {
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "확대" }).click();
  const scroller = page.locator(".graph-scroller");
  const { rangeX, rangeY } = await scroller.evaluate((element) => ({ rangeX: element.scrollWidth - element.clientWidth, rangeY: element.scrollHeight - element.clientHeight }));
  expect(Math.min(rangeX, rangeY)).toBeGreaterThan(100);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    await scroller.evaluate((element, [x, y]) => element.scrollTo(x * 1e6, y * 1e6), [x, y] as const);
    await page.waitForTimeout(150);
    const gaps = await scroller.evaluate((element) => {
      const view = element.getBoundingClientRect();
      const canvas = element.querySelector(".graph-canvas > svg")!.getBoundingClientRect();
      return { left: canvas.left - view.left, top: canvas.top - view.top, right: view.left + element.clientWidth - canvas.right, bottom: view.top + element.clientHeight - canvas.bottom };
    });
    expect(x ? gaps.right : gaps.left).toBeGreaterThan(-2);
    expect(y ? gaps.bottom : gaps.top).toBeGreaterThan(-2);
  }
}

async function importSamples(page: Page, files: string[]) {
  const started = Date.now();
  await page.getByTestId("pdf-input").setInputFiles(files);
  await expect(imports(page)).toContainText("분석이 끝났습니다", { timeout: 110_000 });
  await expect(page.locator(".paper")).toHaveCount(files.length);
  await fit(page);
  return ((Date.now() - started) / 1000).toFixed(1);
}

test.describe("실제 논문 10편", () => {
  test.skip(samples.length !== 10, "samples 폴더에 PDF 10편이 필요하다.");

  test("1·4·5·6·7·8·10·12: 넣고, 고치고, 바꿔 보고, 다시 연다", async ({ page, browser }) => {
    await expect(page.getByRole("button", { name: "로컬 LLM: 연결됨" })).toBeVisible();
    console.log(`로컬 LLM 사용, 오래된 순: ${await importSamples(page, samples)}초`);
    await imports(page).getByRole("button", { name: "닫기" }).click();
    await fit(page);

    await test.step("1. 논문과 인용 관계가 그래프에 나타난다", async () => {
      const graph = await readGraph(page);
      expect(graph.papers).toEqual(truth.papers.map((paper) => paper.prefix));
      expect(graph.citations).toEqual(AUTOMATIC);
    });

    await test.step("4. 논문 정보와 인용 관계를 직접 고친다", async () => {
      await page.getByRole("button", { name: /^확인 필요/ }).click();
      await expect(panel(page).locator("blockquote")).toHaveCount(1);
      await expectNoCitationCount(page);
      await panel(page).getByRole("button", { name: "연결", exact: true }).click();
      await expect(page.locator("path[data-edge-id]")).toHaveCount(16);
      await panel(page).getByRole("button", { name: "패널 닫기" }).click();

      await page.locator(".paper", { hasText: "Attention Is All You Need" }).first().click();
      await panel(page).getByRole("button", { name: "편집" }).click();
      await panel(page).getByLabel("학술지·학회").fill("NeurIPS");
      await expectNoCitationCount(page);
      await panel(page).getByRole("button", { name: "저장" }).click();
      await expect(panel(page)).toContainText("2017 · NeurIPS");
      const citedBy = panel(page).getByRole("region", { name: "이 논문을 인용한 논문" });
      await citedBy.getByRole("button", { name: /^인용 관계 삭제: Language Models/ }).click();
      await expect(page.locator("path[data-edge-id]")).toHaveCount(15);
      await citedBy.getByRole("button", { name: "추가" }).click();
      await citedBy.getByRole("button", { name: /Few-Shot/ }).click();
      await expect(page.locator("path[data-edge-id]")).toHaveCount(16);
      await expectNoCitationCount(page);
    });

    for (const [direction, other] of [["세로", "가로"], ["가로", "세로"]] as const) {
      await test.step(`5·6·7·8·12. ${direction}`, async () => {
        await page.getByRole("button", { name: direction }).click();
        await expect(page.locator(direction === "세로" ? ".band-vertical" : ".band-horizontal").first()).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(panel(page)).toHaveCount(0);
        await fit(page);

        const all = await inspectDrawing(page);
        expect(all).toMatchObject({ nodeOverlaps: 0, throughNodes: 0, shared: 0 });
        // 검사 코드가 교차를 실제로 찾아내는지도 함께 확인한다.
        expect(all.crossings).toBeGreaterThan(0);
        await expectNoCitationCount(page);

        await page.getByRole("button", { name: "교차 없이" }).click();
        await expect(page.locator(".legend")).toContainText("그 논문의 숨긴 선 수");
        expect(await inspectDrawing(page)).toEqual({ nodeOverlaps: 0, throughNodes: 0, shared: 0, crossings: 0 });
        const shown = await page.locator("path[data-edge-id]").count();
        const badges = await page.locator(".hidden-count text").allTextContents();
        expect(badges.reduce((sum, text) => sum + Number(text.slice(1)), 0)).toBe((16 - shown) * 2);
        expect(shown).toBeLessThan(16);
        console.log(`${direction}: 전체 보기의 교차 ${all.crossings}곳, 교차 없는 보기에서 숨긴 선 ${16 - shown}개`);
        await expectNoCitationCount(page);
        await page.getByRole("button", { name: "모든 선" }).click();

        const card = page.locator(".paper", { hasText: "Denoising" }).first();
        await card.click();
        await page.getByRole("button", { name: other }).click();
        await expect(page.locator(".band").first()).toBeVisible();
        await expect(card).toHaveAttribute("aria-pressed", "true");
        await fit(page);
        expect((await readGraph(page)).citations).toEqual([...truth.citations].sort());
        await page.getByRole("button", { name: direction }).click();
        await page.keyboard.press("Escape");
        await expectFullScroll(page);
      });
    }

    await test.step("10. 다시 열거나 JSON을 불러오면 같은 그래프가 나타난다", async () => {
      await fit(page);
      const before = await readGraph(page);
      await page.reload();
      await expect(page.locator(".paper").first()).toBeVisible();
      await fit(page);
      expect(await readGraph(page)).toEqual(before);

      const waiting = page.waitForEvent("download");
      await openMenu(page, "JSON으로 내보내기");
      const file = await (await waiting).path();
      const fresh = await (await browser.newContext()).newPage();
      await fresh.goto("/");
      await fresh.evaluate((view) => localStorage.setItem("paper-graph-view", view!), await page.evaluate(() => localStorage.getItem("paper-graph-view")));
      await fresh.reload();
      await expect(fresh.getByText("논문 PDF를 넣으면")).toBeVisible();
      await fresh.getByTestId("json-input").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: fs.readFileSync(file) });
      await expect(fresh.locator(".paper").first()).toBeVisible();
      await fit(fresh);
      expect(await readGraph(fresh)).toEqual(before);
      await fresh.context().close();
    });
  });

  test("2·3: 역순으로 넣고 읽을 수 없는 파일을 섞어도 관계가 같다", async ({ page }) => {
    const broken = [
      pdf("손상.pdf", fs.readFileSync(samples[0]!).subarray(0, 3000)),
      pdf("스캔.pdf", assemble(["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>"])),
      pdf("글.pdf", Buffer.from("PDF가 아닌 파일")),
    ];
    await page.getByTestId("pdf-input").setInputFiles(broken.slice(0, 2));
    await page.getByTestId("pdf-input").setInputFiles([...samples].reverse());
    await page.getByTestId("pdf-input").setInputFiles(broken.slice(2));
    await expect(imports(page)).toContainText("분석이 끝났습니다", { timeout: 110_000 });
    for (const { name } of broken) {
      const row = imports(page).getByRole("listitem").filter({ hasText: name });
      await expect(row.locator(".import-state")).toHaveText("실패");
      const reason = await row.locator("p").innerText();
      expect(reason).toMatch(/[가-힣]/);
      console.log(`${name}: ${reason}`);
    }
    await expect(imports(page).locator(".import-failed")).toHaveCount(3);
    await expect(page.locator(".paper")).toHaveCount(10);
    await fit(page);
    expect((await readGraph(page)).citations).toEqual(AUTOMATIC);
  });

  test("11: 로컬 LLM을 꺼도 규칙 기반으로 등록하고 그 사실을 알린다", async ({ page }) => {
    await turnOffLlm(page);
    let llmCalls = 0;
    page.on("request", (request) => (llmCalls += request.url().includes(":11434") ? 1 : 0));
    console.log(`규칙 기반: ${await importSamples(page, samples)}초`);
    await expect(imports(page).getByText("로컬 LLM 없이 규칙 기반으로 분석했습니다.")).not.toHaveCount(0);
    const rows = await imports(page).getByRole("listitem").allInnerTexts();
    // 저자를 찾은 논문은 규칙 기반이라고, 못 찾은 논문은 저자가 없다고 알린다.
    for (const row of rows) expect(row).toMatch(/규칙 기반|저자를 찾지 못했습니다/);
    await expect(page.getByRole("button", { name: "로컬 LLM: 사용 안 함" })).toBeVisible();
    expect(llmCalls).toBe(0);
    const { citations } = await readGraph(page);
    console.log(`규칙 기반으로 이은 관계 ${citations.length}개`);
    expect(citations.filter((citation) => !truth.citations.includes(citation))).toEqual([]);
    expect(citations.length).toBeGreaterThanOrEqual(15);
  });

  test("N-03: 분석하는 동안에도 화면이 움직이고 취소할 수 있다", async ({ page }) => {
    await turnOffLlm(page);
    await page.getByRole("button", { name: "예제 보기" }).click();
    await expect(page.locator(".paper")).toHaveCount(10);
    await page.evaluate(() => {
      const state = Object.assign(window, { longestPause: 0 });
      let last = performance.now();
      const tick = (now: number) => {
        state.longestPause = Math.max(state.longestPause, now - last);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.getByTestId("pdf-input").setInputFiles([samples[8]!, samples[7]!, samples[5]!]);
    await expect(imports(page)).toContainText("분석 중");
    await page.locator(".paper").first().click();
    await expect(panel(page)).toBeVisible();
    await imports(page).getByRole("button", { name: "모두 취소" }).click();
    await expect(imports(page)).toContainText("분석이 끝났습니다");
    await expect(imports(page).locator(".import-cancelled")).toHaveCount(3);
    await expect(page.locator(".paper")).toHaveCount(10);

    const started = Date.now();
    await page.getByTestId("pdf-input").setInputFiles(samples[3]!);
    await expect(dialog(page)).toContainText("이미 등록된 논문");
    const seconds = (Date.now() - started) / 1000;
    const pause = await page.evaluate(() => (window as unknown as { longestPause: number }).longestPause);
    console.log(`참고문헌 40개인 논문의 규칙 기반 분석 ${seconds.toFixed(1)}초, 분석 중 화면이 가장 오래 멈춘 시간 ${Math.round(pause)}ms`);
    expect(seconds).toBeLessThan(10);
    expect(pause).toBeLessThan(1000);
  });
});

test("9: 서로 인용하는 논문이 있어도 멈추지 않는다", async ({ page }) => {
  await turnOffLlm(page);
  const titles = ["Mutual Citation in Practice", "Circular Reference Handling", "Loops Between Three Papers"];
  await page.getByTestId("pdf-input").setInputFiles(
    titles.map((title, i) =>
      pdf(`${i}.pdf`, makePdf({
        title,
        authors: "Jane Example, John Sample",
        arxiv: `arXiv:2301.0123${i}v1 [cs.LG] 3 Jan 2023`,
        references: titles.filter((other) => other !== title).map((other) => `J. Example, J. Sample. ${other}. In Testing Conference, 2023.`),
      })),
    ),
  );
  await expect(page.locator("path[data-edge-id]")).toHaveCount(6);
  for (const direction of ["가로", "세로"]) {
    await page.getByRole("button", { name: direction }).click();
    await fit(page);
    await expect(page.locator("path[data-edge-id]")).toHaveCount(6);
    expect(await inspectDrawing(page)).toMatchObject({ nodeOverlaps: 0, throughNodes: 0, shared: 0 });
  }
});

test("F-03: 국문 논문 PDF 세 가지 양식을 읽고 서로 연결한다", async ({ page, browser }) => {
  await turnOffLlm(page);
  const { numbered, authorYear } = await printKoreanPapers(browser);
  await page.getByTestId("pdf-input").setInputFiles([pdf("번호.pdf", numbered), pdf("저자-연도.pdf", authorYear), pdf("완성형.pdf", makeLegacyKoreanPdf())]);
  await expect(page.locator("path[data-edge-id]")).toHaveCount(3);
  await fit(page);
  const [graph, network, words] = ["그래프 신경망을 이용한 국문 논문 추천 기법", "인용 네트워크 시각화에 관한 연구", "한국어 문서 분류를 위한 단어 표현 학습 방법"];
  expect((await readGraph(page)).citations).toEqual([`${graph}>${network}`, `${graph}>${words}`, `${network}>${words}`].sort());
  for (const [title, authors, year, abstract] of [[graph, "홍길동, 김영희, 남궁민수", "2021", "본 논문에서는"], [network, "박철수, 최지우", "2019", "이 연구의 목적은"], [words, "김민수, 이영희", "2018", "본 논문은"]] as const) {
    await page.getByRole("button", { name: `${title!}, ` }).first().click();
    await expect(panel(page)).toContainText(authors);
    await expect(panel(page)).toContainText(year);
    await panel(page).getByText("초록", { exact: true }).click();
    await expect(panel(page).locator(".abstract")).toContainText(abstract);
  }
});

test("겹침 검사가 일부러 만든 겹침을 찾아낸다", async ({ page }) => {
  await page.getByRole("button", { name: "예제 보기" }).click();
  await expect(page.locator(".paper")).toHaveCount(10);
  await fit(page);
  expect(await inspectDrawing(page)).toMatchObject({ nodeOverlaps: 0, throughNodes: 0, shared: 0 });
  await page.evaluate(() => {
    const edges = [...document.querySelectorAll<SVGPathElement>("path[data-edge-id]")];
    const longest = edges.reduce((a, b) => (a.getTotalLength() > b.getTotalLength() ? a : b));
    const other = edges.find((edge) => edge !== longest)!;
    // 선 하나를 다른 선 위에 포개고, 관계없는 논문을 그 선의 가운데로 옮긴다.
    other.setAttribute("d", longest.getAttribute("d")!);
    const ends = [longest, other].flatMap((edge) => edge.getAttribute("data-edge-id")!.split(">"));
    const middle = longest.getPointAtLength(longest.getTotalLength() / 2);
    const [first, second] = [...document.querySelectorAll("[data-paper-id]")].filter((node) => !ends.includes(node.getAttribute("data-paper-id")!));
    for (const node of [first!, second!]) node.setAttribute("transform", `translate(${middle.x - 50} ${middle.y - 20})`);
  });
  const found = await inspectDrawing(page);
  expect(found.nodeOverlaps).toBeGreaterThan(0);
  expect(found.throughNodes).toBeGreaterThan(0);
  expect(found.shared).toBeGreaterThan(0);
});
