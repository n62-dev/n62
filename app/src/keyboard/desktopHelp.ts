// SPDX-License-Identifier: GPL-3.0-or-later
// R131: Settings › Help and about › Desktop keys, a text built from spec/keyboard.yaml `desktop:` (desktopKeys.ts), so the
// list is the map hwkeys.ts acts on (passed in: views/aboutItems.ts takes it from hwkeys.ts's chunk, which has it). One line per key and layer: its desktop keys, then what it presses (the key's
// legend in that layer), then its place (R1013) where the desktop keys do not already name it. A character that types its
// own legend (7, A) and has no other place is not listed: the intro says so.
import { legend } from "../i18n/index.ts";
import { aboutText as t, type AboutKey } from "../i18n/enAbout.ts";
import type { DeskEntry, DesktopMap, DeskTarget } from "./desktopKeys.ts";
import { keyboard } from "./keyboard.ts";

/** A face that is a sign, not a word: the list names it by its word (R863: the ⚙ of row 0, col 4 is Settings). */
const WORD: Readonly<Record<string, string>> = { "$key.gear": "$key.settings" };

/** What a desktop key presses, in the keypad's words. */
function pressed(target: DeskTarget): string {
  if ("action" in target) return t(`keys.action.${target.action}` as AboutKey);
  const key = keyboard.byId.get(target.key);
  if (!key) return target.key;
  if (key.user) return `${t("keys.user")} ${key.id.toUpperCase()}${target.layer === "shift" ? `, ${t("keys.shift")}` : ""}`;
  const label = key.label[target.layer] ?? key.label.primary ?? key.id;
  return legend(WORD[label] ?? label).replaceAll("`", ""); // (R864: without the backticks that mark a template's letter, keyNames.ts plain)
}

/** A code as the cap of a US board shows it. */
const CAPS: Readonly<Record<string, string>> = { Backquote: "`", Period: ".", Comma: ",", Escape: "Esc" };
const cap = (code: string): string => CAPS[code] ?? code.replace(/^Key(?=[A-Z]$)/, "");

/** The third column (R1013): the keys at the target's place, Shift with them for the Shift layer; a key the line's
 *  desktop keys already name is left out. */
function placed(desktop: DesktopMap, target: DeskTarget, names: readonly string[]): string {
  let caps: string[];
  if ("action" in target) {
    const c = desktop.places.actions.get(target.action);
    caps = c === undefined ? [] : [cap(c)];
  } else {
    const p = desktop.places.keys.get(target.key);
    if (!p || target.layer === "alpha") return "";
    caps = [p.code, p.also].filter((c) => c !== undefined).map(cap);
    if (p.digit !== undefined) caps.push(String(p.digit));
  }
  const shift = "key" in target && target.layer === "shift" ? `${t("keys.shift")}+` : "";
  const named = new Set(names.map(cap));
  return caps.map((c) => `${shift}${c}`).filter((c) => !named.has(c)).join(` ${t("keys.or")} `);
}

/** The help text: the intro, then a line per key and layer that has a desktop key of its own or a place its name does not
 *  give, and one per action that has a place alone. */
export function desktopHelpText(desktop: DesktopMap): string {
  const held = new Set(desktop.entries.flatMap((e) => ("action" in e.target ? [e.target.action] : [])));
  const placeOnly: DeskEntry[] = [...desktop.places.actions.keys()].filter((a) => !held.has(a)).map((action) => ({ target: { action }, names: [] }));
  const lines = [...desktop.entries, ...placeOnly].flatMap((e) => {
    const what = pressed(e.target);
    const place = placed(desktop, e.target, e.names);
    const obvious = e.names.every((n) => n === what || n.toUpperCase() === what) && (place === "" || place.toLowerCase() === what.toLowerCase());
    if (obvious) return [];
    const line = [e.names.join(` ${t("keys.or")} `) || "–", what, place].filter((c) => c !== "");
    return [line.join("   ")];
  });
  return [t("keys.intro"), "", ...lines].join("\n");
}
