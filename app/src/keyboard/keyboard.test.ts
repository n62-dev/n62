// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SAMPLE_CHIPS } from "../input/testChips.ts";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { parse } from "yaml";
import { shippedKeyboard, shippedPalettes } from "./shipped.ts";
import { en } from "../i18n/en.ts";
import { actionFor, cellsIn, gridPlace, type Key, type PaletteItem, KeyboardSpecError, keyboard, labelFor, loadKeyboard, loadPalette, MATHS_ROW, OPENS_SHEET, templates, withDecimalMark, DECIMAL_COMMA } from "./keyboard.ts";

const spec = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../spec/keyboard.yaml"), "utf8");

const all = templates(keyboard);

describe("keyboard spec", () => {
  it("loads: the reference grid (P4), 6 cells per row, 5 in the lower four rows, unique ids and positions", () => {
    expect(keyboard.columns).toBe(6);
    expect(keyboard.rows).toBe(10);
    expect(keyboard.units).toBe(30);
    expect(keyboard.byId.size).toBe(keyboard.keys.length);
    expect([3, 4, 5, 6, 7, 8, 9].map((r) => cellsIn(keyboard, r))).toEqual([6, 6, 6, 5, 5, 5, 5]);
  });

  it("every row is full: rows 3-9 (the reference's r4-r10), and the upper cluster R3 (no gaps, R15c)", () => {
    for (let r = 0; r < keyboard.rows; r++) {
      const used = keyboard.keys.filter((k) => k.row === r).reduce((n, k) => n + k.span, 0);
      expect(used, `row ${r}`).toBe(cellsIn(keyboard, r));
    }
    expect(gridPlace(keyboard, keyboard.byId.get("enter") as Key)).toEqual({ start: 21, span: 10 });
    expect(gridPlace(keyboard, keyboard.byId.get("div") as Key)).toEqual({ start: 25, span: 6 });
  });

  it("the upper cluster is R3 (decisions.md R15c, R723): six user keys, the round pad, the editing wing; no letter line", () => {
    const at = (r: number) => keyboard.keys.filter((k) => k.row === r).sort((a, b) => a.col - b.col).map((k) => k.id);
    expect(at(0)).toEqual(["u1", "u2", "up", "help", "esc"]);
    expect(at(1)).toEqual(["u3", "u4", "left", "right", "undo", "redo"]);
    expect(at(2)).toEqual(["u5", "u6", "down", "select", "deselect"]);
    const k = (id: string) => keyboard.byId.get(id) as Key;
    expect([k("up").col, k("up").span, k("down").col, k("down").span, k("left").col, k("right").col]).toEqual([2, 2, 2, 2, 2, 3]);
    // six user keys in columns 0-1, all empty (D's Home and CAS defaults on U2 and U3 are gone)
    const users = keyboard.keys.filter((k) => k.user);
    expect(users.map((k) => k.id)).toEqual(["u1", "u2", "u3", "u4", "u5", "u6"]);
    for (const u of users) {
      expect(u.col, u.id).toBeLessThan(2);
      expect(u.actions, u.id).toEqual({ primary: { kind: "special", name: "none" } });
      expect(u.label.primary, u.id).toBe("$key.user");
    }
    // the keys that went to the status line (R15c1) and Cancel (now Esc) are no keys any more
    // and View (R146: results mode is R53's handle and swipe), ⇤ and ⇥ (now Undo's and Redo's Shift layers); R278: Copy and Paste
    // left as keys (Shift + Select and Shift + Deselect since R723), and R723: the ☰ key `menu` retired (☰ is on the bar, R722);
    // `help` came back to r0c4 with its own function, Help: an id is never reused for another one (docs/06 3b)
    for (const id of ["apps", "symb", "plot", "num", "cancel", "view", "lstart", "lend", "copy", "paste", "menu", "mode"]) expect(keyboard.byId.has(id), id).toBe(false);
    expect(keyboard.byId.has("app") || keyboard.byId.has("cas")).toBe(false);
    // the wing's layers (point 2)
    expect(actionFor(k("esc"), false, false)).toEqual({ kind: "special", name: "esc" });
    expect(actionFor(k("esc"), true, false)).toEqual({ kind: "special", name: "clear" });
    // R146 (S25's K1, owner 2026-11-06): every pair on one layer, the jumps on the Shift layers
    expect(actionFor(k("undo"), false, false)).toEqual({ kind: "cmd", name: "undo" });
    expect(actionFor(k("undo"), true, false)).toEqual({ kind: "cmd", name: "moveToMathfieldStart" });
    expect(actionFor(k("redo"), false, false)).toEqual({ kind: "cmd", name: "redo" });
    expect(actionFor(k("redo"), true, false)).toEqual({ kind: "cmd", name: "moveToMathfieldEnd" });
    // R863 (owner, 2026-11-22): r0c4's tap is Settings (face ⚙), Shift Help (R197, R723); Select | Deselect at r2c4 and r2c5 (R279)
    expect(actionFor(k("help"), false, false)).toEqual({ kind: "special", name: "settings" });
    expect(actionFor(k("help"), true, false)).toEqual({ kind: "special", name: "help" });
    expect(k("help").label).toEqual({ primary: "$key.gear", shift: "$key.help" });
    expect(actionFor(k("select"), false, false)).toEqual({ kind: "special", name: "selectGrow" });
    expect(actionFor(k("deselect"), false, false)).toEqual({ kind: "special", name: "selectShrink" });
    // R723 (owner, 2026-11-17): Shift + Select is Copy, Shift + Deselect is Paste; Mode has no key (the bar's chips)
    expect(actionFor(k("select"), true, false)).toEqual({ kind: "special", name: "copy" });
    expect(k("select").label).toEqual({ primary: "$key.select", shift: "$key.copy" });
    expect(actionFor(k("deselect"), true, false)).toEqual({ kind: "special", name: "paste" });
    expect(k("deselect").label).toEqual({ primary: "$key.deselect", shift: "$key.paste" });
    expect([k("undo"), k("redo")].map((x) => [x.label.primary, x.label.shift])).toEqual([["$key.undo", "⇤"], ["$key.redo", "⇥"]]);
    for (const id of ["help", "esc", "undo", "redo", "select", "deselect"]) expect(k(id).cls, id).toBe("nav");
    // Copy only on Shift + Select, Paste only on Shift + Deselect, Mode and ☰ on no key (R723)
    for (const key of keyboard.keys)
      for (const [layer, a] of Object.entries(key.actions)) {
        const at = `${key.id}.${layer}`;
        const odd = a.kind === "special" && ((a.name === "copy" && at !== "select.shift") || (a.name === "paste" && at !== "deselect.shift") || a.name === "mode" || a.name === "menu");
        expect(odd, at).toBe(false);
      }
    // R322: Mode left Fmt's Shift cell (R85); R871 filled it: the Fmt key cycle's page; the tap stays Fmt
    expect(actionFor(k("fmt"), true, false)).toEqual({ kind: "special", name: "fmtSettings" });
    expect(k("fmt").label).toEqual({ primary: "$key.fmt", shift: "$key.fmtSettings" });
    expect(k("fmt").actions.primary).toEqual({ kind: "special", name: "fmt" });
    // Shift + Vars is Chars (R725; R723 had reserved it when Paste moved to Shift + Deselect)
    expect(k("vars").actions.shift).toEqual({ kind: "special", name: "chars" });
    expect(k("vars").label.shift).toBe("$key.chars");
    // R193 (docs/04 5.4): Shift + − opens the Base menu for the last result (route.ts: dead with text on the line)
    expect(k("sub").actions.shift).toEqual({ kind: "special", name: "base" });
    expect(k("sub").label.shift).toBe("$key.base");
    expect(k("sub").actions.primary).toEqual({ kind: "type", text: "-" });
    // R187 (docs/04 5.3): Shift + 4 is the matrix sheet (its functions; R188 adds the stored matrices)
    expect(k("d4").actions.shift).toEqual({ kind: "special", name: "matrix" });
    expect(k("d4").label.shift).toBe("$key.matrix");
    expect(k("d4").actions.primary).toEqual({ kind: "type", text: "4" });
    // R330 (docs/04 5.1): Shift + 7 is the list sheet (a reserved cell filled); 7's tap and Alpha + 7 keep their jobs
    expect(k("d7").actions.shift).toEqual({ kind: "special", name: "lists" });
    expect(k("d7").label.shift).toBe("$key.list");
    expect(OPENS_SHEET).toContain("lists");
    expect(k("d7").actions.primary).toEqual({ kind: "type", text: "7" });
    expect(k("d7").actions.alpha).toEqual({ kind: "type", text: "Q" });
    // the controls: Shift + a b/c stays reserved, Shift + Fmt keeps its page
    expect(k("frac").actions.shift).toBeUndefined();
    // the cluster keeps no alpha letters, so no key in it draws the letter line (vertical space, docs/03 rule 9)
    for (const key of keyboard.keys.filter((x) => x.row < MATHS_ROW)) expect(key.label.alpha ?? key.actions.alpha, key.id).toBeUndefined();
    // Esc keeps its G2 cell (r1c5), as does the pad; every other key of the cluster is our choice (☰, Select and Deselect are
    // not the G2's function in their G2 cell)
    expect(k("esc").source).toBe("virtual-calc");
    for (const id of ["u1", "u2", "u3", "u4", "u5", "u6", "help", "undo", "redo", "select", "deselect"]) expect(k(id).source, id).toBe("assumed");
    // a user key may take an Alpha layer (R15c3, the loader test is in userKeys.test.ts) but needs both its legend and action
    const bad = (extra: string) => () => loadKeyboard(parse(spec.replace("{ id: u1, row: 0, col: 0, cls: nav, user: true,", `{ id: u1, row: 0, col: 0, cls: nav, user: true, ${extra}`)));
    expect(bad("alpha: { type: Q },")).toThrow(KeyboardSpecError);
  });

  it("every legend is in the i18n table (a $ label names a message)", () => {
    for (const k of keyboard.keys)
      for (const l of Object.values(k.label)) if (l.startsWith("$")) expect(l.slice(1) in en, `${k.id}: ${l}`).toBe(true);
  });

  // (the loader no longer checks `cls` and `source` against their lists: the shipped app carries no such lists, R193)
  it("every key has a known class", () => {
    for (const k of keyboard.keys) expect(["num", "op", "fn", "ctl", "enter", "nav"], k.id).toContain(k.cls);
  });

  it("every key says where it comes from", () => {
    for (const k of keyboard.keys) expect(["virtual-calc", "assumed", "device"], k.id).toContain(k.source);
    // 37 since R15c2 (42 before): Apps, Symb, Plot, Num and Help left the cluster (their G2 functions are on the status
    // line); R146 brought Help back at its G2 cell (r1c4) in place of View (38); R278 gave that cell to ☰, which is ours (37)
    expect(spec.match(/source: virtual-calc/g)?.length ?? 0).toBeGreaterThanOrEqual(37);
  });

  it("moved functions sit on the reference's keys (P4)", () => {
    const at = (id: string, layer: "primary" | "shift") => keyboard.byId.get(id)?.actions[layer];
    expect(at("d3", "shift")).toMatchObject({ latex: "\\pi" });
    expect(at("d2", "shift")).toMatchObject({ latex: "\\imaginaryI" });
    expect(at("ln", "shift")).toMatchObject({ latex: "\\exponentialE^{#0}" });
    expect(at("log", "shift")).toMatchObject({ latex: "10^{#0}" });
    expect(at("div", "shift")).toMatchObject({ latex: "#@^{-1}" });
    expect(at("dot", "shift")).toEqual({ kind: "type", text: "=" });
    expect(at("enter", "shift")).toEqual({ kind: "special", name: "approxLine" }); // R576: the whole line, entered
    expect(at("pow", "shift")).toMatchObject({ latex: "\\sqrt[#?]{#0}" });
    expect(at("sq", "shift")).toMatchObject({ latex: "\\sqrt{#0}" });
    expect(at("neg", "primary")).toEqual({ kind: "type", text: "-" });
    expect(at("neg", "shift")).toMatchObject({ latex: "\\left|#0\\right|" });
    expect(at("emark", "shift")).toMatchObject({ latex: "\\blacktriangleright" });
    expect(at("mul", "shift")).toMatchObject({ latex: "\\mathbin{\\measuredangle}" });
    expect(at("fmt", "primary")).toEqual({ kind: "special", name: "fmt" });
  });

  it("the division key makes a stacked fraction with the previous argument as numerator (device, 2026-10-11)", () => {
    const div = keyboard.byId.get("div");
    expect(div?.source).toBe("device");
    expect(div?.actions.primary).toMatchObject({ kind: "insert", latex: "\\frac{#@}{#?}" });
  });

  it("alpha reaches A-Z in the reference's key order (r4c1 A … r9c3 Z), then #, :, ;", () => {
    const letters = [...keyboard.keys]
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .flatMap((k) => (k.actions.alpha?.kind === "type" ? [k.actions.alpha.text] : []));
    expect(letters.join("")).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ#:;');
  });

  it("alpha types capitals, shift+alpha lower case, alpha falls back to primary", () => {
    const vars = keyboard.byId.get("vars");
    const d3 = keyboard.byId.get("d3");
    const plus = keyboard.byId.get("add");
    const minus = keyboard.byId.get("sub");
    const sin = keyboard.byId.get("sin");
    if (!vars || !plus || !minus || !sin || !d3) throw new Error("keys missing");
    expect(actionFor(vars, false, true)).toEqual({ kind: "type", text: "A" });
    expect(actionFor(vars, true, true)).toEqual({ kind: "type", text: "a" });
    expect(actionFor(d3, true, true)).toEqual({ kind: "type", text: "#" });
    expect(actionFor(keyboard.byId.get("enter") as Key, false, true)).toEqual({ kind: "special", name: "enter" });
    expect(actionFor(minus, true, false)).toEqual({ kind: "special", name: "base" }); // shift − is the Base menu (R193)
    expect(actionFor(plus, true, false)).toEqual({ kind: "insert", latex: "\\ans", sample: ["\\ans", "7"] }); // docs/04 2.8
    expect(labelFor(sin, true, false)).toBe("sin⁻¹");
  });

  it("in the CAS view Alpha types lower case and Shift + Alpha the capital; the faces follow (R58)", () => {
    const a = keyboard.byId.get("vars") as Key;
    const d3 = keyboard.byId.get("d3") as Key;
    expect(actionFor(a, false, true, false, true)).toEqual({ kind: "type", text: "a" });
    expect(actionFor(a, true, true, false, true)).toEqual({ kind: "type", text: "A" });
    expect(actionFor(a, false, true, false, false)).toEqual({ kind: "type", text: "A" }); // Home unchanged
    expect(labelFor(a, false, true, true)).toBe("a");
    expect(labelFor(a, true, true, true)).toBe("A");
    expect(labelFor(d3, true, true, true)).toBe(d3.label.alpha);
    expect(actionFor(a, true, false, false, true)).toEqual(actionFor(a, true, false)); // the Shift layer is unchanged
    for (const k of keyboard.keys)
      for (const [s, al] of [[false, true], [true, true]] as const) {
        const act = actionFor(k, s, al, false, true);
        if (k.actions.alpha?.kind === "type" && act?.kind === "type") expect(labelFor(k, s, al, true), `${k.id} ${s}`).toBe(act.text);
      }
  });

  it("labelFor follows layerAction: the face is lower case exactly when a tap types lower case (F40)", () => {
    const a = keyboard.byId.get("vars") as Key;
    const d3 = keyboard.byId.get("d3") as Key;
    const enter = keyboard.byId.get("enter") as Key;
    // none, Alpha, Shift + Alpha (one-shot and both locks set shift and alpha the same way)
    expect(labelFor(a, false, false)).toBe(a.label.primary);
    expect(labelFor(a, false, true)).toBe("A");
    expect(labelFor(a, true, true)).toBe("a");
    expect(labelFor(a, true, false)).toBe(a.label.shift ?? "");
    // a symbol has no case; a key whose Alpha falls back to the primary keeps its face
    expect(labelFor(d3, true, true)).toBe(d3.label.alpha);
    expect(labelFor(enter, true, true)).toBe(enter.label.primary);
    for (const k of keyboard.keys)
      for (const [s, al] of [[false, true], [true, true]] as const) {
        const act = actionFor(k, s, al);
        if (k.actions.alpha?.kind === "type" && act?.kind === "type") expect(labelFor(k, s, al), `${k.id} ${s}`).toBe(act.text);
      }
  });

  it("every insert template has a sample, and our parser accepts the sample (rule: one parser case per template)", () => {
    expect(all.length).toBeGreaterThanOrEqual(24);
    for (const t of all) {
      const id = `${t.keyId}/${t.layer}/${t.variant}`;
      expect(t.sample, `${id} needs a sample`).toBeDefined();
      const run = () => latexToGiac((t.sample as readonly [string, string])[0], { chips: SAMPLE_CHIPS, ...(t.units ? { units: true } : {}) });
      if (t.refused) expect(run, `${id} is refused: the parser must say why`).toThrow();
      else expect(run, id).not.toThrow();
    }
  });

  it("template samples really are the template with its placeholders filled", () => {
    for (const t of all) {
      const skeleton = t.latex.replace(/#[?@0]/g, "\u0000").split("\u0000");
      const sample = (t.sample as readonly [string, string])[0];
      let pos = 0;
      for (const part of skeleton) {
        const at = sample.indexOf(part, pos);
        expect(at, `${t.keyId}/${t.layer}/${t.variant}: sample ${sample} does not follow template ${t.latex}`).toBeGreaterThanOrEqual(pos);
        pos = at + part.length;
      }
    }
  });

  // R17: a selection is the argument of a key (the contract is in the spec/keyboard.yaml header; test/selection.spec.ts
  // presses every key with a selection). So an insert template names its argument slot with #0 (the selection or a box)
  // or #@ (the selection or what is before the cursor), never with #? (always an empty box, the selection is lost).
  // The templates below have NO argument slot: a selection is replaced, as typing does. Add a new one on purpose, with a reason.
  const NO_ARGUMENT: Record<string, string> = {
    "emark/primary/normal": "the exponent mark ᴇ: one token, typed like a character (R14)",
    "emark/shift/normal": "store ▸: it follows the value, the name comes after",
    "d2/shift/normal": "i: a constant",
    "d3/shift/normal": "π: a constant",
    "add/shift/normal": "Ans: a value",
    "d0/shift/normal": "%: a character, as the Shift + 9 palette's % cell (R323)",
    "comma/shift/normal": "±: an operator between two numbers (R71)",
    "mul/primary/normal": "×: an operator",
    "mul/shift/normal": "∡: an operator (polar form)",
    "div/primary/line": "÷ in one-line entry: an operator",
    "frac/primary/line": "a b/c in one-line entry: an operator",
    "tmpl:cases/primary/normal": "a table of two lines: no main argument",
    "tmpl:matrix22/primary/normal": "the cells of a matrix are not an argument",
    "tmpl:rowvec/primary/normal": "the cells of a matrix are not an argument",
    "tmpl:colvec/primary/normal": "the cells of a matrix are not an argument",
    // R18, Shift + 6: relations and the infix logic words are operators (NOT and EQ take the selection)
    ...Object.fromEntries(["lt", "le", "gt", "ge", "eqeq", "ne", "and", "or", "xor"].map((id) => [`rel:${id}/primary/normal`, "an operator"])),
    // R18, Shift + 9: every cell is a character: operators (!, →, °, ′, ″, &), constants (∞) and names (Å, Greek)
    ...Object.fromEntries(
      ["fact", "arrow", "inf", "deg", "minute", "second", "amp", "aring", "alpha", "beta", "gamma", "Delta", "delta", "epsilon",
        "theta", "lambda", "mu", "rho", "Sigma", "sigma", "tau", "phi", "chi", "Omega", "percent"].map((id) => [`sym:${id}/primary/normal`, "a character"]),
    ),
    // R725, Shift + Vars: every cell of its own is a character (the key cells × ± ∠ √ are their keys' layers, listed there)
    ...Object.fromEntries(
      keyboard.chars.items.filter((c) => c.key === undefined).map((c) => [`chr:${c.id}/primary/normal`, "a character"]),
    ),
  };
  // The one-line forms of xʸ and x²: a bare caret. EntryController.run() brackets a selection in front of it (R17).
  const CARET = ['\\char"5E '];

  it("every insert template takes the selection as its argument (#0 or #@), or is on the NO_ARGUMENT list (R17)", () => {
    const seen = new Set<string>();
    for (const t of all) {
      const id = `${t.keyId}/${t.layer}/${t.variant}`;
      seen.add(id);
      const takes = t.latex.includes("#@") || t.latex.includes("#0") || CARET.some((c) => t.latex.startsWith(c));
      if (id in NO_ARGUMENT) expect(takes, `${id} is on NO_ARGUMENT but has an argument slot: ${t.latex}`).toBe(false);
      else expect(takes, `${id}: ${t.latex} has no #0 or #@, so a selection would be lost; use #0 for the argument slot`).toBe(true);
    }
    for (const id of Object.keys(NO_ARGUMENT)) expect(seen.has(id), `${id} is on NO_ARGUMENT but is not a template`).toBe(true);
  });

  it("a power key's one-line form never binds the exponent to the last character of a selection (R17)", () => {
    for (const t of all.filter((x) => x.variant === "line")) expect(t.latex.startsWith("#@^"), `${t.keyId}/${t.layer}: use \\left(#@\\right)^…`).toBe(false);
  });

  it("one-line mode swaps the stacked fraction and root for linear forms", () => {
    const div = keyboard.byId.get("div");
    const sq = keyboard.byId.get("sq");
    if (!div || !sq) throw new Error("keys missing");
    expect(actionFor(div, false, false, true)).toEqual({ kind: "insert", latex: "\\div", sample: ["5\\div5", "5/5"] });
    expect(actionFor(sq, true, false, true)).toMatchObject({ latex: "\\operatorname{sqrt}\\left(#0\\right)" });
    expect(actionFor(div, false, false, false)).toMatchObject({ latex: "\\frac{#@}{#?}" });
  });

  it("the Tmpl palette (R10): the reference's 6 × 3 grid, every cell a template, row by row", () => {
    const p = keyboard.palette;
    expect(p.columns).toBe(6);
    expect(p.items.map((i) => i.id)).toEqual([
      "frac", "power", "evalat", "deriv", "cases", "matrix22",
      "sqrt", "nthroot", "limit", "integral", "rowvec", "colvec",
      "abs", "mixed", "sum", "product", "logbase", "dms",
    ]);
    p.items.forEach((it, i) => expect([it.row, it.col], it.id).toEqual([Math.floor(i / 6), i % 6]));
    for (const it of p.items) expect(it.action.kind, it.id).toBe("insert");
    // the cells that are a key's template are that key's action, one-line form included
    expect(p.items.find((i) => i.id === "frac")?.action).toBe(keyboard.byId.get("frac")?.actions.primary);
    expect(p.items.find((i) => i.id === "abs")?.action).toBe(keyboard.byId.get("neg")?.actions.shift);
    // our readings of the photo still to confirm on the G2: none left
    expect(p.items.filter((i) => i.check).map((i) => i.id)).toEqual([]); // evalat, rowvec, mixed: G2 items 34–36
  });

  it("Shift + 6 (R18): the G2's relations and logic, 4 × 3, each cell picked by the key at its place", () => {
    const p = keyboard.relations;
    expect(keyboard.byId.get("d6")?.actions.shift).toEqual({ kind: "special", name: "relations" });
    expect(p.columns).toBe(4);
    expect(p.items.map((i) => i.id)).toEqual(["lt", "le", "gt", "ge", "eqeq", "ne", "and", "or", "not", "xor", "eq"]);
    p.items.forEach((it, i) => expect([it.row, it.col], it.id).toEqual([Math.floor(i / 4), i % 4]));
    // the digit block 7 8 9 ÷ / 4 5 6 × / 1 2 3, cell for cell (the owner's photo, 2026-10-13)
    expect(p.items.map((i) => i.pick)).toEqual(["d7", "d8", "d9", "div", "d4", "d5", "d6", "mul", "d1", "d2", "d3"]);
    for (const it of p.items) {
      const k = keyboard.byId.get(it.pick as string) as Key;
      expect(Math.floor(it.row), it.id).toBe(k.row - 6); // rows 6, 7, 8 of the keypad
      expect(it.col, it.id).toBe(k.col - 1); // the digit columns 1-4
    }
  });

  it("Shift + 9 (R18, R110): the G2's symbols and Greek, 8 × 3, no key labels (G2 item 37); ∞ moved here from the key; % is a fourth row of ours", () => {
    const p = keyboard.symbols;
    expect(keyboard.byId.get("d9")?.actions.shift).toEqual({ kind: "special", name: "symbols" });
    expect(p.columns).toBe(8);
    expect(p.items.map((i) => i.action.latex)).toEqual([
      "!", "\\rightarrow", "\\infty", "\\degree", "\\prime", "\\doubleprime", "\\&", "\\AA",
      "\\alpha", "\\beta", "\\gamma", "\\Delta", "\\delta", "\\varepsilon", "\\theta", "\\lambda",
      "\\mu", "\\rho", "\\Sigma", "\\sigma", "\\tau", "\\varphi", "\\chi", "\\Omega",
      "\\%", // R110: a fourth row of our own, `%` first
    ]);
    p.items.forEach((it, i) => expect([it.row, it.col], it.id).toEqual([Math.floor(i / 8), i % 8]));
    expect(p.items.filter((i) => i.pick !== undefined)).toEqual([]);
    expect(p.items.filter((i) => i.refused).map((i) => i.id)).toEqual(["amp", "aring"]); // Needs a decision (R18 report)
    // R110: the 24 G2 cells carry the palette's source (device); the % cell says in the yaml that it is ours (the loader does not read it)
    const pct = p.items[24] as PaletteItem;
    expect([pct.id, pct.row, pct.col, pct.action.sample]).toEqual(["percent", 3, 0, ["5\\%", "1/20"]]);
    const cells = (parse(spec) as { symbols: { source: string; items: { id: string; source?: string }[] } }).symbols;
    expect(cells.source).toBe("device");
    expect(cells.items.filter((i) => i.source !== undefined).map((i) => [i.id, i.source])).toEqual([["percent", "assumed"]]);
  });

  it("Tmpl opens the palette; a b/c is the fraction while typing", () => {
    expect(keyboard.byId.get("tmpl")?.actions.primary).toEqual({ kind: "special", name: "tmpl" });
    expect(keyboard.byId.get("frac")?.label.primary).toBe("a b/c");
  });

  it("the built app's copy (no sample, source or check) loads to the same keys and palette", () => {
    const slim = shippedKeyboard(parse(spec));
    expect(JSON.stringify(slim)).not.toMatch(/"(sample|source|check)"/);
    const k = loadKeyboard(slim);
    const plain = (a: unknown) => JSON.parse(JSON.stringify(a, (key, v: unknown) => (["sample", "source", "check"].includes(key) ? undefined : v)));
    expect(plain(k.keys)).toEqual(plain(keyboard.keys));
    // R864: a label that is the character its layer types (7 and Q on d7, y on x, = on .) is left out, and loads back (d7 keeps its Shift legend, R330)
    const slimKey = (id: string): unknown => (slim as { keys: { id: string; label: unknown }[] }).keys.find((x) => x.id === id)?.label;
    expect([slimKey("d7"), slimKey("x"), slimKey("dot"), slimKey("space")]).toEqual([{ shift: "$key.list" }, {}, {}, { primary: "␣" }]);
    expect(JSON.stringify(slim)).not.toMatch(/"desc"/);
    // R18, R91: the palettes (Tmpl, Shift + 6, Shift + 9) are not in the start chunk's copy; their own chunk's copy loads to the same cells
    expect(JSON.stringify(slim)).not.toMatch(/"(templates|relations|symbols)":/);
    const pal = shippedPalettes(parse(spec)) as Record<string, unknown>;
    expect(JSON.stringify(pal)).not.toMatch(/"(sample|source|check|desc|keys)"/);
    for (const [s, name] of [["templates", "palette"], ["relations", "relations"], ["symbols", "symbols"]] as const)
      expect(plain(loadPalette(pal[s], s, keyboard.byId, true))).toEqual(plain(keyboard[name]));
  });

  it("rejects broken palettes", () => {
    const key = { id: "a", row: 0, col: 0, cls: "num", label: { primary: "1" }, primary: { insert: "#@^{2}", sample: ["3^{2}", "9"] }, source: "assumed" };
    const doc = (items: object[]) => ({ schema: 1, columns: 2, keys: [key], templates: { columns: 2, items } });
    const own = { id: "t", row: 0, col: 0, insert: "\\sqrt{#?}", sample: ["\\sqrt{4}", "2"] };
    expect(loadKeyboard(doc([own, { id: "k", row: 0, col: 1, key: "a", layer: "primary" }])).palette.items).toHaveLength(2);
    expect(() => loadKeyboard(doc([own, own]))).toThrow(/duplicate/);
    expect(() => loadKeyboard(doc([own, { ...own, id: "u" }]))).toThrow(/taken/);
    expect(() => loadKeyboard(doc([{ ...own, col: 2 }]))).toThrow(/outside/);
    expect(() => loadKeyboard(doc([{ id: "t", row: 0, col: 0, insert: "x" }]))).toThrow(/sample/);
    expect(() => loadKeyboard(doc([{ id: "t", row: 0, col: 0, key: "a", layer: "shift" }]))).toThrow(/no template/);
    expect(() => loadKeyboard(doc([{ id: "t", row: 0, col: 0, key: "nope", layer: "primary" }]))).toThrow(/no template/);
    expect(() => loadKeyboard(doc([{ ...own, key: "a", layer: "primary" }]))).toThrow(/not both/);
    expect(() => loadKeyboard(doc([{ ...own, pick: "nope" }]))).toThrow(/not a key/);
    expect(() => loadKeyboard(doc([{ ...own, pick: "a" }, { ...own, id: "u", col: 1, pick: "a" }]))).toThrow(/two cells/);
  });

  it("contains no trademarked names", () => {
    // (the TeX command \prime, the minutes mark of the DMS template, is not a name)
    expect(spec.replace(/\\(?:double)?prime\b/g, "")).not.toMatch(/\bHP\b|\bPrime\b/i);
  });

  it("rejects broken specs", () => {
    const key = { id: "a", row: 0, col: 0, cls: "num", label: { primary: "1" }, primary: { type: "1" }, source: "assumed" };
    const doc = (k: object[], extra: object = {}) => ({ schema: 1, columns: 2, keys: k, ...extra });
    expect(() => loadKeyboard(doc([key]))).not.toThrow();
    expect(() => loadKeyboard({ ...doc([key]), schema: 2 })).toThrow(KeyboardSpecError);
    expect(() => loadKeyboard(doc([key, key]))).toThrow(/duplicate/);
    expect(() => loadKeyboard(doc([key, { ...key, id: "b" }]))).toThrow(/taken/);
    expect(() => loadKeyboard(doc([{ ...key, col: 2 }]))).toThrow(/outside/);
    expect(() => loadKeyboard(doc([{ ...key, span: 3 }]))).toThrow(/outside/);
    expect(() => loadKeyboard(doc([{ ...key, span: 2 }, { ...key, id: "b", col: 1 }]))).toThrow(/taken/);
    expect(() => loadKeyboard(doc([{ ...key, col: 1 }], { row_columns: { 0: 1 } }))).toThrow(/outside/);
    expect(loadKeyboard(doc([key], { row_columns: { 1: 3 } })).units).toBe(6);
    expect(() => loadKeyboard(doc([{ ...key, primary: { type: "1", cmd: "x" } }]))).toThrow(/exactly one/);
    expect(() => loadKeyboard(doc([{ ...key, primary: { special: "nope" } }]))).toThrow(/special/);
    // (an unknown `cls` or `source` is caught by the shipped spec tests above, no longer by the loader: R193 freed its start-chunk bytes)
    expect(() => loadKeyboard(doc([{ ...key, shift: { type: "2" } }]))).toThrow(/shift needs both/);
  });
});

describe("the decimal comma on the keypad (R57)", () => {
  const dot = keyboard.byId.get("dot") as Key;
  const comma = keyboard.byId.get("comma") as Key;
  it("the . key shows and types MathLive's decimal comma, the , key shows and types ;", () => {
    expect(labelFor(withDecimalMark(dot), false, false)).toBe(",");
    expect(actionFor(withDecimalMark(dot), false, false)).toEqual({ kind: "insert", latex: "{,}" });
    expect(labelFor(withDecimalMark(comma), false, false)).toBe(";");
    expect(actionFor(withDecimalMark(comma), false, false)).toEqual({ kind: "type", text: ";" });
  });
  it("only those two faces change: every other key, position and layer is the same (rule 8)", () => {
    for (const k of keyboard.keys.filter((x) => x.id !== "dot" && x.id !== "comma")) expect(withDecimalMark(k)).toBe(k);
    for (const k of [dot, comma]) {
      const m = withDecimalMark(k);
      expect([m.row, m.col, m.span, m.cls]).toEqual([k.row, k.col, k.span, k.cls]);
      expect(m.actions.shift).toEqual(k.actions.shift);
      expect(m.actions.alpha).toEqual(k.actions.alpha);
      expect(m.label.shift).toBe(k.label.shift);
      expect(m.label.alpha).toBe(k.label.alpha);
    }
  });
  it("what the two keys type is read by the parser as the decimal mark and the argument separator", () => {
    const typed = `\\max\\left(1${DECIMAL_COMMA}5;2\\right)`;
    expect(latexToGiac(typed, { decimalComma: true })).toBe("max(1.5,2)");
  });
});

describe("R585: ∥ takes in the value before it (`infix: true`)", () => {
  it("only Shift + ( ) carries the flag, and its insert has the one #0 the field splits into #0 and a second box", () => {
    const flagged = [...keyboard.byId.values()].flatMap((k) =>
      Object.entries(k.actions).filter(([, a]) => a?.kind === "insert" && a.infix).map(([layer, a]) => [k.id, layer, a]),
    );
    expect(flagged.map(([id, layer]) => `${id}.${layer}`)).toEqual(["paren.shift"]);
    const a = flagged[0]?.[2] as { latex: string };
    expect(a.latex.match(/#0/g)).toHaveLength(1);
    expect(a.latex).not.toMatch(/#[@?]/);
  });
  it("parses `infix: true` (the one action key beside `insert`)", () => {
    const kb = loadKeyboard(parse(`schema: 1\ncolumns: 1\nkeys:\n  - { id: k, row: 0, col: 0, cls: fn, label: { primary: k }, primary: { insert: "\\\\operatorname{par}\\\\left(#0\\\\right)", infix: true, sample: ["\\\\operatorname{par}\\\\left(1,2\\\\right)", "par(1,2)"] }, source: assumed }\n`));
    expect(kb.byId.get("k")?.actions.primary).toMatchObject({ kind: "insert", infix: true });
  });
});
