// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery's Settings and sheet shots: Settings and its levels (R49, R927), the presets in Mode (R89), the first-start tips (R15c4).
import type { Page } from "@playwright/test";
import { tap } from "../test/helpers.ts";
import { tapRowGap } from "./looks.ts";
import { settle, someHistory, type Shot } from "./shot.ts";

/** R49, R927: Settings (the root, ⚙) and each of its levels, at the small phone and the Fairphone 6 (380 px over the maths rows). */
export function settingsShots(): Shot[] {
  const levels = [
    { id: "", title: "Settings (R49, R927): the root, Mode its row 1, the top cluster live", keys: [] },
    { id: "-appearance", title: "Settings › Appearance (R50e): Theme with its dots, Brightness, High contrast, Plain keys, Key shadows (R156) and Key pop-ups (R163)", keys: ["d2"] },
    { id: "-theme", title: "Settings › Appearance › Theme (R875: Settings and Appearance are crumb buttons, Theme is text): the five families with their dots (a pick keeps the sheet open)", keys: ["d2", "enter"] },
    { id: "-numbers", title: "Settings › Numbers: the Decimal mark (R57), the Fmt cycle (its hint under Standard) and Decimals in Fixed", keys: ["d3"] },
    { id: "-vibration", title: "Settings › Key vibration, switched on (strength disabled with its reason), Try it", keys: ["d4", "d1"] },
    { id: "-data", title: "Settings › Data (R38a, R96): Save a backup, Restore from a file, and the last row that says whether the data is kept", keys: ["d6"] },
    { id: "-counters", title: "Settings › Counters: the presses, the Shift and Alpha counts, the presets switched (R89), since when, Reset", keys: ["d7"] },
    { id: "-help", title: "Settings › Help and about (R87): the first-start tips row, About N62, Parts we use and their licences", keys: ["d8"] },
    { id: "-about", title: "Help and about › About N62: version, licence, source, credits", keys: ["d8", "d3"] },
    { id: "-trust", title: "Help and about › Why trust it (R174): the counts and the five traps, drawn from the generated facts, a level that scrolls", keys: ["d8", "d4"] },
    { id: "-parts", title: "Help and about › Parts: a row per part of THIRD_PARTY.md with its licence, the copyright line under the list", keys: ["d8", "d5"] },
    { id: "-licence", title: "Parts › a licence's full text, a level that scrolls", keys: ["d8", "d3", "d2"] },
  ];
  const sizes = [
    { tag: "small", group: "Small phone (360 × 740)", viewport: { width: 360, height: 740 } },
    { tag: "fp6", group: "Fairphone 6 (372 × 767)", viewport: { width: 372, height: 767 } },
  ];
  return sizes.flatMap((z) =>
    levels.map((l) => ({
      id: `home-settings${l.id}-${z.tag}`,
      group: z.group,
      title: l.title,
      viewport: z.viewport,
      setup: async (p: Page) => {
        await someHistory(p);
        await tap(p, ["help", ...l.keys]);
        await p.locator('[data-id="loading"]').waitFor({ state: "detached" }); // R87: the About chunk has arrived
      },
    })),
  );
}

/** Two presets saved as the mockup has them (docs/archive/mockups/settings.html section 4): Lab (DEG · ENG 4 · comma, two free
 *  keys) and Chemistry (RAD · SCI 4 · point, three keys, Teal), Lab active. */
async function twoPresets(p: Page): Promise<void> {
  await p.evaluate(async (path) => {
    const { session, userKeys } = window.n62;
    const m = (await import(/* @vite-ignore */ path)) as typeof import("../src/views/modeSheet.ts");
    const presets = await m.presetsFor(session, userKeys);
    const set = (id: string, label: string): void => userKeys.set(id, "primary", { label, action: { type: label } });
    session.setAngle("rad");
    session.setFormat("sci");
    session.setDigits(4);
    set("u1", "mol");
    set("u2", "pH");
    set("u3", "M");
    presets.capture("Chemistry", ["mode", "numbers", "keys"]);
    userKeys.reset();
    session.setAngle("deg");
    session.setFormat("eng");
    session.setDecimalMark("comma");
    set("u1", "sinh");
    set("u2", "kWh");
    await presets.apply(presets.capture("Lab"));
  }, "/src/views/modeSheet.ts");
  await settle(p);
}

/** R89: the presets in Mode, and R86's worst case (DEG, PFX 30, one line), at the small phone and the Fairphone 6. */
export function presetShots(): Shot[] {
  const cases: { id: string; title: string; setup: (p: Page) => Promise<void> }[] = [
    {
      id: "mode-worst",
      title: "Settings › Mode (R86, R927): Preset first, then buttons for Angle, Format and Entry with DEG, PFX 30 and One line; Digits with its list",
      setup: async (p) => {
        await p.evaluate(() => {
          const s = window.n62.session;
          s.setAngle("deg");
          s.setFormat("pfx");
          s.setDigits(30);
          s.setEntry("line");
        });
        await tap(p, ["@mode"]);
      },
    },
    {
      id: "presets-mode",
      title: "Settings › Mode (R89, R927): row 1 is Preset, the active one with what it holds; ◀ ▶ apply the next at once",
      setup: async (p) => {
        await twoPresets(p);
        await tap(p, ["@mode"]);
      },
    },
    {
      id: "presets-list",
      title: "Settings › Mode › Presets: the presets with what each holds, the active one ticked; Save the current setup; Edit the presets ›",
      setup: async (p) => {
        await twoPresets(p);
        await tap(p, ["@mode", "d1"]);
      },
    },
    {
      id: "presets-page",
      title: "Presets › Edit › Lab: the five groups as ticks with their values, Update from the current setup, Rename or delete ›",
      setup: async (p) => {
        await twoPresets(p);
        await tap(p, ["@mode", "d1", "d4", "d2"]);
      },
    },
    {
      id: "presets-naming",
      title: "Naming a preset: the sheet closed, the entry line under the label Preset name",
      setup: async (p) => {
        await someHistory(p);
        await tap(p, ["@mode", "d1", "d1"]);
        await p.keyboard.type("Chemistry");
        await settle(p);
      },
    },
    { id: "picked-tap", title: "A row's result lit by a tap on it (R147, R832): no buttons (R940), the history and the keys unmoved", setup: async (p) => { await someHistory(p); await p.locator('[data-testid="result"] .result').last().tap(); await p.locator('article.item[data-selected="true"]').waitFor(); } },
    { id: "picked-input", title: "R832: a tap on a row's input lights the input alone (the --pick ground and a 2 px --focus outline on its box)", setup: async (p) => { await someHistory(p); await p.locator("article.item .in").last().tap(); await p.locator('article.item[data-selected="true"]').waitFor(); } },
    { id: "picked-row", title: "R832: a tap on a row's gap (the padding no line owns, R859, 24 px left of the ✕'s box, R834) lights the whole row", setup: async (p) => { await someHistory(p); await tapRowGap(p); } },
  ];
  const sizes = [
    { tag: "small", group: "Small phone (360 × 740)", viewport: { width: 360, height: 740 } },
    { tag: "fp6", group: "Fairphone 6 (372 × 767)", viewport: { width: 372, height: 767 } },
  ];
  return sizes.flatMap((z) => cases.map((c) => ({ id: `home-${c.id}-${z.tag}`, group: z.group, title: c.title, viewport: z.viewport, setup: c.setup })));
}

/** R15c4: the first-start tips, over a Home with history (opened from Settings › Help and about, as a fresh profile shows them). */
export function tipsShots(): Shot[] {
  return [
  {
    id: "home-tips",
    group: "First-start tips (R15c4)",
    title: "The tips: the screen dimmed, the place name and ☰ ringed, the seven lines (the last names the units key, R352), Got it",
    setup: async (p) => {
      await someHistory(p);
      await tap(p, ["help", "d8"]);
      await p.getByTestId("menu").locator('[data-id="tips"]').tap();
      await p.getByTestId("tips").waitFor();
    },
  },
  {
    id: "home-tips-small",
    group: "First-start tips (R15c4)",
    title: "The tips at the small phone (360 × 740)",
    viewport: { width: 360, height: 740 },
    setup: async (p) => {
      await tap(p, ["help", "d8"]);
      await p.getByTestId("menu").locator('[data-id="tips"]').tap();
      await p.getByTestId("tips").waitFor();
    },
  },
  ];
}
