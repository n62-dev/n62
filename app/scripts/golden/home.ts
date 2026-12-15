// SPDX-License-Identifier: GPL-3.0-or-later
// stage home
import { runHomeCase, typed, seqMark, markText } from "../../src/goldenRun.ts";
import { type HomeResult } from "../../src/engine/homeEval.ts";
import { type MarkInfo } from "../../src/engine/format.ts";
import { dropAngleFactor } from "../../src/engine/angles.ts";
import { clockBar, clockLimit, ranOutOfTime } from "./clock.ts";
import { ROUNDS, HOME_LIMIT_MS, only, cases, median, freshHost, report, expectAt, lostAnswer } from "./lib.ts";

export async function stageHome(): Promise<void> {
  const cs = cases("home.yaml");
  const runs = new Map<string, HomeResult[]>(cs.map((c) => [c.id, []]));
  for (let r = 0; r < ROUNDS; r++) {
    const host = await freshHost();
    for (const c of cs) {
      runs.get(c.id)!.push(await runHomeCase(c, host, freshHost));
    }
  }
  let pass = 0;
  let slow = 0;
  let over = 0;
  let maxMed = 0;
  let assumed = 0;
  let marks = 0;
  for (const c of cs) {
    const rs = runs.get(c.id)!;
    const shown = rs[0]!.display;
    const digits = c.settings?.digits ?? 12;
    const marksOf = rs.map((x) => seqMark(x, digits));
    const got = marksOf.map(markText);
    const markOk = !c.mark || got.every((m) => m?.startsWith(c.mark!));
    if (c.mark) marks++;
    // ⚠ n: only the n confirmed digits are shown, and they must be the oracle's (as in the precision stage).
    const wantOf = (m: MarkInfo | null): string | null =>
      m?.mark === "⚠" && m.n !== undefined && m.n < digits ? expectAt(String(c.expect), Math.max(1, m.n)) : String(c.expect);
    const answered = c.expect === undefined ? rs.every((x) => x.ok && !lostAnswer(x.display, dropAngleFactor(c.input ?? "", "typed"))) : rs.every((x, k) => x.display === wantOf(marksOf[k]!));
    // `exact` (G38): the text the result copies (`full`), when the case pins it.
    const exactOk = c.exact === undefined || rs.every((x) => x.full === c.exact);
    // `unc` and `uncDigits` (G355): σ at 2 significant digits ("none": no σ) and the digits shown before it (R40's facts).
    const uncOk = c.unc === undefined || rs.every((x) => (c.unc === "none" ? x.facts.uncSigma === undefined : x.facts.uncSigma !== undefined && expectAt(x.facts.uncSigma, 2) === expectAt(c.unc!, 2)));
    const uncDigitsOk = c.uncDigits === undefined || rs.every((x) => x.facts.uncDigits === c.uncDigits);
    // `uses` (G212): the stored variables the result lists as read, in order ([] none), as the precision stage's CAS cases.
    const usesOf = (x: HomeResult): string => (x.uses ?? []).map((u) => u.name).join(",");
    const usesOk = c.uses === undefined || rs.every((x) => usesOf(x) === c.uses!.join(","));
    const ok = answered && markOk && exactOk && uncOk && uncDigitsOk && usesOk;
    const med = median(rs.map((x) => x.totalMs));
    maxMed = Math.max(maxMed, med);
    if (ok) pass++;
    else console.log(`  home ${c.id}: got ${rs.map((x, k) => `${got[k] ?? "-"} ${x.display}`).join(" / ")}, expect ${c.mark ?? ""} ${c.expect ?? "(mark only)"}${exactOk ? "" : `, copies ${rs[0]!.full}, expect ${c.exact}`}${uncOk && uncDigitsOk ? "" : `, σ ${rs[0]!.facts.uncSigma ?? "none"} uncDigits ${rs[0]!.facts.uncDigits ?? "-"}, expect σ ${c.unc ?? "-"} uncDigits ${c.uncDigits ?? "-"}`}${usesOk ? "" : `, uses [${usesOf(rs[0]!)}], expect [${c.uses!.join(",")}]`}`);
    // G82: a case whose exact pass Home's step budget or its clock stops, not finishing on any device, may name its own.
    const limit = clockLimit(process.env, c.budgetMs ?? HOME_LIMIT_MS);
    if (!(med <= limit)) {
      over++;
      console.log(`  home ${c.id}: median ${med.toFixed(1)} ms > ${limit} ms (${shown})`);
      // A283: on a GitHub runner the bar only reports (TIMING line); it does not fail
      if (clockBar(process.env, `home ${c.id} median`, med, limit, "ms")) slow++;
    }
    // A283: a case that ran out of time is a hang, not a clock bar: named, and it fails as a mismatch above
    if (!ok && rs.some((x) => ranOutOfTime(x.display))) console.log(`  home ${c.id}: ran out of time (Stopped: it took too long), not a clock bar: it still fails`);
    if (c.source === "assumed") assumed++;
  }
  report(
    "home",
    pass === cs.length && slow === 0,
    `${pass}/${cs.length} match with their mark (${assumed} assumed, ${marks} marks checked), ${over} over ${HOME_LIMIT_MS} ms${over === slow ? "" : " (not gated)"}, max median ${maxMed.toFixed(1)} ms, rounds ${ROUNDS}`,
  );
}
