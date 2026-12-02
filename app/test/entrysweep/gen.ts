// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's key sequences. The keys are read from spec/keyboard.yaml (a new key joins by itself): every key and
// layer whose action types, inserts (not Store ▶, which opens a name prompt), moves the caret left or right, deletes, selects,
// copies, pastes or enters, and every cell of the Tmpl palette (`templates:`, R10; DMS among them), pressed through the palette. A sequence is 3 to 25 presses in Home or CAS, in textbook or line entry, drawn by the sweep's PRNG
// (tools/probes/sweep/gen.ts lcg), weighted towards the templates and the moves; after a key that inserts, ⌫ follows at once
// one time in four (b6's pair). Each sequence starts with a number on the clipboard (CLIPS), so a Paste press puts it on the line.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { lcg } from "../../../tools/probes/sweep/gen.ts";

export type Layer = "primary" | "shift" | "alpha";
/** One press: the key id and the layer it is pressed in (Shift or Alpha is tapped first). */
export interface Press {
  key: string;
  layer: Layer;
}
/** The kind of a press, for the weights and the checks: a template insert, any other insert or typed character, a move
 *  (◀ ▶ Select Deselect Copy), ⌫, Del, Paste, Enter. */
export type Kind = "template" | "type" | "move" | "bksp" | "del" | "paste" | "enter";
export interface KeyOf extends Press {
  kind: Kind;
  /** The key's insert takes the term before it (`#@`). */
  takes: boolean;
}
export interface Sequence {
  /** `<seed>:<index>`. */
  id: string;
  view: "home" | "cas";
  entry: "textbook" | "line";
  presses: Press[];
  /** What the clipboard holds when the sequence starts (runner.ts reset). */
  clip: string;
}

/** A press of a Tmpl palette cell: its key is `tmpl:<cell id>` (the runner taps Tmpl, then the cell). */
export const PALETTE = "tmpl:";
/** What a sequence's clipboard may hold: Paste's forms (docs/04 2.6: an integer, a decimal, a sign, an E part, `i` parts, a list),
 *  bug list 5's 36 first. */
export const CLIPS = ["36", "7", "-1.5", "0.25", "2.5E-3", "1+2*i", "{1,16}"];

const here = dirname(fileURLToPath(import.meta.url));
interface Act { type?: string; insert?: string; cmd?: string; special?: string; opens?: boolean }

/** A template: an insert with a box, a bracket pair or a power (as the ⌫ grid's isTemplate). */
const isTemplate = (latex: string): boolean => /#|\\left|\^/.test(latex);
const MOVES = new Set(["moveToPreviousChar", "moveToNextChar"]);
const SPECIALS: Record<string, Kind> = { selectGrow: "move", selectShrink: "move", copy: "move", paste: "paste", enter: "enter" };

/** The pressable keys of spec/keyboard.yaml, each with its kind. */
export function keysOf(yamlText: string = readFileSync(join(here, "../../../spec/keyboard.yaml"), "utf8")): KeyOf[] {
  const doc = parse(yamlText) as { keys: Record<string, unknown>[]; templates?: { items: { id: string; insert?: string }[] } };
  const out: KeyOf[] = [];
  for (const key of doc.keys) {
    for (const layer of ["primary", "shift", "alpha"] as const) {
      const a = key[layer] as Act | undefined;
      if (!a) continue;
      const k = { key: key["id"] as string, layer };
      if (a.type !== undefined) out.push({ ...k, kind: "type", takes: false });
      else if (a.insert !== undefined && !a.opens) out.push({ ...k, kind: isTemplate(a.insert) ? "template" : "type", takes: a.insert.includes("#@") });
      else if (a.cmd === "deleteBackward") out.push({ ...k, kind: "bksp", takes: false });
      else if (a.cmd === "deleteForward") out.push({ ...k, kind: "del", takes: false });
      else if (a.cmd !== undefined && MOVES.has(a.cmd)) out.push({ ...k, kind: "move", takes: false });
      else if (a.special !== undefined && SPECIALS[a.special] !== undefined) out.push({ ...k, kind: SPECIALS[a.special] as Kind, takes: false });
    }
  }
  for (const c of doc.templates?.items ?? []) {
    if (c.insert !== undefined) out.push({ key: `${PALETTE}${c.id}`, layer: "primary", kind: isTemplate(c.insert) ? "template" : "type", takes: c.insert.includes("#@") });
  }
  return out;
}

/** The weight of each kind (out of 100): the templates and the moves first, then digits and the other typed keys. */
export type Weights = [Kind | "digit", number][];
export const WEIGHTS: Weights = [["template", 34], ["digit", 22], ["type", 10], ["move", 16], ["bksp", 10], ["del", 3], ["paste", 2], ["enter", 3]];

/** `count` sequences from `seed`: the same seed gives the same sequences. `weights`: another mix (R954's value sequences). */
export function generate(seed: number, count: number, keys: KeyOf[] = keysOf(), weights: Weights = WEIGHTS): Sequence[] {
  const r = lcg(seed);
  const rc = lcg(seed ^ 0x2545f491); // (the clipboard's own stream: the presses do not depend on it)
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const isDigit = (k: KeyOf): boolean => /^d\d$/.test(k.key) && k.layer === "primary";
  const pools = new Map<Kind | "digit", KeyOf[]>();
  for (const [kind] of weights) pools.set(kind, keys.filter((k) => (kind === "digit" ? isDigit(k) : k.kind === kind && !(kind === "type" && isDigit(k)))));
  const total = weights.reduce((s, [k, w]) => s + ((pools.get(k)?.length ?? 0) > 0 ? w : 0), 0);
  const bksp = keys.find((k) => k.kind === "bksp") as KeyOf;
  const draw = (): KeyOf => {
    let x = r() * total;
    for (const [kind, w] of weights) {
      const pool = pools.get(kind) ?? [];
      if (pool.length === 0) continue;
      if ((x -= w) < 0) return pick(pool);
    }
    return pick(keys);
  };
  const out: Sequence[] = [];
  for (let i = 0; i < count; i++) {
    const view = r() < 0.5 ? "home" : "cas";
    const entry = r() < 0.5 ? "textbook" : "line";
    const len = 3 + Math.floor(r() * 23);
    const presses: Press[] = [];
    while (presses.length < len) {
      const k = draw();
      presses.push({ key: k.key, layer: k.layer });
      if ((k.kind === "template" || k.kind === "type") && presses.length < len && r() < 0.25) presses.push({ key: bksp.key, layer: bksp.layer });
    }
    out.push({ id: `${seed}:${i}`, view, entry, presses, clip: CLIPS[Math.floor(rc() * CLIPS.length)] as string });
  }
  return out;
}

/** A press as written in a failure and the known file: `d5`, `shift+div`, `alpha+x`. */
export const pressName = (p: Press): string => (p.layer === "primary" ? p.key : `${p.layer}+${p.key}`);
/** A press read back from its name. */
export const pressOf = (name: string): Press => {
  const [a, b] = name.split("+");
  return b === undefined ? { key: a as string, layer: "primary" } : { key: b, layer: a as Layer };
};
/** The taps of a press (helpers.ts tap): the layer's key first; a palette cell's is Tmpl (the runner taps the cell). */
export const tapsOf = (p: Press): string[] => (p.key.startsWith(PALETTE) ? ["tmpl"] : p.layer === "primary" ? [p.key] : [p.layer, p.key]);
