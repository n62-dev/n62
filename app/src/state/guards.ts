// SPDX-License-Identifier: GPL-3.0-or-later
// The two checks every stored-record reader makes (R267: they were copied into a dozen files): a plain object, a count.

/** A plain object: not null, not an array. */
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A whole number from 0 up. */
export const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
