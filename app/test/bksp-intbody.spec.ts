// SPDX-License-Identifier: GPL-3.0-or-later
// R1055 (sandra's student-style input test, 2026-12-18): ⌫ and Del at the exponent of an integral's body. `∫₀¹x²dx`, the caret between
// the x and its ², ⌫: the x went and the ² stayed on the ∫'s upper bound (`\int_0^1^2\,\mathrm{d}x`), because the bound's atom
// before the body counted as the exponent's new base. In a sum, a root, a fraction or sin the same press gives `□²`, the □
// selected (decisions.md "⌫ and Del follow one model", R958: "□ only where no base would be left"); the ∫ now does the same.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";
import { pressOf } from "./entrysweep/gen.ts";
import { pressOn, reset } from "./entrysweep/runner.ts";

test.use({ viewport: { width: 412, height: 915 } });

const PH = "\\placeholder{}";
const selected = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
  });

async function keys(page: Page, view: "home" | "cas", presses: string): Promise<string> {
  await reset(page, { view, entry: "textbook", clip: "" });
  for (const name of presses.split(" ")) await pressOn(page, pressOf(name));
  return entryValue(page);
}

// ∫₀¹ x ² dx: the template's keys, then the body (the ∫'s bounds 0 and 1). ◀ steps over x²'s own exponent (R1068), so it
// takes two presses fewer than xʸ 3's to get between the x and its power.
const INT = "tmpl:integral d0 right d1 right";
const CASES: [string, string][] = [
  ["x² with ◀ ×2 and ⌫ (the caret between x and ²)", `${INT} x sq right x left left bksp`],
  ["xʸ 3 with ◀ ×4 and ⌫", `${INT} x pow d3 right right x left left left left bksp`],
  ["x² with ◀ ×3 and Del (the body's start)", `${INT} x sq right x left left left shift+bksp`],
];

for (const view of ["home", "cas"] as const)
  for (const [name, presses] of CASES) {
    test(`R1055 ${view}: ∫₀¹ ${name} leaves □ on the exponent, never the bound`, async ({ page }) => {
      await open(page, "");
      const line = await keys(page, view, presses);
      expect(line).toMatch(new RegExp(`^\\\\int_0\\^1${PH.replace(/[{}\\]/g, "\\$&")}\\^(?:2|\\{?\\d\\}?)`));
      expect(line).not.toContain("^1^");
      expect(await selected(page)).toBe(PH);
    });
  }

for (const view of ["home", "cas"] as const)
  test(`R1055 ${view}: after the ⌫, a typed x gives ∫₀¹x²dx back and Enter shows 1/3`, async ({ page }) => {
    await open(page, "");
    await keys(page, view, `${INT} x sq right x left left bksp`);
    expect(await selected(page)).toBe(PH); // the □ is the new base: a typed x replaces it
    await tap(page, ["x"]);
    expect(await entryValue(page)).toBe("\\int_0^1x^2\\,\\mathrm{d}x");
    await tap(page, ["enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", view === "home" ? "0.333333333333" : "1/3");
  });

// controls: the same press in other bodies gives □² (pass before and after)
const CONTROLS: [string, string][] = [
  ["Σ", "tmpl:sum x right d1 right d3 right"],
  ["√", "shift+sq"],
  ["fraction", "div"],
  ["sin", "sin"],
];
for (const view of ["home", "cas"] as const)
  for (const [name, open_] of CONTROLS)
    test(`R1055 ${view}: control, x² in ${name}'s body, the same ⌫: □²`, async ({ page }) => {
      await open(page, "");
      await keys(page, view, `${open_} x sq`);
      const line = await entryValue(page);
      expect(line).toContain("x^2");
      if (name === "Σ") expect(line).toMatch(/\\sum_\{x=1\}\^\{?3\}?\\left\(x\^2\\right\)$/); // the x² is typed in the body, not the index
      // the caret between x and ²: the offset right after the x (the exponent box starts one atom later)
      const at = await page.evaluate(() => {
        const mf = window.n62.entry.field;
        if (!mf) return -1;
        for (let i = 1; i <= mf.lastOffset; i++) if (mf.getElementInfo(i)?.latex?.startsWith("^")) return i - 3;
        return -1;
      });
      expect(at).toBeGreaterThan(0);
      await page.evaluate((o) => {
        const mf = window.n62.entry.field;
        if (mf) mf.position = o;
      }, at);
      await tap(page, ["bksp"]);
      expect(await entryValue(page)).toContain(`${PH}^2`);
      expect(await selected(page)).toBe(PH);
    });
