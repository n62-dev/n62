// SPDX-License-Identifier: GPL-3.0-or-later
// R518: the MathLive contract. The entry line rebuilds MathLive's structure from offsets and strings (boxes.ts, delete.ts,
// stops.ts, matgrow.ts, numberRun.ts, …) and reads its settings, its shadow DOM and its macro table; none of it is a
// documented promise. This spec states each assumption as one row of mathlive-contract.yaml, read from the real field in
// Chromium, and a row that moves names the file that relies on it. On an upgrade it runs before the grids
// (bksp-grid.spec.ts, cursor-grid.spec.ts): their red cases then have a cause. The pattern is the engine's patch canary
// (tests/engine/patch-canary.ts).
// Env: ML_CONTRACT=<yaml> reads another copy of the rows (the red-first check: a planted change names its row's file).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { devices, expect, test, type Page } from "@playwright/test";
import { parse } from "yaml";
import { PLACEHOLDER } from "../src/entry/boxes.ts";
import { isNumberLatex } from "../src/entry/numberRun.ts";
import { open } from "./helpers.ts";

const here = dirname(fileURLToPath(import.meta.url));
type Row = [number, number, string, string?];
interface Line { name: string; latex: string; by: string; rows: Row[] }
interface At { o: number; depth?: number; equals?: string; startsWith?: string; endsWith?: string; by?: string }
interface Form { name: string; latex?: string; insert?: string; value?: string; by: string; at: At[] }
interface Setting { name: string; static?: boolean; accessor: boolean; json?: string; type?: string }
const file = process.env["ML_CONTRACT"] ?? join(here, "mathlive-contract.yaml");
const contract = parse(readFileSync(file, "utf8")) as { lines: Line[]; forms: Form[]; settings: Setting[] };

/** What the field holds at each offset: [depth, latex]; and the value and last offset. */
interface Read { value: string; last: number; at: [number, string][] }

let page: Page;
test.beforeAll(async ({ browser }) => {
  const port = Number(process.env["PW_PORT"] ?? 5181);
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: `http://localhost:${port}` });
  page = await ctx.newPage();
  await open(page);
});
test.afterAll(async () => {
  await page.context().close();
});

/** Set the entry field (the app's own, with makeField's settings) to `latex`, or insert `insert` into an empty one, and read it. */
function readLine(p: Page, how: { latex?: string; insert?: string }): Promise<Read> {
  return p.evaluate(({ latex, insert }) => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    mf.value = latex ?? "";
    if (insert !== undefined) {
      mf.focus();
      mf.insert(insert, { format: "latex" });
    }
    const at: [number, string][] = [];
    for (let o = 0; o <= mf.lastOffset; o++) {
      const i = mf.getElementInfo(o);
      at.push([i?.depth ?? 0, i?.latex ?? ""]);
    }
    const out = { value: mf.value, last: mf.lastOffset, at };
    mf.value = "";
    return out;
  }, how);
}

const show = (s: string | undefined): string => JSON.stringify(s ?? "(none)");

for (const line of contract.lines) {
  test(`offsets of ${line.name}: ${line.latex}`, async () => {
    const r = await readLine(page, { latex: line.latex });
    const moved: string[] = [];
    const lastRow = line.rows.at(-1) as Row;
    if (r.last !== lastRow[0]) moved.push(`lastOffset ${r.last}, the table ends at ${lastRow[0]} (relied on by ${line.by})`);
    for (const [o, depth, latex, by] of line.rows) {
      const got = r.at[o];
      if (got?.[0] === depth && got[1] === latex) continue;
      moved.push(`offset ${o}: depth ${depth} ${show(latex)}, now ${got ? `depth ${got[0]} ${show(got[1])}` : "no such offset"} (relied on by ${by ?? line.by})`);
    }
    expect(moved, `${line.name} (${file}):\n  ${moved.join("\n  ")}`).toEqual([]);
  });
}

for (const form of contract.forms) {
  test(`serialised form: ${form.name}`, async () => {
    const r = await readLine(page, { ...(form.latex !== undefined ? { latex: form.latex } : {}), ...(form.insert !== undefined ? { insert: form.insert } : {}) });
    const moved: string[] = [];
    if (form.value !== undefined && r.value !== form.value) moved.push(`value ${show(form.value)}, now ${show(r.value)} (relied on by ${form.by})`);
    for (const a of form.at) {
      const got = r.at[a.o];
      const l = got?.[1];
      const ok =
        got !== undefined &&
        (a.depth === undefined || got[0] === a.depth) &&
        (a.equals === undefined || l === a.equals) &&
        (a.startsWith === undefined || l?.startsWith(a.startsWith) === true) &&
        (a.endsWith === undefined || l?.endsWith(a.endsWith) === true);
      if (ok) continue;
      const want = [a.depth !== undefined ? `depth ${a.depth}` : "", a.equals !== undefined ? show(a.equals) : "", a.startsWith !== undefined ? `starts ${show(a.startsWith)}` : "", a.endsWith !== undefined ? `ends ${show(a.endsWith)}` : ""].filter(Boolean).join(" ");
      moved.push(`offset ${a.o}: ${want}, now ${got ? `depth ${got[0]} ${show(l)}` : "no such offset"} (relied on by ${a.by ?? form.by})`);
    }
    expect(moved, `${form.name} (${file}):\n  ${moved.join("\n  ")}`).toEqual([]);
  });
}

test("the code's own matchers take the live forms (boxes.ts PLACEHOLDER, numberRun.ts isNumberLatex)", async () => {
  const ph = await readLine(page, { insert: "\\frac{#?}{#?}" });
  expect(ph.at[2]?.[1], "an inserted #?: boxes.ts PLACEHOLDER").toBe(PLACEHOLDER);
  const comma = await readLine(page, { insert: "2{,}5" });
  const atoms = comma.at.filter(([d]) => d === 0).map(([, l]) => l).filter((l) => l !== "");
  expect(atoms.every((l) => isNumberLatex(l)), `every atom of 2{,}5 on the line is a number part (numberRun.ts PART): ${atoms.join(" ")}`).toBe(true);
});

test("the settings makeField sets exist and keep their values after mount (field.ts makeField)", async () => {
  const got = await page.evaluate((names) => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    const F = mf.constructor as unknown as Record<string, unknown>;
    const accessor = (o: object, n: string): boolean | undefined => {
      for (let p: object | null = o; p; p = Object.getPrototypeOf(p)) {
        const d = Object.getOwnPropertyDescriptor(p, n);
        if (d) return d.get !== undefined && d.set !== undefined;
      }
      return undefined; // no such property at all
    };
    return names.map(({ name, isStatic }) => {
      const owner = isStatic ? F : (mf as unknown as Record<string, unknown>);
      const v = owner[name];
      return { name, accessor: accessor(owner, name), json: JSON.stringify(v) ?? "undefined", type: typeof v };
    });
  }, contract.settings.map((s) => ({ name: s.name, isStatic: s.static === true })));
  const moved: string[] = [];
  contract.settings.forEach((s, i) => {
    const g = got[i];
    if (!g) return;
    const where = `${s.static ? "MathfieldElement." : "mf."}${s.name}`;
    if (g.accessor === undefined) moved.push(`${where}: no such property (relied on by app/src/entry/field.ts makeField)`);
    else if (g.accessor !== s.accessor) moved.push(`${where}: ${s.accessor ? "a getter and setter" : "a data property"}, now ${g.accessor ? "a getter and setter" : "a plain property (a renamed option?)"} (relied on by app/src/entry/field.ts makeField)`);
    if (s.json !== undefined && g.json !== s.json) moved.push(`${where}: ${s.json} after mount, now ${g.json} (relied on by app/src/entry/field.ts makeField)`);
    if (s.type !== undefined && g.type !== s.type) moved.push(`${where}: a ${s.type}, now a ${g.type} (relied on by app/src/entry/field.ts makeField)`);
  });
  expect(moved, `settings (${file}):\n  ${moved.join("\n  ")}`).toEqual([]);
  // R27c: the style hook returns no style (a typed key takes none from its neighbour)
  expect(await page.evaluate(() => JSON.stringify((window.n62.entry.field?.onInsertStyle as (() => unknown) | null)?.())), "field.ts onInsertStyle").toBe("{}");
});

test("the shadow DOM of x_1 + y has the classes namemarks.ts reads (ML__mathit, ML__msubsup, ML__vlist-t2)", async () => {
  const leaves = await page.evaluate(async () => {
    const mf = window.n62.entry.field;
    if (!mf?.shadowRoot) throw new Error("no field");
    mf.value = "x_1+y";
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const out = [...mf.shadowRoot.querySelectorAll<HTMLElement>(".ML__latex .ML__mathit")]
      .filter((s) => s.children.length === 0)
      .map((s) => {
        const next = s.nextElementSibling;
        return { text: s.textContent, subscript: next?.classList.contains("ML__msubsup") === true && next.querySelector(".ML__vlist-t2") !== null };
      });
    mf.value = "";
    return out;
  });
  // namemarks.ts isWholeName: an italic leaf per letter; x's next sibling is the subscript (two rows), y's is not
  expect(leaves, "app/src/entry/namemarks.ts (isWholeName, paint)").toEqual([
    { text: "x", subscript: true },
    { text: "y", subscript: false },
  ]);
});

test("a freshly mounted field's macros hold \\exponentialE and \\imaginaryI (render/macros.ts mountedDefaults)", async () => {
  const keys = await page.evaluate(() => {
    const Field = customElements.get("math-field") as unknown as { new (): HTMLElement & { macros: Record<string, unknown> } };
    const mf = new Field();
    mf.setAttribute("math-virtual-keyboard-policy", "manual");
    mf.style.cssText = "position:fixed;visibility:hidden;pointer-events:none";
    document.body.append(mf);
    try {
      return Object.keys(mf.macros);
    } finally {
      mf.remove();
    }
  });
  expect(keys, "app/src/render/macros.ts (MathLive exports no default table: a mounted field's macros are the reference)").toEqual(
    expect.arrayContaining(["exponentialE", "imaginaryI"]),
  );
});
