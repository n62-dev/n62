// SPDX-License-Identifier: GPL-3.0-or-later
// R346: the names of the parser's units mode (parse.ts): each appearance read (parseValues.ts nameChip), whether it is in a
// script or bound, the free names that take a unit slot and where (UnitsInfo.names), and the second pass's plan, which
// multiplies every free appearance of a name by its slot. Plain functions on the parser's fields.
import type { Json } from "./emit.ts";
import type { UnitsInfo } from "./parseTables.ts";

/** One appearance of a name in units mode: its engine name, the LaTeX index right after it, read in a script, and bound. */
export interface NameApp {
  name: string;
  at: number;
  script: boolean;
  bound: boolean;
}

/** What these read of the parser. */
export interface NameReader {
  readonly apps: NameApp[];
  inScript: number;
  readonly nameSlot: Map<string, { pasu: string; id: string }>;
}

/** `read` with the names it reads in a script (an exponent, a root's index, a log's base, a bound): no slot there. */
export function inside<T>(pr: NameReader, read: () => T): T {
  pr.inScript++;
  try {
    return read();
  } finally {
    pr.inScript--;
  }
}

/** The appearances of `name` read since `from` (an index into `apps`) are bound by the construct just read (∫, ∑, d/dx, …). */
export function bind(pr: NameReader, from: number, name: unknown): void {
  for (const a of pr.apps.slice(from)) if (a.name === name) a.bound = true;
}

/** The free names with a place outside a script (UnitsInfo.names), in written order, each at its first such place. */
export function freeNames(pr: NameReader): NonNullable<UnitsInfo["names"]> {
  const out = new Map<string, { name: string; at: number; slot?: string }>();
  for (const a of pr.apps) {
    if (a.bound || a.script || out.has(a.name)) continue;
    const id = pr.nameSlot.get(a.name)?.id;
    out.set(a.name, { name: a.name, at: a.at, ...(id !== undefined ? { slot: id } : {}) });
  }
  return [...out.values()].sort((a, b) => a.at - b.at);
}

/** The second pass's factor for each appearance: its name's `pasu<i>`, none for a bound one. */
export const planOf = (pr: NameReader): (string | undefined)[] => pr.apps.map((a) => (a.bound ? undefined : pr.nameSlot.get(a.name)?.pasu));

/** G387's `lone`: the whole formula `json` is one name, read once, times its slot (`plan`'s factor): that slot's index in
 *  `slots`; else -1. */
export function loneOf(pr: NameReader, json: Json, plan: readonly (string | undefined)[] | undefined, slots: readonly string[]): number {
  const one = pr.apps.length === 1 ? pr.nameSlot.get((pr.apps[0] as NameApp).name) : undefined;
  return one && Array.isArray(json) && json.length === 3 && json[0] === "Multiply" && json[2] === plan?.[0] ? slots.indexOf(one.id) : -1;
}
