// SPDX-License-Identifier: GPL-3.0-or-later
// R960: the entry sweep's rows F512 and F513, each through the sweep's own runner (entrysweep/valueRun.ts for p1, runner.ts for s3).
// F512: a row picked, the caret in a template's empty box (MathLive selects its □), then Copy (Shift + Select): the picked row is
// copied, not the box (docs/05 3.5: the keys take what is lit; decisions.md "History pick by part"). Its eight known rows, each as
// the sweep's p1 sequence with the real engine: no p1 failure, and the clipboard holds the row's copy.
// F513: 6, xʸ, ◀, x² leaves 6 and a bare ^2 atom; a Paste right after it went on with no × (6²2.5ᴇ−3: the pasted number touching the
// exponent's 2, its plain text 6^22.5E-3), as R937's one-term rule says it must not (oneTerm.ts ENDS_TERM knew no script atom). The
// known row through the sweep's runner (s3), then the line, its plain copy and its value with the real engine.
// R1094: that x² stands in the base of xʸ's power on 6, so it brackets the number first, (6²)^□: the Paste still goes right after
// the ^2 atom, inside the bracket, and the □ power is the bracket's.
import { expect, test } from "@playwright/test";
import { KEYCOPY, open, tap } from "./helpers.ts";
import { pressOf, type Line } from "./entrysweep/gen.ts";
import { pressOn, reset, runnerOf, runSequence } from "./entrysweep/runner.ts";
import { Values } from "./entrysweep/value.ts";
import type { ValueSeq } from "./entrysweep/valueGen.ts";
import { emptyTally, runValue } from "./entrysweep/valueRun.ts";

test.use({ viewport: { width: 412, height: 915 }, permissions: ["clipboard-read", "clipboard-write"] });

/** The p1 contexts the rows end in (valueGen.ts CONTEXTS): the line with `#` at the caret. */
const FRAMES: [RegExp, string][] = [
  [/ sin pick:copy$/, "sin(#*pasdeg)"],
  [/ d2 pow pick:copy$/, "2^#"],
  [/ d1 frac pick:copy$/, "1/#"],
];
/** The known rows (tests/golden/entrysweep-known.yaml before R960) and what Copy must write: the picked row's result as a hold on
 *  it copies it (derived: 2³ = 8, 36, −4, 2 + 3 = 5; √2 exact in CAS, 1.414… in Home). */
const ROWS: [string, RegExp][] = [
  ["cas textbook: shift+sq d2 enter sin pick:copy", /^sqrt\(2\)$/],
  ["cas textbook: d2 pow d3 enter d2 pow pick:copy", /^8$/],
  ["cas textbook: d3 d6 enter d1 frac pick:copy", /^36$/],
  ["home textbook: neg d4 enter d1 frac pick:copy", /^-4$/],
  ["home textbook: shift+sq d2 enter d2 pow pick:copy", /^1\.41421356237\d*$/],
  ["cas textbook: d2 add d3 enter d2 pow pick:copy", /^5$/],
  ["cas textbook: neg d4 enter sin pick:copy", /^-4$/],
  ["home textbook: d3 d6 enter d1 frac pick:copy", /^36$/],
];

let values: Values;
test.beforeAll(async () => {
  values = await Values.load();
});

for (const [id, copy] of ROWS) {
  test(`F512: Copy on a picked row with the caret in an empty box copies the row: ${id}`, async ({ page }) => {
    test.setTimeout(90_000);
    const m = /^(\w+) (textbook): (.+)$/.exec(id) as RegExpExecArray;
    const frame = FRAMES.find(([re]) => re.test(id))?.[1] as string;
    const seq: ValueSeq = { id: `r960:${id}`, view: m[1] as Line, entry: "textbook", presses: (m[3] as string).split(" ").map(pressOf), clip: "", kind: "p1", frame };
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
    const t = emptyTally();
    await runValue(page, values, seq, t);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(copy);
    expect(t.failures.map((f) => `[${f.check}] ${f.small}`)).toEqual([]);
  });
}

const F513 = "d6 pow left sq tmpl:evalat left shift+deselect";
test("F513: the sweep finds nothing on home textbook, clip 2.5E-3: " + F513, async ({ page }) => {
  await open(page);
  const hit = await runSequence(runnerOf(page), { id: "r960:F513", view: "home", entry: "textbook", clip: "2.5E-3", presses: F513.split(" ").map(pressOf) });
  expect(hit === null ? "" : `[${hit.check}] press ${hit.index}: ${hit.detail}; ${hit.before} → ${hit.after}`).toBe("");
});

test("F513: Paste after x² on an exponent goes in as one term: (6²×2.5ᴇ−3×…)^□, copied so, worth 81/10000 with the boxes filled", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
  await reset(page, { view: "home", entry: "textbook", clip: "2.5E-3" });
  for (const p of F513.split(" ")) await pressOn(page, pressOf(p));
  const value = (): Promise<string> => page.evaluate(() => window.n62.entry.value);
  await expect.poll(value).toBe("\\left(6^2\\times2.5\\emark-3\\times\\left.\\placeholder{}\\right|_{\\placeholder{}=\\placeholder{}}\\right)^{\\placeholder{}}");
  // the boxes filled: x at x = 1, and 2 in the power xʸ made, now the bracket's; each box by moveToNextPlaceholder from the line's
  // start
  for (const key of ["x", "x", "d1", "d2"]) {
    await page.evaluate(() => {
      const mf = window.n62.entry.field;
      if (mf) (mf.position = 0), mf.executeCommand("moveToNextPlaceholder");
    });
    await tap(page, [key]);
  }
  await expect.poll(value).toBe("\\left(6^2\\times2.5\\emark-3\\times\\left.x\\right|_{x=1}\\right)^2");
  // its plain copy (all of it selected, Copy) and its value: (6² × 2.5·10⁻³ × 1)² = (36 × 0.0025)² = 0.09², 81/10000 exact (derived)
  await page.evaluate(() => window.n62.entry.field?.executeCommand("selectAll"));
  await tap(page, KEYCOPY);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^\(6\^2×2\.5E-3×/);
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldEnd"));
  await tap(page, ["enter"]);
  await expect.poll(() => page.evaluate(() => window.n62.session.items.at(-1)?.full)).toBe("81/10000");
});
