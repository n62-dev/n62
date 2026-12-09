// SPDX-License-Identifier: GPL-3.0-or-later
// R370: a Function slot's pair (F1↔F1, apps/slotDefs.ts setSlot) is committed when the slot is defined and dropped from the
// registry and the `names` key when it is cleared; a pair spelled differently (ΔT DeltaT) is never dropped, and a stored
// record without slot pairs reads as before (no seed, the same pairs).
import { describe, expect, it } from "vitest";
import { currentNames } from "../engine/nameRegistry.ts";
import { names } from "./nameStore.ts";
import { NAMES_KEY } from "./names.ts";
import type { Kv } from "./storage.ts";

const memKv = (init: Record<string, unknown>): Kv & { data: Record<string, unknown> } => {
  const data: Record<string, unknown> = { ...init };
  return {
    data,
    get: async <T>(k: string) => data[k] as T | undefined,
    set: async (k: string, v: unknown) => void (data[k] = structuredClone(v)),
  } as unknown as Kv & { data: Record<string, unknown> };
};
const allFree = async (ns: readonly string[]): Promise<boolean[]> => ns.map(() => true);

describe("R370: a slot's pair in the registry", () => {
  it("a record without slot pairs reads as before; F1 committed then dropped; ΔT stays; a name not held changes nothing", async () => {
    const kv = memKv({ [NAMES_KEY]: [{ display: "ΔT", engine: "DeltaT" }] });
    await names.start(kv, allFree);
    expect(kv.data[NAMES_KEY]).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
    await names.commit([{ display: "F1", engine: "F1" }]);
    expect(kv.data[NAMES_KEY]).toEqual([{ display: "ΔT", engine: "DeltaT" }, { display: "F1", engine: "F1" }]);
    expect(currentNames().byDisplay.get("F1")).toBe("F1");
    await names.drop("F1");
    expect(kv.data[NAMES_KEY]).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
    expect(currentNames().byDisplay.has("F1")).toBe(false);
    await names.drop("DeltaT");
    await names.drop("F2");
    expect(kv.data[NAMES_KEY]).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
  });
});
