// SPDX-License-Identifier: GPL-3.0-or-later
// R130: the work report of a fixed history, line by line (an exact row, a ≈ row, a ⚠ row with its reason, a unit row with
// σ, a stored name and the row that reads it, an error), in both decimal marks; its file name, its save, and the format
// paragraph the format for your AI holds too. Expected values are derived: 2 + 3, the decimal expansion of 1/3 at 12
// digits, 2π × 25 mm in m at 12 digits (0.157079632679…) with σ = 2π × 0.1 mm = 0.000628… m (0.00063 to 2 digits),
// the facts as given. The unit row is units/row.ts's own (unitRow), its request the LaTeX the unit view stores.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decimalFromString, type ComplexValue } from "../engine/format.ts";
import { FakeCalc } from "../calc/fake.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { loadForms, Session, type HistoryItem } from "../state/session.svelte.ts";
import { wordStore } from "../state/wordStore.svelte.ts";
import type { WordSetting } from "../state/wordSetting.ts";
import type { HomeResult } from "../engine/homeEval.ts";
import { unitRow } from "../units/row.ts";
import type { Quantity } from "../units/types.ts";
import { aiFormat } from "../views/libraryJobs.ts";
import { ClipActions } from "./actions.svelte.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { EntryController } from "../entry/controller.ts";
import { reportAbout, reportName, saveWork, workReport } from "./workReport.ts";

const num = (s: string): ComplexValue => ({ re: decimalFromString(s)!, im: decimalFromString("0")! });
let id = 1;
const row = (r: Partial<HistoryItem>): HistoryItem => ({ id: id++, view: "home", latex: "", status: "done", resultLatex: "", text: "", approximate: false, startedAt: 0, ...r });
/** A float Home result at 12 digits, as the unit evaluator gives it. */
const float = (display: string, v: string): HomeResult => ({ ok: true, display, value: num(v), path: "numeric", approximate: true, exactMs: 0, totalMs: 0, facts: { exact: false, reliableDigits: null }, full: display });
const M = { tokens: [{ unit: "m" }] };
const MM = { tokens: [{ prefix: "m", unit: "m" }] };
/** A unit row as the unit view stores it (units/row.ts): `input` is the request as drawn, LaTeX. */
const unitStep = (line: string, input: string): HistoryItem => {
  const q: Quantity = {
    value: float("0.157079632679", "0.15707963267948966"),
    dimension: "m1",
    unit: "m",
    dimensionText: "L",
    shownSlot: M,
    siPrefixed: "mm",
    unc: { value: float("0.000628318530718", "0.000628318530717959"), text: "0.00063", shown: "0.15708 ± 0.00063" },
    ms: 0,
  };
  return { id: id++, ...unitRow({ line, chips: {}, q, slots: { u2: MM, end: M }, input, digits: 12 }) };
};

const HISTORY: HistoryItem[] = [
  row({ latex: "2+3", text: "5", value: num("5"), rational: { n: "5", d: "1" }, full: "5", fullExact: true, facts: { exact: true, reliableDigits: null } }),
  row({ latex: "\\frac{1}{3}", text: "1/3", value: num("0.3333333333333333333333333333333333333333"), rational: { n: "1", d: "3" }, full: "1/3", fullExact: true, facts: { exact: true, reliableDigits: null } }),
  row({ latex: "\\sin\\left(10^{22}\\right)", text: "-0.85220", value: num("-0.8522008497671888"), facts: { exact: false, reliableDigits: 5, why: { decided: true } } }),
  unitStep("2\\times\\pi\\times\\left(25\\pm0.1\\right)", "2\\times\\pi\\times\\left(25\\pm0.1\\right)\\,\\mathrm{mm}\\to\\,\\mathrm{m}"),
  row({ view: "cas", latex: "a:=1234567.5", text: "1234567.5", value: num("1234567.5"), facts: { exact: true, reliableDigits: null }, full: "2469135/2", fullExact: true, rational: { n: "2469135", d: "2" } }),
  row({ view: "cas", latex: "2a", text: "2469135", value: num("2469135"), facts: { exact: true, reliableDigits: null }, rational: { n: "2469135", d: "1" }, uses: [{ name: "a", preview: "1234567.5", view: "cas" }] }),
  row({ latex: "1/0", status: "error", text: "Division by zero" }),
  row({ latex: "7", status: "cancelled" }),
  row({ status: "note", text: "a note" }),
];

const NOW = new Date(2026, 10, 14, 9, 5);
const head = { version: "0.1.0", now: NOW, view: "home" as const };

function session(comma = false): Session {
  const s = new Session(new FakeCalc(), fakeKv());
  if (comma) s.setDecimalMark("comma");
  return s;
}

const header = (mark: string): string[] => [
  "n62 0.1.0 · preview: the form of this file can change",
  "",
  "# Work report, 2026-11-14 09:05",
  "",
  "- View: Home",
  "- Angle mode at export: Radians",
  "- Digits: 12",
  "- Number format: Standard",
  `- Decimal mark: ${mark}`,
  "",
  reportAbout(),
];

describe("R130: the work report", () => {
  it("writes a header and one block per step, line by line (decimal point)", () => {
    const text = workReport(HISTORY, session(), head);
    expect(text.split("\n")).toEqual([
      ...header("point"),
      "",
      "## Step 1",
      "",
      "- Input: `2+3`",
      "- Angle: not recorded",
      "- Mark: = exact",
      "- Value: `5`",
      "",
      "## Step 2",
      "",
      "- Input: `1/3`",
      "- Angle: not recorded",
      "- Mark: ≈ rounded: the exact value is 1/3",
      "- Value: `0.333333333333`",
      "",
      "## Step 3",
      "",
      "- Input: `sin(10^22)`",
      "- Angle: not recorded",
      "- Mark: ⚠ 5 of 12 digits confirmed · decided at limited precision",
      "- Value: `-0.8522`", // the 5 confirmed digits, Standard drops the trailing zero
      "",
      "## Step 4",
      "",
      "- Input: `2×π×(25±0.1) mm → m`", // the request as written, not its LaTeX
      "- Angle: not recorded",
      "- Mark: ≈ rounded",
      "- Value: `0.157079632679 ± 0.00063 m`",
      "- Uncertainty: ± 0.00063 m, standard uncertainty (σ)",
      "",
      "## Step 5",
      "",
      "- Input: `a:=1234567.5`",
      "- Angle: not recorded",
      "- Mark: = exact", // 2469135/2 is 1234567.5 exactly
      "- Value: `1234567.5`",
      "",
      "## Step 6",
      "",
      "- Input: `2a`",
      "- Angle: not recorded",
      "- Mark: = exact",
      "- Value: `2469135`",
      "- Uses: `a = 1234567.5` (stored in CAS)",
      "",
      "## Step 7",
      "",
      "- Input: `1/0`",
      "- Angle: not recorded",
      "- Error: Division by zero",
      "",
    ]);
  });

  it("writes every number in the user's decimal mark, never with digit groups, and never `k = 1`", () => {
    const text = workReport(HISTORY, session(true), head);
    expect(text).toContain("- Decimal mark: comma");
    expect(text).toContain("- Value: `0,333333333333`");
    expect(text).toContain("- Value: `0,157079632679 ± 0,00063 m`");
    expect(text).toContain("- Uncertainty: ± 0,00063 m, standard uncertainty (σ)");
    expect(text).toContain("- Value: `1234567,5`");
    expect(text).toContain("- Input: `2×π×(25±0.1) mm → m`");
    expect(text).toContain("- Uses: `a = 1234567,5` (stored in CAS)"); // the stored value's preview is Giac's text, with a point
    expect(text).not.toMatch(/\d[  ' ]\d{3}/); // no group separator between digits
    expect(text).not.toMatch(/k\s*=\s*1/);
    expect(workReport(HISTORY, session(), head)).not.toMatch(/k\s*=\s*1/);
  });

  it("names σ of a constant's uncertainty (R40) as the standard uncertainty", () => {
    const g = row({ latex: "G", text: "6.6743E-11", value: num("6.6743e-11"), facts: { exact: false, reliableDigits: null, inexact: true, uncDigits: 4, uncSigma: "0.15e-14" } });
    const text = workReport([g], session(), head);
    expect(text).toMatch(/- Value: `6\.6743E-11`\n- Uncertainty: ± 1\.5E-15, standard uncertainty \(σ\)\n/); // σ only on its own line, its exponent written as the value's
  });

  it("writes a unit row's request as the history draws it, R100's comma rule included", () => {
    const max = unitStep("\\max\\left(2.5,3\\right)", "\\max\\left(2.5,3\\right)\\,\\mathrm{mm}\\to\\,\\mathrm{m}");
    expect(workReport([max], session(), head)).toContain("- Input: `max(2.5,3) mm → m`\n");
    expect(workReport([max], session(true), head)).toContain("- Input: `max(2.5;3) mm → m`\n");
  });

  it("gives a step its own Angle line when its angle differs from the export's mode, and says when none was recorded", () => {
    const sin30 = (angle?: "deg" | "rad"): HistoryItem =>
      row({ latex: "\\sin\\left(30\\right)", text: "1/2", value: num("0.5"), rational: { n: "1", d: "2" }, full: "1/2", fullExact: true, facts: { exact: true, reliableDigits: null }, ...(angle ? { angle } : {}) });
    const rad = session(); // the export's mode: Radians
    const lines = (item: HistoryItem, s: Session): string[] => workReport([item], s, head).split("## Step 1")[1]!.split("\n");
    expect(lines(sin30("deg"), rad).slice(0, 4)).toEqual(["", "", "- Input: `sin(30)`", "- Angle: Degrees"]); // computed in degrees, exported under radians
    expect(lines(sin30(), rad).slice(0, 4)).toEqual(["", "", "- Input: `sin(30)`", "- Angle: not recorded"]);
    expect(lines(sin30("rad"), rad).join("\n")).not.toContain("Angle");
    const deg = session();
    deg.setAngle("deg");
    expect(workReport([sin30("deg")], deg, head)).toContain("- Angle mode at export: Degrees\n");
    expect(lines(sin30("deg"), deg).join("\n")).not.toContain("- Angle:");
    expect(lines(sin30("rad"), deg).slice(0, 4)).toEqual(["", "", "- Input: `sin(30)`", "- Angle: Radians"]);
  });

  it("R552: a step whose word op ran in another word than the head's has a Word line; a row of 2+3 and a row in the head's word have none", () => {
    const op = (word?: WordSetting): HistoryItem =>
      row({ latex: "\\operatorname{shl}\\left(1,7\\right)", text: "-128", value: num("-128"), rational: { n: "-128", d: "1" }, full: "-128", fullExact: true, facts: { exact: true, reliableDigits: null }, readsWord: true, ...(word ? { word } : {}) });
    const plain = row({ latex: "2+3", text: "5", value: num("5"), rational: { n: "5", d: "1" }, full: "5", fullExact: true, facts: { exact: true, reliableDigits: null }, word: { bits: 8, signed: true } });
    const text = workReport([op({ bits: 8, signed: true }), op({ bits: 64, signed: false }), plain], session(), head);
    const [, one, two, three] = text.split("\n## Step ");
    expect(one).toContain("- Word: 8-bit signed\n");
    expect(two).not.toContain("- Word");
    expect(three).not.toContain("- Word");
    const same = workReport([op({ bits: 8, signed: true })], session(), { ...head, word: { bits: 8, signed: true } });
    expect(same.split("\n## Step 1")[1]).not.toContain("- Word"); // the head's word
  });

  it("R552: the header names the word when a step reads it, though no row is drawn in a base; a step run in that word has no Word line", () => {
    const op = (word: WordSetting): HistoryItem =>
      row({ latex: "\\operatorname{bnot}\\left(5\\right)", text: "65530", value: num("65530"), rational: { n: "65530", d: "1" }, full: "65530", fullExact: true, facts: { exact: true, reliableDigits: null }, readsWord: true, word });
    const w16 = { bits: 16, signed: false } as const;
    const text = workReport([op(w16), op({ bits: 64, signed: false })], session(), { ...head, word: w16 });
    const [top, one, two] = text.split("\n## Step ");
    expect(top).toContain("- Number format: Standard\n- Word: 16-bit unsigned\n- Decimal mark: point");
    expect(one).not.toContain("- Word");
    expect(two).toContain("- Word: 64-bit unsigned\n");
    const plain = row({ latex: "2+3", text: "5", value: num("5"), rational: { n: "5", d: "1" }, full: "5", fullExact: true, facts: { exact: true, reliableDigits: null }, word: w16 });
    expect(workReport([plain], session(), { ...head, word: w16 })).not.toContain("- Word");
  });

  it("is empty when no row is a step", () => {
    expect(workReport([row({ status: "note", text: "x" })], session(), head)).toBe("");
  });

  it("saves `n62-work-<date>.md` through the save port, and says so", async () => {
    const saved: [string, string, string][] = [];
    const notice = await saveWork(HISTORY, session(), head, async (n, m, x) => (saved.push([n, m, x]), "saved"));
    expect(reportName(NOW)).toBe("n62-work-2026-11-14.md");
    expect(saved.map(([n, m]) => [n, m])).toEqual([["n62-work-2026-11-14.md", "text/markdown"]]);
    expect(saved[0]?.[2]).toBe(workReport(HISTORY, session(), head));
    expect(notice).toBe("Work report saved");
    expect(await saveWork([], session(), head, async () => "saved")).toBe("Nothing to export");
    expect(await saveWork(HISTORY, session(), head, async () => "cancelled")).toBe("Work report not saved");
  });

  it("holds its format paragraph, word for word, in the format for your AI (R59)", () => {
    expect(aiFormat()).toContain(reportAbout());
    expect(reportAbout()).toContain("Angle mode at export"); // the header names the mode at export, a step its own (R130f1)
    expect(reportAbout()).toContain("Angle: the angle mode the step was computed in");
  });
});

// R305 (night review 2026-11-14, vr-4): a signed negative drawn in a base is two's complement, which a reader takes for a
// positive number; the report adds its decimal and names the word. Expected values are derived: -1 and -128 in 8 bits are
// 0xFF and 0x80, -2 in 64 bits 0xFFFFFFFFFFFFFFFE, 255 unsigned 0xFF.
describe("R305: a row drawn in a base", () => {
  const int = (n: string, fmt?: "hex" | "bin" | "oct"): HistoryItem =>
    row({ latex: n, text: n, value: num(n), rational: { n, d: "1" }, full: n, fullExact: true, facts: { exact: true, reliableDigits: null }, ...(fmt ? { fmt } : {}) });
  const report = (items: HistoryItem[], word: WordSetting): string => {
    wordStore.set(word);
    return workReport(items, session(), { ...head, word });
  };
  const S8 = { bits: 8, signed: true } as const;
  beforeAll(async () => void (await loadForms()));
  afterAll(() => wordStore.set({ bits: 64, signed: false }));

  it("gives a signed negative its decimal beside the base form", () => {
    expect(report([int("-1", "hex")], S8)).toContain("- Value: `0xFF` (decimal `-1`)\n");
    expect(report([int("-128", "hex")], S8)).toContain("- Value: `0x80` (decimal `-128`)\n");
    expect(report([int("-1", "bin")], S8)).toContain("- Value: `0b11111111` (decimal `-1`)\n");
    expect(report([int("-2", "hex")], { bits: 64, signed: true })).toContain("- Value: `0xFFFFFFFFFFFFFFFE` (decimal `-2`)\n");
  });

  it("names the word in the header whenever a row is drawn in a base, and only then", () => {
    const head8 = report([int("2"), int("-1", "hex")], S8).split("\n\n## Step 1")[0]!;
    expect(head8).toContain("- Number format: Standard\n- Word: 8-bit signed\n- Decimal mark: point");
    expect(report([int("255", "hex")], { bits: 8, signed: false })).toContain("- Word: 8-bit unsigned\n");
    expect(report([int("-1"), int("5")], S8)).not.toContain("- Word");
    expect(report([int("300", "hex")], { bits: 8, signed: false })).not.toContain("- Word"); // does not fit: drawn in decimal
  });

  it("writes an unsigned or non-negative base row's Value line as before", () => {
    expect(report([int("255", "hex")], { bits: 8, signed: false })).toContain("- Value: `0xFF`\n");
    expect(report([int("5", "hex")], S8)).toContain("- Value: `0x5`\n");
    expect(report([int("8", "oct")], S8)).toContain("- Value: `0o10`\n");
  });

  it("control: Copy as shown of a signed negative base row still gives the display text, 0xFF (docs/04 2.6)", async () => {
    wordStore.set(S8);
    let clip = "";
    const port = { writeText: async (t: string) => ((clip = t), true), readText: async () => clip, share: async () => "failed" as const };
    const c = new ClipActions(session(), { app: null, showsEntry: true } as unknown as AppShell, {} as unknown as EntryController, { insert() {} }, port);
    expect(await c.copyShown(int("-1", "hex"))).toBe(true);
    expect(clip).toBe("0xFF");
  });

  it("says what the Word line means in its format paragraph", () => {
    expect(reportAbout()).toContain("Word: ");
  });

  it("R1008f1: a dropped unit's note names Home in Home's report, not in Units'", () => {
    const items = [row({ latex: "F\\times2", text: "78.976", unitDropped: true })];
    expect(workReport(items, session(), head)).toContain("- Note: unit dropped: Home has no units");
    expect(workReport(items, session(), { ...head, view: "units" })).toContain("- Note: unit dropped: computed without units");
  });
});
