// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's gate (test/entrysweep/README.md). GATE_COUNT random key sequences of GATE_SEED (entrysweep/gen.ts) pressed
// through the real keypad at 412 × 915 (Pixel 7) with the fake engine, the line checked after every press (entrysweep/checks.ts:
// s1, s2, s3, b1–b6) and each failure shrunk (entrysweep/runner.ts). The sequences run in CHUNKS tests side by side, each on a page of
// its own. A chunk passes when each failure is a row of tests/golden/entrysweep-known.yaml and each row whose `gate` index is in
// the chunk is met again (a row met no more: "NOW PASSING", remove it).
// R954: VALUE_COUNT value sequences of VALUE_SEED (entrysweep/valueGen.ts) with the real engine, in VALUE_CHUNKS tests: the line's value
// read two ways (v1), the row's drawn input (v2), a pick at the caret (p1); entrysweep/valueRun.ts. Their known rows are those of
// check v1, v2 or p1, their `gate` the value sequence's index.
// R955: CARET_PER_LINE sequences of CARET_SEED on each entry line (entrysweep/gen.ts generateLines: Home, CAS, the unit view, Function's
// and Solve's Symb, a matrix cell), about half with the decimal comma, with the actions (walk, turn, touch): c1-c4, t1 and R953's
// checks (entrysweep/caret.ts), one test a line. Their known rows carry `caret`, the sequence's index on its line.
// Env: ENTRYSWEEP_OUT=<file> appends a yaml row for every failure (id, check, gate; the package to fill in by hand).
import { appendFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers.ts";
import { CARET_PER_LINE, CARET_SEED, CHUNKS, GATE_COUNT, GATE_SEED, VALUE_CHUNKS, VALUE_COUNT, VALUE_SEED } from "./entrysweep/gate.ts";
import { generate, generateLines, LINES, pressOf } from "./entrysweep/gen.ts";
import { askedLines, compare, idOf, loadKnown, pressOn, reset, runnerOf, runSequence, sweep, type Failure } from "./entrysweep/runner.ts";
import { Values } from "./entrysweep/value.ts";
import { generateValues } from "./entrysweep/valueGen.ts";
import { sweepValues, tallyLines, VALUE_CHECKS } from "./entrysweep/valueRun.ts";

const SEQS = generate(GATE_SEED, GATE_COUNT);
const KNOWN = loadKnown();
const per = Math.ceil(GATE_COUNT / CHUNKS);
const VSEQS = generateValues(VALUE_SEED, VALUE_COUNT);
const vper = Math.ceil(VALUE_COUNT / VALUE_CHUNKS);

/** ENTRYSWEEP_OUT: a yaml row for every failure (the package to fill in by hand). */
function rows(failures: readonly Failure[], field = "gate"): void {
  const out = process.env["ENTRYSWEEP_OUT"];
  if (out === undefined) return;
  for (const f of failures) appendFileSync(out, `  - { id: ${JSON.stringify(idOf(f))}, check: ${f.check}, package: TODO, ${field}: ${f.seq.split(":")[1]} }  # ${f.small.slice(0, 160)}\n`);
}

test.describe.configure({ mode: "parallel" });
// (`open` gives the context a clipboard of its own, A281, so Paste reads the sequence's text; the grants are for a run on Chromium's)
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

/** Press `names` (pressOf) after reset with the clipboard `clip`; the line after each press. */
async function lines(page: Page, clip: string, names: string[]): Promise<string[]> {
  await reset(page, { view: "home", entry: "textbook", clip });
  const out: string[] = [];
  for (const n of names) {
    await pressOn(page, pressOf(n));
    await page.waitForTimeout(150);
    await page.waitForFunction(() => !window.n62.session.busy);
    out.push(await page.evaluate(() => window.n62.entry.value));
  }
  return out;
}

test("the sweep's Paste puts the sequence's clipboard on the line, and a Copy then Paste the copied number", async ({ page }) => {
  await open(page);
  // bug list 5's 5×5 then Paste 36: the number goes on the line, as its own term
  await expect.poll(async () => (await lines(page, "36", ["d5", "mul", "d5", "shift+deselect"])).at(-1)).toBe("5\\times5\\times36");
  // Select takes 78, Copy writes it, ▶ + Paste puts it after the +
  const got = await lines(page, "", ["d7", "d8", "select", "shift+select", "right", "add", "shift+deselect"]);
  expect(got.at(-1)).toBe("78+78");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("78");
  // a Tmpl palette cell (DMS) is pressed through the palette: 5 DMS takes the 5 as its degrees
  expect((await lines(page, "", ["d5", "tmpl:dms"])).at(-1)).toMatch(/^5\\degree/);
  // and the runner meets s3 on a glued Paste: none here
  expect(await runSequence(runnerOf(page), { id: "hand:0", view: "home", entry: "textbook", clip: "36", presses: ["d5", "mul", "d5", "shift+deselect"].map(pressOf) })).toBeNull();
});

for (let c = 0; c < CHUNKS; c++) {
  const [from, to] = [c * per, Math.min(GATE_COUNT, (c + 1) * per)];
  test(`entry sweep, sequences ${from}–${to - 1} of seed ${GATE_SEED}`, async ({ page }) => {
    test.setTimeout(120_000);
    const r = runnerOf(page);
    await open(page);
    const { failures } = await sweep(r, SEQS.slice(from, to));
    rows(failures);
    const inChunk = (k: { gate?: number; check: string }): boolean => k.gate !== undefined && k.gate >= from && k.gate < to && !VALUE_CHECKS.has(k.check);
    const v = compare(failures, KNOWN, inChunk);
    expect(v.ok, v.lines.filter((l) => !l.startsWith("known")).join("\n")).toBe(true);
  });
}

for (let c = 0; c < VALUE_CHUNKS; c++) {
  const [from, to] = [c * vper, Math.min(VALUE_COUNT, (c + 1) * vper)];
  test(`entry values (v1 v2 p1), sequences ${from}–${to - 1} of seed ${VALUE_SEED}, the real engine`, async ({ page }) => {
    test.setTimeout(180_000);
    const values = await Values.load();
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
    const t = await sweepValues(page, values, VSEQS.slice(from, to));
    rows(t.failures);
    for (const l of tallyLines(t)) console.log(`  entry values ${from}–${to - 1}: ${l}`);
    const inChunk = (k: { gate?: number; check: string }): boolean => k.gate !== undefined && k.gate >= from && k.gate < to && VALUE_CHECKS.has(k.check);
    const v = compare(t.failures, KNOWN, inChunk);
    expect(v.ok, v.lines.filter((l) => !l.startsWith("known")).join("\n")).toBe(true);
  });
}

const CSEQS = generateLines(CARET_SEED, CARET_PER_LINE * LINES.length, LINES);
for (const line of LINES) {
  test(`entry sweep R955 (c1-c4, t1), the ${line} line: ${CARET_PER_LINE} sequences of seed ${CARET_SEED}`, async ({ page }) => {
    test.setTimeout(180_000);
    const r = runnerOf(page);
    await open(page, line === "matrix" ? "" : "engine=fake"); // (a matrix cell's grid stores its matrix: the real engine)
    const { failures } = await sweep(r, CSEQS.filter((q) => q.view === line));
    rows(failures, "caret");
    for (const l of askedLines(r)) console.log(`  entry caret ${l}`);
    const inChunk = (k: { caret?: number; id: string }): boolean => k.caret !== undefined && k.id.startsWith(`${line} `);
    const v = compare(failures, KNOWN, inChunk);
    expect(v.ok, v.lines.filter((l) => !l.startsWith("known")).join("\n")).toBe(true);
  });
}
