// SPDX-License-Identifier: GPL-3.0-or-later
// R1115: a step forward in the browser (its button, Alt + →, Safari's swipe from the right edge) is no back press. The
// entry's own depth says which way the step went; the history goes back to where the app is, and nothing opens or closes.
// The stub history moves when its traversal's task runs, as the platform does, and fires popstate only if it moved.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let states: unknown[];
let at: number;
let win: EventTarget;
beforeEach(() => {
  states = [null];
  at = 0;
  win = new EventTarget();
  vi.stubGlobal("window", win);
  const go = (n: number): void =>
    void setTimeout(() => {
      const to = Math.min(states.length - 1, Math.max(0, at + n));
      if (to === at) return;
      at = to;
      win.dispatchEvent(new Event("popstate"));
    });
  vi.stubGlobal("history", {
    get state(): unknown {
      return states[at];
    },
    pushState: (s: unknown) => (states.splice(at + 1), states.push(s), at++),
    replaceState: (s: unknown) => void (states[at] = s),
    go,
    back: () => go(-1),
    forward: () => go(1),
  });
});
afterEach(() => vi.unstubAllGlobals());

const rest = (): Promise<void> => new Promise((r) => setTimeout(r, 30));
const fresh = async (): Promise<typeof import("./backLayer.ts")> => (vi.resetModules(), import("./backLayer.ts"));
const freshFront = async (): Promise<typeof import("./backLayerFront.ts")> => (vi.resetModules(), import("./backLayerFront.ts"));
const back = async (): Promise<void> => (history.back(), rest());
const forward = async (): Promise<void> => (history.forward(), rest());

/** The real layers, opened in this order; `closed` is what back closed. */
async function opened(...names: string[]) {
  const m = await fresh();
  const closed: string[] = [];
  const release = names.map((n) => m.openLayer(() => closed.push(n)));
  await rest();
  return { m, closed, release };
}

describe("a step forward", () => {
  it("after a back through the top layer closes nothing, and one back then closes the layer under it", async () => {
    const { closed } = await opened("find", "shift");
    await back();
    expect(closed).toEqual(["shift"]);
    await forward();
    expect(closed).toEqual(["shift"]);
    expect([at, states[at]]).toEqual([1, { n62Layer: 0 }]);
    await back();
    expect(closed).toEqual(["shift", "find"]);
    expect(at).toBe(0);
  });

  it("with nothing open leaves the history at its start, so the next back leaves", async () => {
    const { closed } = await opened("find");
    await back();
    let changes = 0;
    win.addEventListener("n62layer", () => changes++);
    await forward();
    expect([at, states[at]]).toEqual([0, null]);
    expect(closed).toEqual(["find"]);
    expect(changes, "no press: the root back's window (A271) does not start again").toBe(0);
  });

  it("twice, one after the other or both at once, comes back to the app's entry", async () => {
    const { closed } = await opened("fold", "find", "shift");
    await back();
    await back();
    await forward();
    await forward();
    expect([at, closed]).toEqual([1, ["shift", "find"]]);
    history.forward();
    history.forward();
    await rest();
    expect([at, closed]).toEqual([1, ["shift", "find"]]);
    await back();
    expect([at, closed]).toEqual([0, ["shift", "find", "fold"]]);
  });

  it("while our own traversal is pending still comes back to the app's entry", async () => {
    const { closed, release } = await opened("find", "shift");
    await back();
    history.forward(); // the user's, queued first ...
    release[0]?.(); // ... and ours behind it (find is closed by Esc)
    await rest();
    expect([at, closed]).toEqual([0, ["shift"]]);
  });

  it("control: a layer opened after a back takes the place of the entry above", async () => {
    const { m, closed } = await opened("find", "shift");
    await back();
    m.openLayer(() => closed.push("mode"));
    await rest();
    expect([at, states.length]).toEqual([2, 3]);
    await forward();
    expect([at, closed]).toEqual([2, ["shift"]]);
    await back();
    expect(closed).toEqual(["shift", "mode"]);
  });

  it("control: back through three layers closes them one by one", async () => {
    const { closed } = await opened("fold", "find", "shift");
    await back();
    await back();
    await back();
    expect([at, closed]).toEqual([0, ["shift", "find", "fold"]]);
  });
});

describe("a step forward onto an entry the app has no layer for", () => {
  it("after a reload goes back to where the app is, from the start or from an entry on the way", async () => {
    states = [null, { n62Layer: 0 }, { n62Layer: 1 }]; // entries of the page before the reload
    const m = await fresh();
    m.adopt(); // the load, with nothing open
    await forward();
    expect(at).toBe(0);
    at = 1; // reloaded on an entry, one above it
    await forward();
    expect(at).toBe(0);
  });

  it("after a reload on an entry with two layers under it, one back closes the layer opened then", async () => {
    states = [null, { n62Layer: 0 }, { n62Layer: 1 }];
    at = 2;
    const front = await freshFront();
    const closed: string[] = [];
    front.openLayer(() => closed.push("find"));
    await front.loadBackLayer();
    await rest();
    await back();
    expect([at, closed]).toEqual([2, ["find"]]);
  });

  it("onto the front's guard entry before the code is in: the load takes the guard back", async () => {
    const front = await freshFront();
    const closed: string[] = [];
    front.openLayer(() => closed.push("sheet"));
    const step = (to: number): void => ((at = to), void win.dispatchEvent(new Event("popstate"))); // (at once: the import is not in yet)
    step(0); // back, then forward
    step(1);
    await front.loadBackLayer();
    await rest();
    expect([at, closed]).toEqual([0, ["sheet"]]);
  });

  it("onto the front's guard entry once the code is in goes back off it", async () => {
    states = [null, 1]; // a back before the load used the guard up: it lies above the app's entry
    const m = await fresh();
    m.adopt();
    await forward();
    expect([at, states[at]]).toEqual([0, null]);
  });
});
