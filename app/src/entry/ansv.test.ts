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
