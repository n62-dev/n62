// vg verifier (night review 2026-12-04): vg-1 end to end below the UI. A Home row as session.svelte.ts keeps it (chips
// as unitback.spec.ts:197 reads a % chip: value 21/50, exact, unit %), through sessionLine and pyExport.pythonText,
// and through the parser Home uses (latexToGiac), so both sides of the claim come from the code at 47fe12289.
import { pythonText } from "../../../.claude/worktrees/review-1204/app/src/clipboard/pyExport.ts";
import { latexToGiac } from "../../../.claude/worktrees/review-1204/app/src/input/latex-to-giac.ts";
import type { HistoryItem } from "../../../.claude/worktrees/review-1204/app/src/state/session.svelte.ts";

const pct = { value: "21/50", exact: true, unit: { text: "%", dim: "", slot: { tokens: [{ unit: "percent" }] } } };
const ppm = { value: "35", exact: true, unit: { text: "ppm", dim: "", slot: { tokens: [{ unit: "ppm" }] } } };
const row = (o: Partial<HistoryItem>): HistoryItem => ({ id: 2, uid: "r-2", view: "home", latex: "", status: "done", resultLatex: "", text: "", approximate: false, startedAt: 0, angle: "rad", digits: 12, ...o }) as HistoryItem;
const now = new Date(Date.UTC(2026, 11, 4));
// Home's own Giac text for the chip (G782): what the row computed
console.log("home giac %:", latexToGiac("\\res{1}{0.42}\\times200", { chips: { "res:1": pct } as never }));
console.log("home giac ppm:", latexToGiac("\\res{1}{35}\\times10^6", { chips: { "res:1": ppm } as never }));
const chipRow = row({ latex: "\\res{1}{0.42}\\times200", chips: { "res:1": pct } as never, giac: "((21/50)/10^2)*200", full: "21/25", fullExact: true, text: "0.84", facts: { exact: true, reliableDigits: null, digits: 12 } as never });
console.log(JSON.stringify(pythonText([chipRow], "probe", now)));
const ppmRow = row({ latex: "\\res{1}{35}\\times10^6", chips: { "res:1": ppm } as never, giac: "(35/10^6)*10^6", full: "35", fullExact: true, text: "35", facts: { exact: true, reliableDigits: null, digits: 12 } as never });
console.log(JSON.stringify(pythonText([ppmRow], "probe", now)));
const ansRow = row({ latex: "\\ans\\times200", ans: { ...pct, shown: "0.42", from: "r-1" } as never, giac: "((21/50)/10^2)*200", full: "21/25", fullExact: true, text: "0.84", facts: { exact: true, reliableDigits: null, digits: 12 } as never });
console.log(JSON.stringify(pythonText([ansRow], "probe", now)));
// control: a plain exact chip with no unit (0.42 from a Home row): the script's 84 is right there
const plain = row({ latex: "\\res{1}{0.42}\\times200", chips: { "res:1": { value: "21/50", exact: true } } as never, full: "84", fullExact: true, text: "84", facts: { exact: true, reliableDigits: null, digits: 12 } as never });
console.log(JSON.stringify(pythonText([plain], "probe", now)));
