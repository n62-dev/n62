// SPDX-License-Identifier: GPL-3.0-or-later
// The Shift and Alpha tap counter (R9; P11, P7 point 4): how often the one-shot taps are still used once flicks
// exist, for the owner's merge decision after a week. Counted on the device only, in IndexedDB; never sent anywhere.
// Flicks (and lock flicks) are not Shift or Alpha taps and are not counted there. Since R70 every press is counted too
// (`presses`, docs/04 section 5.2: key taps, flicks, screen taps; src/state/pressCount.ts), the measure of the task benchmark.
// Since R127 a press also says which one it was: `keys` maps "<key id>:<layer>" (layer: primary, shift, alpha for a tap in
// that layer; up, down for a flick; hw for a hardware key that ran the keypad key, Enter and Esc included), "trackpad:drag",
// "hw:<kind>" (a hardware key that is no keypad key: letter, symbol, dead, other), "hw:<desktop name>" (a key the desktop
// table adds, R131: hw:Alt+S, hw:Home; apart from the four kinds), or "screen:<kind>"
// (a tap outside the keypad: row, button, or a row's own kind such as units-const) to its count; the total is the
// sum. A stored record without `keys` loads with an empty map. The export (state/countsFile.ts: Settings › Counters ›
// Export the counts, and R128's sync folder as counters.json) is one JSON object, `{ "format": "n62-counts/1",
// "since", "presses", "keys" }`, with the keys sorted by count, largest first, ties by name: counts only, no times, no content.
// A241: the likely mis-taps are three more kinds of name in `keys` (`undone:<key>:<layer>`, `unused:<press>`,
// `next:<press>+<press>`; state/mistaps.ts): none is a press, so `presses` leaves them out; the file and the backup carry them as keys.
import type { Kv } from "./storage.ts";
import { keyboard } from "../keyboard/keyboard.ts";
import { MistapTracker } from "./mistaps.ts";
import { hwKind, screenTapKind, touchKey, touchPresses, type FinishedTouch, type HwKind } from "./pressCount.ts";

export interface TapCounts {
  shift: number;
  alpha: number;
  /** Every press (R70). */
  presses: number;
  /** Presets applied (R88): the removal test of decisions.md "Settings in the Mode sheet, and presets". */
  presets: number;
  /** Presses per key and layer, or per kind of screen tap (R127). */
  keys: Record<string, number>;
  /** When counting started (ISO date, the first tap or the last reset). */
  since: string;
}

/** A241: two press names (`<key id>:<layer>`) are keys side by side on the pad: their cells touch, a corner too. */
function nearKeys(a: string, b: string): boolean {
  const x = keyboard.byId.get(a.split(":")[0] ?? ""), y = keyboard.byId.get(b.split(":")[0] ?? "");
  if (!x || !y || x === y) return false;
  return Math.abs(x.row - y.row) <= 1 && Math.max(x.col - (y.col + y.span - 1), y.col - (x.col + x.span - 1)) <= 1;
}

export const TAPS_KEY = "taps";
/** Writes wait this long, so a burst of taps is one IndexedDB write. */
const SAVE_MS = 1000;

const COUNTS = ["shift", "alpha", "presses", "presets"] as const;
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

export class TapCounter {
  counts = $state<TapCounts>({ shift: 0, alpha: 0, presses: 0, presets: 0, keys: {}, since: "" });
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** A reset before the stored counts arrived: they are dropped. */
  private wasReset = false;
  /** A press happened in this start (R266). In memory only, never stored: `counts.presses` holds the stored count too. */
  pressedThisStart = false;
  private readonly kv: Kv;
  private readonly now: () => Date;
  /** A241: the likely mis-taps; it counts into `keys` through `bump`. */
  private readonly mis = new MistapTracker((name) => this.bump(name), nearKeys);
  /** Loaded from the store; taps made before it arrive are added to what is stored. */
  readonly ready: Promise<void>;

  constructor(kv: Kv, now: () => Date = () => new Date()) {
    this.kv = kv;
    this.now = now;
    this.ready = kv.get<unknown>(TAPS_KEY).then((v) => {
      if (this.wasReset || typeof v !== "object" || v === null) return;
      const o = v as Record<string, unknown>;
      if (!isCount(o["shift"]) || !isCount(o["alpha"]) || typeof o["since"] !== "string") return;
      const c = { ...this.counts, since: o["since"] || this.counts.since };
      for (const k of COUNTS) if (isCount(o[k])) c[k] += o[k]; // (presses absent before R70, presets before R88)
      const keys = { ...c.keys };
      for (const [k, n] of Object.entries(typeof o["keys"] === "object" && o["keys"] !== null ? o["keys"] : {})) if (isCount(n)) keys[k] = (keys[k] ?? 0) + n;
      c.keys = keys;
      this.counts = c;
    });
  }

  /** One Shift or Alpha tap, or one preset applied (R88). */
  tap(key: "shift" | "alpha" | "presets"): void {
    const c = this.counts;
    this.counts = { ...c, [key]: c[key] + 1, since: c.since || this.today() };
    this.schedule();
  }

  /** One press of any kind (docs/04 5.2); `key`: which one (R127), counted in `keys` too. */
  press(key?: string, at: number = performance.now()): void {
    this.mis.press(key ?? "", at);
    this.pressedThisStart = true;
    const c = this.counts;
    const keys = key === undefined ? c.keys : { ...c.keys, [key]: (c.keys[key] ?? 0) + 1 };
    this.counts = { ...c, presses: c.presses + 1, keys, since: c.since || this.today() };
    this.schedule();
  }

  /** A241: one likely mis-tap (state/mistaps.ts); no press, so `presses` stays. */
  private bump(name: string): void {
    const c = this.counts;
    this.counts = { ...c, keys: { ...c.keys, [name]: (c.keys[name] ?? 0) + 1 }, since: c.since || this.today() };
    this.schedule();
  }

  /** A241: what the latest press did, the line as it stands or `dead` (App.svelte; a press with no call changed nothing). */
  settle(line: string, dead: boolean): void {
    this.mis.settle(line, dead);
  }
  /** A241: a sheet opened (`at`: when, from the start chunk's clock: the counter may load later) or closed (`picked`: something was picked in it). */
  sheetOpen(at: number = performance.now()): void {
    this.mis.sheetOpen(at);
  }
  sheetClose(picked: boolean, at: number = performance.now()): void {
    this.mis.sheetClose(picked, at);
  }

  /** R361: an event that is no press, counted as `event:<name>` in `keys` (R127's open map); `presses` stays. */
  event(name: string): void {
    const c = this.counts;
    const k = `event:${name}`;
    this.counts = { ...c, keys: { ...c.keys, [k]: (c.keys[k] ?? 0) + 1 }, since: c.since || this.today() };
    this.schedule();
  }

  /** A hardware key that runs no keypad key (R127): named here, `hw:<kind>` (pressCount.ts hwKind). */
  hw(kind: HwKind, at?: number): void {
    this.press(hwKind(kind), at);
  }

  /** A finished keypad touch (R320: Keypad.svelte hands it over raw, through tapsFront.svelte.ts): counted when it is a press. */
  touch(g: FinishedTouch, layer: { shift: boolean; alpha: boolean }, at?: number): void {
    if (touchPresses(g) > 0) this.press(touchKey(g, layer), at);
  }

  /** A click or touchend on the page: counted when it is a screen tap (pressCount.ts screenTapKind). */
  screen(ev: { type: string; target: unknown; defaultPrevented: boolean }, at?: number): void {
    const kind = screenTapKind(ev);
    if (kind !== undefined) this.press(kind, at);
  }

  reset(): void {
    this.wasReset = true;
    this.counts = { shift: 0, alpha: 0, presses: 0, presets: 0, keys: {}, since: this.today() };
    this.schedule();
  }

  /** Write now (tests; the app writes after SAVE_MS). */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.ready;
    await this.kv.set(TAPS_KEY, $state.snapshot(this.counts));
  }

  private today(): string {
    return this.now().toISOString().slice(0, 10);
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_MS);
  }
}
