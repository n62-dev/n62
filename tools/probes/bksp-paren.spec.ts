// SPDX-License-Identifier: GPL-3.0-or-later
// F-bksp1217 (sandra, 2026-12-17; the owner's "( ) brackets are still not working well with del key"): what ⌫ (and Shift + ⌫, Del)
// does around a bracket term, press by press: after each step the line (LaTeX) and the caret drawn as ‸ between the leaves the
// model holds. A probe, not a test: it prints, asserts nothing. Copy it into app/test/ and run it there:
//   cp tools/probes/bksp-paren.spec.ts app/test/ && cd app && PW_PORT=<free port> GIAC_OUT=<abs dir> \
//     npx playwright test test/bksp-paren.spec.ts --project=chromium-phone --no-deps --reporter=line   (then remove the copy)
// A step is a key id, `@k` repeats the next id k times ("@4 left"), "DEL" is Shift + ⌫.
import { test, type Page } from "@playwright/test";
import { open, tap, touch } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

test.use({ viewport: { width: 412, height: 915 } });

const show = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) return "(no field)";
    const parts: string[] = [];
    for (let i = 1; i <= mf.lastOffset; i++) parts.push(mf.getValue(i - 1, i, "latex"));
    parts.splice(mf.position, 0, "‸");
    return `${mf.value}   pos=${mf.position}/${mf.lastOffset}   ${parts.join(" ")}`;
  });

/** Press the steps; `record`: one line per press (key, line, caret). */
async function press(page: Page, steps: string[], record: boolean): Promise<string[]> {
  const out: string[] = [];
  let n = 1;
  for (const s of steps) {
    if (s.startsWith("@")) { n = Number(s.slice(1)); continue; }
    for (let i = 0; i < n; i++) {
      await tap(page, s === "DEL" ? ["shift", "bksp"] : [s]);
      if (record) out.push(`${s.padEnd(5)} ${await show(page)}`);
    }
    n = 1;
  }
  return out;
}

const T = (a: string[]): string[] => a;
// [name, setup keys, then the presses]
const cases: [string, string[], string[]][] = [
  ["A (12+x) from the end", T(["paren", "d1", "d2", "add", "x", "right"]), T(["@8", "bksp"])],
  ["B (12+x) from inside, before )", T(["paren", "d1", "d2", "add", "x"]), T(["@7", "bksp"])],
  ["C (12+x) just after (", T(["paren", "d1", "d2", "add", "x", "@4", "left"]), T(["@4", "bksp"])],
  ["D (x+3)*5 from the end", T(["paren", "x", "add", "d3", "right", "mul", "d5"]), T(["@9", "bksp"])],
  ["E (x+3)*5 just after )", T(["paren", "x", "add", "d3", "right", "mul", "d5", "@2", "left"]), T(["@6", "bksp"])],
  ["F (x+3)*5 just after ) then Del", T(["paren", "x", "add", "d3", "right", "mul", "d5", "@2", "left"]), T(["@6", "DEL"])],
  ["G sin(x+1) from the end", T(["sin", "x", "add", "d1", "right"]), T(["@7", "bksp"])],
  ["H 2(3+4) from the end", T(["d2", "paren", "d3", "add", "d4", "right"]), T(["@8", "bksp"])],
  ["I 2(3+4) just after )", T(["d2", "paren", "d3", "add", "d4", "right", "left"]), T(["@4", "bksp"])],
  ["J 2(3+4) caret before 2 inside then ◀ to just after (", T(["d2", "paren", "d3", "add", "d4", "@3", "left"]), T(["@4", "bksp"])],
  ["K nested ((1)+2)", T(["paren", "paren", "d1", "right", "add", "d2", "right"]), T(["@8", "bksp"])],
  ["L nested (1+(2)) from the end", T(["paren", "d1", "add", "paren", "d2", "right", "right"]), T(["@8", "bksp"])],
  ["M (12+x)  then ▶ ◀ ◀ ⌫: caret inside after the x", T(["paren", "d1", "d2", "add", "x", "right", "left"]), T(["@5", "bksp"])],
  ["N (1)(2) between the pairs", T(["paren", "d1", "right", "paren", "d2", "right", "@3", "left"]), T(["@5", "bksp"])],
  ["O (12) Del from the line start", T(["paren", "d1", "d2", "right", "@4", "left"]), T(["@5", "DEL"])],
  ["S (12+x)² from the end", T(["paren", "d1", "d2", "add", "x", "right", "sq"]), T(["@9", "bksp"])],
  ["T (12+x)+3 caret just after )", T(["paren", "d1", "d2", "add", "x", "right", "add", "d3", "@2", "left"]), T(["@6", "bksp"])],
  ["U F577 Home: tan 3 EQ ⌫ ( ) ⌫ , 6 ◀", T(["tan", "d3", "shift", "cos"]), T(["bksp", "paren", "bksp", "comma", "d6", "left", "bksp", "bksp"])],
  ["V F577 CAS: x² on e^x then ⌫", T(["sq", "shift", "ln"]), T(["bksp", "bksp", "bksp"])],
  ["W F577 CAS: x² on Shift+x ... 10^x", T(["sq", "shift", "log"]), T(["bksp", "bksp", "bksp"])],
  ["X (x²+1) from the end", T(["paren", "x", "sq", "right", "add", "d1", "right"]), T(["@9", "bksp"])],
  ["Y (1+2)×(3+4) from the end", T(["paren", "d1", "add", "d2", "right", "mul", "paren", "d3", "add", "d4", "right"]), T(["@16", "bksp"])],
  ["Z (1,2) a list in the pair", T(["paren", "d1", "comma", "d2", "right"]), T(["@6", "bksp"])],
  ["U2 F577 Home as U, then Del", T(["tan", "d3", "shift", "cos", "bksp", "paren", "bksp", "comma", "d6", "left"]), T(["DEL", "DEL"])],
  ["V2 x² then xʸ on its □ base", T(["sq", "pow"]), T(["bksp", "bksp", "bksp", "bksp"])],
  ["V3 x² then ln on its □ base", T(["sq", "ln"]), T(["bksp", "bksp", "bksp", "bksp"])],
  ["V4 x² then e^x, 3, then ⌫", T(["sq", "shift", "ln", "d3"]), T(["bksp", "bksp", "bksp", "bksp"])],
  ["P (12) Del from inside before )", T(["paren", "d1", "d2", "@2", "left"]), T(["@4", "DEL"])],
];
for (const view of ["home", "cas"] as const)
  for (const [name, setup, steps] of cases)
    test(`${view} ${name}`, async ({ page }) => {
      await open(page);
      await page.evaluate((v) => window.n62.session.setView(v), view);
      await page.evaluate(() => window.n62.entry.clear());
      await press(page, setup, false);
      const lines = [`### ${view} ${name}   setup: ${setup.join(" ")}   then: ${steps.join(" ")}`, `start ${await show(page)}`];
      lines.push(...(await press(page, steps, true)));
      console.log(lines.join("\n"));
    });

// a hardware keyboard: "(" and ")" typed, then Backspace and the arrows
test("hardware (12+x) typed, Backspace from the end", async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.n62.entry.clear());
  await page.evaluate(() => window.n62.entry.field?.focus());
  const lines = [`### hardware: type (12+x), then Backspace`];
  for (const ch of "(12+x)") await page.keyboard.press(ch);
  lines.push(`typed ${await show(page)}`);
  for (let i = 0; i < 8; i++) { await page.keyboard.press("Backspace"); lines.push(`BS    ${await show(page)}`); }
  await page.evaluate(() => window.n62.entry.clear());
  for (const ch of "(12+x)") await page.keyboard.press(ch);
  await page.keyboard.press("ArrowLeft");
  lines.push(`left  ${await show(page)}`);
  for (let i = 0; i < 6; i++) { await page.keyboard.press("Backspace"); lines.push(`BS    ${await show(page)}`); }
  console.log(lines.join("\n"));
});

// a held ⌫ (it fires on touch, then repeats): the line every 120 ms while it is down
test("held ⌫ from the end of 3+(12+x)×5", async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["d3", "add", "paren", "d1", "d2", "add", "x", "right", "mul", "d5"]);
  const lines = [`### held ⌫ on 3+(12+x)×5   start ${await show(page)}`];
  const finger = await touch(page, "bksp");
  let last = "";
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(120);
    const now = await show(page);
    if (now !== last) lines.push(`${i * 120} ms  ${now}`);
    last = now;
  }
  await finger.end();
  console.log(lines.join("\n"));
});
