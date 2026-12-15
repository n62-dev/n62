// SPDX-License-Identifier: GPL-3.0-or-later
// vbe (night review 2026-12-08): LaTeX → Giac text through the app's parser, one line per argument.
import { latexToGiac } from "../../../../app/src/input/latex-to-giac.ts";
for (const l of process.argv.slice(2)) {
  try { console.log(JSON.stringify(l), "=>", latexToGiac(l)); } catch (e) { console.log(JSON.stringify(l), "=> ERROR", String(e)); }
}
