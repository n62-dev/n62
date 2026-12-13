// SPDX-License-Identifier: GPL-3.0-or-later
// R1016: the keyboard help's drawing (docs/mockups/desktop-keys.html, section A): the whole keyboard over the app, each key
// with its cap, what it presses and, at the top right, what Shift + it presses. A lazy chunk with its CSS; plain DOM, as
// views/hintHost.ts. keyboard/keysHelp.ts opens and closes it.
import "./keysHelp.css";
import { enDesk } from "../i18n/enDesk.ts";
import { hintsText } from "../i18n/enHints.ts";
import { capOf } from "../keyboard/deskDraw.svelte.ts";
import { desktop } from "../keyboard/desktopKeys.ts";
import { keysModel, type HelpKey } from "../keyboard/keysHelpModel.ts";
import { hintOf } from "./hintRegistry.ts";
import { KEYS_HELP } from "../keyboard/keysHelp.ts";

function el(tag: string, cls: string, parent: Node, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

function drawKey(k: HelpKey, row: HTMLElement): void {
  const box = el("div", `kh-key kh-${k.kind}`, row);
  box.style.setProperty("--w", String(k.w));
  if (k.kind === "gap") return;
  box.dataset["code"] = k.code;
  // (a cap that says the same as the face is drawn once: 7, Enter, ⌫)
  if (k.cap !== "" && k.cap !== k.face) el("span", "kh-cap", box, k.cap);
  if (k.shift !== "") el("span", "kh-shift", box, k.shift);
  if (k.face !== "") el("span", "kh-face", box, k.face);
}

/** Draw the panel over the app; returns what removes it. */
export function drawKeysHelp(): () => void {
  const hint = hintOf(KEYS_HELP);
  const title = hint ? hintsText(hint.text) : "";
  const root = el("div", "kh", document.body);
  root.dataset["testid"] = "keys-help";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", title);
  const card = el("div", "kh-card", root);
  el("h2", "", card, title);
  el("p", "", card, enDesk["desk.map.lead"]);
  const board = el("div", "kh-board", card);
  for (const cells of keysModel(desktop, capOf)) {
    const row = el("div", "kh-row", board);
    for (const k of cells) drawKey(k, row);
  }
  const at = (id: string): string => capOf(desktop.places.keys.get(id)?.code ?? "");
  const move = enDesk["desk.map.move"].replace("{h}", at("left")).replace("{j}", at("down")).replace("{k}", at("up")).replace("{l}", at("right"));
  el("p", "", card, `${move} ${enDesk["desk.map.modes"]}`);
  el("p", "kh-close", card, `${enDesk["desk.map.dashed"]} ${hint?.sub ? hintsText(hint.sub) : ""}`);
  return () => root.remove();
}
