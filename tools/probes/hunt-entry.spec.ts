// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's S96 probe (2026-12-07): the entry-field hunt. Every route a user has to fractions, powers, roots, brackets,
// matrices and lists, units and ±: the keypad keys (spec/keyboard.yaml ids), the Tmpl cells, the hardware keyboard, Paste;
// then ◀ ▶ ▲ ▼ through the result, ⌫ and Enter at every caret stop. Prints PROBE lines; asserts nothing.
// Copy into app/test/ and run there (one describe at a time with -g):
// `PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test test/hunt-entry.spec.ts --project=chromium-phone --no-deps --reporter=line`
// A step is one token of a case's `keys`: a key id (`d1`, `frac`, `shift`), `t:<cell>` (Tmpl, then the palette cell),
// `hw:<text>` (typed on the hardware keyboard), `kb:<Key>` (one hardware key, KeyboardEvent.key), `clip:<text>` (the
// clipboard), `spaste` (a system paste), `pick` (the last row's result tapped, then Enter), `@cas` / `@home`.
import { test, type Page } from "@playwright/test";
import { flick, open, setClipboard, systemPaste, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(Number(process.env["S96_T"] ?? 600_000));

export interface Case { name: string; keys: string; view?: "home" | "cas"; group?: string; enter?: boolean }
interface Snap { v: string; pos: number; last: number; sel: string }

const snap = (page: Page): Promise<Snap> =>
  page.evaluate(() => {
    const f = window.n62.entry.field;
    const r = f?.selection.ranges[0];
    return { v: window.n62.entry.value, pos: f?.position ?? -1, last: f?.lastOffset ?? -1, sel: r && r[0] !== r[1] ? `${r[0]}-${r[1]}` : "" };
  });
const count = (page: Page): Promise<number> =>
  page.evaluate(() => { const s = window.n62.session; return s.busy ? -1 : (s.view === "home" ? s.home : s.cas).length; });
/** The newest row of the view: its input, Giac text (the parser's, in the page), status, text and mark. */
async function lastRow(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const s = window.n62.session;
    const list = s.view === "home" ? s.home : s.cas;
    const it = list[list.length - 1];
    if (!it) return "no row";
    const m = (await import(/* @vite-ignore */ "/src/input/entry.ts")) as typeof import("../../app/src/input/entry.ts");
    let g = "?";
    try { g = m.giacOfEntry(it.latex, s.view === "cas" ? "cas" : "home", { chips: it.chips ?? {} }).giac; } catch (e) { g = `THROWS ${String(e)}`; }
    const mark = document.querySelector('article.item[data-status]:last-of-type [data-testid="mark"]');
    return `${it.status} «${it.text}» ${it.approximate ? "≈" : "="}${mark ? `[${mark.getAttribute("data-mark")}]` : ""} | in ${it.latex} | giac ${g}`;
  });
}
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => !window.n62.session.busy, undefined, { timeout: 20_000 }).catch(() => {});
}
async function notice(page: Page): Promise<string> {
  const t = await page.locator('[role="status"], [data-testid="notice"], .toast').allTextContents().catch(() => []);
  return t.map((x) => x.trim()).filter(Boolean).join(" / ").slice(0, 160);
}

export async function ready(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 30_000 });
}
async function reset(page: Page, view: "home" | "cas"): Promise<void> {
  const now = await page.evaluate(() => window.n62.session.view);
  if (now !== view) await tap(page, [view === "cas" ? "@cas" : "@home"]);
  await page.evaluate(() => { window.n62.entry.clear(); window.n62.entry.focus(); });
  await page.waitForTimeout(60);
}
async function step(page: Page, k: string): Promise<void> {
  if (k.startsWith("t:")) {
    await tap(page, ["tmpl"]);
    const menu = page.getByTestId("menu");
    await menu.locator(`[data-id="${k.slice(2)}"]`).tap({ timeout: 3000 });
    await menu.waitFor({ state: "hidden", timeout: 3000 }).catch(() => {});
  } else if (k.startsWith("hw:")) {
    await page.evaluate(() => window.n62.entry.focus());
    await page.keyboard.type(k.slice(3));
  } else if (k.startsWith("kb:")) {
    await page.evaluate(() => window.n62.entry.focus());
    await page.keyboard.press(k.slice(3));
  } else if (k.startsWith("clip:")) await setClipboard(page, k.slice(5).replace(/\\t/g, "\t").replace(/\\n/g, "\n"));
  else if (k === "spaste") await systemPaste(page);
  else if (k === "pick") {
    await page.locator("article.item[data-status] .result").last().tap();
    await tap(page, ["enter"]);
  } else if (k.startsWith("L:")) await page.evaluate((l) => window.n62.entry.set(l), k.slice(2));
  else await tap(page, [k]);
  await page.waitForTimeout(25);
}
async function steps(page: Page, keys: string): Promise<void> {
  for (const k of keys.split(" ").filter(Boolean)) await step(page, k);
}
/** Run a case: the keys, the line and caret, then Enter (unless the keys end with one) and the row it made. */
export async function run(page: Page, c: Case, out: Map<string, string[]>): Promise<string> {
  await reset(page, c.view ?? "home");
  const n0 = await count(page);
  await steps(page, c.keys);
  const s = await snap(page);
  let got = "";
  if (c.enter !== false) {
    const n = await count(page);
    if (!c.keys.trim().endsWith("enter") && !c.keys.trim().endsWith("kb:Enter")) await tap(page, ["enter"]);
    await settle(page);
    const n2 = await count(page);
    got = n2 > Math.max(n, n0) || (c.keys.trim().endsWith("enter") && n2 > n0) ? await lastRow(page) : `NO ROW; line now ${(await snap(page)).v} ${await notice(page)}`;
  }
  const line = `PROBE | ${c.view ?? "home"} | ${c.name} | ${c.keys} | line ${s.v} @${s.pos}/${s.last}${s.sel ? ` sel ${s.sel}` : ""} | → ${got}`;
  console.log(line);
  if (c.group) out.set(c.group, [...(out.get(c.group) ?? []), `${c.name}: ${got.replace(/ \| in .*?\| giac/, " | giac")}`]);
  return got;
}
export function groups(out: Map<string, string[]>): void {
  for (const [g, rows] of out) {
    const res = rows.map((r) => r.replace(/^[^:]*: /, "").replace(/ \| giac.*$/, ""));
    const same = res.every((r) => r === res[0]);
    console.log(`GROUP | ${g} | ${same ? "same" : "DIFFER"} | ${rows.join(" || ")}`);
  }
}

/** The caret stops of a line, by ▶ from ⇤; then at each stop: ◀ back, ▲, ▼, ⌫ and Enter (the line set afresh each time). */
export async function walk(page: Page, view: "home" | "cas", keys: string, opts: { enter?: boolean; bksp?: boolean } = {}): Promise<void> {
  await reset(page, view);
  await steps(page, keys);
  const base = await snap(page);
  const latex = base.v;
  const build = async (i: number): Promise<void> => {
    await reset(page, view);
    await steps(page, keys);
    await tap(page, ["shift", "undo"]); // ⇤
    for (let j = 0; j < i; j++) await tap(page, ["right"]);
  };
  await build(0);
  const stops: number[] = [(await snap(page)).pos];
  for (let j = 0; j < 40; j++) {
    await tap(page, ["right"]);
    const p = (await snap(page)).pos;
    if (p === stops[stops.length - 1]) break;
    stops.push(p);
  }
  // ◀ from the end
  const back: number[] = [(await snap(page)).pos];
  for (let j = 0; j < 40; j++) {
    await tap(page, ["left"]);
    const p = (await snap(page)).pos;
    if (p === back[back.length - 1]) break;
    back.push(p);
  }
  console.log(`WALK | ${view} | ${keys} | line ${latex} last ${base.last} | ▶ ${stops.join(",")} | ◀ ${back.join(",")}${stops.slice().reverse().join(",") === back.join(",") ? "" : " | ASYM"}`);
  for (let i = 0; i < stops.length; i++) {
    const parts: string[] = [];
    if (opts.bksp !== false) {
      await build(i);
      await tap(page, ["bksp"]);
      const b = await snap(page);
      parts.push(`⌫ ${b.v === latex && !b.sel ? "DEAD" : b.v}${b.sel ? ` sel ${b.sel}` : ""} @${b.pos}`);
    }
    await build(i);
    await tap(page, ["up"]);
    const u = (await snap(page)).pos;
    await build(i);
    await tap(page, ["down"]);
    const d = (await snap(page)).pos;
    parts.push(`▲ ${u} ▼ ${d}`);
    if (opts.enter !== false) {
      await build(i);
      const n = await count(page);
      await tap(page, ["enter"]);
      await settle(page);
      parts.push((await count(page)) > n ? `⏎ ${(await lastRow(page)).replace(/ \| in .*$/, "")}` : `⏎ NO ROW ${(await snap(page)).v}`);
    }
    console.log(`STOP | ${keys} | ${i}@${stops[i]} | ${parts.join(" | ")}`);
  }
}

// ---------------------------------------------------------------- the cases
const out = new Map<string, string[]>();

const FRAC: Case[] = [
  { name: "a/b key", keys: "d1 frac d3", group: "1/3" },
  { name: "÷ key", keys: "d1 div d3", group: "1/3" },
  { name: "hw /", keys: "hw:1/3", group: "1/3" },
  { name: "Tmpl frac", keys: "t:frac d1 down d3", group: "1/3" },
  { name: "Tmpl frac ▶", keys: "t:frac d1 right d3", group: "1/3" },
  { name: "paste 1/3", keys: "clip:1/3 shift deselect", group: "1/3" },
  { name: "system paste 1/3", keys: "clip:1/3 spaste", group: "1/3" },
  { name: "1/3 cas", keys: "d1 frac d3", view: "cas", group: "1/3 cas" },
  { name: "hw 1/3 cas", keys: "hw:1/3", view: "cas", group: "1/3 cas" },
  { name: "mixed 2 3/4", keys: "d2 t:mixed d3 down d4", group: "2.75" },
  { name: "mixed empty whole", keys: "t:mixed d3 down d4", group: "0.75" },
  { name: "3/4 typed", keys: "d3 div d4", group: "0.75" },
  { name: "mixed then ▶ +1", keys: "d2 t:mixed d3 down d4 right add d1", group: "3.75" },
  { name: "2+3/4+1", keys: "d2 add d3 div d4 right add d1", group: "3.75" },
  { name: "frac in power 2^(1/2)", keys: "d2 pow d1 frac d2", group: "sqrt2" },
  { name: "hw 2^(1/2)", keys: "hw:2^(1/2)", group: "sqrt2" },
  { name: "hw 2^1/2", keys: "hw:2^1/2" },
  { name: "√2 key", keys: "shift sq d2", group: "sqrt2" },
  { name: "frac in root √(1/4)", keys: "shift sq d1 frac d4", group: "0.5" },
  { name: "frac in frac (1/2)/(3/4)", keys: "d1 frac d2 right frac d3 frac d4", group: "2/3" },
  { name: "Tmpl frac nested", keys: "t:frac d1 frac d2 down d3 frac d4", group: "2/3" },
  { name: "hw (1/2)/(3/4)", keys: "hw:(1/2)/(3/4)", group: "2/3" },
  { name: "frac of a selection 1+2 sel ÷", keys: "d1 add d2 select select frac d3" },
  { name: "frac of a bracket (1+2)/3", keys: "paren d1 add d2 right frac d3", group: "1" },
  { name: "1+2 ÷3 after +", keys: "d1 add d2 div d3", group: "5/3" },
  { name: "empty denominator Enter", keys: "d1 frac" },
  { name: "empty numerator Enter", keys: "frac d3" },
  { name: "frac then ⌫⌫", keys: "d1 frac bksp" },
  { name: "frac then ⌫⌫⌫", keys: "d1 frac bksp bksp" },
  { name: "1/3 ⌫ in denominator retype", keys: "d1 frac d3 bksp d4", group: "1/4" },
  { name: "1/3 ◀ ⌫ (into num)", keys: "d1 frac d3 left left bksp" },
  { name: "Ans in frac: 6 Enter then ÷ 3", keys: "d6 enter div d3", group: "2 from ans" },
  { name: "Ans pick into frac", keys: "d6 enter frac pick" },
  { name: "result chip as numerator", keys: "d6 enter pick frac d3", group: "2 from ans" },
  { name: "hw 6 Enter then /3", keys: "hw:6 kb:Enter hw:/3", group: "2 from ans" },
];
const POW: Case[] = [
  { name: "x² key", keys: "d3 sq", group: "9" },
  { name: "xʸ 3^2", keys: "d3 pow d2", group: "9" },
  { name: "hw 3^2", keys: "hw:3^2", group: "9" },
  { name: "Tmpl power", keys: "t:power d3 right d2", group: "9" },
  { name: "Tmpl power ▼", keys: "t:power d3 up d2" },
  { name: "neg exp 2^-1", keys: "d2 pow neg d1", group: "0.5" },
  { name: "x⁻¹ key", keys: "d2 shift div", group: "0.5" },
  { name: "hw 2^-1", keys: "hw:2^-1", group: "0.5" },
  { name: "frac exp 8^(1/3)", keys: "d8 pow d1 frac d3", group: "2" },
  { name: "hw 8^(1/3)", keys: "hw:8^(1/3)", group: "2" },
  { name: "ⁿ√ 3 of 8", keys: "shift pow d3 right d8", group: "2" },
  { name: "power of a bracket (1+2)^2", keys: "paren d1 add d2 right sq", group: "9b" },
  { name: "hw (1+2)^2", keys: "hw:(1+2)^2", group: "9b" },
  { name: "(1+2) xʸ 2", keys: "paren d1 add d2 right pow d2", group: "9b" },
  { name: "1+2 sel x²", keys: "d1 add d2 select select sq" },
  { name: "e^ key", keys: "shift ln d1", group: "e" },
  { name: "hw e^1", keys: "hw:e^1", group: "e" },
  { name: "hw exp(1)", keys: "hw:exp(1)", group: "e" },
  { name: "10^ key", keys: "shift log d3", group: "1000" },
  { name: "hw 10^3", keys: "hw:10^3", group: "1000" },
  { name: "ᴇ 1ᴇ3", keys: "d1 emark d3", group: "1000" },
  { name: "2·10^3 key", keys: "d2 shift log d3", group: "2000" },
  { name: "2ᴇ3", keys: "d2 emark d3", group: "2000" },
  { name: "power tower 2^3^2", keys: "d2 pow d3 pow d2", group: "512" },
  { name: "hw 2^3^2", keys: "hw:2^3^2", group: "512" },
  { name: "(2^3)^2 via ▶", keys: "d2 pow d3 right sq", group: "64" },
  { name: "x² of x²", keys: "d3 sq sq", group: "81" },
  { name: "-3² (neg first)", keys: "neg d3 sq", group: "-9" },
  { name: "hw -3^2", keys: "hw:-3^2", group: "-9" },
  { name: "empty exponent Enter", keys: "d2 pow" },
  { name: "empty base pow", keys: "pow d2" },
  { name: "sq on empty line (Ans)", keys: "d5 enter sq", group: "25" },
  { name: "x^ then ⌫", keys: "d2 pow bksp" },
  { name: "x^3 ⌫ ⌫", keys: "d2 pow d3 bksp bksp" },
  { name: "2^3 ◀◀ 5 (into base)", keys: "d2 pow d3 left left d5" },
  { name: "subscript _", keys: "hw:x_1" },
  { name: "Shift+space _", keys: "d2 shift space d1" },
  { name: "sin² hw", keys: "hw:sin(2)^2" },
  { name: "sin key then x²", keys: "sin d2 right sq" },
  { name: "power after function name hw", keys: "hw:sin^2(2)" },
];
const ROOT: Case[] = [
  { name: "√ key 9", keys: "shift sq d9", group: "3" },
  { name: "hw sqrt(9)", keys: "hw:sqrt(9)", group: "3" },
  { name: "Tmpl sqrt", keys: "t:sqrt d9", group: "3" },
  { name: "ⁿ√ index 2", keys: "shift pow d2 right d9", group: "3" },
  { name: "ⁿ√ empty index", keys: "shift pow right d9" },
  { name: "ⁿ√ 27 index 3 hw", keys: "hw:27^(1/3)", group: "cbrt" },
  { name: "ⁿ√ 3 27", keys: "shift pow d3 right d2 d7", group: "cbrt" },
  { name: "Tmpl nthroot", keys: "t:nthroot d3 right d2 d7", group: "cbrt" },
  { name: "√ of a fraction", keys: "shift sq d9 frac d4", group: "1.5" },
  { name: "fraction of roots", keys: "shift sq d9 right frac shift sq d4", group: "1.5" },
  { name: "√ of selection", keys: "d1 add d3 select select shift sq", group: "2" },
  { name: "√ of 4 then ▶ +5", keys: "shift sq d4 right add d5", group: "7" },
  { name: "√ (empty) Enter", keys: "shift sq" },
  { name: "√ ⌫ out", keys: "shift sq d4 bksp bksp" },
  { name: "√ ⌫ ⌫ ⌫", keys: "shift sq d4 bksp bksp bksp" },
  { name: "ⁿ√ of -8, index 3", keys: "shift pow d3 right neg d8", group: "-2" },
  { name: "Ans in √", keys: "d1 d6 enter shift sq pick" },
  { name: "√ in √", keys: "shift sq shift sq d1 d6", group: "2r" },
  { name: "√ after 2 (2√3)", keys: "d2 shift sq d3" },
];
const BRK: Case[] = [
  { name: "( ) key", keys: "paren d1 add d2 right times d3".replace("times", "mul"), group: "9c" },
  { name: "hw (1+2)*3", keys: "hw:(1+2)*3", group: "9c" },
  { name: "hw (1+2 then )*3", keys: "hw:(1+2 kb:ArrowRight hw:*3", group: "9c" },
  { name: "hw half pair (1+2*3", keys: "hw:(1+2*3" },
  { name: "hw ) alone 1+2)*3", keys: "hw:1+2)*3" },
  { name: "hw ((1+2", keys: "hw:((1+2" },
  { name: "paren then ⌫", keys: "paren bksp" },
  { name: "paren 5 ⌫ ⌫", keys: "paren d5 bksp bksp" },
  { name: "( 5 ) ⌫ after", keys: "paren d5 right bksp" },
  { name: "(1+2) ◀ ⌫ the close", keys: "paren d1 add d2 right bksp" },
  { name: "(1+2)3 hw ⌫ open", keys: "hw:(1+2)*3 kb:Home kb:ArrowRight kb:Backspace" },
  { name: "|x| key", keys: "shift neg neg d3", group: "3a" },
  { name: "hw |-3|", keys: "hw:|-3|", group: "3a" },
  { name: "hw abs(-3)", keys: "hw:abs(-3)", group: "3a" },
  { name: "Tmpl abs", keys: "t:abs neg d3", group: "3a" },
  { name: "|x| times 2 inside", keys: "shift neg neg d3 right mul d2", group: "6a" },
  { name: "hw |-3|*2", keys: "hw:|-3|*2", group: "6a" },
  { name: "|1-|2-5||", keys: "shift neg d1 sub shift neg d2 sub d5", group: "2abs" },
  { name: "hw |1-|2-5||", keys: "hw:|1-|2-5||", group: "2abs" },
  { name: "depth 5 keys", keys: "paren paren paren paren paren d2 right right right right right mul d3", group: "6" },
  { name: "depth 5 hw", keys: "hw:(((((2)))))*3", group: "6" },
  { name: "depth 5 hw no closes", keys: "hw:(((((2 kb:End hw:*3", group: "6" },
  { name: "bracket around selection", keys: "d1 add d2 select select paren mul d3" },
  { name: "empty bracket Enter", keys: "paren" },
  { name: "2(3) implicit", keys: "d2 paren d3", group: "6i" },
  { name: "hw 2(3)", keys: "hw:2(3)", group: "6i" },
  { name: "sin( key closes", keys: "sin d0 right add d1", group: "1s" },
  { name: "hw sin(0)+1", keys: "hw:sin(0)+1", group: "1s" },
  { name: "list braces", keys: "shift d8 d1 comma d2", group: "list" },
  { name: "hw {1,2}", keys: "hw:{1,2}", group: "list" },
  { name: "list ⌫ out", keys: "shift d8 bksp" },
];
const MAT: Case[] = [
  { name: "[ ] key 5", keys: "shift d5 d5" },
  { name: "[ ] grows: 1 ▶ 2", keys: "shift d5 d1 right d2", group: "row12" },
  { name: "hw [1,2]", keys: "hw:[1,2]", group: "row12" },
  { name: "Tmpl rowvec", keys: "t:rowvec d1 right d2", group: "row12" },
  { name: "[ ] grows 2x2", keys: "shift d5 d1 right d2 down d4 left d3", group: "m22" },
  { name: "Tmpl matrix22", keys: "t:matrix22 d1 right d2 right d3 right d4", group: "m22" },
  { name: "hw [[1,2],[3,4]]", keys: "hw:[[1,2],[3,4]]", group: "m22" },
  { name: "paste grid", keys: "clip:[[1,2],[3,4]] shift deselect", group: "m22" },
  { name: "Tab through matrix", keys: "t:matrix22 d1 kb:Tab d2 kb:Tab d3 kb:Tab d4", group: "m22" },
  { name: "matrix ⌫ empty cell", keys: "t:matrix22 d1 right bksp" },
  { name: "matrix ⌫⌫ from empty", keys: "t:matrix22 bksp bksp" },
  { name: "matrix all empty Enter", keys: "t:matrix22" },
  { name: "matrix one empty cell Enter", keys: "t:matrix22 d1 right d2 right d3" },
  { name: "det of [ ]", keys: "hw:det( t:matrix22 d1 right d2 right d3 right d4", group: "det" },
  { name: "matrix squared", keys: "t:matrix22 d1 right d2 right d3 right d4 right sq" },
  { name: "colvec", keys: "t:colvec d1 down d2" },
  { name: "grow then shrink ⌫", keys: "shift d5 d1 right d2 bksp bksp" },
  { name: "matrix cas", keys: "t:matrix22 d1 right d2 right d3 right d4", view: "cas", group: "m22c" },
  { name: "matrix hw cas", keys: "hw:[[1,2],[3,4]]", view: "cas", group: "m22c" },
];
const UNIT: Case[] = [
  { name: "± key", keys: "d2 dot d5 shift comma d0 dot d1" },
  { name: "hw +- (no ±)", keys: "hw:2.5+-0.1" },
  { name: "% key", keys: "d5 d0 shift d0 mul d2", group: "1pc" },
  { name: "hw 50%*2", keys: "hw:50%*2", group: "1pc" },
  { name: "% then ⌫", keys: "d5 shift d0 bksp", group: "5" },
  { name: "° Tmpl dms", keys: "t:dms d3 d0 right d1 d5 right d0" },
  { name: "° hw", keys: "hw:30°" },
  { name: "unit typed m", keys: "d5 hw:m" },
  { name: "unit typed hw 5_m", keys: "hw:5_m" },
];
// follow-ups of the first run: each finding again, twice, and its neighbours
const FOLLOW: Case[] = [
  { name: "hw abs( at once", keys: "hw:abs(-3)" },
  { name: "hw abs( after 3 s", keys: "hw:x kb:Backspace wait:3000 hw:abs(-3)", group: "abs" },
  { name: "hw abs( again", keys: "hw:abs(-3)", group: "abs" },
  { name: "hw det( after the index", keys: "hw:det( t:matrix22 d1 right d2 right d3 right d4", group: "det" },
  { name: "Find det", keys: "hw:det(" },
  { name: "hw e^1 later", keys: "hw:e^1" },
  { name: "hw e alone", keys: "hw:e" },
  { name: "hw e+1", keys: "hw:e+1" },
  { name: "hw sin^2(2) later", keys: "hw:sin^2(2)" },
  { name: "hw [1,2] again", keys: "hw:[1,2]" },
  { name: "hw [1 Tab 2]", keys: "hw:[1 kb:Tab hw:2" },
  { name: "hw [1 → 2]", keys: "hw:[1 kb:ArrowRight hw:2" },
  { name: "[ ] key then comma", keys: "shift d5 d1 comma d2" },
  { name: "[ ] grows 2x2 again", keys: "shift d5 d1 right d2 down d4 left d3" },
  { name: "[ ] grows 2x2 ▼ caret", keys: "shift d5 d1 right d2 down", enter: false },
  { name: "[ ] grows, ▼ from col 1", keys: "shift d5 d1 right d2 left left down d3 right d4" },
  { name: "Tmpl mixed empty ▼", keys: "t:mixed d3 down d4", enter: false },
  { name: "Tmpl mixed empty ▶", keys: "t:mixed d1 right d3 down d4", group: "1.75" },
  { name: "1+3/4", keys: "d1 add d3 frac d4", group: "1.75" },
  { name: "Tmpl power ▲", keys: "t:power d3 up", enter: false },
  { name: "x^ ▼ back to base", keys: "d3 pow d2 down d1", enter: false },
  { name: "paste {1,16}", keys: "clip:{1,16} shift deselect" },
  { name: "paste [1,2]", keys: "clip:[1,2] shift deselect" },
  { name: "paste [[1,2],[3,4]]", keys: "clip:[[1,2],[3,4]] shift deselect" },
  { name: "paste 2^10", keys: "clip:2^10 shift deselect" },
  { name: "paste 1/3", keys: "clip:1/3 shift deselect" },
  { name: "paste -1.5", keys: "clip:-1.5 shift deselect" },
  { name: "paste 1 2 3 tab grid", keys: "clip:1\t2\n3\t4 shift deselect" },
  { name: "hw -3^2 empty history", keys: "shift esc hw:-3^2" },
  { name: "(1+) message", keys: "paren d1 add right" },
];
const ALL: Record<string, Case[]> = { FRAC, POW, ROOT, BRK, MAT, UNIT, FOLLOW };

for (const [name, cases] of Object.entries(ALL)) {
  test(`cases ${name}`, async ({ page }) => {
    await ready(page);
    for (const c of cases) {
      try { await run(page, c, out); } catch (e) { console.log(`PROBE | ${c.view ?? "home"} | ${c.name} | ${c.keys} | THREW ${String(e).split("\n")[0]}`); }
    }
    groups(out);
    out.clear();
  });
}

const WALKS: [string, "home" | "cas", string][] = [
  ["frac", "home", "d1 d2 frac d3 d4"],
  ["mixed", "home", "d2 t:mixed d3 down d4"],
  ["frac-in-pow", "home", "d2 pow d1 frac d3"],
  ["nested-frac", "home", "d1 frac d2 right frac d3 frac d4"],
  ["pow", "home", "d2 pow d1 d0"],
  ["pow-bracket", "home", "paren d1 add d2 right pow d3"],
  ["e^", "home", "shift ln d2"],
  ["10^", "home", "d2 shift log d3"],
  ["sqrt", "home", "shift sq d1 d6"],
  ["nroot", "home", "shift pow d3 right d2 d7"],
  ["sqrt-frac", "home", "shift sq d9 frac d4"],
  ["abs", "home", "shift neg neg d3 right mul d2"],
  ["depth3", "home", "paren paren paren d2 right right right mul d3"],
  ["matrix", "home", "t:matrix22 d1 right d2 right d3 right d4"],
  ["list", "home", "shift d8 d1 comma d2 comma d3"],
  ["sin", "home", "sin d3 d0"],
  ["pm", "home", "d2 dot d5 shift comma d0 dot d1"],
  ["frac-cas", "cas", "d1 d2 frac d3 d4"],
];
for (const [name, view, keys] of WALKS) {
  test(`walk ${name}`, async ({ page }) => {
    await ready(page);
    await walk(page, view, keys);
  });
}

// ---------------------------------------------------------------- block 2: the follow-ups that need their own steps
const FOLLOW2: Case[] = [
  { name: "1,2,3 bare (list ⌫ at its start)", keys: "shift d8 d1 comma d2 comma d3 shift undo right bksp" },
  { name: "1,2,3 typed", keys: "d1 comma d2 comma d3" },
  { name: "paste tab grid", keys: "clip:1\\t2\\n3\\t4 shift deselect" },
  { name: "paste [1;2]", keys: "clip:[[1],[2]] shift deselect" },
  { name: "1+ message", keys: "d1 add" },
];
test("abs( typed at a person's pace on a fresh page", async ({ page }) => {
  await ready(page);
  await reset(page, "home");
  await page.keyboard.type("abs(-3)", { delay: 150 });
  const s = await snap(page);
  await tap(page, ["enter"]);
  await settle(page);
  console.log(`PROBE | home | abs( at 150 ms a key, fresh page | line ${s.v} | → ${await lastRow(page)}`);
  await reset(page, "home");
  await page.keyboard.type("det([[1,2],[3,4]])", { delay: 150 });
  console.log(`PROBE | home | det( at 150 ms, same page | line ${(await snap(page)).v}`);
});
test("abs( typed at a person's pace, 1 s after the page is ready", async ({ page }) => {
  await ready(page);
  await page.waitForTimeout(1000);
  await reset(page, "home");
  await page.keyboard.type("abs(-3)", { delay: 150 });
  const s = await snap(page);
  console.log(`PROBE | home | abs( at 150 ms, 1 s after ready | line ${s.v}`);
});
test("e typed: what the row draws", async ({ page }) => {
  await ready(page);
  for (const t of ["e", "e^1", "2e", "x_1"]) {
    await reset(page, "home");
    await page.keyboard.type(t);
    await tap(page, ["enter"]);
    await settle(page);
    const drawn = await page.locator("article.item[data-status]").last().locator(".result").innerText().catch(() => "?");
    const rl = await page.evaluate(() => window.n62.session.home.at(-1)?.resultLatex);
    console.log(`PROBE | home | typed ${t} | → ${await lastRow(page)} | drawn «${drawn.replace(/\s+/g, " ")}» latex ${rl}`);
  }
});
test("Clear (Shift + Esc) then a typed line and Enter", async ({ page }) => {
  await ready(page);
  await reset(page, "home");
  await tap(page, ["d5", "enter"]);
  await settle(page);
  await tap(page, ["shift", "esc"]);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ n: window.n62.session.home.length, menu: document.querySelector('[data-testid="menu"]') !== null }));
  await tap(page, ["d2", "add", "d3"]);
  const s = await snap(page);
  await tap(page, ["enter"]);
  await settle(page);
  console.log(`PROBE | home | Clear, 2+3, Enter | after Clear ${JSON.stringify(after)} line ${s.v} | → rows ${await page.evaluate(() => window.n62.session.home.length)} ${await lastRow(page)} | line now ${(await snap(page)).v} ${await notice(page)}`);
  await tap(page, ["shift", "esc"]);
  await page.waitForTimeout(300);
  await page.keyboard.type("-3^2");
  const s2 = await snap(page);
  await page.keyboard.press("Enter");
  await settle(page);
  console.log(`PROBE | home | Clear, hw -3^2, hw Enter | line ${s2.v} | → rows ${await page.evaluate(() => window.n62.session.home.length)} ${await lastRow(page)} | line now ${(await snap(page)).v} ${await notice(page)}`);
});
test("cases FOLLOW2", async ({ page }) => {
  await ready(page);
  for (const c of FOLLOW2) {
    try { await run(page, c, out); } catch (e) { console.log(`PROBE | ${c.name} | THREW ${String(e).split("\n")[0]}`); }
  }
});
/** The unit view: a Home line, the units key (a flick up on Tmpl), unit keys, ↑Enter; what the unit result shows. */
const UNITS: [string, string, string][] = [
  ["1/3 m", "d1 frac d3", "d9"],
  ["1÷3 m", "d1 div d3", "d9"],
  ["2^3 m", "d2 pow d3", "d9"],
  ["√2 m", "shift sq d2", "d9"],
  ["(1+2) m", "paren d1 add d2 right", "d9"],
  ["2.5±0.1 m", "d2 dot d5 shift comma d0 dot d1", "d9"],
  ["2.5±1/10 m", "d2 dot d5 shift comma d1 frac d1 d0", "d9"],
  ["(2.5±0.1)^2 m", "paren d2 dot d5 shift comma d0 dot d1 right sq", "d9"],
  ["50% m", "d5 d0 shift d0", "d9"],
  ["2ᴇ3 m", "d2 emark d3", "d9"],
];
test("the unit view's entry", async ({ page }) => {
  await ready(page);
  for (const [name, home, unit] of UNITS) {
    try {
      await page.evaluate(() => { const v = window.n62.unitView; if (v) document.querySelector<HTMLElement>('[data-testid="unit-close"]')?.click(); });
      await tap(page, ["esc"]).catch(() => {});
      await reset(page, "home");
      await steps(page, home);
      const line = (await snap(page)).v;
      await flick(page, "tmpl", "up");
      await page.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null, undefined, { timeout: 5000 });
      const left = await page.evaluate(() => window.n62.unitView?.field.getValue());
      await steps(page, unit);
      await flick(page, "enter", "up");
      const r = page.getByTestId("unit-result");
      await r.waitFor({ timeout: 8000 }).catch(() => {});
      const got = (await r.count()) ? `${await r.getAttribute("data-text")} ${await r.getAttribute("data-unit")} «${(await r.innerText()).replace(/\s+/g, " ")}»` : `no result ${await page.locator('[data-testid="unit-error"], .error').allTextContents().catch(() => [])}`;
      console.log(`UNIT | ${name} | ${home} ⇧Tmpl ${unit} ↑Enter | line ${line} | unit field ${left} | → ${got}`);
    } catch (e) { console.log(`UNIT | ${name} | THREW ${String(e).split("\n")[0]}`); }
    await tap(page, ["esc"]).catch(() => {});
    await tap(page, ["esc"]).catch(() => {});
  }
});
/** The unit view's own words for a line it reads; a shot of the view (PROBE_SHOTS, default test-results/s96). */
test("the unit view's words: ± with a fraction σ, (1+2), 2³", async ({ page }) => {
  await ready(page);
  const cases: [string, string, string][] = [
    ["pm-frac", "d2 dot d5 shift comma d1 frac d1 d0", "d9"],
    ["pm-frac-moved", "d2 dot d5 shift comma d1 frac d1 d0", "right right right right d9"],
    ["pm-dec", "d2 dot d5 shift comma d0 dot d1", "d9"],
    ["pm-pct", "d2 dot d5 shift comma d4 shift d0", "d9"],
    ["paren", "paren d1 add d2 right", "d9"],
    ["pow", "d2 pow d3", "d9"],
    ["pow-again", "d2 pow d3", "d9"],
    ["unit-cubed", "d2", "d9 pow"],
    ["unit-cubed-again", "d2", "d9 pow"],
    ["sq-key", "d2 sq", "d9"],
    ["unit-squared", "d2", "d9 sq"],
  ];
  for (const [name, home, unit] of cases) {
    await reset(page, "home");
    await steps(page, home);
    await flick(page, "tmpl", "up");
    await page.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null, undefined, { timeout: 5000 });
    await steps(page, unit);
    await flick(page, "enter", "up");
    await page.waitForTimeout(1500);
    const words = await page.evaluate(() =>
      [...document.querySelectorAll('[role="alert"], [role="status"], [class*="error"], [class*="reading"], [data-testid="unit-result"]')]
        .map((e) => (e as HTMLElement).innerText.replace(/\s+/g, " ").trim()).filter(Boolean).join(" / ").slice(0, 400));
    const row = await page.evaluate(() => { const it = window.n62.session.items.at(-1); return it ? `${it.latex} → ${it.text}` : ""; });
    console.log(`WORDS | ${name} | row ${row} | field ${await page.evaluate(() => window.n62.unitView?.field.getValue())} | «${words}»`);
    await page.screenshot({ path: `${process.env.PROBE_SHOTS ?? "test-results/s96"}/${name}.png` });
    await tap(page, ["esc"]).catch(() => {});
    await tap(page, ["esc"]).catch(() => {});
  }
});
/** Confirmation runs: each finding twice, on a fresh page each time; Copy (Shift + Select) of a result, then Paste. */
const CONFIRM: Case[] = [
  { name: "[ ] key then comma (1)", keys: "shift d5 d1 comma d2" },
  { name: "[ ] key then comma (2)", keys: "shift d5 d1 comma d2" },
  { name: "Tmpl rowvec, comma in a cell", keys: "t:rowvec d1 comma d2" },
  { name: "matrix result, Copy, Paste (1)", keys: "t:matrix22 d1 right d2 right d3 right d4 enter shift select shift deselect" },
  { name: "matrix result, Copy, Paste (2)", keys: "t:matrix22 d1 right d2 right d3 right d4 enter shift select shift deselect" },
  { name: "list result, Copy, Paste", keys: "shift d8 d1 comma d2 enter shift select shift deselect" },
  { name: "(1+) message (2)", keys: "paren d1 add right" },
  { name: "√(1+) message", keys: "shift sq d1 add" },
  { name: "1/(2+) message", keys: "d1 frac d2 add" },
];
for (const k of [1, 2]) {
  test(`confirm ${k}`, async ({ page }) => {
    await ready(page);
    for (const c of CONFIRM) {
      try { await run(page, c, out); } catch (e) { console.log(`PROBE | ${c.name} | THREW ${String(e).split("\n")[0]}`); }
      if (c.keys.includes("shift select")) console.log(`CLIP | ${c.name} | ${await page.evaluate(() => navigator.clipboard.readText())}`);
    }
  });
}
