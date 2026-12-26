// SPDX-License-Identifier: GPL-3.0-or-later
// The Function app: up to ten functions of x (F1…F9, F0) in Symb, drawn in Plot, tabulated in Num.
// Drawing uses our own JS evaluator (D7); every number shown (trace, table, analysis) comes from the engine.
import { engineFormat, type Calc } from "../../calc/port.ts";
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
import { addMul, decText, decToNumber, nearestK, niceStep, parseDec, sameDecimal, showDecimal, type Dec } from "../decimal.ts";
import type { RowMark } from "../appRow.ts";
import { validChips } from "../../input/chips.ts";
import { lineDec } from "../numLine.ts";
import { userFunctionsOf } from "../../input/latex-to-giac.ts";
import { slotNames, SlotsState, type SlotsJson } from "../slots.svelte.ts";
import { answerChip, answerShown } from "../toHome.ts";
import type { AppHost, AppInstance, MenuItem, NavDir, SubMenu, ViewId } from "../types.ts";
import { compileDefinition, definitionAt, errorText, type Compiled } from "./compile.ts";
import { EngineJobs } from "./jobs.svelte.ts";
import { plotHook } from "./plotHook.ts";
import { retryRefused } from "./slotRetry.ts";
import { cellText, csvCell, judged, maybeNoNumber } from "./cells.ts";
import { editLabelKey, fitRange, holding, sampleXs, typedProblem, boxWindow, type PlotEdit } from "./plotWindow.ts";
import { drawNames, nameRead, noteOf, usesOf, type NameRead } from "./stored.ts";
import type { AnalysisOutcome, AnalysisRequest, Cell } from "./engineApi.ts";
import { cellNumber, DEFAULT_X, type Mark, type PlotWindow, type Readout, type Stored } from "./plotModel.ts";
export { CURVE_COLORS_DARK, CURVE_COLORS_LIGHT, CURVE_COLORS_N62_LIGHT, cellNumber, curveColors, DEFAULT_X } from "./plotModel.ts";
export type { Mark, PlotWindow, Readout } from "./plotModel.ts";


export class FunctionApp implements AppInstance {
  readonly id = "function" as const;
  readonly views: readonly ViewId[] = ["symb", "plot", "num"];
  readonly slots = new SlotsState(slotNames("F"));
  compiled = $state.raw<Compiled[]>([]);
  /** R361: the stored names the slots on read, as the engine gave them when Plot last opened (stored.ts). */
  reads = $state.raw<ReadonlyMap<string, NameRead>>(new Map());
  /** R504: the user functions of that read, each with its defining line (inline.ts); only the compile reads them. */
  private fns: ReadonlyMap<string, string | undefined> = new Map();
  /** R504: the engine's answer for each name as last read (readStored). */
  private readonly seen = new Map<string, string>();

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
  /** R367f1, R1064: the Num and Window lines entered on each target (as Solve's `lines`): only the last one's value or notice lands. */
  private readonly numLines = { start: 0, step: 0, plot: 0 };

  private readonly queue: EngineJobs;
  private readonly host: AppHost;
  private readonly fc: Calc;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: AppHost) {
    this.host = host;
    this.fc = host.calc;
    this.queue = new EngineJobs(host.calc);
    this.compiled = this.slots.names.map(() => ({ giac: "", error: "", angle: "rad" as const }));
  }

  get angle(): "rad" | "deg" {
    return this.host.settings.angle;
  }
  get busy(): boolean {
    return this.queue.busy;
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
    return this.mark(cellText(c, this.host.settings));
  }
  /** R125: a cell, x or readout text as drawn, in digit groups (Copy, the CSV and data-text keep `fmt`'s plain text). */
  drawn(text: string): string {
    return drawnGroups(text, this.host.settings);
  }
  /** ⚠: the cell shows more digits than the engine confirmed (the Num table and trace show no other mark). */
  warned(c: Cell | undefined): boolean {
    return c?.ok === true && !c.noNumber && isWarned(c, this.host.settings);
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
    void retryRefused(this, this.host); // R1088f1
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
      if (latex.trim() !== "" && this.compiled[this.slots.selected]?.giac) this.host.count?.("slot-define"); // R370's removal test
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

  /** R1071 (F605): a Symb line typed and not entered goes in as Enter would, before its view, slot or app is left. */
  leave(view: ViewId): void {
    const line = view === "symb" ? this.host.typed?.() : undefined;
    if (line !== undefined) this.enter("symb", line);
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
        { id: "tohome", count: "plot-tohome", label: numText("app.toHome"), disabled: !this.copyLine(), reason: tc("clip.noResult"), run: () => void this.toHome(this.copyLine()) },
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
    void this.host.slot?.(this.slots.names[i] ?? "", ""); // R370: no longer callable from Home and CAS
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
    return csvCell(l.cell, copyFull, this.textOptions(), (s) => this.mark(s)) || undefined;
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
    const of = this.readout?.row;
    const { copyFull } = await import("../../clipboard/impl.ts");
    const full = copyFull(numberSource(c.display, c), { kept: true }); // every confirmed digit, as c.facts claims (G796)
    if (full === undefined) return;
    // R369f1: a line the analysis marked (its outcome's warn, the cell's facts with none) gives the chip the line's ⚠
    const chip = answerChip(full, l?.warn && !c.facts.warn ? { ...c.facts, warn: "unchecked" } : c.facts);
    this.host.toHome(answerShown(cellText(c, this.host.settings), c.facts, this.host.settings.decimalMark === "comma"), chip);
    // R369: and one Home history row per visit (apps/appRow.ts), its chip the one the line got
    const kept = validChips({ "res:0": chip })?.["res:0"];
    if (!of || !kept) return;
    const value = this.rowDecimal(c);
    const mark: RowMark = l?.warn || kept.warn ? "⚠" : kept.exact && sameDecimal(full, value) ? "=" : "≈";
    this.host.appRow?.({ kind: "readout", ...of, answer: { value, mark, chip: kept } });
  }
  /** R369: a cell as the row keeps it, the shown value as a plain decimal (a PFX prefix is none: then as STD shows it). */
  private rowDecimal(c: Cell | undefined): string {
    const shown = cellText(c, this.host.settings);
    const plain = parseDec(shown) || !c?.ok ? shown : (confirmedText(c, { ...this.host.settings, format: "std" }) ?? c.display);
    return plain.toUpperCase();
  }
  /** R897: a Num cell (long press): a value cell in full as numCsv reads it, an x cell (no column) its x. */
  async copyNumCell(row: number, col?: number): Promise<void> {
    if (col === undefined) {
      const x = this.numXs[row];
      if (x !== undefined) this.host.copy(this.mark(x));
      return;
    }
    const { copyFull } = await import("../../clipboard/impl.ts"); // not needed to start
    const text = csvCell(this.numCell(row, col), copyFull, this.textOptions(), (s) => this.mark(s));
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
    const rows = this.numXs.map((x, r) => [this.mark(x), ...this.numSlots.map((_, c) => csvCell(this.numCell(r, c), copyFull, o, (s) => this.mark(s)))]);
    return tableCsv(header, rows, o);
  }
  private textOptions(): TextOptions {
    const s = this.host.settings; // G796f1: a ⚠ cell copies the digits it shows (fmtPoint's format: FIX's decimals never apply)
    const display = { format: s.format, digits: s.digits };
    return s.decimalMark === "comma" ? { decimalComma: true, display } : { display };
  }

  // ---- Symb
  /** A definition compiled with the stored values and functions last read (R361, R504) when `last`, its compile so far,
   *  read names (R361f1) or calls a function; else (a new definition) none, so Plot open asks the engine for it. */
  private compile(latex: string, angle: "rad" | "deg", last?: Pick<Compiled, "uses" | "calls">): Compiled {
    const names = last?.uses || last?.calls ? drawNames(this.reads, this.fns) : undefined;
    return compileDefinition(latex, angle, names, last?.uses, this.userSet());
  }
  /** R600: the single letters that are calls now: f, g, h and the user's functions, as Solve reads them (R56b). */
  private userSet(): ReadonlySet<string> {
    return userFunctionsOf(this.host.userNames);
  }
  /** R600: every slot compiled again, so a function defined (or read after a relaunch) since counts; Num and Plot call it
   *  when they open. What was drawn or answered from the old text goes when a slot's Giac text changed. */
  recompile(): void {
    const angle = this.host.settings.angle;
    const next = this.slots.latex.map((l, i) => this.compile(l, angle, this.compiled[i]));
    if (next.every((c, i) => c.giac === this.compiled[i]?.giac)) return;
    this.compiled = next;
    this.dropAnswers();
  }
  /** What was drawn, answered or started on a curve that has changed. */
  private dropAnswers(): void {
    this.marks = [];
    this.readout = undefined;
    this.areaStart = undefined;
  }
  define(i: number, latex: string): void {
    const c = this.compile(latex, this.host.settings.angle);
    this.slots.set(i, latex, errorText(c.error));
    // R370: F1(x):=… for Home and CAS; a text that does not compile purges it. The answers come in the order of the calls
    void this.host.slot?.(this.slots.names[i] ?? "", c.giac)?.then((why) => void (this.slots.latex[i] === latex && this.setRefused(i, why ?? "")));
    const next = [...this.compiled];
    next[i] = c;
    this.compiled = next;
    this.marks = [];
    this.readout = undefined;
    this.save();
  }
  /** R1088 (F631): the engine's refusal of slot i's definition ("": none). A refused slot is off: nothing of it stays. */
  setRefused(i: number, why: string): void {
    if (this.slots.refused[i] === why) return;
    this.slots.refused[i] = why;
    this.dropAnswers();
    this.save();
    this.fixTraceSlot();
    void this.refreshTrace();
    if (!why || this.numSlots.includes(i)) void this.refreshNum(); // (a slot on again is a new column)
  }
  /** The drawing evaluators follow the angle mode (R64a): compile again when it has changed. True if they did. */
  syncAngle(): boolean {
    const angle = this.host.settings.angle;
    if (this.compiled.every((c) => c.angle === angle)) return false;
    this.compiled = this.slots.latex.map((l, i) => this.compile(l, angle, this.compiled[i]));
    // R257: the last analysis and the trace y belong to the old unit. The trace is asked in a microtask, outside
    // FunctionPlot.svelte's angle effect that calls this (its reads are not that effect's dependencies).
    this.dropAnswers();
    queueMicrotask(() => void this.refreshTrace());
    return true;
  }
  /** R361: on Plot open, the Giac text of each slot on that has no drawing evaluator, or was drawn with stored values or
   *  a user function (R504: its defining line comes back with the names its body reads),
   *  asked of the engine once: the names its tree reads (R361f1: a bound name, the sum's k, is none), with their kind
   *  and value (never Giac's print, P20); each is compiled again with them, so a name stored again since is drawn
   *  anew. Counts the open (`event:plot-open`, a slot on), a drawing of a stored value (`event:plot-stored`) and one of
   *  a user function (`event:plot-userfn`). A name read before that now has another value or defining line: the last
   *  analysis goes, as with a new definition. */
  async readStored(count = true): Promise<void> {
    const on = this.active;
    const ask = on.filter((i) => (!this.compiled[i]?.fn && !this.compiled[i]?.huge) || this.compiled[i]?.uses || this.compiled[i]?.calls);
    if (ask.length) {
      try {
        const { readPlotValues } = await import("../../calc/plotValues.ts");
        const got = await readPlotValues(this.host.calc.engine, ask.map((i) => this.compiled[i]?.giac ?? ""), this.host.settings);
        this.reads = new Map(got.flat().map((v) => [v.name, nameRead(v)]));
        // a slot's own name (F2 = F1(x)) is no function of a line: it stays undrawn, with no note
        this.fns = new Map(got.flat().flatMap((v) => (v.kind === "fn" && !this.slots.names.includes(v.name) ? [[v.name, v.src] as const] : [])));
        const angle = this.angle;
        const next = [...this.compiled];
        ask.forEach((i, k) => (next[i] = this.compile(this.slots.latex[i] ?? "", angle, { uses: usesOf(got[k] ?? []), calls: true })));
        this.compiled = next;
        const moved = got.flat().filter((v) => {
          const now = JSON.stringify(v);
          const was = this.seen.get(v.name);
          this.seen.set(v.name, now);
          return was !== undefined && was !== now;
        });
        if (moved.length) this.dropAnswers();
      } catch {
        // a Cancel or a crash: the curves stay as they were
      }
    }
    if (!count) return; // (R1088f1: a retried slot read after the open is no further open)
    if (on.length) this.host.count?.("plot-open");
    if (on.some((i) => this.compiled[i]?.fn && this.compiled[i]?.uses)) this.host.count?.("plot-stored");
    if (on.some((i) => this.compiled[i]?.fn && this.compiled[i]?.calls)) this.host.count?.("plot-userfn");
  }
  /** R361: the note lines under the board, one per stored name a slot on reads that is not drawn or is drawn with its σ or
   *  unit dropped, and one for a call to a user function that is not drawn (R504); first one per refused slot (R1088) or
   *  slot on whose text does not compile (R1071). */
  get notes(): string[] {
    const why = (i: number): string => this.slots.refused[i] || (this.slots.on(i) ? errorText(this.compiled[i]?.error ?? "") : "");
    const undrawn = this.slots.names.flatMap((slot, i) => (why(i) ? [numText("plot.slotRefused", { slot, why: why(i) })] : []));
    return undrawn.concat(this.active.flatMap((i) => {
      const c = this.compiled[i];
      const huge = c?.huge ? [numText("plot.huge").replace("{slot}", this.slots.names[i] ?? "")] : []; // R948
      const stored = (c?.uses ?? []).flatMap((n) => {
        const r = this.reads.get(n);
        const t = r && noteOf(this.slots.names[i] ?? "", n, r, c?.fn !== undefined, (s) => this.mark(s), (s) => this.fmtX(s));
        return t ? [t] : [];
      });
      const call = c?.refused ? [numText(c.refused.key, { slot: this.slots.names[i] ?? "", ...c.refused.vars })] : [];
      return [...huge, ...call, ...stored];
    }));
  }
  select(i: number): void {
    this.leave("symb");
    this.slots.select(i);
    this.host.setEntry(this.slots.latex[i] ?? "");
    this.save();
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
    return this.queue.single("num", async () => {
      const sigNow = this.numSig;
      const want = this.numXs.filter((x) => !this.numCache.has(x));
      if (want.length === 0) return;
      const f = this.numSlots.map((i) => this.compiled[i]?.giac ?? "");
      const cells = want.map((x) => this.numSlots.map((i) => this.cellAt(i, x)));
      const r = await this.queue.job(() => this.fc.table({ fns: f, xs: want, cells }, this.host.settings));
      if (!r || sigNow !== this.numSig) return;
      if (r.some((row) => row.some(maybeNoNumber))) await this.readStored(false);
      if (sigNow !== this.numSig) return;
      const next = new Map(this.numCache.size > 400 ? [] : this.numCache);
      want.forEach((x, i) => next.set(x, (r[i] ?? []).map((c, k) => judged(c, this.compiled[this.numSlots[k] ?? 0]?.uses, this.reads))));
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
    const n = ++this.numLines.plot; // R1064: read as a Num line; an answer for a row since left or asked again is dropped too
    void lineDec(this.host, latex, (d) => void (this.numLines.plot === n && this.plotEdit === e && this.setPlot(e, d)));
  }
  private setPlot(e: PlotEdit, d: Dec | undefined | "warned"): void {
    if (d === "warned" || !d) return this.host.notice(numText(d ? "num.warned" : "num.notNumber"));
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
    const r = await this.queue.fresh("fit", () => this.fc.table({ fns, xs, cells }, this.host.settings));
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
    return this.queue.single("trace", async () => {
      const k = this.traceKey();
      if (k.f === "" || !this.active.includes(k.slot) || this.traceY) return;
      const r = await this.queue.job(() => this.fc.table({ fns: [k.f], xs: [k.x], cells: [[this.cellAt(k.slot, k.x)]] }, this.host.settings));
      const y = r?.[0]?.[0];
      if (maybeNoNumber(y)) await this.readStored(false);
      if (y) this.traceAt = { ...k, y: judged(y, this.compiled[k.slot]?.uses, this.reads) };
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
    const of = this.rowOf();
    let req: AnalysisRequest;
    if (kind === "intersection") {
      if (other === undefined || other === this.trace.slot || !this.active.includes(other)) return;
      req = { kind, f, g: this.compiled[other]?.giac ?? "", x0, ...this.windowBounds() };
    } else if (kind === "slope") req = { kind, f, x0 };
    else req = { kind, f, x0, ...this.windowBounds() };
    this.readout = { lines: [], info: [], lead: t("history.working"), warn: false };
    const angle = this.angle;
    const r = await this.queue.fresh("analysis", () => this.fc.analyze(req, this.host.settings));
    // R257: an answer for the old angle unit is not shown
    if (!r || this.angle !== angle) {
      this.readout = undefined;
      return;
    }
    this.showAnalysis(kind, of, r, other);
  }
  /** R369: the traced function now, for the row of the analysis that is asked (the trace may move before its answer). */
  private rowOf(): { fn: string; slot: string } {
    return { fn: this.slots.latex[this.trace.slot] ?? "", slot: this.slots.names[this.trace.slot] ?? "" };
  }

  startArea(): void {
    this.areaStart = this.trace.x;
    this.readout = { lines: [{ label: numText("fcn.areaFrom"), value: this.fmtX(this.trace.x) }], info: [], lead: numText("fcn.areaHint"), warn: false };
  }
  async finishArea(): Promise<void> {
    const a = this.areaStart;
    const f = this.compiled[this.trace.slot]?.giac ?? "";
    this.areaStart = undefined;
    if (a === undefined || !f) return;
    const b = this.trace.x;
    const of = this.rowOf();
    this.readout = { lines: [], info: [], lead: t("history.working"), warn: false };
    const angle = this.angle;
    const r = await this.queue.fresh("analysis", () => this.fc.analyze({ kind: "area", f, a, b }, this.host.settings));
    if (!r || this.angle !== angle) {
      this.readout = undefined;
      return;
    }
    this.showAnalysis("area", of, r, undefined, a, b);
  }

  private showAnalysis(kind: AnalysisRequest["kind"], of: { fn: string; slot: string }, r: AnalysisOutcome, other?: number, a?: string, b?: string): void {
    if (!r.ok) {
      // e.g. a sign change at a pole: not a root. The engine's line says what it found.
      const msg = numText(r.error === "no-root" && kind !== "area" ? "fcn.noResult" : "fcn.failed");
      this.readout = { lines: [], info: r.info, lead: msg, warn: true };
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
    // R369: the row's name and x; the signed area has no field for its start, so its range is in the name, each end at most 12
    // digits: the row's check takes a name of 64 characters (state/appRowCheck.ts)
    const digits = (v: string): string => showDecimal(v, Math.min(this.host.settings.digits, 12)).toUpperCase();
    const name = numText(kind === "area" ? "fcn.area" : `fcn.${kind}`);
    const row = kind === "area" ? { ...of, name: `${name} ${digits(a ?? "")} … ${digits(b ?? "")}`, x: digits(b ?? "") } : { ...of, name, x: this.rowDecimal(r.x) };
    this.readout = { lines, info: r.info, warn: r.warn, row };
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
