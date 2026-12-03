// SPDX-License-Identifier: GPL-3.0-or-later
// Settings › Your keys (R4b, docs/05 3.4, docs/archive/mockups/settings.html section 3 frame 4): the free keys U1–U6 with their
// Shift and (R821, with its switch on) Alpha layers, twelve or eighteen slots. A row per slot opens Find for it (R847: the pick sets the slot; Places inside Find
// are Home, CAS, Apps, Menu, Mode and Settings, find/slotPlaces.ts); a set slot has an Empty button on its row. Pressing a free key while the list is open highlights its
// row (route.ts, Sheet.goKey). The slots are in the stamped store under USER_KEYS (keyboard/userKeys.svelte.ts).
import type { PresetsHost } from "./presetsView.svelte.ts";
import { ownUnitsItem } from "./ownUnitsRow.svelte.ts";
import type { MenuItem } from "../apps/types.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { ClipActions } from "../clipboard/actions.svelte.ts";
import { findText as t, type FindMessageKey } from "../i18n/enFind.ts";
import { legend } from "../i18n/index.ts";
import type { Layer } from "../keyboard/keyboard.ts";
import type { DecimalMark } from "../state/session.svelte.ts";
import { USER_KEY_IDS, USER_LAYERS, type UserKeys } from "../keyboard/userKeys.svelte.ts";
import { CELL_KEYS, LEG_OF, unitCells } from "../units/userCells.svelte.ts";

/** What Settings › Your keys needs from the app: the slots, and Find to pick a slot's content from (App.svelte). */
export interface SettingsEnv extends PresetsHost {
  readonly userKeys?: UserKeys;
  /** The shell also opens a sheet of its own and closes it (R201: the form that makes a unit; absent in tests that pass less). */
  readonly shell?: NonNullable<PresetsHost["shell"]> & Partial<Pick<AppShell, "showMenu" | "closeSheet">>;
  chooseFor?(id: string, layer: Layer): void;
  /** Settings › Data (R38a, R38b): runs a backup action on the clipboard code, which shows its notice and opens the
   *  restore sheet (App.svelte's withClip: it waits for that code when the sheet opened before it came). */
  data?(run: (c: ClipActions) => void | Promise<void>): void;
  /** Settings › Help and about › Show the first-start tips (R15c4): the overlay over the app (App.svelte). */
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
 *  adds and drops the Alpha rows with the sheet open, R821). */
export function yourKeysRows(env: SettingsEnv, mark: () => DecimalMark = () => "point"): () => MenuItem[] {
  const u = env.userKeys;
  if (!u) return () => [];
  const all = rows(env, u, mark);
  return () => all.filter((x) => x.slot?.layer !== "alpha" || u.alphaLayer);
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
export function keySlotRows(env: SettingsEnv, id: string): MenuItem[] {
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

function rows(env: SettingsEnv, u: UserKeys, mark: () => DecimalMark): MenuItem[] {
  const slot = (id: string, n: number, layer: Layer): MenuItem => slotRow(env, u, id, layer, `U${n}${MARK[layer]}`);
  return [
    ...USER_KEY_IDS.flatMap((id, i) => USER_LAYERS.map((layer) => slot(id, i + 1, layer))),
    unitCellsItem(env),
    ownUnitsItem(env, mark), // R201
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

/** Settings › Your keys › Unit pad cells (R24d): the user cells of the unit pad, U1–U6 with a tap, a flick up (Shift) and a
 *  flick down (Alpha), eighteen legs. A leg's level: Find on units (the pick sets it), back to its default, or empty.
 *  The legs are in the stamped store under UNIT_PAD_CELLS (units/userCells.svelte.ts); pressing a free key goes to its row. */
function unitCellsItem(env: SettingsEnv): MenuItem {
  const leg = (key: string, n: number, layer: Layer): MenuItem => {
    const name = `U${n}${MARK[layer]}`;
    const l = LEG_OF[layer];
    return {
      id: `${key}:${layer}`,
      label: name,
      get value() {
        return unitCells.textOf(key, l) ?? t("keys.empty");
      },
      slot: { key, layer },
      submenu: {
        title: name,
        items: [
          { id: "find", label: t("keys.find"), opens: true, run: () => env.chooseFor?.(`${CELL_PREFIX}${key}`, layer) },
          { id: "default", label: t("keys.default"), keep: true, run: () => unitCells.reset(key, l) },
          { id: "empty", label: t("keys.emptyDo"), keep: true, run: () => unitCells.set(key, l, null) },
        ],
      },
    };
  };
  let loaded = false;
  return {
    id: "unitcells",
    label: t("keys.unitCells"),
    get value() {
      return unitCells.count() === 0 ? t("keys.none") : t("keys.some", { n: String(unitCells.count()) });
    },
    submenu: {
      title: t("keys.unitCells"),
      loading: () => (loaded ? null : unitCells.restore().then(() => void (loaded = true))),
      items: [
        ...CELL_KEYS.flatMap((key, i) => LAYERS.map((layer) => leg(key, i + 1, layer))),
        {
          id: "reset",
          label: t("keys.resetCells"),
          keep: true,
          get confirm() {
            return asks(RESET_CELLS, CELL_KEYS.flatMap((key, i) => LAYERS.filter((l) => unitCells.isSet(key, LEG_OF[l])).map((l) => `U${i + 1}${MARK[l]}`)));
          },
          run: () => unitCells.reset(),
        },
      ],
    },
  };
}

/** `chooseFor`'s id for a unit pad cell: "cell:u1" (the free keys' own ids are "u1" …). */
export const CELL_PREFIX = "cell:";
