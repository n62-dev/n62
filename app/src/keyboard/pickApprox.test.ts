// SPDX-License-Identifier: GPL-3.0-or-later
// R1074: ≈ on a pick. A lit input while a load is under way (App.svelte tapped holds the input until it is in, as the
// clipboard code's own first load does): ≈ comes after the input, and not at all when the input does not go on the line.
// The real historyKey (routeMore.ts), a stub context.
import { describe, expect, test } from "vitest";
import type { RouteCtx } from "./route.ts";

const route = await import("./route.ts");
const more = await import("./routeMore.ts"); // (R1113: in, as after the idle load)

function ctx(goesOn: boolean) {
  const log: string[] = [];
  let line = "5+";
  let loaded = (): void => {};
  const load = new Promise<void>((done) => (loaded = done)).then(() => void (c.sheetLoad = null));
  const c = {
    session: { view: "home", items: [{ id: 1, status: "done", latex: "7" }], hasResult: () => true },
    shell: { app: null },
    entry: {
      get empty() {
        return line === "";
      },
      get value() {
        return line;
      },
    },
    picked: 0 as number | null,
    part: "input",
    sheetLoad: load as Promise<void> | null,
    withClip: (run: (x: { enterInput(): void }) => void) =>
      run({ enterInput: () => void load.then(() => (goesOn ? ((line += "7"), log.push("input")) : log.push("refused"))) }),
  };
  return { c, log, load, loaded: () => loaded() };
}

describe("≈ on a lit input behind a load (R1074)", () => {
  for (const goesOn of [true, false]) {
    test(goesOn ? "the input goes on, then ≈" : "a refused input: no ≈", async () => {
      const { c, log, load, loaded } = ctx(goesOn);
      // ≈ itself runs in a chunk of its own (lazy): it shows as the next load
      expect(more.historyKey(c as unknown as RouteCtx, { kind: "special", name: "approxLine" })).toBe(true);
      expect(log).toEqual([]);
      loaded();
      await load;
      await Promise.resolve();
      expect(log).toEqual([goesOn ? "input" : "refused"]);
      expect(c.sheetLoad !== null).toBe(goesOn);
    });
  }
});

// R347: a formula row has no value, and ≈ on its request would drop its slots' units. Units' own list holds these rows
// (R1007), where Shift + Enter is Eval; the rule holds for one met in Home too.
test("a formula row: the request goes back, no ≈", () => {
  const log: string[] = [];
  let line = "";
  const c = {
    session: { view: "home", items: [{ id: 1, status: "done", latex: "m\\cdot v", units: { slots: [] } }], hasResult: () => true },
    shell: { app: null },
    entry: { get empty() { return line === ""; }, get value() { return line; } },
    picked: 0 as number | null,
    part: "row",
    sheetLoad: null as Promise<void> | null,
    insertResult: () => void ((line = "m\\cdot v"), log.push("request")),
    withClip: (run: (x: object) => void) => run({}),
  };
  expect(more.historyKey(c as unknown as RouteCtx, { kind: "special", name: "approxLine" })).toBe(true);
  expect(log).toEqual(["request"]);
  expect(c.sheetLoad).toBeNull(); // ≈ would load its chunk
});

// Enter is as it was: a done row goes on at once, with no wait for the clipboard and Mode code
test("plain Enter on a pick does not wait for the clipboard code", () => {
  const log: string[] = [];
  const c = {
    session: { view: "home", items: [{ id: 1, status: "done", latex: "7" }] },
    shell: { app: null },
    entry: { empty: true, value: "" },
    picked: 0 as number | null,
    part: "row",
    insertResult: () => void log.push("insert"),
    withClip: () => void log.push("waits"),
  };
  expect(more.historyKey(c as unknown as RouteCtx, { kind: "special", name: "enter" })).toBe(true);
  expect(log).toEqual(["insert"]);
});
