// SPDX-License-Identifier: GPL-3.0-or-later
// R371f2: the values typed under Plot ☰ › Window are finite doubles (1e999 is refused with a notice and asked again), and a window
// asked of before Plot has drawn starts from the board's box, not a made-up square y.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppHost, MenuItem } from "../types.ts";
vi.mock("../../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./app.svelte.ts";
import { plotHook } from "./plotHook.ts";
import { parseDec } from "../decimal.ts";

const make = (): { app: FunctionApp; notices: string[] } => {
  const notices: string[] = [];
  const h = {
    settings: { digits: 12, angle: "rad", format: "std" },
    calc: { ready: async () => undefined },
    kv: { get: async () => undefined, set: async () => undefined },
    userNames: [],
    setEntry: () => undefined,
    copy: () => undefined,
    notice: (s: string) => void notices.push(s),
  };
  return { app: new FunctionApp(h as unknown as AppHost), notices };
};
/** Plot ☰ › Window › the row `id`. */
const ask = (app: FunctionApp, id: string): void => {
  const w = app.menu("plot").find((m: MenuItem) => m.id === "default");
  const row = (w?.submenu?.items ?? []).find((m) => m.id === id);
  row?.run?.();
};

afterEach(() => {
  plotHook.board = undefined;
});

describe("R371f2: Window values", () => {
  it("x range: a max of 1e999 is refused and asked again; no window is stored", () => {
    const { app, notices } = make();
    ask(app, "xrange");
    app.enter("plot", "0");
    app.enter("plot", "1e999");
    expect(notices).toHaveLength(1);
    expect(app.win).toBeNull();
    app.enter("plot", "5"); // asked again: a good max goes through
    expect(app.win?.xmax).toBe(5);
  });
  it("x range: a min of 1e999 is refused; a span past the doubles is refused", () => {
    const { app, notices } = make();
    ask(app, "xrange");
    app.enter("plot", "1e999");
    expect(notices).toHaveLength(1);
    app.enter("plot", "-1e308");
    app.enter("plot", "1e308");
    expect(notices).toHaveLength(2);
    expect(app.win).toBeNull();
  });
  it("y range: 1e999 is refused", () => {
    const { app, notices } = make();
    ask(app, "yrange");
    app.enter("plot", "0");
    app.enter("plot", "1e999");
    expect(notices).toHaveLength(1);
    expect(app.win).toBeNull();
  });
  it("Go to x: 1e999 is refused and the trace stays", () => {
    const { app, notices } = make();
    app.win = { xmin: -10, xmax: 10, ymin: -5, ymax: 5 };
    const x = app.trace.x;
    ask(app, "goto");
    app.enter("plot", "1e999");
    expect(notices).toHaveLength(1);
    expect(app.trace.x).toBe(x);
    expect(app.win).toEqual({ xmin: -10, xmax: 10, ymin: -5, ymax: 5 });
  });
  it("an exponent of ten thousand or more is no number (and does not hang)", async () => {
    expect(parseDec("1e10000")).toBeUndefined();
    expect(parseDec("1e-99999")).toBeUndefined();
    expect(parseDec("1e0000009")).toEqual({ m: 1n * 10n ** 9n, scale: 0 });
    expect(parseDec("1e9999")).toBeDefined();
    const { app, notices } = make();
    ask(app, "xrange");
    app.enter("plot", "1e9999999999");
    await vi.waitFor(() => expect(notices).toHaveLength(1)); // R1064: no plain number, so the line is read as a Num line (async)
  });
  it("after a relaunch (win null) x range keeps y as the board has it, not a square [-10, 10]", () => {
    const { app } = make();
    plotHook.board = { getBoundingBox: () => [-15.9, 10.9, 15.9, -10.9], setBoundingBox: () => undefined };
    expect(app.win).toBeNull();
    ask(app, "xrange");
    app.enter("plot", "0");
    app.enter("plot", "1");
    expect(app.win).toMatchObject({ xmin: 0, xmax: 1, ymin: -10.9, ymax: 10.9 });
  });
  it("R371f1: Fit y over values near ±1.1e308 gives the too-big notice and leaves the window", async () => {
    const notices: string[] = [];
    const big = (v: number) => ({ ok: true, display: String(v), value: { re: { neg: v < 0, digits: "11", exp: 308 }, im: { neg: false, digits: "", exp: 0 } } });
    const h = {
      settings: { digits: 12, angle: "rad", format: "std" },
      calc: { ready: async () => undefined, table: async (r: { xs: string[] }) => r.xs.map((_, k) => [big(k % 2 ? 1.1e308 : -1.1e308)]) },
      kv: { get: async () => undefined, set: async () => undefined },
      userNames: [],
      setEntry: () => undefined,
      copy: () => undefined,
      notice: (s: string) => void notices.push(s),
    };
    const app = new FunctionApp(h as unknown as AppHost);
    app.define(0, "\\sinh(x)");
    const w = { xmin: -710, xmax: 710, ymin: -5, ymax: 5 };
    app.win = { ...w };
    await app.fitY();
    expect(notices).toEqual(["That number is too large for the plot"]);
    expect(app.win).toEqual(w);
  });
});
