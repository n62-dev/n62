// SPDX-License-Identifier: GPL-3.0-or-later
// G505: the info line of Solve's report and of the Function app's readout: a fixed message of the app (`lead`: working, too few
// unknowns, "No root found") and the engine's info as codes, worded through the i18n table (i18n/enInfo.ts).
import type { Info } from "../engine/infoCodes.ts";
import { infoText } from "../i18n/enInfo.ts";

export interface InfoLine {
  /** A message the app says (already worded); the info, when there is one, follows it. */
  lead?: string;
  info: Info;
}

/** Solve: `lead (info)`, or the one alone. */
export function solveLineText(l: InfoLine): string {
  if (l.lead === undefined) return infoText(l.info);
  return l.info.length ? `${l.lead} (${infoText(l.info)})` : l.lead;
}

/** The Function readout: `lead info`, or the one alone. */
export function readoutLineText(l: InfoLine): string {
  if (l.lead === undefined) return infoText(l.info);
  return l.info.length ? `${l.lead} ${infoText(l.info)}` : l.lead;
}
