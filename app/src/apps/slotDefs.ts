// SPDX-License-Identifier: GPL-3.0-or-later
// R370 (owner, 2026-11-16: "F1…F0 callable from Home"): each Function slot that compiles is a function of the engine,
// `F1(x):=…`, defined through the definitions log (engine/defs.ts: one `fn` entry, replayed at start) and registered as the
// plain pair F1↔F1 (state/nameStore.ts, the `names` key); a slot cleared or emptied is purged and its pair dropped. Home and
// CAS reach it by name, `\operatorname{F1}\left(2.5\right)` (Vars inserts the call form, R117); letters typed apart stay a
// product (R354, R355). Loaded with the app shell's chunk (apps/shellOpen.ts) and the job chunk (state/jobRun.ts).
import type { UserName } from "../calc/port.ts";
import { functionsIn } from "../engine/giacPrint.ts";
import type { Session } from "../state/session.svelte.ts";
import { startNames } from "../state/namesStart.ts";

/** The slots' engine names, as the Function app names them (slots.svelte.ts slotNames("F")): F1…F9, then F0. */
export const SLOT_FUNCTIONS: readonly string[] = Array.from({ length: 10 }, (_, i) => `F${(i + 1) % 10}`);
const SLOTS: ReadonlySet<string> = new Set(SLOT_FUNCTIONS);

/** The Giac text that sets slot `name` in the engine: its definition in x (`giac`, the app's compiled text), or its purge
 *  when the slot holds no function (""). */
export const slotCommand = (name: string, giac: string): string => (giac ? `${name}(x):=${giac}` : `purge(${name})`);

/** Whether a line's Giac text calls a slot that is set (a slot name the definitions log holds as a function): the count of
 *  `event:slot-call`. Read with G105's reader (giacPrint.ts functionsIn: a call, never a string's word). */
export function callsSlot(giac: string, names: readonly UserName[]): boolean {
  const set = new Set(names.filter((n) => n.kind === "fn" && SLOTS.has(n.name)).map((n) => n.name));
  return set.size > 0 && functionsIn(giac, "typed").some((n) => set.has(n));
}

/** One slot's change at a time, in the order the app made them (an edit, then Clear, never ends defined). */
let chain: Promise<unknown> = Promise.resolve();

/** Slot `name` defined in the engine as `giac` (or purged, ""), its pair registered (or dropped), and Vars' names read
 *  again. The registry's start runs first (a pair committed before it would end the seed of old data). A Cancel or a crash
 *  meanwhile leaves the engine as it is: the next edit of the slot defines it again. R1088 (F631): the answer is the words
 *  of the engine's `captured` refusal (G912), which the slot shows; "" when the engine accepts; undefined when nothing was
 *  decided (a Cancel, a crash, another error: R1088f1's retry then keeps the refusal). */
export function setSlot(session: Session, name: string, giac: string): Promise<string | undefined> {
  const run = async (): Promise<string | undefined> => {
    await startNames(session);
    const { digits, angle, format } = session.settings;
    let set = giac !== "";
    let why: string | undefined;
    try {
      const r = await session.calc.home(slotCommand(name, giac), { digits, angle, format });
      if (r.ok) why = "";
      // G912: a definition the engine refuses (it would read this slot's x in a function it calls) never leaves the slot's old one
      if (set && !r.ok) {
        set = false;
        if (r.error === "captured") why = r.display;
        await session.calc.home(slotCommand(name, ""), { digits, angle, format });
      }
    } catch {
      return why;
    }
    const m = await import("../state/nameStore.ts");
    await (set ? m.names.commit([{ display: name, engine: name }]) : m.names.drop(name));
    await session.refreshNames();
    return why;
  };
  const done = chain.then(run, run);
  chain = done;
  return done;
}
