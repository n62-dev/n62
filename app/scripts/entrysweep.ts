// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep at night (test/entrysweep/README.md). Random key sequences through the real keypad and line, with the
// real engine, the line checked after every press (test/entrysweep/checks.ts) and each failure shrunk. Starts its own dev server
// on PW_PORT (as playwright.config.ts does: the engine copied from GIAC_OUT, then vite) and drives Chromium through Playwright's
// library, no test runner.
//   node scripts/entrysweep.ts [--nightly] [--seed N] [--count N] [--seconds S] [--fake]
//     --nightly   report only (exit 0): the seed is the clock (seconds); as many sequences as fit in --seconds (default 600) of a
//                 --count (default 5000); each failure not in the known file is a FINDING line and a `  entrysweep NEW` line
//                 (pipeline-lib.sh stage_findings), then `entrysweep: N runs, K known, M new (seed S)` and the last line
//                 `ENTRYSWEEP NIGHTLY: <f> failures (<new> not in the known files); <n> runs of <c> sequences (seed <s>), <t> s`,
//                 which `scripts/pipeline.sh nightly` logs (NIGHTLY_TOOLS, A273)
//     without --nightly: the gate's seed (the spec's), exit 1 on a new failure or a row with a `gate` index it ran met no more;  --fake: the fake engine (?engine=fake)
//     R954: then the value sequences (test/entrysweep/valueGen.ts; v1 v2 p1), not with --fake: --values N of them (nightly: --count / 5,
//     seed + 1, in the last third of --seconds; else the gate's VALUE_SEED and VALUE_COUNT), on a Giac of the script's own (GIAC_OUT);
//     one `entryvalues v1: …` line per check (passed, failed, kind d, not read and why), and every value failure, kind d first
//     R955: and the caret sequences (test/entrysweep/gen.ts generateLines: SWEPT_LINES, the gate's GATE_LINES; about half with the decimal comma, the
//     actions walk, turn and touch; c1-c4, t1 and R953's checks): --caret N of them (nightly: --count / 2, seed + 2, in the middle
//     third of --seconds; else the gate's CARET_SEED and CARET_PER_LINE per line), one `entrycaret <line>: N runs; c1 …` line per
//     line; not with --fake for the matrix cell (its grid stores a matrix: the real engine). The nightly value sequences have the
//     decimal comma on every other one (independent.ts reads it).
// Environment: PW_PORT (default: a free port), GIAC_OUT (the engine to serve), ENTRYSWEEP_URL (a server already running: no own server).
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "@playwright/test";
import { open } from "../test/helpers.ts";
import { GATE_LINES, generate, generateLines, SWEPT_LINES } from "../test/entrysweep/gen.ts";
import { askedLines, compare, failureLine, gateScope, loadKnown, runnerOf, sweep, type Failure, type Known } from "../test/entrysweep/runner.ts";
import { CARET_PER_LINE, CARET_SEED, GATE_SEED, VALUE_COUNT, VALUE_SEED } from "../test/entrysweep/gate.ts";
import { Values } from "../test/entrysweep/value.ts";
import { generateValues } from "../test/entrysweep/valueGen.ts";
import { emptyTally, kindDFirst, sweepValues, tallyLines, VALUE_CHECKS } from "../test/entrysweep/valueRun.ts";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name: string): number | null => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? Number(args[i + 1]) : null;
};
const nightly = args.includes("--nightly");
const seed = flag("--seed") ?? (nightly ? Math.floor(Date.now() / 1000) : GATE_SEED);
const count = flag("--count") ?? (nightly ? 5000 : 150);
const seconds = flag("--seconds") ?? (nightly ? 600 : Infinity);
const fake = args.includes("--fake");
const valueCount = fake ? 0 : (flag("--values") ?? (nightly ? Math.ceil(count / 5) : VALUE_COUNT));
const valueSeed = nightly ? seed + 1 : VALUE_SEED;
const caretLines = (nightly ? SWEPT_LINES : GATE_LINES).filter((l) => !fake || l !== "matrix");
const caretCount = flag("--caret") ?? (nightly ? Math.ceil(count / 2) : CARET_PER_LINE * caretLines.length);
const caretSeed = nightly ? seed + 2 : CARET_SEED;
/** PW_PORT, else a port the system gives free (the nightly step sets none). */
const port = process.env["PW_PORT"]
  ? Number(process.env["PW_PORT"])
  : await new Promise<number>((res, rej) => {
      const s = createServer().listen(0, () => {
        const p = (s.address() as { port: number }).port;
        s.close(() => res(p));
      }).on("error", rej);
    });

/** The dev server, as playwright.config.ts starts it; resolves with the process once it answers. */
async function server(): Promise<ChildProcess | null> {
  if (process.env["ENTRYSWEEP_URL"]) return null;
  const copy = spawnSync("npm", ["run", "engine:copy"], { cwd: app, stdio: "inherit" });
  if (copy.status !== 0) throw new Error("npm run engine:copy failed (GIAC_OUT?)");
  const vite = spawn("npx", ["vite", "--port", String(port), "--strictPort"], { cwd: app, stdio: ["ignore", "ignore", "inherit"], detached: true });
  for (let i = 0; i < 240; i++) {
    if (vite.exitCode !== null) throw new Error(`vite exited (${vite.exitCode}): port ${port} in use?`);
    if (await fetch(`http://localhost:${port}/`).then((r) => r.ok, () => false)) return vite;
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error("vite did not answer in 120 s");
}

const vite = await server();
const stop = (): void => {
  if (vite?.pid) try { process.kill(-vite.pid); } catch { /* gone */ }
};
let code = 0;
try {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: process.env["ENTRYSWEEP_URL"] ?? `http://localhost:${port}`, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  const giac = fake ? undefined : await Values.load(); // (R954's value sequences and R959's v1 on the unit line)
  const r = runnerOf(page, giac);
  await open(page, fake ? "engine=fake" : "");
  if (nightly) console.log(`ENTRYSWEEP SEED ${seed} (repeat: node scripts/entrysweep.ts --nightly --seed ${seed} --count ${count})`);
  const seqs = generate(seed, count);
  const t0 = performance.now();
  const say = nightly ? undefined : (f: Failure): void => console.log(`  ${failureLine(f)}`);
  const parts = 1 + (caretCount > 0 ? 1 : 0) + (valueCount > 0 ? 1 : 0); // (a night's time in thirds: lines, caret, values)
  const lineEnd = t0 + (seconds * 1000) / parts;
  const { failures, runs } = await sweep(r, seqs, say, lineEnd);
  // R955: the caret sequences, the matrix cell's on a page with the real engine (the others keep the line run's page)
  const cseqs = generateLines(caretSeed, caretCount, caretLines);
  const caretEnd = lineEnd + (caretCount > 0 ? (seconds * 1000) / parts : 0);
  const caret = { failures: [] as Failure[], runs: 0 };
  for (const line of caretLines) {
    const left = (caretEnd - performance.now()) / (caretLines.length - caretLines.indexOf(line));
    const own = line === "matrix" && fake === false;
    if (own) await open(page, "");
    const got = await sweep(r, cseqs.filter((q) => q.view === line), say, performance.now() + left);
    if (own) await open(page, fake ? "engine=fake" : "");
    caret.failures.push(...got.failures);
    caret.runs += got.runs;
  }
  let tally = emptyTally();
  if (valueCount > 0) {
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
    const vseqs = generateValues(valueSeed, valueCount).map((q, i) => (nightly && i % 2 === 1 ? { ...q, comma: true } : q));
    tally = await sweepValues(page, giac ?? (await Values.load()), vseqs, t0 + seconds * 1000, say);
  }
  const secs = (performance.now() - t0) / 1000;
  await browser.close();
  const known = loadKnown();
  // (the gate's seed: the rows whose `gate` index it ran, as the spec asks; a nightly run or another seed asks for none)
  const lineScope = nightly ? () => false : (k: Known): boolean => !VALUE_CHECKS.has(k.check) && gateScope(seed, GATE_SEED, runs)(k);
  const valueScope = (k: Known): boolean => !nightly && valueSeed === VALUE_SEED && VALUE_CHECKS.has(k.check) && k.gate !== undefined && k.gate < tally.runs;
  const c = compare(failures, known, lineScope);
  const caretScope = nightly || caretSeed !== CARET_SEED ? () => false : (k: Known): boolean => k.caret !== undefined && k.caret < CARET_PER_LINE && caretLines.some((l) => k.id.startsWith(`${l} `));
  const cc = compare(caret.failures, known, caretScope);
  for (const l of askedLines(r)) console.log(`entrycaret ${l}`);
  const cv = compare(kindDFirst(tally.failures), known, valueScope);
  for (const l of tallyLines(tally)) console.log(`entryvalues ${l}`);
  const kindD = tally.failures.filter((f) => f.detail.startsWith("kind d")).length;
  const values = valueCount > 0 ? `; values: ${tally.runs} runs (seed ${valueSeed}), ${tally.failures.length} failures, ${kindD} kind d (${cv.fresh.length} new)` : "";
  const carets = caretCount > 0 ? `; caret: ${caret.runs} runs of ${cseqs.length} (seed ${caretSeed}), ${caret.failures.length} failures (${cc.fresh.length} new)` : "";
  // (the report's order, entry-sweep.md: kind d first, then a line left wrong (s, b, c3, c4), then feel (c1, c2, t1))
  const feel = (f: Failure): number => (["c1", "c2", "t1"].includes(f.check) ? 1 : 0);
  const lineFresh = [...c.fresh, ...cc.fresh].sort((a, b) => feel(a) - feel(b));
  const fresh = c.fresh.length + cv.fresh.length + cc.fresh.length;
  const still = c.still + cv.still + cc.still;
  if (nightly) {
    for (const f of [...cv.fresh, ...lineFresh]) console.log(`FINDING ${failureLine(f)}`); // (kind d first: cv's are sorted so)
    for (const l of [...cv.lines, ...c.lines, ...cc.lines]) if (l.startsWith("NEW")) console.log(`  entrysweep ${l}`);
    console.log(`entrysweep: ${runs + caret.runs} runs, ${still} known, ${fresh} new (seed ${seed})`);
    console.log(`ENTRYSWEEP NIGHTLY: ${failures.length + caret.failures.length + tally.failures.length} failures (${fresh} not in the known files); ${runs} runs of ${seqs.length} sequences (seed ${seed})${carets}${values}, ${secs.toFixed(1)} s`);
  } else {
    for (const l of [...cv.lines, ...c.lines, ...cc.lines]) console.log(`  entrysweep ${l}`);
    const ok = c.ok && cv.ok && cc.ok;
    console.log(`${ok ? "ENTRYSWEEP PASSED" : "ENTRYSWEEP FAILED"}: ${runs} runs of ${seqs.length} sequences (seed ${seed})${carets}${values}, ${secs.toFixed(1)} s; ${still} known, ${fresh} new`);
    code = ok ? 0 : 1;
  }
} catch (e) {
  console.log(`ENTRYSWEEP FAILED: ${(e as Error).message}`);
  code = nightly ? 0 : 1;
} finally {
  stop();
}
process.exit(code);
