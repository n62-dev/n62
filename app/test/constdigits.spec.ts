// SPDX-License-Identifier: GPL-3.0-or-later
// R40: the digits past what a constant's σ leaves (G26's uncDigits) are drawn muted, the mark stays ≈ and Copy gives
// every digit; a tap on the row shows σ (2 significant digits) and U = 2σ. The constants are the Find index's own
// chips (find/finder.ts putOnLine, as a pick puts them). Expected values are derived: G·5.972ᴇ24 = 3.98589196ᴇ14
// with σ = 1.5ᴇ-15·5.972ᴇ24 = 8.958ᴇ9, so five digits hold (host.test.ts G26); μ₀·ε₀·c² = 1 exactly, σ 0 (G81).
import { expect, test, type Page } from "@playwright/test";
import { COPY, lastResult, open, tap, tapTwice } from "./helpers.ts";
import type * as Finder from "../src/find/finder.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.describe.configure({ mode: "serial" });

const done = (page: Page, n: number) => expect(page.locator('[data-status="done"]')).toHaveCount(n);
const lastMark = (page: Page) => page.getByTestId("mark").last();
const muted = (page: Page) => lastResult(page).locator(".unc");
const digitsOf = (s: string | null): string => (s ?? "").replace(/[^0-9]/g, "");
const ready = (page: Page) => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });

/** The Find index's constant `id` on the entry line, as a pick puts it (its value, σ, basis and leaves). */
async function putConst(page: Page, id: string): Promise<void> {
  await page.evaluate(async (cid) => {
    const url = "/src/find/finder.ts";
    const f = (await import(/* @vite-ignore */ url)) as typeof Finder;
    const it = (await f.loadIndex(true)).byId.get(`const:${cid}`);
    if (!it) throw new Error(`no constant ${cid} in the index`);
    f.putOnLine(window.n62.entry, it);
  }, id);
}

/** G × 5.972ᴇ24, Enter. */
async function gTimesEarth(page: Page, rows: number): Promise<void> {
  await putConst(page, "G");
  await tap(page, ["mul", "d5", "dot", "d9", "d7", "d2", "emark", "d2", "d4", "enter"]);
  await done(page, rows);
}

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await ready(page);
});

test("G × 5.972ᴇ24: the digits past uncDigits are muted, the mark is ≈, Copy gives every digit; the same cut at 30 digits", async ({ page }) => {
  await gTimesEarth(page, 1);
  await expect(lastMark(page)).toHaveAttribute("data-mark", "≈");
  await expect(lastResult(page)).toHaveAttribute("data-text", "3.98589196E14");
  await expect(muted(page)).toHaveCount(1);
  expect(digitsOf(await muted(page).textContent())).toBe("9196"); // 3.9858 hold: σ's first digit is at 10⁹
  const color = (sel: string) => page.locator(sel).last().evaluate((e) => getComputedStyle(e).color);
  const mutedColor = await page.evaluate(() => {
    const p = document.createElement("p");
    p.style.color = "var(--muted)";
    document.body.append(p);
    const c = getComputedStyle(p).color;
    p.remove();
    return c;
  });
  expect(await color('[data-testid="result"] .result .unc')).toBe(mutedColor);
  await tap(page, COPY);
  await expect(page.getByTestId("notice")).toHaveText("Copied: 398 589 196 000 000");
  await expect.poll(async () => digitsOf(await page.evaluate(() => navigator.clipboard.readText()))).toMatch(/^398589196/);
  await page.evaluate(() => window.n62.session.setDigits(30));
  await gTimesEarth(page, 2);
  await expect(lastMark(page)).toHaveAttribute("data-mark", "≈");
  expect(digitsOf(await muted(page).textContent())).toBe("9196000000"); // 398589196000000: the same five digits hold
});

// G355 (night review 2026-11-14, lo-1): Ans and the row's chip keep its σ. 2·3.98589196E14 = 7.97178392E14 with σ
// 2·8.958E9 = 1.7916E10 (derived: linear), so four digits hold (exponent 14 minus 10); before G355 nothing was muted.
test("G × 5.972ᴇ24, then Ans × 2 and the row's chip × 2: twice σ, four digits hold", async ({ page }) => {
  await gTimesEarth(page, 1);
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "7.97178392E14");
  await expect(lastMark(page)).toHaveAttribute("data-mark", "≈");
  expect(digitsOf(await muted(page).textContent())).toBe("78392");
  await tapTwice(page.locator('[data-testid="result"]').first().locator(".result"));
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "7.97178392E14");
  expect(digitsOf(await muted(page).textContent())).toBe("78392");
});

test("only exact constants (c): no muted digit; μ₀ × ε₀ × c² from chips is 1, ≈, none either, also beside a user's pasl_fine_structure", async ({ page }) => {
  await putConst(page, "c");
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "599584916");
  await expect(muted(page)).toHaveCount(0);
  const muEpsC2 = async () => {
    const rows = (await page.locator('[data-status="done"]').count()) + 1;
    await putConst(page, "mu_0");
    await tap(page, ["mul"]);
    await putConst(page, "epsilon_0");
    await tap(page, ["mul"]);
    await putConst(page, "c");
    await tap(page, ["sq", "enter"]);
    await done(page, rows);
    await expect(lastResult(page)).toHaveAttribute("data-text", "1");
    await expect(lastMark(page)).toHaveAttribute("data-mark", "≈");
    await expect(muted(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.n62.session.units.at(-1)?.facts?.uncDigits)).toBeUndefined();
  };
  await muEpsC2();
  // our leaf names are ours (family 9): a user's variable of the same name changes neither the value nor σ
  await page.evaluate(() => window.n62.session.submit("x", "pasl_fine_structure:=5"));
  await expect(page.locator('[data-testid="result"]')).toHaveCount(3);
  await muEpsC2();
});

test("a tap on the row shows its σ line, a second hides it; with Muted digits a tap shows nothing; the setting goes into a preset and survives a relaunch", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 }); // the presets' sheet, as presetsMode.spec.ts
  await gTimesEarth(page, 1);
  const sigma = page.getByTestId("sigma");
  await expect(sigma).toHaveCount(0);
  await lastMark(page).tap();
  await expect(sigma).toHaveText("σ = 9.0ᴇ9 · U = 2σ = 1.8ᴇ10 (k = 2)"); // 2 × 8.958ᴇ9 = 1.7916ᴇ10
  await lastMark(page).tap();
  await expect(sigma).toHaveCount(0);
  // Settings › Numbers › Uncertainty (row 4): a digit steps the value row to Muted digits
  await tap(page, ["help", "d3", "d4"]);
  await expect(page.getByTestId("menu").locator('[data-id="uncertainty"] [data-option="muted"]')).toHaveAttribute("aria-pressed", "true"); // Muted digits
  await tap(page, ["esc", "esc", "esc"]);
  await expect(page.getByTestId("menu")).toHaveCount(0);
  await lastMark(page).tap();
  await expect(muted(page)).toHaveCount(1); // the digits stay muted
  await expect(sigma).toHaveCount(0);
  // a preset holds it (Numbers): saved with Muted digits, applied after a change back
  await tap(page, ["@mode", "d1"]);
  await page.getByTestId("menu").locator('[role^="menuitem"][data-id="save"]').tap();
  await expect(page.getByTestId("entry-label")).toHaveText("Preset name");
  await tap(page, ["emark", "enter"]); // the name "p" (the ᴇ key's Alpha letter, locked in lower case, R776)
  await expect(page.getByTestId("notice")).toHaveText("Saved p");
  await page.evaluate(() => (window.n62.session.settings.uncertainty = "sigma"));
  await tap(page, ["@mode", "d1"]);
  await page.getByTestId("menu").locator('[role^="menuitem"][data-id="p1"]').tap();
  await expect.poll(() => page.evaluate(() => window.n62.session.settings.uncertainty)).toBe("muted");
  await page.waitForTimeout(800); // the store write is debounced
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined);
  await ready(page);
  expect(await page.evaluate(() => window.n62.session.settings.uncertainty)).toBe("muted");
});

test("R40f1: on keys alone the picked row's why-line holds the σ line after a dot; with Muted digits it holds none", async ({ page }) => {
  await gTimesEarth(page, 1);
  await tap(page, ["up"]); // picks the row (P4), no touch
  const why = page.getByTestId("row-why");
  await expect(why).toContainText("G (± 1.5·10⁻¹⁵)");
  await expect(why).toContainText(" · σ = 9.0ᴇ9 · U = 2σ = 1.8ᴇ10 (k = 2)");
  await expect(page.getByTestId("sigma")).toHaveCount(0); // the row's own σ line stays a tap's
  await tap(page, ["esc"]);
  await page.evaluate(() => (window.n62.session.settings.uncertainty = "muted"));
  await tap(page, ["up"]);
  await expect(why).toContainText("G (± 1.5·10⁻¹⁵)");
  await expect(why).not.toContainText("σ");
});

test("R40f1: at phone width (400 px) the why-line wraps, so the σ part is not cut off, and the keys and the row bar stay put", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await putConst(page, "G"); // two constants with a σ: the line is longer than one line holds
  await tap(page, ["mul"]);
  await putConst(page, "alpha");
  await tap(page, ["enter"]);
  await done(page, 1);
  const keysTop = () => page.locator('[data-key="enter"]').evaluate((e) => e.getBoundingClientRect().top);
  const before = await keysTop();
  await tap(page, ["up"]);
  const why = page.getByTestId("row-why");
  await expect(why).toContainText("(k = 2)");
  const fit = await why.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
  expect(fit.sw).toBeLessThanOrEqual(fit.cw);
  expect(await keysTop()).toBe(before); // the keys do not move
  await expect(page.getByTestId("row-actions")).toHaveCount(0); // R940: no buttons; the why line alone
  const line = await page.locator(".entry").boundingBox();
  const wb = await why.boundingBox();
  expect(wb!.y + wb!.height).toBeLessThanOrEqual(line!.y + line!.height + 1); // the why-line ends at the entry line's bottom edge
});
