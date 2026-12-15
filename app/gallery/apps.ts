// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery's app shots: CAS, Function and Solve, the status line in every place (R82f2), the font scale (R41), the decimal comma in the apps (R108).
import type { Page } from "@playwright/test";
import { setFontScale, tap } from "../test/helpers.ts";
import { defineTwo, doneCount, settle, someHistory, type Shot } from "./shot.ts";

/** CAS, Function and Solve. */
export function appShots(): Shot[] {
  return [
  // ---- CAS
  {
    id: "cas",
    group: "CAS",
    title: "CAS with exact results",
    setup: async (p) => {
      await tap(p, ["@cas", "d1", "frac", "d3", "right", "add", "d1", "frac", "d6", "enter"]);
      await doneCount(p, 1);
      await tap(p, ["shift", "sq", "d8", "enter"]);
      await doneCount(p, 2);
      await settle(p);
    },
  },
  // ---- Function
  { id: "fn-symb", group: "Function", title: "Function, Symb", setup: defineTwo },
  {
    id: "fn-plot",
    group: "Function",
    title: "Function, Plot",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@plot"]);
      await p.waitForFunction(() => window.n62.plot.board !== undefined);
      await settle(p);
    },
  },
  {
    id: "fn-plot-empty",
    group: "Function",
    title: "Function, Plot with no function",
    setup: async (p) => {
      await tap(p, ["@symb", "@plot"]);
      await p.waitForFunction(() => window.n62.plot.board !== undefined);
      await settle(p);
    },
  },
  {
    id: "fn-plot-menu",
    group: "Function",
    title: "Function, Plot menu",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@plot", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-plot-intersection",
    group: "Function",
    title: "Function, Plot menu › Intersection (a submenu)",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@plot", "@menu", "d3"]);
      await settle(p);
    },
  },
  {
    id: "fn-plot-menu-disabled",
    group: "Function",
    title: "Function, Plot menu with no function (disabled rows say why)",
    setup: async (p) => {
      await tap(p, ["@symb", "@plot"]);
      await p.waitForFunction(() => window.n62.plot.board !== undefined);
      await tap(p, ["@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-symb-menu",
    group: "Function",
    title: "Function, Symb menu (R83: a pointer row to Plot's Menu)",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@symb", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-num-menu",
    group: "Function",
    title: "Function, Num menu (R83: titled Num menu)",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@num", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "fn-num",
    group: "Function",
    title: "Function, Num table",
    setup: async (p) => {
      await defineTwo(p);
      await tap(p, ["@num"]);
      await settle(p);
    },
  },
  // ---- Solve
  {
    id: "solve-symb",
    group: "Solve",
    title: "Solve, Symb",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter"]);
      await settle(p);
    },
  },
  {
    id: "solve-num",
    group: "Solve",
    title: "Solve, Num",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@num"]);
      await settle(p);
    },
  },
  {
    id: "solve-symb-menu",
    group: "Solve",
    title: "Solve, Symb menu (R83: a pointer row to Num's Menu)",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@menu"]);
      await settle(p);
    },
  },
  {
    id: "solve-menu",
    group: "Solve",
    title: "Solve, menu",
    setup: async (p) => {
      await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@num", "@menu"]);
      await settle(p);
    },
  },
  ];
}

// R82f2 (F118): the status line at the small phone's and the Fairphone 6's width, in every place and state.
type BarState = { angle?: "deg"; format?: "pfx" | "eng"; digits?: number; mod?: "shift" | "shiftLock" | "alpha" | "alphaLock" | "lowerLock" | "shiftAlpha"; starting?: true };
const BAR_CASES: readonly [string, string, BarState][] = [
  ["home", "Home", {}],
  ["cas", "CAS", { mod: "shift" }],
  ["function:plot", "Function, Plot", {}],
  ["function:symb", "Function, Symb, DEG, PFX 30, α locked", { angle: "deg", format: "pfx", digits: 30, mod: "alphaLock" }],
  ["function:num", "Function, Num, ⇧ locked", { mod: "shiftLock" }],
  ["solve:symb", "Solve, Symb, α once", { mod: "alpha" }],
  ["solve:num", "Solve, Num, DEG, ENG 10, lower-case lock", { angle: "deg", format: "eng", digits: 10, mod: "lowerLock" }],
  ["cas", "CAS, Alpha once (types lower case: a)", { mod: "alpha" }],
  ["cas", "CAS, Shift + Alpha (types capitals: α)", { mod: "shiftAlpha" }],
  ["home", "Home, the engine starting", { starting: true }],
  ["function:symb", "Function, Symb, the engine starting", { starting: true }],
];
async function barState(page: Page, place: string, st: BarState): Promise<void> {
  await page.evaluate(
    async ([p, st]) => {
      const { session: s, shell } = window.n62;
      if (p === "home" || p === "cas") s.view = p;
      else {
        const [app, view] = p.split(":") as ["function" | "solve", "symb" | "plot" | "num"];
        await shell.open(app, view);
      }
      if (st.angle) s.settings.angle = st.angle;
      if (st.format) s.settings.format = st.format;
      if (st.digits) s.settings.digits = st.digits;
      const m = st.mod;
      if (m === "shift" || m === "shiftLock" || m === "lowerLock" || m === "shiftAlpha") s.shift = true;
      if (m === "shiftLock") s.shiftLock = true;
      if (m === "alpha" || m === "alphaLock" || m === "lowerLock" || m === "shiftAlpha") s.alpha = true;
      if (m === "alphaLock" || m === "lowerLock") s.alphaLock = true;
      if (m === "lowerLock") s.capsLock = true;
      if (st.starting) s.engineState = "starting";
    },
    [place, st] as const,
  );
}

/** The status line in every place and state (R82f2), the font scale (R41) and the decimal comma in the apps (R108). */
export function appTailShots(): Shot[] {
  const shots: Shot[] = [];
  for (const width of [360, 372])
    for (const [place, title, st] of BAR_CASES)
      shots.push({
        id: `bar-${width}-${place.replace(":", "-")}${st.mod ? `-${st.mod}` : ""}${st.starting ? "-starting" : ""}`,
        group: `Status line at ${width} px (R82f2)`,
        title,
        viewport: { width, height: 800 },
        clip: 110,
        setup: (p) => barState(p, place, st),
      });

  // R41 (A4a point 4): the keypad at the Android font scale 1.5 and 2.0 (emulated: helpers.ts setFontScale), Home and CAS, in the
  // layers that carry the widest and tallest text.
  for (const scale of [1.5, 2.0])
    for (const [view, layer, keys] of [["home", "", []], ["home", "-shift", ["shift"]], ["cas", "-alpha", ["alpha"]]] as const)
      shots.push({
        id: `fontscale-${scale}-${view}${layer}`,
        group: `Font scale ${scale} (R41)`,
        title: `${view === "cas" ? "CAS" : "Home"}${layer === "-shift" ? ", Shift on" : layer === "-alpha" ? ", Alpha on (lower case)" : ""} at font scale ${scale}: faces between their legend lines, legends in theirs, nothing cut`,
        viewport: { width: 360, height: 740 },
        setup: async (p) => {
          await someHistory(p);
          if (view === "cas") await tap(p, ["@cas"]);
          await setFontScale(p, scale);
          await tap(p, [...keys]);
        },
      });

  // R108: the decimal comma in the Function and Solve Num tables and in Solve's polynomial roots.
  const commaShot = (id: string, title: string, setup: (p: Page) => Promise<void>): void => {
    shots.push({
      id,
      group: "Decimal comma in apps (R108)",
      title,
      setup: async (p) => {
        await p.evaluate(() => window.n62.session.setDecimalMark("comma"));
        await setup(p);
      },
    });
  };
  commaShot("comma-function-num", "Function, Num, decimal comma: x and sin(x) with the comma", async (p) => {
    await tap(p, ["@symb", "sin", "x", "enter", "@num"]);
    await p.locator('[data-testid="num-table"] td.x').nth(2).waitFor();
  });
  commaShot("comma-solve-num", "Solve, Num, decimal comma: x·eˣ=5 solved, x = 1,32672466524", async (p) => {
    await tap(p, ["@place", "d4", "@symb", "x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@num"]);
    await p.locator('[data-testid="solve-table"] tr[data-name="x"] th button').tap();
    await tap(p, ["shift", "esc", "d1", "enter", "@menu", "d1"]);
    await p.locator('[data-testid="solve-table"] tr[data-name="x"] td:has-text("1,3267")').waitFor();
  });
  commaShot("comma-solve-roots", "Solve, Num, decimal comma: Polynomial roots of x²-2 = 0", async (p) => {
    await tap(p, ["@place", "d4", "@symb", "x", "pow", "d2", "right", "sub", "d2", "shift", "dot", "d0", "enter", "@num"]);
    await p.locator('[data-testid="solve-table"] tr[data-name="x"]').waitFor();
    await tap(p, ["@menu", "d2"]);
    await p.locator('[data-testid="solve-roots"] li').nth(1).waitFor();
  });
  return shots;
}
