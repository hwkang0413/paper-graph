import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { makePdf, type PdfPaper } from "./pdf.ts";

const DEFAULT_MODEL = "qwen3.5:2b-q4_K_M";
const paper = (page: Page, id: string) => page.locator(`[data-paper-id="example-${id}"]`);
const edges = (page: Page) => page.locator("path[data-edge-id]");
const panel = (page: Page) => page.getByRole("complementary");
const dialog = (page: Page) => page.getByRole("dialog");
const cites = (page: Page) => panel(page).getByRole("region", { name: "인용한 논문", exact: true });
const imports = (page: Page) => page.getByRole("region", { name: "파일 가져오기" });

/** 실제 Ollama 대신 정해진 답을 돌려준다. null이면 꺼져 있는 상태를 흉내 낸다. */
async function mockOllama(page: Page, models: string[] | null, authors: string[] = []) {
  await page.unroute("http://localhost:11434/**");
  await page.route("http://localhost:11434/**", (route) => {
    if (!models) return route.abort("connectionrefused");
    const isTags = route.request().url().endsWith("/api/tags");
    const json = isTags ? { models: models.map((name) => ({ name })) } : { message: { content: JSON.stringify({ authors }) } };
    return route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
  });
}

async function openExample(page: Page) {
  await page.getByRole("button", { name: "예제 보기" }).click();
  await expect(page.locator(".paper")).toHaveCount(10);
}

async function openMenu(page: Page, item: string) {
  await page.locator(".menu summary").click();
  await page.locator(".menu-items").getByRole("button", { name: item }).click();
}

/** 카드 한가운데를 눌렀을 때 그 카드가 눌리는지, 곧 다른 것에 가려지지 않았는지 확인한다. */
const isOnTop = (page: Page, title: string) =>
  page.locator(".paper", { hasText: title }).evaluate((card) => {
    const box = card.getBoundingClientRect();
    return card.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  });

async function addPdf(page: Page, name: string, content: PdfPaper) {
  await page.getByTestId("pdf-input").setInputFiles({ name, mimeType: "application/pdf", buffer: makePdf(content) });
}

const SAMPLE: PdfPaper = {
  title: "A Tiny Paper About Parsing",
  authors: "Jane Example, John Sample",
  arxiv: "arXiv:2301.01234v1 [cs.LG] 3 Jan 2023",
  references: [
    "A. Vaswani, N. Shazeer, N. Parmar. Attention is all you need. In NeurIPS, 2017.",
    "I. Goodfellow, J. Pouget-Abadie, M. Mirza. Generative adversarial networks. In NeurIPS, 2014.",
    "K. He, X. Zhang, S. Ren, J. Sun. Deep residual learning for image recognition. In CVPR, 2016.",
  ],
};

test.beforeEach(async ({ page }) => {
  await mockOllama(page, null);
  await page.goto("/");
});

test("상세 패널에 논문 정보와 인용 관계가 나오고, 관계를 눌러 옮겨 간다", async ({ page }) => {
  await openExample(page);
  await paper(page, "ddpm").click();
  await expect(panel(page)).toContainText("Jonathan Ho, Ajay Jain, Pieter Abbeel");
  await expect(panel(page).getByRole("link", { name: "arXiv" })).toHaveAttribute("href", "https://arxiv.org/abs/2006.11239");
  await expect(cites(page).getByRole("listitem")).toHaveCount(3);
  await cites(page).getByRole("button", { name: "Attention Is All You Need", exact: true }).click();
  await expect(paper(page, "transformer")).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page)).toContainText("Ashish Vaswani");
  expect(await page.locator("body").innerText()).not.toMatch(/인용\s*(횟수|수)|\d+\s*회|인용[^\n]*\d+\s*(번|건|편)/);
  await panel(page).getByRole("button", { name: "패널 닫기" }).click();
  await expect(panel(page)).toHaveCount(0);
});

test("패널이 열리거나 목록에서 골라도 선택한 논문이 화면에 보인다", async ({ page }) => {
  await openExample(page);
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "확대" }).click();
  const isShown = (id: string) =>
    page.evaluate((target) => {
      const card = document.querySelector(`[data-paper-id="example-${target}"]`)?.getBoundingClientRect();
      const view = document.querySelector(".graph-scroller")!.getBoundingClientRect();
      return !!card && card.left >= view.left && card.top >= view.top && card.right <= view.right && card.bottom <= view.bottom;
    }, id);
  await page.locator(".paper").first().focus();
  await page.keyboard.press("Enter");
  for (const [title, id] of [["Generative Adversarial Nets", "gan"], ["High-Resolution Image Synthesis with Latent Diffusion Models", "ldm"]] as const) {
    await openMenu(page, "논문 직접 추가");
    await panel(page).getByLabel("제목").fill(title);
    await panel(page).getByRole("button", { name: "추가", exact: true }).click();
    await dialog(page).getByRole("button", { name: "등록된 논문 보기" }).click();
    await expect.poll(() => isShown(id)).toBe(true);
  }
});

test("메모는 자동 저장되고, 바로 다른 논문으로 옮겨도 남는다", async ({ page }) => {
  await openExample(page);
  await paper(page, "vae").click();
  await panel(page).getByLabel("메모").fill("다시 읽기");
  await paper(page, "gan").click();
  await expect(panel(page).getByLabel("메모")).toHaveValue("");
  await page.reload();
  await paper(page, "vae").click();
  await expect(panel(page).getByLabel("메모")).toHaveValue("다시 읽기");

  // 자동 저장을 기다리지 않고 창을 닫아도 남아야 한다.
  await panel(page).getByLabel("메모").fill("입력 직후 닫음");
  await page.reload();
  await paper(page, "vae").click();
  await expect(panel(page).getByLabel("메모")).toHaveValue("입력 직후 닫음");
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("paper-graph-memo:")))).toEqual([]);
});

test("논문 정보를 고치면 그래프에 반영되고, 잘못된 연도는 저장하지 않는다", async ({ page }) => {
  await openExample(page);
  await paper(page, "vae").click();
  await panel(page).getByRole("button", { name: "편집" }).click();
  await panel(page).getByLabel("제목").fill("Renamed Paper");
  await panel(page).getByLabel("발행 연도").fill("작년");
  await panel(page).getByRole("button", { name: "저장" }).click();
  await expect(panel(page).getByLabel("발행 연도")).toHaveAttribute("aria-invalid", "true");
  await expect(paper(page, "vae")).not.toContainText("Renamed Paper");
  await panel(page).getByLabel("발행 연도").press("Escape");
  await expect(panel(page).getByLabel("제목")).toHaveValue("Renamed Paper");
  await panel(page).getByLabel("발행 연도").fill("2015");
  await panel(page).getByRole("button", { name: "저장" }).click();
  await expect(paper(page, "vae")).toContainText("Renamed Paper");
  await expect(paper(page, "vae")).toContainText("2015");
  await expect(edges(page)).toHaveCount(16);
});

test("인용 관계를 추가하고 삭제한다", async ({ page }) => {
  await openExample(page);
  await paper(page, "transformer").click();
  await cites(page).getByRole("button", { name: "추가" }).click();
  await cites(page).getByRole("searchbox").fill("hinton");
  await cites(page).getByRole("button", { name: /Reducing the Dimensionality/ }).click();
  await expect(edges(page)).toHaveCount(17);
  await cites(page).getByRole("button", { name: /^인용 관계 삭제/ }).click();
  await expect(edges(page)).toHaveCount(16);
});

test("논문 삭제는 확인을 받고, Esc로 취소하면 선택도 그대로다", async ({ page }) => {
  await openExample(page);
  await paper(page, "transformer").click();
  await panel(page).getByRole("button", { name: "삭제", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(paper(page, "transformer")).toHaveAttribute("aria-pressed", "true");
  await panel(page).getByRole("button", { name: "삭제", exact: true }).click();
  await dialog(page).getByRole("button", { name: "삭제" }).click();
  await expect(page.locator(".paper")).toHaveCount(9);
  await expect(edges(page)).toHaveCount(12);
  await expect(panel(page)).toHaveCount(0);
});

test("빈 화면에서 파일 없이 논문을 직접 추가한다", async ({ page }) => {
  await openMenu(page, "논문 직접 추가");
  await panel(page).getByRole("button", { name: "추가", exact: true }).click();
  await expect(panel(page).getByLabel("제목")).toHaveAttribute("aria-invalid", "true");
  await panel(page).getByLabel("제목").fill("직접 넣은 논문");
  await panel(page).getByRole("button", { name: "추가", exact: true }).click();
  await expect(page.locator(".paper")).toHaveCount(1);
  await expect(panel(page)).toContainText("저자 미상");
});

test("PDF를 넣고 확인 필요 목록을 처리한다", async ({ page }) => {
  await openExample(page);
  await addPdf(page, "tiny.pdf", SAMPLE);
  await expect(imports(page)).toContainText("확인 필요");
  await expect(imports(page)).toContainText("로컬 LLM 없이");
  await expect(page.locator(".paper")).toHaveCount(11);
  await expect(edges(page)).toHaveCount(17);

  // 저자를 규칙으로 읽은 논문 하나와, 제목이 조금 다른 참고문헌 하나
  await page.getByRole("button", { name: "확인 필요 2" }).click();
  await expect(panel(page).locator("blockquote")).toContainText("Generative adversarial networks");
  await panel(page).getByRole("button", { name: "연결", exact: true }).click();
  await expect(edges(page)).toHaveCount(18);
  await panel(page).getByRole("button", { name: SAMPLE.title }).click();
  await expect(panel(page)).toContainText("Jane Example, John Sample");
  await panel(page).getByRole("button", { name: "맞습니다" }).click();
  await expect(page.locator(".review-button")).toHaveCount(0);

  await panel(page).getByText("등록되지 않은 참고문헌").click();
  await panel(page).getByRole("button", { name: "논문으로 등록" }).click();
  await expect(page.locator(".paper")).toHaveCount(12);
  await expect(edges(page)).toHaveCount(19);
});

test("해당 없음으로 정한 참고문헌은 되돌릴 수 있다", async ({ page }) => {
  await openExample(page);
  await addPdf(page, "tiny.pdf", SAMPLE);
  await page.locator(".review-button").click();
  await panel(page).getByRole("button", { name: "해당 없음" }).click();
  await expect(panel(page).locator("blockquote")).toHaveCount(0);
  await imports(page).getByRole("button", { name: "tiny.pdf" }).click();
  await expect.poll(() => isOnTop(page, SAMPLE.title)).toBe(true);
  await panel(page).getByText("연결하지 않기로 한 참고문헌").click();
  await panel(page).getByRole("button", { name: "되돌리기" }).click();
  await expect(panel(page).locator("blockquote")).toContainText("Generative adversarial networks");
});

test("같은 논문을 다시 넣으면 합칠지 묻고, 합쳐도 고친 내용을 지킨다", async ({ page }) => {
  await addPdf(page, "tiny.pdf", SAMPLE);
  await expect(page.locator(".paper")).toHaveCount(1);
  await page.locator(".paper").click();
  await panel(page).getByRole("button", { name: "편집" }).click();
  await panel(page).getByLabel("저자").fill("고친 저자");
  await panel(page).getByRole("button", { name: "저장" }).click();
  await expect(panel(page)).toContainText("고친 저자");

  await addPdf(page, "again.pdf", SAMPLE);
  await dialog(page).getByRole("button", { name: "넣지 않기" }).click();
  await expect(imports(page)).toContainText("넣지 않음");
  await addPdf(page, "third.pdf", SAMPLE);
  await dialog(page).getByRole("button", { name: "기존 논문에 합치기" }).click();
  await expect(imports(page).getByRole("button", { name: "third.pdf" })).toBeVisible();
  await expect(page.locator(".paper")).toHaveCount(1);
  await expect(panel(page)).toContainText("고친 저자");
});

test("JSON으로 내보낸 파일을 다시 불러오고, 잘못된 파일은 데이터를 바꾸지 않는다", async ({ page }) => {
  await openExample(page);
  await paper(page, "vae").click();
  await panel(page).getByLabel("메모").fill("왕복 확인");
  await panel(page).getByLabel("메모").blur();
  const waiting = page.waitForEvent("download");
  await openMenu(page, "JSON으로 내보내기");
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^paper-graph-\d{4}-\d{2}-\d{2}\.json$/);
  const exported = await readFile(await download.path(), "utf8");
  const load = (content: string) => page.getByTestId("json-input").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(content) });

  const broken = JSON.parse(exported);
  broken.papers[2].year = "2014";
  await load(JSON.stringify(broken));
  await expect(dialog(page)).toContainText("papers[2].year");
  await dialog(page).getByRole("button", { name: "확인" }).click();
  await expect(page.locator(".paper")).toHaveCount(10);

  await openMenu(page, "모든 데이터 삭제");
  await dialog(page).getByRole("button", { name: "모두 삭제" }).click();
  await expect(page.locator(".paper")).toHaveCount(0);
  await load(exported);
  await expect(page.locator(".paper")).toHaveCount(10);
  await expect(edges(page)).toHaveCount(16);
  await paper(page, "vae").click();
  await expect(panel(page).getByLabel("메모")).toHaveValue("왕복 확인");

  await load(exported);
  await dialog(page).getByRole("button", { name: "취소" }).click();
  await expect(page.locator(".paper")).toHaveCount(10);
});

test("Ollama 상태를 알리고, 연결되면 저자를 LLM으로 읽는다", async ({ page }) => {
  await page.getByRole("button", { name: "로컬 LLM: 연결 안 됨" }).click();
  await expect(dialog(page)).toContainText(`ollama pull ${DEFAULT_MODEL}`);
  await mockOllama(page, ["other:1b"]);
  await dialog(page).getByRole("button", { name: "다시 확인" }).click();
  await expect(dialog(page).getByRole("status")).toContainText("모델 없음");
  await dialog(page).getByLabel("모델").selectOption("other:1b");
  await expect(dialog(page).getByRole("status")).toContainText("연결됨");
  await mockOllama(page, [DEFAULT_MODEL, "other:1b"], ["John Sample"]);
  await dialog(page).getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("button", { name: "로컬 LLM: 연결됨" })).toBeVisible();

  const request = page.waitForRequest("http://localhost:11434/api/chat");
  await addPdf(page, "tiny.pdf", SAMPLE);
  expect((await request).postDataJSON().model).toBe("other:1b");
  await expect(imports(page)).toContainText("완료");
  await imports(page).getByRole("button", { name: "tiny.pdf" }).click();
  await expect(panel(page)).toContainText("John Sample");
  await expect(panel(page)).not.toContainText("Jane Example");

  await page.getByRole("button", { name: /로컬 LLM/ }).click();
  await dialog(page).getByLabel("로컬 LLM 사용").uncheck();
  await dialog(page).getByRole("button", { name: "닫기" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "로컬 LLM: 사용 안 함" })).toBeVisible();
});
