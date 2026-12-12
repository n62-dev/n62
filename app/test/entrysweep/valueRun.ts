// SPDX-License-Identifier: GPL-3.0-or-later
// R954: the entry sweep's value runner (README.md, v1 v2 p1), for the gate spec's value chunks and the nightly script; the real
// engine (the rows must finish), the values on a Giac of the test's own (value.ts). A sequence's presses go through the keypad as
// R953's do (runner.ts pressOn), the picks as a finger does them (pickOn); no line check runs between the presses (R953's
// sequences do that). Then:
//   v   the boxes left empty get a digit each, and a line Enter accepts (the view's entry step, as runner.ts badLine reads it) is
//       read twice: the field's ascii-math (independent.ts) and the app's text as Enter sends it (input/entry.ts giacOfEntry in the
//       page, its chips by name); v1 compares the two; Enter, and v2 reads the new row's drawn input (its `data-latex`) the same way;
//   p1  the line after the pick, as the app sends it, against the frame with the row's value put in (value.ts pickValue).
// A value failure is not shrunk (each run takes seconds); its id is the whole sequence.
import type { Page } from "@playwright/test";
import { KEYCOPY, KEYPASTE, tap, tapTwice } from "../helpers.ts";
import { hasEmptyBox } from "./checks.ts";
import { pressName, type Press } from "./gen.ts";
import { seenOf, type Failure } from "./known.ts";
import { pressOn, reset } from "./runner.ts";
import { lineValue, pickValue, rowValue, type AppText, type Outcome, type Values } from "./value.ts";
import { PICK, type ValueSeq } from "./valueGen.ts";

/** The value checks. */
export const VALUE_CHECKS: ReadonlySet<string> = new Set(["v1", "v2", "p1"]);

/** The line now: its LaTeX, the field's ascii-math, and what Enter sends (the app's text and its chips by name), or why the
 *  view's entry step refuses it. */
interface LineNow {
  latex: string;
  ascii: string;
  app?: AppText;
  refused?: string;
}
const lineNow = (page: Page): Promise<LineNow> =>
  page.evaluate(async () => {
    const p = window.n62;
    const mf = p.entry.field;
    if (!mf) throw new Error("no field");
    const latex = mf.value;
    const ascii = mf.getValue("ascii-math");
    const m = (await (0, eval)('import("/src/input/parser.ts")')) as {
      loadEntry: () => Promise<{ giacOfEntry: (x: string, v: "home" | "cas", o: object) => { giac: string; defines?: string; named?: Record<string, { value: string }> } }>;
    };
    try {
      const e = (await m.loadEntry()).giacOfEntry(latex, p.session.view === "cas" ? "cas" : "home", { chips: p.entry.chips, names: p.session.userNames });
      if (e.defines) return { latex, ascii, refused: "it defines a function" };
      const names = Object.fromEntries(Object.entries(e.named ?? {}).map(([k, c]) => [`pasr_${k}`, c.value])); // (keyed by the k of pasr_<k>, R65)
      return { latex, ascii, app: { giac: e.giac, names } };
    } catch (err) {
      return { latex, ascii, refused: String(err) };
    }
  });

/** The newest row: its status, its drawn input (MathPrint's LaTeX) and its Giac text as its job sent it. */
const newestRow = (page: Page): Promise<{ status: string; drawn: string | null; giac: string | null } | null> =>
  page.evaluate(() => {
    const row = [...document.querySelectorAll("article.item[data-status]")].at(-1);
    const item = window.n62.session.items.at(-1);
    if (!row || !item) return null;
    return { status: row.getAttribute("data-status") ?? "", drawn: row.querySelector(".in [data-latex]")?.getAttribute("data-latex") ?? null, giac: item.giac ?? null };
  });

const idle = (page: Page): Promise<unknown> => page.waitForFunction(() => !window.n62.session.busy, undefined, { timeout: 15_000, polling: 20 }).catch(() => {});
/** The clipboard is read and written async and a Paste exposes no promise: 150 ms, then until two reads 100 ms apart agree. */
async function settled(page: Page): Promise<void> {
  await page.waitForTimeout(150);
  for (let i = 0, v = ""; i < 20; i++) {
    const now = await page.evaluate(() => window.n62.entry.value);
    if (i > 0 && now === v) return;
    v = now;
    await page.waitForTimeout(100);
  }
}

/** A pick of the newest row (valueGen.ts PICKS): its input lit and Enter (R832), its result tapped twice (R147), or its result lit,
 *  Copy (Shift + Select) and Paste (Shift + Deselect); for the last, what Copy wrote. */
async function pickOn(page: Page, action: string): Promise<string | undefined> {
  const row = page.locator("article.item[data-status]").last();
  let copied: string | undefined; // (Copy then Paste: what Copy wrote)
  if (action === "input") {
    await row.locator(".in").tap();
    await tap(page, ["enter"]);
  } else if (action === "result") await tapTwice(row.locator(".result"));
  else {
    await row.locator(".result").tap();
    await tap(page, KEYCOPY);
    await page.waitForTimeout(150);
    copied = await page.evaluate(() => navigator.clipboard.readText());
    await tap(page, KEYPASTE);
  }
  await settled(page);
  return copied;
}

/** A press; a pick gives what its Copy wrote. */
async function press(page: Page, p: Press): Promise<string | undefined> {
  if (p.key.startsWith(PICK)) return pickOn(page, p.key.slice(PICK.length));
  await pressOn(page, p);
  if (p.key === "enter") await idle(page);
  else if (pressName(p) === "shift+deselect" || pressName(p) === "shift+select") await settled(page);
  return undefined;
}

/** v: a digit in each box left empty (at most 6), the caret then at the line's end. */
async function fill(page: Page): Promise<void> {
  for (let i = 0; i < 6; i++) {
    const at = await page.evaluate(() => {
      const mf = window.n62.entry.field;
      if (!mf || !mf.value.includes("\\placeholder")) return false;
      mf.position = 0;
      mf.executeCommand("moveToNextPlaceholder");
      return true;
    });
    if (!at) break;
    await tap(page, [`d${(i % 9) + 1}`]);
  }
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldEnd"));
}

/** What a value run found: the outcome of each check it ran (by check), and the failures. */
export interface ValueTally {
  runs: number;
  /** Per check: how many passed, and why the rest were not read (reason → count). */
  passed: Record<string, number>;
  skipped: Record<string, Record<string, number>>;
  failures: Failure[];
}
export const emptyTally = (): ValueTally => ({ runs: 0, passed: {}, skipped: {}, failures: [] });

/** Run one value sequence; its outcomes go into `t`. */
export async function runValue(page: Page, v: Values, seq: ValueSeq, t: ValueTally): Promise<void> {
  t.runs++;
  await reset(page, seq);
  const note = (check: string, o: Outcome, before: string, after: string): boolean => {
    if ("ok" in o) t.passed[check] = (t.passed[check] ?? 0) + 1;
    else if ("skip" in o) {
      const s = (t.skipped[check] ??= {});
      const why = o.skip.replace(/: .*$/, ""); // (the reason without the line's own text, so like counts with like)
      s[why] = (s[why] ?? 0) + 1;
    } else {
      const h = { seq: seq.id, view: seq.view, entry: seq.entry, clip: seq.clip, check, index: seq.presses.length, detail: o.problem, before, after };
      t.failures.push({ ...h, shrunk: seq.presses, small: seenOf(h) });
    }
    return "ok" in o;
  };
  let copied: string | undefined;
  let beforePick = ""; // (p1: the line before its pick and right after it; R988: keys can follow the pick)
  let afterPick = "";
  for (const p of seq.presses) {
    const picks = p.key.startsWith(PICK);
    if (picks) beforePick = await page.evaluate(() => window.n62.entry.value);
    copied = (await press(page, p)) ?? copied;
    if (picks) afterPick = await page.evaluate(() => window.n62.entry.value);
  }
  if (seq.kind === "p1") {
    const items = await page.evaluate(() => window.n62.session.items.map((i) => ({ status: i.status, giac: i.giac ?? null })));
    const row = items[0];
    if (!row || row.status !== "done" || row.giac === null) return void note("p1", { skip: `the row did not finish: ${row?.status}` }, "", "");
    const now = await lineNow(page);
    // (Paste takes one number, docs/04 2.6: a CAS row's exact copy, `sqrt(2)`, is refused by design, the line as it was; a copy of the
    // box is F512's)
    if (afterPick === beforePick && copied !== undefined && !/placeholder/.test(copied) && !/^-?[\d.]+(?:E-?\d+)?$/.test(copied.trim()))
      return void note("p1", { skip: `Paste takes one number, not the copy: ${copied}` }, now.latex, "");
    if (afterPick === beforePick && now.app) return void note("p1", { problem: "the pick left the line as it was" }, now.latex, "");
    if (now.refused !== undefined || !now.app) {
      const said = await page.evaluate(() => document.querySelector('[data-testid="notice"]')?.textContent ?? null);
      return void note("p1", { problem: `the line after the pick is refused (${now.refused})${said ? `; the notice said "${said}"` : ""}` }, now.latex, "");
    }
    note("p1", pickValue(v, seq.frame as string, { giac: row.giac }, now.app), now.latex, now.app.giac);
    return;
  }
  await fill(page);
  const now = await lineNow(page);
  if (now.latex === "") return void note("v1", { skip: "an empty line" }, "", "");
  if (hasEmptyBox(now.latex) || now.refused !== undefined || !now.app) return void note("v1", { skip: `Enter refuses the line: ${now.refused ?? "an empty box"}` }, now.latex, "");
  const rowsBefore = await page.evaluate(() => window.n62.session.items.length);
  await tap(page, ["enter"]);
  await idle(page);
  if ((await page.evaluate(() => window.n62.session.items.length)) !== rowsBefore + 1) return void note("v1", { skip: "Enter made no row" }, now.latex, "");
  const row = await newestRow(page);
  const sent: AppText = row?.giac ? { giac: row.giac, names: now.app.names ?? {} } : now.app; // (as Enter sent it: the row's job's text)
  const v1 = lineValue(v, now.ascii, sent, now.latex, seq.comma === true);
  if (!note("v1", v1, now.latex, sent.giac) || !v1.app) return;
  if (!row?.drawn) return void note("v2", { skip: "the row draws no input" }, now.latex, "");
  note("v2", rowValue(v, row.drawn, v1.app, seq.comma === true), row.drawn, sent.giac);
}

/** Run the value sequences until `deadline`; the tally. */
export async function sweepValues(page: Page, v: Values, seqs: readonly ValueSeq[], deadline = Infinity, onFailure?: (f: Failure) => void): Promise<ValueTally> {
  const t = emptyTally();
  for (const seq of seqs) {
    if (performance.now() > deadline) break;
    const n = t.failures.length;
    await runValue(page, v, seq, t);
    for (const f of t.failures.slice(n)) onFailure?.(f);
  }
  return t;
}

/** The tally as one line per check (`v1: 12 passed, 30 not read (…)`), and the failures kind d first. */
export function tallyLines(t: ValueTally): string[] {
  const out: string[] = [];
  for (const check of VALUE_CHECKS) {
    const fails = t.failures.filter((f) => f.check === check);
    const kd = fails.filter((f) => f.detail.startsWith("kind d")).length;
    const sk = Object.entries(t.skipped[check] ?? {}).sort((a, b) => b[1] - a[1]);
    const nsk = sk.reduce((s, [, n]) => s + n, 0);
    out.push(`${check}: ${t.passed[check] ?? 0} passed, ${fails.length} failed (${kd} kind d), ${nsk} not read${nsk ? ` (${sk.map(([w, n]) => `${n} ${w}`).join("; ")})` : ""}`);
  }
  return out;
}
/** Kind d first (a silent wrong answer is the worst), then the rest in the order found. */
export const kindDFirst = <T extends Pick<Failure, "detail">>(fs: readonly T[]): T[] =>
  [...fs].sort((a, b) => Number(!a.detail.startsWith("kind d")) - Number(!b.detail.startsWith("kind d")));
