// SPDX-License-Identifier: GPL-3.0-or-later
// R987: undoStep runs a ⌫ or Del press with MathLive's undo recording off, then takes one snapshot when the line changed.
import { describe, expect, it } from "vitest";
import { undoStep } from "./undoStep.ts";

/** A stand-in for the mathfield and the private parts undoStep uses; `log` records the calls in order. */
function field(line: string) {
  const log: string[] = [];
  const um = {
    recording: true,
    stopRecording: () => void (log.push("stop"), (um.recording = false)),
    startRecording: () => void (log.push("start"), (um.recording = true)),
  };
  const mf = {
    line,
    getValue: () => mf.line,
    _mathfield: { undoManager: um, snapshot: (op?: string) => void log.push(`snapshot ${op ?? "-"} ${mf.line} ${um.recording}`) },
  };
  return { mf, log };
}

describe("undoStep (R987)", () => {
  it("records nothing during the press, then one snapshot of the line after it", () => {
    const { mf, log } = field("1+2");
    undoStep(mf, () => {
      log.push(`press`);
      mf.line = "1+";
    });
    expect(log).toEqual(["stop", "press", "start", "snapshot - 1+ true"]);
  });

  it("a press that leaves the line as it was (it only selects) takes no snapshot", () => {
    const { mf, log } = field("2^{3}");
    undoStep(mf, () => void log.push("press"));
    expect(log).toEqual(["stop", "press", "start"]);
  });

  it("recording starts again when the press throws", () => {
    const { mf, log } = field("1");
    expect(() => undoStep(mf, () => { throw new Error("x"); })).toThrow("x");
    expect(log).toEqual(["stop", "start"]);
  });

  it("without MathLive's private parts, or with recording already off, only the press runs", () => {
    let runs = 0;
    undoStep({ getValue: () => "" }, () => void runs++);
    const { mf, log } = field("1");
    mf._mathfield.undoManager.recording = false;
    undoStep(mf, () => void runs++);
    expect(runs).toBe(2);
    expect(log).toEqual([]);
  });
});
