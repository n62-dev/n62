// SPDX-License-Identifier: GPL-3.0-or-later
// A count in a stored record (R267). Not in guards.ts: that module is in the start chunk, whole, and every reader of a
// count is a lazy chunk.

/** A whole number from 0 up. */
export const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
