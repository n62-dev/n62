// SPDX-License-Identifier: GPL-3.0-or-later
// R1088f1: a refused slot is defined again each time the app shows a view (apps/function/slotRetry.ts). Accepted ("") the
// refusal goes; refused again the new words show; undecided (undefined: a Cancel, a crash, the chunk not loaded) it stays,
// and an answer for a line changed since is dropped.
import { describe, expect, it, vi } from "vitest";
import type { AppHost } from "../types.ts";
vi.mock("../../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./app.svelte.ts";

const WHY = "g reads x, which F1 uses as its parameter: rename one";

/** A Function app whose F1 = g(2) the engine refused; `next` answers the slot calls after that one. */
async function refused(next: () => Promise<string | undefined>): Promise<{ app: FunctionApp; calls: [string, string][] }> {
  const calls: [string, string][] = [];
  const h = {
    calc: { ready: async () => undefined, engine: {} },
    kv: { get: async () => undefined, set: async () => undefined },
    settings: { digits: 12, angle: "rad", format: "std", decimalMark: "point", groupSep: "thin" },
    userNames: [],
    setEntry: () => undefined,
    slot: async (name: string, giac: string) => {
      calls.push([name, giac]);
      return calls.length === 1 ? WHY : next();
    },
  };
  const app = new FunctionApp(h as unknown as AppHost);
  app.enter("symb", "g\\left(2\\right)");
  await vi.waitFor(() => expect(app.slots.refused[0]).toBe(WHY));
  return { app, calls };
}
const settled = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

describe("R1088f1: a refused slot tried again on a showing", () => {
  it("accepted: the refusal goes and F1 is on, one call per showing", async () => {
    const { app, calls } = await refused(async () => "");
    app.show("symb");
    await vi.waitFor(() => expect(app.slots.refused[0]).toBe(""));
    expect(app.slots.on(0)).toBe(true);
    expect(calls).toEqual([["F1", "g(2)"], ["F1", "g(2)"]]);
    app.show("symb");
    await settled();
    expect(calls).toHaveLength(2);
  });
  it("undecided: the refusal stays", async () => {
    const { app, calls } = await refused(async () => undefined);
    app.show("symb");
    await settled();
    expect(calls).toHaveLength(2);
    expect(app.slots.refused[0]).toBe(WHY);
    expect(app.slots.on(0)).toBe(false);
  });
  it("refused again: the new words", async () => {
    const { app } = await refused(async () => "h reads x");
    app.show("symb");
    await vi.waitFor(() => expect(app.slots.refused[0]).toBe("h reads x"));
  });
  it("an answer for a line changed since is dropped", async () => {
    let answer: (why: string) => void = () => undefined;
    let n = 0;
    const { app, calls } = await refused(() => (n++ === 0 ? new Promise((r) => (answer = r)) : Promise.resolve(undefined)));
    app.show("symb");
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    app.define(0, "g\\left(3\\right)");
    answer("words for g(2)");
    await settled();
    expect(app.slots.refused[0]).toBe("");
  });
});
