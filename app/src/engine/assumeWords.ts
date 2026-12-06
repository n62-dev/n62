// SPDX-License-Identifier: GPL-3.0-or-later
// G623 (F437): `about(x)` and `purge(x)` of an assumed name answer Giac's assume vector (`assume[[],[line[0,+infinity]],[0]]`).
// Stored as the answer slot (`pcasans:=about(x)`) Giac reads it as an assumption on the slot's name, and the row drew the
// slot's name; its text was Giac's structure. The host reads the vector into words here, draws and shows those, and Ans is
// the name. A purge of a name with no value answers the string "No such variable k": our words too (enEngine.ts).
// Only erasable TypeScript syntax, so Node runs this file directly.
import { enEngine } from "../i18n/enEngine.ts";
import { isName, unquote, wholeCall } from "./giacPrint.ts";

/** What the host shows for the call: its words (text, copy), the drawn LaTeX and the name Ans holds. */
export interface AssumeAnswer {
  text: string;
  latex: string;
  name: string;
}

/** The engine calls this reads (Giac text in, text out). */
interface Evaluates {
  eval(input: string): string;
}

/** The name of an input that is one `about(name)` or `purge(name)` call, with the head. */
function soleCall(input: string): { head: "about" | "purge"; name: string } | null {
  for (const head of ["about", "purge"] as const) {
    const args = wholeCall(input, head, "typed");
    if (args?.length === 1 && isName(args[0]!, true)) return { head, name: args[0]! };
  }
  return null;
}

/** The top-level comma-separated parts of a Giac list's inside (brackets and parentheses nest). */
function parts(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let k = 0; k < s.length; k++) {
    const c = s.charAt(k);
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === "," && depth === 0) {
      out.push(s.slice(start, k).trim());
      start = k + 1;
    }
  }
  const last = s.slice(start).trim();
  return last === "" && out.length === 0 ? [] : [...out, last];
}

/** The inside of `[…]` or `line[…]`, or null. */
function inside(s: string): string | null {
  const m = /^(?:line)?\[([\s\S]*)\]$/.exec(s.trim());
  return m ? m[1]! : null;
}

const PREDICATE = { integer: "assume.integer", real: "assume.real", complex: "assume.complex", rational: "assume.rational" } as const;

/** One clause of the words: its text and its LaTeX. */
interface Clause {
  text: string;
  latex: string;
}

/**
 * Giac's `assume[type, [interval, …], [excluded, …]]` as clauses on `name`: the type ("n is an integer"), then the
 * intervals as relations (`x > 0`, `1 ≤ c < 5`, `x ≠ 0`), several intervals joined by "or". A bound is open when it is
 * among the excluded values (Giac's own way to say it); an excluded value that is no end of an interval is `≠`. Null when
 * the text is no assume vector or has no part to say.
 */
function clausesOf(vector: string, name: string, tex: (e: string) => string): Clause[] | null {
  const m = /^assume\[([\s\S]*)\]$/.exec(vector.trim());
  if (!m) return null;
  const [type = "", intervals = "[]", excluded = "[]"] = parts(m[1]!);
  const n = tex(name);
  const out: Clause[] = [];
  if (type !== "" && type !== "[]") {
    const key = PREDICATE[type as keyof typeof PREDICATE] as (typeof PREDICATE)[keyof typeof PREDICATE] | undefined;
    const word = key ? enEngine[key] : type;
    out.push({ text: `${name} ${word}`, latex: `${n}\\ \\text{${word}}` });
  }
  const out0 = parts(inside(excluded) ?? "");
  const ends = new Set<string>();
  const alternatives: Clause[] = [];
  for (const item of parts(inside(intervals) ?? "")) {
    const [lo, hi] = parts(inside(item) ?? "");
    if (lo === undefined || hi === undefined) return null;
    ends.add(lo);
    ends.add(hi);
    const finite = (b: string): boolean => !/^[+-]?infinity$/.test(b);
    const lowOpen = out0.includes(lo);
    const highOpen = out0.includes(hi);
    if (finite(lo) && finite(hi)) {
      alternatives.push({ text: `${lo} ${lowOpen ? "<" : "≤"} ${name} ${highOpen ? "<" : "≤"} ${hi}`, latex: `${tex(lo)}${lowOpen ? "<" : "\\le "}${n}${highOpen ? "<" : "\\le "}${tex(hi)}` });
    } else if (finite(lo)) {
      alternatives.push({ text: `${name} ${lowOpen ? ">" : "≥"} ${lo}`, latex: `${n}${lowOpen ? ">" : "\\ge "}${tex(lo)}` });
    } else if (finite(hi)) {
      alternatives.push({ text: `${name} ${highOpen ? "<" : "≤"} ${hi}`, latex: `${n}${highOpen ? "<" : "\\le "}${tex(hi)}` });
    }
  }
  if (alternatives.length) {
    const or = enEngine["assume.or"];
    out.push({ text: alternatives.map((c) => c.text).join(` ${or} `), latex: alternatives.map((c) => c.latex).join(`\\ \\text{${or}}\\ `) });
  }
  for (const v of out0) if (!ends.has(v)) out.push({ text: `${name} ≠ ${v}`, latex: `${n}\\ne ${tex(v)}` });
  return out.length ? out : null;
}

/**
 * The words for an input that is one `about(name)` or `purge(name)` whose Giac answer `text` is an assume vector (the
 * name's assumption, shown; for a purge, removed) or the string "No such variable name" (a purge of a name with no value).
 * Null for any other input or answer (`about(x)` of a free name answers x; a purge of a value answers the value).
 * Giac's latex() draws the bounds; the answer slot `slot` is set to the name afterwards, so Ans is the name and the slot
 * is no assumed name (the vector must never stay assigned to it).
 */
export function assumeAnswer(giac: Evaluates, slot: string, input: string, text: string): AssumeAnswer | null {
  const call = soleCall(input);
  if (!call) return null;
  const { head, name } = call;
  const tex = (e: string): string => unquote(giac.eval(`latex(quote(${e}))`));
  let words: AssumeAnswer | null = null;
  if (head === "purge" && text.trim() === `"No such variable ${name}"`) {
    const word = enEngine["assume.noValue"];
    words = { text: `${name} ${word}`, latex: `${tex(name)}\\ \\text{${word}}`, name };
  } else {
    const clauses = clausesOf(text, name, tex);
    if (clauses) {
      const said = { text: clauses.map((c) => c.text).join(", "), latex: clauses.map((c) => c.latex).join(",\\ ") };
      const removed = head === "purge" ? enEngine["assume.removed"] : null;
      words = removed === null ? { ...said, name } : { text: `${removed} ${said.text}`, latex: `\\text{${removed}}\\ ${said.latex}`, name };
    }
  }
  if (words === null) return null;
  giac.eval(`purge(${slot})`);
  giac.eval(`${slot}:=${name}`);
  return words;
}
