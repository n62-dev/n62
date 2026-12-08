// SPDX-License-Identifier: GPL-3.0-or-later
// G810 (F66): a Num cell is the definition with the number in place of x (the Function app's definitionAt), so Giac never
// simplifies with x free first: at x = 0, x/x has no value as in Home (G168), where subst(x/x,x=0) gave 1 and
// subst((x+x)/log10(x),x=0) gave 0 (0/-inf). Values from this engine (probed, sandra chunk D family 1): (0)/(0) and
// (0)^0 are undef, a division by ln((0)) is refused; 1/x stays infinity (F198), sin(x)/x undef, x/x at 2 is 1.
import { beforeAll, describe, expect, it } from "vitest";
import { definitionAt, compileDefinition } from "../apps/function/compile.ts";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings, type HomeResult } from "./homeEval.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";

describe.skipIf(!giacAvailable())("G810: Num cells evaluate with the number in place of x", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  /** The table as the Function app asks it: each definition's Giac text, and each cell with the number in place. */
  const rows = (latex: readonly string[], xs: readonly string[]): HomeResult[][] =>
    host.table({ fns: latex.map((l) => compileDefinition(l).giac), xs: [...xs], cells: xs.map((x) => latex.map((l) => definitionAt(l, x))) }, defaultHomeSettings);
  const cell = (latex: string, x: string): HomeResult => rows([latex], [x])[0]![0]!;
  /** No number: refused, or Giac's undef (NaN in the cell). Never a value. */
  const noNumber = (r: HomeResult): boolean => !r.ok || r.kind === "undef";

  it.each([
    ["\\frac{x}{x}", "x/x"],
    ["\\frac{x}{\\ln\\left(x\\right)}", "x/ln(x)"],
    ["x^0", "x^0"],
    ["\\left(\\frac{5!}{x}\\right)^{\\tan\\left(12\\right)}", "(5!/x)^tan(12)"],
    ["\\frac{x+x}{\\log\\left(x\\right)}", "(x+x)/log10(x)"],
    ["\\frac{x}{x}-\\left(x-12\\right)", "x/x-(x-12)"],
    ["\\frac{5^5}{\\frac{x}{x}}", "5^5/(x/x)"],
    ["\\operatorname{asinh}\\left(\\frac{x}{x}\\right)", "asinh(x/x), a plain named call (G810f1)"],
  ])("%s (%s) at x = 0 has no number", (latex) => {
    const r = cell(latex, "0");
    expect(r.value).toBeUndefined();
    expect(noNumber(r)).toBe(true);
  });

  it("controls: 1/x at 0 is infinity (F198), sin(x)/x at 0 no number, x/x at 2 is 1", () => {
    expect(cell("\\frac{1}{x}", "0")).toMatchObject({ ok: true, kind: "infinity", display: "infinity" });
    expect(cell("\\ln\\left(x\\right)", "0")).toMatchObject({ ok: true, kind: "infinity", display: "-infinity" });
    expect(noNumber(cell("\\frac{\\sin\\left(x\\right)}{x}", "0"))).toBe(true);
    expect(cell("\\frac{x}{x}", "2")).toMatchObject({ ok: true, display: "1" });
  });

  // G810f1: a template that binds x keeps the subst road (definitionAt gives ""): with the number in its variable slot
  // diff((2)^3,(2)) is no derivative. Values: d/dx x³ = 3x² is 12 at 2; ∫₀ˣ t dt = x²/2 and ∫ x dx = x²/2 are 2 at 2;
  // x² at x = 3 is 9 whatever x0; lim_{x→0} sin(x)/x = 1, plus x = 3 at 2; Giac's diff(x²) (in x by default) = 2x is 4 at 2.
  it.each([
    ["\\frac{d}{dx}\\left(x^3\\right)", "2", "12"],
    ["\\int_0^x t\\,\\mathrm{d}t", "2", "2"],
    ["\\int x\\,\\mathrm{d}x", "2", "2"],
    ["\\left.x^2\\right|_{x=3}", "1", "9"],
    ["\\lim_{x\\to 0}\\frac{\\sin\\left(x\\right)}{x}+x", "2", "3"],
    ["\\operatorname{diff}\\left(x^2\\right)", "2", "4"],
  ])("a bound x: %s at %s is %s", (latex, x, want) => {
    expect(cell(latex, x)).toMatchObject({ ok: true, display: want });
  });

  it("the x of a trace after Root is the engine's E text: 1.25E-5 is the number, never 1.25·E−5 (E stored)", () => {
    expect(definitionAt("x", "1.25E-5")).toBe("(0.0000125)");
    host.home("E:=2", defaultHomeSettings);
    try {
      // x·10⁵ at 1.25E-5 is 1.25; read as 1.25·E−5 with E = 2 it was (2.5−5)·10⁵ = -250000
      expect(cell("x\\times 10^{5}", "1.25E-5")).toMatchObject({ ok: true, display: "1.25" });
    } finally {
      host.eval("purge(E)");
    }
  });

  it("a 20-row default table of sin(x) (start 0, step 0.1) has the values of the subst road", () => {
    const xs = Array.from({ length: 20 }, (_, i) => (i === 0 ? "0" : (i / 10).toString()));
    const latex = "\\sin\\left(x\\right)";
    const now = rows([latex], xs).map((r) => r[0]!.display);
    const before = host.table({ fns: [compileDefinition(latex).giac], xs }, defaultHomeSettings).map((r) => r[0]!.display);
    expect(now).toEqual(before);
    expect(now[0]).toBe("0");
    expect(now[10]).toBe(before[10]); // sin(1), 12 digits
  });
});
