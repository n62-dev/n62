// SPDX-License-Identifier: GPL-3.0-or-later
// The Function app: up to ten functions of x (F1…F9, F0) in Symb, drawn in Plot, tabulated in Num.
// Drawing uses our own JS evaluator (D7); every number shown (trace, table, analysis) comes from the engine.
import { CalcCancelled, engineFormat, type Calc } from "../../calc/port.ts";
import { confirmedText, isWarned } from "../../calc/shown.ts";
import { formatComplex, type ComplexValue, type DecimalValue } from "../../engine/format.ts";
import { numberSource } from "../../clipboard/source.ts";
import type { CopySource, TextOptions } from "../../clipboard/text.ts";
import { t } from "../../i18n/index.ts";
import { numText } from "../../i18n/enNum.ts";
import { modeRow } from "../modeRow.ts";
import { tc } from "../../clipboard/strings.ts";
import { commaResult } from "../../state/displayMode.ts";
import { drawnGroups } from "../grouped.ts";
import { addMul, decText, decToNumber, nearestK, niceStep, parseDec, plainNumber, showDecimal, type Dec } from "../decimal.ts";
import { lineDec } from "../numLine.ts";
import { userFunctionsOf } from "../../input/latex-to-giac.ts";
import { slotNames, SlotsState, type SlotsJson } from "../slots.svelte.ts";
import { answerChip, answerShown } from "../toHome.ts";
import type { AppHost, AppInstance, MenuItem, NavDir, SubMenu, ViewId } from "../types.ts";
import { compileDefinition, definitionAt, type Compiled } from "./compile.ts";
import { plotHook } from "./plotHook.ts";
import { editLabelKey, fitRange, holding, sampleXs, typedProblem, boxWindow, type PlotEdit } from "./plotWindow.ts";
import { drawValues, nameRead, noteOf, usesOf, type NameRead } from "./stored.ts";
import type { AnalysisOutcome, AnalysisRequest, Cell } from "./engineApi.ts";

import { brightness, family } from "../../theme.svelte.ts";

/** Curve colours (our own palette), one list per brightness and one for N62 Light: each at least 3:1 on its --bg (src/style.test.ts). */
export const CURVE_COLORS_DARK = ["#e8743b", "#3fa7d6", "#59c36a", "#d65db1", "#f2c14e", "#8f7ee6", "#e46262", "#4fc1b5", "#b0b8c4", "#c4884f"];
export const CURVE_COLORS_LIGHT = ["#e56120", "#2a93c3", "#389c48", "#d65db1", "#b1800d", "#8b7ae5", "#e05d5d", "#36988e", "#7d8a9e", "#bb7b3f"];
/** R153: N62 Light's pale teal screen (#cae6e5) is darker than the other Light screens: the Light list, each colour darkened (hue kept) to 3.2:1 on it. */
export const CURVE_COLORS_N62_LIGHT = ["#cc561c", "#2583ae", "#328c41", "#be539e", "#9f730c", "#7c6dcc", "#ca5454", "#30877e", "#707c8e", "#a66d38"];
/** The list for the family and brightness the page is in (reactive). */
export const curveColors = (): readonly string[] => (brightness() === "light" ? (family() === "n62" ? CURVE_COLORS_N62_LIGHT : CURVE_COLORS_LIGHT) : CURVE_COLORS_DARK);

export interface PlotWindow {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  /** R928: the board's height in px the window was drawn at; Plot opening in another height keeps the units per pixel. */
  h?: number;
}
/** Default window: x from -10 to 10, y at the same scale as x, centred on 0 (assumed, docs/decisions.md). */
export const DEFAULT_X: readonly [number, number] = [-10, 10];

export interface Mark {
  x: number;
  y: number;
  slot: number;
}
export interface Readout {
  /** Label and value pairs, already formatted. */
  lines: { label: string; value: string; /** ⚠: the value behind the line is warned (M4-10) */ warn?: boolean; /** The engine number behind the line, for Copy. */ cell?: Cell; /** The line ☰ → Copy copies. */ primary?: boolean }[];
  info: string;
  warn: boolean;
}

interface Stored {
  slots: SlotsJson;
  win: PlotWindow | null;
  num: { start: string; step: string };
  trace: { slot: number; x: string };
}

const valueToNumber = (v: DecimalValue): number =>
  v.digits === "" ? 0 : Number(`${v.neg ? "-" : ""}0.${v.digits}e${v.exp + 1}`);
/** For drawing marks only (never shown). */
export const cellNumber = (c: Cell | undefined): number | undefined =>
  c?.value ? valueToNumber(c.value.re) : undefined;

export class FunctionApp implements AppInstance {
  readonly id = "function" as const;
  readonly views: readonly ViewId[] = ["symb", "plot", "num"];
  readonly slots = new SlotsState(slotNames("F"));
  compiled = $state.raw<Compiled[]>([]);
  /** R361: the stored names the slots on read, as the engine gave them when Plot last opened (stored.ts). */
  reads = $state.raw<ReadonlyMap<string, NameRead>>(new Map());

  /** null until Plot has been drawn once (then y follows the board's aspect). */
  win = $state<PlotWindow | null>(null);
  trace = $state({ on: true, slot: 0, x: "0" });
  marks = $state.raw<Mark[]>([]);
  readout = $state<Readout | undefined>(undefined);
  /** Start of a signed area, waiting for the end position (Enter). */
  areaStart = $state<string | undefined>(undefined);
  /** R371: Plot ☰ › Window is asking for a typed value on the entry line (`kind`; for a range, `min` is the first value typed). */
  plotEdit = $state<PlotEdit | undefined>(undefined);
  /** R371: bumped when the app, not the user's hand, sets the window: Plot then moves the board to `win`. */
  winSeq = $state(0);

  num = $state({ start: "0", step: "0.1", top: 0, rows: 12, edit: "start" as "start" | "step" });
  numXs = $state.raw<string[]>([]);
  numSlots = $state.raw<number[]>([]);
  /** R367f1: the Num lines entered on each target (as Solve's `lines`): only the last one's value or notice lands. */
  private readonly numLines = { start: 0, step: 0 };

  private jobs = $state(0);
  private readonly host: AppHost;
  private readonly fc: Calc;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: AppHost) {
    this.host = host;
    this.fc = host.calc;
    this.compiled = this.slots.names.map(() => ({ giac: "", error: "", angle: "rad" as const }));
  }

  get angle(): "rad" | "deg" {
    return this.host.settings.angle;
  }
  get busy(): boolean {
    return this.jobs > 0;
  }
  /** Slots that are on and parse. */
  get active(): number[] {
    return this.slots.active.filter((i) => (this.compiled[i]?.giac ?? "") !== "");
  }

  // ---- formatting (Home formatter, current settings)
  /** R108: a drawn number with the decimal comma when that is the mark (elements `;`, as in Home). */
  private mark(s: string): string {
    return this.host.settings.decimalMark === "comma" ? commaResult(s, false) : s;
  }
  fmt(c: Cell | undefined): string {
    return this.mark(this.fmtPoint(c));
  }
  /** R125: a cell, x or readout text as drawn, in digit groups (Copy, the CSV and data-text keep `fmt`'s plain text). */
  drawn(text: string): string {
    return drawnGroups(text, this.host.settings);
  }
  private fmtPoint(c: Cell | undefined): string {
    if (!c) return "…";
    if (!c.ok) return numText("function.undefined");
    // a pole or an undefined value: NaN, as the reference's Num view and Signed area show it (G2 items 19, 22); G365: from
    // the engine's kind, never Giac's print
    if (c.kind) return numText("function.nan");
    return c.value ? (confirmedText(c, this.host.settings) ?? c.display) : c.display;
  }
  /** ⚠: the cell shows more digits than the engine confirmed (the Num table and trace show no other mark). */
  warned(c: Cell | undefined): boolean {
    return c?.ok === true && isWarned(c, this.host.settings);
  }
  fmtValue(v: ComplexValue): string {
    const s = this.host.settings;
    return this.mark(formatComplex(v, { format: engineFormat(s.format), digits: s.digits }).text);
  }
  fmtX(x: string): string {
    return this.mark(showDecimal(x, this.host.settings.digits, engineFormat(this.host.settings.format)));
  }

  // ---- framework hooks
  entryLabel(view: ViewId): string | undefined {
    if (view === "symb") return `${this.slots.names[this.slots.selected]}(x)=`;
    if (view === "num") return this.num.edit === "start" ? numText("num.start") : numText("num.step");
    const e = view === "plot" ? this.plotEdit : undefined;
    return e ? numText(editLabelKey(e)) : undefined;
  }

  show(view: ViewId): void {
    this.plotEdit = undefined;
    if (view === "symb") this.host.setEntry(this.slots.latex[this.slots.selected] ?? "");
    if (view === "num" || view === "plot") this.recompile();
    if (view === "num") void this.refreshNum();
    if (view === "plot") {
      this.syncAngle();
      this.fixTraceSlot();
      void this.refreshTrace();
    }
  }

  enter(view: ViewId, latex: string): void {
    if (view === "symb") {
      // R261: an empty line leaves the slot alone (Menu › Clear empties it); the stored text comes back on the line
      if (latex.trim() !== "") this.define(this.slots.selected, latex);
      this.host.setEntry(this.slots.latex[this.slots.selected] ?? "");
    } else if (view === "num") {
      const edit = this.num.edit; // R99f1: an empty line is no value (no notice, as Solve's Num). R367: π/4, Ans or a name through Home's path
      const n = latex === "" ? 0 : ++this.numLines[edit]; // R367f1: a late answer under a later line on its target is dropped, notice too
      if (n) void lineDec(this.host, latex, (d) => void (this.numLines[edit] === n && this.setNum(edit, d)));
    } else if (view === "plot" && this.plotEdit) {
      this.enterPlot(latex);
    } else if (view === "plot" && this.areaStart !== undefined) {
      void this.finishArea();
    }
  }

  /** R99: never silent; R367f2: a value Home marks ⚠ is refused (its x cells would carry unconfirmed digits). */
  private setNum(edit: "start" | "step", d: Dec | undefined | "warned"): void {
    if (d === "warned" || !d || (edit === "step" && d.m === 0n)) return this.host.notice(numText(d === "warned" ? "num.warned" : d ? "num.zeroStep" : "num.notNumber"));
    if (edit === "start") [this.num.start, this.num.top] = [decText(d), 0];
    else this.num.step = decText(d);
    this.editNum("start");
    this.save();
    void this.refreshNum();
  }

  nav(view: ViewId, dir: NavDir, edited: boolean): boolean {
    if (view === "symb") {
      if (edited || (dir !== "up" && dir !== "down")) return false;
      this.slots.move(dir === "up" ? -1 : 1);
      this.host.setEntry(this.slots.latex[this.slots.selected] ?? "");
      this.save();
      return true;
    }
    if (view === "num") {
      if (dir !== "up" && dir !== "down") return false;
      this.scrollNum(dir === "up" ? -1 : 1);
      return true;
    }
    if (view === "plot") {
      if (this.plotEdit && edited) return false; // typing a window value: the arrows move in the line
      this.plotEdit = undefined; // an arrow leaves an untouched Window line (as Esc, then an arrow)
      if (dir === "left" || dir === "right") this.moveTrace(dir === "left" ? -1 : 1);
      else this.cycleTrace(dir === "up" ? -1 : 1);
      return true;
    }
    return false;
  }

  menu(view: ViewId): MenuItem[] {
    if (view === "plot") {
      const none = this.active.length === 0;
      const why = none ? numText("why.noFunction") : undefined;
      return [
        { id: "root", label: numText("fcn.root"), disabled: none, reason: why, run: () => void this.analyze("root") },
        { id: "extremum", label: numText("fcn.extremum"), disabled: none, reason: why, run: () => void this.analyze("extremum") },
        { id: "intersection", label: numText("fcn.intersection"), disabled: none, reason: why, submenu: this.intersectionMenu() },
        { id: "slope", label: numText("fcn.slope"), disabled: none, reason: why, run: () => void this.analyze("slope") },
        { id: "area", label: numText("fcn.area"), disabled: none, reason: why, run: () => this.startArea() },
        { id: "default", label: numText("plot.window"), submenu: this.windowMenu() }, // R371: the id and the sixth place stay (layout lock)
        { id: "copy", label: tc("clip.copy"), disabled: !this.copyLine(), reason: tc("clip.noResult"), run: () => void this.copyReadout(this.copyLine()) },
        { id: "shown", label: tc("clip.asShown"), disabled: !this.copyLine(), reason: tc("clip.noResult"), run: () => void this.copyReadout(this.copyLine(), true) },
        // R785 and pass 222 replace R262's rule of a ninth row only with an answer: To Home is always the ninth row, off with its reason
        // (the one Copy and As shown say, so said once) while there is no answer, so Mode keeps its tenth place (docs/06 3b)
        { id: "tohome", count: "tohome", label: numText("app.toHome"), disabled: !this.copyLine(), reason: tc("clip.noResult"), run: () => void this.toHome(this.copyLine()) },
        modeRow(this.host), // R785: last, the tenth row in both states
      ];
    }
    if (view === "num")
      return [
        { id: "start", label: numText("num.setStart"), run: () => this.editNum("start") },
        { id: "step", label: numText("num.setStep"), run: () => this.editNum("step") },
        { id: "csv", label: tc("clip.csv"), disabled: this.numSlots.length === 0, reason: numText("why.noFunction"), run: () => void this.copyNum() },
        ...this.pasteRow(view),
        modeRow(this.host),
      ];
    if (view === "symb") {
      const empty = (this.slots.latex[this.slots.selected] ?? "") === "";
      return [{ id: "clear", label: numText("slot.clear"), slotRow: true, disabled: empty, reason: numText("why.emptySlot"), run: () => this.clearSlot() }, ...this.pasteRow(view), modeRow(this.host)];
    }
    return [];
  }
  /** R278f1: ☰ → Paste where the shell shows the entry line (Symb, Num; Plot has none), last so no other row's number moves. */
  private pasteRow(view: ViewId): MenuItem[] {
    return this.entryLabel(view) === undefined ? [] : [{ id: "paste", label: tc("clip.paste"), slotRow: true, run: () => this.host.paste() }];
  }

  /** R261: Menu › Clear: the selected function goes, as one step Undo takes back. */
  clearSlot(): void {
    const i = this.slots.selected;
    this.slots.clear(i);
    const next = [...this.compiled];
    next[i] = compileDefinition("", this.host.settings.angle);
    this.compiled = next;
    this.marks = [];
    this.readout = undefined;
    this.host.setEntry("");
    this.save();
  }
  /** R261: Undo after Clear brings the function back, on or off as it was, and selects it. */
  undo(view: ViewId): boolean {
    const c = view === "symb" ? this.slots.takeCleared() : null;
    if (!c) return false;
    this.define(c.i, c.latex);
    this.slots.enabled[c.i] = c.enabled;
    this.select(c.i);
    return true;
  }

  // ---- Copy (docs/04 section 2.6): the Num table as CSV, full values
  /** The readout line ☰ → Copy copies: the answer of the last analysis. */
  copyLine(): Readout["lines"][number] | undefined {
    return this.readout?.lines.find((l) => l.primary && l.cell?.ok);
  }
  /** A readout line's value with every confirmed digit (the engine's full value, up to 40). */
  async readoutFull(l: Readout["lines"][number]): Promise<string | undefined> {
    if (!l.cell) return undefined;
    const { copyFull } = await import("../../clipboard/impl.ts");
    return this.csvCell(l.cell, copyFull, this.textOptions()) || undefined;
  }
  /** Copy a readout line (long press, Menu): full, or as shown. */
  async copyReadout(l: Readout["lines"][number] | undefined, shown = false): Promise<void> {
    if (!l) return;
    const text = shown ? l.value : await this.readoutFull(l);
    if (text !== undefined) this.host.copy(text);
  }
  /** R262: the readout's answer to Home's line as a chip: every confirmed digit (as Copy reads it) and the cell's facts. */
  async toHome(l: Readout["lines"][number] | undefined): Promise<void> {
    const c = l?.cell;
    if (!c?.ok || !c.value) return; // (a NaN or a value the engine did not give: nothing to take)
    const { copyFull } = await import("../../clipboard/impl.ts");
    const full = copyFull(numberSource(c.display, c), { kept: true }); // every confirmed digit, as c.facts claims (G796)
    if (full === undefined) return;
    this.host.toHome(answerShown(this.fmtPoint(c), c.facts, this.host.settings.decimalMark === "comma"), answerChip(full, c.facts));
  }
  /** R897: a Num cell (long press): a value cell in full as numCsv reads it, an x cell (no column) its x. */
  async copyNumCell(row: number, col?: number): Promise<void> {
    if (col === undefined) {
      const x = this.numXs[row];
      if (x !== undefined) this.host.copy(this.mark(x));
      return;
    }
    const { copyFull } = await import("../../clipboard/impl.ts"); // not needed to start
    const text = this.csvCell(this.numCell(row, col), copyFull, this.textOptions());
    if (text) this.host.copy(text);
  }
  private async copyNum(): Promise<void> {
    const csv = await this.numCsv();
    if (csv !== undefined) this.host.copy(csv, tc("clip.copiedTable"));
  }
  /** The rows on screen: a header with x and the function names, then x and the full value of each function. */
  async numCsv(): Promise<string | undefined> {
    if (this.numSlots.length === 0) return undefined;
    const { copyFull, tableCsv } = await import("../../clipboard/impl.ts"); // not needed to start
    const header = ["x", ...this.numSlots.map((s) => this.slots.names[s] ?? "")];
    const o = this.textOptions();
    const rows = this.numXs.map((x, r) => [this.mark(x), ...this.numSlots.map((_, c) => this.csvCell(this.numCell(r, c), copyFull, o))]);
    return tableCsv(header, rows, o);
  }
  private textOptions(): TextOptions {
    const s = this.host.settings; // G796f1: a ⚠ cell copies the digits it shows (fmtPoint's format: FIX's decimals never apply)
    const display = { format: s.format, digits: s.digits };
    return s.decimalMark === "comma" ? { decimalComma: true, display } : { display };
  }
  private csvCell(c: Cell | undefined, copyFull: (i: CopySource, o?: TextOptions) => string | undefined, o: TextOptions): string {
    if (!c || !c.ok) return "";
    if (c.kind) return "NaN";
    return copyFull(numberSource(c.display, c), o) ?? this.mark(c.display);
  }

  // ---- Symb
  /** A definition compiled with the stored values last read (R361) for `uses`, the names the engine read in it
   *  (R361f1); without them (a new definition) none, so Plot open asks the engine for it. */
  private compile(latex: string, angle: "rad" | "deg", uses?: readonly string[]): Compiled {
    return compileDefinition(latex, angle, uses ? drawValues(this.reads) : undefined, uses, this.userSet());
  }
  /** R600: the single letters that are calls now: f, g, h and the user's functions, as Solve reads them (R56b). */
  private userSet(): ReadonlySet<string> {
    return userFunctionsOf(this.host.userNames);
  }
  /** R600: every slot compiled again, so a function defined (or read after a relaunch) since counts; Num and Plot call it
   *  when they open. What was drawn or answered from the old text goes when a slot's Giac text changed. */
  recompile(): void {
    const angle = this.host.settings.angle;
    const next = this.slots.latex.map((l, i) => this.compile(l, angle, this.compiled[i]?.uses));
    if (next.every((c, i) => c.giac === this.compiled[i]?.giac)) return;
    this.compiled = next;
    this.marks = [];
    this.readout = undefined;
    this.areaStart = undefined;
  }
  define(i: number, latex: string): void {
    const c = this.compile(latex, this.host.settings.angle);
    this.slots.set(i, latex, c.error === "not a function of x" ? numText("function.notFunction") : c.error);
    const next = [...this.compiled];
    next[i] = c;
    this.compiled = next;
    this.marks = [];
    this.readout = undefined;
    this.save();
  }
  /** The drawing evaluators follow the angle mode (R64a): compile again when it has changed. True if they did. */
  syncAngle(): boolean {
    const angle = this.host.settings.angle;
    if (this.compiled.every((c) => c.angle === angle)) return false;
    this.compiled = this.slots.latex.map((l, i) => this.compile(l, angle, this.compiled[i]?.uses));
    // R257: the last analysis and the trace y belong to the old unit. The trace is asked in a microtask, outside
    // FunctionPlot.svelte's angle effect that calls this (its reads are not that effect's dependencies).
    this.marks = [];
    this.readout = undefined;
    this.areaStart = undefined;
    queueMicrotask(() => void this.refreshTrace());
    return true;
  }
  /** R361: on Plot open, the Giac text of each slot on that has no drawing evaluator, or was drawn with stored values,
   *  asked of the engine once: the names its tree reads (R361f1: a bound name, the sum's k, is none), with their kind
   *  and value (never Giac's print, P20); each is compiled again with them, so a name stored again since is drawn
   *  anew. Counts the open (`event:plot-open`, a slot on) and a drawing of a stored value (`event:plot-stored`). */
  async readStored(): Promise<void> {
    const on = this.active;
    const ask = on.filter((i) => (!this.compiled[i]?.fn && !this.compiled[i]?.huge) || this.compiled[i]?.uses);
    if (ask.length) {
      try {
        const { readPlotValues } = await import("../../calc/plotValues.ts");
        const got = await readPlotValues(this.host.calc.engine, ask.map((i) => this.compiled[i]?.giac ?? ""), this.host.settings);
        this.reads = new Map(got.flat().map((v) => [v.name, nameRead(v)]));
        const angle = this.angle;
        const next = [...this.compiled];
        ask.forEach((i, k) => (next[i] = this.compile(this.slots.latex[i] ?? "", angle, usesOf(got[k] ?? []))));
        this.compiled = next;
      } catch {
        // a Cancel or a crash: the curves stay as they were
      }
    }
    if (on.length) this.host.count?.("plot-open");
    if (on.some((i) => this.compiled[i]?.fn && this.compiled[i]?.uses)) this.host.count?.("plot-stored");
  }
  /** R361: the note lines under the board, one per stored name a slot on reads that is not drawn or is drawn with its σ or unit dropped. */
  get notes(): string[] {
    return this.active.flatMap((i) => {
      const c = this.compiled[i];
      const huge = c?.huge ? [numText("plot.huge").replace("{slot}", this.slots.names[i] ?? "")] : []; // R948
      const stored = (c?.uses ?? []).flatMap((n) => {
        const r = this.reads.get(n);
        const t = r && noteOf(this.slots.names[i] ?? "", n, r, c?.fn !== undefined, (s) => this.mark(s), (s) => this.fmtX(s));
        return t ? [t] : [];
      });
      return [...huge, ...stored];
    });
  }
  select(i: number): void {
    this.slots.select(i);
    this.host.setEntry(this.slots.latex[i] ?? "");
    this.save();
  }

  // ---- engine jobs
  /** Set when Cancel stopped a job; a queued re-run is then dropped. */
  private cancelled = false;
  private async job<T>(run: () => Promise<T>): Promise<T | undefined> {
    this.jobs++;
    this.cancelled = false;
    try {
      await this.host.calc.ready(); // a restored Plot or Num view asks before the engine has started
      return await run();
    } catch (e) {
      // Cancel: keep what is shown. A failed call: nothing to show (the cell or readout stays empty).
      if (e instanceof CalcCancelled) this.cancelled = true;
      else console.warn("function app:", e);
      return undefined;
    } finally {
      this.jobs--;
    }
  }
  private latest = new Map<string, number>();
  /** Run `run` unless a newer call with the same key started meanwhile; returns undefined if stale. */
  private async fresh<T>(key: string, run: () => Promise<T>): Promise<T | undefined> {
    const n = (this.latest.get(key) ?? 0) + 1;
    this.latest.set(key, n);
    const r = await this.job(run);
    return this.latest.get(key) === n ? r : undefined;
  }
  private flights = new Map<string, { again: boolean }>();
  /**
   * One engine call at a time per key: a request while one runs only marks it to run once more, with the
   * state as it is then (fast scrolling or tracing sends one call per settled screen, not one per key).
   */
  private async single(key: string, body: () => Promise<void>): Promise<void> {
    const f = this.flights.get(key);
    if (f) {
      f.again = true;
      return;
    }
    const st = { again: false };
    this.flights.set(key, st);
    try {
      do {
        st.again = false;
        await body();
      } while (st.again && !this.cancelled);
    } finally {
      this.flights.delete(key);
    }
  }

  // ---- Num
  editNum(which: "start" | "step"): void {
    this.num.edit = which;
    this.host.setEntry("");
  }
  scrollNum(rows: number): void {
    this.num.top += rows;
    void this.refreshNum();
  }
  setNumRows(n: number): void {
    if (n === this.num.rows || n < 1) return;
    this.num.rows = n;
    void this.refreshNum();
  }
  numX(k: number): string {
    return decText(addMul(parseDec(this.num.start) as Dec, k, parseDec(this.num.step) as Dec));
  }
  /** R601: the user's stored names as they are now, each with the time it was stored. A definition's Giac text names a
   *  value (`a*x`), it does not hold it: a store in Home changes this, and the Num cells and the trace y are asked again.
   *  All the names: a definition may read any of them through a function it calls. */
  private names(): string {
    return this.host.userNames.map((u) => `${u.name}@${u.time}`).join(",");
  }
  /** G810 (F66): slot i's Giac text with the number x (a decimal, the E text a Root left too) in place of the variable, so a
   *  hole has no value (x/x at 0), as in Home; "" (the subst road) when the definition binds x or x is no decimal (G810f1). */
  private cellAt(i: number, x: string): string {
    return definitionAt(this.slots.latex[i] ?? "", x, this.userSet());
  }
  /** Engine rows by x for the current functions, angle unit and stored names (scrolling by a row asks for one row). */
  numCache = $state.raw<ReadonlyMap<string, Cell[]>>(new Map());
  private numSig = "";
  numCell(row: number, col: number): Cell | undefined {
    return this.numCache.get(this.numXs[row] ?? "")?.[col];
  }
  refreshNum(): Promise<void> {
    const slots = this.active;
    this.numXs = Array.from({ length: this.num.rows }, (_, i) => this.numX(this.num.top + i));
    this.numSlots = slots;
    const fns = slots.map((i) => this.compiled[i]?.giac ?? "");
    const sig = `${fns.join(" ; ")}|${this.host.settings.angle}|${this.names()}`;
    if (sig !== this.numSig) {
      this.numSig = sig;
      this.numCache = new Map();
    }
    if (slots.length === 0) return Promise.resolve();
    return this.single("num", async () => {
      const sigNow = this.numSig;
      const want = this.numXs.filter((x) => !this.numCache.has(x));
      if (want.length === 0) return;
      const f = this.numSlots.map((i) => this.compiled[i]?.giac ?? "");
      const cells = want.map((x) => this.numSlots.map((i) => this.cellAt(i, x)));
      const r = await this.job(() => this.fc.table({ fns: f, xs: want, cells }, this.host.settings));
      if (!r || sigNow !== this.numSig) return;
      const next = new Map(this.numCache.size > 400 ? [] : this.numCache);
      want.forEach((x, i) => next.set(x, r[i] ?? []));
      this.numCache = next;
    });
  }

  // ---- Plot: window
  setWindow(w: PlotWindow): void {
    this.win = w;
    this.save();
  }
  defaultWindow(): void {
    this.win = null;
    this.marks = [];
    this.save();
  }
  /** R371: Plot ☰ › Window. x range, y range and Go to x ask on the entry line under a label (as Num's Start and Step). */
  private windowMenu(): SubMenu {
    const none = this.active.length === 0;
    return {
      title: numText("plot.window"),
      items: [
        { id: "xrange", label: numText("plot.xRange"), run: () => this.askPlot({ kind: "x" }) },
        { id: "yrange", label: numText("plot.yRange"), run: () => this.askPlot({ kind: "y" }) },
        { id: "fit", label: numText("plot.fitY"), disabled: none, reason: numText("why.noFunction"), run: () => void this.fitY() },
        { id: "goto", label: numText("plot.goTo"), run: () => this.askPlot({ kind: "goto" }) },
        { id: "reset", label: numText("plot.defaultWindow"), run: () => this.defaultWindow() },
      ],
    };
  }
  private askPlot(e: PlotEdit): void {
    this.plotEdit = e;
    this.host.setEntry("");
  }
  /** R371: the value typed for the asked Window row; an empty line leaves the edit, a refused value says why and asks again. */
  private enterPlot(latex: string): void {
    const e = this.plotEdit;
    if (!e) return;
    if (latex === "") return void (this.plotEdit = undefined);
    const s = plainNumber(latex);
    const d = s === undefined ? undefined : parseDec(s);
    if (!d) return this.host.notice(numText("num.notNumber"));
    const v = decToNumber(d);
    const bad = typedProblem(e, v, this.win);
    if (bad) return this.host.notice(numText(bad));
    if (e.kind === "goto") {
      this.plotEdit = undefined;
      this.host.setEntry("");
      this.goToX(d);
      return;
    }
    if (!e.max) {
      this.plotEdit = { ...e, max: true, min: v };
      this.host.setEntry("");
      return;
    }
    this.plotEdit = undefined;
    this.host.setEntry("");
    this.applyWindow({ ...this.baseWindow(), ...(e.kind === "x" ? { xmin: e.min as number, xmax: v } : { ymin: e.min as number, ymax: v }) });
  }
  /** The window as it is; with none stored (Plot's board not drawn yet, or just reset) the board's box as it is now, so y keeps
   *  following the board's aspect (FunctionPlot's defaultWindow); only without a board the default x and a square y. */
  private baseWindow = (): PlotWindow => this.win ?? boxWindow(plotHook.board?.getBoundingBox()) ?? { xmin: DEFAULT_X[0], xmax: DEFAULT_X[1], ymin: DEFAULT_X[0], ymax: DEFAULT_X[1] };
  /** A window set by a Window row: kept, and Plot moves its board to it (winSeq). */
  private applyWindow(w: PlotWindow): void {
    this.marks = [];
    this.winSeq++;
    this.setWindow(w);
  }
  /** Fit y: y from the least to the greatest value the functions that are on take over the x range, the engine's values
   *  (D7: the drawing evaluator only draws), with a margin (plotWindow.ts fitRange). */
  async fitY(): Promise<void> {
    const w = this.baseWindow();
    const slots = this.active;
    if (slots.length === 0) return;
    const xs = sampleXs(w.xmin, w.xmax, 200);
    const fns = slots.map((i) => this.compiled[i]?.giac ?? "");
    const cells = xs.map((x) => slots.map((i) => this.cellAt(i, x)));
    const r = await this.fresh("fit", () => this.fc.table({ fns, xs, cells }, this.host.settings));
    if (!r) return;
    const y = fitRange(r, cellNumber);
    if (!y || !Number.isFinite(y.ymin) || !Number.isFinite(y.ymax)) return this.host.notice(numText(y ? "plot.tooBig" : "plot.noValues"));
    this.applyWindow({ ...this.baseWindow(), ...y });
  }
  /** Go to x: the trace is at the typed x itself (no snap to the trace step); a window that does not hold it moves to it. */
  private goToX(d: Dec): void {
    this.trace.x = decText(d);
    this.readout = undefined;
    const w = this.win;
    const moved = w ? holding(w, decToNumber(d)) : undefined;
    if (moved && moved !== w) this.applyWindow(moved);
    else this.save();
    void this.refreshTrace();
  }
  /** 0.1 at the default window, as on the reference (G2 item 24); a 1-2-5 step for other widths (assumed). */
  get traceStep(): Dec {
    const w = this.win;
    const span = w ? w.xmax - w.xmin : DEFAULT_X[1] - DEFAULT_X[0];
    return niceStep(span / 200);
  }

  // ---- Plot: trace
  private fixTraceSlot(): void {
    const act = this.active;
    if (act.length > 0 && !act.includes(this.trace.slot)) this.trace.slot = act[0] as number;
  }
  get traceX(): number {
    return Number(this.trace.x);
  }
  moveTrace(dir: -1 | 1): void {
    const step = this.traceStep;
    const k = nearestK(this.traceX, step) + dir;
    let x = addMul({ m: 0n, scale: 0 }, k, step);
    // keep the trace inside the window: wrap to the edge
    const w = this.win;
    if (w && (decToNumber(x) < w.xmin || decToNumber(x) > w.xmax))
      x = addMul({ m: 0n, scale: 0 }, nearestK(dir < 0 ? w.xmax : w.xmin, step), step);
    this.trace.x = decText(x);
    this.readout = undefined;
    this.save();
    void this.refreshTrace();
  }
  /** Move the trace to x (a tap on the graph): snapped to the trace step. */
  traceTo(xNum: number): void {
    const step = this.traceStep;
    this.trace.x = decText(addMul({ m: 0n, scale: 0 }, nearestK(xNum, step), step));
    this.readout = undefined;
    this.save();
    void this.refreshTrace();
  }
  cycleTrace(dir: -1 | 1): void {
    const act = this.active;
    if (act.length === 0) return;
    const i = act.indexOf(this.trace.slot);
    this.trace.slot = act[(i + dir + act.length) % act.length] as number;
    this.readout = undefined;
    this.save();
    void this.refreshTrace();
  }
  /** The engine's y at the trace position, keyed as the Num cache is: position, slot, the function's Giac text, the angle
   *  unit (R257) and the stored names (R601). */
  private traceAt = $state.raw<{ x: string; slot: number; f: string; angle: string; names: string; y: Cell } | undefined>(undefined);
  private traceKey(): { x: string; slot: number; f: string; angle: string; names: string } {
    const slot = this.trace.slot;
    return { x: this.trace.x, slot, f: this.compiled[slot]?.giac ?? "", angle: this.host.settings.angle, names: this.names() };
  }
  get traceY(): Cell | undefined {
    const a = this.traceAt;
    const k = this.traceKey();
    return a && a.x === k.x && a.slot === k.slot && a.f === k.f && a.angle === k.angle && a.names === k.names ? a.y : undefined;
  }
  set traceY(y: Cell | undefined) {
    this.traceAt = y ? { ...this.traceKey(), y } : undefined;
  }
  refreshTrace(): Promise<void> {
    return this.single("trace", async () => {
      const k = this.traceKey();
      if (k.f === "" || !this.active.includes(k.slot) || this.traceY) return;
      const r = await this.job(() => this.fc.table({ fns: [k.f], xs: [k.x], cells: [[this.cellAt(k.slot, k.x)]] }, this.host.settings));
      const y = r?.[0]?.[0];
      if (y) this.traceAt = { ...k, y };
    });
  }

  // ---- Plot: analysis (maths in the engine, gorge)
  private windowBounds(): { lo?: string; hi?: string } {
    const w = this.win;
    if (!w) return {};
    // bounds go to the engine as short decimals; they only limit the search
    return { lo: w.xmin.toPrecision(12), hi: w.xmax.toPrecision(12) };
  }
  /** Intersection asks for the second function: the others that are on, then the x-axis (G2 item 25). */
  private intersectionMenu(): SubMenu {
    const f = this.trace.slot;
    const name = (i: number): string => `${this.slots.names[i] ?? ""}(x)`;
    const items: MenuItem[] = this.active
      .filter((i) => i !== f)
      .map((i) => ({ id: `with-${i}`, label: name(i), run: () => void this.analyze("intersection", i) }));
    items.push({ id: "x-axis", label: numText("fcn.xAxis"), run: () => void this.analyze("root") });
    return { title: numText("fcn.intersectionOf", { f: name(f) }), items };
  }
  /** `other`: the second function of an intersection. */
  async analyze(kind: "root" | "extremum" | "intersection" | "slope", other?: number): Promise<void> {
    const f = this.compiled[this.trace.slot]?.giac ?? "";
    if (!f) return;
    const x0 = this.trace.x;
    let req: AnalysisRequest;
    if (kind === "intersection") {
      if (other === undefined || other === this.trace.slot || !this.active.includes(other)) return;
      req = { kind, f, g: this.compiled[other]?.giac ?? "", x0, ...this.windowBounds() };
    } else if (kind === "slope") req = { kind, f, x0 };
    else req = { kind, f, x0, ...this.windowBounds() };
    this.readout = { lines: [], info: t("history.working"), warn: false };
    const angle = this.angle;
    const r = await this.fresh("analysis", () => this.fc.analyze(req, this.host.settings));
    // R257: an answer for the old angle unit is not shown
    if (!r || this.angle !== angle) {
      this.readout = undefined;
      return;
    }
    this.showAnalysis(kind, r, other);
  }

  startArea(): void {
    this.areaStart = this.trace.x;
    this.readout = { lines: [{ label: numText("fcn.areaFrom"), value: this.fmtX(this.trace.x) }], info: numText("fcn.areaHint"), warn: false };
  }
  async finishArea(): Promise<void> {
    const a = this.areaStart;
    const f = this.compiled[this.trace.slot]?.giac ?? "";
    this.areaStart = undefined;
    if (a === undefined || !f) return;
    const b = this.trace.x;
    this.readout = { lines: [], info: t("history.working"), warn: false };
    const angle = this.angle;
    const r = await this.fresh("analysis", () => this.fc.analyze({ kind: "area", f, a, b }, this.host.settings));
    if (!r || this.angle !== angle) {
      this.readout = undefined;
      return;
    }
    this.showAnalysis("area", r, undefined, a, b);
  }

  private showAnalysis(kind: string, r: AnalysisOutcome, other?: number, a?: string, b?: string): void {
    if (!r.ok) {
      // e.g. a sign change at a pole: not a root. The engine's line says what it found.
      const msg = numText(r.error === "no-root" && kind !== "area" ? "fcn.noResult" : "fcn.failed");
      this.readout = { lines: [], info: r.info ? `${msg} ${r.info}` : msg, warn: true };
      return;
    }
    const lines: Readout["lines"] = [];
    // M4-10: a number line is marked when the engine flagged the result or the cell shows more digits than confirmed
    const w = (c: Cell | undefined): boolean => r.warn || this.warned(c);
    const xn = cellNumber(r.x);
    const yn = cellNumber(r.y);
    if (kind === "area") {
      lines.push({ label: numText("fcn.areaRange"), value: `${this.fmtX(a ?? "")} … ${this.fmtX(b ?? "")}` });
      lines.push({ label: numText("fcn.area"), value: this.fmt(r.value), warn: w(r.value), cell: r.value, primary: true });
    } else {
      if (r.x) lines.push({ label: "x", value: this.fmt(r.x), warn: w(r.x), cell: r.x, primary: kind !== "slope" });
      if (r.y) lines.push({ label: "y", value: this.fmt(r.y), warn: w(r.y), cell: r.y });
      if (kind === "slope") lines.push({ label: numText("fcn.slope"), value: this.fmt(r.value), warn: w(r.value), cell: r.value, primary: true });
      if (kind === "extremum" && r.extremum) lines.push({ label: numText("fcn.kind"), value: numText(`fcn.${r.extremum}`) });
    }
    this.readout = { lines, info: r.info, warn: r.warn };
    if (xn !== undefined && yn !== undefined && Number.isFinite(xn) && Number.isFinite(yn)) {
      this.marks = [...this.marks.slice(-7), { x: xn, y: yn, slot: other ?? this.trace.slot }];
      // the trace moves to the result, with the engine's x
      if (r.x?.value) {
        this.trace.x = r.x.display;
        this.traceY = r.y;
      }
    }
  }

  // ---- persistence
  async restore(): Promise<void> {
    const s = await this.host.kv.get<Partial<Stored>>("app.function");
    if (!s) return;
    this.slots.fromJSON(s.slots);
    this.compiled = this.slots.latex.map((l) => this.compile(l, this.host.settings.angle));
    if (s.win && [s.win.xmin, s.win.xmax, s.win.ymin, s.win.ymax].every(Number.isFinite) && s.win.xmax > s.win.xmin && s.win.ymax > s.win.ymin)
      this.win = s.win;
    if (s.num && parseDec(s.num.start ?? "") && parseDec(s.num.step ?? "")?.m) {
      this.num.start = s.num.start;
      this.num.step = s.num.step;
    }
    if (s.trace && typeof s.trace.slot === "number" && parseDec(s.trace.x ?? "")) {
      this.trace.slot = s.trace.slot;
      this.trace.x = s.trace.x;
    }
  }
  save(): void {
    this.saveTimer ??= setTimeout(() => this.flush(), 300);
  }
  flush(): void {
    if (this.saveTimer !== undefined) clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    const s: Stored = {
      slots: this.slots.toJSON(),
      win: this.win ? { ...this.win } : null,
      num: { start: this.num.start, step: this.num.step },
      trace: { slot: this.trace.slot, x: this.trace.x },
    };
    void this.host.kv.set("app.function", s);
  }
}
