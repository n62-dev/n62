// SPDX-License-Identifier: GPL-3.0-or-later
// R514: a counter chunk that failed to load (a tab open across a redeploy: its hashed file is gone) is tried again by the
// next uses() (lazyOnce, R263), and a chunk that loaded is imported once.
import { describe, expect, it, vi } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { Session } from "./session.svelte.ts";
import type { Kv } from "./storage.ts";

const fails = vi.hoisted(() => ({ runs: 0, failFirst: true }));
vi.mock("./uses.svelte.ts", async (orig) => {
  fails.runs++;
  if (fails.failFirst && fails.runs === 1) throw new Error("Failed to fetch dynamically imported module");
  return await orig();
});

const kv: Kv = { get: () => Promise.resolve(undefined), set: () => Promise.resolve() };

describe("Session.uses() and a failed chunk load", () => {
  it("rejects once, then the next call loads and counts", async () => {
    const s = new Session(new FakeCalc(), kv);
    await expect(s.uses()).rejects.toThrow();
    const c = await s.uses();
    c.count("x");
    expect(c.get("x")).toBe(1);
    expect(fails.runs).toBe(2);
  });
  it("control: a load that succeeded is imported once, one counter per key", async () => {
    fails.failFirst = false;
    const before = fails.runs;
    const s = new Session(new FakeCalc(), kv);
    const [a, b] = await Promise.all([s.uses(), s.uses()]);
    expect(a).toBe(b);
    expect(await s.uses("bar-uses")).not.toBe(a);
    expect(fails.runs).toBe(before); // the module was already in from the first test: no new factory run
  });
});
