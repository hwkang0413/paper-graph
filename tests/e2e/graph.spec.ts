import { expect, test, type Page } from "@playwright/test";

const ATTENTION = '[data-paper-id="example-transformer"]';
const edges = (page: Page) => page.locator("path[data-edge-id]");
const scroller = (page: Page) => page.locator(".graph-scroller");
const zoomPercent = async (page: Page) => parseInt((await page.locator(".zoom-value").textContent())!);

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "예제 보기" }).click();
  await expect(page.locator(".paper")).toHaveCount(10);
});

test("예제의 논문과 인용 관계가 모두 나타나고, 다시 열어도 남아 있다", async ({ page }) => {
  await expect(edges(page)).toHaveCount(16);
  await page.reload();
  await expect(page.locator(".paper")).toHaveCount(10);
  await expect(edges(page)).toHaveCount(16);
});

test("세로는 위가 최신, 가로는 오른쪽이 최신이고, 전환해도 선택이 유지된다", async ({ page }) => {
  const center = async (id: string) => {
    const box = (await page.locator(`[data-paper-id="example-${id}"]`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  expect((await center("instructgpt")).y).toBeLessThan((await center("autoencoder")).y);
  await page.locator(ATTENTION).click();
  await page.getByRole("button", { name: "가로" }).click();
  await expect(page.locator(".band-horizontal").first()).toBeVisible();
  await page.getByRole("button", { name: "화면에 맞춤" }).click();
  await expect(page.locator(".paper")).toHaveCount(10);
  expect((await center("instructgpt")).x).toBeGreaterThan((await center("autoencoder")).x);
  await expect(page.locator(ATTENTION)).toHaveAttribute("aria-pressed", "true");
  await expect(edges(page)).toHaveCount(16);
});

test("논문을 선택하면 연결된 선을 두 종류로 구분하고, Esc로 해제한다", async ({ page }) => {
  await page.locator('[data-paper-id="example-ddpm"]').click();
  await expect(page.locator("path.citation-cites[data-edge-id]")).toHaveCount(3);
  await expect(page.locator("path.citation-citedBy[data-edge-id]")).toHaveCount(1);
  await expect(page.locator(".paper-dimmed")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(page.locator(".paper-dimmed")).toHaveCount(0);
});

test("교차 없이 보기는 선을 숨기고 개수를 알리며, 선택하면 숨긴 선이 나타난다", async ({ page }) => {
  await page.getByRole("button", { name: "교차 없이" }).click();
  await expect(page.locator(".legend")).toContainText("선 16개 중");
  const shown = await edges(page).count();
  expect(shown).toBeLessThan(16);
  const badges = await page.locator(".hidden-count text").allTextContents();
  expect(badges.reduce((sum, text) => sum + Number(text.slice(1)), 0)).toBe((16 - shown) * 2);
  await page.locator(".paper", { has: page.locator(".hidden-count") }).first().click();
  expect(await edges(page).count()).toBeGreaterThan(shown);
});

test("그래프가 화면보다 크면 상하좌우 끝까지 스크롤된다", async ({ page }) => {
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "확대" }).click();
  const result = await scroller(page).evaluate(async (element) => {
    const move = async (x: number, y: number) => {
      element.scrollTo(x, y);
      await new Promise((resolve) => setTimeout(resolve, 150));
      return [element.scrollLeft, element.scrollTop];
    };
    const max = [element.scrollWidth - element.clientWidth, element.scrollHeight - element.clientHeight];
    return { max, end: await move(1e6, 1e6), start: await move(0, 0) };
  });
  expect(result.max[0]).toBeGreaterThan(100);
  expect(result.max[1]).toBeGreaterThan(100);
  expect(Math.abs(result.end[0]! - result.max[0]!)).toBeLessThan(2);
  expect(Math.abs(result.end[1]! - result.max[1]!)).toBeLessThan(2);
  expect(result.start).toEqual([0, 0]);
});

test("휠은 스크롤, Ctrl + 휠은 가리킨 곳을 중심으로 확대한다", async ({ page }) => {
  // 그래프 끝에서는 더 스크롤할 수 없어 중심이 밀리므로, 화면보다 충분히 크게 한 뒤 가운데에서 검사한다.
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "확대" }).click();
  await scroller(page).evaluate((element) => element.scrollTo((element.scrollWidth - element.clientWidth) / 2, (element.scrollHeight - element.clientHeight) / 2));
  const before = (await page.locator(ATTENTION).boundingBox())!;
  const pointer = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
  await page.mouse.move(pointer.x, pointer.y);
  const zoom = await zoomPercent(page);

  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -75);
  await page.mouse.wheel(0, -75);
  await page.keyboard.up("Control");
  await expect.poll(() => zoomPercent(page)).toBeGreaterThan(zoom * 1.2);
  const after = (await page.locator(ATTENTION).boundingBox())!;
  expect(Math.abs(after.x + after.width / 2 - pointer.x)).toBeLessThan(4);
  expect(Math.abs(after.y + after.height / 2 - pointer.y)).toBeLessThan(4);

  const zoomed = await zoomPercent(page);
  const top = await scroller(page).evaluate((element) => element.scrollTop);
  await page.mouse.wheel(0, -120);
  await expect.poll(() => scroller(page).evaluate((element) => element.scrollTop)).not.toBe(top);
  expect(await zoomPercent(page)).toBe(zoomed);
});

test("스크롤바가 새로 생겨도 확대할 때 보던 곳이 밀리지 않는다", async ({ page }) => {
  await page.getByRole("button", { name: "화면에 맞춤" }).click();
  const width = () => scroller(page).evaluate((element) => element.clientWidth);
  const before = await width();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "확대" }).click();
  expect(await width()).toBe(before);
});

test("키보드로 논문을 선택할 수 있다", async ({ page }) => {
  await page.locator(ATTENTION).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(ATTENTION)).toHaveAttribute("aria-pressed", "true");
});

test("화면에 인용 횟수를 표시하지 않는다", async ({ page }) => {
  await page.locator(ATTENTION).click();
  expect(await page.locator("body").innerText()).not.toMatch(/인용\s*(횟수|수)|\d+\s*회|인용[^\n]*\d+\s*(번|건|편)/);
});
