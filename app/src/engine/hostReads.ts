// SPDX-License-Identifier: GPL-3.0-or-later
// G829: the reads host.ts takes of an input before it runs (home() and cas()): the stored variables it uses (F28) with
// Giac's text of each (G213f1), the variables with a unit or σ it reaches (G392, G550) and the stored functions it
// reaches (R552f1). Worker side only; EngineHost holds the log, the stored table and the input's tree and passes them
// in, as defsReplay.ts. Only erasable TypeScript syntax, so Node runs this file directly.
import type { GiacBridge, GiacParse } from "./bridge.ts";
import type { CasResult, StoredRead } from "./types.ts";
import type { DefEntry } from "./defs.ts";
import type { FactsHost } from "./facts.ts";
import type { StoredName } from "./stateRead.ts";
import { wordsOf } from "./giacPrint.ts";
import { assignmentIn } from "./stores.ts";
import { programsOf, sigmaThrough, unitNamesOf } from "./nameSigma.ts";

/** What the reads take of EngineHost's state (the host's own, read at each call). */
export interface ReadsState {
  readonly bridge: GiacBridge;
  /** The host: its log by name and Giac's stored table. */
  readonly host: FactsHost;
  /** G83: the user's functions restore() has not given to Giac yet, by name. */
  readonly pending: ReadonlyMap<string, DefEntry>;
  /** Giac's tree of `input` (bridge-2), parsed once per Enter (hostTree.ts). */
  treeOf(input: string): GiacParse;
}

export class HostReads {
  private readonly s: ReadsState;

  constructor(state: ReadsState) {
    this.s = state;
  }

  private get bridge(): GiacBridge {
    return this.s.bridge;
  }
  private get byName(): ReadonlyMap<string, DefEntry> {
    return this.s.host.byName;
  }
  private get stored(): ReadonlyMap<string, StoredName> {
    return this.s.host.stored;
  }
  private get pending(): ReadonlyMap<string, DefEntry> {
    return this.s.pending;
  }
  private treeOf(input: string): GiacParse {
    return this.s.treeOf(input);
  }

  /** The stored variables a CAS input reads (F28): the names its tree reads (G99: a bound name is no read) that the log
   *  holds as values. An assignment lists its own target when its right side reads it (`x:=x+1`).
   *  Taken before the input runs, since it may change the log. */
  usesOf(input: string): NonNullable<CasResult["uses"]> {
    if (!wordsOf(input).some((w) => this.byName.get(w)?.kind === "var")) return [];
    // a store's tree reads its stored side only, as asg.rhs alone; G48: the names any other top-level store sets (a
    // list assignment, f(x):=…, L[k]:=…, v=>a) are not read either
    const tree = this.treeOf(input);
    const set = assignmentIn(input, tree) ? [] : tree.top;
    return tree.reads
      .filter((n) => !set.includes(n))
      .flatMap((n) => {
        const e = this.byName.get(n);
        return e?.kind === "var" ? [{ name: n, preview: e.preview, view: e.view }] : [];
      });
  }

  /** G392: the stored variables with a unit `input` reaches (nameSigma.ts unitNamesOf): from the names its tree reads
   *  (a store's: its stored side; as usesOf), through the names each stored value or body holds (Giac's table, G65), or
   *  for a function restore() has not given to Giac yet (G83) the names its definition's tree reads. Before the run.
   *  G550, `sigma`: the variables with σ it reaches through a body instead (nameSigma.ts sigmaThrough). */
  unitNamesOf(input: string, sigma = false): string[] {
    if (![...this.byName.values()].some((e) => (sigma ? e.kind === "var" && e.facts?.uncSigma : e.unit)) || !wordsOf(input).some((w) => this.byName.has(w))) return [];
    return (sigma ? sigmaThrough : unitNamesOf)(this.readOf(input), this.byName, this.heldBy);
  }

  /** The names `input`'s tree reads, a store's stored side only (as usesOf). */
  private readOf(input: string): string[] {
    const tree = this.treeOf(input);
    const set = assignmentIn(input, tree) ? [] : tree.top;
    return tree.reads.filter((n) => !set.includes(n));
  }

  /** The names a stored value or function body holds: Giac's table, or for a function restore() has not given to Giac yet (G83) its definition's tree. */
  private readonly heldBy = (n: string): readonly string[] => {
    const held = this.stored.get(n)?.names;
    if (held) return held;
    const p = this.pending.get(n);
    return p ? this.bridge.parse(p.cmds[0]!).reads : [];
  };

  /** R552f1: the definitions of the stored functions `input` reaches, through each other too (a call of f, which calls shl): the row
   *  asks readsWordOf of each. None for a function's own definition (it runs no body). Before the run, as usesOf. */
  programsOf(input: string): string[] | undefined {
    if (![...this.byName.values()].some((e) => e.kind === "fn") || !wordsOf(input).some((w) => this.byName.get(w)?.kind === "fn" || this.heldBy(w).length)) return undefined;
    if (this.treeOf(input).program) return undefined;
    const out = programsOf(this.readOf(input), this.byName, this.heldBy);
    return out.length ? out : undefined;
  }

  /** G213f1: usesOf's names with Giac's stored text of each and whether it is exact (no facts kept: DefEntry.facts). */
  valuesOf(used: readonly { name: string }[]): StoredRead[] {
    return used.flatMap(({ name }) => {
      const value = this.stored.get(name)?.text;
      const f = this.byName.get(name)?.facts;
      return value === undefined ? [] : [{ name, value, exact: !f || (f.exact && !f.inexact) }];
    });
  }
}
