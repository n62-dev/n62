// SPDX-License-Identifier: GPL-3.0-or-later
// Contrast of the keypad text (U0, docs/05 3.7), computed from the tokens in style.css: at least 4.5:1 for every
// face and legend in every layer and both themes; a dimmed (dead) face at least 3:1. No colour is written
// directly in the keypad component, so these tokens are all there is to check.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HUE_NEAR, HUE_SAT, PICK_APART } from "../scripts/theme-gen.ts";

const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");

/** `--name: #rrggbb` pairs of a block. */
function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1] as string] = (m[2] as string).toLowerCase();
  return out;
}
/** Every `[data-family][data-brightness]` block (no contrast or keys transform): its selector and tokens. */
export function themeBlocks(source: string): [string, Record<string, string>][] {
  return [...source.matchAll(/:root(\[data-family="([a-z0-9]+)"\]\[data-brightness="(dark|light)"\])\s*\{([^}]*)\}/g)].map((m) => [`${m[2]} ${m[3]}`, tokens(m[4] as string)]);
}
const blocks = themeBlocks(css);

function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (ch[0] as number) + 0.7152 * (ch[1] as number) + 0.0722 * (ch[2] as number);
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return ((x as number) + 0.05) / ((y as number) + 0.05);
}

/** `key-pfx`: the unit pad's prefix cells (R24b), derived by theme-gen.ts from the Enter and digit colours. */
const KEY_BG = ["key-num", "key-op", "key-fn", "key-ctl", "key-nav", "key-pfx"] as const;

for (const [theme, t] of blocks) {
  describe(`keypad contrast, ${theme} theme`, () => {
    it("reads the tokens it needs", () => {
      for (const k of [...KEY_BG, "key-enter", "text", "text-dead", "shift", "alpha", "on-enter", "on-error", "approx", "warn", "pick", "focus", "key-on", "on-key-on", "on-shift", "on-alpha", "error", "bg", "chip-bg"]) expect(t[k], `--${k}`).toBeDefined();
    });
    for (const bg of KEY_BG)
      it(`${bg}: face (primary, Shift, Alpha layers) and both legends are at least 4.5:1`, () => {
        for (const fg of ["text", "shift", "alpha"] as const)
          expect(contrast(t[fg] as string, t[bg] as string), `--${fg} on --${bg}`).toBeGreaterThanOrEqual(4.5);
      });
    it("Enter: one colour in every layer, at least 4.5:1", () => {
      expect(contrast(t["on-enter"] as string, t["key-enter"] as string)).toBeGreaterThanOrEqual(4.5);
    });
    for (const bg of KEY_BG)
      it(`${bg}: a dimmed face (a key that does nothing here) stays at least 3:1`, () => {
        expect(contrast(t["text-dead"] as string, t[bg] as string), `--text-dead on --${bg}`).toBeGreaterThanOrEqual(3);
      });
    it("the other pairs the app draws (themes-audit checks): marks, picked row, chips, focus, key on, Cancel", () => {
      const pairs: [string, string, number][] = [
        ["text", "bg", 4.5], ["muted", "bg", 4.5], ["error", "bg", 4.5], ["approx", "bg", 4.5], ["warn", "bg", 4.5],
        ["text", "pick", 4.5], ["muted", "pick", 4.5], ["text", "panel", 4.5], ["text", "chip-bg", 4.5], ["focus", "bg", 3],
        ["on-key-on", "key-on", 4.5], ["on-error", "error", 4.5], ["on-shift", "shift", 4.5], ["on-alpha", "alpha", 4.5],
      ];
      for (const [f, b, min] of pairs) expect(contrast(t[f] as string, t[b] as string), `--${f} on --${b}`).toBeGreaterThanOrEqual(min);
    });
    it("a dimmed face is clearly dimmer than a live one", () => {
      for (const bg of KEY_BG) expect(contrast(t["text-dead"] as string, t[bg] as string)).toBeLessThan(contrast(t["text"] as string, t[bg] as string) - 1);
    });
  });
}

describe("no colour is written directly in the keypad", () => {
  it("Keypad.svelte uses tokens only", () => {
    const src = readFileSync(new URL("./keyboard/Keypad.svelte", import.meta.url), "utf8");
    const style = src.slice(src.indexOf("<style>"));
    expect(style.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) ?? []).toEqual([]);
  });
});

// The sheet (docs/05 3.1): rows on --panel, numbers in --shift, reasons in --muted. The highlighted row or cell takes the
// picked-row roles (R12b): the --pick ground with a --focus edge; on it the numbers, values and ticks are --text and a
// disabled label --muted, the two that read on --pick in every theme. Checked in all 24 theme combinations.
for (const [sel, t] of allThemeBlocks()) {
  describe(`sheet contrast, ${sel}`, () => {
    it("on --panel: labels, numbers and reason lines at least 4.5:1, a disabled label at least 3:1", () => {
      for (const fg of ["text", "shift", "muted"] as const)
        expect(contrast(t[fg] as string, t["panel"] as string), `--${fg} on --panel`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["text-dead"] as string, t["panel"] as string), "--text-dead on --panel").toBeGreaterThanOrEqual(3);
    });
    it("the highlighted row: --text and --muted on --pick at least 4.5:1, its --focus edge at least 3:1 on --panel", () => {
      for (const fg of ["text", "muted"] as const)
        expect(contrast(t[fg] as string, t["pick"] as string), `--${fg} on --pick`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["focus"] as string, t["panel"] as string), "--focus on --panel").toBeGreaterThanOrEqual(3);
    });
    it("an armed row (R857, Sheet.svelte data-armed): --error on --panel and on --pick at least 4.5:1", () => {
      for (const bg of ["panel", "pick"] as const)
        expect(contrast(t["error"] as string, t[bg] as string), `--error on --${bg}`).toBeGreaterThanOrEqual(4.5);
    });
  });
}

describe("the sheet's highlighted row and cell (R12b)", () => {
  const src = readFileSync(new URL("./views/Sheet.svelte", import.meta.url), "utf8");
  const style = src.slice(src.indexOf("<style>"));
  /** The declarations of every rule whose selector names the highlighted row or cell, joined. */
  const rules = [...style.matchAll(/([^{}]*\[data-active="true"\][^{}]*)\{([^}]*)\}/g)].map((m) => [m[1] as string, m[2] as string] as const);
  it("take the picked-row roles: --pick ground, --focus edge, no --key-num or --shift", () => {
    const row = rules.filter(([sel]) => /\.row\[data-active="true"\]\s*$/.test(sel)).map(([, d]) => d).join("");
    const cell = rules.filter(([sel]) => /cell\[data-active="true"\]\s*$/.test(sel)).map(([, d]) => d).join("");
    for (const d of [row, cell]) {
      expect(d).toMatch(/background:\s*var\(--pick\)/);
      expect(d).toMatch(/var\(--focus\)/);
    }
    expect(rules.map(([, d]) => d).join("")).not.toMatch(/--key-num|--shift|--text-dead/);
  });
  it("draw its --shift parts in --text and a disabled label in --muted", () => {
    const on = (part: string, colour: string): boolean =>
      rules.some(([sel, d]) => sel.includes('.row[data-active="true"]') && sel.includes(part) && d.includes(`color: var(--${colour})`));
    for (const p of [".n", ".value", ".tick"]) expect(on(p, "text"), p).toBe(true);
    for (const p of [".label", ".n", ".value"]) expect(on(p, "muted"), `disabled ${p}`).toBe(true);
  });
});

// R40: the digits past a constant's σ are one muted span (render/uncMute.ts mutedTail, class `unc`), drawn in --muted: it
// keeps the text floor on the history's ground and on a picked row, in all 24 theme combinations.
describe("muted digits (R40)", () => {
  it("Math.svelte draws .unc in --muted", () => {
    const src = readFileSync(new URL("./render/Math.svelte", import.meta.url), "utf8");
    expect(/\.math :global\(\.unc\)\s*\{\s*color:\s*var\(--muted\);?\s*\}/.test(src)).toBe(true);
  });
  for (const [sel, t, hc] of allThemeBlocks())
    it(`${sel}: --muted on --bg and on --pick at least 4.5:1 (High contrast: 7:1 on --bg)`, () => {
      expect(contrast(t["muted"] as string, t["bg"] as string), "--muted on --bg").toBeGreaterThanOrEqual(hc ? 7 : 4.5);
      expect(contrast(t["muted"] as string, t["pick"] as string), "--muted on --pick").toBeGreaterThanOrEqual(4.5);
    });
});

// R124: Settings › Numbers › Marks. "⚠ + reason" draws a ⚠ row's reason line in --warn (the mark's colour) under the row,
// on the history's ground or a picked row; "Muted" draws every mark in --muted. Both keep the text floor in all 40 theme
// combinations, and the unit view's result follows the same style.
describe("the mark style (R124)", () => {
  const history = readFileSync(new URL("./views/History.svelte", import.meta.url), "utf8");
  const panel = readFileSync(new URL("./units/panel.css", import.meta.url), "utf8");
  it("History.svelte draws the reason line in --warn and a muted style's mark in --muted", () => {
    expect(/\.reason\s*\{[^}]*color:\s*var\(--warn\)/.test(history)).toBe(true);
    expect(/\[data-marks="muted"\][^{]*\.mark[^{]*\{[^}]*color:\s*var\(--muted\)/.test(history)).toBe(true);
  });
  it("the unit view draws a muted style's mark and ⚠ in --muted, and its why-line only with the reason", () => {
    expect(/\[data-marks="muted"\][^{]*\.mark[^{]*\{[^}]*color:\s*var\(--muted\)/.test(panel)).toBe(true);
    expect(/\[data-marks="muted"\][^{]*\.warn[^{]*\{[^}]*color:\s*var\(--muted\)/.test(panel)).toBe(true);
    expect(/\[data-marks="(?:muted|colour)"\][^{]*\.why[^{]*\{[^}]*display:\s*none/.test(panel)).toBe(true);
  });
  for (const [sel, t, hc] of allThemeBlocks())
    it(`${sel}: the reason line, --warn on --bg and on --pick, at least 4.5:1 (High contrast: 7:1 on --bg)`, () => {
      expect(contrast(t["warn"] as string, t["bg"] as string), "--warn on --bg").toBeGreaterThanOrEqual(hc ? 7 : 4.5);
      expect(contrast(t["warn"] as string, t["pick"] as string), "--warn on --pick").toBeGreaterThanOrEqual(4.5);
    });
});

describe("no colour is written directly in the sheet", () => {
  it("Sheet.svelte uses tokens only", () => {
    const src = readFileSync(new URL("./views/Sheet.svelte", import.meta.url), "utf8");
    const style = src.slice(src.indexOf("<style>"));
    expect(style.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) ?? []).toEqual([]);
  });
});

describe("curve colours", () => {
  it("each curve colour is at least 3:1 on the --bg of its brightness", () => {
    const src = readFileSync(new URL("./apps/function/plotModel.ts", import.meta.url), "utf8");
    for (const b of ["dark", "light", "n62_light"] as const) {
      const list = new RegExp(`CURVE_COLORS_${b.toUpperCase()}\\s*=\\s*\\[([^\\]]*)\\]`).exec(src)?.[1] ?? "";
      const colors = [...list.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0]);
      expect(colors.length, b).toBe(10);
      // N62's start blocks are the ones in style.css; N62 Light draws its own list (R153), every combination in scripts/theme-gen.test.ts
      for (const [theme, t] of blocks)
        if (b === "n62_light" ? theme === "n62 light" : theme.endsWith(b) && theme !== "n62 light") for (const c of colors) expect(contrast(c, t["bg"] as string), `${c} on ${theme} --bg`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("no colour is written directly in the three components", () => {
  it("History.svelte and FunctionPlot.svelte have no #fff", () => {
    for (const f of ["./views/History.svelte", "./apps/function/FunctionPlot.svelte"]) expect(readFileSync(new URL(f, import.meta.url), "utf8")).not.toMatch(/#fff\b/i);
    expect(readFileSync(new URL("./views/EntryLine.svelte", import.meta.url), "utf8")).not.toMatch(/--selection-background-color:\s*#/);
  });
});

// R116: the entry line's highlights. views/EntryLine.svelte (App.svelte's until R317) maps MathLive's variables to theme tokens (one scheme for the caret,
// the box of the bracket that holds the cursor and the selection); every theme block (style.css and the lazy
// family files: every family, brightness, High contrast and Plain keys) meets the floors with that mapping.
const MATHLIVE = ["caret-color", "contains-highlight-background-color", "contains-highlight-color", "selection-background-color", "selection-color"] as const;
/** The `--name: var(--token)` pairs of views/EntryLine.svelte's `.entry :global(math-field)` rule. */
function entryMap(): Record<string, string> {
  const src = readFileSync(new URL("./views/EntryLine.svelte", import.meta.url), "utf8");
  const rule = /\.entry :global\(math-field\)\s*\{([^}]*)\}/.exec(src)?.[1] ?? "";
  return Object.fromEntries([...rule.matchAll(/--([a-z-]+):\s*var\(--([a-z-]+)\)/g)].map((m) => [m[1] as string, m[2] as string]));
}
/** Every block of a theme combination, with whether it is High contrast. */
function allThemeBlocks(): [string, Record<string, string>, boolean][] {
  const files = ["./style.css", ...["n62", "bw", "solarized"].map((f) => `./theme/${f}.css`)];
  return files.flatMap((f) =>
    [...readFileSync(new URL(f, import.meta.url), "utf8").matchAll(/:root(\[data-family="[a-z0-9]+"\]\[data-brightness="(?:dark|light)"\](?:\[data-[a-z]+="[a-z]+"\])*)\s*\{([^}]*)\}/g)].map(
      (m): [string, Record<string, string>, boolean] => [m[1] as string, tokens(m[2] as string), (m[1] as string).includes('data-contrast="high"')],
    ),
  );
}
// R1015: the corner legend and the panel of keys mode drawn (keyboard/deskDraw.css), on every theme combination: lit in
// keys mode, muted on each key colour a capped key can have in type mode, the panel's words on --panel.
describe("the keyboard's corner on the keys and the panel (R1015)", () => {
  const css = readFileSync(new URL("./keyboard/deskDraw.css", import.meta.url), "utf8");
  const colourOf = (selector: string, prop: "color" | "background"): string => {
    const at = css.indexOf(`${selector} {`);
    expect(at, selector).toBeGreaterThanOrEqual(0);
    return new RegExp(`(?<![-a-z])${prop}: var\\(--([a-z-]+)\\)`).exec(css.slice(at, css.indexOf("}", at)))?.[1] ?? "";
  };
  for (const [sel, t] of allThemeBlocks())
    it(`${sel}: the corner is at least 4.5:1 in both modes, the panel's text too`, () => {
      const pair = (fg: string, bg: string): void => expect(contrast(t[fg] as string, t[bg] as string), `--${fg} on --${bg}`).toBeGreaterThanOrEqual(4.5);
      const muted = colourOf(".pad .key > .deskcap::before", "color");
      for (const bg of ["key-num", "key-op", "key-fn", "key-ctl", "key-nav", "key-pfx"]) pair(muted, bg);
      pair(colourOf('.pad[data-desk="keys"] .key > .deskcap::before', "color"), colourOf('.pad[data-desk="keys"] .key > .deskcap::before', "background"));
      pair(colourOf(".pad > .deskpanel", "color"), colourOf(".pad > .deskpanel", "background"));
      pair(colourOf(".pad > .deskpanel b", "color"), colourOf(".pad > .deskpanel", "background"));
    });
});
/** HSL hue (degrees) and saturation of a colour. */
function hueSat(hex: string): [number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx === mn) return [0, 0];
  const d = mx - mn;
  const l = (mx + mn) / 2;
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)];
}

describe("entry highlights (R116)", () => {
  const map = entryMap();
  it("every MathLive highlight of the entry line (and the unit view's field, inside .entry) is a theme token", () => {
    for (const v of MATHLIVE) expect(map[v], `--${v}`).toMatch(/^[a-z-]+$/);
    expect(map["selection-background-color"]).toBe("sel"); // R274: the selection has its own ground, not the box's --pick
    expect(map["selection-color"]).toBe("on-sel");
  });
  const blocks24 = allThemeBlocks();
  it("reads the 24 theme combinations", () => expect(blocks24).toHaveLength(24));
  for (const [sel, t, hc] of blocks24)
    it(`${sel}: the box, the selection and the caret meet the floors, and the box stands apart from --panel`, () => {
      const T = hc ? 7 : 4.5;
      const c = (role: string): string => t[map[role] ?? "-"] ?? `missing --${map[role]}`;
      expect(contrast(t["text"] as string, c("contains-highlight-background-color")), "text in the box").toBeGreaterThanOrEqual(T);
      expect(contrast(c("contains-highlight-color"), c("contains-highlight-background-color")), "the bracket on its box").toBeGreaterThanOrEqual(T);
      expect(contrast(c("selection-color"), c("selection-background-color")), "selected text").toBeGreaterThanOrEqual(T);
      expect(contrast(c("caret-color"), t["panel"] as string), "caret on the entry line").toBeGreaterThanOrEqual(T);
      expect(contrast(c("caret-color"), c("contains-highlight-background-color")), "caret in the box (non-text)").toBeGreaterThanOrEqual(3);
      expect(contrast(c("contains-highlight-background-color"), t["panel"] as string), "the box apart from --panel").toBeGreaterThanOrEqual(PICK_APART);
    });
  // R274 (owner 2026-11-10: "highlight selection must have greater contrast"): --sel is a state indicator (WCAG 1.4.11, 3:1)
  // on the entry field's own ground (--panel) and apart from the bracket's box (--pick); the text on it keeps the floor.
  for (const [sel, t, hc] of blocks24)
    it(`${sel}: --sel stands 3:1 from --panel and --pick, --on-sel on --sel at least ${hc ? 7 : 4.5}:1`, () => {
      expect(t["sel"], "--sel").toBeDefined();
      expect(t["on-sel"], "--on-sel").toBeDefined();
      expect(contrast(t["sel"] as string, t["panel"] as string), "--sel on --panel").toBeGreaterThanOrEqual(3);
      expect(contrast(t["sel"] as string, t["pick"] as string), "--sel on --pick").toBeGreaterThanOrEqual(3);
      expect(contrast(t["on-sel"] as string, t["sel"] as string), "--on-sel on --sel").toBeGreaterThanOrEqual(hc ? 7 : 4.5);
    });
  for (const [sel, t] of blocks24)
    it(`${sel}: the caret and the box are one hue family (at most ${HUE_NEAR}° apart when both have a hue)`, () => {
      const [ch, cs] = hueSat(t[map["caret-color"] ?? "-"] ?? "#000000");
      const [bh, bs] = hueSat(t[map["contains-highlight-background-color"] ?? "-"] ?? "#000000");
      if (cs <= HUE_SAT || bs <= HUE_SAT) return;
      const apart = Math.min(Math.abs(ch - bh), 360 - Math.abs(ch - bh));
      expect(apart, `caret hue ${ch.toFixed(0)}°, box hue ${bh.toFixed(0)}°`).toBeLessThanOrEqual(HUE_NEAR);
    });
});

// R742: every second history row (History.svelte data-alt) is --row-alt, a step from --bg toward --text; the rows' ink and
// marks keep their floor on it, and the picked row's --focus edge and start bar stand 3:1 on every ground it meets.
describe("the zebra rows (R742)", () => {
  for (const [sel, t, hc] of allThemeBlocks())
    it(`${sel}: --row-alt 1.08 to 1.15:1 from --bg, the ink on it at least ${hc ? 7 : 4.5}:1, --focus 3:1 on --bg, --row-alt and --pick`, () => {
      const alt = t["row-alt"];
      expect(alt, "--row-alt").toBeDefined();
      const r = contrast(t["bg"] as string, alt as string);
      expect(r, "--bg : --row-alt").toBeGreaterThanOrEqual(1.08);
      expect(r, "--bg : --row-alt").toBeLessThanOrEqual(1.15);
      for (const f of ["text", "muted", "approx", "warn", "error"])
        expect(contrast(t[f] as string, alt as string), `--${f} on --row-alt`).toBeGreaterThanOrEqual(hc ? 7 : 4.5);
      for (const b of ["bg", "row-alt", "pick"])
        expect(contrast(t["focus"] as string, t[b] as string), `--focus on --${b}`).toBeGreaterThanOrEqual(3);
    });
});

// R834: a history row's ✕ (History.svelte .rowx) is a non-text control: at rest --text-dead at 60 % (almost not seen, the owner's wish),
// hovered at full on --bg and --row-alt, and on the picked row --muted on --pick (--text-dead is held 3:1 on the keys and --panel only;
// on --pick it reaches 2.46:1 in Solarized Plain keys), each at least 3:1 (WCAG 1.4.11).
describe("the row's ✕ at full opacity (R834)", () => {
  for (const [sel, t] of allThemeBlocks())
    it(`${sel}: --text-dead 3:1 on --bg and --row-alt, --muted 3:1 on --pick`, () => {
      for (const b of ["bg", "row-alt"]) expect(contrast(t["text-dead"] as string, t[b] as string), `--text-dead on --${b}`).toBeGreaterThanOrEqual(3);
      expect(contrast(t["muted"] as string, t["pick"] as string), "--muted on --pick").toBeGreaterThanOrEqual(3);
    });
});

// R729 (docs/05 3.10): the legends' states in every family, brightness, High contrast and Plain keys. Lit text (a ringed legend in
// its layer's colour) at least 4.5:1 on every key, a filled one on its fill, a dimmed text at least 3:1; Enter's ring and fill are
// --on-enter and --key-enter swapped, its dim a mix of the two (Keypad.svelte, 75 % --on-enter: the least that holds 3:1 in Solarized).
/** `color-mix(in srgb, a p, b)`: the channels mixed as written (gamma-encoded). */
const mix = (a: string, b: string, p: number): string =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, "0")).join("")}`;
describe("the key legends' lit, filled and dimmed text (R729)", () => {
  const all = allThemeBlocks().filter(([, t]) => t["key-shift"] !== undefined);
  it("reads every theme block", () => expect(all.length).toBeGreaterThanOrEqual(12));
  for (const [sel, t] of all)
    it(`${sel}`, () => {
      for (const bg of KEY_BG) {
        for (const fg of ["key-text", "key-shift", "key-alpha"]) expect(contrast(t[fg] as string, t[bg] as string), `--${fg} on --${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t["key-text-dead"] as string, t[bg] as string), `--key-text-dead on --${bg}`).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(t["on-key-shift"] as string, t["key-shift"] as string), "--on-key-shift on its fill").toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["on-key-alpha"] as string, t["key-alpha"] as string), "--on-key-alpha on its fill").toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["key-num"] as string, t["key-text"] as string), "Plain keys' fill: --key-num on --key-text").toBeGreaterThanOrEqual(4.5);
      const [oe, ke] = [t["on-enter"] as string, t["key-enter"] as string];
      expect(contrast(oe, ke), "Enter's ring and fill").toBeGreaterThanOrEqual(4.5);
      expect(contrast(mix(oe, ke, 0.75), ke), "Enter's dim").toBeGreaterThanOrEqual(3);
    });
});

// R865 (docs/05 3.10): the Find key's lens and foot bar are drawn in --ring on its --key-fn ground (Plain keys: --key-text, held above),
// at least 3:1 (WCAG 1.4.11, a control told apart) in every family, brightness, High contrast and Plain keys; drawn dead, in
// --key-text-dead, still there (1.5:1)
describe("the Find key's lens and bar (R865)", () => {
  // the rules themselves, read from Keypad.svelte (findkey.spec.ts checks them as drawn): one ink, --ring by default, --key-text under
  // Plain keys, --key-text-dead on a dead Find; a ::before lens and a 4 px inset foot bar above the key shadow; gradients, no mask
  const src = readFileSync(new URL("./keyboard/Keypad.svelte", import.meta.url), "utf8");
  const style = src.slice(src.indexOf("<style>"));
  const rule = (sel: string): string => {
    const at = style.indexOf(`${sel} {`);
    return at < 0 ? "" : style.slice(at, style.indexOf("}", at));
  };
  it("Keypad.svelte draws the lens and the bar in one ink: --ring, Plain keys --key-text, dead --key-text-dead", () => {
    expect(style).toMatch(/--find-ink:\s*var\(--ring\)/);
    expect(rule(':global(:root[data-keys="plain"]) .pad')).toMatch(/--find-ink:\s*var\(--key-text\)/);
    expect(rule('.key[data-key="math"][data-dead="true"]')).toMatch(/--find-ink:\s*var\(--key-text-dead\)/);
    const lens = rule('.key[data-key="math"]::before');
    expect(lens).toMatch(/content:\s*""/);
    expect(lens).toMatch(/position:\s*absolute/);
    expect(lens).toMatch(/color:\s*var\(--find-ink\)/);
    expect(lens).toMatch(/gradient\(/);
    expect(lens).not.toMatch(/mask/);
    expect(rule('.key[data-key="math"]')).toMatch(/box-shadow:\s*inset 0 calc\(-1 \* var\(--find-bar\)\) 0 var\(--find-ink\),\s*var\(--key-drop\)/);
    expect(css).toMatch(/--find-bar:\s*4px;/);
  });
  const all = allThemeBlocks();
  it("reads the 24 theme combinations", () => expect(all).toHaveLength(24));
  for (const [sel, t] of all)
    it(`${sel}: --ring on --key-fn at least 3:1, --key-text-dead on it at least 1.5:1`, () => {
      expect(contrast(t["ring"] as string, t["key-fn"] as string), "--ring on --key-fn").toBeGreaterThanOrEqual(3);
      expect(contrast(t["key-text-dead"] as string, t["key-fn"] as string), "--key-text-dead on --key-fn").toBeGreaterThanOrEqual(1.5);
    });
});
