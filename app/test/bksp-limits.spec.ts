// SPDX-License-Identifier: GPL-3.0-or-later
// R26f (bug F19), R944: ⌫ and Del at lim, Σ, Π and ∫. MathLive keeps their bounds in script branches of one operator atom
// (`subsup`, `extensible-symbol`): ⌫ in an emptied first box deletes the box (`\lim_{\to□}`) and then nothing more;
// ⌫ at the start of a bound steps out in front of the operator and deletes what stands before it; from the end of the
// line ⌫ leaves a bare `\lim` it cannot remove; Del deletes the marks →, =, `\,` and d, and no key types them back.
// The rule (decisions.md "⌫ and Del keep a template whole", points 1-4; R944's rule 3: at a box's start or in an empty one
// ⌫ removes the template when no box but the body holds a value, and selects it first otherwise; Del is the mirror at a
// box's end): the operator, its marks and its boxes are one template. lim's boxes are its variable, its target and the bracket body; Σ and Π's the index, its start, the end and
// the body; ∫'s the lower and upper bounds, the integrand and the variable after d (the last two on the line itself).
// By keys; the palette cells by the key path (`run`), as the Tmpl palette inserts them. Expected lines derived from
// the rule.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page);
});

const PH = "\\placeholder{}";
const LIM = "\\lim_{#?\\to#?}\\left(#0\\right)";
const SUM = "\\sum_{#?=#?}^{#?}\\left(#0\\right)";
const PROD = "\\prod_{#?=#?}^{#?}\\left(#0\\right)";
const INT = "\\int_{#?}^{#?}#0\\,\\mathrm{d}#?";

async function del(page: Page): Promise<string> {
  await tap(page, ["shift", "bksp"]);
  return entryValue(page);
}
/** A Tmpl palette cell, by the key path (`run`), as the palette inserts it. */
const insert = (page: Page, latex: string): Promise<void> =>
  page.evaluate((l) => window.n62.entry.run({ kind: "insert", latex: l }), latex);
/** A MathLive command by the key path (the grid's way to reach the line's ends). */
const cmd = (page: Page, name: string): Promise<void> =>
  page.evaluate((n) => window.n62.entry.run({ kind: "cmd", name: n }), name);
/** The selected LaTeX, or "" when the selection is collapsed. */
const selected = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
  });

// ---- an empty template goes in one ⌫ (point 4) -----------------------------------------------------------------------
for (const [name, latex] of [["lim", LIM], ["Σ", SUM], ["Π", PROD], ["∫", INT]] as const) {
  test(`${name} on an empty line, then ⌫ empties the line`, async ({ page }) => {
    await insert(page, latex);
    expect(await bksp(page)).toBe("");
  });

  test(`5 ${name}, then ⌫ ⌫: the template goes whole, then the 5`, async ({ page }) => {
    await tap(page, ["d5"]);
    await insert(page, latex);
    expect(await bksp(page)).toBe("5");
    expect(await bksp(page)).toBe("");
  });
}

// ---- lim ---------------------------------------------------------------------------------------------------------------
test("5 lim 2 3 ◀ ◀ ⌫ selects the limit, the next ⌫ deletes it, and the 5 stays", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, LIM);
  await tap(page, ["d2", "d3", "left", "left"]);
  const line = `5\\lim_{23\\to${PH}}\\left(${PH}\\right)`;
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(`\\lim_{23\\to${PH}}\\left(${PH}\\right)`);
  expect(await bksp(page)).toBe("5");
});

test("5 lim 2, ⌫ from the end of the line: into the body, then the limit is selected (the variable holds the 2) and goes", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, LIM);
  await tap(page, ["d2"]);
  await cmd(page, "moveToMathfieldEnd");
  const line = `5\\lim_{2\\to${PH}}\\left(${PH}\\right)`;
  expect(await bksp(page)).toBe(line); // into the body: never the bracket alone (F15)
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe(line); // rule 3 in the empty body
  expect(await selected(page)).toBe(line.slice(1));
  expect(await bksp(page)).toBe("5");
  expect(await bksp(page)).toBe("");
});

test("lim 2, then Del at the end of the 2: the limit is selected and goes, the 2 is no stranger to the template", async ({ page }) => {
  await insert(page, LIM);
  await tap(page, ["d2"]);
  const line = `\\lim_{2\\to${PH}}\\left(${PH}\\right)`;
  expect(await del(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await del(page)).toBe("");
});

test("lim x ▶ 0 ◀ ⌫ at the start of the target selects the limit (the variable holds the x), and nothing is joined", async ({ page }) => {
  await insert(page, LIM);
  await tap(page, ["x", "right", "d0", "left"]);
  const line = `\\lim_{x\\to0}\\left(${PH}\\right)`;
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await bksp(page)).toBe("");
});

test("lim with only the body typed: ⌫ at the start of the variable keeps the body", async ({ page }) => {
  await insert(page, LIM);
  await tap(page, ["right", "right", "x", "add", "d1"]);
  expect(await entryValue(page)).toBe(`\\lim_{${PH}\\to${PH}}\\left(x+1\\right)`);
  await cmd(page, "moveToMathfieldStart");
  await cmd(page, "moveToNextChar");
  expect(await bksp(page)).toBe("x+1");
});

test("lim x ▶ 0 ▶ 5, ⌫ at the start of the body selects the limit, and a 1 then replaces it", async ({ page }) => {
  await insert(page, LIM);
  await tap(page, ["x", "right", "d0", "right", "d5", "left"]);
  const line = "\\lim_{x\\to0}\\left(5\\right)";
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  await tap(page, ["d1"]);
  expect(await entryValue(page)).toBe("1");
});

test("lim lim (nested), then ⌫ ⌫: the inner limit leaves □ in the variable, then the line empties", async ({ page }) => {
  await insert(page, LIM);
  await insert(page, LIM);
  expect(await bksp(page)).toBe(`\\lim_{${PH}\\to${PH}}\\left(${PH}\\right)`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("");
});

// ---- Σ and Π -----------------------------------------------------------------------------------------------------------
for (const [name, latex, op] of [["Σ", SUM, "\\sum"], ["Π", PROD, "\\prod"]] as const) {
  test(`5 ${name} 2 3 ◀ ◀ ⌫ ⌫ selects, then deletes the template, and the 5 stays`, async ({ page }) => {
    await tap(page, ["d5"]);
    await insert(page, latex);
    await tap(page, ["d2", "d3", "left", "left"]);
    const line = `5${op}_{23=${PH}}^{${PH}}\\left(${PH}\\right)`;
    expect(await bksp(page)).toBe(line);
    expect(await selected(page)).toBe(line.slice(1));
    expect(await bksp(page)).toBe("5");
  });

  test(`${name} 2, then Del at the end of the 2: the = stays, the template is selected and goes`, async ({ page }) => {
    await insert(page, latex);
    await tap(page, ["d2"]);
    const line = `${op}_{2=${PH}}^{${PH}}\\left(${PH}\\right)`;
    expect(await del(page)).toBe(line);
    expect(await selected(page)).toBe(line);
    expect(await del(page)).toBe("");
  });

  test(`${name} x ▶ 1 ◀ ⌫ at the start of the start box selects the template, and a 2 then replaces it`, async ({ page }) => {
    await insert(page, latex);
    await tap(page, ["x", "right", "d1", "left"]);
    const line = `${op}_{x=1}^{${PH}}\\left(${PH}\\right)`;
    expect(await entryValue(page)).toBe(line);
    expect(await bksp(page)).toBe(line);
    expect(await selected(page)).toBe(line);
    await tap(page, ["d2"]);
    expect(await entryValue(page)).toBe("2");
  });

  test(`5 ${name} 2, ⌫ from the end of the line empties it without a lone mark: the body, the template selected, the 5`, async ({ page }) => {
    await tap(page, ["d5"]);
    await insert(page, latex);
    await tap(page, ["d2"]);
    await cmd(page, "moveToMathfieldEnd");
    const line = `5${op}_{2=${PH}}^{${PH}}\\left(${PH}\\right)`;
    expect(await bksp(page)).toBe(line); // into the body: □ selected
    expect(await selected(page)).toBe(PH);
    expect(await bksp(page)).toBe(line); // rule 3 in the empty body: the 2 is a value
    expect(await selected(page)).toBe(line.slice(1));
    expect(await bksp(page)).toBe("5");
    expect(await bksp(page)).toBe("");
  });
}

// ---- ∫ -----------------------------------------------------------------------------------------------------------------
test("5 ∫ 2 3 ◀ ◀ ⌫ selects the integral, the next ⌫ deletes it, and the 5 stays", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, INT);
  await tap(page, ["d2", "d3", "left", "left"]);
  const line = `5\\int_{23}^{${PH}}${PH}\\,\\mathrm{d}${PH}`;
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line.slice(1));
  expect(await bksp(page)).toBe("5");
});

test("5 ∫ 2, ⌫ from the end of the line: the integral is selected (the 2 is a value) and goes whole, the 5 stays", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, INT);
  await tap(page, ["d2"]);
  await cmd(page, "moveToMathfieldEnd");
  const line = `5\\int_2^{${PH}}${PH}\\,\\mathrm{d}${PH}`;
  expect(await bksp(page)).toBe(line); // the variable is empty: rule 3
  expect(await selected(page)).toBe(line.slice(1));
  expect(await bksp(page)).toBe("5");
});

test("∫ 2, then Del at the end of the 2: the integral is selected and goes", async ({ page }) => {
  await insert(page, INT);
  await tap(page, ["d2"]);
  const line = `\\int_2^{${PH}}${PH}\\,\\mathrm{d}${PH}`;
  expect(await del(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await del(page)).toBe("");
});

test("∫ 1 ▶ 2 ▶ x ▶ x: ⌫ at the end shows □ for the variable, and the d stays; the next ⌫ selects the integral", async ({ page }) => {
  await insert(page, INT);
  await tap(page, ["d1", "right", "d2", "right", "x", "right", "x"]);
  expect(await entryValue(page)).toBe("\\int_1^2x\\,\\mathrm{d}x");
  expect(await bksp(page)).toBe(`\\int_1^2x\\,\\mathrm{d}${PH}`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe(`\\int_1^2x\\,\\mathrm{d}${PH}`); // rule 3 in the empty variable
  expect(await selected(page)).toBe(`\\int_1^2x\\,\\mathrm{d}${PH}`);
  expect(await bksp(page)).toBe("");
});

test("∫ 1 ▶ 2 ▶ x ▶ x, ⌫ at the start of the integrand selects the integral, and a 0 then replaces it", async ({ page }) => {
  await insert(page, INT);
  await tap(page, ["d1", "right", "d2", "right", "x", "right", "x"]);
  await tap(page, ["left", "left"]); // over the variable and the d, then to the start of the integrand (R27b)
  const line = "\\int_1^2x\\,\\mathrm{d}x";
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  await tap(page, ["d0"]);
  expect(await entryValue(page)).toBe("0");
});

test("∫ with only the integrand typed: ⌫ at the start of the lower bound keeps it", async ({ page }) => {
  await insert(page, INT);
  await tap(page, ["right", "right", "x", "add", "d1"]);
  expect(await entryValue(page)).toBe(`\\int_{${PH}}^{${PH}}x+1\\,\\mathrm{d}${PH}`);
  await cmd(page, "moveToMathfieldStart");
  await cmd(page, "moveToNextChar");
  expect(await bksp(page)).toBe("x+1");
});

test("∫ ▶ ▶ ∫ (an integral in the integrand), then ⌫: the inner one leaves □ there", async ({ page }) => {
  await insert(page, INT);
  await tap(page, ["right", "right"]);
  await insert(page, INT);
  expect(await bksp(page)).toBe(`\\int_{${PH}}^{${PH}}${PH}\\,\\mathrm{d}${PH}`);
  expect(await selected(page)).toBe(PH);
});

test("∫ 1 ▶ 2 ▶ x ▶ x + 3: ⌫ deletes the 3 and the + as usual, then reaches the variable", async ({ page }) => {
  await insert(page, INT);
  await tap(page, ["d1", "right", "d2", "right", "x", "right", "x", "add", "d3"]);
  expect(await bksp(page)).toBe("\\int_1^2x\\,\\mathrm{d}x+");
  expect(await bksp(page)).toBe("\\int_1^2x\\,\\mathrm{d}x");
  expect(await bksp(page)).toBe(`\\int_1^2x\\,\\mathrm{d}${PH}`);
});

// ---- the places that are no box: ◀ and ▶ skip them since R27b (F23), a tap can still put the cursor there ---------------
/** Put the cursor at offset `o`, as a tap there does. */
const at = (page: Page, o: number): Promise<void> => page.evaluate((o) => void (window.n62.entry.field!.position = o), o);

test("lim x ▶ 0 ▶ 5, the cursor between the bounds and the bracket: ⌫ (the start of the body) and Del (the end of the target) select the limit", async ({ page }) => {
  const line = "\\lim_{x\\to0}\\left(5\\right)";
  for (const press of [bksp, del]) {
    await page.evaluate(() => window.n62.entry.clear());
    await insert(page, LIM);
    await tap(page, ["x", "right", "d0", "right", "d5"]);
    await at(page, 5); // between the bounds and the bracket
    expect(await press(page)).toBe(line);
    expect(await selected(page)).toBe(line);
    expect(await press(page)).toBe("");
  }
});

test("∫ 1 ▶ 2 ▶ x ▶ x, the cursor between \\, and d: ⌫ (the start of the variable) and Del (the end of the integrand) select the integral", async ({ page }) => {
  const line = "\\int_1^2x\\,\\mathrm{d}x";
  for (const press of [bksp, del]) {
    await page.evaluate(() => window.n62.entry.clear());
    await insert(page, INT);
    await tap(page, ["d1", "right", "d2", "right", "x", "right", "x"]);
    await at(page, 7); // between \, and d
    expect(await press(page)).toBe(line);
    expect(await selected(page)).toBe(line);
    expect(await press(page)).toBe("");
  }
});

test("∫ 1 ▶ 2 ▶ x ▶ x + 3 ◀ ◀: Del right after the variable deletes the +, as after any template", async ({ page }) => {
  await insert(page, INT);
  await tap(page, ["d1", "right", "d2", "right", "x", "right", "x", "add", "d3", "left", "left"]);
  expect(await del(page)).toBe("\\int_1^2x\\,\\mathrm{d}x3");
  expect(await selected(page)).toBe("");
});
