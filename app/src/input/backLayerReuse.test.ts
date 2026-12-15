// SPDX-License-Identifier: GPL-3.0-or-later
// R1036 (F566): a layer given back and taken up again before the next task (App.svelte `held` goes false between two loads) keeps
// its history entry: no traversal of ours for a back of the user's to ride on past the app's first entry. A layer that stays
// released goes back a task later; a user's back on a released layer's entry only takes the entry and closes nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let states: unknown[];
let at: number;
let win: EventTarget;
const goCalls: number[] = [];
beforeEach(() => {
  states = [null];
  at = 0;
  goCalls.length = 0;
  win = new EventTarget();
  vi.stubGlobal("window", win);
  vi.stubGlobal("history", {
    get state(): unknown {
      return states[at];
    },
    pushState: (s: unknown) => (states.splice(at + 1), states.push(s), at++),
    replaceState: (s: unknown) => void (states[at] = s),
    go: (n: number) => {
      goCalls.push(n);
      at = Math.max(0, at + n);
      setTimeout(() => win.dispatchEvent(new Event("popstate")), 5);
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const fresh = async (): Promise<typeof import("./backLayer.ts")> => (vi.resetModules(), import("./backLayer.ts"));

describe("a layer released and opened again in one task", () => {
  it("takes the entry over: no history.go, the history as it was", async () => {
    const { openLayer } = await fresh();
    const first = openLayer(() => {});
    await tick();
    expect([at, states[at]]).toEqual([1, { n62Layer: 0 }]);
    first(); // held went false ...
    await Promise.resolve();
    openLayer(() => {}); // ... and true again, a microtask later
    await tick(20);
    expect(goCalls).toEqual([]);
    expect([at, states.length, states[at]]).toEqual([1, 2, { n62Layer: 0 }]);
  });

  it("a back of the user's right after closes the new layer, not the old one", async () => {
    const { openLayer } = await fresh();
    const closed: string[] = [];
    const first = openLayer(() => closed.push("first"));
    await tick();
    first();
    await Promise.resolve();
    openLayer(() => closed.push("second"));
    await tick();
    history.go(-1);
    await tick(20);
    expect(closed).toEqual(["second"]);
  });

  it("left released it goes back a task later, one traversal", async () => {
    const { openLayer } = await fresh();
    const release = openLayer(() => {});
    await tick();
    release();
    expect(goCalls).toEqual([]);
    await tick(20);
    expect(goCalls).toEqual([-1]);
    expect(at).toBe(0);
  });

  it("a user's back on the entry of a released layer closes nothing", async () => {
    const { openLayer } = await fresh();
    const closed: string[] = [];
    const release = openLayer(() => closed.push("layer"));
    await tick();
    release();
    win.dispatchEvent(new Event("popstate")); // the back lands before the task that takes the entry back
    await tick(20);
    expect(closed).toEqual([]);
  });
});
