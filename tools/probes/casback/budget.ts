// SPDX-License-Identifier: GPL-3.0-or-later
// G820: the nightly casback's clock (app/scripts/casback.ts). `over()` is true once the time budget has passed (no new question or law
// starts after it); `timed(id, fn)` runs one and prints `  casback SLOW <id> <seconds> s` at once when it took over `slowS` seconds, so a
// step that is killed later still leaves its slow questions in the log. The clock is a parameter, for the test. Erasable TypeScript only.
// `tooCostly`: a question the check does not ask (a wasm call cannot be interrupted, so one that never returns ends the step; see below).
export interface Clock {
  /** True once more than `seconds` have passed since the clock started. */
  over(): boolean;
  /** Runs `fn`; a run over the slow limit says so through `say`. */
  timed<T>(id: string, fn: () => T): T;
}

/** `trace`: every question or law says `  casback AT <id>` before it runs (the last such line of a killed run is the one that hung). */
export function casbackClock(seconds: number, slowS: number, say: (line: string) => void, now: () => number = () => performance.now(), trace = false, start: number = now()): Clock {
  return {
    over: () => (now() - start) / 1000 >= seconds,
    timed<T>(id: string, fn: () => T): T {
      if (trace) say(`  casback AT ${id}`);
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

/** G820: Giac's exact `simplify(9.81^factorial(n))` takes 0.3 s at n = 7, 15 s at 8, over 130 s at 9 (a decimal is a rational there, so the
 *  power is a number of millions of digits); seed 20789's `9.81^(10!)/e^0.3` never returned and a wasm call cannot be interrupted, so the
 *  step was killed (A273's nightlies 273–278). A subject with a power and a factorial of 8 or more is not asked. Null when it is asked. */
export function tooCostly(subject: string): string | null {
  if (!subject.includes("^")) return null;
  const big = [...subject.matchAll(/factorial\((\d+)\)/g)].find((m) => Number(m[1]) >= 8);
  return big ? `a power beside factorial(${big[1]}): Giac's exact simplify of 9.81^factorial(9) runs over 130 s (G820)` : null;
}
