// SPDX-License-Identifier: GPL-3.0-or-later
// R944 (owner's bug list 5, 2026-11-28, sandra's model rule 3): ⌫ at a box's start or in an empty box (□ selected), and Del
// at a box's end, act on the node that owns the box, with one rule. A node that is *bare* (no other box holds a value: a box
// holds one unless it holds only □ or one lone sign − + ±; a power's base counts the power's script as an extra box) goes and
// its main content stays (□ where it filled a box); any other node is *selected*, and the next press deletes it. No exception:
// the fraction is selected too, and no press joins two boxes (`5‸23`). A box with no left edge (a power's base, a mixed
// number's whole part, DMS's degrees) has no start: the position before it is the line's.
// By keys on a 412 × 915 phone; each press is pinned as line, selection and, where the rule says, the cursor. Expected values
// derived from the rule (the owner's yes of 2026-11-28, answers i, ii, 1-4); the older bksp specs hold the other rewrites.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 915 } });
test.beforeEach(async ({ page }) => {
  await open(page);
});

const PH = "\\placeholder{}";
const BKSP = ["bksp"];
const DEL = ["shift", "bksp"];

interface State {
  line: string;
  /** The selected LaTeX, "" when the selection is collapsed. */
  sel: string;
  pos: number;
  last: number;
}
const state = (page: Page): Promise<State> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    return { line: mf.value, sel: mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex"), pos: mf.position, last: mf.lastOffset };
  });
/** Press `key` and read the line, the selection and the cursor. */
async function press(page: Page, key: string[]): Promise<State> {
  await tap(page, key);
  return state(page);
}
const setPos = (page: Page, n: number): Promise<void> =>
  page.evaluate((o) => {
    if (window.n62.entry.field) window.n62.entry.field.position = o;
  }, n);
/** Tmpl, then a tap on the cell. */
async function tmpl(page: Page, id: string): Promise<void> {
  await tap(page, ["tmpl"]);
  await page.getByTestId("menu").locator(`[data-id="${id}"]`).tap();
  await expect(page.getByTestId("menu")).toBeHidden();
}

// ---- an empty exponent goes, whatever its base (owner's answer i) ---------------------------------------------------
for (const [name, key] of [["⌫", BKSP], ["Del", DEL]] as const) {
  test(`5 xʸ ${name}: the empty exponent goes, the 5 stays, the cursor after it`, async ({ page }) => {
    await tap(page, ["d5", "pow"]);
    expect(await entryValue(page)).toBe(`5^{${PH}}`);
    const s = await press(page, key);
    expect([s.line, s.sel, s.pos]).toEqual(["5", "", 1]);
  });

  for (const [keys, base, label] of [
    [["d3", "div", "d4", "select", "select", "pow"], "\\left(\\frac34\\right)", "3 ÷ 4 Sel Sel xʸ"],
    [["paren", "d1", "add", "d2", "right", "pow"], "\\left(1+2\\right)", "( 1 + 2 ▶ xʸ"],
    [["sin", "d2", "right", "pow"], "\\sin\\left(2\\right)", "sin 2 ▶ xʸ"],
    [["shift", "neg", "d3", "right", "pow"], "\\left|3\\right|", "| 3 ▶ xʸ"],
  ] as const) {
    test(`${label} ${name}: the empty exponent goes, the bracketed base stays whole, the cursor after it`, async ({ page }) => {
      await tap(page, [...keys]);
      expect(await entryValue(page)).toBe(`${base}^{${PH}}`);
      const s = await press(page, key);
      expect([s.line, s.sel, s.pos]).toEqual([base, "", s.last]);
    });
  }
}

// ---- ⁿ√: an empty index goes and keeps the radicand (owner's answer ii); a value in it selects first ------------------------
for (const [name, key] of [["⌫", BKSP], ["Del", DEL]] as const) {
  test(`3 ÷ 4 Sel Sel ⁿ√ ${name}: the empty index goes, the ¾ is kept, the cursor after it`, async ({ page }) => {
    await tap(page, ["d3", "div", "d4", "select", "select", "shift", "pow"]);
    expect(await entryValue(page)).toBe(`\\sqrt[${PH}]{\\frac34}`);
    const s = await press(page, key);
    expect([s.line, s.sel, s.pos]).toEqual(["\\frac34", "", s.last]);
  });
}

// ⁿ√ 3 ▶ 8: the offsets are 1 (the index's start), 2 (its end), 3 (the radicand's start), 4 (its end)
for (const [name, key, at] of [
  ["⌫ at the index's start", BKSP, 1],
  ["⌫ at the radicand's start", BKSP, 3],
  ["Del at the index's end", DEL, 2],
  ["Del at the radicand's end", DEL, 4],
] as const) {
  test(`ⁿ√ 3 ▶ 8, ${name}: selects the root, the next press deletes it`, async ({ page }) => {
    await tap(page, ["shift", "pow", "d3", "right", "d8"]);
    await setPos(page, at);
    const s = await press(page, key);
    expect([s.line, s.sel]).toEqual(["\\sqrt[3]{8}", "\\sqrt[3]{8}"]);
    const t = await press(page, key);
    expect([t.line, t.sel]).toEqual(["", ""]);
  });
}

// ---- a fraction is selected like any node: no join (owner's answer 3) ---------------------------------------------------
test("5 ÷ 2 3 ◀◀ ⌫ selects the fraction, the next ⌫ empties the line; never 5‸23", async ({ page }) => {
  await tap(page, ["d5", "div", "d2", "d3", "left", "left"]);
  expect(await entryValue(page)).toBe("\\frac{5}{23}");
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual(["\\frac{5}{23}", "\\frac{5}{23}"]);
  const t = await press(page, BKSP);
  expect([t.line, t.sel]).toEqual(["", ""]);
});

test("5 ÷ 2 3, Del at the numerator's end selects the fraction, the next Del empties the line", async ({ page }) => {
  await tap(page, ["d5", "div", "d2", "d3"]);
  await setPos(page, 2);
  const s = await press(page, DEL);
  expect([s.line, s.sel]).toEqual(["\\frac{5}{23}", "\\frac{5}{23}"]);
  const t = await press(page, DEL);
  expect([t.line, t.sel]).toEqual(["", ""]);
});

test("÷ ▶ 2 3 ◀◀ ⌫ with an empty numerator: the denominator holds a value, so the fraction is selected", async ({ page }) => {
  await tap(page, ["div", "right", "d2", "d3", "left", "left"]);
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual([`\\frac{${PH}}{23}`, `\\frac{${PH}}{23}`]);
});

test("5 ÷ ⌫ (an empty denominator): the fraction goes and the 5 stays, the cursor after it", async ({ page }) => {
  await tap(page, ["d5", "div"]);
  const s = await press(page, BKSP);
  expect([s.line, s.sel, s.pos]).toEqual(["5", "", 1]);
});

// ---- a bracket with a script that holds a value is selected whole; with an empty one it goes ----------------------------------
for (const [keys, line, start, end, label] of [
  [["paren", "d5", "right", "sq"], "\\left(5\\right)^2", 1, 2, "( 5 ▶ x²"],
  [["sin", "d2", "right", "sq"], "\\sin\\left(2\\right)^2", 2, 3, "sin 2 ▶ x²"],
] as const) {
  test(`${label}: ⌫ at the body's start and Del at its end select the power, the next press deletes it`, async ({ page }) => {
    for (const [key, at] of [[BKSP, start], [DEL, end]] as const) {
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, [...keys]);
      await setPos(page, at);
      const s = await press(page, key);
      expect([s.line, s.sel]).toEqual([line, line]);
      const t = await press(page, key);
      expect([t.line, t.sel]).toEqual(["", ""]);
    }
  });
}

test("( 1 + 2 ▶ xʸ: ⌫ at the body's start removes the bracket and the empty exponent, the cursor before the 1+2", async ({ page }) => {
  await tap(page, ["paren", "d1", "add", "d2", "right", "pow"]);
  await setPos(page, 1);
  const s = await press(page, BKSP);
  expect([s.line, s.sel, s.pos]).toEqual(["1+2", "", 0]);
});

test("( 1 + 2 ▶ xʸ: Del at the body's end removes the bracket and the empty exponent, the cursor after the 1+2", async ({ page }) => {
  await tap(page, ["paren", "d1", "add", "d2", "right", "pow"]);
  await setPos(page, 4);
  const s = await press(page, DEL);
  expect([s.line, s.sel, s.pos]).toEqual(["1+2", "", 3]);
});

// ---- an exponent with a value selects its power; a typed digit then replaces the selection, never a new base ----------------
test("x xʸ 2 3 ◀◀ ⌫ selects x^{23}; a 7 then replaces it, and the exponent never moves to another base", async ({ page }) => {
  await tap(page, ["x", "pow", "d2", "d3", "left", "left"]);
  expect(await entryValue(page)).toBe("x^{23}");
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual(["x^{23}", "x^{23}"]);
  expect((await press(page, ["d7"])).line).toBe("7");
});

test("x xʸ 2 3, Del at the end of the base selects x^{23}, the next Del deletes it", async ({ page }) => {
  await tap(page, ["x", "pow", "d2", "d3"]);
  await setPos(page, 1);
  const s = await press(page, DEL);
  expect([s.line, s.sel]).toEqual(["x^{23}", "x^{23}"]);
  expect((await press(page, DEL)).line).toBe("");
});

test("3 ÷ 4 ▶ xʸ 2 3 ◀◀ ⌫ selects (¾)^{23}, never moves the exponent to another base", async ({ page }) => {
  await tap(page, ["d3", "div", "d4", "right", "pow", "d2", "d3", "left", "left"]);
  expect(await entryValue(page)).toBe("\\left(\\frac34\\right)^{23}");
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual(["\\left(\\frac34\\right)^{23}", "\\left(\\frac34\\right)^{23}"]);
  expect((await press(page, ["d7"])).line).toBe("7");
});

test("2 + x² ⌫ selects □² (the 2 of the key is a value), the next ⌫ gives 2+", async ({ page }) => {
  await tap(page, ["d2", "add", "sq"]);
  expect(await entryValue(page)).toBe(`2+${PH}^2`);
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual([`2+${PH}^2`, `${PH}^2`]);
  const t = await press(page, BKSP);
  expect([t.line, t.sel, t.pos]).toEqual(["2+", "", 2]);
});

test("( ) x⁻¹ ⌫ selects (□)^{-1}, then (□), then the line is empty", async ({ page }) => {
  await tap(page, ["paren", "shift", "div"]);
  const a = await press(page, BKSP);
  expect([a.line, a.sel]).toEqual([`\\left(\\left(${PH}\\right)^{-1}\\right)`, `\\left(${PH}\\right)^{-1}`]);
  const b = await press(page, BKSP);
  expect([b.line, b.sel]).toEqual([`\\left(${PH}\\right)`, PH]);
  expect((await press(page, BKSP)).line).toBe("");
});

// ---- ∥: a node with two boxes, selected, never glued (par(520)) -----------------------------------------------------------
test("5 ∥ 2 0 ◀◀ ⌫ selects par(5,20), the next ⌫ deletes it; never par(520)", async ({ page }) => {
  await tap(page, ["d5", "shift", "paren", "d2", "d0", "left", "left"]);
  const par = "\\operatorname{par}\\left(5,20\\right)";
  expect(await entryValue(page)).toBe(par);
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual([par, par]);
  expect((await press(page, BKSP)).line).toBe("");
});

test("5 ∥ 2 0, Del at the end of the 5 selects par(5,20), the next Del deletes it", async ({ page }) => {
  await tap(page, ["d5", "shift", "paren", "d2", "d0"]);
  await setPos(page, 7);
  const par = "\\operatorname{par}\\left(5,20\\right)";
  const s = await press(page, DEL);
  expect([s.line, s.sel]).toEqual([par, par]);
  expect((await press(page, DEL)).line).toBe("");
});

// ---- lim: empty bounds keep the body, typed bounds select ------------------------------------------------------------------
async function limWithBody(page: Page, bounds: string[]): Promise<void> {
  await tmpl(page, "limit");
  await tap(page, bounds);
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldEnd"));
  await tap(page, ["left", "d2"]);
}

test("lim with empty bounds and a 2 in the body: ⌫ at the body's start gives 2", async ({ page }) => {
  await limWithBody(page, []);
  expect(await entryValue(page)).toBe(`\\lim_{${PH}\\to${PH}}\\left(2\\right)`);
  await tap(page, ["left"]);
  const s = await press(page, BKSP);
  expect([s.line, s.sel, s.pos]).toEqual(["2", "", 0]);
});

test("lim with empty bounds and a 2 in the body: Del at the body's end gives 2, the cursor after it", async ({ page }) => {
  await limWithBody(page, []);
  const s = await press(page, DEL);
  expect([s.line, s.sel, s.pos]).toEqual(["2", "", 1]);
});

test("lim with typed bounds: ⌫ at the body's start and Del at its end select the template", async ({ page }) => {
  const line = `\\lim_{2\\to0}\\left(2\\right)`;
  for (const [key, back] of [[BKSP, true], [DEL, false]] as const) {
    await page.evaluate(() => window.n62.entry.clear());
    await limWithBody(page, ["d2", "right", "d0"]);
    expect(await entryValue(page)).toBe(line);
    if (back) await tap(page, ["left"]);
    const s = await press(page, key);
    expect([s.line, s.sel]).toEqual([line, line]);
    expect((await press(page, key)).line).toBe("");
  }
});

// ---- tables: an empty one goes (G2 item 51); a filled one is selected -----------------------------------------------------------
test("an empty 2×2 matrix: ⌫ in its first cell removes it", async ({ page }) => {
  await tmpl(page, "matrix22");
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual(["", ""]);
});

test("an empty 2×2 matrix: Del in its first cell removes it", async ({ page }) => {
  await tmpl(page, "matrix22");
  const s = await press(page, DEL);
  expect([s.line, s.sel]).toEqual(["", ""]);
});

test("matrix ▶ 2 3 ◀◀ ⌫ selects the matrix; Del at the end of the 23 selects it too", async ({ page }) => {
  const m = `\\begin{pmatrix}${PH} & 23\\\\ ${PH} & ${PH}\\end{pmatrix}`;
  await tmpl(page, "matrix22");
  await tap(page, ["right", "d2", "d3", "left", "left"]);
  const s = await press(page, BKSP);
  expect([s.line, s.sel]).toEqual([m, m]);
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldStart"));
  await tap(page, ["right", "right"]);
  const t = await press(page, DEL);
  expect([t.line, t.sel]).toEqual([m, m]);
});

// ---- DMS and the mixed number: the empty marks go, the key's argument stays ----------------------------------------------
for (const [name, key] of [["⌫", BKSP], ["Del", DEL]] as const) {
  test(`5 DMS ${name}: the empty minutes and seconds go, the 5 stays`, async ({ page }) => {
    await tap(page, ["d5"]);
    await tmpl(page, "dms");
    expect(await entryValue(page)).toBe(`5\\degree${PH}\\prime${PH}\\doubleprime`);
    const s = await press(page, key);
    expect([s.line, s.sel, s.pos]).toEqual(["5", "", 1]);
  });

  test(`2 mixed ${name}: the empty fraction goes, the 2 stays`, async ({ page }) => {
    await tap(page, ["d2"]);
    await tmpl(page, "mixed");
    expect(await entryValue(page)).toBe(`2\\tfrac{${PH}}{${PH}}`);
    const s = await press(page, key);
    expect([s.line, s.sel, s.pos]).toEqual(["2", "", 1]);
  });
}
