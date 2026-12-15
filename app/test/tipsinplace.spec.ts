// SPDX-License-Identifier: GPL-3.0-or-later
// R706 (the T5 map, problem 4): the first start shows two tips, the place and ☰, with their rings; the other five come once
// each, at their moment, as a one-line note at the history's foot (views/tipMoments.ts): the rows card under the first
// finished row, the fold card at the third row, the line's card when the line first runs past its field, the marks card at the
// first ≈ or ⚠ row, the units card at the first unit view. A note takes no press and goes at the first key once it has been up
// for its reading time (READ_MS), or at the next row; each is stored as seen in `tipsSeen` and never comes again. Settings ›
// Help and about › Tips still shows all seven. `?tips=on` keeps the tips (every other spec runs with `tips=off`).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, inUnits, open, setFontScale, tap, unitsKey } from "./helpers.ts";

const ON = "engine=fake&tips=on";
/** views/tipMoments.ts READ_MS: a key sooner than this after the note came leaves it up. */
const READ_MS = 3000;
const TEXT = {
  rows: "On a history row, tap the input or the result to pick it, hold to copy and swipe left to delete",
  fold: "Tap ⌄ on the bar or swipe down on the line to fold the keypad",
  line: "On the line, drag to scroll and hold to select a term. Select and Deselect grow and shrink it",
  marks: "= exact. ≈ rounded, every digit shown is right. ⚠ could not be checked.",
  units: "Units: Enter boxes each number, walks them, calculates on the last. → Check against a unit",
} as const;

const tips = (p: Page) => p.getByTestId("tips");
const note = (p: Page) => p.getByTestId("tip-note");
const rows = (p: Page) => p.locator("article.item[data-status]");
const unitsFirst = (p: Page) => p.locator('[data-testid="hint"][data-hint="units.first"]');

/** The stored record, read from IndexedDB as the app wrote it (the value inside the store's version wrapper). */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const req = indexedDB.open("n62", 1);
        req.onerror = () => resolve(null);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("kv")) return resolve(null);
          const g = db.transaction("kv", "readonly").objectStore("kv").get("tipsSeen");
          g.onsuccess = () => resolve((g.result as { value?: unknown } | undefined)?.value ?? null);
          g.onerror = () => resolve(null);
        };
      }),
  );

/** A fresh profile: the first start's tips come; Got it closes them. */
async function start(page: Page, query = ON): Promise<void> {
  await open(page, query);
  await expect(tips(page)).toBeVisible();
  await page.getByTestId("tips-got-it").tap();
  await expect(tips(page)).toHaveCount(0);
}

/** The note `id` is up, with its card's words. */
async function shows(page: Page, id: keyof typeof TEXT): Promise<void> {
  await expect(note(page)).toHaveCount(1);
  await expect(note(page)).toHaveAttribute("data-tip", id);
  await expect(note(page)).toHaveText(TEXT[id]);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("(a) the first start shows only the place and ☰, each with its ring; Got it closes them", async ({ page }) => {
  await open(page, ON);
  await expect(tips(page)).toBeVisible();
  await expect(tips(page).locator(".tip")).toHaveCount(2);
  await expect(tips(page).locator(".tip").nth(0)).toContainText("Tap ⊞▾ for your apps.");
  await expect(tips(page).locator(".tip").nth(1)).toContainText("Tap ☰ for Delete, Share, Export and Settings ›");
  for (const t of Object.values(TEXT)) await expect(tips(page)).not.toContainText(t);
  await expect(page.getByTestId("tips-ring-place")).toBeVisible();
  await expect(page.getByTestId("tips-ring-menu")).toBeVisible();
  await page.getByTestId("tips-got-it").tap();
  await expect(tips(page)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0); // nothing else comes before its moment
  await expect.poll(() => stored(page)).toEqual(["place", "menu"]);
});

test("(b) the first finished row brings the rows card once, under it, in the note row's style; it goes at the next key", async ({ page }) => {
  await start(page);
  await tap(page, ["d1", "enter"]);
  await shows(page, "rows");
  const row = (await rows(page).last().boundingBox())!;
  const n = (await note(page).boundingBox())!;
  expect(n.y, "under the row").toBeGreaterThanOrEqual(row.y + row.height - 1);
  expect(n.y + n.height, "above the line").toBeLessThanOrEqual((await page.getByTestId("entry").boundingBox())!.y + 1);
  const look = await note(page).evaluate((e) => {
    const s = getComputedStyle(e);
    const muted = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim();
    const probe = document.createElement("i");
    probe.style.color = muted;
    document.body.append(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { color: s.color === want, size: parseFloat(s.fontSize), centred: s.textAlign === "center" };
  });
  expect(look).toEqual({ color: true, size: 14, centred: true }); // R98's note row: muted, --fs-note, centred
  await page.waitForTimeout(READ_MS + 200);
  await tap(page, ["d2"]);
  await expect(note(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("2");
  await tap(page, ["enter"]);
  await expect(rows(page)).toHaveCount(2);
  await page.waitForTimeout(400);
  await expect(note(page)).toHaveCount(0); // once
});

test("(c) the third row brings the fold card under the line's rows, once", async ({ page }) => {
  await start(page);
  await tap(page, ["d1", "enter"]);
  await shows(page, "rows");
  await tap(page, ["d2", "enter"]);
  await expect(rows(page)).toHaveCount(2);
  await page.waitForTimeout(400);
  await expect(note(page)).toHaveCount(0); // a new row takes the last note away; the second row brings none
  await tap(page, ["d3", "enter"]);
  await shows(page, "fold");
  await page.waitForTimeout(READ_MS + 200);
  await tap(page, ["d4", "enter"]);
  await expect(rows(page)).toHaveCount(4);
  await page.waitForTimeout(400);
  await expect(note(page)).toHaveCount(0);
});

test("(d) the first time the line runs past its field, the line's card", async ({ page }) => {
  await start(page);
  await tap(page, ["d1", "d2", "d3"]);
  await page.waitForTimeout(400);
  await expect(note(page)).toHaveCount(0); // a short line: no note
  await tap(page, Array.from({ length: 45 }, (_, i) => `d${(i % 9) + 1}`));
  await shows(page, "line");
  expect((await entryValue(page)).length).toBe(48); // every key went in
});

test("(e) the first ≈ row brings the marks card; an = row does not", async ({ page }) => {
  await start(page, "tips=on"); // the real engine: its marks
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 60_000 });
  await tap(page, ["d1", "enter"]);
  await shows(page, "rows");
  await tap(page, ["d2", "enter"]);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", "=");
  await page.waitForTimeout(400);
  await expect(note(page)).toHaveCount(0);
  await tap(page, ["d1", "div", "d3", "shift", "enter"]);
  await expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", "≈");
  await shows(page, "marks"); // (the fold card waits for a later row: the marks belong to this one)
});

test("(f) R1011f1: the first open of Units shows only its own card; the units card comes at the next unit view, in two lines at 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await start(page);
  await expect(page.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
  await tap(page, ["d1"]);
  await unitsKey(page);
  await expect(unitsFirst(page)).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  await tap(page, ["d4"]); // R1043: the first key ends the card and does its job (the unit pad's 4 arms the prefix k): no note
  await expect(unitsFirst(page)).toHaveCount(0);
  await expect(page.locator(".pas-armed")).toHaveCount(1);
  await page.waitForTimeout(400);
  await expect(note(page)).toHaveCount(0);
  await expect.poll(() => stored(page)).toEqual(["place", "menu"]); // still due
  await tap(page, ["@home"]);
  await expect(page.getByTestId("unit-field")).toHaveCount(0);
  await unitsKey(page);
  await shows(page, "units");
  const lines = await note(page).evaluate((e) => {
    const s = getComputedStyle(e);
    return (e.getBoundingClientRect().height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / parseFloat(s.lineHeight);
  });
  expect(lines).toBeLessThanOrEqual(2.1);
});

test("(f2) after Apps › Units showed its card, the first unit view brings the units card", async ({ page }) => {
  await start(page);
  await expect(page.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
  await tap(page, ["@place", "d5"]);
  await expect(unitsFirst(page)).toBeVisible();
  await expect(note(page)).toHaveCount(0); // no unit view yet
  await tap(page, ["d7", "enter"]); // (R1043: the 7 ends the card and types)
  await expect(unitsFirst(page)).toHaveCount(0);
  await inUnits(page);
  await shows(page, "units");
});

test("(g) each shows once: a relaunch shows none of them again; Settings › Help and about › Tips shows all seven", async ({ page }) => {
  await start(page);
  await tap(page, ["d1", "enter"]);
  await shows(page, "rows");
  await expect.poll(() => stored(page)).toEqual(["place", "menu", "rows"]);
  await open(page, ON);
  await page.waitForTimeout(1500); // the first start showed its tips by now
  await expect(tips(page)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
  const before = await rows(page).count(); // (the first row, once the history has been read back)
  await tap(page, ["d2", "enter"]);
  await expect(rows(page)).toHaveCount(before + 1);
  await page.waitForTimeout(600);
  await expect(note(page)).toHaveCount(0); // the rows card was seen
  await tap(page, ["help", "d8"]);
  await page.getByTestId("menu").locator('[data-id="tips"]').tap();
  await expect(tips(page)).toBeVisible();
  await expect(tips(page).locator(".tip")).toHaveCount(7);
  for (const t of Object.values(TEXT)) await expect(tips(page)).toContainText(t);
  await page.getByTestId("tips-got-it").tap();
  await expect.poll(() => stored(page)).toBe(true); // all seven read: none comes at its moment any more
  await tap(page, ["d3", "enter"]);
  await expect(rows(page)).toHaveCount(before + 2);
  await page.waitForTimeout(600);
  await expect(note(page)).toHaveCount(0); // (the third row: the fold card was among the seven)
});

test("(h) no key is lost: a key pressed while a note shows does its job, and a tap on the note reaches what is under it", async ({ page }) => {
  await start(page);
  await tap(page, ["d1", "enter"]);
  await shows(page, "rows");
  const t0 = Date.now();
  await tap(page, ["d2", "d3"]);
  expect(await entryValue(page)).toBe("23");
  if (Date.now() - t0 < READ_MS - 300) await expect(note(page)).toHaveCount(1); // within its reading time it stays
  expect(await note(page).evaluate((e) => getComputedStyle(e).pointerEvents)).toBe("none");
  const n = (await note(page).boundingBox())!;
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('[data-testid="tip-note"]') !== null, [n.x + n.width / 2, n.y + n.height / 2]);
  expect(hit, "the note never takes a press").toBe(false);
  await page.waitForTimeout(READ_MS + 200);
  await page.keyboard.press("4");
  await expect(note(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("234");
});

test("(i) reduced motion and font scale 2.0 at 360 px: every note lies inside the screen's width, above the line, scrolled into view, still", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await start(page);
  await setFontScale(page, 2);
  const fits = async (id: keyof typeof TEXT): Promise<void> => {
    await shows(page, id);
    const r = (await note(page).boundingBox())!;
    expect(r.x, `${id}: left`).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width, `${id}: right`).toBeLessThanOrEqual(360);
    expect(r.y + r.height, `${id}: above the line`).toBeLessThanOrEqual((await page.getByTestId("entry").boundingBox())!.y + 1);
    const box = await note(page).evaluate((e) => ({ cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, motion: getComputedStyle(e).animationName, lines: Math.round((e.clientHeight - parseFloat(getComputedStyle(e).paddingTop) - parseFloat(getComputedStyle(e).paddingBottom)) / parseFloat(getComputedStyle(e).lineHeight)) }));
    expect(box.cut, `${id}: cut`).toBe(false);
    expect(box.motion, `${id}: motion`).toBe("none");
    const h = (await page.locator("section.history").boundingBox())!;
    const shown = Math.min(r.y + r.height, h.y + h.height) - Math.max(r.y, h.y);
    console.log(`R706 note ${id}: ${box.lines} line(s) at 360 px, font scale 2.0; ${Math.round(shown)} of its ${Math.round(r.height)} px in the history's room of ${Math.round(h.height)} px`);
    expect(shown, `${id}: in view`).toBeGreaterThanOrEqual(Math.min(r.height, h.height) - 6); // (the history scrolled to it; its foot's padding below)
  };
  await tap(page, ["d1", "enter"]);
  await fits("rows");
  await tap(page, ["d2", "enter", "d3", "enter"]);
  await fits("fold");
  await page.waitForTimeout(READ_MS + 200); // (read: the next key takes it away, and the line's card can come)
  await tap(page, Array.from({ length: 40 }, (_, i) => `d${(i % 9) + 1}`));
  await fits("line");
  await page.waitForTimeout(READ_MS + 200);
  await unitsKey(page); // (the key takes the line's card away; this first open shows Units' own card, R1011f1)
  await expect(unitsFirst(page)).toBeVisible();
  await tap(page, ["d1"]); // (R1043: the first key ends the card and types)
  await expect(unitsFirst(page)).toHaveCount(0);
  await tap(page, ["@home"]);
  await unitsKey(page); // the next unit view brings the longest card
  await fits("units");
});
