// SPDX-License-Identifier: GPL-3.0-or-later
// Verifier probe (night review 2026-12-04, vfh): Paste's number reader on extra texts: N62's own Copy as Python of a
// complex (`2 + 3*I`, python.ts:160), and R354's two control texts ("a·b", "ΔT"). Read-only, no engine.
//   env -C <review>/app npx tsx <this>
import { parsePastedNumber } from "../../../.claude/worktrees/review-1204/app/src/clipboard/paste.ts";
for (const t of ["2 + 3*I", "3+4j", "(3+4j)", "3+4i", "a·b", "ΔT", "sqrt(2)×3", "4.7e3"])
  console.log(`pasted ${JSON.stringify(t)} -> ${JSON.stringify(parsePastedNumber(t))}`);
