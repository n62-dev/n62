// SPDX-License-Identifier: GPL-3.0-or-later
// vr probe (night review 2026-12-08): R976/R976f1 put a σ past 12 plain digits into E form for STD, FIX, SCI and ENG.
// Does PFX (value with no prefix, p = 0) still draw σ plain past 12 digits, and does the headline (atSigma) agree?
// Run: env -C <worktree>/app npx tsx <this file>
import { decimalFromString, toText, type FormatOptions } from "../../../app/src/engine/format.ts";
import { sigmaDrawn } from "../../../app/src/render/sigmaForm.ts";

const dec = (s: string) => {
  const d = decimalFromString(s);
  if (!d) throw new Error(s);
  return d;
};
const show = (v: string, s: string, o: FormatOptions, atSigma = false): string => {
  const r = sigmaDrawn(dec(v), dec(s), o, null, atSigma);
  return r ? `${toText(r.value)} ± ${toText(r.sigma)}` : "null";
};
for (const [v, s] of [["5", "12345678901234"], ["3.7", "12345678901234"], ["374849718764", "12345678901234"], ["24237932984", "1100000000000"]]) {
  for (const format of ["STD", "SCI", "ENG", "PFX"] as const) {
    const o: FormatOptions = { format, digits: 12 };
    console.log(`${format} ${v} ± ${s}: row ${JSON.stringify(show(v, s, o))} headline ${JSON.stringify(show(v, s, o, true))}`);
  }
}
