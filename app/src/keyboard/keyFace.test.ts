// SPDX-License-Identifier: GPL-3.0-or-later
// R1037 (owner, 2026-12-15): a free key set from Find draws the symbol of a constant or unit (σ, Ω, k, μ₀), a function or template its
// name; the stored label stays the word (spoken names, slot rows). keyFace is the one rule for the keypad and the Your keys cell.
// The sweep reads the generated Find index (`npm run index`; FIND_INDEX=required fails instead of skipping without it).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bindingOf } from "../find/finder.ts";
import { chipSymbol, constInsert } from "../input/insertSymbol.ts";
import { makeIndex } from "../find/testIndex.ts";
import type { IndexItem } from "../find/types.ts";
import { faceText, keyFace } from "./keyFace.ts";

const bind = (label: string, insert: string) => ({ label, action: { insert } });

describe("R1037: the face of a free key's binding", () => {
  it("a constant draws its symbol: σ, and μ with a lowered 0", () => {
    expect(keyFace(bind("sigma", "\\const{sigma}{\\sigma}"))).toEqual([{ t: "σ" }]);
    expect(keyFace(bind("mu_0", "\\const{mu_0}{\\mu_{0}}"))).toEqual([{ t: "μ" }, { t: "0", sub: true }]);
    expect(keyFace(bind("m_e", "\\const{m_e}{m_{\\mathrm{e}}}"))).toEqual([{ t: "m" }, { t: "e", sub: true }]);
  });

  it("a unit or a prefix draws its symbol", () => {
    expect(keyFace(bind("ohm", "\\unit{ohm}{\\mathrm{Ω}}"))).toEqual([{ t: "Ω" }]);
    expect(keyFace(bind("kilo", "\\pfx{k}{\\mathrm{k}}"))).toEqual([{ t: "k" }]);
  });

  it("a symbol that is LaTeX keeps the word, as the factor table's symbolOf rules (Wh)", () => {
    expect(keyFace(bind("Wh", "\\unit{Wh}{W\\cdot\\,h}"))).toEqual([{ t: "Wh" }]);
  });

  it("a function and a template keep their name; a binding with no insert too", () => {
    expect(keyFace(bind("stddev", "\\operatorname{stddev}\\left(#0\\right)"))).toEqual([{ t: "stddev" }]);
    expect(keyFace(bind("cbrt", "\\sqrt[3]{#0}"))).toEqual([{ t: "cbrt" }]);
    expect(keyFace({ label: "Home", action: { special: "home" } })).toEqual([{ t: "Home" }]);
  });

  it("the insert readers: a constant's id and symbol, a chip's symbol, nothing for anything else", () => {
    expect(constInsert("\\const{mu_0}{\\mu_{0}}")).toEqual({ id: "mu_0", symbol: "\\mu_{0}" });
    expect(constInsert("\\const{a{b}{c}")).toBeUndefined();
    expect(constInsert("\\unit{m}{\\mathrm{m}}")).toBeUndefined();
    expect(chipSymbol("\\unit{pc}{\\mathrm{\\%}}")).toBe("%");
    expect(chipSymbol("\\unit{Wh}{W\\cdot\\,h}")).toBeUndefined();
    expect(chipSymbol("\\unit{x}{\\mathrm{deg^{2}}}")).toBeUndefined();
  });

  it("faceText is the runs as one string, a lowered digit as its subscript", () => {
    expect(faceText([{ t: "μ" }, { t: "0", sub: true }], "mu_0")).toBe("μ₀");
    expect(faceText([{ t: "σ" }], "sigma")).toBe("σ");
    expect(faceText([{ t: "m" }, { t: "e", sub: true }], "m_e")).toBe("mₑ");
  });

  it("faceText gives the stored word when a lowered character has no subscript (N_A is not NA, k_B not kB)", () => {
    expect(faceText([{ t: "N" }, { t: "A", sub: true }], "N_A")).toBe("N_A");
    expect(faceText([{ t: "k" }, { t: "B", sub: true }], "k_B")).toBe("k_B");
  });
});

const indexFile = join(dirname(fileURLToPath(import.meta.url)), "../find/_gen/find-index.json");
const raw = (existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : []) as IndexItem[];
const hasIndex = raw.some((it) => it.kind === "unit");

describe.skipIf(!hasIndex)("R1037: every constant, unit and prefix of the Find index", () => {
  it("gives a face with no backslash or brace", () => {
    const index = makeIndex(raw);
    const bad: string[] = [];
    const word: string[] = [];
    let n = 0;
    for (const it of index.items) {
      if (it.kind !== "const" && it.kind !== "unit" && it.kind !== "pfx") continue;
      n++;
      const b = bindingOf(it);
      const face = faceText(keyFace(b), b.label);
      if (/[\\{}]/.test(face) || face === "") bad.push(`${it.id}: ${JSON.stringify(face)}`);
      const sym = constInsert(it.insert)?.symbol ?? chipSymbol(it.insert); // (a face that is the word because the symbol is the word is no fallback)
      if (face === b.label && sym !== b.label) word.push(`${it.id} (${sym ?? "no symbol"})`);
    }
    expect(n).toBeGreaterThan(300);
    expect(bad).toEqual([]);
    // the items that fall back to the word (the report lists them)
    if (process.env["R1037_LIST"]) console.info(`R1037 fallbacks to the word (${word.length} of ${n}): ${word.join(" | ")}`);
  });
});

if (!hasIndex)
  it("the Find index is required", () => {
    if (process.env["FIND_INDEX"] === "required") expect.fail(`${indexFile} is missing or holds functions only`);
  });
