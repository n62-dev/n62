// SPDX-License-Identifier: GPL-3.0-or-later
// R24c: the units key (Shift + Tmpl, a flick up on Tmpl) opens the unit view in the entry line's place (docs/04 4.3,
// docs/archive/r9-unit-pad.md 2.1): the line read-only with its slots, the pad up on the keys (R24b). R1008: the view is
// Units' (the place, a session View as CAS is): results are Units' rows (R1007's list). R1010: from Home or CAS the key is
// "units on this": Units' line takes a picked row's result, else Ans on an empty line, else a copy of the typed line, and
// the line it came from stays as it was; in Units a picked row's input. Ans is read as the boxes are laid out: its result
// chip (value, σ and unit as they are then) takes the word's place on the line, so a later result never changes it. Key owners while it is up (docs/04 5.5): an open sheet (Find on units), then the pad's cells
// (UnitPad.route), then this view for the keys that are no cell (◀ ▶ between slots, Esc leaves and the line keeps its
// slots, a key that changes place leaves first, Settings and Mode open over the view and close back onto it, R838, Store ▶
// stores the result with its unit, R353, ☰ opens its tools and Constants over it, R862, Help the active slot's units with their exact
// sizes or the units tip on an empty slot, R870 (units/slotHelp.ts); any other key is dead: the table, units/layer.ts, R923). A hardware key on the field takes the keypad's
// path through the entry line's own map (entry/hwkeys.ts, `onKey`), so it reaches the pad's actions or does nothing, and
// does on the field what it does on the line; R313: letters first go into the slot as a unit's symbol (units/typed.ts).
// The view writes a slot only with setPromptValue. What it takes from the start chunk is the route context `c` alone,
// so the start chunk holds only the units key's import (R24c).
// A lazy chunk: route.ts imports it on the first press of the units key. units/pad.ts is in it (a static import). R303
// (r21 item 4, tools/probes/chunk-groups.mjs restore:pad): pad.ts behind import() no longer splits the start chunk (one
// file, −19 B gzip) but costs the first open +0.4 kB gzip and a fetch more, so it stays static.
import type { MathfieldElement } from "mathlive";
import { lazyOnce } from "../lazyOnce.ts";
import { lazy, type RouteCtx } from "../keyboard/route.ts";
import { followCaret } from "../entry/field.ts";
import { sumBoxed } from "../entry/term.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import type { FindItem } from "../find/types.ts";
import { isFormula, type UnitSlot } from "./types.ts";
import { formulaRow } from "./formulaShown.ts";
import { engineFormat } from "../calc/port.ts";
import type { Chip, ChipTable } from "../input/chips.ts";
import { noDigit } from "../state/displayMode.ts";
import { dropLeft, putBoxes, takeBoxes } from "./kept.ts";
import { END, nameChips, rowIds, slotFormula } from "../input/unitFormula.ts";
import { appShown, bareChips, chipForAns, hasAns } from "../input/unitCarry.ts";
import { openLayer } from "../input/backLayer.ts";
import { userValuesOf } from "../input/latex-to-giac.ts";
import { unitText } from "../i18n/enUnits.ts";
import { idbKv } from "../state/storage.ts";
import { loadSheetView } from "../views/sheetView.svelte.ts";
import { guardTaps } from "../input/tapGuard.ts";
import { alternatives, readTargets, writeTarget } from "./alternatives.ts";
import { readLetters, writeLetters } from "./letters.ts";
import { storeChip } from "./chip.ts";
import { constUnits, isLog, slotText, specialIn } from "./build.ts";
import { unitCheckText, unitErrorMessage } from "./messages.ts";
import { factorTable } from "./factors.ts";
import { userUnitCells } from "./padCells.ts";
import { UnitPad, padUnitList } from "./pad.ts";
import { unitPad, watchSheet } from "./padView.svelte.ts";
import { slotCatalogue } from "./slot.ts";
import { makePanel, type PanelCopy } from "./panel.ts";
import { ownUnits } from "./ownUnits.ts";
import { ownRows } from "./userUnits.ts";
import { unitCells } from "./userCells.svelte.ts";
import { putRow, unitRow, verdictRow, type RowIn } from "./row.ts";
import { targetRow } from "../state/pickRows.ts";
import { asChipRow } from "../state/cycleForms.ts";
import type { ConstPick } from "./menu.ts";
import { unitTools, type UnitTool } from "./tools.ts";
import { HwTyping } from "./typed.ts";
import { layerAction, unitJob, type UnitJob } from "./layer.ts";
import { SLOT_MARKS, UnitView, type Shown, type ViewHost } from "./view.ts";
import { unitLineOf, type UnitLineHook } from "./lineHook.ts";

/** The open unit view (window.n62.unitView in the e2e). */
export interface OpenUnitView {
  readonly view: UnitView;
  readonly field: MathfieldElement;
  /** The view's own element: it holds the focus and takes the hardware keys (not editable: no system keyboard). */
  readonly element: HTMLElement;
  /** Leave; the line keeps its slots. */
  close(): void;
  /** R959: the entry sweep's hook on the formula line (its LaTeX, the caret as the view holds it, a reset), on the dev server only. */
  readonly line?: UnitLineHook;
}

let current: OpenUnitView | null = null;
/** R917 (F371): the visit, open or still opening. It is set before the open's first wait and cleared only by its `close`, so a
 *  second units key in the open's window is a dead press, and an open that fails leaves nothing behind. */
let visit: object | null = null;

/** R917: the e2e's hooks, read on the dev server only (test/unitopen.spec.ts): `hold` holds the open at its first wait (a tap in
 *  that window), `fault` throws once the field is hidden. */
export interface UnitHooks {
  hold?: () => Promise<void>;
  fault?: () => void;
}
const hooks = (): UnitHooks | undefined => (import.meta.env.DEV ? window.n62.unitHooks : undefined);

/** The chunk of Find on units (Math in a slot, More…) with the sheet's view that draws it (R46): both loads start when
 *  the view opens, so a tap waits on no module fetch (R121 fix round 2: More… under load showed no Find within 5 s; R125
 *  fix round 1: the sheet's view, fetched only when the browser is idle, was not in yet, so the open Find was not drawn).
 *  A failed import is tried again. */
const unitFind = lazyOnce((): Promise<typeof import("./find.ts")> => Promise.all([import("./find.ts"), loadSheetView()]).then(([m]) => m));

/** R918: the line's writes a history row reaches (App.svelte tapped: the recall, the input at the caret, the result's chip
 *  or its drawn text). */
const ROW_WRITES = ["set", "insert", "insertRecalled", "insertResult"] as const;

/** R918: the line (R1008: Units' own) is the view's while it is up, hidden under it (sofia's A4): a row put on it then is the dead press. A tap made while the view's code
 *  loaded waits for the load (R917), so it comes after the view is up as no click the view could refuse. Shadows the writes on
 *  the instance (the start chunk's EntryController stays as it is); the returned function gives them back. */
function lend(entry: RouteCtx["entry"], dead: () => void): () => void {
  const own = entry as unknown as Record<string, unknown>;
  for (const k of ROW_WRITES) own[k] = (): void => dead();
  return () => {
    for (const k of ROW_WRITES) delete own[k];
  };
}

/** R1010: `item`'s result as a chip for the line, drawn as a tapped result is (the bare ⚠ with no confirmed digit; an app
 *  row's first answer, R368); undefined: it has none to carry. */
function resultOn({ session, entry }: RouteCtx, item: HistoryItem): string | undefined {
  const a = item.app && (item.app.kind === "solve" ? item.app.answers[0] : item.app.answer);
  const chip: Chip | undefined = a ? a.chip : item.status === "done" ? session.chipFor(item) : undefined;
  if (!chip) return undefined;
  const shown = a ? appShown(a, session.decimalComma) : noDigit(session.mark(item)) ? "⚠" : session.display(asChipRow(item)).latex;
  return entry.chip(shown, chip);
}

/** R1010: Units' line replaced, as one step of its own for Undo: MathLive folds a set of the line into the set before it
 *  (the place switch's fresh start, entry/fieldUp.ts), and the line replaced would be lost. The boxes of that line go. */
function replaceLine(entry: RouteCtx["entry"], latex: string, chips: ChipTable): void {
  const text = entry.adopt(latex, chips);
  const mf = entry.field as MathfieldElement; // (up: the units key is held until it is, R255f1)
  if (text) mf.insert(text, { insertionMode: "replaceAll", selectionMode: "after" });
  else mf.executeCommand("deleteAll");
  dropLeft();
}

/** R1010: Units' line for this visit, with what the units key points at carried to it. Returns the line before its Ans was
 *  read (a picked row's boxes are mapped from it) and after, or null: the dead press, nothing changed. */
function takeLine(c: RouteCtx, row?: HistoryItem, unit?: FindItem): { before: string; next: string } | null {
  const session = c.session;
  // Ans is the last result of the place where the key was pressed (Home's, CAS's or Units')
  const src = targetRow(session.items);
  const inUnits = session.view === "units";
  // What Units' line takes (undefined: it stays as it is). R100: a picked row's input in comma mode has its commas as `;`.
  // From Home or CAS: a picked row's result, else with no row picked Ans on an empty line, else a copy of the typed line
  // (none of these: as left)
  const typed = inUnits
    ? row && session.input(row)
    : unit
      ? ""
      : row
        ? resultOn(c, row)
        : c.entry.empty
          ? src && resultOn(c, src)
          : c.entry.value;
  // A picked row, or a copied line's Ans, with a result that cannot be carried (an error row, a text too long for a chip, R44): dead,
  // with the reason, never another value in its place. No result at all: the word Ans stays and the view says there is none (R259)
  if (!inUnits && ((row && !typed) || (typed && hasAns(typed) && src && !resultOn(c, src)))) {
    c.withClip((x) => x.say(unitText("units.carry.none"), 1500));
    return null;
  }
  const taken = inUnits ? row?.chips : c.entry.chips;
  // R1008: from Home or CAS the view goes to Units (the pick goes, it names that place's row; not App's goTo, whose shell.close is
  // for apps): the line left stays as it was (main.ts sets it aside). What Units' line takes is Undo's (it brings the old line back)
  if (!inUnits) {
    c.picked = null;
    session.setView("units");
  }
  // Each Ans on the line as the chip of its last result: a copied line's is Home's or CAS's, never Units'; Units' own line's is
  // Units'. No result there: the word stays, and the parse says so
  // R1060: every chip on Units' line, wherever it came from, is drawn without its unit: the box holds it
  const raw = typed ?? c.entry.value;
  const before = bareChips(raw);
  const last = typed === undefined ? targetRow(session.units) : src;
  const next = bareChips(chipForAns(before, () => last && resultOn(c, last)));
  // (Units' own line with its Ans read keeps its boxes; a whole other line has none)
  if (typed !== undefined) {
    if (next !== c.entry.value) replaceLine(c.entry, next, taken ?? c.entry.chips);
    else dropLeft();
  } else if (next !== raw) {
    const boxes = takeBoxes();
    replaceLine(c.entry, next, c.entry.chips);
    putBoxes(boxes);
  }
  return { before, next };
}

/** Open the unit view on Units' line, from Home or CAS with what the key points at carried to it (R1010), in Units with a
 *  picked row's input. Dead in an app. `unit`: a unit picked from Find (R893), put in the active slot as Find on units puts
 *  it, through the view's own apply; from Home or CAS on an empty line of Units (`1 ‹unit›`, R1010).
 *  `now`: calculate at once (R1009: Shift + Enter on Units' formula). */
export async function openUnits(c: RouteCtx, row?: HistoryItem, unit?: FindItem, now?: boolean): Promise<void> {
  const session = c.session; // (read once: the chunk is at its size pin)
  const entryEl = document.querySelector<HTMLElement>(".entry");
  const fieldEl = entryEl?.querySelector<HTMLElement>(".field");
  // R502: in an app, the box of the selected row, when its view has one; Units' line, its boxes and the place stay as they are
  const inApp = c.shell.app !== null;
  const box = inApp && !row && !unit && c.shell.loading === null ? c.shell.instance?.unitRow?.(c.shell.view, c.entry.value) : undefined;
  if (visit || (inApp && !box) || !entryEl || !fieldEl) return c.dead();
  const taken = box ? { before: "", next: "" } : takeLine(c, row, unit);
  if (!taken) return c.dead();
  const { before, next } = taken;
  const line = c.entry.value;
  const chips = c.entry.chips;
  // R315: and the stored names with a unit, each read as a result chip (input/unitFormula.ts nameChips)
  const parseChips: ChipTable = { ...nameChips(session.userNames), ...chips };
  // R1086: a list, vector or matrix is refused before any box is laid out for its elements
  if (!box && slotFormula(line, false, parseChips).list) {
    c.withClip((x) => x.say(unitText("units.list")));
    return c.dead();
  }
  const me = {};
  visit = me;
  let made: UnitView | undefined;
  let shown: HTMLElement | undefined;
  let unlayer = (): void => {};
  let untap = (): void => {};
  let unwatch = (): void => {};
  /** Leave: the one place a visit ends (R917), whether the view came up or not. Units' line is the view's while it is up: one
   *  that changed under the view (F370: a tap while it opened) is given back as it was, with a warning, and the focus goes to it. */
  const close = (): void => {
    if (visit !== me) return;
    visit = null;
    current = null;
    unlayer();
    untap();
    unwatch();
    if (!box) made?.keep(); // R502: a row's box is no box of Units' line (units/kept.ts)
    unitPad.model = null;
    unitPad.on = () => {};
    unitPad.other = undefined;
    shown?.remove();
    fieldEl.style.display = "";
    window.n62.unitView = undefined;
    if (c.entry.value !== line) {
      console.warn("R917: the line given back", c.entry.value);
      c.entry.set(line, chips);
    }
    c.entry.focus();
    // M4: a field written while hidden (a tap's text under the view) keeps MathLive's focus flag with no focus, so its focus()
    // does nothing: its own keyboard sink takes the focus
    const lineField = c.entry.field;
    if (document.activeElement !== lineField) lineField?.shadowRoot?.querySelector<HTMLElement>("[part=keyboard-sink]")?.focus();
  };
  let up = false;
  try {
    void unitFind().catch(() => undefined);
    // MathLive comes with the entry line (its field is up once `ready`): the class is taken from the element registry
    // G234: your units are Find's items in the slot too (the store is read first: the list is as it was left)
    const [, { finder, index }, hw, , , pf, letters] = await Promise.all([
      c.entry.ready,
      Promise.all([import("../find/finder.ts"), ownUnits.restore()]).then(async ([m]) => {
        const [found, defs] = [await m.loadIndex(true), ownUnits.list()];
        return { finder: m, index: m.withOwnUnits(found, defs, ownRows(found.items, defs)) };
      }),
      import("../entry/hwkeys.ts"),
      unitCells.restore(),
      hooks()?.hold?.(),
      unit && unitFind(),
      readLetters(idbKv), // R351: each letter's last unit
    ]);
    const Field = customElements.get("math-field") as typeof MathfieldElement | undefined;
    if (!Field) return c.dead();
    // R63: a picked unit row shows its slots again. Only the picked row: a line typed again (after a relaunch too) is a
    // new request, so its slots start empty and the keys typed into them are the whole unit (72 km/h, not km/h km/h)
    let seed = row && rowIds(row.units, before, parseChips); // R346: an R315 row's names' slots by today's ids
    // R1010: an Ans read as a chip takes a box of its own: the row's units stay with their numbers (input/unitBoxes.ts)
    if (seed && next !== before) {
      putBoxes({ latex: before, slots: seed });
      seed = undefined;
    }
    /** The Units row of this visit's result (R63, R1008): a later result takes its place. */
    let rowId: number | undefined;
    /** R838: the angle unit and the digits as one text ("rad12"), those of the last request in `was` (the engine's facts, σ's
     *  text and the Home row take the digits, units/evaluate.ts): a change of either asks again. R915: `job` is that request's
     *  angle and Giac text, for its row (the angle tag, units/row.ts); only the last request's result is shown (view.ts). */
    const asked = (): string => session.settings.angle + session.settings.digits;
    let was = asked();
    let job: RowIn["job"];
    const mf = new Field();
    mf.dataset["testid"] = "unit-field";
    const host: ViewHost = {
      write: (id, latex) => mf.setPromptValue(id, latex, {}),
      evaluate: (req) => {
        was = asked();
        job = { ...req, angle: session.settings.angle }; // (its formula, and the names that took a slot, R315f1)
        return c.shell.calc.units(req, session.settings);
      },
      find: (into, dim) =>
        void unitFind().then((m) => {
          if (current?.view !== view) return;
          const more = dim === undefined && !box ? { constant, tools: tools() } : {};
          m.showUnitFind({ shell: c.shell, index, cat, apply: dim === undefined ? (a) => view.apply(a) : (a) => view.pickMore(a), refresh: () => (unitPad.model = new UnitPad(unitCells.userSet())), ...more }, into, dim);
        }),
      format: () => {
        const s = session.settings;
        return { format: engineFormat(s.format), digits: s.digits, decimalComma: session.decimalComma, grouped: true, groupSep: s.groupSep, round: s.uncertainty === "round" };
      },
      alternatives: async (q, req) => {
        const target = q.dimension ? (await readTargets(idbKv))[q.dimension] : undefined;
        return alternatives(q, { table, pad: padUnitList(), user: userUnitCells(unitCells.userSet()), req, ...(target ? { target } : {}) });
      },
      remember: (dim, slot) => writeTarget(idbKv, dim, slot).then(() => undefined),
      dead: () => c.dead(),
      values: () => userValuesOf(session.userNames),
      namer: session.calc, // R356: name tokens through the registry, a new display allocated
      changed: () => (panel.draw(), followCaret(mf)), // R577: the line follows the active slot
      reset: (latex, ids) => lockedValue(mf, latex, ids),
      constUnit: (id) => constUnits({ formula: "", slots: [], consts: [id] }, table)[0]?.text, // R929
      result: (q, key) => put(isFormula(q) ? formulaRow(rowIn(key), q) : unitRow({ ...rowIn(), q })), // R347: a formula's row (its chunk is in)
      verdict: (v) => put(verdictRow(rowIn(), v, unitCheckText(v, host.format()))), // R348: G388's words as the row's text
      angle: () => session.settings.angle, // R347: a formula's key says "angles in rad"
      slotText: (slot) => slotText(slot, table), // R347: and each letter's unit
      letters: (slots) => void writeLetters(idbKv, slots).catch(() => undefined), // R351
      ...(box ? { commit: (slot: UnitSlot | undefined) => commit(slot) } : {}),
    };
    const rowIn = (key?: string): Omit<RowIn, "q"> => ({ line, chips, key, slots: view.filled(), input: view.drawn(), digits: session.settings.digits, job });
    const put = (row: Omit<HistoryItem, "id">): void => void (rowId = putRow(session, row, rowId, "units")); // R1008: in Units' list
    /** R502: Enter in a row's box: the view leaves and the row takes the unit, but none that converts only (dB). */
    const commit = (slot: UnitSlot | undefined): void => {
      if (current?.view !== view || !box) return c.dead();
      const s = slot && specialIn(slot, table);
      close();
      if (s && isLog(s.id, s.u)) box.refuse(unitErrorMessage({ error: "logarithmic", unit: s.u.symbol }));
      else box.set(slot ? { slot, text: slotText(slot, table) } : null);
    };
    /** R92: a constant from the units menu goes on Units' line at its cursor (Find's own pick path); the view leaves
     *  keeping its boxes, which follow the new line text (R1009), and the view opens again on it. */
    const constant = (k: ConstPick): void => {
      if (current?.view !== view) return;
      close();
      if ("item" in k) finder.putOnLine(c.entry, k.item);
      else c.entry.run({ kind: "insert", latex: k.latex });
      lazy(c, openUnits(c)); // (the keys pressed while it opens wait for it, R8)
    };
    /** R92: Tools › the number into Home: the view leaves, the place becomes Home (R1008: Units' line is set aside as it is) and
     *  the result goes on Home's line as its chip (the way back). */
    const home = (): void => {
      const item = session.units.find((r) => r.id === rowId); // (no row yet: rowId matches none)
      if (!item || current?.view !== view) return c.dead();
      close();
      c.picked = null;
      session.setView("home");
      c.insertResult(item);
    };
    /** R92: the Tools rows as the view stands, for Find on units and ☰ (R862). */
    const tools = (): UnitTool[] => unitTools(view.shown, { end: () => view.toEnd(), endRefused: () => view.endRefused, alt: (a) => void view.pickAlt(a), alts: () => view.down(), home, store, storeRefused });
    /** A result, a formula's or a verdict is shown. */
    const answered = (): boolean => ["result", "formula", "verdict"].includes(view.shown.kind);
    /** R353: the result's row (this visit's, while a result is shown) and the reason a store of it is refused. */
    const resultRow = (): HistoryItem | undefined => (answered() ? session.units.find((r) => r.id === rowId && r.status === "done") : undefined);
    const storeRefused = (): string | undefined => {
      if (view.shown.kind === "formula" || view.shown.kind === "verdict") return unitText("units.tool.needsNumber"); // R347, R348: no value to store
      const item = resultRow();
      // R915 (F376): a result is shown but its row was deleted (a swipe, Delete): say so, not "Eval first"
      if (!item) return unitText(rowId !== undefined && view.shown.kind === "result" ? "units.store.rowGone" : "units.store.first");
      return storeChip(session.chipFor(item), item.units?.unit ?? "", item.units?.unc) ? undefined : unitText("units.store.noUnit");
    };
    /** R353: the refusal of the last Store ▶, shown while what it was pressed on stands. */
    let said: { on: Shown; text: string } | undefined;
    /** R353: Store ▶ (Shift + ᴇ, the button beside the result, Tools › Store in a name): the view leaves, the result's chip
     *  goes on Units' line alone (the line was the request, which the row keeps) and "Store in" opens on its row, the row
     *  bar's Store ▶ path (clipboard/actions.svelte.ts storeRow, App openStore): the one store path, which keeps the unit
     *  and σ in the name (G371). No result, or a chip without the unit or σ shown: dead, with the reason. */
    const store = (): void => {
      if (current?.view !== view) return c.dead();
      const why = storeRefused();
      const item = resultRow();
      if (why !== undefined || !item) {
        said = { on: view.shown, text: why ?? unitText("units.store.first") };
        panel.draw();
        return c.dead();
      }
      close();
      c.entry.clear();
      c.withClip((x) => void (x.storeRow(item) || c.dead()));
    };
    /** R797: a hold on the result, and the Copy key (Shift + Select) in the view: what a hold on its Home row copies
     *  (clipboard/actions.svelte.ts holdCopy); no result shown, or its row deleted: the dead press. */
    const copyResult = (): void => {
      const item = current?.view === view ? resultRow() : undefined;
      if (!item) return c.dead();
      c.withClip((x) => void x.holdCopy(item, "result", ""));
    };
    /** R797: a slot's unit as the app writes it (slotText: `km/h`, `kg·m/s²`, what Copy writes and Paste reads, R325);
     *  none for an empty slot or one that is not complete (a prefix or √ armed alone, a ÷ with nothing after it). */
    const unitOf = (id: string | undefined): string | undefined => {
      const m = id === undefined ? undefined : view.model(id);
      if (!m || m.empty || !m.check().ok || !m.slot.tokens.length) return undefined;
      return slotText(m.slot, table) || undefined;
    };
    /** R797: a hold in the panel copies, named in the notice: the reading the active slot's unit, a slot's box that slot's
     *  (found as a tap finds it, R801; the active slot stays), a message its text, the result its Home row's string. */
    const copy = (w: PanelCopy): void => {
      if (current?.view !== view) return;
      if (w.on === "result") return copyResult();
      const text = w.on === "message" ? w.text : unitOf(w.on === "reading" ? view.activeId : slotAt(mf, view.ids, w.x, w.y));
      if (!text) return c.dead();
      c.withClip((x) => void x.copyText(text));
    };
    const panel = makePanel(() => made, () => session.settings.marks, { run: store, said: () => (said && made?.shown === said.on ? said.text : undefined) }, copy);
    const cat = slotCatalogue(index.items);
    const table = factorTable(index.items);
    const view = new UnitView(cat, box ? sumBoxed(c.entry.field, box.latex) : line, parseChips, host, box ? (box.slot ? { u1: box.slot } : {}) : seed, letters);
    made = view;
    entryEl.insertBefore((shown = panel.element), fieldEl);
    fieldEl.style.display = "none";
    hooks()?.fault?.();
    panel.draw();
    // MathLive takes options only once the field is mounted (as the entry line's, entry/controller.ts)
    const mounted = new Promise<void>((resolve) => {
      mf.addEventListener("mount", () => resolve(), { once: true });
      setTimeout(resolve, 1000);
    });
    const element = panel.element;
    panel.formula.append(mf);
    await mounted;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    mf.shadowRoot?.append(Object.assign(document.createElement("style"), { textContent: SLOT_MARKS })); // R807
    setUp(mf, element, c, hw, new HwTyping(view));
    lockedValue(mf, view.fieldLatex, view.ids);
    view.start();
    if (unit && pf) for (const a of pf.pickActions(cat, unit)) view.apply(a);
    if (now) void view.evaluate();

    /** R700: Android back is Esc for the view (docs/05 3.7): out of the alternatives row, else it leaves; each back takes a new entry for what is left. */
    const layer = (): void => {
      unlayer = openLayer(() => {
        unlayer = () => {};
        if (view.escape()) layer();
        else close();
      });
    };
    current = { view, field: mf, element, close };
    layer();
    window.n62.unitView = import.meta.env.DEV ? { ...current, line: unitLineOf(view) } : current; // R959: no byte in a build
    // every press keeps the focus on the view (as the entry line's keys keep it on the line), for the hardware keys
    const keep = (): void => element.focus({ preventScroll: true });
    /** R801: a tap on the screen while the view is up (no sheet over it): on a slot's box it makes that slot the active one
     *  (refused as ◀ ▶ is, view.goTo); on the formula off every box it goes back to the line, the boxes kept (R1009);
     *  wherever else it lands the focus comes back to the view, so the next hardware key goes to the view. A hold copies (R797, `copy`) and makes no slot active. R918: outside the view's box (the entry's) a tap is the dead
     *  press (input/tapGuard.ts, shared with a name prompt, R921f1): no pick, no row bar, nothing on the hidden line (R1008: Units'). */
    const unguard = guardTaps(entryEl, () => c.dead(), () => current?.view === view && c.shell.sheet === null, (ev, refused, wasHeld) => {
      if (!refused && !wasHeld && ev.composedPath().includes(mf)) {
        const id = slotAt(mf, view.ids, ev.clientX, ev.clientY);
        if (id === undefined) return close();
        view.goTo(id);
      }
      keep();
      setTimeout(() => current?.view === view && c.shell.sheet === null && keep(), 0); // (MathLive moves the focus on its own pointer events)
    });
    const unlend = lend(c.entry, () => c.dead());
    c.picked = null; // R918: a row picked while the view's code loaded (a pick waits for no load) does not stay under it
    untap = () => {
      unguard();
      unlend();
    };
    /** R838: a sheet over the view (Settings, Mode, Find on units) took the keys; once it is gone the focus is the view's again
     *  and a setting changed there shows. R915: the angle unit or the digits changed, whoever changed them (the bar's angle word
     *  too, at once, a sheet still open or not): a result shown or being asked for is asked for again as the line would be (the
     *  digits are in the engine's answer, σ's text and the Home row too); a setting the result is only drawn with (the format,
     *  the decimal mark, the digit groups, the marks) draws it again with no request. The focus comes back once no sheet is up. */
    unwatch = watchSheet(c.shell, asked, () => {
      if (current?.view !== view) return;
      if (was !== asked() && (answered() || view.shown.kind === "working")) void view.evaluate();
      else view.redraw();
      panel.draw();
      if (c.shell.sheet === null) (keep(), (unitPad.model = new UnitPad(unitCells.userSet()))); // R1042: Your keys may have set a cell
    });
    unitPad.on = (e) => {
      view.apply(e);
      if (current?.view === view && e.do !== "find") keep();
    };
    unitPad.other = (c2, key, mods) => {
      // R923: the key's verdict (units/layer.ts); a sheet over the view takes the keys, Settings and Mode open over it (R838)
      let job = unitJob(layerAction(key, mods), !!c2.shell.sheet);
      if (box && ["store", "copy", "menu", "uncertainty"].includes(job)) job = "dead"; // R502: a row's box has no result and no tools
      if (job === "pass") return false;
      if (job === "leave") {
        close();
        return false; // the key does its job
      }
      c2.session.clearModifiers();
      const act: Record<Exclude<UnitJob, "pass" | "leave">, () => unknown> = {
        left: () => view.move(-1), right: () => view.move(1), down: () => view.arrowDown(), up: () => view.arrowUp(),
        esc: () => view.escape() || close(),
        clear: () => view.clear(), // R896
        undo: () => view.undoBy(-1), redo: () => view.undoBy(1), store, paste: () => refusePaste(c2),
        copy: copyResult, // R797: Shift + Select, as a hold on the result
        // R862: the view's tools and Constants over it (a second ☰, Esc or Back closes the sheet: sheetKeys.ts, watchSheet)
        menu: () => unitFind().then((m) => current?.view === view && c2.shell.sheet === null && m.showUnitMenu(c2.shell, index, tools(), constant), () => c2.dead()),
        // R870: the active slot's units with their exact sizes, or the units tip, as a sheet over the view (R838's path; Esc, Back, ×
        // or a second Help close it: sheetKeys.ts, watchSheet). A chunk of its own, and for an empty slot the tip from the tips' chunk
        // (views/tipsHost.ts); the keys pressed while they load wait for them
        help: () => {
          const id = view.activeId;
          lazy(c2, import("./slotHelp.ts").then(async (h) => {
            const m = view.model(id);
            const tip = m && h.wantsTip(m) ? (await import("../views/tipsHost.ts")).tipsText("tips.units") : undefined;
            if (m && current?.view === view && c2.shell.sheet === null) h.showSlotHelp(c2.shell, h.slotHelp(m, id === END, { byId: index.byId, cat, table, tip }));
            else c2.dead();
          }));
        },
        uncertainty: () => {
          const row = c2.session.units.find((r) => r.id === rowId); // R327: the result's row (R1008: Units')
          lazy(c2, import("../views/uncSheet.ts").then((m) => m.showUncertainty(c2, row)));
        },
        dead: () => c2.dead(),
      };
      act[job]();
      if (current?.view === view) keep();
      return true;
    };
    unitPad.model = new UnitPad(unitCells.userSet());
    element.focus();
    up = true;
  } finally {
    if (!up) close(); // (an open that failed or ended early leaves nothing behind: lazy makes it a dead press)
  }
}

/** A tap this near a box is the box's (R1009: farther off, on the formula, goes back to the line). */
const NEAR_PX = 12;

/** R801: the slot whose box holds the point (or is nearest within NEAR_PX), or none. The box is found by geometry (MathLive draws one `.ML__prompt` box per
 *  prompt) but its slot by the model, never by the order of the boxes in the shadow DOM: a stacked layout (a fraction)
 *  draws its boxes bottom to top. The offset MathLive gives at the box's centre lies in the prompt's range or just after
 *  its atom (probe, R801: [start, end + 1]); the slot whose window is nearest to it is the box's. */
function slotAt(mf: MathfieldElement, ids: readonly string[], x: number, y: number): string | undefined {
  const off = (r: DOMRect): number => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  const box = [...(mf.shadowRoot?.querySelectorAll(".ML__prompt") ?? [])]
    .map((b) => b.getBoundingClientRect())
    .filter((r) => off(r) <= NEAR_PX)
    .sort((a, b) => off(a) - off(b))[0];
  const at = box ? mf.getOffsetFromPoint(box.left + box.width / 2, box.top + box.height / 2) : -1;
  const gap = (id: string): number => {
    const r = mf.getPromptRange(id);
    return r ? Math.max(r[0] - at, at - r[1] - 1, 0) : Infinity;
  };
  return at < 0 ? undefined : ids.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}

/** The field's value with its prompts locked: MathLive edits no prompt itself (a tap on it still moves the focus onto the
 *  field, and a tap makes a slot the active one through `slotAt`, R801); setPromptValue still writes. Set once at the start and again when the end slot goes on or off (R349). */
function lockedValue(mf: MathfieldElement, latex: string, ids: readonly string[]): void {
  mf.value = latex;
  for (const id of ids) mf.setPromptState(id, "undefined", true);
}

/** R895: Paste (the key, a system paste) has no place in the view: the notice says why, the view stays. */
const refusePaste = (c: RouteCtx): void => c.withClip((x) => x.refusePaste());

/** The field: read-only, never MathLive's keyboard nor the system keyboard (inputmode none, as the entry line), with
 *  the entry line's macros (chips, ᴇ). The view's element holds the focus (tabindex -1, nothing editable in it, so no system
 *  keyboard) and its capture keydown gives a hardware key to entry/hwkeys.ts unitViewKey, from the field too: keys mode's
 *  places (R1017), then the view's typing (R313, units/typed.ts: letters into the slot), then the keypad's path; a paste (with the notice why, R895), a drop,
 *  a cut and the browser's own text input (an IME) are stopped. MathLive's own beforeinput for setPromptValue is not
 *  trusted and goes through (cancelling it would cancel the write). */
function setUp(mf: MathfieldElement, element: HTMLElement, c: RouteCtx, hw: Hw, typing: HwTyping): void {
  mf.mathVirtualKeyboardPolicy = "manual";
  mf.menuItems = [];
  mf.inlineShortcuts = {};
  mf.macros = c.entry.field?.macros ?? mf.macros; // the entry line's, with ENTRY_MACROS (it is up: entry.ready)
  mf.readOnly = true;
  const enforce = (): void => {
    for (const el of mf.shadowRoot?.querySelectorAll("[inputmode], textarea") ?? []) {
      el.setAttribute("inputmode", "none");
      el.setAttribute("virtualkeyboardpolicy", "manual");
    }
  };
  enforce();
  mf.addEventListener("focusin", enforce);
  element.addEventListener("keydown", (ev) => hw.unitViewKey(ev, c.entry, c.shell.sheet !== null, () => refusePaste(c), typing), { capture: true });
  const stop = (ev: Event): void => {
    if (ev.type === "beforeinput" && !ev.isTrusted) return;
    if (ev.type === "paste") refusePaste(c); // R895: stopped with its reason
    ev.preventDefault();
    ev.stopPropagation();
  };
  for (const type of ["paste", "drop", "cut", "beforeinput"]) element.addEventListener(type, stop, { capture: true });
}

type Hw = typeof import("../entry/hwkeys.ts");
