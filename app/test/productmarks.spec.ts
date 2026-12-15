// SPDX-License-Identifier: GPL-3.0-or-later
// R355 (K7): a product of names is drawn with a dot on the entry line, R33's way (entry/productmarks.ts): a left padding and
// a muted dot painted on the leaf after the gap, no node added. The LaTeX, ⌫, a tap, ◀ ▶ and Select are as they were.
// Step 1 (the probe, kept): the field draws `xy` as two `.ML__mathit` leaves (the static render merges them, R354), so the
// painter splits nothing; it also means R33's NameMarks sees the x of `xy` as a leaf of its own.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, sheet, tap } from "./helpers.ts";

/** The drawn letters and digits of the line, in order, each with whether it carries the dot (padding and the drawn dot). */
const leaves = (page: Page): Promise<{ text: string; dot: boolean; pad: number; h: number }[]> =>
  page.evaluate(() => {
    const root = window.n62.entry.field?.shadowRoot;
    if (!root) throw new Error("no field");
    return [...root.querySelectorAll<HTMLElement>(".ML__latex .ML__mathit, .ML__latex .ML__cmr")]
      .filter((s) => s.children.length === 0)
      .map((s) => {
        const cs = getComputedStyle(s);
        const pad = parseFloat(cs.paddingLeft);
        return { text: s.textContent ?? "", dot: pad > 0 && cs.backgroundImage.includes("radial-gradient"), pad: pad / parseFloat(cs.fontSize), h: s.getBoundingClientRect().height };
      });
  });
/** The texts of the leaves that carry the dot. */
const dotted = async (page: Page): Promise<string[]> => (await leaves(page)).filter((l) => l.dot).map((l) => l.text);
const position = (page: Page): Promise<number> => page.evaluate(() => window.n62.entry.field?.position ?? -1);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => !!window.n62.entry.field);
});

test("step 1, the probe: the field draws x then y as two leaves, one letter each", async ({ page }) => {
  await page.keyboard.type("xy");
  expect(await entryValue(page)).toBe("xy");
  await expect.poll(async () => (await leaves(page)).map((l) => l.text)).toEqual(["x", "y"]);
});

test("ab: a dot before b, about a thin space wide; the LaTeX as typed", async ({ page }) => {
  await page.keyboard.type("ab");
  expect(await entryValue(page)).toBe("ab");
  await expect.poll(() => dotted(page)).toEqual(["b"]);
  const b = (await leaves(page))[1];
  expect(b?.pad).toBeCloseTo(0.17, 2);
});

test("with F = 10, F1(2.5): a dot before the 1, none in 2.5", async ({ page }) => {
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["d1", "d0", "shift", "emark"]);
  await page.keyboard.type("F");
  await tap(page, ["enter"]);
  await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "F"), undefined, { timeout: 20_000 });
  await tap(page, ["esc"]);
  await page.keyboard.type("F1(2.5");
  expect(await entryValue(page)).toBe("F1\\left(2.5\\right)");
  await expect.poll(() => dotted(page)).toEqual(["1"]);
});

test("Δ (Shift + 9) then T: a dot before T", async ({ page }) => {
  await tap(page, ["shift", "d9"]);
  await sheet(page).locator('[data-id="Delta"]').tap();
  await expect(sheet(page)).toBeHidden();
  await page.keyboard.type("T");
  expect(await entryValue(page)).toBe("\\Delta T");
  await expect.poll(() => dotted(page)).toEqual(["T"]);
});

test("x_1y: a dot before y", async ({ page }) => {
  await page.keyboard.type("x_1");
  await tap(page, ["right"]);
  await page.keyboard.type("y");
  expect(await entryValue(page)).toBe("x_1y");
  await expect.poll(() => dotted(page)).toEqual(["y"]);
});

test("no dot after a number; a free word is a name before a letter (R358): 2xy dots y, rate (as Vars puts it) then ab dots a and b", async ({ page }) => {
  await page.keyboard.type("2xy");
  expect(await entryValue(page)).toBe("2xy");
  await expect.poll(() => dotted(page)).toEqual(["y"]); // none before x
  await tap(page, ["esc"]);
  await page.evaluate(() => window.n62.entry.insert("\\operatorname{rate}")); // what the Vars sheet inserts for rate (storeSheet nameLatex)
  await page.keyboard.type("ab");
  expect(await entryValue(page)).toMatch(/^\\operatorname\{(?:\\mathrm\{rate\}|rate)\}ab$/); // (MathLive's form of the inserted name, with or without the dot)
  await expect.poll(() => dotted(page)).toEqual(["a", "b"]); // none in rate; R358: rate·a·b, as the parser reads it
});

test("one ⌫ after b leaves a, with no dot", async ({ page }) => {
  await page.keyboard.type("ab");
  await expect.poll(() => dotted(page)).toEqual(["b"]);
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toBe("a");
  await expect.poll(async () => (await leaves(page)).map((l) => `${l.text}${l.dot ? "·" : ""}`)).toEqual(["a"]);
});

test("a tap between a and b puts the cursor there; ◀ and ▶ step over each letter once", async ({ page }) => {
  await page.keyboard.type("ab");
  await expect.poll(async () => (await leaves(page)).length).toBe(2);
  const at = await page.evaluate(() => {
    const spans = [...(window.n62.entry.field?.shadowRoot?.querySelectorAll<HTMLElement>(".ML__latex .ML__mathit") ?? [])];
    const a = spans[0]?.getBoundingClientRect();
    const b = spans[1]?.getBoundingClientRect();
    if (!a || !b) throw new Error("no a b");
    return { x: (a.right + b.left + parseFloat(getComputedStyle(spans[1] as HTMLElement).paddingLeft)) / 2, y: a.top + a.height / 2 };
  });
  await page.touchscreen.tap(at.x, at.y);
  await expect.poll(() => position(page)).toBe(1);
  expect(await entryValue(page)).toBe("ab");
  await page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (mf) mf.position = mf.lastOffset;
  });
  const seen: number[] = [];
  for (const k of ["left", "left", "right", "right"]) {
    await tap(page, [k]);
    seen.push(await position(page));
  }
  expect(seen).toEqual([1, 0, 1, 2]);
  expect(await dotted(page)).toEqual(["b"]); // (last: on the line without the painter, the tap and the steps were the same)
});

test("Select grows over ab as before: b, then the line (R279)", async ({ page }) => {
  await page.keyboard.type("ab");
  const got: string[] = [];
  for (let i = 0; i < 3; i++) {
    await tap(page, ["select"]);
    got.push(await page.evaluate(() => {
      const mf = window.n62.entry.field;
      return mf && !mf.selectionIsCollapsed ? mf.getValue(mf.selection, "latex") : "";
    }));
  }
  expect(got).toEqual(["b", "ab", "ab"]);
  await expect.poll(() => dotted(page)).toEqual(["b"]);
});

test("the dot adds no height: every leaf of ab as tall as the a", async ({ page }) => {
  await page.keyboard.type("ab");
  await expect.poll(() => dotted(page)).toEqual(["b"]);
  const [a, b] = await leaves(page);
  expect(b?.h).toBe(a?.h);
});
