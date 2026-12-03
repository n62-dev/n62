// SPDX-License-Identifier: GPL-3.0-or-later
// G820: the nightly casback's clock (app/scripts/casback.ts). `over()` is true once the time budget has passed (no new question or law
// starts after it); `timed(id, fn)` runs one and prints `  casback SLOW <id> <seconds> s` at once when it took over `slowS` seconds, so a
// step that is killed later still leaves its slow questions in the log. The clock is a parameter, for the test. Erasable TypeScript only.
export interface Clock {
  /** True once more than `seconds` have passed since the clock started. */
  over(): boolean;
  /** Runs `fn`; a run over the slow limit says so through `say`. */
  timed<T>(id: string, fn: () => T): T;
}

export function casbackClock(seconds: number, slowS: number, say: (line: string) => void, now: () => number = () => performance.now(), start: number = now()): Clock {
  return {
    over: () => (now() - start) / 1000 >= seconds,
    timed<T>(id: string, fn: () => T): T {
      const t = now();
      try {
        return fn();
      } finally {
        const s = (now() - t) / 1000;
        if (s > slowS) say(`  casback SLOW ${id} ${s.toFixed(1)} s`);
      }
    },
  };
}
