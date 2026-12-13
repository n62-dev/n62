// SPDX-License-Identifier: GPL-3.0-or-later
// The UI gallery (docs/05 section 4, U0): one screenshot per screen state, in light and dark, at phone size, then
// test/gallery/index.html with every state side by side. Needs the real engine (GIAC_OUT when not built here).
// Run: npm run gallery   (PW_PORT=<port> to avoid a server of another checkout)
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { test } from "@playwright/test";
import { entryValue, open } from "../test/helpers.ts";
import { appShots, appTailShots } from "./apps.ts";
import { deskShots } from "./desk.ts";
import { homeLayerShots, homePaletteShots, homeStateShots, homeTailShots } from "./home.ts";
import { ansShots, eiShots, entryShots, productShots, groupShots, ringShots, runShots, lookShots, markShots, menuMarkShots, legendShots, wrapShots, creditsShots, logoShots, zebraShots } from "./looks.ts";
import { presetShots, settingsShots, tipsShots } from "./sheets.ts";
import { ready, settle, someHistory, type Shot } from "./shot.ts";
import { padShots, unitFindShots, unitResultShots, userKeyShots } from "./units.ts";

const OUT = new URL("../test/gallery/", import.meta.url).pathname, THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

// The order below is the order of index.html: the modules beside this file hold the lists.
const shots: Shot[] = [
  ...homeLayerShots(),
  ...homeStateShots(),
  ...settingsShots(),
  ...presetShots(),
  ...markShots(), // R124
  ...groupShots(), // R125
  ...eiShots(), ...ansShots(), // R152, R836
  ...tipsShots(), // R15c4
  ...padShots(),
  ...unitFindShots(),
  ...userKeyShots(),
  ...unitResultShots(),
  ...lookShots(someHistory), ...zebraShots(someHistory), ...menuMarkShots(), ...legendShots(), ...wrapShots(), ...creditsShots(someHistory), // R158, R149
  ...entryShots(), ...productShots(), ...ringShots(), ...runShots(), ...logoShots(), // R157, R355 (productShots)
  ...homePaletteShots(),
  ...appShots(),
  ...appTailShots(),
  ...homeTailShots(),
  ...deskShots(), // R1015
];

const done: { shot: Shot; files: Partial<Record<Theme, string>> }[] = [];

test.beforeAll(() => {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
});

for (const shot of shots)
  test(shot.id, async ({ browser }) => {
    const files: Partial<Record<Theme, string>> = {};
    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport: shot.viewport ?? { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme });
      const page = await context.newPage();
      try {
        await open(page, "");
        await ready(page);
        await shot.setup(page);
        await settle(page);
        const file = `${shot.id}.${theme}.png`;
        if (shot.element) await page.locator(shot.element).screenshot({ path: OUT + file, animations: "disabled" });
        else await page.screenshot({ path: OUT + file, ...(shot.clip && { clip: { x: 0, y: 0, width: shot.viewport?.width ?? 412, height: shot.clip } }) });
        files[theme] = file;
      } finally {
        await context.close();
      }
    }
    done.push({ shot, files });
  });

test.afterAll(() => {
  const groups = [...new Set(shots.map((s) => s.group))];
  const body = groups
    .map((g) => {
      const cells = done
        .filter((d) => d.shot.group === g)
        .map(
          (d) => `<figure><figcaption>${d.shot.title}</figcaption><div class="pair">${THEMES.map((t) =>
            d.files[t] ? `<a href="${d.files[t]}"><img loading="lazy" src="${d.files[t]}" alt="${d.shot.title} (${t})"></a>` : "",
          ).join("")}</div></figure>`,
        )
        .join("\n");
      return `<section><h2>${g}</h2><div class="row">${cells}</div></section>`;
    })
    .join("\n");
  writeFileSync(
    OUT + "index.html",
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>N62 UI gallery</title>
<style>
body{font:15px/1.4 system-ui,sans-serif;margin:16px;background:#f4f5f7;color:#1a1d22}
h1{font-size:20px}h2{font-size:17px;margin:28px 0 8px}
.row{display:flex;flex-wrap:wrap;gap:20px}
figure{margin:0}figcaption{font-weight:600;margin-bottom:4px}
.pair{display:flex;gap:8px}
img{width:240px;height:auto;border:1px solid #b9c0cc;border-radius:6px;display:block}
@media (prefers-color-scheme:dark){body{background:#14161a;color:#e8ebef}img{border-color:#3a4250}}
</style></head><body>
<h1>N62 UI gallery</h1>
<p>Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} by <code>npm run gallery</code>. Each state: light (left), dark (right). Click an image for full size.</p>
${body}
</body></html>
`,
  );
});

// (entryValue is kept for ad-hoc debugging of a setup step)
void entryValue;
