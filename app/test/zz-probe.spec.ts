import { test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";
const snap = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    if (!mf) return "";
    return JSON.stringify({ v: mf.value, p: mf.position, last: mf.lastOffset, sel: mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex") });
  });
const cases: [string, string[][]][] = JSON.parse(process.env["PROBE"] ?? "[]");
for (const [name, steps] of cases) {
  test(name, async ({ page }) => {
    await open(page);
    const ov = await page.evaluate(() => document.querySelector("vite-error-overlay")?.shadowRoot?.textContent?.slice(0, 600) ?? "");
    if (ov) console.log("OVERLAY " + ov);
    const out: string[] = [];
    for (const s of steps) {
      if (s[0] === "@tmpl") { await tap(page, ["tmpl"]); await page.getByTestId("menu").locator(`[data-id="${s[1]}"]`).tap(); }
      else if (s[0] === "@ins") await page.evaluate((l) => window.n62.entry.run({ kind: "insert", latex: l }), s[1] as string);
      else if (s[0] === "@cmd") await page.evaluate((c) => window.n62.entry.field?.executeCommand(c as never), s[1] as string);
      else if (s[0] === "@pos") await page.evaluate((n) => { if (window.n62.entry.field) window.n62.entry.field.position = n; }, Number(s[1]));
      else await tap(page, s);
      out.push(`${s.join(" ")} => ${await snap(page)}`);
    }
    console.log(`PROBE ${name}\n  ${out.join("\n  ")}`);
  });
}
