// SPDX-License-Identifier: GPL-3.0-or-later
// R330: Shift + 7's sheet: the list functions as its fixed rows 1 to 7, in this order, from Find's items, then the stored
// lists (the user's names that hold a list), the one stored last first; a pick of a list inserts its name.
// The generated index is needed for the Find rows (skipped like matrixSheet.test.ts when it is missing).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { UserName } from "../engine/defs.ts";
import { itemRow } from "../find/finder.ts";
import { makeIndex } from "../find/testIndex.ts";
import type { FindItem, IndexItem } from "../find/types.ts";
import { LIST_ROWS, listItems, listRows, storedLists } from "./listSheet.ts";
import { Sheet } from "./sheet.svelte.ts";

const file = join(dirname(fileURLToPath(import.meta.url)), "../find/_gen/find-index.json");
const raw = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as IndexItem[]) : [];
const FNS = ["fn:stats1", "fn:linreg", "fn:mean", "fn:median", "fn:stddevp", "fn:stddev", "fn:sem"];
const name = (n: string, time: number, shape?: UserName["shape"], kind: UserName["kind"] = "var"): UserName => ({ name: n, kind, preview: shape === "list" ? "{1,2,3}" : "5", view: "home", time, ...(shape ? { shape } : {}) });

describe("the list sheet's stored lists (R330)", () => {
  it("only variables that hold a list, the one stored last first", () => {
    const names = [name("L", 1, "list"), name("a", 2), name("M", 3, "matrix"), name("rate", 4, "list"), name("f", 5, "function", "fn"), name("z", 6, "complex")];
    expect(storedLists(names).map((n) => n.name)).toEqual(["rate", "L"]);
  });
  it("with no Find items, the stored lists alone, each picking its name", () => {
    const put: string[] = [];
    const rows = listRows(new Map(), () => ({ id: "", label: "" }), [name("L", 1, "list")], (n) => void put.push(n.name));
    expect(rows.map((r) => [r.id, r.label, r.value])).toEqual([["list:L", "L", "{1,2,3}"]]);
    rows[0]?.run?.();
    expect(put).toEqual(["L"]);
  });
  it("the fixed ids are the list functions, in order (a missing id leaves its row out, no gap in the digits)", () => {
    expect(LIST_ROWS.map((r) => r.id)).toEqual(FNS);
    const byId = new Map<string, FindItem>(FNS.filter((id) => id !== "fn:median").map((id) => [id, { id } as unknown as FindItem]));
    const rows = new Sheet("lists", "List", () => listItems(byId, (it) => ({ id: it.id, label: it.id })), { remember: false }).level.rows;
    expect(rows.map((r) => [r.n, r.item.id])).toEqual(FNS.filter((id) => id !== "fn:median").map((id, i) => [i + 1, id]));
  });
});

describe.skipIf(!raw.some((it) => it.kind === "unit"))("the list sheet (R330)", () => {
  const index = makeIndex(raw);
  const picked: FindItem[] = [];
  const put: string[] = [];
  const sheetOf = (stored: UserName[]): Sheet =>
    new Sheet("lists", "List", () => listRows(index.byId, (it) => itemRow(it, (p) => void picked.push(p)), stored, (n) => void put.push(n.name)), { remember: false });

  it("rows 1 to 7, in this order, with the sheet's own titles and the Find items' ids", () => {
    expect(listItems(index.byId, (it) => itemRow(it, () => {})).map((i) => [i.id, i.label])).toEqual([
      ["fn:stats1", "Summary statistics"],
      ["fn:linreg", "Linear regression"],
      ["fn:mean", "Mean"],
      ["fn:median", "Median"],
      ["fn:stddevp", "Standard deviation (sample, s)"],
      ["fn:stddev", "Standard deviation (population, σ)"],
      ["fn:sem", "Standard error of the mean"],
    ]);
  });

  for (const stored of [[], [name("L", 1, "list")], [name("rate", 2, "list"), name("L", 1, "list")]]) {
    it(`${stored.length} stored: the functions at rows 1 to 7, the lists from row 8; 2 picks linreg, 8 the first list`, () => {
      const sheet = sheetOf(stored);
      const rows = sheet.level.rows;
      expect(rows.slice(0, 7).map((r) => [r.n, r.item.id])).toEqual(FNS.map((id, i) => [i + 1, id]));
      expect(rows.slice(7).map((r) => [r.n, r.item.id, r.item.label])).toEqual(stored.map((n, i) => [8 + i, `list:${n.name}`, n.name]));
      picked.length = 0;
      const two = sheet.pickNumber(2);
      if (two.kind === "run") two.item.run?.();
      expect(picked.map((p) => [p.id, p.insert])).toEqual([["fn:linreg", "\\operatorname{linreg}\\left(#?\\right)"]]);
      put.length = 0;
      const eight = sheetOf(stored).pickNumber(8);
      if (eight.kind === "run") eight.item.run?.();
      expect(put).toEqual(stored.slice(0, 1).map((n) => n.name));
    });
  }
});
