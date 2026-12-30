// SPDX-License-Identifier: GPL-3.0-or-later
// Copy, paste and share as the menus and gestures use them (docs/04 section 2.6): the Home/CAS ☰ menu (five rows, R830, R939; Copy and Paste
// have Shift + Select and Shift + Deselect since R723), the picked row's why line, a hold on a history row's input or result (R276), and the Num table. The texts come from text.ts and paste.ts; the delivery is the
// ClipboardPort. Every action ends in a short notice, so a refusal is never silent.
import type { AppRow } from "../apps/appRow.ts";
import type { EntryController } from "../entry/controller.ts";
import { tc } from "./strings.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { MenuItem } from "../apps/types.ts";
import { loadForms, type HistoryItem, type Session } from "../state/session.svelte.ts";
import type { TapCounts } from "../state/taps.svelte.ts";
import { drawnInput, targetRow, type PickPart } from "../state/pickRows.ts";
import { commaResult, noDigit } from "../state/displayMode.ts";
import { asChipRow } from "../state/cycleForms.ts";
import { groupMarked } from "../render/groupText.ts";
import { groupSepFor } from "../render/home.ts";
import { tooLongToInsert, tooLongToInsertNote } from "../render/longInsert.ts";
import { copyExact } from "./exact.ts";
import { whyLine } from "./whyLine.ts";
import { copiedNotice, drawnDigits } from "./noticeText.ts";
import { frozenInput } from "../entry/ansForm.ts";
import { entryText } from "./plaintext.ts";
import { readOwn, type Pasted } from "./ownType.ts";
import { appText, hasChipLatex } from "../entry/appValue.ts";
import type { ClipboardPort } from "./port.ts";
import type { CopySource, NameSeen, TextOptions } from "./text.ts";
import type { LibrarySource } from "../views/libraryJobs.ts";
import { isFormulaRow } from "../units/formulaRow.ts";
import { leaveLine } from "../units/kept.ts";
import { appShown } from "../input/unitCarry.ts";
import { validSlots } from "../input/chipUnit.ts";
/** The picked row's why line (R36), so it comes in this chunk, not the start chunk (R147). */
export { default as RowBar } from "../views/RowBar.svelte";

/** A history item as the copy texts read it: the engine's facts (R3 keeps them in `facts`) on the item itself. */
const source = (i: HistoryItem): CopySource => i;

// The text, paste and port code loads on first use (it is not needed to start).
const impl = () => import("./impl.ts");
/** R325: the reader of a unit row's Copy text, with the unit catalogue: only when the clipboard holds no number. */
const pasteUnit = () => import("./pasteUnit.ts");

const NOTICE_MS = 2200;
/** A271: the second back at a root leaves only inside this window after the first (the notice shows as long). */
const LEAVE_MS = 2000;

declare global {
  interface Window {
    /** A271: the Android shell (MainActivity.installBack) asks this when no layer is open: "stay" (the notice is up) or "leave". */
    n62RootBack?: () => "stay" | "leave";
  }
}
/** G784f1: the last text a Copy wrote that holds a name (a stand-in as its letter, `2*i` from the name i), which Paste refuses.
 *  In localStorage, so a relaunch keeps it; no kv record, so no backup holds it. */
export const COPIED_NAME = "n62.copiedName";

/** What the row actions do on the entry line; App owns these (a tap on a row uses them before this code has loaded). */
export interface RowOps {
  /** Put the result on the line as a chip (a tap on it); `whole`: a linreg or stats1 list too, with no value sheet (R301);
   *  `stay`: a folded keypad stays down (Store ▶, R740: its sheet takes the name). */
  insert(item: HistoryItem, whole?: boolean, stay?: boolean): void;
  /** R832: a row's input goes on the line: on an empty one it is the recall (chips and all), else at the caret; `stay`: a folded keypad
   *  stays down (Store ▶: its sheet takes the name). */
  putInput?(item: HistoryItem, stay?: boolean): void;
  /** One of the Menu's row actions (store, copy, delete) runs, by a button, a list, a hold or a swipe (R53's count). */
  acted?(id: string): void;
  /** ☰ → Paste reads the clipboard: the keys pressed meanwhile wait for it (route.ts holdKeys), so Paste then ÷ divides the pasted number. */
  hold?(job: Promise<unknown>): void;
  /** Store ▶ put this row's result and ▶ on the line: the store sheet opens (R281); no item: the line had text, so the line is stored (R301). */
  stored?(item?: HistoryItem): void;
}

export class ClipActions {
  /** The short message on screen ("Copied"), or null. */
  notice = $state<string | null>(null);
  /** R832: the notice names a copy and stays on one line (App draws it ellipsed). */
  noticeOne = $state(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly session: Session;
  private readonly shell: AppShell;
  private readonly entry: EntryController;
  private readonly ops: RowOps;
  private readonly givenPort: ClipboardPort | undefined;
  private chosen: Promise<ClipboardPort> | undefined;
  private readonly decimalComma: () => boolean;

  /** `decimalComma`: the decimal mark setting (docs/04 section 6.2, R57); by default the session's. */
  constructor(session: Session, shell: AppShell, entry: EntryController, ops: RowOps, port?: ClipboardPort, decimalComma: () => boolean = () => session.decimalComma) {
    this.session = session;
    this.shell = shell;
    this.entry = entry;
    this.ops = ops;
    this.givenPort = port;
    this.decimalComma = decimalComma;
    if (typeof window !== "undefined") this.watchRootBack(window);
  }

  /** A271: back at Home or CAS with nothing open. The first asks again ("Press back again to leave", read by TalkBack: role=status),
   *  a second inside LEAVE_MS leaves. The window starts again when a layer opens or closes (backLayer.ts's event) and when the
   *  app goes to the background, so a back meant for something that has closed never leaves. */
  private watchRootBack(w: Window): void {
    let since = -Infinity;
    const reset = (): void => void (since = -Infinity);
    w.n62RootBack = () => {
      const now = performance.now();
      if (now - since < LEAVE_MS) return "leave";
      since = now;
      this.say(tc("back.again"), LEAVE_MS, true);
      return "stay";
    };
    w.addEventListener("n62layer", reset);
    w.document.addEventListener("visibilitychange", () => w.document.hidden && reset());
  }

  /** The decimal mark, and the settings the rows are drawn with (G796f1: a row nobody checked copies the digits it draws). */
  private get opts(): TextOptions {
    const s = this.session.settings; // (none: a stand-in session; STD 12)
    const display = s && { format: s.format, digits: s.digits, fixDecimals: s.fixDecimals };
    return { ...(display && { display }), ...(this.decimalComma() && { decimalComma: true }) };
  }

  /** The tail of the chain: every clipboard operation starts when the one before it has finished, ok or not, so a quick
   *  Copy then Paste (both fire-and-forget) cannot read the clipboard before the Copy has written it (F100). */
  private tail: Promise<unknown> = Promise.resolve();
  private serial<T>(run: () => Promise<T>): Promise<T> {
    const next = this.tail.then(run, run);
    this.tail = next.catch(() => {});
    return next;
  }

  private async port(): Promise<ClipboardPort> {
    return this.givenPort ?? (this.chosen ??= (await impl()).choosePort());
  }

  say(message: string, ms = NOTICE_MS, one = false): void {
    this.notice = message;
    this.noticeOne = one;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.notice = null), ms);
  }

  /** Settings › Data › Save a backup (R38a): the backup code loads on the press; the result is the notice in the stage
   *  (the status line has no room). */
  async saveBackup(): Promise<void> {
    this.say(await (await import("../state/backup.ts")).saveBackup());
  }

  /** Settings › Data › Sync folder (R128): a row's job on the sync code (sync/live.ts), loaded on the press; the job
   *  says its notice through `shell.clip` (this), before a picked folder's offer (R855). */
  async syncJob(job: "pick" | "now" | "stop"): Promise<void> {
    await (await import("../sync/live.ts")).syncJob(job, this.session, this.shell);
  }

  /** Settings › Counters › Export the counts (R127): the counts as they stand; the result is the notice. */
  async saveCounts(counts: TapCounts): Promise<void> {
    const m = await import("../state/countsFile.ts");
    this.say(await m.saveCounts(m.countsText(counts)));
  }

  /** Settings › Data › Restore from a file, with the picked file, or Undo the restore (R38b): the restore code loads on
   *  the press; a refusal or a failure is the notice, a good file opens the restore sheet. */
  async restoreBackup(file: File | "undo"): Promise<void> {
    const m = await import("../views/restoreSheet.svelte.ts");
    const say = (s: string): void => this.say(s);
    await (file === "undo" ? m.offerUndo(say) : m.offerRestore(file, this.shell, say));
  }

  /** Settings › Data › Library (R59): import a picked file or the clipboard's text, export, copy the format for your
   *  AI. The library code loads on the press; every outcome is the notice (views/libraryJobs.ts). */
  async library(job: "file" | "clipboard" | "export" | "format", file?: File): Promise<void> {
    const m = await import("../views/libraryJobs.ts");
    const src: LibrarySource = { shell: this.shell, session: this.session, say: (s, ms) => this.say(s, ms), clip: (run) => this.serial(async () => run(await this.port())) };
    return m.runJob(m.hostOf(src), job, file);
  }

  /** The row an action means: the given one, else the newest finished result of the open view. */
  target(item?: HistoryItem): HistoryItem | undefined {
    return targetRow(this.session.items, item);
  }

  /** Put text on the clipboard and say so. */
  copyRaw(text: string | undefined, done: string = tc("clip.copied"), one = false): Promise<boolean> {
    return this.serial(() => this.put(text, done, one));
  }
  /** R832, R904: "Copied: <copied>" on one line; a long copy shows its start, a number's digits cut where the row's `shown` text
   *  ends, "Copied 40 digits: 0.333 333 333 333…" (noticeText.ts). `grouped`: in digit groups as the row draws them. */
  private named(copied: string, shown?: string, grouped = false): string {
    const words = { what: tc("clip.copiedWhat"), digits: tc("clip.copiedDigits") };
    const drawn = shown === undefined ? undefined : drawnDigits(shown);
    return copiedNotice(copied, words, { group: grouped ? (t) => this.grouped(t) : undefined, drawnDigits: drawn, decimalComma: this.decimalComma() });
  }
  /** R832: a text as the row draws it, the digits in groups (R55, R125: the setting's separator), for a notice. */
  private grouped(text: string): string {
    const ctx = this.session.displayContext();
    return groupMarked(text, groupSepFor(ctx.groupSep, ctx.decimalComma), ctx.decimalComma === true);
  }
  /** `named` (G784f1): the text holds a name (a copy writer's NameSeen); a written text is kept for Paste's refusal, any
   *  other written text clears it. */
  private async put(text: string | undefined, done: string = tc("clip.copied"), one = false, named = false): Promise<boolean> {
    if (text === undefined || text === "") {
      this.say(tc("clip.nothing"));
      return false;
    }
    const ok = await (await this.port()).writeText(text);
    this.say(ok ? done : tc("clip.unavailable"), NOTICE_MS, ok && one);
    if (ok) this.keepName(named ? text : null);
    return ok;
  }

  /** G784f1: the kept text in memory too, for a device whose storage cannot be written (then it lasts this run only). */
  private nameInMemory: string | null = null;
  private keepName(text: string | null): void {
    this.nameInMemory = text;
    try {
      if (text === null) localStorage.removeItem(COPIED_NAME);
      else localStorage.setItem(COPIED_NAME, text);
    } catch {
      // no storage: this run only
    }
  }
  /** Whether `clip` is the text a Copy of a row with a name wrote last (this run or the one before). */
  private copiedName(clip: string): boolean {
    let kept = this.nameInMemory;
    try {
      kept = localStorage.getItem(COPIED_NAME) ?? kept;
    } catch {
      // no storage: the memory's
    }
    return kept !== null && clip.trim() === kept.trim();
  }

  /** R832f2: a finished row with no confirmed digit (mark ⚠ n 0) shows no number, so what shows a number (Full value, As shown, LaTeX,
   *  a hold on the result, Shift + Select) writes nothing: the notice says why, the clipboard stays as it was, the copy is not counted. */
  private noNumber(i: HistoryItem | undefined): boolean {
    return i !== undefined && i.status === "done" && noDigit(this.session.mark(i));
  }
  /** R895: Paste in the unit view (the key, a system paste): the view holds units, not a number the line takes. */
  refusePaste(): void {
    this.say(tc("unit.pasteRefused"));
  }
  private refuseNoDigit(): false {
    this.say(tc("clip.noDigit"));
    return false;
  }

  /** R276: a hold on a history row's input (`latex`, as drawn: its plain text) or result (Copy's full value) copies
   *  it; a row action (counted as Menu's Copy is). */
  holdCopy(item: HistoryItem, part: "input" | "result", latex: string): Promise<boolean> {
    if (part === "result") {
      if (item.status === "done" && !this.noNumber(item)) this.ops.acted?.("copy");
      return this.copy(item, true);
    }
    return this.lineCopy(latex); // the input's plain text, as the entry line's
  }
  /** R727: the entry line's selection (`latex`) as plain text, for Shift + Select, and a row input's for a hold on it;
   *  counted and named (R832: the notice names it). */
  lineCopy(latex: string): Promise<boolean> {
    this.ops.acted?.("copy");
    const text = entryText(latex, this.opts);
    return this.copyRaw(text, text ? this.named(text) : undefined, true);
  }
  /** R797: a text as it stands (a unit view's slot as slotText writes it, a message), named in the notice as a hold's
   *  copy is; counted as one. */
  copyText(text: string): Promise<boolean> {
    this.ops.acted?.("copy");
    return this.copyRaw(text, this.named(text), true);
  }
  /** What a hold on the row's input copies: its plain text, the units in it (R63); the row's own, not Home's recall. */
  private inputLatex(item: HistoryItem): string {
    return drawnInput(item, (i) => frozenInput(this.session.input(i), i.ans, { decimalComma: this.session.decimalComma })); // R836: a hold copies the value Ans had (R963: in today's mark)
  }
  /** Shift + Select (R723): the entry line's selection (R727) as plain text (with `row` picked, not a lone □: R960), else what a hold on the row's result copies, of `row` (the picked one), else of the last finished
   *  row; `dead` (the dead press), and nothing written, when there is no such row or an app is open (its rows are not Home's). */
  keyCopy(dead: () => void, row?: HistoryItem, letGo?: () => void, lit: PickPart = "row"): void {
    const mf = this.shell.app === null || this.shell.showsEntry ? this.entry.field : null;
    const selection = mf && !mf.selectionIsCollapsed ? mf.getValue(mf.selection, "latex") : "";
    // R960 (F512): the caret in an empty box shows its □ selected; with a pick that is the caret, and the keys take what is lit
    if (selection && !(row && selection.trim() === "\\placeholder{}")) return void this.lineCopy(selection);
    letGo?.(); // no selection: the picked row is let go (R723)
    if (lit === "input" && row && row.status !== "pending" && this.shell.app === null) return void this.holdCopy(row, "input", this.inputLatex(row)); // R832: the lit input, as a hold on it
    const i = this.shell.app === null ? this.target(row) : undefined;
    if (i) void this.holdCopy(i, "result", "");
    else dead();
  }
  /** `named` (R832): the notice says what was copied, as a hold's does. */
  copy(item?: HistoryItem, named = false): Promise<boolean> {
    return this.serial(() => this.copyNow(item, named));
  }
  private async copyNow(item: HistoryItem | undefined, named: boolean): Promise<boolean> {
    const i = this.target(item);
    const m = i ? await impl() : undefined;
    if (this.noNumber(i)) return this.refuseNoDigit();
    const shown = i && m ? m.copyShownText(this.session.display(i).text) : "";
    const seen: NameSeen = { name: false }; // G784f1
    const text = i && m ? m.copyFull(source(i), this.opts, seen) : undefined;
    return this.put(text, named && text ? this.named(text, shown, true) : undefined, named, seen.name); // R904: the copied text, not the drawing
  }
  /** R815: a stored name's full value (Memory's tap, Enter and hold, Vars' hold, the Copy key in a sheet), as a hold on a history row's
   *  result copies it; the notice names it. Nothing to copy (the name went, or reading it failed) says so. */
  copyName(name: string): Promise<boolean> {
    return this.serial(async () => {
      const got = await (await impl()).nameCopy(this.session, name, this.opts);
      if (got?.noDigit) return this.refuseNoDigit(); // principle 3: no number is shown, so none is copied
      return got ? this.put(got.text, this.named(got.text, got.shown, true), true, got.named) : this.put(undefined);
    });
  }
  /** R815: a value of a sheet's row (a constant's) named in the notice; a hold on the row. Its decimal point is the setting's mark, as
   *  every Copy writes it (`8,8541878188E-12`). */
  copyValue(text: string): Promise<boolean> {
    const t = this.decimalComma() ? commaResult(text, false) : text;
    return this.copyRaw(t, this.named(t), true);
  }
  /** `named` (R832): the notice names the copy (the bar's rows, Shift + Select, a hold). */
  copyShown(item?: HistoryItem, named = false): Promise<boolean> {
    return this.serial(async () => {
      const i = this.target(item);
      if (this.noNumber(i)) return this.refuseNoDigit();
      const seen: NameSeen = { name: false }; // G784f1
      const text = i ? (await impl()).copyShownText(this.session.display(i, true).text, seen) : undefined; // G784: the letters, not i_; R884: the row's text
      return this.put(text, named && text ? this.named(text, text, true) : undefined, named, seen.name);
    });
  }
  copyExact(item?: HistoryItem, named = false): Promise<boolean> {
    return this.serial(async () => {
      const i = this.target(item);
      if (i && copyExact(i) === undefined) {
        this.say(tc("clip.noExact"));
        return false;
      }
      // G784: the stand-ins as their letters; R100: an exact list ({3/2,2}) with the decimal comma separates its elements by `;`, as Copy does
      const seen: NameSeen = { name: false }; // G784f1
      const text = i ? (await impl()).copyExactText(source(i), this.opts, seen) : undefined;
      return this.put(text, named && text ? this.named(text) : undefined, named, seen.name);
    });
  }
  /** R181: Copy › Python: the row (else the last result) as a sympy script, from its session line (pyExport.ts). */
  copyPython(item?: HistoryItem): Promise<boolean> {
    return this.serial(async () => {
      const i = this.target(item);
      try {
        const [m, about] = i ? await Promise.all([import("./pyExport.ts"), import("virtual:about")]) : [];
        return this.put(i && m && about ? m.pythonText([i], about.default.version, new Date()) : undefined);
      } catch {
        this.say(tc("export.fileFailed").replace("{what}", tc("export.python")));
        return false;
      }
    });
  }
  copyLatex(item?: HistoryItem): Promise<boolean> {
    return this.serial(async () => {
      const i = this.target(item);
      if (this.noNumber(i)) return this.refuseNoDigit();
      return this.put(i ? this.session.display(i).latex : undefined);
    });
  }

  /** ☰ → Paste: the clipboard as one number, onto the entry line. `text`: a system paste's own text
   *  (Ctrl+V, Shift+Insert, the context menu; R114), which takes the same path without reading the clipboard. */
  paste(text?: string | Pasted): Promise<boolean> {
    return this.serial(() => this.pasteNow(text));
  }
  /** R900: the clipboard's text for a sheet's name filter (the Paste key in Find, Vars, Store in); null, said, when it cannot be read. */
  readText(): Promise<string | null> {
    return this.serial(async () => {
      const clip = await (await this.port()).readText();
      if (clip === null) this.say(tc("clip.unavailable"));
      return clip;
    });
  }
  /** R816: the clipboard as one number for Memory's replace: its LaTeX as the keys type it and its text as the question shows it
   *  (`2.5`); a refusal says its notice as Paste on the line does (a text that is no number, a copied name, a clipboard that cannot be
   *  read) and gives null. Nothing goes on the entry line. */
  readNumber(): Promise<{ latex: string; text: string } | null> {
    return this.serial(async () => {
      const clip = await (await this.port()).readText();
      const refuse = (key: "clip.unavailable" | "clip.copiedName" | "clip.notNumber"): null => (this.say(tc(key)), null);
      if (clip === null) return refuse("clip.unavailable");
      if (this.copiedName(clip)) return refuse("clip.copiedName");
      const m = await impl();
      const n = m.parsePastedNumber(clip, this.opts);
      if (!n) return refuse("clip.notNumber");
      return { latex: n.latex, text: m.pasteText(clip) ?? clip.trim() };
    });
  }
  /** ☰ → Paste, Home's and the apps' (R278f1): the paste, and the keys pressed meanwhile wait for it. */
  pasteHeld(): void {
    this.ops.hold?.(this.paste());
  }
  private async pasteNow(from?: string | Pasted): Promise<boolean> {
    const { text, own } = typeof from === "object" ? from : { text: from, own: "" };
    const mine = own ? readOwn(own, !!this.opts.decimalComma) : null; // R1107: our own Ctrl+C or Ctrl+X, the line as it was
    if (mine && this.shell.showsEntry) {
      // an app's line takes no result and no Ans (appValue.ts): said, not nothing
      if (appText(mine.latex, this.shell, { ...this.entry.table, ...mine.chips }, true) === undefined) {
        this.say(tc("clip.chipToHome"));
        return false;
      }
      // R937: a whole entry is one term on a line that has text; a part of a line is none (`+4`): it goes in as it was cut
      // (oneTerm.ts pastePart). (A part with a constant on an app's line is one term: its value's digits would run into a
      // number beside it.)
      const part = mine.part && (this.shell.app === null || !hasChipLatex(mine.latex));
      this.entry.insert(this.entry.adopt(mine.latex, mine.chips), part ? "part" : "pick");
      return true;
    }
    const clip = text ?? (await (await this.port()).readText());
    if (clip === null) {
      this.say(tc("clip.unavailable"));
      return false;
    }
    // G784f1: a text N62 copied from a row with a name (`2*i` from the name i) would read as another value (the constant i)
    if (this.copiedName(clip)) {
      this.say(tc("clip.copiedName"));
      return false;
    }
    const n = (await impl()).parsePastedNumber(clip, this.opts);
    if (!n) return this.pasteQuantity(clip);
    if (this.shell.showsEntry) this.entry.insert(n.latex, "paste"); // R937, R988: one term, on the empty line too
    else {
      this.say(tc("clip.nothing"));
      return false;
    }
    return true;
  }
  /** R325: a unit row's Copy text (`39.488 ± 1.2 m²`) as R61's result chip, its unit read against the Find index, which
   *  Paste then waits for (hurried, as Help does); a unit the index does not hold is refused, named; in an app (R366) any unit is refused. */
  private async pasteQuantity(clip: string): Promise<boolean> {
    const u = await pasteUnit();
    const q = u.quantityText(clip, this.opts);
    if (!q) {
      this.say(tc("clip.notNumber"));
      return false;
    }
    if (this.shell.app !== null) {
      // R366: an app's Enter reads the LaTeX alone, so a result chip there is a parse error at Enter; refused now, nothing inserted
      // (the bare number would be a wrong value in a formula that meant m/s)
      this.say(tc("clip.unitToHome"));
      return false;
    }
    // (an index that does not load holds no unit: refused as one it lacks)
    const r = await u.unitCatalogue().then((c) => u.readQuantity(q, ...c), () => ({ unknown: q.unit }));
    if ("unknown" in r) {
      this.say(tc("clip.unknownUnit").replace("{unit}", r.unknown));
      return false;
    }
    if (!this.shell.showsEntry) {
      this.say(tc("clip.nothing"));
      return false;
    }
    this.entry.insertResult(r.shown, r.chip);
    return true;
  }

  /** Menu → Share session: the system share sheet, else the clipboard. */
  shareSession(): Promise<boolean> {
    return this.serial(() => this.shareNow());
  }
  private async shareNow(): Promise<boolean> {
    const text = (await impl()).sessionText(this.session.items.map(source), this.opts, this.session.displayContext());
    if (text === "") {
      this.say(tc("clip.nothing"));
      return false;
    }
    const shared = await (await this.port()).share(tc("clip.sessionTitle"), text);
    if (shared === "failed") return this.put(text, tc("clip.sharedAsCopy"));
    if (shared === "shared") this.say(tc("clip.shared"));
    return shared === "shared"; // F615: a closed sheet says nothing
  }

  /** ☰ › Export › Work report (R130): the open view's rows as a Markdown report through the save port; the result is the
   *  notice. The report code loads on the press. */
  exportWork(): Promise<void> {
    // in the chain, so a second press waits for the first save; a chunk that does not load (offline after an update) says so
    return this.serial(async () => {
      try {
        const [m, about, forms] = await Promise.all([import("./workReport.ts"), import("virtual:about"), loadForms()]);
        const s = this.session;
        const word = forms?.wordStore.value; // R305: the word the base forms are drawn in, named in the header
        this.say(await m.saveWork(s.items, s, { version: about.default.version, now: new Date(), view: s.view, ...(word ? { word } : {}) }));
      } catch {
        this.say(tc("export.failed"));
      }
    });
  }

  /** ☰ › Export › CSV or LaTeX (R200): the open session's finished rows as a file through the save port; the result is the
   *  notice. In the chain, and a chunk that does not load says so, as the work report does. */
  private exportRows(kind: "csv" | "latex"): Promise<void> {
    return this.serial(async () => {
      try {
        const [m, about] = await Promise.all([import("./exportRows.ts"), import("virtual:about")]);
        const s = this.session;
        this.say(await m.saveRows(kind, s.items.map(source), this.opts, s.displayContext(), { version: about.default.version, now: new Date() }));
      } catch {
        this.say(tc("export.fileFailed").replace("{what}", tc(kind === "csv" ? "export.csv" : "export.latex")));
      }
    });
  }
  /** ☰ › Export › Python (R181): the open session's finished rows as `n62-<date>.py`; the result is the notice. */
  savePython(): Promise<void> {
    return this.serial(async () => {
      try {
        const [m, about] = await Promise.all([import("./pyExport.ts"), import("virtual:about")]);
        this.say(await m.savePython(this.session.items, { version: about.default.version, now: new Date() }));
      } catch {
        this.say(tc("export.fileFailed").replace("{what}", tc("export.python")));
      }
    });
  }
  exportCsv(): Promise<void> {
    return this.exportRows("csv");
  }
  exportLatex(): Promise<void> {
    return this.exportRows("latex");
  }

  /** Settings › Help and about › Report a problem (R173): the report (version, device, the session) on the clipboard, then
   *  the issue form in a new tab (on Android in the browser, A95). The session travels on the clipboard, only the short fields in the link (report.ts). */
  reportProblem(): Promise<void> {
    return this.serial(() => this.reportNow());
  }
  private async reportNow(): Promise<void> {
    const m = await impl();
    const { reportText, issueUrl, openIssueForm } = await import("./report.ts");
    const { aboutText } = await import("../i18n/enAbout.ts");
    const version = (await import("virtual:about")).default.version;
    const device = navigator.userAgent;
    const session = m.sessionText(this.session.items.map(source), this.opts, this.session.displayContext());
    const text = reportText(version, device, session);
    const { Capacitor } = await import("@capacitor/core");
    if (!(await this.put(text, aboutText("report.copied")))) return;
    const url = issueUrl({ version, device });
    const opened = openIssueForm(url, {
      native: Capacitor.isNativePlatform(),
      navigate: (u) => location.assign(u),
      open: (u) => window.open(u, "_blank"),
    });
    if (!opened) this.say(aboutText("report.openBy"));
  }

  /** R184: the labelled sheet of a linreg or stats1 row (views/statSheet.ts, a lazy module), which inserts a value as a chip;
   *  false: the row has none, so the caller inserts its result whole. */
  async showStats(row: HistoryItem): Promise<boolean> {
    return (await import("../views/statSheet.ts")).showStats(this.shell, this.session, row, this.entry);
  }
  /** Store ▶: the result and the store arrow on the line, the cursor ready for the variable's name (value ▶ name).
   *  R301: a linreg or stats1 row goes in whole (its value sheet would open beside "Store in"); onto a line with text,
   *  the line is what is stored, so "Store in" opens on the typed path (its title the line before ▶, `2+5`). */
  storeRow(row?: HistoryItem, lit: PickPart = "row"): boolean {
    if (lit === "input" && row) return this.storeInput(row);
    const i = this.target(row);
    if (!i || !this.shell.showsEntry) return false;
    this.ops.acted?.("store"); // R53: a row action while folded (the bar's button counted it, until R940)
    const typed = !this.entry.empty;
    this.ops.insert(i, true, true); // (R740: folded, the keys stay down)
    this.entry.insert("\\blacktriangleright");
    this.ops.stored?.(typed ? undefined : i); // R281: "Store in" opens
    return true;
  }
  /** R832: Store ▶ with the input lit: the input on the line (an empty line: the recall) and ▶, "Store in" open on that line (`2+3▶`);
   *  a running row has no input to store yet. */
  private storeInput(row: HistoryItem): boolean {
    if (row.status === "pending" || !this.shell.showsEntry) return false;
    this.ops.acted?.("store");
    this.ops.putInput?.(row, true); // (folded, the keys stay down, R740)
    this.entry.insert("\\blacktriangleright");
    this.ops.stored?.(); // the line is what is stored
    return true;
  }
  /** L5 and docs/04 2.8: a tapped or picked result goes on the line as a chip that carries its full value; R746: an exact
   *  result drawn as its exact value (`=`, or CAS's own unmarked maths) with a fraction, root, power or matrix goes as that
   *  maths, editable, one term (render/exactMaths.ts, entry/oneTerm.ts; decided as it goes on the field). It lives here, not in
   *  App, since a row is picked (and this code loaded) before its result is tapped (the start chunk is pinned). */
  insertResult(item: HistoryItem, whole = false): void {
    // R184: linreg and stats1 ask which value (showStats); an answer with no such list goes in whole
    if (!whole && /linreg|stats1/.test(item.latex)) return void this.showStats(item).catch(() => false).then((ok) => void (ok || this.insertResult(item, true)));
    if (isFormulaRow(item)) return this.putRequest(item); // R347: a formula has no value: its request goes back, never the formula
    if (item.app) return this.insertApp(item.app);
    // a result with no confirmed digit goes on the line as the bare warning mark, never as its unconfirmed number
    const { session, entry } = this;
    const chip = session.chipFor(item);
    // a unit row with no chip (R63f1): Home's number alone, never its σ or unit (Home has no units); its chip shows both
    const row = asChipRow(item); // G915: drawn and marked alike, so a rounded decimal is ≈ and stays a chip, never maths
    const { units, ...number } = row;
    const mark = session.mark(row);
    const shown = noDigit(mark) ? "⚠" : session.display(units && !chip ? number : row).latex;
    if (chip) entry.insertResult(shown, chip, !!chip.exact && !chip.unc && !units && (mark ? mark.mark === "=" : item.view === "cas"));
    else if (tooLongToInsert(shown, false)) this.say(tooLongToInsertNote()); // R135f2: too long to draw, so to insert
    else entry.insert(shown, true); // too long for a chip: as drawn (render/insertable.ts), one term
  }
  /** R368: an app's row puts its (first) answer on the line as the app's To Home does: its stored chip, drawn by
   *  input/unitCarry.ts appShown (the units key's rule too). */
  private insertApp(r: AppRow): void {
    const a = r.kind === "solve" ? r.answers[0] : r.answer;
    if (a) this.entry.insertResult(appShown(a, this.session.decimalComma), a.chip);
  }
  /** R347: a formula row's way back (docs/04 4.3): its request goes on the line, never the formula alone (its letters are
   *  the numbers in their slots' units: on Home's line they would be read in SI). An empty line takes the recall with its
   *  chips, and the row's slots stay with it while it stands (units/kept.ts, as the view leaves a line), so the units key
   *  shows them, as R63's pick of a unit row does; text on the line takes the request at the caret, as a lit input's Enter. */
  private putRequest(item: HistoryItem): void {
    const { session, entry } = this;
    if (!entry.empty) return entry.insertRecalled(session.input(item), item.chips);
    entry.set(session.input(item), item.chips, item.readsAngle && item.angle ? item.angle : null);
    const slots = validSlots(item.units?.slots);
    if (slots) leaveLine(entry.value, slots);
  }
  /** R832: Enter on a lit input: it goes at the caret (an empty line: the recall, with its chips); the pick is let go. */
  enterInput(row: HistoryItem): void {
    this.ops.putInput?.(row);
  }
  /** Delete: the picked row, else the last row of the view. A running row is not deleted; when the Undo code does not
   *  load, nothing is deleted and the history says so (R98). */
  deleteRow(row?: HistoryItem): Promise<boolean> {
    const i = row ?? this.session.items.at(-1);
    if (!i) return Promise.resolve(false);
    if (i.status === "pending") {
      this.say(tc("clip.working"));
      return Promise.resolve(false);
    }
    return this.session.removeItem(i);
  }

  /** A row action: told to the app first, while the keypad is as the user left it (the keys and ☰ share these items). */
  private act(id: string, run: () => unknown): () => void {
    return () => {
      this.ops.acted?.(id);
      void run();
    };
  }
  /** A disabled item says why on its second line (docs/05 3.1). With an empty history it says nothing: the screen says
   *  "Type a calculation" already, and the rows with a reason line do not fit over the keypad (fit.spec.ts). */
  private why(): string | undefined {
    return this.session.items.length === 0 ? undefined : tc("clip.noResult");
  }

  /** Copy › Full value: a row action (R53's count), unless the row has no digit to copy (R832f2: not counted). */
  private copyFullRow(row?: HistoryItem): void {
    if (!this.noNumber(this.target(row))) this.ops.acted?.("copy");
    void this.copy(row, true);
  }
  /** The picked row's Copy › button, with the five rows it opens (the first is what a hold copies). */
  copyItem(row?: HistoryItem): MenuItem {
    const i = this.target(row);
    const none = i === undefined;
    const why = this.why();
    const copies: MenuItem[] = [
      { id: "full", label: tc("clip.subFull"), disabled: none, reason: why, run: () => this.copyFullRow(row) },
      { id: "shown", label: tc("clip.subShown"), disabled: none, reason: why, run: () => void this.copyShown(row, true) },
      {
        id: "exact",
        label: tc("clip.subExact"),
        disabled: none || copyExact(i) === undefined,
        reason: none ? why : tc("clip.noExact"),
        run: () => void this.copyExact(row, true),
      },
      { id: "latex", label: tc("clip.subLatex"), disabled: none, reason: why, run: () => void this.copyLatex(row) },
      { id: "python", label: tc("clip.subPython"), disabled: none, reason: why, run: () => void this.copyPython(row) },
    ];
    return { id: "copy", label: tc("clip.copy"), disabled: none, reason: why, submenu: { title: tc("clip.copy"), items: copies } };
  }

  /** R939: ☰ row 5 "Copy as ›": the five rows of `copyItem` (the bar's Copy ›, one builder) acting on the picked row, else on the
   *  last result; with the input lit (R832) one row, Input, its plain text as a hold on it copies. */
  private copyAsItem(row: HistoryItem | undefined, lit: PickPart): MenuItem {
    const title = tc("clip.copyAs");
    if (lit === "input" && row) {
      const off = row.status === "pending";
      const reason = this.why();
      const run = (): void => void this.holdCopy(row, "input", this.inputLatex(row));
      return { id: "copy-as", label: title, disabled: off, reason, submenu: { title, items: [{ id: "input", label: tc("clip.subInput"), disabled: off, reason, run }] } };
    }
    const copy = this.copyItem(row);
    return { ...copy, id: "copy-as", label: title, submenu: copy.submenu && { ...copy.submenu, title } };
  }

  /** The Home/CAS Menu (docs/05 3.3, S2 rule M2; R830, which cut R720's seven; R939 added row 5): five rows, the same numbers with or without a
   *  picked row, acting on that row, else on the last result: 1 "Delete the last row", or "Delete the picked row" with a pick (R879; what a swipe does, kept for TalkBack), 2 Share session,
   *  3 Clear history, 4 Export ›, whose submenu R130, R181 and R200 share, 5 Copy as › (`copyAsItem`). Store ▶ is Shift + ᴇ and Copy Shift + Select (R940: a
   *  pick draws no buttons), Paste is Shift + Deselect; 6 to 9 and 0 are blank (R1008: 6 is The number into Home on a picked Units row), and a new row takes the next digit (the layout lock). */
  menu(row?: HistoryItem, lit: PickPart = "row"): MenuItem[] {
    const why = this.why();
    const empty = this.session.items.length === 0;
    const last = row ?? this.session.items.at(-1);
    const finished = this.session.items.some((x) => x.status === "done" || x.status === "error");
    return [
      {
        id: "delete",
        label: tc(row ? "clip.deletePicked" : "clip.deleteLast"),
        disabled: last === undefined || last.status === "pending",
        reason: last === undefined ? undefined : tc("clip.working"),
        run: this.act("delete", () => this.deleteRow(row)),
      },
      { id: "share", label: tc("clip.share"), disabled: !finished, reason: why, run: () => void this.shareSession() },
      { id: "clear", label: tc("clip.clear"), disabled: empty, run: () => void this.session.clearHistory() },
      {
        id: "export",
        label: tc("clip.export"),
        disabled: !finished,
        reason: why,
        submenu: {
          title: tc("clip.export"),
          items: [
            { id: "work", label: tc("export.work"), disabled: !finished, reason: why, run: () => void this.exportWork() },
            { id: "csv", label: tc("export.csv"), disabled: !finished, reason: why, run: () => void this.exportCsv() },
            { id: "latex", label: tc("export.latex"), disabled: !finished, reason: why, run: () => void this.exportLatex() },
            { id: "python", label: tc("export.python"), disabled: !finished, reason: why, run: () => void this.savePython() },
          ],
        },
      },
      this.copyAsItem(row, lit),
      // R1008: a picked Units row's number goes to Home (the place becomes Home, its result on Home's line), as the unit view's Tools row
      ...(row && this.session.view === "units" ? [{ id: "tohome", label: tc("clip.toHome"), disabled: row.status !== "done", run: () => this.toHome(row) }] : []),
    ];
  }
  /** R1008: ☰ › The number into Home on a picked Units row: Home (the pick goes, Units' line is set aside), then the row's chip on Home's line. */
  private toHome(row: HistoryItem): void {
    this.shell.goTo?.("home");
    this.insertResult(row);
  }

  /** R879: the title of Home's and CAS's ☰ (its rows act on the history). */
  menuTitle(): string {
    return tc("clip.title");
  }
  /** R879: the line under ☰'s rows while the history is empty (they are all dead then), else none. */
  emptyNote(): string | undefined {
    return this.session.items.length === 0 ? tc("clip.emptyHistory") : undefined;
  }

  /** R36: the picked row's reason for its mark, one line; null when it has no mark. R40f1: a row with a σ (Settings ›
   *  Numbers › Uncertainty: σ on tap) adds its σ line after a dot, so the keys reach it as a tap does. Session.reason
   *  (R124's line under a ⚠ row) stays R36's words only. */
  rowWhy(row: HistoryItem): string | null {
    const s = this.session;
    const why = whyLine(row, s.mark(row), s.settings.digits);
    if (why === null) return null;
    const sigma = s.sigma(row);
    return sigma ? `${why} · ${sigma}` : why;
  }

  /** Menu with a picked row (R13): the whole list, acting on that row; ☰ and Menu add the Settings › button to its title row
   *  (R145). */
  openMenu(item: HistoryItem, lit: PickPart = "row"): void {
    this.shell.showMenu(tc("clip.title"), this.menu(item, lit), { remember: false, settings: true });
  }
}
