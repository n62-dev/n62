// SPDX-License-Identifier: GPL-3.0-or-later
// A266: theme/bars.ts, the page's side of Android's system bars.
import { describe, expect, it, vi } from "vitest";
import { isLightBg, setBars } from "./bars.ts";

describe("theme/bars.ts", () => {
  it("light icons on a dark colour, dark icons on a light one (the one with more contrast)", () => {
    expect(["#092726", "#000000", "#2d4056", "#10161e"].map(isLightBg)).toEqual([false, false, false, false]);
    expect(["#ffffd6", "#ffffff", "#fffff1", "#f5f5f5", "#529997"].map(isLightBg)).toEqual([true, true, true, true, true]);
  });
  // the built CSS shortens #000000 to #000 (Black & White Dark, A266f1 on the Tab One)
  it("a short #rgb counts as its #rrggbb", () => {
    expect(["#000", "#fff", "#ffc"].map(isLightBg)).toEqual([false, true, true]);
  });
  it("outside Capacitor setBars neither calls anything nor throws", async () => {
    await expect(setBars({ color: "#ffffd6", light: true })).resolves.toBeUndefined();
  });
});

describe("theme/bars.ts in the native shell", () => {
  // Capacitor's plugin object is a Proxy that answers every name with a method, `then` too (A266f1, the Tab One): a promise
  // that resolves to it calls that `then`, which never calls back, so it never settles.
  it("reaches the plugin's set although the plugin object answers `then`", async () => {
    const calls: unknown[] = [];
    const proxy = new Proxy({}, {
      get: (_, name) => (name === "set" ? (o: unknown) => Promise.resolve(void calls.push(o)) : () => new Promise<never>(() => {})),
    });
    vi.resetModules();
    vi.doMock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true }, registerPlugin: () => proxy }));
    try {
      const bars = await import("./bars.ts");
      const done = bars.setBars({ color: "#ffffd6", light: true }).then(() => "done");
      expect(await Promise.race([done, new Promise((res) => setTimeout(() => res("never settled"), 1000))])).toBe("done");
      expect(calls).toEqual([{ color: "#ffffd6", light: true }]);
      await bars.setBars({ color: "#000", light: false }); // the native side takes #rrggbb only
      expect(calls.at(-1)).toEqual({ color: "#000000", light: false });
    } finally {
      vi.doUnmock("@capacitor/core");
      vi.resetModules();
    }
  });
});
