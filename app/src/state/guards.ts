// SPDX-License-Identifier: GPL-3.0-or-later
// The check every stored-record reader makes (R267: it was copied into a dozen files): a plain object. In the start
// chunk (keyboard.ts reads it), so a check only lazy code needs gets its own module (isCount.ts).

/** A plain object: not null, not an array. */
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
