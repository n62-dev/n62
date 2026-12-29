// SPDX-License-Identifier: GPL-3.0-or-later
// R1103 (F683; docs/05 3.5): a history at its end stays at its end when its box shrinks (the line grows, a restart draws the rows,
// Back brings the keys back, a tablet turns) or a row grows. A history the user scrolled up, a picked older row and the rows shown
// earlier stay where they are. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, touch } from "./helpers.ts";

const HIST = '[aria-label="History"]';
const LINE = '[data-testid="entry"]';

/** The history's numbers: `gap` to its end, `cut` how far the newest row's bottom is below the box, its height and scroll. */
const state = (p: Page) =>
  p.evaluate((s) => {
    const h = document.querySelector<HTMLElement>(s)!;
    const row = [...h.querySelectorAll<HTMLElement>("article.item")].at(-1)!;
    return {
      gap: Math.round(h.scrollHeight - h.clientHeight - h.scrollTop),
      cut: Math.round(row.getBoundingClientRect().bottom - h.getBoundingClientRect().bottom),
      height: h.clientHeight,
      top: Math.round(h.scrollTop),
    };
  }, HIST);
/** The newest row's bottom is inside the history's box, at its end. */
async function atEnd(p: Page): Promise<void> {
  await expect.poll(async () => (await state(p)).cut).toBeLessThanOrEqual(0);
  await expect.poll(async () => (await state(p)).gap).toBeLessThanOrEqual(1);
}
/** n finished Home rows. */
async function rows(p: Page, n: number): Promise<void> {
  await p.evaluate(async (n) => {
    for (let i = 1; i <= n; i++) await window.n62.session.submit(String(i));
  }, n);
  await expect.poll(() => p.evaluate(() => window.n62.session.items.filter((x) => x.status === "done").length)).toBe(n);
  await expect.poll(async () => (await state(p)).gap).toBeLessThanOrEqual(1);
}
/** A frame has been drawn: its scroll events and size changes are delivered. */
const drawn = (p: Page) => p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const scrollTo = async (p: Page, top: number): Promise<void> => {
  await p.evaluate(([s, top]) => (document.querySelector<HTMLElement>(s as string)!.scrollTop = top as number), [HIST, top] as const);
  await expect.poll(async () => (await state(p)).top).toBe(top);
  await p.waitForTimeout(100); // (its scroll event is in)
};
/** The box has shrunk and nothing moves any more. */
async function shrunk(p: Page, from: number): Promise<void> {
  await expect.poll(async () => (await state(p)).height).toBeLessThan(from);
  await p.waitForTimeout(300);
}
const swipeLine = async (p: Page, dy: number): Promise<void> => {
  const f = await touch(p, LINE);
  await f.move(0, dy, 4);
  await f.end();
};
const folded = (p: Page, on: boolean) => expect(p.getByTestId("keys")).toHaveAttribute("data-folded", String(on));
const fold = async (p: Page): Promise<void> => {
  await expect(p.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
  await swipeLine(p, 40);
  await folded(p, true);
  await drawn(p); // (no user's Back comes before the fold's first frame; `history.back()` did under load, and no observer saw the tall box)
};
const back = async (p: Page): Promise<void> => {
  await p.evaluate(() => history.back());
  await folded(p, false);
};

/** Lines that are taller than the empty one. */
const TALL: Record<string, string[]> = {
  "a fraction": ["d2", "div", "d3"],
  "a power of a fraction": ["paren", "d2", "div", "d3", "right", "right", "pow", "d9"],
  "a matrix": ["shift", "d5", "d1", "down", "d2", "down", "d3"],
};

test.beforeEach(async ({ page }) => {
  await open(page);
});

for (const [name, keys] of Object.entries(TALL)) {
  test(`${name} typed on the line: the newest result stays whole in view`, async ({ page }) => {
    await rows(page, 14);
    const { height } = await state(page);
    await tap(page, keys);
    await shrunk(page, height);
    await atEnd(page);
  });
}

test("control: a history scrolled up stays where it is when the line grows", async ({ page }) => {
  await rows(page, 14);
  await scrollTo(page, 40);
  const { height } = await state(page);
  await tap(page, TALL["a matrix"]!);
  await shrunk(page, height);
  expect((await state(page)).top).toBe(40);
});

test("control: a plain digit scrolls nothing", async ({ page }) => {
  await rows(page, 14);
  await drawn(page); // (the last row's scroll event is not the digit's)
  await page.evaluate((s) => {
    const w = window as unknown as { __scrolls: number };
    w.__scrolls = 0;
    document.querySelector(s)!.addEventListener("scroll", () => w.__scrolls++);
  }, HIST);
  await tap(page, ["d5", "d6", "add", "d7"]);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __scrolls: number }).__scrolls)).toBe(0);
});

test("after a reload the last row is whole in view", async ({ page }) => {
  await rows(page, 8);
  await page.evaluate(async () => {
    for (const latex of ["\\frac{1}{2}", "\\frac{\\frac{3}{4}}{5}", "\\begin{pmatrix}1\\\\ 2\\end{pmatrix}", "\\frac{6}{7}"]) await window.n62.session.submit(latex);
  });
  await expect.poll(() => page.evaluate(() => window.n62.session.items.filter((x) => x.status === "done").length)).toBe(12);
  await page.waitForTimeout(500); // (stored)
  await page.reload();
  await page.waitForFunction(() => window.n62?.entry.field !== undefined);
  await expect(page.locator("article.item")).toHaveCount(12);
  await page.waitForTimeout(1500); // (MathLive's markup and the engine's page of rows are drawn)
  await atEnd(page);
});

test("a picked older row stays in view when the line grows", async ({ page }) => {
  await rows(page, 14);
  const row = page.locator("article.item").nth(6);
  await row.locator(".in").tap();
  await expect(row).toHaveAttribute("data-selected", "true");
  const visible = (): Promise<boolean> =>
    page.evaluate((s) => {
      const h = document.querySelector<HTMLElement>(s)!.getBoundingClientRect();
      const r = document.querySelector<HTMLElement>('[data-selected="true"]')!.getBoundingClientRect();
      return r.top >= h.top - 1 && r.bottom <= h.bottom + 1;
    }, HIST);
  // the picked row is the box's top one: scrolling to the end would push it out
  await page.evaluate((s) => {
    const h = document.querySelector<HTMLElement>(s)!;
    h.scrollTop += document.querySelector<HTMLElement>('[data-selected="true"]')!.getBoundingClientRect().top - h.getBoundingClientRect().top;
  }, HIST);
  await page.waitForTimeout(100);
  expect(await visible()).toBe(true);
  const { height } = await state(page);
  await page.setViewportSize({ width: 412, height: 700 });
  await shrunk(page, height);
  expect(await visible()).toBe(true);
});

test("control: a picked row scrolled off above stays there when the box shrinks, the history at its end", async ({ page }) => {
  await rows(page, 14);
  const row = page.locator("article.item").nth(2);
  await row.locator(".in").tap();
  await expect(row).toHaveAttribute("data-selected", "true");
  await page.waitForTimeout(100);
  const { height } = await state(page);
  await page.locator(HIST).evaluate((h) => (h.scrollTop = h.scrollHeight));
  await expect.poll(async () => (await state(page)).gap).toBeLessThanOrEqual(1);
  await page.waitForTimeout(100); // (its scroll event is in)
  expect(await row.evaluate((r, s) => r.getBoundingClientRect().bottom <= document.querySelector(s)!.getBoundingClientRect().top, HIST)).toBe(true);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: size.height - 18 }); // (less than a row, as a line that grows)
  await shrunk(page, height);
  await atEnd(page);
});

test("control: showing earlier rows keeps the place", async ({ page }) => {
  await rows(page, 45);
  await expect(page.locator("article.item")).toHaveCount(20);
  await page.locator(HIST).evaluate((h) => (h.scrollTop = 0));
  await expect.poll(() => page.locator("article.item").count()).toBeGreaterThan(20);
  await page.waitForTimeout(300);
  const { top, gap } = await state(page);
  expect(top).toBeGreaterThan(100);
  expect(gap).toBeGreaterThan(100);
});

test("fold, then Back: a history that fits the tall screen ends at its newest row", async ({ page }) => {
  await rows(page, 9);
  await fold(page);
  await back(page);
  await atEnd(page);
  expect((await state(page)).top).toBeGreaterThan(0); // (it does not fit with the keys up)
});

test("control: a history scrolled up stays through fold and Back", async ({ page }) => {
  await rows(page, 30);
  await fold(page);
  await scrollTo(page, 40);
  await back(page);
  await page.waitForTimeout(300);
  expect((await state(page)).top).toBe(40);
});

test.describe("a tablet turned from landscape to portrait", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  const turn = (p: Page) => p.setViewportSize({ width: 800, height: 1000 });

  test("the newest result stays in view", async ({ page }) => {
    await rows(page, 18);
    const { height } = await state(page);
    await turn(page);
    await shrunk(page, height);
    await atEnd(page);
  });

  test("control: a history scrolled up stays", async ({ page }) => {
    await rows(page, 18);
    await scrollTo(page, 40);
    const { height } = await state(page);
    await turn(page);
    await shrunk(page, height);
    expect((await state(page)).top).toBe(40);
  });
});
