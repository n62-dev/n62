// SPDX-License-Identifier: GPL-3.0-or-later
// R942: ∥ (Shift + `( )`, R585) after a value builds par(a, □), and par has EQ's shape for ⌫ and Del: two boxes split by the
// first comma (`;` with the decimal comma), the comma a mark of the template, the first box the key's argument (as a
// fraction's numerator). Before R942 the comma was a plain atom: ⌫ at the start of the second box glued the values
// (`par(520)`, Enter gave 520, not par(5, 20) = 4), ⌫ ⌫ ⌫ ⌫ lost the 5, ⌫ at the start of the body left `5,20`, Del from the line
// start left `par(,□)`. By real keys. Every press checks the line, the cursor (MathLive's offset) and the selection.
// Expected values derived from the rule (decisions.md "⌫ and Del keep a template whole", points 1-5, today's
// deleteAtBoxes; R944 makes the step of point 3 a selection) and par(a, b) = 1/(1/a + 1/b): par(5, 20) = 100/25 = 4.
import { expect, test, type Page } from "@playwright/test";
import { lastResult, open, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 915 } });

const PH = "\\placeholder{}";
/** par() as MathLive writes it; the name may come wrapped in \mathrm (parpercent.spec.ts), so lines are read bare. */
const par = (a: string, b: string, sep = ","): string => `\\operatorname{par}\\left(${a}${sep}${b}\\right)`;
const PAR_KEY = ["shift", "paren"];
const BKSP = ["bksp"];
const DEL = ["shift", "bksp"];

interface State { line: string; pos: number; sel: string }
async function state(page: Page): Promise<State> {
  return page.evaluate(() => {
    const mf = window.n62.entry.field!;
    return {
      line: mf.value.replaceAll("\\operatorname{\\mathrm{par}}", "\\operatorname{par}"),
      pos: mf.position,
      sel: mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex").replaceAll("\\operatorname{\\mathrm{par}}", "\\operatorname{par}"),
    };
  });
}
const cmd = (page: Page, name: string): Promise<void> => page.evaluate((n) => window.n62.entry.run({ kind: "cmd", name: n }), name);

/** The entry's engine: the fake echoes the input (the line tests); the real one answers Enter. */
async function start(page: Page, real = false): Promise<void> {
  await open(page, real ? "" : "engine=fake");
  if (real) await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
async function answer(page: Page, text: string, mark = true): Promise<void> {
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", text, { timeout: 15_000 });
  if (mark) await expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", "=");
}

test("5 ∥ ⌫: par(5,□) goes in one press and the 5 stays, the cursor after it", async ({ page }) => {
  await start(page);
  await tap(page, ["d5", ...PAR_KEY]);
  expect(await state(page)).toEqual({ line: par("5", PH), pos: 9, sel: PH });
  await tap(page, BKSP);
  expect(await state(page)).toEqual({ line: "5", pos: 1, sel: "" });
  await tap(page, BKSP);
  expect(await state(page)).toEqual({ line: "", pos: 0, sel: "" });
  for (let i = 0; i < 2; i++) { // C1, 5 ∥ ⌫⌫⌫⌫: further presses leave the line empty
    await tap(page, BKSP);
    expect(await state(page)).toEqual({ line: "", pos: 0, sel: "" });
  }
});

test("5 ∥ 2 0 ◀◀ ⌫: par(5,20) stays, the cursor at the end of the 5, never par(520); Enter still gives 4", async ({ page }) => {
  await start(page, true);
  await tap(page, ["d5", ...PAR_KEY, "d2", "d0"]);
  expect(await state(page)).toEqual({ line: par("5", "20"), pos: 10, sel: "" });
  await tap(page, ["left"]);
  await tap(page, ["left"]);
  expect(await state(page)).toEqual({ line: par("5", "20"), pos: 8, sel: "" });
  await tap(page, BKSP);
  expect(await state(page)).toEqual({ line: par("5", "20"), pos: 7, sel: "" });
  await answer(page, "4");
});

test("⌫ at the start of the body, 20 in the second box: the next ⌫ selects par(5,20), then the line empties", async ({ page }) => {
  await start(page);
  await tap(page, ["d5", ...PAR_KEY, "d2", "d0", "left", "left", ...BKSP, "left"]);
  expect(await state(page)).toEqual({ line: par("5", "20"), pos: 6, sel: "" });
  await tap(page, BKSP);
  expect(await state(page)).toEqual({ line: par("5", "20"), pos: 11, sel: par("5", "20") });
  await tap(page, BKSP);
  expect(await state(page)).toEqual({ line: "", pos: 0, sel: "" });
});

test("5 ∥, then Del from the line start: no par(,□) at any press, the line empties", async ({ page }) => {
  await start(page);
  await tap(page, ["d5", ...PAR_KEY]);
  await cmd(page, "moveToMathfieldStart");
  expect(await state(page)).toEqual({ line: par("5", PH), pos: 0, sel: "" });
  // Del's steps (point 5 and the mirror of ⌫): into the body; the 5 goes and the first box shows □; on to the second □;
  // the template holds nothing and goes in one press; further presses leave the empty line.
  const empty = { line: par(PH, PH), sel: PH };
  const steps: State[] = [
    { line: par("5", PH), pos: 6, sel: "" },
    { line: empty.line, pos: 7, sel: PH },
    { line: empty.line, pos: 9, sel: PH },
    { line: "", pos: 0, sel: "" },
    { line: "", pos: 0, sel: "" },
  ];
  for (const want of steps) {
    await tap(page, DEL);
    expect(await state(page)).toEqual(want);
  }
});

test("◀ ▶ stop at par's separator as at EQ's: the end of the 5, then the start of the 20", async ({ page }) => {
  await start(page);
  await tap(page, ["d5", ...PAR_KEY, "d2", "d0", "left", "left", "left"]);
  expect((await state(page)).pos).toBe(7); // the end of the 5, before the comma
  await tap(page, ["right"]);
  expect((await state(page)).pos).toBe(8); // the start of the second box
  await tap(page, ["right"]);
  expect((await state(page)).pos).toBe(9);
  await tap(page, ["left", "left"]);
  expect((await state(page)).pos).toBe(7);
});

test("5 ∥ 2 0: Enter gives 4 (par(5,20), derived 100/25)", async ({ page }) => {
  await start(page, true);
  await tap(page, ["d5", ...PAR_KEY, "d2", "d0"]);
  await answer(page, "4");
});

test("the same in the CAS view: 5 ∥ 20 gives 4, and after ◀◀ ⌫ still 4", async ({ page }) => {
  await start(page, true);
  await tap(page, ["@cas", "d5", ...PAR_KEY, "d2", "d0"]);
  await answer(page, "4", false); // (the CAS view draws no mark)
  await tap(page, ["d5", ...PAR_KEY, "d2", "d0", "left", "left", ...BKSP]);
  expect((await state(page)).line).toBe(par("5", "20"));
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(2, { timeout: 15_000 });
  await expect(lastResult(page)).toHaveAttribute("data-text", "4");
});

test("with the decimal comma, par(5;20): ⌫ at the start of the second box keeps both values, Enter gives 4", async ({ page }) => {
  await start(page, true);
  await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
  await page.evaluate(() => window.n62.entry.focus());
  await tap(page, ["d5", ...PAR_KEY, "d2", "d0"]);
  expect(await state(page)).toEqual({ line: par("5", "20", ";"), pos: 10, sel: "" });
  await tap(page, ["left", "left", ...BKSP]);
  expect(await state(page)).toEqual({ line: par("5", "20", ";"), pos: 7, sel: "" });
  await tap(page, ["right", "right", "right", "right"]);
  await answer(page, "4");
});
