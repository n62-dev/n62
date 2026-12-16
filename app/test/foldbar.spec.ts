// SPDX-License-Identifier: GPL-3.0-or-later
// R724, R786 (decisions.md P16; owner 2026-11-17, 2026-11-20): ⌄ at the bar's left end folds by a tap, and folded the bar
// and the slice are one 44 px row: ⌃ · Home | CAS · the free stretch · ⇧/α · the modes · ☰ (R940: a pick adds nothing).
// The fake engine; touches through CDP (helpers.ts `touch`).
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, splitOn, tap, touch } from "./helpers.ts";
import { finger } from "./core-lib.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"], actionTimeout: 10_000 }); // (a missing control fails in 10 s, not at the clipboard budget)

const CHEV = '[data-testid="fold-chevron"]';
const FBAR = '[data-testid="folded-bar"]';
const LINE = '[data-testid="entry"]';
const keys = (p: Page) => p.getByTestId("keys");
const isFolded = (p: Page, on: boolean) => expect(keys(p)).toHaveAttribute("data-folded", String(on));
const results = (p: Page) => p.locator('[data-testid="result"] .result');
const fbar = (p: Page) => p.locator(FBAR);
const clipboard = (p: Page): Promise<string> => p.evaluate(() => navigator.clipboard.readText());
type Box = { x: number; y: number; width: number; height: number };
async function box(p: Page, sel: string): Promise<Box> {
  const b = await p.locator(sel).first().boundingBox({ timeout: 5000 });
  if (!b) throw new Error(`${sel} is not visible`);
  return b;
}
const counts = (p: Page) => p.evaluate(async () => ({ ...(await window.n62.session.uses()).state.counts }));
async function swipeLine(p: Page, dy: number): Promise<void> {
  const f = await touch(p, LINE);
  await f.move(0, dy, 4);
  await f.end();
}
const fold = async (p: Page): Promise<void> => {
  await swipeLine(p, 40);
  await isFolded(p, true);
};
async function rows(p: Page, n = 2): Promise<void> {
  for (let i = 1; i <= n; i++) await tap(p, [`d${i}`, "enter"]);
  await expect(p.locator('[data-status="done"]')).toHaveCount(n);
}
test.beforeEach(async ({ page }) => {
  await open(page);
  await expect(keys(page)).toHaveAttribute("data-fold-ready", "true");
});

test("⌄ is the bar's first control in Home and CAS at 360, 392 and 412: at its left end, at least 28 × 28, named; a tap folds and counts fold.tap; ⌃ stands at the same x", async ({ page }) => {
  for (const width of [360, 392, 412]) {
    await page.setViewportSize({ width, height: 800 });
    for (const view of ["home", "cas"]) {
      await page.getByTestId(view === "home" ? "tab-home" : "tab-slot").tap(); // R782: slot 2 holds CAS
      await expect.poll(() => page.evaluate(() => window.n62.session.view)).toBe(view);
      const chev = page.locator(CHEV);
      await expect(chev).toHaveAccessibleName("Fold the keys");
      await expect(page.locator(`[data-testid="bar"] ${CHEV}`)).toHaveCount(1); // inside the bar, not the entry row
      const [b, bar, place] = await Promise.all([box(page, CHEV), box(page, '[data-testid="bar"]'), box(page, '[data-testid="place"]')]);
      expect(b.width).toBeGreaterThanOrEqual(28);
      expect(b.height).toBeGreaterThanOrEqual(28);
      expect(Math.abs(b.x - bar.x), `${width} ${view}: at the bar's left end`).toBeLessThanOrEqual(1);
      expect(b.x + b.width, `${width} ${view}: Apps ▾ follows`).toBeLessThanOrEqual(place.x + 0.5);
      await chev.tap();
      await isFolded(page, true);
      await expect(chev).toHaveCount(0); // hidden while folded
      const up = await box(page, '[data-testid="fold-slice"]');
      expect(Math.abs(up.x - b.x), `${width} ${view}: ⌃ at ⌄'s x`).toBeLessThanOrEqual(1);
      await page.getByTestId("fold-slice").tap();
      await isFolded(page, false);
    }
  }
  await expect.poll(async () => (await counts(page))["fold.tap"]).toBe(6);
});

test("⌄ is no control in Function (an empty cell, the next control at Home's x) and absent in the wide layout", async ({ page }) => {
  await expect(page.locator(CHEV)).toHaveCount(1);
  const home = (await box(page, '[data-testid="place"]')).x;
  await tap(page, ["@symb"]);
  await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
  await expect(page.locator(CHEV)).toHaveCount(0);
  await expect(page.locator('[data-testid="bar"] [data-item="fold"]')).toHaveCount(0);
  expect((await box(page, '[data-testid="place"]')).x).toBe(home); // the cell is empty, nothing to its right moved
  await page.setViewportSize({ width: 1340, height: 800 });
  await open(page);
  await expect(keys(page)).toHaveAttribute("data-fold-ready", "true");
  await expect(page.locator(LINE)).toBeVisible();
  await expect(page.locator(CHEV)).toHaveCount(0);
});

test("the entry line has its full width: no left padding is kept for ⌄ (the field's own, at most --sp-3)", async ({ page }) => {
  const [field, row] = await Promise.all([box(page, `${LINE} math-field`), box(page, LINE)]);
  expect(Math.abs(field.x - (row.x + 12))).toBeLessThanOrEqual(1); // --sp-3, the row's padding
  const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-testid="entry"] math-field')!).paddingLeft));
  expect(pad).toBeLessThanOrEqual(12); // the field's own --sp-25, not --chev-pad (24)
});

test("folded at 412 × 815: one 44 px row at the bottom holds ⌃, Home, CAS, the slot, the modes and ☰; no separate slice; the screen is 771 px", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 815 });
  await fold(page);
  const b = await box(page, FBAR);
  expect(b.height).toBe(44);
  expect(b.y + b.height).toBe(815);
  for (const id of ["fold-slice", "tab-home", "tab-slot", "mod-slot", "menu-button"]) await expect(fbar(page).getByTestId(id)).toBeVisible();
  await expect(page.locator('[data-testid="bar"]')).toHaveCount(1); // one bar: the folded row's
  await expect(fbar(page).getByTestId("bar")).toHaveCount(1);
  for (const id of ["chip-format", "chip-angle"]) await expect(fbar(page).getByTestId(id)).toBeVisible(); // R856: the modes group
  await expect(fbar(page).getByTestId("place")).toBeHidden(); // no Apps ▾
  expect((await box(page, ".keys")).height).toBe(44);
  const screen = await page.evaluate(() => document.querySelector(".screen")?.getBoundingClientRect().height ?? 0);
  console.log(`folded history height at 412 × 815: ${screen}`);
  expect(screen).toBe(771);
  const s = await box(page, '[data-testid="fold-slice"]');
  expect(s.x).toBeLessThan(b.x + 1); // ⌃ in ⌄'s spot, at the bar's left end
});

test("☰ while folded opens Home's five rows with the keys still down", async ({ page }) => {
  await rows(page);
  await fold(page);
  await fbar(page).getByTestId("menu-button").tap();
  await expect(sheet(page).getByRole("menuitem")).toHaveCount(5);
  await expect(sheet(page).getByRole("menuitem").nth(4)).toContainText("Copy as");
  await isFolded(page, true);
  const m = await box(page, '[data-testid="menu"]');
  expect(m.y + m.height).toBeLessThanOrEqual((await box(page, FBAR)).y + 1); // over the history, the folded bar uncovered
});

test("a pick while folded: no buttons in the folded bar; Copy as › Full value writes what a hold copies, the keys stay down; Shift + ᴇ opens Store in", async ({ page }) => {
  await rows(page);
  await fold(page);
  await finger(page, "result:last", { ms: 700 }); // a hold copies
  await expect(page.getByTestId("notice")).toHaveText(/^Copied: \d/);
  const held = await clipboard(page);
  await page.evaluate(() => navigator.clipboard.writeText("-"));
  await results(page).last().tap();
  await expect(page.getByTestId("row-actions")).toHaveCount(0);
  await fbar(page).getByTestId("menu-button").tap();
  await sheet(page).locator('[data-id="copy-as"]').tap();
  await sheet(page).locator('[data-id="full"]').tap();
  await expect.poll(() => clipboard(page)).toBe(held);
  await isFolded(page, true);
  await results(page).last().tap();
  await page.keyboard.press("Alt+Shift+E"); // Shift + ᴇ: no key is on screen folded, so the chord
  await expect(page.getByTestId("store")).toBeVisible();
  await isFolded(page, true);
});

test("unfolding from the folded bar: ⌃ and a 30 px drag up from ☰ that opens nothing, on the lift; a tap on the free stretch does nothing (R773)", async ({ page }) => {
  await rows(page);
  await fold(page);
  await fbar(page).getByTestId("fold-slice").tap();
  await isFolded(page, false);
  await fold(page);
  await fbar(page).getByTestId("fold-free").tap();
  await page.waitForTimeout(200);
  await isFolded(page, true); // owner, 2026-11-19: the free stretch is no control
  await page.evaluate(() => navigator.clipboard.writeText("-"));
  await results(page).last().tap();
  const f = await touch(page, `${FBAR} [data-testid="menu-button"]`);
  await f.move(0, -30, 4);
  await page.waitForTimeout(150);
  await isFolded(page, true); // armed, not acted: the finger is still down
  await f.end();
  await isFolded(page, false);
  await page.waitForTimeout(200);
  await expect(sheet(page)).toBeHidden(); // no ☰ list
  expect(await clipboard(page)).toBe("-");
});

test("the folded bar's states: the busy ring on the current tile, Shift in the slot", async ({ page }) => {
  await open(page, "engine=fake&delay=800");
  await expect(keys(page)).toHaveAttribute("data-fold-ready", "true");
  await tap(page, ["shift"]);
  await fold(page);
  await expect(fbar(page).getByTestId("mod-shift")).toHaveText("⇧");
  await page.evaluate(() => window.n62.session.releaseModifiers());
  await expect(fbar(page).getByTestId("mod-shift")).toHaveCount(0);
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await expect(fbar(page).getByTestId("tab-home").locator(".tile")).toHaveAttribute("data-ring", "true");
  await expect(page.getByTestId("busy-status")).toHaveText("Working");
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await expect(fbar(page).getByTestId("tab-home").locator(".tile")).toHaveAttribute("data-ring", "false");
  await isFolded(page, true);
});

for (const split of [false, true])
test(`at 360 × 740 the folded bar fits with a pick, the same as without: every target at least 44 px high and 32 px wide, none overlapping (R940${split ? ", the chip split, R1039" : ""})`, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  if (split) await splitOn(page);
  await rows(page);
  await fold(page);
  await results(page).last().tap();
  await expect(page.getByTestId("row-actions")).toHaveCount(0);
  const boxes = await fbar(page).locator("button").evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { id: (e as HTMLElement).dataset["testid"] ?? e.textContent ?? "", x: r.x, y: r.y, width: r.width, height: r.height };
  }).filter((b, i) => b.width > 0 && (els[i] as HTMLElement).checkVisibility({ visibilityProperty: true })).sort((a, b) => a.x - b.x));
  expect(boxes.length).toBe(split ? 7 : 6); // ⌃, Home, slot 2, the mode chip (R1039: its word and number are two with the split, R977), the angle word, ☰ (R940: no Store ▶ · Copy ›; the modes stay)
  const items = await fbar(page).locator("[data-item]").evaluateAll((els) =>
    els.filter((e) => (e as HTMLElement).checkVisibility({ visibilityProperty: true })).map((e) => ({ n: (e as HTMLElement).dataset["item"], r: e.getBoundingClientRect() })).filter((e) => e.r.width > 0).sort((a, b) => a.r.x - b.r.x).map((e) => e.n));
  expect(items).toEqual(split ? ["unfold", "home", "slot", "mode", "digits", "angle", "menu"] : ["unfold", "home", "slot", "mode", "angle", "menu"]); // the lock's folded-bar: (barItems.ts FOLDED_BAR_ITEMS; R977: the chip's number, drawn with the split on)
  for (const b of boxes) {
    expect(b.height, b.id).toBeGreaterThanOrEqual(44);
    expect(b.width, b.id).toBeGreaterThanOrEqual(32);
    expect(b.x, b.id).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, b.id).toBeLessThanOrEqual(360.5);
  }
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.x, boxes[i]!.id).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width - 0.5);
  await expect(fbar(page).getByTestId("tab-slot").locator(".nm")).toBeVisible(); // R782: each pill is its glyph and a short name
  await expect(fbar(page).getByTestId("tab-home").locator(".nm")).toBeVisible();
  const screen = await page.evaluate(() => document.querySelector(".screen")?.getBoundingClientRect().height ?? 0);
  console.log(`folded history height at 360 × 740: ${screen}`);
});

/** The data-item of the focused control (or its test id). */
const focused = (p: Page): Promise<string> =>
  p.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    return e?.dataset["item"] ?? e?.dataset["testid"] ?? e?.tagName ?? "";
  });
/** Shift + Tab from the line until ⌃ has the focus (at most 40 presses; R1014: Tab on the line switches the keyboard's mode). */
async function tabToUnfold(p: Page): Promise<void> {
  for (let i = 0; i < 40 && (await focused(p)) !== "unfold"; i++) await p.keyboard.press("Shift+Tab");
  expect(await focused(p)).toBe("unfold");
}

test("a drag up that unfolds leaves no stale drag: Alt+K folds, Shift + Tab to ⌃, Enter unfolds", async ({ page }) => {
  await rows(page);
  await fold(page);
  await results(page).last().tap();
  const f = await touch(page, `${FBAR} [data-testid="menu-button"]`);
  await f.move(0, -30, 4);
  await f.end(); // a moved touch: no click follows
  await isFolded(page, false);
  await page.waitForTimeout(100);
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.press("Alt+KeyK");
  await isFolded(page, true);
  await tabToUnfold(page);
  await page.keyboard.press("Enter"); // a click with no pointerdown before it
  await isFolded(page, false);
});

for (const split of [false, true])
test(`Tab walks the folded bar with a pick in its pinned order: ⌃, Home, slot 2, the mode chip${split ? "'s word and number (the split on, R977)" : " (one button, R1039)"}, the angle word, ☰`, async ({ page }) => {
  if (split) await splitOn(page);
  await rows(page);
  await fold(page);
  await results(page).last().tap();
  await expect(page.getByTestId("row-actions")).toHaveCount(0);
  await page.evaluate(() => window.n62.entry.focus());
  await tabToUnfold(page);
  const walk = ["unfold"];
  for (let i = 0; i < (split ? 6 : 5); i++) {
    await page.keyboard.press("Tab");
    walk.push(await focused(page));
  }
  expect(walk).toEqual(split ? ["unfold", "home", "slot", "mode", "digits", "angle", "menu"] : ["unfold", "home", "slot", "mode", "angle", "menu"]); // R977: the chip's number after its word, with the split on
});

test("the swipe down on the line acts on the lift: still folded-not while the finger is down; back to the start and lifting cancels (R773)", async ({ page }) => {
  let f = await touch(page, LINE);
  await f.move(0, 30, 4);
  await page.waitForTimeout(150);
  await isFolded(page, false); // armed, the finger still down
  await f.end();
  await isFolded(page, true);
  await page.getByTestId("fold-slice").tap();
  await isFolded(page, false);
  f = await touch(page, LINE);
  await f.move(0, 30, 4);
  await f.move(0, 0, 4); // back at the start
  await f.end();
  await page.waitForTimeout(200);
  await isFolded(page, false);
  f = await touch(page, LINE); // between 12 and 24 px at the lift: nothing either
  await f.move(0, 30, 4);
  await f.move(0, 18, 2);
  await f.end();
  await page.waitForTimeout(200);
  await isFolded(page, false);
});

test("the drag up on the folded bar acts on the lift; back to the start and lifting leaves it folded (R773)", async ({ page }) => {
  await rows(page);
  await fold(page);
  let f = await touch(page, `${FBAR} [data-testid="fold-free"]`);
  await f.move(0, -30, 4);
  await page.waitForTimeout(150);
  await isFolded(page, true);
  await f.move(0, 0, 4);
  await f.end();
  await page.waitForTimeout(200);
  await isFolded(page, true);
  f = await touch(page, `${FBAR} [data-testid="fold-free"]`);
  await f.move(0, -30, 4);
  await f.end();
  await isFolded(page, false);
});

test("the folded bar's other ways back: Esc and Back unfold; the history still scrolls with a vertical drag, folded (R773)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 }); // nine rows overflow the history
  await rows(page, 9);
  await fold(page);
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.press("Escape");
  await isFolded(page, false);
  await fold(page);
  await page.goBack();
  await isFolded(page, false);
  await fold(page);
  const history = page.locator("section.history").first();
  await history.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const before = await history.evaluate((el) => el.scrollTop);
  const f = await touch(page, page.locator('[data-status="done"]').last());
  await f.move(0, 60, 6);
  await f.end();
  await page.waitForTimeout(300);
  expect(before).toBeGreaterThan(0);
  expect(await history.evaluate((el) => el.scrollTop)).toBeLessThan(before);
  await isFolded(page, true);
});

for (const [width, height] of [[360, 740], [412, 915]] as const)
  test(`R856: folded, the modes group stands in the free stretch, the word at the open bar's x; a pick leaves it as it is (R940) at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await rows(page);
    const open = await box(page, '[data-testid="chip-angle"]');
    await fold(page);
    const group = fbar(page).getByTestId("bar-modes");
    await expect(group.getByTestId("chip-format")).toBeVisible();
    await expect(group.getByTestId("chip-angle")).toHaveText("RAD");
    const word = await box(page, `${FBAR} [data-testid="chip-angle"]`);
    expect([word.x, word.width]).toEqual([open.x, open.width]);
    const free = await box(page, '[data-testid="fold-free"]');
    const slot = await box(page, `${FBAR} [data-testid="tab-slot"]`);
    const fmt = await box(page, `${FBAR} [data-testid="chip-format"]`);
    expect(free.x).toBeGreaterThanOrEqual(slot.x + slot.width - 0.5); // the stretch, then the group
    expect(fmt.x).toBeGreaterThanOrEqual(free.x + free.width - 0.5);
    const items = await fbar(page).locator("[data-item]").evaluateAll((els) =>
      els.filter((e) => (e as HTMLElement).checkVisibility({ visibilityProperty: true })).map((e) => ({ n: (e as HTMLElement).dataset["item"], x: e.getBoundingClientRect().x })).sort((a, b) => a.x - b.x).map((e) => e.n));
    expect(items).toEqual(["unfold", "home", "slot", "mode", "angle", "menu"]); // R1039: one chip button by default
    await fbar(page).getByTestId("chip-angle").tap(); // a tap on the word works folded too
    await expect(fbar(page).getByTestId("chip-angle")).toHaveText("DEG");
    await results(page).last().tap();
    await expect(page.getByTestId("row-actions")).toHaveCount(0);
    await expect(group).toBeVisible(); // R940: the pick leaves the modes group as it was
    await expect(fbar(page).getByTestId("chip-angle")).toBeVisible();
  });

/** One finger at (x, y): down, `ms` still, then up (no move). */
async function fingerAt(p: Page, x: number, y: number, ms = 0): Promise<void> {
  const cdp = await p.context().newCDPSession(p);
  const at = [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at });
  if (ms) await p.waitForTimeout(ms);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
/** The drawn middle of the atom before offset `o` and a point 2 px inside its right edge (after a render). */
const atomAt = (p: Page, o: number): Promise<{ x: number; y: number }> =>
  p.evaluate(async (k) => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    mf.minFontScale = mf.minFontScale;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const b = mf.getElementInfo(k)?.bounds;
    if (!b) throw new Error(`no bounds at ${k}`);
    return { x: b.right - 2, y: (b.top + b.bottom) / 2 };
  }, o);
const caret = (p: Page) => p.evaluate(() => window.n62.entry.field?.position ?? -1);
const lineValue = (p: Page) => p.evaluate(() => window.n62.entry.field?.value ?? "");
/** `1+2` on the line, the caret at its end, folded; then past the swipe's double-tap time. */
async function foldWith12(p: Page): Promise<void> {
  await p.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    mf.value = "1+2";
    mf.focus();
    mf.executeCommand("moveToMathfieldEnd");
  });
  await fold(p);
  await p.waitForTimeout(400);
  expect(await caret(p)).toBe(3);
}

for (const [width, height] of [[360, 740], [412, 915]] as const) {
  test(`R868: folded, a touch tap on the line brings the keys back, the caret where it landed, the line as it was, at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await fold(page);
    await page.waitForTimeout(400);
    const l = await box(page, LINE);
    await fingerAt(page, l.x + l.width / 2, l.y + l.height / 2);
    await isFolded(page, false); // an empty line: the keys come back
    await foldWith12(page);
    const one = await atomAt(page, 1);
    await fingerAt(page, one.x, one.y);
    await isFolded(page, false);
    await expect.poll(() => caret(page)).toBe(1); // after the 1, where the finger landed
    expect(await lineValue(page)).toBe("1+2");
    await page.waitForTimeout(400);
    await isFolded(page, false); // no stray swipe or click folded it again
    // control: with the keys up a tap only moves the caret
    const two = await atomAt(page, 3);
    await fingerAt(page, two.x, two.y);
    await expect.poll(() => caret(page)).toBe(3);
    await isFolded(page, false);
  });
}

test("R868: folded, a mouse click on the line keeps the fold and moves the caret; a touch hold selects and keeps it too", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await foldWith12(page);
  const one = await atomAt(page, 1);
  await page.mouse.click(one.x, one.y);
  await expect.poll(() => caret(page)).toBe(1);
  await page.waitForTimeout(300);
  await isFolded(page, true);
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldEnd"));
  await page.waitForTimeout(400);
  await fingerAt(page, one.x, one.y, 700); // a hold: past SWIPE_MS, the line's (lineTouch.ts selects the term)
  await expect.poll(() => page.evaluate(() => window.n62.entry.field?.selectionIsCollapsed)).toBe(false);
  await page.waitForTimeout(300);
  await isFolded(page, true);
  expect(await lineValue(page)).toBe("1+2");
});
