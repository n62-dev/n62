// SPDX-License-Identifier: GPL-3.0-or-later
// R368: an app's row in Home's history (apps/appRow.ts): its two cases, the check the start's reader and the backup share
// (state/appRowCheck.ts, through state/storedItem.ts), its drawing and its export text from one place. The fixture holds a
// well-formed row of each case (state/fixtures/app-rows-r368.json); the readout case is written by R369.
import { describe, expect, it } from "vitest";
import fixture from "../state/fixtures/app-rows-r368.json";
import { checkBackup, VALIDATORS } from "../state/backup.ts";
import { DATA_VERSION } from "../state/storage.ts";
import { restoredItem, restoredLists, validAppRow } from "../state/storedItem.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import { appRowItem, rowCount, rowParts, rowShown, rowText, type AppRow } from "./appRow.ts";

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
      knowns: [{ name: "alpha", value: "1.5" }],
      answers: [
        { name: "X", value: "0.6", mark: "≈", chip: { value: "0.6", exact: false, reliableDigits: 15 } },
        { name: "Y", value: "4E-7", mark: "⚠", chip: { value: "4e-7", exact: false, reliableDigits: 1, warn: "unchecked" } },
      ],
    };
    expect(validAppRow(r)).toEqual(r);
    expect(rowShown(r, false)).toEqual({ text: "X ≈ 0.6, Y ⚠ 4E-7", latex: "X\\approx 0.6,\\ Y\\mathrel{\\text{⚠}}4\\times10^{-7}" });
    expect(rowShown(r, true).text).toBe("X ≈ 0,6; Y ⚠ 4E-7");
    expect(rowParts(r, true).request).toBe("X+Y=1;\\ X-Y=0.2\\quad\\mid\\quad α=1{,}5");
    expect(appRowItem(r).approximate).toBe(true);
  });
  it("the readout row (R369 writes it): the function, its slot, the readout's name, x and the value with its mark", () => {
    expect(rowParts(readout, false).request).toBe("F1(x)=\\sin(x)\\quad\\text{Extremum}");
    expect(rowShown(readout, false)).toEqual({ text: "F1(1.5707963268) ≈ 1", latex: "F1(1.5707963268)\\approx 1" });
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
    expect(rowCount(readout)).toBe("readout-row");
  });
});
