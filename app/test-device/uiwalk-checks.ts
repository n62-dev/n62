// SPDX-License-Identifier: GPL-3.0-or-later
// A240: the two judgements of the UI walk that the page (uiwalk-report.ts) and the walk on the device (uiwalk.ts) share.

/** Why a control's spoken name does not say what it is ("" when it does). */
export const nameProblem = (name: string): string => {
  const nm = name.trim();
  return nm === "" ? "no name" : !/[\p{L}\p{N}]/u.test(nm) ? "symbols only" : /^[A-Z]{2,4}$/.test(nm) || /^[0-9]{2,}$/.test(nm) ? "a bare abbreviation or number" : "";
};

/** One kind of too-small control: the audit's label without the quoted text and the bracketed part (a key, a chip, a sheet row). */
export const smallKind = (what: string): string => what.replace(/"[^"]*"|\[[^\]]*\]/g, "").trim() || what;

/** The console and page errors an edge (or its Back) raised that the map does not hold for it (the map marks a Back's "after Back: "). */
export const newErrors = (raised: string[], known: string[]): string[] => raised.filter((e) => !known.includes(e) && !known.includes(`after Back: ${e}`));
