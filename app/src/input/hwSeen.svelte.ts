// SPDX-License-Identifier: GPL-3.0-or-later
// R783: whether a hardware keyboard is in use now. A physical key (a trusted keydown) turns it on, a touch on a keypad key
// turns it off. While it is on, the bar shows the ⇧ α badge with the keys up too (views/StatusLine.svelte): with a keyboard
// the fingers are off the keys, which then do not show Shift's or Alpha's state under a thumb. R1015: the flag also draws
// keys mode on the keypad (keyboard/deskDraw.svelte.ts), which turns it on at the start where no coarse pointer exists.

export const hw = $state({ keys: false });

/** Listen on the window for the app's life (capture, so MathLive's own handling cannot hide a key). */
export function watchHw(): void {
  addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.isTrusted) hw.keys = true;
  }, true);
  addEventListener("pointerdown", (e: PointerEvent) => {
    // (a touch on the badge itself must not take it from under the finger: only a key's touch counts)
    if (e.pointerType === "touch" && (e.target as Element | null)?.closest?.("[data-key]")) hw.keys = false;
  }, true);
}
