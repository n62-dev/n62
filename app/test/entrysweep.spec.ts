// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's gate (test/entrysweep/README.md). GATE_COUNT random key sequences of GATE_SEED (entrysweep/gen.ts) pressed
// through the real keypad at 412 × 915 (Pixel 7) with the fake engine, the line checked after every press (entrysweep/checks.ts:
// s1, s2, s3, b1–b6) and each failure shrunk (entrysweep/runner.ts). The sequences run in CHUNKS tests side by side, each on a page of
// its own. A chunk passes when each failure is a row of tests/golden/entrysweep-known.yaml and each row whose `gate` index is in
// the chunk is met again (a row met no more: "NOW PASSING", remove it).
// Env: ENTRYSWEEP_OUT=<file> appends a yaml row for every failure (id, check, gate; the package to fill in by hand).
import { appendFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers.ts";
import { CHUNKS, GATE_COUNT, GATE_SEED } from "./entrysweep/gate.ts";
import { generate, pressOf } from "./entrysweep/gen.ts";
import { compare, idOf, loadKnown, pressOn, reset, runnerOf, runSequence, sweep } from "./entrysweep/runner.ts";

const SEQS = generate(GATE_SEED, GATE_COUNT);
const KNOWN = loadKnown();
const per = Math.ceil(GATE_COUNT / CHUNKS);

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
    const out = process.env["ENTRYSWEEP_OUT"];
    if (out !== undefined) {
      for (const f of failures) appendFileSync(out, `  - { id: ${JSON.stringify(idOf(f))}, check: ${f.check}, package: TODO, gate: ${f.seq.split(":")[1]} }  # ${f.small.slice(0, 160)}\n`);
    }
    const inChunk = (k: { gate?: number }): boolean => k.gate !== undefined && k.gate >= from && k.gate < to;
    const v = compare(failures, KNOWN, inChunk);
    expect(v.ok, v.lines.filter((l) => !l.startsWith("known")).join("\n")).toBe(true);
  });
}
