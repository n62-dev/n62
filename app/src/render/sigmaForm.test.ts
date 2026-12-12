// SPDX-License-Identifier: GPL-3.0-or-later
// R885: a value with σ drawn by one rule (render/sigmaForm.ts, docs/04 2.6). Expected values: derived from the rule
// (σ at 2 significant digits, the value to at least σ's last digit, σ in the value's form) on the owner-style hunt's
// inputs of 2026-11-23 (h3 #4, #5, #12, #13) and bug list 4's G·5.972ᴇ24 kg (6.67430ᴇ-11 · 5.972ᴇ24 = 3.98589196ᴇ14,
// σ = 1.5ᴇ-15 · 5.972ᴇ24 = 8.958ᴇ9).
import { describe, expect, it } from "vitest";
import { decimalFromString, toText, type FormatOptions } from "../engine/format.ts";
import { quantityText } from "../clipboard/pasteUnit.ts";
import { sigmaAlone, sigmaDrawn, withSigma } from "./sigmaForm.ts";

const dec = (s: string) => {
  const d = decimalFromString(s);
  if (!d) throw new Error(s);
  return d;
};
/** "value ± σ" as the row's text writes it. */
const row = (v: string, s: string, o: FormatOptions): string | null => {
  const r = sigmaDrawn(dec(v), dec(s), o);
  return r && `${toText(r.value)} ± ${toText(r.sigma)}`;
};
const STD = (digits = 12): FormatOptions => ({ format: "STD", digits });
const ts = " "; // PFX's thin space before the prefix

describe("sigmaDrawn: never cut above σ (R885, h3 #4)", () => {
  it.each([
    ["1234567890.12345", "0.0001", STD(), "1234567890.12345 ± 0.00010"],
    ["12345.678", "0.001", STD(4), "12345.6780 ± 0.0010"],
    ["2.5", "0.1", STD(1), "2.50 ± 0.10"],
    // the digits setting may draw more: R883 mutes them (render/uncMute.ts)
    ["9.81065219207", "0.0526983", STD(), "9.81065219207 ± 0.053"],
    ["39.488", "1.2443396", STD(), "39.488 ± 1.2"],
    // a σ larger than the value; σ above the units digit
    ["0.3", "1.2", STD(), "0.3 ± 1.2"],
    ["395000", "12345", STD(), "395000 ± 12000"],
    // STD's own switch to its E form (format.ts std): 12300 needs 5 places, 3 digits are drawn
    ["12345", "1234", STD(2), "1.23E4 ± 0.12E4"],
    // a value of 0, a negative value, a carry at σ's place
    ["0", "0.1", STD(), "0.00 ± 0.10"],
    ["-2.5", "0.1", STD(1), "-2.50 ± 0.10"],
    ["9.996", "0.01", STD(2), "9.996 ± 0.010"],
    ["9.9996", "0.01", STD(2), "10.000 ± 0.010"],
  ])("%s ± %s at %o → %s", (v, s, o, want) => {
    expect(row(v, s, o)).toBe(want);
  });
});

describe("sigmaDrawn: value and σ in the same form (R885, h3 #5, #12, bug list 4)", () => {
  it.each([
    // PFX: σ in the value's prefix
    ["4700", "100", { format: "PFX", digits: 12 }, `4.70${ts}k ± 0.10${ts}k`],
    ["9.81e-6", "5e-8", { format: "PFX", digits: 12 }, `9.810${ts}µ ± 0.050${ts}µ`],
    ["9.81", "0.05", { format: "PFX", digits: 12 }, "9.810 ± 0.050"],
    // SCI and ENG: no zeros padded past σ's place; σ in the value's exponent (E0 not written on σ)
    ["9.81", "0.05", { format: "SCI", digits: 12 }, "9.810E0 ± 0.050"],
    ["9.81065219207", "0.0526983", { format: "SCI", digits: 12 }, "9.81065219207E0 ± 0.053"],
    ["9.81e-6", "5e-8", { format: "SCI", digits: 12 }, "9.810E-6 ± 0.050E-6"],
    ["12345.678", "0.001", { format: "ENG", digits: 12 }, "12.3456780E3 ± 0.0000010E3"],
    ["9.81", "0.05", { format: "ENG", digits: 3 }, "9.810E0 ± 0.050"],
    // STD in its E form: σ in the value's exponent (G·5.972ᴇ24 kg)
    ["398589196000000", "8958000000", STD(), "3.98589196E14 ± 0.000090E14"],
    ["398589196000000", "8958000000", STD(7), "3.985892E14 ± 0.000090E14"],
    ["9.81e-6", "5e-8", STD(), "9.810E-6 ± 0.050E-6"],
    // FIX keeps its decimals while they reach σ's place, and goes past them when they do not
    ["9.81", "0.05", { format: "FIX", digits: 12, fixed: 4 }, "9.8100 ± 0.050"],
    ["9.81", "0.0005", { format: "FIX", digits: 12, fixed: 2 }, "9.81000 ± 0.00050"],
  ] as [string, string, FormatOptions, string][])("%s ± %s at %o → %s", (v, s, o, want) => {
    expect(row(v, s, o)).toBe(want);
  });

  it("never below the value's confirmed digits: 10²⁰·π (12 reliable digits) ± 3 pads no zeros above σ's place (R885 FIX 1)", () => {
    const r = sigmaDrawn(dec("3.14159265359e20"), dec("3"), STD(), 12);
    expect(r && `${toText(r.value)} ± ${toText(r.sigma)}`).toBe("3.14159265359E20 ± 3.0");
    // the same value without its confirmed digits drew 21 zeros of digits it does not have
    expect(row("3.14159265359e20", "3", STD())).toBe("314159265359000000000.0 ± 3.0");
    // a bound above the digits setting's place: drawn to the confirmed digits; within it: as before
    const c = sigmaDrawn(dec("9.81065219207"), dec("0.0526983"), STD(3), 3);
    expect(c && `${toText(c.value)} ± ${toText(c.sigma)}`).toBe("9.81 ± 0.053");
    // the confirmed place counts the value's zeros: 10.1 known to 6 digits reaches σ's 10⁻³ (round 1 stopped at 10.1)
    const z = sigmaDrawn(dec("10.1"), dec("0.0707"), STD(), 6);
    expect(z && `${toText(z.value)} ± ${toText(z.sigma)}`).toBe("10.100 ± 0.071");
    const w = sigmaDrawn(dec("1234567890.12345"), dec("0.0001"), STD(), 15);
    expect(w && `${toText(w.value)} ± ${toText(w.sigma)}`).toBe("1234567890.12345 ± 0.00010");
  });

  it("a σ of 0 is left to the caller", () => {
    expect(sigmaDrawn(dec("9.81"), dec("0"), STD())).toBeNull();
    expect(sigmaAlone(dec("0"), STD())).toBeNull();
  });
});

describe("sigmaDrawn at σ: a value that rounds to zero above the units is the single digit 0 (R885f1)", () => {
  // (1000 ± 100) − (997 ± 50) = 3 ± 111.8: the unit view's headline cut at σ's 10¹ read 00 ± 110; 40 ± 1234 read 000 ± 1200
  it.each([
    ["3", "120", STD(), "0 ± 120"],
    ["3", "111.8", STD(), "0 ± 110"],
    ["40", "1234", STD(), "0 ± 1200"],
    ["-40", "1234", STD(), "0 ± 1200"],
    ["3", "120", { format: "SCI", digits: 12 }, "0E0 ± 120"],
    ["40", "1234", { format: "PFX", digits: 12 }, "0 ± 1200"],
    // controls: a zero below the units keeps its decimals to σ's place; a nonzero value is drawn as before
    ["0.003", "0.12", STD(), "0.00 ± 0.12"],
    ["40", "123", STD(), "40 ± 120"],
  ] as [string, string, FormatOptions, string][])("%s ± %s at %o → %s", (v, s, o, want) => {
    const r = sigmaDrawn(dec(v), dec(s), o, null, true);
    expect(r && `${toText(r.value)} ± ${toText(r.sigma)}`).toBe(want);
  });
});

describe("sigmaDrawn at σ: a zero value never draws σ plain past 12 digits (R935, F491)", () => {
  // G800's unit sweep: (0.00146689 ± 0.005 kmol/µF)³ = 3.1564044E18 ± 2.2239E20 (GUM first and second order: σ² = (3x²σx)² +
  // 36x²σx⁴, ×10²⁷) read 0 ± 220000000000000000000 at σ's 10¹⁹; σ takes its own E form (sigmaAlone), SCI, ENG and PFX the
  // zero value in σ's exponent (PFX has no prefix for 10¹⁸: ENG's form)
  it.each([
    [STD(8), "0 ± 2.2E20"],
    [{ format: "SCI", digits: 8 }, "0E20 ± 2.2E20"],
    [{ format: "ENG", digits: 8 }, "0E18 ± 220E18"],
    [{ format: "PFX", digits: 8 }, "0E18 ± 220E18"],
  ] as [FormatOptions, string][])("%o → %s, and its Copy pastes back to 0 and σ", (o, want) => {
    const r = sigmaDrawn(dec("3.1564044e18"), dec("2.2239e20"), o, null, true);
    const text = r && `${toText(r.value)} ± ${toText(r.sigma)}`;
    expect(text).toBe(want);
    const q = quantityText(`${text} m`);
    expect(q && Number(q.value)).toBe(0);
    expect(q && Number(q.sigma)).toBe(2.2e20);
    expect(q?.unit).toBe("m");
  });
  it.each([
    // controls: σ up to 12 digits stays plain in the value's form (11 digits; 12 digits), a σ below the units as before
    ["3", "12000000000", STD(), "0 ± 12000000000"],
    ["3", "120000000000", STD(), "0 ± 120000000000"],
    ["3", "120000000000", { format: "SCI", digits: 12 }, "0E0 ± 120000000000"],
    ["0.003", "0.10", STD(), "0.00 ± 0.10"],
    // 13 digits: past the bound
    ["3", "1200000000000", STD(), "0 ± 1.2E12"],
    ["3", "1200000000000", { format: "PFX", digits: 12 }, `0${ts}T ± 1.2${ts}T`],
  ] as [string, string, FormatOptions, string][])("%s ± %s at %o → %s", (v, s, o, want) => {
    const r = sigmaDrawn(dec(v), dec(s), o, null, true);
    expect(r && `${toText(r.value)} ± ${toText(r.sigma)}`).toBe(want);
  });
  it("an exact zero value draws the same way in the row (not cut at σ)", () => {
    expect(row("0", "2.2239e20", STD())).toBe("0 ± 2.2E20");
    expect(row("0", "2.2239e20", { format: "ENG", digits: 12 })).toBe("0E18 ± 220E18");
  });
});

describe("sigmaDrawn: the row's σ past 12 plain digits beside a nonzero value takes σ's E form (R976, F519)", () => {
  // unit sweep nightlies 296 and 298: the row drew 374849718764 ± 12000000000000 (14 digits) and 24237932984 ± 1100000000000 (13)
  // where the headline (value cut at σ) writes 0 ± 1.2E13 and 0 ± 1.1E12: row and headline read the same σ
  it.each([
    ["374849718764", "12345678901234", "374849718764 ± 1.2E13"],
    ["24237932984", "1100000000000", "24237932984 ± 1.1E12"],
    // controls: σ up to 12 digits plain stays plain, 3 ± 120, a σ below the units
    ["24237932984", "120000000000", "24237932984 ± 120000000000"],
    ["3", "120", "3 ± 120"],
    ["3", "0.12", "3.00 ± 0.12"],
  ] as [string, string, string][])("STD: %s ± %s → %s, the headline's σ the same text", (v, s, want) => {
    expect(row(v, s, STD())).toBe(want);
    const h = sigmaDrawn(dec(v), dec(s), STD(), null, true);
    expect(toText(h!.sigma)).toBe(want.split(" ± ")[1]);
  });
  it.each([
    ["3.7", "SCI", "3.7E0 ± 1.2E13"],
    ["5", "ENG", "5E0 ± 12E12"],
  ] as const)("a value of exponent 0, %s in %s, takes σ's own E form too (%s), the headline's σ the same text (R976f1)", (v, format, want) => {
    const o: FormatOptions = { format, digits: 12 };
    expect(row(v, "12345678901234", o)).toBe(want);
    const h = sigmaDrawn(dec(v), dec("12345678901234"), o, null, true);
    expect(toText(h!.sigma)).toBe(want.split(" ± ")[1]);
  });
  it("controls beside an exponent 0: a σ of 12 digits plain stays plain; FIX drawn plain switches", () => {
    expect(row("3.7", "120000000000", { format: "SCI", digits: 12 })).toBe("3.7E0 ± 120000000000");
    expect(row("5", "12345678901234", { format: "FIX", digits: 12, fixed: 0 })).toBe("5 ± 1.2E13");
  });
  it.each(["5", "3.7"])("PFX: %s with no prefix takes σ's own prefix past 12 plain digits, the headline's σ the same text (R999)", (v) => {
    const o: FormatOptions = { format: "PFX", digits: 12 };
    expect(row(v, "12345678901234", o)).toBe(`${v} ± 12${ts}T`);
    const h = sigmaDrawn(dec(v), dec("12345678901234"), o, null, true);
    expect(toText(h!.sigma)).toBe(`12${ts}T`);
  });
  it("controls in PFX: a prefixed value and a σ of 12 digits plain stay as they were (R999)", () => {
    const o: FormatOptions = { format: "PFX", digits: 12 };
    expect(row("4700", "100", o)).toBe(`4.70${ts}k ± 0.10${ts}k`);
    expect(row("9.81", "0.05", o)).toBe("9.810 ± 0.050");
    expect(row("374849718764", "12345678901234", o)).toBe(`374.849718764${ts}G ± 12000${ts}G`);
    expect(row("5", "120000000000", o)).toBe("5 ± 120000000000");
  });
  it("SCI, ENG and PFX rows stay as they were", () => {
    expect(row("374849718764", "12345678901234", { format: "SCI", digits: 12 })).toBe("3.74849718764E11 ± 120E11");
    expect(row("374849718764", "12345678901234", { format: "ENG", digits: 12 })).toBe("374.849718764E9 ± 12000E9");
  });
});

describe("sigmaAlone: the unit view's second line (R885, h3 #12)", () => {
  it.each([
    ["0.05", "STD", "0.050"],
    ["0.05", "SCI", "5.0E-2"],
    ["0.05", "ENG", "50E-3"],
    ["0.05", "PFX", `50${ts}m`],
    ["0.0996", "SCI", "1.0E-1"],
    // drawn plain above the units place, σ takes the E form: 9000000000 read as ten digits (bug list 4's G·M)
    ["8958000000", "STD", "9.0E9"],
    ["8958000000", "SCI", "9.0E9"],
    ["1234", "STD", "1.2E3"],
    ["12", "STD", "12"],
    ["8958000000", "PFX", `9.0${ts}G`],
  ] as [string, FormatOptions["format"], string][])("σ %s in %s → %s", (s, format, want) => {
    const f = sigmaAlone(dec(s), { format, digits: 12 });
    expect(f && toText(f)).toBe(want);
  });
});

describe("withSigma: σ's ⚠ stays before the σ it draws (R886, h3 #6)", () => {
  // σ drawn in the value's form (SCI) in place of the stored 0.64
  const r = { text: "0.0E0", latex: "0.0E0", sigma: { text: "6.4E-1", latex: "6.4E-1" } };
  it("a σ with ⚠ keeps it, the unit after it", () => {
    const u = { text: " ± ⚠0.64 m", latex: "\\pm⚠0.64\\,m", unc: { text: "0.64" } };
    expect(withSigma(r, u)).toEqual({ text: "0.0E0 ± ⚠6.4E-1 m", latex: "0.0E0\\pm⚠6.4E-1\\,m" });
  });
  it("control: a σ without one draws none", () => {
    expect(withSigma(r, { text: " ± 0.64", latex: "\\pm0.64", unc: { text: "0.64" } })).toEqual({ text: "0.0E0 ± 6.4E-1", latex: "0.0E0\\pm6.4E-1" });
  });
});
