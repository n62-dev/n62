// SPDX-License-Identifier: GPL-3.0-or-later
// The sheet's view (Sheet.svelte with sheetFit.ts) is its own chunk (R46): it only draws an open sheet. main.ts fetches
// it when idle after the keypad is drawn; a key that opens a sheet before it is in waits for it (App.svelte).
// R91: the code that only runs with a sheet or a palette open (the keys' reading, sheetKeys.ts, and the palette cells,
// tmplSheet.ts) comes in the same load, so the start chunk does not carry it. R151: the sheet's model (sheet.svelte.ts)
// is a lazy chunk too; the shell waits for it when a sheet opens before it is in (loadSheetModel).

import { lazyOnce } from "../lazyOnce.ts";
import type { UnitPad } from "../units/pad.ts";

type SheetComponent = (typeof import("./Sheet.svelte"))["default"];
type PlaceComponent = (typeof import("./UnitPlace.svelte"))["default"];
type SheetModel = typeof import("./sheet.svelte.ts");

/** `C` is null until the chunk is in. `keys` and `palette` (R91: the sheet's keys, sheetKeys.ts, and the palette cells,
 *  tmplSheet.ts) come with it and are set before it; a sheet is open only after that, but a long press
 *  can open a sheet before. `pad` (R24b): the unit pad's cells while it is up on the keys, set by units/padView; the keypad
 *  draws and routes through it. `units` (R707): the bar's segment that names the unit view, set while the view is open (units/open.ts; its code stays in the units chunk). `model` (R151): the sheet's model, sheet.svelte.ts (loadSheetModel), in before `C`.
 *  (Module objects and class instances are not proxied by $state, so they stay whole.) */
export const sheetChunk: { C: SheetComponent | null; model: SheetModel | null; keys: typeof import("./sheetKeys.ts") | null; palette: typeof import("./tmplSheet.ts") | null; pad: UnitPad | null; units: PlaceComponent | null } = $state({
  C: null,
  model: null,
  keys: null,
  palette: null,
  pad: null,
  units: null,
});

/** The sheet's model alone (R151): what the shell needs to open a sheet; the view draws it once loadSheetView is in.
 *  A failed load is tried again by a later open (lazyOnce). */
export const loadSheetModel: () => Promise<SheetModel> = lazyOnce(() => import("./sheet.svelte.ts").then((m) => (sheetChunk.model = m)));

/** The view, the sheet's keys and the palette cells, with the model; a failed load is tried again by a later open. */
export const loadSheetView: () => Promise<void> = lazyOnce(() =>
  Promise.all([import("./Sheet.svelte"), import("./sheetKeys.ts"), import("./tmplSheet.ts"), loadSheetModel()]).then(([m, keys, palette]) => {
    sheetChunk.keys = keys;
    sheetChunk.palette = palette;
    sheetChunk.C = m.default;
  }),
);
