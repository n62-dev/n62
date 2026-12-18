// SPDX-License-Identifier: GPL-3.0-or-later
// R1053 (nightlies 339, 345, 347): ⌫ after a typed `_` (Shift + Space) at a box's start, a script with no base. By the model of
// decisions.md "⌫ and Del follow one model" (A3, R958: an emptied box shows □) and R989 (a key into a power's empty base, which
// ⌫ takes back): `_7` loses its 7 first and leaves `_{□}`, the next ⌫ removes the script; `□_{}²` loses the `_{}` and leaves `□²`.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open } from "./helpers.ts";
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
