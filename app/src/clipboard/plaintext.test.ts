// SPDX-License-Identifier: GPL-3.0-or-later
// R134: what people paste is plain text. Every cell of the Symbols palette, every constant chip and every unit slot's
// LaTeX (plain and rare) read through entryText leaves no backslash and no brace. The constants and units are the Find
// index's (npm run index; FIND_INDEX=required fails instead of skipping when it is missing).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { constChip } from "../entry/macros.ts";
import type { IndexItem } from "../find/types.ts";
import { SlotModel, slotCatalogue } from "../units/slot.ts";
import { sessionCsv, sessionLatex, type CopySource } from "./text.ts";
import type { DisplayContext } from "../state/displayMode.ts";
import { entryText, exportLatex, PLAIN_COMMANDS } from "./plaintext.ts";

const here = dirname(fileURLToPath(import.meta.url));
const indexFile = join(here, "../find/_gen/find-index.json");
const index: IndexItem[] = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]) : [];
const hasIndex = index.some((it) => it.kind === "unit" && it.si !== undefined);
const needIndex = (): boolean => {
  if (hasIndex) return true;
  if (process.env["FIND_INDEX"] === "required") expect.fail("app/src/find/_gen/find-index.json is missing or holds functions only; run npm run index");
  return false;
};

interface Action {
  insert?: string;
  sample?: [string, string];
  line?: Action;
}
interface Key {
  id: string;
  primary?: Action;
  shift?: Action;
}
interface TemplateItem extends Action {
  id: string;
  key?: string;
  layer?: "primary" | "shift";
}
const kb = parse(readFileSync(join(here, "../../../spec/keyboard.yaml"), "utf8")) as {
  symbols: { items: { id: string; insert: string; desc: string }[] };
  keys: Key[];
  templates: { items: TemplateItem[] };
};
const PALETTE = kb.symbols.items;
const clean = (s: string): boolean => !/[\\{}]/.test(s);

describe("plain text of what is shared (R134)", () => {
  it("every insert of the Symbols palette has its text, and the command table holds no name the palette lacks for a letter", () => {
    for (const c of PALETTE) {
      const t = entryText(`2${c.insert}`);
      expect(clean(t), `${c.id}: ${t}`).toBe(true);
      const name = /^\\([A-Za-z]+)$/.exec(c.insert)?.[1];
      if (name !== undefined && !["rightarrow"].includes(name)) expect(PLAIN_COMMANDS, c.id).toContain(name);
    }
    expect(entryText("\\alpha")).toBe("α");
    expect(entryText("\\varepsilon")).toBe("ε");
    expect(entryText("\\varphi")).toBe("φ");
    expect(entryText("\\Delta")).toBe("Δ");
    expect(entryText("\\Omega")).toBe("Ω");
  });

  it("every constant chip (symbol with braces, Greek, \\mathrm) is plain", () => {
    if (!needIndex()) return;
    const consts = index.filter((it) => it.kind === "const");
    expect(consts.length).toBeGreaterThan(40);
    for (const it of consts) {
      const m = /^\\const\{([^{}]*)\}\{(.*)\}$/.exec(it.insert ?? "");
      const t = entryText(`${constChip(m?.[1] ?? "", m?.[2] ?? "")}\\times2`);
      expect(clean(t), `${it.id}: ${t}`).toBe(true);
    }
  });

  it("every unit slot's LaTeX, plain and rare, is plain", () => {
    if (!needIndex()) return;
    const cat = slotCatalogue(index);
    const ids = [...cat.units.keys()];
    expect(ids.length).toBeGreaterThan(300);
    const lines: string[] = [];
    for (const id of ids) {
      const plain = new SlotModel(cat);
      plain.apply({ do: "unit", id });
      lines.push(plain.latex);
      const rare = new SlotModel(cat);
      rare.apply({ do: "pair", prefix: "M", id });
      rare.apply({ do: "power", n: 2 });
      rare.apply({ do: "per" });
      rare.apply({ do: "unit", id: "s" });
      lines.push(rare.latex);
      const root = new SlotModel(cat);
      root.apply({ do: "sqrt" });
      root.apply({ do: "pair", prefix: "k", id });
      lines.push(root.latex);
    }
    expect(lines.some((l) => l.includes("\\class{pas-rare}"))).toBe(true);
    for (const l of lines) {
      const t = entryText(`5\\,${l}\\to\\,${l}`);
      expect(clean(t), `${l} → ${t}`).toBe(true);
    }
  });
  it("templates, functions, relations and the mixed number read as people write them (R199, F180)", () => {
    const cases: [string, string][] = [
      ["\\sum_{k=1}^{10}k", "sum(k=1..10) k"],
      ["\\prod_{k=1}^{3}k", "prod(k=1..3) k"],
      ["\\sqrt[3]{8}", "root(3, 8)"],
      ["\\lim_{x\\to0}x", "lim(x→0) x"],
      ["\\sin\\left(x\\right)", "sin(x)"],
      ["2\\mathbin{\\measuredangle}30", "2∡30"],
      ["a\\leq b", "a ≤ b"],
      ["a\\rightarrow b", "a → b"],
      ["\\leq", "≤"],
      ["2\\tfrac12", "2 1/2"],
      ["2\\tfrac{11}{13}", "2 11/13"],
      ["\\frac12", "1/2"],
      ["1.5\\emark-3", "1.5E-3"],
      ["\\log_{16}\\left(256\\right)", "log_16(256)"],
      ["\\sum_{k=1}^{n+1}\\left(k^{2}\\right)", "sum(k=1..(n+1)) (k^2)"],
      ["\\sqrt[3]{x+1}+\\sqrt{4}", "root(3, x+1)+sqrt(4)"],
    ];
    for (const [latex, text] of cases) expect(entryText(latex), latex).toBe(text);
  });

  it("a list, a matrix, cases and an integral read as people write them, with no backslash (R306)", () => {
    const cases: [string, string][] = [
      ["\\left\\{1,2,3\\right\\}", "{1,2,3}"],
      ["\\left\\{\\right\\}", "{}"],
      ["\\operatorname{stats1}\\left(\\left\\{1,2,3,4\\right\\}\\right)", "stats1({1,2,3,4})"],
      ["\\operatorname{linreg}\\left(\\left\\{1,2,3\\right\\},\\left\\{2,4,7\\right\\}\\right)", "linreg({1,2,3},{2,4,7})"],
      ["M:=\\begin{pmatrix}1&2\\\\9&4\\end{pmatrix}", "M:=[[1,2],[9,4]]"],
      ["\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}", "[[1,2],[3,4]]"],
      ["\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}", "[[1,2],[3,4]]"],
      ["\\begin{pmatrix}5\\end{pmatrix}", "[[5]]"],
      ["\\begin{pmatrix}1 & 2\\end{pmatrix}", "[[1,2]]"],
      ["\\begin{pmatrix}1\\\\ 2\\end{pmatrix}", "[[1],[2]]"],
      ["\\begin{pmatrix}\\frac{1}{2} & x^{2}\\\\ \\sqrt{2} & \\pi\\end{pmatrix}", "[[1/2,x^2],[sqrt(2),π]]"],
      ["\\begin{cases}x & \\text{if }x=0\\\\ 1 & \\text{if }x=1\\end{cases}", "{x if x=0; 1 if x=1}"],
      ["\\int_{-1}^{10}x^2\\,\\mathrm{d}x", "int(-1..10) x^2 dx"],
      ["\\int_{0}^{\\pi}\\sin\\left(x\\right)\\,\\mathrm{d}x", "int(0..π) sin(x) dx"],
      ["\\int_{a+1}^{2b}t\\,\\mathrm{d}t", "int((a+1)..2b) t dt"],
      ["\\frac{\\partial x^2}{\\partial x}", "∂/∂x (x^2)"],
      ["\\left.x^2\\right|_{x=3}", "(x^2 | x=3)"],
      ["\\left.\\frac{1}{x}\\right|_{x=2}+1", "(1/x | x=2)+1"],
    ];
    for (const [latex, text] of cases) {
      expect(entryText(latex), latex).toBe(text);
      expect(entryText(latex), latex).not.toContain("\\");
    }
  });

  it("the decimal comma setting, not the entry, picks `;` between elements: a whole-number matrix too (R306 fix 2, R100)", () => {
    const comma = { decimalComma: true };
    const cases: [string, string][] = [
      ["\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}", "[[1;2];[3;4]]"],
      ["\\begin{pmatrix}1{,}5 & 2\\\\ 3 & 4\\end{pmatrix}", "[[1,5;2];[3;4]]"],
      ["\\left\\{1{,}5;2\\right\\}", "{1,5;2}"],
    ];
    for (const [latex, text] of cases) expect(entryText(latex, comma), latex).toBe(text);
    // without the setting a point is the mark, and the comma separates
    expect(entryText("\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}")).toBe("[[1,2],[3,4]]");
  });

  it("a fraction part is bare only as a call of a known function; an implied product keeps its brackets (R306 fix 1)", () => {
    const cases: [string, string][] = [
      ["\\frac{1}{x\\left(x+1\\right)}", "1/(x(x+1))"],
      ["\\frac{a}{b\\left(c\\right)}", "a/(b(c))"],
      ["\\frac{\\operatorname{f}\\left(x\\right)}{2}", "(f(x))/2"],
      ["\\frac{\\sin\\left(x\\right)}{\\cos\\left(x\\right)}", "sin(x)/cos(x)"],
      ["\\frac{1}{\\ln\\left(2\\right)}", "1/ln(2)"],
    ];
    for (const [latex, text] of cases) expect(entryText(latex), latex).toBe(text);
  });

  it("every template of the Tmpl palette and the list and matrix keys read with no backslash and no brace group (R306)", () => {
    const keys = new Map(kb.keys.map((k) => [k.id, k]));
    const samples: [string, string][] = [];
    for (const it of kb.templates.items) {
      const a = it.key !== undefined ? keys.get(it.key)?.[it.layer ?? "primary"] : it;
      expect(a?.sample, it.id).toBeDefined();
      samples.push([it.id, a!.sample![0]]);
      if (a?.line?.sample) samples.push([`${it.id} (one-line)`, a.line.sample[0]]);
    }
    for (const id of ["d8", "d5"]) {
      const a = keys.get(id)?.shift;
      expect(a?.sample, id).toBeDefined();
      samples.push([id, a!.sample![0]]);
    }
    expect(samples.length).toBeGreaterThan(18);
    for (const [id, latex] of samples) {
      const t = entryText(latex);
      expect(t, `${id}: ${latex} → ${t}`).not.toMatch(/\\/);
      // braces only as a list or a piecewise, never a LaTeX group left over
      if (!/\\left\\{|\\begin\{cases\}/.test(latex)) expect(t, `${id}: ${latex} → ${t}`).not.toMatch(/[{}]/);
    }
    const read = (latex: string): string => entryText(latex);
    expect(read("\\sum_{k=1}^{10}\\left(k^2\\right)")).toBe("sum(k=1..10) (k^2)");
    expect(read("\\prod_{k=1}^{10}\\left(k\\right)")).toBe("prod(k=1..10) (k)");
    expect(read("\\lim_{x\\to0}\\left(\\frac{\\sin\\left(x\\right)}{x}\\right)")).toBe("lim(x→0) (sin(x)/x)");
    expect(read("\\left|-3\\right|")).toBe("|-3|");
    expect(read("30\\degree15\\prime36\\doubleprime")).toBe("30°15′36″");
  });

  it("a root with no braces, as MathLive writes the √ key's one-token radicand, reads sqrt(…) (R584, F364)", () => {
    const cases: [string, string][] = [
      ["\\sqrt2", "sqrt(2)"],
      ["2\\sqrt3", "2sqrt(3)"],
      ["2\\sqrt{3}", "2sqrt(3)"],
      ["\\sqrt x", "sqrt(x)"],
      ["\\sqrt{x}", "sqrt(x)"],
      ["\\sqrt\\pi", "sqrt(π)"],
      ["\\frac{\\sqrt2}{3}", "sqrt(2)/3"],
      ["\\sqrt2+\\sqrt{3}", "sqrt(2)+sqrt(3)"],
      ["\\sqrt\\imaginaryI", "sqrt(i)"],
      ["\\sqrt\\exponentialE", "sqrt(e)"],
      ["\\sqrt\\ans", "sqrt(Ans)"],
      ["\\sqrt[3]{27}", "root(3, 27)"],
    ];
    for (const [latex, text] of cases) expect(entryText(latex), latex).toBe(text);
  });
});

describe("Copy writes a product of names with its dot (R354, K7)", () => {
  it.each([
    ["F1\\left(2.5\\right)", "F·1(2.5)"],
    ["ab", "a·b"],
    ["\\Delta T", "Δ·T"],
    ["\\operatorname{\\Delta T}", "ΔT"],
    ["2x", "2x"],
  ])("%s is %s", (latex, text) => {
    expect(entryText(latex)).toBe(text);
  });
});

describe("LaTeX export writes an ᴇ number as a·10ⁿ (F621)", () => {
  it.each([
    ["2\\emark-50", "2\\times10^{-50}"],
    ["1.5\\emark3", "1.5\\times10^{3}"],
    ["1{,}5\\emark+3", "1{,}5\\times10^{+3}"],
    ["3.\\emark3", "3.\\times10^{3}"],
    [".5\\emark3", ".5\\times10^{3}"],
    ["2\u1D07-50", "2\\times10^{-50}"],
    ["1.5\\emark-3\\pm1\\emark-4", "1.5\\times10^{-3}\\pm1\\times10^{-4}"],
    // brackets where the product would bind otherwise (÷, a postfix), or TeX would refuse a second superscript
    ["1\\div2\\emark3", "1\\div\\left(2\\times10^{3}\\right)"],
    ["1/-2\\emark3", "1/-\\left(2\\times10^{3}\\right)"],
    ["2\\emark1!", "\\left(2\\times10^{1}\\right)!"],
    ["2\\emark1\\%", "\\left(2\\times10^{1}\\right)\\%"],
    ["2\\emark3^{2}", "\\left(2\\times10^{3}\\right)^{2}"],
    ['2\\emark3\\char"5E 2', '\\left(2\\times10^{3}\\right)\\char"5E 2'],
    // no whole exponent (an error row's input): the mark stays as a letter
    ["2\\emark", "2\\mathrm{E}"],
    ["2\\emark3.5", "2\\mathrm{E}3.5"],
  ])("%s is %s", (latex, tex) => {
    expect(exportLatex(latex)).toBe(tex);
  });

  it("the .tex line of the input 2ᴇ−50; the CSV line keeps 2E-50", () => {
    const ctx: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };
    const row: CopySource = { latex: "2\\emark-50", status: "error", text: "x" };
    expect(sessionLatex([row], {}, ctx, "v").split("\n")[1]).toBe("\\begin{align*}2\\times10^{-50} &\\rightarrow \\text{x}\\end{align*}");
    expect(sessionCsv([row], {}, ctx).split("\r\n")[1]).toContain("2E-50,");
  });
});

describe("a picked chip keeps its brackets where something binds to it (F672)", () => {
  const km = "1\\htmlStyle{color:var(--muted);font-size:smaller}{\\,\\text{km}}";
  it.each([
    // [the line, as text, as LaTeX]
    ["\\res{1}{-1.5}^{2}", "(-1.5)^2", "\\left(-1.5\\right)^{2}"],
    ["5-\\res{1}{-1.5}", "5-(-1.5)", "5-\\left(-1.5\\right)"],
    ["\\res{1}{3+4\\mathrm{i}}^{2}", "(3+4i)^2", "\\left(3+4\\mathrm{i}\\right)^{2}"],
    ["\\res{1}{4\\mathrm{i}}^2", "(4i)^2", "\\left(4\\mathrm{i}\\right)^2"],
    ["\\res{1}{a+b}^{2}", "(a+b)^2", "\\left(a+b\\right)^{2}"],
    ["\\res{1}{a+b}\\times2", "(a+b)×2", "\\left(a+b\\right)\\times2"],
    ["\\res{1}{a+b}\\div2", "(a+b)÷2", "\\left(a+b\\right)\\div2"],
    ["\\res{1}{-3}!", "(-3)!", "\\left(-3\\right)!"],
    ["\\res{1}{-3}\\%", "(-3)%", "\\left(-3\\right)\\%"],
    ["-\\res{1}{a+b}", "-(a+b)", "-\\left(a+b\\right)"],
    ["\\res{1}{10^{-10}}^{-1}", "(10^-10)^-1", "\\left(10^{-10}\\right)^{-1}"],
    ["\\res{1}{6.67\\times10^{-10}}^{-1}", "(6.67×10^-10)^-1", "\\left(6.67\\times10^{-10}\\right)^{-1}"],
    ["5\\div\\res{1}{6.67\\times10^{-10}}", "5÷(6.67×10^-10)", "5\\div\\left(6.67\\times10^{-10}\\right)"],
    ["\\res{1}{\\frac{1}{3}}^{2}", "(1/3)^2", "\\left(\\frac{1}{3}\\right)^{2}"],
    [`\\res{1}{${km}}^{2}`, "(1 km)^2", "\\left(1\\,\\text{km}\\right)^{2}"],
    // controls: an unsigned plain number, a letter, a constant's symbol, a chip nothing binds to, a pair already there
    ["\\res{1}{1.5}^{2}", "1.5^2", "1.5^{2}"],
    ["\\res{1}{1{,}5}^{2}", "1,5^2", "1{,}5^{2}"],
    ["\\res{1}{x}^{2}", "x^2", "x^{2}"],
    ["\\const{mu_0}{\\mu_{0}}^{2}", "μ_0^2", "\\mathrm{\\mu_{0}}^{2}"],
    ["\\res{1}{-1.5}", "-1.5", "-1.5"],
    ["2+\\res{1}{-1.5}", "2+-1.5", "2+-1.5"],
    ["\\res{1}{a+b}-2", "a+b-2", "a+b-2"],
    ["\\left(\\res{1}{-1.5}\\right)^{2}", "(-1.5)^2", "\\left(-1.5\\right)^{2}"],
    ["\\res{1}{\\left(1\\right)+\\left(2\\right)}^{2}", "((1)+(2))^2", "\\left(\\left(1\\right)+\\left(2\\right)\\right)^{2}"],
    ["\\res{1}{\\left(a+b\\right)}^{2}", "(a+b)^2", "\\left(a+b\\right)^{2}"],
    ["\\res{1}{\\left[1,2\\right]}^{2}", "[1,2]^2", "\\left[1,2\\right]^{2}"],
    ["\\res{1}{\\left\\{1,2\\right\\}}\\times2", "{1,2}×2", "\\left\\{1,2\\right\\}\\times2"],
    ["\\res{1}{\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}}^{2}", "[[1,2],[3,4]]^2", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}^{2}"],
    // the one-line caret (`\\char"5E`, what x² and xʸ insert there) is a power too, in the .tex line as well
    ['\\res{1}{-1.5}\\char"5E 2', "(-1.5)^2", '\\left(-1.5\\right)\\char"5E 2'],
    ['\\res{1}{3+4\\mathrm{i}}\\char"5E 2', "(3+4i)^2", '\\left(3+4\\mathrm{i}\\right)\\char"5E 2'],
    ['\\res{1}{a+b}\\char"5E 2', "(a+b)^2", '\\left(a+b\\right)\\char"5E 2'],
    ['\\res{1}{6.67\\times10^{-10}}\\char"5E -1', "(6.67×10^-10)^-1", '\\left(6.67\\times10^{-10}\\right)\\char"5E -1'],
    ['2\\char"5E \\res{1}{-1.5}', "2^-1.5", '2\\char"5E \\left(-1.5\\right)'],
    ['\\res{1}{1.5}\\char"5E 2', "1.5^2", '1.5\\char"5E 2'],
  ])("%s is %s", (latex, text, tex) => {
    expect(entryText(latex)).toBe(text);
    expect(exportLatex(latex)).toBe(tex);
  });

  it("a fraction part or an exponent gets one pair, not two", () => {
    expect(entryText("\\frac{\\res{1}{a+b}}{2}")).toBe("(a+b)/2");
    expect(entryText("2^{\\res{1}{-1.5}}")).toBe("2^-1.5");
    expect(entryText("\\sqrt{\\res{1}{a+b}}")).toBe("sqrt(a+b)");
    // the chip as the bare argument of ^ or √: a brace group, so the whole value stays under it
    expect(entryText("2^\\res{1}{-1.5}")).toBe("2^-1.5");
    expect(entryText("\\sqrt\\res{1}{a+b}")).toBe("sqrt(a+b)");
    expect(exportLatex("\\sqrt\\res{1}{a+b}")).toBe("\\sqrt{a+b}");
  });

  // R1097f1: brackets unless both neighbours are neutral, whatever construct stands there
  it.each([
    ['2\\char"5E \\res{1}{-1.5}\\char"5E 2', "2^(-1.5)^2", '2\\char"5E \\left(-1.5\\right)\\char"5E 2'],
    ["\\res{1}{a+b}\\mathbin{\\measuredangle}30", "(a+b)∡30", "\\left(a+b\\right)\\mathbin{\\measuredangle}30"],
    ["5\\mathbin{\\measuredangle}\\res{1}{6\\times10^{2}}", "5∡(6×10^2)", "5\\mathbin{\\measuredangle}\\left(6\\times10^{2}\\right)"],
    ["\\res{1}{3+4\\mathrm{i}}\u2030", "(3+4i)‰", "\\left(3+4\\mathrm{i}\\right)\u2030"],
    ["\\res{1}{3+4\\mathrm{i}}\\left|-2\\right|", "(3+4i)|-2|", "\\left(3+4\\mathrm{i}\\right)\\left|-2\\right|"],
    ["\\left|-2\\right|\\res{1}{a+b}", "|-2|(a+b)", "\\left|-2\\right|\\left(a+b\\right)"],
    ["\\res{1}{a+b}\\int_{0}^{1}x\\,\\mathrm{d}x", "(a+b)int(0..1) x dx", "\\left(a+b\\right)\\int_{0}^{1}x\\,\\mathrm{d}x"],
    ["\\res{1}{a+b}\\sum_{k=1}^{3}k", "(a+b)sum(k=1..3) k", "\\left(a+b\\right)\\sum_{k=1}^{3}k"],
    ["5\\bmod\\res{1}{6\\times10^{2}}", "5\\bmod(6×10^2)", "5\\bmod\\left(6\\times10^{2}\\right)"],
    // the bare argument of a power or a root: its brace group stays, one pair and never two
    ["2^\\res{1}{-1.5}!", "2^(-1.5)!", "2^{\\left(-1.5\\right)}!"],
    ["2^\\res{1}{a+b}!", "2^(a+b)!", "2^{\\left(a+b\\right)}!"],
    ["2^\\res{1}{12}+1", "2^12+1", "2^{12}+1"],
    ["x_\\res{1}{-1.5}!", "x_(-1.5)!", "x_{\\left(-1.5\\right)}!"],
    ["\\sqrt\\res{1}{a+b}^{2}", "sqrt(a+b)^2", "\\sqrt{\\left(a+b\\right)}^{2}"],
    ["\\sqrt[3]\\res{1}{a+b}", "root(3, a+b)", "\\sqrt[3]{a+b}"],
    ["\\sum_{k=1}^\\res{1}{a+b}k", "sum(k=1..(a+b)) k", "\\sum_{k=1}^{\\left(a+b\\right)}k"],
    ["\\frac{\\partial \\res{1}{a+b}}{\\partial x}", "∂/∂x (a+b)", "\\frac{\\partial \\left(a+b\\right)}{\\partial x}"],
    // a chip that starts with a letter never runs into the command before it, nor one that ends in a command into the letter after it
    ["2\\leq\\res{1}{a+b}", "2 ≤ a+b", "2\\leq a+b"],
    ["2\\res{1}{\\pi}x", "2π x", "2\\pi x"],
    // controls: a CAS product of letters, bracketed already before R1097f1; the row's end is `\\\\`, not half of a space command
    ["\\res{1}{ab x}^{2}", "(ab x)^2", "\\left(ab x\\right)^{2}"],
    ["\\begin{pmatrix}1\\\\ \\res{1}{-1.5}\\end{pmatrix}", "[[1],[-1.5]]", "\\begin{pmatrix}1\\\\ -1.5\\end{pmatrix}"],
  ])("R1097f1: %s is %s", (latex, text, tex) => {
    expect(entryText(latex)).toBe(text);
    expect(exportLatex(latex)).toBe(tex);
  });

  it.each(["-1.5", "3+4\\mathrm{i}", "a+b", "6.67\\times10^{-10}", "ab x"])("between neutral neighbours %s takes no pair in the LaTeX", (v) => {
    const chip = `\\res{1}{${v}}`;
    for (const [before, after] of [
      ["", ""], ["2+", "+1"], ["", "-1"], ["\\left|", "\\right|"], ["\\sin\\left(", "\\right)"], ["(", ")"],
      ["\\begin{pmatrix}", "&1\\\\2&3\\end{pmatrix}"], ["\\begin{pmatrix}1&", "\\\\2&3\\end{pmatrix}"], ["\\begin{pmatrix}1&2\\\\", "&3\\end{pmatrix}"],
      ["\\left\\{", ",2\\right\\}"], ["\\left\\{1,", ",2\\right\\}"], ["\\left\\{1;", "\\right\\}"], ["\\frac{", "}{2}"], ["\\frac{1}{", "}"], ["2^{", "}"],
      ["x=", ""], ["x\\ne ", "\\ne y"], ["1<", "\\le 3"], ["x:=", ""], ["", "\\blacktriangleright A"], ["x\\to ", ""], ["5\\pm ", ""], ["", "\\pm0.1"],
      ["\\left.", "\\right|_{x=3}"], ["\\left\\lfloor ", "\\right\\rfloor"], ["1+\\,", "\\,+2"],
    ] as const) {
      const tex = (s: string): string => s.replace("\\blacktriangleright", "\\rightarrow");
      expect(exportLatex(before + chip + after)).toBe(tex(before + v + after));
    }
  });

  it("the decimal comma's {,} is a character of its group: a fraction, a root, one in the other (F672)", () => {
    const comma = { decimalComma: true };
    expect(entryText("\\frac{1{,}5}{2}", comma)).toBe("1,5/2");
    expect(entryText("\\sqrt{2{,}25}", comma)).toBe("sqrt(2,25)");
    expect(entryText("\\sqrt{\\frac{1{,}5}{2}}", comma)).toBe("sqrt(1,5/2)");
    expect(entryText("\\frac{\\sqrt{2{,}25}}{1{,}5}^{0{,}5}", comma)).toBe("sqrt(2,25)/1,5^0,5");
    expect(entryText("\\sqrt[3]{3{,}375}", comma)).toBe("root(3, 3,375)");
  });
});

// R1102 (F681): a row whose key put the chip in brackets is exported with that one pair; R1124 (F688): beside × and ÷ too
it.each([
  ["2\\times\\left(\\res{1}{3+4\\mathrm{i}}\\right)", "2×(3+4i)", "2\\times\\left(3+4\\mathrm{i}\\right)"],
  ["\\left(\\res{1}{3+4\\mathrm{i}}\\right)\\div2", "(3+4i)÷2", "\\left(3+4\\mathrm{i}\\right)\\div2"],
  ["\\left(\\res{1}{-1.5}\\right)^{2}", "(-1.5)^2", "\\left(-1.5\\right)^{2}"],
  ["\\left(\\res{1}{-1.5}\\right)!", "(-1.5)!", "\\left(-1.5\\right)!"],
  ["\\left(\\res{1}{3+4\\mathrm{i}}\\right)^{-1}", "(3+4i)^-1", "\\left(3+4\\mathrm{i}\\right)^{-1}"],
  ["\\left(\\res{1}{-1.5}\\right)\\char\"5E 2", "(-1.5)^2", "\\left(-1.5\\right)\\char\"5E 2"],
])("R1102: %s holds one pair", (latex, text, tex) => {
  expect(entryText(latex)).toBe(text);
  expect(exportLatex(latex)).toBe(tex);
});
