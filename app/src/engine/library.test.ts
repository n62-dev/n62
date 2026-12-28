// SPDX-License-Identifier: GPL-3.0-or-later
// The library file (G33) against the real engine; the sample files are the S4 probe's (tools/probes/library/).
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { giacAvailable, loadNodeGiac, nodeHost } from "./nodeGiac.ts";
import { applyDefChanges, userNamesOf, type DefEntry } from "./defs.ts";
import { validDefs } from "./defsCheck.ts";
import { defaultCasSettings } from "./types.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { readTests, renameOurCalls, writeTests, writeUserNames } from "./ourNames.ts";
import type { GiacParse } from "./bridge.ts";
import { asGiac, bodyAsGiac, exportLibrary, importLibrary, importText, LibError, parseLibrary, type ImportResult } from "./library.ts";
import { dropAngleFactor } from "./angles.ts";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { LIBRARY_FORMAT, libraryFormatOf, upToDate } from "../state/libraryFormat.ts";
import { DATA_VERSION, STEP_KEYS } from "../state/storage.ts";
import { GREEK, LETTER_NAMES } from "../input/parseTables.ts";

/** G100: Giac's tree of a text, for parseLibrary; set when an engine is found. */
let parse: (text: string) => GiacParse;
beforeAll(async () => {
  if (giacAvailable()) parse = (await loadNodeGiac()).bridge.parse;
});

const file = (n: string): Uint8Array => readFileSync(new URL(`../../../tools/probes/library/${n}`, import.meta.url));

describe.skipIf(!giacAvailable())("parseLibrary (Giac's tree, no evaluation)", () => {
  it("reads the sample: four definitions, descriptions, tests with their lines (derived)", () => {
    const lib = parseLibrary(file("beams.txt"), parse, LIBRARY_FORMAT);
    expect(lib.defs.map((d) => `${d.kind} ${d.name}`)).toEqual(["fn beam_M", "fn beam_w", "fn sumpow", "var g0"]);
    expect(lib.defs[0]!.desc).toBe("Maximum bending moment of a simply supported beam under a uniform load q over span L: q·L²/8");
    expect(lib.defs[0]!.tests.map((t) => t.line)).toEqual([7, 8]);
    expect(lib.defs[2]!.text).toContain("return s;");
  });
  const refused: [string, RegExp][] = [
    ["bad-assume.txt", /only definitions/],
    ["bad-semicolon.txt", /second statement/],
    ["bad-digits.txt", /changes the engine's state \(Digits\)/],
    ["bad-purge.txt", /changes the engine's state \(purge\)/],
    ["bad-read.txt", /changes the engine's state \(read\)/],
    ["bad-global.txt", /assigns a, which is not local/],
    ["bad-ours.txt", /n62's own names/],
    ["bad-nodesc.txt", /needs its one-line description/],
    ["bad-header.txt", /first line must be/],
    ["bad-newer.txt", /newer n62/],
    ["bad-encoding.txt", /not UTF-8/],
  ];
  it("G105: a quote written \\\" inside a string ends nothing (text-9: Giac reads it as one string)", () => {
    // phase-1 (76f0e04) toggled at every quote and read `;1"` as a second statement
    const lib = parseLibrary('// n62 library 1\n// d\nk:="a\\";1"\n', parse, LIBRARY_FORMAT);
    expect(lib.defs.map((d) => d.text)).toEqual(['k:="a\\";1"']);
  });
  for (const [name, why] of refused) {
    it(`refuses ${name} as a whole (derived)`, () => {
      expect(() => parseLibrary(file(name), parse, LIBRARY_FORMAT)).toThrow(why);
      expect(() => parseLibrary(file(name), parse, LIBRARY_FORMAT)).toThrow(LibError);
    });
  }
  it("refuses G50's complex helper as n62's own name (derived: the audit's pastanh(z):=0 case; pastanh went with G75, pasasin, pasacos and pasacosh with G60)", () => {
    for (const name of ["pasatan"]) {
      expect(() => parseLibrary(`// n62 library 1\n// d\n${name}(z):=0\n`, parse, LIBRARY_FORMAT), name).toThrow(/pas\w+ starts with pas, which n62 keeps for its own names/);
    }
  });
  it("refuses paspoly1, G106f1's helper, as n62's own name", () => {
    expect(() => parseLibrary("// n62 library 1\n// d\npaspoly1(v):=5\n", parse, LIBRARY_FORMAT)).toThrow(/paspoly1 starts with pas, which n62 keeps for its own names/);
    expect(() => parseLibrary("// n62 library 1\n// d\npaspoly1:=5\n", parse, LIBRARY_FORMAT)).toThrow(/paspoly1 starts with pas, which n62 keeps for its own names/);
  });
  it("G139: refuses pasesb, eseries's helper, as n62's own name (a library pasesb loaded over ours gave eseries(6,4.6) = 0)", () => {
    expect(() => parseLibrary("// n62 library 1\n// d\npasesb(n,x):=[0,0,1,0,-1]\n", parse, LIBRARY_FORMAT)).toThrow(/pasesb starts with pas, which n62 keeps for its own names/);
    expect(() => parseLibrary("// n62 library 1\n// d\npasesb:=5\n", parse, LIBRARY_FORMAT)).toThrow(/pasesb starts with pas, which n62 keeps for its own names/);
  });
  it("refuses pasdeg, the degree factor (R64), as a name and in a body", () => {
    expect(() => parseLibrary("// n62 library 1\n// d\npasdeg:=5\n", parse, LIBRARY_FORMAT)).toThrow(/pasdeg starts with pas, which n62 keeps for its own names/);
    expect(() => parseLibrary("// n62 library 1\n// d\nf(x):={local pasdeg; pasdeg:=2; return sin(x);}\n", parse, LIBRARY_FORMAT)).toThrow(/pasdeg starts with pas, which n62 keeps for its own names/);
    // G341: pasdegree starts with pas too; Pasdeg is the user's
    expect(() => parseLibrary("// n62 library 1\n// d\nf(x):=x*pasdegree\n", parse, LIBRARY_FORMAT)).toThrow(/pasdegree starts with pas/);
    expect(() => parseLibrary("// n62 library 1\n// d\nf(x):=x*Pasdeg\n", parse, LIBRARY_FORMAT)).not.toThrow();
  });
  it("G341 (F210): refuses a definition named pasx, pass or pasnew, with the parser's reason; pcasans too", () => {
    const lib = (d: string): string => `// n62 library 1\n// d\n${d}\n`;
    for (const n of ["pasx", "pass", "pasnew", "pascal", "pasr_7"]) {
      const why = new RegExp(`line 3: ${n} starts with pas, which n62 keeps for its own names`);
      expect(() => parseLibrary(lib(`${n}:=5`), parse, LIBRARY_FORMAT), n).toThrow(why);
      expect(() => parseLibrary(lib(`${n}(x):=x+1`), parse, LIBRARY_FORMAT), n).toThrow(why);
      expect(() => parseLibrary(lib(`${n}:=x->x+1`), parse, LIBRARY_FORMAT), n).toThrow(why);
    }
    expect(() => parseLibrary(lib("pcasans:=5"), parse, LIBRARY_FORMAT)).toThrow(/line 3: pcasans is one of n62's own names/);
    // the user's: another case, another place
    expect(parseLibrary(lib("Pass:=5"), parse, LIBRARY_FORMAT).defs[0]!.name).toBe("Pass");
    expect(parseLibrary(lib("spas(x):=x+1"), parse, LIBRARY_FORMAT).defs[0]!.name).toBe("spas");
  });
  it("G341 (F210): refuses a body or a test line that names pasx, pass or pasnew (a free pasx read Solve's root)", () => {
    const lib = (d: string, t?: string): string => `// n62 library 1\n// d\n${d}\n${t !== undefined ? `// test: ${t}\n` : ""}`;
    for (const n of ["pasx", "pass", "pasnew"]) {
      const why = (line: number) => new RegExp(`line ${line}: ${n} starts with pas, which n62 keeps for its own names`);
      expect(() => parseLibrary(lib(`f(x):=x+${n}`), parse, LIBRARY_FORMAT), n).toThrow(why(3));
      expect(() => parseLibrary(lib(`g:=2*${n}`), parse, LIBRARY_FORMAT), n).toThrow(why(3));
      expect(() => parseLibrary(lib(`f(x):={ local ${n}; ${n}:=x; return ${n}; }`), parse, LIBRARY_FORMAT), n).toThrow(why(3));
      expect(() => parseLibrary(lib(`f(x):=${n}(x)`), parse, LIBRARY_FORMAT), n).toThrow(why(3));
      expect(() => parseLibrary(lib("f(x):=x", `f(${n})==${n}`), parse, LIBRARY_FORMAT), n).toThrow(why(4));
    }
    // a string that holds one names nothing; the user's mod is written mod (the export writes pasmod back so: step 1)
    expect(parseLibrary(lib('f(x):="pasx"', 'f(1)=="pasx"'), parse, LIBRARY_FORMAT).defs[0]!.tests).toHaveLength(1);
    expect(parseLibrary(lib("f(x):=mod(x,3)", "f(7)==1"), parse, LIBRARY_FORMAT).defs).toHaveLength(1);
  });
  it("G93: refuses a body that clears names (rm_a_z, restart, restart_vars, restart_modes, rm_all_vars), as a value too (derived)", () => {
    for (const c of ["rm_a_z(1)", "restart(0)", "restart_vars(0)", "restart_modes()", "rm_all_vars()"]) {
      const head = c.slice(0, c.indexOf("("));
      expect(() => parseLibrary(`// n62 library 1\n// d\nf(x):={ ${c}; return x; }\n`, parse, LIBRARY_FORMAT), c).toThrow(new RegExp(`line 3: the body changes the engine's state \\(${head}\\)`));
      expect(() => parseLibrary(`// n62 library 1\n// d\ng:=${c}\n`, parse, LIBRARY_FORMAT), c).toThrow(new RegExp(`line 3: the body changes the engine's state \\(${head}\\)`));
    }
  });
  it("refuses a file over 256 kB, a description over 120 characters and more than 200 definitions", () => {
    expect(() => parseLibrary(new Uint8Array(256 * 1024 + 1), parse, LIBRARY_FORMAT)).toThrow(/256 kB/);
    expect(() => parseLibrary(`// n62 library 1\n// ${"x".repeat(121)}\nf(x):=x\n`, parse, LIBRARY_FORMAT)).toThrow(/over 120/);
    const many = Array.from({ length: 201 }, (_, i) => `// d\nf${i}(x):=x+${i}\n`).join("\n");
    expect(() => parseLibrary(`// n62 library 1\n${many}`, parse, LIBRARY_FORMAT)).toThrow(/more than 200/);
  });
  it("refuses a test line that changes state, assigns or has a second statement (derived)", () => {
    const lib = (t: string): string => `// n62 library 1\n// d\nf(x):=x\n// test: ${t}\n`;
    expect(() => parseLibrary(lib("Digits:=5 ; 1"), parse, LIBRARY_FORMAT)).toThrow(/line 4: the test changes the engine's state \(Digits\)/);
    expect(() => parseLibrary(lib("purge(f)==0"), parse, LIBRARY_FORMAT)).toThrow(/line 4: the test changes the engine's state \(purge\)/);
    expect(() => parseLibrary(lib("a:=3"), parse, LIBRARY_FORMAT)).toThrow(/line 4: a test must not assign/);
    expect(() => parseLibrary(lib("f(1)==1 ; f(2)==2"), parse, LIBRARY_FORMAT)).toThrow(/line 4: one expression per test/);
    expect(parseLibrary(lib("f(1)==1"), parse, LIBRARY_FORMAT).defs[0]!.tests).toHaveLength(1);
  });
  it("refuses every form of storing into a global in a body, for fn and arrow definitions (derived)", () => {
    // G100: Giac reads the prefix forms ++a and --a as `undef++; a` (a syntax error, nothing stored into a)
    for (const f of ["++a", "--a"])
      expect(() => parseLibrary(`// n62 library 1\n// d\nf(x):={ ${f}; return x; }\n`, parse, LIBRARY_FORMAT), f).toThrow(/line 3: Giac cannot read this definition/);
    const forms = ["a++", "a--", "a+=1", "a-=1", "a*=2", "a/=2", "a=<5", "a[1]:=x", "a:=1", "a[k[1]]:=x", "a[b[1]]++", "a[f(1)][2]+=1"];
    for (const f of forms) {
      for (const d of [`f(x):={ ${f}; return x; }`, `f:=x->{ ${f}; return x; }`, `f:=(x,y)->{ ${f}; return x; }`]) {
        expect(() => parseLibrary(`// n62 library 1\n// d\n${d}\n`, parse, LIBRARY_FORMAT), d).toThrow(/the body assigns a, which is not local/);
      }
    }
    expect(() => parseLibrary("// n62 library 1\n// d\ng(x):={ b[1]:=x; return x; }\n", parse, LIBRARY_FORMAT)).toThrow(/assigns b,/);
    expect(parseLibrary("// n62 library 1\n// d\nf(x):={ local a,k; a++; a+=1; for (k:=1;k<3;k++) { a[1]:=k; } return x; }\n", parse, LIBRARY_FORMAT).defs).toHaveLength(1);
    expect(parseLibrary("// n62 library 1\n// d\nf(x):={ local a,k; a[k[1]]:=x; return x; }\n", parse, LIBRARY_FORMAT).defs).toHaveLength(1);
    expect(parseLibrary("// n62 library 1\n// d\nf(x):={ x++; return \"a++\"; }\n", parse, LIBRARY_FORMAT).defs).toHaveLength(1);
  });
  it("refuses a loop variable, an inner function and a storing value; accepts them local (derived)", () => {
    const p = (d: string): string => `// n62 library 1\n// d\n${d}\n`;
    // G100: each loop has a body (Giac reads an empty one as a syntax error, an `undef` body)
    for (const l of ["for k from 1 to n do n; od;", "for k in [1,2] do n; od;", "pour k de 1 jusque n faire n; fpour;", "FOR k FROM 1 TO n DO n; END;", "for k FROM 1 to n do n; od;"])
      expect(() => parseLibrary(p(`f(n):={ ${l} return n; }`), parse, LIBRARY_FORMAT), l).toThrow(/assigns k, which is not local/);
    expect(parseLibrary(p("f(n):={ local k; for k from 1 to n do n; od; return n; }"), parse, LIBRARY_FORMAT).defs).toHaveLength(1);
    expect(parseLibrary(p("f(n):={ local k; FOR k FROM 1 TO n DO n; END; return n; }"), parse, LIBRARY_FORMAT).defs).toHaveLength(1);
    expect(() => parseLibrary(p("f(x):={ g(y):=y+1; return x; }"), parse, LIBRARY_FORMAT)).toThrow(/assigns g, which is not local/);
    expect(parseLibrary(p("f(x):={ local g; g(y):=y+1; return x; }"), parse, LIBRARY_FORMAT).defs).toHaveLength(1);
    expect(() => parseLibrary(p("v:=a++"), parse, LIBRARY_FORMAT)).toThrow(/assigns a, which is not local/);
    expect(() => parseLibrary(p("v:=(a+=10)"), parse, LIBRARY_FORMAT)).toThrow(/assigns a, which is not local/);
  });
  it("refuses a test line that assigns anywhere, by := ++ -- op= or =< (derived)", () => {
    const lib = (t: string): string => `// n62 library 1\n// d\nf(x):=x\n// test: ${t}\n`;
    // G100: Giac cannot read f(--a) (a syntax error): refused for that
    expect(() => parseLibrary(lib("f(--a)==1"), parse, LIBRARY_FORMAT)).toThrow(/line 4: Giac cannot read the test/);
    for (const t of ["(a:=5)==5", "f(a++)==1", "f(a+=1)==1", "f(a-=1)==1", "f(a*=2)==1", "f(a/=2)==1", "f(a=<5)==1", "f(a[1]:=2)==1"])
      expect(() => parseLibrary(lib(t), parse, LIBRARY_FORMAT), t).toThrow(/line 4: a test must not assign/);
    expect(parseLibrary(lib('f(1)==1 && "a:=5"=="a:=5"'), parse, LIBRARY_FORMAT).defs[0]!.tests).toHaveLength(1);
    expect(parseLibrary(lib("f(1)<=1 and f(2)>=1"), parse, LIBRARY_FORMAT).defs[0]!.tests).toHaveLength(1);
  });
  it("takes CRLF and a BOM", () => {
    expect(parseLibrary("﻿// n62 library 1\r\n// d\r\nf(x):=x\r\n", parse, LIBRARY_FORMAT).defs[0]!.name).toBe("f");
  });
});

describe.skipIf(!giacAvailable())("importLibrary (real Giac)", () => {
  let host: EngineHost;
  const fresh = async (): Promise<EngineHost> => (await nodeHost());
  beforeAll(async () => {
    host = await fresh();
  });
  const ok = (r: ImportResult): Extract<ImportResult, { ok: true }> => {
    if (!r.ok) throw new Error(r.error);
    return r;
  };

  it("imports beams.txt with its descriptions and passes its tests (derived)", async () => {
    const h = await fresh();
    const r = ok(importLibrary(h, parseLibrary(file("beams.txt"), parse, LIBRARY_FORMAT), []));
    expect(r.plan).toEqual({ added: ["beam_M", "beam_w", "sumpow", "g0"], same: [], replaced: [] });
    expect(r.tests).toBe(5);
    expect(r.log.map((e) => [e.name, e.kind])).toEqual([["beam_M", "fn"], ["beam_w", "fn"], ["sumpow", "fn"], ["g0", "var"]]);
    expect(r.log[0]!.desc).toContain("Maximum bending moment");
    expect(userNamesOf(r.log).map((u) => u.desc?.slice(0, 7))).toEqual(["Maximum", "Mid-spa", "Sum of ", "Standar"]);
    expect(validDefs(JSON.parse(JSON.stringify(r.log))).map((e) => e.desc)).toEqual(r.log.map((e) => e.desc));
    expect(h.eval("beam_M(2,4)").output).toBe("4");
    expect(h.eval("sumpow(2,3)").output).toBe("20/3");
  });

  it("refuses a built-in name (bad-builtin.txt) and a failing test, listing the line (derived)", async () => {
    const a = importLibrary(await fresh(), parseLibrary(file("bad-builtin.txt"), parse, LIBRARY_FORMAT), []);
    expect(a).toMatchObject({ ok: false, line: 5, dirty: false });
    expect(!a.ok && a.error).toMatch(/Beta is a built-in/);
    const b = importLibrary(await fresh(), parseLibrary(file("bad-test.txt"), parse, LIBRARY_FORMAT), []);
    expect(b).toMatchObject({ ok: false, dirty: true, failures: [{ line: 6, expr: "sqq(3) == 10", got: "false" }] });
    expect(!b.ok && b.error).toBe("line 6: test failed: sqq(3) == 10 gave false");
  });

  it("reports every failing test, not only the first", async () => {
    const r = importLibrary(await fresh(), parseLibrary("// n62 library 1\n// d\nf(x):=x\n// test: f(1) == 2\n// test: f(2) == 2\n// test: f(3) == 4\n", parse, LIBRARY_FORMAT), []);
    expect(!r.ok && r.failures?.map((f) => f.line)).toEqual([4, 6]);
  });

  it("lists a clash with an own name and defines nothing; replaces on request (derived)", async () => {
    const h = await fresh();
    const mine = applyDefChanges([], h.cas("beam_M(q,L):=q*L", defaultCasSettings).defs);
    const lib = parseLibrary(file("beams.txt"), parse, LIBRARY_FORMAT);
    const r = importLibrary(h, lib, mine);
    expect(r).toMatchObject({ ok: false, clashes: ["beam_M"], dirty: false });
    expect(h.eval("beam_w(384,1,5,1)").output).not.toBe("1"); // nothing of the file was defined
    expect(mine[0]!.cmds).toEqual(["beam_M(q,L):=q*L"]);
    const done = ok(importLibrary(h, lib, mine, { replace: true }));
    expect(done.plan.replaced).toEqual(["beam_M"]);
    expect(done.log.find((e) => e.name === "beam_M")!.cmds[0]).toContain("q*L^2/8");
  });

  it("importing the same file twice: all unchanged, no clash", async () => {
    const h = await fresh();
    const lib = parseLibrary(file("beams.txt"), parse, LIBRARY_FORMAT);
    const first = ok(importLibrary(h, lib, []));
    const again = ok(importLibrary(h, lib, first.log));
    expect(again.plan).toEqual({ added: [], same: ["beam_M", "beam_w", "sumpow", "g0"], replaced: [] });
    expect(again.changes).toEqual([]);
  });

  it("refuses an import that would pass 500 definitions, with the numbers", async () => {
    const h = await fresh();
    const full: DefEntry[] = Array.from({ length: 500 }, (_, i) => ({ name: `v${i}`, kind: "var", cmds: [`v${i}:=(1)`], preview: "1", view: "home", time: 0 }));
    const r = importLibrary(h, parseLibrary("// n62 library 1\n// d\nzz(x):=x\n", parse, LIBRARY_FORMAT), full);
    expect(!r.ok && r.error).toMatch(/now 500, new 1/);
  });

  it("an export re-imports to the same log (derived)", async () => {
    const h = await fresh();
    const first = ok(importLibrary(h, parseLibrary(file("beams.txt"), parse, LIBRARY_FORMAT), []));
    const { text, skipped } = exportLibrary(first.log, LIBRARY_FORMAT);
    expect(skipped).toEqual([]);
    const back = ok(importLibrary(await fresh(), parseLibrary(text, parse, LIBRARY_FORMAT), []));
    const core = (l: readonly DefEntry[]) => l.map((e) => ({ name: e.name, kind: e.kind, cmds: e.cmds, desc: e.desc }));
    expect(core(back.log)).toEqual(core(first.log));
    expect(exportLibrary(back.log, LIBRARY_FORMAT).text).toBe(text);
  });

  it("export: typed definitions get a description, floats and assumptions are left out (derived)", async () => {
    const h = await fresh();
    let log: DefEntry[] = [];
    for (const s of ["beam(q,L):=q*L^2/8", "A:=5", "B:=A*2", "assume(x>0)"]) log = applyDefChanges(log, h.cas(s, defaultCasSettings).defs);
    const withFloat: DefEntry = { name: "C", kind: "var", cmds: ["C:=(1.5)"], preview: "1.5", view: "cas", time: 0, facts: { exact: false, reliableDigits: 5 } };
    const { text, skipped } = exportLibrary([...log, withFloat], LIBRARY_FORMAT);
    expect(skipped.map((s) => s.name)).toEqual(["x", "C"]);
    expect(text).toContain("// beam(q,L)\nbeam(q,L):=q*L^2/8");
    expect(text).toContain("B:=(10)");
    const back = ok(importLibrary(await fresh(), parseLibrary(text, parse, LIBRARY_FORMAT), []));
    expect(back.log.map((e) => e.name)).toEqual(["beam", "A", "B"]);
  });

  it("200 library programs replay: prints the desktop median and the device estimate (a measurement, no assert)", { timeout: 60000 }, async () => {
    const h = await fresh();
    let text = "// n62 library 1\n";
    for (let i = 1; i <= 200; i++) text += `\n// program ${i}\nlib${i}(a,b):={\n  local s,k;\n  s:=0;\n  for (k:=1;k<=b;k++) { s:=s+a^k/k; }\n  return s+${i};\n}\n`;
    const r = ok(importLibrary(h, parseLibrary(text, parse, LIBRARY_FORMAT), []));
    expect(r.log).toHaveLength(200);
    const ms: number[] = [];
    for (let k = 0; k < 9; k++) ms.push((await fresh()).restore(r.log));
    const median = [...ms].sort((a, b) => a - b)[4]!;
    console.log(`G33: replay of 200 library programs, desktop median ${median.toFixed(1)} ms (${ms.map((m) => m.toFixed(1)).join(" ")}); import ${r.ms.toFixed(0)} ms`);
    // G29's budget is 50 ms on the Tab One, where the desktop's 10.8 ms (200 definitions) became 291 ms: ratio 291/10.8.
    // The device estimate uses the median (not the minimum).
    const deviceMs = median * (291 / 10.8);
    console.log(`G33: device estimate ${deviceMs.toFixed(0)} ms against the 50 ms budget`);
  });
});

// G83 (docs/04 6.2): the user's functions wait for their first use, so the 200 programs cost restore() nothing.
describe.skipIf(!giacAvailable())("200 library programs, defined on first use (G83, real Giac)", () => {
  let log: DefEntry[] = [];
  let eagerHost: EngineHost;
  const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
  beforeAll(async () => {
    eagerHost = (await nodeHost());
    let text = "// n62 library 1\n";
    for (let i = 1; i <= 200; i++) text += `\n// program ${i}\nlib${i}(a,b):={\n  local s,k;\n  s:=0;\n  for (k:=1;k<=b;k++) { s:=s+a^k/k; }\n  return s+${i};\n}\n`;
    const r = importLibrary(eagerHost, parseLibrary(text, parse, LIBRARY_FORMAT), []);
    if (!r.ok) throw new Error(r.error);
    log = r.log;
  }, 60000);
  /** An eager replay as before G83: every command straight to Giac, 25 to a call (G29). */
  const eagerReplay = async (): Promise<EngineHost> => {
    const { giac, bridge } = await loadNodeGiac();
    const h = new EngineHost(giac, bridge);
    for (let k = 0; k < log.length; k += 25) giac.eval(log.slice(k, k + 25).map((e) => e.cmds[0]).join(";") + ";");
    return h;
  };

  it("after restore() Giac holds none of them; lib7(2,3) gives what the eagerly defined one gives (derived: 2+4/2+8/3+7 = 41/3)", async () => {
    const { giac, bridge } = await loadNodeGiac();
    const h = new EngineHost(giac, bridge);
    h.restore(log);
    expect(giac.eval("VARS")).not.toMatch(/\blib\d+\b/);
    expect(h.home("lib7(2,3)", defaultHomeSettings).result.exact).toBe("41/3");
    expect(eagerHost.home("lib7(2,3)", defaultHomeSettings).result.exact).toBe("41/3");
    expect(giac.eval("VARS")).not.toMatch(/\blib8\b/); // only what the input named
    expect(h.cas("VARS", defaultCasSettings).result.text.match(/\blib\d+\b/g)).toHaveLength(200); // typed: all of them
  });

  it("a unit request for 2 m and a root analysis of x^2-2 leave every program pending (G83f1: their keys and JSON load nothing)", async () => {
    const { giac, bridge } = await loadNodeGiac();
    const h = new EngineHost(giac, bridge);
    h.restore(log);
    // the job calc/units.ts makes for `2 m` (calc/units.test.ts); its key `expr` matched LOAD_ALL before G83f1
    expect(h.units({ expr: "2*(((1)*pasdimL^(1)))", number: "2*(((1)))", check: "pasz1*(((1)*pasdimL^(1)))", inexact: false, shows: [{ text: "m", dim: "m1", factor: "1", slot: { tokens: [{ unit: "m" }] } }] }, defaultHomeSettings)).toMatchObject({ dimension: "m1" });
    expect(h.analyze({ kind: "root", f: "x^2-2", x0: "1" }, defaultHomeSettings).ok).toBe(true);
    expect(giac.eval("VARS")).not.toMatch(/\blib\d+\b/);
  });

  it("restore() of the 200 takes under 50 ms in Node, and a first call at most 10 ms more than after an eager replay (median of 7)", { timeout: 120000 }, async () => {
    const restoreMs: number[] = [];
    const lazyFirst: number[] = [];
    const eagerFirst: number[] = [];
    for (let k = 0; k < 7; k++) {
      const h = (await nodeHost());
      restoreMs.push(h.restore(log));
      let t0 = performance.now();
      h.home("lib7(2,3)", defaultHomeSettings);
      lazyFirst.push(performance.now() - t0);
      const e = await eagerReplay();
      t0 = performance.now();
      e.home("lib7(2,3)", defaultHomeSettings);
      eagerFirst.push(performance.now() - t0);
    }
    console.log(`G83: restore of 200 library programs, Node median ${median(restoreMs).toFixed(2)} ms; first lib7 call lazy ${median(lazyFirst).toFixed(2)} ms, eager ${median(eagerFirst).toFixed(2)} ms`);
    expect(median(restoreMs)).toBeLessThan(50);
    expect(median(lazyFirst) - median(eagerFirst)).toBeLessThanOrEqual(10);
  });
});

// G46 (route R, S14 R14 section 5): a library file is Giac text in radians, without our degree factor.
describe.skipIf(!giacAvailable())("the degree factor in library files (G46, real Giac)", () => {
  const fresh = async (): Promise<EngineHost> => (await nodeHost());
  const deg = { ...defaultHomeSettings, angle: "deg" as const };

  it("the import puts the factor in: a body's sin follows the mode at call time (derived: sin 30° = 1/2, sin(pi/6) = 1/2)", async () => {
    const h = await fresh();
    const r = importLibrary(h, parseLibrary("// n62 library 2\n// sine\nsn(x):=sin(x)\n", parse, LIBRARY_FORMAT), []);
    expect(r.ok).toBe(true);
    expect(r.ok && r.log[0]!.cmds[0]).toContain("pasdeg");
    expect(h.home("sn(30)", deg).result.display).toBe("0.5");
    expect(h.home("sn(pi/6)", defaultHomeSettings).result.display).toBe("0.5");
  });

  it("the export writes the body without it, and a file round-trips (derived)", async () => {
    const h = await fresh();
    const log = applyDefChanges([], h.home("sqa(x):=sin(pasdeg*x)^2+asin(x)/pasdeg", deg).defs);
    const { text } = exportLibrary(log, LIBRARY_FORMAT);
    expect(text).not.toContain("pasdeg");
    expect(text).toContain("sin(x)");
    const back = importLibrary(await fresh(), parseLibrary(text, parse, LIBRARY_FORMAT), []);
    expect(back.ok && exportLibrary(back.log, LIBRARY_FORMAT).text).toBe(text);
    expect(back.ok && back.log[0]!.cmds[0]).toBe("sqa(x):=sin(pasdeg*(x))^2+(asin(x)/pasdeg)");
  });

  it("a test line runs in radians whatever the mode, and the mode's factor is put back (derived: sin(pi/2) = 1)", async () => {
    const h = await fresh();
    const lib = parseLibrary("// n62 library 3\n// sine\nsn(x):=sin(x)\n// test: sn(pi/2) == 1\n", parse, LIBRARY_FORMAT);
    const first = importLibrary(h, lib, []);
    expect(first).toMatchObject({ ok: true, tests: 1 });
    // The same file again defines nothing (no cas() resets the mode), so the tests meet DEG's pasdeg and put it back.
    h.home("1", deg);
    const again = importLibrary(h, lib, first.ok ? first.log : []);
    expect(again).toMatchObject({ ok: true, tests: 1, plan: { same: ["sn"] } });
    expect(h.eval("pasdeg").output).toBe("pi/180");
    expect(h.home("sn(90)", deg).result.display).toBe("1");
  });

  it("G304: a body's other Giac spelling of an angle function follows the mode (derived: arcsin 1/2 = 30°, arccos 1/2 = 60°, arctan 1 = arccot 1 = 45°, arcsec 2 = 60°, arccsc 2 = 30°, SIN 30° = 1/2; oracle: asin(0.5) = 0.523598775598 rad)", async () => {
    const h = await fresh();
    const defs = ["fa(x):=arcsin(x)", "fb(x):=arccos(x)", "fc(x):=arctan(x)", "fd(x):=arccot(x)", "fe(x):=arcsec(x)", "ff(x):=arccsc(x)", "fg(x):=SIN(x)"];
    const text = `// n62 library 3\n${defs.map((d) => `// ${d}\n${d}\n`).join("")}`;
    const r = importLibrary(h, parseLibrary(text, parse, LIBRARY_FORMAT), []);
    expect(r).toMatchObject({ ok: true });
    const shown = (input: string, s: typeof defaultHomeSettings = deg): string => h.home(input, s).result.display;
    expect(shown("fa(0.5)")).toBe("30");
    expect(shown("fb(0.5)")).toBe("60");
    expect(shown("fc(1)")).toBe("45");
    expect(shown("fd(1)")).toBe("45");
    expect(shown("fe(2)")).toBe("60");
    expect(shown("ff(2)")).toBe("30");
    expect(shown("fg(30)")).toBe("0.5");
    expect(shown("fa(0.5)", defaultHomeSettings)).toBe("0.523598775598");
    // the export writes the file's own spelling back, without the factor
    const out = exportLibrary(r.ok ? r.log : [], LIBRARY_FORMAT).text;
    for (const d of defs) expect(out).toContain(d);
    expect(out).not.toContain("pasdeg");
  });

  it("a version-2 file's pasexp reads as exp (derived: exp(i*pi) = -1)", async () => {
    const h = await fresh();
    const r = importLibrary(h, parseLibrary("// n62 library 2\n// phasor\nph(w):=pasexp(i*w)\n", parse, LIBRARY_FORMAT), []);
    expect(r.ok && r.log[0]!.cmds[0]).toBe("ph(w):=exp(i*w)");
    expect(h.home("ph(pi)", deg).result.display).toBe("-1");
  });
});

// G54: our names for Giac's functions in library text (ourNames.ts), as the parser renames them.
describe.skipIf(!giacAvailable())("our function names in library files (G54, real Giac)", () => {
  const fresh = async (): Promise<EngineHost> => (await nodeHost());
  const text = "// n62 library 3\n// median of a list\nm(L):=median(L)\n// test: median([1,2,3,4]) == 5/2\n// remainder\nr(a,b):=irem(a,b)\n// test: r(-7,3) == 2\n";

  it("a definition's median is ours, and the test line passes (derived: the median of 1,2,3,4 is 5/2)", async () => {
    const h = await fresh();
    const r = importLibrary(h, parseLibrary(text, parse, LIBRARY_FORMAT), []);
    expect(r).toMatchObject({ ok: true, tests: 2 });
    expect(h.home("m([1,2,3,4])", defaultHomeSettings).result.display).toBe("2.5");
  });

  it("a name right after a digit is ours too (derived: 2 * 5/2 = 5)", async () => {
    const h = await fresh();
    const t = "// n62 library 3\n// twice the median\nm(L):=2median(L)\n";
    expect(importLibrary(h, parseLibrary(t, parse, LIBRARY_FORMAT), [])).toMatchObject({ ok: true });
    expect(h.home("m([1,2,3,4])", defaultHomeSettings).result.display).toBe("5");
  });

  it("irem in a body gives what a typed mod gives (derived: -7 mod 3 = 2, G45)", async () => {
    const h = await fresh();
    importLibrary(h, parseLibrary(text, parse, LIBRARY_FORMAT), []);
    expect(h.home("r(-7,3)", defaultHomeSettings).result.display).toBe("2");
    expect(h.home("r(15/2,2)", defaultHomeSettings).result.display).toBe("1.5"); // 7.5 = 3*2 + 1.5, where raw irem is an error
  });

  it("the export writes the user's names back, and a file round-trips", async () => {
    const h = await fresh();
    const r = importLibrary(h, parseLibrary(text, parse, LIBRARY_FORMAT), []);
    const out = exportLibrary(r.ok ? r.log : [], LIBRARY_FORMAT).text;
    expect(out).toContain("m(L):=median(L)");
    expect(out).not.toContain("pasmedian");
    const back = importLibrary(await fresh(), parseLibrary(out, parse, LIBRARY_FORMAT), []);
    expect(back.ok && exportLibrary(back.log, LIBRARY_FORMAT).text).toBe(out);
  });

  it("G155: sem is ours too: the export writes sem( back, and the file reads back the same (derived: sem of 2,4,4,4,5,5,7,9 is sqrt(4/7))", async () => {
    const h = await fresh();
    const t = "// n62 library 3\n// standard error\nm(L):=sem(L)\n";
    const r = importLibrary(h, parseLibrary(t, parse, LIBRARY_FORMAT), []);
    expect(r.ok && r.log[0]!.cmds[0]).toBe("m(L):=passem(L)");
    const out = exportLibrary(r.ok ? r.log : [], LIBRARY_FORMAT).text;
    expect(out).toContain("m(L):=sem(L)");
    expect(out).not.toContain("passem");
    const back = importLibrary(await fresh(), parseLibrary(out, parse, LIBRARY_FORMAT), []);
    expect(back.ok && exportLibrary(back.log, LIBRARY_FORMAT).text).toBe(out);
  });

  it("G105f2: a variable holding the string C:\\ in a list keeps it after a relaunch (derived: C, colon, backslash is size 3)", async () => {
    const h = await fresh();
    const log = applyDefChanges([], h.cas('L:=["C:"+char(92),1]', defaultCasSettings).defs);
    const back = await fresh();
    back.restore(log);
    expect(back.cas("size(L[0])", defaultCasSettings).result.text).toBe("3");
    expect(back.cas("size(L)", defaultCasSettings).result.text).toBe("2");
    // Giac prints it "C:\" (one backslash); the log's command is typed, the backslash a join with char(92)
    expect(log[0]!.cmds[0]).toBe('L:=([("C:"+char(92)),1])');
  });

  it("G105f2: a function whose body holds a typed escaped quote exports and imports with the same body (source: derived)", async () => {
    const h = await fresh();
    // typed, `\"` is a quote inside the one string a"pasmod(1,2); the export must not rename inside it
    const cmd = 'g(x):="a\\"pasmod(1,2)"';
    const log = applyDefChanges([], h.cas(cmd, defaultCasSettings).defs);
    expect(log[0]!.cmds[0]).toBe(cmd);
    const out = exportLibrary(log, LIBRARY_FORMAT).text;
    expect(out).toContain(cmd);
    const back = importLibrary(await fresh(), parseLibrary(out, parse, LIBRARY_FORMAT), []);
    expect(back.ok && back.log[0]!.cmds[0]).toBe(cmd);
  });
});

describe("renameOurCalls (no engine)", () => {
  it("renames whole names, calls only, outside strings", () => {
    expect(renameOurCalls('median(L)+mod (a,b)+irem(1,2)+percentile(L,5)')).toBe("pasmedian(L)+pasmod (a,b)+pasmod(1,2)+paspercentile(L,5)");
    expect(renameOurCalls('"median(x)"+median+x.mod(2)+mymedian(L)+pasmedian(L)+1e3+1e3median(L)')).toBe('"median(x)"+median+x.mod(2)+mymedian(L)+pasmedian(L)+1e3+1e3*pasmedian(L)');
    expect(renameOurCalls("2median(L)+2.5mod(a,b)")).toBe("2*pasmedian(L)+2.5*pasmod(a,b)");
    expect(renameOurCalls("sem(L)+2sem(L)+sem+passem(L)+mysem(L)")).toBe("passem(L)+2*passem(L)+sem+passem(L)+mysem(L)");
  });
  it("writeUserNames is the inverse", () => {
    expect(writeUserNames("pasmedian(L)+pasmod(a,b)+paspercentile(L,5)")).toBe("median(L)+mod(a,b)+percentile(L,5)");
    expect(writeUserNames("passem(L)")).toBe("sem(L)");
  });
  it("G105f1, G105f2: the export reads a log command as typed: beside a backslash string, pasmod is written mod (source: derived)", () => {
    // Giac prints the string C:\ (size 3) as "C:\" (probed on 76f0e04); the snapshot stores it typed (typedFromPrinted)
    const cmd = 'L:=([("C:"+char(92)),pasmod(a,3)])';
    expect(writeUserNames(cmd)).toBe('L:=([("C:"+char(92)),mod(a,3)])');
    // a typed escaped quote before it: the string runs on, its pasmod is text, the one after it a call
    expect(writeUserNames('s:=("a\\",pasmod(a,3)")+pasmod(b,3)')).toBe('s:=("a\\",pasmod(a,3)")+mod(b,3)');
    const log = [{ name: "L", kind: "var" as const, cmds: [cmd], preview: "", view: "cas" as const, time: 0 }];
    expect(exportLibrary(log, LIBRARY_FORMAT).text).toContain('L:=([("C:"+char(92)),mod(a,3)])');
  });
});

describe("the worker's reader (no engine)", () => {
  const noEngine = {
    parse: (): GiacParse => {
      throw new Error("parsed before the stamp was checked");
    },
    cas: () => {
      throw new Error("defined");
    },
    eval: () => {
      throw new Error("evaluated");
    },
  };
  it("R59: an older stamp sent straight to importText is refused at line 1, not read as if up to date (principle 3)", () => {
    const r = importText(noEngine, "// n62 library 1\n// phasor\nph(w):=pasexp(i*w)\n", LIBRARY_FORMAT, [], false);
    expect(r.result).toMatchObject({ ok: false, line: 1, dirty: false });
    expect(!r.result.ok && r.result.error).toMatch(/^line 1: the app did not bring this file up to date \(version 1; /);
    expect(r.lines).toEqual([]);
  });
});

// G311 (night review 2026-11-09, vr-1): the parser's letter stand-ins (input/parseTables.ts GREEK, LETTER_NAMES: beta_,
// e_, …) are the user's names; a library file that holds one imports back, every other trailing `_` stays ours.
describe.skipIf(!giacAvailable())("the parser's letter stand-ins in library files (G311, real Giac)", () => {
  const standIns = [...new Set([...Object.values(GREEK), ...Object.values(LETTER_NAMES)].filter((n) => n.endsWith("_")))];
  const typed = async (): Promise<DefEntry[]> => {
    const h = await nodeHost();
    let log: DefEntry[] = [];
    for (const s of ["beta_:=2", "e_:=3"]) log = applyDefChanges(log, h.cas(s, defaultCasSettings).defs);
    return log;
  };

  it("the nine stand-ins (R725: Pi_), each accepted as a name (derived: the values of GREEK and LETTER_NAMES that end in _)", () => {
    expect(standIns.sort()).toEqual(["Gamma_", "Phi_", "Pi_", "Psi_", "beta_", "e_", "epsilon_", "gamma_", "i_"]);
    for (const n of standIns) expect(parseLibrary(`// n62 library 1\n// d\n${n}:=1\n`, parse, LIBRARY_FORMAT).defs.map((d) => d.name), n).toEqual([n]);
  });

  it("an export holding beta_:=(2) and e_:=(3) imports back whole, with the same definitions and values (derived)", async () => {
    const log = await typed();
    expect(log.map((e) => e.cmds)).toEqual([["beta_:=(2)"], ["e_:=(3)"]]);
    const { text, skipped } = exportLibrary(log, LIBRARY_FORMAT);
    expect(skipped).toEqual([]);
    const lib = parseLibrary(text, parse, LIBRARY_FORMAT);
    expect(lib.defs.map((d) => `${d.kind} ${d.name}`)).toEqual(["var beta_", "var e_"]);
    const h = await nodeHost();
    const back = importLibrary(h, lib, []);
    if (!back.ok) throw new Error(back.error);
    expect(back.plan.added).toEqual(["beta_", "e_"]);
    expect(back.log.map((e) => [e.name, e.cmds])).toEqual(log.map((e) => [e.name, e.cmds]));
    expect(h.eval("beta_").output).toBe("2");
    expect(h.eval("e_").output).toBe("3");
    expect(exportLibrary(back.log, LIBRARY_FORMAT).text).toBe(text);
  });

  it("the same through importText into an empty engine (the worker's side)", async () => {
    const { text } = exportLibrary(await typed(), LIBRARY_FORMAT);
    const h = await nodeHost();
    const r = importText(h, upToDate(text), LIBRARY_FORMAT, [], false);
    if (!r.result.ok) throw new Error(r.result.error);
    expect(r.result.plan.added).toEqual(["beta_", "e_"]);
    expect(r.lines.map((l) => l.name)).toEqual(["beta_", "e_"]);
    expect(h.eval("beta_+e_").output).toBe("5");
  });

  it("a name that stays refused: pasc_x, pasdeg, x_ and foo_ (a trailing _ that is no stand-in)", () => {
    for (const n of ["pasc_x", "pasdeg", "x_", "foo_"]) {
      const why = n.startsWith("pas") ? "starts with pas, which n62 keeps for its own names" : "is one of n62's own names"; // G341
      expect(() => parseLibrary(`// n62 library 1\n// d\n${n}:=1\n`, parse, LIBRARY_FORMAT), n).toThrow(new RegExp(`line 3: ${n} ${why}`));
    }
    expect(() => parseLibrary("// n62 library 1\n// d\nfoo_(x):=x\n", parse, LIBRARY_FORMAT)).toThrow(/foo_ is one of n62's own names/);
  });
});

describe("the format for your AI names the stand-ins (G311)", () => {
  it("its name rule lists exactly the nine stand-ins as the exception to the trailing `_` (views/aiFormat.md)", () => {
    const md = readFileSync(new URL("../views/aiFormat.md", import.meta.url), "utf8");
    const rule = md.split("\n").find((l) => l.startsWith("- Not one of n62's own names:")) ?? "";
    const listed = /\(except the letters n62 writes so: ([^)]*)\)/.exec(rule)?.[1]?.match(/`[^`]+`/g)?.map((t) => t.slice(1, -1)) ?? [];
    const standIns = [...new Set([...Object.values(GREEK), ...Object.values(LETTER_NAMES)].filter((n) => n.endsWith("_")))];
    expect(listed.sort()).toEqual(standIns.sort());
  });
});

// G342: the first line of an exported file is the last version whose step rewrote library text, not DATA_VERSION.
describe("the version an export writes (G342)", () => {
  const firstLine = (t: string): string => t.split("\n")[0]!;
  const log: DefEntry[] = [{ name: "f", kind: "fn", cmds: ["f(x):=x+1"], preview: "", view: "home", time: 0, desc: "add one" }];
  // a store one step further on (an empty step 4 → 5), the reader reading up to 5
  const later = libraryFormatOf(DATA_VERSION + 1, { ...STEP_KEYS, [DATA_VERSION]: [] });

  it("is 3 while DATA_VERSION is past it (derived: the only library step is 2 → 3)", () => {
    expect(DATA_VERSION).toBeGreaterThan(3);
    expect(firstLine(exportLibrary(log, LIBRARY_FORMAT).text)).toBe("// n62 library 3");
  });
  it("is unchanged when DATA_VERSION is raised by an empty step", () => {
    expect(later.version).toBe(DATA_VERSION + 1);
    expect(firstLine(exportLibrary(log, later).text)).toBe("// n62 library 3");
    expect(exportLibrary(log, later).text).toBe(exportLibrary(log, LIBRARY_FORMAT).text);
  });
  it("the reader names the written version in its first-line message", () => {
    expect(() => parseLibrary("no stamp\n", () => { throw new Error("parsed"); }, LIBRARY_FORMAT)).toThrow(/first line must be `\/\/ n62 library 3`/);
  });
  it("the worker's reader takes up to the newest version: 3 and DATA_VERSION read, one more is refused in today's words", () => {
    const parse = (): GiacParse => ({ ok: true }) as unknown as GiacParse;
    const stamp = (n: number): string => `// n62 library ${n}\n`;
    expect(parseLibrary(stamp(3), parse, LIBRARY_FORMAT).version).toBe(3);
    expect(parseLibrary(stamp(DATA_VERSION), parse, LIBRARY_FORMAT).version).toBe(DATA_VERSION);
    expect(() => parseLibrary(stamp(DATA_VERSION + 1), parse, LIBRARY_FORMAT)).toThrow(`line 1: made by a newer n62 (version ${DATA_VERSION + 1}; this one reads up to ${DATA_VERSION})`);
  });
  it("a version-2 file's text is migrated as before (pasexp goes)", () => {
    expect(LIBRARY_FORMAT.migrate("f(x):=pasexp(x)\n", 2)).toBe("f(x):=exp(x)\n");
  });
  it.skipIf(!giacAvailable())("an export reads back through upToDate and the worker's import, each definition as it was (real Giac)", async () => {
    const h = await nodeHost();
    let mine: DefEntry[] = [];
    for (const s of ["beam(q,L):=q*L^2/8", "A:=5"]) mine = applyDefChanges(mine, h.cas(s, defaultCasSettings).defs);
    const { text } = exportLibrary(mine, LIBRARY_FORMAT);
    expect(firstLine(text)).toBe("// n62 library 3");
    const r = importText(await nodeHost(), upToDate(text), LIBRARY_FORMAT, [], false);
    if (!r.result.ok) throw new Error(r.result.error);
    const core = (l: readonly DefEntry[]) => l.map((e) => ({ name: e.name, kind: e.kind, cmds: e.cmds, desc: e.desc }));
    expect(core(r.result.log)).toEqual(core(mine).map((e) => ({ ...e, desc: expect.any(String) })));
    expect(exportLibrary(r.result.log, LIBRARY_FORMAT).text).toBe(text);
  });
});

// G377 (F239): a typed == or ≠ test is the parser's value test (input/emit.ts equalityTest), whose text names ours
// (pasinexact, pasdiff, pasverdict, a_, b_, d_); the file n62 writes must load into n62 and give what it gave.
describe.skipIf(!giacAvailable())("a test in a body round-trips through the library (G377, real Giac)", () => {
  const deg = { ...defaultHomeSettings, angle: "deg" as const };
  const typed = (latex: string): string => latexToGiac(latex, { userFunctions: new Set(["f", "g", "h", "k"]) });
  /** f, g, h typed in RAD; k in DEG (a trig side: the file is in radians, G46). */
  const typedLog = async (): Promise<{ h: EngineHost; log: DefEntry[] }> => {
    const h = await nodeHost();
    let log: DefEntry[] = [];
    for (const l of ["f(x):=x==0.5", "g(x):=x\\ne\\frac{1}{3}", "h(x):=\\operatorname{when}(x==0.5,1,2)"]) log = applyDefChanges(log, h.home(typed(l), defaultHomeSettings).defs);
    log = applyDefChanges(log, h.home(typed("k(x):=\\sin(x)==\\frac{1}{2}"), deg).defs);
    return { h, log };
  };
  const calls: [string, typeof defaultHomeSettings][] = [
    ["f(0.5)", defaultHomeSettings], ["f(evalf(1/2))", defaultHomeSettings], ["f(1)", defaultHomeSettings],
    ["g(1)", defaultHomeSettings], ["g(1/3)", defaultHomeSettings], ["h(0.5)", defaultHomeSettings], ["h(1)", defaultHomeSettings],
    ["k(30)", deg], ["k(pi/6)", defaultHomeSettings], ["k(45)", deg], ["k(w)", deg], ["k(w)", defaultHomeSettings],
  ];
  const shown = (h: EngineHost): string[] => calls.map(([c, s]) => `${c} = ${h.home(c, s).result.display}`);

  it("the export writes each test as typed, the file loads, and every call gives what it gave (derived: 0.5 = 1/2, 1 ≠ 1/3, sin 30° = 1/2)", async () => {
    const { h, log } = await typedLog();
    const before = shown(h);
    expect(before).toEqual(["f(0.5) = true", "f(evalf(1/2)) = true", "f(1) = false", "g(1) = true", "g(1/3) = false", "h(0.5) = 1", "h(1) = 2", "k(30) = true", "k(pi/6) = true", "k(45) = false", "k(w) = ((sin(w))==(1/2))", "k(w) = ((sin(w))==(1/2))"]);
    const { text, skipped } = exportLibrary(log, LIBRARY_FORMAT);
    expect(skipped).toEqual([]);
    expect(text).not.toMatch(/pas|\b[abd]_\b/);
    // the log keeps a typed decimal exact (5/10^1, the host's literal), so the file holds that
    for (const d of ["f(x):=x==(5/10^1)", "g(x):=x!=1/3", "h(x):=when(x==(5/10^1),1,2)", "k(x):=sin(x)==1/2"]) expect(text).toContain(`\n${d}\n`);
    const fresh = await nodeHost();
    const back = importLibrary(fresh, parseLibrary(text, parse, LIBRARY_FORMAT), []);
    expect(back).toMatchObject({ ok: true, plan: { added: ["f", "g", "h", "k"] } });
    expect(shown(fresh)).toEqual(before);
    // the loaded bodies are the typed ones (k's sides and DEG's kept text take the factor as the import writes it, sin(pasdeg*(x)))
    const cmds = (l: readonly DefEntry[]) => Object.fromEntries(l.map((e) => [e.name, e.cmds.join("\n")]));
    const [typedCmds, loaded] = [cmds(log), cmds(back.ok ? back.log : [])];
    for (const n of ["f", "g", "h"]) expect(loaded[n], n).toBe(typedCmds[n]);
    expect(loaded.k).toBe(typedCmds.k!.replaceAll("sin(pasdeg*x)", "sin(pasdeg*(x))"));
    // and the file it loaded exports the same text again; into the session that typed them, f, g and h are unchanged
    expect(back.ok && exportLibrary(back.log, LIBRARY_FORMAT).text).toBe(text);
    const again = importLibrary(h, parseLibrary(text, parse, LIBRARY_FORMAT), log, { replace: true });
    expect(again.ok && again.plan.same).toEqual(["f", "g", "h"]);
  });

  it("a side with a polar_coordinates or rectangular_coordinates wrapper keeps the typed text alone (G927)", () => {
    for (const t of ["p(z):=polar_coordinates(z)==[1,30]", "q(u):=[1,1]!=rectangular_coordinates(u)"]) {
      const read = readTests(t, asGiac);
      expect(read, t).not.toContain("when(pasdeg==1,");
      expect(read, t).toContain(`'${t.slice(t.indexOf(":=") + 2)}'`);
      expect(writeTests(read), t).toBe(t);
    }
  });

  it("a hand-written file: == and != in an expression body are the value test, a test line and a program keep Giac's ==", async () => {
    const lib = [
      "// n62 library 4", "// d", "p(x):=x!=0.5", "// test: p(1/2) == false", "// d", "q(x):=x<>2", "// test: q(2) == false",
      "// d", "s(n):={ if (n==0) { return 1; } return n; }", "// test: s(0) == 1",
    ].join("\n");
    const h = await nodeHost();
    const r = importLibrary(h, parseLibrary(`${lib}\n`, parse, LIBRARY_FORMAT), []);
    expect(r).toMatchObject({ ok: true, tests: 3 });
    const cmds = r.ok ? r.log.map((e) => e.cmds[0]!) : [];
    expect(cmds[0]).toContain("'x!=(5/10^1)'"); // the decimal stored exact, as a typed one
    expect(cmds[1]).toContain("'x!=2'");
    expect(cmds[2]).toBe("s(n):={ if (n==0) { return 1; } return n; }");
    // derived: 0.5 ≠ 1/2 is false (a float equal to its exact value), 3 ≠ 2 is true
    expect(h.home("p(1/2)", defaultHomeSettings).result.display).toBe("false");
    expect(h.home("q(3)", defaultHomeSettings).result.display).toBe("true");
    // a body without a test reads as before (beams.txt; the controls' piecewise keeps Giac's ==)
    for (const d of parseLibrary(file("beams.txt"), parse, LIBRARY_FORMAT).defs) expect(bodyAsGiac(d.text)).toBe(asGiac(d.text));
    expect(bodyAsGiac("sq(x):=piecewise(x==0,1,x^2)")).toBe(asGiac("sq(x):=piecewise(x==0,1,x^2)"));
  });

  it("in DEG a test beside polar_ or rectangular_coordinates loads as typed: w free gives the same test (derived: the test as typed)", async () => {
    const h = await nodeHost();
    const words = { userFunctions: new Set(["p", "q"]) };
    let log: DefEntry[] = [];
    for (const l of ["p(z):=\\operatorname{polar\\_coordinates}(z)==\\left[1,30\\right]", "q(u):=\\operatorname{rectangular\\_coordinates}(u)==\\left[1,1\\right]"]) {
      log = applyDefChanges(log, h.home(latexToGiac(l, words), deg).defs);
    }
    const shown = (e: EngineHost): string[] => ["p(w)", "q(w)"].map((c) => e.home(c, deg).result.display);
    const before = shown(h);
    expect(before.join(" ")).not.toContain("pas");
    const fresh = await nodeHost();
    const back = importLibrary(fresh, parseLibrary(exportLibrary(log, LIBRARY_FORMAT).text, parse, LIBRARY_FORMAT), []);
    expect(back).toMatchObject({ ok: true, plan: { added: ["p", "q"] } });
    expect(shown(fresh)).toEqual(before);
  });

  it("controls: a body with no test exports and imports as before; a file that names pasdiff is still refused (G341)", async () => {
    const h = await nodeHost();
    let log: DefEntry[] = [];
    for (const s of ["beam(q,L):=q*L^2/8", "sq(x):=piecewise(x==0,1,x^2)", "w(x):=sin(pasdeg*x)+mod(x,3)"]) log = applyDefChanges(log, h.home(s, defaultHomeSettings).defs);
    const old = log.map((e) => e.cmds.map((c) => writeUserNames(dropAngleFactor(c, "typed"))).join("\n"));
    const { text } = exportLibrary(log, LIBRARY_FORMAT);
    for (const o of old) expect(text).toContain(`\n${o}\n`);
    const back = importLibrary(await nodeHost(), parseLibrary(text, parse, LIBRARY_FORMAT), []);
    expect(back.ok && back.log.map((e) => e.cmds.join("\n"))).toEqual(log.map((e) => e.cmds.join("\n")));
    expect(() => parseLibrary("// n62 library 4\n// d\nf(x):=x+pasdiff\n", parse, LIBRARY_FORMAT)).toThrow(/line 3: pasdiff starts with pas/);
  });
});

describe.skipIf(!giacAvailable())("a line that stores into a built-in name (G921, F623; real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });
  /** What importing one definition says: the refusal, or the names it adds. */
  const said = (line: string): string => {
    try {
      const r = importLibrary(host, parseLibrary(`// n62 library ${LIBRARY_FORMAT.written}\n// d\n${line}\n`, parse, LIBRARY_FORMAT), []);
      return r.ok ? `added ${r.plan.added.join(",")}` : r.error;
    } catch (e) {
      if (e instanceof LibError) return e.message;
      throw e;
    }
  };

  it("one of Giac's functions, or of ours, is a built-in function (source: the task, as ln(x):=3 reads)", () => {
    for (const [line, name] of [["sin:=3", "sin"], ["mean:=5", "mean"], ["sin:=x->x", "sin"], ["Gamma:=1", "Gamma"], ["purge:=3", "purge"], ["median(x):=x", "median"]]) {
      expect(said(line!), line).toBe(`line 3: ${name} is a built-in function`);
    }
  });
  it("a command that takes or returns an angle is one too: our factor went round the head (source: the task)", () => {
    for (const [line, name] of [
      ["asin(x):=x", "asin"], ["acos(x):=x", "acos"], ["atan(x):=x", "atan"], ["arcsin(x):=x", "arcsin"], ["arg(x):=x", "arg"], ["atan2(y,x):=x", "atan2"],
      ["ACOS(x):=x", "ACOS"], ["ATAN:=3", "ATAN"], ["SIN(x):=x", "SIN"], ["sin(x):={return x;}", "sin"], ["polar_coordinates(x):=x", "polar_coordinates"],
    ]) {
      expect(said(line!), line).toBe(`line 3: ${name} is a built-in function`);
    }
  });
  it("a constant, or a name Giac reads as one, is a built-in name, in the parser's words (source: parse.builtInName)", () => {
    for (const [line, name] of [
      ["pi:=3", "pi"], ["Pi:=3", "Pi"], ["i:=2", "i"], ["e:=3", "e"], ["euler_gamma:=1", "euler_gamma"], ["infinity:=1", "infinity"], ["inf:=1", "inf"],
      ["oo:=1", "oo"], ["undef:=1", "undef"], ["true:=1", "true"], ["Ans:=1", "Ans"], ["pi:=x->x", "pi"], ["pi(x):=x", "pi"], ["e(x):=x", "e"], ["i(x):=x", "i"], ["inf(x):=x", "inf"],
    ]) {
      expect(said(line!), line).toBe(`line 3: ${name} is a built-in name: store into another name`);
    }
  });
  it("controls: the user's names import; ln(x):=3 and 1+2 read as before (source: the task)", () => {
    expect(said("k:=3")).toBe("added k");
    expect(said("f(x):=x^2")).toBe("added f");
    for (const n of ["E", "I", "D", "O", "Inf", "e_"]) expect(said(`${n}:=3`), n).toBe(`added ${n}`);
    expect(said("ln(x):=3")).toBe("line 3: ln is a built-in function");
    expect(said("Beta(x):=1")).toBe("line 3: Beta is a built-in function");
    expect(said("1+2")).toMatch(/^line 3: only definitions may stand in a library/);
    expect(said("pasmedian(x):=x")).toMatch(/starts with pas/);
  });
  it("no letter but i and e is refused as built in, as a value or a function (derived: Giac keeps i and exp(1))", () => {
    for (const c of "abcdfghjklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ") {
      for (const line of [`${c}:=3`, `${c}(x):=x`]) {
        expect(() => parseLibrary(`// n62 library ${LIBRARY_FORMAT.written}\n// d\n${line}\n`, parse, LIBRARY_FORMAT), line).not.toThrow();
      }
    }
  });
});
