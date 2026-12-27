// SPDX-License-Identifier: GPL-3.0-or-later
// The app framework: apps beside Home and CAS, each with up to three views (Symb, Plot, Num).
// An app is a lazily loaded module (registry.ts); it gets an AppHost and draws its views with one root
// component. The shell owns the keyboard, the shared entry line and the view switching.
import type { Component } from "svelte";
import type { Calc, CalcSettings, UserName } from "../calc/port.ts";
import type { Chip } from "../input/chips.ts";
import type { AppRow } from "./appRow.ts";
import type { Kv } from "../state/storage.ts";
import type { GroupSep } from "../render/home.ts";
import type { MatrixGrid } from "../views/matrixGrid.svelte.ts";
import type { UnitSlot } from "../units/types.ts";

/** R502: the unit box of an app's row, for the units key (units/open.ts): the unit view opens with one box after `latex`
 *  and ends in `set` (Enter) or `refuse` (Enter on a unit a row cannot hold), after it has closed. */
export interface UnitRowBox {
  /** The row's value: the entry line, or the row's shown value on an empty line. */
  readonly latex: string;
  /** The unit the row holds, shown in the box. */
  readonly slot?: UnitSlot;
  /** The box's unit and its text (units/build.ts slotText), or null: an empty box, the row's unit goes. */
  set(unit: { readonly slot: UnitSlot; readonly text: string } | null): void;
  /** Say why the unit is not taken; nothing is stored. */
  refuse(message: string): void;
}

export type AppId = "function" | "solve";
export type ViewId = "symb" | "plot" | "num";
export const VIEW_IDS: readonly ViewId[] = ["symb", "plot", "num"];
export type NavDir = "up" | "down" | "left" | "right";

/** What the framework gives an app. */
export interface AppHost {
  readonly calc: Calc;
  /** The calculator settings (digits, angle, format); reactive. `decimalMark` (R108): "comma" = an app draws and copies its numbers with the decimal comma (R57); `groupSep` (R125): its readouts' digit groups. */
  readonly settings: CalcSettings & { readonly decimalMark?: "point" | "comma"; readonly groupSep?: GroupSep };
  readonly kv: Kv;
  /** The user's variables and functions (the stored ones included); reactive. Apps pick the functions out for the parser (R56b). */
  readonly userNames: readonly UserName[];
  /** Put LaTeX on the shared entry line (e.g. the selected slot, to edit it). Marks the line as unedited. */
  setEntry(latex: string): void;
  /** R1071: the app's entry line when it was typed into and not entered; else undefined. */
  typed?(): string | undefined;
  /** Put text on the clipboard and say so (Copy, docs/04 section 2.6). `notice` replaces the default "Copied". */
  copy(text: string, notice?: string): void;
  /** Show a short notice in the stage, as Copy's (R99: a value the Num entry refuses says why). */
  notice(text: string): void;
  /** R262: Menu › To Home: leave the app and put the answer on Home's line as a chip (`shown` its LaTeX, `chip` its value
   *  and facts), as a tapped history result goes on the line. */
  toHome(shown: string, chip: Chip): void;
  /** R278f1: ☰ → Paste on the entry line, the path of Home's ☰ → Paste (the keys pressed meanwhile wait for the clipboard). */
  paste(): void;
  /** R785: ☰ › Mode in an app: the Mode sheet, as the bar's format and digits chip opens it in Home and CAS. */
  mode(): void;
  /** R361: counts an event that is no press (`event:<name>` in the press counts' keys, state/taps.svelte.ts event). */
  count?(event: string): void;
  /** R367: Home's last result as the Ans chip, for an app's Num line (undefined: no result yet). */
  ans?(): Chip | undefined;
  /** R368: the app's row in Home's history (apps/appRow.ts), one per visit: a second one in the same visit takes the first's
   *  place. Counted as `event:<kind>-row`. R521f1: `place` (rowPlace's) is where a new row goes; without it, the place now. */
  appRow?(row: AppRow, place?: number): void;
  /** R521f1: the next place in Home's history, taken when an answer comes, for a row that is ready only later: a line
   *  entered at Home in between stays below the answer. */
  rowPlace?(): number | undefined;
  /** R370: a Function slot as an engine function Home and CAS call by name: `name(x):=giac`, through the definitions log, its
   *  pair `name`↔`name` registered; "" purges it and drops the pair (apps/slotDefs.ts setSlot). Vars' names are read again.
   *  R1088: the words when the engine refuses the definition (G912), "" when it accepts, else (nothing decided) undefined. */
  slot?(name: string, giac: string): Promise<string | undefined>;
  /** R1088f1: settles once the user's names are read after a start (a call compiled before it reads as a product). */
  namesRead?(): Promise<void> | undefined;
}

/** A place's glyph on the status line's tile (R82f2) and in the apps list (R84): maths-font text, or a drawn icon (Home's house, Units' ruler). */
export type Glyph = { readonly text: string } | { readonly icon: "home" | "units" };

/** One value of a setting drawn as a button in its row (R86: Mode's Angle, Format and Entry). */
export interface ValueOption {
  readonly id: string;
  /** Already translated. */
  readonly label: string;
  /** Its spoken name when the label is a short form (RAD, STD: R102); already translated. The button's aria-label. */
  readonly spoken?: string;
  /** This is the current value (the button is marked). */
  readonly selected: boolean;
  /** This value cannot be set now (R125: the comma separator under the decimal comma); the row's hint says why. */
  readonly disabled?: boolean;
  /** Set this value. A tap on the button runs it and closes the sheet, like a pick. */
  run(): void;
}

export interface MenuItem {
  readonly id: string;
  /** What a tap on this row is called in the press counts: `screen:<count>` (R127, state/pressCount.ts); without it
   *  "row". */
  readonly count?: string;
  /** Already translated. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Why it is disabled, shown on a second line, once for neighbouring rows with the same reason (already translated;
   *  docs/05 3.1). */
  readonly reason?: string;
  /** A setting's current value, drawn at the right of the row (already translated). Read on every draw. */
  readonly value?: string;
  /** R818: a short muted word for what a stored name holds (list, matrix, complex, function, unit; already translated): beside the
   *  value of a list row, after the details line under a grid cell. Never drawn where it only repeats the value. */
  readonly tag?: string;
  /** In a list of values: this one is the current one (a mark, and the highlight starts on it). Read on every draw. */
  readonly selected?: boolean;
  /** R877: what `selected` means in the row. Without it: this is the current one of a list (a ✓, role menuitemradio). "switch": the row is an
   *  on/off setting, drawn as a switch in both states; "box": one of several that may be on (the Fmt cycle's notations), an empty or ticked
   *  box. Both are role menuitemcheckbox with aria-checked. */
  readonly kind?: "switch" | "box";
  /** A setting changed in place: ◀ ▶ step it (-1, +1), and a digit key or a tap steps it forward (docs/05 3.4). Enter
   *  does not step it: it picks the item, which closes the sheet (or opens its submenu). */
  adjust?(by: 1 | -1): void;
  /** A setting with few values, drawn as one button each in a 52 px row (R86: only where it saves a press). Read on every
   *  draw. A tap on a button sets that value and closes the sheet; the row keeps `adjust` for ◀ ▶ (the mark moves, the
   *  sheet stays) and for its digit and a tap on its name. It has no `value`: the buttons show it. */
  readonly options?: readonly ValueOption[];
  /** R876: the buttons are drawn tighter (Uncertainty's three words beside its label at 360 px); every other row keeps the normal ones. */
  readonly denseOptions?: boolean;
  /** R813: a swipe left on the row (armed past 30 % of its width, the row stops softly at a third, views/rowSwipe.ts) runs this on the lift; the row then slides out behind the
   *  red strip. Memory's name rows delete the name (with R314's Undo row). A right swipe and a short one do nothing. */
  swipe?(): void;
  /** R815: a hold on the row and the Copy key (Shift + Select) on the highlighted row run this: what they copy is the row's value (a
   *  stored name's full value, a constant's value); the sheet stays open and nothing goes on the line. A row without one: a hold does
   *  nothing and the Copy key is a dead press. */
  copy?(): void;
  /** R816 (Memory): the Paste key on the highlighted row replaces its value. `again`: the row was armed by the press before (it asks
   *  once, then stores); `read` gives the clipboard as one number (a refusal said, null). False: nothing was done and nothing said (a job
   *  runs), the dead press. A row without one: Paste is a dead press. */
  paste?(again: boolean, read: () => Promise<{ latex: string; text: string } | null>): Promise<boolean | void> | boolean | void;
  /** Picking the item runs it and the sheet stays open (a switch in a list of switches). */
  readonly keep?: boolean;
  /** R909: a row with no value or buttons whose label may take two lines (an info line, Data's store state) instead of being cut. */
  readonly wrapLabel?: boolean;
  /** R877: a line of text to read, no value, drawn whole in `--muted` (Data's store state); an info row (sheetFit.ts isInfo) that has a
   *  value keeps its label in `--text` and only the value muted. Other kept text rows (help lines, hints) are not this. */
  readonly line?: true;
  /** A row that acts on the selected slot or the entry line alone (R261: Symb's Clear; R278f1: Paste): a view whose rows are all such rows still gets the
   *  row pointing to the view with the analysis rows (R83, shell.svelte.ts). */
  readonly slotRow?: boolean;
  /** Picking the item runs it, or opens this follow-up list in place of the menu (e.g. Intersection: with which?). */
  run?(): void;
  readonly submenu?: SubMenu;
  /** R878: picking the item opens another page or sheet by `run` (Mode, Find, a view's Menu): it draws › as a `submenu` does, and its label has no "…".
   *  A row that acts at once has neither. */
  readonly opens?: true;
  /** In the apps list: the place's glyph tile, drawn between the row's number and its name (R84). */
  readonly glyph?: Glyph;
  /** In a grid sheet (the Tmpl palette): the cell drawn as math; `label` is then its spoken name. In a list (R197, the
   *  help sheet's example): the row's label drawn as math. */
  readonly latex?: string;
  /** In a grid sheet: the key that picks this cell (its id) and its legend, shown on the cell (Shift + 6, R18). */
  readonly pick?: { readonly key: string; readonly legend: string };
  /** Colour swatches drawn in the row, before its value (Appearance, R50e: a family's five colours); CSS colours. */
  readonly dots?: readonly string[];
  /** A short mark drawn in the row (Find, R4a: a unit without an exact factor; already translated). */
  readonly note?: string;
  /** A second line under the label, drawn like `reason` but on an enabled row too (R49: the Fmt cycle's hint under its
   *  first tick; already translated). */
  readonly hint?: string;
  /** In Settings › Your keys (R4b): the free key and layer this row sets; pressing that key goes to the row. */
  readonly slot?: { readonly key: string; readonly layer: string };
  /** Find (R4a): the highlighted item's details, drawn under the list (already translated). */
  readonly preview?: string;
  /** Find in a unit slot (R24d): a second job of the row beside picking it ("Put on the unit pad"), a button under the list
   *  while the row is highlighted, and ▶ on the row. */
  readonly put?: { readonly label: string; run(): void };
  /** A letter cell drawn in the grid above the level's list (the store sheet, R281; SheetOptions.cells): `label` is its
   *  letter, `value` the line under it. */
  readonly cell?: true;
  /** R849 (Settings › Your keys' window, views/yourKeys.ts): the cell is a free key drawn as on the keypad: its face is `label` ("+" while
   *  empty), `shift` and `alpha` its legends, `set` a key that holds something, `picked` the ring (the key whose slots show below); `spoken` is its screen-reader
   *  name ("U3, nCr, Shift nPr"). Read on every draw. */
  readonly keyCell?: { readonly set: boolean; readonly picked: boolean; readonly shift: string; readonly alpha?: string; readonly spoken: string };
  /** R1042: a row drawn above the grid of cells (Your keys' Keys | Unit pad switch). */
  readonly top?: true;
  /** R849: a cell that takes the grid's whole width (the bar's slot 2, over U1–U6). */
  readonly wide?: true;
  /** R281: picking the item arms it first and a second pick runs it; any other press disarms (Sheet.armed). `cell`
   *  stands in the cell's value line while armed (`5 · again?`), `note` under the list, `label` (R857) for a row's label
   *  while armed (already translated). */
  readonly confirm?: { readonly cell: string; readonly note: string; readonly label?: string };
}

export interface SubMenu {
  /** Already translated. */
  readonly title: string;
  readonly items: readonly MenuItem[];
  /** False: the level always opens on its first row (Settings, decisions.md "Sheets"); default true, on the last pick. */
  readonly remember?: boolean;
  /** The row the level opens on, before a ticked one (R156: Appearance opens on Theme while Key shadows is on). */
  readonly at?: string;
  /** Find's categories (R4a): letters typed in this level search with this (views/sheet.svelte.ts Level.search). */
  readonly search?: (query: string) => readonly MenuItem[];
  /** A text to read instead of rows (R87: a licence): it scrolls, ▲ ▼ page through it, ◀ and Esc go back. `items` is empty. A function is read on every draw, so a text that waits for its data (R174) is drawn when it arrives. */
  readonly text?: string | (() => string);
  /** The line under the rows, read on every draw (R128: the sync folder's line on its files; Level.note, R281). */
  readonly note?: () => string | undefined;
  /** The highlighted row's `preview` may take several lines (R87: a part's copyright and source), not one. */
  readonly longPreview?: boolean;
  /** While the rows are still loading (R87's About data), the load: keys pressed meanwhile wait for it (R8). */
  readonly loading?: () => Promise<void> | null;
  /** R188: the level is a stored matrix's grid (views/matrixGrid.svelte.ts) instead of rows: it reads the matrix when it
   *  opens, ▲ ▼ ◀ ▶ move its highlight, and keys wait while it reads. `items` is empty. */
  readonly grid?: MatrixGrid;
  /** R849: the level is a window (Settings › Your keys): its `cell` items are keys drawn in a grid of this many columns, a digit picks the
   *  n-th key (the cells carrying `keyCell`), a pick keeps the sheet and refills the rows under the grid, ▲ ▼ walk the rows (not the cells)
   *  and ◀ goes back. The letters do not filter it. */
  readonly window?: { readonly cells: number };
  /** R849: run each time the level opens (Your keys: the first key is picked again). */
  readonly onOpen?: () => void;
}

export interface AppInstance {
  readonly id: AppId;
  /** The views this app has; the keys of the others do nothing. */
  readonly views: readonly ViewId[];
  /** True while one of the app's engine jobs runs (the Cancel key then stops it). */
  readonly busy: boolean;
  /** LaTeX shown before the entry line in this view (e.g. `F_1(x)=`); undefined hides the entry line. */
  entryLabel(view: ViewId): string | undefined;
  /** The view became visible (e.g. load the selected slot into the entry line). */
  show?(view: ViewId): void;
  /** Enter on the entry line, with its content. */
  enter(view: ViewId, latex: string): void;
  /** Arrow keys. `edited`: the entry line differs from the last setEntry. Return true when handled. */
  nav?(view: ViewId, dir: NavDir, edited: boolean): boolean;
  /** R1071: the view or the app is about to be left, its line still on screen: what was typed there and not entered may
   *  go in (AppHost.typed). */
  leave?(view: ViewId): void;
  /** R261: Undo on a line the app left as it put it: bring back what the view's Menu › Clear took. False: nothing to
   *  bring back (the line's own undo runs). */
  undo?(view: ViewId): boolean;
  /** The view's menu (Menu key), shown on the sheet (docs/05 3.1). */
  menu?(view: ViewId): MenuItem[];
  /** R502: the units key in the view, with the entry line's LaTeX: the selected row's unit box. Without it, or undefined: a dead press. */
  unitRow?(view: ViewId, line: string): UnitRowBox | undefined;
  /** Cancel key while busy: stop the app's own job (default: the math engine's). */
  cancel?(): Promise<void>;
  /** Read the stored state (IndexedDB key `app.<id>`). */
  restore(): Promise<void>;
  /** Write the state now (the page is being hidden). */
  flush?(): void;
}

export interface AppModule<A extends AppInstance> {
  create(host: AppHost): A;
  Root: Component<{ app: A; view: ViewId }>;
}

/** A created app with its root component, as the shell holds it. */
export interface LoadedApp {
  readonly instance: AppInstance;
  readonly Root: Component<{ app: AppInstance; view: ViewId }>;
}

/** Create an app from its module. The one place the root component's props are widened to AppInstance. */
export function instantiate<A extends AppInstance>(m: AppModule<A>, host: AppHost): LoadedApp {
  const instance = m.create(host);
  return { instance, Root: m.Root as unknown as Component<{ app: AppInstance; view: ViewId }> };
}
