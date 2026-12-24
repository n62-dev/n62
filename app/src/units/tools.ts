// SPDX-License-Identifier: GPL-3.0-or-later
// R92: the units menu's Tools (spec/units-menu.yaml `tools`, docs/04 4.3). The G2's unit tools are places of the
// unit view, so each row runs that place's own action: the end slot (CONVERT and UFACTOR, one place, one row), the SI
// form (MKSA: the row's SI chip), the alternatives (USIMPLIFY: the row) and the number into Home (UVAL: the result as
// Home's chip, the way back); UPART (the unit alone) is not offered (owner, 2026-11-16, R507); R353 adds ours, Store in
// a name (Store ▶ on the result: its chip into "Store in"). No new key, no new command. A row whose place has nothing to
// act on is drawn disabled with its reason. Loaded with the unit view.
import { unitText } from "../i18n/enUnits.ts";
import type { Alternative } from "./alternatives.ts";
import type { Shown } from "./result.ts";

export type ToolId = "end" | "si" | "alts" | "number" | "store";

export interface UnitTool {
  readonly id: ToolId;
  /** Absent: the row is disabled, with `reason`. */
  readonly run?: () => void;
  readonly reason?: string;
}

/** What the rows do in the unit view (units/open.ts). */
export interface ToolActs {
  /** The end slot becomes the active slot. */
  end(): void;
  /** A chip of the result's row is picked (the SI form's). */
  alt(a: Alternative): void;
  /** Into the result's row (▼). */
  alts(): void;
  /** Leave the view with the result on Home's line as its chip. */
  home(): void;
  /** R353: Store ▶ on the result (units/open.ts store). */
  store(): void;
  /** R353: why the result cannot be stored with its unit; undefined: it can. */
  storeRefused(): string | undefined;
  /** R348: why no end slot can come (an equation); undefined or absent: it can. */
  endRefused?(): string | undefined;
}

/** The rows for the view as it stands (`shown`): built on each Math press, so they never go stale. */
export function unitTools(shown: Shown, act: ToolActs): UnitTool[] {
  const need = unitText("units.tool.needsResult");
  const off = (id: ToolId, reason: string): UnitTool => ({ id, reason });
  const refused = act.endRefused?.();
  const end: UnitTool = refused === undefined ? { id: "end", run: () => act.end() } : off("end", refused);
  // R347, R348: neither a formula nor an equation's verdict has a number for Home or a name
  const num = unitText("units.tool.needsNumber");
  if (shown.kind === "verdict") return [end, off("si", num), off("alts", num), off("number", num), off("store", num)];
  if (shown.kind === "formula") {
    // a formula's row of other units is there (SI without a prefix)
    const si = shown.alts.find((a) => a.kind === "si");
    return [end, si ? { id: "si", run: () => act.alt(si) } : off("si", unitText("units.tool.isSI")), { id: "alts", run: () => act.alts() }, off("number", num), off("store", num)];
  }
  if (shown.kind !== "result") return [end, off("si", need), off("alts", need), off("number", need), off("store", need)];
  const pure = shown.dimension === "";
  const noUnit = unitText("units.tool.needsUnit");
  const si = shown.alts.find((a) => a.kind === "si");
  return [
    end,
    pure ? off("si", noUnit) : si ? { id: "si", run: () => act.alt(si) } : off("si", unitText("units.tool.isSI")),
    pure ? off("alts", noUnit) : { id: "alts", run: () => act.alts() },
    { id: "number", run: () => act.home() },
    store(act),
  ];
}

/** R353: the store row of a result, disabled with the reason when its chip lacks the unit or σ shown. */
function store(act: ToolActs): UnitTool {
  const reason = act.storeRefused();
  return reason === undefined ? { id: "store", run: () => act.store() } : { id: "store", reason };
}
