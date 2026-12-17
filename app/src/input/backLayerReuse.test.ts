// SPDX-License-Identifier: GPL-3.0-or-later
// R1036 (F566): a hand-over layer (App.svelte `held`, which goes false between two loads) given back and taken up again before the
// next task keeps its history entry: no traversal of ours for a back of the user's to ride on past the app's first entry. Left
// released, it goes back a task later, and a user's back on its entry closes nothing. R1036f1: every other layer asks for its
// traversal at the task's end, and a layer opened before that traversal's popstate waits for it.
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
    const first = openLayer(() => {}, true);
    await tick();
    expect([at, states[at]]).toEqual([1, { n62Layer: 0 }]);
    first(); // held went false ...
    await Promise.resolve();
    openLayer(() => {}, true); // ... and true again, a microtask later
    await tick(20);
    expect(goCalls).toEqual([]);
    expect([at, states.length, states[at]]).toEqual([1, 2, { n62Layer: 0 }]);
  });

  it("a back of the user's right after closes the new layer, not the old one", async () => {
    const { openLayer } = await fresh();
    const closed: string[] = [];
    const first = openLayer(() => closed.push("first"), true);
    await tick();
    first();
    await Promise.resolve();
    openLayer(() => closed.push("second"), true);
    await tick();
    history.go(-1);
    await tick(20);
    expect(closed).toEqual(["second"]);
  });

  it("left released it goes back a task later, one traversal", async () => {
    const { openLayer } = await fresh();
    const release = openLayer(() => {}, true);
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
    const release = openLayer(() => closed.push("layer"), true);
    await tick();
    release();
    win.dispatchEvent(new Event("popstate")); // the back lands before the task that takes the entry back
    await tick(20);
    expect(closed).toEqual([]);
  });
});

const taskEnd = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve(); // microtasks only: no timer has run
};

describe("a layer without the hand-over (Shift, Alpha, a picked row, the fold)", () => {
  it("asks for its traversal at the task's end; a layer opened before the popstate waits for it, stays open and is not closed", async () => {
    const { openLayer } = await fresh();
    const closed: string[] = [];
    const release = openLayer(() => closed.push("first"));
    await tick();
    release(); // Select consumed Shift
    await taskEnd();
    expect(goCalls, "the traversal is asked for in the release's own task").toEqual([-1]);
    openLayer(() => closed.push("second")); // the next Shift, before the popstate
    await taskEnd();
    expect(states[at], "not pushed yet: a push now would be undone").toBeNull();
    await tick(30);
    expect(closed).toEqual([]);
    expect([at, states[at], goCalls]).toEqual([1, { n62Layer: 0 }, [-1]]);
    history.go(-1); // the user's back: the new layer is the open one
    await tick(30);
    expect(closed).toEqual(["second"]);
  });

  it("is not taken over by the next layer opened in its task", async () => {
    const { openLayer } = await fresh();
    const release = openLayer(() => {});
    await tick();
    release();
    openLayer(() => {});
    await tick(30);
    expect(goCalls).toEqual([-1]);
    expect([at, states[at]]).toEqual([1, { n62Layer: 0 }]);
  });

  it("released over a hand-over layer that waits, leaves that layer its task", async () => {
    const { openLayer } = await fresh();
    const held = openLayer(() => {}, true);
    const top = openLayer(() => {});
    await tick();
    expect(at).toBe(2);
    held();
    top();
    await taskEnd();
    expect(goCalls).not.toContain(-2);
    openLayer(() => {}, true);
    await tick(60);
    expect([at, states[at]]).toEqual([1, { n62Layer: 0 }]);
  });
});
