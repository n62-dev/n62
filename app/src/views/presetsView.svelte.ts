// SPDX-License-Identifier: GPL-3.0-or-later
// R89 (docs/05 3.4, docs/archive/mockups/settings.html section 4): the presets in Mode. Mode's row 1 (R927) shows the active preset and
// what it holds; ◀ ▶ apply the previous or next one with the sheet open; a tap, a digit or Enter opens `Mode › Presets`
// (the presets, Save, Edit ›). A preset's page holds its five ticks, Update and Rename or delete ›. A name is typed in the
// entry line under the label "Preset name" (AppShell.prompt: route.ts gives it each key first, so Enter and Esc never
// reach the history). The model is R88's (state/presets.svelte.ts), read when Mode opens; this module is part of the
// Mode sheet's chunk, so none of it is in the start chunk.
import type { MenuItem, SubMenu } from "../apps/types.ts";
import type { EntryPrompt } from "../apps/shell.svelte.ts";
import type { ClipActions } from "../clipboard/actions.svelte.ts";
import type { EntryController } from "../entry/controller.ts";
import type { ActionBody } from "../keyboard/keyboard.ts";
import { t } from "../i18n/index.ts";
import { lookText, type LookKey } from "../i18n/enLook.ts";
import { presetText as pt, type PresetKey } from "../i18n/enPresets.ts";
import { isObject } from "../state/guards.ts";
import type { UserKeys } from "../keyboard/userKeys.svelte.ts";
import { PRESET_GROUPS, PresetError, presetsFor, type GroupValues, type Preset, type PresetGroup, type Presets } from "../state/presets.svelte.ts";
import type { Session } from "../state/session.svelte.ts";
import { familyOf } from "../theme/lookView.ts";
import { openLayer } from "../input/backLayerFront.ts";
import { guardTaps } from "../input/tapGuard.ts";
import { tick } from "svelte";

type Family = Parameters<typeof familyOf>[0];

/** What the preset rows need from the app (App.svelte's SettingsEnv): the free keys, the line to type a name in, and
 *  the clipboard code, whose notice says what happened. */
export interface PresetsHost {
  readonly userKeys?: UserKeys;
  readonly shell?: { prompt: EntryPrompt | null; readonly sheet: unknown; readonly app: unknown; readonly view: unknown };
  readonly entry?: Pick<EntryController, "value" | "chips" | "set" | "run" | "clear"> & Partial<Pick<EntryController, "fieldPending" | "fieldUp" | "freshUndo">>;
  data?(run: (c: ClipActions) => void | Promise<void>): void;
  /** R776: a name prompt locks Alpha in lower case while it is open (true) and lets it go at its end (false); App.svelte's session. */
  alpha?(on: boolean): void;
  /** R921f1: the dead press's pulse, for a tap outside the name's line. */
  dead?(): void;
}
const say = (host: PresetsHost, message: string): void => host.data?.((c) => c.say(message));

/** The page's model once it is read (null before; the rows read it on each draw); `asked`: the read has ended. */
const held = $state<{ model: Presets | null; asked: boolean }>({ model: null, asked: false });
let loading: Promise<void> | undefined;

/** Read the presets (once per page): Mode's rows start it; a key on them meanwhile waits for it. */
function load(session: Session, host: PresetsHost): Promise<void> {
  const keys = host.userKeys;
  if (!keys) return Promise.resolve();
  return (loading ??= presetsFor(session, keys)
    .then((m) => void (held.model = m))
    .catch(() => {})
    .finally(() => (held.asked = true)));
}
/** For tests: the model the rows use. */
export function setPresetsModel(m: Presets | null): void {
  held.model = m;
  held.asked = m !== null;
  loading = m === null ? undefined : Promise.resolve();
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** How many free-key slots a held Your keys group sets (an emptied slot is not counted). */
export function keysSet(keys: GroupValues | undefined): number {
  const u = keys?.["userKeys"];
  if (!isObject(u)) return 0;
  let n = 0;
  for (const slots of Object.values(u)) if (isObject(slots)) for (const b of Object.values(slots)) if (isObject(b)) n++;
  return n;
}

/** `DEG · ENG 4` (with ` · one line` for the one-line entry). */
function modeShort(m: GroupValues): string[] {
  const out: string[] = [];
  const angle = str(m["angle"]);
  const format = str(m["format"]);
  const digits = num(m["digits"]);
  if (angle) out.push(angle.toUpperCase());
  if (format || digits !== undefined) out.push([format?.toUpperCase(), digits].filter((x) => x !== undefined).join(" "));
  return out;
}

/** What a preset holds, in a line (`DEG · ENG 4 · comma · 5 keys · Solarized`): the Mode values, the decimal mark, the
 *  free keys set and the theme when it is not the default one. A group not held, or a field stored before it existed,
 *  is left out. */
export function summary(p: Preset): string {
  const g = p.groups;
  const parts: string[] = [];
  if (g.mode) {
    parts.push(...modeShort(g.mode));
    if (g.mode["entry"] === "line") parts.push(pt("line"));
  }
  const mark = str(g.numbers?.["decimalMark"]);
  if (mark === "comma" || mark === "point") parts.push(pt(mark));
  if (g.keys) {
    const n = keysSet(g.keys);
    parts.push(n === 0 ? pt("keys.0") : n === 1 ? pt("keys.1") : pt("keys.n", { n }));
  }
  const family = str(g.look?.["family"]);
  if (family && family !== "n62") parts.push(familyOf(family as Family).name);
  return parts.join(" · ");
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A held group's values, the second line of its tick on the preset's page. */
export function groupValue(g: PresetGroup, v: GroupValues): string {
  switch (g) {
    case "mode": {
      const entry = str(v["entry"]);
      return [...modeShort(v), ...(entry ? [entry === "line" ? pt("line") : pt("textbook")] : [])].join(" · ");
    }
    case "numbers": {
      const mark = str(v["decimalMark"]);
      const cycle = Array.isArray(v["fmtCycle"]) ? (v["fmtCycle"] as unknown[]).filter((x): x is string => typeof x === "string").map(cap).join(" ") : "";
      return [mark === "comma" ? pt("Comma") : mark === "point" ? pt("Point") : "", cycle].filter((x) => x !== "").join(" · ");
    }
    case "look": {
      const family = str(v["family"]);
      const b = str(v["brightness"]);
      return [family ? familyOf(family as Family).name : "", b ? lookText(`appearance.brightness.${b}` as LookKey) : ""].filter((x) => x !== "").join(" · ");
    }
    case "vibration":
      return v["on"] === true ? pt("on", { strength: num(v["strength"]) ?? "?", ms: num(v["ms"]) ?? "?" }) : pt("off");
    case "keys": {
      const n = keysSet(v);
      return n === 0 ? pt("set.0") : pt("set.n", { n });
    }
  }
}

const GROUP_LABEL: Record<PresetGroup, PresetKey> = {
  mode: "group.mode",
  numbers: "group.numbers",
  look: "group.look",
  vibration: "group.vibration",
  keys: "group.keys",
};

/** A refusal of the model (PresetError), as the notice says it. */
function faultText(e: unknown, name: string): string {
  if (!(e instanceof PresetError)) return pt("fault.unknown");
  switch (e.fault) {
    case "empty":
      return pt("fault.empty");
    case "taken":
      return pt("fault.taken", { name });
    case "noGroups":
      return pt("fault.noGroups");
    case "newer":
      return pt("fault.newer");
    case "unreadable":
      return pt("fault.unreadable");
    case "unknown":
      return pt("fault.unknown");
  }
}

/** The name typed on the line: the letters, digits and signs as typed, MathLive's spaces as spaces. */
export function nameFrom(latex: string): string {
  return latex
    .replace(/\\(?:text|mathrm|operatorname)\{([^}]*)\}/g, "$1")
    .replace(/\\[ ,:;!]|~/g, " ")
    .replace(/\\([A-Za-z]+)/g, "$1")
    .replace(/[{}\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
/** A name as the line takes it (rename starts from the old name). */
const nameLatex = (name: string): string => name.replace(/[\\{}]/g, "").replace(/ /g, "\\ ");

/** The prompt as a layer over Home (docs/04 5.5), from its start to `release`. R919 (F375): Android back ends it as Esc does. Its
 *  back layer opens a tick later, after the one App.svelte's effect opens for the Alpha lock the prompt starts (R776), so it
 *  lies on top and one back ends both: `cancel` lets Alpha go. R921f1: a tap on the screen outside the name's line is the dead
 *  press while no sheet is over the prompt (Chars, R725), as under the unit view (R918, input/tapGuard.ts): no pick, no row
 *  bar, nothing on the line; a hold on a row still copies. The result releases both when the prompt ends some other way. */
function layerOf(host: PresetsHost, prompt: EntryPrompt, onBack: () => void = () => prompt.cancel()): () => void {
  let off = false;
  let release: (() => void) | undefined;
  void tick().then(() => {
    if (!off && host.shell?.prompt === prompt) release = openLayer(onBack);
  });
  const shell = host.shell;
  const own = typeof document === "undefined" ? null : document.querySelector(".entry");
  const untap = shell && own ? guardTaps(own, () => host.dead?.(), () => shell.prompt === prompt && shell.sheet === null) : () => {};
  return () => {
    off = true;
    release?.();
    untap();
  };
}

/** The sheet has closed: the entry line takes a name under its label, and every key goes to it first. Enter offers the
 *  name to `save` (a refusal is the notice, and the line stays for another try); Esc cancels; C empties the name only,
 *  never the history nor the kept line (R123: the line's own clear would drop it, main.ts onClear); the space key types a space; a key or a tap that goes elsewhere (a sheet, a place: the bar) cancels first, a tap on the screen outside the line is the dead press (R921f1). Either way the
 *  line then holds what it held before. `read` turns the line's LaTeX into the text offered (R201: a unit's text, ownUnitsText.ts).
 *  R776: a name prompt (not `plain`, the unit form's fields) locks Alpha in lower case at its start, says "Type a name. Enter saves,
 *  Esc cancels." for as long as it is open, and lets Alpha go at its end. */
export function askName(host: PresetsHost, start: string, save: (name: string) => void, said: (name: string) => string, label: string = pt("name"), read: (latex: string) => string = nameFrom, plain = false, dismissed?: () => void): void {
  const { shell, entry } = host;
  if (!shell || !entry?.fieldPending || !entry.fieldUp) return nameNow(host, start, save, said, label, read, plain, dismissed);
  // R255f1: before the entry field is up the line's keys are still in its queue (EntryController.value does not see
  // them): the name's keys wait here, in the order typed, and once the field is up the line is read and they go to the
  // prompt. Enter waits for the field in route.ts press (R255), so it comes after them; a key that goes elsewhere cancels.
  shell.prompt?.cancel();
  if (!plain) host.alpha?.(true);
  const held: ActionBody[] = [];
  const hold: EntryPrompt = {
    label,
    ...(plain ? {} : { hint: pt("hint") }),
    aside: { latex: "", chips: {} },
    cancel: () => {
      if (shell.prompt !== hold) return;
      shell.prompt = null;
      holdBack();
      if (!plain) host.alpha?.(false);
    },
    key: (a) => {
      if (a.kind === "special" && a.name !== "enter" && a.name !== "esc" && a.name !== "clear" && a.name !== "none") {
        hold.cancel();
        return false;
      }
      held.push(a);
      return true;
    },
  };
  shell.prompt = hold;
  const holdBack = layerOf(host, hold);
  void entry.fieldUp.then(() => {
    if (shell.prompt !== hold) return;
    shell.prompt = null;
    holdBack();
    nameNow(host, start, save, said, label, read, plain, dismissed);
    const named = (): EntryPrompt | null => shell.prompt; // (set again by nameNow; ended by an Esc among the keys)
    for (const a of held) if (!named()?.key(a) && a.kind !== "special") entry.run(a); // after an Esc: the line's
  });
}
function nameNow(host: PresetsHost, start: string, save: (name: string) => void, said: (name: string) => string, label: string, read: (latex: string) => string, plain: boolean, dismissed?: () => void): void {
  const { shell, entry } = host;
  if (!shell || !entry) return;
  shell.prompt?.cancel(); // a name still being typed (a tap went elsewhere): its line comes back first, and is the one kept
  if (!plain) host.alpha?.(true); // (after that cancel, which let Alpha go)
  const line = entry.value;
  const chips = entry.chips;
  const end = (): void => {
    if (shell.prompt !== prompt) return; // ended already
    shell.prompt = null;
    back();
    if (!plain) host.alpha?.(false);
    queueMicrotask(stop); // (not from inside the watch's own run)
    entry.set(line, chips);
    entry.freshUndo?.(); // R898: the name typed is not Undo's to bring back on the line
  };
  // Esc or Android back: the user leaves the name (R1085: `dismissed` then says where to go back to). Any other end of the
  // prompt, a tap that goes elsewhere or a sheet that opens, is `cancel` alone.
  const dismiss = (): void => {
    if (shell.prompt !== prompt) return;
    end();
    dismissed?.();
  };
  const offer = (): void => {
    const name = read(entry.value);
    try {
      save(name);
    } catch (e) {
      return say(host, faultText(e, name));
    }
    end();
    const notice = said(name);
    if (notice !== "") say(host, notice); // (a field of the unit sheet, R201, says nothing: the form shows it)
  };
  const prompt: EntryPrompt = {
    label,
    ...(plain ? {} : { hint: pt("hint") }),
    aside: { latex: line, chips },
    cancel: end,
    key: (a) => {
      if (a.kind !== "special") entry.run(a.kind === "type" && a.text === " " ? { kind: "insert", latex: "\\ " } : a);
      else if (a.name === "enter") offer();
      else if (a.name === "esc") dismiss();
      else if (a.name === "clear") entry.set("");
      else {
        if (a.name !== "none" && a.name !== "chars") end(); // R725: Chars opens over the name; its pick types into it
        return false;
      }
      return true;
    },
  };
  shell.prompt = prompt;
  const back = layerOf(host, prompt, dismiss);
  entry.set(nameLatex(start));
  entry.freshUndo?.(); // R898: Undo stops at the name the prompt starts with, never the line it set aside
  // a tap that goes elsewhere ends the name as Esc does: a sheet opens, or another app or view (the place name, Plot).
  // Watched here, in the Mode chunk, so the start chunk's shell carries only the `prompt` field (R89 fix round 2).
  const app = shell.app;
  const view = shell.view;
  const stop = $effect.root(() => {
    $effect(() => {
      if ((shell.sheet !== null && (shell.sheet as { id?: string }).id !== "chars") || shell.app !== app || shell.view !== view) end();
    });
  });
}

/** Apply a preset; once its settings are set, the notice names what it holds. */
function switchTo(m: Presets, id: number, host: PresetsHost): void {
  void m.apply(id).then(
    () => {
      const p = m.list.find((x) => x.id === id);
      if (p) say(host, `${p.name}: ${summary(p)}`);
    },
    (e: unknown) => say(host, faultText(e, "")),
  );
}

const activeOf = (m: Presets): Preset | undefined => m.list.find((x) => x.id === m.active);

/** Mode's row 1 (R927): the active preset's name (a dot after it once a held setting changed) and what it holds; ◀ ▶ apply
 *  the previous or next preset, round the ends; a tap, a digit or Enter lists them. */
export function presetRow(session: Session, host: PresetsHost): MenuItem {
  void load(session, host);
  const row: MenuItem = {
    id: "preset",
    label: pt("row"),
    get value() {
      const m = held.model;
      const p = m && activeOf(m);
      return m && p ? `${p.name}${m.modified ? " •" : ""}` : pt("none");
    },
    get hint() {
      const m = held.model;
      const p = m && activeOf(m);
      return p ? summary(p) : undefined;
    },
    adjust: (by) => {
      if (!held.asked) return void load(session, host).then(() => row.adjust?.(by)); // a key before the read: after it
      const m = held.model;
      if (!m || m.list.length === 0) return;
      const i = m.list.findIndex((x) => x.id === m.active);
      const n = m.list.length;
      const next = i < 0 ? (by > 0 ? 0 : n - 1) : (i + by + n) % n;
      switchTo(m, (m.list[next] as Preset).id, host);
    },
    submenu: presetsMenu(session, host),
  };
  return row;
}

/** `Mode › Presets`: the presets (a pick applies one and closes the sheet), Save the current setup, Edit the presets ›.
 *  While the record is refused (a newer version's, or unreadable) nothing is saved or edited. */
function presetsMenu(session: Session, host: PresetsHost): SubMenu {
  return {
    title: pt("title"),
    remember: false,
    loading: () => (held.asked ? null : load(session, host)),
    get items(): MenuItem[] {
      const m = held.model;
      if (!m) return [{ id: "loading", label: pt("loading"), disabled: true }];
      const rows: MenuItem[] = m.list.map((p) => ({
        id: `p${p.id}`,
        label: p.name,
        hint: summary(p),
        get selected() {
          return m.active === p.id;
        },
        run: () => switchTo(m, p.id, host),
      }));
      const save: MenuItem = {
        id: "save",
        label: pt("save"),
        disabled: m.refused !== null,
        reason: pt(m.refused ?? "newer"),
        run: () => askName(host, "", (name) => void m.capture(name), (name) => pt("saved", { name })),
      };
      const edit: MenuItem = {
        id: "edit",
        label: pt("edit"),
        disabled: m.refused !== null || m.list.length === 0,
        reason: pt(m.refused ?? "edit.empty"),
        submenu: { title: pt("edit.title"), remember: false, get items() { return m.list.map((p) => pageRow(m, p, host)); } },
      };
      return [...rows, save, edit];
    },
  };
}

/** A row of `Presets › Edit`: the preset, opening its page. */
function pageRow(m: Presets, p: Preset, host: PresetsHost): MenuItem {
  const id = p.id;
  const now = (): Preset | undefined => m.list.find((x) => x.id === id);
  const fault = (e: unknown): void => say(host, faultText(e, now()?.name ?? ""));
  const groups: MenuItem[] = PRESET_GROUPS.map((g) => ({
    id: g,
    label: pt(GROUP_LABEL[g]),
    keep: true,
    kind: "box", // R877
    get selected() {
      return now()?.groups[g] !== undefined;
    },
    get hint() {
      const v = now()?.groups[g];
      return v ? groupValue(g, v) : pt("notHeld");
    },
    run: () => {
      const q = now();
      if (!q) return;
      const has = PRESET_GROUPS.filter((x) => q.groups[x] !== undefined);
      try {
        m.setGroups(id, has.includes(g) ? has.filter((x) => x !== g) : [...has, g]);
      } catch (e) {
        fault(e);
      }
    },
  }));
  const update: MenuItem = {
    id: "update",
    label: pt("update"),
    keep: true,
    run: () => {
      try {
        m.update(id);
        say(host, pt("updated", { name: now()?.name ?? "" }));
      } catch (e) {
        fault(e);
      }
    },
  };
  const manage: MenuItem = {
    id: "manage",
    label: pt("manage"),
    submenu: {
      title: pt("manage"),
      remember: false,
      items: [
        {
          id: "rename",
          label: pt("rename"),
          run: () => askName(host, now()?.name ?? "", (name) => m.rename(id, name), (name) => pt("renamed", { name })),
        },
        {
          id: "delete",
          label: pt("delete", { name: p.name }),
          submenu: deleteAsk(p.name, () => {
            const name = now()?.name ?? "";
            try {
              m.remove(id);
              say(host, pt("deleted", { name }));
            } catch (e) {
              fault(e);
            }
          }),
        },
      ],
    },
  };
  return { id: `p${id}`, label: p.name, hint: summary(p), submenu: { title: p.name, remember: false, items: [...groups, update, manage] } };
}

/** R1090: Delete asks first: Delete runs `remove`; Cancel, like Restore's and Library's, only closes the sheet. The
 *  question stands under the rows, wrapped: in the title's crumbs a name would be cut. */
function deleteAsk(name: string, remove: () => void): SubMenu {
  return {
    title: pt("delete.go"),
    remember: false,
    longPreview: true,
    note: () => pt("delete.ask", { name }),
    items: [
      { id: "confirm", label: pt("delete.go"), run: remove },
      { id: "cancel", label: pt("delete.cancel"), run: () => {} },
    ],
  };
}

/** Counters' row (R88 counts each apply in `session.taps`). */
export function switchedRow(session: Session): MenuItem {
  const taps = session.taps;
  return {
    id: "presets",
    label: pt("switched"),
    keep: true,
    get value() {
      return String(taps.counts.presets);
    },
  };
}
