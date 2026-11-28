// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's bksp hunt probe (throwaway, 2026-11-28): every key that builds a template or wraps a selection, then ⌫ (and
// Del) to the empty line, by real key taps. Logs line + caret after every press to $HUNT_OUT (one JSON line per step).
// R941: with the unit view open the line read is the view's own field (units/open.ts, `window.n62.unitView.field`), so the
// E4 to E6 rows show the presses they make there (before, `window.n62.entry.field` stayed empty and the rows showed none).
// A row: name, key, v (the line), pos, sel (the selection as LaTeX), before (the 14 characters before the caret), dead.
// Run: cp tools/probes/bksp-hunt.spec.ts app/test/ && cd app && HUNT_OUT=/tmp/hunt.jsonl PW_PORT=<free port> npx playwright test
// test/bksp-hunt.spec.ts --project=chromium-phone --no-deps --reporter=line [-g 'E4'] (then remove the copy).
import { appendFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";
import { open, tap } from "../../app/test/helpers.ts";

const OUT = process.env["HUNT_OUT"] ?? "/tmp/hunt.jsonl";
const ENGINE = process.env["HUNT_ENGINE"] === "real" ? "" : "engine=fake";

interface St { v: string; pos: number; sel: string; before: string }
const state = (page: Page): Promise<St> =>
  page.evaluate(() => {
    const mf = window.n62.unitView?.field ?? window.n62.entry.field;
    if (!mf) return { v: "<nofield>", pos: -1, sel: "", before: "" };
    const pos = mf.position;
    const sel = mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
    const before = mf.getValue(0, pos, "latex");
    return { v: window.n62.unitView ? mf.value : window.n62.entry.value, pos, sel, before: before.slice(-14) };
  });

async function step(page: Page, name: string, label: string, keys: string[]): Promise<St> {
  const prev = await state(page);
  if (keys[0] === "@run") await page.evaluate((l) => window.n62.entry.run({ kind: "insert", latex: l }), keys[1] as string);
  else await tap(page, keys);
  const s = await state(page);
  const dead = (label === "⌫" || label === "Del") && s.v === prev.v;
  appendFileSync(OUT, JSON.stringify({ name, key: label, ...s, dead: dead ? (s.pos !== prev.pos || s.sel !== prev.sel ? "DEAD-MOVE" : "DEAD") : "" }) + "\n");
  return s;
}

async function selectUntil(page: Page, name: string, want: string): Promise<void> {
  for (let i = 0; i < 6; i++) {
    const s = await state(page);
    if (s.sel === want) return;
    await step(page, name, "Sel", ["select"]);
  }
}

/** keys to build, then ⌫ (or Del from line start) until empty, at most 14 presses. */
async function run(page: Page, name: string, build: (string | string[])[], opts: { del?: boolean; selWant?: string; after?: string[] } = {}): Promise<void> {
  for (const k of build) {
    if (Array.isArray(k)) await step(page, name, k.join(" "), k);
    else if (k.startsWith("SEL:")) await selectUntil(page, name, k.slice(4));
    else await step(page, name, k, [k]);
  }
  if (opts.after) for (const k of opts.after) await step(page, name, k, [k]);
  if (opts.del) {
    for (let i = 0; i < 20; i++) {
      const s = await state(page);
      if (s.pos === 0 && s.sel === "") break;
      await step(page, name, "◀", ["left"]);
    }
  }
  for (let i = 0; i < 14; i++) {
    const s = await state(page);
    if (s.v === "") break;
    if (opts.del) await step(page, name, "Del", ["shift", "bksp"]);
    else await step(page, name, "⌫", ["bksp"]);
  }
}

const SS = ["select", "select"];
const FRAC34 = ["d3", "div", "d4"];
const cases: [string, (string | string[])[], { del?: boolean; selWant?: string; after?: string[]; cas?: boolean }?][] = [
  // A: power keys on a bracket base
  ["A1 3÷4 SelSel x⁻¹", [...FRAC34, "SEL:\\frac34", ["shift", "div"]]],
  ["A2 3÷4 ▶ x²", [...FRAC34, "right", "sq"]],
  ["A3 3÷4 ▶ xʸ", [...FRAC34, "right", "pow"]],
  ["A4 3÷4 ▶ xʸ 5", [...FRAC34, "right", "pow", "d5"]],
  ["A5 (1+2 ▶ xʸ", ["paren", "d1", "add", "d2", "right", "pow"]],
  ["A6 1+2 Sel… x²", ["d1", "add", "d2", "SEL:1+2", "sq"]],
  ["A7 √2 ▶ x²", [["shift", "sq"], "d2", "right", "sq"]],
  ["A8 1.5ᴇ3 x²", ["d1", "dot", "d5", "emark", "d3", "sq"]],
  ["A9 2 x² x²", ["d2", "sq", "sq"]],
  ["A10 sin 2 ▶ x²", ["sin", "d2", "right", "sq"]],
  ["A11 |3| ▶ xʸ", [["shift", "neg"], "d3", "right", "pow"]],
  ["A12 2 x⁻¹", ["d2", ["shift", "div"]]],
  ["A13 3÷4 SelSel x⁻¹ Del", [...FRAC34, "SEL:\\frac34", ["shift", "div"]], { del: true }],
  ["A14 2 x² Del", ["d2", "sq"], { del: true }],
  ["A15 3÷4 SelSel x⁻¹ then 7", [...FRAC34, "SEL:\\frac34", ["shift", "div"], "bksp", "bksp", "bksp", "bksp", "d7"]],
  // B: wraps with a compound selection
  ["B1 SelSel √", [...FRAC34, "SEL:\\frac34", ["shift", "sq"]]],
  ["B2 SelSel ( )", [...FRAC34, "SEL:\\frac34", "paren"]],
  ["B3 SelSel sin", [...FRAC34, "SEL:\\frac34", "sin"]],
  ["B4 SelSel ÷", [...FRAC34, "SEL:\\frac34", "div"]],
  ["B5 SelSel |x|", [...FRAC34, "SEL:\\frac34", ["shift", "neg"]]],
  ["B6 SelSel eˣ", [...FRAC34, "SEL:\\frac34", ["shift", "ln"]]],
  ["B7 SelSel 10ˣ", [...FRAC34, "SEL:\\frac34", ["shift", "log"]]],
  ["B8 SelSel ⁿ√", [...FRAC34, "SEL:\\frac34", ["shift", "pow"]]],
  ["B9 SelSel { }", [...FRAC34, "SEL:\\frac34", ["shift", "d8"]]],
  ["B10 SelSel matrix", [...FRAC34, "SEL:\\frac34", ["shift", "d5"]]],
  ["B11 SelSel ∥", [...FRAC34, "SEL:\\frac34", ["shift", "paren"]]],
  ["B12 SelSel ≈", [...FRAC34, "SEL:\\frac34", ["shift", "enter"]]],
  ["B13 SelSel xʸ", [...FRAC34, "SEL:\\frac34", "pow"]],
  ["B14 SelSel x²", [...FRAC34, "SEL:\\frac34", "sq"]],
  ["B15 1+2 Sel… √", ["d1", "add", "d2", "SEL:1+2", ["shift", "sq"]]],
  ["B16 1+2 Sel… ÷", ["d1", "add", "d2", "SEL:1+2", "div"]],
  ["B17 2 Sel x²", ["d2", "SEL:2", "sq"]],
  ["B18 SelSel log_b", [...FRAC34, "SEL:\\frac34", ["@run", "\\log_{#?}\\left(#0\\right)"]]],
  ["B19 SelSel ∫", [...FRAC34, "SEL:\\frac34", ["@run", "\\int_{#?}^{#?}#0\\,\\mathrm{d}#?"]]],
  ["B20 SelSel Σ", [...FRAC34, "SEL:\\frac34", ["@run", "\\sum_{#?=#?}^{#?}\\left(#0\\right)"]]],
  ["B21 SelSel d/dx", [...FRAC34, "SEL:\\frac34", ["@run", "\\frac{\\partial#0}{\\partial#?}"]]],
  ["B22 SelSel lim", [...FRAC34, "SEL:\\frac34", ["@run", "\\lim_{#?\\to#?}\\left(#0\\right)"]]],
  ["B23 SelSel eval-at", [...FRAC34, "SEL:\\frac34", ["@run", "\\left.#0\\right|_{#?=#?}"]]],
  ["B24 2 mixed", ["d2", ["@run", "#@\\tfrac{#?}{#?}"]]],
  ["B25 5 DMS", ["d5", ["@run", "#@\\degree#?\\prime#?\\doubleprime"]]],
  // C: ∥, ±, Store ▶
  ["C1 5 ∥", ["d5", ["shift", "paren"]]],
  ["C2 5 ∥ 20", ["d5", ["shift", "paren"], "d2", "d0"]],
  ["C3 5 ∥ 20 ◀◀ ⌫", ["d5", ["shift", "paren"], "d2", "d0", "left", "left"]],
  ["C4 5 ∥ Del", ["d5", ["shift", "paren"]], { del: true }],
  ["C5 ∥ empty line", [["shift", "paren"]]],
  ["C6 2 ± 0.1", ["d2", ["shift", "comma"], "d0", "dot", "d1"]],
  ["C7 5 Store", ["d5", ["shift", "emark"]]],
  ["C8 3÷4 ▶ ∥", [...FRAC34, "right", ["shift", "paren"]]],
  ["C9 (1+2 ▶ ∥ 3", ["paren", "d1", "add", "d2", "right", ["shift", "paren"], "d3"]],
  // D: nested
  ["D1 3÷(1+2 ▶ x⁻¹ (in denom)", ["d3", "div", "paren", "d1", "add", "d2", "right", ["shift", "div"]]],
  ["D2 √(3÷4 ▶ ▶ x²", [["shift", "sq"], ...FRAC34, "right", "right", "sq"]],
  ["D3 ( ( ) ) xʸ", ["paren", "paren", "right", "right", "pow"]],
  ["D4 matrix x² ", [["shift", "d5"], "d2", "right", "sq"]],
  ["D5 10ˣ after 5", ["d5", ["shift", "log"]]],
  // CAS
  ["K1 CAS 3÷4 SelSel x⁻¹", ["@cas", ...FRAC34, "SEL:\\frac34", ["shift", "div"]]],
  ["K2 CAS 3÷4 ▶ x²", ["@cas", ...FRAC34, "right", "sq"]],
  ["K3 CAS 5 ∥ 20 ◀◀ ⌫", ["@cas", "d5", ["shift", "paren"], "d2", "d0", "left", "left"]],
  // run 2
  ["E1 3÷4 ▶ xʸ 23 ◀◀ ⌫ 7", [...FRAC34, "right", "pow", "d2", "d3", "left", "left", "bksp", "d7"]],
  ["E3 2 x⁻¹ x⁻¹", ["d2", ["shift", "div"], ["shift", "div"]]],
  ["E4 units 3÷4 ▶ x²", [["shift", "tmpl"], ...FRAC34, "right", "sq"]],
  ["E5 units 2 ± 1", [["shift", "tmpl"], "d2", ["shift", "comma"], "d1"]],
  ["E6 units SelSel x⁻¹", [["shift", "tmpl"], ...FRAC34, "SEL:\\frac34", ["shift", "div"]]],
  ["E9 ( ) x⁻¹", ["paren", ["shift", "div"]]],
  ["E10 x xʸ 23 ◀◀ ⌫ 7", ["x", "pow", "d2", "d3", "left", "left", "bksp", "d7"]],
  ["E11 5 ∥ 2 0 ◀◀◀ ⌫ (body start)", ["d5", ["shift", "paren"], "d2", "d0", "left", "left", "left", "left"]],
];
const enterCases: [string, string[]][] = [
  ["X1 3÷4 ▶ xʸ 2 ◀ ⌫ 7 Enter", [...FRAC34, "right", "pow", "d2", "left", "bksp", "d7", "enter"]],
  ["X2 5 ∥ 20 ◀◀ ⌫ Enter", ["d5", "shift", "paren", "d2", "d0", "left", "left", "bksp", "enter"]],
  ["X3 2 x⁻¹ x⁻¹ Enter", ["d2", "shift", "div", "shift", "div", "enter"]],
  ["X4 3÷4 SelSel x⁻¹ Enter", [...FRAC34, "select", "select", "shift", "div", "enter"]],
];
for (const [name, keys] of enterCases) {
  test(name, async ({ page }) => {
    await open(page, ENGINE);
    for (const k of keys.slice(0, -1)) await tap(page, [k]);
    const before = await state(page);
    await tap(page, ["enter"]);
    await page.waitForTimeout(2500);
    const res = await page.locator('[data-testid="result"]').last().innerText().catch(() => "<none>");
    appendFileSync(OUT, JSON.stringify({ name, key: "Enter", ...before, dead: "RESULT=" + res.replace(/\s+/g, " ") }) + "\n");
  });
}

for (const [name, build, opts] of cases) {
  test(name, async ({ page }) => {
    await open(page, ENGINE);
    await run(page, name, build, opts ?? {});
  });
}
