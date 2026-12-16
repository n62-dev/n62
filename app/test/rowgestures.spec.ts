// SPDX-License-Identifier: GPL-3.0-or-later
// R276 (owner, 2026-11-10), R743 (2026-11-17): a history row by touch. A hold (500 ms) on its input or result copies that
// part and opens no menu; a swipe left (armed at 30 % of the width, the row stops at a third; or a fling) deletes it through R98's path (the Undo note row),
// behind a red strip that grows with it; a swipe right does nothing (a short rubber band);
// the history's vertical scroll wins; a long input scrolls sideways first; a running row does not slide. The picked
// row's bar keeps Store ▶ and Copy ›. Values are derived (2+3 = 5).
import { expect, test, type Page } from "@playwright/test";
import { finger, STILL_MS } from "./core-lib.ts";
import { entryValue, open, openCopyAs, pickedRow, setClipboard, tap, touch, unitsKey } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.describe.configure({ mode: "serial" });

const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
const rows = (page: Page) => page.locator("article.item[data-status]");
const results = (page: Page) => rows(page).locator(".result");
const menu = (page: Page) => page.getByTestId("menu");
const bar = pickedRow; // R940: a pick draws no buttons

async function ready(page: Page, query = ""): Promise<void> {
  await open(page, query);
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
/** Each line, entered and finished before the next: Enter is ignored while a row runs (session.svelte.ts submit), so on a
 *  loaded host the next line's keys joined the entry still holding the last one (d7, d8 became one row 78: 7 rows of 8). */
async function enter(page: Page, ...lines: string[][]): Promise<void> {
  const done = page.locator('[data-status="done"]');
  const before = await done.count();
  for (const [k, keys] of lines.entries()) {
    await tap(page, [...keys, "enter"]);
    await expect(done).toHaveCount(before + k + 1);
  }
}
/** A swipe across `share` of the last row's width, slowly and lifted at rest (no fling); two steps is a fling. */
async function swipe(page: Page, share: number, steps = 12): Promise<void> {
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  await finger(page, "row:last", { dx: share * width, steps, ...(steps > 2 && { still: STILL_MS }) });
}

// R904 (owner, 2026-11-23): the notice names the text the clipboard got, not the row's drawing (6.022 140 76E23 drawn, 24 digits
// written out copied); a short copy is named whole. Values derived: 6.02214076·10²³ written out; 72 typed with k m is 72 km.
test("a hold on 6.02214076ᴇ23 names the 24 copied digits, not the drawn 6.022 140 76E23", async ({ page }) => {
  await ready(page);
  await enter(page, ["d6", "dot", "d0", "d2", "d2", "d1", "d4", "d0", "d7", "d6", "emark", "d2", "d3"]);
  await setClipboard(page, "before");
  await finger(page, "result:last", { ms: 700 });
  await expect.poll(() => clipboard(page)).toBe("602214076000000000000000");
  await expect(page.getByTestId("notice")).toHaveText("Copied 24 digits: 602 214 076…");
});

test("a hold on a short result (72 km) names the copy whole", async ({ page }) => {
  await ready(page);
  await tap(page, ["d7", "d2"]);
  await unitsKey(page); // the units key
  await tap(page, ["d4", "d9", "enter"]); // k m, Enter: the view's row 72 km in Home
  await expect(page.getByTestId("unit-result")).toHaveAttribute("data-unit", "km");
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
  await setClipboard(page, "before");
  await finger(page, "result:last", { ms: 700 });
  await expect.poll(() => clipboard(page)).toBe("72 km");
  await expect(page.getByTestId("notice")).toHaveText("Copied: 72 km");
});

test("a hold on a result copies its full value and says so; no menu opens, the row is not picked", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2", "add", "d3"], ["d1", "div", "d3"]);
  await setClipboard(page, "before");
  await finger(page, "result:last", { ms: 700 });
  await expect(page.getByTestId("notice")).toHaveText("Copied 40 digits: 0.333 333 333 333…"); // R904: the copy's start and its count
  await expect.poll(() => clipboard(page)).toBe("0.3333333333333333333333333333333333333333"); // Copy: every confirmed digit to P (docs/04 2.6)
  await page.waitForTimeout(300);
  await expect(menu(page)).toHaveCount(0); // the nine-item menu on a hold is gone
  await expect(page.locator('[data-selected="true"]')).toHaveCount(0); // the click after the lift was swallowed
  await expect(bar(page)).toHaveCount(0);
});

test("a hold on an input copies the entry text", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2", "add", "d3"]);
  await setClipboard(page, "before");
  await finger(page, "input:last", { ms: 700 });
  await expect(page.getByTestId("notice")).toHaveText("Copied: 2+3");
  await expect.poll(() => clipboard(page)).toBe("2+3");
  await expect(menu(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe(""); // not recalled either
});

test("before the gestures' chunk is in a hold is a tap; the row is marked once it is, and the hold then copies", async ({ page }) => {
  // R196 fix round 2: the chunk held back 3 s, as a loaded host does (the e2e hold on an input lost that race once)
  await page.route(/rowGesturesCode/, async (r) => {
    await new Promise((done) => setTimeout(done, 3000));
    await r.continue();
  });
  await ready(page);
  await enter(page, ["d2", "add", "d3"]);
  await setClipboard(page, "before");
  const input = "article.item[data-status] .in"; // a CSS name: finger does not wait for the chunk
  await finger(page, input, { ms: 700 });
  await expect(page.locator('[data-selected="true"]')).toHaveCount(1); // the tap's pick (rowGestures.ts)
  await expect(page.getByTestId("notice")).toHaveCount(0);
  await expect(page.locator(input)).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
  await finger(page, "input:last", { ms: 700 });
  await expect(page.getByTestId("notice")).toHaveText("Copied: 2+3");
  await expect.poll(() => clipboard(page)).toBe("2+3");
});

test("a short hold or a tap is still a tap: the first picks, the second inserts", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2", "add", "d3"]);
  await finger(page, "result:last", { ms: 200 });
  await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
  await results(page).last().tap();
  await expect.poll(() => entryValue(page)).not.toBe("");
});

test("a swipe left deletes the row through R98: the Undo note, and Undo brings it back", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2"], ["d3"]);
  await swipe(page, -0.6);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("undo-note")).toHaveText(/Row deleted/);
  await page.waitForTimeout(250); // (Chrome takes a touch right after a drag as the stop of its fling)
  await tap(page, ["undo"]);
  await expect(rows(page)).toHaveCount(2);
  await expect(results(page).last()).toHaveAttribute("data-text", "3");
});

test("a swipe right across 60 % and a fling right leave every row, with no note (R743: right is reserved)", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2"], ["d3"]);
  await swipe(page, 0.6);
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId("undo-note")).toHaveCount(0);
  await expect(rows(page).last()).not.toHaveAttribute("style", /translate/);
  await swipe(page, 0.6, 2); // two quick moves: a fling right
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId("undo-note")).toHaveCount(0);
  // each lifted right swipe is counted (R70's counter; decisions.md "Row gestures" reads it): the 60 % one and the fling
  await expect.poll(() => page.evaluate(async () => (await window.n62.session.uses()).state.counts["swipe.right"])).toBe(2);
});

const del = (page: Page) => page.locator('[data-testid="swipe-del"]:visible');
/** The row's translateX (px): the offset it is out by. */
const out = (page: Page): Promise<number> => rows(page).last().evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);

test("mid-swipe left: a red strip as wide as the row says Delete; armed at 30 %, the row stops at a third, back under 30 % it is not armed (R743, R1044)", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2"], ["d3"]);
  await expect(rows(page).last()).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  const err = await page.evaluate(() => {
    const d = document.createElement("div");
    d.style.background = "var(--error)";
    document.body.append(d);
    const c = getComputedStyle(d).backgroundColor;
    d.remove();
    return c;
  });
  const f = await touch(page, rows(page).last());
  await f.move(-0.25 * width, 0, 6);
  await expect(del(page)).toBeVisible();
  const strip = del(page);
  await expect(strip).toHaveText("Delete");
  await expect(strip).toHaveCSS("background-color", err);
  await expect(strip).not.toHaveAttribute("data-armed");
  // as wide as the offset (polled: the moves are still arriving), and the row is 1:1 with the finger: 25 % of the row
  await expect.poll(async () => Math.abs((await strip.boundingBox())!.width + (await out(page)))).toBeLessThanOrEqual(2);
  expect(Math.abs(-(await out(page)) - 0.25 * width)).toBeLessThanOrEqual(2);
  expect(await rows(page).last().evaluate((el) => el.style.opacity)).toBe("");
  await f.move(-0.45 * width, 0, 3);
  await expect(strip).toHaveAttribute("data-armed", "true");
  // the row and the strip stand at most a third of the width (and 1 px) out, however far the finger went
  await expect.poll(async () => -(await out(page))).toBeGreaterThan(0.3 * width - 2);
  expect(-(await out(page))).toBeLessThanOrEqual(width / 3 + 1);
  expect((await strip.boundingBox())!.width).toBeLessThanOrEqual(width / 3 + 1);
  await f.move(-0.2 * width, 0, 4);
  await expect(strip).not.toHaveAttribute("data-armed");
  await page.waitForTimeout(600); // at rest: no fling at the lift
  await f.end();
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(2);
  await expect(del(page)).toHaveCount(0);
});

test("a slow drag to 32 % lifted at rest deletes with the Undo note; one to 28 % springs back (R1044)", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2"], ["d3"]);
  await swipe(page, -0.28);
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId("undo-note")).toHaveCount(0);
  await expect(rows(page).last()).not.toHaveAttribute("style", /translate/);
  await swipe(page, -0.32);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("undo-note")).toHaveText(/Row deleted/);
});

test("a slow drag to 70 % draws the row at most a third out, and the lift deletes it (R1044)", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2"], ["d3"]);
  await expect(rows(page).last()).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  const f = await touch(page, rows(page).last());
  await f.move(-0.7 * width, 0, 14);
  await expect(del(page)).toHaveAttribute("data-armed", "true");
  await expect.poll(async () => -(await out(page))).toBeGreaterThan(0.3 * width - 2);
  expect(-(await out(page))).toBeLessThanOrEqual(width / 3 + 1);
  await page.waitForTimeout(600); // at rest: no fling at the lift
  await f.end();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("undo-note")).toHaveText(/Row deleted/);
});

test("mid-swipe right: a rubber band under 24 px, no strip (R743)", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2"], ["d3"]);
  await expect(rows(page).last()).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  const f = await touch(page, rows(page).last());
  await f.move(0.6 * width, 0, 8);
  await expect.poll(() => out(page)).toBeGreaterThan(5);
  expect(await out(page)).toBeLessThan(24);
  await expect(del(page)).toHaveCount(0);
  await page.waitForTimeout(600);
  await f.end();
  await expect.poll(() => out(page)).toBe(0); // springs back
  await expect(rows(page)).toHaveCount(2);
});

test("a short slow swipe springs back; a short fling deletes", async ({ page }) => {
  await ready(page);
  await enter(page, ["d2"], ["d3"]);
  await swipe(page, -0.25, 12);
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).last()).not.toHaveAttribute("style", /translate/);
  await swipe(page, -0.25, 2); // the same way in two quick moves: a fling
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("undo-note")).toBeVisible();
});

test("a diagonal drag that goes more down than across scrolls the history and never deletes", async ({ page }) => {
  await ready(page);
  const lines = Array.from({ length: 8 }, (_, i) => [`d${i + 1}`]);
  await enter(page, ...lines);
  const n = await rows(page).count();
  const history = page.getByRole("region", { name: /history/i }).or(page.locator("section.history")).first();
  await history.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const before = await history.evaluate((el) => el.scrollTop);
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  await finger(page, "row:last", { dx: -0.6 * width, dy: 0.6 * width + 40, steps: 12 }); // down and left: 60 % across
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(n);
  await expect(page.getByTestId("undo-note")).toHaveCount(0);
  expect(await history.evaluate((el) => el.scrollTop)).toBeLessThan(before); // the history scrolled instead
});

test("a long input scrolls sideways first; the row slides only from the end of that scroll", async ({ page }) => {
  await ready(page);
  const long = Array.from({ length: 30 }, () => ["d1", "add"]).flat();
  await enter(page, [...long, "d1"]);
  const input = rows(page).last().locator(".in");
  const max = await input.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(max).toBeGreaterThan(100); // (the input is wider than the row)
  await input.evaluate((el) => (el.scrollLeft = 0));
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  // a drag left on the input shorter than its scroll: the input scrolls, the row stays
  await finger(page, "input:last", { dx: -Math.min(max - 10, 0.6 * width), steps: 12 });
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(1);
  expect(await input.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
  // at the end of the scroll, the next drag left slides the row out
  await input.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await finger(page, "input:last", { dx: -0.6 * width, steps: 12 });
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("undo-note")).toBeVisible();
});

test("one fast drag that scrolls a long row to its end never slides it (R333); a second drag deletes it", async ({ page }) => {
  await ready(page);
  const long = Array.from({ length: 12 }, () => ["d1", "add"]).flat();
  await enter(page, [...long, "d1"]);
  const input = rows(page).last().locator(".in");
  const max = await input.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(max).toBeGreaterThan(20); // (the input is wider than the row)
  await input.evaluate((el) => (el.scrollLeft = 0));
  // from the start: the first part of the drag scrolls the input to its end, the rest (past 24 px, in two quick moves: a fling) would slide the row
  await finger(page, "input:last", { dx: -(max + 90), steps: 2 });
  await page.waitForTimeout(500);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("undo-note")).toHaveCount(0);
  expect(await input.evaluate((el) => Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft))).toBeLessThanOrEqual(1); // scrolled to its end
  await expect(rows(page).last()).not.toHaveAttribute("style", /translate/);
  await finger(page, "input:last", { dx: -90, steps: 2 }); // a new drag, from the end: the row slides
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("undo-note")).toBeVisible();
});

test("a long input: a drag right scrolls it towards its start and never deletes (R333 kept, R743)", async ({ page }) => {
  await ready(page);
  const long = Array.from({ length: 30 }, () => ["d1", "add"]).flat();
  await enter(page, [...long, "d1"]);
  const input = rows(page).last().locator(".in");
  const max = await input.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(max).toBeGreaterThan(100);
  await input.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  const before = await input.evaluate((el) => el.scrollLeft);
  await finger(page, "input:last", { dx: Math.min(max - 10, 0.6 * width), steps: 12, still: STILL_MS });
  await page.waitForTimeout(400);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("undo-note")).toHaveCount(0);
  expect(await input.evaluate((el) => el.scrollLeft)).toBeLessThan(before - 50);
});

test("a running row does not slide", async ({ page }) => {
  await ready(page, "engine=fake&delay=3000");
  await tap(page, ["d2", "enter"]);
  await expect(rows(page).last()).toHaveAttribute("data-status", "pending");
  const width = (await rows(page).last().boundingBox())?.width ?? 0;
  await finger(page, "row:last", { dx: -0.6 * width, steps: 12 });
  await page.waitForTimeout(300);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("undo-note")).toHaveCount(0);
});

test("the picked row's Copy as › (☰ 5) opens its five for that row", async ({ page }) => {
  await ready(page);
  await enter(page, ["d1", "div", "d3"], ["d2", "add", "d3"]);
  await setClipboard(page, "before");
  await results(page).first().tap();
  await expect(bar(page)).toHaveCount(1);
  await openCopyAs(page);
  await expect(menu(page).getByRole("menuitem")).toHaveText([/Full value/, /As shown/, /Exact/, /LaTeX/, /Python/]);
  await menu(page).locator('[data-id="exact"]').tap();
  await expect.poll(() => clipboard(page)).toBe("1/3"); // the picked row's, not the last one's
  await expect(bar(page)).toHaveCount(0); // the pick ended with the act
  // ☰ keeps its five (Delete for TalkBack, which cannot swipe; R830, R939)
  await page.getByTestId("menu-button").tap();
  await expect(menu(page).locator(".row[data-id]")).toHaveCount(5);
  await expect(menu(page).locator('.row[data-id="delete"]')).toBeVisible();
});
