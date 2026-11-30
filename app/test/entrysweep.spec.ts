// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's gate (test/entrysweep/README.md). GATE_COUNT random key sequences of GATE_SEED (entrysweep/gen.ts) pressed
// through the real keypad at 412 × 915 (Pixel 7) with the fake engine, the line checked after every press (entrysweep/checks.ts:
// s1, s2, b1–b6) and each failure shrunk (entrysweep/runner.ts). The sequences run in CHUNKS tests side by side, each on a page of
// its own. A chunk passes when each failure is a row of tests/golden/entrysweep-known.yaml and each row whose `gate` index is in
// the chunk is met again (a row met no more: "NOW PASSING", remove it).
// Env: ENTRYSWEEP_OUT=<file> appends a yaml row for every failure (id, check, gate; the package to fill in by hand).
import { appendFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { open } from "./helpers.ts";
import { CHUNKS, GATE_COUNT, GATE_SEED } from "./entrysweep/gate.ts";
import { generate } from "./entrysweep/gen.ts";
import { compare, idOf, loadKnown, runnerOf, sweep } from "./entrysweep/runner.ts";

const SEQS = generate(GATE_SEED, GATE_COUNT);
const KNOWN = loadKnown();
const per = Math.ceil(GATE_COUNT / CHUNKS);

test.describe.configure({ mode: "parallel" });

for (let c = 0; c < CHUNKS; c++) {
  const [from, to] = [c * per, Math.min(GATE_COUNT, (c + 1) * per)];
  test(`entry sweep, sequences ${from}–${to - 1} of seed ${GATE_SEED}`, async ({ page }) => {
    test.setTimeout(120_000);
    const r = runnerOf(page);
    await open(page);
    const { failures } = await sweep(r, SEQS.slice(from, to));
    const out = process.env["ENTRYSWEEP_OUT"];
    if (out !== undefined) {
      for (const f of failures) appendFileSync(out, `  - { id: ${JSON.stringify(idOf(f))}, check: ${f.check}, package: TODO, gate: ${f.seq.split(":")[1]} }  # ${f.small.slice(0, 160)}\n`);
    }
    const inChunk = (k: { gate?: number }): boolean => k.gate !== undefined && k.gate >= from && k.gate < to;
    const v = compare(failures, KNOWN, inChunk);
    expect(v.ok, v.lines.filter((l) => !l.startsWith("known")).join("\n")).toBe(true);
  });
}
