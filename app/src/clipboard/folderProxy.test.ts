// SPDX-License-Identifier: GPL-3.0-or-later
// R701 (F380): Capacitor's registerPlugin gives a Proxy that is thenable: every property, `then` included, is a native
// call that rejects with UNIMPLEMENTED and never settles. A Promise resolved with it hangs. The mock behaves the same.
import { afterEach, describe, expect, it, vi } from "vitest";
import { folderName, pickFolder } from "./folder.ts";

const cap = vi.hoisted(() => ({ calls: [] as string[], unhandled: [] as unknown[] }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true },
  registerPlugin: () =>
    new Proxy(
      {},
      {
        get: (_t, name: string) => (): Promise<never> => {
          cap.calls.push(name);
          return Promise.reject({ code: "UNIMPLEMENTED", message: `"N62Files.${name}()" is not implemented on android` });
        },
      },
    ),
}));

const onUnhandled = (e: unknown): void => void cap.unhandled.push(e);
process.on("unhandledRejection", onUnhandled);
afterEach(() => {
  cap.calls.length = 0;
  cap.unhandled.length = 0;
});

const within = <T>(p: Promise<T>, ms: number): Promise<T | "pending"> => Promise.race([p, new Promise<"pending">((r) => setTimeout(() => r("pending"), ms))]);

describe("the plugin proxy is never handed to a Promise", () => {
  it("folderName settles within a second, to its value or unavailable", async () => {
    expect(await within(folderName(), 1000)).toBe("unavailable");
    await new Promise((r) => setTimeout(r, 20));
    expect(cap.calls).not.toContain("then");
    expect(cap.unhandled).toEqual([]);
  });
  it("pickFolder calls pickFolder on the plugin once", async () => {
    expect(await within(pickFolder(), 1000)).toBe("unavailable");
    expect(cap.calls.filter((c) => c === "pickFolder")).toHaveLength(1);
    expect(cap.calls).not.toContain("then");
  });
});
