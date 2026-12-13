// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery's desktop keys views (R1015): the wide layout with a keyboard in use, keys mode and type mode. (The gallery's
// context is a touch device, so its keyboard starts in type mode: Tab goes to keys mode.)
import type { Page } from "@playwright/test";
import { doneCount, settle, someHistory, type Shot } from "./shot.ts";

/** Some rows, then the keyboard: the keys, in the mode `tab` leaves. */
async function typed(p: Page, keys: readonly string[]): Promise<void> {
  await someHistory(p);
  await doneCount(p, 3);
  await p.evaluate(() => window.n62.entry.focus());
  for (const k of keys) await p.keyboard.press(k);
  await p.getByTestId("desk-panel").waitFor();
  await settle(p);
}

export const deskShots = (): Shot[] => [
  { id: "desk-wide", group: "Desktop keys", title: "R1015: the wide layout, keys mode: each key's keyboard key in its corner, the panel on the round pad", viewport: { width: 1366, height: 768 }, setup: (p) => typed(p, ["Tab", "Digit2", "KeyI", "KeyA"]) },
  { id: "desk-keys", group: "Desktop keys", title: "R1015: keys mode on a phone with a keyboard: the block caret", setup: (p) => typed(p, ["Tab", "Digit2", "KeyI", "KeyA"]) },
  { id: "desk-type", group: "Desktop keys", title: "R1015: type mode: the corners muted, the panel says TYPE", setup: (p) => typed(p, ["a", "b"]) },
];
