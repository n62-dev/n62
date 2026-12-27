// SPDX-License-Identifier: GPL-3.0-or-later
// Puts a look on the page (R50e): applyTheme, then the localStorage mirror the inline script of index.html reads
// before the first paint, `<meta name="theme-color">` (the screen colour) and Android's bars (theme/bars.ts). A lazy chunk: the start only needs
// theme/look.ts. While the brightness is System, a change of the phone's scheme is followed; a change of its text size always (A318).
import { watchTextZoom } from "../keyboard/zoomWatch.ts";
import { applyTheme, type Theme } from "./apply.ts";
import { isLightBg, setBars } from "./bars.ts";
import type { Look } from "./look.ts";

/** The localStorage key of the mirror the inline script reads: `{ family, brightness, contrast, plain, shadow, hand, bg }` (bg: the
 *  screen colour, for `<meta name="theme-color">`). IndexedDB stays the source. */
export const LOOK_KEY = "n62.look";

/** What applyTheme gets: System follows the phone (`systemLight`). */
export function themeOf(look: Look, systemLight: boolean): Theme {
  const light = look.brightness === "system" ? systemLight : look.brightness === "light";
  return { family: look.family, brightness: light ? "light" : "dark", contrast: look.contrast ? "high" : "normal", keys: look.plain ? "plain" : "colour" };
}

const scheme = (): MediaQueryList | null => (typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: light)") : null);
let current: Look | null = null;
let watching = false;

/** Every read and write of localStorage can throw (a blocked store, a private window): then the first frame is the default. */
function mirror(look: Look, bg: string): void {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify({ ...look, bg }));
  } catch {
    /* not mirrored: IndexedDB still holds the setting */
  }
}

/** The mirror's `bg` as it is: the values go in at once (a reload right after a change must find them), the screen
 *  colour follows once the theme's CSS is in. */
function mirroredBg(): string {
  try {
    return String((JSON.parse(localStorage.getItem(LOOK_KEY) ?? "{}") as { bg?: unknown }).bg ?? "");
  } catch {
    return "";
  }
}

/** Key shadows (R156) and Hand (R781): `data-shadow="on"` and `data-hand="left"` on the root, as index.html sets them. Needs no file, so it is set at once (the
 *  calls run in order, so the last one's value stays); the line's rule and its --key-edge are in the start CSS. */
function shadow(look: Look, root: HTMLElement): void {
  if (look.shadow) root.setAttribute("data-shadow", "on");
  else root.removeAttribute("data-shadow");
  // Hand (R781): `data-hand="left"` mirrors the keypad and the bar (Keypad.svelte, StatusLine.svelte, Fold.svelte); Right sets nothing
  if (look.hand === "left") root.setAttribute("data-hand", "left");
  else root.removeAttribute("data-hand");
}

async function put(look: Look): Promise<void> {
  const root = document.documentElement;
  root.removeAttribute("data-rainbow"); // R881: a theme pick (or the phone's scheme, under System) ends the rainbow egg
  mirror(look, mirroredBg());
  shadow(look, root);
  await applyTheme(themeOf(look, scheme()?.matches === true), root);
  if (current !== look) return; // a newer look began meanwhile: applyTheme set nothing, and the newest one writes the mirror
  const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
  if (bg) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
    void setBars({ color: bg, light: isLightBg(bg) }); // A266: Android's bars (nothing outside the native shell)
  }
  mirror(look, bg);
}

/** Show `look`. A later call wins over an earlier one still loading (applyTheme). */
export async function applyLook(look: Look): Promise<void> {
  current = look;
  if (!watching) {
    watching = true;
    watchTextZoom(); // A318: the phone's text size, changed with the app in front
    scheme()?.addEventListener?.("change", () => {
      if (current?.brightness === "system") void put(current).catch(() => {});
    });
  }
  await put(look);
}
