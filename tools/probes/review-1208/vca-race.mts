// SPDX-License-Identifier: GPL-3.0-or-later
// Night review 2026-12-08, verifier of ca-9: the two chains that start at engine ready, in the session's order
// (state/session.svelte.ts:215-221 and :451-457), on the real modules: (A) import namesStart.ts, then startNames(session)
// (state/namesStart.ts:17-25: calc.ready(), import nameStore.ts, start); (B) refreshNames (calc.names()), then the
// waiting Enter's allocation as calc/engine.ts:97-98 and state/jobRun.ts:20-21 make it (item chunk already in, then
// import nameStore.ts, then allocate). The stored registry says ΔT ↔ DeltaT and the log holds DeltaT. The kv read and
// the worker's free test take a timer each (IndexedDB and the worker are not microtasks). Mode "cold": namesStart.ts is
// not loaded yet at ready (its own chunk); mode "warm": it was loaded before (as when the item chunk, which imports it
// statically, came in with the Enter). The answer printed is the engine name the Enter's ΔT gets.
//   env -C <worktree>/app npx tsx <this file> cold|warm
const root = "../../../app/src";
const mode = process.argv[2] ?? "cold";
const { fakeKv } = await import(`${root}/state/fakeKv.ts`);
if (mode === "warm") await import(`${root}/state/namesStart.ts`);

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));
let readyNow!: () => void;
const ready = new Promise<void>((r) => (readyNow = r));
const inner = fakeKv([["names", [{ display: "ΔT", engine: "DeltaT" }]]]);
const kv = { ...inner, get: async (k: string) => (await tick(2), inner.get(k)), set: (k: string, v: unknown) => inner.set(k, v) };
const engine = { call: async (req: { names: string[] }) => (await tick(5), { type: "giacFree", result: req.names.map(() => true) }) };
const calc = { ready: () => ready, names: async () => [{ name: "DeltaT", kind: "var" }], engine };
const session = { calc, kv, userNames: [] as unknown[] };
const ours = (): boolean => false;

const startA = ready.then(() => import(`${root}/state/namesStart.ts`).then((m) => m.startNames(session as never)));
const enterB = ready
  .then(async () => { session.userNames = await calc.names(); }) // refreshNames
  .then(() => Promise.resolve({}).then(() => import(`${root}/state/nameStore.ts`)).then((m) => m.allocate(calc as never, "ΔT", ours)));
readyNow();
const [a] = await Promise.all([enterB, startA]);
console.log(`${mode}: the Enter's ΔT is allocated`, JSON.stringify(a));
