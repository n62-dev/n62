// SPDX-License-Identifier: GPL-3.0-or-later
// The Solve app: equations E1…E9, E0 in Symb; in Num the unknowns of the equations that are on, each
// with a value that is the guess and, after a solve, the answer. All maths goes through Calc.solve
// (app/src/engine/solve.ts): every root is substituted back, and a failed check shows ⚠.
// Our defaults (docs/decisions.md; the reference's behaviour is G2 items 12-14, 20, 21):
//   - one equation on: Solve finds the selected unknown, the other unknowns keep their values;
//   - several equations on: Solve finds as many unknowns as there are equations, starting with the
//     selected one and then in list order; the rest keep their values;
//   - Polynomial roots lists every root (complex too) of the one equation in the selected unknown.
import { CalcCancelled, engineFormat, IDENT, type Calc, type KnownValue, type SolveOutcome, type ValueFacts } from "../../calc/port.ts";
import { confirmedText, isWarned } from "../../calc/shown.ts";
import { names as giacNames } from "../../engine/giacPrint.ts";
import { decimalLatex } from "../../engine/decimalLatex.ts";
import { confirmed, exactFacts } from "../../engine/trust.ts";
import { mathJsonToGiac } from "../../input/emit.ts";
import { DEFAULT_USER_FUNCTIONS, userFunctionsOf } from "../../input/latex-to-giac.ts";
import { parseFailText } from "../../input/errors.ts";
import { parseLatex } from "../../input/parse.ts";
import { numberSource } from "../../clipboard/source.ts";
import { tc } from "../../clipboard/strings.ts";
import { commaResult } from "../../state/displayMode.ts";
import { drawnGroups } from "../grouped.ts";
import { t } from "../../i18n/index.ts";
import { numText } from "../../i18n/enNum.ts";
import { modeRow } from "../modeRow.ts";
import { parseDec, plainNumber, showDecimal, sameDecimal } from "../decimal.ts";
import { lineValue, storedValue, valueText, type LineValue } from "../numLine.ts";
import { decimalFromString, ZERO_VALUE } from "../../engine/format.ts";
import type { TextOptions } from "../../clipboard/text.ts";
import { slotNames, SlotsState, type SlotsJson } from "../slots.svelte.ts";
import { answerChip, answerShown } from "../toHome.ts";
import type { RowMark, SolveRow } from "../appRow.ts";
import { validChips } from "../../input/chips.ts";
import type { Info } from "../../engine/infoCodes.ts";
import type { InfoLine } from "../infoLine.ts";
import type { AppHost, AppInstance, MenuItem, NavDir, UnitRowBox, ViewId } from "../types.ts";
import { restoredUnits, type RowUnit } from "./units.ts";
import type { UnitSlot } from "../../units/types.ts";
import type { UnitSource } from "./withUnits.ts";
import { unitLatex } from "../../input/chipUnit.ts";

export interface SolveReport {
  /** What was solved for, e.g. ["X", "Y"]. */
  names: string[];
  /** The engine's info line, as codes (G505); the view words it (infoLine.ts). */
  info: Info;
  /** A message of the app before it (working, too few unknowns, no root); the info follows in parentheses. */
  lead?: string;
  warn: boolean;
  ok: boolean;
  /** Polynomial roots, formatted (kind "poly" only). */
  roots?: string[];
  /** Per root: fewer digits are confirmed than shown (⚠, docs/04 2.4). */
  rootWarns?: boolean[];
  /** R1105: per root, the sign the list writes: `=` only when To Home's chip of it is exact (answerChip), else `≈`. */
  rootSigns?: ("=" | "≈")[];
}

interface Stored {
  slots: SlotsJson;
  values: Record<string, string>;
  selected: string;
  /** M4-10: the ⚠ of each answer, kept across a reload */
  warned?: Record<string, boolean>;
  /** The full value (Copy, docs/04 2.6) of the unknowns a solve answered; an edit drops it. */
  copies?: Record<string, string>;
  /** G68f1: the confirmed digits of each copy, from its result's facts, or "exact"; dropped with the copy. A copy without
   *  an entry (saved before G68f1) is replaced on restore by the shown value, with its shown digits. */
  confirmed?: Record<string, Confirmed>;
  /** R367: a known typed as an expression, Ans or a stored name, or started from Home's stored value: the text the engine
   *  takes (`2*pi*50`, `1/3`, `4700`), its facts and every digit (Copy); dropped by an edit or an answer. A record saved
   *  before R367 has none: each value is then a plain number, as it was. */
  entered?: Record<string, Entered>;
  /** R502: the unit of a row, and it as written (`m/s`). A record saved before R502 has neither: no row has a unit. */
  units?: Record<string, UnitSlot>;
  unitTexts?: Record<string, string>;
}

/** R367: what a known entered through Home's path keeps (Stored.entered). */
interface Entered {
  text: string;
  facts: ValueFacts;
  /** R367f1: every digit the engine kept (40 at most), a plain decimal: Copy writes its confirmed digits, as an answer's
   *  copy (`2*pi*50` copies as 314.159265358979…, `1/3` as 0.333…). Absent (unreadable): Copy writes the value. */
  decimal?: string;
}

/** R367: the facts of a stored Entered, checked (an unknown shape is no record: the value stays a plain number). */
function enteredFacts(x: unknown): ValueFacts | undefined {
  if (!x || typeof x !== "object") return undefined;
  const f = x as Partial<ValueFacts>;
  const d = f.reliableDigits;
  if (typeof f.exact !== "boolean" || !(d === null || (Number.isInteger(d) && (d as number) >= 0))) return undefined;
  const warn = f.warn === "unaudited" || f.warn === "unchecked" ? f.warn : undefined;
  return { exact: f.exact, reliableDigits: d as number | null, ...(warn ? { warn } : {}) };
}

/** R367f2: a stored value as plain data, all the way down (objects and arrays copied, through a state proxy too): an
 *  Entered and its facts, passed on whole (ValueFacts is never copied field by field), so the record clones. */
function plainCopy<T>(x: T): T {
  if (Array.isArray(x)) return x.map(plainCopy) as T;
  if (x === null || typeof x !== "object") return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plainCopy(v)])) as T;
}

/** Confirmed digits of a copy, or "exact" (an exact rational root: an exact known, never moved). */
type Confirmed = number | "exact";

/** R367: an entered known as the engine takes it: its exact text, never moved (`2*pi*50` is π itself); a text of digits
 *  only (an inexact Ans) with its confirmed digits, moved as an answer is (G68f1). A ⚠ passes on (docs/04 2.4). */
function enteredKnown(name: string, e: Entered): KnownValue {
  const f = parseDec(e.text) ? e.facts : { exact: true, reliableDigits: null, ...(e.facts.warn ? { warn: e.facts.warn } : {}) };
  return f.exact && !f.warn ? { name, value: e.text } : { name, value: e.text, facts: f };
}

/** R521: Solve with units (withUnits.ts), loaded by the first solve or chip with a unit; one import, so one preload list. */
const withUnits = () => import("./withUnits.ts");

/** R368: a stored value as an app's row keeps it: a plain decimal with `E` (the app's store writes `e`). */
const rowDecimal = (v: string): string => v.toUpperCase(); // digits, a point, a sign and the exponent's e

/** R368f1: two texts are the same plain decimal (parseDec; `2.50` is `2.5`); an expression (`2*pi*50`) is none. */
/** Significant digits a plain decimal shows (trailing zeros dropped, so never more than are confirmed). */
const shownDigits = (v: string): number => decimalFromString(v.replace("E", "e"))?.digits.length ?? 0;

/** An equation typed on the entry line as Giac text, or why it does not parse. */
export function compileEquation(latex: string, userFunctions: ReadonlySet<string> = DEFAULT_USER_FUNCTIONS): { giac: string; error: string } {
  if (latex.trim() === "") return { giac: "", error: "" };
  try {
    return { giac: mathJsonToGiac(parseLatex(latex, { userFunctions }), { realOddRoots: true, userFunctions }), error: "" };
  } catch (e) {
    return { giac: "", error: parseFailText(e) };
  }
}

export class SolveApp implements AppInstance {
  readonly id = "solve" as const;
  readonly views: readonly ViewId[] = ["symb", "num"];
  readonly slots = new SlotsState(slotNames("E"));
  giac = $state<string[]>([]);

  /** Unknowns of the equations that are on, in order of appearance. */
  unknowns = $state<string[]>([]);
  /** Value of each variable as a plain decimal (the guess, then the answer). Kept for names not shown. */
  values = $state<Record<string, string>>({});
  selected = $state("");
  /** Variables whose answer has fewer confirmed digits than shown: the table marks them ⚠ (docs/04 2.4). */
  warned = $state<Record<string, boolean>>({});
  report = $state<SolveReport | undefined>(undefined);
  /** The full value of each answered unknown, as Copy gives it (every confirmed digit, up to 40); absent = the stored value. */
  copies = $state<Record<string, string>>({});
  /** G68f1: confirmed digits of each copy, from the result's facts (never counted from the copy text), or "exact". */
  confirmed = $state<Record<string, Confirmed>>({});
  /** R367: the knowns entered as an expression, Ans or a name, or started from Home: their exact text and facts. */
  entered = $state<Record<string, Entered>>({});
  /** R502: the rows that hold a unit (units.ts). */
  units = $state.raw<Record<string, RowUnit>>({});
  /** R521: where a solve with units reads its factor table (withUnits.ts; tests set their own). */
  unitSource: UnitSource = {};

  private jobs = $state(0);
  private readonly host: AppHost;
  private readonly calc: Calc;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: AppHost) {
    this.host = host;
    this.calc = host.calc;
    this.giac = this.slots.names.map(() => "");
  }

  get busy(): boolean {
    return this.jobs > 0;
  }
  /** Giac text of the equations that are on and parse. */
  get active(): string[] {
    return this.slots.active.map((i) => this.giac[i] ?? "").filter((g) => g !== "");
  }
  /** G68: what an unknown carries into the engine: every confirmed digit of an answer (typed values stay exact), its facts;
   *  R521: and its row's slot, so the number goes in with its unit. */
  known(name: string): KnownValue & { slot?: UnitSlot } {
    const k = this.knownValue(name);
    const u = this.units[name];
    return u ? { ...k, slot: u.slot } : k;
  }
  private knownValue(name: string): KnownValue {
    const full = this.copies[name];
    const e = this.entered[name];
    if (full === undefined && e) return enteredKnown(name, e);
    if (full === undefined) return { name, value: this.value(name) };
    const c = this.confirmed[name];
    // A copy always has an entry (keepFull, restore); a missing one is not taken for exact. The ⚠ an answer was shown
    // with passes on as `unchecked` (the table keeps the mark, not which warning made it).
    // An exact root with no ⚠ goes in as a typed value does.
    const warn = this.warned[name] === true;
    const value = full.replace("E", "e");
    if (c === "exact" && !warn) return { name, value };
    const facts: ValueFacts = c === "exact" ? exactFacts() : confirmed(c ?? shownDigits(full));
    return { name, value, facts: warn ? { ...facts, warn: "unchecked" } : facts };
  }
  value(name: string): string {
    return this.values[name] ?? "0";
  }
  fmtValue(name: string): string {
    const s = this.host.settings;
    return this.mark(showDecimal(this.value(name), s.digits, engineFormat(s.format)));
  }
  /** R108: a drawn number or root with the decimal comma when that is the mark (as Home draws it). */
  mark(text: string): string {
    return this.host.settings.decimalMark === "comma" ? commaResult(text, false) : text;
  }
  /** R125: a value or root as the Num view draws it, in digit groups (Copy and the entry line take `fmtValue`, `mark`). */
  drawn(text: string): string {
    return drawnGroups(text, this.host.settings);
  }

  // ---- framework hooks
  entryLabel(view: ViewId): string | undefined {
    if (view === "symb") return `${this.slots.names[this.slots.selected]}:`;
    if (view === "num") return this.selected ? `${this.selected}=` : undefined;
    return undefined;
  }

  show(view: ViewId): void {
    if (view === "symb") this.host.setEntry(this.slots.latex[this.slots.selected] ?? "");
    if (view === "num") void this.refreshUnknowns();
  }

  enter(view: ViewId, latex: string): void {
    if (view === "symb") {
      // R261: an empty line leaves the equation alone (Menu › Clear empties it); the stored text comes back on the line
      if (latex.trim() !== "") this.define(this.slots.selected, latex);
      this.host.setEntry(this.slots.latex[this.slots.selected] ?? "");
    } else if (view === "num" && this.selected) {
      this.enterLine(this.selected, latex);
    }
  }
  /** A line on a known's value. `taken` runs once the value is in (R502: the row's unit goes in with it), never for a line refused or replaced. */
  private enterLine(sel: string, latex: string, taken?: () => void): void {
    // R76f1: Enter empties the line. A line left as the app loaded it (a root's 12-digit display) changes nothing.
    if (latex === "" || latex === this.lineOf(sel)) {
      this.host.setEntry("");
      return taken?.();
    }
    const v = plainNumber(latex);
    // R367f2: each line on a known gets a number; a Home call that returns after a later line on it is dropped
    const n = (this.lines[sel] = (this.lines[sel] ?? 0) + 1);
    // R367: a plain number is kept as typed at once; anything else goes through Home's path (an expression, Ans, a name)
    if (v !== undefined) {
      this.setKnown(sel, { shown: v, decimal: v, text: v, facts: exactFacts(), expr: false, warned: false });
      taken?.();
    } else this.entering = Promise.all([this.entering, this.enterValue(sel, latex, n, taken)]).then(() => undefined);
  }
  /** R502: the units key in Num: the selected row's box, after the line or (an empty line) the row's value. */
  unitRow(view: ViewId, line: string): UnitRowBox | undefined {
    const name = this.selected;
    if (view !== "num" || !name || this.busy) return undefined;
    const held = this.units[name];
    return {
      latex: line || this.lineOf(name),
      ...(held ? { slot: held.slot } : {}),
      set: (unit) => this.enterLine(name, line, () => this.setUnit(name, unit)),
      refuse: (message) => {
        this.report = { names: [name], info: [], lead: message, warn: true, ok: false };
      },
    };
  }
  private setUnit(name: string, unit: RowUnit | null): void {
    const { [name]: _gone, ...rest } = this.units;
    this.units = unit ? { ...rest, [name]: unit } : rest;
    // the row's value is held with its unit, so Home's stored value never takes its place (startFromHome)
    if (unit && !(name in this.values)) this.values = { ...this.values, [name]: this.value(name) };
    this.report = undefined;
    this.save();
  }
  /** R502: until G501 Polynomial roots solves no row unit-blind: a unit on an unknown of the equation says so instead. */
  private unitsWait(names: string[]): boolean {
    if (!this.unknowns.some((u) => u in this.units)) return false;
    this.report = { names, info: [], lead: numText("solve.unitsNext"), warn: true, ok: false };
    return true;
  }
  /** R367: settles when every value line sent through Home's path is in (the solves wait for it, R367f2; tests, the e2e). */
  entering: Promise<void> = Promise.resolve();
  /** R367f2: the number of the last line entered on each known. */
  private readonly lines: Record<string, number> = {};
  private async enterValue(name: string, latex: string, n: number, taken?: () => void): Promise<void> {
    const v = await this.job(() => lineValue(this.host, latex));
    if (this.lines[name] !== n) return; // a later line replaced it (a plain number at once, or a Home call that came first)
    if (!v) return this.host.notice(numText("num.notNumber")); // R99: never a silent refusal
    this.setKnown(name, v);
    taken?.();
  }
  /** A known's new value: a typed number, or an entered one with its exact text and facts (R367). */
  private setKnown(name: string, v: LineValue): void {
    this.values = { ...this.values, [name]: v.shown };
    this.dropCopy(name);
    if (v.expr) this.entered = { ...this.entered, [name]: { text: v.text, facts: v.facts, decimal: v.decimal } };
    this.warned = { ...this.warned, [name]: v.warned }; // R367f2: Home's ⚠ (fewer digits confirmed than shown) stays on the row
    this.report = undefined;
    if (this.selected === name) this.host.setEntry("");
    this.save();
  }

  nav(view: ViewId, dir: NavDir, edited: boolean): boolean {
    if (edited || (dir !== "up" && dir !== "down")) return false;
    if (view === "symb") {
      this.slots.move(dir === "up" ? -1 : 1);
      this.host.setEntry(this.slots.latex[this.slots.selected] ?? "");
      this.save();
      return true;
    }
    if (view === "num") {
      const i = this.unknowns.indexOf(this.selected);
      const j = Math.min(this.unknowns.length - 1, Math.max(0, i + (dir === "up" ? -1 : 1)));
      if (this.unknowns[j] !== undefined) this.selectUnknown(this.unknowns[j] as string);
      return true;
    }
    return false;
  }

  // ---- Copy (docs/04 section 2.6): the full value of a root; Menu: as shown
  /** Every confirmed digit of the unknown's value (the engine's, when a solve gave it or it was entered through Home's
   *  path, R367f1), else the stored value. */
  async fullOf(name: string): Promise<string> {
    await this.settling; // the answer's full text is still being made (the copy code loads on first use)
    return this.copies[name] ?? (await this.enteredCopy(name, { kept: true })) ?? this.value(name);
  }
  /** R367f1: an entered known as Copy writes it: the engine's value with its facts, as keepFull copies an answer. */
  private async enteredCopy(name: string, o: TextOptions): Promise<string | undefined> {
    const e = this.entered[name];
    const re = e?.decimal !== undefined ? decimalFromString(e.decimal) : null;
    if (!e || !re) return undefined;
    const { copyFull } = await import("../../clipboard/impl.ts");
    return copyFull(numberSource(this.value(name), { value: { re, im: ZERO_VALUE }, facts: e.facts }), o);
  }
  async copyValue(name: string, shown = false): Promise<void> {
    const unit = this.units[name]; // R502: a row's value never leaves it without its unit
    const text = shown ? this.fmtValue(name) : this.mark(await this.copyText(name));
    this.host.copy(unit ? `${text} ${unit.text}` : text);
  }
  /** G796: a ⚠ answer keeps every confirmed digit (known, toHome) but Copy writes no more than the settings' digits show. */
  private async copyText(name: string): Promise<string> {
    const full = await this.fullOf(name);
    const k = this.known(name);
    if (this.warned[name] !== true || !k.facts) return full;
    const s = this.host.settings; // G796f1: the format and digits fmtValue draws it with
    if (!(name in this.copies) && name in this.entered) return (await this.enteredCopy(name, { display: { format: s.format, digits: s.digits } })) ?? full;
    const { copyFull } = await import("../../clipboard/impl.ts");
    return copyFull(numberSource(full, { full: k.value, facts: k.facts }), { display: { format: s.format, digits: s.digits } }) ?? full;
  }
  private settling: Promise<void> = Promise.resolve();
  /** Waits for keepFull; a failed copy load leaves the stored value as the known. */
  private async settled(): Promise<void> {
    try {
      await this.settling;
    } catch (e) {
      console.warn("solve app:", e);
    }
  }
  private dropCopy(name: string): void {
    if (name in this.entered) {
      const { [name]: _e, ...left } = this.entered;
      this.entered = left;
    }
    if (name in this.confirmed) {
      const { [name]: _n, ...kept } = this.confirmed;
      this.confirmed = kept;
    }
    if (!(name in this.copies)) return;
    const { [name]: _gone, ...rest } = this.copies;
    this.copies = rest;
  }
  /** Keep the full value of an answer next to the stored one (lazy: the copy code is not in the start chunk). */
  private async keepFull(name: string, display: string, r: Parameters<typeof isWarned>[0] & { full?: string }): Promise<void> {
    const { copyFull } = await import("../../clipboard/impl.ts");
    const text = copyFull(numberSource(display, r), { kept: true }); // every confirmed digit: Copy cuts a ⚠ one (copyText)
    if (text !== undefined && this.values[name] === display.replace("E", "e")) {
      this.copies = { ...this.copies, [name]: text };
      // An exact rational root (reliableDigits null) stays an exact known.
      const d = r.facts.reliableDigits;
      const c: Confirmed = d === null ? "exact" : d;
      this.confirmed = { ...this.confirmed, [name]: c };
      this.save();
    }
  }

  menu(view: ViewId): MenuItem[] {
    if (view === "symb") {
      const empty = (this.slots.latex[this.slots.selected] ?? "") === "";
      return [{ id: "clear", label: numText("slot.clear"), slotRow: true, disabled: empty, reason: numText("why.emptySlot"), run: () => this.clearSlot() }, ...this.pasteRow(view), modeRow(this.host)];
    }
    if (view !== "num") return [];
    const none = !this.selected || this.active.length === 0;
    const noValue = !this.selected;
    return [
      { id: "solve", label: numText("solve.solve"), disabled: none, reason: numText("why.noEquation"), run: () => void this.solve() },
      {
        id: "poly",
        label: numText("solve.polyRoots"),
        disabled: none || this.active.length !== 1,
        reason: none ? numText("why.noEquation") : numText("why.oneEquation"),
        run: () => void this.polyRoots(),
      },
      { id: "copy", label: tc("clip.copy"), disabled: noValue, reason: numText("why.noEquation"), run: () => void this.copyValue(this.selected) },
      { id: "shown", label: tc("clip.asShown"), disabled: noValue, reason: numText("why.noEquation"), run: () => void this.copyValue(this.selected, true) },
      // R262: only an answer (its full value kept): a typed value does not go (R76, c56); R521: one with a unit goes with it
      { id: "tohome", count: "tohome", label: numText("app.toHome"), disabled: !(this.selected in this.copies), reason: numText("why.noAnswerSolve"), run: () => void this.toHome(this.selected) },
      ...this.pasteRow(view),
      modeRow(this.host),
    ];
  }
  /** R278f1: ☰ → Paste where the shell shows the entry line (the Paste key is gone, and the line's long press is R277's hold); last, so no other row's number moves. */
  private pasteRow(view: ViewId): MenuItem[] {
    return this.entryLabel(view) === undefined ? [] : [{ id: "paste", label: tc("clip.paste"), slotRow: true, run: () => this.host.paste() }];
  }
  /** R262: the answer to Home's line as a chip: the value and facts the next solve would carry (known(), the ⚠ kept). */
  async toHome(name: string): Promise<void> {
    await this.settled();
    if (!(name in this.copies)) return;
    const k = this.known(name);
    const s = this.host.settings;
    const plain = showDecimal(this.value(name), s.digits, engineFormat(s.format));
    const chip = await this.chipOf(name, k);
    this.host.toHome(answerShown(plain, k.facts, s.decimalMark === "comma") + (chip.unit ? unitLatex(chip.unit.text) : ""), chip);
  }
  /** R521: an answer's chip (R61's) carries its row's unit as a unit result's does (units/chip.ts), so Home says it was dropped. */
  private async chipOf(name: string, k: KnownValue): Promise<ReturnType<typeof answerChip>> {
    const chip = answerChip(k.value, k.facts);
    const held = this.units[name];
    const unit = held && (await (await withUnits()).chipUnit(held, this.unitSource));
    return unit ? { ...chip, unit } : chip;
  }

  // ---- Symb
  define(i: number, latex: string): void {
    const c = compileEquation(latex, this.userSet());
    this.slots.set(i, latex, c.error);
    const next = [...this.giac];
    next[i] = c.giac;
    this.giac = next;
    this.report = undefined;
    this.save();
  }
  /** R261: Menu › Clear: the selected equation goes, as one step Undo takes back. */
  clearSlot(): void {
    const i = this.slots.selected;
    this.slots.clear(i);
    const next = [...this.giac];
    next[i] = "";
    this.giac = next;
    this.report = undefined;
    this.host.setEntry("");
    this.save();
  }
  /** R261: Undo after Clear brings the equation back, on or off as it was, and selects it. */
  undo(view: ViewId): boolean {
    const c = view === "symb" ? this.slots.takeCleared() : null;
    if (!c) return false;
    this.define(c.i, c.latex);
    this.slots.enabled[c.i] = c.enabled;
    this.selectSlot(c.i);
    return true;
  }
  selectSlot(i: number): void {
    this.slots.select(i);
    this.host.setEntry(this.slots.latex[i] ?? "");
    this.save();
  }

  // ---- Num
  selectUnknown(name: string): void {
    this.selected = name;
    this.loadEntry();
    this.save();
  }
  /** R99f1: an unknown's value as it goes on the entry line: with the decimal comma on, the comma the dot key types ({,}). */
  private lineOf(name: string): string {
    const l = decimalLatex(this.value(name));
    return this.host.settings.decimalMark === "comma" ? commaResult(l, true) : l;
  }
  private loadEntry(): void {
    if (this.selected) this.host.setEntry(this.lineOf(this.selected));
  }

  private async job<T>(run: () => Promise<T>): Promise<T | undefined> {
    this.jobs++;
    try {
      await this.calc.ready();
      return await run();
    } catch (e) {
      // Cancel: the values stay as they were.
      if (!(e instanceof CalcCancelled)) console.warn("solve app:", e);
      return undefined;
    } finally {
      this.jobs--;
    }
  }

  /** The single letters that are calls now: f, g, h and the user's functions (R56b). */
  private userSet(): ReadonlySet<string> {
    return userFunctionsOf(this.host.userNames);
  }
  /** Compile the equations again from their LaTeX, so a function defined (or read after a relaunch) since counts. */
  private recompile(): void {
    const user = this.userSet();
    this.giac = this.slots.latex.map((l) => compileEquation(l, user).giac);
  }

  async refreshUnknowns(): Promise<void> {
    this.recompile();
    const eqs = this.active;
    const names = eqs.length ? await this.job(() => this.calc.unknowns(eqs)) : [];
    if (names === undefined) return;
    const fns = new Set(this.host.userNames.filter((u) => u.kind === "fn").map((u) => u.name));
    this.unknowns = names.filter((n) => IDENT.test(n) && !fns.has(n));
    if (!this.unknowns.includes(this.selected)) this.selected = this.unknowns[0] ?? "";
    await this.startFromHome();
    this.loadEntry();
  }
  /** R367: an unknown with no Solve value starts at Home's stored value when that is a real number (shown, editable). */
  private async startFromHome(): Promise<void> {
    let found = false;
    for (const u of this.unknowns) {
      if (u in this.values) continue;
      const v = await this.job(() => storedValue(this.host, u));
      if (!v || u in this.values) continue;
      this.values = { ...this.values, [u]: v.shown };
      this.entered = { ...this.entered, [u]: { text: v.text, facts: v.facts, decimal: v.decimal } };
      this.warned = { ...this.warned, [u]: v.warned };
      found = true;
    }
    if (found) this.save();
  }
  /** R367's removal test: every known a solve takes (`known-set`), and those entered through Home's path (`known-expr`). */
  private countKnowns(knowns: readonly KnownValue[]): void {
    for (const k of knowns) {
      this.host.count?.("known-set");
      if (k.name in this.entered && !(k.name in this.copies)) this.host.count?.("known-expr");
    }
  }

  /** The unknowns to solve for: the selected one first, then in list order, one per equation. */
  targets(): string[] {
    const n = this.active.length;
    const rest = this.unknowns.filter((u) => u !== this.selected);
    return [this.selected, ...rest].slice(0, n);
  }

  async solve(): Promise<void> {
    this.recompile();
    const equations = this.active;
    const names = this.targets();
    if (!this.selected || equations.length === 0) return;
    if (names.length < equations.length) {
      this.report = { names, info: [], lead: numText("solve.tooFewUnknowns"), warn: true, ok: false };
      return;
    }
    await Promise.all([this.settled(), this.entering]); // the full values of the last answers (F53: never the 12-digit display), the lines entered (R367f2)
    const knowns = this.unknowns.filter((u) => !names.includes(u)).map((u) => this.known(u));
    this.countKnowns(knowns);
    this.report = { names, info: [], lead: t("history.working"), warn: false, ok: true };
    const asked = this.asked(knowns);
    const ran = await this.job(() => this.solveOf(equations, names, knowns));
    if (!ran) {
      this.report = undefined;
      return;
    }
    if ("refused" in ran) {
      this.report = { names, info: [], lead: ran.refused, warn: true, ok: false };
      return;
    }
    this.apply(names, ran.r, ran.units);
    if (ran.r.ok) void this.writeRow(asked, names);
  }
  /** R521: a solve with a unit on a row of the equations goes through G500's builder (withUnits.ts, loaded then): the
   *  answers come back in their rows' units, or the refusal in G500's words; with none, the request is as before. */
  private async solveOf(equations: string[], names: string[], knowns: (KnownValue & { slot?: UnitSlot })[]): Promise<{ r: SolveOutcome; units?: Record<string, RowUnit | null> } | { refused: string }> {
    const guesses = names.map((u) => this.value(u));
    const s = this.host.settings;
    if (!this.unknowns.some((u) => u in this.units)) return { r: this.proofKept(equations, await this.calc.solve({ kind: "equations", equations, unknowns: names, guesses, knowns }, s)) };
    const m = await withUnits();
    const targets = names.map((name, i) => ({ name, guess: guesses[i]!, ...(this.units[name] ? { slot: this.units[name].slot } : {}) }));
    const job = await m.unitRequest(this.calc, { equations, knowns, targets }, this.unitSource);
    return "refused" in job ? job : m.inRowUnits(this.proofKept(equations, await this.calc.solve(job.request, s)), job.units, s.digits);
  }
  /** R1070: the engine's proof of a root does not know how far a function's stored values are trusted: with a call to a
   *  user function while any stored name is inexact or ⚠, an exact root is only its shown digits (≈). */
  private proofKept(equations: readonly string[], r: SolveOutcome): SolveOutcome {
    const trusted = this.host.userNames.every((u) => !u.facts || (u.facts.exact && !u.facts.inexact && !u.facts.warn));
    const fns = new Set(this.host.userNames.filter((u) => u.kind === "fn").map((u) => u.name));
    if (trusted || !equations.some((e) => [...giacNames(e, "typed")].some((w) => w.call && fns.has(w.name)))) return r;
    return { ...r, roots: r.roots.map((x) => (x.result.facts.exact ? { ...x, result: { ...x.result, facts: confirmed(this.host.settings.digits), approximate: true } } : x)) };
  }
  /** R368: what a solve asked, for its row: the equations it took (their LaTeX; `first`: Polynomial roots, the first on
   *  only, R368f1) and the knowns as shown, each with its mark (knownMark). */
  private asked(knowns: readonly KnownValue[], first = false): Pick<SolveRow, "equations" | "knowns"> {
    const on = this.slots.active.filter((i) => (this.giac[i] ?? "") !== "");
    return {
      equations: (first ? on.slice(0, 1) : on).map((i) => this.slots.latex[i] ?? ""),
      knowns: knowns.map((k) => ({ name: k.name, value: rowDecimal(this.value(k.name)), mark: this.knownMark(k), ...this.unitText(k.name) })),
    };
  }
  /** R368f1: a known's mark: `⚠` when warned; `=` only when it is exact (no facts, or exact) and the decimal the row
   *  writes is its value itself; else `≈` (R = 2π·50 or an exact 1/3 reads R ≈ 314.159265359, never a rounded `=`). An
   *  entered known's value is its text (`4/2`): its kept decimal is compared (4÷2 is `=`). */
  private knownMark(k: KnownValue): RowMark {
    if (this.warned[k.name] === true || k.facts?.warn) return "⚠";
    const e = k.name in this.copies ? undefined : this.entered[k.name];
    return (!k.facts || k.facts.exact) && sameDecimal(e ? (e.decimal ?? k.value) : k.value, this.value(k.name)) ? "=" : "≈";
  }
  /** R368: a solve that ends with an answer leaves one Home history row (apps/appRow.ts; one per visit, the host's put): the
   *  answers with their marks and chips, once their full values are kept (the chip To Home would insert). */
  private async writeRow(asked: Pick<SolveRow, "equations" | "knowns">, names: readonly string[]): Promise<void> {
    const place = this.host.rowPlace?.(); // R521f1: before the waits, so a line entered at Home meanwhile stays below
    await this.settled();
    const answers = await Promise.all(names.filter((n) => n in this.copies).map(async (name) => {
      const k = this.known(name);
      const chip = validChips({ "res:0": await this.chipOf(name, k) })?.["res:0"];
      const mark: RowMark = this.warned[name] === true || chip?.warn ? "⚠" : chip?.exact && sameDecimal(k.value, this.value(name)) ? "=" : "≈";
      return chip && { name, value: rowDecimal(this.value(name)), mark, chip, ...this.unitText(name) };
    }));
    const ok = answers.filter((a) => a !== undefined);
    if (ok.length && asked.equations.length) this.host.appRow?.({ kind: "solve", ...asked, answers: ok }, place);
  }

  /** R521: a row's unit text, as the history row keeps it (SolveRow's optional `unit`). */
  private unitText(name: string): { unit?: string } {
    const u = this.units[name];
    return u ? { unit: u.text } : {};
  }

  async polyRoots(): Promise<void> {
    this.recompile();
    const [equation] = this.active;
    const name = this.selected;
    if (!equation || !name) return;
    await Promise.all([this.settled(), this.entering]); // R367f2: a line still in Home's path is a known of this solve
    if (this.unitsWait([name])) return;
    const knowns: KnownValue[] = this.unknowns.filter((u) => u !== name).map((u) => this.known(u));
    this.countKnowns(knowns);
    this.report = { names: [name], info: [], lead: t("history.working"), warn: false, ok: true };
    const asked = this.asked(knowns, true);
    const r = await this.job(() => this.calc.solve({ kind: "poly", equation, unknown: name, knowns }, this.host.settings));
    if (!r) {
      this.report = undefined;
      return;
    }
    const s = this.host.settings;
    this.report = {
      names: [name],
      ok: r.ok,
      warn: r.warn || !r.ok,
      ...this.line(r),
      roots: r.roots.map((x) => confirmedText(x.result, s) ?? x.result.display),
      rootWarns: r.roots.map((x) => isWarned(x.result, s)),
      rootSigns: r.roots.map((x) => (answerChip(x.result.full ?? x.result.display, x.result.facts).exact ? "=" : "≈")),
    };
    // A single real root becomes the value, like a solve.
    const real = r.roots.filter((x) => x.result.value && x.result.value.im.digits === "");
    if (r.ok && real.length === 1) {
      this.setFromResult(name, real[0]!.result.display, isWarned(real[0]!.result, s));
      this.settling = this.keepFull(name, real[0]!.result.display, real[0]!.result);
      this.loadEntry(); // F595: the root goes on the line, as apply() puts an answer, so Enter keeps it
      this.save();
      void this.writeRow(asked, [name]); // R368: the one real root is the answer, as a solve's
    }
  }

  /** The report's info line of an outcome: its info when it succeeded, else the message for its error (with the info for two of them). */
  private line(r: SolveOutcome): InfoLine {
    if (r.ok) return { info: r.info };
    if (r.error === "no-root") return { lead: numText("solve.noRoot"), info: r.info };
    if (r.error === "bad-input") return { lead: numText("solve.badInput"), info: r.info };
    return { lead: numText(r.error === "syntax" ? "solve.syntax" : "solve.failed"), info: [] };
  }

  /** `units` (R521): the unit each answer is in, which its row keeps (null: none). */
  private apply(names: string[], r: SolveOutcome, units?: Record<string, RowUnit | null>): void {
    if (r.ok)
      for (const root of r.roots)
        if (root.name) {
          const set = this.setFromResult(root.name, root.result.display, isWarned(root.result, this.host.settings));
          const u = units?.[root.name];
          if (set && u !== undefined) this.setUnit(root.name, u);
          this.settling = Promise.all([this.settling, this.keepFull(root.name, root.result.display, root.result)]).then(() => undefined);
        }
    // A failure is flagged like a failed residual check: nothing was substituted back successfully.
    this.report = { names, ok: r.ok, warn: r.warn || !r.ok, ...this.line(r) };
    this.loadEntry();
    this.save();
  }
  private setFromResult(name: string, display: string, warn = false): boolean {
    const v = display.replace("E", "e");
    if (!parseDec(v)) return false;
    this.values = { ...this.values, [name]: v };
    this.warned = { ...this.warned, [name]: warn };
    this.dropCopy(name);
    return true;
  }

  // ---- persistence
  async restore(): Promise<void> {
    const s = await this.host.kv.get<Partial<Stored>>("app.solve");
    if (!s) return;
    this.slots.fromJSON(s.slots);
    this.recompile();
    if (s.values && typeof s.values === "object")
      this.values = Object.fromEntries(Object.entries(s.values).filter(([k, v]) => IDENT.test(k) && typeof v === "string" && parseDec(v)));
    if (typeof s.selected === "string" && IDENT.test(s.selected)) this.selected = s.selected;
    if (s.warned && typeof s.warned === "object")
      this.warned = Object.fromEntries(Object.entries(s.warned).filter(([k, v]) => v === true && k in this.values));
    const conf: Record<string, unknown> = s.confirmed && typeof s.confirmed === "object" ? s.confirmed : {};
    const ok = (v: unknown): v is Confirmed => v === "exact" || (Number.isInteger(v) && (v as number) >= 0);
    const copies: Record<string, string> = {};
    const confirmed: Record<string, Confirmed> = {};
    if (s.copies && typeof s.copies === "object")
      for (const [k, v] of Object.entries(s.copies)) {
        if (!(k in this.values) || typeof v !== "string" || !/^-?\d[\d.]*(E-?\d+)?$/.test(v)) continue;
        const c = conf[k];
        // A copy saved before G68f1 has no entry: its digits are unknown, so the shown value (every digit confirmed) stands in.
        const value = this.values[k]!;
        [copies[k], confirmed[k]] = ok(c) ? [v, c] : [value, shownDigits(value)];
      }
    this.copies = copies;
    this.confirmed = confirmed;
    const entered: Record<string, Entered> = {};
    if (s.entered && typeof s.entered === "object")
      for (const [k, e] of Object.entries(s.entered as Record<string, unknown>)) {
        const text = e && typeof e === "object" ? (e as { text?: unknown }).text : undefined;
        const facts = e && typeof e === "object" ? enteredFacts((e as { facts?: unknown }).facts) : undefined;
        const dec = e && typeof e === "object" ? (e as { decimal?: unknown }).decimal : undefined;
        const decimal = typeof dec === "string" && parseDec(dec) ? { decimal: dec } : {};
        if (k in this.values && !(k in copies) && typeof text === "string" && valueText(text) && facts) entered[k] = { text, facts, ...decimal };
      }
    this.entered = entered;
    this.units = restoredUnits(s.units, s.unitTexts, this.values);
  }
  save(): void {
    this.saveTimer ??= setTimeout(() => this.flush(), 300);
  }
  flush(): void {
    if (this.saveTimer !== undefined) clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    // R367f2: each Entered and its facts copied (plainCopy): in the app they are state proxies, which IndexedDB's put cannot clone
    // (DataCloneError), and then the whole record was not written
    const rows = Object.entries(this.units);
    const units = rows.length ? { units: Object.fromEntries(rows.map(([k, u]) => [k, plainCopy(u.slot)])), unitTexts: Object.fromEntries(rows.map(([k, u]) => [k, u.text])) } : {};
    const s: Stored = { slots: this.slots.toJSON(), values: { ...this.values }, selected: this.selected, warned: { ...this.warned }, copies: { ...this.copies }, confirmed: { ...this.confirmed }, entered: plainCopy(this.entered), ...units };
    void this.host.kv.set("app.solve", s);
  }
}
