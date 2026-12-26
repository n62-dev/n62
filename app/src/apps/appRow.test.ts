// SPDX-License-Identifier: GPL-3.0-or-later
// R368: an app's row in Home's history (apps/appRow.ts): its two cases, the check the start's reader and the backup share
// (state/appRowCheck.ts, through state/storedItem.ts), its drawing and its export text from one place. The fixture holds a
// well-formed row of each case (state/fixtures/app-rows-r368.json); the readout case is written by R369.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "../state/fixtures/app-rows-r368.json";
import { checkBackup, VALIDATORS } from "../state/backup.ts";
import { DATA_VERSION } from "../state/storage.ts";
import { restoredItem, restoredLists, validAppRow } from "../state/storedItem.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import { parseDec } from "./decimal.ts";
import { appRowItem, rowCount, rowParts, rowShown, rowText, type AppRow } from "./appRow.ts";
import { sessionLine } from "../state/sessionLine.ts";
import { sessionCsv } from "../clipboard/text.ts";
import { pythonText } from "../clipboard/pyExport.ts";
import { NameTable, setNames } from "../engine/nameRegistry.ts";
import { homeResultToLatex } from "../render/home.ts";
import { validSlot } from "../input/chipUnit.ts";
import { unitProduct } from "../units/dims.ts";
import { factorTable } from "../units/factors.ts";
import type { IndexItem } from "../find/types.ts";

const indexFile = new URL("../find/_gen/find-index.json", import.meta.url);
const items: IndexItem[] = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]) : [];
const withIndex = items.some((i) => i.kind === "unit") || process.env["FIND_INDEX"] === "required" ? it : it.skip;

const solveItem = fixture.solve as unknown as HistoryItem;
const readoutItem = fixture.readout as unknown as HistoryItem;
const solve = solveItem.app as AppRow;
const readout = readoutItem.app as AppRow;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** The fixture's row with `edit` applied to a copy of its `app`. */
const broken = (item: HistoryItem, edit: (a: Record<string, unknown>) => void): HistoryItem => {
  const out = clone(item);
  edit(out.app as unknown as Record<string, unknown>);
  return out;
};

// a malformed row of each case: a field missing, one of the wrong shape, one the check does not know
const BAD: [string, HistoryItem][] = [
  ["solve: no equations", broken(solveItem, (a) => (a["equations"] = []))],
  ["solve: an answer without its chip", broken(solveItem, (a) => delete (a["answers"] as Record<string, unknown>[])[0]!["chip"])],
  ["solve: a mark that is none", broken(solveItem, (a) => ((a["answers"] as Record<string, unknown>[])[0]!["mark"] = "~"))],
  ["solve: a known that is no number", broken(solveItem, (a) => ((a["knowns"] as Record<string, unknown>[])[0]!["value"] = "2+x"))],
  ["solve: a known without its mark", broken(solveItem, (a) => delete (a["knowns"] as Record<string, unknown>[])[0]!["mark"])],
  ["solve: a known with a mark that is none", broken(solveItem, (a) => ((a["knowns"] as Record<string, unknown>[])[0]!["mark"] = "~"))],
  ["solve: a field it does not know", broken(solveItem, (a) => (a["extra"] = 1))],
  ["solve: a chip field the chips' check drops", broken(solveItem, (a) => (((a["answers"] as Record<string, unknown>[])[0]!["chip"] as Record<string, unknown>)["warn"] = "loud"))],
  ["readout: no x", broken(readoutItem, (a) => delete a["x"])],
  ["readout: a slot that is none", broken(readoutItem, (a) => (a["slot"] = "f(x)"))],
  ["readout: an answer with no value", broken(readoutItem, (a) => delete (a["answer"] as Record<string, unknown>)["value"])],
  ["an unknown kind", broken(readoutItem, (a) => (a["kind"] = "plot"))],
];

describe("R368: the check of an app's row", () => {
  it("takes a well-formed row of each case as it is", () => {
    expect(validAppRow(solve)).toEqual(solve);
    expect(validAppRow(readout)).toEqual(readout);
  });
  // R368f1: a value is one parseDec reads, in the row's form (`E`, no space): one table for the check and the Num views' reader
  it.each(["2", "-1.25", "+3", ".5", "5.", "4E-7", "1E+5", "1E00005", "1E9999", "1E10000", "", ".", "E5", "1.2.3", "2+x", "1E", "--1", "0x1F"])("takes %j when parseDec does", (v) => {
    const r = clone(solve) as Extract<AppRow, { kind: "solve" }>;
    r.knowns[0]!.value = v;
    expect(validAppRow(r) !== undefined).toBe(parseDec(v) !== undefined);
  });
  it.each(["1e5", " 2", "2 "])("refuses %j: not the row's form", (v) => {
    const r = clone(solve) as Extract<AppRow, { kind: "solve" }>;
    r.knowns[0]!.value = v;
    expect(parseDec(v)).toBeDefined();
    expect(validAppRow(r)).toBeUndefined();
  });
  it.each(["I", "alpha", "x_1", "R2"])("a name IDENT takes: %j", (n) => {
    const r = clone(solve) as Extract<AppRow, { kind: "solve" }>;
    r.knowns[0]!.name = n;
    expect(validAppRow(r)).toEqual(r);
  });
  // R521: a row's unit as written, on a known and an answer; the fixture's row (written before R521) has none and reads
  it("R521: takes a known's and an answer's unit text and an answer chip's unit, draws and writes the text; refuses one that is no text", () => {
    const r = clone(solve) as Extract<AppRow, { kind: "solve" }>;
    r.knowns[0]!.unit = "m/s";
    r.answers[0]!.unit = "cm";
    // the answer's chip with its unit, as Solve writes it (R61's ChipUnit): kept whole
    r.answers[0]!.chip = { ...r.answers[0]!.chip, unit: { text: "cm", dim: "m1", slot: { tokens: [{ prefix: "c", unit: "m" }] } } };
    expect(validAppRow(r)).toEqual(r);
    const p = rowParts(r, false);
    expect(p.request).toContain("\\,\\text{m/s}");
    expect(p.answers[0]!.text).toBe(`${r.answers[0]!.value} cm`);
    expect(p.answers[0]!.latex.endsWith("\\,\\text{cm}")).toBe(true);
    expect(p.answers[0]!.value).toBe(r.answers[0]!.value);
    expect(p.answers[0]!.unit).toBe("cm");
    // every export writes a known's unit as History draws it (the session text, the work report, the session line)
    const t = rowText(r, false, (l) => l);
    expect(t.input).toBe("V=I\\cdot R | I = 2 m/s, R = 4700");
    expect(t.result).toBe("V = 9400 cm");
    for (const bad of ["", 3, "x".repeat(1001)]) {
      const k = clone(r);
      (k.knowns[0] as unknown as Record<string, unknown>)["unit"] = bad;
      expect(validAppRow(k), String(bad)).toBeUndefined();
      const a = clone(r);
      (a.answers[0] as unknown as Record<string, unknown>)["unit"] = bad;
      expect(validAppRow(a), String(bad)).toBeUndefined();
    }
  });
  it("R521f1: takes the longest text a slot of 16 tokens gives: a prefix of 8, a unit of 32 (chipUnit.ts validSlot), a power of 8 over 8 digits, all below the ÷", () => {
    const token = { prefix: "p".repeat(8), unit: "u".repeat(32), power: "-12345678/12345677" };
    expect(validSlot({ tokens: Array(16).fill(token) })).toBeDefined();
    const unit = unitProduct(Array.from({ length: 16 }, () => [token.prefix + token.unit, token.power] as const));
    const r = clone(solve) as Extract<AppRow, { kind: "solve" }>;
    r.knowns[0]!.unit = unit;
    r.answers[0]!.unit = unit;
    expect(validAppRow(r)).toEqual(r);
  });
  withIndex("R521f1: every symbol of Find's fits that bound, as drawn in a unit's text: a prefix's 8, a unit's 32", () => {
    const t = factorTable(items);
    expect([...t.units.values()].map((u) => u.symbol).filter((x) => x.length > 32)).toEqual([]);
    expect([...t.prefixes.values()].map((p) => p.symbol).filter((x) => x.length > 8)).toEqual([]);
  });
  it.each(BAD)("refuses %s", (_, item) => {
    expect(validAppRow(item.app)).toBeUndefined();
  });

  it("the start's reader keeps a well-formed row of each case, with its app", () => {
    const { home } = restoredLists({ home: [solveItem, readoutItem] }, (() => { let n = 0; return () => ++n; })());
    expect(home.map((i) => i.app)).toEqual([solve, readout]);
    expect(restoredItem(clone(readoutItem), 7).app).toEqual(readout);
  });
  it("the start's reader drops a malformed row of each case, and keeps the rows beside it", () => {
    const plain = { id: 9, view: "home", latex: "1+1", status: "done", resultLatex: "2", text: "2", approximate: false, startedAt: 0 } as HistoryItem;
    for (const [, bad] of BAD) {
      const { home } = restoredLists({ home: [plain, bad] }, () => 1);
      expect(home.map((i) => i.latex)).toEqual(["1+1"]);
    }
  });
  it("a stored history without such rows reads as before (no app on any row)", () => {
    const plain = { id: 9, view: "home", latex: "1+1", status: "done", resultLatex: "2", text: "2", approximate: false, startedAt: 0 } as HistoryItem;
    const { home } = restoredLists({ home: [plain] }, () => 1);
    expect(home).toHaveLength(1);
    expect("app" in home[0]!).toBe(false);
  });

  const file = (home: HistoryItem[]): Uint8Array =>
    new TextEncoder().encode(JSON.stringify({ "n62-backup": 1, dataVersion: DATA_VERSION, parts: { history: { "@n62": DATA_VERSION, value: { home, cas: [] } } } }));
  it("the backup check takes a history with a well-formed row of each case (it restores)", () => {
    expect(VALIDATORS["history"]?.({ home: [solveItem, readoutItem], cas: [] })).toBe(true);
    expect(checkBackup(file([solveItem, readoutItem])).ok).toBe(true);
  });
  it.each(BAD)("the backup check refuses a history with a row whose app has %s", (_, item) => {
    expect(VALIDATORS["history"]?.({ home: [item], cas: [] })).toBe(false);
    expect(checkBackup(file([item])).ok).toBe(false);
  });
});

describe("R368: the row's drawing and its export text, from one place", () => {
  it("the solve row: the request (the equations, then the knowns) as its input, the answers with their marks as its result", () => {
    const item = appRowItem(solve);
    expect(item.latex).toBe("V=I\\cdot R\\quad\\mid\\quad I=2,\\ R=4700");
    expect(item.resultLatex).toBe("V=9400");
    expect(item.text).toBe("V = 9400");
    expect(item.approximate).toBe(false);
    expect(item.app).toBe(solve);
    expect(rowShown(solve, false)).toEqual({ text: "V = 9400", latex: "V=9400" });
  });
  it("several answers, ≈ and ⚠, an exponent and the decimal comma", () => {
    const r: AppRow = {
      kind: "solve",
      equations: ["X+Y=1", "X-Y=0.2"],
      knowns: [{ name: "alpha", value: "1.5", mark: "≈" }],
      answers: [
        { name: "X", value: "0.6", mark: "≈", chip: { value: "0.6", exact: false, reliableDigits: 15 } },
        { name: "Y", value: "4E-7", mark: "⚠", chip: { value: "4e-7", exact: false, reliableDigits: 1, warn: "unchecked" } },
      ],
    };
    expect(validAppRow(r)).toEqual(r);
    expect(rowShown(r, false)).toEqual({ text: "X ≈ 0.6, Y ⚠ 4E-7", latex: "X\\approx 0.6,\\ Y\\mathrel{\\text{⚠}}4\\times10^{-7}" });
    expect(rowShown(r, true).text).toBe("X ≈ 0,6; Y ⚠ 4E-7");
    expect(rowParts(r, true).request).toBe("X+Y=1;\\ X-Y=0.2\\quad\\mid\\quad \\alpha\\approx 1{,}5"); // (R997: α as Home draws it)
    expect(rowText(r, true, (l) => l).input).toBe("X+Y=1; X-Y=0.2 | α ≈ 1,5");
    expect(appRowItem(r).approximate).toBe(true);
  });
  it("the readout row (R369 writes it): the function, its slot, the readout's name, x and the value with its mark", () => {
    expect(rowParts(readout, false).request).toBe("\\operatorname{F1}(x)=\\sin(x)\\quad\\text{Extremum}");
    expect(rowShown(readout, false)).toEqual({ text: "x ≈ 1.57079632679", latex: "x\\approx 1.57079632679" });
    const item = appRowItem(readout);
    expect([item.text, item.resultLatex]).toEqual([readoutItem.text, readoutItem.resultLatex]);
  });
  it("the export text: the request through the clipboard's LaTeX-to-text, each answer with its mark", () => {
    const t = rowText(solve, false, (l) => `<${l}>`);
    expect(t.input).toBe("<V=I\\cdot R> | I = 2, R = 4700");
    expect(rowText(readout, true, (l) => `<${l}>`).input).toBe("F1(x) = <\\sin(x)> | Extremum, x = 1,5707963268");
    expect(t.result).toBe("V = 9400");
    expect(t.answers.map((a) => [a.name, a.mark, a.text, a.chip])).toEqual([["V", "=", "9400", { value: "9400", exact: true }]]);
  });
  it("the count names: screen:<it> for a tap, event:<it> for a row written", () => {
    expect(rowCount(solve)).toBe("solve-row");
    expect(rowCount(readout)).toBe("plot-row");
  });
});

// R368 fix round 2: the sync folder's line and Copy as Python read an app's row from its own parts, never as a Home row: a ⚠
// answer keeps its ⚠ there (the Home row's reading gave `"mark":"≈"`, its answers as one value, and parsed the request as an entry)
describe("R368: an app's row in the session line and in Copy as Python", () => {
  const warned: AppRow = {
    kind: "solve",
    equations: ["X+Y=1", "X-Y=0.2"],
    knowns: [{ name: "alpha", value: "1.5", mark: "≈" }],
    answers: [
      { name: "X", value: "0.6", mark: "≈", chip: { value: "0.6", exact: false, reliableDigits: 15 } },
      { name: "Y", value: "4E-7", mark: "⚠", chip: { value: "4e-7", exact: false, reliableDigits: 1, warn: "unchecked" } },
    ],
  };
  const item = { ...appRowItem(warned), id: 1, uid: "r-1", angle: "rad", digits: 12 } as HistoryItem;
  const line = (i: HistoryItem): Record<string, unknown> => JSON.parse(sessionLine(i, { t: new Date(0), app: "0.1.0" }) ?? "null") as Record<string, unknown>;
  it("the line keeps each answer with its own mark, value and chip; its mark is the worst, ⚠; the request is text", () => {
    const l = line(item);
    expect(l["mark"]).toBe("⚠");
    expect(l["value"]).toBeUndefined(); // two answers: no one value
    expect(l["row"]).toBe("solve");
    expect(l["input"]).toBe("X+Y=1, X-Y=0.2 | α ≈ 1.5");
    expect(l["answers"]).toEqual([
      { name: "X", mark: "≈", value: "0.6", chip: { value: "0.6", exact: false } },
      { name: "Y", mark: "⚠", value: "4E-7", chip: { value: "4e-7", exact: false } },
    ]);
  });
  it("one answer: its mark and its value", () => {
    expect([line(solveItem)["mark"], line(solveItem)["value"], line(solveItem)["input"]]).toEqual(["=", "9400", "V=I· R | I = 2, R = 4700"]);
    expect(line(readoutItem)["mark"]).toBe("≈");
  });
  it("R521: an answer's unit is a field of its own in the line, and stands after its value in the Python comment and in the CSV's unit column", () => {
    const d: AppRow = {
      kind: "solve",
      equations: ["d=v\\cdot t"],
      knowns: [{ name: "v", value: "2", mark: "=", unit: "m/s" }, { name: "t", value: "3", mark: "=", unit: "s" }],
      answers: [{ name: "d", value: "600", mark: "=", unit: "cm", chip: { value: "600", exact: true, unit: { text: "cm", dim: "m1", slot: { tokens: [{ prefix: "c", unit: "m" }] } } } }],
    };
    const i = { ...item, ...appRowItem(d) } as HistoryItem;
    const l = line(i);
    expect(l["input"]).toBe("d=v· t | v = 2 m/s, t = 3 s");
    expect(l["value"]).toBe("600"); // the number alone, as a unit row's
    expect(l["answers"]).toEqual([{ name: "d", mark: "=", value: "600", unit: "cm", chip: { value: "600", exact: true } }]);
    expect(pythonText([i], "0.1.0", new Date(0))).toContain("d = 600 cm");
    expect(sessionCsv([i], {}, { format: "std", digits: 12, fixDecimals: 4, angle: "rad" }).split("\r\n")[1]).toBe('"d=v· t | v = 2 m/s, t = 3 s ⇒ d",600,=,cm,');
  });
  it("Copy as Python leaves it untranslated and writes each answer with its mark, ⚠ kept", () => {
    const py = pythonText([item], "0.1.0", new Date(0));
    expect(py).toContain("# n62 NOT TRANSLATED (an app's row): X+Y=1, X-Y=0.2 | α ≈ 1.5\n# n62: X ≈ 0.6, Y ⚠ 4E-7");
    expect(py).not.toMatch(/^_1 = /m);
  });
});

// R997 (ca-4, night review 2026-12-08): a name in an app's row is drawn as Home's rows draw it, through the registry
describe("R997: an app's row draws its names as Home's rows do", () => {
  const row = (names: string[]): Extract<AppRow, { kind: "solve" }> => ({
    kind: "solve",
    equations: ["x=1"],
    knowns: names.map((name) => ({ name, value: "2", mark: "=" as const })),
    answers: names.map((name) => ({ name, value: "3", mark: "=" as const, chip: { value: "3", exact: true } })),
  });
  it("a Solve row with ΔT and rate draws ΔT as \\operatorname{\\Delta T}, the LaTeX of Home's row for that name; rate upright as one atom", () => {
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT" }, { display: "rate", engine: "rate" }]));
    try {
      const { request, answers } = rowParts(row(["DeltaT", "rate"]), false);
      expect(homeResultToLatex("DeltaT")).toBe("\\operatorname{\\Delta T}");
      expect(answers.map((a) => a.nameLatex)).toEqual([homeResultToLatex("DeltaT"), "\\operatorname{rate}"]);
      expect(request).toBe("x=1\\quad\\mid\\quad \\operatorname{\\Delta T}=2,\\ \\operatorname{rate}=2");
      expect(answers.map((a) => a.name)).toEqual(["ΔT", "rate"]);
      expect(rowShown(row(["DeltaT"]), false).latex).toBe("\\operatorname{\\Delta T}=3");
    } finally {
      setNames(new NameTable());
    }
  });
  it("controls: a Greek letter, e_, x_1 as Home draws them; a name outside the grammar (Deltax_) as stored", () => {
    const { answers } = rowParts(row(["beta_", "theta", "e_", "x_1", "V", "Deltax_", "rate_1"]), false);
    expect(answers.map((a) => a.nameLatex)).toEqual(["\\beta", "\\theta", "e", "x_{1}", "V", "\\operatorname{Deltax\\_}", "\\operatorname{rate}_{1}"]);
    expect(answers.map((a) => a.name)).toEqual(["β", "θ", "e", "x_1", "V", "Deltax_", "rate_1"]);
  });
});

// R369: the number To Home took is named for what it is, never F1(x) when it is not F1's value there
describe("R369: the Plot's readout row names its answer", () => {
  const row = (name: string, x: string, value: string): AppRow => ({ kind: "readout", fn: "x^2", slot: "F1", name, x, answer: { value, mark: "≈", chip: { value, exact: false, reliableDigits: 12 } } });
  it("a root, an extremum and an intersection answer x; a slope F1′(x); a signed area the area, its range in the name", () => {
    for (const n of ["Root", "Extremum", "Intersection"]) expect(rowShown(row(n, "1.5", "1.5"), false)).toEqual({ text: "x ≈ 1.5", latex: "x\\approx 1.5" });
    // a slope equal to its x textually is still a slope
    expect(rowShown(row("Slope", "1", "1"), false)).toEqual({ text: "F1′(1) ≈ 1", latex: "\\operatorname{F1}^{\\prime}(1)\\approx 1" });
    // any other readout answers the function's value at x
    expect(rowShown(row("Value", "1", "1"), false)).toEqual({ text: "F1(1) ≈ 1", latex: "\\operatorname{F1}(1)\\approx 1" });
    expect(rowShown(row("Signed area 0.5 … 1", "1", "0.291666666667"), true).text).toBe("Signed area ≈ 0,291666666667");
  });
  // To Home formats the number later than the analysis formatted x (digits or STD/SCI/FIX changed in between)
  it("a root answers x also when the stored x and the value are rounded differently", () => {
    for (const x of ["1.41421", "1.41E+0"]) expect(rowShown(row("Root", x, "1.41421356237"), false).text).toBe("x ≈ 1.41421356237");
  });
  it("the export text: x after the readout's name, the area's range in the decimal mark and no x", () => {
    expect(rowText(row("Root", "1.5", "1.5"), false, (l) => l).input).toBe("F1(x) = x^2 | Root, x = 1.5");
    expect(rowText(row("Signed area 0.5 … 1", "1", "0.29"), true, (l) => l).input).toBe("F1(x) = x^2 | Signed area 0,5 … 1");
  });
});
