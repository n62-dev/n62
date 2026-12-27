// SPDX-License-Identifier: GPL-3.0-or-later
// R368: a Solve answer leaves one Home history row (apps/appRow.ts): the Solve app writes it on an answer (the equations
// that were on, the knowns, the answers with their marks and chips), the host puts it in Home's history through the unit
// view's put path, one per visit (a second answer in the visit takes its place), and counts `event:solve-row`; the
// exports (CSV, the session text, LaTeX, the work report) carry it, and a tap on it inserts the answer's chip.
import { describe, expect, it, vi } from "vitest";
import { FakeCalc } from "../../calc/fake.ts";
import { decimalFromString, ZERO_VALUE } from "../../engine/format.ts";
import { defaultHomeSettings } from "../../engine/homeEval.ts";
import type { SolveOutcome, ValueFacts } from "../../engine/types.ts";
import type { Chip } from "../../input/chips.ts";
import { ClipActions } from "../../clipboard/actions.svelte.ts";
import { sessionCsv, sessionLatex, sessionText } from "../../clipboard/text.ts";
import { workReport } from "../../clipboard/workReport.ts";
import { fakeKv } from "../../state/fakeKv.ts";
import { Session, type HistoryItem } from "../../state/session.svelte.ts";
import { appRowItem, type AppRow } from "../appRow.ts";
import type { AppShell } from "../shell.svelte.ts";
import { host, showView } from "../shellOpen.ts";
import { unitProduct } from "../../units/dims.ts";
import type { AppHost, AppInstance } from "../types.ts";
import { SolveApp } from "./app.svelte.ts";
import { answerIn } from "./withUnits.ts";

const root = (name: string, display: string, facts: ValueFacts = { exact: true, reliableDigits: null }): SolveOutcome["roots"][number] => ({
  name,
  result: { ok: true, display, value: { re: decimalFromString(display) ?? ZERO_VALUE, im: ZERO_VALUE }, full: display, facts, approximate: !facts.exact } as unknown as SolveOutcome["roots"][number]["result"],
});
const outcome = (roots: SolveOutcome["roots"], ok = true): SolveOutcome => ({ ok, roots, method: "solve" as SolveOutcome["method"], info: [], warn: false, ms: 1 });

/** Solve as the e2e: E1 V=I·R, I = 2, R = 4700, V selected; `next` the engine's answer. */
function solveApp(next: () => SolveOutcome): { app: SolveApp; rows: AppRow[] } {
  const rows: AppRow[] = [];
  const h = {
    calc: { ready: async () => undefined, solve: async () => next() },
    settings: { ...defaultHomeSettings, format: "std" },
    kv: { get: async () => undefined, set: async () => undefined },
    userNames: [],
    setEntry: () => undefined,
    appRow: (r: AppRow) => void rows.push(r),
  } as unknown as AppHost;
  const app = new SolveApp(h);
  app.define(0, "V=I\\cdot R");
  app.unknowns = ["V", "I", "R"];
  app.values = { V: "0", I: "2", R: "4700" };
  app.selected = "V";
  return { app, rows };
}

describe("R368: the Solve app writes its row on an answer", () => {
  it("a solve that ends with an answer: the equations, the knowns and the answer with its mark and chip", async () => {
    const { app, rows } = solveApp(() => outcome([root("V", "9400")]));
    await app.solve();
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toEqual({
      kind: "solve",
      equations: ["V=I\\cdot R"],
      knowns: [{ name: "I", value: "2", mark: "=" }, { name: "R", value: "4700", mark: "=" }],
      answers: [{ name: "V", value: "9400", mark: "=", chip: { value: "9400", exact: true } }],
    });
  });
  it("an inexact answer is ≈, a warned one ⚠, each with the chip To Home inserts", async () => {
    const { app, rows } = solveApp(() => outcome([root("V", "0.333333333333", { exact: false, reliableDigits: 15 })]));
    await app.solve();
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    const a = (rows[0] as Extract<AppRow, { kind: "solve" }>).answers[0]!;
    expect([a.value, a.mark, a.chip.exact, a.chip.reliableDigits]).toEqual(["0.333333333333", "≈", false, 15]);
    const chips: Chip[] = [];
    (app as unknown as { host: AppHost }).host.toHome = (_s, c) => void chips.push(c);
    await app.toHome("V");
    expect(chips[0]).toEqual(a.chip); // the row's chip is the one To Home puts on the line
  });
  it("a failed solve writes no row", async () => {
    const { app, rows } = solveApp(() => outcome([], false));
    await app.solve();
    await new Promise((r) => setTimeout(r, 20));
    expect(rows).toHaveLength(0);
  });
});

/** A shell as the host reads it: the session, and what showView touches. */
function shellOf(session: Session): AppShell {
  return { session, homeLine: true, view: "symb", entryBase: "", entry: { value: "", clear() {} }, save() {} } as unknown as AppShell;
}
const row = (value: string): AppRow => ({
  kind: "solve",
  equations: ["V=I\\cdot R"],
  knowns: [{ name: "I", value: "2", mark: "=" }, { name: "R", value: "4700", mark: "=" }],
  answers: [{ name: "V", value, mark: "=", chip: { value, exact: true } }],
});
const app = { show() {} } as unknown as AppInstance;

describe("R368: the host puts one row per visit and counts it", () => {
  it("a second answer in the same visit takes the row's place; the next visit adds one; event:solve-row each time", async () => {
    const session = new Session(new FakeCalc(), fakeKv());
    const s = shellOf(session);
    const h = host(s);
    showView(s, app, "num"); // a visit: Home → Solve
    h.appRow?.(row("9400"));
    h.appRow?.(row("9500"));
    await vi.waitFor(() => expect(session.home.at(-1)?.text).toBe("V = 9500"));
    expect(session.home).toHaveLength(1);
    (s as unknown as { homeLine: boolean }).homeLine = true; // back on Home (AppShell.close)
    showView(s, app, "num");
    h.appRow?.(row("9600"));
    await vi.waitFor(() => expect(session.home).toHaveLength(2));
    expect(session.home.map((i) => i.text)).toEqual(["V = 9500", "V = 9600"]);
    expect(session.home[0]?.app).toEqual(row("9500"));
    const taps = await session.taps.load();
    await vi.waitFor(() => expect(taps?.counts.keys["event:solve-row"]).toBe(3));
    expect(taps?.counts.presses).toBe(0); // an event, no press
  });
  // R521f1 (solve.spec.ts R56b's flake): the row landed after a line entered at Home while its chunk loaded
  it("a line entered at Home before the row is put stays below it, so the last row is the user's", async () => {
    const session = new Session(new FakeCalc(), fakeKv());
    const s = shellOf(session);
    const line = (text: string): HistoryItem => ({ id: session.newId(), view: "home", latex: text, status: "done", resultLatex: text, text, approximate: false, full: text, fullExact: true, startedAt: 0 });
    session.home.push(line("1"));
    showView(s, app, "num");
    const h = host(s);
    h.appRow?.(row("9400"));
    session.home.push(line("9"));
    await vi.waitFor(() => expect(session.home).toHaveLength(3));
    expect(session.home.map((i) => i.text)).toEqual(["1", "V = 9400", "9"]);
    h.appRow?.(row("9500")); // the same visit's next answer takes the row's place
    await vi.waitFor(() => expect(session.home.map((i) => i.text)).toEqual(["1", "V = 9500", "9"]));
  });
  it("the place is the answer's, also while Solve still fetches the answer's digits", async () => {
    const session = new Session(new FakeCalc(), fakeKv());
    const s = shellOf(session);
    const { app: solve } = solveApp(() => outcome([root("V", "9400")]));
    showView(s, app, "num");
    const h = host(s);
    Object.assign((solve as unknown as { host: AppHost }).host, { appRow: h.appRow, rowPlace: h.rowPlace });
    let settle = (): void => undefined;
    (solve as unknown as { keepFull(): Promise<void> }).keepFull = () => new Promise<void>((r) => (settle = r)).then(() => void (solve.copies = { V: "9400" }));
    await solve.solve();
    session.home.push({ id: session.newId(), view: "home", latex: "9", status: "done", resultLatex: "9", text: "9", approximate: false, full: "9", fullExact: true, startedAt: 0 });
    settle();
    await vi.waitFor(() => expect(session.home).toHaveLength(2));
    expect(session.home.map((i) => i.text)).toEqual(["V ≈ 9400", "9"]); // ≈: the held digits here come without facts
  });
  // R521f1: a known's or an answer's unit text over 40 characters made the check refuse the whole row
  it("a row with a unit of 16 tokens is put, saved and restored whole", async () => {
    const tokens = Array.from({ length: 16 }, (_, i) => ({ prefix: "da", unit: "gal_US", power: `-${i + 1}/7` }));
    const unit = unitProduct(tokens.map((t) => [`da${t.unit}`, t.power]));
    expect(unit.length).toBeGreaterThan(200);
    const long = row("9400") as Extract<AppRow, { kind: "solve" }>;
    long.knowns[0]!.unit = unit;
    long.answers[0]!.unit = unit;
    const kv = fakeKv([], { cloneReads: true });
    const session = new Session(new FakeCalc(), kv);
    await session.restoreHistory();
    const s = shellOf(session);
    showView(s, app, "num");
    host(s).appRow?.(long);
    await vi.waitFor(() => expect(session.home).toHaveLength(1));
    session.flushHistory();
    await vi.waitFor(() => expect(kv.writes).toContain("history"));
    const next = new Session(new FakeCalc(), kv);
    await next.restoreHistory();
    expect(next.home.map((i) => i.app)).toEqual([long]);
  });
  it("the row is never Ans, never picked: Home's last result stays Ans", async () => {
    const session = new Session(new FakeCalc(), fakeKv());
    session.home.push({ id: 1, view: "home", latex: "2", status: "done", resultLatex: "2", text: "2", approximate: false, full: "2", fullExact: true, startedAt: 0 });
    const s = shellOf(session);
    showView(s, app, "num");
    host(s).appRow?.(row("9400"));
    await vi.waitFor(() => expect(session.home).toHaveLength(2));
    expect(session.lastChip("home")).toEqual({ value: "2", exact: true });
  });
});

describe("R368: a tap on the row inserts its answer's chip; the exports carry it", () => {
  const settings = { digits: 12, angle: "rad" as const, format: "std" as const, decimalMark: "point" as const };
  const ctx = { format: "std" as const, digits: 12, fixDecimals: 4, angle: "rad" as const, groupSep: "thin" as const };
  const item = async (): Promise<Session> => {
    const session = new Session(new FakeCalc(), fakeKv());
    const s = shellOf(session);
    showView(s, app, "num");
    host(s).appRow?.(row("9400"));
    await vi.waitFor(() => expect(session.home).toHaveLength(1));
    return session;
  };

  it("a tap inserts the chip To Home would (ClipActions.insertResult)", async () => {
    const session = await item();
    const put: [string, Chip][] = [];
    const entry = { insertResult: (shown: string, chip: Chip) => void put.push([shown, chip]) };
    const clip = new ClipActions(session, {} as never, entry as never, {} as never);
    clip.insertResult(session.home[0]!);
    expect(put).toEqual([["9400", { value: "9400", exact: true }]]);
  });
  it("Export › CSV: one line per answer, its mark", async () => {
    const session = await item();
    const csv = sessionCsv(session.home, {}, ctx);
    expect(csv.split("\r\n")[1]).toBe('"V=I· R | I = 2, R = 4700 ⇒ V",9400,=,,'); // quoted: the input holds the separator
  });
  it("the session text and the LaTeX export", async () => {
    const session = await item();
    expect(sessionText(session.home, {}, ctx)).toBe("V=I· R | I = 2, R = 4700 ⇒ V = 9400");
    expect(sessionLatex(session.home, {}, ctx, "v")).toContain("V=I\\cdot R\\quad\\mid\\quad I=2,\\ R=4700 &\\Rightarrow V=9400");
  });
  it("the work report: the request as its input, the answer with its mark as its value", async () => {
    const session = await item();
    const look = { settings, decimalComma: false, display: (i: typeof session.home[number]) => ({ text: i.text }), mark: () => null, input: (i: typeof session.home[number]) => i.latex };
    const md = workReport(session.home, look, { version: "v", now: new Date(2026, 11, 7), view: "home" });
    expect(md).toContain("- Input: `V=I· R | I = 2, R = 4700`");
    expect(md).toContain("- Value: `V = 9400`");
  });
});

describe("R368f1: each known keeps the mark Num showed it with", () => {
  /** E1 X^2=2 solved for X (inexact, or warned: 5 digits confirmed of 12 shown), then E1 Y=2·X solved for Y. */
  async function twoSolves(xFacts: ValueFacts): Promise<AppRow[]> {
    let next = outcome([root("X", "1.41421356237", xFacts)]);
    const { app, rows } = solveApp(() => next);
    app.define(0, "X^2=2");
    app.unknowns = ["X"];
    app.values = { X: "1" };
    app.selected = "X";
    await app.solve();
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    app.define(0, "Y=2\\cdot X");
    app.unknowns = ["Y", "X"];
    app.selectUnknown("Y");
    next = outcome([root("Y", "2.82842712474", { exact: false, reliableDigits: 15 })]);
    await app.solve();
    await vi.waitFor(() => expect(rows).toHaveLength(2));
    return rows;
  }
  it("a typed known is =, an inexact answer used as a known ≈, a warned one ⚠", async () => {
    const { app, rows } = solveApp(() => outcome([root("V", "9400")]));
    await app.solve();
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect((rows[0] as Extract<AppRow, { kind: "solve" }>).knowns.map((k) => k.mark)).toEqual(["=", "="]);
    const inexact = await twoSolves({ exact: false, reliableDigits: 15 });
    expect((inexact[1] as Extract<AppRow, { kind: "solve" }>).knowns).toEqual([{ name: "X", value: "1.41421356237", mark: "≈" }]);
    const warned = await twoSolves({ exact: false, reliableDigits: 5 });
    expect((warned[1] as Extract<AppRow, { kind: "solve" }>).knowns).toEqual([{ name: "X", value: "1.41421356237", mark: "⚠" }]);
  });
  it("an exact known whose written decimal is rounded is ≈ (R = 2π·50, an exact 1/3 copy); a typed 2 stays =", async () => {
    const knownsOf = (rs: AppRow[]) => (rs[0] as Extract<AppRow, { kind: "solve" }>).knowns;
    const pi = solveApp(() => outcome([root("V", "628.318530718", { exact: false, reliableDigits: 15 })]));
    pi.app.values = { ...pi.app.values, R: "314.159265359" };
    pi.app.entered = { R: { text: "2*pi*50", facts: { exact: true, reliableDigits: null }, decimal: "314.1592653589793238462643383279502884197" } };
    await pi.app.solve();
    await vi.waitFor(() => expect(pi.rows).toHaveLength(1));
    expect(knownsOf(pi.rows)).toEqual([{ name: "I", value: "2", mark: "=" }, { name: "R", value: "314.159265359", mark: "≈" }]);
    const third = solveApp(() => outcome([root("V", "0.666666666667", { exact: false, reliableDigits: 15 })]));
    third.app.values = { ...third.app.values, R: "0.333333333333" };
    third.app.copies = { R: `0.${"3".repeat(40)}` };
    third.app.confirmed = { R: "exact" };
    await third.app.solve();
    await vi.waitFor(() => expect(third.rows).toHaveLength(1));
    expect(knownsOf(third.rows)).toEqual([{ name: "I", value: "2", mark: "=" }, { name: "R", value: "0.333333333333", mark: "≈" }]);
  });
  it("a known typed as 4÷2 (exact, entered through Home's path) is =: its kept decimal is the value written", async () => {
    const a = solveApp(() => outcome([root("V", "9400")]));
    a.app.entered = { I: { text: "4/2", facts: { exact: true, reliableDigits: null }, decimal: "2" } };
    await a.app.solve();
    await vi.waitFor(() => expect(a.rows).toHaveLength(1));
    expect((a.rows[0] as Extract<AppRow, { kind: "solve" }>).knowns).toEqual([{ name: "I", value: "2", mark: "=" }, { name: "R", value: "4700", mark: "=" }]);
  });
  it("an exact answer whose written decimal is rounded is ≈ too (a 17-digit integer; 9400 stays =, above)", async () => {
    const big = { ...root("V", "1.23456789012E16") };
    big.result = { ...big.result, full: "12345678901234567" } as typeof big.result;
    const a = solveApp(() => outcome([big]));
    await a.app.solve();
    await vi.waitFor(() => expect(a.rows).toHaveLength(1));
    const ans = (a.rows[0] as Extract<AppRow, { kind: "solve" }>).answers[0];
    expect([ans?.value, ans?.mark, ans?.chip.exact]).toEqual(["1.23456789012E16", "≈", true]);
  });
  it("Polynomial roots records only the equation it solves (the first on)", async () => {
    const { app, rows } = solveApp(() => outcome([root("X", "-1")]));
    app.define(0, "X^2+2X+1=0");
    app.define(1, "Y=X+1");
    app.slots.enabled[1] = true;
    app.unknowns = ["X", "Y"];
    app.values = { X: "0", Y: "0" };
    app.selected = "X";
    expect(app.active).toHaveLength(2);
    await app.polyRoots();
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect((rows[0] as Extract<AppRow, { kind: "solve" }>).equations).toEqual(["X^2+2X+1=0"]);
  });
});

describe("F595: Polynomial roots puts its one real root on the value line", () => {
  // x^5 − x − 1 = 0 from the guess 3: one real root, 1.16730397826141868… (mpmath polyroots, solve.yaml f595-poly-quintic-x).
  it("the line holds the root, not the guess, and Enter keeps it with every digit", async () => {
    const full = "1.16730397826141868425604589985";
    const x = root("x", "1.16730397826", { exact: false, reliableDigits: 30 });
    x.result = { ...x.result, full } as typeof x.result;
    const { app } = solveApp(() => outcome([x]));
    let line = "";
    (app as unknown as { host: AppHost }).host.setEntry = (latex) => void (line = latex);
    app.define(0, "x^5-x-1=0");
    app.unknowns = ["x"];
    app.values = { x: "3" };
    app.selectUnknown("x");
    expect(line).toBe("3");
    await app.polyRoots();
    expect(line).toBe("1.16730397826");
    app.enter("num", line);
    expect(app.value("x")).toBe("1.16730397826");
    expect(await app.fullOf("x")).toBe(full);
  });
});

describe("R368f1: under the decimal comma the screen draws the row as the exports write it", () => {
  const two: AppRow = {
    kind: "solve",
    equations: ["X+Y=1", "X-Y=0.2"],
    knowns: [{ name: "Z", value: "0.5", mark: "≈" }],
    answers: [
      { name: "X", value: "0.6", mark: "≈", chip: { value: "0.6", exact: false, reliableDigits: 15 } },
      { name: "Y", value: "0.4", mark: "≈", chip: { value: "0.4", exact: false, reliableDigits: 15 } },
    ],
  };
  it("the result as the CSV's answers, the input's known in the decimal mark as the CSV's input", async () => {
    await import("../../state/displayMode.ts"); // the draw chunk, as the start loads it (it loads the row's drawing)
    const session = new Session(new FakeCalc(), fakeKv());
    await vi.waitFor(() => expect(session.input({ ...appRowItem(two), id: 1 } as HistoryItem)).toContain("\\approx"));
    session.settings.decimalMark = "comma";
    session.home.push({ ...appRowItem(two), id: 1, uid: "r-1", angle: "rad", digits: 12 } as HistoryItem); // as the put path writes it
    const item = session.home[0]!;
    const csv = sessionCsv(session.home, { decimalComma: true }, session.displayContext()).split("\r\n").slice(1).filter((l) => l !== "");
    const cells = csv.map((l) => /^"(.*) ⇒ (\S+)";([^;]*);([^;]*);;$/.exec(l));
    expect(cells.map((m) => m && `${m[2]} ${m[4]} ${m[3]}`)).toEqual(["X ≈ 0,6", "Y ≈ 0,4"]);
    expect(session.display(item).text).toBe("X ≈ 0,6; Y ≈ 0,4");
    expect(session.display(item, true).latex).toBe("X\\approx 0{,}6;\\ Y\\approx 0{,}4");
    expect(session.input(item)).toMatch(/Z.*0\{,\}5$/); // the known in the decimal mark (was Z=0.5, the point)
    expect(cells[0]?.[1]).toBe("X+Y=1; X-Y=0.2 | Z ≈ 0,5");
    expect(session.input(item)).toBe("X+Y=1;\\ X-Y=0.2\\quad\\mid\\quad Z\\approx 0{,}5"); // with its mark, as the CSV's
  });
});

describe("R368f1: a row the check refuses is counted, never silent", () => {
  it("event:solve-row-refused, and no row", async () => {
    const session = new Session(new FakeCalc(), fakeKv());
    const s = shellOf(session);
    showView(s, app, "num");
    host(s).appRow?.({ ...row("9400"), knowns: [{ name: "1I", value: "2", mark: "=" }] } as AppRow);
    const taps = await session.taps.load();
    await vi.waitFor(() => expect(taps?.counts.keys["event:solve-row-refused"]).toBe(1));
    expect(session.home).toHaveLength(0);
  });
});

// R1070: the engine's exact facts stay with a whole number only, and only while no stored value behind a function is inexact.
describe("R1070: exact facts of a root", () => {
  it("an answer re-prefixed to a fraction of itself loses them (5400 m → 5.4 km); to a whole number keeps them", () => {
    const unit = { name: "s", dimension: "m1", scale: { text: "m", factor: "1" }, shown: { text: "m", factor: "1", prefix: true as const }, factor: "1" };
    const at = (v: string) => answerIn(unit, root("s", v).result, 12);
    expect([at("5400").result.display, at("5400").result.facts.exact]).toEqual(["5.4", false]);
    expect([at("5000").result.display, at("5000").result.facts.exact]).toEqual(["5", true]);
  });
  it("a call to a user function while a stored value is inexact: the root is ≈; an exact store keeps =", async () => {
    for (const [facts, mark] of [[{ exact: false, reliableDigits: 12 }, "≈"], [undefined, "="]] as const) {
      const { app, rows } = solveApp(() => outcome([root("x", "2")]));
      (app as unknown as { host: { userNames: unknown[] } }).host.userNames = [{ name: "p", kind: "fn" }, { name: "a", kind: "var", ...(facts ? { facts } : {}) }];
      app.define(0, "p\\left(x\\right)=3");
      app.unknowns = ["x"];
      app.selected = "x";
      await app.solve();
      await vi.waitFor(() => expect(rows).toHaveLength(1));
      expect((rows[0] as Extract<AppRow, { kind: "solve" }>).answers[0]!.mark).toBe(mark);
    }
  });
});
