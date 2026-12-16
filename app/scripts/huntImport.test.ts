// SPDX-License-Identifier: GPL-3.0-or-later
// G509, G533: the converter that makes golden rows of the hunt's tasks (scripts/huntImport.ts). `expect` and `mark` come from
// tests/golden/oracle.py, so these tests need the oracle venv, as oraclecheck.test.ts does.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { oracleVenvPython, setupLine } from "./g2check.ts";
import { agrees, convert, goldenSpelling, HEADER, readHeld, readHunt, underHeader, type Held, type HuntTask } from "./huntImport.ts";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const common = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).stdout.trim();
const py = oracleVenvPython(repo, common ? resolve(common, "..") : repo);
const SPAWN_MS = 60_000;

const hunt = readHunt(repo);
/** The rows of one id, in file order (the hunt uses hunt-3.15 and hunt-3.16 twice). */
const task = (id: string): HuntTask[] => {
  const found = hunt.filter((t) => t.id === id);
  if (!found.length) throw new Error(`no hunt task ${id}`);
  return found;
};
const nothing: Held = { ids: new Map(), runs: new Map() };
const run = (tasks: HuntTask[], held: Held = nothing): ReturnType<typeof convert> => {
  if (py === null) throw new Error(`no oracle venv for the G509 tests; set it up: ${setupLine}`);
  return convert(tasks, held, repo, py);
};
const rowsOf = (r: ReturnType<typeof convert>): unknown[] => r.rows.map((x) => x.row);

describe("huntImport: pass rows (G509)", () => {
  it("maps a pass row with its expect and mark from the oracle", () => {
    const r = run(task("hunt-1.4"));
    expect(r.listed).toEqual([]);
    expect(r.rows.map((x) => x.file)).toEqual(["home.yaml"]);
    expect(rowsOf(r)).toEqual([{ id: "hunt-1.4", input: "1/(((2*pi)*4700)*100e-9)", oracle: "1/(2*pi*4700*mpf('100e-9'))", expect: "338.627538493", mark: "≈", source: "oracle" }]);
  }, SPAWN_MS);

  it("an exact fraction as oracle_value gives source derived", () => {
    expect(rowsOf(run(task("hunt-1.2")))).toEqual([{ id: "hunt-1.2", input: "5*(22000/(10000+22000))", oracle: "F(5*22000,32000)", expect: "3.4375", mark: "=", source: "derived" }]);
  }, SPAWN_MS);

  it("keeps settings only where they differ from Home's defaults; other digits go to precision.yaml", () => {
    const r = run([...task("hunt-1.13"), ...task("hunt-4.1-b")]);
    expect(r.rows.map((x) => [x.file, x.row.id, x.row.settings])).toEqual([
      ["home.yaml", "hunt-1.13", { angle: "deg" }],
      ["precision.yaml", "hunt-4.1-b", { digits: 20 }],
    ]);
    expect(r.rows[1]!.row.expect).toBe("1.7475468957064283821");
  }, SPAWN_MS);

  it("maps a steps row to home.yaml's steps, a chip by the step's input", () => {
    expect(rowsOf(run(task("hunt-3.1")))).toEqual([
      { id: "hunt-3.1", steps: [{ input: "1/(1/4700+1/10000)" }, { input: "(470000/147)*147" }], oracle: "F(470000)", expect: "470000", mark: "=", source: "derived" },
    ]);
  }, SPAWN_MS);

  it("gives each step its angle: the step's own, else the task's", () => {
    const r = run([...task("hunt-3.11"), ...task("hunt-3.14")]);
    expect(r.rows.map((x) => x.row.steps)).toEqual([
      [{ input: "asin(0.5)", angle: "deg" }, { input: "(30)+0", angle: "deg" }],
      [{ input: "atan(3/4)", angle: "deg" }, { input: "(atan(3/4)/(pi/180))*1" }],
    ]);
  }, SPAWN_MS);

  it("puts the lines a task reads from the hunt's session before it", () => {
    const r = run([...task("hunt-9.1"), ...task("hunt-4.16")]);
    expect(r.rows[0]).toMatchObject({ file: "home.yaml", row: { id: "hunt-9.1", steps: [{ input: "a:=3" }, { input: "f(x):=a*x^2" }, { input: "f(2)" }], expect: "12" } });
    expect(r.rows[1]).toMatchObject({ file: "precision.yaml", row: { id: "hunt-4.16", input: "D", before: ["C:=sqrt(2)", "D:=1/3", "E:=ln(2)+0.5"], own: true, settings: { digits: 30 } } });
  }, SPAWN_MS);

  it("writes a ⚠ row with its mark and a note", () => {
    expect(run(task("hunt-10b.h13")).rows[0]!.row).toMatchObject({ expect: "7", mark: "⚠", note: expect.stringContaining("⚠") });
  }, SPAWN_MS);
});

describe("huntImport: find rows (G509)", () => {
  const cubic = { input: "solve(x^3-2*x-5=0,x)", oracle: "Braces(findroot(lambda x: x**3-2*x-5, 2))", mark: "≈", source: "oracle", status: "pending", note: "HUNT.md H2; G322" };

  it("writes a braced find as pending in precision.yaml (home.yaml has no pending), with the find and its package", () => {
    const r = run([...task("hunt-10b.e-home12"), ...task("hunt-10b.e-home30")]);
    expect(r.listed).toEqual([]);
    expect(r.rows.map((x) => x.file)).toEqual(["precision.yaml", "precision.yaml"]);
    expect(rowsOf(r)).toEqual([
      { id: "hunt-10b.e-home12", ...cubic, expect: "{2.09455148154}" },
      { id: "hunt-10b.e-home30", ...cubic, settings: { digits: 30 }, expect: "{2.09455148154232659148238654058}" },
    ]);
  }, SPAWN_MS);

  it("skips the finds the golden files already hold as active rows", () => {
    const r = run([...task("hunt-10.2"), ...task("hunt-10b.e-home12"), ...task("hunt-10b.e-home30")], readHeld(repo));
    expect(r.rows).toEqual([]);
    expect(r.listed.map((l) => [l.id, l.why])).toEqual([
      ["hunt-10.2", "held by home.yaml:g355-seq-chip-sigma-G-x2 (with its σ)"],
      ["hunt-10b.e-home12", "input and settings held by home.yaml:hunt-solve-cubic-x3-2x-5"],
      ["hunt-10b.e-home30", "input and settings held by precision.yaml:hunt-solve-cubic-x3-2x-5-30"],
    ]);
  });
});

describe("huntImport: rows that are not written (G509)", () => {
  const listed = (tasks: HuntTask[], held?: Held): [string, string][] => {
    const r = run(tasks, held);
    expect(r.rows).toEqual([]);
    return r.listed.map((l) => [l.id, l.why]);
  };

  it("skips a duplicate_of row", () => {
    expect(listed(task("hunt-1.11"))).toEqual([["hunt-1.11", "duplicate_of home.yaml:deg-sin30"]]);
  });

  it("skips a row whose id, or input and settings, a golden file already holds", () => {
    const held = readHeld(repo);
    // hunt-10b.h7 round(2.5) is home.yaml's g553-keep-round-2.5
    expect(listed(task("hunt-10b.h7"), held)).toEqual([["hunt-10b.h7", "input and settings held by home.yaml:g553-keep-round-2.5"]]);
    const one = task("hunt-1.4");
    expect(listed(one, { ids: new Map([["hunt-1.4", "home.yaml"]]), runs: new Map() })).toEqual([["hunt-1.4", "id held by home.yaml"]]);
    // the same line twice in one import is written once
    const twice = run([...one, { ...one[0]!, id: "hunt-1.4-again" }]);
    expect(twice.rows.map((x) => x.row.id)).toEqual(["hunt-1.4"]);
    expect(twice.listed).toEqual([{ id: "hunt-1.4-again", why: "input and settings held by home.yaml:hunt-1.4" }]);
  }, SPAWN_MS);

  it("refuses a row with no oracle or no oracle_value", () => {
    const base = task("hunt-1.4")[0]!;
    const { oracle: _o, ...noOracle } = base;
    const { oracle_value: _v, ...noValue } = base;
    expect(listed([noOracle, noValue, ...task("hunt-4.11")])).toEqual([
      ["hunt-1.4", "no oracle"],
      ["hunt-1.4", "no oracle"],
      ["hunt-4.11", "no oracle"],
    ]);
  });

  it("does not write a row whose oracle disagrees with oracle_value", () => {
    const wrong = { ...task("hunt-1.4")[0]!, oracle_value: "338.6275385" };
    expect(listed([wrong])).toEqual([["hunt-1.4", "oracle.py gives 338.627538493, oracle_value is 338.6275385"]]);
  }, SPAWN_MS);

  it("names what is no golden row", () => {
    const why = (id: string): string => listed(task(id).slice(0, 1))[0]![1];
    expect(why("hunt-9.3")).toBe("as designed: a stored value keeps its value");
    expect(why("hunt-10.39")).toBe("refused (0^0 has no value)");
    expect(why("hunt-9.0")).toBe("observed");
    expect(why("hunt-4.3-d")).toBe("a result redrawn at other digits (the gate evaluates at the digits shown)");
    expect(why("hunt-3.5")).toBe("decimal comma (no golden setting)");
    expect(why("hunt-3.15")).toBe("a step the keys could not type");
    expect(why("hunt-10.8")).toBe("a chip of a CAS result (the gate makes chips of Home steps only)");
  });
});

describe("huntImport: helpers (G509)", () => {
  it("spells the hunt's oracle as the golden files do", () => {
    expect(goldenSpelling("mpf('125.5')*tan(deg('12.25'))")).toBe("mpf('125.5')*tan((mpf('12.25')*pi/180))");
    expect(goldenSpelling("todeg(atan(mpf(3)/4))")).toBe("((atan(mpf(3)/4))*180/pi)");
    expect(goldenSpelling("log(mpf('1.0000001'))+log10(2)")).toBe("ln(mpf('1.0000001'))+log10(2)");
    expect(goldenSpelling("F(1,2) if False else (F('9.81')-1)*100")).toBe("(F('9.81')-1)*100");
  });

  it("compares the oracle's text with oracle_value at the digits both hold", () => {
    expect(agrees("338.627538493", "338.6275384933943314231569", 12)).toBe(true);
    expect(agrees("338.627538494", "338.6275384933943314231569", 12)).toBe(false);
    expect(agrees("3197.27891156", "470000/147", 12)).toBe(true);
    expect(agrees("2.62537412641E17", "262537412640768744.0", 12)).toBe(true);
    // 30 digits against a value printed with 25: compared at 23
    expect(agrees("262537412640768743.999999999999", "262537412640768744.0", 30)).toBe(true);
    expect(agrees("-5E-16", "5.0e-16", 12)).toBe(false);
    expect(agrees("0", "0", 12)).toBe(true);
  });

  it("compares a list element by element", () => {
    expect(agrees("{2.09455148154}", "2.0945514815423265915", 12)).toBe(true);
    expect(agrees("{2.09455148155}", "2.0945514815423265915", 12)).toBe(false);
    expect(agrees("{1,1.32471795724}", "1, 1.324717957244746026", 12)).toBe(true);
    expect(agrees("[1,1.32471795724]", "1, 1.324717957244746026", 12)).toBe(true);
    expect(agrees("{1}", "1, 1.324717957244746026", 12)).toBe(false);
    expect(agrees("{1.32471795724,1}", "1, 1.324717957244746026", 12)).toBe(false);
  });

  it("compares a long oracle_value at no more digits than it holds", () => {
    // printed with 20 digits, shown at 30
    expect(agrees("{2.09455148154232659148238654058}", "2.0945514815423265915", 30)).toBe(true);
    expect(agrees("{2.09455148154232659248238654058}", "2.0945514815423265915", 30)).toBe(false);
  });
});

describe("huntImport: raw rows of HUNT-2 (G533)", () => {
  const shown = (r: ReturnType<typeof convert>): string[] => r.rows.map((x) => `${x.file} ${x.row.id}`).sort();

  it("writes one row per view and digits pair, expect from the oracle, without Giac's raw and N62's shown", () => {
    const r = run(task("hunt2-sign-148"));
    expect(r.listed).toEqual([]);
    expect(shown(r)).toEqual(["home.yaml hunt2-sign-148-home12", "precision.yaml hunt2-sign-148-cas12", "precision.yaml hunt2-sign-148-cas30", "precision.yaml hunt2-sign-148-home30"]);
    const row = (id: string): unknown => r.rows.find((x) => x.row.id === id)!.row;
    expect(row("hunt2-sign-148-home12")).toEqual({ id: "hunt2-sign-148-home12", input: "sign(1-0.9-0.1)", oracle: "F(0)", expect: "0", mark: "=", source: "derived" });
    expect(row("hunt2-sign-148-cas30")).toEqual({ id: "hunt2-sign-148-cas30", kind: "cas", input: "sign(1-0.9-0.1)", settings: { digits: 30 }, oracle: "F(0)", expect: "0", mark: "=", source: "derived" });
  }, SPAWN_MS);

  it("gives a solve input's CAS rows the count of its real roots", () => {
    const r = run(task("hunt2-solve-42"));
    expect(r.rows.find((x) => x.row.id === "hunt2-solve-42-cas30")!.row).toMatchObject({ kind: "cas", input: "size(solve(x^3-x=1,x))", settings: { digits: 30 }, expect: "1", mark: "=", source: "derived" });
    expect(r.rows.find((x) => x.row.id === "hunt2-solve-42-home30")!.row).toMatchObject({ expect: "{1.32471795724474602596090885448}", note: "HUNT-2 H2 class; G322" });
  }, SPAWN_MS);

  it("writes Home rows only where the CAS answer is no number", () => {
    const r = run(task("hunt2-other-232"));
    expect(shown(r)).toEqual(["home.yaml hunt2-other-232-home12", "precision.yaml hunt2-other-232-home30"]);
    expect(r.listed.map((l) => [l.id, l.why])).toEqual([["hunt2-other-232-cas12", "the CAS answer is no number"], ["hunt2-other-232-cas30", "the CAS answer is no number"]]);
  }, SPAWN_MS);

  it("writes a row still failing as pending in precision.yaml, with why in its note", () => {
    const r = run(task("hunt2-floorceil-124"));
    expect(shown(r)).toEqual(["precision.yaml hunt2-floorceil-124-home12", "precision.yaml hunt2-floorceil-124-home30"]);
    for (const { row } of r.rows) expect(row).toMatchObject({ status: "pending", expect: "1", note: expect.stringContaining("G533") });
  }, SPAWN_MS);

  it("lists a task with no oracle and writes none of its rows", () => {
    const r = run(task("hunt2-solve-6"));
    expect(r.rows).toEqual([]);
    expect(r.listed).toEqual([{ id: "hunt2-solve-6", why: "no oracle" }]);
  });

  // solve-1's lines are G322's rows; sign-148's are the rows this converter wrote, so a second run adds nothing
  it("skips what a golden file holds, the CAS rows of a held input included", () => {
    const r = run([...task("hunt2-solve-1"), ...task("hunt2-sign-148")], readHeld(repo));
    expect(r.rows).toEqual([]);
    expect(r.listed.map((l) => l.id)).toEqual(["hunt2-solve-1-cas", "hunt2-solve-1-home12", "hunt2-solve-1-home30", "hunt2-sign-148-cas", "hunt2-sign-148-home12", "hunt2-sign-148-home30"]);
  });

  it("adds rows at the end of the hunt's block, not of the file", () => {
    const text = ["cases:", HEADER, "  - { a }", "  # --- G851 ---", "  - { b }", ""].join("\n");
    expect(underHeader(text, ["  - { n }"])).toBe(["cases:", HEADER, "  - { a }", "  - { n }", "  # --- G851 ---", "  - { b }", ""].join("\n"));
    expect(underHeader("cases:\n", ["  - { n }"])).toBe(["cases:", HEADER, "  - { n }", ""].join("\n"));
  });
});

describe("huntImport: CAS, units, Solve and the Function views (G534)", () => {
  const tasks = (...ids: string[]): HuntTask[] => ids.flatMap(task);
  const only = (r: ReturnType<typeof convert>, file: string): unknown => {
    expect(r.listed).toEqual([]);
    expect(r.rows.map((x) => x.file)).toEqual([file]);
    return r.rows[0]!.row;
  };

  it("maps a cas row with an oracle to precision.yaml", () => {
    expect(only(run(task("hunt-8.44")), "precision.yaml")).toEqual({ id: "hunt-8.44", kind: "cas", input: "evalf(1/3)", oracle: "mpf(1)/3", expect: "0.333333333333", mark: "≈", source: "oracle" });
  }, SPAWN_MS);

  it("writes a find still failing as pending, with its H-id and package", () => {
    expect(only(run(task("hunt-8.40")), "precision.yaml")).toMatchObject({ kind: "cas", expect: "0.746824132812", mark: "≈", status: "pending", note: "HUNT.md H3; G526" });
  }, SPAWN_MS);

  it("maps a cas fraction to the text CAS shows, and a solve to the count of its roots", () => {
    expect(only(run(task("hunt-10b.c13")), "precision.yaml")).toEqual({ id: "hunt-10b.c13", kind: "cas", input: "int(abs(x-1),x,0,3)", oracle: "S(str(F(5,2)))", expect: "5/2", source: "derived" });
    expect(only(run(task("hunt-10b.e2")), "precision.yaml")).toMatchObject({ kind: "cas", input: "size(solve(x^3-x-1=0,x))", expect: "1", mark: "=", source: "derived" });
  }, SPAWN_MS);

  it("maps a unit pass to units.yaml with its exact text, its ids through the rename map", () => {
    expect(only(run(task("hunt-2.13")), "units.yaml")).toEqual({
      id: "hunt-2.13", input: "30*{mpg_US}", to: "k:m / L", oracle: "30*5280*F('0.3048')/1000/(231*F('0.0254')**3*1000)",
      expect: "12.7543112229", mark: "≈", exact: "1440000/112903", source: "derived", note: "ids through find/units.yaml rename: mpg → mpg_US",
    });
    expect(only(run(task("hunt-2.26")), "units.yaml")).toMatchObject({ input: "10*{gal_US / min}", to: "L / s" });
  }, SPAWN_MS);

  it("gives a unit result with a σ its unc and shown from unc_oracle", () => {
    expect(only(run(task("hunt-7.2")), "units.yaml")).toMatchObject({ expect: "21.2765957447", mark: "≈", exact: "1000/47", unc: "0.62", shown: "21.28 ± 0.62", source: "oracle" });
  }, SPAWN_MS);

  it("does not write a σ whose unc_oracle disagrees with unc_value", () => {
    const r = run([{ ...task("hunt-7.2")[0]!, unc_value: "0.63" }]);
    expect(r.rows).toEqual([]);
    expect(r.listed).toEqual([{ id: "hunt-7.2", why: expect.stringContaining("unc_value is 0.63") }]);
  }, SPAWN_MS);

  it("maps a unit refusal to its message, the words a later package changed with a note", () => {
    expect(only(run(task("hunt-W2-a")), "units.yaml")).toEqual({ id: "hunt-W2-a", input: "x*{m}", message: "Not a number: x", source: "derived" });
    expect(only(run(task("hunt-2.14")), "units.yaml")).toMatchObject({ input: "30*{mpg_US}", to: "L / k:m", message: "Units don't match: mpg_US vs L/km (L⁻² vs L²)", source: "derived", note: expect.stringContaining("G391") });
  }, SPAWN_MS);

  it("refuses a slot or an end slot that is no Find id", () => {
    const base = task("hunt-2.4")[0]!;
    const r = run([{ ...base, input: "760*{nosuch}" }, { ...base, to: "k:nosuch" }]);
    expect(r.rows).toEqual([]);
    expect(r.listed).toEqual([{ id: "hunt-2.4", why: "{nosuch} is no Find id" }, { id: "hunt-2.4", why: "{k:nosuch} is no Find id" }]);
  });

  it("maps a solve row, one with other settings as kind one, and a system's parts as one row", () => {
    expect(only(run(task("hunt-5.9")), "solve.yaml")).toEqual({ id: "hunt-5.9", eq: "x*exp(x)=1", var: "x", guess: "0.5", oracle: "lambertw(1)", expect: "0.56714329041", source: "oracle" });
    expect(only(run(task("hunt-5.6d")), "solve.yaml")).toMatchObject({ kind: "one", settings: { angle: "deg" }, expect: "30" });
    expect(only(run(tasks("hunt-5.11-a", "hunt-5.11-b")), "solve.yaml")).toEqual({ id: "hunt-5.11", kind: "system", eq: ["x^2+y^2=25", "y=x+1"], var: ["x", "y"], guess: ["2", "5"], oracle: "[F(3), F(4)]", expect: ["3", "4"], source: "derived" });
  }, SPAWN_MS);

  it("maps a solve-poly row to kind poly with a polyroots oracle", () => {
    expect(only(run(task("hunt-5.21")), "solve.yaml")).toEqual({ id: "hunt-5.21", kind: "poly", eq: "x^4-10*x^2+9=0", var: "x", oracle: "sortroots(mp.polyroots([1, 0, -10, 0, 9], extraprec=50))", expect: ["-3", "-1", "1", "3"], source: "oracle" });
  }, SPAWN_MS);

  it("maps a root's x and y to one function.yaml row, and an extremum's with its kind", () => {
    expect(only(run(tasks("hunt-6.1-a", "hunt-6.1-b")), "function.yaml")).toEqual({ id: "hunt-6.1", kind: "root", f: "x^3-2*x-5", x0: "2", lo: "-5", hi: "5", oracle: "[findroot(lambda x: x**3-2*x-5, 2), F(0)]", expect: ["2.09455148154", "0"], source: "oracle" });
    expect(only(run(tasks("hunt-6.2-a", "hunt-6.2-b")), "function.yaml")).toMatchObject({ id: "hunt-6.2", kind: "extremum", expect: ["1", "0.367879441171", "max"] });
  }, SPAWN_MS);

  it("maps an area between two curves", () => {
    expect(only(run(task("hunt-6.5")), "function.yaml")).toEqual({ id: "hunt-6.5", kind: "area", f: "x", g: "x^2", a: "0", b: "1", oracle: "F(1,6)", expect: "0.166666666667", source: "derived" });
  }, SPAWN_MS);

  it("names the view tasks that are no golden row", () => {
    const why = (id: string): string => {
      const r = run(task(id));
      expect(r.rows).toEqual([]);
      return r.listed[0]!.why;
    };
    expect(why("hunt-8.1")).toBe("no oracle (judged by eye or by the drawing read back)");
    expect(why("hunt-8.4")).toBe("a drawing (casback's: casback-known.yaml has no case form)");
    expect(why("hunt-2.33")).toBe("not a unit of the table (not reachable by keys)");
    expect(why("hunt-7.15")).toContain("R523");
    expect(why("hunt-5.12")).toBe("no oracle");
    expect(why("hunt-5.3")).toContain("dropped for time");
    expect(why("hunt-6.6-a")).toBe("no oracle");
    expect(why("hunt-6.13")).toBe("a refusal (function.yaml has no refusal form)");
    expect(why("hunt-6.16")).toContain("observed");
    expect(why("hunt-3.6")).toBe("a paste (an e2e path, for the next e2e package)");
  });

  it("skips what units.yaml, solve.yaml and function.yaml already hold", () => {
    // 2.43's line is G577's tp01 (no refusal any more); the others are the rows this converter wrote, so a second run adds nothing
    const r = run(tasks("hunt-2.43", "hunt-2.4", "hunt-5.9", "hunt-6.5"), readHeld(repo));
    expect(r.rows).toEqual([]);
    expect(r.listed).toEqual([
      { id: "hunt-2.43", why: "input and settings held by units.yaml:tp01" },
      { id: "hunt-2.4", why: "id held by units.yaml" },
      { id: "hunt-5.9", why: "id held by solve.yaml" },
      { id: "hunt-6.5", why: "id held by function.yaml" },
    ]);
  });
});
