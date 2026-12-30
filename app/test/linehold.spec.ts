// SPDX-License-Identifier: GPL-3.0-or-later
// R1104 (F684; owner, 2026-12-28): a hold on the entry line selects the term under the finger (R277) and copies nothing
// (R903 ended): Android 13 and later draws a preview over Shift, Fmt, 1 and 0 after every clipboard write, and the hold
// replaced what the user had copied. Shift + Select copies (R727), a hold on a history row's input or result still does
// (R276). Synthetic touches through CDP; the fake engine.
import { expect, test, type Page } from "@playwright/test";
import { finger as holdOn } from "./core-lib.ts";
import { KEYCOPY, entryValue, open, setClipboard, tap } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.describe.configure({ mode: "serial" });

const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
const ranges = (page: Page) => page.evaluate(() => JSON.stringify(window.n62.entry.field?.selection.ranges));
const notice = (page: Page) => page.getByTestId("notice");

/** One finger at (x, y): down, `ms` still, then a slide by `dx` in ten steps, then up. */
async function finger(page: Page, x: number, y: number, how: { ms?: number; dx?: number }): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const at = (u: number) => [{ x: Math.round(x + u), y: Math.round(y), id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  if (how.ms) await page.waitForTimeout(how.ms);
  for (let i = 1; how.dx && i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at((how.dx * i) / 10) });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** The middle of the drawn atom at offset `o` (after a render: MathLive keeps bounds from one, lineTouch.ts). */
const atomAt = (page: Page, o: number): Promise<{ x: number; y: number }> =>
  page.evaluate(async (k) => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    mf.minFontScale = mf.minFontScale;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const b = mf.getElementInfo(k)?.bounds;
    if (!b) throw new Error(`no bounds at ${k}`);
    return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
  }, o);

const fieldBox = async (page: Page) => {
  const box = await page.locator('[data-testid="entry"] math-field').boundingBox();
  if (!box) throw new Error("no field");
  return box;
};

/** A hold (700 ms, still) on the atom at offset `o`. */
async function holdAt(page: Page, o: number): Promise<void> {
  const p = await atomAt(page, o);
  await finger(page, p.x, p.y, { ms: 700 });
}

/** A copy would come after the lift (its code is a lazy chunk): wait for one that must not. */
async function nothingCopied(page: Page): Promise<void> {
  await page.waitForTimeout(500);
  await expect(notice(page)).toHaveCount(0);
  expect(await clipboard(page)).toBe("before");
}

test.beforeEach(async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.n62.entry.ready);
  await setClipboard(page, "before");
});

/** 1+2 on the line, its atoms drawn. */
async function sum(page: Page): Promise<void> {
  await tap(page, ["d1", "add", "d2"]);
  await expect.poll(() => entryValue(page)).toBe("1+2");
  await page.waitForTimeout(150);
}

test("a hold on a term selects it: no notice, the clipboard as it was", async ({ page }) => {
  await sum(page);
  await holdAt(page, 1);
  await expect.poll(() => ranges(page)).toBe("[[0,1]]");
  await nothingCopied(page);
  expect(await entryValue(page)).toBe("1+2");
});

test("a hold on an operator or on empty space changes nothing", async ({ page }) => {
  await sum(page);
  const before = await ranges(page);
  await holdAt(page, 2);
  await nothingCopied(page);
  expect(await ranges(page)).toBe(before);
  const box = await fieldBox(page);
  await finger(page, box.x + box.width - 12, box.y + box.height / 2, { ms: 700 });
  await nothingCopied(page);
  expect(await ranges(page)).toBe(before);
  expect(await entryValue(page)).toBe("1+2");
});

test("with a selection on the line, the hold leaves it", async ({ page }) => {
  await sum(page);
  await tap(page, ["select"]); // R279: Select takes the term before the caret, the 2
  await expect.poll(() => ranges(page)).toBe("[[2,3]]");
  await holdAt(page, 1);
  await nothingCopied(page);
  expect(await ranges(page)).toBe("[[2,3]]");
});

test("control: Shift + Select after a hold copies the held term, with its notice (R727)", async ({ page }) => {
  await sum(page);
  await holdAt(page, 1);
  await expect.poll(() => ranges(page)).toBe("[[0,1]]");
  await tap(page, KEYCOPY);
  await expect(notice(page)).toHaveText("Copied: 1");
  await expect.poll(() => clipboard(page)).toBe("1");
});

test("control: ⌫ acts on the held term", async ({ page }) => {
  await sum(page);
  await holdAt(page, 1);
  await expect.poll(() => ranges(page)).toBe("[[0,1]]");
  await tap(page, ["bksp"]);
  await expect.poll(() => entryValue(page)).toBe("+2");
});

test("control: x² acts on the held term", async ({ page }) => {
  await sum(page);
  await holdAt(page, 1);
  await expect.poll(() => ranges(page)).toBe("[[0,1]]");
  await tap(page, ["sq"]);
  await expect.poll(() => entryValue(page)).toBe("1^2+2");
});

for (const part of ["input", "result"] as const) {
  test(`control: a hold on a history row's ${part} copies it, with its notice (R276)`, async ({ page }) => {
    await sum(page);
    await tap(page, ["enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await holdOn(page, `${part}:last`, { ms: 700 });
    await expect(notice(page)).toContainText("Copied: ");
    await expect.poll(() => clipboard(page)).toContain("1+2"); // (the fake engine echoes the input as the result)
  });
}

test("control: a hold that drags scrolls the line and copies nothing (R277)", async ({ page }) => {
  await page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    mf.value = "1234567890".repeat(6);
    mf.focus();
    mf.executeCommand("moveToMathfieldEnd");
  });
  await page.waitForTimeout(150);
  const box = await fieldBox(page);
  const left = () => page.evaluate(() => window.n62.entry.field?.shadowRoot?.querySelector<HTMLElement>("[part=content]")?.scrollLeft ?? 0);
  const before = await left();
  await finger(page, box.x + box.width / 2, box.y + box.height / 2, { dx: 150 });
  await expect.poll(left).toBeLessThan(before - 100);
  await nothingCopied(page);
});
