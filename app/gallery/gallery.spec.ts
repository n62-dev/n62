// SPDX-License-Identifier: GPL-3.0-or-later
// The UI gallery (docs/05 section 4, U0): one screenshot per screen state, in light and dark, at phone size, then
// test/gallery/index.html with every state side by side. Needs the real engine (GIAC_OUT when not built here).
// Run: npm run gallery   (PW_PORT=<port> to avoid a server of another checkout)
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";
import { parse } from "yaml";
import { entryValue, flick, open, setFontScale, tap, touch } from "../test/helpers.ts";
import { foldShots } from "./fold.ts";
import { popShots } from "./keypop.ts";
import { ansShots, eiShots, entryShots, groupShots, ringShots, runShots, lookShots, markShots, menuMarkShots, legendShots, wrapShots, creditsShots, logoShots, zebraShots } from "./looks.ts";

const OUT = new URL("../test/gallery/", import.meta.url).pathname, THEMES = ["light", "dark"] as const;

/** R49, R927: Settings (the root, ⚙) and each of its levels, at the small phone and the Fairphone 6 (380 px over the maths rows). */
function settingsShots(): Shot[] {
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
function presetShots(): Shot[] {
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
    { id: "picked-row", title: "R832: a tap on a row's gap (the padding no line owns, R859, 24 px left of the ✕'s box, R834) lights the whole row", setup: async (p) => {
      await someHistory(p);
      const rows = p.locator("article.item");
      const n = await rows.count();
      const row = await rows.last().boundingBox();
      const x = await p.locator("article.item .rowx").last().boundingBox();
      if (!row || !x) throw new Error("no row");
      // a tap at the input's height is the input's (R859: its line, full width); the row's own part is its padding, here the bottom edge,
      // at the ✕'s column less 24 px (Chrome's touch adjustment reaches ~ 10 px past the ✕'s box, decisions.md): the ✕ stays out of it
      await p.touchscreen.tap(x.x - 24, row.y + row.height - 1.5);
      await p.locator('article.item[data-selected="true"][data-part="row"]').waitFor({ timeout: 5000 });
      if ((await rows.count()) !== n) throw new Error("the tap deleted a row (it hit the ✕)");
    } },
  ];
  const sizes = [
    { tag: "small", group: "Small phone (360 × 740)", viewport: { width: 360, height: 740 } },
    { tag: "fp6", group: "Fairphone 6 (372 × 767)", viewport: { width: 372, height: 767 } },
  ];
  return sizes.flatMap((z) => cases.map((c) => ({ id: `home-${c.id}-${z.tag}`, group: z.group, title: c.title, viewport: z.viewport, setup: c.setup })));
}
type Theme = (typeof THEMES)[number];

/** R24b: the unit pad on the keys (`?pad=1`, dev only until R24c opens it from the units key), plain and with Shift or Alpha on, at both sizes. */
function padShots(): Shot[] {
  const sizes = [
    { tag: "360", group: "Unit pad (R24b), 360 × 740", viewport: { width: 360, height: 740 } },
    { tag: "412", group: "Unit pad (R24b), 412 × 915", viewport: { width: 412, height: 915 } },
  ];
  return sizes.flatMap((z) =>
    [["", "The unit pad: the cells in the keys' faces and legends (up top left, down bottom left), the prefixes in their own colour, the user cells U1–U6 outlined", []],
      ["-shift", "Shift on: each face shows its flick-up item", ["shift"]],
      ["-alpha", "Alpha on: each face shows its flick-down item", ["alpha"]]].map(([id, title, keys]) => ({
      id: `unitpad${id as string}-${z.tag}`,
      group: z.group,
      title: title as string,
      viewport: z.viewport,
      setup: async (p: Page) => {
        await p.goto("/?pad=1&tips=off"); // R15c4: no first-start tips over the keys, as helpers.ts open()
        await p.waitForFunction(() => (window.n62?.unitPad?.model ?? null) !== null);
        await ready(p);
        await tap(p, keys as string[]);
      },
    })),
  );
}

/** R62: the unit view's result states of `docs/mockups/unit-result.html` at `b1c44ee4` on the engine, at both sizes: the typed unit kept with
 *  its row, the row entered by keys, σ, σ with ⚠, a note and a refusal. */
function unitResultShots(): Shot[] {
  const plan = async (p: Page, steps: string): Promise<void> => {
    for (const s of steps.split(" ").filter(Boolean)) {
      if (s.startsWith("↑")) await flick(p, s.slice(1), "up");
      else if (s === "check") await p.getByTestId("unit-check").tap(); // R349: → Check
      else await tap(p, [s]);
    }
  };
  const units = async (p: Page, line: string[], steps: string, shown = true): Promise<void> => {
    await plan(p, line.join(" "));
    await flick(p, "tmpl", "up");
    await p.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
    await plan(p, steps);
    if (shown) await p.waitForFunction(() => document.querySelector('[data-testid="unit-result"], [data-testid="unit-message"]') !== null);
  };
  const sizes = [
    { tag: "360", group: "The unit result (R62), 360 × 740", viewport: { width: 360, height: 740 } },
    { tag: "412", group: "The unit result (R62), 412 × 915", viewport: { width: 412, height: 915 } },
  ];
  const pm = ["shift", "comma"];
  const cases: { id: string; title: string; setup: (p: Page) => Promise<void> }[] = [
    { id: "open", title: "R852: 5, the unit view open: the empty reading and → Check share the panel's last row, no height kept below the field", setup: (p) => units(p, ["d5"], "", false) },
    { id: "steps", title: "R853: 1 + 2, k g ▶ m, then ←: the first slot active, ← dim, → and → Check beside the reading", setup: async (p) => { await units(p, ["d1", "add", "d2"], "d4 d6 right d9", false); await p.getByTestId("unit-prev").tap(); await p.waitForFunction(() => window.n62.unitView?.view.activeId === "u1"); } },
    { id: "t02", title: "72 km/h with no end slot: the typed unit is kept, L·T⁻¹ on the right, the row m/s, knot … More…", setup: (p) => units(p, ["d7", "d2"], "d4 d9 div ↑d3 ↑enter") },
    { id: "t02-row", title: "The same, ▼ entered the row: the first chip is outlined, ◀ ▶ move, Enter picks", setup: async (p) => { await units(p, ["d7", "d2"], "d4 d9 div ↑d3 ↑enter"); await tap(p, ["down", "right"]); } },
    { id: "t02-tap", title: "After a tap on m/s: = 20 m/s with the end slot filled", setup: async (p) => { await units(p, ["d7", "d2"], "d4 d9 div ↑d3 ↑enter"); await p.getByTestId("unit-alt").filter({ hasText: /^m\/s$/ }).tap(); await p.waitForFunction(() => document.querySelector('[data-testid="unit-result"]')?.getAttribute("data-unit") === "m/s"); } },
    { id: "t04", title: "t04: 2π·25 mm, mm kept (≈), the coherent m first in the row", setup: (p) => units(p, ["d2", "mul", "↑d3", "mul", "d2", "d5"], "enter d1 d9 ↑enter") },
    { id: "t10", title: "t10: σ belongs to the value line, the value and σ muted under it", setup: (p) => units(p, ["d1", "d2", "dot", "d3", "d4", ...pm, "d0", "dot", "d0", "d5", "mul", "d3", "dot", "d2", ...pm, "d0", "dot", "d1"], "d9 enter d9 ↑enter") },
    { id: "t10-sheet", title: "t10, Shift + 1 (R327, R328): the uncertainty sheet over the view, its head (the result, 39.5(12) m², σ, U, relative σ) and the rows 98.3 %, 1.7 %, second order < 0.1 %", setup: async (p) => { await units(p, ["d1", "d2", "dot", "d3", "d4", ...pm, "d0", "dot", "d0", "d5", "mul", "d3", "dot", "d2", ...pm, "d0", "dot", "d1"], "d9 enter d9 ↑enter"); await tap(p, ["shift", "d1"]); await p.getByTestId("unc-head").waitFor(); } },
    { id: "t10-comma", title: "t10 with the decimal comma (R120): 39,5 ± 1,2 m² and the sub line with the comma, as Home's row", setup: async (p) => { await p.evaluate(() => window.n62.session.setDecimalMark("comma")); await units(p, ["d1", "d2", "dot", "d3", "d4", ...pm, "d0", "dot", "d0", "d5", "mul", "d3", "dot", "d2", ...pm, "d0", "dot", "d1"], "d9 enter d9 ↑enter"); } },
    { id: "over100-sheet", title: "sin(0 ± 0.2), Shift + 1 (R328): the row at 104.2 % with its bar's stripe, second order −4.2 %, the over-100 line", setup: async (p) => { await units(p, ["sin", "d0", ...pm, "d0", "dot", "d2"], "↑enter"); await tap(p, ["shift", "d1"]); await p.getByTestId("unc-rows").waitFor(); } },
    { id: "warn", title: "σ with ⚠ (G41): the ⚠ sits before σ, the why-line under it in the warn colour", setup: (p) => units(p, ["cos", "d0", ...pm, "d0", "dot", "d1"], "↑enter") },
    { id: "note", title: "A note (G40): one line under the value, which stays", setup: (p) => units(p, ["d3", "d0", "d0", "d0", "mul", "d0", "dot", "d1"], "↑x enter d9 check d9 div d3 ↑enter") },
    { id: "check-off", title: "R349: 5 kg, Enter: no end slot, = 5 kg in its own unit; the reading beside → Check in the last row (R852)", setup: (p) => units(p, ["d5"], "d4 d6 enter") },
    { id: "end-empty", title: "R349, R352: 5 kg, → Check: the end slot is on, active and empty, its reading says what it does; the button reads ✕ Check", setup: async (p) => {
      await plan(p, "d5"); await flick(p, "tmpl", "up");
      await p.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
      await plan(p, "d4 d6 check"); await p.getByTestId("unit-reading").filter({ hasText: "Check against" }).waitFor();
    } },
    { id: "constlabel", title: "R929: 2G, the unit view open: G's own unit m³/(kg·s²) muted after its chip, read-only (no slot), its width at the screen's", setup: async (p) => { await p.evaluate(() => window.n62.entry.set("2\\const{G}{G}")); await flick(p, "tmpl", "up"); await p.waitForFunction(() => /m³/.test(window.n62.unitView?.field.shadowRoot?.querySelector('[style*="--muted"]')?.textContent ?? "")); } },
    { id: "refusal", title: "A refusal: the message in the value's place, no row, no chip, the slots as typed", setup: (p) => units(p, ["d1", "add", "d1"], "d9 enter d3 ↑enter") },
  ];
  return sizes.flatMap((z) => cases.map((c) => ({ id: `unitresult-${c.id}-${z.tag}`, group: z.group, title: c.title, viewport: z.viewport, setup: c.setup })));
}

/** R24d: Find in a unit slot (the units menu of the empty query, a typed query with "Put on the unit pad"), a user cell being
 *  set (which cell, then which tap), and Settings › Your keys › Unit pad cells, at both sizes. */
function unitFindShots(): Shot[] {
  const letters = new Map<string, string>();
  for (const k of (parse(readFileSync(new URL("../../spec/keyboard.yaml", import.meta.url), "utf8")) as { keys: { id: string; alpha?: { type?: string } }[] }).keys) {
    const t = k.alpha?.type;
    if (t !== undefined && /^[A-Za-z]$/.test(t) && !/^d\d$/.test(k.id) && !letters.has(t.toLowerCase())) letters.set(t.toLowerCase(), k.id);
  }
  const type = (q: string): string[] => [...q].map((c) => letters.get(c) as string);
  const inSlot = async (p: Page, keys: string[]): Promise<void> => {
    await tap(p, ["d7", "d2", "shift", "tmpl"]); // 72, then the units key
    await p.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
    await tap(p, keys);
  };
  const sizes = [
    { tag: "360", group: "Find in a slot and the user cells (R24d), 360 × 740", viewport: { width: 360, height: 740 } },
    { tag: "412", group: "Find in a slot and the user cells (R24d), 412 × 915", viewport: { width: 412, height: 915 } },
  ];
  const cases: { id: string; title: string; setup: (p: Page) => Promise<void> }[] = [
    { id: "menu", title: "Math in a unit slot: Find on units, the empty query shows the units menu by category (Prefixes first)", setup: (p) => inSlot(p, ["math"]) },
    { id: "category", title: "Find in a slot › Length: the category's units in the file's order", setup: (p) => inSlot(p, ["math", "d2"]) },
    { id: "typed", title: "Find in a slot, mpa typed: the row with its preview and 'Put on the unit pad' under the list", setup: (p) => inSlot(p, ["math", ...type("mpa")]) },
    { id: "cell", title: "A user cell being set: which cell, with its three legs as the value", setup: (p) => inSlot(p, ["math", ...type("mpa"), "right"]) },
    { id: "leg", title: "A user cell being set: U1's tap, flick up and flick down", setup: (p) => inSlot(p, ["math", ...type("mpa"), "right", "d1"]) },
    { id: "set", title: "The unit pad with MPa put on U1's flick up (the legend) and the slot unchanged", setup: (p) => inSlot(p, ["math", ...type("mpa"), "right", "d1", "d2"]) },
    { id: "empty", title: "An empty user cell opens Find (U1's tap emptied in Settings first)", setup: async (p) => {
      await tap(p, ["help", "d5"]);
      await p.locator('[data-id="unitcells"]').tap();
      await p.locator('[data-id="u1:primary"]').tap();
      await p.locator('[data-id="empty"]').tap();
      await p.evaluate(() => window.n62.shell.closeSheet());
      await inSlot(p, ["u1"]);
    } },
    { id: "settings", title: "Settings › Your keys › Unit pad cells: U1–U6 with a tap, a flick up (⇧) and a flick down (α)", setup: async (p) => {
      await tap(p, ["help", "d5"]);
      await p.locator('[data-id="unitcells"]').tap();
    } },
  ];
  return sizes.flatMap((z) =>
    cases.map((c) => ({ id: `unitfind-${c.id}-${z.tag}`, group: z.group, title: c.title, viewport: z.viewport, setup: c.setup })),
  );
}

/** R821: U1–U6 with their slots set (U1 sinh, cosh, tanh; U4 Settings; U6 a long name): the Alpha switch off, then on (the letter line,
 *  bottom left), and Settings › Your keys with the switch off (16 rows) and on (22), at both sizes. */
function userKeyShots(): Shot[] {
  const fill = (alpha: boolean) => async (p: Page): Promise<void> => {
    await p.evaluate((on) => {
      const k = window.n62.userKeys;
      const f = (n: string): { label: string; action: { insert: string } } => ({ label: n, action: { insert: `\\${n}\\left(#0\\right)` } });
      k.set("u1", "primary", f("sinh"));
      k.set("u1", "shift", f("cosh"));
      k.set("u1", "alpha", f("tanh"));
      k.set("u4", "primary", { label: "Settings", action: { special: "settings" } });
      k.set("u6", "primary", { label: "arcsinh", action: { insert: "\\operatorname{arcsinh}\\left(#0\\right)" } });
      k.setAlphaLayer(on);
    }, alpha);
  };
  const sizes = [
    { tag: "360", viewport: { width: 360, height: 740 } },
    { tag: "412", viewport: { width: 412, height: 915 } },
  ];
  const list = (alpha: boolean) => async (p: Page): Promise<void> => {
    await fill(alpha)(p);
    await tap(p, ["help", "d5"]);
  };
  const cases = [
    { id: "off", title: "U1–U6 set, the Alpha switch off: tap and Shift, no letter line", setup: fill(false) },
    { id: "on", title: "U1–U6 set, the Alpha switch on: tanh bottom left on U1, the letter line on all six", setup: fill(true) },
    { id: "list-off", title: "Settings › Your keys, the switch off: 12 slot rows, the switch above Reset", setup: list(false) },
    { id: "list-on", title: "Settings › Your keys, the switch on: 18 slot rows", setup: list(true) },
  ];
  return sizes.flatMap((z) => cases.map((c) => ({ id: `userkeys-${c.id}-${z.tag}`, group: `Your keys and the third layer (R821), ${z.viewport.width} × ${z.viewport.height}`, title: c.title, viewport: z.viewport, setup: c.setup })));
}

interface Shot {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  /** Sets the screen up from a fresh Home. */
  readonly setup: (page: Page) => Promise<void>;
  /** Another phone size than the Pixel 7's 412 × 915 (R21a: the small phone, 360 × 740). */
  readonly viewport?: { width: number; height: number };
  /** Only the top of the screen, this many CSS px (the status line shots, R82f2). */
  readonly clip?: number;
  /** Only this element (looks.ts, R116). */
  readonly element?: string;
}

const ready = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 30_000 });
};
const settle = (page: Page): Promise<void> => page.waitForTimeout(250);
const doneCount = (page: Page, n: number) => page.waitForFunction((k) => document.querySelectorAll('[data-status="done"]').length >= k, n);

/** A few calculations in the history: a fraction, a decimal, an exact root, an error. */
async function someHistory(page: Page): Promise<void> {
  await tap(page, ["d1", "div", "d3", "enter"]);
  await doneCount(page, 1);
  await tap(page, ["d2", "mul", "d3", "dot", "d5", "add", "d1", "enter"]);
  await doneCount(page, 2);
  await tap(page, ["shift", "sq", "d2", "d0", "enter"]);
  await doneCount(page, 3);
  await tap(page, ["d1", "div", "d0", "enter"]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="result"]').length >= 4);
  await settle(page);
}

async function defineTwo(page: Page): Promise<void> {
  await tap(page, ["@symb"]);
  await page.getByTestId("entry-label").waitFor();
  await tap(page, ["sin", "x", "enter", "down", "x", "pow", "d3", "right", "sub", "d2", "x", "enter"]);
  await settle(page);
}

/** A 14-item list on the sheet, as Find and the template list will use it (no such list is built in yet). */
async function longList(page: Page): Promise<void> {
  await page.evaluate(() => {
    const units = ["hour", "hertz", "henry", "gauss", "coulomb", "candela", "kelvin", "kilogram", "joule", "lux", "lumen", "newton", "ohm", "pascal"];
    window.n62.shell.showMenu("Units (sample)", units.map((u) => ({ id: u, label: u, run: () => {} })));
  });
  await settle(page);
}

const shots: Shot[] = [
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
  ...settingsShots(),
  ...presetShots(),
  ...markShots(), // R124
  ...groupShots(), // R125
  ...eiShots(), ...ansShots(), // R152, R836
  // ---- R15c4: the first-start tips, over a Home with history (opened from Settings › Help and about, as a fresh profile shows them)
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
  ...padShots(),
  ...unitFindShots(),
  ...userKeyShots(),
  ...unitResultShots(),
  ...lookShots(someHistory), ...zebraShots(someHistory), ...menuMarkShots(), ...legendShots(), ...wrapShots(), ...creditsShots(someHistory), // R158, R149
  ...entryShots(), ...ringShots(), ...runShots(), ...logoShots(), // R157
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
  // ---- CAS
  {
    id: "cas",
    group: "CAS",
    title: "CAS with exact results",
    setup: async (p) => {
      await tap(p, ["@cas", "d1", "frac", "d3", "right", "add", "d1", "frac", "d6", "enter"]);
      await doneCount(p, 1);
      await tap(p, ["shift", "sq", "d8", "enter"]);
      await doneCount(p, 2);
      await settle(p);
    },
  },
  // ---- Function
  { id: "fn-symb", group: "Function", title: "Function, Symb", setup: defineTwo },
  {
    id: "fn-plot",
    group: "Function",
    title: "Function, Plot",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@plot"]);
      await p.waitForFunction(() => window.n62.plot.board !== undefined);
      await settle(p);
    },
  },
  {
    id: "fn-plot-empty",
    group: "Function",
    title: "Function, Plot with no function",
    setup: async (p) => {
      await tap(p, ["@symb", "@plot"]);
      await p.waitForFunction(() => window.n62.plot.board !== undefined);
      await settle(p);
    },
  },
  {
    id: "fn-plot-menu",
    group: "Function",
    title: "Function, Plot menu",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@plot", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-plot-intersection",
    group: "Function",
    title: "Function, Plot menu › Intersection (a submenu)",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@plot", "@menu", "d3"]);
      await settle(p);
    },
  },
  {
    id: "fn-plot-menu-disabled",
    group: "Function",
    title: "Function, Plot menu with no function (disabled rows say why)",
    setup: async (p) => {
      await tap(p, ["@symb", "@plot"]);
      await p.waitForFunction(() => window.n62.plot.board !== undefined);
      await tap(p, ["@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-symb-menu",
    group: "Function",
    title: "Function, Symb menu (R83: a pointer row to Plot's Menu)",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@symb", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-num-menu",
    group: "Function",
    title: "Function, Num menu (R83: titled Num menu)",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@num", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-num",
    group: "Function",
    title: "Function, Num table",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@num"]);
      await settle(p);
    },
  },
  // ---- Solve
  {
    id: "solve-symb",
    group: "Solve",
    title: "Solve, Symb",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter"]);
      await settle(p);
    },
  },
  {
    id: "solve-num",
    group: "Solve",
    title: "Solve, Num",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@num"]);
      await settle(p);
    },
  },
  {
    id: "solve-symb-menu",
    group: "Solve",
    title: "Solve, Symb menu (R83: a pointer row to Num's Menu)",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "solve-menu",
    group: "Solve",
    title: "Solve, menu",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@num", "@menu"]);
      await settle(p);
    },
  },
];

// R82f2 (F118): the status line at the small phone's and the Fairphone 6's width, in every place and state.
type BarState = { angle?: "deg"; format?: "pfx" | "eng"; digits?: number; mod?: "shift" | "shiftLock" | "alpha" | "alphaLock" | "lowerLock" | "shiftAlpha"; starting?: true };
const BAR_CASES: readonly [string, string, BarState][] = [
  ["home", "Home", {}],
  ["cas", "CAS", { mod: "shift" }],
  ["function:plot", "Function, Plot", {}],
  ["function:symb", "Function, Symb, DEG, PFX 30, α locked", { angle: "deg", format: "pfx", digits: 30, mod: "alphaLock" }],
  ["function:num", "Function, Num, ⇧ locked", { mod: "shiftLock" }],
  ["solve:symb", "Solve, Symb, α once", { mod: "alpha" }],
  ["solve:num", "Solve, Num, DEG, ENG 10, lower-case lock", { angle: "deg", format: "eng", digits: 10, mod: "lowerLock" }],
  ["cas", "CAS, Alpha once (types lower case: a)", { mod: "alpha" }],
  ["cas", "CAS, Shift + Alpha (types capitals: α)", { mod: "shiftAlpha" }],
  ["home", "Home, the engine starting", { starting: true }],
  ["function:symb", "Function, Symb, the engine starting", { starting: true }],
];
async function barState(page: Page, place: string, st: BarState): Promise<void> {
  await page.evaluate(
    async ([p, st]) => {
      const { session: s, shell } = window.n62;
      if (p === "home" || p === "cas") s.view = p;
      else {
        const [app, view] = p.split(":") as ["function" | "solve", "symb" | "plot" | "num"];
        await shell.open(app, view);
      }
      if (st.angle) s.settings.angle = st.angle;
      if (st.format) s.settings.format = st.format;
      if (st.digits) s.settings.digits = st.digits;
      const m = st.mod;
      if (m === "shift" || m === "shiftLock" || m === "lowerLock" || m === "shiftAlpha") s.shift = true;
      if (m === "shiftLock") s.shiftLock = true;
      if (m === "alpha" || m === "alphaLock" || m === "lowerLock" || m === "shiftAlpha") s.alpha = true;
      if (m === "alphaLock" || m === "lowerLock") s.alphaLock = true;
      if (m === "lowerLock") s.capsLock = true;
      if (st.starting) s.engineState = "starting";
    },
    [place, st] as const,
  );
}
for (const width of [360, 372])
  for (const [place, title, st] of BAR_CASES)
    shots.push({
      id: `bar-${width}-${place.replace(":", "-")}${st.mod ? `-${st.mod}` : ""}${st.starting ? "-starting" : ""}`,
      group: `Status line at ${width} px (R82f2)`,
      title,
      viewport: { width, height: 800 },
      clip: 110,
      setup: (p) => barState(p, place, st),
    });

// R41 (A4a point 4): the keypad at the Android font scale 1.5 and 2.0 (emulated: helpers.ts setFontScale), Home and CAS, in the
// layers that carry the widest and tallest text.
for (const scale of [1.5, 2.0])
  for (const [view, layer, keys] of [["home", "", []], ["home", "-shift", ["shift"]], ["cas", "-alpha", ["alpha"]]] as const)
    shots.push({
      id: `fontscale-${scale}-${view}${layer}`,
      group: `Font scale ${scale} (R41)`,
      title: `${view === "cas" ? "CAS" : "Home"}${layer === "-shift" ? ", Shift on" : layer === "-alpha" ? ", Alpha on (lower case)" : ""} at font scale ${scale}: faces between their legend lines, legends in theirs, nothing cut`,
      viewport: { width: 360, height: 740 },
      setup: async (p) => {
        await someHistory(p);
        if (view === "cas") await tap(p, ["@cas"]);
        await setFontScale(p, scale);
        await tap(p, [...keys]);
      },
    });

// R108: the decimal comma in the Function and Solve Num tables and in Solve's polynomial roots.
const commaShot = (id: string, title: string, setup: (p: Page) => Promise<void>): void => {
  shots.push({
    id,
    group: "Decimal comma in apps (R108)",
    title,
    setup: async (p) => {
      await p.evaluate(() => window.n62.session.setDecimalMark("comma"));
      await setup(p);
    },
  });
};
commaShot("comma-function-num", "Function, Num, decimal comma: x and sin(x) with the comma", async (p) => {
  await tap(p, ["@symb", "sin", "x", "enter", "@num"]);
  await p.locator('[data-testid="num-table"] td.x').nth(2).waitFor();
});
commaShot("comma-solve-num", "Solve, Num, decimal comma: x·eˣ=5 solved, x = 1,32672466524", async (p) => {
  await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@num"]);
  await p.locator('[data-testid="solve-table"] tr[data-name="x"] th button').tap();
  await tap(p, ["shift", "esc", "d1", "enter", "@menu", "d1"]);
  await p.locator('[data-testid="solve-table"] tr[data-name="x"] td:has-text("1,3267")').waitFor();
});
commaShot("comma-solve-roots", "Solve, Num, decimal comma: Polynomial roots of x²-2 = 0", async (p) => {
  await tap(p, ["@place", "d4", "@symb", "x", "pow", "d2", "right", "sub", "d2", "shift", "dot", "d0", "enter", "@num"]);
  await p.locator('[data-testid="solve-table"] tr[data-name="x"]').waitFor();
  await tap(p, ["@menu", "d2"]);
  await p.locator('[data-testid="solve-roots"] li').nth(1).waitFor();
});

// A49: the update line, in the status line (a new version of the web build waits for Restart).
shots.push({
  id: "home-update-line",
  group: "Update line (A49)",
  title: "Home, a new version is ready: the status line with its Restart button",
  setup: async (p) => {
    await someHistory(p);
    await p.evaluate(() => import(/* @vite-ignore */ "/src/state/updateOffer.svelte.ts").then((m) => (m.updateOffer.restart = () => {})));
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
    await p.evaluate(() => import(/* @vite-ignore */ "/src/state/handOver.ts").then((m) => m.startHandOver(false, () => {}, () => {})));
    await p.getByTestId("writer-note").waitFor();
  },
});

const done: { shot: Shot; files: Partial<Record<Theme, string>> }[] = [];

test.beforeAll(() => {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
});

for (const shot of shots)
  test(shot.id, async ({ browser }) => {
    const files: Partial<Record<Theme, string>> = {};
    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport: shot.viewport ?? { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme });
      const page = await context.newPage();
      try {
        await open(page, "");
        await ready(page);
        await shot.setup(page);
        await settle(page);
        const file = `${shot.id}.${theme}.png`;
        if (shot.element) await page.locator(shot.element).screenshot({ path: OUT + file, animations: "disabled" });
        else await page.screenshot({ path: OUT + file, ...(shot.clip && { clip: { x: 0, y: 0, width: shot.viewport?.width ?? 412, height: shot.clip } }) });
        files[theme] = file;
      } finally {
        await context.close();
      }
    }
    done.push({ shot, files });
  });

test.afterAll(() => {
  const groups = [...new Set(shots.map((s) => s.group))];
  const body = groups
    .map((g) => {
      const cells = done
        .filter((d) => d.shot.group === g)
        .map(
          (d) => `<figure><figcaption>${d.shot.title}</figcaption><div class="pair">${THEMES.map((t) =>
            d.files[t] ? `<a href="${d.files[t]}"><img loading="lazy" src="${d.files[t]}" alt="${d.shot.title} (${t})"></a>` : "",
          ).join("")}</div></figure>`,
        )
        .join("\n");
      return `<section><h2>${g}</h2><div class="row">${cells}</div></section>`;
    })
    .join("\n");
  writeFileSync(
    OUT + "index.html",
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>N62 UI gallery</title>
<style>
body{font:15px/1.4 system-ui,sans-serif;margin:16px;background:#f4f5f7;color:#1a1d22}
h1{font-size:20px}h2{font-size:17px;margin:28px 0 8px}
.row{display:flex;flex-wrap:wrap;gap:20px}
figure{margin:0}figcaption{font-weight:600;margin-bottom:4px}
.pair{display:flex;gap:8px}
img{width:240px;height:auto;border:1px solid #b9c0cc;border-radius:6px;display:block}
@media (prefers-color-scheme:dark){body{background:#14161a;color:#e8ebef}img{border-color:#3a4250}}
</style></head><body>
<h1>N62 UI gallery</h1>
<p>Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} by <code>npm run gallery</code>. Each state: light (left), dark (right). Click an image for full size.</p>
${body}
</body></html>
`,
  );
});

// (entryValue is kept for ad-hoc debugging of a setup step)
void entryValue;
