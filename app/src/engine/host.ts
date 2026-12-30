// SPDX-License-Identifier: GPL-3.0-or-later
// The engine side of the protocol: one Giac instance, synchronous calls. Runs inside the Web
// Worker (giac.worker.ts) and, for tests and the golden runner, directly in Node. Knows nothing
// about the UI. Only erasable TypeScript syntax, so Node runs this file directly.
import type { GiacBridge, GiacParse, GiacValue } from "./bridge.ts";
import type { Request, Response } from "./protocol.ts";
import type { AnalysisRequest, AnalysisResult, CasResult, CasSettings, HomeResult, HomeSettings, SolveOutcome, SolveRequest, StoredRead, TableRequest } from "./types.ts";
import { ENGINE_DEFINITIONS, WORKER_DEFINITION_NAMES, defaultHomeSettings, homeEval, homeSetupCommands, angleCommand, pasdegCommand, safePrecision, toExactLiterals } from "./homeEval.ts";
import { askedLiterals } from "./asked.ts";
import { mayCombineLists, mayPowerMatrix, nonSquarePower } from "./nonsquare.ts";
import { mayApproxRange } from "./novalue.ts";
import { mayListAsArguments } from "./listargs.ts";
import { callsIn } from "./converge.ts";
import { enEngine } from "../i18n/enEngine.ts";
import { parseText } from "../i18n/enParser.ts";
import { wordDefinitions, wordOfSettings } from "./wordSettings.ts";
import { dropAngleFactor } from "./angles.ts";
import { valuePrecision, withDigits } from "./numeric.ts";
import { notBuiltin, refusedSpelling } from "./names.ts";
import { indexRefusal } from "./listIndex.ts";
import { holdsList, isError, leadingName, namesIn, wholeCall, wordsOf } from "./giacPrint.ts";
import { restsOnDecision } from "./decisions.ts";
import { clearingCall, formIn, functionTarget, mayStore, NOT_HERE_HEADS, type InputForm } from "./stores.ts";
import { fnFacts, inherited, readsFacts, storeFacts, type FactsHost } from "./facts.ts";
import { isOurs, readsFrom, type StoredName } from "./stateRead.ts";
import { holdHugeDecisions } from "./hugeAngle.ts";
import { PREVIEW_MAX, type DefChange, type DefEntry, type NameFacts, type StoredMark } from "./defs.ts";
import { resultFacts, sideShown, storedMark } from "./storedMark.ts";
import { SOLVE_HARD_TIMEOUT_S, solveRequest, unknownsOf } from "./solve.ts";
import { analyze, table } from "./analysis.ts";
import { DIMS_KIT, UNIT_DEFINITIONS, withoutFormula, type FormulaReader } from "../units/evaluate.ts";
import { casLent, lentFactsOf } from "./casLent.ts";
import { constUncDigits, inexactConstsIn, withConstValues, type ConstTable } from "./constUnc.ts";
import { CHIP_PREFIX, CONST_PREFIX, EQ_DIFF, EQ_INEXACT_FLAG } from "./ourNames.ts";
import { chipCommand, chipNameFacts, chipSigma, chipsIn, literalChip, withChipValues, type ChipFactsTable } from "./chipFacts.ts";
import { nameSigma, nameSigmaInputs, namesChanged, sigmaStart, unitOfStore, withSigmaLost } from "./nameSigma.ts";
import type { FormulaResult, Quantity, UnitCheck, UnitDims, UnitError, UnitJob } from "../units/types.ts";
import { dimsDefinitions, unitDimsEval } from "./unitDims.ts";
import { unitAnswer } from "../units/equation.ts";
import { gated, type GatedGiac } from "./ctxGate.ts";
import { namesAssuming } from "./assumed.ts";
import { readMatrices, type MatrixRead } from "./matrixRead.ts";
import { plotNames, readPlotValues, type PlotValue } from "./plotValues.ts";
import { exportText, importText } from "./library.ts";
import { Captures } from "./capture.ts";
import { DefsReplay } from "./defsReplay.ts";
import { CONSTANT_NAMES, DefsLog, srcOf } from "./defsLog.ts";
import { icdfForms, typedError } from "./icdfForms.ts";
import { casAnswer, casDecide, casErrorAnswer, casRefusals, type CasError, type CasRun } from "./casSteps.ts";
import { deadEngine, startDead } from "./dead.ts";
import { giacFree } from "./giacFree.ts";
import { failedFacts } from "./trust.ts";
import type { GiacApi, GiacLoader } from "./giacApi.ts";
import { HostTree } from "./hostTree.ts";
import { HostReads } from "./hostReads.ts";
import { HostAfter, type AfterInput } from "./hostAfter.ts";

export { REPLAY_BATCH } from "./defsReplay.ts";
export { messageBuffer, setGiacHostGlobals, type GiacApi, type GiacLoader, type LoadedGiac } from "./giacApi.ts";
export type { AfterInput } from "./hostAfter.ts";

/** G97: what Giac's pow prints for a base that is a list but not a square matrix (gen.cc:6881). */
const AMBIGUOUS_POWER = /\^ is ambiguous on non square matrices/;
/** G806: patch 0071's warning (rank or det decided a pivot of a float matrix within the rounding of its entries). */
const ROUNDED_PIVOT = /pivot of this float matrix was decided within the rounding/;

type MessageReads = { ambiguousPower(): boolean; roundedPivot(): boolean; unprovedEquality(): boolean }; // the last eval's messages (G97, G806; G905: patch 0106)

/** Commands that put Giac into CAS mode (D3). Home's are homeSetupCommands() in homeEval.ts. */
export function casSetupCommands(s: CasSettings): string[] {
  return [
    angleCommand(s.angle),
    `Digits:=${Math.trunc(s.digits)}`,
    `timeout ${Math.min(Math.max(s.hardTimeoutS, 0.001), 1439).toFixed(3)}`,
    "ckevery 10",
    // G82: Home's step budget off; the CAS view waits on its clock (a person waits on it, it chooses no path).
    "ckbudget 0",
  ];
}

/** Giac reports a parse error by printing "syntax error" and returning `undef`. */
class GiacSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GiacSyntaxError";
  }
}


/** Engine state and the synchronous operations on it. One per Giac instance. */
export class EngineHost implements FactsHost {
  private modeKey = "";
  /** G93: the angle of the current mode (pasdeg's value), radians before any mode (the constructor's). */
  private modeAngle: "rad" | "deg" = "rad";
  /** G67: the Digits the current mode set (Giac's own 12 before any mode), which the settings check expects. */
  private modeDigits = 12;
  /** Read by facts.ts (FactsHost), as are byName, chipFacts and stored. */
  readonly giac: GatedGiac["giac"];
  /** G99: Giac's tree of an input (bridge-2) gives the names it reads and binds. */
  private readonly bridge: GiacBridge;
  /** G829: the input's tree, how it stores and what it may change or read (hostTree.ts); its reads before the run
   *  (hostReads.ts); the call after it, with its post and assumeRisk (hostAfter.ts). */
  private readonly tree: HostTree;
  private readonly inputReads: HostReads;
  private readonly afterInput: HostAfter;
  /** G912: the refusal of a definition that would make one function read another's parameter (capture.ts). */
  private readonly captures: Captures;
  /** `giac.eval` that throws GiacSyntaxError instead of quietly returning `undef` (which would
   *  otherwise leave the previous answer in place and show it again). */
  private readonly strict: { eval(input: string): string; value(text: string, precisions: readonly number[], tree?: boolean): GiacValue; digits(d: number): void } & MessageReads;
  /** G97: `giac.eval` that reads Giac's messages after each eval for ambiguousPower(), and throws nothing (Num's
   *  cells, where a syntax error is a cell's own error). Without it a power's shape walk would run on every cell. */
  private readonly watched: { eval(input: string): string; value(text: string, precisions: readonly number[], tree?: boolean): GiacValue; digits(d: number): void } & MessageReads;

  /** Our definitions already loaded into this Giac instance (ENGINE_DEFINITIONS, loaded on first use). */
  private readonly loaded = new Set<string>();
  /** R194: the word size and sign the word ops were last defined for (wordOps.ts). */
  private word = wordOfSettings({});
  /** UNIT_DEFINITIONS are loaded (the first units request). */
  private unitsLoaded = false;

  /** G827: this engine's copy of the definitions log (defsLog.ts); byName is its entries by name. */
  private readonly defsLog: DefsLog;
  get byName(): Map<string, DefEntry> {
    return this.defsLog.byName;
  }
  /** G46: the flagged values whose preview matched neither reading; kept as they were (R14 section 7). */
  get unmatched(): string[] {
    return this.defsLog.unmatched;
  }
  /** G49: the chips the current Home input holds by name (`pasr_<k>`), with the facts they lend (as a stored float's). */
  readonly chipFacts = new Map<string, NameFacts>();
  /** G225f2: the chips of the current Home input whose value is a list (isList). */
  private readonly listChips = new Set<string>();
  /** G65: Giac's stored user names, read after every input that may store and after restore() (stateRead.ts). */
  stored = new Map<string, StoredName>();
  /** G104: the names Giac's VARS() listed at the last state read that `stored` leaves out (ours, an assumed name). */
  private skipped = new Set<string>();
  /** G507: the LaTeX of the line being entered (home() and cas() set it for their run), which a function it defines keeps. */
  private lineSrc: string | undefined;

  /** G83: the user's functions restore() has not given to Giac yet, by name; loaded on first use (need). */
  private pending = new Map<string, DefEntry>();
  /** G314: the definitions replay (defsReplay.ts) over this host's state. */
  private readonly defs: DefsReplay;

  /** Loads the definitions `text` mentions that are not loaded yet: the user's pending functions (G83) and ours.
   *  Called before every input reaches Giac. */
  need(text: string): void {
    this.defs.need(text);
  }

  constructor(raw: GiacApi, rawBridge: GiacBridge) {
    // G102: Digits through bridge-1, a set waiting until the next Giac call (ctxGate.ts)
    // G92: a text that names a command that may leave an assumption and a name that is not ours (the host's own
    // simplify of a numeric slot, provedRational's `simplify(pasX)`, assumes no user name)
    const { giac, bridge } = gated(raw, rawBridge, (text) => {
      if (this.afterInput.assumeRisk || !namesAssuming(text)) return;
      // the text the hook hears is Giac input, typed
      this.afterInput.assumeRisk = namesIn(text, "typed").some((n) => !CONSTANT_NAMES.has(n) && !isOurs(n));
    });
    this.giac = giac;
    this.bridge = bridge;
    this.tree = new HostTree({ bridge, host: this, listChips: this.listChips });
    this.captures = new Captures({ bridge, eval: giac.eval, storesIn: (text) => this.tree.storesIn(text), host: this, words: { own: enEngine["error.captured"], bound: enEngine["error.capturedBound"], line: enEngine["error.capturedLine"] }, treeFrom: (text) => this.tree.treeFrom(text) });
    this.inputReads = new HostReads({ bridge, host: this, pending: this.pending, treeOf: (input) => this.tree.treeOf(input) });
    this.afterInput = new HostAfter({ giac, bridge, host: this, tree: this.tree, pending: this.pending, skipped: () => this.skipped, modeDigits: () => this.modeDigits, modeAgain: () => { this.modeKey = ""; }, oursGone: () => this.oursGone() });
    this.defsLog = new DefsLog({ giac, host: this, pending: this.pending, treeOf: (input) => this.tree.treeOf(input), formFor: (input) => this.tree.formFor(input), src: () => this.lineSrc, side: (name, view, home, digits, angle) => this.side(name, view, home, digits, angle) });
    this.defs = new DefsReplay({ giac, loaded: this.loaded, pending: this.pending, byName: () => this.byName, stored: () => this.stored, word: () => this.word, modeDigits: () => this.modeDigits });
    // R64, G46: Giac in radians, and pasdeg (our parser's degree factor) set before any input: the units, raw eval and
    // replay paths have no mode setup of their own
    giac.eval(angleCommand("rad"));
    let [ambiguous, rounded, unproved] = [false, false, false]; // G806: rounded, patch 0071's warning; G905: patch 0106's
    let msg = "";
    // Giac's messages of one call (an eval, or G103's bridge-3 value)
    const heard = <T>(call: () => T): T => {
      giac.clearMessages();
      const out = call();
      msg = giac.messages();
      ambiguous = AMBIGUOUS_POWER.test(msg);
      [rounded, unproved] = [ROUNDED_PIVOT.test(msg), msg.includes("cannot decide an equality of two constants")]; // 0071's, 0106's
      return out;
    };
    const read = (input: string): string => heard(() => giac.eval(input));
    const value = (text: string, precisions: readonly number[], tree?: boolean): GiacValue => heard(() => bridge.value(text, precisions, tree));
    const syntax = (failed: boolean): void => {
      if (failed && /syntax error/.test(msg)) throw new GiacSyntaxError(msg.trim());
    };
    this.strict = {
      eval: (input) => {
        const out = read(input);
        syntax(out === "undef");
        return out;
      },
      value: (text, precisions, tree) => {
        const v = value(text, precisions, tree);
        syntax(v.kind === "error");
        return v;
      },
      ambiguousPower: () => ambiguous,
      roundedPivot: () => rounded,
      unprovedEquality: () => unproved,
      digits: giac.digits,
    };
    this.watched = { eval: read, value, ambiguousPower: () => ambiguous, roundedPivot: () => rounded, unprovedEquality: () => unproved, digits: giac.digits };
  }

  /** Replays definitions (a fresh engine: at init, or the stored log on first launch; defsReplay.ts) and adds them to
   *  the log. Returns the time it took. */
  restore(stored: readonly DefEntry[]): number {
    const t0 = performance.now();
    const entries = this.defsLog.withoutFlags(this.defsLog.migrated(stored));
    this.defs.replay(entries);
    this.defsLog.record(entries.map((e) => ({ set: e })));
    // G67: a replayed body or command may have changed a Giac setting; G65: the table of stored names, in the same call
    const post = this.afterInput.after("", false, "full");
    this.commit(post);
    this.defsLog.otherToNames(entries, post);
    return performance.now() - t0;
  }

  /** G394: each name free in Giac, or the user's own (stored, and its value reads back as stored; giacFree.ts). */
  isGiacFree = (names: readonly string[]): boolean[] => giacFree(this.giac, names, { text: (n) => this.stored.get(n)?.text, digits: this.modeDigits });
  /** G46: what the last restore() changed in the entries it was given (flagged values resolved), for the client to
   *  keep and store; taken once (defsLog.ts). */
  takeMigrated(): DefChange[] {
    return this.defsLog.takeMigrated();
  }

  /** Refused before Giac runs it, with the words: a command N62 cannot serve (G174: NOT_HERE_HEADS, from the tree), G168's
   *  empty call, or a line by which one function would read a name another one binds (G912, G922: capture.ts). */
  private refusedFirst(input: string): { code: "notHere" | "unknownFunction" | "captured"; text: string } | null {
    if (wordsOf(input).some((w) => NOT_HERE_HEADS.has(w)) && this.tree.treeOf(input).heads.some((h) => NOT_HERE_HEADS.has(h))) return { code: "notHere", text: enEngine["error.notHere"] };
    if (this.unknownEmptyCall(input)) return { code: "unknownFunction", text: enEngine["error.unknownFunction"] };
    const text = this.captures.mayRefuse(input) ? this.captures.refusal(input, this.tree.treeOf(input)) : null;
    return text === null ? null : { code: "captured", text };
  }

  /** G354: a store into one of Giac's functions (`mean:=5`) that Giac answered with a value, not an error: the target's
   *  value after the run (bridge-3) still is Giac's function, so nothing was stored. Worded as the parser's refusal. */
  private unstored(input: string): string | null {
    const name = mayStore(input) ? functionTarget(input, this.tree.treeOf(input)) : null;
    return name !== null && this.giac.value(name, []).kind === "function" ? parseText("parse.builtInName", { name }) : null;
  }

  /** G174 (F87): restart, restart_vars or rm_all_vars alone (stores.ts clearingCall). Giac's answer lists every name it
   *  cleared, ours and the Ans slot among them (storing it in the slot is a recursive definition), so the command runs
   *  alone; the answer to evaluate is the list of the user's names it cleared (G93's lost, of the call after it). */
  private clearing(input: string, mode: () => void): { post: AfterInput; answer: string } | null {
    if (!clearingCall(input)) return null;
    this.need(input);
    mode();
    this.giac.eval(input);
    const post = this.afterInput.after(input, false, true);
    return { post, answer: `[${[...post.lost].sort().join(",")}]` };
  }

  /** G168 (F109): the input is `name()` of a name that is neither Giac's, nor stored in this engine, nor one of our
   *  library definitions (Giac drops the empty call: `type(DelAVars())` is identifier), so no value and no refusal would come. */
  private unknownEmptyCall(input: string): boolean {
    const name = leadingName(input.trim());
    if (name === null || wholeCall(input, name, "typed")?.join("") !== "") return false;
    return notBuiltin(this.giac)(name) && !(name in ENGINE_DEFINITIONS) && !WORKER_DEFINITION_NAMES.includes(name) && !this.byName.has(name) && !this.pending.has(name) && !this.stored.has(name) && !this.skipped.has(name);
  }

  /** Giac's tree of a text (bridge-2), never evaluated: what a library file's bodies store (library.ts parseLibrary). */
  readonly parse = (text: string): GiacParse => this.bridge.parse(text);

  /** G93: a command cleared our definitions (restart(0), restart_vars(0); usual.cc:251): they load again on next use
   *  (needOurs, the units on the next units request), and pasdeg is set again now, for the current mode (a raw eval or
   *  the replay has no mode setup; the settings check after the input already put Giac's context back). */
  private oursGone(): void {
    this.loaded.clear();
    this.unitsLoaded = false;
    this.giac.eval(pasdegCommand(this.modeAngle));
  }

  /** The table the last call read becomes the host's (after the input's facts were taken from the one before). */
  private commit(post: AfterInput): void {
    if (post.table) this.stored = post.table;
    if (post.skipped) this.skipped = post.skipped;
    this.afterInput.post = null;
  }

  eval(input: string): { output: string; ok: boolean; engineMs: number; defs: DefChange[] } {
    this.tree.parsed = null;
    this.afterInput.assumeRisk = false;
    this.need(input);
    const t0 = performance.now();
    const output = this.giac.eval(input);
    const ok = !isError(output);
    let defs: DefChange[] = [];
    if (ok && this.tree.formFor(input).stores) {
      const post = this.afterInput.after(input, true, true);
      defs = this.defsLog.followLost(post, this.defsLog.defsAfter(input, [input], output, null, null, "home", 12, undefined, post));
      this.commit(post);
    } else if (this.afterInput.assumeRisk || this.afterInput.callsDefining(input, namesAssuming, true)) {
      const post = this.afterInput.after(input, false, false);
      defs = this.defsLog.followLost(post, defs);
      this.commit(post);
    }
    return { output, ok, engineMs: performance.now() - t0, defs };
  }

  /** G317, G328 (storedMark.ts sideShown): the preview, mark and Home facts of a name set beside the result. The input's tree is kept. */
  private side(name: string, view: "home" | "cas", home: { s: HomeSettings; float: boolean; alone: { lent: NameFacts | null } | null } | undefined, digits: number, angle: "rad" | "deg" | undefined): { shown: { preview: string; mark?: StoredMark }; facts?: NameFacts | null } {
    const parsed = this.tree.parsed;
    const { facts, ...own } = sideShown(this.watched, name, view === "home" && home ? { ...home, bodies: this.tree.bodiesFor(name), logged: this.byName } : null, digits, angle);
    this.tree.parsed = parsed;
    return { shown: { ...own, preview: dropAngleFactor(own.preview, "printed").slice(0, PREVIEW_MAX) }, ...(facts !== undefined ? { facts } : {}) };
  }

  /**
   * `consts` (G26): the constants the input holds by name (`pasc_<id>`) with their values and uncertainties. The
   * values are put in and the input evaluates as without the table; a numeric result from an inexact constant then
   * carries `uncDigits` (constUnc.ts). `chips` (G49): the chips it holds by name (`pasr_<k>`, chipFacts.ts). An exact
   * chip is put in as its value; any other is a Giac variable for this run, and its facts pass on as a stored float's
   * (M4-7). An input kept as typed in the log (`f(x):=…`, `a,b:=…`) gets every chip as its value, since the name
   * would outlive the run. A value stored from an input with an inexact constant or chip keeps `inexact` facts.
   * Without the tables, nothing changes.
   */
  home(typed: string, s: HomeSettings, consts?: ConstTable, chips?: ChipFactsTable, valueOnly?: boolean, src?: string): { result: HomeResult; defs: DefChange[] } {
    // G507: a line with a chip or a constant by name is not the text its definition stored (the value went in): no src
    this.lineSrc = srcOf(src, !consts && !(chips && Object.keys(chips).length));
    try {
      return this.homeEnter(typed, s, consts, chips, valueOnly);
    } finally {
      this.lineSrc = undefined;
    }
  }

  private homeEnter(typed: string, s: HomeSettings, consts?: ConstTable, chips?: ChipFactsTable, valueOnly?: boolean): { result: HomeResult; defs: DefChange[] } {
    this.afterInput.post = null;
    this.tree.parsed = null;
    this.afterInput.assumeRisk = false;
    // G91: a precision with no name in it (`approx(e,2*10)`) is read as the literal it gives
    const input = askedLiterals(this.giac, typed, () => this.useHomeMode(s));
    // R367f1: an app's value line (`valueOnly`) never stores: an input whose form stores (G100, a call into a program too) is refused unrun
    const no = valueOnly && this.tree.formFor(input).stores ? enEngine["error.notHere"] : null;
    if (no) return { result: { ok: false, display: no, path: "float-error", approximate: false, exactMs: 0, totalMs: 0, error: "notHere", ...safePrecision(no) }, defs: [] };
    const used = this.inputReads.usesOf(input); // G212: before the input runs (it may store to them), as cas()
    const reads = this.inputReads.valuesOf(used); // G213f1
    const unitNames = this.inputReads.unitNamesOf(input); // G392: before the run too (it may store to them)
    const through = this.inputReads.unitNamesOf(input, true); // G550: the σ names it reaches only through a body
    const programs = this.inputReads.programsOf(input); // R552f1
    const cleared = this.clearing(input, () => this.useHomeMode(s));
    const out = cleared ? this.homeRun(cleared.answer, s, false) : this.homeTabled(input, s, consts, chips, reads, through);
    if (out.result.ok) out.result.reads = reads;
    if (used.length && out.result.ok) out.result.uses = used;
    if (unitNames.length && out.result.ok) out.result.unitNames = unitNames;
    if (programs && out.result.ok) out.result.programs = programs;
    // G67, G65: the call after the input, if the run did not make it (an error: a syntax error ran nothing)
    const post = cleared?.post ?? this.afterInput.post ?? this.afterInput.after(input, false, out.result.error !== "syntax" && this.tree.formFor(input).stores);
    out.defs = this.defsLog.followLost(post, out.defs);
    this.commit(post);
    return post.reset ? { ...out, result: { ...out.result, settingReset: true } } : out;
  }

  private homeTabled(input: string, s: HomeSettings, consts?: ConstTable, chips?: ChipFactsTable, reads: readonly StoredRead[] = [], through: readonly string[] = []): { result: HomeResult; defs: DefChange[] } {
    const sigNamed = nameSigmaInputs(reads, this.byName); // G371: the stored names with σ the input reads, σ and value before the run
    if (!consts && !chips && !sigNamed.length && !through.length) return this.homeRun(input, s, false);
    const form = this.tree.formFor(input);
    const asg = form.assignment;
    const stateful = form.stores;
    const held = chips ? chipsIn(input, chips) : [];
    const keep = new Set(stateful && form.defined?.kind !== "var" ? [] : held.filter((k) => !literalChip(chips![k]!)));
    const named = chips ? withChipValues(input, chips, keep) : input;
    // G49f1: the facts an inexact chip or constant lends to a function defined from it (its value is put in).
    const lent: NameFacts[] = [
      ...held.filter((k) => !literalChip(chips![k]!)).map((k) => chipNameFacts(chips![k]!)),
      ...(consts !== undefined && inexactConstsIn(input, consts).length > 0 ? [{ exact: false, reliableDigits: null, inexact: true as const }] : []),
    ];
    const inexactIn = lent.length > 0;
    for (const k of keep) {
      this.giac.eval(chipCommand(k, chips![k]!));
      this.chipFacts.set(`${CHIP_PREFIX}${k}`, chipNameFacts(chips![k]!));
      if (holdsList(chips![k]!.value)) this.listChips.add(`${CHIP_PREFIX}${k}`);
    }
    try {
      const ran = consts ? withConstValues(named, consts) : named;
      const out = this.homeRun(ran, s, inexactIn, lent, formIn(form, ran));
      const unit = asg ? unitOfStore(asg.rhs, chips ?? {}, this.byName) : undefined; // G371: a unit chip's unit
      out.defs = this.defsLog.nameFacts(out.defs, asg?.name, undefined, unit);
      if (unit && out.result.ok) out.result.storedUnit = unit; // G932: a Units row draws it
      const chipSig = chipSigma(asg ? (formIn(form, named).assignment?.rhs ?? named) : named, chips ?? {}); // R61: σ chips (G26's body without)
      // G371: a name the run set again is left out (its σ and value were read before it, but a call may have set it
      // first); the store's own target is read before it is set, unless its right side stores (a program call)
      const changed = namesChanged(out.defs);
      const ownTarget = asg && !this.tree.storesIn(asg.rhs) ? asg.name : undefined;
      const sig = nameSigma(chipSig.body, sigNamed.filter((v) => !changed.has(v.stored) || v.stored === ownTarget), through.filter((n) => !changed.has(n))), inputs = [...chipSig.inputs, ...sig.inputs];
      // A setting the input changed was put back after its run: it is not run again (G67).
      if ((!consts && !inputs.length && !sig.through.length) || (stateful && !asg) || this.afterInput.post?.flagsChanged) return out;
      const n = constUncDigits(this.giac, sig.body, consts ?? {}, out.result, Math.trunc(out.result.digits ?? s.digits), inputs, (m) => this.stored.has(m) || this.skipped.has(m) || this.byName.has(m) || this.pending.has(m) || m === asg?.name || m === form.defined?.name, sigmaStart);
      // G550: σ inputs whose σ is not carried make the row ⚠ (nameSigma.ts withSigmaLost), never a bare value
      const lost = n && "lost" in n ? [...inexactConstsIn(sig.body, consts ?? {}).map((id) => CONST_PREFIX + id), ...chipSig.inputs.map((v) => v.key ?? v.name), ...sigNamed.filter((v) => sig.inputs.includes(v.input)).map((v) => v.stored)] : out.result.ok ? sig.through : [];
      if (lost.length || !n || "lost" in n) {
        const o = withSigmaLost(out, lost, asg?.name); // a name it stores is ⚠ when read, in this host's log too
        this.defsLog.record(o.defs.filter((c) => lost.length > 0 && "set" in c && c.set.name === asg?.name));
        return o;
      }
      const { uncTerms, ...unc } = n; // G274: the terms ride on the result, never in its facts
      return { result: { ...out.result, facts: { ...out.result.facts, ...unc }, ...(uncTerms ? { uncTerms } : {}) }, defs: this.defsLog.nameFacts(out.defs, asg?.name, unc, undefined) }; // G371: the store keeps σ
    } finally {
      if (keep.size) this.giac.eval(`purge(${[...keep].map((k) => CHIP_PREFIX + k).join(",")})`);
      this.chipFacts.clear();
      this.listChips.clear();
    }
  }

  /** `inexactIn` (G49): the input held a constant or chip that is not exact, so a value it stores is not exact.
   *  `lent` (G49f1): the facts of those chips and constants, for a function defined from them. */
  private homeRun(input: string, s: HomeSettings, inexactIn: boolean, lent: readonly NameFacts[] = [], given?: InputForm): { result: HomeResult; defs: DefChange[] } {
    this.need(input);
    this.useHomeMode(s);
    const t0 = performance.now();
    const first = refusedSpelling(input, enEngine["error.upperSpelling"]) ?? this.refusedFirst(input); // G924: Home alone; CAS reads them
    if (first) {
      const ms = performance.now() - t0;
      return { result: { ok: false, display: first.text, path: "float-error", approximate: false, exactMs: ms, totalMs: ms, error: first.code, ...safePrecision(first.text) }, defs: [] };
    }
    let result: HomeResult;
    // G100: a chip's or constant's input brings the form of its typed text (homeTabled), the value cut from this one
    const form = given ?? this.tree.formFor(input);
    try {
      result = homeEval(this.strict, input, s, undefined, form, this.tree.bodiesFor(input), false, this.byName);
    } catch (e) {
      if (!(e instanceof GiacSyntaxError)) throw e;
      const ms = performance.now() - t0;
      return {
        result: { ok: false, display: e.message, path: "float-error", approximate: false, exactMs: ms, totalMs: ms, error: "syntax", ...safePrecision(e.message) },
        defs: [],
      };
    }
    if (!result.ok) return { result: { ...result, error: result.error ?? "engine" }, defs: [] };
    const unstored = this.unstored(input);
    if (unstored) return { result: { ok: false, display: unstored, path: "float-error", approximate: false, exactMs: result.exactMs, totalMs: performance.now() - t0, error: "builtInName", ...safePrecision(unstored) }, defs: [] };
    // M4-7: a value computed from stored floats keeps their marks. An assignment's right side is what ran; a
    // self-reference (B:=B*2) already overwrote B, and other stateful inputs cannot run again, so neither is moved.
    const asg = form.assignment;
    const body = asg ? asg.rhs : input;
    const stateful = form.stores;
    const once = asg ? namesIn(asg.rhs, "typed").includes(asg.name) : stateful;
    const storing = !once && form.once;
    // G65: the call after the input: Giac's settings, the names it read, and the stored names when it may have stored
    const post = this.afterInput.after(input, true, stateful || storing, result.exact);
    const rerun = !once && !storing && !post.flagsChanged;
    const digits = Math.trunc(s.digits);
    result = inherited(this, result, post.reads, rerun ? toExactLiterals(body) : null, digits, digits);
    let defs: DefChange[] = [];
    if (stateful || storing) {
      // Replay the form that actually ran: exact for the exact paths, floats for the fallbacks.
      const ran =
        result.path === "exact" || result.path === "exact-big"
          ? [toExactLiterals(input)]
          : [`Digits:=${s.workDigits}`, input, `Digits:=${s.digits}`];
      // G49: an inexact input, or a result shown with ⚠ (G38's decision that did not hold), stores a value that is not
      // exact even when it prints as an exact rational. G65: a stored name also takes the facts of what the input read.
      const read = readsFacts(this, post.reads).facts;
      const fn = post.reads.fn;
      const facts = fn ? fnFacts(lent, read) : resultFacts(result);
      const inexact = !fn && facts !== null && (inexactIn || result.facts.warn !== undefined);
      // G48: a symbolic value's facts count only when they say it is not exact (a float in it, a ⚠).
      const own = inexact ? { ...facts, inexact: true as const } : result.value || result.items ? facts : null;
      defs = this.defsLog.defsAfter(input, ran, result.display, storeFacts(own, lent, read), fn ? facts : null, "home", digits, s.angle, post, { r: result, s, lent }); // S53f1, G317, G328
    }
    return { result, defs };
  }

  cas(typed: string, s: CasSettings, src?: string, later?: ReadonlySet<string>, lent?: ChipFactsTable): { result: CasResult; defs: DefChange[] } {
    this.lineSrc = srcOf(src, true);
    this.captures.later = later;
    try {
      return this.casEnter(typed, s, lent);
    } finally {
      this.lineSrc = undefined;
      this.captures.later = undefined;
    }
  }

  private casEnter(typed: string, s: CasSettings, lent?: ChipFactsTable): { result: CasResult; defs: DefChange[] } {
    this.tree.parsed = null;
    this.afterInput.assumeRisk = false;
    // G91: as in Home
    const input = askedLiterals(this.giac, typed, () => this.useCasMode(s));
    const used = this.inputReads.usesOf(input);
    const reads = this.inputReads.valuesOf(used); // G213f1
    const unitNames = this.inputReads.unitNamesOf(input); // G874: before the run, as home()
    const programs = this.inputReads.programsOf(input); // R552f1
    this.afterInput.post = null;
    const cleared = this.clearing(input, () => this.useCasMode(s));
    const out = casLent(this.casRun(cleared?.answer ?? input, s, lentFactsOf(lent)), this.defsLog, lent, this.tree.formFor(input).defined?.kind === "fn"); // G914
    if (used.length && out.result.ok) out.result.uses = used;
    if (out.result.ok) out.result.reads = reads;
    if (unitNames.length && out.result.ok) out.result.unitNames = unitNames;
    if (programs && out.result.ok) out.result.programs = programs;
    // G67, G65: the call after the input, if the run did not make it (an error or a refusal)
    const post = cleared?.post ?? this.afterInput.post ?? this.afterInput.after(input, false, out.result.error !== "syntax" && this.tree.formFor(input).stores);
    out.defs = this.defsLog.followLost(post, out.defs);
    this.commit(post);
    if (post.reset) out.result.settingReset = true;
    return out;
  }

  private casRun(input: string, s: CasSettings, lent: readonly NameFacts[]): { result: CasResult; defs: DefChange[] } {
    this.need(input);
    this.useCasMode(s);
    const t0 = performance.now();
    const fail = (text: string, error: CasError): { result: CasResult; defs: DefChange[] } => ({
      result: { ok: false, text, latex: "", timedOut: error === "timeout", error, engineMs: performance.now() - t0, facts: failedFacts() },
      defs: [],
    });
    const first = this.refusedFirst(input);
    if (first) return fail(first.text, first.code);
    // P9 (docs/04 section 2.9): typed decimals are exact rationals, as in Home; approx() gives decimals.
    const test = input.includes(EQ_INEXACT_FLAG);
    if (test) this.giac.eval(`purge(${EQ_INEXACT_FLAG},${EQ_DIFF})`);
    // G39: `a:=sum(cos(k),k,1,inf)` must store nothing when its value is refused, so an assignment whose value holds a
    // definite integral, a series or a limit runs its right-hand side first, is checked, and only then stored.
    // G100: how the input stores, from its tree (stores.ts); the value is cut from the exact text; G847: icdfForms.ts
    const form = this.tree.formFor(input), once = form.once || (!form.assignment && form.stores); // G847 fix round 2: an error of `once` is not run again
    const userFn = ((b) => (name: string): boolean => b(name) && !(name in ENGINE_DEFINITIONS) && !WORKER_DEFINITION_NAMES.includes(name))(notBuiltin(this.giac));
    const typedExact = toExactLiterals(input), { text: exactInput, hidden: icdfHidden } = icdfForms(this.giac, typedExact, userFn, once, form.noValue, this.tree.isProgram);
    const asg0 = formIn(form, exactInput).assignment;
    const badIndex = indexRefusal(this.giac, asg0 ? asg0.rhs : exactInput, this.tree.isList); // R630: an index of a list or matrix, as in Home, nothing stored
    if (badIndex) return fail(badIndex.text, badIndex.code);
    // G57: so does one whose value rests on a decision, which may be refused as undecided.
    // G97: and one whose value may be a power of a non-square matrix, which is refused; G106: or a list plus a number;
    // G111: or a call that may read one list as its argument list; G148: or an approx or evalf, refused past the range;
    // G225f1: or lists combined by position, whose sizes may differ. A name that holds a list is read from the stored
    // table (isList), so routing an assignment costs no engine call; G103 can read a value's kind later (docs/04 6.1).
    const guarded =
      asg0 && !form.once && (callsIn(asg0.rhs).length || mayApproxRange(asg0.rhs) || mayPowerMatrix(asg0.rhs) || mayCombineLists(asg0.rhs, this.tree.isList) || mayListAsArguments(asg0.rhs) || restsOnDecision(asg0.rhs, "typed", "", notBuiltin(this.giac))) ? asg0 : null;
    // G38 (docs/04 2.4 rule 2): Giac decides signs, comparisons and floor at Digits, so the evaluation runs at P; the
    // mode's Digits stays the setting, which prints the floats of a non-number.
    const digitsSet = Math.trunc(s.digits);
    const held = guarded || form.stores ? null : holdHugeDecisions(this.giac, exactInput, valuePrecision(digitsSet), (e) => withDigits(this.giac, valuePrecision(digitsSet), digitsSet, () => this.giac.eval(`(${e})`)), userFn); // G815 fix round 2: an abs over an angle past the cap, held (not in a store, which runs once)
    const body = held?.held ?? (guarded ? guarded.rhs : exactInput);
    const run = (e = body): string => withDigits(this.giac, valuePrecision(digitsSet), digitsSet, () => this.strict.eval(`pcasans:=(${e})`));
    let text: string;
    let ambiguous: boolean, unproved: boolean;
    try {
      text = run(); if (isError(text) && body === exactInput && exactInput !== typedExact) text = once ? typedError(this.giac, text, typedExact) : run(typedExact); // G847: as typed
      [ambiguous, unproved] = [this.strict.ambiguousPower(), this.strict.unprovedEquality()];
    } catch (e) {
      if (e instanceof GiacSyntaxError) return fail(e.message, "syntax");
      throw e;
    }
    // A call to a stored function that stores (inc(x):={c:=c+1;c}) must not run again either, assigned or not (form.once).
    const single = form.stores;
    // G171: an input that ran once too (not a definition); its refused store is purged, so no name keeps Giac's answer
    const onceRun = single && !guarded;
    // G314: the steps are casSteps.ts's; r carries the run and its current answer
    const r: CasRun<AfterInput> = {
      giac: this.giac, watched: this.watched, host: this, byName: () => this.byName, input, s, t0, exactInput, test, form, asg0, guarded, digitsSet, body, bare: held?.bare ?? null, run,
      ambiguousPower: this.strict.ambiguousPower, unproved, single, onceRun, userFn, icdfHidden, text, ambiguous, fail,
      shapes: () => onceRun && form.noValue ? false : nonSquarePower(this.giac, onceRun && asg0 ? asg0.rhs : body, r.text, r.ambiguous, () => false, performance.now() - t0, userFn, this.tree.bodiesFor(input), onceRun, "pcasans"),
      // G65: the call after the input (its checks ran it again; nothing after this does but print the result).
      after: () => this.afterInput.after(input, true, single, r.text),
      // G49f3: a function defined here keeps the facts of the names its body holds, as in Home (fnFacts).
      defsOf: (post, preview, facts) => {
        if (!single) return [];
        const read = readsFacts(this, post.reads).facts;
        const fn = post.reads.fn ? fnFacts([...lent, ...(facts ? [facts] : [])], read) : null;
        return this.defsLog.defsAfter(input, [typedExact], preview, storeFacts(facts, lent, read), fn, "cas", Math.trunc(s.digits), s.angle, post);
      },
    };
    if (isError(text)) return casErrorAnswer(r);
    const unstored = this.unstored(input);
    if (unstored) return fail(unstored, "builtInName");
    const decided = casDecide(r);
    const checked = casRefusals(r, decided);
    return "result" in checked ? checked : casAnswer(r, decided, checked);
  }

  solve(req: SolveRequest, s: HomeSettings): SolveOutcome {
    // G83f1: the request's expressions only (its keys and JSON would name a pending function or match LOAD_ALL)
    this.need(expressionsOf(req.kind === "poly" ? [req.equation] : req.equations, req.knowns?.map((k) => k.value)));
    this.useSolveMode(s);
    // G65: no read of the stored names after it: Solve puts back the very values it freed (solve.ts withUnassigned)
    return solveRequest(this.giac, req, s);
  }

  unknowns(equations: string[]): string[] {
    this.need(equations.join(";"));
    return unknownsOf(this.giac, equations);
  }

  analyze(req: AnalysisRequest, s: HomeSettings): AnalysisResult {
    const r = req as Partial<Record<"f" | "g" | "x0" | "lo" | "hi" | "a" | "b", string>>;
    this.need(expressionsOf([r.f, r.g, r.x0, r.lo, r.hi, r.a, r.b]));
    this.useSolveMode(s);
    // G65: it stores only our own pas* names, so the table of stored names stays as it is
    return analyze(this.giac, req, s);
  }

  /** The unit view (G16, docs/04 4.2): in Home's mode, with our unit definitions loaded on the first request; R121: its
   *  tree's stored user names (facts.ts usedBy; no chip, none the view read as a chip with its unit: R315, job.names) are named. G390: a store is refused first. A syntax error or a timeout is an engine error. */
  units(job: UnitJob, s: HomeSettings): Quantity | UnitError {
    const { letters: _l, ...plain } = job; // G387: a formula result is unitsOrFormula's, so no job here asks for one
    return withoutFormula(this.unitsOrFormula(plain, s));
  }

  /** G387: units(), and with the job's `letters` a FormulaResult (docs/04 4.2): the worker's answer to a unit job. */
  unitsOrFormula(job: UnitJob, s: HomeSettings): Quantity | FormulaResult | UnitCheck | UnitError {
    // G390: a store of any depth (sto, =>, purge too) would leave a name holding our dimension symbols: refused before any eval
    if (this.bridge.parse(job.expr).targets.length) return { error: "store" };
    this.need(expressionsOf([job.expr, job.check, job.end]));
    this.loadUnits();
    this.useHomeMode(s);
    try {
      // the stored names read (not a chip, not ours): G387's mark reads their facts; R121: a name read as a chip with its
      // unit (R315f2) or one that took a slot (G387) is no pure number
      const stored = (): string[] => readsFrom(this.bridge.parse(job.expr)).names.filter((n) => this.stored.has(n) && !this.chipFacts.has(n) && !isOurs(n));
      // G387 (P20): the formula result's float leaf and free names (not ours, not stored) from the tree of pasuv's print; R347: its heads
      const tree = (p: GiacParse): ReturnType<FormulaReader["tree"]> => ({ float: p.float, free: p.reads.filter((n) => !isOurs(n) && !this.stored.has(n)), heads: p.heads });
      const reader: FormulaReader = { inexactNames: () => stored().some((n) => this.byName.get(n)?.facts !== undefined), tree: (text) => tree(this.bridge.parse(text)) };
      return unitAnswer(this.strict, job, s, reader, (t) => this.bridge.value(t, [], true).tree, () => stored().filter((n) => !job.names?.includes(n) && !job.slotted?.includes(n)));
    } catch (e) {
      if (e instanceof GiacSyntaxError) return { error: "engine", detail: e.message };
      throw e;
    }
  }

  /** G500: Solve with units (engine/unitDims.ts), in Solve's mode: no setting changes a dimension. */
  unitDims(equations: string[], unknowns: string[]): UnitDims {
    this.loadUnits();
    this.useSolveMode(defaultHomeSettings);
    return unitDimsEval(this.giac, DIMS_KIT, this.bridge, equations, unknowns, (t) => this.need(t));
  }
  private loadUnits(): void {
    if (!this.unitsLoaded) for (const d of [...UNIT_DEFINITIONS, ...dimsDefinitions(DIMS_KIT.bases.length)]) this.giac.eval(d);
    this.unitsLoaded = true;
  }

  /** Num table cells are Home evaluations, in Home mode (same budget per cell). */
  table(req: TableRequest, s: HomeSettings): HomeResult[][] {
    this.need(expressionsOf(req.fns));
    this.useHomeMode(s);
    return table(this.watched, req, s, (cell) => this.tree.formFor(cell));
  }

  /** R188: the names that hold a matrix, with their elements when `cells` (matrixRead.ts; R189 `check`: a store), in Home's mode. */
  matrices(names: readonly string[], s: HomeSettings, cells: boolean | "typed", check?: string): MatrixRead[] {
    this.need([...names, check ?? ""].join("\n"));
    this.useHomeMode(s);
    return readMatrices(this.giac, names, s.digits, cells, check === undefined ? undefined : { store: check, parse: (t) => this.bridge.parse(t) });
  }

  /** R361: by Function definition's Giac text, the names its tree reads (R361f1, G99: not a bound k), less x, constants
   *  and ours, each with kind and a variable's value, σ and unit (plotValues.ts); in Home's mode, the value at P digits. */
  plotValues(texts: readonly string[], s: HomeSettings): PlotValue[][] {
    const readsOf = (t: string): string[] => this.tree.treeFrom(t).reads.filter((n) => n !== "x" && !CONSTANT_NAMES.has(n) && !isOurs(n));
    const names = texts.map((t) => plotNames(t, readsOf, this.byName));
    this.need(names.flat().join("\n"));
    this.useHomeMode(s);
    const read = new Map(readPlotValues(this.giac, names.flat(), this.byName, valuePrecision(s.digits)).map((v) => [v.name, v]));
    return names.map((ns) => ns.flatMap((n) => read.get(n) ?? []));
  }

  private useCasMode(s: CasSettings): void {
    this.useWord(s);
    this.useMode(`cas${JSON.stringify(s)}`, s.digits, s.angle, () => {
      for (const c of casSetupCommands(s)) this.giac.eval(c);
      this.giac.setPowLimit(s.powLimit);
    });
  }

  private useHomeMode(s: HomeSettings): void {
    this.useWord(s);
    this.useMode(`home${JSON.stringify(s)}`, s.digits, s.angle, () => {
      for (const c of homeSetupCommands(s)) this.giac.eval(c);
      this.giac.eval(`Digits:=${Math.trunc(s.digits)}`);
      this.giac.setPowLimit(s.powLimit);
    });
  }

  private useSolveMode(s: HomeSettings): void {
    this.useWord(s);
    this.useMode(`solve${JSON.stringify(s)}`, s.digits, s.angle, () => {
      this.giac.eval(angleCommand(s.angle));
      this.giac.eval(`timeout ${SOLVE_HARD_TIMEOUT_S}`);
      this.giac.eval("ckevery 10");
      this.giac.eval("ckbudget 0"); // G82: Solve keeps its clock
      this.giac.eval(`Digits:=${Math.trunc(s.digits)}`);
      this.giac.setPowLimit(s.powLimit);
    });
  }

  /** R194: the word of the settings for the short forms of wordOps.ts; every request carries it (EngineCalc), absent: 64 bits
   *  unsigned. When it changes the loaded word ops are defined again (a stored function calling shl reads the new word). */
  private useWord(s: { word?: number; signed?: boolean }): void {
    const w = wordOfSettings(s);
    if (w.bits === this.word.bits && w.signed === this.word.signed) return;
    this.word = w;
    for (const [name, def] of Object.entries(wordDefinitions(w.bits, w.signed))) if (this.loaded.has(name)) this.giac.eval(def);
  }

  private useMode(key: string, digits: number, angle: "rad" | "deg", apply: () => void): void {
    if (key === this.modeKey) return;
    apply();
    this.modeKey = key;
    this.modeAngle = angle;
    this.modeDigits = Math.trunc(digits);
  }
}

/** G83f1: the expression strings of a request, for need(): one per line, the absent ones left out. */
function expressionsOf(...lists: (readonly (string | undefined)[] | undefined)[]): string {
  return lists.flatMap((l) => l ?? []).filter((t): t is string => t !== undefined).join("\n");
}

/** Builds the message handler used by the worker: init loads Giac, then requests go to EngineHost. */
export function createRequestHandler(load: GiacLoader, post: (r: Response) => void): (req: Request) => Promise<void> {
  // Calls that arrive while init is still loading the engine wait for it, in arrival order (a Plot
  // view restored at launch asks for the trace before the engine is up).
  let starting: Promise<EngineHost> | null = null;
  return async (req) => {
    try {
      if (req.type === "init") {
        starting = (async () => {
          const loaded = await load(req.baseUrl, req.module);
          const t1 = performance.now();
          loaded.giac.eval("0");
          const host = new EngineHost(loaded.giac, loaded.bridge);
          const t2 = performance.now();
          const replayMs = host.restore(req.replay);
          post({ id: req.id, type: "ready", instantiateMs: loaded.instantiateMs, initMs: t2 - t1, replayMs });
          return host;
        })();
        await starting;
        return;
      }
      if (!starting) throw new Error("engine not initialised");
      const host = await starting;
      switch (req.type) {
        case "define":
          post({ id: req.id, type: "defined", replayMs: host.restore(req.defs), defs: host.takeMigrated() });
          break;
        case "eval":
          post({ id: req.id, type: "result", ...host.eval(req.input) });
          break;
        case "home":
          post({ id: req.id, type: "home", ...host.home(req.input, req.settings, req.consts, req.chips, req.valueOnly, req.src) });
          break;
        case "cas":
          post({ id: req.id, type: "cas", ...host.cas(req.input, req.settings, req.src, undefined, req.lent) });
          break;
        case "solve":
          post({ id: req.id, type: "solve", result: host.solve(req.req, req.settings) });
          break;
        case "unknowns":
          post({ id: req.id, type: "unknowns", result: host.unknowns(req.equations) });
          break;
        case "analyze":
          post({ id: req.id, type: "analyze", result: host.analyze(req.req, req.settings) });
          break;
        case "table":
          post({ id: req.id, type: "table", result: host.table(req.req, req.settings) });
          break;
        case "matrices":
          post({ id: req.id, type: "matrices", result: host.matrices(req.names, req.settings, req.cells, req.check) });
          break;
        case "units":
          post({ id: req.id, type: "units", result: host.unitsOrFormula(req.job, req.settings) });
          break;
        case "unitDims":
          post({ id: req.id, type: "unitDims", result: host.unitDims(req.equations, req.unknowns) });
          break;
        case "plotValues":
          post({ id: req.id, type: "plotValues", result: host.plotValues(req.texts, req.settings) });
          break;
        case "library":
          post({ id: req.id, type: "library", ...importText(host, req.input, req, req.log, req.replace) });
          break;
        case "libraryExport":
          post({ id: req.id, type: "libraryExport", ...exportText(req.log, req) });
          break;
        case "giacFree":
          post({ id: req.id, type: "giacFree", result: host.isGiacFree(req.names) });
          break;
      }
    } catch (e) {
      const dead = req.type === "init" ? startDead(e) : deadEngine(e); // G318: a failed start is classed by when it happened
      post({ id: req.id, type: "fatal", message: e instanceof Error ? e.message : String(e), ...(dead ? { dead } : {}) });
    }
  };
}
