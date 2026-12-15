// SPDX-License-Identifier: GPL-3.0-or-later
// On-device benchmark for measurement builds only (VITE_MEASURE=1, started with ?bench=1; see main.ts).
// Every case of tests/golden/bench.yaml goes through the real app path (Session.submit -> engine -> history item
// -> rendered result). The inputs are Giac text, not LaTeX typed on our keyboard (most of them, e.g. matrices
// and factor(), have no key yet), so the parser step is skipped; evaluation, tidy-up and drawing are the real ones.
// Output for tools/device_run.py: N62_BENCH case|summary lines in logcat, then the mark bench-done.
import raw from "../../tests/golden/bench.yaml";
import type { Session, HistoryItem } from "./state/session.svelte.ts";
import { mark } from "./marks.ts";
import { pct, r1, sleep } from "./benchMath.ts";
import { asGiac } from "./engine/library.ts";
import { kvSet, open as openStore } from "./state/storage.ts";

interface Case { id: string; input: string; expect?: string }
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** Enter -> result drawn, in ms; the item is the history entry it created. */
async function enter(session: Session, giac: string): Promise<{ ms: number; item: HistoryItem }> {
  const t0 = performance.now();
  const p = session.submit(giac, giac);
  if (!p) throw new Error("submit refused (engine busy?)");
  await p;
  await frame();
  const ms = performance.now() - t0;
  return { ms, item: session.cas[session.cas.length - 1] as HistoryItem };
}

/**
 * ?bench=defs: seed 200 definitions (150 values, 50 functions) into the persisted log, once. Then cold-start the app
 * (tools/device_run.py start): the engine-timings mark reports replayMs for them (docs/04 section 6.2, bar 50 ms).
 */
export async function runDefsBench(session: Session): Promise<void> {
  while (session.engineState === "starting") await sleep(20);
  session.setView("cas");
  for (let i = 1; i <= 150; i++) await enter(session, `dv${i}:=${i}/7+${i}`);
  for (let i = 1; i <= 50; i++) await enter(session, `df${i}(x):=x^2+${i}*x+sin(${i})`);
  await sleep(2000); // the log is saved to IndexedDB a moment after the last change
  mark("defs-seeded");
}

/** The 200 programs of G33's replay measurement (library.test.ts "200 library programs replay"): a library file. */
/** The 200 programs, as the file writes them. */
export function libraryBenchPrograms(): string[] {
  const out: string[] = [];
  for (let i = 1; i <= 200; i++) out.push(`lib${i}(a,b):={\n  local s,k;\n  s:=0;\n  for (k:=1;k<=b;k++) { s:=s+a^k/k; }\n  return s+${i};\n}`);
  return out;
}

/**
 * ?bench=library (A12): seed the 200 library programs into the persisted log, once, the way importLibrary defines them
 * (asGiac, then cas()). Then cold-start the app (tools/device_run.py start): replayMs is the library replay.
 */
export async function runLibraryBench(session: Session): Promise<void> {
  while (session.engineState === "starting") await sleep(20);
  session.setView("cas");
  // the file's programs as parseLibrary reads them (benchLibrary.test.ts checks the import defines the same log)
  for (const p of libraryBenchPrograms()) await enter(session, asGiac(p));
  await sleep(2000);
  mark("library-seeded");
}

/**
 * ?bench=kv (A203): what the store's open costs. 50 kvSet of a 2 kB value in a row, then 50 of open() alone, one at a
 * time; median and p95 of each. One untimed kvSet first makes the database.
 */
export async function runKvBench(session: Session): Promise<void> {
  while (session.engineState === "starting") await sleep(20);
  await sleep(3000); // the idle loads of the start are in
  const value = "x".repeat(2048);
  await kvSet("bench.kv", value);
  const time = async (run: () => Promise<unknown>): Promise<{ p50: number; p95: number; max: number }> => {
    const ms: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      await run();
      ms.push(performance.now() - t0);
    }
    return { p50: r1(pct(ms, 50)), p95: r1(pct(ms, 95)), max: r1(Math.max(...ms)) };
  };
  const set = await time(() => kvSet("bench.kv", value));
  const opened = await time(openStore);
  console.log(`N62_BENCH summary ${JSON.stringify({ bench: "kv", kvSet: set, open: opened })}`);
  mark("bench-done");
}

export async function runBench(session: Session): Promise<void> {
  const doc = raw as { cases: Case[] };
  while (session.engineState === "starting") await sleep(20);
  // History is persisted: start every run from an empty one so the runs are comparable.
  // ?bench=1&keep=1 keeps the persisted history (run twice to seed a full 200-entry history).
  if (!new URLSearchParams(location.search).has("keep")) {
    session.setView("home");
    await session.clearHistory();
    session.setView("cas");
    await session.clearHistory();
  }
  // ?bench=1&digits=N (1–30; docs/04 section 2.5): the digits setting for this run, set directly so a measurement
  // build can time 20 and 30 digits before Settings allows them. Not persisted.
  const digits = Number(new URLSearchParams(location.search).get("digits"));
  if (Number.isInteger(digits) && digits >= 1 && digits <= 30) session.settings.digits = digits;
  // ?bench=1&angle=deg: the angle mode for this run (A16 times DEG as well as RAD). Not persisted.
  const angle = new URLSearchParams(location.search).get("angle");
  if (angle === "deg" || angle === "rad") session.settings.angle = angle;
  session.setView("cas");
  const first: number[] = [];
  const errors: string[] = [];
  const mismatches: string[] = [];
  for (const c of doc.cases) {
    const a = await enter(session, c.input);
    const b = await enter(session, c.input);
    first.push(a.ms);
    if (a.item.status !== "done") errors.push(c.id);
    console.log(`N62_BENCH case ${JSON.stringify({ id: c.id, ok: a.item.status === "done", firstMs: r1(a.ms), rtMs: r1(a.ms), warmMs: r1(b.ms) })}`);
  }
  // Cancel: a long CAS job, cancelled after 300 ms; history and the variable must survive.
  const cancels: number[] = [];
  let after = "";
  for (let i = 0; i < 5; i++) {
    await enter(session, "pasvar:=7");
    const long = session.submit("long", "ifactor(nextprime(10^45)*nextprime(10^46))");
    await sleep(300);
    const t0 = performance.now();
    await session.cancel();
    await long;
    await frame();
    cancels.push(performance.now() - t0);
    const r = await enter(session, "pasvar*6");
    after = r.item.text;
  }
  const histOk = session.cas.some((i) => i.status === "cancelled") && session.cas.some((i) => i.status === "done");
  const summary = {
    n: doc.cases.length,
    digits: session.settings.digits,
    firstP50: r1(pct(first, 50)), firstP95: r1(pct(first, 95)), firstMax: r1(Math.max(...first)),
    cancelToReadyMs: r1(pct(cancels, 50)), cancelAll: cancels.map(r1), varAfterReplay: after, historyIntact: histOk,
    errors, mismatches,
  };
  console.log(`N62_BENCH summary ${JSON.stringify(summary)}`);
  mark("bench-done");
}
