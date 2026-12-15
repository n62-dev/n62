// SPDX-License-Identifier: GPL-3.0-or-later
// R34 (F30): the entry line survives a kill. Android kills a background app when memory runs short, so on hide the
// line is stored with the view it was typed in and the values of its chips; at start it comes back into that view.
// Enter (and every other clear of the line) clears it, so a computed line never comes back. R1008: Units' line is its own,
// kept beside Home/CAS's in the same record (`units`), so a kill in either place keeps both.
// The reader (kept.ts) loads lazily: only this save path is in the start chunk.
import type { ChipTable } from "../input/chips.ts";
import type { Kv } from "../state/storage.ts";

/** The store key (stamped like every other key, state/storage.ts). */
export const LINE_KEY = "entry";

export interface KeptLine {
  view: "home" | "cas" | "units"; // (R1008: Units' own line)
  latex: string;
  chips: ChipTable;
}

/** The two lines read back (R1008): Home/CAS's, if it was typed in the view asked for, and Units'. */
export interface KeptLines {
  line?: KeptLine | undefined;
  units?: KeptLine | undefined;
}

/** The stored record: Home/CAS's line (`latex` "" when only Units' is kept) and Units' own beside it; null when both are empty. */
export function keptRecord(line: KeptLine | null, units: KeptLine | null): object | null {
  if (!line && !units) return null;
  const home = line && line.view !== "units" ? line : null;
  return { view: home?.view ?? "home", latex: home?.latex ?? "", chips: home?.chips ?? {}, ...(units ? { units: { latex: units.latex, chips: units.chips } } : {}) };
}

/** What is stored for a line: null when it is empty (nothing to keep). `chips` are the line's own (`entry.chips`). */
export function lineRecord(view: KeptLine["view"], latex: string, chips: ChipTable): KeptLine | null {
  return latex === "" ? null : { view, latex, chips };
}

export interface LineKeeper {
  /** The kept Home/CAS line, if it was typed in `view` (any of the two for "units": the line set aside while Units is up), and Units'. */
  read(view: string): Promise<KeptLines>;
  /** Store Home/CAS's line and Units' (R1008), or (null) clear one: a line emptied (Enter, Esc) must not come back after a kill. */
  save(line: KeptLine | null, units: KeptLine | null): void;
}

/** Reads and writes the kept line; writes only when there is something new to store or something stored to clear. */
export function lineKeeper(kv: Kv): LineKeeper {
  let stored = false;
  return {
    async read(view) {
      const x = await kv.get<unknown>(LINE_KEY);
      if (x == null) return {};
      stored = true; // a damaged record or another view's line is cleared too, at the next save
      return (await import("./kept.ts")).keptLines(x, view);
    },
    save(line, units) {
      const rec = keptRecord(line, units);
      if (!rec && !stored) return;
      stored = rec !== null;
      // R1010: a chip taken from a row (a unit result's unit) is the session's proxy, which IndexedDB cannot copy
      void kv.set(LINE_KEY, rec && (JSON.parse(JSON.stringify(rec)) as object));
    },
  };
}
