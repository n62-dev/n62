// SPDX-License-Identifier: GPL-3.0-or-later
// G603 (T6a F404, F405): a Num cell (and the trace y) is Home's line for the definition with x put in before Giac
// evaluates it, also where the definition also binds x (a derivative in x): Giac never takes an integral or a sum with x
// free and substitutes after. Expected values, each derived by hand:
//   ∫_{-1}^{x} 1/t² dt diverges for every x ≥ 0 (a non-integrable pole at t = 0), Home's refusal; at −0.5: [−1/t] = 2 − 1 = 1.
//   ∫_{1}^{x} 1/t dt at −1 crosses the pole at 0, refused; at 2 it is ln 2 = 0.693147180559945… → 0.69314718056 (12 digits).
//   Σ_{k=1}^{x} k as Home sums it: the k up to x, 1+2 = 3 at 2.5, none (0) at 0.1, 10 at 4. Σ_{k=0}^{2.5}(−1)^k = 1 − 1 + 1 = 1.
//   Π_{k=1}^{x} k as Home multiplies it: the whole k from 1 up to x, 1·2 = 2 at 2.5, as Σ takes them (G603f1, patch 0086;
//   Giac's product interpolated a bound that is not whole through Γ: Γ(3.5) = 3.32335097045).
//   Controls: (x³)′ = 3x² = 12 at 2; ∫₀ˣ sin t dt = 1 − cos 2 = 1.41614683654714… → 1.41614683655; sin 30° = 0.5;
//   0.1³ − 0.2 = −0.199.
import { beforeAll, describe, expect, it } from "vitest";
import { compileDefinition, definitionAt } from "./compile.ts";
import { EngineHost } from "../../engine/host.ts";
import { defaultHomeSettings, type HomeResult, type HomeSettings } from "../../engine/homeEval.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "../../engine/nodeGiac.ts";

describe.skipIf(!giacAvailable())("G603: a Num cell is Home's line for the definition at that x", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  /** One cell as the Function app asks it (app.svelte.ts cellAt): the compiled Giac text, and the text at x. */
  const cell = (latex: string, x: string, s: HomeSettings = defaultHomeSettings): HomeResult =>
    host.table({ fns: [compileDefinition(latex, s.angle).giac], xs: [x], cells: [[definitionAt(latex, x)]] }, s)[0]![0]!;

  it.each([
    ["\\int_{-1}^{x}\\frac{1}{t^2}\\,dt", "1"],
    ["\\int_{-1}^{x}\\frac{1}{t^2}\\,dt", "2"],
    ["\\int_{1}^{x}\\frac{1}{t}\\,dt", "-1"],
  ])("%s at %s: refused as Home refuses it (the integral does not converge)", (latex, x) => {
    const r = cell(latex, x);
    expect(r.ok).toBe(false);
    expect(r.error).toBe("integralDiverges");
    expect(r.value).toBeUndefined();
  });

  it.each([
    ["\\int_{-1}^{x}\\frac{1}{t^2}\\,dt", "-0.5", "1"],
    ["\\int_{1}^{x}\\frac{1}{t}\\,dt", "2", "0.69314718056"],
    ["\\sum_{k=1}^{x}k", "2.5", "3"],
    ["\\sum_{k=1}^{x}k", "0.1", "0"],
    ["\\sum_{k=1}^{x}k", "4", "10"],
    ["\\sum_{k=0}^{x}\\left(-1\\right)^k", "2.5", "1"],
    ["\\prod_{k=1}^{x}k", "2.5", "2"],
    // controls (pass before G603)
    ["\\frac{d}{dx}x^3", "2", "12"],
    ["\\int_0^{x}\\sin\\left(t\\right)\\,dt", "2", "1.41614683655"],
    ["x^3-2x", "0.1", "-0.199"],
  ])("%s at %s is %s", (latex, x, want) => {
    expect(cell(latex, x)).toMatchObject({ ok: true, display: want });
  });

  it("control: sin(x) in DEG at 30 is 0.5", () => {
    expect(cell("\\sin\\left(x\\right)", "30", { ...defaultHomeSettings, angle: "deg" })).toMatchObject({ ok: true, display: "0.5" });
  });

  // a bound x and a free one in the same definition: (x³)′ + Σ_{k=1}^{x} k at 2.5 = 18.75 + 3; ∫₀^{x} x dx + Σ_{k=1}^{x} k at
  // 2.5 = 3.125 + 3 = 6.125; the limit of t² as t → x at 3 is 9; x² at x = x + 1, plus Σ_{k=1}^{x} k, at 2.5 = 12.25 + 3
  it.each([
    ["\\frac{d}{dx}x^3+\\sum_{k=1}^{x}k", "2.5", "21.75", "subst(diff(x^3,x),x=(2.5))+sum(k,k,1,(2.5))"],
    ["\\int_0^x x\\,dx+\\sum_{k=1}^{x}k", "2.5", "6.125", "integrate(x,x,0,(2.5))+sum(k,k,1,(2.5))"],
    ["\\lim_{t\\to x}t^2", "3", "9", "limit(t^2,t,(3))"],
    ["\\left.x^2\\right|_{x=x+1}+\\sum_{k=1}^{x}k", "2.5", "15.25", "subst(x^2,x=(2.5)+1)+sum(k,k,1,(2.5))"],
  ])("%s at %s is %s (x put in where it is free: %s)", (latex, x, want, text) => {
    expect(definitionAt(latex, x)).toBe(text);
    expect(cell(latex, x)).toMatchObject({ ok: true, display: want });
  });

  it.each([
    ["\\sum_{k=1}^{x}k", "2.5", "sum(k,k,1,2.5)"],
    ["\\sum_{k=1}^{x}k", "0.1", "sum(k,k,1,0.1)"],
    ["\\sum_{k=0}^{x}\\left(-1\\right)^k", "2.5", "sum((-1)^k,k,0,2.5)"],
    ["\\prod_{k=1}^{x}k", "2.5", "product(k,k,1,2.5)"],
    ["\\int_{-1}^{x}\\frac{1}{t^2}\\,dt", "1", "integrate(1/t^2,t,-1,1)"],
  ])("%s at %s is Home's line %s", (latex, x, typed) => {
    const home = host.home(typed, defaultHomeSettings).result;
    const r = cell(latex, x);
    expect([r.ok, r.display, r.error]).toEqual([home.ok, home.display, home.error]);
  });
});
