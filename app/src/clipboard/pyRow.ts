// SPDX-License-Identifier: GPL-3.0-or-later
// G213, Copy as Python: the shapes the translator reads (one session line, G210, and the options). Split from python.ts
// (R969), which re-exports them; types only.

/** A chip of a row's table as the session line keeps it. */
export interface PyChip {
  value: string;
  exact: boolean;
  /** G217: a result chip's σ (R61) or a constant's, when it had one. */
  unc?: string | null;
}

/** The fields of one session line (G210) the translator reads; any can be absent or null, as in the format. */
export interface PyRow {
  view?: string | null;
  input: string;
  chips?: Record<string, PyChip> | null;
  ok: boolean;
  error?: string | null;
  exact?: string | null;
  value?: string | null;
  mark?: string | null;
  unit?: string | null;
  dim?: string | null;
  sigma?: string | null;
  /** G217: why σ has ⚠ (`order2`, `jump`, `singular`). */
  sigmaWhy?: string | null;
  /** G216: a unit row's filled slots and end slot by prompt id, as the session line keeps them (checked here). */
  slots?: Readonly<Record<string, unknown>> | null;
  /** R315f1: a unit row's stored names with a unit that took a slot (Giac names), as the session line keeps them. */
  slotNames?: readonly unknown[] | null;
  /** R347: the row's result is a formula with letters and no values (the session line's `formula`): it binds nothing. */
  formula?: boolean | null;
  /** R368: an app's row (`solve`, `readout`): its input is the request as text; it is never translated. */
  row?: string | null;
  /** R368: an app's row's answers, each with its own mark, plain decimal and unit (the session line's `answers`). */
  answers?: readonly { name: string; mark: string; value: string; unit?: string | null }[] | null;
  /** G219: this many earlier lines were dropped before this one. */
  gap?: number | null;
  /** G211: `rad` or `deg`, the angle mode the row was worked out in; null when the row does not keep it. */
  angle?: string | null;
  /** The stored values the input read: a name here was a value when the row ran, so `name(…)` multiplied it. */
  defs?: readonly { name: string }[] | null;
  /** G213f1: the value Ans held at Enter; absent on a line written before G213f1. */
  ans?: PyChip | null;
  /** G213f1: each stored name the input read, with its full value and exactness; absent on a line written before. */
  reads?: readonly ({ name: string } & PyChip)[] | null;
}

export interface PyOptions {
  /** The app's version, for the first line. */
  app: string;
}
