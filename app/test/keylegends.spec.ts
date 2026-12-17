// SPDX-License-Identifier: GPL-3.0-or-later
// R729 (owner, 2026-11-17; docs/mockups/key-legends.html): the key legends. At rest the face is the tap, the top left the Shift
// layer, the bottom left the letter, and nothing on a key moves, except under an armed or locked Shift or Alpha, where the lit
// layer takes the face's place and the face shrinks into that legend's corner (owner, 2026-12-15, R1045; a flick moves nothing).
// What the next press does is lit, the rest dims. Armed, the Shift or Alpha key has an outline in its colour and the bar's ⇧/α
// button an inset ring; locked, the key and the button are filled; no legend is ringed or filled. Plain keys and High contrast
// alike, in the text's colour. An empty corner is an empty layer. At 412 (the Pixel 7) and 360 px wide.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { entryValue, flick, hwOn, open, tap, tapHw, touch } from "./helpers.ts";

/** A CSS colour token as the browser resolves it (rgb(…)). */
const token = (page: Page, name: string): Promise<string> =>
  page.evaluate((n) => {
    const el = document.createElement("span");
    el.style.color = `var(--${n})`;
    document.querySelector(".pad")?.appendChild(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return c;
  }, name);
const style = (l: Locator): Promise<{ color: string; bg: string; shadow: string; text: string }> =>
  l.evaluate((e) => {
    const cs = getComputedStyle(e);
    return { color: cs.color, bg: cs.backgroundColor, shadow: cs.boxShadow, text: e.textContent ?? "" };
  });
const NONE = "rgba(0, 0, 0, 0)";
const part = (page: Page, key: string, sel: string): Locator => page.locator(`.pad [data-key="${key}"] ${sel}`);

/** A ring: an inset box-shadow and no fill. */
async function ringed(l: Locator): Promise<void> {
  const s = await style(l);
  expect(s.shadow, `${s.text}: a ring`).toContain("inset");
  expect(s.bg, `${s.text}: no fill`).toBe(NONE);
}
/** A fill in the given background, no ring. */
async function filled(l: Locator, bg: string, fg: string): Promise<void> {
  const s = await style(l);
  expect(s.shadow, `${s.text}: no ring`).not.toContain("inset");
  expect(s.bg, `${s.text}: the fill`).toBe(bg);
  expect(s.color, `${s.text}: the text on the fill`).toBe(fg);
}
/** R1045: an armed Shift or Alpha key: a 2 px outline outside its edge in its colour, no fill, nothing on its face. */
async function outlined(page: Page, key: string, c: string): Promise<void> {
  const k = await style(page.locator(`.pad [data-key="${key}"]`));
  expect(k.shadow, `${key}: the outline`).toMatch(new RegExp(`^${c.replace(/[()]/g, "\\$&")} 0px 0px 0px 2px(,|$)`));
  expect(k.bg, `${key}: not filled`).not.toBe(c);
  await plain(part(page, key, ".main"));
}
/** R1045: a locked Shift or Alpha key: the key itself is filled, its face in the fill's text colour. */
async function keyFilled(page: Page, key: string, bg: string, fg: string): Promise<void> {
  const k = await style(page.locator(`.pad [data-key="${key}"]`));
  expect(k.bg, `${key}: the fill`).toBe(bg);
  await plain(part(page, key, ".main"));
  expect((await style(part(page, key, ".main"))).color, `${key}: the text on the fill`).toBe(fg);
}
/** Where a face or legend sits: its box against its key's, and its drawn font size. */
const where = (page: Page, key: string, sel: string): Promise<{ dx: number; dy: number; left: number; top: number; bottom: number; px: number }> =>
  part(page, key, sel).evaluate((e) => {
    const [r, k] = [e.getBoundingClientRect(), (e.parentElement as HTMLElement).getBoundingClientRect()];
    return {
      dx: Math.abs(r.left + r.width / 2 - (k.left + k.width / 2)), dy: Math.abs(r.top + r.height / 2 - (k.top + k.height / 2)),
      left: r.left - k.left, top: r.top - k.top, bottom: k.bottom - r.bottom, px: parseFloat(getComputedStyle(e).fontSize),
    };
  });
/** R1006: an armed layer's lit legend: its colour alone, no ring and no fill. */
async function lit(l: Locator, fg: string): Promise<void> {
  const s = await style(l);
  expect(s.shadow, `${s.text}: no ring`).not.toContain("inset");
  expect(s.bg, `${s.text}: no fill`).toBe(NONE);
  expect(s.color, `${s.text}: the layer's colour`).toBe(fg);
}
/** A look of the Appearance switches (theme/apply.ts), the family and brightness as at the start. */
const look = (page: Page, theme: Record<string, string>): Promise<void> =>
  page.evaluate(async (t) => {
    const url = "/src/theme/apply.ts";
    const m = (await import(/* @vite-ignore */ url)) as typeof import("../src/theme/apply.ts");
    await m.applyTheme({ family: "n62", brightness: "dark", contrast: "normal", keys: "colour", ...t } as never, document.documentElement);
  }, theme);
async function plain(l: Locator): Promise<void> {
  const s = await style(l);
  expect(s.shadow, `${s.text}: no ring`).not.toContain("inset");
  expect(s.bg, `${s.text}: no fill`).toBe(NONE);
}

/** Every face and legend box of the keys that do not swap now (R1045: a swapped key's face and lit legend trade places), and every
 *  key's and bar button's own box, rounded to the half pixel. `widths: false` leaves the letter widths out (CAS changes their case). */
const boxes = (page: Page, widths = true, skip: string[] = []) =>
  page.evaluate(({ w, skip }) => {
    const out: Record<string, number[]> = {};
    for (const key of document.querySelectorAll<HTMLElement>(".pad .key"))
      for (const sel of [".main", ".shiftlegend", ".alphalegend"].filter(() => !skip.includes(key.dataset["key"] ?? ""))) {
        const el = key.querySelector<HTMLElement>(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const letter = sel === ".alphalegend" || key.dataset["key"] === "alpha";
        out[`${key.dataset["key"]}${sel}`] = [r.left, r.top, r.height, ...(w || !letter ? [r.width] : [])].map((v) => Math.round(v * 2) / 2);
      }
    // (the ⇧/α button is there only while one is on: its fixed slot stands for it)
    for (const b of document.querySelectorAll<HTMLElement>('[data-testid="bar"] button:not(.mod), [data-testid="mod-slot"]')) {
      const r = b.getBoundingClientRect();
      out[`bar:${b.dataset["testid"] ?? b.getAttribute("aria-label")}`] = [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2);
    }
    for (const key of document.querySelectorAll<HTMLElement>(".pad .key")) {
      const r = key.getBoundingClientRect();
      out[`${key.dataset["key"]}`] = [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2);
    }
    return out;
  }, { w: widths, skip });
/** The keys whose face a layer's legend takes the place of: live, no modifier, no zone, with a legend in that corner. */
const swapping = (page: Page, sel: string): Promise<string[]> =>
  page.evaluate(
    (s) =>
      [...document.querySelectorAll<HTMLElement>('.pad .key:not([data-mod], [data-dead="true"], [data-zone])')]
        .filter((k) => (k.querySelector(s)?.textContent ?? "") !== "")
        .map((k) => k.dataset["key"] ?? ""),
    sel,
  );

for (const width of [412, 360])
  test.describe(`${width} px wide`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 839 });
      await open(page);
    });

    test("lit and dimmed: Shift lights the Shift legends, Alpha the letters; the faces stay the tap", async ({ page }) => {
      const [dead, text, ks, ka] = [await token(page, "key-text-dead"), await token(page, "key-text"), await token(page, "key-shift"), await token(page, "key-alpha")];
      await tap(page, ["shift"]);
      await expect(part(page, "sin", ".main")).toHaveText("sin");
      expect((await style(part(page, "sin", ".main"))).color).toBe(dead);
      await expect(part(page, "sin", ".shiftlegend")).toHaveText("sin⁻¹");
      await lit(part(page, "sin", ".shiftlegend"), ks);
      expect((await style(part(page, "sin", ".alphalegend"))).color).toBe(dead);
      await tap(page, ["shift", "shift"]); // (the lock, then its end)
      await tap(page, ["alpha"]);
      await expect(part(page, "sin", ".main")).toHaveText("sin");
      expect((await style(part(page, "sin", ".main"))).color).toBe(dead);
      await expect(part(page, "sin", ".alphalegend")).toHaveText("G");
      await lit(part(page, "sin", ".alphalegend"), ka);
      expect((await style(part(page, "sin", ".shiftlegend"))).color).toBe(dead);
      expect((await style(part(page, "esc", ".main"))).color).toBe(text); // no letter: Alpha there is its tap
      await page.evaluate(() => window.n62.session.releaseModifiers());
      await tap(page, ["shift", "alpha"]);
      await expect(part(page, "sin", ".alphalegend")).toHaveText("g");
      await lit(part(page, "sin", ".alphalegend"), ka);
    });

    test("armed and locked: an outline round the Shift or Alpha key and a ring on the bar's sign; locked the key and the sign are filled, no legend is", async ({ page }) => {
      const [ks, oks, ka, oka, s, os, a, oa] = await Promise.all(["key-shift", "on-key-shift", "key-alpha", "on-key-alpha", "shift", "on-shift", "alpha", "on-alpha"].map((n) => token(page, n)));
      await hwOn(page);
      await tapHw(page, ["shift"]);
      await lit(part(page, "sin", ".shiftlegend"), ks!);
      await outlined(page, "shift", ks!);
      await ringed(page.getByTestId("mod-shift"));
      await tapHw(page, ["shift"]);
      await lit(part(page, "sin", ".shiftlegend"), ks!);
      await keyFilled(page, "shift", ks!, oks!);
      expect((await style(part(page, "shift", ".shiftlegend"))).color, "⇧ on the fill").toBe(oks);
      await filled(page.getByTestId("mod-shift"), s!, os!);
      await tapHw(page, ["shift"]);
      await plain(part(page, "sin", ".shiftlegend"));
      await plain(part(page, "shift", ".main"));
      await tapHw(page, ["alpha"]);
      await lit(part(page, "sin", ".alphalegend"), ka!);
      await outlined(page, "alpha", ka!);
      await ringed(page.getByTestId("mod-alpha"));
      await plain(part(page, "sin", ".shiftlegend"));
      await tapHw(page, ["alpha"]);
      await lit(part(page, "sin", ".alphalegend"), ka!);
      await keyFilled(page, "alpha", ka!, oka!);
      for (const sel of [".shiftlegend", ".alphalegend"]) expect((await style(part(page, "alpha", sel))).color, `alpha ${sel} on the fill`).toBe(oka);
      await filled(page.getByTestId("mod-alpha"), a!, oa!);
      await tapHw(page, ["alpha"]);
      await tapHw(page, ["shift", "alpha", "alpha"]); // the lower-case lock
      await expect(part(page, "sin", ".alphalegend")).toHaveText("g");
      await lit(part(page, "sin", ".alphalegend"), ka!);
      await keyFilled(page, "alpha", ka!, oka!);
      await keyFilled(page, "shift", ks!, oks!);
      await filled(page.getByTestId("mod-alpha"), a!, oa!);
    });

    for (const brightness of ["dark", "light"])
      test.describe(`R1045, the swap, N62 ${brightness}`, () => {
        test.beforeEach(async ({ page }) => {
          await look(page, { brightness });
        });

        test("Shift armed and locked: sin⁻¹ takes the face's place, sin goes to the top left at legend size", async ({ page }) => {
          const face = await where(page, "sin", ".main");
          const rest = await where(page, "sin", ".shiftlegend");
          for (const state of ["armed", "locked"]) {
            await tap(page, ["shift"]);
            await expect.poll(async () => (await where(page, "sin", ".shiftlegend")).dx, state).toBeLessThanOrEqual(2);
            const l = await where(page, "sin", ".shiftlegend");
            expect(l.dy, state).toBeLessThanOrEqual(2);
            expect(l.px, state).toBeGreaterThanOrEqual(0.8 * face.px);
            const m = await where(page, "sin", ".main");
            expect(m.top, `${state}: the face in the top line`).toBeLessThanOrEqual(0.5);
            expect(m.left, `${state}: the face at the left`).toBeLessThanOrEqual(8);
            expect(m.px, `${state}: the face at legend size`).toBeLessThanOrEqual(rest.px + 0.1);
          }
        });

        test("Alpha armed and locked: G takes the face's place, sin goes to the bottom left; Shift + Alpha shows g", async ({ page }) => {
          const face = await where(page, "sin", ".main");
          const rest = await where(page, "sin", ".alphalegend");
          for (const state of ["armed", "locked"]) {
            await tap(page, ["alpha"]);
            await expect(part(page, "sin", ".alphalegend")).toHaveText("G");
            await expect.poll(async () => (await where(page, "sin", ".alphalegend")).dx, state).toBeLessThanOrEqual(2);
            const l = await where(page, "sin", ".alphalegend");
            expect(l.dy, state).toBeLessThanOrEqual(2);
            expect(l.px, state).toBeGreaterThanOrEqual(face.px);
            const m = await where(page, "sin", ".main");
            expect(m.bottom, `${state}: the face in the letter line`).toBeLessThanOrEqual(3);
            expect(m.left, `${state}: the face at the left`).toBeLessThanOrEqual(8);
            expect(m.px, `${state}: the face at legend size`).toBeLessThanOrEqual(rest.px + 0.1);
          }
          await tap(page, ["alpha"]);
          await tap(page, ["shift", "alpha"]);
          await expect(part(page, "sin", ".alphalegend")).toHaveText("g");
          expect((await where(page, "sin", ".alphalegend")).dx).toBeLessThanOrEqual(2);
          // the Shift legend stays in its corner, dim: Alpha is the layer that shows
          expect((await where(page, "sin", ".shiftlegend")).top).toBeLessThanOrEqual(0.5);
        });

        test("no lit legend has a background, locked included; the modifier key has the fill", async ({ page }) => {
          const [ks, ka] = [await token(page, "key-shift"), await token(page, "key-alpha")];
          const painted = (sel: string): Promise<string[]> =>
            page.evaluate(
              (s) =>
                [...document.querySelectorAll<HTMLElement>(`.pad .key:not([data-mod]) ${s}`)]
                  .filter((e) => e.textContent !== "" && getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)")
                  .map((e) => (e.parentElement as HTMLElement).dataset["key"] ?? ""),
              sel,
            );
          await tap(page, ["shift", "shift"]);
          expect(await painted(".shiftlegend")).toEqual([]);
          expect((await style(page.locator('.pad [data-key="shift"]'))).bg).toBe(ks);
          await tap(page, ["shift"]);
          await tap(page, ["alpha", "alpha"]);
          expect(await painted(".alphalegend")).toEqual([]);
          expect((await style(page.locator('.pad [data-key="alpha"]'))).bg).toBe(ka);
        });

        test("armed: the modifier key's box-shadow starts with a 2 px outline in its colour, its face has none", async ({ page }) => {
          const [ks, ka] = [await token(page, "key-shift"), await token(page, "key-alpha")];
          await tap(page, ["shift"]);
          await outlined(page, "shift", ks);
          await tap(page, ["shift", "shift"]);
          await tap(page, ["alpha"]);
          await outlined(page, "alpha", ka);
        });

        test("Enter under Shift: ≈ swaps like any key and is never filled", async ({ page }) => {
          const oe = await token(page, "on-enter");
          const l = part(page, "enter", ".shiftlegend");
          for (const state of ["armed", "locked"]) {
            await tap(page, ["shift"]);
            await lit(l, oe);
            const w = await where(page, "enter", ".shiftlegend");
            expect(w.dx, state).toBeLessThanOrEqual(2);
            expect(w.dy, state).toBeLessThanOrEqual(2);
          }
        });

        test("guards: a flick swaps nothing, a dead key does not swap, and the third tap puts every key back", async ({ page }) => {
          const rest = await boxes(page);
          await flick(page, "sin", "up");
          expect(await entryValue(page)).toMatch(/sin|arcsin/);
          expect(await boxes(page), "after the flick up").toEqual(rest);
          await tap(page, ["esc"]);
          await flick(page, "sin", "down");
          expect(await entryValue(page)).toContain("G");
          expect(await boxes(page), "after the flick down").toEqual(rest);
          await tap(page, ["esc"]);
          const dead = async (): Promise<unknown> => [await where(page, "frac", ".main"), await where(page, "frac", ".shiftlegend")];
          const before = await dead();
          await tap(page, ["shift"]);
          await expect(page.locator('.pad [data-key="frac"]')).toHaveAttribute("data-dead", "true");
          expect(await dead(), "a b/c under Shift").toEqual(before);
          await tap(page, ["shift", "shift"]);
          await expect.poll(() => boxes(page), "Shift, third tap").toEqual(rest);
          await tap(page, ["alpha", "alpha", "alpha"]);
          await expect.poll(() => boxes(page), "Alpha, third tap").toEqual(rest);
        });
      });

    for (const [name, theme] of [["Plain keys", { keys: "plain" }], ["High contrast", { contrast: "high" }], ["Plain keys and High contrast", { keys: "plain", contrast: "high" }]] as const)
      test(`R1006, R1045, ${name}: armed lights the legends in their colour, the key outlined and the bar's sign ringed; locked the key filled`, async ({ page }) => {
        await look(page, theme);
        const plainKeys = "keys" in theme;
        await expect(page.locator(`:root${plainKeys ? '[data-keys="plain"]' : ":not([data-keys])"}${"contrast" in theme ? '[data-contrast="high"]' : ":not([data-contrast])"}`)).toHaveCount(1);
        const [text, num, ks, oks, ka, oka] = await Promise.all(["key-text", "key-num", "key-shift", "on-key-shift", "key-alpha", "on-key-alpha"].map((n) => token(page, n)));
        // (Plain keys: the legends and the fill in the text's colour, on --key-num)
        const [sc, so, ac, ao] = plainKeys ? [text!, num!, text!, num!] : [ks!, oks!, ka!, oka!];
        await hwOn(page);
        await tapHw(page, ["shift"]);
        await lit(part(page, "sin", ".shiftlegend"), sc);
        await outlined(page, "shift", sc);
        await ringed(page.getByTestId("mod-shift"));
        await tapHw(page, ["shift"]);
        await lit(part(page, "sin", ".shiftlegend"), sc);
        await keyFilled(page, "shift", sc, so);
        await tapHw(page, ["shift", "alpha"]);
        await lit(part(page, "sin", ".alphalegend"), ac);
        await outlined(page, "alpha", ac);
        await ringed(page.getByTestId("mod-alpha"));
        await tapHw(page, ["alpha"]);
        await lit(part(page, "sin", ".alphalegend"), ac);
        await keyFilled(page, "alpha", ac, ao);
      });

    test("an empty corner is an empty layer: under Shift a b/c is dead (7 is the list sheet since R330), nothing on it is ringed", async ({ page }) => {
      await tap(page, ["shift"]);
      for (const k of ["frac"]) {
        await expect(part(page, k, ".shiftlegend")).toHaveText("");
        await expect(page.locator(`.pad [data-key="${k}"]`)).toHaveAttribute("data-dead", "true");
        for (const sel of [".main", ".shiftlegend", ".alphalegend"]) await plain(part(page, k, sel));
      }
      // the rule both ways: every key but Shift, Alpha and the free keys has a Shift legend exactly when Shift does something on it
      const odd = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".pad .key:not([data-user]):not([data-zone])")]
          .filter((k) => !["shift", "alpha"].includes(k.dataset["key"] ?? ""))
          .filter((k) => (k.querySelector(".shiftlegend")?.textContent ?? "") === "" !== (k.dataset["dead"] === "true"))
          .map((k) => k.dataset["key"]),
      );
      expect(odd).toEqual([]);
    });

    test("nothing moves but a swap: every key and bar button keeps its box in every state and in CAS, and every face and legend of a key that does not swap", async ({ page }) => {
      await hwOn(page);
      const [rest, restLeft] = [await boxes(page), await boxes(page, false)];
      for (const keys of [["shift"], ["shift", "shift"], ["alpha"], ["alpha", "alpha"], ["shift", "alpha"], ["shift", "alpha", "alpha"]]) {
        await page.evaluate(() => window.n62.session.releaseModifiers());
        await hwOn(page);
        await tapHw(page, keys);
        const skip = await swapping(page, keys.includes("alpha") ? ".alphalegend" : ".shiftlegend");
        expect(skip.length, keys.join(" ")).toBeGreaterThan(20);
        const drop = (b: Record<string, number[]>): Record<string, number[]> => Object.fromEntries(Object.entries(b).filter(([k]) => !skip.some((id) => k.startsWith(`${id}.`))));
        // (Shift + Alpha draws the letters in the case it types, lower case: their widths change, never their place)
        if (keys.length > 1 && keys[0] === "shift" && keys[1] === "alpha") expect(await boxes(page, false, skip), keys.join(" ")).toEqual(drop(restLeft));
        else expect(await boxes(page, true, skip), keys.join(" ")).toEqual(drop(rest));
      }
      await page.evaluate(() => window.n62.session.releaseModifiers());
      await hwOn(page);
      const home = await boxes(page, false);
      await tapHw(page, ["@cas"]);
      expect(await boxes(page, false), "CAS").toEqual(home);
    });

    test("the pop shows the layer's text in its colour; a lock flick's bubble shows ⇧ filled, its unlock plain", async ({ page }) => {
      await tap(page, ["shift"]);
      const f = await touch(page, "sin");
      const pop = page.getByTestId("key-pop");
      await expect(pop).toHaveText("sin⁻¹");
      expect((await style(pop)).color).toBe(await token(page, "shift"));
      await f.end();
      const g = await touch(page, "shift");
      await g.move(0, -35);
      const bubble = page.getByTestId("flick-bubble");
      await expect(bubble).toHaveText("⇧");
      expect((await style(bubble)).bg).toBe(await token(page, "shift"));
      await g.end();
      const h = await touch(page, "shift");
      await h.move(0, -35);
      await expect(bubble).toHaveText("⇧");
      expect((await style(bubble)).bg).toBe((await style(page.locator(".pad"))).bg);
      await h.end();
      await flick(page, "alpha", "down");
      const k = await touch(page, "alpha");
      await k.move(0, 35);
      await expect(bubble).toHaveText("A"); // the capitals lock's own sign, plain: this flick ends it
      await k.end();
    });

    test("K4: the Alpha key shows a and A, the Shift key ⇧, at rest, inside the key", async ({ page }) => {
      await expect(part(page, "alpha", ".shiftlegend")).toHaveText("a");
      await expect(part(page, "alpha", ".alphalegend")).toHaveText("A");
      await expect(part(page, "shift", ".shiftlegend")).toHaveText("⇧");
      for (const [k, sel] of [["alpha", ".shiftlegend"], ["alpha", ".alphalegend"], ["shift", ".shiftlegend"]] as const) {
        const [key, el] = [await page.locator(`.pad [data-key="${k}"]`).boundingBox(), await part(page, k, sel).boundingBox()];
        expect(el!.x).toBeGreaterThanOrEqual(key!.x);
        expect(el!.x + el!.width).toBeLessThanOrEqual(key!.x + key!.width + 0.5);
        expect(el!.y + el!.height).toBeLessThanOrEqual(key!.y + key!.height + 0.5);
      }
      await tap(page, ["@cas"]); // in CAS the case follows the view: up types capitals there
      await expect(part(page, "alpha", ".shiftlegend")).toHaveText("A");
      await expect(part(page, "alpha", ".alphalegend")).toHaveText("a");
    });
  });
