// SPDX-License-Identifier: GPL-3.0-or-later
// G924 (F647): Home refuses an all-caps spelling it cannot read in our words, naming the lower-case command (decisions
// "Owner answers 2026-12-26"). The pairs are the census of the Find index's function names (the G924 report); the
// kept values are derived (det [[1,2],[3,4]] = 1·4 − 2·3 = −2; mpmath sin 1 = 0.841470984808).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { defaultCasSettings } from "./types.ts";

const CENSUS: readonly (readonly [upper: string, lower: string])[] = [
  ["SINH", "sinh"], ["TANH", "tanh"], ["PERM", "perm"], ["DET", "det"], ["CROSS", "cross"], ["DOT", "dot"],
  ["RREF", "rref"], ["TRN", "trn"], ["RE", "re"], ["IM", "im"], ["CONJ", "conj"], ["LINE", "line"],
  ["DELTALIST", "deltalist"], ["INVERSE", "inverse"], ["TAYLOR", "taylor"], ["CONCAT", "concat"],
  ["ROWNORM", "rowNorm"], ["COLNORM", "colNorm"], ["MAKELIST", "makelist"], ["MAKEMAT", "makemat"], ["NOT", "not"],
  ["PRINT", "print"], ["QUOTE", "quote"], ["SIZE", "size"], ["TRACE", "trace"], ["RANK", "rank"], ["RECT", "rect"],
];

describe.skipIf(!giacAvailable())("G924: Home refuses an all-caps spelling in our words", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;
  const M = "[[1,2],[3,4]]";

  it("says to use det(…) for DET(…), with no Giac text", () => {
    expect(home(`DET(${M})`)).toMatchObject({ ok: false, error: "upperSpelling", display: "Use det(…)" });
  });
  it("leaves CAS and the lower-case command as they are", () => {
    expect(cas(`DET(${M})`)).toMatchObject({ ok: true, text: "-2" });
    expect(cas(`det(${M})`)).toMatchObject({ ok: true, text: "-2" });
    expect(home(`det(${M})`)).toMatchObject({ ok: true, display: "-2" });
  });
  it.each(CENSUS)("%s(1) is refused, naming %s", (upper, lower) => {
    expect(home(`${upper}(1)`)).toMatchObject({ ok: false, error: "upperSpelling", display: `Use ${lower}(…)` });
    expect(home(`${lower}(1)`).error).not.toBe("syntax");
  });
  it("refuses the call anywhere in the line, and a definition stores nothing", () => {
    expect(home(`1+2*DET(${M})`)).toMatchObject({ ok: false, display: "Use det(…)" });
    expect(home("g924f(x):=SINH(x)")).toMatchObject({ ok: false, display: "Use sinh(…)" });
    expect(home("g924f(1)")).toMatchObject({ ok: true, display: "g924f(1)" });
  });
  it("leaves a string, an empty call, the mapped spellings and the user's names alone", () => {
    expect(home('"DET(1)"')).toMatchObject({ ok: true });
    expect(home("DET()")).toMatchObject({ ok: false, error: "unknownFunction" });
    expect(home("SIN(1)")).toMatchObject({ ok: true, display: "0.841470984808" });
    expect(home("ABS(-2)")).toMatchObject({ ok: true, display: "2" });
    expect(home("D:=3")).toMatchObject({ ok: true, display: "3" });
    expect(home("D*E")).toMatchObject({ ok: true, display: "3*E" });
    expect(home("DETA(x):=x+1")).toMatchObject({ ok: true });
    expect(home("DETA(1)")).toMatchObject({ ok: true, display: "2" });
  });
});
