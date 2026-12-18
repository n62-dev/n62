// SPDX-License-Identifier: GPL-3.0-or-later
// F-nightly347 (sandra, 2026-12-18): replays the shrunk key sequences of nightly 347's entrysweep findings through the sweep's own
// runner (runSequence: the checks of entrysweep/checks.ts after every press), and prints each hit or "no hit". A probe: it asserts
// nothing. Copy it into app/test/ and run it there, on this tree and on an older commit:
//   cp tools/probes/entry-replay-1218.spec.ts app/test/ && cd app && PW_PORT=<free port> GIAC_OUT=<abs dir> \
//     npx playwright test test/entry-replay-1218.spec.ts --project=chromium-phone --no-deps --reporter=line   (then remove the copy)
// CASES env: a JSON list of [name, view, entry, clip, comma, "press press …"] replaces the built-in cases.
import { test } from "@playwright/test";
import { open } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts"; the path also resolves from app/test/)
import { pressOf, type Line } from "../../app/test/entrysweep/gen.ts";
import { TREE_SRC } from "../../app/test/entrysweep/caret.ts";
import { runnerOf, runSequence } from "../../app/test/entrysweep/runner.ts";

test.use({ viewport: { width: 412, height: 915 }, permissions: ["clipboard-read", "clipboard-write"] });

type Case = [string, Line, "textbook" | "line", string, boolean, string];
const BUILTIN: Case[] = [
  ["b6g-1 home mixed", "home", "textbook", "36", false, "tmpl:mixed alpha+math d6 bksp"],
  ["b6g-2 matrix", "matrix", "textbook", "36", false, "bksp sq shift+space bksp"],
  ["c4 comma", "home", "textbook", "0.25", false, "comma shift+deselect select"],
  ["c4 div", "function", "textbook", "36", false, "div left alpha+neg select d2"],
];

test("replay", async ({ page }) => {
  test.setTimeout(240_000);
  const cases: Case[] = process.env["CASES"] ? (JSON.parse(process.env["CASES"]) as Case[]) : BUILTIN;
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 60_000 });
  const r = runnerOf(page);
  for (const [name, view, entry, clip, comma, presses] of cases) {
    const seq = { id: name, view, entry, clip, ...(comma ? { comma } : {}), presses: presses.split(" ").map(pressOf) };
    for (let i = 0; i < 3; i++) {
      const hit = await runSequence(r, seq);
      console.log(`${name} #${i}: ${hit ? `${hit.check} at ${hit.index}: ${hit.detail}; line ${hit.before} -> ${hit.after}` : "no hit"}`);
    }
  }
});

// TRACE env: a JSON list of [name, view, entry, clip, "press press …"]; prints the line and the caret (‸ between the leaves) after each press.
test("trace", async ({ page }) => {
  test.skip(!process.env["TRACE"]);
  test.setTimeout(240_000);
  const cases = JSON.parse(process.env["TRACE"] ?? "[]") as [string, Line, "textbook" | "line", string, string, boolean?][];
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 60_000 });
  const r = runnerOf(page);
  const show = (): Promise<string> =>
    page.evaluate((treeSrc) => {
      const mf = window.n62.entry.field;
      if (!mf) return "(no field)";
      const parts: string[] = [];
      for (let i = 1; i <= mf.lastOffset; i++) parts.push(mf.getValue(i - 1, i, "latex"));
      parts.splice(mf.position, 0, "‸");
      const sel = mf.selectionIsCollapsed ? "" : `  sel=${JSON.stringify(mf.selection.ranges)}`;
      const toks = ((0, eval)(`(${treeSrc})`)(mf) as { boxes: { toks: string[] }[] }).boxes[0]?.toks.join(" ");
      const last = window.n62.session.items.at(-1);
      const row = last ? `   | last row: ${last.latex} [${last.status}] ${JSON.stringify((last as { result?: unknown }).result ?? "").slice(0, 160)}` : "";
      return `${mf.value}   pos=${mf.position}/${mf.lastOffset}${sel}   ${parts.join(" ")}   toks: ${toks}${row}`;
    }, TREE_SRC);
  for (const [name, view, entry, clip, presses, comma] of cases) {
    // an empty sequence only resets the line (the runner's reset), then each press is pressed and shown
    const { reset, pressOn } = await import("./entrysweep/runner.ts");
    await reset(page, { view, entry, clip, ...(comma ? { comma } : {}) });
    console.log(`== ${name}`);
    for (const p of presses.split(" ")) {
      await pressOn(page, pressOf(p));
      if (p === "enter") await page.waitForTimeout(2500);
      console.log(`${p.padEnd(14)} ${await show()}`);
    }
  }
  void r;
});
