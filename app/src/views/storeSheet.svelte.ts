// SPDX-License-Identifier: GPL-3.0-or-later
// The store sheet (R281, sd-3 of docs/archive/store-design.md, design A): Store ▶ puts `value ▶` on the line and opens
// "Store in": the letters A–Z as a grid, a filled one with its value and mark, then the user's other names, newest
// first. A tap on a free letter types its name after the ▶ and presses Enter (the one store path: parser, engine, a
// history row); a tap on a filled name arms it (`5 · again?`) and a second tap stores; any other press disarms
// (route.ts). Letters typed filter, and Enter stores the typed name, a new one too; Esc leaves `value ▶` on the line.
// It takes letters, so it stays above the keypad (docs/05 3.1): Alpha and a letter key still type as on the G2.
// In the chunk of Vars' code (find/finder.ts re-exports it; App.svelte openStore).
import type { MenuItem } from "../apps/types.ts";
import type { UserName } from "../engine/defs.ts";
import { NAME_COLUMNS, NAME_LETTERS, nameItems, nameLatex, nameRow } from "../find/names.svelte.ts";
import { parseText } from "../i18n/enParser.ts";
import { storeText as t } from "../i18n/enStore.ts";
import { STORE_ARROW } from "../keyboard/keyboard.ts";
import { engineOf, latexOf } from "../engine/nameRegistry.ts";
import { storeRefusal } from "../input/parseTables.ts";
import { typedName } from "../render/home.ts";
import { markText, noDigit } from "../state/displayMode.ts";
import type { HistoryItem, Session } from "../state/session.svelte.ts";
import { NAME_FIELD } from "./nameField.ts";
import { Sheet, type Level } from "./sheet.svelte.ts";

/** The store sheet's id (route.ts reads its keys by it). */
export const STORE_SHEET = "store";

/** F625: how long the free test may take before the line says so. */
const SLOW_MS = 300;

/** What the sheet needs from App: the session's names, and the one store path (the name after ▶, then Enter). */
export interface StoreEnv {
  readonly shell: { sheet: Sheet | null };
  readonly session: Session;
  /** Types `latex` (a name) at the cursor, after the ▶, and presses Enter. */
  store(latex: string): void;
  /** R740: the keypad is folded: the sheet ends with New name…, which brings the keys up. */
  folded(): boolean;
  /** New name… was tapped: the keys come up (the sheet stays, its filter ready for the letters). */
  newName(): void;
}

/** What is stored, as the title shows it: a row's result with its mark (`≈ 0.333333333333`), else the line's text
 *  before the ▶ (`7`, not worked out yet: no mark), which comes with the clipboard's plain-text code (a chunk of its own:
 *  imported here, the unit view, which loads this chunk too, would name it). Empty: nothing to show. R301: a row whose
 *  chip went onto a line with text before it (`2+` then Store ▶ on the row of 5) stores the line, so the title reads it
 *  (`2+5`), not the row. */
export function storedText(session: Session, row: HistoryItem | undefined, line: string): string | Promise<string> {
  const at = line.lastIndexOf(STORE_ARROW);
  const before = at < 0 ? line : line.slice(0, at);
  if (row?.status === "done" && before.slice(0, Math.max(before.lastIndexOf("\\res{"), 0)).trim() === "") {
    const mark = session.mark(row);
    if (noDigit(mark)) return "⚠";
    const text = session.display(row).text;
    return mark ? `${markText(mark)} ${text}` : text;
  }
  return import("../clipboard/plaintext.ts").then((m) => m.entryText(before, session.decimalComma ? { decimalComma: true } : {}).trim(), () => "");
}

/** R804: the stored name that `typed` equals as it is drawn (`e` for `e_`, R357: `ΔT` for `DeltaT`), else undefined. An engine name
 *  typed in ASCII is no stored name's (`DeltaT` beside ΔT is its own name, G393). The one rule for the line the store types
 *  (typedLatex) and for the question Enter asks (the sheet's `typed`). */
export function findHeld(typed: string, names: readonly UserName[]): UserName | undefined {
  return names.find((u) => typedName(u.name) === typed);
}

/** The name the store types for `typed` (letters, Greek letters and digits from the filter, or a stored name as drawn): one Latin
 *  letter as its key types it (e and i become e_ and i_ in the parser, as typed), a stored name as Vars inserts it, a display the
 *  registry pairs with another engine name (ΔT DeltaT, G393) as that pair draws it, else the display as the registry draws one
 *  (R357, latexOf: `rate`, `A1`, `ΔT` \operatorname{\Delta T}, `ΔT_1` \operatorname{\Delta T}_{1}, `α` \alpha). */
export function typedLatex(typed: string, names: readonly UserName[]): string {
  if (/^[A-Za-z]$/u.test(typed)) return typed;
  const n = findHeld(typed, names);
  if (n) return nameLatex(n.name);
  const engine = engineOf(typed);
  return engine !== undefined && engine !== typed ? nameLatex(engine) : latexOf(typed);
}

/** F625: the line's reason for a new name, from the allocation Enter runs (Calc.allocate: the registry, N62's tables, then
 *  Giac's free test in the worker): "" free, the parser's refusal, "checking…" once it is slow; undefined while not yet
 *  slow. Asked once for each name of the sheet. A test that fails says nothing against the name: Enter will tell. */
function newNameReason(calc: Session["calc"]): (name: string) => string | undefined {
  const got = new Map<string, string | undefined>();
  let answers = $state(0);
  const put = (name: string, line: string): void => {
    got.set(name, line);
    answers += 1;
  };
  const ask = (name: string): void => {
    const slow = setTimeout(() => put(name, t("store.checking", { name })), SLOW_MS);
    void calc
      .allocate(name)
      .then(
        (a) => ("refused" in a ? parseText(a.refused.key, { name: a.refused.name }) : ""),
        () => "",
      )
      .then((line) => (clearTimeout(slow), put(name, line)));
  };
  return (name) => {
    void answers; // drawn again when an answer comes
    if (!got.has(name)) {
      got.set(name, undefined);
      queueMicrotask(() => ask(name)); // (read while the sheet draws: nothing may change state here)
    }
    return got.get(name);
  };
}

/** Opens "Store in" for `stored` (storedText; a text still to come is put in the title when it comes). */
export function showStore(env: StoreEnv, stored: string | Promise<string>): void {
  const { session } = env;
  /** The title's value (a state: a text that comes later is in the question of a filled name too). */
  const shown = $state({ value: typeof stored === "string" ? stored : "" });
  const ctx = () => session.displayContext();
  const store = (latex: string): MenuItem => ({ id: "typed", label: "", run: () => env.store(latex) });
  /** A stored name: its value with its mark (Vars' look, nameRow), and the question before it is replaced. */
  const filled = (n: UserName, cell: boolean): MenuItem => {
    const name = typedName(n.name);
    const row = nameRow(n, ctx(), `name:${n.name}`, cell);
    // the value as the cell shows it, its mark kept (principle 3: an ≈ value never reads as exact in the question)
    const held = row.value ?? "";
    /** What it holds, as Vars' line under the list writes it: `A = 5`, `A ≈ 0.333333333333`, `f(…)`. */
    const what = n.kind === "fn" ? `${name}(…)` : `${name} ${held}`;
    return {
      ...row,
      // R804: the line says Enter only when this name is the one typed (Enter runs the typed name, whatever was tapped), else Tap
      confirm: { cell: t("store.again", { value: held }), note: findHeld(env.shell.sheet?.level.filter ?? "", [n]) ? (shown.value ? t("store.holdsTypedWith", { what, with: shown.value }) : t("store.holdsTyped", { what })) : shown.value ? t("store.holdsWith", { name, what, with: shown.value }) : t("store.holds", { name, what }) },
      run: () => env.store(typedLatex(name, [n])),
    };
  };
  const free = (letter: string): MenuItem => ({ id: `name:${letter}`, label: letter, cell: true, preview: t("store.free", { name: letter }), run: () => env.store(letter) });
  /** R740: folded, a last row that brings the keys up for a longer name (the grid has no room for it); unfolded the keys are there. */
  const fresh: MenuItem = { id: "new", label: t("store.new"), keep: true, run: () => env.newName() };
  const heldBy = (typed: string): UserName | undefined => findHeld(typed, session.userNames);
  const items = (): MenuItem[] => [...nameItems(session.userNames, filled, free), ...(env.folded() ? [fresh] : [])];
  const firstFree = NAME_LETTERS.find((l) => !session.userNames.some((n) => n.name === l));
  const reasonOf = newNameReason(session.calc);
  /** F625: the line as last drawn, kept while a name's test has not answered and is not yet slow (no flash). */
  let line: string | undefined;
  const typedLine = (f: string): string | undefined => {
    // R804f1: a name the parser refuses at Enter shows its reason now (the same words), not "is free"
    const refused = storeRefusal(f);
    if (refused) return parseText(...refused);
    if (heldBy(f)) return t("store.typedHeld", { name: f });
    // one letter is always a name's (D, E, I too: Enter never asks Giac about it)
    const reason = [...f].length === 1 ? "" : reasonOf(f);
    if (reason === undefined) return line;
    return reason || (shown.value ? t("store.typedFreeWith", { name: f, with: shown.value }) : t("store.typedFree", { name: f }));
  };
  const sheet = new Sheet(STORE_SHEET, shown.value ? t("store.title", { value: shown.value }) : t("store.titleBare"), items, {
    cells: NAME_COLUMNS,
    filterable: true,
    nameField: NAME_FIELD, // R357
    remember: false,
    at: `name:${firstFree ?? "A"}`,
    // R804: a typed name that is stored is that name's own item, so Enter asks as a tap does (Sheet.enter); a free one stores at once
    typed: (name) => {
      const n = heldBy(name);
      return n ? filled(n, NAME_LETTERS.includes(n.name)) : store(typedLatex(name, session.userNames));
    },
    note: () => {
      const f = env.shell.sheet?.level.filter ?? "";
      return (line = f === "" ? undefined : typedLine(f));
    },
  });
  env.shell.sheet = sheet;
  if (typeof stored !== "string")
    void stored.then((v) => {
      shown.value = v;
      if (v) (sheet.levels[0] as Level).title = t("store.title", { value: v });
    });
}
