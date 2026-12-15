// SPDX-License-Identifier: GPL-3.0-or-later
// R987 (F4 of 2026-12-07): each ⌫ and Del press is its own Undo step (decisions.md "⌫ and Del follow one model": Undo undoes a
// whole key). MathLive 0.111's undo keeps the line after each change, the top entry being the line now; Undo goes to the entry
// below it. Its delete commands break that: each takes its snapshot before it deletes, and merges it into the one before when the
// op is the same (`snapshot(op)` pops the last entry), so `1+2×3 ⌫ ⌫ ⌫` and one Undo gave the whole line back; a run broken by
// hand left the line before each press on top, and Undo skipped one. A press here records nothing while it runs (its commands, our
// rules' inserts) and then takes one snapshot of the line after it, when the line changed. No public call reaches the undo
// manager, so this is the one place that uses MathLive's private mathfield, by duck type: a MathLive without these members runs
// the press as before (merged steps; test/undopress.spec.ts catches it), never an error.

/** The parts of MathLive's private mathfield this uses (mathlive 0.111.1). */
interface Private {
  undoManager?: { recording?: boolean; stopRecording?: () => void; startRecording?: () => void };
  snapshot?: (op?: string) => void;
}

/** Runs one ⌫ or Del press as one Undo step: the line after it, on its own, never merged with the press before or after it. */
export function undoStep(mf: { getValue(): string }, press: () => void): void {
  const p = (mf as { _mathfield?: Private })._mathfield;
  const um = p?.undoManager;
  if (!p || typeof p.snapshot !== "function" || typeof um?.stopRecording !== "function" || typeof um.startRecording !== "function" || um.recording !== true) {
    press();
    return;
  }
  const before = mf.getValue();
  um.stopRecording();
  try {
    press();
  } finally {
    um.startRecording();
  }
  if (mf.getValue() !== before) p.snapshot(); // (no op: the next change never merges into it)
}
