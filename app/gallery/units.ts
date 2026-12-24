// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery's unit shots: the unit pad (R24b), the unit result (R62), Find in a slot and the user cells (R24d), Your keys (R821).
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { parse } from "yaml";
import { flick, tap } from "../test/helpers.ts";
import { ready, type Shot } from "./shot.ts";

/** R24b: the unit pad on the keys (`?pad=1`, dev only until R24c opens it from the units key), plain and with Shift or Alpha on, at both sizes. */
export function padShots(): Shot[] {
  const sizes = [
    { tag: "360", group: "Unit pad (R24b), 360 × 740", viewport: { width: 360, height: 740 } },
    { tag: "412", group: "Unit pad (R24b), 412 × 915", viewport: { width: 412, height: 915 } },
  ];
  return sizes.flatMap((z) =>
    [["", "The unit pad: the cells in the keys' faces and legends (up top left, down bottom left), the prefixes in their own colour, the user cells U1–U6 outlined", []],
      ["-shift", "Shift on: each face shows its flick-up item", ["shift"]],
      ["-alpha", "Alpha on: each face shows its flick-down item", ["alpha"]]].map(([id, title, keys]) => ({
      id: `unitpad${id as string}-${z.tag}`,
      group: z.group,
      title: title as string,
      viewport: z.viewport,
      setup: async (p: Page) => {
        await p.goto("/?pad=1&tips=off"); // R15c4: no first-start tips over the keys, as helpers.ts open()
        await p.waitForFunction(() => (window.n62?.unitPad?.model ?? null) !== null);
        await ready(p);
        await tap(p, keys as string[]);
      },
    })),
  );
}

/** R62: the unit view's result states of `docs/mockups/unit-result.html` at `b1c44ee4` on the engine, at both sizes: the typed unit kept with
 *  its row, the row entered by keys, σ, σ with ⚠, a note and a refusal. */
export function unitResultShots(): Shot[] {
  const plan = async (p: Page, steps: string): Promise<void> => {
    for (const s of steps.split(" ").filter(Boolean)) {
      if (s.startsWith("↑")) await flick(p, s.slice(1), "up");
      else if (s === "check") await p.getByTestId("unit-check").tap(); // R349: → Check
      else await tap(p, [s]);
    }
  };
  const units = async (p: Page, line: string[], steps: string, shown = true): Promise<void> => {
    await plan(p, line.join(" "));
    await flick(p, "tmpl", "up");
    await p.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
    await plan(p, steps);
    if (shown) await p.waitForFunction(() => document.querySelector('[data-testid="unit-result"], [data-testid="unit-message"]') !== null);
  };
  /** R347: the unit view opened on `line`, Calc.units answering `f` (a FormulaResult), evaluated at once (a flick up on Enter). */
  const formula = async (p: Page, line: string, f: Record<string, unknown>): Promise<void> => {
    await p.evaluate((a) => {
      (window.n62.shell.calc as unknown as { units: () => Promise<unknown> }).units = () => Promise.resolve(a.f);
      window.n62.entry.set(a.line);
    }, { line, f });
    await flick(p, "tmpl", "up");
    await p.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
    await plan(p, "↑enter");
    await p.waitForFunction(() => document.querySelector('[data-testid="unit-result"][data-kind="formula"]') !== null);
  };
  const sizes = [
    { tag: "360", group: "The unit result (R62), 360 × 740", viewport: { width: 360, height: 740 } },
    { tag: "412", group: "The unit result (R62), 412 × 915", viewport: { width: 412, height: 915 } },
  ];
  const pm = ["shift", "comma"];
  const cases: { id: string; title: string; setup: (p: Page) => Promise<void> }[] = [
    { id: "open", title: "R852: 5, the unit view open: the empty reading and → Check share the panel's last row, no height kept below the field", setup: (p) => units(p, ["d5"], "", false) },
    { id: "steps", title: "R853: 1 + 2, k g ▶ m, then ←: the first slot active, ← dim, → and → Check beside the reading", setup: async (p) => { await units(p, ["d1", "add", "d2"], "d4 d6 right d9", false); await p.getByTestId("unit-prev").tap(); await p.waitForFunction(() => window.n62.unitView?.view.activeId === "u1"); } },
    { id: "t02", title: "72 km/h with no end slot: the typed unit is kept, L·T⁻¹ on the right, the row m/s, knot … More…", setup: (p) => units(p, ["d7", "d2"], "d4 d9 div ↑d3 ↑enter") },
    { id: "t02-row", title: "The same, ▼ entered the row: the first chip is outlined, ◀ ▶ move, Enter picks", setup: async (p) => { await units(p, ["d7", "d2"], "d4 d9 div ↑d3 ↑enter"); await tap(p, ["down", "right"]); } },
    { id: "t02-tap", title: "After a tap on m/s: = 20 m/s with the end slot filled", setup: async (p) => { await units(p, ["d7", "d2"], "d4 d9 div ↑d3 ↑enter"); await p.getByTestId("unit-alt").filter({ hasText: /^m\/s$/ }).tap(); await p.waitForFunction(() => document.querySelector('[data-testid="unit-result"]')?.getAttribute("data-unit") === "m/s"); } },
    { id: "t04", title: "t04: 2π·25 mm, mm kept (≈), the coherent m first in the row", setup: (p) => units(p, ["d2", "mul", "↑d3", "mul", "d2", "d5"], "enter d1 d9 ↑enter") },
    { id: "t10", title: "t10: σ belongs to the value line, the value and σ muted under it", setup: (p) => units(p, ["d1", "d2", "dot", "d3", "d4", ...pm, "d0", "dot", "d0", "d5", "mul", "d3", "dot", "d2", ...pm, "d0", "dot", "d1"], "d9 enter d9 ↑enter") },
    { id: "t10-sheet", title: "t10, Shift + 1 (R327, R328): the uncertainty sheet over the view, its head (the result, 39.5(12) m², σ, U, relative σ) and the rows 98.3 %, 1.7 %, second order < 0.1 %", setup: async (p) => { await units(p, ["d1", "d2", "dot", "d3", "d4", ...pm, "d0", "dot", "d0", "d5", "mul", "d3", "dot", "d2", ...pm, "d0", "dot", "d1"], "d9 enter d9 ↑enter"); await tap(p, ["shift", "d1"]); await p.getByTestId("unc-head").waitFor(); } },
    { id: "t10-comma", title: "t10 with the decimal comma (R120): 39,5 ± 1,2 m² and the sub line with the comma, as Home's row", setup: async (p) => { await p.evaluate(() => window.n62.session.setDecimalMark("comma")); await units(p, ["d1", "d2", "dot", "d3", "d4", ...pm, "d0", "dot", "d0", "d5", "mul", "d3", "dot", "d2", ...pm, "d0", "dot", "d1"], "d9 enter d9 ↑enter"); } },
    { id: "over100-sheet", title: "sin(0 ± 0.2), Shift + 1 (R328): the row at 104.2 % with its bar's stripe, second order −4.2 %, the over-100 line", setup: async (p) => { await units(p, ["sin", "d0", ...pm, "d0", "dot", "d2"], "↑enter"); await tap(p, ["shift", "d1"]); await p.getByTestId("unc-rows").waitFor(); } },
    { id: "warn", title: "σ with ⚠ (G41): the ⚠ sits before σ, the why-line under it in the warn colour", setup: (p) => units(p, ["cos", "d0", ...pm, "d0", "dot", "d1"], "↑enter") },
    { id: "note", title: "A note (G40): one line under the value, which stays", setup: (p) => units(p, ["d3", "d0", "d0", "d0", "mul", "d0", "dot", "d1"], "↑x enter d9 check d9 div d3 ↑enter") },
    { id: "check-off", title: "R349: 5 kg, Enter: no end slot, = 5 kg in its own unit; the reading beside → Check in the last row (R852)", setup: (p) => units(p, ["d5"], "d4 d6 enter") },
    { id: "end-empty", title: "R349, R352: 5 kg, → Check: the end slot is on, active and empty, its reading says what it does; the button reads ✕ Check", setup: async (p) => {
      await plan(p, "d5"); await flick(p, "tmpl", "up");
      await p.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
      await plan(p, "d4 d6 check"); await p.getByTestId("unit-reading").filter({ hasText: "Check against" }).waitFor();
    } },
    { id: "constlabel", title: "R929: 2G, the unit view open: G's own unit m³/(kg·s²) muted after its chip, read-only (no slot), its width at the screen's", setup: async (p) => { await p.evaluate(() => window.n62.entry.set("2\\const{G}{G}")); await flick(p, "tmpl", "up"); await p.waitForFunction(() => /m³/.test(window.n62.unitView?.field.shadowRoot?.querySelector('[style*="--muted"]')?.textContent ?? "")); } },
    { id: "refusal", title: "A refusal: the message in the value's place, no row, no chip, the slots as typed", setup: (p) => units(p, ["d1", "add", "d1"], "d9 enter d3 ↑enter") },
    { id: "verdict", title: "R348: 10 = 5·2 in N, kg, m/s²: no → Check, G388's verdict drawn as a result: Units match: N. Both sides 10 N", setup: async (p) => { await p.evaluate(() => window.n62.entry.set("10=5\\cdot2")); await units(p, [], "sub enter d4 d6 enter d9 div d3 sq ↑enter"); } },
    // R347: G387's formula result, Calc.units answered in the page with it until R346 sends `letters` (its e2e runs the engine)
    { id: "formula", title: "R347: m·v²/2 as a formula: = m·v²/25920 with J set apart, M·L²·T⁻², the row of other units (SI, no SI with a prefix)", setup: (p) => formula(p, "m\\cdot v^{2}\\div2", { expression: "m*v^2/25920", dimension: "kg1m2s-2", dimensionText: "M·L²·T⁻²", unit: "J", shownSlot: { tokens: [{ unit: "J" }] }, exact: true, free: [], ms: 1 }) },
    { id: "formula-rad", title: "R347: sin(t) in RAD as a formula: = sin(t), its key line \"angles in rad\", and the note that t has no unit", setup: async (p) => { await p.evaluate(() => window.n62.session.setAngle("rad")); await formula(p, "\\sin(t)", { expression: "sin(t)", dimension: "", dimensionText: "1", unit: "", exact: true, free: ["t"], ms: 1 }); } },
  ];
  return sizes.flatMap((z) => cases.map((c) => ({ id: `unitresult-${c.id}-${z.tag}`, group: z.group, title: c.title, viewport: z.viewport, setup: c.setup })));
}

/** R24d: Find in a unit slot (the units menu of the empty query, a typed query with "Put on the unit pad"), a user cell being
 *  set (which cell, then which tap), and Settings › Your keys › Unit pad cells, at both sizes. */
export function unitFindShots(): Shot[] {
  const letters = new Map<string, string>();
  for (const k of (parse(readFileSync(new URL("../../spec/keyboard.yaml", import.meta.url), "utf8")) as { keys: { id: string; alpha?: { type?: string } }[] }).keys) {
    const t = k.alpha?.type;
    if (t !== undefined && /^[A-Za-z]$/.test(t) && !/^d\d$/.test(k.id) && !letters.has(t.toLowerCase())) letters.set(t.toLowerCase(), k.id);
  }
  const type = (q: string): string[] => [...q].map((c) => letters.get(c) as string);
  const inSlot = async (p: Page, keys: string[]): Promise<void> => {
    await tap(p, ["d7", "d2", "shift", "tmpl"]); // 72, then the units key
    await p.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
    await tap(p, keys);
  };
  const sizes = [
    { tag: "360", group: "Find in a slot and the user cells (R24d), 360 × 740", viewport: { width: 360, height: 740 } },
    { tag: "412", group: "Find in a slot and the user cells (R24d), 412 × 915", viewport: { width: 412, height: 915 } },
  ];
  const cases: { id: string; title: string; setup: (p: Page) => Promise<void> }[] = [
    { id: "menu", title: "Math in a unit slot: Find on units, the empty query shows the units menu by category (Prefixes first)", setup: (p) => inSlot(p, ["math"]) },
    { id: "category", title: "Find in a slot › Length: the category's units in the file's order", setup: (p) => inSlot(p, ["math", "d2"]) },
    { id: "typed", title: "Find in a slot, mpa typed: the row with its preview and 'Put on the unit pad' under the list", setup: (p) => inSlot(p, ["math", ...type("mpa")]) },
    { id: "cell", title: "A user cell being set: which cell, with its three legs as the value", setup: (p) => inSlot(p, ["math", ...type("mpa"), "right"]) },
    { id: "leg", title: "A user cell being set: U1's tap, flick up and flick down", setup: (p) => inSlot(p, ["math", ...type("mpa"), "right", "d1"]) },
    { id: "set", title: "The unit pad with MPa put on U1's flick up (the legend) and the slot unchanged", setup: (p) => inSlot(p, ["math", ...type("mpa"), "right", "d1", "d2"]) },
    { id: "empty", title: "An empty user cell opens Find (U1's tap emptied in Settings first)", setup: async (p) => {
      await tap(p, ["help", "d5"]);
      await p.locator('[data-id="unitcells"]').tap();
      await p.locator('[data-id="u1:primary"]').tap();
      await p.locator('[data-id="empty"]').tap();
      await p.evaluate(() => window.n62.shell.closeSheet());
      await inSlot(p, ["u1"]);
    } },
    { id: "settings", title: "Settings › Your keys › Unit pad cells: U1–U6 with a tap, a flick up (⇧) and a flick down (α)", setup: async (p) => {
      await tap(p, ["help", "d5"]);
      await p.locator('[data-id="unitcells"]').tap();
    } },
  ];
  return sizes.flatMap((z) =>
    cases.map((c) => ({ id: `unitfind-${c.id}-${z.tag}`, group: z.group, title: c.title, viewport: z.viewport, setup: c.setup })),
  );
}

/** R821: U1–U6 with their slots set (U1 sinh, cosh, tanh; U4 Settings; U6 a long name): the Alpha switch off, then on (the letter line,
 *  bottom left), and Settings › Your keys with the switch off (16 rows) and on (22), at both sizes. */
export function userKeyShots(): Shot[] {
  const fill = (alpha: boolean) => async (p: Page): Promise<void> => {
    await p.evaluate((on) => {
      const k = window.n62.userKeys;
      const f = (n: string): { label: string; action: { insert: string } } => ({ label: n, action: { insert: `\\${n}\\left(#0\\right)` } });
      k.set("u1", "primary", f("sinh"));
      k.set("u1", "shift", f("cosh"));
      k.set("u1", "alpha", f("tanh"));
      k.set("u4", "primary", { label: "Settings", action: { special: "settings" } });
      k.set("u6", "primary", { label: "arcsinh", action: { insert: "\\operatorname{arcsinh}\\left(#0\\right)" } });
      k.setAlphaLayer(on);
    }, alpha);
  };
  const sizes = [
    { tag: "360", viewport: { width: 360, height: 740 } },
    { tag: "412", viewport: { width: 412, height: 915 } },
  ];
  const list = (alpha: boolean) => async (p: Page): Promise<void> => {
    await fill(alpha)(p);
    await tap(p, ["help", "d5"]);
  };
  const cases = [
    { id: "off", title: "U1–U6 set, the Alpha switch off: tap and Shift, no letter line", setup: fill(false) },
    { id: "on", title: "U1–U6 set, the Alpha switch on: tanh bottom left on U1, the letter line on all six", setup: fill(true) },
    { id: "list-off", title: "Settings › Your keys, the switch off: 12 slot rows, the switch above Reset", setup: list(false) },
    { id: "list-on", title: "Settings › Your keys, the switch on: 18 slot rows", setup: list(true) },
  ];
  return sizes.flatMap((z) => cases.map((c) => ({ id: `userkeys-${c.id}-${z.tag}`, group: `Your keys and the third layer (R821), ${z.viewport.width} × ${z.viewport.height}`, title: c.title, viewport: z.viewport, setup: c.setup })));
}
