// SPDX-License-Identifier: GPL-3.0-or-later
// A241: Settings › Counters › Removal tests › "Likely mis-taps ›": the five highest of each kind (undone keys, unused sheets, dead
// presses next to a tap) per 100 presses of that key, read from the press counter (state/mistaps.ts). Information rows only; the
// counter's own Reset clears them. R15b's and R21's "would change if" reads this (decisions.md).
import type { MenuItem } from "../apps/types.ts";
import { keyFeelText } from "../i18n/enKeyFeel.ts";
import { mistapRows, MISTAP_KINDS, type MistapKind } from "../state/mistaps.ts";
import type { Session } from "../state/session.svelte.ts";

function kindRow(session: Session, kind: MistapKind): MenuItem {
  const keys = () => session.taps.counts.keys; // (a reset replaces the object; the read asks for the counter's chunk)
  const label = keyFeelText(`settings.mistaps.${kind}`);
  return {
    id: kind,
    label,
    get value() {
      return String(Object.entries(keys()).reduce((sum, [k, n]) => sum + (k.startsWith(`${kind}:`) ? n : 0), 0));
    },
    submenu: {
      title: label,
      remember: false,
      get items(): MenuItem[] {
        const rows = mistapRows(keys(), kind);
        return rows.length === 0
          ? [{ id: "none", label: keyFeelText("settings.mistaps.none"), keep: true }]
          : rows.map((r) => ({ id: r.name, label: r.name, keep: true, value: keyFeelText("settings.mistaps.rate", { rate: String(r.per100), n: String(r.n) }) }));
      },
    },
  };
}

export function mistapsRow(session: Session): MenuItem {
  return {
    id: "mistaps",
    label: keyFeelText("settings.mistaps"),
    get value() {
      return keyFeelText("settings.mistaps.value", { n: String(Object.entries(session.taps.counts.keys).reduce((sum, [k, n]) => sum + (MISTAP_KINDS.some((kind) => k.startsWith(`${kind}:`)) ? n : 0), 0)) });
    },
    submenu: { title: keyFeelText("settings.mistaps"), remember: false, items: MISTAP_KINDS.map((kind) => kindRow(session, kind)) },
  };
}
