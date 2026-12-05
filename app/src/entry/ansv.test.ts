// SPDX-License-Identifier: GPL-3.0-or-later
// R836 (owner, 2026-11-20, H3): a history row that used Ans draws and copies the value Ans had (`\ansv{shown}`, the drawing
// only); the line and a recall keep the live `\ans`. The cases the browser sees (the chip drawn in a row, the text writers
// through the menu) are app/test/ansfrozen.spec.ts. Expected values are derived: 5² = 25, 1/3 to 12 digits is 0.333333333333.
import { convertLatexToMarkup, validateLatex } from "mathlive/ssr";
import { describe, expect, it } from "vitest";
import { entryText, exportLatex, mapAnsv } from "../clipboard/plaintext.ts";
import { sessionLatex, sessionText, type CopySource } from "../clipboard/text.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { FakeCalc } from "../calc/fake.ts";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { Session, type HistoryItem } from "../state/session.svelte.ts";
import { CHIP_MACROS, ENTRY_MACROS } from "./macroTable.ts";
import { freezeAns, spokenAns, thawAns } from "./macros.ts";
import { withEntryMacros } from "../render/macros.ts";
import { frozenInput } from "./ansForm.ts";
import { decimalFromString } from "../engine/format.ts";
import { restoredItem } from "../state/storedItem.ts";
import { workReport } from "../clipboard/workReport.ts";

const text = (m: string): string => m.replace(/<[^>]*>/g, "");
const CTX = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" } as const;
const five = { value: "5", exact: true, shown: "5", from: "u1" };
const third = { value: "1/3", exact: true, shown: "0.333\\,333\\,333\\,333", from: "u1" };

describe("the \\ansv macro (R836)", () => {
  it("is in the chip table and in the entry's, and in the history renderer's merge", () => {
    expect(CHIP_MACROS).toHaveProperty("ansv");
    expect(ENTRY_MACROS).toHaveProperty("ansv");
    expect(withEntryMacros({} as Parameters<typeof withEntryMacros>[0])).toHaveProperty("ansv");
  });
  it("draws its value on the chip tint, as a result chip does, and the word Ans does not appear", () => {
    const m = convertLatexToMarkup(`${"\\ansv{5}"}^{2}`, { macros: ENTRY_MACROS });
    expect(m).toContain("var(--chip-tint)");
    expect(text(m)).toContain("5");
    expect(text(m)).not.toContain("Ans");
    expect(validateLatex("\\ansv{0.333\\,333}", { macros: ENTRY_MACROS })).toEqual([]);
  });
  it("is not a live chip: `\\ans` still draws the word", () => {
    expect(text(convertLatexToMarkup("\\ans", { macros: ENTRY_MACROS }))).toContain("Ans");
  });
});

describe("freeze and thaw", () => {
  it("a row with a snapshot draws `\\ansv{shown}` for each \\ans, and never touches `\\ansatz`-like names", () => {
    expect(freezeAns("\\ans^{2}", five)).toBe("\\ansv{5}^{2}");
    expect(freezeAns("\\ans+\\ans", five)).toBe("\\ansv{5}+\\ansv{5}");
    expect(freezeAns("\\ansx", five)).toBe("\\ansx");
    expect(freezeAns("\\ans\\times$&", { shown: "$&" })).toBe("\\ansv{$&}\\times$&");
  });
  it("a row stored with only {value, exact} (no `shown`) keeps the word Ans", () => {
    expect(freezeAns("\\ans^{2}", { shown: undefined })).toBe("\\ans^{2}");
    expect(freezeAns("\\ans^{2}", undefined)).toBe("\\ans^{2}");
  });
  it("thaw puts the live \\ans back, whatever braces the value holds", () => {
    expect(thawAns("\\ansv{5}^{2}")).toBe("\\ans^{2}");
    expect(thawAns("\\ansv{\\frac{1}{3}}\\times\\ansv{2}")).toBe("\\ans\\times\\ans");
    expect(mapAnsv("1+\\ansv{\\frac{1}{3}}", (v) => `<${v}>`)).toBe("1+<\\frac{1}{3}>");
    expect(mapAnsv("a\\ansv{b", () => "X")).toBe("a\\ansv{b"); // a group that never closes stays
  });
});

describe("the parser never sees \\ansv", () => {
  it("an input with it is not evaluable", () => {
    expect(() => latexToGiac("\\ansv{5}^{2}", {})).toThrow();
    expect(() => latexToGiac(thawAns("\\ansv{5}^{2}"), { chips: { ans: { value: "5", exact: true } } })).not.toThrow();
  });
});

describe("the text writers write the value as shown, each in its own form", () => {
  it("Copy of the input, the session text: 5^2 and 0.333333333333×3", () => {
    expect(entryText("\\ansv{5}^{2}")).toBe("5^2");
    expect(entryText(freezeAns("\\ans\\times3", third))).toBe("0.333333333333×3");
  });
  it("a value that is not a plain number goes in brackets, so the power reads as computed", () => {
    expect(entryText(freezeAns("\\ans^{2}", { shown: "-5" }))).toBe("(-5)^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "1.2\\times10^{3}" }))).toBe("(1.2×10^3)^2");
  });
  it("every digit-group form is dropped: the apostrophe and the comma too, so a copied value is 12345.6^2", () => {
    expect(entryText(freezeAns("\\ans^{2}", { shown: "12\\,345.6" }))).toBe("12345.6^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "12\\text{'}345.6" }))).toBe("12345.6^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "12{,}345.6" }))).toBe("12345.6^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "1{,}234{,}567" }))).toBe("1234567^2");
    expect(spokenAns(freezeAns("\\ans", { shown: "12{,}345.6" }), (v) => `Ans, ${v}`)).toBe("Ans, 12345.6");
  });
  it("point mode: a lone comma group 12{,}345 is dropped (5-6 digits), 0{,}5 stays the decimal mark", () => {
    expect(entryText(freezeAns("\\ans^{2}", { shown: "12{,}345" }))).toBe("12345^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "123{,}456" }))).toBe("123456^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "0{,}5" }))).toBe("(0,5)^2");
    expect(spokenAns(freezeAns("\\ans", { shown: "12{,}345" }), (v) => `Ans, ${v}`, false)).toBe("Ans, 12345");
    expect(spokenAns(freezeAns("\\ans", { shown: "0{,}5" }), (v) => `Ans, ${v}`, false)).toBe("Ans, 0{,}5");
    expect(spokenAns(freezeAns("\\ans", { shown: "12{,}345" }), (v) => `Ans, ${v}`, true)).toBe("Ans, 12{,}345");
  });
  it("the decimal comma stays: 0{,}5 is one half, not 05", () => {
    expect(entryText(freezeAns("\\ans^{2}", { shown: "0{,}5" }))).toBe("(0,5)^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "12\\text{'}345{,}6" }))).toBe("(12345,6)^2");
    expect(entryText(freezeAns("\\ans^{2}", { shown: "12{,}345" }), { decimalComma: true })).toBe("(12,345)^2");
  });
  it("the word Ans stays for a row without a snapshot", () => {
    expect(entryText("\\ans^{2}")).toBe("Ans^2");
  });
  it(".tex: the value, not \\mathrm{Ans}", () => {
    expect(exportLatex("\\ansv{5}^{2}")).toBe("5^{2}");
    expect(exportLatex(freezeAns("\\ans\\times3", third))).toBe("0.333\\,333\\,333\\,333\\times3");
    expect(exportLatex(freezeAns("\\ans^{2}", { shown: "-5" }))).toBe("\\left(-5\\right)^{2}");
    expect(exportLatex("\\ans^{2}")).toBe("\\mathrm{Ans}^{2}");
  });
  const row = (o: Partial<CopySource>): CopySource => ({ latex: "\\ans^{2}", status: "done", text: "25", full: "25", fullExact: true, ...o });
  it("Share session and the LaTeX export read the row's snapshot; a row without one writes Ans", () => {
    expect(sessionText([row({ ans: five })], {}, CTX)).toMatch(/^5\^2 = 25$/);
    expect(sessionText([row({})], {}, CTX)).toMatch(/^Ans\^2 = 25$/);
    expect(sessionLatex([row({ ans: five })], {}, CTX, "0")).not.toContain("Ans");
    expect(sessionLatex([row({})], {}, CTX, "0")).toContain("\\mathrm{Ans}");
    expect(sessionText([row({ status: "error", text: "Syntax error", ans: five })], {}, CTX)).toBe("5^2 → Syntax error");
  });
});

describe("spoken", () => {
  const word = (v: string): string => `Ans, ${v}`;
  it("reads the chip as the name and the value: Ans, 5", () => {
    expect(spokenAns("\\ansv{5}^{2}", word)).toBe("Ans, 5^{2}");
    expect(spokenAns(freezeAns("\\ans\\times3", third), word)).toBe("Ans, 0.333333333333\\times3");
    expect(spokenAns("\\ans^{2}", word)).toBe("\\ans^{2}"); // no snapshot: nothing to say but the word, as before
  });
});

describe("a recall keeps the Ans live (Session.input)", () => {
  const item = (latex: string, ans?: HistoryItem["ans"]): HistoryItem =>
    ({ id: 1, uid: "u2", view: "home", latex, status: "done", resultLatex: "", text: "25", approximate: false, ...(ans ? { ans } : {}) }) as HistoryItem;
  const s = new Session(new FakeCalc(), fakeKv());
  it("the line a recall of [5]² puts back is \\ans^{2}; the drawing is \\ansv{5}^{2}", () => {
    const r = item("\\ans^{2}", five);
    expect(s.input(r)).toBe("\\ans^{2}");
    expect(freezeAns(s.input(r), r.ans)).toBe("\\ansv{5}^{2}");
  });
  it("a row stored with only {value, exact} draws the word Ans (and recalls \\ans)", () => {
    const r = item("\\ans^{2}", { value: "5", exact: true });
    expect(s.input(r)).toBe("\\ans^{2}");
    expect(freezeAns(s.input(r), r.ans)).toBe("\\ans^{2}");
  });
  it("an \\ansv that reached a row's latex is rewritten to \\ans on the recall path", () => {
    expect(s.input(item("\\ansv{5}^{2}", five))).toBe("\\ans^{2}");
  });
});

// R963 (bu-1, night review 2026-12-04): a frozen Ans is kept in one fixed form (point, no groups, entry/ansForm.ts) and
// drawn, copied and spoken in the mark and groups in force at that time. Expected values are derived: the value Ans had
// (12.345 and 12345; 1.5 and 2.5; 1.5 + 2.5i), never the mark of Enter's moment.
describe("R963: the frozen Ans across a decimal-mark switch", () => {
  const num = (re: string, im = "0"): HistoryItem["value"] => ({ re: decimalFromString(re)!, im: decimalFromString(im)! });
  /** A finished Home row as the session keeps it (a number with exact facts, or a list the engine drew). */
  const src = (o: Partial<HistoryItem>): HistoryItem =>
    ({ id: 1, uid: "u1", view: "home", latex: "1", status: "done", resultLatex: "", text: "", approximate: false, facts: { exact: true, reliableDigits: null }, ...o }) as HistoryItem;
  const user = (s: Session, a: HistoryItem["ans"]): HistoryItem =>
    ({ id: 2, uid: "u2", view: "home", latex: "\\ans\\times2", status: "done", resultLatex: "", text: "", approximate: false, ...(a ? { ans: a } : {}) }) as HistoryItem;
  /** What the history draws, a hold copies, a screen reader says and the work report writes for row `r`, now. */
  const read = (s: Session, r: HistoryItem) => {
    const comma = s.decimalComma;
    const drawn = frozenInput(s.input(r), r.ans, { decimalComma: comma, groupSep: s.settings.groupSep });
    const copied = entryText(frozenInput(s.input(r), r.ans, { decimalComma: comma }), comma ? { decimalComma: true } : {});
    const spoken = spokenAns(drawn, (v) => `Ans, ${v}`, comma);
    const report = workReport([r], s, { version: "0.1.0", now: new Date(2026, 11, 5), view: "home" });
    return { drawn, copied, spoken, report };
  };
  const fresh = (mark: "comma" | "point", groups: "thin" | "comma" = "thin"): Session => {
    const s = new Session(new FakeCalc(), fakeKv());
    s.setDecimalMark(mark);
    s.settings.groupSep = groups;
    return s;
  };

  it("12.345 frozen in comma mode, read in point mode: 12.345 (not 12345)", () => {
    const s = fresh("comma");
    const r = user(s, s.ansOf(src({ value: num("12.345") }), { value: "12.345", exact: true }));
    expect(read(s, r).drawn).toBe("\\ansv{12{,}345}\\times2"); // control (the probe's C): no switch
    s.setDecimalMark("point");
    const { drawn, copied, spoken, report } = read(s, r);
    expect(drawn).toBe("\\ansv{12.345}\\times2");
    expect(copied).toBe("12.345×2");
    expect(spoken).toBe("Ans, 12.345\\times2");
    expect(report).toContain("12.345×2");
  });

  it("12345 frozen in point mode with comma groups, read in comma mode: 12345 (not 12,345)", () => {
    const s = fresh("point", "comma");
    const r = user(s, s.ansOf(src({ value: num("12345") }), { value: "12345", exact: true }));
    expect(read(s, r)).toMatchObject({ drawn: "\\ansv{12{,}345}\\times2", copied: "12345×2", spoken: "Ans, 12345\\times2" }); // control (D)
    s.setDecimalMark("comma");
    const { drawn, copied, spoken, report } = read(s, r);
    expect(drawn).toBe("\\ansv{12\\,345}\\times2"); // the comma is the mark now: the groups are thin spaces (groupSepFor)
    expect(copied).toBe("12345×2");
    expect(spoken).toBe("Ans, 12345\\times2");
    expect(report).toContain("12345×2");
  });

  it("a list {1,5;2,5} frozen in comma mode reads {1.5,2.5} in point mode, every comma kept as its own", () => {
    const s = fresh("comma");
    const list = src({ resultLatex: "\\left\\lbrace1.5,2.5\\right\\rbrace", text: "{1.5,2.5}" });
    delete list.facts;
    const r = user(s, s.ansOf(list, { value: "[1.5,2.5]", exact: false }));
    expect(read(s, r).drawn).toBe("\\ansv{\\left\\lbrace1{,}5;2{,}5\\right\\rbrace}\\times2");
    s.setDecimalMark("point");
    const { drawn, copied, spoken, report } = read(s, r);
    expect(drawn).toBe("\\ansv{\\left\\lbrace1.5,2.5\\right\\rbrace}\\times2");
    expect(copied).not.toMatch(/15|25/);
    expect(copied).toContain("1.5");
    expect(copied).toContain("2.5");
    expect(spoken).toBe("Ans, \\left\\lbrace1.5,2.5\\right\\rbrace\\times2"); // bu-1's site: noGapsOf dropped both commas
    expect(report).not.toMatch(/15|25/);
    expect(report).toContain("1.5");
    expect(report).toContain("2.5");
  });

  it("a complex 1,5+2,5i frozen in comma mode reads 1.5+2.5i in point mode", () => {
    const s = fresh("comma");
    const r = user(s, s.ansOf(src({ value: num("1.5", "2.5") }), { value: "1.5+2.5*i", exact: true }));
    expect(read(s, r).drawn).toBe("\\ansv{1{,}5+2{,}5\\mathrm{i}}\\times2");
    s.setDecimalMark("point");
    const { drawn, copied, spoken, report } = read(s, r);
    expect(drawn).toBe("\\ansv{1.5+2.5\\mathrm{i}}\\times2");
    expect(copied).toBe("(1.5+2.5i)×2");
    expect(spoken).toBe("Ans, 1.5+2.5\\mathrm{i}\\times2");
    expect(report).toContain("(1.5+2.5i)×2");
  });

  it("the snapshot keeps the fixed form and its stamp, and a store round trip keeps both", () => {
    const s = fresh("point", "comma");
    const a = s.ansOf(src({ value: num("1234567.25") }), { value: "1234567.25", exact: true });
    expect(a).toMatchObject({ shown: "1234567.25", fixed: "grouped", from: "u1", value: "1234567.25" });
    expect(restoredItem(JSON.parse(JSON.stringify(user(s, a))) as HistoryItem, 2).ans).toEqual(a);
    // R836's group rule in point mode: the comma groups drawn, and Copy and speech without them
    expect(read(s, user(s, a))).toMatchObject({ drawn: "\\ansv{1{,}234{,}567.25}\\times2", copied: "1234567.25×2", spoken: "Ans, 1234567.25\\times2" });
    const thin = fresh("point");
    expect(read(thin, user(thin, a)).drawn).toBe("\\ansv{1\\,234\\,567.25}\\times2");
    // a short value draws no groups in any separator
    expect(thin.ansOf(src({ value: num("12.5") }), { value: "12.5", exact: true })).toMatchObject({ shown: "12.5", fixed: "plain" });
  });
});

describe("R963: a row stored before the fixed form (`shown` as drawn at Enter, no stamp), read back by the store", () => {
  /** The row as the store reads it (JSON, then restoredItem: storedItem.ts validAns gives the old `shown` its fixed form). */
  const old = (shown: string, value: string): HistoryItem =>
    restoredItem(JSON.parse(JSON.stringify({ id: 2, uid: "u2", view: "home", latex: "\\ans\\times2", status: "done", resultLatex: "", text: "", approximate: false, ans: { value, exact: false, shown } })) as HistoryItem, 2);
  const look = (comma: boolean, groupSep?: "thin" | "comma") => ({ ...(comma ? { decimalComma: true } : {}), ...(groupSep ? { groupSep } : {}) });
  const drawn = (shown: string, value: string, l = look(false)): string => frozenInput("\\ans", old(shown, value).ans, l);
  it("a `{,}` that was the decimal comma, read in point mode: the snapshot's value (12.345), not 12345", () => {
    const r = old("12{,}345", "12.345");
    expect(frozenInput(r.latex, r.ans, look(false))).toBe("\\ansv{12.345}\\times2");
    expect(sessionText([{ ...r, text: "24.69", full: "24.69" }], {}, CTX)).toMatch(/^12\.345×2 /);
  });
  it("a `{,}` that was a digit group, read in comma mode: 12345, not 12,345", () => {
    const r = old("12{,}345", "12345");
    expect(frozenInput(r.latex, r.ans, look(true, "thin"))).toBe("\\ansv{12\\,345}\\times2");
    expect(sessionText([{ ...r, text: "24690", full: "24690" }], { decimalComma: true }, { ...CTX, decimalComma: true })).toMatch(/^12345×2 /);
  });
  it("a comma-mode list `{1{,}5;2{,}5}` in point mode keeps its two values; σ-muted and rounded digits still match", () => {
    expect(drawn("\\lbrace1{,}5;2{,}5\\rbrace", "[1.5,2.5]")).toBe("\\ansv{\\lbrace1.5,2.5\\rbrace}");
    expect(drawn("0{,}333\\,333\\,333\\,333", "1/3")).toBe("\\ansv{0.333333333333}");
    expect(drawn("0{,}333\\,333\\,333\\,333", "0.33333333333333333")).toBe("\\ansv{0.333333333333}");
    expect(drawn("12{,}34\\class{unc}{5}", "12.3449")).toBe("\\ansv{12.34\\class{unc}{5}}");
  });
  it("when neither reading gives the value, a plain-decimal value is drawn itself, else the `{,}` by its shape", () => {
    expect(drawn("9{,}9", "12.345")).toBe("\\ansv{12.345}");
    expect(drawn("1{,}41421356237", "sqrt(2)")).toBe("\\ansv{1.41421356237}");
    expect(drawn("12{,}345\\pi", "12345*pi", look(false, "thin"))).toBe("\\ansv{12\\,345\\pi}");
  });
  it("a value with no `{,}` is drawn as before, its groups in today's separator (controls)", () => {
    expect(drawn("5", "5", look(false, "thin"))).toBe("\\ansv{5}");
    expect(drawn(third.shown, third.value, look(false, "thin"))).toBe("\\ansv{0.333\\,333\\,333\\,333}");
    expect(drawn(third.shown, third.value, look(true, "thin"))).toBe("\\ansv{0{,}333\\,333\\,333\\,333}");
    expect(old("12{,}345", "12.345").ans).toMatchObject({ shown: "12.345", fixed: "plain" }); // stamped once read
    expect(frozenInput("\\ans", { shown: "12\\,345" }, look(true, "thin"))).toBe("\\ansv{12\\,345}"); // unstamped in memory: as drawn
  });
});
