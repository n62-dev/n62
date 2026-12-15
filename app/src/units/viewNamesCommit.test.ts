// SPDX-License-Identifier: GPL-3.0-or-later
// R997 (bu-3, night review 2026-12-08): the unit view's Eval holds the line's new name pairs before its request goes, as
// Home's Enter does (state/jobRun.ts runJob): ΔT is in the registry after it, so a later typed DeltaT on Home is another name.
// The session's registry (state/nameStore.ts) is this file's own (vitest runs each file alone).
import { describe, expect, it } from "vitest";
import { slotCatalogue } from "./slot.ts";
import type { FormulaResult, Quantity, UnitRequest } from "./types.ts";
import { UnitView, type ViewHost } from "./view.ts";
import { currentNames, type NamePair } from "../engine/nameRegistry.ts";
import { names } from "../state/nameStore.ts";
import type { Kv } from "../state/storage.ts";
import { namedEntry } from "../input/entry.ts";

const CAT = slotCatalogue([]);
const memKv = (): Kv => {
  const data: Record<string, unknown> = { names: [] };
  return { get: async <T>(k: string) => data[k] as T | undefined, set: async (k: string, v: unknown) => void (data[k] = structuredClone(v)) } as unknown as Kv;
};
const allFree = async (ns: readonly string[]): Promise<boolean[]> => ns.map(() => true);
const allocate = (d: string, earlier: readonly NamePair[]) => names.allocate(d, [], () => false, earlier);
/** A host as units/open.ts makes it, with the session's allocation (the view holds the pairs, input/unitHold.ts holdPairs). */
function host(): { host: ViewHost; requests: UnitRequest[] } {
  const requests: UnitRequest[] = [];
  return {
    requests,
    host: {
      write: () => {},
      evaluate: (req) => (requests.push(req), new Promise(() => {})),
      find: () => {},
      format: () => ({ format: "STD", digits: 12 }),
      alternatives: () => Promise.resolve([]),
      remember: () => Promise.resolve(),
      dead: () => {},
      changed: () => {},
      namer: { allocate },
    },
  };
}

describe("R997: the unit view's Eval commits its new name pairs", () => {
  it("controls: a formula with only single letters commits nothing", async () => {
    await names.start(memKv(), allFree);
    const h = host();
    void new UnitView(CAT, "2x\\cdot y", {}, h.host).evaluate();
    await expect.poll(() => h.requests.length).toBe(1);
    await names.commit([]); // (after any commit the view queued)
    expect(currentNames().pairs).toEqual([]);
  });

  it("ΔT·3 with an empty registry commits ΔT ↔ DeltaT; a later Home \\operatorname{DeltaT} is allocated DeltaT_", async () => {
    await names.start(memKv(), allFree);
    const h = host();
    void new UnitView(CAT, "\\operatorname{\\Delta T}\\cdot 3", {}, h.host).evaluate();
    await expect.poll(() => h.requests.length).toBe(1);
    expect(h.requests[0]?.formula).toBe("DeltaT*3");
    await expect.poll(() => currentNames().byDisplay.get("ΔT")).toBe("DeltaT");
    expect(currentNames().pairs).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
    const home = await namedEntry("\\operatorname{DeltaT}", "home", {}, { allocate });
    expect(home.giac).toBe("DeltaT_");
  });

  it("the Eval that allocates ΔT draws and copies its result with ΔT, not DeltaT (the pair held before the request goes)", async () => {
    // one worker for the units request and the pair's free test (state/nameStore.ts freeTestOf): each call after the last
    let worker: Promise<unknown> = Promise.resolve();
    const queued = <T>(f: () => T): Promise<T> => {
      const p = worker.then(() => new Promise((r) => setTimeout(r, 5))).then(f);
      worker = p;
      return p;
    };
    await names.start(memKv(), (ns) => queued(() => ns.map(() => true)));
    const f: FormulaResult = { expression: "3*DeltaT", dimension: "", dimensionText: "1", unit: "", exact: true, free: ["DeltaT"], ms: 0 };
    const results: (Quantity | FormulaResult)[] = [];
    const h = host();
    h.host.evaluate = (req) => (h.requests.push(req), queued(() => f));
    h.host.result = (q) => void results.push(q);
    const view = new UnitView(CAT, "\\operatorname{\\Delta T}\\cdot 3", {}, h.host);
    await view.evaluate();
    expect(results).toEqual([f]);
    const shown = view.shown as { kind: string; latex: string; text: string };
    expect(shown.kind).toBe("formula");
    expect(shown.latex).toContain("\\operatorname{\\Delta T}");
    expect(shown.latex).not.toContain("DeltaT");
    expect(shown.text).toContain("ΔT");
    expect(shown.text).not.toContain("DeltaT");
  });
});
