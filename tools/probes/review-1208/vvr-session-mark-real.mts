// SPDX-License-Identifier: GPL-3.0-or-later
// vvr probe (night review 2026-12-08, verifier of vr): vr-1 with the real engine's CAS results (EngineHost.cas → casItem),
// then the shared text's mark (sessionText) beside CSV's (sessionCsv) and the screen's (markFor, as Session.mark).
import { EngineHost } from "../../../app/src/engine/host.ts";
import { loadNodeGiac } from "../../../app/src/engine/nodeGiac.ts";
import { defaultCasSettings } from "../../../app/src/engine/types.ts";
import { casItem } from "../../../app/src/state/resultItem.ts";
import { sessionText, sessionCsv, type CopySource } from "../../../app/src/clipboard/text.ts";
import { markFor, type DisplayContext } from "../../../app/src/state/displayMode.ts";
import { modeOf } from "../../../app/src/state/fmtModes.ts";

const CTX: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };
const { giac, bridge } = await loadNodeGiac();
const host = new EngineHost(giac, bridge);
for (const input of process.argv.slice(2)) {
  const r = host.cas(input, { ...defaultCasSettings, digits: 12, angle: "rad" }).result;
  const it = { view: "cas", latex: input, status: r.ok ? "done" : "error", text: r.text, resultLatex: r.latex, ...casItem(r as never, false) } as unknown as CopySource;
  const screen = markFor(it as never, modeOf(it as never, CTX), CTX);
  console.log(JSON.stringify(input), "| text", JSON.stringify(r.text), "| screen", JSON.stringify(screen), "| sessionText", JSON.stringify(sessionText([it], {}, CTX)), "| csv", JSON.stringify(sessionCsv([it], {}, CTX).split("\r\n")[1]));
}
