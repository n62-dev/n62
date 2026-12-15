// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's gate (test/entrysweep/README.md). GATE_COUNT random key sequences of GATE_SEED (entrysweep/gen.ts) pressed
// through the real keypad at 412 × 915 (Pixel 7) with the fake engine, the line checked after every press (entrysweep/checks.ts:
// s1, s2, s3, b1–b5, b6g) and each failure shrunk (entrysweep/runner.ts). The sequences run in CHUNKS tests side by side, each on a page of
// its own. A chunk passes when each failure is a row of tests/golden/entrysweep-known.yaml and each row whose `gate` index is in
// the chunk is met again (a row met no more: "NOW PASSING", remove it).
// R954: VALUE_COUNT value sequences of VALUE_SEED (entrysweep/valueGen.ts) with the real engine, in VALUE_CHUNKS tests: the line's value
// read two ways (v1), the row's drawn input (v2), a pick at the caret (p1); entrysweep/valueRun.ts. Their known rows are those of
// check v1, v2 or p1, their `gate` the value sequence's index.
// R955: CARET_PER_LINE sequences of CARET_SEED on each gate line (entrysweep/gen.ts GATE_LINES: Home, CAS, Function's and Solve's
// Symb; R959: the unit view's formula line, through its dev hook, entrysweep/unitRun.ts; the matrix cell at night only), about half with
// the decimal comma, with the actions (walk, turn, touch): c1-c4, t1 and R953's checks (entrysweep/caret.ts), one test a line. Their known rows carry `caret`, the sequence's index on its line.
// Env: ENTRYSWEEP_OUT=<file> appends a yaml row for every failure (id, check, gate; the package to fill in by hand).
import { appendFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";
import { CARET_PER_LINE, CARET_SEED, CHUNKS, GATE_COUNT, GATE_FIXED, GATE_SEED, VALUE_CHUNKS, VALUE_COUNT, VALUE_SEED } from "./entrysweep/gate.ts";
import { GATE_LINES, generate, generateLines, pressOf, type Line } from "./entrysweep/gen.ts";
import { askedLines, compare, idOf, loadKnown, pressOn, reset, runnerOf, runSequence, sweep, type Failure } from "./entrysweep/runner.ts";
import { giacOfAscii } from "./entrysweep/independent.ts";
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

test("R989f1: a key drawn dead (± under an app, R71) is a press the line ignores, and the sequence runs to its end", async ({ page }) => {
  await open(page);
  const seq = { id: "hand:4", view: "function", entry: "textbook", clip: "36", presses: ["d2", "shift+comma", "d3"].map(pressOf) } as const;
  const q = { ...seq, presses: [...seq.presses] };
  await reset(page, q);
  await tap(page, ["shift"]);
  await expect(page.locator('[data-key="comma"]')).toHaveAttribute("aria-disabled", "true"); // (dead at the moment it is pressed)
  const r = runnerOf(page);
  expect(await runSequence(r, q)).toBeNull();
  expect(askedLines(r).join("\n")).toMatch(/^function: 1 runs;/);
  // the same presses by hand: nothing goes on the line, and the Shift is spent (the 3 is a 3)
  await reset(page, q);
  const got: string[] = [];
  for (const p of q.presses) {
    await pressOn(page, p);
    got.push(await page.evaluate(() => window.n62.entry.value));
  }
  expect(got).toEqual(["2", "2", "23"]);
});

test("R986: v1 reads the one-line caret \\char\"5E (ascii-math writes \\char) as ^, as the app reads it", async ({ page }) => {
  await open(page);
  const read = async (presses: string[]): Promise<unknown> => {
    await reset(page, { view: "home", entry: "line", clip: "" });
    for (const n of presses) await pressOn(page, pressOf(n));
    const { latex, ascii } = await page.evaluate(() => ({ latex: window.n62.entry.value, ascii: window.n62.entry.field?.getValue("ascii-math") ?? "" }));
    return giacOfAscii(ascii, latex);
  };
  expect(await read(["d2", "pow", "d3", "pow", "d2"])).toEqual({ giac: "((2)^(3))^(2)" }); // R986: xʸ brackets a power base
  expect(await read(["d2", "pow", "neg", "d3"])).toEqual({ giac: "(2)^(-(3))" });
  expect(giacOfAscii("2\\char3\\char2", '2\\char"5E 3\\char"5E 2')).toEqual({ giac: "(2)^((3)^(2))" }); // a typed ^: right-associative
  expect(giacOfAscii("2\\char3", "2\\char65 3")).toHaveProperty("skip"); // a \char that is no caret is not read
});

test("R959: the unit line's hook reads the view's caret: the units key on an empty Home line, a unit then ◀, the caret before it", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  // (`2` is the µ prefix on the unit pad: it arms, and ◀ is refused while it is armed; the metre cell, d9, puts a unit)
  await reset(page, { view: "unit", entry: "textbook", clip: "" });
  const caret = (): Promise<unknown> => page.evaluate(() => window.n62.unitView?.line?.caret());
  expect(await caret()).toMatchObject({ slot: "u1", side: "num", i: 0, pos: 0, last: 0, armed: [], held: false });
  await tap(page, ["d9"]);
  await expect.poll(caret).toMatchObject({ i: 1, pos: 1, boxes: [{ slot: "u1", side: "num", toks: ["m"] }] });
  await tap(page, ["left"]);
  await expect.poll(caret).toMatchObject({ slot: "u1", side: "num", i: 0, box: 0, pos: 0, last: 1 });
  expect(await page.evaluate(() => window.n62.unitView?.line?.line())).toBe("1\\mathrm{m}");
  expect(await page.evaluate(() => window.n62.unitView?.field.value)).toMatch(/pas-caret/); // (the field draws the caret; the hook's line has none)
  // the reset: the next open of the empty line is a fresh one (no kept m)
  await reset(page, { view: "unit", entry: "textbook", clip: "" });
  expect(await caret()).toMatchObject({ i: 0, last: 0, boxes: [{ slot: "u1", side: "num", toks: [] }] });
  // a hand sequence on the unit line passes every check: km ÷ h, ◀, ⌫ (a factor before the caret), a walk and a turn
  const presses = ["d4", "d9", "div", "d3", "shift+d3", "left", "bksp", "walk", "turn", "select"].map(pressOf);
  expect(await runSequence(runnerOf(page), { id: "hand:1", view: "unit", entry: "textbook", clip: "36", presses })).toBeNull();
  // R954's v1 reads the line when it holds no unit (m then ⌫: the fresh 1□, the view's request `1`), and counts the rest as not read
  const r = runnerOf(page, await Values.load());
  expect(await runSequence(r, { id: "hand:2", view: "unit", entry: "textbook", clip: "36", presses: ["d9", "bksp"].map(pressOf) })).toBeNull();
  expect(await runSequence(r, { id: "hand:3", view: "unit", entry: "textbook", clip: "36", presses: ["d9"].map(pressOf) })).toBeNull();
  expect(askedLines(r).join("\n")).toMatch(/^unit: 2 runs; .*; v1 1 read, 1 not read \(1 a unit on the line\)$/);
});

test("R1019: a digit after Select on an empty box replaces only what Select took (GATE_FIXED)", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const r = runnerOf(page);
  for (const [i, line] of GATE_FIXED.entries()) {
    const [view, presses] = line.split(": ") as [Line, string];
    const hit = await runSequence(r, { id: `fixed:${i}`, view, entry: "textbook", clip: "7", presses: presses.split(" ").map(pressOf) });
    expect(hit === null ? "" : `${line} [${hit.check}] press ${hit.index}: ${hit.detail}`).toBe("");
  }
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

const CSEQS = generateLines(CARET_SEED, CARET_PER_LINE * GATE_LINES.length, GATE_LINES);
for (const line of GATE_LINES) {
  test(`entry sweep R955 (c1-c4, t1), the ${line} line: ${CARET_PER_LINE} sequences of seed ${CARET_SEED}`, async ({ page }) => {
    test.setTimeout(180_000);
    const r = runnerOf(page, line === "unit" ? await Values.load() : undefined); // (R959: v1 on the unit line, a Giac of the test's own)
    await open(page);
    const { failures } = await sweep(r, CSEQS.filter((q) => q.view === line));
    rows(failures, "caret");
    for (const l of askedLines(r)) console.log(`  entry caret ${l}`);
    const inChunk = (k: { caret?: number; id: string }): boolean => k.caret !== undefined && k.id.startsWith(`${line} `);
    const v = compare(failures, KNOWN, inChunk);
    expect(v.ok, v.lines.filter((l) => !l.startsWith("known")).join("\n")).toBe(true);
  });
}
