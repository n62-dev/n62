// SPDX-License-Identifier: GPL-3.0-or-later
// R1016 (owner, 2026-12-12): the keyboard help panel. On a device where keys mode starts (no coarse pointer) the first
// keyboard key opens the whole keyboard over the app, once per device (`hintsSeen`, state/hints.ts), and is not pressed;
// any key or a click closes it, and nothing under it is pressed. `?` (keysMode.ts), the KEYS/TYPE panel's link
// (deskDraw.svelte.ts) and Settings › Help and about › Desktop keys (views/aboutItems.ts) open it again (the last two by the window's `n62keys` event). A
// chord (Ctrl, Cmd, Alt) closes it and stays the browser's or the app's. The drawing is views/keysHelpView.ts. All of it is
// in the field's chunk, so the start and Unit view chunks gain no preload entry. The listeners are on the window in the
// capture phase, put there with the field, before the tips' and the field's own.
import { keysStart } from "../input/deskMode.svelte.ts";
import { openLayer } from "../input/backLayerFront.ts";
import { hintDue, loadHints, markHintSeen } from "../state/hints.ts";
import { drawKeysHelp } from "../views/keysHelpView.ts";

export const KEYS_HELP = "keys.help";

/** Keys that are no press of their own. */
const MODIFIERS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Fn"]);
const chord = (ev: KeyboardEvent): boolean => ev.ctrlKey || ev.metaKey || ev.altKey;

/** Whether the keydown `ev` is the first key that opens the panel: `keysStart`, and the hint still `due`. */
export function opensHelp(ev: KeyboardEvent, where: { readonly keysStart: boolean; readonly due: boolean }): boolean {
  return where.keysStart && where.due && !ev.repeat && !ev.isComposing && !chord(ev) && !MODIFIERS.has(ev.key);
}

/** The open panel: what removes its drawing, and its Back layer. */
let shown: { readonly remove: () => void; readonly release: () => void } | undefined;
/** The caps of the board (deskDraw.svelte.ts). */
let caps: (code: string) => string = (code) => code;

export function closeKeysHelp(): void {
  const s = shown;
  if (!s) return;
  shown = undefined;
  s.remove();
  s.release();
}

export function openKeysHelp(): void {
  // (the Back layer through its front: the layer's code is one of the loads that wait for the engine, R990)
  shown ??= { remove: drawKeysHelp(caps), release: openLayer(closeKeysHelp) };
}

function swallow(ev: Event): void {
  if (ev.cancelable) ev.preventDefault();
  ev.stopPropagation();
  ev.stopImmediatePropagation();
}

let watching = false;
/** Listen for the app's life (once, with the field), and read which hints this device has seen. */
export function watchKeysHelp(capOf: (code: string) => string): void {
  if (watching) return;
  watching = true;
  caps = capOf;
  window.addEventListener("n62keys", openKeysHelp);
  void loadHints(location.search);
  /** The code of the key the panel took: its repeats, while it stays down, are no presses either. */
  let taken: string | undefined;
  /** A pointer went down on the open panel: the click of the press that opened it is not ours. */
  let armed = false;
  window.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (!ev.isTrusted) return;
    if (ev.repeat && ev.code === taken) return swallow(ev);
    taken = undefined;
    if (shown) {
      if (MODIFIERS.has(ev.key)) return;
      if (chord(ev)) return closeKeysHelp();
      swallow(ev);
      if (ev.repeat) return; // (a key held from before it opened)
    } else {
      if (!opensHelp(ev, { keysStart: keysStart(), due: hintDue(KEYS_HELP, true) })) return;
      swallow(ev);
    }
    taken = ev.code;
    if (shown) return closeKeysHelp();
    markHintSeen(KEYS_HELP);
    openKeysHelp();
  }, true);
  window.addEventListener("pointerdown", (ev) => {
    armed = !!shown;
    if (shown) swallow(ev); // (no focus moves, nothing under it sees the press)
  }, true);
  window.addEventListener("click", (ev) => {
    if (!shown) return;
    swallow(ev);
    if (armed) closeKeysHelp();
  }, true);
}
