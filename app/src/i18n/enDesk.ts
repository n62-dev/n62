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
  "desk.help": "Keys",
  // R1016: the keyboard help panel (views/keysHelpView.ts); its title and closing line are the hint's (enHints.ts)
  "desk.cap.tab": "Tab",
  "desk.cap.caps": "Caps",
  "desk.cap.enter": "Enter",
  "desk.cap.shift": "Shift",
  "desk.map.type": "type mode",
  "desk.map.shift": "Shift layer",
  "desk.map.free": "free",
  "desk.map.symb": "Symb",
  "desk.map.plot": "Plot",
  "desk.map.num": "Num",
  "desk.map.units": "Units app",
  "desk.map.lead": "Each key presses the keypad key at its place. Shift + a key: its Shift layer (top right). A typed * ( ) ^ ! % / = < > + types itself.",
  "desk.map.move": "{h} {j} {k} {l}: the arrows.",
  "desk.map.modes": "Tab: type mode, for names. Esc or Tab: back to keys. ? shows this again.",
  "desk.map.dashed": "Dashed keys type their character.",
} as const;
