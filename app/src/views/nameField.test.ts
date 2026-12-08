// SPDX-License-Identifier: GPL-3.0-or-later
// R357: the name field (the store sheet, Vars) takes any defined name. Shift + 9 there opens the symbols palette as a level over the
// sheet (`palette`, not `line`); a Greek pick types its letter into the name, any other pick is refused with the grammar's line; the
// name typed goes on the line through the registry's latexOf; an ASCII engine name (DeltaT beside ΔT) is no stored name's.
import { afterEach, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import type { UserName } from "../engine/defs.ts";
import { NameTable, setNames } from "../engine/nameRegistry.ts";
import { keyboard, type Key } from "../keyboard/keyboard.ts";
import { symbols } from "../keyboard/shiftPalettes.ts";
import { Session } from "../state/session.svelte.ts";
import type { Kv } from "../state/storage.ts";
import { cellLetter, cellPick, nameRefusal } from "./nameField.ts";
import type { Sheet } from "./sheet.svelte.ts";
import { sheetJob, storeKey, type SheetCtx } from "./sheetKeys.ts";
import { findHeld, showStore, typedLatex } from "./storeSheet.svelte.ts";

const key = (id: string): Key => {
  const k = keyboard.byId.get(id);
  if (!k) throw new Error(`no key ${id}`);
  return k;
};
const SHIFT = { shift: true, alpha: false };
const ctx = (kind: SheetCtx["kind"], name?: boolean): SheetCtx => ({ kind, filter: true, numbered: 10, empty: false, cas: false, ...(name === undefined ? {} : { name }) });
const userName = (n: string): UserName => ({ name: n, kind: "var", preview: "5", view: "home", time: 1, mark: "=" });

afterEach(() => setNames(new NameTable()));

describe("Shift + 9 in a name field (R357)", () => {
  it("is the palette, not the line, in the store sheet: a tap with Shift and a flick up", () => {
    expect(storeKey(key("d9"), true, false, false, true)).toEqual({ kind: "palette" });
    expect(storeKey(key("d9"), true, false, false, false)).toEqual({ kind: "palette" });
    expect(sheetJob(key("d9"), ctx("store"), SHIFT, undefined)).toEqual({ kind: "palette" });
    expect(sheetJob(key("d9"), ctx("store"), SHIFT, "shift")).toEqual({ kind: "palette" }); // (a flick's layer comes as its modifiers, sheetAct)
  });
  it("is the palette in Vars (a name field), and Find's own reading elsewhere (Find types 9)", () => {
    expect(sheetJob(key("d9"), ctx("find", true), SHIFT, undefined)).toEqual({ kind: "palette" });
    expect(sheetJob(key("d9"), ctx("find", false), SHIFT, undefined)).toEqual({ kind: "letter", ch: "9" });
  });
  it("the other keys of the store sheet keep their jobs: 9 a digit of the name, Shift + ␣ the line, a letter its letter", () => {
    expect(storeKey(key("d9"), false, false, false, false)).toEqual({ kind: "letter", ch: "9" });
    expect(storeKey(key("space"), true, false, false, false)).toEqual({ kind: "line" });
    expect(storeKey(key("div"), false, false, false, false)).toEqual({ kind: "letter", ch: "T" });
  });
  it("Vars' name field types a key's letter in the case the line types it: T in Home, t in CAS; Find keeps lower case", () => {
    expect(sheetJob(key("div"), ctx("find", true), { shift: false, alpha: false }, undefined)).toEqual({ kind: "letter", ch: "T" });
    expect(sheetJob(key("div"), { ...ctx("find", true), cas: true }, { shift: false, alpha: false }, undefined)).toEqual({ kind: "letter", ch: "t" });
    expect(sheetJob(key("div"), ctx("find", false), { shift: false, alpha: false }, undefined)).toEqual({ kind: "letter", ch: "t" });
    expect(sheetJob(key("x"), ctx("find", true), { shift: false, alpha: false }, undefined)).toEqual({ kind: "letter", ch: "x" });
  });
});

describe("the name field's grammar (R357, name-rules.md section 1)", () => {
  it("refuses a digit first, π, and every letter GREEK_NAMES marks - (ο υ ς, Α); takes Greek letters anywhere and digits after a letter", () => {
    expect(nameRefusal("", "5")).toBe("5 is not a name: a letter first, then letters and digits, one subscript at the end");
    expect(nameRefusal("", "π")).toMatch(/^π is not a name/);
    expect(nameRefusal("ΔT", "π")).toMatch(/^ΔTπ is not a name/);
    for (const ch of ["ο", "ς", "Α"]) expect(nameRefusal("", ch)).toMatch(/is not a name/);
    for (const [f, ch] of [["", "Δ"], ["T", "α"], ["σ", "m"], ["ΔT", "2"], ["", "x"]] as const) expect(nameRefusal(f, ch)).toBeUndefined();
  });
  it("the palette's Greek cells type their letter; the symbols are no letter", () => {
    const by = (id: string) => symbols.items.find((c) => c.id === id)!;
    expect(cellLetter(by("Delta"))).toBe("Δ");
    expect(cellLetter(by("epsilon"))).toBe("ε");
    expect(cellLetter(by("phi"))).toBe("φ");
    for (const id of ["fact", "deg", "inf", "aring", "percent", "arrow"]) expect(cellLetter(by(id))).toBeUndefined();
    expect(cellPick("ΔT", by("alpha"))).toEqual({ ch: "α" });
    expect(cellPick("", by("fact"))).toEqual({ why: "! is not a name: a letter first, then letters and digits, one subscript at the end" });
    expect(cellPick("ΔT", by("deg"))).toEqual({ why: "ΔT° is not a name: a letter first, then letters and digits, one subscript at the end" });
  });
});

describe("the name the store types (R357, through the registry's latexOf)", () => {
  it("ΔT_1 is one name token with its subscript; ΔT and σmax one upright atom; one Greek letter its command", () => {
    expect(typedLatex("ΔT_1", [])).toBe("\\operatorname{\\Delta T}_{1}");
    expect(typedLatex("ΔT", [])).toBe("\\operatorname{\\Delta T}");
    expect(typedLatex("σmax", [])).toBe("\\operatorname{\\sigma max}");
    expect(typedLatex("Tα", [])).toBe("\\operatorname{T\\alpha}");
    expect(typedLatex("α", [])).toMatch(/^\\alpha ?$/); // the built-in stand-in, as Vars inserts it
  });
  it("G393: an ASCII DeltaT typed beside a stored ΔT is its own name, not ΔT's", () => {
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT" }]));
    const names = [userName("DeltaT")];
    expect(findHeld("DeltaT", names)).toBeUndefined();
    expect(findHeld("ΔT", names)?.name).toBe("DeltaT");
    expect(typedLatex("DeltaT", names)).toBe("\\operatorname{DeltaT}");
  });
});

describe("the store sheet's name field (R357)", () => {
  const kv = (): Kv => ({ get: () => Promise.resolve(undefined), set: () => Promise.resolve() });
  it("a refused letter types nothing; a Greek letter and the rest do; Enter stores the name as one token", () => {
    const session = new Session(new FakeCalc(), kv());
    const stored: string[] = [];
    const shell: { sheet: Sheet | null } = { sheet: null };
    showStore({ shell, session, store: (l) => void stored.push(l), folded: () => false, newName() {} }, "5");
    const level = (shell.sheet as Sheet).level;
    expect(level.nameField?.refuse(level.filter, "5")).toMatch(/is not a name/);
    level.type("Δ");
    level.type("T");
    const p = (shell.sheet as Sheet).enter();
    if (p.kind === "run") p.item.run?.();
    expect(stored).toEqual(["\\operatorname{\\Delta T}"]);
  });
});
