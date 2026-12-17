// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery's Home shots: the keypad layers, Home's states and palettes, the update line and the second tab's note.
import type { Page } from "@playwright/test";
import { tap, touch } from "../test/helpers.ts";
import { foldShots } from "./fold.ts";
import { popShots } from "./keypop.ts";
import { defineTwo, doneCount, longList, settle, someHistory, type Shot } from "./shot.ts";

/** The keypad layers, results mode, the row swipe and the six keys (R146). */
export function homeLayerShots(): Shot[] {
  return [
  // ---- keypad layers (on an empty Home)
  { id: "home-empty", group: "Home", title: "Home, empty", setup: async () => {} },
  // R284: the engine-failed note (the wasm did not load): why, and Reload
  { id: "engine-failed", group: "Home", title: "Engine failed: the note says why and offers Reload", setup: (p) => p.evaluate(() => { window.n62.session.engineFailure = "load"; window.n62.session.engineState = "failed"; }) },
  { id: "layer-shift", group: "Keypad layers", title: "Shift layer", setup: (p) => tap(p, ["shift"]) },
  { id: "layer-alpha", group: "Keypad layers", title: "Alpha layer (a key with no letter keeps the tap's colour, R728)", setup: (p) => tap(p, ["alpha"]) },
  { id: "layer-cas", group: "Keypad layers", title: "CAS keypad: the letter line in lower case (R728)", setup: (p) => tap(p, ["@cas"]) },
  { id: "layer-alpha-lock", group: "Keypad layers", title: "Alpha lock (capitals)", setup: (p) => tap(p, ["alpha", "alpha"]) },
  { id: "layer-lower-lock", group: "Keypad layers", title: "Lower-case lock", setup: (p) => tap(p, ["shift", "alpha", "alpha"]) },
  { id: "layer-alpha-cas", group: "Keypad layers", title: "Alpha layer in CAS (lower case)", setup: (p) => tap(p, ["@cas", "alpha"]) },
  { id: "layer-shift-alpha", group: "Keypad layers", title: "Shift then Alpha (lower case)", setup: (p) => tap(p, ["shift", "alpha"]) },
  ...popShots(), // R162
  ...foldShots(someHistory, defineTwo), // R53, R928
  // R743: the last row 30 % out to the left, the finger still down: the red strip says Delete (dimmed, not yet armed)
  { id: "row-swipe-30", group: "History rows (R743)", title: "A row 30 % out to the left: the red strip says Delete, dimmed until it is past 40 %", setup: async (p) => {
    await someHistory(p);
    const row = p.locator("article.item[data-status]").last();
    await row.waitFor();
    await p.waitForFunction(() => [...document.querySelectorAll("article.item[data-status]")].at(-1)?.hasAttribute("data-gestures"), undefined, { timeout: 15_000 });
    const width = (await row.boundingBox())?.width ?? 0;
    const f = await touch(p, row);
    await f.move(-0.3 * width, 0, 8);
    await p.locator('[data-testid="swipe-del"]:visible').waitFor();
    await p.waitForTimeout(150);
  } },
  // ---- R146: rows 0–2 (Help | Esc, Undo | Redo, Copy | Paste; on Shift Settings | Clear, ⇤ | ⇥), N62 Light and Dark
  ...([[360, 740], [412, 915]] as const).flatMap(([width, height]) => [false, true].map((on) => ({ id: `sixkeys-${width}${on ? "-shift" : ""}`, group: "The six keys (R146)",
    title: `Rows 0–2 at ${width} × ${height}, Shift ${on ? "on" : "off"}`, viewport: { width, height }, element: ".pad", setup: (p: Page) => tap(p, on ? ["shift"] : []) }))),
  ];
}

/** Home with history, typing, the menu, the sheets and Mode. */
export function homeStateShots(): Shot[] {
  return [
  // ---- Home
  { id: "home-history", group: "Home", title: "Home with history", setup: someHistory },
  {
    id: "home-comma",
    group: "Home",
    title: "Home with the decimal comma (R57): the . key shows , and the , key shows ;, the result 1,5 ÷ 2 = 0,75 drawn with the comma",
    setup: async (p) => {
      await p.evaluate(() => window.n62.session.setDecimalMark("comma"));
      await tap(p, ["d1", "dot", "d5", "div", "d2", "enter"]);
      await p.locator('[data-status="done"]').first().waitFor();
      await tap(p, ["d3", "dot", "d2", "mul", "d4"]);
    },
  },
  {
    id: "home-typing",
    group: "Home",
    title: "Home, typing a fraction",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["d1", "d2", "div", "d5", "right", "add", "d2"]);
      await settle(p);
    },
  },
  // R98: the note row after Clear history and after ☰ Delete of a row (Undo or a tap on it brings the rows back)
  { id: "home-cleared", group: "Home", title: "Home after Clear history (R98): the note row", setup: async (p) => { await someHistory(p); await tap(p, ["shift", "esc"]); await p.getByTestId("undo-note").waitFor(); } },
  { id: "home-deleted", group: "Home", title: "Home after Delete of a row (R98): the note under the rows that stay", setup: async (p) => { await someHistory(p); await p.evaluate(() => window.n62.session.removeItem(window.n62.session.items[0]!)); await p.getByTestId("undo-note").waitFor(); } },
  { id: "home-picked", group: "Home", title: "Home, a history row picked with ▲ (its buttons over the empty line, R3)", setup: async (p) => { await someHistory(p); await tap(p, ["up", "up"]); } },
  {
    id: "home-menu",
    group: "Home",
    title: "Home, ☰ open: the History menu, row 1 Delete the last row (R879)",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["@menu"]);
      await p.getByTestId("menu").waitFor();
    },
  },
  { id: "home-menu-empty", group: "Home", title: "Home, ☰ with an empty history: five dead rows and the line that says why (R879)", setup: async (p) => { await tap(p, ["@menu"]); await p.getByTestId("menu").waitFor(); } },
  {
    id: "home-apps",
    group: "Home",
    title: "Apps list",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["@place"]);
    },
  },
  {
    id: "home-sheet-long",
    group: "Home",
    title: "A long list on the sheet (scroll cue, item count)",
    setup: async (p) => {
      await someHistory(p);
      await longList(p);
    },
  },
  {
    id: "home-sheet-filter",
    group: "Home",
    title: "A long list filtered by letters (H, E)",
    setup: async (p) => {
      await someHistory(p);
      await longList(p);
      await tap(p, ["cos", "frac"]);
    },
  },
  { id: "home-lists", group: "Home", title: "Shift + 7, the list sheet (R330): the list functions as rows 1 to 7, then the stored list x as row 8", setup: async (p) => { await p.evaluate(() => window.n62.entry.set("\\left\\{9.81,9.79,9.83\\right\\}\\blacktriangleright x")); await tap(p, ["enter"]); await doneCount(p, 1); await tap(p, ["shift", "d7"]); await p.locator('[data-id="list:x"]').waitFor(); } },
  {
    id: "home-mode",
    group: "Home",
    title: "Settings › Mode (the STD 12 ▾ chip) over the keypad: Preset, buttons for Angle, Format and Entry, Digits with its list",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["@mode"]);
    },
  },
  {
    id: "home-mode-digits",
    group: "Home",
    title: "Settings › Mode › Significant digits (current value marked): nine rows fit over the keypad",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["@mode"]);
      await p.getByRole("menuitem", { name: "4 Significant digits" }).tap(); // the 4 key is under the sheet
    },
  },
  {
    id: "home-mode-small",
    group: "Small phone (360 × 740)",
    title: "Settings › Mode over the keypad: Preset, buttons for Angle, Format and Entry, Digits with its list",
    viewport: { width: 360, height: 740 },
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["@mode"]);
    },
  },
  {
    id: "home-tmpl-small",
    group: "Small phone (360 × 740)",
    title: "Tmpl palette over the keypad, no scroll",
    viewport: { width: 360, height: 740 },
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["tmpl"]);
    },
  },
  ];
}

/** The palettes over the keypad: Tmpl, relations, symbols, Chars. */
export function homePaletteShots(): Shot[] {
  return [
  {
    id: "home-tmpl",
    group: "Home",
    title: "Tmpl palette over the keypad (R10, R21a): the title, the cell's name and × on the hint line",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["tmpl", "down", "down", "down", "right", "right"]);
    },
  },
  {
    id: "home-relations",
    group: "Home",
    title: "Shift + 6 palette (R18, R21a): each cell drawn over the key that picks it",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["shift", "d6", "down", "right"]);
    },
  },
  {
    id: "home-symbols",
    group: "Home",
    title: "Shift + 9 palette (R18, R110): symbols and Greek, 8 × 3, and % in a fourth row (ours), over the keypad",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["shift", "d9", "down", "down", "down"]);
    },
  },
  {
    id: "home-symbols-small",
    group: "Small phone (360 × 740)",
    title: "Shift + 9 palette with the % row (R110), no scroll",
    viewport: { width: 360, height: 740 },
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["shift", "d9", "down", "down", "down"]);
    },
  },
  {
    id: "home-chars",
    group: "Home",
    title: "Shift + Vars, Chars (R725): 46 cells in 10 columns over the view, each with its digit; the keypad's digit keys stay uncovered",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["shift", "vars", "down", "down", "down", "right", "right"]);
    },
  },
  {
    id: "home-chars-small",
    group: "Small phone (360 × 740)",
    title: "Chars (R725) on the small phone: ten cells across 360 px",
    viewport: { width: 360, height: 740 },
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["shift", "vars", "down", "down", "down", "down"]);
    },
  },
  ];
}

/** The update line (A49) and the second tab's note (R111). */
export function homeTailShots(): Shot[] {
  const shots: Shot[] = [];
  // A49: the update line, in the status line (a new version of the web build waits for Restart).
  shots.push({
    id: "home-update-line",
    group: "Update line (A49)",
    title: "Home, a new version is ready: the status line with its Restart button",
    setup: async (p) => {
      await someHistory(p);
      await p.evaluate(async () => {
        const url = "/src/state/updateOffer.svelte.ts";
        ((await import(/* @vite-ignore */ url)) as typeof import("../src/state/updateOffer.svelte.ts")).updateOffer.restart = () => {};
      });
    },
  });

  // R111: the second tab's note, two lines and Use here, at the small phone.
  shots.push({
    id: "home-writer-note-small",
    group: "Small phone (360 × 740)",
    title: "The second tab's note: open in another tab, nothing done here is kept, Use here (R111)",
    viewport: { width: 360, height: 740 },
    setup: async (p) => {
      await someHistory(p);
      await p.evaluate(async () => {
        const url = "/src/state/handOver.ts";
        return ((await import(/* @vite-ignore */ url)) as typeof import("../src/state/handOver.ts")).startHandOver(false, () => {}, () => {});
      });
      await p.getByTestId("writer-note").waitFor();
    },
  });
  return shots;
}
