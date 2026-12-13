// SPDX-License-Identifier: GPL-3.0-or-later
// R882: the words of the one-time hints (views/hintRegistry.ts names the keys). A table of its own, loaded with the hints'
// chunk (views/hintHost.ts), so the start chunk does not carry it. English only so far.
export const enHints = {
  "fold.swipe": "Swipe down on the line to fold the keypad.",
  "fold.swipe.sub": "Swipe up, or tap ⌃, to bring the keys back.",
  "keys.help": "Your keyboard is the keypad",
  "keys.help.sub": "Any key or a click closes this.",
} as const;

export type HintKey = keyof typeof enHints;

export function hintsText(key: HintKey): string {
  return enHints[key];
}
