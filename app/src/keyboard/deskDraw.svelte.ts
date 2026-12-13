// SPDX-License-Identifier: GPL-3.0-or-later
// R1015: keys mode drawn (desktop keys, decisions.md "Owner answers 2026-12-12"). While a keyboard is in use (R783's flag,
// input/hwSeen.svelte.ts) each keypad key with a place on the keyboard (R1013's table) shows that key in its top right
// corner, the round pad's cells show a KEYS or TYPE panel (input/deskMode.svelte.ts), and keys mode draws a block caret.
// The flag starts on where keys mode starts (no coarse pointer). The caps are QWERTY's till the browser's layout map
// (Chromium) or a key pressed says what the board types there. Drawn onto the keypad's own elements from this lazy chunk
// (loaded with the field, entry/fieldUp.ts), so the start chunk carries nothing of it.
import { enDesk } from "../i18n/enDesk.ts";
import { desk, type DeskMode } from "../input/deskMode.svelte.ts";
import { hw } from "../input/hwSeen.svelte.ts";
import CSS from "./deskDraw.css?inline";
import { desktop } from "./desktopKeys.ts";
import { fitLegends } from "./fit.ts";
import { openKeysHelp, watchKeysHelp } from "./keysHelp.ts";

/** The places whose key is not plain from the face: the digits, ⌫, Enter, the dot, space and Shift show none. */
const CAPPED = /^(Key[A-Z]|F\d+|Tab|Escape|Backquote)$/;
const NAMED: Readonly<Record<string, string>> = { Escape: "Esc", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", IntlBackslash: "<" };
/** The places whose character the board's layout decides. */
const TYPED = /^(Key[A-Z]|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|IntlBackslash)$/;
/** MathLive's caret as a block, inside the field's shadow root (the line's own bar is 0 wide with a right border). */
const BLOCK = ":host([data-block-caret]) .ML__caret::after, :host([data-block-caret]) .ML__text-caret::after { width: 0.55em; margin-right: -0.55em; border-right: 0; border-radius: 1px; background: color-mix(in srgb, var(--_caret-color) 55%, transparent); }";

/** What the board types at a place, as far as it is known. */
let board = $state.raw<ReadonlyMap<string, string>>(new Map());

/** The cap of the board's key at `code`: what it types where known, else QWERTY's. */
export function capOf(code: string): string {
  const typed = board.get(code);
  if (typed === undefined) return NAMED[code] ?? code.replace(/^Key/, "");
  const up = typed.toUpperCase();
  return up.length === typed.length ? up : typed; // (ß stays ß)
}

function learn(entries: Iterable<readonly [string, string]>): void {
  const next = new Map(board);
  let news = false;
  for (const [code, typed] of entries)
    if (TYPED.test(code) && typed.length === 1 && next.get(code) !== typed) {
      next.set(code, typed);
      news = true;
    }
  if (news) board = next;
}

function corners(pad: HTMLElement, on: boolean): void {
  for (const key of pad.querySelectorAll<HTMLElement>("[data-key]")) {
    const code = desktop.places.keys.get(key.dataset["key"] ?? "")?.code;
    // (the round pad's zones lie under the panel)
    const text = on && code !== undefined && CAPPED.test(code) && !key.dataset["zone"] ? capOf(code) : undefined;
    let corner = key.querySelector<HTMLElement>(":scope > .deskcap");
    if (text === undefined) {
      corner?.remove();
      delete key.dataset["kcap"];
      key.style.removeProperty("--kcap");
      continue;
    }
    if (!corner) {
      corner = key.appendChild(document.createElement("span"));
      corner.className = "deskcap";
      corner.setAttribute("aria-hidden", "true");
    }
    corner.dataset["cap"] = text; // (drawn by CSS: the key's text stays its face and legends)
    key.dataset["kcap"] = String(text.length);
    key.style.setProperty("--kcap", String(text.length));
  }
}

/** R1016: "Keys", the keyboard help again. A pointer on it keeps the field's focus and reaches no pad arrow under it. */
function helpLink(): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "deskhelp";
  b.dataset["testid"] = "desk-help";
  b.textContent = enDesk["desk.help"];
  b.addEventListener("pointerdown", (e) => (e.preventDefault(), e.stopPropagation()));
  b.addEventListener("click", () => openKeysHelp());
  return b;
}

function panel(pad: HTMLElement, mode: DeskMode | undefined): void {
  let box = pad.querySelector<HTMLElement>(":scope > .deskpanel");
  const round = pad.querySelector<HTMLElement>(":scope > .trackpad");
  if (mode === undefined || !round) {
    box?.remove();
    return;
  }
  if (!box) {
    box = pad.appendChild(document.createElement("div"));
    box.className = "deskpanel";
    box.dataset["testid"] = "desk-panel";
    box.setAttribute("aria-live", "polite");
  }
  box.style.gridRow = round.style.gridRow;
  box.style.gridColumn = round.style.gridColumn;
  box.dataset["mode"] = mode;
  const line = (tag: string, text: string): HTMLElement => Object.assign(document.createElement(tag), { textContent: text });
  const chip = line("b", enDesk[mode === "keys" ? "desk.keys" : "desk.type"]);
  chip.dataset["testid"] = "desk-mode";
  const move = enDesk["desk.keys.move"].replace(/\{([hjkl])\}/g, (_, k: string) => capOf(`Key${k.toUpperCase()}`));
  const rows = mode === "keys" ? [enDesk["desk.keys.shift"], move, enDesk["desk.keys.tab"]] : [enDesk["desk.type.hint"], enDesk["desk.type.back"]];
  const head = line("div", "");
  head.className = "deskhead";
  head.append(chip, helpLink());
  box.replaceChildren(head, ...rows.map((r) => line("span", r)));
}

/** Draw keys mode on the keypad and the field from now on (once, with the field: entry/fieldUp.ts). */
export function showDesk(field: HTMLElement): void {
  if (typeof document === "undefined") return; // (none in the node tests)
  if (desk.mode === "keys") hw.keys = true; // (keys mode starts where no coarse pointer is: the keyboard is what is in use)
  document.head.append(Object.assign(document.createElement("style"), { textContent: CSS }));
  field.shadowRoot?.append(Object.assign(document.createElement("style"), { textContent: BLOCK }));
  window.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.isTrusted && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey && !ev.getModifierState?.("AltGraph")) learn([[ev.code, ev.key]]);
  }, true);
  watchKeysHelp(); // R1016: after `learn`, so the key that opens the help has taught its cap
  const layout = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
  void layout?.getLayoutMap?.().then((m) => learn(m), () => {}); // (refused in an embedded page: QWERTY's)
  $effect.root(() => {
    $effect(() => {
      const on = hw.keys;
      const mode = desk.mode;
      field.toggleAttribute("data-block-caret", on && mode === "keys");
      const pad = document.querySelector<HTMLElement>(".pad");
      if (!pad) return;
      if (on) pad.dataset["desk"] = mode;
      else delete pad.dataset["desk"];
      corners(pad, on);
      panel(pad, on ? mode : undefined);
      fitLegends(pad); // (the Shift legends make room for the corners, and take it back)
    });
  });
}
