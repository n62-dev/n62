// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry sweep's gate (test/entrysweep.spec.ts): its fixed seed and count, run in CHUNKS tests side by side.
export const GATE_SEED = 20261130;
export const GATE_COUNT = 150;
export const CHUNKS = 6;
// R954: the value chunks (v1 v2 p1, README.md): their own seed and count, the real engine, VALUE_CHUNKS tests side by side.
export const VALUE_SEED = 20261202;
export const VALUE_COUNT = 90; // (45 p1: every context with every pick, R988f1)
export const VALUE_CHUNKS = 3;
// R955: the caret chunks (c1-c4, t1, and R953's checks on every entry line): CARET_PER_LINE sequences of CARET_SEED on each line
// (gen.ts generateLines, LINES), one test a line; the matrix cell's with the real engine (its grid stores the matrix), the rest with
// the fake one. Their known rows carry `caret`: the sequence's index on its line.
export const CARET_SEED = 20261203;
export const CARET_PER_LINE = 20;
// R1019: sequences the gate's seeds do not meet, run with every check after every press: a digit on what Select took from the
// caret in an empty box (the sweep's c4, a replace; nightlies 314 and 327). `<view>: <presses>`, textbook entry.
export const GATE_FIXED = [
  "cas: tmpl:sum select d2",
  "home: tmpl:evalat select d3",
  "home: sin select d3",
  "home: d1 div d2 left left left sin select d3",
  "cas: tmpl:integral select d2",
  "home: tmpl:limit select d2",
  "function: tmpl:deriv select d2",
] as const;
