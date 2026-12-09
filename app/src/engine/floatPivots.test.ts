// SPDX-License-Identifier: GPL-3.0-or-later
// G845 (F530): floatPivotsHold against the real Giac build, on the rank inputs of tests/golden/home.yaml's g845 rows
// (derived there) and G806's and G622's controls. The exact bodies are Home's (toExactLiterals), at P = 40 and 60.
import { beforeAll, describe, expect, it } from "vitest";
import { toExactLiterals } from "./homeEval.ts";
import { floatPivotsHold } from "./floatPivots.ts";
import { engineGiac, giacAvailable, loadNodeGiac, type EngineGiac } from "./nodeGiac.ts";

describe.skipIf(!giacAvailable())("floatPivotsHold (G845; real Giac)", () => {
  let giac: EngineGiac;
  beforeAll(async () => {
    giac = engineGiac(await loadNodeGiac());
  });
  const holds = (input: string, lo = 40): boolean => floatPivotsHold(giac, toExactLiterals(input), lo, lo + 20, 12);

  it("a last pivot the rounding made after a cancellation does not hold (g845-rank-*, rank 2 derived; = 3 shown before)", () => {
    expect(holds("rank(approx([[0.001,0,6],[6.02E22,6,1.05],[0.001+6.02E22,0+6,6+1.05]]/10))")).toBe(false);
    expect(holds("rank(approx([[3628800,1,2E22],[1,10,3.7],[3628800+1,1+10,2E22+3.7]])*approx(10^(-5)*[[10,e,0.3],[0.2,0.3,6.02E8],[5040,3,3]]))")).toBe(false);
    // G845 fix round 1: a non-square neighbour (3×4, row 3 = row 1 + row 2, rank 2 derived; g845-rank-sum-rows-3x4):
    // Giac's lu takes it, and its last pivot is the rounding's as in the square one
    expect(holds("rank(approx([[0.001,0,6,1],[6.02E22,6,1.05,1],[0.001+6.02E22,0+6,6+1.05,2]]/10))")).toBe(false);
    // where the check has no answer (no lu: a vector), an argument holding a float does not hold
    expect(holds("rank(approx([1,2]))")).toBe(false);
    // inside a sum too: every rank call is read
    expect(holds("1+rank(approx([[0.001,0,6],[6.02E22,6,1.05],[0.001+6.02E22,0+6,6+1.05]]/10))")).toBe(false);
  });

  it("pivots of the matrix hold, near the rounding too", () => {
    for (const input of [
      "rank(approx([[1,2],[3,4]]))", // g806-keep-rank-approx-1234
      "rank(approx([[1,1],[1,1]]))", // g806-keep-rank-approx-1111
      "rank(approx([[1,2,3],[4,5,6],[7,8,9]]))", // g622-rank-approx-123
      "rank(approx(hilbert(10)))", // g845-keep-rank-approx-hilbert10
      "rank(approx([[1,2],[2,4],[3,7]]))", // non-square, rank 2: its pivots hold
      "rank(approx([[1,2,3],[2,4,7]]))", // wide, rank 2
      "rank([[1,2],[2,4]])", // exact: the same product at both precisions
      "rank([[x,1],[1,x]])", // a free name and no float: no truth value, decides nothing here
      "rank([1,2])", // no lu and no float: decides nothing here
      "floor(sin(10^20))", // no rank call
    ]) expect(holds(input), input).toBe(true);
    // g622-rank-approx-near-singular-1e-39: rank is 1 at 40 digits (patch 0068's window) and 2 at 60 and 80, so Home's
    // decision is the 60 and 80 texts' (decideTwice), where the pivot 1E-39 holds
    expect(holds("rank(approx([[1,1],[1,1+10^-39]]))", 60)).toBe(true);
  });

  it("leaves none of its names stored", () => {
    holds("rank(approx([[0.001,0,6],[6.02E22,6,1.05],[0.001+6.02E22,0+6,6+1.05]]/10))");
    holds("rank([1,2])");
    expect(giac.eval("pasrka")).toBe("pasrka");
    expect(giac.eval("pasrkb")).toBe("pasrkb");
  });
});
