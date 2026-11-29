// SPDX-License-Identifier: GPL-3.0-or-later
// Vars and Memory (R4b, docs/04 3.4 and 5.1): Find on the user's variables and functions, the live items of the
// session's names (stored ones included once the engine has read its log). Vars lists them and inserts one; Shift +
// Math, Memory, lists the same: a tap or Enter on a name copies its full value (R815), a swipe or Shift + ⌫ deletes it (R813, R814),
// the last row clears all (Enter twice). A hold on a row of either copies the value too. In Find's lazy chunk. No
// index is needed: the live items go through rank.ts's search over an empty index.
import type { MenuItem } from "../apps/types.ts";
import type { UserName } from "../engine/defs.ts";
import type { ClipActions } from "../clipboard/actions.svelte.ts"; // (type only: the clipboard code is not part of Find's chunk)
import type { EntryController } from "../entry/controller.ts";
import { findText as t } from "../i18n/enFind.ts";
import { memoryText } from "../i18n/enMemory.ts";
import { decimalFromString, ZERO_VALUE } from "../engine/format.ts";
import { LETTER_NAMES } from "../engine/standIns.ts";
import { homeResultToLatex, typedName } from "../render/home.ts";
import { markFor, markText, type DisplayContext, type NumericResult } from "../state/displayMode.ts";
import type { Session } from "../state/session.svelte.ts";
import { symbol } from "../units/padCells.ts";
import { OWN_PREFIX } from "../units/factors.ts";
import type { UnitDef } from "../units/ownRecord.ts";
import { Sheet, type Chip, type Level } from "../views/sheet.svelte.ts";
import type { FindIndex } from "./finder.ts";
import { entriesOf, restoreDefs, type LoggedDef } from "./undoDefs.ts";
import { functionInsert, prepare, search } from "./rank.ts";
import type { FindItem } from "./types.ts";

const NO_INDEX = { items: [] };

/** What an item inserts: a variable as the name the keys would type, a function as a call with the cursor in its
 *  argument, as `\operatorname` whatever the name's length: the parser reads it as a call and the box model as a name
 *  that owns its pair (R117: a one-letter `p\left(#0\right)` was a letter and a plain pair, so ⌫ left p3, p·3). R258: a
 *  value is drawn as one letter when the keys type it so (`A`, `x_1`, `k_B`, a Greek letter, which home.ts draws with a
 *  command); any other name (`rate`, `g0`, `beam_w`) goes in as `\operatorname{rate}`, one name, never r·a·t·e. */
function insertOf(n: UserName): string {
  // R260f1: a function e_ or i_ (the letters' stand-ins, R67) goes in as the letter typed, `\operatorname{e}` as a
  // one-letter p; the parser reads it back as e_'s call while the session lists e_ as a function
  if (n.kind !== "var") return functionInsert(`fn:${Object.values(LETTER_NAMES).includes(n.name) ? typedName(n.name) : n.name}`);
  return nameLatex(n.name);
}

/** Memory (R4b): purge these names from the engine and its definitions log. The list drops them at once, then reads
 *  the log again (a purge that failed brings a name back). R314: first their log entries are kept as the session's
 *  Undo copy (`copy`, one level: a later delete replaces it). Here, not in Session, since G785 (the start chunk's room). */
/** R314: what the last delete or Clear all took out of the definitions log, one level, in memory only (a relaunch or a backup
 *  never holds it). It is dropped by the next Enter on the line, as Clear history's Undo is: an input newer than the copy's
 *  `seen` row. A module's, not Session's, so the start chunk holds none of it. */
let copy = $state.raw<{ session: Session; rows: readonly LoggedDef[]; seen: number; replaced?: true } | null>(null);
const newest = (s: Session): number => Math.max(0, ...[...s.home, ...s.cas].filter((i) => i.status !== "note").map((i) => i.id));
/** The Undo copy of `session` while it holds: nothing was entered since it was taken. */
export function undoCopy(session: Session): readonly LoggedDef[] | null {
  return copy && copy.session === session && newest(session) <= copy.seen ? copy.rows : null;
}

/** R816: the Undo copy of `session` holds the old entry of a name a Paste replaced (its row says "replaced", its Undo goes back over the new value). */
const wasReplaced = (session: Session): boolean => undoCopy(session) !== null && copy?.replaced === true;

/** R816: `n` stores `latex` (a pasted number as the keys type it) as `latex ▶ n`, the one store path (Session.submit, as Enter on that line
 *  sends it: a history row, the engine, the log). The name's old entry is kept first as the Undo copy (R314), whose `seen` takes the new
 *  row in, so the copy lasts until the next Enter. False: nothing was sent (a job runs). A store that does not end done drops the copy. */
async function replace(session: Session, n: UserName, latex: string): Promise<boolean> {
  let rows: LoggedDef[] = [];
  try {
    rows = await entriesOf(session.calc.engine, [n.name]);
  } catch {
    /* no copy: the replace goes on */
  }
  const job = session.submit(`${latex}\\blacktriangleright ${nameLatex(n.name)}`);
  if (!job) return false;
  const seen = newest(session);
  if (rows.length) copy = { session, rows, seen, replaced: true };
  await job;
  const row = [...session.home, ...session.cas].find((i) => i.id === seen);
  if (row?.status !== "done" && copy?.seen === seen) copy = null;
  await session.refreshNames();
  return true;
}

export function forget(session: Session, names: readonly string[]): Promise<void> {
  if (names.length === 0) return Promise.resolve();
  const gone = new Set(names);
  session.userNames = session.userNames.filter((u) => !gone.has(u.name));
  deleting = deleting.then(() => take(session, names)); // one after the other: each keeps its own entries before its purge
  return deleting;
}
let deleting: Promise<void> = Promise.resolve();

async function take(session: Session, names: readonly string[]): Promise<void> {
  let rows: LoggedDef[] = [];
  try {
    rows = await entriesOf(session.calc.engine, names);
  } catch {
    /* no copy: the delete goes on */
  }
  try {
    await session.calc.home(`purge(${names.join(",")})`, session.settings);
  } catch {
    /* cancelled or the engine restarted: the names are read again below */
  }
  await session.refreshNames();
  const live = new Set(session.userNames.map((u) => u.name));
  const kept = rows.filter((r) => !live.has(r.entry.name)); // a purge that failed took nothing
  if (kept.length) copy = { session, rows: kept, seen: newest(session) };
}

/** R314: Memory's Undo: the entries of the last delete go back (the engine stores them again, the log takes them at their
 *  old places) unless the name was defined since; the copy is dropped either way. `taken`: names left as they are. */
export async function undoForget(session: Session): Promise<{ back: string[]; taken: string[] }> {
  const rows = undoCopy(session);
  if (!rows) return { back: [], taken: [] };
  const over = wasReplaced(session); // R816
  copy = null;
  let back: string[] = [];
  try {
    back = await restoreDefs(session.calc.engine, rows, over);
  } catch {
    copy = { session, rows, seen: newest(session), ...(over ? { replaced: true as const } : {}) }; // cancelled or the engine restarted: the copy stays for another try
    return { back: [], taken: [] };
  }
  await session.refreshNames();
  return { back, taken: rows.map((r) => r.entry.name).filter((n) => !back.includes(n)) };
}

/** A variable's name as the line takes it (R258; the store sheet types it after ▶, R281). R337: a stand-in e_ or i_ (R67)
 *  as the letter the keys type, which the parser reads back as the stand-in (`e_` itself would be e with an empty subscript). */
export function nameLatex(name: string): string {
  if (Object.values(LETTER_NAMES).includes(name)) return typedName(name);
  const drawn = homeResultToLatex(name);
  return /^[A-Za-z](_[A-Za-z0-9]*)?$/.test(name) || drawn.startsWith("\\") ? drawn : `\\operatorname{${name.replace(/_/g, "\\_")}}`;
}

/** A name as a Find live item (types.ts: kind `var` or `userfn`). Its value text is searched too (`desc`). R260: titled
 *  as typed (`beta_` β, render/home.ts typedName), found by both; the stored name stays first, which a pick reads. */
export function liveItem(n: UserName): FindItem {
  const desc = n.desc ?? n.preview;
  const typed = typedName(n.name);
  const names = typed === n.name ? [n.name] : [n.name, typed];
  return { id: `${n.kind === "fn" ? "userfn" : "var"}:${n.name}`, kind: n.kind === "fn" ? "userfn" : "var", names, title: typed, ...(desc ? { desc } : {}), tier: 0, insert: insertOf(n) };
}

/** A unit slot as text for a line under a name: the symbols of its units, `·` between factors, `/` before the ones below the
 *  ÷, `^p` for a power (`m·s^2`, `km^2/h`). */
function slotText(of: UnitDef["of"]): string {
  const per = of.per ?? of.tokens.length;
  const one = (t: UnitDef["of"]["tokens"][number]): string => `${t.prefix === undefined ? "" : symbol(t.prefix)}${symbol(t.unit)}${t.power === undefined || t.power === "1" ? "" : `^${t.power}`}`;
  const top = of.tokens.slice(0, per).map(one).join("·");
  const below = of.tokens.slice(per).map(one).join("·");
  return below ? `${top}/${below}` : top;
}

/** G234: a unit of your own as a Find item of kind `unit` (a live item, as the variables are): under its own id (OWN_PREFIX +
 *  name, as every stored token has it), found by its name, with `factor of` as its line (`201.168 m`). It has no `insert`:
 *  a unit goes in a unit slot, not on the line (units/find.ts pickActions reads the id). */
export function ownUnitItem(d: UnitDef): FindItem {
  return { id: `unit:${OWN_PREFIX}${d.name}`, kind: "unit", names: [d.name], title: d.name, desc: `${d.factor} ${slotText(d.of)}`, tier: 0, insert: "" };
}

/** G234: Find's index with your units added as items (a unit slot's Find searches them beside Find's own; units/open.ts
 *  calls it with the stored definitions once the store is read). Without definitions the index itself, so nothing is copied. */
export function withOwnUnits(index: FindIndex, defs: readonly UnitDef[]): FindIndex {
  if (defs.length === 0) return index;
  const own = prepare(defs.map(ownUnitItem));
  const prepared = { items: [...index.prepared.items, ...own.items] };
  const items = [...index.items, ...own.items.map((p) => p.item)];
  return { prepared, items, byId: new Map(items.map((it) => [it.id, it])) };
}

/** A stored value's mark (S53f1): the one rule the history uses (displayMode.ts markFor), worked out for the text that is
 *  drawn: the preview was fixed when the value was stored, so the context is STD at the preview's own significant digits
 *  (Digits or FIX now do not change it). A name with facts (a float, an inexact value) gets its mark from them; a preview
 *  that is not one decimal (a list, a complex) has no value to read, so the facts alone say it is not exact (`approximate`:
 *  ≈ or ⚠, never `=`). A name without facts holds an exact value: the mark the engine noted when it was stored (`mark`);
 *  a name of a log stored before that shows none. */
function markOfName(n: UserName, ctx: DisplayContext): string {
  if (!n.facts) return n.mark ?? "";
  const re = decimalFromString(n.preview.toLowerCase());
  const own: DisplayContext = { ...ctx, format: "std", digits: re ? Math.max(1, re.digits.length) : ctx.digits };
  const r: NumericResult = { facts: n.facts, ...(re ? { value: { re, im: ZERO_VALUE } } : { approximate: true }) };
  const m = markFor(r, undefined, own);
  return m ? markText(m) : "";
}

/** The value of a variable with its mark, as the history draws a result (`≈ 0.333333333333`). */
export function valueOf(n: UserName, ctx: DisplayContext): string {
  const mark = markOfName(n, ctx);
  return mark ? `${mark} ${n.preview}` : n.preview;
}

/** Details under the list: `A = 5`, `A ≈ 0.333333333333`, or a function with its comment. */
export function previewOf(n: UserName, ctx: DisplayContext): string {
  const typed = typedName(n.name);
  return n.kind === "fn" ? `${typed}(…)${n.desc ? ` · ${n.desc}` : ""}` : `${typed} ${valueOf(n, ctx)}${n.desc ? ` · ${n.desc}` : ""}`;
}

/** The letter grid's columns (Vars and the store sheet, R282): 26 letters in four rows (the mockup's six columns take five,
 *  which do not fit above the keypad at 360 × 740 with the title and the line under the grid; fit.spec.ts). */
export const NAME_COLUMNS = 7;
/** The letters the grid holds, in order: a stored name of one of them is a cell, any other name a row after the grid. */
export const NAME_LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** The row or cell of a stored name as Vars and the store sheet draw it (R282, one look): the name as typed, its value
 *  with its mark, the details line, a tag for what it holds (R818); `cell`: a cell of the grid. Each sheet adds what a tap does. */
export function nameRow(n: UserName, ctx: DisplayContext, id: string, cell: boolean): MenuItem {
  return { id, label: typedName(n.name), value: n.kind === "fn" ? t("memory.fn") : valueOf(n, ctx), preview: previewOf(n, ctx), ...(n.shape ? { tag: t(`tag.${n.shape}`) } : {}), ...(cell ? { cell: true as const } : {}), run: () => {} };
}

/** The names as a sheet's items (R282): the letters A–Z as the grid, a stored one drawn by `row` (with its value and mark),
 *  a free one by `free`; then the other names, newest first. R819, `only`: just the cells of the stored names (a filter chip is on). */
export function nameItems(names: readonly UserName[], row: (n: UserName, cell: boolean) => MenuItem, free: (letter: string) => MenuItem, only = false): MenuItem[] {
  const byName = new Map(names.map((n) => [n.name, n]));
  const cells = NAME_LETTERS.flatMap((l) => {
    const n = byName.get(l);
    return n ? [row(n, true)] : only ? [] : [free(l)];
  });
  const rest = names.filter((n) => !NAME_LETTERS.includes(n.name)).sort((a, b) => b.time - a.time);
  return [...cells, ...rest.map((n) => row(n, false))];
}

/** R819: the kinds a chip filters by, in the order the chips come (R818's shapes). */
const KINDS = ["list", "matrix", "complex", "function", "unit"] as const;

/** R819: the chips of `names`: All and one per kind some name has; none when the names are of one kind only (a plain number is a kind
 *  here: only lists, or only plain numbers, leave nothing to filter). */
function chipsOf(names: readonly UserName[]): Chip[] {
  const has = new Set(names.map((n) => n.shape ?? ""));
  if (has.size < 2) return [];
  const one = (id: string, label: string): Chip => ({ id, label, spoken: t("chip.spoken", { label }) });
  return [one("", t("chip.all")), ...KINDS.filter((k) => has.has(k)).map((k) => one(k, t(`chip.${k}`)))];
}

/** Whether the clear-all row was pressed once (it clears on the second Enter). Reactive, so the row redraws. */
const ui = $state({ armed: false, note: "" });

/** Vars (`memory` false) or Memory (true) as a sheet above the keypad, its keys those of Find (route.ts, sheetKeys.ts). */
export function showNames(shell: { sheet: Sheet | null }, entry: EntryController, session: Session, memory: boolean, withClip?: (run: (c: ClipActions) => void) => void): void {
  ui.armed = false;
  ui.note = "";
  const stored = (): readonly UserName[] => session.userNames;
  /** R819: the level the chips sit on (set below, once the sheet is made). */
  let me: Level | undefined;
  /** The names the chosen chip keeps (all of them under All): what the list, the grid and the search show. */
  const names = (): readonly UserName[] => {
    const kind = me?.chosen ?? "";
    return kind === "" ? stored() : stored().filter((n) => n.shape === kind);
  };
  /** After a deletion: the hits are read again and the highlight stays on a row. */
  const settle = (): void => {
    const level = shell.sheet?.level;
    if (!level) return;
    level.refresh();
    level.highlight = Math.min(level.highlight, level.items.length - 1);
  };
  /** R815: the name's full value on the clipboard (the clipboard code loads first, the keys pressed meanwhile are not held). */
  const copy = withClip && ((n: UserName): void => withClip((c) => void c.copyName(n.name)));
  /** Memory's swipe and Shift + ⌫ (R813, R814): the name goes (the Undo row comes once the entries are kept). */
  const remove = (n: UserName): void => {
    ui.armed = false;
    ui.note = "";
    void forget(session, [n.name]).then(settle);
    settle();
  };
  /** A tap or Enter: Memory copies the value (R815; the sheet and the name stay), Vars inserts the name. */
  const run = (n: UserName): void => {
    if (!memory) return entry.run({ kind: "insert", latex: insertOf(n) });
    ui.armed = false;
    ui.note = "";
    copy?.(n);
  };
  /** R816: the replace Paste asked about (the pasted number's LaTeX and text, for the row `id`); it is asked while the sheet has that row
   *  armed (Sheet.armed: any other press disarms it, sheetKeys.ts). */
  let asked: { id: string; name: string; latex: string; text: string } | null = null;
  const asks = (id: string): boolean => asked?.id === id && shell.sheet?.armed === id;
  /** R816: Paste on a name: the first press reads the clipboard and arms the row's question, the second (`again`) stores. */
  const paste = (n: UserName, id: string) => async (again: boolean, read: () => Promise<{ latex: string; text: string } | null>): Promise<boolean | void> => {
    if (again && asked?.id === id) {
      const { latex } = asked;
      asked = null;
      ui.armed = false;
      ui.note = "";
      const ok = await replace(session, n, latex);
      settle();
      const level = shell.sheet?.level;
      const at = level ? level.items.findIndex((x) => x.id === id) : -1;
      if (level && at >= 0) level.highlight = at; // (the replaced name is the newest now: its row moves to the top)
      return ok;
    }
    const num = await read();
    const sheet = shell.sheet;
    if (!num || !sheet || sheet.level.current?.id !== id) return; // refused (said), or the sheet moved on while it read
    ui.armed = false;
    asked = { id, name: typedName(n.name), ...num };
    sheet.armed = id;
  };
  const row = (n: UserName, cell = false): MenuItem => {
    const base = nameRow(n, session.displayContext(), liveItem(n).id, cell);
    const mine = memory && n.kind === "var";
    const what = `${typedName(n.name)} ${valueOf(n, session.displayContext())}`;
    return {
      ...base,
      ...(memory ? { keep: true, swipe: () => remove(n) } : {}),
      ...(copy ? { copy: () => copy(n) } : {}),
      ...(mine ? { paste: paste(n, base.id) } : {}),
      run: () => run(n),
      // R816: while Paste asks, the row is the question
      get label() {
        return mine && asks(base.id) ? memoryText("memory.replace", { what, with: asked?.text ?? "" }) : base.label;
      },
    };
  };
  /** Vars' grid (R282): a free letter is not a name, but a tap on it puts the letter on the line, as typing it would. */
  const free = (letter: string): MenuItem => ({
    id: `name:${letter}`,
    label: letter,
    cell: true,
    preview: t("vars.free", { name: letter }),
    run: () => entry.run({ kind: "insert", latex: letter }),
  });
  /** Vars: the grid of letters with their values, then the other names; Memory: every name newest first, then Clear all, then Undo (R314). */
  const listed = (): MenuItem[] => (memory ? [...all(), ...(names().length ? [clearAll] : []), ...undoRow()] : nameItems(names(), row, free, (me?.chosen ?? "") !== ""));
  const newest = (): string | undefined => {
    const last = [...names()].sort((a, b) => b.time - a.time)[0];
    return last && liveItem(last).id;
  };
  const clearAll: MenuItem = {
    id: "clearall",
    get label() {
      return ui.armed ? t("memory.sure", { n: String(names().length) }) : t("memory.clear");
    },
    keep: true,
    run: () => {
      if (!ui.armed) ui.armed = true;
      else {
        ui.armed = false;
        ui.note = "";
        void forget(session, names().map((n) => n.name)).then(settle);
        settle();
      }
    },
  };
  /** R314: the row under the names after a delete: Undo, with what it brings back; after an Undo that found a name taken,
   *  the note saying so (a tap clears it). The next Enter on the line drops the copy (undoCopy). */
  const undoRow = (): MenuItem[] => {
    const rows = undoCopy(session);
    const label = ui.note || (rows ? (rows.length === 1 ? memoryText(wasReplaced(session) ? "memory.replaced1" : "memory.undo1", { name: typedName(rows[0]!.entry.name) }) : memoryText("memory.undoN", { n: String(rows.length) })) : "");
    if (!label) return [];
    return [
      {
        id: "undo",
        label,
        keep: true,
        run: () => {
          if (ui.note) ui.note = "";
          else void undoForget(session).then((r) => ((ui.note = r.taken.length ? memoryText("memory.taken", { names: r.taken.map(typedName).join(", ") }) : ""), settle()));
          settle();
        },
      },
    ];
  };
  /** Newest definition first (the empty query shows what was just stored). */
  const all = (): MenuItem[] => [...names()].sort((a, b) => b.time - a.time).map((n) => row(n));
  const found = (q: string): MenuItem[] => {
    const by = new Map(names().map((n) => [n.name, n]));
    return search(NO_INDEX, q, { live: names().map(liveItem) }).flatMap((h) => {
      const n = by.get(h.item.names[0] ?? "");
      return n ? [row(n)] : [];
    });
  };
  // Vars opens on the newest name, as before; its filter is Find's search over the names (the hits are rows, the grid is for the empty query)
  shell.sheet = new Sheet("find", t(memory ? "memory.title" : "vars.title"), listed, {
    search: found,
    chips: () => chipsOf(stored()),
    remember: false,
    // R800: a digit key only highlights a Memory row (Enter copies it); it never copies a name or arms Clear all
    ...(memory ? { digitPick: "highlight" as const, note: () => (asked && asks(asked.id) ? memoryText("memory.replaceNote", { name: asked.name }) : undefined) } : { cells: NAME_COLUMNS, ...(newest() ? { at: newest() as string } : {}) }),
  });
  me = shell.sheet.level;
}
