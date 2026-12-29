// SPDX-License-Identifier: GPL-3.0-or-later
// One sheet for every list (docs/05 3.1 with section 7): the model behind Sheet.svelte. Apps, the view menus, the
// Home/CAS Menu, the row actions, the template palette and Find (R4a: a level that searches) use it.
// Plain state, no DOM: the keys reach it through sheetKeys.ts, touch through Sheet.svelte.
import type { MenuItem, SubMenu } from "../apps/types.ts";
import type { IconId } from "./icons.ts";
import type { MatrixGrid } from "./matrixGrid.svelte.ts";
import { lastPicks } from "./picks.ts";
import { t } from "../i18n/index.ts";
import { sheetKey } from "./sheetKeys.ts";
import * as shellRows from "../apps/shellSheets.ts";
import type { Key, PaletteItem } from "../keyboard/keyboard.ts";

/** The shell's Apps and ☰ sheets (R930: apps/shellSheets.ts, in this chunk, built once this model is in). R979: this model passes its
 *  Sheet in, so shellSheets.ts imports this file for types only and the two make no import cycle. */
type Rest<F> = F extends (S: typeof Sheet, ...rest: infer A) => Sheet ? A : never;
export const appsSheet = (...a: Rest<typeof shellRows.appsSheet>): Sheet => shellRows.appsSheet(Sheet, ...a);
export const menuSheet = (...a: Rest<typeof shellRows.menuSheet>): Sheet => shellRows.menuSheet(Sheet, ...a);
export const menuItems = shellRows.menuItems;

/** Lists with more items than this get the letter filter (docs/05 3.1: "for lists longer than 10 items"). */
export const FILTER_ABOVE = 10;
/** R780: a fixed menu of up to this many rows numbers every row: 1…9 and 0 for rows 1…10, and the two keys after 0 on the pad,
 *  `.` and the space bar, for rows 11 and 12. A longer list (a data list that takes letters) numbers rows 1…10 only. */
export const NUMBERED_MAX = 12;

/** The face of row number `n` (1…12) as the row draws it and a screen reader says it: the digit key's face (0 for 10), then the
 *  faces of the two keys after it. */
export const numberFace = (n: number): string => (n === 11 ? "." : n === 12 ? "␣" : String(n % 10));

/** An item as the sheet shows it: its place in the full list and the number a digit key picks it with. */
export interface Row {
  readonly item: MenuItem;
  /** Index in the level's full list. */
  readonly index: number;
  /** 1…10 (shown as 1…9, 0), 11 and 12 (shown as `.` and `␣`, R780) in a list of at most 12 rows; undefined past the last numbered row. */
  readonly n: number | undefined;
}

/** True when every word start of `label` … one of them starts with `filter` (case-insensitive). */
export function matches(label: string, filter: string): boolean {
  if (filter === "") return true;
  const f = filter.toLowerCase();
  const l = label.toLowerCase();
  if (l.startsWith(f)) return true;
  // a word starts after anything that is not a letter or digit ("Copy as shown", "x-axis", "F1(x)")
  for (let i = 1; i < l.length; i++) if (!/[\p{L}\p{N}]/u.test(l[i - 1] as string) && l.startsWith(f, i)) return true;
  return false;
}

/** The credits sheet's text (R149, views/creditsSheet.ts): a heading, or a paragraph under it. */
export type CreditBlock = { readonly heading: string } | { readonly text: string };
/** R327: the uncertainty sheet's head (views/uncSheet.ts builds it; only its type here, the code stays in its chunk). */
export type UncHead = import("./uncSheet.ts").UncHead;

/** R819: a filter chip under the title row (Vars and Memory): `id` is the kind of name it keeps (R818's shape; "" for All). */
export interface Chip {
  readonly id: string;
  readonly label: string;
  /** What a screen reader says: "Lists, filter". */
  readonly spoken: string;
}

/** R875: one crumb of the title path: a level's title and its depth in the stack (1 = the root). */
export interface Crumb {
  readonly title: string;
  readonly depth: number;
}

/** One level of the stack: the root list or a submenu. */
export class Level {
  /** Index of the highlighted item in the full list (-1: none, e.g. the filter matches nothing). */
  highlight = $state(-1);
  filter = $state("");

  /** R281: a state, so a title whose text comes later (the store sheet's value) is drawn when it comes. */
  title = $state("");
  /** Read on every draw, so a menu whose items change while it is open (a result arrives) stays current. */
  private readonly source: () => readonly MenuItem[];
  /** Key of the remembered pick of this level. */
  readonly memo: string;
  /** Letters filter this level (long lists; Find forces it on). */
  readonly filterable: boolean;
  /** Find (R4a): a typed query replaces the items with these hits, in their order, unnumbered (digits type then). */
  readonly search: ((query: string) => readonly MenuItem[]) | undefined;
  private found: { q: string; items: readonly MenuItem[] } | null = null;
  /** Counts the times the hits were dropped (refresh), so a view that shows them draws again. */
  private dropped = $state(0);
  /** A text to read in place of rows (R87, a licence); a function is read on every draw (R174). */
  private readonly textSource: string | (() => string) | undefined;
  get text(): string | undefined {
    const t = this.textSource;
    return typeof t === "function" ? t() : t;
  }
  /** R149: the credits, a list of headings and paragraphs that rolls up (Sheet.svelte); ▲ ▼ page through it like a text. */
  readonly credits: readonly CreditBlock[] | undefined;
  /** R327: the uncertainty sheet's head, drawn in place of the list (UncHead.svelte); R328: with the inputs' rows under it,
   *  which are this level's items, so ▲ ▼ and digits move the highlight over them. */
  readonly unc: UncHead | undefined;
  /** The preview under the list may take several lines. */
  readonly longPreview: boolean;
  /** The load of rows that are not in yet (a lazy submenu, R87) or of the palette over them (`held`), else null: keys wait
   *  for it (route.ts, R8). */
  readonly loading: () => Promise<void> | null;
  /** R1046: the load of Shift + 9's palette over this name field (sheetKeys.ts). */
  held: Promise<void> | null = null;
  /** A text level: ▲ ▼ asked for this many pages (signed, cleared by Sheet.svelte, which owns the scroll position). */
  nudge = $state(0);

  /** Reopening starts on the last pick (false: always on the first row, for a sheet whose ◀ ▶ change values). */
  private readonly remember: boolean;
  /** A grid of this many columns (the Tmpl palette, R10): ▲ ▼ ◀ ▶ move in two dimensions, no numbers, no filter.
   *  Undefined: a list. */
  readonly columns: number | undefined;
  /** R725, the Chars sheet; R972, Tmpl and Shift + 9 too: a grid whose cells carry their digit (1-9, 0 the tenth) in the corner; a
   *  digit key picks that cell of the row with the focus, and no cell is picked by the key at its place (pickKey). */
  readonly digits: boolean;
  /** R800, Memory: a digit key moves the highlight to the numbered row instead of picking it (a pick deletes there). */
  readonly digitPick: "highlight" | undefined;
  /** R281: the items marked `cell` are drawn as a grid of this many columns above the list (the store sheet's letters);
   *  ▲ ▼ move a row of the grid, ◀ ▶ one cell, and no row has a number (a digit types into the name). */
  readonly cells: number | undefined;
  /** R1041: the line under the list keeps its height when the picked row has no details (Vars' free letters: drawn empty, so nothing under the finger moves). Only Vars sets it. */
  readonly keepNote: boolean;
  /** R849: Settings › Your keys is a window (SubMenu.window): the cells are keys picked by a digit or a tap, the rows under them walk with ▲ ▼. */
  readonly window: boolean;
  /** R281: Enter with letters typed runs this item for them (the store sheet stores the typed name, a new one too). */
  readonly typed: ((name: string) => MenuItem) | undefined;
  /** R281: the line under the list, read on every draw, before the highlighted item's preview. */
  readonly note: (() => string | undefined) | undefined;
  /** R188: a stored matrix's grid in place of rows (SubMenu.grid). */
  readonly grid: MatrixGrid | undefined;
  /** R819: the chips under the title row, read on every draw: All and a chip per kind of name there is; none (an empty list) draws no row. */
  readonly chips: (() => readonly Chip[]) | undefined;
  /** R819: the id of the chip tapped (the source reads `chosen`); "" is All. */
  chip = $state("");
  /** R357: the level is a name field (the store sheet, Vars): its filter takes a defined name, and Shift + 9's Greek letters (sheetKeys.ts). */
  readonly nameField: NameField | undefined;
  /** R357: why the last press typed nothing (a name field's refusal, or a pick refused on the palette over it), drawn as the sheet's
   *  line before anything else; R998: the next press clears it (a key: Sheet.disarm; a tap: activate, pickChip). */
  said = $state<string | undefined>(undefined);

  constructor(title: string, source: () => readonly MenuItem[], memo: string, opts?: SheetOptions) {
    this.title = title;
    this.source = source;
    this.memo = memo;
    this.remember = opts?.remember ?? true;
    this.columns = opts?.columns;
    this.digits = (DIGIT_GRIDS.includes(memo) || opts?.digits === true) && opts?.columns !== undefined;
    this.digitPick = opts?.digitPick;
    this.cells = opts?.cells;
    this.window = opts?.window === true;
    this.keepNote = opts?.keepNote === true;
    this.typed = opts?.typed;
    this.note = opts?.note;
    this.grid = opts?.grid;
    this.chips = opts?.chips;
    this.nameField = opts?.nameField;
    this.search = opts?.search;
    this.textSource = opts?.text;
    this.credits = opts?.credits;
    this.unc = opts?.unc;
    this.longPreview = opts?.longPreview ?? false;
    const rows = opts?.loading ?? (this.grid ? () => this.grid?.loading() ?? null : () => null);
    this.loading = () => this.held ?? rows();
    this.filterable = this.columns === undefined && (this.search !== undefined || (opts?.filterable ?? source().length > FILTER_ABOVE));
    this.highlight = this.start(opts?.at);
  }

  get items(): readonly MenuItem[] {
    const q = this.filter;
    void this.dropped;
    if (!this.search || q === "") return this.source();
    if (this.found?.q !== q) this.found = { q, items: this.search(q) };
    return this.found.items;
  }

  /** The level shows a query's hits (Find with letters typed): its digits type, so no row has a number (rule M1). */
  get searching(): boolean {
    return this.search !== undefined && this.filter !== "";
  }

  /** The rows on screen. Without a filter every item keeps its place and number (disabled ones too); with one, the
   *  matches are numbered in order. A search's hits are the rows as they come, without numbers. */
  get rows(): Row[] {
    if (this.searching) return this.items.map((item, index) => ({ item, index, n: undefined }));
    const out: Row[] = [];
    let keys = 0; // R849: a window numbers its key cells 1…6, nothing else
    this.items.forEach((item, index) => {
      if (!matches(item.label, this.filter)) return;
      const k = out.length + 1;
      out.push({ item, index, n: this.window ? (item.keyCell ? ++keys : undefined) : k <= this.numberCap && this.cells === undefined ? k : undefined });
    });
    return out;
  }

  /** R780: how many rows take a number: all of a fixed list of at most 12 rows, else the first 10. */
  private get numberCap(): number {
    return this.items.length <= NUMBERED_MAX ? NUMBERED_MAX : 10;
  }

  /** R780: how many rows a pad key reaches here (the keypad draws `.` and the space bar live when this is 11 and 12): none in a
   *  grid (its digits pick cells, Chars) or a search's hits, else the numbered rows of a list, matches only once letters are typed. */
  get numbered(): number {
    if (this.columns !== undefined || this.searching || this.cells !== undefined) return 10;
    const n = this.filter === "" ? this.items.length : this.rows.length;
    return Math.min(n, this.numberCap);
  }

  get current(): MenuItem | undefined {
    return this.items[this.highlight];
  }

  /** Where the highlight starts: the item asked for (`at`), else the current value of a list of values, else the last
   *  pick when it can be picked, else the first item that can. */
  private start(at?: string): number {
    const items = this.items;
    const asked = at === undefined ? -1 : items.findIndex((x) => x.id === at && !x.disabled);
    if (asked >= 0) return asked;
    const current = items.findIndex((x) => x.selected === true && !x.disabled);
    if (current >= 0) return current;
    const last = this.remember ? lastPicks.get(this.memo) : undefined;
    const i = last === undefined ? -1 : items.findIndex((x) => x.id === last);
    if (i >= 0 && !items[i]?.disabled) return i;
    return this.firstRow();
  }

  private firstRow(): number {
    const rows = this.rows;
    // R804: letters typed that equal one row's label (a stored name) highlight that row, wherever it stands in the order
    const exact = this.typed && this.filter !== "" ? rows.find((r) => r.item.label === this.filter && !r.item.disabled) : undefined;
    if (exact) return exact.index;
    return (rows.find((r) => !r.item.disabled) ?? rows[0])?.index ?? -1;
  }

  /** ▲ ▼: the next row up or down, round the ends. Disabled rows can be highlighted (their reason is read there).
   *  In a grid: the cell above or below, round the ends of its column. */
  move(by: 1 | -1): void {
    if (this.text !== undefined || this.credits !== undefined) {
      this.nudge += by;
      return;
    }
    if (this.grid) return this.grid.move(by, 0);
    if (this.columns !== undefined) return this.gridMove(by * this.columns, true);
    const rows = this.window ? this.rows.filter((r) => !r.item.cell) : this.rows; // R849: ▲ ▼ walk the rows under a window's keys
    if (rows.length === 0) return;
    const at = rows.findIndex((r) => r.index === this.highlight);
    let next = at < 0 ? (by > 0 ? 0 : rows.length - 1) : (at + by + rows.length) % rows.length;
    // R281: in the letter grid (its cells come first) ▲ ▼ go a row of cells; past the grid's last row ▼ goes on to the
    // list below it (none: round to the column's top), above its first ▲ to the list's end
    const cols = this.window ? undefined : this.cells;
    if (cols !== undefined && at >= 0 && rows[at]?.item.cell) {
      const cells = rows.filter((r) => r.item.cell).length;
      next = at + by * cols;
      if (next < 0) next = rows.length - 1;
      else if (next >= cells) next = cells < rows.length ? cells : at % cols;
    }
    this.highlight = (rows[next] as Row).index;
  }

  /** ◀ ▶ in a level with a letter grid (R281): the row before or after, round the ends. */
  stepRow(by: 1 | -1): void {
    const rows = this.rows;
    if (rows.length === 0) return;
    const at = rows.findIndex((r) => r.index === this.highlight);
    this.highlight = (rows[at < 0 ? 0 : (at + by + rows.length) % rows.length] as Row).index;
  }

  /** ◀ ▶ in a grid: the cell before or after in reading order, round the ends of the grid. */
  step(by: 1 | -1): void {
    this.gridMove(by, false);
  }

  private gridMove(by: number, column: boolean): void {
    const n = this.items.length;
    const cols = this.columns ?? 1;
    if (n === 0) return;
    if (this.highlight < 0) {
      this.highlight = 0;
      return;
    }
    let next = this.highlight + by;
    if (column) {
      // round the ends of the column: from the last row back to the first, and the other way
      const col = this.highlight % cols;
      const last = col + cols * Math.floor((n - 1 - col) / cols);
      if (next < 0) next = last;
      else if (next >= n) next = col;
    } else next = (next + n) % n;
    this.highlight = next;
  }

  /** R819: the chip that filters now: the one tapped while it is still drawn (a kind whose last name went is All again). */
  get chosen(): string {
    return this.chip !== "" && this.chips?.().some((c) => c.id === this.chip) ? this.chip : "";
  }

  /** R819: a tap on a chip shows only that kind; on All, or on the chosen chip again, everything. The typed letters stay. */
  pickChip(id: string): void {
    this.said = undefined; // R998
    this.chip = id === this.chosen ? "" : id;
    this.refresh();
    this.highlight = this.firstRow();
  }

  /** A search's hits are read again (Memory: a name was deleted). */
  refresh(): void {
    this.found = null;
    this.dropped++;
  }

  /** A letter typed into the filter (false: this level has no filter). */
  type(ch: string): boolean {
    if (!this.filterable) return false;
    this.said = undefined;
    this.filter += ch;
    this.highlight = this.firstRow();
    return true;
  }

  /** ⌫: the last filter letter goes (false: nothing to delete). */
  backspace(): boolean {
    if (this.filter === "") return false;
    this.said = undefined;
    this.filter = this.filter.slice(0, -1);
    if (this.search || !this.rows.some((r) => r.index === this.highlight)) this.highlight = this.firstRow();
    return true;
  }
}

/** R357: what a name field (Level.nameField) needs of the names' code (views/nameField.ts; not this chunk's). */
export interface NameField {
  /** Why `ch` typed after `filter` makes no name (a digit first, π, ο, a letter that is no name: the grammar's line), else undefined. */
  refuse(filter: string, ch: string, text?: boolean): string | undefined;
  /** The name as one token on the line (the registry's latexOf: `\operatorname{\Delta T}`). */
  latex(name: string): string;
  /** Shift + 9's pick (its palette over the field): the letter it types after `filter`, or the grammar's line. */
  pick(filter: string, cell: PaletteItem): { ch: string } | { why: string };
}

export interface SheetOptions {
  filterable?: boolean;
  remember?: boolean;
  at?: string;
  /** A grid of this many columns (see Level.columns). */
  columns?: number;
  /** R357: the grid's digits pick a cell of the focused row, as Shift + 9's do (see Level.digits). */
  digits?: true;
  /** R357: the level is a name field (see Level.nameField). */
  nameField?: NameField;
  /** R849: the level is a window (see Level.window; with `cells`). */
  window?: true;
  /** The icon drawn before the title (views/icons.ts; R83: the Menu's view). */
  icon?: IconId;
  /** Find (R4a): letters search with this instead of filtering the labels (see Level.search). */
  search?: (query: string) => readonly MenuItem[];
  /** A text to read in place of rows (see Level.text). */
  text?: string | (() => string);
  /** The credits (see Level.credits). */
  credits?: readonly CreditBlock[];
  /** The uncertainty sheet's head (see Level.unc). */
  unc?: UncHead;
  /** Several lines for the preview (see Level.longPreview). */
  longPreview?: boolean;
  /** R800: a digit key only highlights its row (see Level.digitPick). */
  digitPick?: "highlight";
  /** A letter grid above the list, of this many columns (see Level.cells). */
  cells?: number;
  /** R1041: keep the details line's height when the row has none (see Level.keepNote). */
  keepNote?: true;
  /** What Enter runs for the letters typed (see Level.typed). */
  typed?: (name: string) => MenuItem;
  /** The line under the list (see Level.note). */
  note?: () => string | undefined;
  /** The rows' load while they are not in (see Level.loading). */
  loading?: () => Promise<void> | null;
  /** A stored matrix's grid in place of rows (see Level.grid). */
  grid?: MatrixGrid;
  /** R819: filter chips under the title row (see Level.chips). */
  chips?: () => readonly Chip[];
  /** R145: where the Settings › button in the title row goes, read when it is tapped: Settings as a level of this sheet, or (before its
   *  code is in) a function that opens the Settings root. Absent: no button. */
  settings?: () => SubMenu | (() => void);
  /** R870: the Help action closes the sheet, as Esc does (the unit view's Help sheet, units/slotHelp.ts: a second Help). */
  helpCloses?: boolean;
}

/** What a pick did: opened a submenu or did nothing (the sheet stays), or chose an item to run (the sheet closes). R1047: `dead` marks
 *  the press of a disabled row (a digit, Enter; docs/05 3.7), with the row's reason in `why` when it has one: the keys make the dead
 *  press of it, a tap ignores it. */
export type Picked = { kind: "stay"; dead?: true; why?: string } | { kind: "run"; item: MenuItem };
const STAY: Picked = { kind: "stay" };

/** R725: the Chars sheet (Shift + Vars): a grid drawn over the view like a list that takes letters, so the keypad's digit keys
 *  stay uncovered, and whose digit keys pick a cell of the row with the focus (Level.digits). */
const CHARS_SHEET = "chars";
/** R972: the grids whose cells are picked by the digit in their corner, a digit per column of the row with the focus: Chars, Tmpl and
 *  Shift + 9 (`sym`); Shift + 6 (`rel`) keeps its keys at their places (`pick:`). */
const DIGIT_GRIDS: readonly string[] = [CHARS_SHEET, "tmpl", "sym"];
/** R927: the id of the sheet whose root is Settings (modeSheet.ts showSettings: Shell.showMenu's `list:<title>`). */
export const settingsSheet = (): string => `list:${t("key.settings")}`;

export class Sheet {
  /** Names the sheet for the remembered pick: `apps`, `menu:<place>`, `list:<title>`. */
  readonly id: string;
  levels = $state.raw<Level[]>([]);
  /** The list takes letters (a long list, Find later): it stays above the keypad, whose letter keys its query needs.
   *  Every other sheet is drawn over the keypad's maths rows (decisions.md "R21"). Fixed when it opens, but for a matrix
   *  grid (R188): it is drawn over the view, so the keypad stays free and its on-screen arrows move the highlight (over
   *  the keys, R144's tap outside would close the sheet). */
  get letters(): boolean {
    return this.rootLetters || this.level.grid !== undefined;
  }
  private readonly rootLetters: boolean;
  /** R847 (Find for a slot, find/finder.ts): what ‹, ◀, Back and Esc do at the root: go back to the sheet it was opened from. */
  toParent: (() => void) | undefined;
  /** The icon before the title, if any. */
  readonly icon: IconId | undefined;
  private readonly settings: SheetOptions["settings"];
  /** R870: the Help action closes the sheet (SheetOptions.helpCloses). */
  readonly helpCloses: boolean;
  /** R281: the id of the item armed by a first pick (MenuItem.confirm), else null: a second pick of it runs it. */
  armed = $state<string | null>(null);

  constructor(id: string, title: string, items: () => readonly MenuItem[], opts?: SheetOptions) {
    this.id = id;
    this.icon = opts?.icon;
    this.settings = opts?.settings;
    this.helpCloses = opts?.helpCloses === true;
    const root = new Level(title, items, id, opts);
    this.levels = [root];
    this.rootLetters = root.filterable || id === CHARS_SHEET;
  }

  get level(): Level {
    return this.levels[this.levels.length - 1] as Level;
  }
  /** The levels, and (R847, Find for a slot) the sheet it was opened from as one more: ‹ is drawn from depth 2. */
  get depth(): number {
    return this.levels.length + (this.toParent ? 1 : 0);
  }
  /** R145: the Settings › button stands in the title row of the root level when the sheet was given Settings. */
  get hasSettings(): boolean {
    return this.settings !== undefined && this.levels.length === 1;
  }
  /** R887: Settings is a level of this sheet already (the head's button or the ⚙ key opened it), or its root (R927: ⚙, the chip). */
  get settingsOpen(): boolean {
    return this.id === settingsSheet() || this.levels.some((l, i) => i > 0 && l.memo.endsWith("/settings"));
  }
  /** R145: the Settings › button (or an empty ☰): Settings as the next level, or run what opens it (the run item is never drawn: no label).
   *  `to` (R887, the ⚙ key): the shell's Settings, on any sheet and level; by default the head's, on the root of a sheet that has it. */
  openSettings(to = this.hasSettings ? this.settings?.() : undefined): Picked {
    if (typeof to === "function") return { kind: "run", item: { id: "", label: "", run: to } };
    if (to) this.push(this.level, "settings", to);
    return STAY;
  }
  /** The title with its path, e.g. `Menu › Intersection of F2(x) and`; the last three levels when deeper (the title
   *  row is one line: `Help and about › Parts › GPL-3.0-or-later`). */
  get path(): string {
    return this.crumbs.map((c) => c.title).join(" › ");
  }
  /** R875: the levels the path shows (the last three), each with its depth (1 = the root): the head draws all but the last as
   *  buttons, and a tap on one is `backTo(depth)`. */
  get crumbs(): readonly Crumb[] {
    const n = this.levels.length;
    return this.levels.slice(-3).map((l, i, shown) => ({ title: l.title, depth: n - shown.length + i + 1 }));
  }

  /** Digit keys and taps: the row numbered `n` (1…10; 11 and 12 in a list of at most 12 rows, R780) on screen. A grid has no numbers: a digit does nothing there, but in
   *  a grid with `digits` (Chars, R725) it picks the n-th cell of the row with the focus (0 is the tenth). */
  pickNumber(n: number): Picked {
    const grid = this.level;
    if (grid.columns !== undefined) {
      if (!grid.digits || n > grid.columns) return STAY;
      const i = Math.floor(Math.max(grid.highlight, 0) / grid.columns) * grid.columns + n - 1;
      return i < grid.items.length ? this.activate(i) : STAY;
    }
    const row = this.level.rows.find((r) => r.n === n);
    if (row && grid.digitPick === "highlight") {
      grid.highlight = row.index;
      return STAY;
    }
    return row ? this.activate(row.index) : STAY;
  }

  /** A key that picks a grid cell by its place (Shift + 6, R18: 7 8 9 ÷ / 4 5 6 × / 1 2 3). Undefined: no cell of the
   *  open level is picked by this key, so the key does its usual sheet job. */
  pickKey(keyId: string): Picked | undefined {
    if (this.level.columns === undefined || this.level.digits) return undefined;
    const i = this.level.items.findIndex((x) => x.pick?.key === keyId);
    return i < 0 ? undefined : this.activate(i);
  }

  /** The open level's row of a free key's slot in a layer; R821: with the Alpha switch off there is no Alpha row, and Alpha + the key is its tap. */
  private slotRow(keyId: string, layer: string): number {
    const at = (l: string): number => this.level.items.findIndex((x) => x.slot?.key === keyId && x.slot.layer === l && !x.cell);
    return at(layer) < 0 && layer === "alpha" ? at("primary") : at(layer);
  }

  /** A free key pressed while its slots are listed (Settings › Your keys, R4b): the highlight goes to that key's row in
   *  that layer. False when the open level lists no such slot, so the key does its usual sheet job. */
  goKey(keyId: string, layer: string): boolean {
    const cell = this.keyCell(keyId);
    if (cell >= 0) {
      this.pickCell(cell, layer); // R849: a window picks the key, the highlight on the row of the layer pressed (Alpha with its switch off: the tap's)
      return true;
    }
    const i = this.slotRow(keyId, layer);
    if (i < 0) return false;
    this.level.highlight = i;
    return true;
  }

  /** R849: the open window's cell of the free key `keyId`, else -1. */
  private keyCell(keyId: string): number {
    return this.level.window ? this.level.items.findIndex((x) => x.keyCell !== undefined && x.slot?.key === keyId) : -1;
  }

  /** R849: pick the key cell at `index` (it runs, and the sheet stays): the highlight goes to the picked key's row of `layer` if the key was pressed, else its
   *  first row (the first under the grid), so the ring is the cell's alone. */
  private pickCell(index: number, layer?: string): void {
    const level = this.level;
    const item = level.items[index];
    item?.run?.();
    const row = item?.slot && layer !== undefined ? this.slotRow(item.slot.key, layer) : -1;
    level.highlight = row >= 0 ? row : Math.max(level.items.findIndex((x) => !x.cell && !x.top), 0);
  }

  /** R705: open the submenu of the open level's row `id` (Settings › Your keys for an empty free key). False: no such row. */
  enterAt(id: string): boolean {
    const i = this.level.items.findIndex((x) => x.id === id && x.submenu !== undefined && !x.disabled);
    if (i >= 0) this.activate(i, true);
    return i >= 0;
  }

  /** R777: does the open level take a tap on this key for a job of its own, before the usual sheet reading (sheetPress): a grid's
   *  cells (R189), a free key's slot it lists (goKey), a key at a grid cell's place (pickKey)? Asked without acting. `layer`: the keypad's. */
  takes(key: Key, layer: string): boolean {
    const l = this.level;
    return !!l.grid || (!!key.user && (this.keyCell(key.id) >= 0 || this.slotRow(key.id, layer) >= 0)) || (l.columns !== undefined && !l.digits && l.items.some((x) => x.pick?.key === key.id));
  }

  /** R777 (routeMore.ts deadPress): is a tap on this key a dead press here, without acting: ⌫ with nothing typed (R770) in a list that
   *  takes no ⌫ of its own (Find goes back a level, the store sheet's line job) and not a key the level takes (takes)? */
  deadKey(key: Key, layer: string): boolean {
    const l = this.level;
    return this.id !== "find" && this.id !== "store" && !l.loading() && l.filter === "" && sheetKey(key, l.filterable).kind === "backspace" && !this.takes(key, layer);
  }

  /** Enter: the highlighted item. A setting changed in place (`adjust`) is picked as it stands: the sheet closes. */
  enter(): Picked {
    const typed = this.level.typed;
    if (typed && this.level.filter !== "") {
      const item = typed(this.level.filter);
      // R804: a typed name that asks first (a stored one) takes the armed path of its row: the first Enter arms, the second runs
      const at = item.confirm ? this.level.items.findIndex((x) => x.id === item.id) : -1;
      return at >= 0 ? this.activate(at, true) : { kind: "run", item };
    }
    return this.activate(this.level.highlight, true);
  }

  /** Any press but the armed item's second pick (R281): the armed item goes back to its plain state, and the refusal line of the press
   *  before goes (R998; a press that is refused sets it again after this). */
  disarm(): void {
    this.armed = null;
    this.level.said = undefined;
  }

  /** ▶: step the highlighted setting up, else open the highlighted item's submenu (only an item that has one). */
  right(): Picked {
    if (this.level.grid) {
      this.level.grid.move(0, 1);
      return STAY;
    }
    if (this.level.cells !== undefined && !this.level.window) {
      this.level.stepRow(1);
      return STAY;
    }
    if (this.level.columns !== undefined) {
      this.level.step(1);
      return STAY;
    }
    const item = this.level.current;
    if (item?.put && !item.disabled) {
      item.put.run();
      return STAY;
    }
    if (item && !item.disabled && item.adjust) {
      item.adjust(1);
      return STAY;
    }
    return item?.submenu ? this.activate(this.level.highlight) : STAY;
  }

  /** ◀ on a setting changed in place: step it down. False when the highlighted item is not one (◀ then goes back). */
  left(): boolean {
    if (this.level.grid) {
      this.level.grid.move(0, -1);
      return true;
    }
    if (this.level.cells !== undefined && !this.level.window) {
      this.level.stepRow(-1);
      return true;
    }
    if (this.level.columns !== undefined) {
      this.level.step(-1);
      return true;
    }
    const item = this.level.current;
    if (!item || item.disabled || !item.adjust) return false;
    item.adjust(-1);
    return true;
  }

  /** A tap on a row's ◀ or ▶ button (R21a): step that setting and highlight its row. */
  adjustAt(index: number, by: 1 | -1): void {
    this.disarm(); // R857: a tap on another row's ◀ ▶ is another press
    const item = this.level.items[index];
    if (!item || item.disabled || !item.adjust) return;
    this.level.highlight = index;
    item.adjust(by);
  }

  /** A tap on one of a row's value buttons (R86): the value is set and the sheet closes, as a pick of that value; a row with `keep`
   *  (Settings' choice rows, R876) sets it and the sheet stays. */
  pickOption(index: number, optionId: string): Picked {
    this.disarm(); // R857
    const item = this.level.items[index];
    const option = item?.options?.find((o) => o.id === optionId);
    if (!item || item.disabled || !option || option.disabled) return STAY;
    this.level.highlight = index;
    lastPicks.set(this.level.memo, item.id);
    if (item.keep) {
      option.run();
      return STAY;
    }
    return { kind: "run", item: { id: option.id, label: option.label, run: () => option.run() } };
  }

  /** R778: the sheet fills the whole screen, the keys under it (a touch view); per open sheet, so closing it resets it. */
  full = $state(false);
  /** R778: this level has no fixed size, so the button in its title row may fill the screen: a list that takes letters (Find,
   *  Vars, Units, a menu over 10 rows). A short list, the Mode levels, Tmpl, the Shift palettes, Chars (R931), the store sheet's
   *  letters and a text, a matrix or the credits have none. */
  get fillable(): boolean {
    const l = this.level;
    return l.grid === undefined && l.cells === undefined && l.text === undefined && l.credits === undefined && l.unc === undefined && l.filterable;
  }

  /** R704: the depth the sheet was opened at (Settings opened by the format chip or a path, not at its root): Back and Esc close the
   *  sheet from there; ‹ and ◀ still go below it, so the title's path stays true. 1: the root, as every other sheet. */
  private floor = 1;
  /** R704: the levels open now are the floor (called by what opens a sheet at a level: modeSheet.ts showSettings). */
  setFloor(): void {
    this.floor = this.levels.length;
  }
  /** R704: Back and Esc: as `back()`, but False at the floor too (the caller closes the sheet), so a level the user never opened is not walked through; the floor is the lowest depth reached (back and backTo lower it). */
  backOut(): boolean {
    if (!this.full && this.levels.length > 1 && this.levels.length <= this.floor) return false;
    return this.back();
  }

  /** ◀ and Esc: back one level; a full sheet goes back to the viewport first. False at the root: the caller closes the sheet. */
  back(): boolean {
    this.disarm(); // R857: ‹ and ◀ are other presses (ids repeat across levels: Settings' resets are all `reset`)
    if (this.full) {
      this.full = false;
      return true;
    }
    if (this.levels.length <= 1) return this.toParent !== undefined && (this.toParent(), true); // R847: Find for a slot: to the sheet it was opened from, on its row
    this.levels = this.levels.slice(0, -1);
    this.floor = Math.min(this.floor, this.levels.length); // R704: the floor is the lowest depth reached: a level opened again from below is the user's own
    return true;
  }

  /** R875: a tap on a crumb: back to the level at `depth`, as ◀ pressed (levels - depth) times; each level below comes back on the
   *  row it was opened from. False when that is the open level (or none). */
  backTo(depth: number): boolean {
    if (depth < 1 || depth >= this.levels.length) return false;
    this.disarm(); // R857, as back()
    this.full = false;
    this.levels = this.levels.slice(0, depth);
    this.floor = Math.min(this.floor, this.levels.length); // R704, as back()
    return true;
  }

  /** Pick by index in the full list: a disabled item does nothing, a submenu opens on top, a setting changed in place
   *  steps forward (unless `confirm`: Enter), a switch (`keep`) runs and stays, anything else runs and closes. */
  activate(index: number, confirm = false): Picked {
    const level = this.level;
    level.said = undefined; // R998: a tap and Enter come here without disarm
    const item = level.items[index];
    if (!item) return STAY;
    if (item.disabled) return item.reason === undefined ? { kind: "stay", dead: true } : { kind: "stay", dead: true, why: item.reason };
    level.highlight = index;
    lastPicks.set(level.memo, item.id);
    // R281: an item that asks first arms on its first pick; the second pick of it runs it
    const armed = this.armed === item.id;
    this.armed = item.confirm && !armed ? item.id : null;
    if (item.confirm && !armed) return STAY;
    if (!item.submenu && item.adjust && !confirm) {
      item.adjust(1);
      return STAY;
    }
    if (item.keep && level.window && item.keyCell) {
      this.pickCell(index); // R849: a tap on a key of Your keys' window
      return STAY;
    }
    if (item.keep) {
      item.run?.();
      // R821: a switch can add or drop rows above itself (Your keys: the Alpha rows): the highlight follows the row by id
      const at = level.items.findIndex((i) => i.id === item.id);
      if (at >= 0) level.highlight = at;
      return STAY;
    }
    if (item.submenu) {
      this.push(level, item.id, item.submenu);
      return STAY;
    }
    return { kind: "run", item };
  }

  /** R869: a level of `sub` over the open one, as from its row `id` (Help on Find's highlighted row): ‹, ◀ and Esc go back to the
   *  open level as it was, its query and highlight kept. */
  openLevel(id: string, sub: SubMenu): void {
    this.push(this.level, id, sub);
  }

  /** R357: a grid of `items` over the open level (Shift + 9's palette over a name field): its digits pick a cell of the focused row, a
   *  pick that keeps the sheet (MenuItem.keep) runs and stays; ‹, ◀ and Esc go back to the level under it as it was. */
  openGrid(id: string, title: string, items: () => readonly MenuItem[], columns: number): void {
    this.disarm();
    this.levels = [...this.levels, new Level(title, items, `${this.level.memo}/${id}`, { columns, digits: true, remember: false })];
  }

  /** A submenu on top of `level`, from the item `id`. */
  private push(level: Level, id: string, sub: SubMenu): void {
    this.disarm(); // R857: an armed id stays with its level
    const base: SheetOptions = sub.search ? { search: sub.search, remember: false } : { remember: sub.remember ?? true };
    const opts: SheetOptions = { ...base, ...(sub.text === undefined ? {} : { text: sub.text }), ...(sub.longPreview ? { longPreview: true } : {}), ...(sub.loading ? { loading: sub.loading } : {}), ...(sub.at === undefined ? {} : { at: sub.at }), ...(sub.grid ? { grid: sub.grid } : {}), ...(sub.note ? { note: sub.note } : {}), ...(sub.window ? { window: true, cells: sub.window.cells, filterable: false } : {}) };
    sub.onOpen?.(); // R849
    sub.grid?.open(); // R188: the matrix is read (again) each time its grid opens
    this.levels = [...this.levels, new Level(sub.title, () => sub.items, `${level.memo}/${id}`, opts)];
  }
}
