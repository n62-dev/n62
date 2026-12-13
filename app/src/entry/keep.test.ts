// SPDX-License-Identifier: GPL-3.0-or-later
// R34 (F30): the entry line kept across a kill. What is stored on hide, what comes back at start, and the keeper
// that writes it (only when something changed) and clears it.
import { describe, expect, it } from "vitest";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { keptRecord, LINE_KEY, lineKeeper, lineRecord } from "./keep.ts";
import { keptLine } from "./kept.ts";
import { fakeKv } from "../state/fakeKv.ts";

const half = { value: "1/2", exact: true };

describe("lineRecord", () => {
  it("keeps the view, the LaTeX and the chips", () => {
    expect(lineRecord("cas", "\\res{2}{0.5}+1", { "res:2": half })).toEqual({ view: "cas", latex: "\\res{2}{0.5}+1", chips: { "res:2": half } });
  });
  it("is null for an empty line", () => {
    expect(lineRecord("home", "", { "res:1": half })).toBeNull();
  });
});

describe("keptLine", () => {
  it("reads back what lineRecord stored", () => {
    const rec = lineRecord("home", "\\frac{1}{3}\\times\\res{4}{0.5}\\ans", { "res:4": half });
    expect(keptLine(rec, "home")).toEqual(rec);
    expect(keptLine(rec, "cas")).toBeUndefined();
  });
  it("drops anything that is not a line", () => {
    for (const x of [undefined, null, 3, "1+2", {}, { view: "plot", latex: "1", chips: {} }, { view: "home", latex: "" }, { view: "home", latex: 7 }])
      expect(keptLine(x, "home")).toBeUndefined();
  });
  it("turns a result chip without a value into the digits it showed, and drops a constant chip without one", () => {
    const l = keptLine({ view: "home", latex: "\\res{7}{\\frac{1}{3}}+2\\const{c}{c}+\\res{8}{2}", chips: { "res:8": half } }, "home");
    expect(l).toEqual({ view: "home", latex: "\\frac{1}{3}+2+\\res{8}{2}", chips: { "res:8": half } });
    // still parseable: the line goes to Giac with the chip that kept its value
    expect(latexToGiac(l?.latex ?? "", { chips: l?.chips ?? {} })).toBe("1/3+2+(1/2)");
  });
  it("brackets a shown sum that loses its chip, so it stays one term", () => {
    expect(keptLine({ view: "cas", latex: "2\\res{1}{x+1}", chips: {} }, "cas")?.latex).toBe("2\\left(x+1\\right)");
  });
  it("keeps malformed chip entries out of the table", () => {
    expect(keptLine({ view: "home", latex: "\\res{1}{3}", chips: { "res:1": { value: 3 } } }, "home")?.latex).toBe("3");
  });
});

describe("lineKeeper", () => {
  it("stores a line, clears it, and writes nothing when there is nothing to clear", async () => {
    const kv = fakeKv();
    const keeper = lineKeeper(kv);
    expect(await keeper.read("home")).toEqual({});
    keeper.save(null, null); // an empty line at the first hide: no write
    keeper.save(null, null);
    expect(kv.writes.length).toBe(0);
    keeper.save(lineRecord("home", "1+", {}), null);
    expect((await lineKeeper(kv).read("home")).line).toEqual({ view: "home", latex: "1+", chips: {} });
    keeper.save(null, null); // Enter
    expect(kv.data.get(LINE_KEY)).toBeNull();
    keeper.save(null, null);
    expect(kv.writes.length).toBe(2);
  });
  it("clears a line read at start once the line is empty", async () => {
    const kv = fakeKv();
    kv.data.set(LINE_KEY, lineRecord("cas", "x", {}));
    const keeper = lineKeeper(kv);
    expect((await keeper.read("home")).line).toBeUndefined(); // a CAS line, not for Home
    expect((await keeper.read("cas")).line?.latex).toBe("x");
    keeper.save(null, null);
    expect(kv.data.get(LINE_KEY)).toBeNull();
  });
  it("R1008: keeps Units' line beside Home's, and reads both back from either place", async () => {
    const kv = fakeKv();
    const keeper = lineKeeper(kv);
    const home = lineRecord("cas", "12", {});
    const units = lineRecord("units", "\\res{3}{3}", { "res:3": half });
    keeper.save(home, units);
    expect(kv.data.get(LINE_KEY)).toEqual({ view: "cas", latex: "12", chips: {}, units: { latex: "\\res{3}{3}", chips: { "res:3": half } } });
    expect(await lineKeeper(kv).read("cas")).toEqual({ line: home, units });
    // in Units, Home/CAS's line is the one set aside, whichever of the two it was typed in
    expect(await lineKeeper(kv).read("units")).toEqual({ line: home, units });
    // in Home, the CAS line stays out; Units' line is still read
    expect(await lineKeeper(kv).read("home")).toEqual({ line: undefined, units });
    keeper.save(null, units); // Home's line emptied: Units' stays
    expect(await lineKeeper(kv).read("units")).toEqual({ line: undefined, units });
    keeper.save(null, null);
    expect(kv.data.get(LINE_KEY)).toBeNull();
  });
  it("R1008: a record with Units' line alone has an empty Home line", () => {
    expect(keptRecord(null, lineRecord("units", "3", {}))).toEqual({ view: "home", latex: "", chips: {}, units: { latex: "3", chips: {} } });
  });
});
