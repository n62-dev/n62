// SPDX-License-Identifier: GPL-3.0-or-later
// G853 (night review 2026-12-08, vg-2): the Plot menu's Extremum and Intersection show y = 0 with confirmed digits
// only when it is proved. G606's float bound showed 0 with 12 digits for a y that is below the float noise but not 0.
// Every case here has a true y > 0 (derived: f at the exact x*, in each comment), so a 0 carries no confirmed digit.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import type { AnalysisRequest } from "./types.ts";
import { infoText } from "../i18n/enInfo.ts";

const CASES: AnalysisRequest[] = [
  // 2x² = 4 − 10⁻⁶⁰, y = 2 − x² = 5·10⁻⁶¹
  { kind: "intersection", f: "x^2-2+10^(-60)", g: "2-x^2", x0: "1", variable: "x" },
  // exp(10⁻⁸⁰) − 1 ≈ 10⁻⁸⁰ cancels to a float 0 at both precisions: at x* = 1/3, and at x² = 2 − (exp(10⁻⁸⁰) − 1)/2
  { kind: "extremum", f: "(x-1/3)^2+exp(10^(-80))-1", x0: "0", variable: "x" },
  { kind: "intersection", f: "x^2-2+exp(10^(-80))-1", g: "2-x^2", x0: "1", variable: "x" },
];

describe.skipIf(!giacAvailable())("Extremum and Intersection: no confirmed y = 0 without proof (G853)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });

  it.each(CASES)("$kind of $f: y is not a confirmed 0", (req) => {
    const r = host.analyze(req, defaultHomeSettings);
    expect(r.ok, infoText(r.info)).toBe(true);
    expect(r.y!.facts.reliableDigits, `y ${r.y!.display}`).toBe(0);
  });
});
