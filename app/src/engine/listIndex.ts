// SPDX-License-Identifier: GPL-3.0-or-later
// R630: a list or matrix before a bracket gives its element, `L(2)`, `M(1,2)`, `M(2)` a row, from 1 (the parser's Index,
// written as Giac's `of`: `L(2)`, `([3/2,9/4,3])(2)`, `pasr_ans(2)`). Giac truncates an index that is no whole number
// (`L(2.5)` is L(2)), drops a third index of a matrix (`M(1,2,3)` is M(1,2)) and answers one outside with its raw
// "Invalid dimension"; so each `of` part whose target is a list is checked first: whole numbers in 1..size (rows, then
// columns), one index for a list, one or two for a matrix, refused with our words otherwise. An index that is no number
// (a free name in CAS) is left to Giac. Engine code: no UI. Only erasable TypeScript syntax.
import { enEngine } from "../i18n/enEngine.ts";
import { changesState } from "./novalue.ts";
import { names, withoutStrings } from "./giacPrint.ts";
import type { Giac } from "./numericRead.ts";
import { treeOf, type TreeNode } from "./tree.ts";

export type IndexRefusal = "indexOutside" | "indexNotWhole";

/** Cheap text test: a call of a name `isList` says holds a list or matrix, or a bracket right after a list literal or a
 *  chip in brackets (`([1,2])(2)`). */
export function mayIndexList(input: string, isList: (name: string) => boolean): boolean {
  const t = withoutStrings(input, "", "typed");
  return /[)\]]\s*\(/.test(t) || [...names(t, "typed")].some((n) => n.call && isList(n.name));
}

/** Whole: an integer, or a float with no fractional part; a number that is not: 1; anything else (a name): 0. */
const whole = (x: string): string => `when(type(${x})==DOM_INT,2,when(type(${x})==DOM_FLOAT or type(${x})==DOM_RAT,when(${x}==floor(${x}),2,1),0))`;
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

/** What a refusal names: the stored name, else the list or matrix. */
function targetName(leaf: boolean, name: string, flat: boolean): string {
  if (leaf && /^[A-Za-z]\w*$/.test(name) && !name.startsWith("pas")) return name;
  return flat ? enEngine["index.theList"] : enEngine["index.theMatrix"];
}

/** R630: the refusal of `input` (typed decimals exact) for an index of a list or matrix it holds that is no whole number,
 *  or is outside, with its words; null when every index is fine, none is looked for (mayIndexList), the input changes
 *  state (its parts are not run again) or its tree is too large. Two Giac calls: the tree, then one check of every part. */
export function indexRefusal(giac: Giac, input: string, isList: (name: string) => boolean): { code: IndexRefusal; text: string } | null {
  if (!mayIndexList(input, isList) || changesState(input, "typed")) return null;
  let parts: TreeNode[] = [];
  let answer = "";
  try {
    const tree = treeOf(giac.value(`pasq:=quote(${input})`, [], true).tree, "pasq");
    parts = tree ? ofParts(tree, []) : [];
    const each = parts.map((p) => `[op(((${CHECK})(eval([op(${p.path})][0]),eval(tail([op(${p.path})]))))),string([op(${p.path})][0])]`);
    if (parts.length) answer = giac.value(`[${each.join(",")}]`, []).text;
  } catch {
    // a text Giac cannot quote (its syntax error comes from the run itself): nothing looked at here
  } finally {
    giac.eval("purge(pasq)");
  }
  for (const [j, m] of [...answer.matchAll(/\[(\d),(\d+),(\d+),(\d),"([^"]*)"\]/g)].entries()) {
    const [code, rows, cols, flat, name] = [Number(m[1]), m[2]!, m[3]!, m[4] === "1", m[5]!];
    if (code === 0) continue;
    const k = parts[j]?.children[0]?.kind === 0; // (a name; a literal's text is the list itself)
    if (code === 1) return { code: "indexNotWhole", text: enEngine["error.indexNotWhole"] };
    const size = flat ? (rows === "1" ? enEngine["index.element"] : enEngine["index.elements"].replace("{n}", rows)) : enEngine["index.matrix"].replace("{r}", rows).replace("{c}", cols);
    return { code: "indexOutside", text: enEngine["error.indexOutside"].replace("{name}", targetName(k, name, flat)).replace("{size}", size) };
  }
  return null;
}
