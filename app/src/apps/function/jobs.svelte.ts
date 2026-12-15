// SPDX-License-Identifier: GPL-3.0-or-later
// The Function app's engine jobs: a busy count, the newest call of a key wins, one call at a time per key. Split from
// app.svelte.ts (R969): the bodies moved whole.
import { CalcCancelled, type Calc } from "../../calc/port.ts";

export class EngineJobs {
  private jobs = $state(0);
  private readonly calc: Calc;
  constructor(calc: Calc) {
    this.calc = calc;
  }
  get busy(): boolean {
    return this.jobs > 0;
  }
  /** Set when Cancel stopped a job; a queued re-run is then dropped. */
  private cancelled = false;
  async job<T>(run: () => Promise<T>): Promise<T | undefined> {
    this.jobs++;
    this.cancelled = false;
    try {
      await this.calc.ready(); // a restored Plot or Num view asks before the engine has started
      return await run();
    } catch (e) {
      // Cancel: keep what is shown. A failed call: nothing to show (the cell or readout stays empty).
      if (e instanceof CalcCancelled) this.cancelled = true;
      else console.warn("function app:", e);
      return undefined;
    } finally {
      this.jobs--;
    }
  }
  private readonly latest = new Map<string, number>();
  /** Run `run` unless a newer call with the same key started meanwhile; returns undefined if stale. */
  async fresh<T>(key: string, run: () => Promise<T>): Promise<T | undefined> {
    const n = (this.latest.get(key) ?? 0) + 1;
    this.latest.set(key, n);
    const r = await this.job(run);
    return this.latest.get(key) === n ? r : undefined;
  }
  private readonly flights = new Map<string, { again: boolean }>();
  /**
   * One engine call at a time per key: a request while one runs only marks it to run once more, with the
   * state as it is then (fast scrolling or tracing sends one call per settled screen, not one per key).
   */
  async single(key: string, body: () => Promise<void>): Promise<void> {
    const f = this.flights.get(key);
    if (f) {
      f.again = true;
      return;
    }
    const st = { again: false };
    this.flights.set(key, st);
    try {
      do {
        st.again = false;
        await body();
      } while (st.again && !this.cancelled);
    } finally {
      this.flights.delete(key);
    }
  }
}
