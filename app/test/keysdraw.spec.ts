// SPDX-License-Identifier: GPL-3.0-or-later
// R1015 (decisions.md "Owner answers 2026-12-12", desktop keys): keys mode drawn. While a keyboard is in use (R783's flag)
// each keypad key shows its keyboard key in the top line's right corner, the round pad's cells show a KEYS or TYPE panel (a
// touch there still reaches the pad), and keys mode draws a block caret. The flag starts on where no coarse pointer exists.
// Expected keys are derived from spec/keyboard.yaml's places (R1013); no key moves (docs/03 rule 8).
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { entryValue, open } from "./helpers.ts";

const DESKTOP = { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false };
const KEY_SHADOW = / 0px 2px 0px 0px$/; // Key shadows on (R156): the line under a key
const base = (): string => `http://localhost:${Number(process.env["PW_PORT"] ?? 5181)}`;

const focus = (page: Page): Promise<void> => page.evaluate(() => window.n62.entry.focus());
const cap = (page: Page, id: string) => page.locator(`[data-key="${id}"] .deskcap`);
const panel = (page: Page) => page.getByTestId("desk-panel");
const start = async (page: Page): Promise<void> => {
  await open(page);
  await focus(page);
};
/** The drawn width of the caret's bar (MathLive's `::after` in the field's shadow root). */
const caretWidth = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const c = window.n62.entry.field?.shadowRoot?.querySelector(".ML__caret, .ML__text-caret");
    return c ? parseFloat(getComputedStyle(c, "::after").width) : -1;
  });
const boxes = (page: Page): Promise<string> =>
  page.evaluate(() => JSON.stringify([...document.querySelectorAll("[data-key]")].map((k) => [k.getAttribute("data-key"), k.getBoundingClientRect().toJSON()])));
/** The keys whose Shift legend's drawn text reaches into the corner's box. */
const clashes = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-key]")].flatMap((key) => {
      const corner = key.querySelector(".deskcap");
      const legend = key.querySelector(".shiftlegend");
      if (!corner || !legend?.textContent) return [];
      const range = document.createRange();
      range.selectNodeContents(legend);
      const t = range.getBoundingClientRect();
      const c = corner.getBoundingClientRect();
      return t.right > c.left + 0.5 && t.left < c.right && t.bottom > c.top && t.top < c.bottom ? [`${key.dataset["key"]}: ${legend.textContent}`] : [];
    }),
  );

test.describe("R1015: a desktop draws the keyboard on the keypad", () => {
  let ctx: BrowserContext;
  let page: Page;
  test.beforeEach(async ({ browser }) => {
    ctx = await browser.newContext({ ...DESKTOP, baseURL: base() });
    page = await ctx.newPage();
  });
  test.afterEach(async () => {
    await ctx.close();
  });

  test("the flag starts on: each placed key shows its keyboard key, the self-evident ones none", async () => {
    await start(page);
    for (const [id, text] of [["sin", "A"], ["math", "W"], ["sq", "Z"], ["alpha", "Tab"], ["esc", "Esc"], ["u1", "F7"], ["fmt", "`"], ["comma", "V"], ["add", "P"]] as const) {
      await expect(cap(page, id), id).toHaveAttribute("data-cap", text);
      await expect(cap(page, id), id).toBeVisible();
    }
    for (const id of ["d7", "dot", "space", "enter", "bksp", "shift", "undo", "help"]) await expect(cap(page, id), id).toHaveCount(0);
    // the corner is at the right of the top line
    const key = await page.locator('[data-key="sin"]').boundingBox();
    const box = await cap(page, "sin").boundingBox();
    if (!key || !box) throw new Error("no box");
    expect(box.x + box.width).toBeGreaterThan(key.x + key.width - 10);
    expect(box.y).toBeLessThan(key.y + 6);
  });

  test("the panel says KEYS or TYPE and follows Tab and Esc; the caret is a block in keys mode", async () => {
    await start(page);
    await page.keyboard.press("Digit1");
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByTestId("desk-mode")).toHaveText("KEYS");
    await expect.poll(() => caretWidth(page)).toBeGreaterThan(5);
    await page.keyboard.press("Tab");
    await expect(panel(page).getByTestId("desk-mode")).toHaveText("TYPE");
    await expect.poll(() => caretWidth(page)).toBe(0);
    await page.keyboard.press("Escape");
    await expect(panel(page).getByTestId("desk-mode")).toHaveText("KEYS");
    await expect.poll(() => caretWidth(page)).toBeGreaterThan(5);
  });

  test("the panel lies over the round pad and lets a click through to it; no key moves", async () => {
    await start(page);
    await page.keyboard.press("Digit1");
    await page.keyboard.press("Digit2");
    await expect(panel(page)).toBeVisible();
    const pad = await page.locator("[data-trackpad]").first().boundingBox();
    const over = await panel(page).boundingBox();
    if (!pad || !over) throw new Error("no box");
    expect(over.x).toBeLessThanOrEqual(pad.x + 1);
    expect(over.y).toBeLessThanOrEqual(pad.y + 1);
    expect(over.x + over.width).toBeGreaterThanOrEqual(pad.x + pad.width - 1);
    expect(over.y + over.height).toBeGreaterThanOrEqual(pad.y + pad.height - 1);
    const left = await page.locator('[data-key="left"]').boundingBox();
    if (!left) throw new Error("no left");
    await page.mouse.click(left.x + left.width / 2, left.y + left.height / 2);
    await page.keyboard.press("Digit3");
    await expect.poll(() => entryValue(page)).toBe("132");
    await expect(panel(page)).toBeVisible(); // (a mouse is no touch: the flag stays)
  });

  test("a key pressed shows the character the board types at that place", async () => {
    await start(page);
    const cdp = await ctx.newCDPSession(page);
    await expect(cap(page, "sq")).toHaveAttribute("data-cap", "Z");
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyZ", key: "y", text: "y" });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyZ", key: "y" });
    await expect(cap(page, "sq")).toHaveAttribute("data-cap", "Y");
  });

  test("where the browser gives the layout map, the board's caps are shown from the start", async () => {
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, "keyboard", { value: { getLayoutMap: () => Promise.resolve(new Map([["KeyZ", "y"], ["Backquote", "^"]])) } });
    });
    await start(page);
    await expect(cap(page, "sq")).toHaveAttribute("data-cap", "Y");
    await expect(cap(page, "fmt")).toHaveAttribute("data-cap", "^");
    await expect(cap(page, "sin")).toHaveAttribute("data-cap", "A");
  });

  test("R1114: with the panel up the round pad draws no key shadow below it; the keys keep theirs and none moves", async () => {
    await page.setViewportSize({ width: 1440, height: 650 }); // (the circle fills its rows: its bottom edge is the panel's)
    await open(page);
    await expect(page.locator("html")).toHaveAttribute("data-shadow", "on");
    const before = await boxes(page);
    await focus(page);
    await page.keyboard.press("Digit1");
    for (const mode of ["KEYS", "TYPE"]) {
      if (mode === "TYPE") await page.keyboard.press("Tab");
      await expect(panel(page).getByTestId("desk-mode")).toHaveText(mode);
      await expect(page.locator(".trackpad"), mode).toHaveCSS("box-shadow", "none");
      await expect(page.locator('[data-key="sin"]'), mode).toHaveCSS("box-shadow", KEY_SHADOW);
      expect(await boxes(page), mode).toBe(before);
    }
  });

  for (const [name, viewport] of [["wide 1366 × 768", { width: 1366, height: 768 }], ["narrow 360 × 740", { width: 360, height: 740 }]] as const)
    test(`no Shift legend runs into its corner, and no key moves (${name})`, async () => {
      await page.setViewportSize(viewport);
      await open(page);
      const before = await boxes(page);
      await focus(page);
      await page.keyboard.press("Digit1");
      await expect(cap(page, "sin")).toBeVisible();
      await expect.poll(() => clashes(page)).toEqual([]);
      expect(await boxes(page)).toBe(before);
      // the panel's own text is not cut
      expect(await panel(page).evaluate((p) => p.scrollHeight <= p.clientHeight && p.scrollWidth <= p.clientWidth)).toBe(true);
    });
});

test.describe("R1015: a touch device", () => {
  test("Pixel 7: nothing is drawn until a key is pressed; a touch on the panel's area moves the caret and ends it", async ({ browser }) => {
    const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: base() });
    const page = await ctx.newPage();
    await start(page);
    await expect(cap(page, "sin")).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator(".trackpad")).toHaveCSS("box-shadow", KEY_SHADOW); // (R1114: no panel, the pad keeps its shadow)
    await page.keyboard.type("12");
    await expect(cap(page, "sin")).toBeVisible();
    await expect(panel(page).getByTestId("desk-mode")).toHaveText("TYPE");
    const left = await page.locator('[data-key="left"]').boundingBox();
    if (!left) throw new Error("no left");
    await page.touchscreen.tap(left.x + left.width / 2, left.y + left.height / 2);
    await expect(panel(page)).toHaveCount(0);
    await expect(cap(page, "sin")).toHaveCount(0);
    await expect(page.locator(".trackpad")).toHaveCSS("box-shadow", KEY_SHADOW);
    await page.keyboard.type("3");
    await expect.poll(() => entryValue(page)).toBe("132");
    await expect(panel(page)).toBeVisible();
    await ctx.close();
  });
});
