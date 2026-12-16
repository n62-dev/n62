// SPDX-License-Identifier: GPL-3.0-or-later
// R708: the bar's, the sheet head's and the slot list's small controls take touches in boxes of at least 48 px where the room
// allows, and the row's height, without a change to what is drawn (docs/05 3.2). The box is read as a finger finds it:
// elementFromPoint along the row, so a control's box is the run of points that land on it (a neighbour that wins an overlap
// takes its share, a gap that no control takes shows as a run of nothing).
import { expect, test, type Page } from "@playwright/test";
import { open, splitOn } from "./helpers.ts";

interface Run {
  id: string;
  a: number;
  b: number;
}

/** The buttons along the horizontal line y: their runs from left to right, `-` where no button is. */
async function across(page: Page, y: number, from: number, to: number, key: "testid" | "label"): Promise<Run[]> {
  return page.evaluate(
    ([yy, f, t, k]) => {
      const runs: { id: string; a: number; b: number }[] = [];
      for (let x = Math.floor(f); x < t; x++) {
        const b = document.elementFromPoint(x + 0.5, yy)?.closest("button");
        const id = b ? (k === "testid" ? (b as HTMLElement).dataset["testid"] : b.getAttribute("aria-label")) || "?" : "-";
        const last = runs[runs.length - 1];
        if (last && last.id === id) last.b = x + 1;
        else runs.push({ id, a: x, b: x + 1 });
      }
      return runs;
    },
    [y, from, to, key] as const,
  );
}

const width = (runs: Run[], id: string): number => runs.filter((r) => r.id === id).reduce((n, r) => n + r.b - r.a, 0);

async function goTo(page: Page, place: "home" | "function:symb"): Promise<void> {
  if (place === "home") return;
  await page.evaluate(() => window.n62.shell.open("function", "symb"));
  await page.waitForFunction(() => window.n62.shell.loading === null);
}

async function ready(page: Page, w: number, h: number): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await open(page);
}

const VIEWPORTS = [[360, 740], [412, 839], [1280, 716]] as const;
/** The least width of each control's box (px): 48 where its neighbours' faces leave the room, else what they do (no box covers
 *  another control's face: the place, ⌄ and Home share 90 px; three views of 30 px faces stand in 96 px; the angle word and ☰ share
 *  65 px at 360). Home / app; narrow (under 401 px wide) / wide. */
const FLOOR: Record<string, { narrow: [number, number]; wide: [number, number] }> = {
  place: { narrow: [43, 43], wide: [46, 46] },
  "tab-home": { narrow: [48, 48], wide: [48, 48] },
  "tab-slot": { narrow: [48, 48], wide: [48, 48] },
  "chip-format": { narrow: [44, 0], wide: [44, 0] }, // R977: the word (R1039: by default the whole chip), over 12 px of the free stretch
  "chip-digits": { narrow: [28, 0], wide: [28, 0] }, // R977: the number between the word and the angle word's box
  "chip-angle": { narrow: [34, 42], wide: [38, 48] }, // (R977: in Home 4 px of the number's end margin, not 8)
  "menu-button": { narrow: [35, 35], wide: [46, 46] },
  "tab-symb": { narrow: [0, 36], wide: [0, 36] },
  "tab-plot": { narrow: [0, 32], wide: [0, 32] },
  "tab-num": { narrow: [0, 40], wide: [0, 48] },
};

for (const [w, h] of VIEWPORTS)
  for (const [place, split] of [["home", false], ["home", true], ["function:symb", false]] as const)
    test(`the bar's controls take touches in boxes of their floor width and the bar's height, with no gap between them, at ${w} × ${h} in ${place}${split ? " with the chip split" : ""} (R708, R1039)`, async ({ page }) => {
      await ready(page, w, h);
      if (split) await splitOn(page);
      await goTo(page, place);
      const m = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="bar"]')!.getBoundingClientRect();
        const drawn: Record<string, { l: number; r: number }> = {};
        for (const b of document.querySelectorAll<HTMLElement>('[data-testid="bar"] button')) {
          const r = b.getBoundingClientRect();
          drawn[b.dataset["testid"] as string] = { l: r.left, r: r.right };
        }
        return { top: bar.top, bottom: bar.bottom, drawn };
      });
      const y = (m.top + m.bottom) / 2;
      const runs = await across(page, y, 0, w, "testid");
      const app = place === "home" ? 0 : 1;
      for (const [id, f] of Object.entries(FLOOR)) {
        if (m.drawn[id] === undefined) continue;
        const need = (w <= 400 ? f.narrow : f.wide)[app] as number;
        expect(width(runs, id), `${id}'s box at ${w} in ${place}: ${JSON.stringify(runs)}`).toBeGreaterThanOrEqual(need);
        expect(runs.filter((r) => r.id === id).length, `${id} is one run (no control's box is cut in two)`).toBe(1);
        // the bar's full height: a point at its top and bottom edge, over the control's centre, lands on it
        const d = m.drawn[id] as { l: number; r: number };
        for (const yy of [m.top + 1, m.bottom - 1]) {
          const got = await page.evaluate(([x, y2]) => (document.elementFromPoint(x as number, y2 as number)?.closest("button") as HTMLElement | null)?.dataset["testid"], [(d.l + d.r) / 2, yy] as const);
          expect(got, `${id} takes a touch at the bar's ${yy < y ? "top" : "bottom"} edge`).toBe(id);
        }
      }
      // no gap between two controls that stand within 8 px of each other takes no touch, and the boxes follow the drawn order
      const ids = Object.keys(m.drawn).sort((p, q) => (m.drawn[p] as { l: number }).l - (m.drawn[q] as { l: number }).l);
      for (let i = 1; i < ids.length; i++) {
        const p = m.drawn[ids[i - 1] as string] as { l: number; r: number };
        const q = m.drawn[ids[i] as string] as { l: number; r: number };
        if (q.l - p.r > 8) continue;
        const between = runs.filter((r) => r.id === "-" && r.a >= Math.floor(p.r) - 1 && r.b <= Math.ceil(q.l) + 1);
        expect(between.filter((r) => r.b - r.a > 1), `no gap between ${ids[i - 1]} and ${ids[i]}`).toEqual([]);
      }
      const owned = runs.filter((r) => r.id !== "-" && m.drawn[r.id] !== undefined);
      const centres = owned.map((r) => ((m.drawn[r.id] as { l: number; r: number }).l + (m.drawn[r.id] as { l: number; r: number }).r) / 2);
      expect(centres, "the boxes stand in the order of the controls").toEqual([...centres].sort((p, q) => p - q));
      for (const r of owned) expect(r.a, `${r.id}'s box holds the middle of the control`).toBeLessThanOrEqual(((m.drawn[r.id] as { l: number; r: number }).l + (m.drawn[r.id] as { l: number; r: number }).r) / 2);
    });

for (const [w, h] of [[360, 740], [412, 839]] as const)
  test(`a touch 10 px left of the angle word's drawn edge still hits it in an app, at ${w} (R708)`, async ({ page }) => {
    await ready(page, w, h);
    await goTo(page, "function:symb");
    const left = await page.evaluate(() => document.querySelector('[data-testid="chip-angle"]')!.getBoundingClientRect().left);
    const top = await page.evaluate(() => document.querySelector('[data-testid="bar"]')!.getBoundingClientRect().top);
    const at = async (x: number) => page.evaluate(([xx, yy]) => (document.elementFromPoint(xx as number, yy as number)?.closest("button") as HTMLElement | null)?.dataset["testid"], [x, top + 14] as const);
    expect(await at(left - 10)).toBe("chip-angle");
  });

test("in Home the one format chip and the angle word share their edges: a touch over the whole chip is the chip's, then the angle word's (R708, R1039)", async ({ page }) => {
  await ready(page, 412, 839);
  await expect(page.getByTestId("chip-digits")).toHaveCount(0);
  const m = await page.evaluate(() => {
    const f = document.querySelector('[data-testid="chip-format"]')!.getBoundingClientRect();
    const a = document.querySelector('[data-testid="chip-angle"]')!.getBoundingClientRect();
    const bar = document.querySelector('[data-testid="bar"]')!.getBoundingClientRect();
    return { fl: f.left, fr: f.right, ar: a.right, y: bar.top + 14 };
  });
  const at = (x: number) => page.evaluate(([xx, yy]) => (document.elementFromPoint(xx as number, yy as number)?.closest("button") as HTMLElement | null)?.dataset["testid"], [x, m.y] as const);
  expect(await at(m.fl + 4)).toBe("chip-format"); // one box over the chip's drawn width (no reach over the free stretch)
  expect(await at(m.fl + 30)).toBe("chip-format");
  expect(await at(m.fr - 8)).toBe("chip-format"); // (the angle word's box takes 4 px of the chip's blank end margin)
  expect(await at(m.fr + 4)).toBe("chip-angle");
  expect(await at(m.ar + 12)).toBe("menu-button");
});

test("in Home with the chip split the format chip's halves and the angle word share their edges: a touch on each side of each picks the nearer (R708, R977)", async ({ page }) => {
  await ready(page, 412, 839);
  await splitOn(page);
  const m = await page.evaluate(() => {
    const f = document.querySelector('[data-testid="chip-format"]')!.getBoundingClientRect();
    const d = document.querySelector('[data-testid="chip-digits"]')!.getBoundingClientRect();
    const a = document.querySelector('[data-testid="chip-angle"]')!.getBoundingClientRect();
    const bar = document.querySelector('[data-testid="bar"]')!.getBoundingClientRect();
    return { fl: f.left, fr: f.right, dr: d.right, ar: a.right, y: bar.top + 14 };
  });
  const at = (x: number) => page.evaluate(([xx, yy]) => (document.elementFromPoint(xx as number, yy as number)?.closest("button") as HTMLElement | null)?.dataset["testid"], [x, m.y] as const);
  expect(await at(m.fl - 10)).toBe("chip-format"); // the word's box over the free stretch
  expect(await at(m.fr - 4)).toBe("chip-format");
  expect(await at(m.fr + 4)).toBe("chip-digits");
  expect(await at(m.dr - 12)).toBe("chip-digits");
  expect(await at(m.dr + 4)).toBe("chip-angle");
  expect(await at(m.ar + 12)).toBe("menu-button");
});

/** The sheet head's row: its buttons by label, and where the head stands. */
async function head(page: Page): Promise<{ top: number; bottom: number; left: number; right: number; btn: Record<string, { l: number; r: number }> }> {
  return page.evaluate(() => {
    const h = [...document.querySelectorAll<HTMLElement>('[role="menu"] .head')].pop()!;
    const r = h.getBoundingClientRect();
    const btn: Record<string, { l: number; r: number }> = {};
    for (const b of h.querySelectorAll<HTMLElement>("button")) {
      const q = b.getBoundingClientRect();
      btn[b.getAttribute("aria-label") ?? "?"] = { l: q.left, r: q.right };
    }
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, btn };
  });
}

/** The button the point lands on, by its label. */
const labelAt = (page: Page, x: number, y: number): Promise<string | null | undefined> =>
  page.evaluate(([xx, yy]) => (document.elementFromPoint(xx as number, yy as number)?.closest("button") as HTMLElement | null)?.getAttribute("aria-label"), [x, y] as const);

for (const [w, h] of VIEWPORTS)
  test(`the sheet head's ‹ and × take touches in boxes of the head's height and at least 46 px wide, × 48, at ${w} × ${h} (R708)`, async ({ page }) => {
    await ready(page, w, h);
    await page.getByTestId("chip-format").tap(); // Settings › Mode: ‹ and ×
    await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
    const m = await head(page);
    const runs = await across(page, (m.top + m.bottom) / 2, m.left - 8, m.right + 8, "label");
    expect(width(runs, "Back"), JSON.stringify(runs)).toBeGreaterThanOrEqual(46);
    expect(width(runs, "Close"), JSON.stringify(runs)).toBeGreaterThanOrEqual(48);
    for (const id of ["Back", "Close"]) {
      const d = m.btn[id] as { l: number; r: number };
      for (const y of [m.top + 1, m.bottom - 1]) expect(await labelAt(page, (d.l + d.r) / 2, y), `${id} takes a touch at the head's edge`).toBe(id);
    }
  });

for (const [w, h] of VIEWPORTS)
  test(`× beside the Settings pill takes a box of at least 48 px and the head's height at ${w} × ${h} (R708)`, async ({ page }) => {
    await ready(page, w, h);
    await page.getByTestId("menu-button").tap();
    await expect(page.getByTestId("sheet-gear")).toBeVisible();
    const m = await head(page);
    const runs = await across(page, (m.top + m.bottom) / 2, m.left - 8, m.right + 8, "label");
    expect(width(runs, "Close"), JSON.stringify(runs)).toBeGreaterThanOrEqual(48);
    expect(width(runs, "Settings"), "the pill keeps its own box").toBeGreaterThanOrEqual(90);
    const d = m.btn["Close"] as { l: number; r: number };
    for (const y of [m.top + 1, m.bottom - 1]) expect(await labelAt(page, (d.l + d.r) / 2, y), "× takes a touch at the head's edge").toBe("Close");
  });

for (const [w, h] of VIEWPORTS)
  test(`a slot's show or hide toggle takes a box of 48 × 48 px at ${w} × ${h} (R708)`, async ({ page }) => {
    await ready(page, w, h);
    await goTo(page, "function:symb");
    const m = await page.evaluate(() => {
      const li = document.querySelector<HTMLElement>('li.slot[data-slot="0"]')!.getBoundingClientRect();
      const t = document.querySelector<HTMLElement>('li.slot[data-slot="0"] .toggle')!.getBoundingClientRect();
      return { top: li.top, bottom: li.bottom, cx: (t.left + t.right) / 2, cy: (t.top + t.bottom) / 2, tr: t.right };
    });
    const runs = await across(page, m.cy, 0, m.tr + 60, "label");
    expect(width(runs, "Show or hide"), JSON.stringify(runs)).toBeGreaterThanOrEqual(48);
    let up = 0;
    while (up < 60 && (await labelAt(page, m.cx, m.cy - up - 0.5)) === "Show or hide") up++;
    let down = 0;
    while (down < 60 && (await labelAt(page, m.cx, m.cy + down + 0.5)) === "Show or hide") down++;
    expect(up + down, "its height: the row's, less its 1 px frame").toBeGreaterThanOrEqual(48);
  });
