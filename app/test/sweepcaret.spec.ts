// SPDX-License-Identifier: GPL-3.0-or-later
// R974: the entry sweep's caret and selection findings of nights 296 and 298 (F517; test/entrysweep/README.md c1, c4, t1), each
// sequence pressed through the sweep's own runner (entrysweep/runner.ts runSequence: the real keypad, every check after every
// press) on the line it was met on, with the fake engine. Each must pass every check: Deselect after Select on an empty box goes
// back to the caret it grew from (c4, R279), a tap on a glyph's half puts the caret on that side of it (t1, R277), ▶ walks to the
// line's end (c1).
import { expect, test } from "@playwright/test";
import { open } from "./helpers.ts";
import { pressOf, type Line } from "./entrysweep/gen.ts";
import { runnerOf, runSequence } from "./entrysweep/runner.ts";

test.describe.configure({ mode: "parallel" });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const CASES: { name: string; view: Line; entry: "textbook" | "line"; clip?: string; comma?: boolean; presses: string }[] = [
  { name: "c4: tan, Select, Deselect: the caret in tan's empty bracket again", view: "function", entry: "textbook", presses: "tan select deselect" },
  { name: "c4: a matrix's first cell, ∂/∂, Select, Deselect", view: "home", entry: "line", presses: "tmpl:matrix22 tmpl:deriv select deselect" },
  { name: "c4: a bare matrix, Select, Deselect", view: "home", entry: "line", presses: "tmpl:matrix22 select deselect" },
  { name: "t1: the right half of = in ∏'s lower limit", view: "solve", entry: "textbook", presses: "tmpl:product touch:35r" },
  { name: "t1: the left half of that = after a mixed number", view: "function", entry: "line", presses: "tmpl:product tmpl:mixed touch:79l" },
  { name: "t1: the right half of ∂", view: "function", entry: "textbook", presses: "tmpl:deriv touch:84r" },
  {
    name: "c1: ▶ to the end of a line with a sum whose index box holds {□}",
    view: "function",
    entry: "textbook",
    clip: "7",
    comma: true,
    presses: "d1 left shift+d5 tan select left ln d0 shift+deselect shift+deselect tmpl:sum shift+d8 bksp shift+pow bksp d1 bksp d7 bksp shift+d8 walk",
  },
];

for (const [i, c] of CASES.entries())
  test(`R974 ${c.name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    const r = runnerOf(page);
    const seq = { id: `r974:${i}`, view: c.view, entry: c.entry, clip: c.clip ?? "", ...(c.comma ? { comma: true } : {}), presses: c.presses.split(" ").map(pressOf) };
    const hit = await runSequence(r, seq);
    expect(hit && `[${hit.check}] press ${hit.index}: ${hit.detail}; line ${hit.after}`).toBeNull();
  });
