// SPDX-License-Identifier: GPL-3.0-or-later
// A241: the likely mis-taps, counted beside the press counts (R127) so R15b's and R21's "would change if 36 px keys are mis-tapped"
// (decisions.md) can be read. Three kinds, each one count in the counter's `keys` map (taps.svelte.ts; the counts file and the backup
// carry them as they carry every key), under a name that says where it happened:
//   `undone:<key id>:<layer>`    a key press followed within 1.5 s by ⌫, Undo or Esc that leaves the line as it was before the key
//   `unused:<press name>`        a sheet opened and closed within 1 s with no pick and no key of its own, under the press that opened it
//   `next:<press name>+<press name>`  a dead press within 1 s after a tap on a neighbouring key: the tapped key, then the dead one
// Counts only: no times, no content. Nothing here changes what a key does. Pure (the clock and the keypad's geometry come in), so the
// rules are unit-tested; the counter's chunk holds it, never the start chunk.

/** ⌫, Undo, Esc: the presses that take a key back (their primary layer, on the pad or the hardware key). */
const UNDOERS = /^(bksp|undo|esc):(primary|hw)$/;
/** A key counts as undone when the undoing press comes within this long. */
export const UNDO_MS = 1500;
/** An unused sheet is closed, and a dead press follows its neighbour, within this long. */
export const QUICK_MS = 1000;
/** A sheet's opener is the press this near its opening; a sheet opened later (a load) has none and is not counted. */
const OPENER_MS = 3000;
/** How many typed keys are kept as candidates for an undo (a run of ⌫ takes back each in turn). */
const RECENT = 6;

export const MISTAP_KINDS = ["undone", "unused", "next"] as const;
export type MistapKind = (typeof MISTAP_KINDS)[number];

interface Typed {
  readonly name: string;
  readonly at: number;
  /** The line before the key. */
  readonly before: string;
}

export class MistapTracker {
  private cur: { name: string; at: number; before: string; settled: boolean } | undefined;
  private prev: { name: string; at: number } | undefined;
  /** The line after the last settled press (the start's line is taken as empty). */
  private line = "";
  private recent: Typed[] = [];
  private presses = 0;
  private opened: { at: number; by: string | undefined; presses: number } | undefined;

  /** `count`: one more of that name; `near`: two press names are keys side by side on the pad. */
  constructor(
    private readonly count: (name: string) => void,
    private readonly near: (a: string, b: string) => boolean,
  ) {}

  /** A press, named as the counter names it, at `at` (ms): before its effect is known (settle). */
  press(name: string, at: number): void {
    if (this.cur) this.prev = { name: this.cur.name, at: this.cur.at };
    this.cur = { name, at, before: this.line, settled: false };
    this.presses++;
  }

  /** What the latest press did: the line as it stands (`line`), or nothing at all (`dead`, a press that does nothing here).
   *  Only the first call for a press counts; a press with no call (a tap on the screen) leaves the line as it was. */
  settle(line: string, dead: boolean): void {
    const c = this.cur;
    if (!c || c.settled) return;
    c.settled = true;
    if (dead) {
      const p = this.prev;
      if (p && c.at - p.at <= QUICK_MS && this.near(p.name, c.name)) this.count(`next:${p.name}+${c.name}`);
    } else if (UNDOERS.test(c.name)) {
      // an undoer that changed nothing (⌫ or Esc on an empty line) took nothing back
      // the newest key whose before-line this is, still near enough: it and every key typed after it were taken back
      let i = line === c.before ? -1 : this.recent.length - 1;
      while (i >= 0 && !(this.recent[i]!.before === line && c.at - this.recent[i]!.at <= UNDO_MS)) i--;
      if (i >= 0) for (const d of this.recent.splice(i)) this.count(`undone:${d.name}`);
    } else if (line !== c.before) {
      this.recent.push({ name: c.name, at: c.at, before: c.before });
      if (this.recent.length > RECENT) this.recent.shift();
    }
    this.line = line;
  }

  /** A sheet opened at `at`. One with no press this near its opening (a load, a timer) has no opener and is not counted: a row for it
   *  would have no press count to be a rate of. */
  sheetOpen(at: number): void {
    const c = this.cur;
    this.opened = { at, by: c && c.name !== "" && at - c.at <= OPENER_MS ? c.name : undefined, presses: this.presses };
  }

  /** The open sheet closed at `at`; `picked`: something was picked in it (a row, a level). Its closing press (Esc, ×) is the one allowed press. */
  sheetClose(picked: boolean, at: number): void {
    const o = this.opened;
    this.opened = undefined;
    if (o?.by !== undefined && !picked && at - o.at <= QUICK_MS && this.presses - o.presses <= 1) this.count(`unused:${o.by}`);
  }
}

/** One line of Settings › Counters › Removal tests › Likely mis-taps. */
export interface MistapRow {
  /** What the count is under: a key and layer, the press that opened a sheet, or the pair `a+b`. */
  readonly name: string;
  readonly n: number;
  /** Per 100 presses of the key (the pair's tapped key; the sheet's opener), to one decimal. */
  readonly per100: number;
}

/** The `top` highest of one kind in the counter's `keys`, by their share of the presses of that key (ties: more first, then by name). */
export function mistapRows(keys: Readonly<Record<string, number>>, kind: MistapKind, top = 5): MistapRow[] {
  const rows: (MistapRow & { share: number })[] = [];
  for (const [k, n] of Object.entries(keys)) {
    if (!k.startsWith(`${kind}:`)) continue;
    const name = k.slice(kind.length + 1);
    const of = kind === "next" ? name.slice(0, Math.max(name.indexOf("+"), 0) || undefined) : name;
    const share = (n * 100) / Math.max(keys[of] ?? 0, n);
    rows.push({ name, n, per100: Math.round(share * 10) / 10, share });
  }
  rows.sort((a, b) => b.share - a.share || b.n - a.n || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return rows.slice(0, top).map(({ name, n, per100 }) => ({ name, n, per100 }));
}
