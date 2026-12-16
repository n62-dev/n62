// SPDX-License-Identifier: GPL-3.0-or-later
// R369f1: a readout line the analysis marked warn (outcome `warn`, cell facts with none: a slope whose central difference
// disagrees, an area from Gauss quadrature alone) gives Home's line a chip with warn, as the line and the row show ⚠.
// Slope of x²−2 at 1 is 2 (derived). Fails before R369f1: the chip came from the cell's facts alone, with no warn.
import { describe, expect, it, vi } from "vitest";
import { decimalFromString, ZERO_VALUE } from "../../engine/format.ts";
import type { Chip } from "../../input/chips.ts";
import type { AppHost } from "../types.ts";
import type { Cell, AnalysisOutcome } from "./engineApi.ts";
vi.mock("../../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./app.svelte.ts";

const cell = (): Cell => ({ ok: true, display: "2", value: { re: decimalFromString("2") ?? ZERO_VALUE, im: ZERO_VALUE }, full: "2", facts: { exact: false, reliableDigits: 12 } });

const make = (warn: boolean): { app: FunctionApp; chips: Chip[]; rows: unknown[] } => {
  const chips: Chip[] = [];
  const rows: unknown[] = [];
  const out: AnalysisOutcome = { ok: true, value: cell(), x: cell(), y: cell(), warn } as AnalysisOutcome;
  const h = {
    calc: { ready: async () => undefined, engine: {}, analyze: async () => out },
    kv: { get: async () => undefined, set: async () => undefined },
    settings: { digits: 12, angle: "rad", format: "std", decimalMark: "point", groupSep: "thin" },
    userNames: [],
    setEntry: () => undefined,
    copy: () => undefined,
    toHome: (_s: string, c: Chip) => void chips.push(c),
    appRow: (r: unknown) => void rows.push(r),
    notice: () => undefined,
  } as unknown as AppHost;
  const app = new FunctionApp(h);
  app.define(0, "x^2-2");
  return { app, chips, rows };
};

describe("R369f1: To Home's chip carries the readout line's warn", () => {
  it("a warned slope line: the chip has warn, and so has the row's mark", async () => {
    const { app, chips, rows } = make(true);
    await app.analyze("slope");
    const line = app.copyLine();
    expect(line?.warn).toBe(true);
    await app.toHome(line);
    expect(chips[0]?.warn).toBe("unchecked");
    expect((rows[0] as { answer: { mark: string; chip: Chip } }).answer.mark).toBe("⚠");
    expect((rows[0] as { answer: { chip: Chip } }).answer.chip.warn).toBe("unchecked");
  });
  it("an unwarned line: no warn on the chip", async () => {
    const { app, chips } = make(false);
    await app.analyze("slope");
    await app.toHome(app.copyLine());
    expect(chips[0]?.warn).toBeUndefined();
  });
});
