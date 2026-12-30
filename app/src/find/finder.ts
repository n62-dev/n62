// SPDX-License-Identifier: GPL-3.0-or-later
// Find (R4a, docs/04 3.3–3.7): the index and its rows for the sheet. A lazy chunk: App.svelte loads it when the
// browser is idle after the engine is ready, or on the first Math press. The index is a Vite asset outside every
// chunk (find-index.<hash>.json), fetched here and prepared once. No usage ranking and nothing stored (P11).
import indexUrl from "./_gen/find-index.json?url";
import type { UserName } from "../engine/defs.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { MenuItem } from "../apps/types.ts";
import type { ClipActions } from "../clipboard/actions.svelte.ts";
import type { EntryController } from "../entry/controller.ts";
import { findText as t } from "../i18n/enFind.ts";
import { constKey, type Chip } from "../input/chips.ts";
import type { Layer } from "../keyboard/keyboard.ts";
import { enterLine, lazy, type RouteCtx } from "../keyboard/route.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import { showStore, storedText } from "../views/storeSheet.svelte.ts";
import type { UserBinding, UserKeys } from "../keyboard/userKeys.svelte.ts";
import { placeHits, placeRows, slotName } from "./slotPlaces.ts";
import { CATEGORIES, categoryItems } from "./categories.ts";
import { constInsert } from "../input/insertSymbol.ts";
import { liveItem } from "./liveItem.ts";
import { FIRST_KEYS, prepare, search, warmSearch, type PreparedIndex } from "./rank.ts";
import type { FindItem, IndexItem } from "./types.ts";

export interface FindIndex {
  readonly prepared: PreparedIndex;
  readonly items: readonly FindItem[];
  readonly byId: ReadonlyMap<string, FindItem>;
}

/** The index prepared a slice at a time, each in an idle moment, so the idle load never holds the main thread for
 *  long (a long task there delayed Solve's first Working… frame, working.spec.ts). `hurry()` (a Math press) makes the
 *  rest run at once. Without requestIdleCallback it is prepared in one go. */
const SLICE = 200;
let hurried = false;
/** True while a job runs (App.svelte sets it): the slices wait for it, so its Working… line keeps its timing. */
let busy: () => boolean = () => false;
export function pauseWhile(b: () => boolean): void {
  busy = b;
}
const idle = (): Promise<number> =>
  new Promise((done) => {
    if (hurried || typeof requestIdleCallback !== "function") return done(Infinity);
    const ask = (): void => {
      requestIdleCallback((d) => (busy() && !hurried ? ask() : done(d.didTimeout ? 4 : d.timeRemaining())), { timeout: 1000 });
    };
    ask();
  });
export async function makeIndexIdle(raw: readonly IndexItem[]): Promise<FindIndex> {
  const parts: PreparedIndex["items"][] = [];
  let i = 0;
  while (i < raw.length) {
    const room = await idle();
    const t0 = performance.now();
    do {
      parts.push(prepare(raw.slice(i, i + SLICE)).items);
      i += SLICE;
    } while (i < raw.length && performance.now() - t0 < room);
  }
  const prepared: PreparedIndex = { items: parts.flat() };
  const items = prepared.items.map((p) => p.item);
  return { prepared, items, byId: new Map(items.map((it) => [it.id, it])) };
}

/** R132 (E3): each letter's search done ahead, one per idle moment and never while a job runs, so Find's first key,
 *  the one that reads every item and builds the most rows, only reads the result (rank.ts, warmSearch). A Math press
 *  does not hurry it: a first key not yet done is searched as before. */
export function warmFirstKeys(prepared: PreparedIndex): void {
  if (typeof requestIdleCallback !== "function") return;
  let k = 0;
  const step = (d: IdleDeadline): void => {
    while (k < FIRST_KEYS.length && !busy() && d.timeRemaining() > 8) warmSearch(prepared, FIRST_KEYS[k++] as string);
    if (k < FIRST_KEYS.length) requestIdleCallback(step);
  };
  requestIdleCallback(step);
}

let loading: Promise<FindIndex> | null = null;
/** Fetch and prepare the index, once; a failed fetch is tried again on the next call. `urgent` (a Math press): the
 *  preparing still to do runs at once. */
export function loadIndex(urgent = false): Promise<FindIndex> {
  if (urgent) hurried = true;
  loading ??= fetch(indexUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`find index: HTTP ${r.status}`);
      return r.json() as Promise<IndexItem[]>;
    })
    .then(makeIndexIdle)
    .then((ix) => (warmFirstKeys(ix.prepared), ix))
    .catch((e: unknown) => {
      loading = null;
      throw e;
    });
  return loading;
}

/** The name a row shows: the first name, as typed. */
const shownName = (it: FindItem): string => it.names[0] ?? it.id.slice(it.id.indexOf(":") + 1);

/** The dB family converts only; any other unit without `si` has no exact factor (check 2026-10-19, finding 17). */
const LOG_IDS = new Set(["unit:dB", "unit:dBm", "unit:dBW", "unit:bel", "unit:Np"]);

/** A unit's mark in its row: a pick of it would not convert (R4a, finding 17). */
export function unitNote(it: FindItem): string | undefined {
  if (it.kind !== "unit" || it.si !== undefined || it.id.startsWith("unit:@")) return undefined; // (a unit of your own, id `unit:@name` as units/factors.ts OWN_PREFIX, has its factor in its definition, G234)
  return LOG_IDS.has(it.id) || /^Np/.test(it.dim ?? "") ? t("convertsOnly") : t("noFactor");
}

/** The highlighted item's details, under the list (docs/04 3.6): syntax and line, a value with its uncertainty. */
export function preview(it: FindItem): string {
  const name = shownName(it);
  const parts: string[] = [];
  if (it.kind === "fn" || it.kind === "tmpl") parts.push(it.syntax ?? `${name}(…)`, it.desc ?? it.title);
  else if (it.kind === "userfn") parts.push(`${name}(…)`, it.desc ?? ""); // R508: a library function, as Vars' preview writes it
  else if (it.kind === "const") parts.push(`${name} = ${it.value ?? "?"}${it.unit ? ` ${it.unit}` : ""}`, it.unc ? `± ${it.unc}` : t("exact"));
  else parts.push(it.title, it.si !== undefined ? t("factor", { si: it.si }) : (unitNote(it) ?? ""));
  if (it.where) parts.push(it.where); // R195: the key (or palette cell) that inserts it, as G230 writes it
  if (it.tier === 1) parts.push(t("notChecked"));
  return parts.filter(Boolean).join(" · ");
}

/** One item as a row of the sheet; picking it runs `pick`. R815: a constant's row also copies its value (a hold, the Copy key) through
 *  `copy`, when it is given. */
export function itemRow(it: FindItem, pick: (it: FindItem) => void, copy?: (it: FindItem) => void): MenuItem {
  const note = unitNote(it);
  return { id: it.id, label: it.title, value: shownName(it), preview: preview(it), ...(note ? { note } : {}), ...(copy && it.kind === "const" && it.value !== undefined ? { copy: () => copy(it) } : {}), run: () => pick(it) };
}

/** Find's sheet: the categories on an empty query, and the search for typed letters (in a category: its items only).
 *  R508 `live`: the library's functions, searched beside the index (one array for the whole time Find is open: rank.ts prepares it
 *  once per array); never in a category. An item's row is made once, so the sheet draws a hit that stays in the result as the same row. */
export function findMenu(index: FindIndex, pick: (it: FindItem) => void, copy?: (it: FindItem) => void, places?: readonly MenuItem[], live: readonly FindItem[] = []): { categories: MenuItem[]; search: (q: string) => MenuItem[] } {
  // one row object per item while Find is open: a hit that stays from key to key is the same row (R132, E3)
  const made = new Map<FindItem, MenuItem>();
  const rowOf = (it: FindItem): MenuItem => {
    let r = made.get(it);
    if (r === undefined) made.set(it, (r = itemRow(it, pick, copy)));
    return r;
  };
  const rows = (hits: readonly FindItem[]): MenuItem[] => hits.map(rowOf);
  const find = (q: string, within?: ReadonlySet<string>): MenuItem[] =>
    rows(search(index.prepared, q, { limit: within ? index.items.length : 50, ...(!within && live.length ? { live } : {}) }).map((h) => h.item).filter((it) => !within || within.has(it.id)).slice(0, 50));
  const categories = CATEGORIES.map((cat): MenuItem => {
    const items = categoryItems(cat, index.items, index.byId);
    const ids = new Set(items.map((it) => it.id));
    const title = t(cat.title);
    return { id: `cat:${cat.id}`, label: title, submenu: { title, items: rows(items), search: (q) => find(q, ids) } };
  });
  // R847, Find for a slot: Places end the categories, and the letters typed match their names too (by word start, after the best hit: `c` still gives the constant first)
  if (places) {
    const title = t("cat.places");
    categories.push({ id: "cat:places", label: title, submenu: { title, items: places, search: (q) => placeHits(places, q) } });
    return { categories, search: (q) => { const hits = find(q), here = placeHits(places, q); return [...hits.slice(0, 1), ...here, ...hits.slice(1)]; } };
  }
  return { categories, search: (q) => find(q) };
}

/** The chip a constant goes on the line with (docs/04 3.6): its exact value text, its uncertainty, `exact` false then;
 *  G81: an inexact constant's basis and leaves (G80) with it. */
export function constChipOf(it: FindItem): { id: string; symbol: string; chip: Chip } | undefined {
  const m = constInsert(it.insert);
  if (it.kind !== "const" || !m || it.value === undefined) return undefined;
  const { value, unc, basis, basisLeaves } = it;
  const chip: Chip = unc === undefined ? { value, exact: true } : basis && basisLeaves ? { value, exact: false, unc, basis, basisLeaves } : { value, exact: false, unc };
  return { id: m.id, symbol: m.symbol, chip };
}

/** A Find item as a free key's slot (R4b, Settings › Your keys): the item's name as the label (the spoken word and the slot's
 *  row; the key draws a constant's or unit's symbol instead, R1037, keyboard/keyFace.ts), its insert as the action; a constant carries its chip, so the key puts the value and uncertainty on the line as Find does. */
export function bindingOf(it: FindItem): UserBinding {
  const c = constChipOf(it);
  const label = it.names[0] ?? it.id.slice(it.id.indexOf(":") + 1);
  return { label, action: c ? { insert: it.insert, chip: { key: constKey(c.id), ...c.chip } } : { insert: it.insert } };
}

/** A pick on the line (docs/04 3.6): a constant as its chip with value and uncertainty, anything else as its insert. The
 *  units menu's Constants (R92) put theirs on Home's line through it too. */
export function putOnLine(entry: Pick<EntryController, "insertConst" | "run">, it: FindItem): void {
  const c = constChipOf(it);
  if (c) entry.insertConst(c.id, c.symbol, c.chip);
  else entry.run({ kind: "insert", latex: it.insert });
}

const LEG = { primary: "tap", shift: "up", alpha: "down" } as const;

/** The slot a pick sets instead of inserting (Settings › Your keys, R4b). */
export interface SlotTarget {
  readonly id: string;
  readonly layer: Layer;
  readonly userKeys: UserKeys;
}

/** R508: the library's functions (a description is by rule: library.ts) as live items, listed in Math's Find as in Vars; a function typed
 *  on a line has none and stays in Vars. None for a slot's Find (Settings › Your keys: a key is bound to an index item). */
export const libraryItems = (names: readonly UserName[], slot: boolean): FindItem[] => (slot ? [] : names.filter((n) => n.kind === "fn" && n.desc).map(liveItem));

/** Math (R4a): Find over the history or view, as a list that takes letters (decisions.md R21). A pick (docs/04 3.6)
 *  puts a constant on the line as a chip with its value and uncertainty, anything else as its insert (a function
 *  with the cursor in its first argument). R893: a unit or a prefix in Home or CAS (which have no units, docs/04 4.3) opens the unit
 *  view on the line with it in the active slot (a prefix armed), as the units key does (the keys pressed meanwhile wait, R8). With `slot`
 *  (R4b) a pick sets that free key's slot instead. */
export function showFind(c: RouteCtx, index: FindIndex, slot?: SlotTarget): void {
  const { shell, entry } = c;
  // R24d: a unit pad cell ("cell:u1", Settings › Your keys › Unit pad cells): Find on units, the pick sets that leg
  if (slot?.id.startsWith("cell:")) {
    const under = shell.sheet; // (Your keys' leg level, R1042: read before the import, as `parent` below)
    return void import("../units/find.ts").then((m) => m.showCellFind(shell, index, slot.id.slice(5), LEG[slot.layer], under));
  }
  const parent = slot ? shell.sheet : null; // Your keys, still open under the slot's Find (its row keeps the sheet): ‹, ◀, Back and Esc return to it
  const back = (): void => void (parent?.settingsOpen && (shell.sheet = parent)); // R849: from Settings › Your keys a pick comes back to the window, the same key picked (a free key's own sheet, R848, closes)
  const pick = (it: FindItem): void => {
    if (slot) return slot.userKeys.set(slot.id, slot.layer, bindingOf(it)), back();
    if ((it.kind === "unit" || it.kind === "pfx") && shell.app === null) return lazy(c, import("../units/open.ts").then((m) => m.openUnits(c, undefined, it)));
    putOnLine(entry, it);
  };
  const copy = (it: FindItem): void => c.withClip((x) => void (it.value !== undefined && x.copyValue(it.value))); // R815: a hold on a constant's row copies its value
  const live = libraryItems(c.session.userNames, !!slot);
  const { categories, search } = findMenu(index, pick, copy, slot && placeRows(slot.userKeys, slot.id, slot.layer).map((r) => ({ ...r, run: () => (r.run?.(), back()) })), live);
  shell.showFind(slot ? t("slot.title", { name: slotName(slot.id, slot.layer) }) : t("title"), categories, search);
  if (parent && shell.sheet?.id === "find") shell.sheet.toParent = () => void (shell.sheet = parent); // R847
  // R932, Settings › Appearance › Find opens full screen: the sheet opens filling the screen. It is open now: every caller
  // waits for the sheet's view, which brings its model (App.svelte openFind, onFind), so the open is not deferred.
  if (shell.sheet?.id === "find" && c.session.settings.look.findFull) shell.sheet.full = true;
}

type MatrixCtx = Parameters<typeof import("../views/matrixSheet.ts").showMatrix>[0]; // (the route's context: its shell, entry line and session)
/** R187, R188: Shift + 4's sheet, a chunk of its own (views/matrixSheet.ts, which lists the stored matrices too). Until
 *  its code is in and the sheet is whole, an empty sheet of that title holds the keys (Level.loading; one hold: a key
 *  replayed after it is not held again), so a digit typed at once picks there. */
let matrixCode: typeof import("../views/matrixSheet.ts") | null = null;
export function showMatrix(c: MatrixCtx, index: FindIndex): void {
  const { shell } = c;
  if (matrixCode) return void matrixCode.showMatrix(c, index);
  let load: Promise<void> | null = null;
  shell.showMenu(t("matrix.title"), [], { remember: false, loading: () => load });
  const first = shell.sheet;
  load = import("../views/matrixSheet.ts")
    .then((m) => {
      matrixCode = m;
      return shell.sheet === first ? m.showMatrix(c, index) : undefined; // (not when Esc closed it meanwhile)
    })
    .then(
      () => void (load = null),
      () => void (load = null),
    );
}

type ListCtx = Parameters<typeof import("../views/listSheet.ts").showLists>[0];
/** R330: Shift + 7's sheet, a chunk of its own (views/listSheet.ts), held as the matrix sheet's is until its code is in. */
let listCode: typeof import("../views/listSheet.ts") | null = null;
export function showLists(c: ListCtx, index: FindIndex): void {
  const { shell } = c;
  if (listCode) return listCode.showLists(c, index);
  let load: Promise<void> | null = null;
  shell.showMenu(t("list.title"), [], { remember: false, loading: () => load });
  const first = shell.sheet;
  load = import("../views/listSheet.ts")
    .then((m) => {
      listCode = m;
      if (shell.sheet === first) m.showLists(c, index); // (not when Esc closed it meanwhile)
    })
    .then(
      () => void (load = null),
      () => void (load = null),
    );
}

export { showNames, withOwnUnits } from "./names.svelte.ts";
/** Store ▶ in Home or CAS (R281, App.svelte openStore; R881 moved this wiring out of the start chunk): "Store in" over the line
 *  (views/storeSheet.svelte.ts, with Vars' code in this chunk: the names' values and marks are shared),
 *  `row`: the result on the line (none: the line, R301). A pick types the name after ▶ and presses Enter, the one store path
 *  (R298: before the field, Enter waits for it); New name… brings the folded keys up (R740), counted by `counted` (R53). */
export function openStore(c: RouteCtx, row: HistoryItem | undefined, folded: () => boolean, counted: () => void): void {
  const store = (latex: string): void => {
    c.entry.insert(latex);
    enterLine(c);
  };
  showStore({ shell: c.shell, session: c.session, store, folded, newName: () => (counted(), c.unfold()) }, storedText(c.session, row, c.entry.value));
}
/** R197: the Help key's sheet (it reads the index), a chunk of its own: R196's functionAt brings the parser's tables, which
 *  Find and the unit view need not preload. */
export const showHelpAt = (...a: Parameters<typeof import("../views/helpSheet.ts").showHelpAt>): Promise<boolean> =>
  import("../views/helpSheet.ts").then((m) => m.showHelpAt(...a));
/** R869: Help on Find's highlighted row (views/helpSheet.ts showHelpFor), from the sheet's keys (views/sheetKeys.ts): its help as a
 *  level over Find, once the index and the help chunk are in and `still()` holds (the sheet and its highlight as they were). False:
 *  nothing opened (the row is no index item, or `still()` failed). */
export async function showHelpFor(sheet: import("../views/sheet.svelte.ts").Sheet, row: MenuItem, entry: EntryController, still: () => boolean): Promise<boolean> {
  const [index, m] = await Promise.all([loadIndex(), import("../views/helpSheet.ts")]);
  const it = index.byId.get(row.id);
  if (!it || !still()) return false;
  m.showHelpFor(sheet, it, row, entry);
  return true;
}
/** R149, R881: an easter egg's code (entry/credits.ts eggOf), loaded here so the start chunk has no import of its own for it:
 *  the credits sheet, or the rainbow's switch (its notice through the clipboard code's, `withClip`). */
export const loadEgg = (egg: "credits" | "rainbow"): Promise<(shell: AppShell, withClip: (run: (c: ClipActions) => void) => void) => void> =>
  egg === "credits" ? import("../views/creditsSheet.ts").then((m) => m.showCredits) : import("../views/rainbow.ts").then((m) => m.toggle);
