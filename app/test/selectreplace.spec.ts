// SPDX-License-Identifier: GPL-3.0-or-later
// R1019 (F541, F550, F551): the first Select from a caret in an empty box takes that box (its □, or `□=□` under Σ), never the whole
// template; a second Select takes the template, and a digit replaces only what is selected. Pressed through the keypad with the
// sweep's runner (entrysweep/runner.ts), in Home and CAS, textbook and line entry.
import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers.ts";
import { pressOf } from "./entrysweep/gen.ts";
import { FIELD_SRC, pressOn, reset } from "./entrysweep/runner.ts";

test.use({ viewport: { width: 412, height: 915 }, permissions: ["clipboard-read", "clipboard-write"] });

const PH = "\\placeholder{}";

/** The line and its selection's LaTeX after each of the presses, on a fresh line. */
async function lines(page: Page, view: "home" | "cas", entry: "textbook" | "line", presses: string): Promise<[string, string][]> {
  await reset(page, { view, entry, clip: "7" });
  const out: [string, string][] = [];
  for (const p of presses.split(" ")) {
    await pressOn(page, pressOf(p));
    out.push(await page.evaluate((src) => {
      const mf = (0, eval)(src) as { value: string; selectionIsCollapsed: boolean; selection: unknown; getValue: (s: unknown, f: string) => string };
      return [mf.value, mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex")] as [string, string];
    }, FIELD_SRC));
  }
  return out;
}

const SUM = `\\sum_{${PH}=${PH}}^{${PH}}\\left(${PH}\\right)`;
// (Select stops on evaluate-at's bar; a key then takes the whole template, R973)
const EVAL = `\\left.${PH}\\right|`;

/** The presses, the selection after the first Select, and the line after the digit that follows it; `textbook`: that entry only. */
const CASES: { name: string; presses: string; box: string; line: string; textbook?: true }[] = [
  { name: "Σ's lower limit", presses: "tmpl:sum select d2", box: `${PH}=${PH}`, line: `\\sum_2^{${PH}}\\left(${PH}\\right)` },
  { name: "evaluate-at's body", presses: "tmpl:evalat select d3", box: PH, line: `\\left.3\\right|_{${PH}=${PH}}` },
  { name: "sin's argument", presses: "sin select d3", box: PH, line: "\\sin\\left(3\\right)" },
  // (line entry's x² on an empty line is `^2`: no base box to select)
  { name: "x²'s empty base", presses: "sq select d3", box: PH, line: "3^2", textbook: true },
  { name: "sin before a fraction", presses: "d1 div d2 left left left sin select d3", box: PH, line: "1\\sin\\left(3\\right)" },
];

test.beforeEach(async ({ page }) => {
  await open(page);
});

for (const view of ["home", "cas"] as const)
  for (const entry of ["textbook", "line"] as const)
    for (const c of CASES.filter((c) => entry === "textbook" || !c.textbook)) {
      test(`R1019 ${view} ${entry}, ${c.name}: Select takes the box, the digit replaces only it`, async ({ page }) => {
        const got = await lines(page, view, entry, c.presses);
        const [, selected] = got.at(-2) as [string, string];
        expect(selected).toBe(c.box);
        const [line] = got.at(-1) as [string, string];
        if (c.name === "sin before a fraction") {
          expect(line).toContain("\\sin\\left(3\\right)"); // (the 3 goes into sin, never glued to the 1)
          expect(line).not.toContain("31");
        } else expect(line).toBe(c.line);
      });
    }

// (the box's opening mark is the template's: all of the box selected, a digit replaces what follows the mark)
for (const view of ["home", "cas"] as const)
  for (const entry of ["textbook", "line"] as const)
    test(`R1019 ${view} ${entry}: a digit on ∂'s whole numerator keeps the ∂`, async ({ page }) => {
      const got = await lines(page, view, entry, "tmpl:deriv select select d3");
      expect((got.at(-1) as [string, string])[0]).toBe(`\\frac{\\partial3}{\\partial${PH}}`);
    });

test("R1019 piecewise: a digit on a whole condition cell keeps its if", async ({ page }) => {
  // (▶ goes from the first value's □ to its condition's □)
  const got = await lines(page, "home", "textbook", "tmpl:cases right select select d3");
  const [before] = got.at(-2) as [string, string];
  const [line] = got.at(-1) as [string, string];
  expect((got.at(-2) as [string, string])[1]).toContain("\\text{if");
  expect(line).toContain("\\text{if");
  expect(line).toBe(before.replace(new RegExp(`(\\\\text\\{if[ ~]*\\})\\\\placeholder\\{\\}`), "$13"));
});

test("R1019 Σ, evaluate-at and sin: a second Select takes the whole template", async ({ page }) => {
  for (const [key, whole] of [["tmpl:sum", SUM], ["tmpl:evalat", EVAL], ["sin", `\\sin\\left(${PH}\\right)`]] as const) {
    const got = await lines(page, "home", "textbook", `${key} select select`);
    expect((got.at(-1) as [string, string])[1]).toBe(whole);
  }
});
