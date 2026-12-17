// SPDX-License-Identifier: GPL-3.0-or-later
// Settings › Your keys (R4b, docs/05 3.4): one window (R849, the owner 2026-11-22), with a "Keys | Unit pad" switch on top: it opens on the unit
// pad's six cells while the pad is up, else on the keys (owner, 2026-12-15, R1042). On Keys, the bar's slot 2 and the free keys U1–U6 sit in their
// keypad places as a grid of cells (each with its face, its Shift legend and, R821 with its switch on, its Alpha legend; a set key is drawn as any key, an
// empty one is a +); the picked key has a ring and its slots as rows under the grid: Tap, Shift ⇧ and, with the switch on, Alpha α. A tap on a cell, its digit
// 1–6 or the real key on the keypad picks it (route.ts, Sheet.goKey); the window stays open. A slot row opens Find for it (R847: the pick sets the slot and comes
// back here; Places inside Find are Home, CAS, Apps, Menu, Mode and Settings, find/slotPlaces.ts); a set slot has an Empty button on its row, and Clear empties the
// whole key. Under the rows: Your units, the Alpha switch, Reset. On Unit pad the six user cells are the grid, the picked cell's three legs (R24d) its rows, Reset
// unit pad cells under them. The slots are in the stamped store under USER_KEYS (keyboard/userKeys.svelte.ts), the legs under UNIT_PAD_CELLS.
import type { PresetsHost } from "./presetsView.svelte.ts";
import { ownUnitsItem } from "./ownUnitsRow.svelte.ts";
import type { MenuItem, SubMenu } from "../apps/types.ts";
import { appEntry } from "../apps/registry.ts";
import { shellText } from "../i18n/enShell.ts";
import { KeyPick } from "./keyPick.svelte.ts";
import { sheetChunk } from "./sheetView.svelte.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { ClipActions } from "../clipboard/actions.svelte.ts";
import { findText as t, type FindMessageKey } from "../i18n/enFind.ts";
import { legend, t as ui } from "../i18n/index.ts";
import { faceText, keyFace } from "../keyboard/keyFace.ts";
import type { Layer } from "../keyboard/keyboard.ts";
import type { DecimalMark } from "../state/session.svelte.ts";
import { USER_KEY_IDS, USER_LAYERS, type UserKeys } from "../keyboard/userKeys.svelte.ts";
import { CELL_KEYS, LEG_OF, unitCells } from "../units/userCells.svelte.ts";

/** What Settings › Your keys needs from the app: the slots, and Find to pick a slot's content from (App.svelte). */
export interface SettingsEnv extends PresetsHost {
  readonly userKeys?: UserKeys;
  /** The shell also opens a sheet of its own and closes it (R201: the form that makes a unit; absent in tests that pass less). */
  readonly shell?: NonNullable<PresetsHost["shell"]> & Partial<Pick<AppShell, "showMenu" | "closeSheet" | "barSlot" | "setBarSlot">>;
  chooseFor?(id: string, layer: Layer): void;
  /** Settings › Data (R38a, R38b): runs a backup action on the clipboard code, which shows its notice and opens the
   *  restore sheet (App.svelte's withClip: it waits for that code when the sheet opened before it came). */
  data?(run: (c: ClipActions) => void | Promise<void>): void;
  /** Settings › Help and about › Show tips and hints again (R15c4, R882): the overlay over the app (App.svelte). */
  tips?(): void;
}

const MARK: Record<Layer, string> = { primary: "", shift: " ⇧", alpha: " α" }; // (the slot's sign after its name; Find's title says it the same, find/slotPlaces.ts)
/** A unit pad cell's three legs, as the layers that reach them. */
const LAYERS = ["primary", "shift", "alpha"] as const;

/** How many slots hold something, for the section's row. */
export function slotsSet(u: UserKeys): number {
  return USER_KEY_IDS.reduce((n, id) => n + u.layers().filter((l) => u.labelOf(id, l) !== undefined).length, 0);
}

/** The section's rows as they stand now: the Alpha rows only while the switch is on (R821). */
export function yourKeysItems(env: SettingsEnv, mark: () => DecimalMark = () => "point"): MenuItem[] {
  return yourKeysRows(env, mark)();
}

/** The section's rows, built once: the function gives the rows that show now (the level reads it on every draw, so the switch
 *  adds and drops the Alpha rows with the sheet open, R821, and a pick of another key refills the key's rows, R849). `pick`: the key
 *  whose slots show (a window of its own by default). */
function yourKeysRows(env: SettingsEnv, mark: () => DecimalMark = () => "point", pick = new KeyPick()): () => MenuItem[] {
  const u = env.userKeys;
  if (!u) return () => [];
  const cells: MenuItem[] = [...(env.shell?.setBarSlot ? [slotCell(env)] : []), ...USER_KEY_IDS.map((id, i) => keyCell(freeSlots(u, id), pick, id, i + 1))];
  const view = viewRow(pick);
  const pad = padRows(env, pick);
  const own = new Map(USER_KEY_IDS.map((id) => [id, [...USER_LAYERS.map((layer) => slotRow(env, u, id, layer, t(SLOT_LABEL[layer]))), clearRow(u, id)]]));
  const yourUnits = ownUnitsItem(env, mark); // R201
  const under = rows(u);
  return () =>
    pick.view === "pad"
      ? [view, ...pad(), yourUnits]
      : [view, ...cells, ...(own.get(pick.id) ?? []).filter((x) => (x.slot?.layer !== "alpha" || u.alphaLayer) && (x.id !== `${pick.id}:clear` || isSet(u, pick.id))), yourUnits, ...under];
}

const VIEWS = ["keys", "pad"] as const;
const VIEW_LABEL = { keys: "keys.view.keys", pad: "keys.view.pad" } as const;
/** R1042: the choice row over the grid: a tap on a value, or ◀ ▶, shows the free keys or the unit pad's cells; the window stays. */
function viewRow(pick: KeyPick): MenuItem {
  return {
    id: "view",
    label: t("keys.view"),
    top: true,
    keep: true,
    get options() {
      return VIEWS.map((v) => ({ id: v, label: t(VIEW_LABEL[v]), selected: pick.view === v, run: () => void (pick.view = v) }));
    },
    adjust: () => void (pick.view = pick.view === "keys" ? "pad" : "keys"),
  };
}

/** R849: Settings' row Your keys, as one window: the cells in a grid of two columns (the cluster's left two columns), the first key picked each time it opens. */
export function yourKeysSection(env: SettingsEnv, mark: () => DecimalMark = () => "point"): MenuItem {
  const pick = new KeyPick();
  const items = yourKeysRows(env, mark, pick);
  let loaded = false;
  return {
    id: "keys",
    label: t("keys.title"),
    get value() {
      return yourKeysValue(env);
    },
    submenu: {
      title: t("keys.title"),
      get items() {
        return items();
      },
      remember: false,
      at: `${USER_KEY_IDS[0]}:primary`,
      window: { cells: 2 },
      loading: () => (loaded || pick.view !== "pad" ? null : unitCells.restore().then(() => void (loaded = true))),
      onOpen: () => {
        pick.id = USER_KEY_IDS[0] as string;
        pick.view = sheetChunk.pad ? "pad" : "keys";
        void unitCells.restore();
      },
    },
  } satisfies MenuItem & { submenu: SubMenu };
}

/** The legends of the key's stored slots, an Alpha slot kept while its switch is off too (labelOf hides it then): what Clear empties. */
const heldBy = (u: UserKeys, id: string): string[] =>
  USER_LAYERS.flatMap((l) => u.slots(id)[l] ?? []).map((b) => legend(b.label.startsWith("$") ? `$${b.label}` : b.label));
const isSet = (u: UserKeys, id: string): boolean => heldBy(u, id).length > 0;

/** What a cell of the window shows of one key or unit pad cell: per layer its `text` (undefined: empty) and, where the face differs, what is `drawn`. */
interface CellFace {
  readonly id: string;
  text(l: Layer): string | undefined;
  drawn(l: Layer): string | undefined;
  set(): boolean;
  /** The Alpha legend shows. */
  alpha(): boolean;
}

function freeSlots(u: UserKeys, id: string): CellFace {
  const text = (l: Layer): string | undefined => {
    const v = u.labelOf(id, l);
    return v === undefined ? undefined : legend(v);
  };
  return {
    id: `key:${id}`,
    text,
    /** R1037: what the cell draws of a slot: a constant's or unit's symbol (keyboard/keyFace.ts), else `text`; the spoken name keeps the word. */
    drawn: (l) => {
      const b = u.slots(id)[l];
      const v = text(l);
      return b && v !== undefined ? faceText(keyFace(b), v) : v;
    },
    set: () => isSet(u, id),
    alpha: () => u.alphaLayer,
  };
}

/** R1042: a user cell of the unit pad: its three legs, all always there. */
function padLegs(id: string): CellFace {
  const text = (l: Layer): string | undefined => unitCells.textOf(id, LEG_OF[l]);
  return { id: `pad:${id}`, text, drawn: text, set: () => LAYERS.some((l) => text(l) !== undefined), alpha: () => true };
}

/** R849: a free key, or (R1042) a unit pad cell, as a cell of the window: drawn as on the keypad, a tap, its digit or the real key at its place picks it. */
function keyCell(f: CellFace, pick: KeyPick, id: string, n: number): MenuItem {
  return {
    id: f.id,
    cell: true,
    slot: { key: id, layer: "primary" },
    keep: true,
    get label() {
      return f.drawn("primary") ?? "+";
    },
    get keyCell() {
      const [tap, shift, alpha] = [f.text("primary"), f.text("shift"), f.text("alpha")];
      const said = [tap && tap, shift && `${t("keys.shiftWord")} ${shift}`, f.alpha() && alpha ? `${t("keys.alphaWord")} ${alpha}` : undefined].filter((x) => x);
      return { set: f.set(), picked: pick.id === id, shift: f.drawn("shift") ?? "", ...(f.alpha() ? { alpha: f.drawn("alpha") ?? "" } : {}), spoken: [`U${n}`, said.length > 0 ? said.join(", ") : t("keys.emptyKey")].join(", ") };
    },
    run: () => void (pick.id = id),
  };
}

/** R849 (owner, 2026-11-23): the bar's slot 2, above U1–U6 where it sits on the keypad: a tap opens the Slot 2 sheet, whose pick sets the place and
 *  returns here (appsSheet's `back`). */
function slotCell(env: SettingsEnv): MenuItem {
  const place = (): string => {
    const p = env.shell?.barSlot?.() ?? "cas";
    return ui(p === "cas" || p === "units" ? `view.${p}` : appEntry(p).name);
  };
  return {
    id: "slot2",
    cell: true,
    wide: true,
    keep: true,
    label: shellText("apps.slot"),
    get value() {
      return place();
    },
    run: () => {
      const shell = env.shell as AppShell | undefined; // (the app's shell: a test's fake has no sheet and opens nothing)
      const back = shell?.sheet;
      // (the sheet model's chunk is in already, Settings is a sheet: shell.svelte.ts SLOT_SHEET is the id the status line knows the sheet by)
      if (shell && back) void import("./sheet.svelte.ts").then((m) => void (shell.sheet === back && (shell.sheet = m.appsSheet(shell, "apps:slot", true, back))));
    },
  };
}

/** R849: Clear U3 (a row under the key's slot rows, only while the key holds something, its Alpha slot included): empties every slot of the key, asking once
 *  with the legends that go ("Clear U3: nCr, nPr?"), as Reset all does. */
function clearRow(u: UserKeys, id: string): MenuItem {
  const name = `U${USER_KEY_IDS.indexOf(id) + 1}`;
  return {
    id: `${id}:clear`,
    label: t("keys.clear", { name }),
    keep: true,
    get confirm() {
      return { cell: "", label: t("keys.clear.armed", { name, what: heldBy(u, id).join(", ") }), note: t("keys.clear.note", { name }) };
    },
    run: () => u.reset(id),
  };
}

/** R848: the one builder of a slot's row (Settings › Your keys' list, and a free key's own sheet below): `label` names the row, its
 *  value is the slot's legend or "Empty", it opens Find for the slot (R847: the sheet under it stays, as Find's parent) and a set slot
 *  has an Empty button. Its id is `<key>:<layer>`; `slot` lets a free key pressed over the sheet go to the row (Sheet.goKey). */
export function slotRow(env: SettingsEnv, u: UserKeys, id: string, layer: Layer, label: string): MenuItem {
  return {
    id: `${id}:${layer}`,
    label,
    get value() {
      const l = u.labelOf(id, layer);
      return l === undefined ? t("keys.empty") : legend(l);
    },
    slot: { key: id, layer },
    opens: true,
    keep: true,
    get options() {
      return u.labelOf(id, layer) === undefined ? undefined : [{ id: "empty", label: t("keys.empty"), spoken: t("keys.emptyDo"), selected: false, run: () => u.reset(id, layer) }];
    },
    run: () => env.chooseFor?.(id, layer),
  };
}

/** The row names of a free key's own sheet and R849's window under its grid: Tap, Shift ⇧, Alpha α. */
const SLOT_LABEL: Record<Layer, FindMessageKey> = { primary: "keys.tap", shift: "keys.shiftSlot", alpha: "keys.alphaSlot" };

/** R848: a free key's slot rows, named by their layer (Tap, Shift ⇧ and, with R821's switch on, Alpha α): the layers that show now. */
function keySlotRows(env: SettingsEnv, id: string): MenuItem[] {
  const u = env.userKeys;
  return u ? u.layers().map((layer) => slotRow(env, u, id, layer, t(SLOT_LABEL[layer]))) : [];
}

/** R848 (docs/05 3.4): a press on an empty free key opens that key's own sheet, titled `U3`, with its slot rows (keySlotRows); the row of
 *  the layer pressed is lit (Alpha is the tap's row while the switch is off: an empty Alpha slot is the tap, docs/04 5.1). A row opens
 *  Find for the slot with this sheet as its parent (Back returns here, a pick lands on the keypad). */
export function showKey(shell: AppShell, env: SettingsEnv, slot: { id: string; layer: Layer }): void {
  const u = env.userKeys;
  if (!u) return;
  const layer = u.layers().includes(slot.layer) ? slot.layer : "primary";
  shell.showMenu(t("slot.title", { name: `U${USER_KEY_IDS.indexOf(slot.id) + 1}` }), keySlotRows(env, slot.id), { remember: false, at: `${slot.id}:${layer}` });
}

function rows(u: UserKeys): MenuItem[] {
  return [
    {
      // R821 (owner, 2026-11-20): the third layer is a switch, a tick row as Key pop-ups (modeSheet.ts); the sheet stays
      id: "alphalayer",
      label: t("keys.alpha"),
      hint: t("keys.alpha.hint"),
      keep: true,
      kind: "switch",
      get selected() {
        return u.alphaLayer;
      },
      run: () => u.setAlphaLayer(!u.alphaLayer),
    },
    {
      id: "reset",
      label: t("keys.reset"),
      keep: true,
      get confirm() {
        return asks(RESET_KEYS, USER_KEY_IDS.flatMap((id, i) => u.layers().filter((l) => u.labelOf(id, l) !== undefined).map((l) => `U${i + 1}${MARK[l]}`)));
      },
      run: () => u.resetShown(),
    },
  ];
}

/** R857 (owner, 2026-11-22): a reset that clears many slots asks once (MenuItem.confirm, R281): its armed label, and a note
 *  that names the slots that go (`names`); one slot's Empty or Back to the default does not ask. */
function asks(keys: readonly [armed: FindMessageKey, none: FindMessageKey, one: FindMessageKey, many: FindMessageKey], names: readonly string[]): NonNullable<MenuItem["confirm"]> {
  const [armed, none, one, many] = keys;
  return { cell: "", label: t(armed), note: t(names.length === 0 ? none : names.length === 1 ? one : many, { n: String(names.length), names: names.join(", ") }) };
}
const RESET_KEYS = ["keys.reset.armed", "keys.reset.none", "keys.reset.note1", "keys.reset.note"] as const;
const RESET_CELLS = ["keys.resetCells.armed", "keys.resetCells.none", "keys.resetCells.note1", "keys.resetCells.note"] as const;

/** The section's value: how many slots are set. */
export function yourKeysValue(env: SettingsEnv): string {
  const n = env.userKeys ? slotsSet(env.userKeys) : 0;
  return n === 0 ? t("keys.none") : t("keys.some", { n: String(n) });
}

/** R1042: the rows of the Unit pad view (R24d): the six cells, the picked cell's tap, flick up (Shift) and flick down (Alpha), and the reset. A leg's
 *  level: Find on units (the pick sets it and comes back to the window), back to its default, or empty. */
function padRows(env: SettingsEnv, pick: KeyPick): () => MenuItem[] {
  const leg = (key: string, n: number, layer: Layer): MenuItem => {
    const l = LEG_OF[layer];
    return {
      id: `${key}:${layer}`,
      label: t(LEG_LABEL[layer]),
      get value() {
        return unitCells.textOf(key, l) ?? t("keys.empty");
      },
      slot: { key, layer },
      submenu: {
        title: `U${n}${MARK[layer]}`,
        items: [
          // (`keep`: the sheet stays under Find as its parent, find/finder.ts)
          { id: "find", label: t("keys.find"), opens: true, keep: true, run: () => env.chooseFor?.(`${CELL_PREFIX}${key}`, layer) },
          { id: "default", label: t("keys.default"), keep: true, run: () => unitCells.reset(key, l) },
          { id: "empty", label: t("keys.emptyDo"), keep: true, run: () => unitCells.set(key, l, null) },
        ],
      },
    };
  };
  const cells = CELL_KEYS.map((key, i) => keyCell(padLegs(key), pick, key, i + 1));
  const legs = new Map(CELL_KEYS.map((key, i) => [key, LAYERS.map((layer) => leg(key, i + 1, layer))]));
  const reset: MenuItem = {
    id: "resetcells",
    label: t("keys.resetCells"),
    keep: true,
    get confirm() {
      return asks(RESET_CELLS, CELL_KEYS.flatMap((key, i) => LAYERS.filter((l) => unitCells.isSet(key, LEG_OF[l])).map((l) => `U${i + 1}${MARK[l]}`)));
    },
    run: () => unitCells.reset(),
  };
  return () => [...cells, ...(legs.get(pick.id) ?? []), reset];
}

const LEG_LABEL: Record<Layer, FindMessageKey> = { primary: "keys.tap", shift: "keys.flickUp", alpha: "keys.flickDown" };

/** `chooseFor`'s id for a unit pad cell: "cell:u1" (the free keys' own ids are "u1" …). */
const CELL_PREFIX = "cell:";
