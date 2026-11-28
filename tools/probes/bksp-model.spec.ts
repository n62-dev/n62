// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's ⌫ model probe (throwaway, 2026-11-28): (1) today's ⌫/Del on the cases the hunt did not cover, by real key
// taps; (2) MathLive's own deleteBackward (executeCommand, which skips delete.ts) on the same shapes, for comparison.
// One JSON line per step to $MODEL_OUT. Run: cp tools/probes/bksp-model.spec.ts app/test/ && cd app && MODEL_OUT=/tmp/model.jsonl
// PW_PORT=<free port> npx playwright test test/bksp-model.spec.ts --project=chromium-phone --no-deps --reporter=line (then remove the copy).
import { appendFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";
import { open, tap } from "../../app/test/helpers.ts";

const OUT = process.env["MODEL_OUT"] ?? "/tmp/model.jsonl";
interface St { v: string; pos: number; sel: string }
const state = (page: Page): Promise<St> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) return { v: "<nofield>", pos: -1, sel: "" };
    return { v: window.n62.entry.value, pos: mf.position, sel: mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex") };
  });

async function step(page: Page, name: string, k: string | string[]): Promise<void> {
  const prev = await state(page);
  const label = Array.isArray(k) ? k.join(" ") : k;
  if (Array.isArray(k) && k[0] === "@pos") await page.evaluate((p) => { const mf = window.n62.entry.field; if (mf) mf.position = p; }, Number(k[1]));
  else if (Array.isArray(k) && k[0] === "@line") await page.evaluate(() => window.n62.session.setEntry("line"));
  else await tap(page, Array.isArray(k) ? k : [k]);
  const s = await state(page);
  const del = label === "bksp" || label === "shift bksp";
  const dead = del && s.v === prev.v ? (s.pos !== prev.pos || s.sel !== prev.sel ? "DEAD-MOVE" : "DEAD") : "";
  appendFileSync(OUT, JSON.stringify({ name, key: del ? (label === "bksp" ? "⌫" : "Del") : label, ...s, dead }) + "\n");
}

const DEL = ["shift", "bksp"];
const cases: [string, (string | string[])[], number, boolean?][] = [
  // [name, build keys, presses, Del?]
  ["M1 2 x² ⌫", ["d2", "sq"], 3],
  ["M2 x xʸ 2 ⌫ (inside)", ["x", "pow", "d2"], 3],
  ["M3 x xʸ 2 3 ⌫ (inside)", ["x", "pow", "d2", "d3"], 4],
  ["M4 x xʸ 2 3 ▶ ⌫", ["x", "pow", "d2", "d3", "right"], 5],
  ["M5 2 + x² ⌫", ["d2", "add", "sq"], 3],
  ["M6 (5)² body start ⌫", ["paren", "d5", "right", "sq", ["@pos", "1"]], 3],
  ["M7 sin(2)² body start ⌫", ["sin", "d2", "right", "sq", ["@pos", "2"]], 3],
  ["M8 3÷4 ⌫ (inside)", ["d3", "div", "d4"], 3],
  ["M9 3÷4 ▶ ⌫", ["d3", "div", "d4", "right"], 4],
  ["M10 5 ∥ 2 ⌫ (inside)", ["d5", ["shift", "paren"], "d2"], 4],
  ["M11 ⁿ√ 3 ▶ 8 ⌫", [["shift", "pow"], "d3", "right", "d8"], 5],
  ["M12 sin 2 3 ▶ ⌫", ["sin", "d2", "d3", "right"], 5],
  ["M13 ( 2 3 ▶ ⌫", ["paren", "d2", "d3", "right"], 5],
  ["M14 |x| 2 ▶ ⌫", [["shift", "neg"], "d2", "right"], 4],
  ["M15 one-line 2 x² ⌫", [["@line"], "d2", "sq"], 4],
  ["M16 one-line 2 x⁻¹ ⌫", [["@line"], "d2", ["shift", "div"]], 5],
  ["M17 2 x² Del from start", ["d2", "sq", ["@pos", "0"]], 3, true],
  ["M18 x xʸ 2 3 base end Del", ["x", "pow", "d2", "d3", ["@pos", "1"]], 4, true],
  ["M19 ⁿ√ 3 ▶ 8, index start ⌫", [["shift", "pow"], "d3", "right", "d8", ["@pos", "1"]], 3],
  ["M20 2 xʸ −1 ▶ ⌫ (typed −1)", ["d2", "pow", "neg", "d1", "right"], 4],
];

// MathLive's own delete: [name, latex, caret position, presses]
const native: [string, string, number, number][] = [
  ["N1 x^2 end", "x^2", -1, 3],
  ["N2 x^{23} end", "x^{23}", -1, 4],
  ["N3 x^{23} exponent start", "x^{23}", 2, 2],
  ["N4 sin(23) end", "\\sin\\left(23\\right)", -1, 4],
  ["N5 3/4 end", "\\frac34", -1, 4],
  ["N6 3/4 den start", "\\frac34", 4, 1],
  ["N7 sqrt2 end", "\\sqrt{2}", -1, 3],
  ["N8 (3/4)^-1 end", "\\left(\\frac34\\right)^{-1}", -1, 6],
  ["N9 par(5,20) b start", "\\operatorname{par}\\left(5,20\\right)", 6, 2],
];

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await open(page);
});
test.setTimeout(240_000);

test("today, by keys", async () => {
  for (const [name, build, n, del] of cases) {
    await page.evaluate(() => { window.n62.session.setEntry("textbook"); const mf = window.n62.entry.field; if (mf) mf.value = ""; });
    for (const k of build) await step(page, name, k);
    for (let i = 0; i < n; i++) {
      if ((await state(page)).v === "") break;
      await step(page, name, del ? DEL : "bksp");
    }
  }
});

test("MathLive's own deleteBackward", async () => {
  for (const [name, latex, pos, n] of native) {
    const rows = await page.evaluate(([l, p, k]) => {
      window.n62.session.setEntry("textbook");
      const mf = window.n62.entry.field;
      if (!mf) return [];
      mf.value = l as string;
      mf.position = (p as number) < 0 ? mf.lastOffset : (p as number);
      const out: { v: string; pos: number }[] = [{ v: mf.value, pos: mf.position }];
      for (let i = 0; i < (k as number) && mf.value !== ""; i++) {
        mf.executeCommand("deleteBackward");
        out.push({ v: mf.value, pos: mf.position });
      }
      return out;
    }, [latex, pos, n] as const);
    for (const r of rows) appendFileSync(OUT, JSON.stringify({ name, key: "ML⌫", ...r, sel: "", dead: "" }) + "\n");
  }
});
