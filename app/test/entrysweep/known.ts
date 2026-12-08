// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's failures and known rows, and the shrinker's loop: the parts of the runner (runner.ts) that need no page,
// so Vitest checks them (scripts/entrysweep-checks.test.ts).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { pressName, type Press, type Sequence } from "./gen.ts";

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
  /** R955: the decimal comma was on. */
  comma?: boolean;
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
  /** R955: the caret chunks' index of the sequence on its line (gate.ts CARET_SEED; the line is the id's first word). */
  caret?: number;
  note?: string;
}
/** A failure's id; when its presses paste, the clipboard it started with too (`home textbook, clip 36: d5 mul d5 shift+deselect`). */
export const idOf = (f: Pick<Failure, "view" | "entry" | "shrunk" | "clip" | "comma">): string => {
  const names = f.shrunk.map(pressName);
  return `${f.view} ${f.entry}${f.comma ? " comma" : ""}${names.includes("shift+deselect") ? `, clip ${f.clip}` : ""}: ${names.join(" ")}`;
};
export const loadKnown = (file: string = KNOWN_FILE): Known[] => (parse(readFileSync(file, "utf8")) as { known?: Known[] } | null)?.known ?? [];

export const seenOf = (h: Pick<Failure, "detail" | "before" | "after">): string => `${h.detail}; line ${h.before || "(empty)"} → ${h.after || "(empty)"}`;
/** A failure as one line: id, check, the sequence that met it, what was seen, the line before and after. */
export const failureLine = (f: Failure): string => `${idOf(f)} [${f.check}]: ${f.small} (first met: ${f.seq} press ${f.index}, ${seenOf(f)})`;

/** The known rows a run must meet again: with the gate's seed, the rows whose `gate` index it ran (the spec's own rule, chunk by
 *  chunk); with any other seed none, as a row without `gate` is a night's finding the gate does not meet. */
export const gateScope = (seed: number, gateSeed: number, runs: number) => (k: Known): boolean =>
  seed === gateSeed && k.gate !== undefined && k.gate < runs;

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

export const MAX_TRIES = 50;
/** Drop presses while `fails` (the same check still fails) holds: first the shortest tail that fails alone, then one press at a
 *  time; at most MAX_TRIES runs, and none once `deadline` (performance.now()) has passed: the presses shrunk so far are kept, so a
 *  night's run ends within its time (pipeline.sh nightly's limit). */
export async function shrinkPresses(start: Press[], fails: (presses: Press[]) => Promise<boolean>, deadline = Infinity, now = (): number => performance.now()): Promise<Press[]> {
  let cur = start;
  let tries = 0;
  const more = (): boolean => tries < MAX_TRIES && now() <= deadline;
  const run = (presses: Press[]): Promise<boolean> => (tries++, fails(presses));
  for (const n of [1, 2, 3, 4, 6]) {
    if (n >= cur.length || !more()) break;
    if (await run(cur.slice(-n))) {
      cur = cur.slice(-n);
      break;
    }
  }
  for (let i = 0; i < cur.length && cur.length > 1 && more(); ) {
    const without = [...cur.slice(0, i), ...cur.slice(i + 1)];
    if (await run(without)) cur = without;
    else i++;
  }
  return cur;
}
