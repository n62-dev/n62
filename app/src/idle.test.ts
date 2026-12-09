// SPDX-License-Identifier: GPL-3.0-or-later
// R990: the start's preloads (idleAfterEngine) run once the engine's start has settled, ready or failed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdForEngine, idleAfterEngine } from "./idle.ts";

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("idleAfterEngine", () => {
  afterEach(() => holdForEngine(Promise.resolve()));

  it("waits for the engine's ready, then runs when idle", async () => {
    let ready!: () => void;
    holdForEngine(new Promise<void>((r) => (ready = r)));
    const f = vi.fn();
    idleAfterEngine(f, 100, 0);
    await new Promise((r) => setTimeout(r, 50));
    expect(f).not.toHaveBeenCalled();
    ready();
    await vi.waitFor(() => expect(f).toHaveBeenCalledOnce());
  });

  it("a failed engine never holds them back", async () => {
    let fail!: (e: Error) => void;
    holdForEngine(new Promise<void>((_, r) => (fail = r)));
    const f = vi.fn();
    idleAfterEngine(f, 100, 0);
    await settle();
    expect(f).not.toHaveBeenCalled();
    fail(new Error("load"));
    await vi.waitFor(() => expect(f).toHaveBeenCalledOnce());
  });
});
