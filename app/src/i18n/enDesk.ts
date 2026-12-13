// SPDX-License-Identifier: GPL-3.0-or-later
// R1015: the words of the desktop keys' panel over the round pad (keyboard/deskDraw.svelte.ts). A table of its own, loaded
// with the field, so the start chunk does not carry it. `{h}` … `{l}` are the board's own caps at the h j k l places.
export const enDesk = {
  "desk.keys": "KEYS",
  "desk.type": "TYPE",
  "desk.keys.shift": "⇧ + key: top left",
  "desk.keys.move": "{h} {j} {k} {l} move",
  "desk.keys.tab": "Tab: type a name",
  "desk.type.hint": "Keys type as they are",
  "desk.type.back": "Esc or Tab: keys",
} as const;
