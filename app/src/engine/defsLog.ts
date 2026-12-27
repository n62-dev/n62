// SPDX-License-Identifier: GPL-3.0-or-later
// G827: the definitions log of host.ts (docs/04 6.2): this engine's copy of the log (defs.ts), what an input that may
// store changed in it (defsAfter), the entries a restore() migrates (G46, G67, F58), and the purges of names a command
// cleared (G93). Worker side only; EngineHost holds the rest of the state and passes it in, as defsReplay.ts. Only
// erasable TypeScript syntax, so Node runs this file directly.
import type { GiacParse } from "./bridge.ts";
import type { GatedGiac } from "./ctxGate.ts";
import type { AfterInput } from "./host.ts";
import type { HomeResult, HomeSettings } from "./types.ts";
import { floatsAsEvalf } from "./homeEval.ts";
import { resolveAngle } from "./angleMigration.ts";
import { dropAngleFactor } from "./angles.ts";
import { DOUBLE_DIGITS, hasFloat, withDigits } from "./numeric.ts";
import { callsOf, isError, isName, leadingName, namesIn, typedFromPrinted, wholeCall } from "./giacPrint.ts";
import { formOf, programStores, type InputForm } from "./stores.ts";
import { storedFacts, type FactsHost } from "./facts.ts";
import { shapeOfName } from "./nameShape.ts";
import { angleTooBig } from "./hugeAngle.ts";
import { applyDefChanges, keyOf, PREVIEW_MAX, type DefChange, type DefEntry, type NameFacts, type NameShape, type StoredMark } from "./defs.ts";
import { aloneFacts, storedMark } from "./storedMark.ts";
import { withNameFacts } from "./nameSigma.ts";
import { isFlagName, namesFlag } from "./flags.ts";

/** Names in a printed value that are not user names (a value with only these in it does not depend on the order of the
 *  replay). */
export const CONSTANT_NAMES: ReadonlySet<string> = new Set(["i", "pi", "e", "infinity", "inf", "undef", "euler_gamma", "true", "false"]);

/** G507: the longest defining line a function keeps (DefEntry.src; defsCheck.ts drops a stored one over the same 2000). */
const SRC_MAX = 2000;

/** G507: the defining line as a function entry keeps it: whole and no longer than SRC_MAX (a cut line would parse as another function). */
export function srcOf(src: string | undefined, whole: boolean): string | undefined {
  return whole && src !== undefined && src !== "" && src.length <= SRC_MAX ? src : undefined;
}

/** What the log reads of EngineHost's state (the map is the host's own; the functions are the host's). */
export interface LogState {
  readonly giac: GatedGiac["giac"];
  /** The host, for facts.ts (storedMark.ts aloneFacts). */
  readonly host: FactsHost;
  /** G83: the user's functions restore() has not given to Giac yet, by name (DefsReplay's too). */
  readonly pending: Map<string, DefEntry>;
  /** Giac's tree of `input` (bridge-2), parsed once per Enter. */
  treeOf(input: string): GiacParse;
  /** G100 (stores.ts): how `input` stores. */
  formFor(input: string): InputForm;
  /** G507: the LaTeX of the line being entered, when a function it defines may keep it (host.ts lineSrc). */
  src(): string | undefined;
  /** G317, G328: the preview, mark and Home facts of a name set beside the result; the input's tree is kept. */
  side(name: string, view: "home" | "cas", home: { s: HomeSettings; float: boolean; alone: { lent: NameFacts | null } | null } | undefined, digits: number, angle: "rad" | "deg" | undefined): { shown: { preview: string; mark?: StoredMark }; facts?: NameFacts | null };
}

export class DefsLog {
  private readonly s: LogState;

  constructor(state: LogState) {
    this.s = state;
  }

  /** This engine's copy of the definitions log (defs.ts): what the user's names hold, and the mark facts of the
   *  variables that hold floats (decisions M4-7). */
  private log: DefEntry[] = [];
  byName = new Map<string, DefEntry>();

  /** G67: the entries without a Giac setting (a log stored before G67 holds `approx_mode:=(1)`, `Digits:=(14)`): a named
   *  one goes from the client's log too (a purge in takeMigrated), one kept as typed is only not replayed. */
  withoutFlags(entries: readonly DefEntry[]): readonly DefEntry[] {
    const flagged = entries.filter((e) => (e.kind === "other" ? e.cmds.some((c) => namesFlag(c, "typed")) : isFlagName(e.name)));
    if (!flagged.length) return entries;
    const names = flagged.filter((e) => e.kind !== "other").map((e) => e.name);
    if (names.length) this.migratedChanges.push({ purge: names });
    return entries.filter((e) => !flagged.includes(e));
  }

  /** G93: the log purges the names the call after the input found gone (post.lost) that it still holds, assume entries
   *  too: the command did what it says, and a relaunch does not bring them back. Added to the input's changes. */
  followLost(post: AfterInput, defs: DefChange[]): DefChange[] {
    const gone = post.lost.filter((n) => this.byName.has(n) || this.s.pending.has(n));
    if (!gone.length) return defs;
    for (const n of gone) this.s.pending.delete(n);
    const change: DefChange = { purge: gone };
    this.record([change]);
    return [...defs, change];
  }

  /** F58, for a log stored before G65: an "other" entry (`x:=y:=3`) outlives purge(x), purge(y). After the replay it
   *  becomes var entries for the names the replay set that no entry holds (their names come from the table), and goes
   *  from the log (a purge of `#<cmds>`, defs.ts); passed on through migratedChanges. One that set no new name stays. */
  otherToNames(entries: readonly DefEntry[], post: AfterInput): void {
    const others = entries.filter((e) => e.kind === "other" && e.cmds.some((c) => this.s.formFor(c).stores));
    if (!others.length || !post.table) return;
    const base = { preview: "", view: "cas" as const, time: Date.now() };
    const sets: DefChange[] = [];
    for (const name of post.changes?.changed ?? []) {
      if (this.byName.has(name) || isFlagName(name)) continue;
      const snap = this.snapshot(name, 12);
      if (snap) sets.push({ set: { name, kind: "var", cmds: [snap.cmd], ...base, ...(snap.early ? { early: true } : {}) } });
    }
    if (!sets.length) return;
    const changes: DefChange[] = [{ purge: others.map((e) => keyOf(e)) }, ...sets];
    this.record(changes);
    this.migratedChanges.push(...changes);
  }

  /** G46: what the last restore() changed in the entries it was given (flagged values resolved), for the client to
   *  keep and store; taken once. */
  private migratedChanges: DefChange[] = [];
  /** G46: the flagged values whose preview matched neither reading; kept as they were (R14 section 7). */
  unmatched: string[] = [];

  takeMigrated(): DefChange[] {
    const out = this.migratedChanges;
    this.migratedChanges = [];
    return out;
  }

  /** The entries with every flagged value (`migrate: "angle"`, angleMigration.ts) read both ways against its preview. */
  migrated(entries: readonly DefEntry[]): readonly DefEntry[] {
    if (!entries.some((e) => e.migrate)) return entries;
    const changes: DefChange[] = [];
    const out = entries.map((e) => {
      if (!e.migrate) return e;
      const { migrate: _, ...rest } = e;
      const r = e.cmds.length === 1 ? resolveAngle(this.s.giac, e.cmds[0]!, e.preview) : null;
      if (!r) this.unmatched.push(e.name);
      const next: DefEntry = r ? { ...rest, cmds: [r.cmd], ...(r.angle ? { angle: r.angle } : {}) } : rest;
      changes.push({ set: next });
      return next;
    });
    this.migratedChanges.push(...changes);
    return out;
  }

  /** G371 (nameSigma.ts withNameFacts): the store's entry with its σ and unit, in this host's log too. */
  nameFacts(defs: DefChange[], name: string | undefined, unc: Parameters<typeof withNameFacts>[2], unit: Parameters<typeof withNameFacts>[3]): DefChange[] {
    const out = withNameFacts(defs, name, unc, unit);
    if (out !== defs) this.record(out.filter((c) => "set" in c && c.set.name === name));
    return out;
  }

  record(changes: readonly DefChange[]): void {
    if (!changes.length) return;
    this.log = applyDefChanges(this.log, changes);
    this.byName = new Map(this.log.filter((e) => e.kind !== "other").map((e) => [e.name, e]));
  }

  /**
   * What an input that may store changed, as entries for the definitions log (defs.ts), recorded in this engine's copy
   * too. G65: the names come from Giac's state (`post`, the call after the input): every name whose stored text changed
   * or appeared, and every name a top-level store sets (its value may print as before: sto(F,pB) over pB:=899450126402),
   * is a variable set again from its value (`snapshot`), or the function `f(x):=…` defines (replayed as `ran`); a name
   * that went, or that `purge(…)` names, is purged. `facts`: what a variable takes (storedFacts' rule), `fn`: what the
   * function takes; `angle`: the mode a variable was stored in (G34), recorded with it when known.
   */
  defsAfter(input: string, ran: string[], preview: string, facts: NameFacts | null, fn: NameFacts | null, view: "home" | "cas", digits: number, angle: "rad" | "deg" | undefined, post: AfterInput, home?: { r: HomeResult; s: HomeSettings; lent: readonly NameFacts[] }): DefChange[] {
    const base = { preview: dropAngleFactor(preview.trim(), "printed").slice(0, PREVIEW_MAX), view, time: Date.now() };
    const purged = (wholeCall(input, "purge", "typed") ?? []).filter((n) => isName(n, true));
    const gone = [...new Set([...purged, ...(post.changes?.removed ?? [])])];
    const head = callsOf(input.trimStart(), ["assume", "additionally"], "typed")[0];
    const subject = head?.at === 0 ? leadingName(input.trimStart().slice(head.open + 1)) : null;
    // G100: the input's tree (parsed for the state read): the function `f(x):=…` defines, and the stores a program keeps
    const tree = this.s.treeOf(input);
    const def = formOf(input, tree, () => false).defined;
    const kept = tree.program && tree.top.length === 1 ? programStores(tree) : undefined;
    // G317: the target of a plain store of the whole result (`X ▶ A`, `A:=X`) holds the result; any other name its own value
    const target = tree.top.length === 1 && tree.form === "name" ? tree.top[0] : null;
    // A state that could not be read: the names the parse says it sets.
    const changed = post.table
      ? [...new Set([...(post.changes?.changed ?? []), ...post.reads.targets.filter((n) => post.table!.has(n))])]
      : [...new Set([...post.reads.targets, ...(def ? [def.name] : [])])];
    let changes: DefChange[] = gone.length ? [{ purge: gone }] : [];
    if (head && subject) {
      const name = subject;
      const prev = this.byName.get(name);
      const cmds = head.name === "additionally" && prev?.kind === "assume" ? [...prev.cmds, ...ran] : ran;
      changes.push({ set: { name, kind: "assume", cmds, ...base } });
    }
    for (const name of changed) {
      if (def?.kind === "fn" && def.name === name) {
        const src = this.s.src();
        changes.push({ set: { name, kind: "fn", cmds: ran, shape: "function", ...(fn ? { facts: fn } : {}), ...(kept ? { stores: kept } : {}), ...(src ? { src } : {}), ...base } });
        continue;
      }
      const snap = this.snapshot(name, digits);
      // G328: a name beside the result stores its own facts (Home), the target the result's
      const side = snap && name !== target ? this.s.side(name, view, home && { s: home.s, float: snap.float, alone: aloneFacts(this.s.host, tree, name, home.r, home.lent) }, digits, angle) : null;
      changes.push(
        snap
          ? { set: { name, kind: "var", cmds: [snap.cmd], ...(snap.shape ? { shape: snap.shape } : {}), ...storedFacts(side && side.facts !== undefined ? side.facts : facts, snap.float), ...(kept && def?.name === name ? { stores: kept } : {}), ...base, ...(side ? side.shown : home ? storedMark(home.r, digits) : {}), ...(snap.early ? { early: true } : {}), ...(angle ? { angle } : {}) } }
          : { purge: [name] },
      );
    }
    // G67: a Giac setting is never a user's name, in any form (`approx_mode:=(1)`, `Digits:=(14)`, `purge(epsilon)`), and
    // an input kept as typed that sets one is not kept (the check after the call has put the setting back)
    changes = changes.flatMap((c): DefChange[] => {
      if ("purge" in c) {
        const kept = c.purge.filter((n) => !isFlagName(n));
        return kept.length ? [{ purge: kept }] : [];
      }
      return isFlagName(c.set.name) || (c.set.kind === "other" && namesFlag(input, "typed")) ? [] : [c];
    });
    // G83: a new definition or a purge of a pending name: the old definition never comes back
    for (const c of changes) for (const n of "purge" in c ? c.purge : [c.set.name]) this.s.pending.delete(n);
    this.record(changes);
    return changes;
  }

  /**
   * A variable's value as a command that sets it again: `B:=(<value>)`, floats as `evalf(<exact>,k)` with the digits
   * they print with (doubles: 14). `early`: the value has names in it, so it must be set before any of them is.
   * Null when the name holds nothing. The command is typed, as every log command is (G105f2: giacPrint.ts typedFromPrinted).
   */
  private snapshot(name: string, digits: number): { cmd: string; float: boolean; early: boolean; shape?: NameShape } | null {
    const t = withDigits(this.s.giac, DOUBLE_DIGITS, digits, () => this.s.giac.eval(name)).trim();
    if (t === "" || t === name || isError(t)) return null;
    const float = hasFloat(t);
    const early = namesIn(t, "printed").some((n) => !CONSTANT_NAMES.has(n));
    // R818: what the value is, from the engine's own kind of it (nameShape.ts; not from its text); G814: not of an angle past the cap (deaf)
    const shape = angleTooBig(this.s.giac, t, DOUBLE_DIGITS, "printed") ? undefined : shapeOfName(this.s.giac, name);
    return { cmd: `${name}:=(${typedFromPrinted(float ? floatsAsEvalf(t) : t)})`, float, early, ...(shape ? { shape } : {}) };
  }
}
