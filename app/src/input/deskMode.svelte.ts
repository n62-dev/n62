// SPDX-License-Identifier: GPL-3.0-or-later
// R1014 (decisions.md "Owner answers 2026-12-12", desktop keys): what a key of the keyboard does. `keys`: it presses the
// keypad key at its place (keyboard/keysMode.ts); `type`: it types its own character (names). Tab switches, and a physical
// Esc's last step goes back to `keys`. desk-1: a session starts in `keys` where no coarse pointer exists (a desktop or a
// laptop) and in `type` on a touch device with a keyboard, or where nothing can tell. Never stored.

export type DeskMode = "keys" | "type";

/** desk-1: keys mode is where a session starts: a device without a coarse pointer. */
export const keysStart = (): boolean => typeof matchMedia === "function" && !matchMedia("(any-pointer: coarse)").matches;

export const desk = $state<{ mode: DeskMode }>({ mode: keysStart() ? "keys" : "type" });
