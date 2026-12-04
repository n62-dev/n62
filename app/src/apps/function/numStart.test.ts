// SPDX-License-Identifier: GPL-3.0-or-later
// R367: Function Num's Start and Step take an expression through Home's path, every digit kept, so a table from π/4 by
// π/12 can be set (before R367: "Not a number"). Expected x values are derived: π/4 + kπ/12 = (3 + k)π/12.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EngineHost } from "../../engine/host.ts";
import { defaultHomeSettings } from "../../engine/homeEval.ts";
import { giacAvailable, nodeHost } from "../../engine/nodeGiac.ts";
import type { AppHost } from "../types.ts";
// the app imports the page brightness, which reads the document
vi.mock("../../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./app.svelte.ts";
import { showDecimal } from "../decimal.ts";

/** (3 + k)π/12 to 30 digits: mpmath-free, from π's digits (derived). */
const PI = "3.14159265358979323846264338327950288419716939937510";
const at = (k: number): string => {
  const p = BigInt(PI.replace(".", "")) * BigInt(3 + k); // π·(3+k) × 10^50
  const q = p / 12n;
  const s = q.toString().padStart(51, "0");
  return `${s.slice(0, s.length - 50)}.${s.slice(s.length - 50)}`;
};

describe.skipIf(!giacAvailable())("R367: Function Num's Start and Step through Home's path", () => {
  let host: EngineHost;
  const settings = { ...defaultHomeSettings, digits: 12 };
  beforeAll(async () => {
    host = await nodeHost();
  });
  const make = (): { app: FunctionApp; notices: string[] } => {
    const notices: string[] = [];
    const h = {
      settings,
      calc: { ready: async () => undefined, home: async (g: string, s: typeof settings) => host.home(g, s).result, table: async () => [] },
      kv: { get: async () => undefined, set: async () => undefined },
      userNames: [],
      setEntry: () => undefined,
      copy: () => undefined,
      notice: (s: string) => void notices.push(s),
    };
    return { app: new FunctionApp(h as unknown as AppHost), notices };
  };
  it("Start π/4 and Step π/12 set the table: x at π/4 + kπ/12", async () => {
    const { app, notices } = make();
    app.num.edit = "start";
    app.enter("num", "\\frac{\\pi}{4}");
    await vi.waitFor(() => expect(app.num.start).not.toBe("0"));
    app.num.edit = "step";
    app.enter("num", "\\frac{\\pi}{12}");
    await vi.waitFor(() => expect(app.num.step).not.toBe("0.1"));
    expect(notices).toEqual([]);
    for (const k of [0, 1, 2, 9]) {
      expect(app.numX(k).slice(0, 32), `k=${k}`).toBe(at(k).slice(0, 32));
      expect(showDecimal(app.numX(k), 12)).toBe(showDecimal(at(k), 12));
    }
    expect(showDecimal(app.numX(3), 12)).toBe("1.57079632679"); // π/2
  });
  it("controls: a typed decimal as today; a non-real value keeps \"Not a number\"", async () => {
    const { app, notices } = make();
    app.num.edit = "start";
    app.enter("num", "0.3");
    expect(app.num.start).toBe("0.3");
    app.num.edit = "step";
    app.enter("num", "\\sqrt{-1}");
    await vi.waitFor(() => expect(notices).toHaveLength(1));
    expect(notices).toEqual(["Not a number"]);
    expect(app.num.step).toBe("0.1");
  });
});
