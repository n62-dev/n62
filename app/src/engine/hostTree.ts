// SPDX-License-Identifier: GPL-3.0-or-later
// G829: the tree helpers of host.ts: Giac's tree of an input (bridge-2, parsed once per Enter) and of a stored text,
// what a program stores when it runs (G100's kept stores) and the bodies nonsquare.ts may walk (G101), how an input
// stores (formFor), the names it may change (G104 candidatesOf), reads (G99 readsOf) and may lend facts by (mayLend).
// Worker side only; EngineHost holds the log, the chips and the stored table and passes them in, as defsReplay.ts.
// Only erasable TypeScript syntax, so Node runs this file directly.
import type { GiacBridge, GiacParse } from "./bridge.ts";
import type { Bodies, KnownBody } from "./nonsquare.ts";
import { holdsList, wordsOf } from "./giacPrint.ts";
import { formOf, mayStore, programStores, STATE_HEADS, STRING_HEADS, writesThrough, type InputForm, type ProgramStores } from "./stores.ts";
import { nameFacts, type FactsHost } from "./facts.ts";
import { readsFrom, type InputReads, type StoredName } from "./stateRead.ts";
import type { DefEntry, NameFacts } from "./defs.ts";

/** G104: the state heads whose names are the tree's targets (a name they remove is gone from VARS() too). */
const PURGE_HEADS: ReadonlySet<string> = new Set(["purge", "DelVar", "del", "unassign"]);

/** What the tree helpers read of EngineHost's state (the host's own, read at each call). */
export interface TreeState {
  readonly bridge: GiacBridge;
  /** The host, for facts.ts (mayLend): its log by name, the current input's chips and Giac's stored table. */
  readonly host: FactsHost;
  /** G225f2: the chips of the current Home input whose value is a list (isList). */
  readonly listChips: ReadonlySet<string>;
}

export class HostTree {
  private readonly s: TreeState;

  constructor(state: TreeState) {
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
  private get chipFacts(): ReadonlyMap<string, NameFacts> {
    return this.s.host.chipFacts;
  }
  private get listChips(): ReadonlySet<string> {
    return this.s.listChips;
  }

  /** The current input's tree, parsed once per Enter (usesOf and after share it). */
  parsed: { text: string; tree: GiacParse } | null = null;

  /**
   * G104: the names whose stored entry `input` may change: the targets of its tree and the kept stores (G100) of the
   * programs its words name, walked through the programs they read. A name it removes is gone from VARS(), a name new
   * there is read as well (after). Null, so every entry is read, when they are unknown: a word that lists or clears the
   * names (LOAD_ALL), a text Giac's parser refused, a state head other than a purge or a head that evaluates a string,
   * in the input or in a program it reaches.
   */
  candidatesOf(input: string): Set<string> | null {
    const tree = this.treeOf(input);
    const unknown = (h: string): boolean => STRING_HEADS.has(h) || (STATE_HEADS.has(h) && !PURGE_HEADS.has(h));
    // LOAD_ALL's words: VARS (its tree's head or read), expr, rm_all_vars and restart (string and state heads)
    if (!tree.ok || tree.heads.some(unknown) || [...tree.heads, ...tree.reads].includes("VARS")) return null;
    const out = new Set(tree.targets);
    const seen = new Set<string>();
    const queue = [...wordsOf(input), ...tree.reads];
    while (queue.length) {
      const n = queue.pop()!;
      if (seen.has(n)) continue;
      seen.add(n);
      const k = this.keptOf(n);
      if (!k) continue;
      for (const w of k.writes) {
        if (!w.endsWith("(")) out.add(w);
        else if (unknown(w.slice(0, -1))) return null;
      }
      queue.push(...k.calls);
    }
    return out;
  }

  /** G100 (stores.ts): how `input` stores. Its tree decides, parsed only when the text can hold a store (mayStore); a
   *  stored program it names counts by its kept stores, walked through the programs it reads. */
  formFor(input: string): InputForm {
    return formOf(input, mayStore(input) ? this.treeOf(input) : null, (names) => writesThrough(names, (n) => this.keptOf(n)));
  }

  /** G371: whether `text` (a store's right side) may store, from its own tree; the input's cached tree is kept. */
  storesIn(text: string): boolean {
    return formOf(text, mayStore(text) ? this.bridge.parse(text) : null, (names) => writesThrough(names, (n) => this.keptOf(n))).stores;
  }

  /** G100: the kept stores of a parsed program text, by text (a restored entry: the stored log keeps none, validDefs). */
  private readonly keptByText = new Map<string, ProgramStores>();

  /**
   * G100: what the program `name` stores when it runs: the stores its log entry keeps (read when it was defined), else
   * read once from its definition (a restored entry) or from the program Giac holds under the name (one a body defined).
   * A value that is no program counts by the tree of its stored text, so a program inside it (`L:=[g]` holds g's
   * program, F81) counts, and goes on through the names in it (`h:=g`). Null for a name the host does not hold.
   */
  keptOf(name: string): ProgramStores | null {
    const e = this.byName.get(name);
    if (e?.stores) return e.stores;
    if (e?.kind === "fn") return this.keptFrom(e.cmds[0]!);
    const t = this.stored.get(name);
    if (!t) return null;
    const k = this.keptFrom(t.text);
    return t.fn ? k : { writes: k.writes, calls: [...new Set([...k.calls, ...t.names])] };
  }

  /** G101 (nonsquare.ts): the function `name` when its body is known: a program that stores nothing and evaluates no
   *  string, nor do the programs it reads (G100's kept stores), and declares no local (its parameters and the names it
   *  binds come from its tree, bridge-2; nonsquare.ts walks it only when they are its parameters alone). Null: a
   *  stored program whose body is not known; undefined: no stored program. */
  private readonly bodyOf = (name: string): KnownBody | null | undefined => {
    const t = this.stored.get(name);
    if (!t?.fn) return undefined;
    if (writesThrough([name], (n) => this.keptOf(n))) return null;
    const tree = this.treeFrom(t.text);
    return tree.ok && tree.heads[0] === "program" && !tree.heads.includes("local") ? { params: tree.bound, reads: tree.reads, heads: tree.heads, list: t.text.includes("[") } : null;
  };

  /** G101: the stored functions `input` reads (its tree, G99) and their bodies, for nonsquare.ts. */
  bodiesFor(input: string): Bodies {
    return { reads: () => this.treeOf(input).reads, of: this.bodyOf, writes: () => this.candidatesOf(input), isList: this.isList, isProgram: this.isProgram };
  }

  /** G106, G225f1: a name that holds a list (G109: `list[…]` too), from the stored table's print or the chip's value. */
  readonly isList = (n: string): boolean => this.listChips.has(n) || holdsList(this.stored.get(n)?.text ?? "");
  readonly isProgram = (n: string): boolean => this.stored.get(n)?.fn === true; // G847f2: a program in the stored table (skipped names are ours or hold themselves)

  /** G100/G101: the tree of a stored text (bridge-2), parsed once per text. */
  private readonly treeByText = new Map<string, GiacParse>();
  treeFrom(text: string): GiacParse {
    let t = this.treeByText.get(text);
    if (!t) this.treeByText.set(text, (t = this.bridge.parse(text)));
    return t;
  }

  private keptFrom(text: string): ProgramStores {
    let k = this.keptByText.get(text);
    if (!k) this.keptByText.set(text, (k = programStores(this.treeFrom(text))));
    return k;
  }

  /** Giac's tree of `input` (bridge-2), parsed once per Enter. */
  treeOf(input: string): GiacParse {
    if (this.parsed?.text !== input) this.parsed = { text: input, tree: this.bridge.parse(input) };
    return this.parsed.tree;
  }

  /**
   * G99: the names `input` reads, from its tree. A name it binds (diff's x) that its result `shown` still names is read
   * too: the shown value is that result evaluated with the stored x (after x:=3, diff(x^3,x) is 3*x^2, Home shows 27).
   * The result is parsed only when a bound name is one the host holds.
   */
  readsOf(input: string, shown: string | undefined): InputReads {
    const tree = this.treeOf(input);
    const reads = readsFrom(tree);
    const held = tree.bound.filter((b) => !reads.names.includes(b) && (this.stored.has(b) || this.chipFacts.has(b)));
    if (!held.length || shown === undefined) return reads;
    const named = this.bridge.parse(shown).reads;
    const more = held.filter((b) => named.includes(b));
    return more.length ? { ...reads, names: [...reads.names, ...more] } : reads;
  }

  /** Whether a name `input` reads can lend facts (facts.ts usedBy): a name its tree reads is a word of its text, so an
   *  input without a word that is a chip or a stored name with facts reads none that lends any. */
  mayLend(input: string): boolean {
    return wordsOf(input).some((w) => this.chipFacts.has(w) || (this.stored.has(w) && nameFacts(this.s.host, w, new Set()) !== null));
  }
}
