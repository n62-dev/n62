// SPDX-License-Identifier: GPL-3.0-or-later
// R630: a list or matrix before a bracket gives its element, `L(2)`, `M(1,2)`, `M(2)` a row, from 1 (the parser's Index,
// written as Giac's `of`: `L(2)`, `([3/2,9/4,3])(2)`, `pasr_ans(2)`). Giac truncates an index that is no whole number
// (`L(2.5)` is L(2)), drops a third index of a matrix (`M(1,2,3)` is M(1,2)) and answers one outside with its raw
// "Invalid dimension"; so each `of` part whose target is a list is checked first: whole numbers in 1..size (rows, then
// columns), one index for a list, one or two for a matrix, refused with our words otherwise. An index with a free name
// (CAS), or one that is no real number, is left to Giac; √2, π and e are numbers, so not whole. Engine code: no UI.
// Only erasable TypeScript syntax.
import { enEngine } from "../i18n/enEngine.ts";
import { changesState } from "./novalue.ts";
import { isName, names, withoutStrings } from "./giacPrint.ts";
import { isOurName } from "./ourNames.ts";
import { typedName } from "./nameRegistryStart.ts";
import { GREEK_NAMES } from "./standIns.ts";
import type { Giac } from "./numericRead.ts";
import { treeOf, type TreeNode } from "./tree.ts";

export type IndexRefusal = "indexOutside" | "indexNotWhole";

/** Cheap text test: a call of a name `isList` says holds a list or matrix, or a bracket right after a list literal or a
 *  chip in brackets (`([1,2])(2)`). */
export function mayIndexList(input: string, isList: (name: string) => boolean): boolean {
  const t = withoutStrings(input, "", "typed");
  return t.includes(")(") || t.includes("](") || [...names(t, "typed")].some((n) => n.call && isList(n.name));
}

/** The Greek letters' spellings an engine name of a pair is written with (`DeltaT` for ΔT; nameRegistry.ts spell). */
const SPELLINGS = GREEK_NAMES.filter((g) => g !== "-").map((g) => (g.endsWith("_") ? g.slice(0, -1) : g));

/** The name a refusal says for target `leaf` (Giac's print, the engine name), as the user typed it, or undefined: our own
 *  names (a chip's), and a name whose display may differ from it. typedName gives a built-in letter's (`omega` ω, `theta`
 *  θ) and, where the session's pairs are set, a pair's (`DeltaT` ΔT); the worker holds no pairs, so there a name that may
 *  be one (a Greek spelling in it, or `_` at its end: `sigmamax_`) is not said rather than said in our spelling. */
export function shownName(leaf: string): string | undefined {
  if (!isName(leaf) || isOurName(leaf)) return undefined;
  const typed = typedName(leaf);
  if (typed !== leaf) return typed;
  return leaf.endsWith("_") || SPELLINGS.some((g) => leaf.includes(g)) ? undefined : leaf;
}

/** "1 row", "3 rows" (and columns, elements): the count with its word, singular for 1. */
const count = (n: number, one: string, many: string): string => (n === 1 ? one : many.replace("{n}", String(n)));

/** Whole: 2 for an integer, or a real number with no free name (a float, a fraction, `sqrt(16)`, `ln(8)/ln(2)`) whose
 *  difference from its rounding simplifies to 0; 1 for any other such number (`2.5`, `sqrt(2)`, `pi`, `e`: fix round 3);
 *  0 for an index with a free name, or one that is no real number (`i`), which is left to Giac. A whole number Giac cannot
 *  prove whole is refused, never truncated. */
const whole = (x: string): string =>
  `when(type(${x})==DOM_INT,2,when(lname(${x})==[] and type(evalf(${x}))==DOM_FLOAT,when(simplify(${x}-round(${x}))==0,2,1),0))`;
/** Outside 1..n (`x` whole). */
const outside = (x: string, n: string): string => `(${x}<1 or ${x}>${n})`;

/** For a target `v` and its index list `a` (`eval(tail([op(part)]))`: `[eval(seq)]` would hold a seq as one element):
 *  [code, rows, columns, flat]; code 0 fine (or not a list), 1 no whole
 *  number, 2 outside. A matrix (is_matrix) takes one or two indices; a flat list one; a list of lists that is no matrix
 *  is left to Giac. (No `not`: Giac reads `not f(v),…` as a sequence.) */
const CHECK =
  "(v,a)->when(type(v)!=DOM_LIST,[0,0,0,0]," +
  "when(count_eq(DOM_LIST,apply(type,v))==0," +
  `when(size(a)!=1,[2,size(v),0,1],when(${whole("a[0]")}==1,[1,size(v),0,1],when(${whole("a[0]")}==2 and ${outside("a[0]", "size(v)")},[2,size(v),0,1],[0,0,0,0]))),` +
  "when(is_matrix(v)," +
  `when(size(a)>2,[2,rowdim(v),coldim(v),0],when(${whole("a[0]")}==1 or (size(a)==2 and ${whole("a[1]")}==1),[1,rowdim(v),coldim(v),0],` +
  `when((${whole("a[0]")}==2 and ${outside("a[0]", "rowdim(v)")}) or (size(a)==2 and ${whole("a[1]")}==2 and ${outside("a[1]", "coldim(v)")}),[2,rowdim(v),coldim(v),0],[0,0,0,0]))),[0,0,0,0])))`;

/** The `of` parts of `t` whose target is a leaf (a name) or a list literal, in the order met. */
function ofParts(t: TreeNode, out: TreeNode[]): TreeNode[] {
  if (t.kind === 1 && t.head === "of" && t.children.length === 2 && (t.children[0]!.kind === 0 || t.children[0]!.kind === 2)) out.push(t);
  for (const c of t.children) ofParts(c, out);
  return out;
}

/** R630: the refusal of `input` (typed decimals exact) for an index of a list or matrix it holds that is no whole number,
 *  or is outside, with its words; null when every index is fine, none is looked for (mayIndexList), the input changes
 *  state (its parts are not run again) or its tree is too large. Two Giac calls: the tree, then one check of every part
 *  (its answer read as numbers through the bridge, four per part); a refusal reads the name it says. */
export function indexRefusal(giac: Giac, input: string, isList: (name: string) => boolean): { code: IndexRefusal; text: string } | null {
  if (!mayIndexList(input, isList) || changesState(input, "typed")) return null;
  try {
    const tree = treeOf(giac.value(`pasq:=quote(${input})`, [], true).tree, "pasq");
    const parts = tree ? ofParts(tree, []) : [];
    if (!parts.length) return null;
    const each = parts.map((p) => `op((${CHECK})(eval([op(${p.path})][0]),eval(tail([op(${p.path})]))))`);
    const n = (giac.value(`[${each.join(",")}]`, []).exact ?? []).map((e) => (e && e[1] === "1" ? Number(e[0]) : 0));
    for (let j = 0; j < parts.length; j++) {
      const [code, rows, cols, flat] = n.slice(4 * j, 4 * j + 4) as [number, number, number, number];
      if (code === 1) return { code: "indexNotWhole", text: enEngine["error.indexNotWhole"] };
      if (code !== 2) continue;
      // the stored name the refusal says, from the target's print (a list literal's print is the list: none)
      const leaf = parts[j]!.children[0]!.kind === 0 ? giac.value(`[op(${parts[j]!.path})][0]`, []).text.trim() : "";
      const name = shownName(leaf) ?? (flat === 1 ? enEngine["index.theList"] : enEngine["index.theMatrix"]);
      const size =
        flat === 1
          ? count(rows, enEngine["index.element"], enEngine["index.elements"])
          : enEngine["index.matrix"].replace("{r}", count(rows, enEngine["index.row"], enEngine["index.rows"])).replace("{c}", count(cols, enEngine["index.column"], enEngine["index.columns"]));
      return { code: "indexOutside", text: enEngine["error.indexOutside"].replace("{name}", name).replace("{size}", size) };
    }
    return null;
  } catch {
    return null; // a text Giac cannot quote (its syntax error comes from the run itself): nothing looked at here
  } finally {
    giac.eval("purge(pasq)");
  }
}
