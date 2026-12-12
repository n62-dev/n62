// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's top-up round 2026-12-12: replays the entry sweep's shrunk presses of F541, F542, F550, F551 and E9 of bksp-model.md (backlog "Open bugs")
// and prints the line after each press; asserts nothing. A Playwright spec, copied into app/test/ to run:
//   cp tools/probes/topup-1212-entry.spec.ts app/test/zz-entry-repro.spec.ts && cd app && \
//   PW_PORT=<free> GIAC_OUT=<abs dir> npx playwright test test/zz-entry-repro.spec.ts --reporter=line --workers=1; rm test/zz-entry-repro.spec.ts
import { test } from "@playwright/test";
import { open } from "../../app/test/helpers.ts";
import { pressOf, type Sequence } from "../../app/test/entrysweep/gen.ts";
import { pressOn, reset } from "../../app/test/entrysweep/runner.ts";

const CASES: { name: string; seq: Pick<Sequence, "view" | "entry" | "clip" | "comma">; presses: string[] }[] = [
  { name: "F541 sum's lower limit selected, 2", seq: { view: "cas", entry: "textbook", clip: "7" }, presses: ["tmpl:sum", "select", "d2"] },
  { name: "F541 control: sum, 2 (no select)", seq: { view: "cas", entry: "textbook", clip: "7" }, presses: ["tmpl:sum", "d2"] },
  { name: "F542 line, comma: xʸ ◀ asin ⌫", seq: { view: "cas", entry: "line", clip: "7", comma: true }, presses: ["pow", "left", "shift+sin", "bksp"] },
  { name: "F542 line, point: xʸ ◀ asin ⌫", seq: { view: "cas", entry: "line", clip: "7" }, presses: ["pow", "left", "shift+sin", "bksp"] },
  { name: "F550 evaluate-at, select, 3", seq: { view: "home", entry: "textbook", clip: "7" }, presses: ["tmpl:evalat", "select", "d3"] },
  { name: "F551 ÷ ◀◀ sin select 3", seq: { view: "home", entry: "textbook", clip: "7" }, presses: ["d1", "div", "d2", "left", "left", "left", "sin", "select", "d3"] },
  { name: "E9 ( ) x⁻¹, then ⌫ to empty", seq: { view: "home", entry: "textbook", clip: "7" }, presses: ["paren", "shift+div", "bksp", "bksp", "bksp"] },
  { name: "F551b sin, select, 3", seq: { view: "home", entry: "textbook", clip: "7" }, presses: ["sin", "select", "d3"] },
];

test("entry repro (prints only)", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  for (const c of CASES) {
    await reset(page, c.seq);
    const steps: string[] = [];
    for (const name of c.presses) {
      await pressOn(page, pressOf(name));
      steps.push(`${name} → ${await page.evaluate(() => window.n62.entry.value)}`);
    }
    console.log(`${c.name}\n  ${steps.join("\n  ")}`);
  }
});
