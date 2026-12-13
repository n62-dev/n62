// SPDX-License-Identifier: GPL-3.0-or-later
// R930 (a start-chunk cut): the Apps sheet's and the ☰ Menu's rows and titles, out of AppShell (apps/shell.svelte.ts). The shell
// builds a sheet only once the sheet's model is in (openSheet waits for it, R151), so these ride in the model's chunk
// (views/sheet.svelte.ts imports them) and nothing waits longer than before. R979: the model passes its Sheet class in (`S`),
// so this file imports views/sheet.svelte.ts for its types only and the two make no import cycle.
import { t } from "../i18n/index.ts";
import { shellText } from "../i18n/enShell.ts";
import type { Sheet } from "../views/sheet.svelte.ts";
import { APPS, appEntry, isHomePlace, placeGlyph, type BarSlot } from "./registry.ts";
import type { AppShell } from "./shell.svelte.ts";
import type { MenuItem } from "./types.ts";

/** R979: the sheet model's Sheet class, passed in by the model (views/sheet.svelte.ts appsSheet, menuSheet). */
export type SheetClass = typeof Sheet;

/** Apps key: the Apps sheet (1 Home, 2 CAS, then the apps, then Units at 5, R1008: picked from either sheet it takes slot 2 and opens). `slot` (R782, a second tap on the current slot-2 place): the same
 *  sheet titled "Slot 2", where a pick puts that place in slot 2 and opens it, Home's row is dead and the CAS row puts CAS back. `back` (R849,
 *  Settings › Your keys' slot 2 cell): the sheet it was opened from; a pick only sets the slot and returns to it. */
export const appsSheet = (S: SheetClass, shell: AppShell, id: string, slot: boolean, back?: Sheet): Sheet => {
  const sheet = new S(id, shellText(slot ? "apps.slot" : "apps.title"), () =>
    (["home", "cas", ...APPS.map((a) => a.id), "units"] as const).map((p) => ({
      id: p,
      label: t(isHomePlace(p) ? `view.${p}` : appEntry(p).name),
      glyph: placeGlyph(p),
      disabled: slot && p === "home",
      selected: slot ? shell.barSlot?.() === p : undefined,
      run: () => {
        if (slot || p === "units") shell.setBarSlot?.(p as BarSlot); // R1008: Units takes slot 2 from the Apps sheet too
        if (back) shell.sheet = back; // R849: from Settings › Your keys: the pick sets the slot and Settings stays open
        else if (isHomePlace(p)) shell.goTo?.(p);
        else void shell.open(p);
      },
    })),
  );
  if (back) sheet.toParent = () => void (shell.sheet = back); // R849: Back, ◀ and Esc return to it
  return sheet;
};

/** The open view's own Menu items (Home/CAS: the copy actions), or the pointer row (R83). Settings is the Settings › button in the
 *  title row (R145), not a row. */
export function menuItems(shell: AppShell): readonly MenuItem[] {
  const own = shell.app === null ? shell.homeMenu?.() : shell.instance?.menu?.(shell.view);
  if (!own || own.length === 0) return shell.code?.pointer(shell) ?? [];
  return own.every((r) => r.slotRow) ? [...own, ...(shell.code?.pointer(shell) ?? [])] : own; // R261: Symb's Clear keeps the pointer
}

/** Menu key: the open view's menu, titled with the view whose Menu it is and that view's icon. */
export function menuSheet(S: SheetClass, shell: AppShell, at?: string): Sheet {
  const v = shell.app === null ? (shell.homeView?.() ?? "home") : shell.view;
  const home = shell.app === null; // R879: Home's and CAS's ☰ is the History menu (its rows act on the history); an empty history says why they are dead
  const note = home ? () => shell.clip?.emptyNote?.() : undefined; // (both come from the clip chunk, whose texts stay out of the start chunk and this one)
  return new S(`menu:${home ? "home" : `${shell.app}:${shell.view}`}`, home ? (shell.clip?.menuTitle?.() ?? "") : shellText("menu.title", { view: t(`view.${v}`) }), () => menuItems(shell), { icon: v, at, settings: shell.toSettings, ...(note && { note }) });
}
