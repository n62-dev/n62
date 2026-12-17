// SPDX-License-Identifier: GPL-3.0-or-later
// G829: the call after an input of host.ts (G65, G67, G102): Giac's settings checked and put back, the names the input
// read, the stored table read again where it may have changed (G104), and the assumptions it left put back (G92,
// assumed.ts), with the log's names Giac no longer holds (G93). Worker side only; EngineHost holds the log, the stored
// table and the mode and passes them in, as defsReplay.ts. Only erasable TypeScript syntax, so Node runs this file directly.
import type { GiacBridge } from "./bridge.ts";
import type { GatedGiac } from "./ctxGate.ts";
import type { DefEntry } from "./defs.ts";
import type { FactsHost } from "./facts.ts";
import type { HostTree } from "./hostTree.ts";
import { contextOf } from "./ctxGate.ts";
import { contextDiff, hostContext, namesFlag, namesUnreadFlag } from "./flags.ts";
import { namesIn, parsePrinted, wordsOf } from "./giacPrint.ts";
import { aboutsOf, leakPart, namesAssuming, putBack, selfHolding, setsAssumption } from "./assumed.ts";
import { scratchBack, writesScratch } from "./stores.ts";
import { changedPart, changesOf, isOurs, namesOf, statePart, tableOf, type InputReads, type StoredName } from "./stateRead.ts";
import { PASDEG } from "./angles.ts";
import { CONSTANT_NAMES } from "./defsLog.ts";

/** G65: what the call after an input found: the names it read and stored (stateRead.ts), and Giac's settings. */
export interface AfterInput {
  reads: InputReads;
  /** The table after the input (when the state was read) and the names that changed or went. */
  table: Map<string, StoredName> | null;
  changes: { changed: string[]; removed: string[] } | null;
  /** G104: the names VARS() listed that the table leaves out (ours, a name that holds itself), when the state was read. */
  skipped: Set<string> | null;
  /** A setting differed from the host's and was put back. */
  flagsChanged: boolean;
  /** …and the user's text set it (the result says it was not kept, G67). */
  reset: boolean;
  /** G93: the log's names Giac no longer holds (a command cleared them: restart(0), rm_a_z, …), when VARS() was read. */
  lost: string[];
}

const NO_READS: InputReads = { names: [], targets: [], fn: false };

/** What the call after an input reads and changes of EngineHost's state (the host's own, read at each call). */
export interface AfterState {
  readonly giac: GatedGiac["giac"];
  readonly bridge: GiacBridge;
  /** The host: its log by name and Giac's stored table. */
  readonly host: FactsHost;
  /** The input's tree and what it may change (hostTree.ts). */
  readonly tree: HostTree;
  /** G83: the user's functions restore() has not given to Giac yet, by name. */
  readonly pending: ReadonlyMap<string, DefEntry>;
  /** G104: the names VARS() listed at the last state read that the stored table leaves out. */
  skipped(): ReadonlySet<string>;
  /** G67: the Digits the current mode set. */
  modeDigits(): number;
  /** The mode setup runs again on the next call (the host's mode key cleared). */
  modeAgain(): void;
  /** G93: a command cleared our definitions: they load again on next use (host.ts oursGone). */
  oursGone(): void;
}

export class HostAfter {
  private readonly s: AfterState;

  constructor(state: AfterState) {
    this.s = state;
  }

  private get giac(): GatedGiac["giac"] {
    return this.s.giac;
  }
  private get bridge(): GiacBridge {
    return this.s.bridge;
  }
  private get tree(): HostTree {
    return this.s.tree;
  }
  private get byName(): ReadonlyMap<string, DefEntry> {
    return this.s.host.byName;
  }
  private get stored(): ReadonlyMap<string, StoredName> {
    return this.s.host.stored;
  }
  private get skipped(): ReadonlySet<string> {
    return this.s.skipped();
  }
  private get pending(): ReadonlyMap<string, DefEntry> {
    return this.s.pending;
  }
  private get modeDigits(): number {
    return this.s.modeDigits();
  }

  /** G65: the call after the current input, once it ran (home() and cas() make it when the run did not). */
  post: AfterInput | null = null;
  /** G92: a Giac text of this input named a command that may leave an assumption (assumed.ts namesAssuming). */
  assumeRisk = false;
  /** G92: the about() each logged assumption had at the last read, by name. */
  private abouts = new Map<string, string>();

  /**
   * G67, G65, G102: after an input, Giac's settings through bridge-1 (`giac_ctx_get`, or the answer of a Digits set
   * still waiting, ctxGate.ts) compared field by field with the host's (flags.ts hostContext); on a difference one
   * `giac_ctx_set` of the whole context, and the mode setup runs again on the next call. An input that names a setting
   * bridge-1 cannot see (timeout, ckevery) gets the mode setup again too. Then the names the input reads, from its tree
   * (G99, bridge-2; `read`: skipped after a syntax error; `shown`: its result's text, see readsOf), and, when `state`,
   * the stored user names, both with the settings back. G104: the entries of the input's candidates (candidatesOf) and
   * of the names new in VARS() are read, every other stays from `stored` (stateRead.ts changedPart); every entry when
   * the candidates are unknown or `state` is "full" (restore; statePart).
   * `reset`: the user's text set one (the input names a setting, or calls a stored function whose definition does; the
   * result says it was not kept). Giac leaks some by itself, put back without a word: a `throw` in a program leaves
   * eval_level at 1 (our refusals in pasmedian, eseries), and `(-32)^(1/5)` leaves epsilon at 1e-60 (probe 2026-10-20).
   */
  after(input: string, read: boolean, state: boolean | "full", shown?: string): AfterInput {
    if (namesUnreadFlag(input, "typed")) this.s.modeAgain();
    const want = hostContext(this.modeDigits);
    const flagsChanged = contextDiff(this.bridge.ctxGet(), want).length > 0;
    if (flagsChanged) {
      contextOf(this.bridge.ctxSet(want));
      this.s.modeAgain();
    }
    // G99: the names come from Giac's tree; parsed only when they can matter (mayLend)
    const reads = read && (state || this.tree.mayLend(input)) ? this.tree.readsOf(input, shown) : NO_READS;
    const typed = new Set(namesIn(input, "typed"));
    // G104: a name the text names is read again too (the table holds a `pas` name the text names, isOurs)
    const cands = state === true ? this.tree.candidatesOf(input) : null;
    const known = cands ? [...this.stored.keys(), ...this.skipped].filter((n) => !cands.has(n) && !typed.has(n)) : [];
    // G92: the log's assumptions, read with the state (their about()), or alone after a text that may leave one
    // (an input that sets one: the names it assumes too, which the log learns after this call)
    const keep = setsAssumption(input) || this.callsDefining(input, setsAssumption, true);
    const logged = [...this.byName.values()].filter((e) => e.kind === "assume").map((e) => e.name);
    const assumed = keep ? [...new Set([...logged, ...this.assumedBy(input)])] : logged;
    const risky = this.assumeRisk || this.callsDefining(input, namesAssuming, true);
    // G174: Giac's own names (gbasis's lastgb, lastv) go before the state is read; a logged one goes back to its entry
    if (state === true && writesScratch(input, (n) => this.tree.keptOf(n))) this.giac.eval(scratchBack(typed, (n) => this.byName.get(n)));
    let stateNode = state ? parsePrinted(this.giac.eval(cands ? changedPart(this.modeDigits, known, assumed) : statePart(this.modeDigits, assumed))) : null;
    const leakNode = stateNode ?? (risky ? parsePrinted(this.giac.eval(leakPart([...this.stored.keys(), ...this.skipped], assumed))) : null);
    const { purged, restored } = leakNode ? this.assumptionsBack(input, leakNode, assumed, typed, keep) : { purged: [], restored: [] };
    this.assumeRisk = false;
    // G93: VARS() (either read) lacks pasdeg: a command cleared every name, ours too; lacks a logged name: the state is
    // read in full in this Enter (G92's read alone has no table), and the log follows Giac (G614: not for a logged
    // assumption G92 just put back, as sum's index)
    let lost: string[] = [];
    if (leakNode && input !== "") {
      const held = new Set(namesOf(leakNode));
      if (!held.has(PASDEG)) this.s.oursGone();
      lost = [...this.byName.keys()].filter((n) => !held.has(n) && !this.pending.has(n) && !restored.includes(n));
      if (!held.has(PASDEG)) lost.push(...this.pending.keys());
      if (lost.length && !stateNode) stateNode = parsePrinted(this.giac.eval(statePart(this.modeDigits)));
    }
    const reset = flagsChanged && (namesFlag(input, "typed") || this.callsDefining(input, (c) => namesFlag(c, "typed")));
    const table = stateNode ? tableOf(stateNode, this.stored) : null;
    const skipped = table && stateNode ? new Set(namesOf(stateNode).filter((n) => !table.has(n) && !purged.includes(n))) : null;
    this.post = { reads, table, changes: table ? changesOf(this.stored, table) : null, skipped, flagsChanged, reset, lost };
    return this.post;
  }

  /** G92: the names `input` and the stored functions it calls name (an input that sets an assumption: about() of each
   *  is read, a name that is not assumed prints itself). */
  private assumedBy(input: string): string[] {
    const fns = wordsOf(input).flatMap((w) => {
      const e = this.byName.get(w);
      return e?.kind === "fn" ? e.cmds : [];
    });
    return [input, ...fns].flatMap((t) => namesIn(t, "typed")).filter((n) => !CONSTANT_NAMES.has(n) && !isOurs(n));
  }

  /** The text names a log entry whose commands `test` holds (G67's reset rule); `fns`: a stored function only (G92: a
   *  logged assumption's own `assume(x<0)` is no function the text calls). */
  callsDefining(input: string, test: (cmd: string) => boolean, fns = false): boolean {
    return wordsOf(input).some((w) => {
      const e = this.byName.get(w);
      return e !== undefined && (!fns || e.kind === "fn") && e.cmds.some(test);
    });
  }

  /**
   * G92 (assumed.ts): what the input left of Giac's assumptions, put back in one call, silently. A name new since the
   * last read (not ours, not in the log, not stored, not skipped before) that holds only itself is purged; a logged
   * assumption whose about() changed is purged and set again from its entry, unless the input's own targets name it
   * (`purge(x)`, `x:=3`; all of them when they are unknown, `restart`). An input that sets an assumption (its text names
   * assume or additionally, or calls a stored function whose definition does) keeps what it did: its about()s become
   * the ones expected, as does restore()'s replay. Returns the names purged and the logged ones set again.
   */
  private assumptionsBack(input: string, node: NonNullable<ReturnType<typeof parsePrinted>>, assumed: readonly string[], typed: ReadonlySet<string>, sets: boolean): { purged: string[]; restored: string[] } {
    const abouts = assumed.length ? aboutsOf(node, assumed.length) : [];
    for (const n of this.abouts.keys()) if (!assumed.includes(n)) this.abouts.delete(n);
    // restore() reads with no input: what the log's replay set is the log's
    const keep = input === "" || sets;
    const fresh = keep ? [] : selfHolding(node).filter((n) => !isOurs(n) && !this.byName.has(n) && !this.stored.has(n) && !this.skipped.has(n));
    const moved: string[] = [];
    assumed.forEach((n, k) => {
      const got = abouts?.[k];
      if (got === undefined) return;
      const want = this.abouts.get(n);
      if (keep || want === undefined) this.abouts.set(n, got);
      else if (got !== want) moved.push(n);
    });
    const mine = moved.length ? this.tree.candidatesOf(input) : null;
    const back = mine ? moved.filter((n) => !mine.has(n)) : [];
    for (const n of moved) if (!back.includes(n)) this.abouts.delete(n);
    if (!fresh.length && !back.length) return { purged: [], restored: [] };
    const entries = back.map((n) => this.byName.get(n)!);
    this.giac.eval(putBack(fresh, entries));
    if (entries.some((e) => e.cmds.some((c) => namesFlag(c, "typed")))) this.s.modeAgain();
    return { purged: fresh, restored: back };
  }
}
