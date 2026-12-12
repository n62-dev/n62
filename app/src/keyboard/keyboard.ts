// SPDX-License-Identifier: GPL-3.0-or-later
// Keyboard model: types, validation and lookup for spec/keyboard.yaml (turned into JSON at build time).
import raw from "../../../spec/keyboard.yaml";
import type { Chip } from "../input/chips.ts";
import { isObject } from "../state/guards.ts";

export type Special =
  | "shift" | "alpha" | "enter" | "clear" | "esc" | "settings" | "mode" | "fmt" | "tmpl"
  /** The status line's controls (R15c1; no key since R15c2), and what a user key may hold: the Apps sheet, the views
   *  of the current app, the view's or the picked row's menu. */
  | "apps" | "symb" | "plot" | "num" | "menu"
  /** Places (R15b): Home, CAS (from an app too), and the status line's switch: Home ↔ CAS, or back from an app. */
  | "home" | "cas" | "switch"
  /** R782: the bar's second place (views/StatusLine.svelte only; no key holds it): its place, or its sheet on a second tap. */
  | "slot"
  /** The Shift palettes (R18): Shift + 6 relations and logic, Shift + 9 symbols and Greek; Shift + Vars Chars (R725). */
  | "relations" | "symbols" | "chars"
  /** Math (R4a): Find, everything (docs/04 3.5–3.7). */
  | "find"
  /** Vars (R4b): Find on the user's variables and functions; Shift + Math, Memory: the same list with delete and clear all. */
  | "vars" | "memory"
  /** The units key (R24c): the unit view on the line or the picked row (docs/04 4.3). */
  | "units"
  /** Select and Deselect (R279): grow the entry line's selection by the box model, or walk it back (entry/grow.ts). */
  | "selectGrow" | "selectShrink"
  /** Shift + − (R193): the Base menu for the last result (HEX, BIN, OCT, DEC); dead with text on the line. */
  | "base"
  /** Help (R197; row 0, col 4 since R723): the syntax and example of the function at the cursor, else Find (views/helpSheet.ts). */
  | "help"
  /** Shift + 4 (R187): the matrix sheet, the matrix functions as rows 1 to 8 (views/matrixSheet.ts). */
  | "matrix"
  /** Shift + 7 (R330): the list sheet, the list functions as rows 1 to 7, then the stored lists (views/listSheet.ts). */
  | "lists"
  /** Shift + 1 (R327): the uncertainty sheet of the picked or last result with σ, or the unit view's (views/uncSheet.ts). */
  | "uncertainty"
  /** Shift + Deselect (R723; Shift + Vars from R329): Paste's own path, the clipboard as one number onto the entry line; it opens no sheet. */
  | "paste"
  /** Shift + Enter, ≈ (R576): the line's decimal. Home and CAS: a line with text is wrapped whole in approx(…) and entered; an empty line in a
   *  view with a result is approx(Ans), entered; a selection, an empty line with no result and an app's line get approx(□) / approx(selection)
   *  at the cursor, not entered. */
  | "approxLine"
  /** Shift + Select (R723): what a hold on the picked row's result copies, else the last finished row's; it opens no sheet. */
  | "copy"
  /** Shift + Fmt (R871): Settings › Numbers › Fmt key cycle, its ticks and Say the format; a dead press in an app. */
  | "fmtSettings"
  /** A key whose function we don't have yet (it keeps its alpha letter): does nothing. */
  | "none";
/** The specials that open a sheet (a list or a grid) instead of acting (R143: their legend carries the mark ▾; opens.ts). The
 *  first three come with the Mode sheet's code (route.ts SHEET_KEYS). */
export const OPENS_SHEET: readonly Special[] = ["settings", "mode", "fmtSettings", "apps", "menu", "tmpl", "relations", "symbols", "chars", "find", "vars", "memory", "base", "help", "matrix", "lists", "uncertainty"];
export const SPECIALS: readonly Special[] = [
  "shift", "alpha", "enter", "clear", "esc", "symb", "plot", "num", "fmt", "home", "cas", "switch", "slot", "units", "selectGrow", "selectShrink", "paste", "copy", "approxLine", "none", ...OPENS_SHEET,
];

/** The first of the maths rows (3–9): a pick sheet is drawn over them, never over the top cluster (rows 0–2), whose
 *  keys move, go back and close (decisions.md "R21"). */
export const MATHS_ROW = 3;

export type Action = ActionBody & {
  /** Replacement in one-line entry mode (settings): used instead of this action when entry is linear. */
  readonly line?: ActionBody;
};

export type ActionBody =
  /** Type characters as a physical keyboard would (smart fences, auto-subscript rules apply). `word` (R358, also on a cmd):
   *  the Alpha lock's run it was pressed in (Session.wordRun): its letters make one name, ⌫ takes the last (entry/alphaWord.ts). */
  | { kind: "type"; text: string; word?: number }
  /** Insert a LaTeX template; #? marks a placeholder, #@ the selection or what is before the cursor. */
  | { kind: "insert"; latex: string; sample?: readonly [string, string]; chip?: ConstChip; units?: true; call?: TypedCall; infix?: true; opens?: true; typed?: true }
  /** A MathLive editing command. */
  | { kind: "cmd"; name: string; word?: number }
  /** Handled by the app (shift, alpha, enter, clear, esc, Home/CAS, settings, mode, apps and their views, menu). */
  | { kind: "special"; name: Special };

/** R198: a function's insert for a name typed on a hardware keyboard before `(` (entry/hwkeys.ts): its letters on the
 *  line give way to it (entry/field.ts); `paren`, the bracket pair's action, for a line that no longer ends in them. */
export interface TypedCall {
  readonly name: string;
  readonly paren: ActionBody;
  /** R312: the atoms' LaTeX the call replaces when they are not the name's letters (`2exp(`: `\emark`, x, p). */
  readonly typed?: readonly string[];
}

/** A constant put on a free key (R4b): the chip table entry its `\const{ID}{symbol}` needs, set when the key inserts it. */
export interface ConstChip {
  readonly key: string;
  readonly chip: Chip;
}

export type Layer = "primary" | "shift" | "alpha";
export type KeyClass = "num" | "op" | "fn" | "ctl" | "enter" | "nav";
export type Source = "assumed" | "device" | "virtual-calc" | "derived";

export interface Key {
  readonly id: string;
  readonly row: number;
  /** Cell index within its row (the row has `cellsIn(row)` cells). */
  readonly col: number;
  /** Width in cells of its row (default 1). */
  readonly span: number;
  readonly cls: KeyClass;
  /** Legends per layer; a string starting with "$" is an i18n key. */
  readonly label: Readonly<Partial<Record<Layer, string>>>;
  readonly actions: Readonly<Partial<Record<Layer, Action>>>;
  /** Absent in the built app (src/keyboard/shipped.ts). */
  readonly source?: Source;
  /** A free key (U1–U6, R15b, R15c): its layers are defaults the user can replace (userKeys.svelte.ts). */
  readonly user?: true;
  /** Set only on a key drawn as a unit pad cell (R24b, units/pad.ts): its kind, "empty" for an unset user cell. */
  readonly pad?: "prefix" | "unit" | "op" | "keep" | "user" | "empty";
}

/** A template action (and its one-line form, if any). */
export type InsertAction = Extract<ActionBody, { kind: "insert" }> & { readonly line?: ActionBody };

/** One cell of a palette (the Tmpl key, `templates:`; Shift + 6, `relations:`; Shift + 9, `symbols:`; Shift + Vars, `chars:`). */
export interface PaletteItem {
  readonly id: string;
  readonly row: number;
  readonly col: number;
  /** The template of a key (`key`, `layer`: the same action, one-line form included) or its own insert action. */
  readonly key?: string;
  readonly layer?: Layer;
  readonly action: InsertAction;
  /** Our reading of the reference, to confirm on the device (false in the built app). */
  readonly check: boolean;
  /** The key at the cell's place, shown on the cell, that picks it (Shift + 6, R18). */
  readonly pick?: string;
  /** The parser refuses this cell's insert with a message (a meaning not settled yet). */
  readonly refused: boolean;
}

export interface Palette {
  readonly columns: number;
  /** In reading order (row by row). */
  readonly items: readonly PaletteItem[];
}

/** The palettes by the yaml section that holds them; the template `keyId` of an own cell is `<prefix>:<id>`. */
const PALETTES = { palette: "templates", relations: "relations", symbols: "symbols", chars: "chars" } as const;
const PREFIX: Readonly<Record<keyof typeof PALETTES, string>> = { palette: "tmpl", relations: "rel", symbols: "sym", chars: "chr" };

export interface Keyboard {
  /** Cells in a row unless `rowColumns` says otherwise. */
  readonly columns: number;
  readonly rowColumns: ReadonlyMap<number, number>;
  /** Grid units across: a multiple of every row's cell count, so all rows share one CSS grid. */
  readonly units: number;
  readonly rows: number;
  readonly keys: readonly Key[];
  readonly byId: ReadonlyMap<string, Key>;
  /** The Tmpl palette; empty when the spec has none. */
  readonly palette: Palette;
  /** Shift + 6, relations and logic (R18); empty when the spec has none, and in the built app's copy (the app reads the
   *  Shift palettes from their own lazy chunk, keyboard/shiftPalettes.ts). */
  readonly relations: Palette;
  /** Shift + 9, symbols and Greek (R18); as `relations`. */
  readonly symbols: Palette;
  /** Shift + Vars, Chars (R725); as `relations`. */
  readonly chars: Palette;
  /** R781f1: each key of a run (`runs:`, keys read in order) to its run, left to right; Hand = Left keeps that order (handPlace). */
  readonly runs: ReadonlyMap<string, readonly Key[]>;
}

export class KeyboardSpecError extends Error {}

/** R864: the checks that only a wrong spec fails (a key's place, its pairs of label and action, a palette cell's): run by the tests and the
 *  dev server, which load the whole spec/keyboard.yaml; the built app's copy (shipped.ts) is that same file, so it leaves them out (the
 *  start chunk's bytes). What reads a value (str, int) and parseAction (a user's stored key, userKeys.svelte.ts) always check. */
const SPEC = !import.meta.env.PROD;

const LAYERS: readonly Layer[] = ["primary", "shift", "alpha"];

type Obj = Record<string, unknown>;

function str(o: Obj, k: string, where: string): string {
  const v = o[k];
  if (typeof v !== "string") throw new KeyboardSpecError(`${where}: '${k}' must be a string`);
  return v;
}
function int(o: Obj, k: string, where: string): number {
  const v = o[k];
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new KeyboardSpecError(`${where}: '${k}' must be a non-negative integer`);
  return v;
}

/** An action in the yaml form of spec/keyboard.yaml (`{ insert: … }`, `{ special: … }`, …); throws KeyboardSpecError. */
export function parseAction(v: unknown, where: string): Action {
  const { line, ...rest } = isObject(v) ? v : ({} as Obj);
  const body = parseBody(isObject(v) ? rest : v, where);
  if (line === undefined) return body;
  const lineBody = parseBody(line, `${where} line`);
  return { ...body, line: lineBody };
}

function parseBody(v: unknown, where: string): ActionBody {
  if (!isObject(v)) throw new KeyboardSpecError(`${where}: not a mapping`);
  const names = Object.keys(v).filter((k) => k !== "sample" && k !== "chip" && k !== "units" && k !== "infix" && k !== "opens");
  if (names.length !== 1) throw new KeyboardSpecError(`${where}: an action has exactly one of type/insert/cmd/special`);
  const name = names[0] as string;
  switch (name) {
    case "type":
      return { kind: "type", text: str(v, "type", where) };
    case "cmd":
      return { kind: "cmd", name: str(v, "cmd", where) };
    case "special": {
      const s = str(v, "special", where);
      if (!(SPECIALS as readonly string[]).includes(s)) throw new KeyboardSpecError(`${where}: unknown special '${s}'`);
      return { kind: "special", name: s as Special };
    }
    case "insert": {
      const latex = str(v, "insert", where);
      const sample = v["sample"];
      const c = v["chip"];
      if (c !== undefined) {
        if (!isObject(c) || typeof c["key"] !== "string" || typeof c["value"] !== "string" || typeof c["exact"] !== "boolean" || (c["unc"] !== undefined && typeof c["unc"] !== "string"))
          throw new KeyboardSpecError(`${where}: bad chip`);
        const { key, ...chip } = c as unknown as { key: string } & Chip;
        return { kind: "insert", latex, chip: { key, chip } };
      }
      // R71: `units: true` = the unit view's line alone reads it (±): its sample is read in units mode, and an app dims the key
      const units = {
        ...(v["units"] === true ? { units: true as const } : {}),
        // R585: `infix: true` = after a value the key takes it in as its call's first argument (∥: 5 ∥ 20 is par(5, 20))
        ...(v["infix"] === true ? { infix: true as const } : {}),
        // R912: `opens: true` = the app opens a sheet after the insert (Store ▶'s "Store in", R281): its legend carries ▾ (opens.ts)
        ...(v["opens"] === true ? { opens: true as const } : {}),
      };
      if (sample === undefined) return { kind: "insert", latex, ...units };
      if (!Array.isArray(sample) || sample.length !== 2 || sample.some((s) => typeof s !== "string"))
        throw new KeyboardSpecError(`${where}: bad sample`);
      return { kind: "insert", latex, sample: [sample[0] as string, sample[1] as string], ...units };
    }
    default:
      throw new KeyboardSpecError(`${where}: unknown action '${name}'`);
  }
}

/** Validate the parsed YAML and build the lookup tables. Throws KeyboardSpecError with the position of the problem. */
export function loadKeyboard(input: unknown): Keyboard {
  if (SPEC && (!isObject(input) || input["schema"] !== 1)) throw new KeyboardSpecError("keyboard.yaml: schema must be 1");
  const doc = input as Obj;
  // the built app's copy has no `source` and no `sample` (src/keyboard/shipped.ts); tests load the whole file
  const shipped = doc["shipped"] === true;
  const columns = int(doc, "columns", "keyboard.yaml");
  const rowColumns = new Map<number, number>();
  const rc = doc["row_columns"];
  if (rc !== undefined) {
    if (SPEC && !isObject(rc)) throw new KeyboardSpecError("keyboard.yaml: 'row_columns' must be a mapping");
    for (const [r, n] of Object.entries(rc as Obj)) {
      if (SPEC && (!/^\d+$/.test(r) || typeof n !== "number" || !Number.isInteger(n) || n < 1))
        throw new KeyboardSpecError(`keyboard.yaml: row_columns ${r} must be a positive integer`);
      rowColumns.set(Number(r), n as number);
    }
  }
  const cellsOf = (row: number): number => rowColumns.get(row) ?? columns;
  const list = doc["keys"];
  if (SPEC && !Array.isArray(list)) throw new KeyboardSpecError("keyboard.yaml: 'keys' must be a list");
  const keys: Key[] = [];
  const byId = new Map<string, Key>();
  const cells = new Set<string>();
  for (const item of list as Obj[]) {
    if (SPEC && !isObject(item)) throw new KeyboardSpecError("keyboard.yaml: a key must be a mapping");
    const id = str(item, "id", "key");
    const where = `key '${id}'`;
    if (SPEC && byId.has(id)) throw new KeyboardSpecError(`${where}: duplicate id`);
    const row = int(item, "row", where);
    const col = int(item, "col", where);
    const span = item["span"] === undefined ? 1 : int(item, "span", where);
    if (SPEC) {
      if (span < 1) throw new KeyboardSpecError(`${where}: span must be at least 1`);
      if (col + span > cellsOf(row)) throw new KeyboardSpecError(`${where}: col ${col} is outside ${cellsOf(row)} columns`);
      for (let c = col; c < col + span; c++) {
        if (cells.has(`${row},${c}`)) throw new KeyboardSpecError(`${where}: position ${row},${c} is taken`);
        cells.add(`${row},${c}`);
      }
    }
    const cls = str(item, "cls", where) as KeyClass;
    const source = shipped ? undefined : (str(item, "source", where) as Source);
    const labelRaw = item["label"] as Obj;
    if (SPEC && !isObject(labelRaw)) throw new KeyboardSpecError(`${where}: label not a mapping`);
    const label: Partial<Record<Layer, string>> = {};
    const actions: Partial<Record<Layer, Action>> = {};
    for (const layer of LAYERS) {
      const a = item[layer];
      const typed = a === undefined ? undefined : (actions[layer] = parseAction(a, `${where} ${layer}`));
      // (shipped.ts left out a label that is the character its layer types)
      const l = labelRaw[layer] ?? (shipped && typed?.kind === "type" ? typed.text : undefined);
      if (l !== undefined) label[layer] = String(l);
    }
    if (SPEC && (!label.primary || !actions.primary)) throw new KeyboardSpecError(`${where}: needs a primary label and action`);
    if (SPEC) for (const layer of ["shift", "alpha"] as const) {
      const a = actions[layer];
      // a layer made dead on purpose (`special: none`) has no legend; alpha then does not fall back to the primary
      if (a?.kind === "special" && a.name === "none" && label[layer] === undefined) continue;
      if ((label[layer] !== undefined) !== (a !== undefined))
        throw new KeyboardSpecError(`${where}: ${layer} needs both a label and an action`);
    }
    const user = item["user"] === true;
    if (SPEC && user && row >= MATHS_ROW) throw new KeyboardSpecError(`${where}: a user key sits in the top cluster`);
    const key: Key = { id, row, col, span, cls, label, actions, ...(source ? { source } : {}), ...(user ? { user: true as const } : {}) };
    keys.push(key);
    byId.set(id, key);
  }
  const rows = keys.reduce((m, k) => Math.max(m, k.row + 1), 0);
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const units = [columns, ...rowColumns.values()].reduce((a, b) => (a * b) / gcd(a, b), 1);
  const pal = (k: keyof typeof PALETTES): Palette => loadPalette(doc[PALETTES[k]], PALETTES[k], byId, shipped);
  return { columns, rowColumns, units, rows, keys, byId, palette: pal("palette"), relations: pal("relations"), symbols: pal("symbols"), chars: pal("chars"), runs: loadRuns(doc["runs"], byId) };
}

/** R781f1: `runs:`, lists of key ids side by side in one row, each key in at most one run; by key id. */
function loadRuns(input: unknown, byId: ReadonlyMap<string, Key>): ReadonlyMap<string, readonly Key[]> {
  const out = new Map<string, readonly Key[]>();
  if (SPEC && input !== undefined && !Array.isArray(input)) throw new KeyboardSpecError("keyboard.yaml: 'runs' must be a list");
  for (const ids of (input ?? []) as string[][]) {
    const run = ids.map((id) => byId.get(id)) as Key[];
    if (SPEC) checkRun(ids, run, out);
    for (const k of run) out.set(k.id, run);
  }
  return out;
}

/** A run's checks (tests and dev; the built app's copy is the checked spec). */
function checkRun(ids: unknown, run: readonly (Key | undefined)[], seen: ReadonlyMap<string, unknown>): void {
  const where = `run ${JSON.stringify(ids)}`;
  if (!Array.isArray(ids) || run.length < 2) throw new KeyboardSpecError(`${where}: a run is a list of two keys or more`);
  for (const [i, k] of run.entries()) {
    const prev = run[i - 1];
    if (!k) throw new KeyboardSpecError(`${where}: no key '${String(ids[i])}'`);
    if (prev && (k.row !== prev.row || k.col !== prev.col + prev.span)) throw new KeyboardSpecError(`${where}: '${k.id}' is not right of '${prev.id}' in its row`);
    if (seen.has(k.id) || run.indexOf(k) !== i) throw new KeyboardSpecError(`${where}: '${k.id}' is in two runs`);
  }
}

/** A palette section (`templates:`, `relations:`, `symbols:`): a grid of cells, each the template of a key or its own
 *  insert action with a sample. */
export function loadPalette(v: unknown, section: string, byId: ReadonlyMap<string, Key>, shipped: boolean): Palette {
  if (v === undefined) return { columns: 1, items: [] };
  if (SPEC && !isObject(v)) throw new KeyboardSpecError(`${section}: must be a mapping`);
  const columns = int(v as Obj, "columns", section);
  const list = (v as Obj)["items"];
  if (SPEC && !Array.isArray(list)) throw new KeyboardSpecError(`${section}: 'items' must be a list`);
  const picks = new Set<string>();
  const items: PaletteItem[] = [];
  const ids = new Set<string>();
  const cells = new Set<string>();
  for (const it of list as Obj[]) {
    if (SPEC && !isObject(it)) throw new KeyboardSpecError(`${section}: an item must be a mapping`);
    const id = str(it, "id", section);
    const where = `${section} '${id}'`;
    const row = int(it, "row", where);
    const col = int(it, "col", where);
    if (SPEC) {
      if (ids.has(id)) throw new KeyboardSpecError(`${where}: duplicate id`);
      ids.add(id);
      if (col >= columns) throw new KeyboardSpecError(`${where}: col ${col} is outside ${columns} columns`);
      if (cells.has(`${row},${col}`)) throw new KeyboardSpecError(`${where}: position ${row},${col} is taken`);
      cells.add(`${row},${col}`);
    }
    const check = it["check"] === true;
    const refused = it["refused"] === true;
    let pick: string | undefined;
    if (it["pick"] !== undefined) {
      pick = str(it, "pick", where);
      if (SPEC && !byId.has(pick)) throw new KeyboardSpecError(`${where}: pick '${pick}' is not a key`);
      if (SPEC && picks.has(pick)) throw new KeyboardSpecError(`${where}: pick '${pick}' picks two cells`);
      picks.add(pick);
    }
    const extra = { check, refused, ...(pick ? { pick } : {}) };
    if (it["key"] !== undefined) {
      if (SPEC && it["insert"] !== undefined) throw new KeyboardSpecError(`${where}: either 'key' or 'insert', not both`);
      const keyId = str(it, "key", where);
      const layer = str(it, "layer", where) as Layer;
      if (SPEC && !LAYERS.includes(layer)) throw new KeyboardSpecError(`${where}: unknown layer '${layer}'`);
      const action = byId.get(keyId)?.actions[layer];
      if (SPEC && action?.kind !== "insert") throw new KeyboardSpecError(`${where}: key '${keyId}' has no template in its ${layer} layer`);
      items.push({ id, row, col, key: keyId, layer, action: action as InsertAction, ...extra });
    } else {
      const action = parseAction({ insert: it["insert"], sample: it["sample"] }, where);
      if (SPEC && (action.kind !== "insert" || (!action.sample && !shipped))) throw new KeyboardSpecError(`${where}: needs 'insert' and 'sample'`);
      items.push({ id, row, col, action: action as InsertAction, ...extra });
    }
  }
  items.sort((a, b) => a.row - b.row || a.col - b.col);
  return { columns, items };
}

/** Number of cells in a row. */
export function cellsIn(kb: Keyboard, row: number): number {
  return kb.rowColumns.get(row) ?? kb.columns;
}

/** Where a key sits on the shared CSS grid: first grid column (1-based) and how many grid units it spans. */
export function gridPlace(kb: Keyboard, key: Key): { start: number; span: number } {
  const unit = kb.units / cellsIn(kb, key.row);
  return { start: key.col * unit + 1, span: key.span * unit };
}

/** R781f1: a run key's grid place under Hand = Left, in the keypad's right-to-left grid (Keypad.svelte): its run takes the mirrored
 *  cells and keeps its order inside them. Undefined for a key in no run, which the right-to-left grid mirrors by itself. */
export function handPlace(kb: Keyboard, key: Key): { start: number; span: number } | undefined {
  const run = kb.runs.get(key.id);
  const [first, last] = [run?.[0], run?.[run.length - 1]];
  if (!first || !last) return undefined;
  // the run's units [a, b) from the left; the key's [s, s + w): mirrored, the run is [U − b, U − a) and the key keeps its offset s − a,
  // which counted from the right edge starts at a + b − s − w
  const [a, end, p] = [gridPlace(kb, first), gridPlace(kb, last), gridPlace(kb, key)];
  return { start: a.start + end.start + end.span - p.start - p.span, span: p.span };
}

/** The shipped layout. */
export const keyboard: Keyboard = loadKeyboard(raw);

/** The action a key triggers in the given modifier state (alpha falls back to primary; shift never does).
 *  Alpha types the capital letter, shift + alpha its lower case (as on the reference, P4). */
export function actionFor(key: Key, shift: boolean, alpha: boolean, oneLine = false, cas = false): ActionBody | undefined {
  const a = layerAction(key, shift, alpha, cas);
  return oneLine && a?.line ? a.line : a;
}

/** Shift + Alpha on a key whose Alpha action is its own letter: lower case; in the CAS view (`cas`, R58) the case is
 *  swapped: Alpha alone is lower case, Shift + Alpha the capital. Shared by the action and the legend. A free key's
 *  Alpha slot is the user's own text (R15c3): the case rule does not touch it. */
const lowerCase = (key: Key, shift: boolean, alpha: boolean, cas: boolean): boolean =>
  alphaLower(shift, alpha, cas) && !key.user && key.actions.alpha?.kind === "type";

/** Alpha is on and types lower case in this view (R101): the keys use it, and so does the status line's ⇧ α slot (`a`
 *  when true, `α` when Alpha types capitals). Home: Shift + Alpha; CAS (`cas`, R58): Alpha alone. */
export const alphaLower = (shift: boolean, alpha: boolean, cas: boolean): boolean => alpha && shift !== cas;

function layerAction(key: Key, shift: boolean, alpha: boolean, cas: boolean): Action | undefined {
  if (alpha) {
    const a = key.actions.alpha ?? key.actions.primary;
    if (lowerCase(key, shift, alpha, cas) && a?.kind === "type") return { kind: "type", text: a.text.toLowerCase() };
    return a;
  }
  if (shift) return key.actions.shift;
  return key.actions.primary;
}

/** The legend shown on the key face for a modifier state. */
export function labelFor(key: Key, shift: boolean, alpha: boolean, cas = false): string {
  if (alpha) {
    const l = key.label.alpha;
    if (l === undefined) return key.label.primary ?? "";
    return lowerCase(key, shift, alpha, cas) ? l.toLowerCase() : l;
  }
  if (shift) return key.label.shift ?? "";
  return key.label.primary ?? "";
}

/** MathLive's decimal comma: a comma in its own group, so it never reads as a list comma (R57). */
export const DECIMAL_COMMA = "{,}";

/** Store ▶'s LaTeX (Shift + ᴇ, spec/keyboard.yaml): the one definition (R967); an insert of it types no cell, it would store (R281). */
export const STORE_ARROW = "\\blacktriangleright";

/**
 * R57: the keypad with the decimal comma. The `.` key shows and types the comma (`{,}`), the `,` key shows and types
 * `;`, the argument separator. Only the two faces change (docs/03 rule 8); Shift and Alpha stay as they were.
 */
export function withDecimalMark(key: Key): Key {
  if (key.id === "dot") return { ...key, label: { ...key.label, primary: "," }, actions: { ...key.actions, primary: { kind: "insert", latex: DECIMAL_COMMA } } };
  if (key.id === "comma") return { ...key, label: { ...key.label, primary: ";" }, actions: { ...key.actions, primary: { kind: "type", text: ";" } } };
  return key;
}

export interface Template {
  readonly keyId: string;
  readonly layer: Layer;
  readonly variant: "normal" | "line";
  readonly latex: string;
  readonly sample?: readonly [string, string];
  /** R71: read in units mode (±): the unit view's formula alone has a meaning for it. */
  readonly units?: boolean;
  /** The parser must refuse the sample (a palette cell whose meaning is not settled). */
  readonly refused?: boolean;
}

/** Every LaTeX template on the keyboard, including the one-line variants and the palettes' own templates (keyId
 *  `tmpl:<id>`, `rel:<id>`, `sym:<id>`, `chr:<id>`); each needs a parser case. */
export function templates(kb: Keyboard): Template[] {
  const out: Template[] = [];
  for (const k of Object.keys(PALETTES) as (keyof typeof PALETTES)[])
    for (const p of kb[k].items)
      if (p.key === undefined)
        out.push({
          keyId: `${PREFIX[k]}:${p.id}`, layer: "primary", variant: "normal", latex: p.action.latex,
          ...(p.action.sample ? { sample: p.action.sample } : {}), ...(p.refused ? { refused: true } : {}),
        });
  for (const key of kb.keys)
    for (const layer of LAYERS) {
      const a = key.actions[layer];
      if (!a) continue;
      for (const [variant, body] of [["normal", a], ["line", a.line]] as const)
        if (body?.kind === "insert")
          out.push({ keyId: key.id, layer, variant, latex: body.latex, ...(body.sample ? { sample: body.sample } : {}), ...(body.units ? { units: true } : {}) });
    }
  return out;
}
