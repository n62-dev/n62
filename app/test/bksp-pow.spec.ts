// SPDX-License-Identifier: GPL-3.0-or-later
// R26d (bug F17), R944: ⌫ and Del at a power. MathLive keeps an exponent as an atom of its own after its base: ⌫ that
// deletes the base leaves the exponent on whatever stands before it (`2 + x² ⌫ ⌫` gave 2², `5 eˣ 2 3 ◀ ◀ ⌫ ⌫` gave
// 5²³). The rule (decisions.md "⌫ and Del keep a template whole", points 3, 4 and 6; R944's rule 3): ⌫ at the start of an
// exponent, or in an empty one or an empty base, removes the power when its exponent holds no value (the base stays) and
// selects it first otherwise, a 2 or −1 of the key included; a ⌫ that would empty a base shows □. The bases of eˣ and 10ˣ
// are the key's own: they go with their exponent. By keys; expected lines, selections and cursors derived from the rule.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page);
});

const PH = "\\placeholder{}";

async function del(page: Page): Promise<string> {
  await tap(page, ["shift", "bksp"]);
  return entryValue(page);
}
/** The selected LaTeX, or "" when the selection is collapsed. */
const selected = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
  });
const position = (page: Page): Promise<number> => page.evaluate(() => window.n62.entry.field?.position ?? -1);

test("2 + x² ⌫ ⌫ ⌫ gives 2: the 2 of the key is a value, so ⌫ selects □² first; the exponent never lands on the 2", async ({ page }) => {
  await tap(page, ["d2", "add", "sq"]);
  expect(await entryValue(page)).toBe(`2+${PH}^2`);
  expect(await bksp(page)).toBe(`2+${PH}^2`);
  expect(await selected(page)).toBe(`${PH}^2`);
  expect(await bksp(page)).toBe("2+");
  expect(await selected(page)).toBe("");
  expect(await position(page)).toBe(2);
  expect(await bksp(page)).toBe("2");
});

// (a 2 or −1 on an empty □ is a value like a typed one: x² and x⁻¹ take a select and a delete, the others one ⌫)
for (const [keys, name, presses] of [
  [["sq"], "x²", 2],
  [["pow"], "xʸ", 1],
  [["shift", "div"], "x⁻¹", 2],
  [["shift", "log"], "10ˣ", 1],
  [["shift", "ln"], "eˣ", 1],
] as const) {
  test(`${name} on an empty line, then ${presses === 1 ? "⌫ empties" : "⌫ selects it and ⌫ empties"} it`, async ({ page }) => {
    await tap(page, [...keys]);
    const line = await entryValue(page);
    expect(line).not.toBe("");
    if (presses === 2) {
      expect(await bksp(page)).toBe(line);
      expect(await selected(page)).toBe(line);
    }
    expect(await bksp(page)).toBe("");
    expect(await selected(page)).toBe("");
  });
}

test("5 xʸ 2 3 ◀ ◀ ⌫ selects 5^{23}, the cursor after it; a 7 then replaces it: the exponent never moves to a base", async ({ page }) => {
  await tap(page, ["d5", "pow", "d2", "d3", "left", "left"]);
  expect(await bksp(page)).toBe("5^{23}");
  expect(await selected(page)).toBe("5^{23}");
  expect(await position(page)).toBe(5);
  await tap(page, ["d7"]);
  expect(await entryValue(page)).toBe("7");
});

test("5 xʸ 2 3 ◀ ◀ ◀ ⌫ ⌫: the emptied base shows □; then ⌫ selects the power and ⌫ deletes it", async ({ page }) => {
  await tap(page, ["d5", "pow", "d2", "d3", "left", "left", "left"]);
  expect(await position(page)).toBe(1);
  expect(await bksp(page)).toBe(`${PH}^{23}`);
  // the □ is selected: a digit typed now is the new base
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe(`${PH}^{23}`);
  expect(await selected(page)).toBe(`${PH}^{23}`);
  expect(await bksp(page)).toBe("");
});

test("a digit typed into the emptied base becomes the base", async ({ page }) => {
  await tap(page, ["d5", "pow", "d2", "d3", "left", "left", "left", "bksp", "d7"]);
  expect(await entryValue(page)).toBe("7^{23}");
});

test("5 eˣ 2 3 ◀ ◀ ⌫ never puts the exponent on the 5: ⌫ selects e^23 (the e is a mark), the next ⌫ deletes it", async ({ page }) => {
  await tap(page, ["d5", "shift", "ln", "d2", "d3", "left", "left"]);
  expect(await bksp(page)).toBe("5\\exponentialE^{23}");
  expect(await selected(page)).toBe("\\exponentialE^{23}");
  expect(await bksp(page)).toBe("5");
  expect(await selected(page)).toBe("");
  expect(await position(page)).toBe(1);
});

test("5 10ˣ 2 3 ◀ ◀ ⌫ never shortens the 10: ⌫ selects the power, the next ⌫ deletes it whole (after a digit the key is ×10ˣ, R27a)", async ({ page }) => {
  await tap(page, ["d5", "shift", "log", "d2", "d3", "left", "left"]);
  expect(await bksp(page)).toBe("5\\times10^{23}");
  expect(await selected(page)).toBe("10^{23}");
  expect(await bksp(page)).toBe("5\\times");
  expect(await selected(page)).toBe("");
});

test("5 eˣ 2 ⌫ ⌫ gives 5: the emptied exponent shows □, then the power goes", async ({ page }) => {
  await tap(page, ["d5", "shift", "ln", "d2"]);
  expect(await bksp(page)).toBe(`5\\exponentialE^{${PH}}`);
  expect(await bksp(page)).toBe("5");
});

test("5 x² ⌫ gives 5 in one press (R945: the 2 of the key goes and the bare power with it, the cursor after the 5), then ⌫ empties the line", async ({ page }) => {
  await tap(page, ["d5", "sq"]);
  expect(await entryValue(page)).toBe("5^2");
  expect(await bksp(page)).toBe("5");
  expect(await selected(page)).toBe("");
  expect(await position(page)).toBe(1);
  expect(await bksp(page)).toBe("");
});

// the owner, 2026-10-15: an empty exponent on a typed base goes alone in one ⌫ (one ⌫ per key press)
test("5 xʸ ⌫ gives 5: an empty exponent on a typed base goes alone, the cursor after the 5", async ({ page }) => {
  await tap(page, ["d5", "pow"]);
  expect(await entryValue(page)).toBe(`5^{${PH}}`);
  expect(await bksp(page)).toBe("5");
  await tap(page, ["d7"]);
  expect(await entryValue(page)).toBe("57");
});

test("a bracket base is a base like any: ( 1 + 2 ) xʸ ⌫ removes the empty exponent and keeps the bracket, the cursor after it", async ({ page }) => {
  await tap(page, ["paren", "d1", "add", "d2", "right", "pow"]);
  expect(await entryValue(page)).toBe(`\\left(1+2\\right)^{${PH}}`);
  expect(await bksp(page)).toBe("\\left(1+2\\right)");
  expect(await position(page)).toBe(5); // right after the pair
});

test("a typed exponent selects its power: 5 xʸ 2 ◀ ⌫ selects 5^2, the next ⌫ deletes it", async ({ page }) => {
  await tap(page, ["d5", "pow", "d2", "left"]);
  expect(await bksp(page)).toBe("5^2");
  expect(await selected(page)).toBe("5^2");
  expect(await bksp(page)).toBe("");
});

test("an exponent stays on a letter: 2 L x², ⌫ after the L leaves 2□², not 2²", async ({ page }) => {
  await tap(page, ["d2", "alpha", "sq", "sq"]);
  expect(await entryValue(page)).toBe("2L^2");
  await page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (mf) mf.position = 2; // right after the L
  });
  expect(await bksp(page)).toBe(`2${PH}^2`);
});

test("a number base shrinks digit by digit: 1 2 xʸ 3, ⌫ after the 2 gives 1^{3}", async ({ page }) => {
  await tap(page, ["d1", "d2", "pow", "d3"]);
  expect(await entryValue(page)).toBe("12^3");
  await page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (mf) mf.position = 2; // right after the 2
  });
  expect(await bksp(page)).toBe("1^3");
});

test("Del at the end of a base selects the power (the mirror of ⌫ at the exponent's start), the next Del deletes it", async ({ page }) => {
  await tap(page, ["d5", "pow", "d2", "d3", "left", "left", "left"]);
  expect(await position(page)).toBe(1);
  expect(await del(page)).toBe("5^{23}");
  expect(await selected(page)).toBe("5^{23}");
  expect(await del(page)).toBe("");
});

test("Del at the end of a typed exponent selects the power, the next Del deletes it", async ({ page }) => {
  await tap(page, ["shift", "ln", "d2"]);
  expect(await del(page)).toBe("\\exponentialE^2");
  expect(await selected(page)).toBe("\\exponentialE^2");
  expect(await del(page)).toBe("");
});

test("Del right before a base of one digit leaves □ and keeps the exponent", async ({ page }) => {
  await tap(page, ["d5", "pow", "d2", "d3"]);
  await page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (mf) mf.position = 0;
  });
  expect(await del(page)).toBe(`${PH}^{23}`);
});

test("Undo brings the base back", async ({ page }) => {
  await tap(page, ["d5", "pow", "d2", "d3", "left", "left", "left", "bksp"]);
  expect(await entryValue(page)).toBe(`${PH}^{23}`);
  await tap(page, ["undo"]);
  expect(await entryValue(page)).toBe("5^{23}");
});

test("hardware Backspace takes the same path: 2 + x², the first press selects □², the second gives 2+", async ({ page }) => {
  await tap(page, ["d2", "add", "sq"]);
  await page.keyboard.press("Backspace");
  expect(await entryValue(page)).toBe(`2+${PH}^2`);
  expect(await selected(page)).toBe(`${PH}^2`);
  await page.keyboard.press("Backspace");
  expect(await entryValue(page)).toBe("2+");
});

// R117 (bu-10, night review 2026-11-02): a typed subscript (Shift + ␣ types _; L1: x_1 is a name) is a script on its base
// as an exponent is (rule 6): ⌫ never moves it onto the atom before. `1+x_1 ◀ ⌫ ⌫` gave `1+_1`, the 1 on the +. Now ⌫ at
// the subscript's start selects the power with its base and the next ⌫ deletes it; ⌫ at the end of the base empties the
// base, which shows □ (selected), then ⌫ selects the subscript with its base and ⌫ deletes it. Expected lines derived from the rule.
for (const [name, keys, before] of [
  ["1+x_1", ["d1", "add"], "1+"],
  ["2x_1", ["d2"], "2"],
  ["x×x_1", ["x", "mul"], "x\\times"],
  ["ax_1", ["shift", "alpha", "vars"], "a"],
] as const) {
  test(`${name} ◀ ⌫ ⌫: the subscript stays on its emptied base, which shows □`, async ({ page }) => {
    await tap(page, [...keys, "x", "shift", "space", "d1"]);
    const line = await entryValue(page);
    expect(line).toMatch(/x_1$/);
    await tap(page, ["left"]);
    expect(await bksp(page)).toBe(line); // the subscript's start: the subscript with its base is selected
    expect(await selected(page)).toBe("x_1");
    expect((await bksp(page)).trim()).toBe(before);
    expect(await selected(page)).toBe("");
  });

  test(`${name} ◀ ◀ ⌫ ⌫ ⌫: the subscript stays on its emptied base, which shows □`, async ({ page }) => {
    await tap(page, [...keys, "x", "shift", "space", "d1"]);
    await page.evaluate(() => {
      const mf = window.n62.entry.field;
      if (mf) mf.position = mf.lastOffset - 3; // the end of the base (◀ never stops there: R27b)
    });
    expect(await bksp(page)).toBe(`${before}${PH}_1`);
    expect(await selected(page)).toBe(PH);
    expect(await bksp(page)).toBe(`${before}${PH}_1`); // the □ base with a typed subscript: selected first
    expect(await selected(page)).toBe(`${PH}_1`);
    expect((await bksp(page)).trim()).toBe(before);
  });
}
