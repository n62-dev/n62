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
// Environment: PW_PORT (default: a free port), GIAC_OUT (the engine to serve), ENTRYSWEEP_URL (a server already running: no own server).
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "@playwright/test";
import { open } from "../test/helpers.ts";
import { generate } from "../test/entrysweep/gen.ts";
import { compare, failureLine, gateScope, loadKnown, runnerOf, sweep } from "../test/entrysweep/runner.ts";
import { GATE_SEED } from "../test/entrysweep/gate.ts";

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
  const r = runnerOf(page);
  await open(page, args.includes("--fake") ? "engine=fake" : "");
  if (nightly) console.log(`ENTRYSWEEP SEED ${seed} (repeat: node scripts/entrysweep.ts --nightly --seed ${seed} --count ${count})`);
  const seqs = generate(seed, count);
  const t0 = performance.now();
  const { failures, runs } = await sweep(r, seqs, nightly ? undefined : (f) => console.log(`  ${failureLine(f)}`), t0 + seconds * 1000);
  const secs = (performance.now() - t0) / 1000;
  await browser.close();
  const known = loadKnown();
  // (the gate's seed: the rows whose `gate` index it ran, as the spec asks; a nightly run or another seed asks for none)
  const c = compare(failures, known, nightly ? () => false : gateScope(seed, GATE_SEED, runs));
  if (nightly) {
    for (const f of c.fresh) console.log(`FINDING ${failureLine(f)}`);
    for (const l of c.lines) if (l.startsWith("NEW")) console.log(`  entrysweep ${l}`);
    console.log(`entrysweep: ${runs} runs, ${c.still} known, ${c.fresh.length} new (seed ${seed})`);
    console.log(`ENTRYSWEEP NIGHTLY: ${failures.length} failures (${c.fresh.length} not in the known files); ${runs} runs of ${seqs.length} sequences (seed ${seed}), ${secs.toFixed(1)} s`);
  } else {
    for (const l of c.lines) console.log(`  entrysweep ${l}`);
    console.log(`${c.ok ? "ENTRYSWEEP PASSED" : "ENTRYSWEEP FAILED"}: ${runs} runs of ${seqs.length} sequences (seed ${seed}), ${secs.toFixed(1)} s; ${c.still} known, ${c.fresh.length} new`);
    code = c.ok ? 0 : 1;
  }
} catch (e) {
  console.log(`ENTRYSWEEP FAILED: ${(e as Error).message}`);
  code = nightly ? 0 : 1;
} finally {
  stop();
}
process.exit(code);
