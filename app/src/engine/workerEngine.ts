// SPDX-License-Identifier: GPL-3.0-or-later
// MathEngine backed by giac.worker.ts. State that must survive a Cancel or a relaunch (variable and function
// definitions) is logged here, outside the worker, stored, and replayed into a fresh worker (D2; docs/04 section 6.2).
import type { Request, Response } from "./protocol.ts";
import { applyDefChanges, type DefChange, type DefEntry } from "./defs.ts";
import {
  EngineCancelled,
  EngineCrashError,
  EngineLoadError,
  EngineMemoryError,
  type CasResult,
  type AnalysisRequest,
  type AnalysisResult,
  type CasSettings,
  type SolveOutcome,
  type SolveRequest,
  type TableRequest,
  type EngineTimings,
  type EvalResult,
  type HomeResult,
  type HomeSettings,
  type MathEngine,
} from "./types.ts";
import type { FormulaResult, Quantity, UnitCheck, UnitDims, UnitError, UnitJob } from "../units/types.ts";
import type { ConstTable } from "./constUnc.ts";
import type { ChipFactsTable } from "./chipFacts.ts";
import { enEngineShown } from "../i18n/enEngine.ts"; // the app's part: this file is in the start chunk (G223)
import { failedFacts } from "./trust.ts";

/** The part of a Worker that WorkerEngine uses (lets tests drive it without a browser). */
export interface WorkerLike {
  postMessage(msg: Request): void;
  terminate(): void;
  onmessage: ((ev: { data: Response }) => void) | null;
  onerror: ((ev: { message?: string }) => void) | null;
}

/** Where the definitions log is kept between launches (the app: IndexedDB key `defs`). */
export interface DefsStore {
  load(): Promise<unknown>;
  /** May return the write's promise (A123: `defsWritten` waits for it). */
  save(log: readonly DefEntry[]): void | Promise<unknown>;
  /** G19: starts that ran a replay of the log and never got ready (0 when absent). Written before a replay, cleared
   *  once ready, so a crash that kills the whole app counts too; a load failure takes its start back (G327). */
  loadStarts?(): Promise<number>;
  saveStarts?(n: number): void;
}

/** Failed starts of the log after which the stored log is left out of the replay (G19), and failed starts of any kind
 *  after which the engine is not started again unless the next one would be the log's (G318, G327). */
export const MAX_FAILED_STARTS = 2;

export interface WorkerEngineOptions {
  /** Base URL under which `engine/giac.mjs` is served (Vite's BASE_URL by default). */
  baseUrl?: string;
  /** A stand-in gets no compiled wasm (G863). */
  createWorker?: () => WorkerLike;
  /** Keeps the definitions across launches; without it they last until the page closes. */
  defs?: DefsStore;
}

/** G185 (F62): a Home or unit-view call that has not answered this long after the worker reached it is stopped: the
 *  worker is restarted on Cancel's path and the call answers Home's time-out. Some Giac calls never look at the
 *  interrupt (MPFR reducing sin(cosh(10!))'s argument), so neither Home's step budget nor Giac's clock stops them. The
 *  larger of 4 s and 8 × the slowest Home Enter that finishes (tools/probes/home-slowest.ts on the 8× fast clock: 228 ms,
 *  so 1.83 s on the Tab One); Opus pass 86, decisions.md "Time limits". Kept here, not in homeEval.ts (start chunk). */
export const HOME_WATCHDOG_MS = 4000;

/** How long the first calls wait for the stored definitions before the engine starts without them (a blocked store). */
export const DEFS_LOAD_TIMEOUT_MS = 3000;

/** `arm`: the watchdog of a call under it (post), started once the call is the oldest one the worker has not answered. */
type Pending = { resolve: (r: Response) => void; reject: (e: Error) => void; arm?: (() => void) | undefined };
type RequestBody = Request extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Vite's BASE_URL made absolute against the page: with `base: "./"` a relative base would
 *  otherwise resolve against the worker script's own folder (assets/). */
function defaultBaseUrl(): string {
  const base = import.meta.env?.BASE_URL ?? "/";
  return typeof location === "undefined" ? base : new URL(base, location.href).href;
}

function defaultWorker(): WorkerLike {
  return new Worker(new URL("./giac.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;
}

/** G863 (A294): the wasm fetched and compiled by the page as the app starts, before the first frame, which holds the
 *  requests a worker makes while it is late. Undefined when that fails: the worker then fetches its own. */
async function compileWasm(url: string): Promise<WebAssembly.Module | undefined> {
  try {
    return await WebAssembly.compileStreaming(fetch(url));
  } catch {
    return undefined;
  }
}

/** Home's time-out result (homeEval.ts `failed` with Giac's interrupt): the row shows `error.timeout`. */
const timedOut = (text = enEngineShown["error.timeout"]): HomeResult =>
  ({ ok: false, display: text, path: "exact", approximate: true, exactMs: 0, totalMs: HOME_WATCHDOG_MS, error: "timeout", full: text, facts: failedFacts() });

export class WorkerEngine implements MathEngine {
  private worker!: WorkerLike;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private log: DefEntry[] = [];
  private readyPromise!: Promise<EngineTimings>;
  private readonly baseUrl: string;
  private readonly createWorker: () => WorkerLike;
  private readonly store: DefsStore | undefined;
  /** G863: the page's compiled wasm, kept for every restart. */
  private readonly module: ReturnType<typeof compileWasm> | undefined;
  /** The page's module promise has settled (compiled, or failed). */
  private moduleSettled = false;
  /** The messages for a worker that waits for the module, its `init` first; null once they went out. */
  private held: Request[] | null = null;
  /** Saving is on once the stored log was read (a store that timed out is never overwritten with a partial log). */
  private storeOk = false;
  /** The last write of the log (A123), failures swallowed: what `defsWritten` waits for. */
  private lastWrite: Promise<void> = Promise.resolve();
  /** Settles once the stored definitions were read and sent to the worker; every call is posted after it. */
  private readonly gate: Promise<void>;
  private gateOpen = false;
  /** Counts stops (Cancel, crash): a call still waiting for the gate when one comes is rejected like a posted one. */
  private generation = 0;
  private stopError: Error = new EngineCancelled();
  /** The replay of the stored definitions on first launch (part of the first ready()). */
  private defined: Promise<number> = Promise.resolve(0);
  /** G318: failed starts since the last ready, the stored ones included (memory). */
  private attempts = 0;
  /** G19: those of them that ran the log, not a load failure (G327) nor a start with no log: the stored count, which
   *  holds one more while a replay runs. */
  private logFails = 0;
  /** The current worker has finished its replay. */
  private reached = false;
  /** The first launch's replay (the `define` message) is still the one that decides "ready". */
  private firstPending = true;
  /** G19: entries of the stored log left out because their replay stopped the engine; still stored, still listed. */
  private skipped: DefEntry[] = [];
  private safe: { skipped: number } | undefined;

  constructor(opts: WorkerEngineOptions = {}) {
    this.baseUrl = opts.baseUrl ?? defaultBaseUrl();
    this.createWorker = opts.createWorker ?? defaultWorker;
    this.store = opts.defs;
    if (!opts.createWorker) this.module = compileWasm(`${this.baseUrl}engine/${__GIAC_WASM__}`).finally(() => void (this.moduleSettled = true));
    // The worker starts at once (the wasm loads while the store is read); the stored definitions follow as their own
    // message, posted before any call (calls wait for the gate, and this callback is the gate's first).
    this.start();
    const first = this.readyPromise;
    this.gate = this.loadStored().then((stored) => {
      this.gateOpen = true;
      // No replay to wait for (nothing stored, or a safe start): the first worker being ready is the whole start.
      const noReplay = () => (this.defined = first.then(() => (this.reach(), 0)));
      if (!stored.length) return void noReplay();
      if (this.logFails >= MAX_FAILED_STARTS) {
        this.leaveOut(stored);
        noReplay();
        return;
      }
      this.log = applyDefChanges(this.log, stored.map((e) => ({ set: e })));
      // G327: two starts that failed before the store answered stopped the engine (G318): no replay runs, none is counted
      if (this.attempts - this.logFails < MAX_FAILED_STARTS) this.writeStarts(true);
      this.defined = this.post({ type: "define", defs: stored }).then((r) => {
        if (r.type !== "defined") return 0;
        // G46: stored values the engine read again (angleMigration.ts) are kept and stored in their new form
        this.keep(r.defs);
        return r.replayMs;
      });
      this.defined.then(() => this.reach(), () => {});
    });
    this.readyPromise = Promise.all([first, this.gate.then(() => this.defined)]).then(([t, ms]) => ({
      ...t,
      ...(this.safe ? { safeStart: this.safe } : {}),
      replayMs: t.replayMs + ms,
      readyMs: Math.max(t.readyMs, performance.now() - this.startedAt),
    }));
    this.readyPromise.catch(() => {});
  }

  private startedAt = 0;

  private async loadStored(): Promise<DefEntry[]> {
    if (!this.store) return [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => (timer = setTimeout(() => resolve("timeout"), DEFS_LOAD_TIMEOUT_MS)));
    try {
      const x = await Promise.race([Promise.all([this.store.load(), this.store.loadStarts?.() ?? 0, import("./defsCheck.ts")]), timeout]); // (the load check is fetched while the store is read, R782)
      if (x === "timeout") return [];
      const defs = x[2].validDefs(x[0]);
      // a check chunk that fails to load lands in the catch before here: the store stays unwritten (a write would replace the whole stored log)
      this.storeOk = true;
      this.attempts += this.logFails = typeof x[1] === "number" && x[1] > 0 ? Math.trunc(x[1]) : 0;
      return defs;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  /** Applies what a call defined to the log, and stores it. Public for code that loads later and posts its own
   *  requests (R59, calc/library.ts), so nothing of it is in the start chunk. */
  keep(changes: readonly DefChange[]): void {
    if (!changes.length) return;
    this.log = applyDefChanges(this.log, changes);
    // a purge reaches the entries a safe start left out too, or stored() would bring the name back (G19)
    const purges = changes.filter((c) => "purge" in c);
    if (this.skipped.length && purges.length) this.skipped = applyDefChanges(this.skipped, purges);
    if (this.storeOk && this.store) this.lastWrite = Promise.resolve(this.store.save(this.stored())).then(() => {}, () => {});
  }

  /** Resolves once the last write of the definitions log has finished, whether it succeeded or not (A123: a core-case
   *  relaunch must not stop the app before `defs` is on the store). At once with no store or nothing written. */
  defsWritten(): Promise<void> {
    return this.lastWrite;
  }

  /** The log as stored: what is live plus what a safe start left out (G19). */
  private stored(): readonly DefEntry[] {
    return this.skipped.length ? applyDefChanges(this.skipped, this.log.map((e) => ({ set: e }))) : this.log;
  }

  /** G19's count to the store: the log's failed starts, and the replay that begins (`running`), before it runs. */
  private writeStarts(running: boolean): void {
    if (this.storeOk) this.store?.saveStarts?.(this.logFails + +running);
  }

  /** The replay finished: the engine is ready with its log. A log was counted as running when it began. */
  private reach(): void {
    this.reached = true;
    if (this.attempts || this.log.length) {
      this.attempts = this.logFails = 0;
      this.writeStarts(false);
    }
  }

  /** Starts without these entries: they stay in the store and in definitions(), and are said to be skipped. */
  private leaveOut(entries: readonly DefEntry[]): void {
    this.skipped = [...entries];
    this.log = [];
    this.safe = { skipped: entries.length };
  }

  /** Resolves when the engine is ready. A start that a crash replaced (G19) is waited for in its place. */
  async ready(): Promise<EngineTimings> {
    for (;;) {
      const p = this.readyPromise;
      try {
        return await p;
      } catch (e) {
        if (this.readyPromise === p) throw e;
      }
    }
  }

  home(input: string, settings: HomeSettings, consts?: ConstTable, chips?: ChipFactsTable, valueOnly?: boolean, src?: string): Promise<HomeResult> {
    return this.enter<HomeResult>({ type: "home", input, settings, valueOnly, consts, chips, src }, timedOut());
  }

  cas(input: string, settings: CasSettings, src?: string, lent?: ChipFactsTable): Promise<CasResult> {
    return this.enter<CasResult>({ type: "cas", input, settings, src, lent });
  }

  /** An entered line, Home's or CAS's: what it defined goes to the log, its result to the caller. */
  private async enter<R>(body: Extract<RequestBody, { type: "home" | "cas" }>, late?: HomeResult): Promise<R> {
    const r = await this.ask(body, late);
    this.keep(r.defs);
    return r.result as R;
  }

  async solve(req: SolveRequest, settings: HomeSettings): Promise<SolveOutcome> {
    return (await this.ask({ type: "solve", req, settings })).result;
  }

  async unknowns(equations: string[]): Promise<string[]> {
    return (await this.ask({ type: "unknowns", equations })).result;
  }

  async analyze(req: AnalysisRequest, settings: HomeSettings): Promise<AnalysisResult> {
    return (await this.ask({ type: "analyze", req, settings })).result;
  }

  async table(req: TableRequest, settings: HomeSettings): Promise<HomeResult[][]> {
    return (await this.ask({ type: "table", req, settings })).result;
  }

  async units(job: UnitJob, settings: HomeSettings): Promise<Quantity | FormulaResult | UnitCheck | UnitError> {
    return (await this.ask({ type: "units", job, settings }, { error: "engine", detail: "timeout" })).result;
  }

  async unitDims(equations: string[], unknowns: string[]): Promise<UnitDims> {
    return (await this.ask({ type: "unitDims", equations, unknowns })).result;
  }

  /** A call whose answer has the type `want` (the request's own but for eval's "result"). `late`: the result it gives
   *  when the watchdog stops it (G185, post). */
  private async ask<T extends RequestBody, W extends string = T["type"]>(body: T, late?: HomeResult | UnitError, want = body.type as W): Promise<Extract<Response, { type: W }>> {
    const r = await this.call(body, late && ({ id: 0, type: body.type, result: late, defs: [] } as Response));
    if (r.type !== want) throw new Error(`unexpected ${r.type}`);
    return r as Extract<Response, { type: W }>;
  }

  async eval(input: string): Promise<EvalResult> {
    const r = await this.ask({ type: "eval", input }, undefined, "result");
    this.keep(r.defs);
    return { output: r.output, ok: r.ok, engineMs: r.engineMs };
  }

  cancel(): Promise<EngineTimings> {
    this.restart(new EngineCancelled());
    return this.readyPromise;
  }

  dispose(): void {
    this.stop(new EngineCancelled());
  }

  /** The definitions log, once the stored one has been read (Vars, Find's live items, docs/04 3.4). */
  async definitions(): Promise<readonly DefEntry[]> {
    await this.gate;
    return this.stored();
  }

  private stop(err: Error): void {
    this.generation++;
    this.firstPending = false;
    this.held = null;
    this.stopError = err;
    // (the old worker's handlers stay: onerror checks it is the current worker, and a reply finds no pending id, the
    // ids being new for every request; G318 took the two lines out for the start chunk's pin)
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
  }

  /** A Cancel, or the worker died (`crash`: an error event, or a fatal reply marked dead): a clean worker takes its
   *  place and replays the log, counted in the store before it runs. A Cancel during the start is the same attempt, not
   *  a new one. A crash before ready is a failed start (`attempts`). G19: one with the log in it is the log's
   *  (`logFails`); the second leaves the stored log out. G327: a load failure (a wasm or worker script that did not
   *  arrive) is never the log's, nor is a start with no log. G318: the second failed start since the last ready that
   *  is not the log's starts no worker but a stand-in that stops every request with `err`, so ready() and every call
   *  reject with it, until a Cancel starts one fresh attempt; the store keeps the log's count alone. */
  private restart(err: Error, crash?: boolean): void {
    const failed = crash && !this.reached;
    const logs = failed && !(err instanceof EngineLoadError) && this.log.length > 0;
    if (failed) this.attempts++;
    if (logs) this.logFails++;
    const stuck = failed && !logs && this.attempts >= MAX_FAILED_STARTS;
    this.stop(err);
    if (logs && this.logFails >= MAX_FAILED_STARTS) this.leaveOut(this.stored());
    if (this.log.length) this.writeStarts(!stuck);
    this.start(stuck ? ({ postMessage: () => this.stop(err), terminate() {} } as unknown as WorkerLike) : undefined, stuck);
  }

  private start(w = this.createWorker(), standIn = false): void {
    const t0 = performance.now();
    const first = !this.worker;
    this.startedAt = t0;
    this.worker = w;
    this.reached = false;
    w.onmessage = (ev) => {
      const p = this.pending.get(ev.data.id);
      if (!p) return;
      this.pending.delete(ev.data.id);
      if (ev.data.type === "fatal") {
        // G24: the heap only grows, and an aborted module is dead; G183: so is one a trap unwound: reject the call and
        // start a clean worker, which replays the log. A fatal reply not marked dead keeps the worker.
        const { dead, message } = ev.data;
        const Failure = dead === "crash" ? EngineCrashError : dead === "load" ? EngineLoadError : dead ? EngineMemoryError : Error;
        p.reject(new Failure(message));
        if (dead && this.worker === w) this.restart(new Failure(message), true);
      } else p.resolve(ev.data);
      this.reachNext();
    };
    // A crash (e.g. out of memory) rejects what is pending and takes the same restart + replay path as Cancel. G318:
    // before ready it is a load error (a worker script that is gone: no message; a browser without module workers)
    // unless its text names memory (`out of memory`, `Cannot enlarge memory`, `could not allocate memory`). A failed
    // init is classed in the worker (dead.ts startDead); this is the start chunk's short form of its namesMemory, held
    // to startDead's cases by workerEngine.startcap.test.ts with the differences named (ONERROR_DIFFERS).
    w.onerror = (ev) => {
      if (this.worker === w) this.restart(new (this.reached || ev.message?.includes("memory") ? EngineMemoryError : EngineLoadError)(ev.message), true);
    };
    let waited = 0; // G863: for the module, part of instantiateMs
    // Only the first start waits for a module that is still coming (its way out is the user's Cancel). A restart before
    // it settles (a stalled fetch) posts init at once without it: the worker fetches its own, as after a failed fetch.
    const held: Request[] | null = (this.held = this.module && !standIn && (first || this.moduleSettled) ? [] : null);
    if (held)
      void this.module!.then((module) => {
        if (this.held !== held) return; // stopped since
        this.held = null;
        waited = performance.now() - t0;
        const [init, ...rest] = held;
        w.postMessage({ ...init!, module } as Request);
        for (const m of rest) w.postMessage(m);
      });
    this.readyPromise = this.post({ type: "init", baseUrl: this.baseUrl, replay: [...this.log] }).then((r) => {
      if (r.type !== "ready") throw new Error(`unexpected ${r.type}`);
      if (!this.firstPending) this.reach();
      return { ...(this.safe ? { safeStart: this.safe } : {}), instantiateMs: waited + r.instantiateMs, initMs: r.initMs, replayMs: r.replayMs, readyMs: performance.now() - t0 };
    });
    // Callers observe failures through ready() or their own call; avoid an unhandled rejection here.
    this.readyPromise.catch(() => {});
  }

  /** A request, posted once the stored definitions have gone to the worker (at once when they have). Public for code
   *  that loads later (R59, calc/library.ts). */
  call(body: RequestBody, late?: Response): Promise<Response> {
    if (this.gateOpen) return this.post(body, late);
    const gen = this.generation;
    return this.gate.then(() => {
      if (gen !== this.generation) throw this.stopError;
      return this.post(body, late);
    });
  }

  /** A request, posted now (init, and the stored definitions themselves). G185, G185f2: with `late` (Home and the unit
   *  view) it is under the watchdog, counted from when the worker reaches it: the worker runs one message at a time, in
   *  order (host.ts), so that is once every request posted to it before this one has answered, init and the stored
   *  definitions included (the start and the replay are not the call's, nor a library import it waits behind, R59). At
   *  HOME_WATCHDOG_MS the call answers `late` and the worker restarts as on Cancel. A timer whose call has answered, or
   *  was ended by a Cancel or a crash (pending emptied), finds it gone and does nothing; so a new Enter, which the session
   *  sends only once the last one answered (session.busy), meets no old limit. */
  private post(body: RequestBody, late?: Response): Promise<Response> {
    const id = this.nextId++;
    return new Promise<Response>((resolve, reject) => {
      const arm = late && (() => setTimeout(() => this.pending.delete(id) && (resolve(late), this.cancel()), HOME_WATCHDOG_MS));
      this.pending.set(id, { resolve, reject, arm });
      const msg = { ...body, id } as Request;
      if (this.held) this.held.push(msg);
      else this.worker.postMessage(msg);
      this.reachNext();
    });
  }

  /** Starts the watchdog of the call the worker works on now: the oldest one pending (a Map keeps the posting order). */
  private reachNext(): void {
    const head = this.pending.values().next().value;
    if (!head?.arm) return;
    const arm = head.arm;
    head.arm = undefined;
    arm();
  }
}
