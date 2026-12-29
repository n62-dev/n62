// SPDX-License-Identifier: GPL-3.0-or-later
// R1113: route.ts holds the start's keys (`plain`: a digit, text on the line, Enter, Esc), routeMore.ts the rest, a lazy chunk.
// A start's key acts at once with that chunk not in; any other waits for it with the keys behind it, in order, none lost (R8); and
// the start's short path does what the full rules of routeMore.ts do. The real route.press over a stub context, a fresh route per test.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Key, Layer } from "./keyboard.ts";
import type { RouteCtx } from "./route.ts";

type Route = typeof import("./route.ts");
let route: Route;
let keyboard: (typeof import("./keyboard.ts"))["keyboard"];
let sheetChunk: (typeof import("../views/sheetView.svelte.ts"))["sheetChunk"];
beforeEach(async () => {
  vi.resetModules(); // routeMore.ts is not in
  route = await import("./route.ts");
  ({ keyboard } = await import("./keyboard.ts"));
  ({ sheetChunk } = await import("../views/sheetView.svelte.ts"));
  sheetChunk.C = {} as never; // the sheet's view is in (a key that opens a sheet would wait for it)
});
afterEach(() => vi.doUnmock("./routeMore.ts"));

function ctx(opts: { text?: boolean; rows?: number; lock?: boolean } = {}) {
  const log: string[] = [];
  const items = Array.from({ length: opts.rows ?? 1 }, (_, i) => ({ id: i + 1, status: "done", latex: String(i + 1) }));
  const entry = {
    empty: !opts.text,
    fieldPending: false,
    value: "",
    endSelect: () => void log.push("endSelect"),
    select: () => (log.push("select"), true),
    insertAns: () => (log.push("ans"), (entry.empty = false)),
    run: (a: { latex?: string; text?: string; name?: string; word?: number }) => (log.push(`run ${a.latex ?? a.text ?? a.name}${a.word === undefined ? "" : ` word ${a.word}`}`), (entry.empty = false)),
    clear: () => void log.push("clear"),
  };
  const session = {
    shift: false, alpha: false, shiftLock: false, alphaLock: opts.lock ?? false, wordRun: 1, view: "home", job: null, items,
    settings: { entry: "textbook", barSlot: "units" },
    taps: { tap() {} },
    clearModifiers() {},
    cancel: async () => false,
    hasResult: () => items.length > 0,
    toggleView: () => void log.push("switch"),
    undoRemoved: () => (log.push("undoRemoved"), true),
    formKey: async (k: string) => (log.push(k), true),
    formRow: () => items[0],
  };
  const shell = {
    app: null as string | null, sheet: null, sheetPending: null, loading: null as string | null, prompt: null, opening: Promise.resolve(), showsEntry: true,
    cancel: async () => false,
    toggleApps: () => void log.push("apps"),
    toggleMenu: () => (log.push("menu"), true),
    setView: async (v: string) => void log.push(v),
    closeSheet() {},
    open: async () => {},
  };
  const say = (name: string) => (): void => void log.push(name);
  const c = {
    session, shell, entry, picked: null as number | null, part: "row", sheetLoad: null as Promise<void> | null, waiting: [] as unknown[], casKeys: false,
    enter: say("enter"), insertResult: say("insertResult"), recallRow: say("recall"), goTo: say("goTo"), clearKey: say("clearKey"),
    openSettings: say("settings"), openKey: say("openKey"), openMode: say("mode"), openShiftPalette: say("palette"), openFind: say("find"),
    openNames: say("names"), openHelp: say("help"), openMatrix: say("matrix"), openStore: say("store"), withClip: say("clip"), loadClip() {},
    dead: say("dead"), unfold: () => false,
  };
  const key = (id: string): Key => {
    const k = keyboard.byId.get(id);
    if (!k) throw new Error(`no key ${id}`);
    return k;
  };
  const press = (id: string, layer?: Layer): void => route.press(c as unknown as RouteCtx, key(id), layer);
  const acts = (): string[] => log.filter((x) => x !== "endSelect");
  return { c, log, acts, press, key };
}
/** Every load and every key behind it is done. */
const settle = (c: { sheetLoad: unknown; waiting: unknown[] }): Promise<void> => vi.waitFor(() => { if (c.sheetLoad !== null || c.waiting.length > 0) throw new Error("still waiting"); }, 5000);

describe("before routeMore.ts is in", () => {
  test("a digit, the point, a key on a line with text and Enter act in the press itself", () => {
    const a = ctx();
    for (const id of ["d7", "dot", "d2", "add", "d3", "sin", "bksp", "enter"]) a.press(id);
    expect(a.acts()).toEqual(["run 7", "run .", "run 2", "run +", "run 3", expect.stringContaining("sin"), "run deleteBackward", "enter"]);
    expect(a.c.sheetLoad).toBeNull();
  });
  test("Esc clears the line without that chunk", async () => {
    const a = ctx({ text: true });
    a.press("esc");
    expect(a.c.sheetLoad).toBeNull();
    await vi.waitFor(() => expect(a.acts()).toEqual(["clear"]));
  });
  test("+ on an empty line waits for it, and 7 and Enter wait behind it: Ans + 7, Enter, in that order", async () => {
    const a = ctx();
    a.press("add");
    a.press("d7");
    a.press("enter");
    expect(a.acts()).toEqual([]);
    await settle(a.c);
    expect(a.acts()).toEqual(["ans", "run +", "run 7", "enter"]);
  });
  test("▲ picks the last row, and Enter behind it takes that row", async () => {
    const a = ctx({ rows: 2 });
    a.press("up");
    a.press("enter");
    await settle(a.c);
    expect(a.acts()).toEqual(["insertResult"]);
    expect(a.c.picked).toBeNull();
  });
  test("a key whose own load starts then (Vars: Find's code) holds the keys behind it until that load ends", async () => {
    const a = ctx();
    let end = (): void => {};
    a.c.openNames = () => {
      a.log.push("names");
      a.c.sheetLoad = new Promise<void>((done) => (end = done)).then(() => void (a.c.sheetLoad = null));
    };
    a.press("vars");
    a.press("d7");
    await vi.waitFor(() => expect(a.acts()).toEqual(["names"]));
    await new Promise((r) => setTimeout(r, 20));
    expect(a.acts()).toEqual(["names"]);
    end();
    await settle(a.c);
    expect(a.acts()).toEqual(["names", "run 7"]);
  });
  test("a key that opens a sheet, queued behind such a press, holds the keys behind it until the sheet's view is in: x², Shift + Vars, 1 picks from Chars", async () => {
    let end = (): void => {};
    const chunk = { C: null as unknown, pad: null, keys: null, palette: null };
    const loadSheetView = vi.fn(() => new Promise<void>((done) => (end = () => ((chunk.C = {}), done()))));
    vi.doMock("../views/sheetView.svelte.ts", () => ({ sheetChunk: chunk, loadSheetView }));
    vi.resetModules();
    route = await import("./route.ts"); // (over a sheet's view still to come)
    const a = ctx();
    a.press("sq");
    a.press("vars", "shift"); // Chars
    a.press("d1");
    await vi.waitFor(() => expect(loadSheetView).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(a.acts()).not.toContain("palette");
    expect(a.acts()).not.toContain("run 1"); // it went on the line, before the sheet
    end();
    await settle(a.c);
    expect(a.acts().slice(-2)).toEqual(["palette", "run 1"]);
    vi.doUnmock("../views/sheetView.svelte.ts");
  });
  test("a queued key whose sheet's view does not load runs once without it, and the keys behind it too", async () => {
    const loadSheetView = vi.fn(() => Promise.reject(new Error("gone")));
    vi.doMock("../views/sheetView.svelte.ts", () => ({ sheetChunk: { C: null, pad: null, keys: null, palette: null }, loadSheetView }));
    vi.resetModules();
    route = await import("./route.ts");
    const a = ctx();
    a.press("sq");
    a.press("vars", "shift");
    a.press("d1");
    await settle(a.c);
    expect(a.acts().slice(-2)).toEqual(["palette", "run 1"]);
    expect(loadSheetView).toHaveBeenCalledTimes(1);
    vi.doUnmock("../views/sheetView.svelte.ts");
  });
  test("a place key during an app's load still runs before that load ends (AT_ONCE)", async () => {
    const a = ctx();
    a.c.shell.loading = "solve";
    a.c.shell.opening = new Promise(() => {}) as Promise<void>; // the app's code never comes
    a.press("help"); // its tap is Settings
    await vi.waitFor(() => expect(a.acts()).toEqual(["settings"]));
  });
  test("a chunk that does not load is one dead press; the keys behind it run, and the next press asks again", async () => {
    vi.doMock("./routeMore.ts", () => { throw new Error("gone"); });
    const a = ctx();
    a.press("add");
    a.press("d7");
    await settle(a.c);
    expect(a.acts()).toEqual(["dead", "run 7"]);
    vi.doUnmock("./routeMore.ts");
    a.c.entry.empty = true;
    a.press("add");
    await settle(a.c);
    expect(a.acts()).toEqual(["dead", "run 7", "ans", "run +"]);
  });
  test("a press that will wait keeps its feedback at finger-down; once the chunk is in, the dead press's rule is asked", async () => {
    const a = ctx({ rows: 0 });
    const store = { ...a.key("emark"), actions: { primary: a.key("emark").actions.shift! } } as Key; // Store ▶, nothing to store
    expect(route.quietDown(a.c as unknown as RouteCtx, store, false)).toBe(false);
    await route.loadMore();
    expect(route.quietDown(a.c as unknown as RouteCtx, store, false)).toBe(true);
  });
});

test("the start's short path does what routeMore.ts's full rules do, for every key and layer", async () => {
  const more = await import("./routeMore.ts");
  let short = 0;
  for (const key of keyboard.keys)
    for (const mods of [{ shift: false, alpha: false }, { shift: true, alpha: false }, { shift: false, alpha: true }])
      for (const opts of [{ text: true }, { text: false }, { text: true, lock: true }, { text: false, lock: true, rows: 0 }]) {
        if (["shift", "alpha"].includes(key.id)) continue;
        const [a, b] = [ctx(opts), ctx(opts)];
        const full = vi.fn(more.run);
        route.setMore({ run: full, deadPress: more.deadPress });
        route.run(a.c as unknown as RouteCtx, key, mods);
        if (full.mock.calls.length > 0) continue; // not the start's
        more.run(b.c as unknown as RouteCtx, key, mods);
        await Promise.resolve();
        await new Promise((r) => setTimeout(r, 0)); // Esc's awaits
        expect([key.id, mods, opts, a.log, a.c.picked, a.c.session.wordRun]).toEqual([key.id, mods, opts, b.log, b.c.picked, b.c.session.wordRun]);
        short++;
      }
  expect(short).toBeGreaterThan(150); // the sweep did meet the short path
});
