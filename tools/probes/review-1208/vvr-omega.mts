// SPDX-License-Identifier: GPL-3.0-or-later
// vvr probe (night review 2026-12-08, verifier of vr): vr-4 item 2. What the parser sends for `\omega_{n}+1`, what the engine's
// CAS gives, and how the row's drawer (tidyGiacLatex, with the printed text as Session passes it) draws it.
import { latexToGiac } from "../../../app/src/input/latex-to-giac.ts";
import { EngineHost } from "../../../app/src/engine/host.ts";
import { loadNodeGiac } from "../../../app/src/engine/nodeGiac.ts";
import { defaultCasSettings } from "../../../app/src/engine/types.ts";
import { tidyGiacLatex } from "../../../app/src/render/tidy.ts";

const latex = String.raw`\omega_{n}+1`;
let giacText: string;
try {
  giacText = JSON.stringify(latexToGiac(latex));
} catch (e) {
  giacText = "ERROR " + (e as Error).message;
}
console.log("parse", latex, "=>", giacText);
const { giac, bridge } = await loadNodeGiac();
const host = new EngineHost(giac, bridge);
const r = host.cas("omega_n+1", { ...defaultCasSettings, digits: 12, angle: "rad" }).result;
console.log("cas omega_n+1 =>", JSON.stringify({ text: r.text, latex: r.latex }));
if (r.latex) console.log("drawn =>", JSON.stringify(tidyGiacLatex(r.latex, r.text)));
