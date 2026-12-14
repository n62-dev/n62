// SPDX-License-Identifier: GPL-3.0-or-later
// R1016: the keyboard help panel. On a desktop (no coarse pointer) the first keyboard key opens the whole keyboard over
// the app, once per device, and presses nothing; any key or a click closes it; `?` in keys mode, the KEYS/TYPE panel's
// "Keys" link and Settings › Help and about › Desktop keys open it again. Expected faces are spec/keyboard.yaml's (R1013).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { entryValue, open, sheet } from "./helpers.ts";

const DESKTOP = { viewport: { width: 1366, height: 768 }, hasTouch: false, isMobile: false };
const base = (): string => `http://localhost:${Number(process.env["PW_PORT"] ?? 5181)}`;
const QUERY = "engine=fake&tips=off&hints=on";

const help = (page: Page) => page.getByTestId("keys-help");
const key = (page: Page, code: string) => help(page).locator(`[data-code="${code}"]`);
const start = async (page: Page, query = QUERY): Promise<void> => {
  await open(page, query);
  await page.evaluate(() => window.n62.entry.focus());
};
/** Open by the first key; close it with a key. */
const seen = async (page: Page): Promise<void> => {
  await page.keyboard.press("Digit1");
  await expect(help(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help(page)).toHaveCount(0);
};
/** The panel's card and every key and legend lie inside the window, none clipped. */
const fits = async (page: Page): Promise<string[]> =>
  help(page).evaluate((root) => {
    const bad: string[] = [];
    const card = root.querySelector(".kh-card");
    if (!card) return ["no card"];
    if (card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1) bad.push("card scrolls");
    for (const el of [card, ...card.querySelectorAll(".kh-key")]) {
      const r = el.getBoundingClientRect();
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push(`outside: ${el.getAttribute("data-code") ?? "card"}`);
    }
    for (const el of card.querySelectorAll<HTMLElement>(".kh-face, .kh-shift, .kh-cap"))
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`clipped: ${el.textContent}`);
    for (const k of card.querySelectorAll(".kh-key")) {
      const face = k.querySelector(".kh-face")?.getBoundingClientRect();
      for (const top of k.querySelectorAll(".kh-cap, .kh-shift"))
        if (face && top.getBoundingClientRect().bottom > face.top + 1) bad.push(`overlap: ${k.getAttribute("data-code")}`);
    }
    return bad;
  });

test.describe("R1016: the keyboard help panel on a desktop", () => {
  let ctx: BrowserContext;
  let page: Page;
  test.beforeEach(async ({ browser }) => {
    ctx = await browser.newContext({ ...DESKTOP, baseURL: base() });
    page = await ctx.newPage();
  });
  test.afterEach(async () => {
    await ctx.close();
  });

  test("the first key opens it and presses nothing; any key closes it; then keys press", async () => {
    await start(page);
    await expect(help(page)).toHaveCount(0);
    await page.keyboard.press("Digit7");
    await expect(help(page)).toBeVisible();
    await expect(key(page, "KeyA")).toContainText("sin");
    await expect(key(page, "KeyJ").locator(".kh-shift")).toHaveText("Undo"); // R1031
    await expect(key(page, "KeyK").locator(".kh-shift")).toHaveText("Redo");
    await expect(key(page, "F7")).toContainText("U1");
    await expect(key(page, "Tab")).toContainText("type mode");
    await expect(key(page, "Escape").locator(".kh-face")).toHaveText("Esc"); // (a cap that says what the face says is drawn once)
    await expect(key(page, "Escape").locator(".kh-cap")).toHaveCount(0);
    expect(await entryValue(page)).toBe("");
    await page.keyboard.press("Digit8");
    await expect(help(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe("");
    await page.keyboard.press("Digit9");
    await expect.poll(() => entryValue(page)).toBe("9");
    await expect(help(page)).toHaveCount(0);
  });

  test("once per device: after a reload the first key presses", async () => {
    await start(page);
    await seen(page);
    await start(page);
    await page.keyboard.press("Digit4");
    await expect.poll(() => entryValue(page)).toContain("4");
    await expect(help(page)).toHaveCount(0);
  });

  test("a click closes it, and nothing under the click is pressed", async () => {
    await start(page);
    await page.keyboard.press("Digit1");
    await expect(help(page)).toBeVisible();
    const d5 = await page.locator('[data-key="d5"]').boundingBox();
    if (!d5) throw new Error("no d5");
    await page.mouse.click(d5.x + d5.width / 2, d5.y + d5.height / 2);
    await expect(help(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe("");
  });

  test("the platform's Back closes it", async () => {
    await start(page);
    await page.keyboard.press("Digit1");
    await expect(help(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => history.state !== null)).toBe(true); // (the panel's Back entry is in)
    await page.goBack();
    await expect(help(page)).toHaveCount(0);
  });

  test("? in keys mode and the panel's Keys link open it again; in type mode ? types", async () => {
    await start(page);
    await seen(page);
    await page.keyboard.press("Shift+Slash");
    await expect(help(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(help(page)).toHaveCount(0);
    await page.getByTestId("desk-help").click();
    await expect(help(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Slash");
    await expect(help(page)).toHaveCount(0);
  });

  test("Settings › Help and about › Desktop keys opens it too, over the list", async () => {
    await start(page);
    await seen(page);
    await page.locator('[data-key="help"]').click(); // (no touch here: tap() cannot)
    await page.locator('[data-key="d8"]').click();
    await sheet(page).locator('[role^="menuitem"][data-id="keys"]').click();
    await expect(help(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(help(page)).toHaveCount(0);
    await expect(page.getByTestId("sheet-title")).toContainText("Desktop keys");
  });

  test("a key held down closes nothing and presses nothing", async () => {
    await start(page);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", code: "Digit3", key: "3", text: "3" });
    await expect(help(page)).toBeVisible();
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", code: "Digit3", key: "3", text: "3", autoRepeat: true });
    await expect(help(page)).toBeVisible();
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", code: "Digit3", key: "3" });
    expect(await entryValue(page)).toBe("");
  });

  test("the board's caps with the layout map; QWERTY's without", async ({ browser }) => {
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, "keyboard", { value: undefined });
    });
    await start(page);
    await page.keyboard.press("Digit1");
    await expect(key(page, "KeyZ").locator(".kh-cap")).toHaveText("Z");
    await expect(key(page, "Semicolon").locator(".kh-cap")).toHaveText(";");
    await expect(key(page, "Minus").locator(".kh-cap")).toHaveText("-");
    await ctx.close();
    ctx = await browser.newContext({ ...DESKTOP, baseURL: base() });
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, "keyboard", { value: { getLayoutMap: () => Promise.resolve(new Map([["KeyZ", "y"], ["KeyY", "z"]])) } });
    });
    page = await ctx.newPage();
    await start(page);
    await page.keyboard.press("Digit1");
    await expect(key(page, "KeyZ").locator(".kh-cap")).toHaveText("Y");
    await expect(key(page, "KeyY").locator(".kh-cap")).toHaveText("Z");
  });

  for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    test(`fits ${viewport.width} × ${viewport.height}`, async () => {
      await page.setViewportSize(viewport);
      await start(page);
      await page.keyboard.press("Digit1");
      await expect(help(page)).toBeVisible();
      expect(await fits(page)).toEqual([]);
    });
  }
});

test("R1016: a touch device's first key presses; no panel", async ({ page }) => {
  await start(page);
  await page.keyboard.press("Digit6");
  await expect.poll(() => entryValue(page)).toContain("6");
  await expect(help(page)).toHaveCount(0);
});
