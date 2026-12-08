// SPDX-License-Identifier: GPL-3.0-or-later
// The gallery's theme shots (gallery.spec.ts runs them, each under a light and a dark system): R50e, every family and
// the two switches on Home; R116, the entry line's highlights in every family's Dark and Light; R124, the mark styles;
// R125, the digit-group separators.
import type { Page } from "@playwright/test";
import { hwOn, sheetKey, tap } from "../test/helpers.ts";

/** A tap at the row's bottom edge, at the ✕'s column less 24 px: the row's own part (R859: the padding no line owns), and clear of the ✕, which
 *  Chrome's touch adjustment reaches ~ 10 px past its box (decisions.md). Waits for the whole row lit and checks nothing was deleted. */
export async function tapRowGap(p: Page): Promise<void> {
  const rows = p.locator("article.item");
  const n = await rows.count();
  const row = await rows.last().boundingBox();
  const x = await p.locator("article.item .rowx").last().boundingBox();
  if (!row || !x) throw new Error("no row");
  await p.touchscreen.tap(x.x - 24, row.y + row.height - 1.5);
  await p.locator('article.item[data-selected="true"][data-part="row"]').waitFor({ timeout: 5000 });
  if ((await rows.count()) !== n) throw new Error("the tap deleted a row (it hit the ✕)");
}

export interface LookShot {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly setup: (page: Page) => Promise<void>;
  /** Only this element (a CSS selector), with animations stopped (the caret does not blink away). */
  readonly element?: string;
}

const FAMILIES = ["n62", "bw", "solarized"] as const;
const NAMES: Record<string, string> = { n62: "N62", bw: "Black & White", solarized: "Solarized" };
const name = (f: string): string => NAMES[f] ?? f;

/** Put a look on the page as Settings › Appearance does, and wait for its lazy CSS. */
async function setLook(p: Page, patch: Record<string, unknown>): Promise<void> {
  await p.evaluate((o) => {
    const s = window.n62.session;
    s.settings.look = { ...s.settings.look, ...o };
    s.onLook?.({ ...s.settings.look });
  }, patch);
  await p.waitForFunction((f) => document.documentElement.getAttribute("data-family") === f, patch["family"] ?? "n62");
  await p.waitForTimeout(400); // the lazy CSS is in
}

/** R50e: Home with some history and the Shift key on, in each family (light and dark come with every shot), then the switches (Key shadows: R156). */
export function lookShots(someHistory: (p: Page) => Promise<void>): LookShot[] {
  const set = (patch: Record<string, unknown>) => async (p: Page) => {
    await someHistory(p);
    await tap(p, ["shift"]);
    await setLook(p, patch);
  };
  return [
    ...FAMILIES.map((family) => ({
      id: `look-${family}`,
      group: "Themes (R50e): every family, Shift on",
      title: name(family),
      setup: set({ family, brightness: "system" }),
    })),
    { id: "look-contrast", group: "Themes (R50e): the switches", title: "N62, High contrast", setup: set({ contrast: true }) },
    { id: "look-plain", group: "Themes (R50e): the switches", title: "N62, Plain keys, Shift on (colour off; the italic letters stay)", setup: set({ plain: true }) },
    { id: "look-plain-alpha", group: "Themes (R50e): the switches", title: "N62, Plain keys, Alpha on (R142: the letters are italic, nothing is bold)", setup: async (p) => { await someHistory(p); await tap(p, ["alpha"]); await setLook(p, { plain: true }); } },
    { id: "look-plain-cas", group: "Themes (R50e): the switches", title: "N62, Plain keys, CAS view, Alpha on (lower case, italic)", setup: async (p) => { await tap(p, ["@cas", "alpha"]); await setLook(p, { plain: true }); } },
    { id: "look-bw-contrast", group: "Themes (R50e): the switches", title: "Black & White, High contrast (R153: N62 before it turned teal)", setup: set({ family: "bw", contrast: true }) },
    { id: "look-bw-plain", group: "Themes (R50e): the switches", title: "Black & White, Plain keys", setup: set({ family: "bw", plain: true }) },
    { id: "look-bw-both", group: "Themes (R50e): the switches", title: "Black & White, High contrast and Plain keys together", setup: set({ family: "bw", contrast: true, plain: true }) },
    // R872: the new Enters (Black & White white or black, Solarized blue or orange): the keypad at rest, Shift armed, Alpha locked
    ...(["bw", "solarized"] as const).flatMap((family) =>
      ([["rest", "at rest", []], ["shift", "Shift armed", ["shift"]], ["alpha-lock", "Alpha locked", ["alpha", "alpha"]]] as const).map(([k, t, keys]) => ({
        id: `enter-${family}-${k}`,
        group: "Enter stands out (R872)",
        title: `${name(family)}, the keypad ${t}`,
        element: ".pad",
        setup: async (p: Page) => {
          await sheetKey(p, [...keys]); // the keys' own handler: a tap on Shift waits out "visible and stable" here (sixkeys-412-shift too)
          await setLook(p, { family, brightness: "system" });
        },
      })),
    ),
    { id: "look-both", group: "Themes (R50e): the switches", title: "N62, High contrast and Plain keys together", setup: set({ contrast: true, plain: true }) },
    // R778: Find's corner button (fills the screen), in each family, then the sheet full (the button's other mark)
    ...FAMILIES.map((family) => ({
      id: `fill-${family}`,
      group: "Find's corner button (R778): fill the screen",
      title: `${name(family)}: Math's Find at the small size, the button at the sheet's bottom right`,
      setup: async (p: Page) => {
        await setLook(p, { family, brightness: "system" });
        await tap(p, ["math"]);
        await p.waitForSelector("[data-sheet-full]");
      },
    })),
    {
      id: "fill-full",
      group: "Find's corner button (R778): fill the screen",
      title: "N62: the sheet full, the keypad under it, the same button back",
      setup: async (p: Page) => {
        await tap(p, ["math"]);
        await p.locator("[data-sheet-full]").tap();
      },
    },
    // R156: every shot above has Key shadows on (the default); this one is N62 flat, to set beside "N62"
    { id: "look-n62-flat", group: "Themes (R50e): the switches", title: "N62, Key shadows off (R156: beside N62 above, which has them on)", setup: set({ shadow: false }) },
  ];
}

/** R116: the entry line in four states (the caret, the cursor inside a filled pair, a selection, the unit view's field),
 *  in every family's Dark and Light; the two images of each are the light and the dark system. */
export function entryShots(): LookShot[] {
  const cases: [string, string, (p: Page) => Promise<void>][] = [
    ["caret", "the caret after 1+2", (p) => tap(p, ["d1", "add", "d2"])],
    ["pair", "the cursor inside a filled pair: 2 sin(0.5|)", (p) => tap(p, ["d2", "sin", "d0", "dot", "d5"])],
    ["selection", "a selection: 12+34 with 34 selected", async (p) => {
      await tap(p, ["d1", "d2", "add", "d3", "d4"]);
      await p.evaluate(() => {
        const mf = window.n62.entry.field;
        mf?.executeCommand("extendSelectionBackward");
        mf?.executeCommand("extendSelectionBackward");
      });
    }],
    ["units", "the unit view's field on 72 (units key)", (p) => tap(p, ["d7", "d2", "shift", "tmpl"])],
  ];
  return FAMILIES.flatMap((family) =>
    (["dark", "light"] as const).flatMap((brightness) =>
      cases.map(([id, what, run]) => ({
        id: `entry-${family}-${brightness}-${id}`,
        group: `Entry highlights (R116): ${name(family)}`,
        title: `${name(family)} ${name(brightness)}: ${what}`,
        element: ".entry",
        setup: async (p: Page) => {
          await setLook(p, { family, brightness });
          await run(p);
          await p.waitForTimeout(300);
        },
      })),
    ),
  );
}

/** R355: a product of names on the entry line, drawn with its dot (entry/productmarks.ts): ab, and F1(2.5) (F times 1 times
 *  2.5 when F is a name), in N62's Dark and Light; the two images of each are the light and the dark system. */
export function productShots(): LookShot[] {
  const cases: [string, string][] = [["ab", "ab"], ["F1", "F1(2.5"]];
  return (["dark", "light"] as const).flatMap((brightness) =>
    cases.map(([id, typed]) => ({
      id: `product-${brightness}-${id}`,
      group: "A product of names on the entry line (R355)",
      title: `N62 ${name(brightness)}: ${typed.replace(/\($/, "(2.5)")} typed, a dot at each product`,
      element: ".entry",
      setup: async (p: Page) => {
        await setLook(p, { family: "n62", brightness });
        await p.waitForFunction(() => !!window.n62.entry.field);
        await p.keyboard.type(typed);
        await p.waitForTimeout(300);
      },
    })),
  );
}

/** R154: the entry field's outline at rest, with Shift armed, with Alpha armed, and after an error row (1ᴇ2.5), in every
 *  family's Dark and Light. */
export function ringShots(): LookShot[] {
  const cases: [string, string, (p: Page) => Promise<void>][] = [
    ["rest", "at rest (--ring)", (p) => tap(p, ["d1", "add", "d2", "esc"])],
    ["shift", "Shift armed (--shift)", (p) => tap(p, ["shift"])],
    ["alpha", "Alpha armed (--alpha)", (p) => tap(p, ["alpha"])],
    ["error", "after an error row (--error), until the next key", (p) => tap(p, ["d1", "emark", "d2", "dot", "d5", "enter"])],
  ];
  return FAMILIES.flatMap((family) =>
    (["dark", "light"] as const).flatMap((brightness) =>
      cases.map(([id, what, run]) => ({
        id: `ring-${family}-${brightness}-${id}`,
        group: `The entry outline (R154): ${name(family)}`,
        title: `${name(family)} ${name(brightness)}: ${what}`,
        element: ".entry",
        setup: async (p: Page) => {
          await setLook(p, { family, brightness });
          await run(p);
          await p.waitForTimeout(400);
        },
      })),
    ),
  );
}

/** R155: the entry field while a job runs: the dash stopped a third of the way round (the page's own animation is
 *  replaced by a fixed offset), and under reduced motion, where there is no dash and the whole outline is --text. Light
 *  and dark come with every shot. The state is the engine's start, which the page shows the same way. */
export function runShots(): LookShot[] {
  return [false, true].map((reduced) => ({
    id: `run-${reduced ? "reduced" : "mid"}`,
    group: "The entry outline while a job runs (R155)",
    title: reduced ? "Reduced motion: no dash, the outline in --text" : "Mid-run: the dash on the outline, stopped at a fixed offset",
    element: ".entry",
    setup: async (p: Page) => {
      if (reduced) await p.emulateMedia({ reducedMotion: "reduce" });
      await p.evaluate(() => void (window.n62.session.engineState = "starting"));
      await p.waitForSelector('[data-testid="entry-dash"]');
      await p.addStyleTag({ content: ".rundash rect { animation: none !important; stroke-dashoffset: -30; }" });
    },
  }));
}

/** R124: Settings › Numbers › Marks, the three styles on the same rows: two ⚠ with their reasons (G39 differ, G50
 *  unaudited, as why.spec.ts), a ≈ and an =. */
export function markShots(): LookShot[] {
  const rows = ["\\operatorname{int}\\left(\\operatorname{abs}\\left(x-\\sin\\left(10^{50}\\right)\\right),x,-1,1\\right)", "\\operatorname{normald\\_icdf}\\left(2,-1,0.3\\right)", "\\sqrt{2}+0.5", "\\frac{1}{4}"];
  const titles = {
    reason: "⚠ + reason (the default): each ⚠ row's reason line under it, in the warn colour, one line ellipsed",
    colour: "⚠ coloured: the rows as before R124, the marks in colour, no line",
    muted: "Muted: every mark in the muted colour, no line",
  } as const;
  return (["reason", "colour", "muted"] as const).map((m) => ({
    id: `home-marks-${m}`,
    group: "Mark style (R124)",
    title: titles[m],
    setup: async (p) => {
      await p.evaluate((style) => (window.n62.session.settings.marks = style), m);
      for (const [i, l] of rows.entries()) {
        await p.evaluate((x) => window.n62.session.submit(x), l);
        await p.waitForFunction((k) => document.querySelectorAll('[data-status="done"]').length >= k, i + 1);
      }
    },
  }));
}

/** R125: Settings › Numbers › Digit groups, the three separators on the same rows (a long integer, a long decimal, a
 *  short one, never grouped), and the comma under the decimal comma, where it draws as the thin space. */
export function groupShots(): LookShot[] {
  const rows = ["123456789", "\\frac{10000}{7}", "1234.5"];
  const shots = [
    { id: "thin", sep: "thin", comma: false, title: "Thin space (the default, R55's): 123 456 789" },
    { id: "apos", sep: "apos", comma: false, title: "Apostrophe: 123’456’789" },
    { id: "comma", sep: "comma", comma: false, title: "Comma, with the point: 123,456,789" },
    { id: "comma-dc", sep: "comma", comma: true, title: "Comma stored, the decimal comma on: drawn with the thin space, 1 428,571 428 57" },
  ] as const;
  return shots.map((g) => ({
    id: `home-groups-${g.id}`,
    group: "Digit groups (R125)",
    title: g.title,
    setup: async (p) => {
      await p.evaluate(([sep, comma]) => {
        window.n62.session.settings.groupSep = sep;
        if (comma) window.n62.session.setDecimalMark("comma");
      }, [g.sep, g.comma] as const);
      for (const [i, l] of rows.entries()) {
        await p.evaluate((x) => window.n62.session.submit(x), l);
        await p.waitForFunction((k) => document.querySelectorAll('[data-status="done"]').length >= k, i + 1);
      }
    },
  }));
}

/** R152 (F189): a history row with e and i in it, on Home and in CAS: e^(iπ) typed with the keys, and iⁱ as a stored
 *  fixture (it cannot be typed yet, F184), both drawn as the entry line draws e and i, never `\\exponentialE` in red. */
export function eiShots(): LookShot[] {
  return ["home", "cas"].map((view) => ({
    id: `${view}-history-ei`,
    group: "e and i in the history (R152)",
    title: `${view === "home" ? "Home" : "CAS"} history rows with e^(iπ) and iⁱ`,
    setup: async (p) => {
      if (view === "cas") await tap(p, ["@cas"]);
      await tap(p, ["shift", "ln", "shift", "d2", "mul", "shift", "d3", "enter"]);
      await p.waitForFunction(() => document.querySelectorAll('[data-status="done"]').length >= 1);
      await p.evaluate(() => window.n62.session.submit("\\imaginaryI^{\\imaginaryI}"));
      await p.waitForFunction(() => document.querySelectorAll('[data-status="done"]').length >= 2);
      await p.waitForTimeout(250);
    },
  }));
}

/** R836: a history row that used Ans draws the value Ans had: `[5]² = 25`, and a σ row (G × 5.972ᴇ24, then Ans × 2) with the value
 *  and σ its source row drew, in the result-chip style (light and dark come with every shot). */
export function ansShots(): LookShot[] {
  const done = (n: number) => (p: Page) => p.waitForFunction((k) => document.querySelectorAll('[data-status="done"]').length >= k, n);
  return [
    {
      id: "home-history-ans",
      group: "Ans in the history (R836)",
      title: "Home: 5, then Ans² draws [5]² = 25 (the value Ans had, in a chip)",
      setup: async (p) => {
        await p.evaluate(() => window.n62.session.submit("5"));
        await done(1)(p);
        await p.evaluate(() => window.n62.session.submit("\\ans^{2}"));
        await done(2)(p);
        await p.waitForTimeout(250);
      },
    },
    {
      id: "home-history-ans-sigma",
      group: "Ans in the history (R836)",
      title: "Home: G × 5.972ᴇ24, then Ans × 2: the chip is the source row's value with its σ",
      setup: async (p) => {
        await p.evaluate(async () => {
          const url = "/src/find/finder.ts";
          const f = (await import(/* @vite-ignore */ url)) as { loadIndex(u: boolean): Promise<{ byId: Map<string, unknown> }>; putOnLine(e: unknown, it: unknown): void };
          f.putOnLine(window.n62.entry, (await f.loadIndex(true)).byId.get("const:G"));
        });
        await tap(p, ["mul", "d5", "dot", "d9", "d7", "d2", "emark", "d2", "d4", "enter"]);
        await done(1)(p);
        await p.evaluate(() => window.n62.session.submit("\\ans\\times2"));
        await done(2)(p);
        await p.waitForTimeout(250);
      },
    },
  ];
}

/** R729: the key legends in the five states and CAS (N62 at 412 wide; light and dark come with every shot), the keys with the bar, its
 *  ⇧/α sign shown as with a hardware keyboard in use; Shift armed and locked again with Plain keys and with High contrast. */
export function legendShots(): (LookShot & { viewport: { width: number; height: number } })[] {
  const states: [string, string, string[]][] = [
    ["rest", "at rest", []], ["shift", "Shift armed", ["shift"]], ["shift-lock", "Shift locked", ["shift", "shift"]],
    ["alpha", "Alpha armed", ["alpha"]], ["alpha-lock", "Alpha locked", ["alpha", "alpha"]], ["cas", "CAS, at rest", ["@cas"]],
  ];
  const looks: [string, string, Record<string, unknown>][] = [["n62", "N62", {}], ["plain", "Plain keys", { plain: true }], ["high", "High contrast", { contrast: true }]];
  return looks.flatMap(([id, look, patch]) =>
    states.filter(([k]) => id === "n62" || k.startsWith("shift")).map(([k, t, keys]) => ({
      id: `legends-${id}-${k}`,
      group: "The key legends (R729): armed a ring, locked a fill, the rest dimmed",
      title: `${look}, ${t}`,
      viewport: { width: 412, height: 915 },
      element: '[data-testid="keys"]',
      setup: async (p: Page) => {
        if (Object.keys(patch).length > 0) await setLook(p, patch);
        await tap(p, keys);
        await hwOn(p);
      },
    })),
  );
}

/** R143: the ▾ on every legend that opens a menu, the keypad alone at both phone sizes (360 and 412 wide), tap layer and Shift
 *  armed (≤≠, α∞, Memory, Mode and Settings are marked), in N62 (light and dark come with every shot), with Plain keys and with High contrast. */
export function menuMarkShots(): (LookShot & { viewport: { width: number; height: number } })[] {
  const looks: [string, string, Record<string, unknown>][] = [
    ["colour", "N62", {}],
    ["plain", "Plain keys", { plain: true }],
    ["high", "High contrast", { contrast: true }],
  ];
  return ([[360, 740], [412, 915]] as const).flatMap(([width, height]) =>
    looks.flatMap(([id, title, patch]) =>
      [false, true].map((on) => ({
        id: `menumark-${id}-${width}${on ? "-shift" : ""}`,
        group: "The menu mark ▾ (R143)",
        title: `${title}, ${width} × ${height}, ${on ? "Shift armed" : "tap layer"}`,
        viewport: { width, height },
        element: ".pad",
        setup: async (p: Page) => {
          if (on) await tap(p, ["shift"]);
          if (Object.keys(patch).length > 0) await setLook(p, patch);
        },
      })),
    ),
  );
}

/** R158 (F190): a 30-digit Home result at 360 px (light and dark come with every shot): e^(π√163) wraps at a group gap onto a
 *  second line, full size, right-aligned, with the mark beside its first group; after it √2 and a short sum. */
export function wrapShots(): (LookShot & { viewport: { width: number; height: number } })[] {
  return [
    {
      id: "home-number-wrap-360",
      group: "A long number wraps (R158)",
      title: "Home at 30 digits, 360 wide: a short sum, √2 and e^(π√163), wrapped at a group gap",
      viewport: { width: 360, height: 740 },
      setup: async (p: Page) => {
        await p.evaluate(() => window.n62.session.setDigits(30));
        for (const [i, l] of ["1/3+1/7", "\\sqrt{2}", "\\exponentialE^{\\pi\\sqrt{163}}"].entries()) {
          await p.evaluate((x) => window.n62.session.submit(x), l);
          await p.waitForFunction((k) => document.querySelectorAll('[data-status="done"]').length >= k, i + 1);
        }
        await p.waitForTimeout(250);
      },
    },
  ];
}

/** R149: N62, then Enter: the credits sheet over the keypad, mid-roll (the text has risen a little) and under reduced motion (a still list). */
export function creditsShots(someHistory: (page: Page) => Promise<void>): LookShot[] {
  const open = async (p: Page): Promise<void> => {
    await someHistory(p);
    await tap(p, ["alpha", "paren", "d6", "d2", "enter"]);
  };
  return [
    {
      id: "home-credits",
      group: "Home",
      title: "Home, N62 then Enter (R149): the credits sheet, mid-roll",
      setup: async (p) => {
        await open(p);
        await p.locator('[data-testid="credits"][data-rolling="true"]').waitFor();
        await p.waitForTimeout(6000);
      },
    },
    {
      id: "home-credits-still",
      group: "Home",
      title: "Home, the credits sheet under reduced motion (R149): a still list",
      setup: async (p) => {
        await p.emulateMedia({ reducedMotion: "reduce" });
        await open(p);
        await p.getByTestId("credits").waitFor();
      },
    },
  ];
}

/** R157: the status line in Home (the mark on the logo-teal tile) and in CAS (its ∫ glyph), and the empty history with the faint mark, in every
 *  family; light and dark come with every shot, so N62 Dark and Light, Black & White and Solarized are all there. */
export function logoShots(): LookShot[] {
  return FAMILIES.flatMap((family) => [
    ...(["home", "cas"] as const).map((view) => ({
      id: `logo-status-${family}-${view}`,
      group: "Home's tile and the empty history (R157)",
      title: `${name(family)}: the status line in ${view === "home" ? "Home (the mark on the tile)" : "CAS (its own glyph)"}`,
      element: '[data-testid="bar"]', // R722: the bar on the keys (no <header> since)
      setup: async (p: Page) => {
        await p.evaluate((v) => window.n62.session.setView(v), view);
        await setLook(p, { family, brightness: "system" });
      },
    })),
    ...(["home", "cas"] as const).map((view) => ({
      id: `logo-empty-${family}-${view}`,
      group: "Home's tile and the empty history (R157)",
      title: `${name(family)}: the empty history in ${view === "home" ? "Home" : "CAS"}, the faint mark above the hint`,
      setup: async (p: Page) => {
        await p.evaluate((v) => window.n62.session.setView(v), view);
        await setLook(p, { family, brightness: "system" });
      },
    })),
  ]);
}

/** R742: the zebra rows in each family (light and dark come with every shot): four rows, every second one --row-alt, the second
 *  (a zebra row) picked with ▲ ▲ ▲: --pick, its --focus edge inside it and the bar at its start. */
export function zebraShots(someHistory: (p: Page) => Promise<void>): LookShot[] {
  return FAMILIES.map((family) => ({
    id: `zebra-${family}`,
    group: "Zebra rows and the picked row (R742)",
    title: `${name(family)}: rows 1 and 3 on --row-alt, row 1 picked`,
    setup: async (p: Page) => {
      await someHistory(p);
      await setLook(p, { family, brightness: "system" });
      await tap(p, ["up", "up", "up"]);
    },
  }));
}
