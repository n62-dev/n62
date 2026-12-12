// SPDX-License-Identifier: GPL-3.0-or-later
// R997 (bu-3, night review 2026-12-08): the unit view's Eval commits the line's new name pairs once its request went, as
// Home's Enter does (state/jobRun.ts runJob): ΔT is in the registry after it, so a later typed DeltaT on Home is another name.
// The session's registry (state/nameStore.ts) is this file's own (vitest runs each file alone).
import { describe, expect, it } from "vitest";
import { slotCatalogue } from "./slot.ts";
import type { UnitRequest } from "./types.ts";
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
/** A host as units/open.ts makes it: the session's allocation, and its pairs held once the request went. */
function host(commits: (readonly NamePair[])[]): { host: ViewHost; requests: UnitRequest[] } {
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
      namer: { allocate, commit: (pairs) => (commits.push(pairs), void names.commit(pairs, true)) },
    },
  };
}

describe("R997: the unit view's Eval commits its new name pairs", () => {
  it("controls: a formula with only single letters commits nothing", async () => {
    await names.start(memKv(), allFree);
    const commits: (readonly NamePair[])[] = [];
    const h = host(commits);
    void new UnitView(CAT, "2x\\cdot y", {}, h.host).evaluate();
    await expect.poll(() => h.requests.length).toBe(1);
    expect(commits).toEqual([]);
    expect(currentNames().pairs).toEqual([]);
  });

  it("ΔT·3 with an empty registry commits ΔT ↔ DeltaT; a later Home \\operatorname{DeltaT} is allocated DeltaT_", async () => {
    await names.start(memKv(), allFree);
    const commits: (readonly NamePair[])[] = [];
    const h = host(commits);
    void new UnitView(CAT, "\\operatorname{\\Delta T}\\cdot 3", {}, h.host).evaluate();
    await expect.poll(() => h.requests.length).toBe(1);
    expect(h.requests[0]?.formula).toBe("DeltaT*3");
    await expect.poll(() => currentNames().byDisplay.get("ΔT")).toBe("DeltaT");
    expect(commits).toEqual([[{ display: "ΔT", engine: "DeltaT" }]]);
    const home = await namedEntry("\\operatorname{DeltaT}", "home", {}, { allocate });
    expect(home.giac).toBe("DeltaT_");
  });
});
