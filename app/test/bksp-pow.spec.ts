// SPDX-License-Identifier: GPL-3.0-or-later
// R26d (bug F17), R944, R957: ⌫ and Del at a power. MathLive keeps an exponent as an atom of its own after its base: ⌫ that
// deletes the base leaves the exponent on whatever stands before it (`2 + x² ⌫ ⌫` gave 2², `5 eˣ 2 3 ◀ ◀ ⌫ ⌫` gave
// 5²³). The rule (decisions.md "⌫ and Del keep a template whole", points 3, 4 and 6; R944's rule 3): ⌫ at the start of an
// exponent, or in an empty one or an empty base, removes the power when its exponent holds no value (the base stays) and
// selects it first otherwise, a 2 or −1 of the key included; a ⌫ that would empty a base shows □. The bases of eˣ and 10ˣ
// are the key's own: they go with their exponent. By keys; expected lines, selections and cursors derived from the rule.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, lastResult, open, tap } from "./helpers.ts";
import { straysOf } from "./entrysweep/checks.ts";
import { pressOf } from "./entrysweep/gen.ts";
import { pressOn, reset } from "./entrysweep/runner.ts";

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

// ---- R957: ⌫ after a power key, the G2 way (the owner, 2026-12-02; decisions.md "⌫ and Del follow one model", A1 to A5) ------
// A1 ⌫ right after a power only goes into its exponent's end; A2 then one character a press, the key's own 2 and −1 (1, then −)
// too; A3 the emptied exponent shows □, selected, and the next ⌫ removes the power, the base staying; A4 the bracket a power key
// put round its base stays; A5 ᴇ's 1, 10ˣ's ×, a template's boxes go one by one. Each case: the line after every press, and
// where the caret is (the LaTeX before it) or what is selected. These replace R945's one-press removal (`5 x² ⌫` gave 5).
/** The caret's offset, or -1 while something is selected (the selection says where). */
const caret = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || !mf.selectionIsCollapsed ? -1 : mf.position;
  });
/** ⌫ presses, each step's [line, caret, selection]. Offsets: `5^{12}` is 1 `5`, 2 (the exponent's start), 3 `1`, 4 `2`, 5 the power. */
async function walk(page: Page, n: number): Promise<[string, number, string][]> {
  const out: [string, number, string][] = [];
  for (let i = 0; i < n; i++) out.push([await bksp(page), await caret(page), await selected(page)]);
  return out;
}

test("R957: 5 x² ⌫ ⌫ ⌫ ⌫: into the exponent (the caret after the 2), the 2 (□ selected), the power, the 5", async ({ page }) => {
  await tap(page, ["d5", "sq"]);
  expect(await entryValue(page)).toBe("5^2");
  expect(await walk(page, 4)).toEqual([
    ["5^2", 3, ""],
    [`5^{${PH}}`, -1, PH],
    ["5", 1, ""],
    ["", 0, ""],
  ]);
});

test("R957: 5 x⁻¹ ⌫ ×5: into the exponent, the 1, the − (no lone-sign shortcut), the power, the 5", async ({ page }) => {
  await tap(page, ["d5", "shift", "div"]);
  expect(await entryValue(page)).toBe("5^{-1}");
  expect(await walk(page, 5)).toEqual([
    ["5^{-1}", 4, ""],
    ["5^{-}", 3, ""],
    [`5^{${PH}}`, -1, PH],
    ["5", 1, ""],
    ["", 0, ""],
  ]);
});

test("R957: 5 xʸ 1 2, the caret still in the exponent: ⌫ takes the 2, the 1, the power, the 5 (no move first)", async ({ page }) => {
  await tap(page, ["d5", "pow", "d1", "d2"]);
  expect(await walk(page, 4)).toEqual([
    ["5^1", 3, ""],
    [`5^{${PH}}`, -1, PH],
    ["5", 1, ""],
    ["", 0, ""],
  ]);
});

test("R957: 5 xʸ 1 2 ▶ (the caret after the power): ⌫ goes into the exponent first, then the same four", async ({ page }) => {
  await tap(page, ["d5", "pow", "d1", "d2", "right"]);
  expect(await walk(page, 5)).toEqual([
    ["5^{12}", 4, ""],
    ["5^1", 3, ""],
    [`5^{${PH}}`, -1, PH],
    ["5", 1, ""],
    ["", 0, ""],
  ]);
});

test("R957: 1+2 Sel Sel x²: the exponent one by one, then the key's bracket stays (A4) and empties as a typed one", async ({ page }) => {
  await tap(page, ["d1", "add", "d2", "select", "select", "sq"]);
  const P = (x: string): string => `\\left(${x}\\right)`;
  expect(await entryValue(page)).toBe(`${P("1+2")}^2`);
  const lines = (await walk(page, 7)).map(([l]) => l);
  expect(lines).toEqual([`${P("1+2")}^2`, `${P("1+2")}^{${PH}}`, P("1+2"), P("1+"), P("1"), P(PH), ""]);
});

test("R957: 3÷4 Sel Sel x⁻¹: into the exponent, 1, −, the power; the bracket with ¾ stays, then 4, □, the line", async ({ page }) => {
  await tap(page, ["d3", "div", "d4", "select", "select", "shift", "div"]);
  const P = (x: string): string => `\\left(${x}\\right)`;
  expect(await entryValue(page)).toBe(`${P("\\frac34")}^{-1}`);
  const lines = (await walk(page, 7)).map(([l]) => l);
  expect(lines).toEqual([`${P("\\frac34")}^{-1}`, `${P("\\frac34")}^{-}`, `${P("\\frac34")}^{${PH}}`, P("\\frac34"), P("3"), P(PH), ""]);
});

test("R957: ᴇ on an empty line types 1ᴇ; ⌫ takes the ᴇ, then the key's 1 (A5)", async ({ page }) => {
  await tap(page, ["emark"]);
  expect(await entryValue(page)).toBe("1\\emark");
  expect((await walk(page, 2)).map(([l]) => l)).toEqual(["1", ""]);
});

test("R957: 7 10ˣ puts ×10^□; ⌫ takes the power with its 10 (a mark), then the key's ×, then the 7 (A5)", async ({ page }) => {
  await tap(page, ["d7", "shift", "log"]);
  expect(await entryValue(page)).toBe(`7\\times10^{${PH}}`);
  expect(await walk(page, 3)).toEqual([
    ["7\\times", 2, ""],
    ["7", 1, ""],
    ["", 0, ""],
  ]);
});

test("R957: line entry 5 x⁻¹ is (5)^-1: into the exponent, 1, −, the power, then the bracket stays as typed (A4)", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setEntry("line"));
  await tap(page, ["d5", "shift", "div"]);
  const P = (x: string): string => `\\left(${x}\\right)`;
  expect(await entryValue(page)).toBe(`${P("5")}^{-1}`);
  const lines = (await walk(page, 6)).map(([l]) => l);
  expect(lines).toEqual([`${P("5")}^{-1}`, `${P("5")}^{-}`, `${P("5")}^{${PH}}`, P("5"), P(PH), ""]);
});

test("R957: a digit after the first ⌫ goes into the exponent (the caret is there): 5 x² ⌫ 3 gives 5^{23}", async ({ page }) => {
  await tap(page, ["d5", "sq", "bksp", "d3"]);
  expect(await entryValue(page)).toBe("5^{23}");
});

// Undo takes back a whole key in one step (the owner, 2026-12-02: a wrong key press as a whole is Undo's, not ⌫'s)
for (const [name, keys, line] of [
  ["x²", ["sq"], "5^2"],
  ["x⁻¹", ["shift", "div"], "5^{-1}"],
  ["xʸ", ["pow"], `5^{${PH}}`],
  ["10ˣ", ["shift", "log"], `5\\times10^{${PH}}`],
  ["eˣ", ["shift", "ln"], `5\\exponentialE^{${PH}}`],
] as const) {
  test(`R957: 5 ${name} then Undo gives 5 in one step`, async ({ page }) => {
    await tap(page, ["d5", ...keys]);
    expect(await entryValue(page)).toBe(line);
    await tap(page, ["undo"]);
    expect(await entryValue(page)).toBe("5");
  });
}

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

// (R958, F506: the base box closes on its remaining atoms, no □ beside a filled base: 2L² ⌫ after the L is 2², as 12³ gives 1³)
test("a letter base closes on the atom before it: 2 L x², ⌫ after the L leaves 2², not 2□²", async ({ page }) => {
  await tap(page, ["d2", "alpha", "sq", "sq"]);
  expect(await entryValue(page)).toBe("2L^2");
  await page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (mf) mf.position = 2; // right after the L
  });
  expect(await bksp(page)).toBe("2^2");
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

// R1022 (E9 of the ⌫ draft): a power key on a lone □ takes it bare, as on an empty line: no bracket nobody typed round the base.
/** The sweep's presses on a fresh line, then the line. */
async function after(page: Page, presses: string, entry: "textbook" | "line" = "textbook"): Promise<string> {
  await reset(page, { view: "home", entry, clip: "" });
  for (const name of presses.split(" ")) await pressOn(page, pressOf(name));
  return entryValue(page);
}
const PAIR = (x: string): string => `\\left(${x}\\right)`;
for (const [name, key, line] of [
  ["x⁻¹", "shift+div", PAIR(`${PH}^{-1}`)],
  ["x²", "sq", PAIR(`${PH}^2`)],
  ["xʸ", "pow", PAIR(`${PH}^{${PH}}`)],
] as const) {
  test(`R1022: ( ) ${name} takes the pair's □ bare, the □ base selected, and a 2 typed is the base`, async ({ page }) => {
    expect(await after(page, `paren ${key}`)).toBe(line);
    expect(await selected(page)).toBe(PH);
    await pressOn(page, pressOf("d2"));
    expect(await entryValue(page)).toBe(line.replace(PH, "2"));
  });

  test(`R1022: ( ) ${name}, then ⌫ from the end reaches the empty line within the b6g bound`, async ({ page }) => {
    expect(await after(page, `paren ${key}`)).toBe(line);
    const last = await page.evaluate(() => {
      const mf = window.n62.entry.field;
      if (mf) mf.position = mf.lastOffset;
      return mf?.lastOffset ?? 0;
    });
    let presses = 0;
    while ((await entryValue(page)) !== "" && presses < 20) {
      await bksp(page);
      presses++;
    }
    expect(await entryValue(page)).toBe("");
    expect(presses).toBeLessThanOrEqual(last + 2);
  });
}

test("R1022: ( ) x⁻¹ 2 Enter computes 0.5, in the brackets as typed", async ({ page }) => {
  await open(page, "");
  await after(page, "paren shift+div d2");
  expect(await entryValue(page)).toBe(PAIR("2^{-1}"));
  await tap(page, ["shift", "enter"]);
  await expect(lastResult(page)).toContainText("0.5");
});

for (const [name, presses, line] of [
  ["a lone □ before a script keeps R958's base bracket", "pow pow", `\\left(${PH}^{${PH}}\\right)^{${PH}}`],
  ["the degrees □ of a DMS keeps its bracket", "tmpl:dms sq", `\\left(${PH}\\right)^2\\degree${PH}\\prime${PH}\\doubleprime`],
  ["DMS in a pair's □ is bare (R43b)", "paren tmpl:dms", PAIR(`${PH}\\degree${PH}\\prime${PH}\\doubleprime`)],
  ["a selected plain term is bare", "d5 select sq", "5^2"],
  ["a compound selection is bracketed", "d1 add d2 select select sq", `${PAIR("1+2")}^2`],
] as const) {
  test(`R1022 control: ${name}`, async ({ page }) => {
    expect(await after(page, presses)).toBe(line);
  });
}

// R1051 (F577): eˣ and 10ˣ on a power's lone □ base fill it in R958's bracket, `(e^□)^2`, never the double script `e^□^2` (which
// Enter refuses and ⌫ half takes). Expected lines derived from R958's rule (baseForm); values: mpmath exp(6) = 403.428793492735122608387180543.
for (const view of ["home", "cas"] as const) {
  for (const [name, key, power, shown] of [
    ["eˣ", "ln", "\\exponentialE", /^(403\.428793493|exp\(3\)\^2|exp\(6\))$/],
    ["10ˣ", "log", "10", /1000000|10\^?6|10⁶|1E6|1\.0*E6/],
  ] as const) {
    test(`R1051: ${view}: x² then ${name} is (${name} □)², a 3 then Enter gives the power's square`, async ({ page }) => {
      await open(page, ""); // the real engine
      await page.evaluate((v) => window.n62.session.setView(v), view);
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, ["sq", "shift", key]);
      expect(await entryValue(page)).toBe(`\\left(${power}^{${PH}}\\right)^2`);
      await tap(page, ["d3"]);
      expect(await entryValue(page)).toBe(`\\left(${power}^3\\right)^2`);
      await tap(page, ["enter"]);
      await expect(lastResult(page)).toHaveAttribute("data-text", shown); // CAS keeps Giac's form exp(3)^2 (= e⁶), as typed in brackets
    });

    test(`R1051: ${view}: ⌫ from x² then ${name} leaves no ^ without its base at any press`, async ({ page }) => {
      await page.evaluate((v) => window.n62.session.setView(v), view);
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, ["sq", "shift", key]);
      const lines = [await entryValue(page)];
      for (let i = 0; i < 5; i++) {
        await tap(page, ["bksp"]);
        lines.push(await entryValue(page));
      }
      expect(lines.flatMap((l) => straysOf(l).map((s) => `${s}: ${l}`))).toEqual([]);
    });
  }

  // controls: eˣ and 10ˣ on a typed base, on a selected term and on an empty line stay as they were
  for (const [name, keys, line] of [
    ["eˣ after a 5", ["d5", "shift", "ln"], `5\\exponentialE^{${PH}}`],
    ["10ˣ after a 5", ["d5", "shift", "log"], `5\\times10^{${PH}}`],
    ["eˣ on an empty line", ["shift", "ln"], `\\exponentialE^{${PH}}`],
    ["10ˣ on an empty line", ["shift", "log"], `10^{${PH}}`],
    ["eˣ on a selected term", ["d1", "add", "d2", "select", "select", "shift", "ln"], `\\exponentialE^{1+2}`],
  ] as const) {
    test(`R1051 control: ${view}: ${name} is as before`, async ({ page }) => {
      await page.evaluate((v) => window.n62.session.setView(v), view);
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, [...keys]);
      expect(await entryValue(page)).toBe(line);
    });
  }
}
