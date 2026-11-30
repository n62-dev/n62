// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's runner, shared by the gate spec (test/entrysweep.spec.ts) and the nightly script (scripts/entrysweep.ts).
// A sequence is pressed key by key through helpers.ts `tap` (the real keypad, Shift or Alpha first), the line read from
// `window.n62.entry` after each press and checked (checks.ts); after the last press ⇥ and ⌫ empty the line (b4). The first
// failure ends the sequence; the shrinker then drops presses while the same check still fails (at most 50 runs).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { parse } from "yaml";
import { tap } from "../helpers.ts";
import {
  deadPress, drainProblem, enterProblem, gluedDigits, hasEmptyBox, lineProblem, nDigits, oneBksp, pasteGlued, separatorLeft,
  sweepDigitsDropped,
  type Snap,
} from "./checks.ts";
import { keysOf, PALETTE, pressName, tapsOf, type KeyOf, type Kind, type Press, type Sequence } from "./gen.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const KNOWN_FILE = join(here, "../../../tests/golden/entrysweep-known.yaml");

/** A failure: the sequence (`seed:index`), the check, the press it failed at (its index; the presses' count for the ⌫s that
 *  empty the line after them), what it saw, the line before and after, and the shrunk presses. */
export interface Failure {
  seq: string;
  view: Sequence["view"];
  entry: Sequence["entry"];
  check: string;
  index: number;
  detail: string;
  before: string;
  after: string;
  shrunk: Press[];
  /** The clipboard the sequence started with (gen.ts CLIPS). */
  clip: string;
  /** What the shrunk presses alone show: the check's words and the line before and after. */
  small: string;
}
/** A known row of tests/golden/entrysweep-known.yaml: id (`<view> <entry>: <shrunk presses>`), check, package; `gate` is the
 *  gate's sequence index that meets it (the gate spec's chunk that runs it asks for it). */
export interface Known {
  id: string;
  check: string;
  package: string;
  gate?: number;
  note?: string;
}
/** A failure's id; when its presses paste, the clipboard it started with too (`home textbook, clip 36: d5 mul d5 shift+deselect`). */
export const idOf = (f: Pick<Failure, "view" | "entry" | "shrunk" | "clip">): string => {
  const names = f.shrunk.map(pressName);
  return `${f.view} ${f.entry}${names.includes("shift+deselect") ? `, clip ${f.clip}` : ""}: ${names.join(" ")}`;
};
export const loadKnown = (file: string = KNOWN_FILE): Known[] => (parse(readFileSync(file, "utf8")) as { known?: Known[] } | null)?.known ?? [];

interface Seen extends Snap {
  rows: number;
  input?: string;
  status?: string;
}

/** The page's errors since it opened (page errors and console errors), as the runner collects them. */
export function watchErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(`page error: ${e.message}`));
  page.on("console", (m) => void (m.type() === "error" && errs.push(`console error: ${m.text()}`)));
  return errs;
}

const snap = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    const items = window.n62.session.items;
    const last = items.at(-1);
    return {
      value: mf.value, pos: mf.position, last: mf.lastOffset, sel: JSON.stringify(mf.selection.ranges),
      selTex: mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex"),
      rows: items.length, ...(last ? { input: last.latex, status: last.status } : {}),
    };
  });

/** The line holds an empty box or the view's entry step refuses it (input/entry.ts giacOfEntry with the line's chips and the
 *  stored names, read in the page from the dev server; Ans, resolved only at Enter, read as 1). */
const badLine = async (page: Page, line: string): Promise<boolean> =>
  hasEmptyBox(line) ||
  page.evaluate(async (l) => {
    const m = (await (0, eval)('import("/src/input/parser.ts")')) as {
      loadEntry: () => Promise<{ giacOfEntry: (x: string, v: "home" | "cas", o: object) => { giac: string } }>;
    };
    const p = window.n62;
    try {
      (await m.loadEntry()).giacOfEntry(l.replace(/\\ans(?![a-zA-Z])/g, "1"), p.session.view, { chips: p.entry.chips, names: p.session.userNames });
      return false;
    } catch {
      return true;
    }
  }, line);

/** Back to an empty line in the sequence's view and entry mode, nothing picked or open, no Shift or Alpha armed, no history, and the
 *  sequence's clipboard (gen.ts CLIPS): a sequence (and its shrunk presses) runs the same whatever ran before it. */
export async function reset(page: Page, seq: Pick<Sequence, "view" | "entry" | "clip">): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => document.querySelector('[role="menu"], article.item[data-selected="true"]') !== null);
    if (!open) break;
    await tap(page, ["esc"]);
  }
  await page.evaluate(async ([view, entry, clip]) => {
    const p = window.n62;
    p.session.home.splice(0);
    p.session.cas.splice(0);
    await navigator.clipboard.writeText(clip);
    p.session.clearModifiers();
    if (p.session.view !== view) p.session.setView(view);
    p.session.setEntry(entry);
    p.entry.clear();
    p.entry.field?.focus();
  }, [seq.view, seq.entry, seq.clip] as const);
}

/** Press `p`: its taps (helpers.ts tap); a Tmpl palette cell (gen.ts PALETTE) is Tmpl, then a tap on the cell (the palette closes). */
export async function pressOn(page: Page, p: Press): Promise<void> {
  await tap(page, tapsOf(p));
  if (!p.key.startsWith(PALETTE)) return;
  const menu = page.getByTestId("menu");
  await menu.locator(`[data-id="${p.key.slice(PALETTE.length)}"]`).tap({ timeout: 3000 });
  await menu.waitFor({ state: "hidden", timeout: 3000 });
}

export interface Runner {
  page: Page;
  errors: string[];
  kinds: Map<string, KeyOf>;
}
export const runnerOf = (page: Page): Runner => ({ page, errors: watchErrors(page), kinds: new Map(keysOf().map((k) => [pressName(k), k])) });

type Hit = Omit<Failure, "shrunk" | "small">;
const seenOf = (h: Hit): string => `${h.detail}; line ${h.before || "(empty)"} → ${h.after || "(empty)"}`;
const MAX_DRAIN = 60;

/** Press `seq` and check every press; the first failure, or null. `stopAt`: only that check counts as a failure (the shrinker). */
export async function runSequence(r: Runner, seq: Sequence, stopAt?: string): Promise<Hit | null> {
  const { page } = r;
  await reset(page, seq);
  const hit = (check: string, index: number, detail: string, before: Snap, after: Snap): Hit | null =>
    stopAt !== undefined && check !== stopAt ? null : { seq: seq.id, view: seq.view, entry: seq.entry, clip: seq.clip, check, index, detail, before: before.value, after: after.value };
  let prev = await snap(page);
  let beforeLast: Seen | undefined; // the line before the press before this one (b6)
  let lastKind: Kind | undefined;
  let clip = seq.clip; // (what the clipboard holds now: a Copy writes it)
  const one = async (p: Press, index: number, kind: Kind | undefined): Promise<Hit | null> => {
    const errs = r.errors.length;
    const bad = kind === "enter" && prev.value !== "" ? await badLine(page, prev.value) : false;
    await pressOn(page, p);
    if (kind === "enter") {
      await page.waitForFunction(() => !window.n62.session.busy, undefined, { timeout: 8000, polling: 20 }).catch(() => {});
    } else if (kind === "paste" || pressName(p) === "shift+select") {
      // (the clipboard is read and written async, and Paste exposes no promise: wait 150 ms, then until two reads 100 ms apart agree)
      await page.waitForTimeout(150);
      for (let i = 0, v = ""; i < 20; i++) {
        const now = await page.evaluate(() => window.n62.entry.value);
        if (i > 0 && now === v) break;
        v = now;
        await page.waitForTimeout(100);
      }
      if (kind !== "paste") clip = await page.evaluate(() => navigator.clipboard.readText());
    }
    const now = await snap(page);
    const found: [string, string | undefined][] = [
      ["s1", r.errors.length > errs ? r.errors.slice(errs).join("; ") : lineProblem(now)],
      ...(kind === "enter" ? [["s2", enterProblem({ line: prev.value, bad, after: now.value, rows: prev.rows, rowsAfter: now.rows, ...(now.input !== undefined ? { input: now.input } : {}), ...(now.status !== undefined ? { status: now.status } : {}) })] as [string, string | undefined]] : []),
      ...(kind === "bksp" || kind === "del" ? ([
        ["b1", deadPress(prev, now, kind === "bksp" ? "deleteBackward" : "deleteForward")],
        ["b2", sweepDigitsDropped(prev, now)],
        ["b5", separatorLeft(prev, now)],
      ] as [string, string | undefined][]) : []),
      ["s3", kind === "paste" ? pasteGlued(prev.value, now.value, clip) : undefined],
      ["b3", kind !== "enter" && nDigits(now.value) <= nDigits(prev.value) ? gluedDigits(prev.value, now.value) : undefined],
      ["b6", kind === "bksp" && (lastKind === "template" || lastKind === "type") && beforeLast ? oneBksp(beforeLast, prev, now) : undefined],
    ];
    for (const [check, why] of found) if (why !== undefined) {
      const h = hit(check, index, why, prev, now);
      if (h) return h;
    }
    beforeLast = prev;
    lastKind = kind;
    prev = now;
    return null;
  };
  for (const [i, p] of seq.presses.entries()) {
    const h = await one(p, i, r.kinds.get(pressName(p))?.kind);
    if (h) return h;
  }
  // b4: ⇥ then ⌫ until the line is empty (the ⌫s are checked as any other)
  await tap(page, ["shift", "redo"]);
  prev = await snap(page);
  lastKind = undefined;
  const start = prev;
  let n = 0;
  while (prev.value !== "" && n < Math.min(MAX_DRAIN, start.last + 3)) {
    n++;
    const h = await one({ key: "bksp", layer: "primary" }, seq.presses.length, "bksp");
    if (h) return h;
  }
  const why = start.value === "" ? undefined : drainProblem(n, start.last, prev.value === "");
  return why === undefined ? null : hit("b4", seq.presses.length, why, start, prev);
}

const MAX_TRIES = 50;
/** Drop presses while the same check still fails (at most MAX_TRIES runs): first the shortest tail that fails alone, then one
 *  press at a time. */
export async function shrink(r: Runner, seq: Sequence, h: Hit): Promise<{ shrunk: Press[]; small: string }> {
  let cur = seq.presses.slice(0, Math.min(h.index + 1, seq.presses.length));
  let tries = 0;
  let small = seenOf(h);
  const fails = async (presses: Press[]): Promise<boolean> => {
    tries++;
    const got = await runSequence(r, { ...seq, presses }, h.check);
    if (got) small = seenOf(got);
    return got !== null;
  };
  for (const n of [1, 2, 3, 4, 6]) {
    if (n >= cur.length || tries >= MAX_TRIES) break;
    if (await fails(cur.slice(-n))) {
      cur = cur.slice(-n);
      break;
    }
  }
  for (let i = 0; i < cur.length && cur.length > 1 && tries < MAX_TRIES; ) {
    const without = [...cur.slice(0, i), ...cur.slice(i + 1)];
    if (await fails(without)) cur = without;
    else i++;
  }
  return { shrunk: cur, small };
}

/** Run the sequences, shrink each failure (one of a kind per run: the check, the mode and the two presses that met it are
 *  shrunk once), and return the failures. `onFailure` sees each as it is found. */
export async function sweep(r: Runner, seqs: readonly Sequence[], onFailure?: (f: Failure) => void, deadline = Infinity): Promise<{ failures: Failure[]; runs: number }> {
  const failures: Failure[] = [];
  const shrunkOf = new Map<string, { shrunk: Press[]; small: string }>();
  let runs = 0;
  for (const seq of seqs) {
    if (performance.now() > deadline) break;
    runs++;
    const h = await runSequence(r, seq);
    if (!h) continue;
    const at = h.index < seq.presses.length ? seq.presses.slice(Math.max(0, h.index - 1), h.index + 1) : [{ key: "drain", layer: "primary" as const }];
    const sig = `${h.check} ${seq.view} ${seq.entry} ${at.map(pressName).join(" ")}`;
    const shrunk = shrunkOf.get(sig) ?? (await shrink(r, seq, h));
    shrunkOf.set(sig, shrunk);
    const f = { ...h, ...shrunk };
    failures.push(f);
    onFailure?.(f);
  }
  return { failures, runs };
}

/** A failure as one line: id, check, the sequence that met it, what was seen, the line before and after. */
export const failureLine = (f: Failure): string => `${idOf(f)} [${f.check}]: ${f.small} (first met: ${f.seq} press ${f.index}, ${seenOf(f)})`;

/** The failures against the known rows: one line each (`NEW`, `known (<package>)`), `NOW PASSING` for a known row in `scope` that
 *  no failure met; ok when nothing is new or now passing. Unique by id and check. */
export function compare(failures: readonly Failure[], known: readonly Known[], scope: (k: Known) => boolean = () => true): { ok: boolean; lines: string[]; fresh: Failure[]; still: number } {
  const key = (id: string, check: string): string => `${id} ${check}`;
  const rows = new Map(known.map((k) => [key(k.id, k.check), k]));
  const got = new Set<string>();
  const lines: string[] = [];
  const fresh: Failure[] = [];
  let still = 0;
  for (const f of failures) {
    const k = key(idOf(f), f.check);
    if (got.has(k)) continue;
    got.add(k);
    const row = rows.get(k);
    if (row) {
      still++;
      lines.push(`known (${row.package}) ${failureLine(f)}`);
    } else {
      fresh.push(f);
      lines.push(`NEW ${failureLine(f)}`);
    }
  }
  let fixed = 0;
  for (const k of known) if (scope(k) && !got.has(key(k.id, k.check))) {
    fixed++;
    lines.push(`NOW PASSING ${k.id} [${k.check}]: remove it from tests/golden/entrysweep-known.yaml (${k.package})`);
  }
  return { ok: fresh.length === 0 && fixed === 0, lines, fresh, still };
}
