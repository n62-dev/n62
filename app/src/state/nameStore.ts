// SPDX-License-Identifier: GPL-3.0-or-later
// G394: the session's name registry, stored under `names` (state/names.ts) and handed to G393's module (engine/nameRegistry.ts
// setNames) at load and after every commit. At start, once the engine has replayed the definitions: the record is read,
// or seeded from old data when there is none (the DATA_VERSION 8 step, or a restored backup made before it); then every
// pair is checked again with Giac's free test, and one Giac now reads as its own (an unstored name that is not free, a
// stored one whose value is no longer the user's) is drawn "⚠ X is now Giac's own name" in Vars and refused on read
// (setOwned). R356: a line's new name tokens are allocated at Enter and held before its job (state/jobRun.ts); after a
// row, the stored names it left join by the seed's rule. R1001: only a store or a definition keeps a pair: a pair a row only
// reads is held for the page (its job and its drawing) and never written to `names`, so a row that stores nothing leaves the
// backup's part as it was; R1001f1: at a start (a relaunch, a restore) the pairs the stored history's rows read are held
// again, so Copy and the export of an old row write its display. A lazy chunk: the session loads it once the engine is ready.
import type { Calc, UserName } from "../calc/port.ts";
import type { MathEngine } from "../engine/types.ts";
import type { WorkerEngine } from "../engine/workerEngine.ts";
import { allocate as allocatePure, displayOf, MAX_SPELLED, MAX_TRIES, NameTable, ownedNote, ownedNotes, setNames, setOwned, spell, type Allocation, type NamePair } from "../engine/nameRegistry.ts";
import { dataText } from "../i18n/enData.ts";
import { functionsIn, leadingName, namesIn, wholeCall } from "../engine/giacPrint.ts";
import type { Kv } from "./storage.ts";
import { namesOk, NAMES_KEY, SEED_KEYS, seedPairs, seedSources, type NamesRecord, type SeedSources } from "./names.ts";

/** The pairs commit adds to `t` (a display it holds is kept; a Greek display whose engine name is a plain pair's is its
 *  alias; past MAX_SPELLED a spelled one is left out); `t` itself when none joins. */
function grow(t: NameTable, pairs: readonly NamePair[]): NameTable {
  for (const p of pairs) {
    if (t.byDisplay.has(p.display)) continue;
    const owner = t.byEngine.get(p.engine);
    const spelled = p.display !== p.engine;
    if (spelled && t.spelled >= MAX_SPELLED) continue;
    if (owner === undefined && !p.alias) t = t.add({ display: p.display, engine: p.engine });
    else if (owner === p.engine && spelled) t = t.add({ display: p.display, engine: p.engine, alias: true });
  }
  return t;
}

/** The engine's free test (one call for all names). An engine without a worker (the fake engine) holds every name free. */
export type FreeTest = (names: readonly string[]) => Promise<boolean[]>;

/** The worker's `giacFree` request on `engine` (engine/giacFree.ts); every name free where there is no worker. */
export function freeTestOf(engine: MathEngine | undefined): FreeTest {
  return async (names) => {
    if (names.length === 0) return [];
    if (!engine || !("call" in engine)) return names.map(() => true);
    const r = await (engine as WorkerEngine).call({ type: "giacFree", names: [...names] });
    if (r.type !== "giacFree") throw new Error(`unexpected ${r.type}`);
    return r.result;
  };
}

/** The seed's free test, asked once for all its plain names. */
async function seeded(src: SeedSources, free: FreeTest): Promise<NamePair[]> {
  const asked = [...new Set(src.plain)];
  const answers = await free(asked);
  const by = new Map(asked.map((n, k) => [n, answers[k] === true]));
  return seedPairs(src, (names) => names.map((n) => by.get(n) === true));
}

/** The registry of this session and where it is stored. */
class NameStore {
  table = new NameTable();
  private kv: Kv | undefined;
  /** R993: fails closed (no name is free) while no engine has answered. */
  private free: FreeTest = async (names) => names.map(() => false);
  private opened: () => void = () => undefined;
  /** Settles once the start's first try at reading (or seeding) and checking the registry ended, failed or not (R993: from the
   *  page's start; a row's allocation and names wait for it). */
  readonly started: Promise<void> = new Promise((r) => (this.opened = r));
  /** The table was read or seeded (a failed seed is asked again); the re-check answered. */
  private read = false;
  private checked = false;
  /** R1001: the displays of the table held for the page only (a row read them; no store or definition kept them). */
  private held = new Set<string>();
  private trying: Promise<void> | undefined;

  /** Read (or seed) the registry, hand it to the drawers, check every pair against Giac. */
  start(kv: Kv, free: FreeTest): Promise<void> {
    this.kv = kv;
    this.free = free;
    this.read = this.checked = false; // (once per page; a test starts it again on another store)
    return this.settle();
  }

  /** R993: the start's read and re-check, asked again while one has not answered (a Cancel or a worker crash rejects the free
   *  test): the table as read stays, and the next job asks again (state/jobRun.ts). Never rejects. */
  settle(): Promise<void> {
    if (!this.kv || this.checked) return this.started;
    // in the commits' order: a retried seed never overwrites a commit's table, nor a commit the seed's
    const run = (): Promise<void> => this.load().then(() => void (this.checked = true), () => undefined);
    return (this.trying ??= (this.commits = this.commits.then(run, run)).finally(() => {
      this.trying = undefined;
      this.opened();
    }));
  }

  /** R993: the engine never got ready: the start's waiters go on, and an allocation fails (our own line, never a wait). */
  unavailable(): void {
    if (this.kv) return;
    this.free = () => Promise.reject(new Error("no engine"));
    this.opened();
  }

  private async load(): Promise<void> {
    if (!this.read) {
      const kv = this.kv as Kv;
      const rec = await kv.get<NamesRecord>(NAMES_KEY);
      let pairs: NamePair[];
      if (Array.isArray(rec) && namesOk(rec)) pairs = rec;
      else {
        // the step (DATA_VERSION 8) or a restored backup made before it: seed from what old data reaches, and keep it
        const parts: Record<string, unknown> = {};
        for (const k of SEED_KEYS) parts[k] = await kv.get(k);
        pairs = await seeded(seedSources(parts), this.free);
        await kv.set(NAMES_KEY, pairs);
      }
      this.held.clear();
      this.hand(new NameTable(pairs));
      await this.holdHistory(kv);
      this.read = true;
    }
    await this.recheck();
  }

  /** R1001f1: the pairs the stored history's rows read (noteRow's rule over the history key), held for the page again and
   *  never written: each engine name free, a Greek group's too (one Giac holds now is not held, so no note refuses it). */
  private async holdHistory(kv: Kv): Promise<void> {
    const src = seedSources({ history: await kv.get("history") });
    const t = this.table;
    const fresh: SeedSources = {
      stored: [],
      plain: src.plain.filter((n) => !t.byDisplay.has(n) && !t.byEngine.has(n)),
      greek: src.greek.filter((g) => !t.byDisplay.has(g.display)),
    };
    if (fresh.plain.length + fresh.greek.length === 0) return;
    // a Greek group whose engine name is already a plain pair's is that pair's alias (seedPairs needs the plain name)
    const plainOf = fresh.greek.map((g) => g.engine).filter((e) => t.byEngine.get(e) === e);
    const asked = [...new Set([...fresh.plain, ...fresh.greek.map((g) => g.engine)])];
    const answers = await this.free(asked);
    const by = new Map(asked.map((n, k) => [n, answers[k] === true]));
    const isFree = (n: string): boolean => by.get(n) === true;
    const grown = grow(t, seedPairs({ ...fresh, stored: plainOf }, (ns) => ns.map(isFree)).filter((p) => isFree(p.engine)));
    for (const p of grown.pairs) if (!t.byDisplay.has(p.display)) this.held.add(p.display);
    this.hand(grown);
  }

  /** The re-check: each pair's engine name, free or the user's own, else Giac's now. */
  async recheck(): Promise<void> {
    const engines = [...this.table.byEngine.keys()];
    const free = await this.free(engines);
    setOwned(new Map(engines.filter((_, k) => free[k] !== true).map((e) => [e, dataText("names.giacOwn", { name: displayOf(e, this.table) })])));
  }

  private hand(table: NameTable): void {
    this.table = table;
    setNames(table);
  }

  /** Add `pairs` (a store's, a definition's, a slot's) and store the registry: a display it holds is kept (one held for the
   *  page only is stored now, R1001); a Greek display whose engine name is a plain pair's is its alias; past the cap a spelled
   *  one is left out. `hold` (R1001: a row's pairs before its job, the names a row only reads): added to the table for the
   *  page's jobs and drawing, never written to `names`. */
  commit(pairs: readonly NamePair[], hold = false): Promise<void> {
    // one at a time: a commit waits for Giac's free test, and the next one builds on the table it leaves
    const run = (): Promise<void> => this.commitNow(pairs, hold);
    return (this.commits = this.commits.then(run, run));
  }
  private commits: Promise<void> = Promise.resolve();

  /** R370: a Function slot cleared: its plain pair (`F1`↔`F1`) leaves the registry and the store, in the commits' order. A
   *  pair spelled differently is never dropped (an old row may read it); a name it does not hold changes nothing. */
  drop(name: string): Promise<void> {
    const run = async (): Promise<void> => {
      if (this.table.byDisplay.get(name) !== name || this.table.byEngine.get(name) !== name) return;
      this.held.delete(name);
      this.hand(new NameTable(this.table.pairs.filter((p) => p.engine !== name)));
      await this.write();
    };
    return (this.commits = this.commits.then(run, run));
  }

  /** The table without the pairs held for the page (an alias kept keeps its plain pair), written to `names`. */
  private async write(): Promise<void> {
    const plains = new Set(this.table.pairs.filter((p) => p.alias && !this.held.has(p.display)).map((p) => p.engine));
    for (const p of this.table.pairs) if (!p.alias && plains.has(p.engine)) this.held.delete(p.display);
    // (R993: unread, the seed asked again reads old data, as at a start)
    if (this.read) await this.kv?.set(NAMES_KEY, this.table.pairs.filter((p) => !this.held.has(p.display)));
  }

  private async commitNow(pairs: readonly NamePair[], hold: boolean): Promise<void> {
    // R1001: a pair the page held is kept now, as it stands in the table
    const kept = hold ? [] : pairs.filter((p) => this.held.has(p.display) && this.table.byDisplay.get(p.display) === p.engine);
    for (const p of kept) this.held.delete(p.display);
    const t = grow(this.table, pairs);
    if (t === this.table) return kept.length ? this.write() : undefined;
    // the free test of each new pair's engine name, as the start's re-check asks it: a Greek group joins with no test of
    // its own (seedPairs), and one Giac holds (`\operatorname{\beta d}`: betad) is refused on read from now on, as after a
    // relaunch, never read as Giac's value
    const added = [...new Set(t.pairs.filter((p) => !this.table.byDisplay.has(p.display)).map((p) => p.engine))];
    const free = await this.free(added);
    const taken = added.filter((_, k) => free[k] !== true);
    if (taken.length) setOwned(new Map([...ownedNotes(), ...taken.map((e) => [e, dataText("names.giacOwn", { name: displayOf(e, t) })] as const)]));
    if (hold) for (const p of t.pairs) if (!this.table.byDisplay.has(p.display)) this.held.add(p.display);
    this.hand(t);
    if (!hold || kept.length) await this.write();
  }

  /** After a finished row: the names its LaTeX reads and the stored names, by the seed's rule, join the registry. R1001: a
   *  pair is kept (written to `names`) only when its engine name is stored (a store or a definition); the others are held
   *  for the page, and a held pair whose name is stored now is kept. */
  async noteRow(latex: string, stored: readonly UserName[]): Promise<void> {
    await this.started;
    const isStored = new Set(stored.map((n) => n.name));
    const keep = (ps: readonly NamePair[]): NamePair[] => ps.filter((p) => isStored.has(p.engine));
    const nowStored = keep(this.table.pairs.filter((p) => this.held.has(p.display)));
    const src = seedSources({ defs: stored.map((n) => ({ name: n.name })), history: { home: [{ latex }] } });
    // a name the row's own Greek group stored (`5▶\operatorname{\Delta T}` stores DeltaT) is that display's, not a plain one;
    // a stored ω_n with no pair is a plain omega_n from before R997 (parseNames.ts greekToken), so ω_n is its alias (R1021)
    const spelledHere = new Set(src.greek.map((g) => g.engine).filter((e) => !src.letters?.includes(e)));
    const fresh: SeedSources = {
      stored: src.stored.filter((n) => !this.table.byDisplay.has(n) && !this.table.byEngine.has(n) && !spelledHere.has(n)),
      plain: src.plain.filter((n) => !this.table.byDisplay.has(n) && !this.table.byEngine.has(n)),
      greek: src.greek.filter((g) => !this.table.byDisplay.has(g.display)),
    };
    if (fresh.stored.length + fresh.plain.length + fresh.greek.length === 0) return nowStored.length ? this.commit(nowStored) : undefined;
    // a Greek group whose engine name is already a plain pair's is that pair's alias (seedPairs needs the plain name)
    const plainOf = fresh.greek.map((g) => g.engine).filter((e) => this.table.byEngine.get(e) === e);
    const pairs = await seeded({ ...fresh, stored: [...fresh.stored, ...plainOf] }, this.free);
    await this.commit([...nowStored, ...keep(pairs)]);
    await this.commit(pairs.filter((p) => !isStored.has(p.engine)), true);
  }

  /** The engine name of a new display (G393's allocate), with Giac's free test asked once for every candidate; `earlier`:
   *  the fresh pairs the same line's displays were given (R356), taken as the table's are. */
  async allocate(display: string, stored: Iterable<string>, ours: (engine: string) => boolean, earlier: readonly NamePair[] = []): Promise<Allocation> {
    const base = spell(display);
    // the names allocate tries, in its order: the spelling, then with `_`, `__`, … (MAX_TRIES in all)
    const candidates = Array.from({ length: MAX_TRIES }, (_, k) => base + "_".repeat(k));
    const answers = await this.free(candidates);
    const free = new Map(candidates.map((c, k) => [c, answers[k] === true]));
    return allocatePure(display, { table: this.table.with(earlier), stored, ours }, (c) => free.get(c) === true);
  }
}

/** The session's registry (one per page). */
export const names = new NameStore();

/** The read refusal of a row's Giac text: the re-check's note of the first of its names (giacPrint.ts, G105: its names and
 *  called names, not a string's words or a number's exponent) that Giac holds now; none when all are free. */
export const refusal = (giac: string): string | undefined => {
  // a purge of the names is the way out of the note (Memory's Delete), never refused
  const head = leadingName(giac);
  if (head !== null && PURGES.has(head) && wholeCall(giac, head, "typed") !== null) return undefined;
  return ownedNote(...namesIn(giac, "typed"), ...functionsIn(giac, "typed"));
};
/** The heads that remove names (engine/stores.ts STATE_HEADS' purges). */
const PURGES: ReadonlySet<string> = new Set(["purge", "DelVar", "del", "unassign"]);

/** The session's start: the registry read or seeded, then checked (Session, once the engine is ready, through
 *  state/namesStart.ts, which `refuse` hands the read refusal for the rows). */
export function startNames(kv: Kv, calc: Calc, refuse: (r: typeof refusal) => void): Promise<void> {
  refuse(refusal);
  return names.start(kv, freeTestOf(calc.engine));
}

/** The Calc port's allocate (calc/engine.ts, through state/jobRun.ts allocateName): the engine name for a new display, the
 *  stored names taken (the store sheet, R356, R357); `ours`: N62's own tables (engine/ourNames.ts), which the caller holds. */
export async function allocate(calc: Calc, display: string, ours: (engine: string) => boolean, earlier: readonly NamePair[] = []): Promise<Allocation> {
  await names.settle(); // R993: never before the start (a pair stored before this page would be allocated anew)
  return names.allocate(display, (await calc.names()).map((n) => n.name), ours, earlier);
}
