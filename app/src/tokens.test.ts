// SPDX-License-Identifier: GPL-3.0-or-later
// R12b (docs/05 3.10): no colour or size is written directly in a component. Colours come from the theme files
// (style.css and src/theme/*.css, R50b–R50d), sizes, type, radii and motion from the tokens in style.css. This test
// reads every src/**/*.svelte and lists each literal it finds: a length or duration with a unit (px, em, rem, vh, vw,
// pt, ms, s), a #hex, rgb() or hsl() colour, or a named colour in a style. Allowed: 0, unitless numbers (line-height,
// flex, opacity), percentages, fr and ch, a value built from tokens, and a media or container query's condition (CSS cannot
// read a custom property there).
// R1033: every src/**/*.css too, for font sizes only (`font-size` and the `font` shorthand): a px, pt, rem or em literal
// does not follow the --fs-* tokens. An em with a comment on its line saying why (relative to a token-sized parent) passes.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL(".", import.meta.url));

function filesOf(dir: string, ext: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesOf(join(dir, e.name), ext) : e.name.endsWith(ext) ? [join(dir, e.name)] : [],
  );
}

// a minus sign counts (-8px); a number inside a name (--sp-2, translate-x-4px) does not
const LENGTH = /(?<![\w.#]|\w-)-?\d*\.?\d+(?:px|r?em|vh|vw|pt|m?s)\b/g;
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/g;
const NAMED = /:\s*(?:[^;{}]*?[\s,(])?(black|white|red|green|blue|gray|grey|yellow|orange|purple|silver|navy|maroon)\b/g;

/** Comments blanked, line breaks kept, so the line numbers stay. */
function stripComments(src: string): string {
  const blank = (m: string): string => m.replace(/[^\n]/g, " ");
  return src.replace(/<!--[\s\S]*?-->/g, blank).replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, p: string) => p + blank(m.slice(p.length)));
}

/** Every literal colour or size in a component: `file:line: literal`. */
export function hardCoded(file: string, source: string): string[] {
  const src = stripComments(source);
  const styleLine = src.slice(0, Math.max(0, src.indexOf("<style"))).split("\n").length - 1;
  const out: string[] = [];
  src.split("\n").forEach((line, i) => {
    if (/^\s*@(?:media|container)\b/.test(line)) return;
    const inStyle = src.includes("<style") && i >= styleLine;
    const named = inStyle ? [...line.matchAll(NAMED)].map((m) => m[1] as string) : [];
    const found = [...[...line.matchAll(LENGTH), ...line.matchAll(COLOUR)].map((m) => m[0]), ...named];
    for (const f of found) out.push(`${file}:${i + 1}: ${f}`);
  });
  return out;
}

const FONT = /(?<![\w-])font(?:-size)?\s*:\s*([^;{}]*)/g;
const FONT_LITERAL = /(?<![\w.#]|\w-)-?\d*\.?\d+(?:px|pt|r?em)\b/g;
// the body's 16 px is no token: keyboard/fit.ts textZoom divides by it to read Android's text zoom (R703), so it must not scale
const BODY_FONT = "style.css: 16px/1.3 system-ui, sans-serif";

/** Every literal font size in a style sheet: `file:line: literal`. */
export function rawFontSizes(file: string, source: string): string[] {
  const raw = source.split("\n");
  return stripComments(source).split("\n").flatMap((line, i) =>
    [...line.matchAll(FONT)].flatMap((decl) => {
      const value = (decl[1] as string).trim();
      if (`${file}: ${value}` === BODY_FONT) return [];
      const reason = (raw[i] as string).includes("/*");
      return [...value.matchAll(FONT_LITERAL)]
        .map((m) => m[0])
        .filter((l) => !(reason && /[\d.]em$/.test(l)))
        .map((l) => `${file}:${i + 1}: ${l}`);
    }),
  );
}

describe("design tokens (R12b)", () => {
  it("the scanner finds what it should and nothing else", () => {
    const sample = [
      "<script>const a = 3; // 12px in a comment", "const t = `${n}px`;</script>",
      "<div style:width={`${w}px`} style:height=\"12px\"></div>",
      "<style>", "  .a { padding: 0 var(--sp-2); width: 50%; flex: 1 1 0; line-height: 1.1; }", "  /* 8px here is a comment */",
      "  .b { margin: 4px; color: #fff; background: rgb(0 0 0); border-color: black; }", "  @media (max-height: 700px) {", "  @container (max-height: 120px) {", "  .c { animation: x 100ms; font-size: 0.94em; }",
      "  .d { margin: 0 -8px; transform: translate(-50%, calc(-100% - 6px)); gap: var(--sp-2); }", "</style>",
    ].join("\n");
    expect(hardCoded("x.svelte", sample)).toEqual([
      "x.svelte:3: 12px", "x.svelte:7: 4px", "x.svelte:7: #fff", "x.svelte:7: rgb(", "x.svelte:7: black", "x.svelte:10: 100ms", "x.svelte:10: 0.94em",
      "x.svelte:11: -8px", "x.svelte:11: 6px",
    ]);
  });
  it("no colour or size is written directly in any .svelte file", () => {
    const hits = filesOf(SRC, ".svelte").flatMap((f) => hardCoded(f.slice(SRC.length), readFileSync(f, "utf8")));
    expect(hits, `${hits.length} hard-coded values:\n${hits.join("\n")}`).toEqual([]);
  });
  it("the font scanner finds what it should and nothing else (R1033)", () => {
    const sample = [
      "/* font-size: 99px in a comment */",
      ".a { font-size: 14px; padding: 2px; --font-size: 3px; }",
      ".b { font: 700 12px/1 system-ui; } .c { font-size: min(var(--fs-body), 17px); }",
      ".d { font-size: 1.2rem; } .e { font-size: 9pt; }",
      ".f { font-size: 0.85em; }",
      ".g { font-size: .7em; } /* of the token-sized parent */",
      ".h { font-size: var(--fs-ui); } .i { font: inherit; } .j { font-size: 90%; } .k { font: 400 var(--fs-legend) / 1 monospace; }",
    ].join("\n");
    expect(rawFontSizes("x.css", sample)).toEqual(["x.css:2: 14px", "x.css:3: 12px", "x.css:3: 17px", "x.css:4: 1.2rem", "x.css:4: 9pt", "x.css:5: 0.85em"]);
  });
  it("every font size in every .css file comes from a type token (R1033)", () => {
    const hits = filesOf(SRC, ".css").flatMap((f) => rawFontSizes(f.slice(SRC.length), readFileSync(f, "utf8")));
    expect(hits, `${hits.length} raw font sizes:\n${hits.join("\n")}`).toEqual([]);
  });
});

// R1034 (docs/05 3.9, 3.10): the type scale is its base sizes times --type-scale, which the wide layout raises with the window's
// width. --fs-value is not in it: an em, of a text that already scales.
const TYPE_BASE: Record<string, number> = {
  "--fs-cell": 10, "--fs-legend": 11, "--fs-caption": 12, "--fs-small": 13, "--fs-note": 14, "--fs-ui": 15, "--fs-body": 16, "--fs-key-fn": 17,
  "--fs-glyph": 18, "--fs-key": 20, "--fs-input": 22, "--fs-result": 26, "--fs-entry": 28, "--fs-card-max": 17, "--lh-small": 16,
};

describe("the type scale (R1034)", () => {
  const css = stripComments(readFileSync(join(SRC, "style.css"), "utf8"));
  it("every --fs-* token and --lh-small is its base size times --type-scale", () => {
    const got = [...css.matchAll(/(--fs-[\w-]+|--lh-small)\s*:\s*([^;}]+)/g)].map((m) => `${m[1]}: ${(m[2] as string).trim()}`).filter((d) => !d.startsWith("--fs-value:"));
    const want = Object.entries(TYPE_BASE).map(([name, px]) => `${name}: calc(${px}px * var(--type-scale))`);
    expect(got.sort()).toEqual(want.sort());
  });
  it("the bar declares the tokens too, at a scale of 1: it keeps its sizes (docs/03 rule 9)", () => {
    expect(css).toMatch(/:root,\s*\.bar\s*\{[^}]*--fs-note\s*:/);
    expect(css).toMatch(/(?<![\w,]\s*)\.bar\s*\{\s*--type-scale:\s*1;\s*\}/);
  });
});
