// SPDX-License-Identifier: GPL-3.0-or-later
// The Find index schema (docs/04 section 3.3). The index itself is generated at build time by
// tools/find-index/generate.mjs into app/src/find/_gen/find-index.json (gitignored).

export type FindKind = "fn" | "const" | "unit" | "pfx" | "tmpl" | "var" | "userfn";

export interface FindItem {
  /** "fn:stddev", "const:c", "unit:km/h", "pfx:k", "tmpl:cbrt"; stable, the token ids. */
  id: string;
  kind: FindKind;
  /** What a user may type: name, symbol, aliases (searched in lower case). */
  names: string[];
  /** English; other languages come from overlay files keyed by id. */
  title: string;
  /** One line: our own for tier 0, Giac's English help line or qalc's title otherwise. */
  desc?: string;
  /** fn: "stddev(list)". */
  syntax?: string;
  /** fn, tier 0 only (G231): one example, the LaTeX the entry line holds; our own, checked on the engine
   *  (find/functions.yaml, app/src/find/examples.test.ts). Tier 1 has none: Giac's help stays Giac's. */
  example?: string;
  /** fn, tier 0: the result Home shows for `example`. */
  exampleResult?: string;
  /** fn, tier 0: the mark Home puts before `exampleResult`: "=" (exact), "≈" (rounded), "" (none: a symbolic result), as the engine reports it (checked by examples.test.ts). */
  exampleMark?: "=" | "≈" | "";
  /** fn, tier 0: "rad" or "deg" when the result depends on the angle mode (an inverse trigonometric function); absent when it does not. */
  exampleAngle?: "rad" | "deg";
  /** const: exact decimal text with every digit (or an exact Giac expression with pi). */
  value?: string;
  /** const: standard uncertainty (CODATA); absent when the value is exact. */
  unc?: string;
  /** const: canonical unit expression ("m*s^-1"). */
  unit?: string;
  /** const (G801): the unit an engineer writes, as Find unit ids of factor exactly 1 ("J*s", "J*K^-1"; find/units.yaml
   *  constants.ownUnit, NIST's CODATA unit column); absent where it is `unit`. */
  ownUnit?: string;
  /** const, inexact only (G80): the value as Giac text over `pasl_<leaf>` names and exact numbers, from libqalculate's
   *  formula; evaluating it at the leaves' values gives `value` within `unc`. Absent when the formula has no Giac form. */
  basis?: string;
  /** const with a basis: the measured leaves the basis uses, qalc's digits unrounded (`unc` here is not the 2-digit one). */
  basisLeaves?: Record<string, { value: string; unc: string }>;
  /** const, unit: dimension key ("kg1m1s-2"); absent when qalc gives no conversion to SI base units. */
  dim?: string;
  /** unit, pfx: exact factor to SI base units as p/q (with pi where needed); "k+offset" for °C and °F. */
  si?: string;
  /** unit (G369): a ratio, a pure number with a factor (%, ‰, ppm, ppb; find/units.yaml `ratio: true`). */
  ratio?: true;
  /** 0: curated, audited, ranked first; 1: documented only ("not checked" in the preview). */
  tier: 0 | 1;
  /** The LaTeX the entry line receives: a chip macro or an \operatorname template with #0 (the selection or a box). */
  insert: string;
  /** fn, tmpl: where the function sits on the keypad (G230): the key's name, "Shift sin" for a layer, "Tmpl" for a palette
   *  cell, several joined with ", ". Absent when no key or palette cell inserts it. From spec/keyboard.yaml and find/where.yaml. */
  where?: string;
}

/** An item as the generated index holds it: a tier-1 function has no `insert` (always the \operatorname template of
 *  its name, filled in by prepare() in rank.ts; decisions.md G4 item 1). */
export type IndexItem = Omit<FindItem, "insert"> & { insert?: string };

export interface FindHit {
  item: FindItem;
  /** Higher is better; only the order matters. */
  score: number;
  /** The name (or "title") that matched, for the list's highlight. */
  matched: string;
}

export interface FindContext {
  /** Only these kinds (Vars: ["var", "userfn"]). */
  filter?: FindKind[];
  /** Kinds this context prefers on a tie (units in the unit view). */
  prefer?: FindKind[];
  /** Live items (variables, user functions), merged at query time. */
  live?: readonly FindItem[];
  /** At most this many hits (default 50). */
  limit?: number;
}
