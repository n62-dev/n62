// SPDX-License-Identifier: GPL-3.0-or-later
// R367f1: an app's Num line reads Ans through the shell (AppShell.session, set by main.ts), never through the Playwright
// test hook window.n62, so a build without the hook keeps Ans on a Num line. Fails before R367f1: the host read
// window.n62, which is not there (no window here), so `ans()` threw.
import { describe, expect, it } from "vitest";
import type { Chip } from "../input/chips.ts";
import type { Calc, CalcSettings } from "../calc/port.ts";
import { AppShell } from "./shell.svelte.ts";
import { host } from "./shellOpen.ts";
import type { LoadedApp, ViewId } from "./types.ts";

describe("R367f1: an app's host reads Ans from the shell", () => {
  it("ans() is the shell's session's, with no window.n62", () => {
    const chip: Chip = { value: "1/7", exact: true };
    expect(typeof (globalThis as { window?: unknown }).window).toBe("undefined");
    expect(host({ session: { lastChip: (v: string) => (v === "home" ? chip : undefined) } } as unknown as AppShell).ans?.()).toBe(chip);
    expect(host({} as unknown as AppShell).ans?.()).toBeUndefined();
  });
});

/** A shell whose apps are loaded already (no code to fetch), with Function's and Solve's views. */
function shellWithApps(): AppShell {
  const settings: CalcSettings = { digits: 12, angle: "rad", format: "std" };
  const kv = { get: async () => undefined, set: async () => undefined };
  const s = new AppShell({} as Calc, kv, { value: "", set() {}, clear() {} }, () => settings);
  const app = (views: readonly ViewId[]): LoadedApp => ({ instance: { views, entryLabel: () => undefined } }) as unknown as LoadedApp;
  s.loaded = { function: app(["symb", "plot", "num"]), solve: app(["symb", "num"]) };
  return s;
}

describe("R1072: an app reopens in the view it was left in", () => {
  it("Function left in Plot and Solve left in Num each come back there; a first open is the app's first view", async () => {
    const s = shellWithApps();
    await s.open("function");
    expect(s.view).toBe("symb");
    await s.setView("plot");
    await s.open("solve");
    expect(s.view).toBe("symb"); // a first open: Solve's first view, not Function's Plot
    await s.setView("num");
    await s.open("function");
    expect(s.view).toBe("plot");
    await s.open("solve");
    expect(s.view).toBe("num");
    s.close(); // by way of Home too
    await s.open("function");
    expect(s.view).toBe("plot");
  });

  it("a first open from an app in Num is the first view", async () => {
    const s = shellWithApps();
    await s.open("function", "num");
    await s.open("solve");
    expect(s.view).toBe("symb");
  });

  it("a view asked for wins over the one left", async () => {
    const s = shellWithApps();
    await s.open("function", "plot");
    await s.open("solve");
    await s.open("function", "num");
    expect(s.view).toBe("num");
  });

  it("at a relaunch (nothing shown yet) the stored view opens, where the app has it", async () => {
    const s = shellWithApps();
    s.view = "num"; // restorePlace
    await s.open("function");
    expect(s.view).toBe("num");
  });
});
