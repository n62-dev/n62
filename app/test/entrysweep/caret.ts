// SPDX-License-Identifier: GPL-3.0-or-later
// R955: where a key lands. The line's boxes read from MathLive's own model (`treeIn`, run in the page; independent of
// app/src/entry/), and the checks of the caret, the selection and a tap on the line (README.md):
//   c1  ▶ from the line's start visits every box, in reading order, never stays put, and ends at the line's end; ◀ walks the same
//       boxes back (walkProblem). The exponent a key wrote (x²'s 2, x⁻¹'s -1) is one step, so neither walk need enter it (R1068);
//   c2  ▶ then ◀ (and ◀ then ▶) leaves the caret where it was, except at an edge (turnProblem);
//   c3  a digit typed at the caret lands in the caret's box: that box gains exactly the digit (and a × before a stacked fraction,
//       R985), no other box changes (landProblem);
//   c4  Select takes a whole term, Select again grows it, Deselect shrinks back, a digit on a selection replaces exactly it
//       (growProblem, shrinkProblem, replaceProblem);
//   t1  a tap on a glyph's left half puts the caret before it, on its right half after it; before a mark is no stop (tapProblem).

/** One box of the line (a branch of an atom: the root's body, a numerator, an exponent, a bracket's body, a cell…): `path` names
 *  it (`` for the root, `<parent path>/<token index>.<branch>` below), `toks` are its own atoms in order (a leaf's LaTeX, `□` for an
 *  empty box's placeholder; an atom with boxes of its own is `<its LaTeX>[<branches>]`, its boxes follow it in `boxes`). */
export interface Box {
  path: string;
  toks: string[];
}
/** The line as boxes in reading order, the caret (its box, and how many of the box's tokens are before it) and the selection
 *  (its box and the tokens [from, to) it holds; `box` -1 when its ends are in two boxes). */
export interface Tree {
  boxes: Box[];
  /** The boxes of the line's empty boxes □, in reading order (MathLive's offsets: ∫'s limits before its integrand), each once. */
  holes?: number[];
  caret: { box: number; at: number };
  sel?: { box: number; from: number; to: number };
}

/** Run in the page (passed as source: self-contained): the field's model as a Tree. MathLive's private model (0.111): an atom's
 *  `branches` and `branch(name)` (its first atom is the box's start, type `first`), `parent`, `parentBranch`, `captureSelection`
 *  (a chip: one token, nothing inside is a box); the model's `at(offset)`, `selection`. */
export function treeIn(field: unknown): Tree {
  type A = {
    type: string; command?: string; value?: string; captureSelection?: boolean; parent?: A; parentBranch?: unknown;
    branches: unknown[]; branch: (b: unknown) => A[] | undefined; _rows?: unknown[][];
  };
  /** An atom's branches; an array's (a matrix, cases) are its cells `[row, col]`, which `branches` leaves out. */
  const branchesOf = (a: A): unknown[] => (a.type === "array" ? (a._rows ?? []).flatMap((row, r) => row.map((_, c) => [r, c])) : a.branches);
  const model = (field as { _mathfield: { model: { root: A; at: (o: number) => A; position: number; lastOffset: number; selection: { ranges: [number, number][] } } } })._mathfield.model;
  const boxes: Box[] = [];
  const where = new Map<string, number>(); // `<atom number>|<branch>` → its box index (a cell's branch() is a new array each time)
  const ids = new Map<A, number>();
  const key = (a: A | undefined, b: unknown): string => {
    if (a && !ids.has(a)) ids.set(a, ids.size);
    return `${a ? ids.get(a) : -1}|${name(b)}`;
  };
  // (R1052: the decimal comma, R57, is a group atom whose body holds the typed `,`: its LaTeX `{,}`, no "group")
  const comma = (a: A): boolean => a.type === "group" && (a.branch("body") ?? []).filter((x) => x.type !== "first").map((x) => x.value).join("") === ",";
  const leaf = (a: A): string => (a.type === "placeholder" ? "□" : comma(a) ? "{,}" : a.command?.startsWith("\\") ? a.command : a.value || a.command || a.type);
  /** A name (`\operatorname{par}`, R27b: the caret skips it) or a chip is one token: nothing inside it is a box. */
  const closed = (a: A): boolean => a.captureSelection === true || a.command === "\\operatorname" || a.command === "\\operatorname*";
  const name = (b: unknown): string => (typeof b === "string" ? b : JSON.stringify(b));
  const walk = (atoms: A[], path: string, owner: A, b: unknown): void => {
    const box: Box = { path, toks: [] };
    where.set(key(owner, b), boxes.length);
    boxes.push(box);
    const kids: [A, number][] = [];
    for (const a of atoms) {
      if (a.type === "first") continue;
      const own = closed(a) ? [] : branchesOf(a).filter((b) => (a.branch(b) ?? []).length > 0);
      box.toks.push(own.length > 0 ? `${leaf(a)}[${own.map(name).join(",")}]` : leaf(a));
      if (own.length > 0) kids.push([a, box.toks.length - 1]);
    }
    for (const [a, i] of kids) for (const b of branchesOf(a)) {
      const atomsOf = a.branch(b);
      if (atomsOf && atomsOf.length > 0) walk(atomsOf, `${path}/${i}.${name(b)}`, a, b);
    }
  };
  walk(model.root.branch("body") ?? [], "", model.root, "body");
  /** The box of the atom at `offset` and its index there (0: the box's start). */
  const spot = (offset: number): { box: number; at: number } => {
    const a = model.at(offset);
    const sib = a.parent?.branch(a.parentBranch) ?? [];
    const box = where.get(key(a.parent, a.parentBranch));
    return box === undefined ? { box: -1, at: -1 } : { box, at: sib.indexOf(a) };
  };
  const holes: number[] = [];
  for (let o = 0; o <= model.lastOffset; o++) {
    const b = model.at(o).type === "placeholder" ? spot(o).box : -1;
    if (b >= 0 && !holes.includes(b)) holes.push(b);
  }
  const tree: Tree = { boxes, caret: spot(model.position), ...(holes.length > 0 ? { holes } : {}) };
  const r = model.selection.ranges[0];
  if (r && r[0] !== r[1]) {
    const [lo, hi] = [spot(Math.min(r[0], r[1])), spot(Math.max(r[0], r[1]))];
    tree.sel = lo.box === hi.box ? { box: lo.box, from: lo.at, to: hi.at } : { box: -1, from: lo.at, to: hi.at };
  }
  return tree;
}

/** The source to evaluate in the page: `(${TREE_SRC})(field)`. */
export const TREE_SRC = treeIn.toString();

const show = (b: Box | undefined): string => (b ? `${b.path || "the line"} [${b.toks.join(" ")}]` : "(none)");
/** A box's text with its empty-box marks dropped (a digit typed into an empty box takes the □'s place). */
const own = (b: Box): string => b.toks.map((t) => t.replace(/^□/, "")).filter((t) => t !== "").join(" ");
/** The boxes inside the tokens [from, to) of box `i` (their paths start with its path and a token index in the range). */
const inside = (t: Tree, i: number, from: number, to: number): Set<number> => {
  const p = t.boxes[i]?.path ?? "";
  const out = new Set<number>();
  t.boxes.forEach((b, j) => {
    const m = b.path.startsWith(`${p}/`) ? /^\/(\d+)\./.exec(b.path.slice(p.length)) : null;
    if (m && Number(m[1]) >= from && Number(m[1]) < to) out.add(j);
  });
  return out;
};

const STACKED = /^\\d?frac(?![A-Za-z])/;
/** Whether token `k` of `box` is a stacked fraction (not the mixed number's \tfrac, nor ∂'s derivative: a fraction whose numerator
 *  box starts with \partial): R985 puts a × between a typed digit and it. The numerator is the box at `<path>/<k>.above`. */
const stackedAt = (t: Tree, box: Box, k: number): boolean =>
  STACKED.test(box.toks[k] ?? "") && !/^\\partial(?![A-Za-z])/.test(t.boxes.find((b) => b.path === `${box.path}/${k}.above`)?.toks[0] ?? "");

// ---- c3 --------------------------------------------------------------------------------------------------------------
/** c3: a digit typed at a caret (no selection, or an empty box shown selected) lands in the caret's box: the box's text gains
 *  exactly that digit, and no other box changes (bug list 5: `3÷4 ▶ xʸ 2 3 ◀◀ ⌫ 7` put the exponent on the 7). */
export function landProblem(before: Tree, after: Tree, digit: string): string | undefined {
  const c = before.caret.box;
  if (before.boxes.length !== after.boxes.length) return `the digit ${digit} changed the boxes (${before.boxes.length} → ${after.boxes.length})`;
  for (let i = 0; i < before.boxes.length; i++) {
    if (i === c) continue;
    const [b, a] = [before.boxes[i] as Box, after.boxes[i] as Box];
    if (own(b) !== own(a)) return `the digit ${digit} landed in ${show(a)}, not in the caret's box ${show(before.boxes[c])} (was ${show(b)})`;
  }
  const [b, a] = [before.boxes[c], after.boxes[c]];
  if (!b || !a) return `the caret is in no box`;
  const at = a.toks.map((t, k) => (t.startsWith(digit) ? k : -1)).filter((k) => k >= 0);
  // R985: a digit typed straight before a stacked fraction (not the mixed number's \tfrac, nor ∂'s derivative) gains a × after it, 3×½
  const frac = stackedAt(before, b, before.caret.at);
  const keep = (k: number) => (t: string, j: number): boolean => (j !== k || t !== "") && !(frac && j === k + 1 && t === "\\times");
  const gains = at.some((k) => own({ path: "", toks: a.toks.map((t, j) => (j === k ? t.slice(digit.length) : t)).filter(keep(k)) }) === own(b));
  return gains ? undefined : `the caret's box ${show(b)} became ${show(a)}, not the box with ${digit} added`;
}

// ---- c1, c2 ----------------------------------------------------------------------------------------------------------
/** A walk: the caret's place after each press (its offset and its box), from the start. */
export interface Step {
  pos: number;
  box: number;
  /** The line's last offset after the press (R974): it differs from the walk's line while ▶ has grown a matrix (R185). */
  last?: number;
}
/** The boxes a walk enters, in order, each once (a box met again after its children counts once). */
const entered = (w: readonly Step[]): number[] => {
  const seen: number[] = [];
  for (const s of w) if (!seen.includes(s.box)) seen.push(s.box);
  return seen;
};
const runs = (w: readonly Step[]): number[] => w.map((s) => s.box).filter((b, i, a) => i === 0 || a[i - 1] !== b);
/** c1: `right` is the walk ▶ by ▶ from the line's start (offset 0) to its end, `left` ◀ by ◀ back from there; `boxes` the line's
 *  box count, `last` its last offset, `empty` the boxes that hold an empty box □ in the reading order of their □s (emptyBoxes). No press stays put before the walk's end, ▶ ends
 *  at the line's end and ◀ at its start. On a line without an empty box ▶ enters every box in reading order and ◀ goes through the
 *  same boxes back. While an empty box is ahead ▶ goes on to it (R10, entry/stops.ts nextBox), so there ▶ must reach every empty
 *  box and ◀ (which has no such jump) every box (the order is not asked: the walk starts in the line's own box, wherever its □ is). */
export function walkProblem(walkRight: readonly Step[], walkLeft: readonly Step[], boxes: number, last: number, empty: readonly number[] = [], passed: readonly number[] = []): string | undefined {
  for (const [w, key, end] of [[walkRight, "▶", last], [walkLeft, "◀", 0]] as const) {
    // (R974: a press that changed the line did not stay put: ▶ at the end of a Shift + 5 matrix's last column adds a column, the
    // next ▶ takes it back on the way out (R185), and both may read the same offset)
    for (let i = 1; i < w.length; i++) if ((w[i] as Step).pos === (w[i - 1] as Step).pos && (w[i] as Step).last === (w[i - 1] as Step).last) return `${key} stayed at ${(w[i] as Step).pos}, not at the line's ${key === "▶" ? "end" : "start"}`;
    if ((w.at(-1) as Step).pos !== end) return `${key} stopped at ${(w.at(-1) as Step).pos}, not at the line's ${key === "▶" ? "end" : "start"} ${end}`;
    // (R989: a ▶ that grew a matrix can stand at the walk's line's last offset, in the column it added: that is no end)
    const tail = (w.at(-1) as Step).last;
    if (tail !== undefined && tail !== last) return `${key} stopped at ${end} in a column ▶ added (the line's last offset ${tail}, not ${last})`;
  }
  // (the boxes are those of the walk's line: a step on a grown matrix's line is left out, R974)
  const own = (w: readonly Step[]): Step[] => w.filter((s) => s.last === undefined || s.last === last);
  const [right, left] = [own(walkRight), own(walkLeft)];
  const order = entered(right);
  const all = Array.from({ length: boxes }, (_, i) => i);
  // (R1068: a box a walk may pass without entering it; one it does enter is still held to the order and to the walk back)
  const missed = (w: readonly number[], want: readonly number[]): number[] => want.filter((b) => !w.includes(b) && !passed.includes(b));
  const say = (key: string, xs: number[], what = "box"): string => `${key} skipped the ${what}${xs.length > 1 ? "es" : ""} ${xs.join(", ")} (of ${boxes})`;
  if (empty.length > 0) {
    const m = missed(order, empty);
    if (m.length > 0) return say("▶", m, "empty box");
    const l = missed(entered(left), all);
    return l.length > 0 ? say("◀", l) : undefined;
  }
  const skipped = missed(order, all);
  if (skipped.length > 0) return say("▶", skipped);
  if (order.join() !== all.filter((b) => order.includes(b)).join()) return `▶ entered the boxes in the order ${order.join(", ")}, not in reading order`;
  const [r, l] = [runs(right), runs(left)];
  if (r.join() !== [...l].reverse().join()) return `◀ walked the boxes ${l.join(" ")}, not ▶'s ${r.join(" ")} back`;
  return undefined;
}
/** The boxes of a tree that hold an empty box (□), in the reading order of their □s. */
export const emptyBoxes = (t: Tree): number[] => t.holes ?? [];
/** R1068: the boxes of a tree shaped as an exponent a key writes, x²'s 2 or x⁻¹'s -1. Read from the line alone, so an xʸ
 *  exponent typed with the same digits may be passed too: its stops are fixedexp.spec.ts's to hold. */
export const keyExponents = (t: Tree): number[] =>
  t.boxes.flatMap((b, i) => (b.path.endsWith(".superscript") && (b.toks.join(" ") === "2" || b.toks.join(" ") === "− 1") ? [i] : []));

/** c2: from `at`, a key then its opposite came back to `back`; `moved` where the first key put the caret. Not asked at the edge
 *  the first key goes to (it cannot move). */
export function turnProblem(at: number, moved: number, back: number, keys: "▶◀" | "◀▶", last: number): string | undefined {
  if (keys === "▶◀" ? at === last : at === 0) return undefined;
  if (moved === at) return `${keys[0]} stayed at ${at}`;
  return back === at ? undefined : `${keys} went ${at} → ${moved} → ${back}, not back to ${at}`;
}

// ---- c4 --------------------------------------------------------------------------------------------------------------
// (R1052: a bare `,` is no number character: a typed comma is a separator, only the decimal comma `{,}` is part of a number)
const NUMERIC = /^(?:\d|\.|\{,\})$/;
const OPERATOR = /^(?:[+\-=<>]|\\times|\\cdot|\\div|\\pm|\\le|\\ge|\\ne)$/;
/** c4, Select from a caret: the selection is a whole term: in one box, not empty, not only operators, and no number cut in two. */
export function termProblem(t: Tree): string | undefined {
  const s = t.sel;
  if (!s) return "Select selected nothing";
  if (s.box < 0) return "Select's selection has its ends in two boxes";
  const toks = t.boxes[s.box]?.toks ?? [];
  const part = toks.slice(s.from, s.to);
  if (part.length === 0) return "Select's selection is empty";
  if (part.every((x) => OPERATOR.test(x)) && !toks.every((x) => OPERATOR.test(x))) return `Select took only the operator ${part.join(" ")}`; // (a box of operators alone, arctan(±): nothing else to take)
  const cut = (k: number): boolean => k > 0 && k < toks.length && NUMERIC.test(toks[k - 1] as string) && NUMERIC.test(toks[k] as string);
  if (cut(s.from) || cut(s.to)) return `Select cut a number: [${part.join(" ")}] of [${toks.join(" ")}]`;
  return undefined;
}
/** Whether selection `b` of tree `tb` holds selection `a` of tree `ta` (one line): the same box with a wider span, or an outer box
 *  whose span holds the token `a`'s box hangs from. */
function holds(ta: Tree, a: NonNullable<Tree["sel"]>, tb: Tree, b: NonNullable<Tree["sel"]>): boolean {
  const [pa, pb] = [ta.boxes[a.box]?.path, tb.boxes[b.box]?.path];
  if (pa === undefined || pb === undefined) return false;
  if (pa === pb) return b.from <= a.from && b.to >= a.to && b.to - b.from > a.to - a.from;
  const m = pa.startsWith(`${pb}/`) ? /^\/(\d+)\./.exec(pa.slice(pb.length)) : null;
  return m !== null && Number(m[1]) >= b.from && Number(m[1]) < b.to;
}
/** c4, Select on a selection: it grows to a selection that holds the old one, unless the old one was the whole line. */
export function growProblem(before: Tree, after: Tree): string | undefined {
  const [a, b] = [before.sel, after.sel];
  if (!a || a.box < 0) return undefined;
  if (a.box === 0 && a.from === 0 && a.to === (before.boxes[0]?.toks.length ?? 0)) return undefined; // (the whole line: a silent press, R279)
  if (!b || b.box < 0) return `Select dropped the selection [${a.from}, ${a.to}) of ${show(before.boxes[a.box])}`;
  return holds(before, a, after, b) ? undefined : `Select went from [${a.from}, ${a.to}) of ${show(before.boxes[a.box])} to [${b.from}, ${b.to}) of ${show(after.boxes[b.box])}, which does not hold it`;
}
/** The selection is one empty box's □ alone (MathLive's caret in an empty box). */
const lone = (t: Tree): boolean => t.sel !== undefined && t.sel.box >= 0 && t.sel.to - t.sel.from === 1 && t.boxes[t.sel.box]?.toks[t.sel.from] === "□";
/** c4, Deselect after Select grew `was` (a selection, or the caret at `pos`): it goes back to it. */
export function shrinkProblem(was: { sel?: Tree["sel"]; pos: number }, after: Tree, afterPos: number): string | undefined {
  const [w, a] = [was.sel, after.sel];
  // (R974: the caret in an empty box is its □ selected, as caretOnly reads it: Deselect back to a lone □ at the caret is the caret)
  if (!w) return a && !(lone(after) && afterPos === was.pos) ? `Deselect left [${a.from}, ${a.to}) selected, not the caret at ${was.pos}` : afterPos === was.pos ? undefined : `Deselect put the caret at ${afterPos}, not back at ${was.pos}`;
  if (!a || a.box !== w.box || a.from !== w.from || a.to !== w.to) return `Deselect went to ${a ? `[${a.from}, ${a.to}) of box ${a.box}` : `the caret ${afterPos}`}, not back to [${w.from}, ${w.to}) of box ${w.box}`;
  return undefined;
}
/** c4: a digit typed on a selection replaces exactly the selection: its box keeps the tokens around it and gets the digit in its
 *  place, the boxes inside it go, every other box stays. */
export function replaceProblem(before: Tree, after: Tree, digit: string): string | undefined {
  const s = before.sel;
  if (!s || s.box < 0) return undefined;
  const gone = inside(before, s.box, s.from, s.to);
  const kept = before.boxes.filter((_, i) => !gone.has(i));
  const box = before.boxes[s.box] as Box;
  const wanted = (mid: string[]): string[] => kept.map((b) => (b === box ? own({ path: b.path, toks: [...b.toks.slice(0, s.from), ...mid, ...b.toks.slice(s.to)] }) : own(b)));
  const want = wanted([digit]);
  const got = after.boxes.map(own);
  if (want.join("\u0000") === got.join("\u0000")) return undefined;
  // R985 (as landProblem): a digit before a stacked fraction gains a × after it, or not (v1 catches a `2 ½` that computes a product)
  if (stackedAt(before, box, s.to) && wanted([digit, "\\times"]).join("\u0000") === got.join("\u0000")) return undefined;
  const i = want.findIndex((w, k) => w !== got[k]);
  return `${digit} on the selection [${box.toks.slice(s.from, s.to).join(" ")}] of ${show(box)} left box ${i} as [${got[i] ?? "(none)"}], not [${want[i] ?? "(none)"}]`;
}

// ---- t1 --------------------------------------------------------------------------------------------------------------
/** t1: a tap on the left half of the glyph at offset `k` puts the caret at k − 1 (before it), on its right half at k (after it).
 *  R1058: right before a mark (∂) is no stop (R27b, entry/stops.ts MARK_AHEAD), so there both halves put it after the glyph
 *  (`if ` and ∫'s d, the other marks, are no glyphs of t1's: runner.ts leaves them out; a typed letter d is a plain glyph).
 *  `hole`: the range of a lone □ the tap selected (MathLive's caret in an empty box: lineTouch.ts selects the □ at or right after
 *  the point, R47); R974: it is the caret on that side when one of its ends is there (`∂□`, the right half of ∂ selects the □). */
export function tapProblem(k: number, half: "l" | "r", glyph: string, pos: number, collapsed: boolean, hole?: readonly [number, number]): string | undefined {
  const after = half === "r" || glyph === "∂";
  const want = after ? k : k - 1;
  const tap = `a tap on the ${half === "l" ? "left" : "right"} half of ${glyph} (offset ${k})`;
  if (!collapsed) return `${tap} selected, not a caret`;
  if (hole && Math.min(...hole) === (after ? want : want - 1) && Math.max(...hole) - Math.min(...hole) === 1) return undefined;
  return pos === want ? undefined : `${tap} put the caret at ${pos}, not ${want} (${after ? "after" : "before"} it)`;
}
