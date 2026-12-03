// SPDX-License-Identifier: GPL-3.0-or-later
// R847: the places a free key's slot can hold, as rows of Find when it is opened for a slot (find/finder.ts showFind): Home, CAS,
// Apps, Menu, Mode, Settings. A pick sets the slot to that place; Find's categories end with them (the Places category) and the
// letters typed match their names. The same Specials and labels Settings › Your keys offered in the level of its own (R4b).
import type { MenuItem } from "../apps/types.ts";
import { findText as t } from "../i18n/enFind.ts";
import { t as tr } from "../i18n/index.ts";
import { shellText } from "../i18n/enShell.ts";
import type { Layer, Special } from "../keyboard/keyboard.ts";
import { USER_KEY_IDS, type UserKeys } from "../keyboard/userKeys.svelte.ts";

/** What a slot is called: the key's number and the layer's sign: `U1`, `U1 ⇧`, `U1 α` (Find's title; Your keys' rows say it the same). */
export function slotName(id: string, layer: Layer): string {
  return `U${USER_KEY_IDS.indexOf(id) + 1}${layer === "primary" ? "" : layer === "shift" ? " ⇧" : " α"}`;
}

const PLACES: readonly { name: Special; label: () => string }[] = [
  { name: "home", label: () => tr("view.home") },
  { name: "cas", label: () => tr("view.cas") },
  { name: "apps", label: () => shellText("apps.title") },
  { name: "menu", label: () => t("keys.menu") },
  { name: "mode", label: () => tr("mode.title") },
  { name: "settings", label: () => tr("key.settings") },
];

/** The rows (ids `place:<special>`), each setting `slot` of `userKeys` to its place. */
export function placeRows(userKeys: UserKeys, id: string, layer: Layer): MenuItem[] {
  return PLACES.map((p) => ({ id: `place:${p.name}`, label: p.label(), run: () => userKeys.set(id, layer, { label: p.label(), action: { special: p.name } }) }));
}

/** The rows whose name starts with `q`, or one of whose words does (case-insensitive). */
export function placeHits(rows: readonly MenuItem[], q: string): MenuItem[] {
  const f = q.trim().toLowerCase();
  if (f === "") return [];
  return rows.filter((r) => r.label.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(f)));
}
