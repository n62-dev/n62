// SPDX-License-Identifier: GPL-3.0-or-later
// R1053 (nightlies 339, 345, 347): ⌫ after a typed `_` (Shift + Space) at a box's start, a script with no base. By the model of
// decisions.md "⌫ and Del follow one model" (A3, R958: an emptied box shows □) and R989 (a key into a power's empty base, which
// ⌫ takes back): `_7` loses its 7 first and leaves `_{□}`, the next ⌫ removes the script; `□_{}²` loses the `_{}` and leaves `□²`.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open, tap } from "./helpers.ts";
import { pressOf } from "./entrysweep/gen.ts";
import { pressOn, reset } from "./entrysweep/runner.ts";

test.beforeEach(async ({ page }) => {
  await open(page);
});

const PH = "\\placeholder{}";
const selected = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
  });
/** The sweep's presses on a fresh line (CAS textbook), then the line. */
async function press(page: Page, presses: string): Promise<string> {
  await reset(page, { view: "home", entry: "textbook", clip: "" });
  for (const name of presses.split(" ")) await pressOn(page, pressOf(name));
  return entryValue(page);
}

test("R1053 (a): shift+space d7 ⌫ leaves _{□} with the □ selected, ⌫ then empties the line", async ({ page }) => {
  expect(await press(page, "shift+space d7")).toBe("_7");
  expect(await bksp(page)).toBe(`_{${PH}}`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("");
});

test("R1053 (b): sq shift+space ⌫ takes the `_{}` back: □² with the □ selected, as after sq", async ({ page }) => {
  expect(await press(page, "sq shift+space")).toBe(`${PH}_{}^2`);
  expect(await bksp(page)).toBe(`${PH}^2`);
  expect(await selected(page)).toBe(PH);
});

// controls: as before
test("R1053 control: shift+space cos ⌫ ⌫ gives _{□} (selected), then the empty line (as traced)", async ({ page }) => {
  expect(await press(page, "shift+space cos")).toBe(`_{\\cos\\left(${PH}\\right)}`);
  expect(await bksp(page)).toBe(`_{${PH}}`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("");
});

test("R1053 control: sq ⌫ ⌫ gives □² selected, then the empty line", async ({ page }) => {
  await press(page, "sq");
  expect(await bksp(page)).toBe(`${PH}^2`);
  expect(await bksp(page)).toBe("");
});

test("R1053 control: shift+space alone, then ⌫, gives the empty line", async ({ page }) => {
  await press(page, "shift+space");
  expect(await bksp(page)).toBe("");
});

test("R1053 control: a subscript on a letter, B_1: ⌫ gives B_{□}, ⌫ gives B, ⌫ the empty line", async ({ page }) => {
  expect(await press(page, "alpha+math shift+space d1")).toBe("B_1");
  expect(await bksp(page)).toBe(`B_{${PH}}`);
  expect(await bksp(page)).toBe("B");
  expect(await bksp(page)).toBe("");
});

// R1057 (nightly 351 [b7], [b1]; F585): an atom with both scripts, `_{…}^{…}` (a `_` typed on a base with a power, or a power on a
// subscript). ⌫ treats it as a power (A1-A3); an emptied branch shows □ and the next ⌫ drops it, the other branch staying.
const ANG = "\\mathbin{\\measuredangle}";
/** The line, its caret and its selection: a ⌫ that changes none of them is a dead key. */
const state = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return mf ? `${mf.value}|${mf.position}|${JSON.stringify(mf.selection.ranges)}` : "";
  });
/** ⌫ until the line is empty, each press changing something; the lines on the way. */
async function toEmpty(page: Page, most: number): Promise<string[]> {
  const lines: string[] = [];
  for (let i = 0; i < most && (await entryValue(page)) !== ""; i++) {
    const before = await state(page);
    lines.push(await bksp(page));
    expect(await state(page), `⌫ ${i + 1} of ${JSON.stringify(lines)}`).not.toBe(before);
  }
  expect(await entryValue(page), JSON.stringify(lines)).toBe("");
  return lines;
}

for (const entry of ["textbook", "line"] as const) {
  test(`R1057 (b7, ${entry}): 10_{∠}^{□}: ⌫ selects the □ (A1), ⌫ drops the exponent only`, async ({ page }) => {
    await reset(page, { view: "home", entry, clip: "" });
    for (const name of "shift+log right shift+space shift+mul shift+redo".split(" ")) await pressOn(page, pressOf(name));
    expect(await entryValue(page)).toBe(`10_{${ANG}}^{${PH}}`);
    expect(await bksp(page)).toBe(`10_{${ANG}}^{${PH}}`);
    expect(await selected(page)).toBe(PH);
    expect(await bksp(page)).toBe(`10_{${ANG}}`);
  });
}

test("R1057: 10_5^{□} gives 10_5, and ⌫ goes on to the empty line", async ({ page }) => {
  expect(await press(page, "shift+log right shift+space d5 shift+redo")).toBe(`10_5^{${PH}}`);
  await bksp(page);
  expect(await bksp(page)).toBe("10_5");
  await toEmpty(page, 8);
});

test("R1057 (b1): □_{}^2 reaches the empty line in at most 4 ⌫, none of them dead", async ({ page }) => {
  expect(await press(page, "sq tmpl:limit bksp shift+space shift+redo")).toBe(`${PH}_{}^2`);
  await toEmpty(page, 4);
});

test("R1057: an emptied exponent beside a filled subscript on a □ base keeps the subscript", async ({ page }) => {
  expect(await press(page, "sq shift+space d7 shift+redo")).toBe(`${PH}_7^2`);
  await bksp(page); // (A1: into the exponent)
  expect(await bksp(page)).toBe(`${PH}_7^{${PH}}`);
  expect(await bksp(page)).toBe(`${PH}_7`);
  await toEmpty(page, 6);
});

test("R1057: an emptied subscript beside an exponent shows □, the next ⌫ drops it: 10_5^2 → 10^2", async ({ page }) => {
  expect(await press(page, "d1 d0 sq shift+space d5")).toBe("10_5^2");
  expect(await bksp(page)).toBe(`10_{${PH}}^2`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("10^2");
  await toEmpty(page, 6);
});

test("R1057 control: one script, 5²: ⌫ into the exponent, then 5^{□}, then 5", async ({ page }) => {
  expect(await press(page, "d5 sq")).toBe("5^2");
  expect(await bksp(page)).toBe("5^2");
  expect(await bksp(page)).toBe(`5^{${PH}}`);
  expect(await bksp(page)).toBe("5");
});

test("R1057: a bracket with both scripts: (3)_5^2 ⌫ drops one emptied script at a time", async ({ page }) => {
  const three = "\\left(3\\right)";
  expect(await press(page, "paren d3 right sq shift+space d5 shift+redo")).toBe(`${three}_5^2`);
  await bksp(page); // (A1)
  expect(await bksp(page)).toBe(`${three}_5^{${PH}}`);
  expect(await bksp(page)).toBe(`${three}_5`);
  await toEmpty(page, 6);
});

test("R1057: Del on an emptied subscript drops it too: 10_5^2, Del before the 5, Del → 10^2", async ({ page }) => {
  await press(page, "d1 d0 sq shift+space d5 left");
  await tap(page, ["shift", "bksp"]);
  expect(await entryValue(page)).toBe(`10_{${PH}}^2`);
  await tap(page, ["shift", "bksp"]);
  expect(await entryValue(page)).toBe("10^2");
});
