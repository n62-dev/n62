<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  import { legend } from "../i18n/index.ts";
  import { t } from "../i18n/index.ts";
  import { fitLegends } from "./fit.ts";
  import { keyNames, loadKeyNames } from "./keyNamesLoader.svelte.ts";
  import { actionFor, alphaLower, gridPlace, handPlace, keyboard, labelFor, type Key, type Layer } from "./keyboard.ts";
  import { createKeypadPointer, fallsBack, isMod, isPadKey, padArea } from "./keypadPointer.svelte.ts";
  import { opensSheet } from "./opens.ts";
  import { parts, varLayers } from "./variable.ts";
  import type { FinishedTouch } from "../state/pressCount.ts";
  import { sheetChunk } from "../views/sheetView.svelte.ts";
  import type { SheetCtx } from "../views/sheetKeys.ts";
  import { USER_LAYERS, type UserKeys } from "./userKeys.svelte.ts";

  let {
    userKeys,
    shift,
    alpha,
    alphaLock,
    capsLock,
    shiftLock,
    cas,
    units,
    app,
    sheet,
    pops,
    onpress,
    oncount,
    ontouch,
    quiet,
  }: {
    /** The free keys' slots (U1–U6, R15b, R15c): drawn and fired with the user's actions over the defaults. */
    userKeys: UserKeys;
    shift: boolean;
    alpha: boolean;
    alphaLock: boolean;
    /** The alpha lock is the lower-case one. */
    capsLock: boolean;
    shiftLock: boolean;
    /** The CAS view is under the keys: the letter layer's case is swapped (R58). */
    cas: boolean;
    /** Units is the view under the keys (R1009): Enter's Shift legend reads Eval. */
    units: boolean;
    /** An app is under the keys (R71): ±, which only the unit view's line reads, is dimmed. */
    app: boolean;
    /** A sheet is open (docs/05 3.1): keys are read by sheetKeys.ts (R820 sheetFace): a key that types a character there shows it, the
     *  ones that do nothing look dead. `kind`: Find (with Vars and Memory), the store sheet or another list; `filter`: the open list
     *  takes letters; `numbered`: its numbered rows; `empty`: its query is empty. */
    sheet?: Omit<SheetCtx, "cas"> | undefined;
    /** Key pop-ups (R163, Appearance): false draws no bubble over the pad, neither the key pop nor the flick bubble; the
     *  flicks still fire. */
    pops: boolean;
    /** A key fires; `layer` overrides the Shift/Alpha state: "primary" for a trackpad step, "shift" for a flick up,
     *  "alpha" for a flick down (on Shift and Alpha themselves: the lock flicks). A press that closes an open sheet
     *  (R144) is the gesture's last: a drag steps nothing more and a held ⌫ does not repeat until the finger lifts. */
    onpress: (key: Key, layer?: Layer) => void;
    /** A touch ended (a held ⌫: went down, as a tap), with the layer the pad showed: the counter (R70, R127) counts and
     *  names it (R320: in its lazy chunk, state/pressCount.ts; a touch that is no press counts nothing). */
    oncount: (touch: FinishedTouch, layer: { shift: boolean; alpha: boolean }) => void;
    /** A finger went down on the pad: the key vibration, one pulse per touch (R112). A drag step or an armed flick makes none. */
    ontouch: () => void;
    /** A tap on this key would be a dead press where it lands (route.ts deadPress, R777): no look, pop or click, as a key drawn dead; keys the sheet
     *  takes for a job of its own answer false for `drawnDead`. R340: aria-disabled only where this says so (and not on a unit pad's user cell: Find, R24d). */
    quiet: (key: Key, drawnDead: boolean) => boolean;
  } = $props();

  // R729 (docs/05 3.7): at rest the face is the tap, the top left the Shift layer (and the flick up), the bottom left the letter (and the
  // flick down), in the case Alpha types in this view and state. The state lights what the next press does and dims the rest; R1045: armed
  // or locked, the lit legend and the face trade places and sizes (fitAs). An empty corner is an empty layer.
  /** The keys as drawn and fired: the free keys with the user's slots. */
  /** The unit pad is up (R24b): a key that is one of its cells is the cell, in the same face and legends. */
  const keys = $derived(keyboard.keys.map((k) => sheetChunk.pad?.key(k, sheet) ?? userKeys.resolve(units && k.id === "enter" ? { ...k, label: { ...k.label, shift: "$key.eval" } } : k)));
  /** R820: a key as the open sheet reads it (sheetKeys.ts sheetFace), in the keypad's own layer or, for a flick, the one it fires; none
   *  while no sheet is open or its code is not in yet (the faces stay as they are till then). */
  const sheetOf = (k: Key, layer?: Layer): { text?: string; dead: boolean } | undefined =>
    sheet && sheetChunk.keys?.sheetFace(k, { ...sheet, cas }, layer ? { shift: layer === "shift", alpha: layer === "alpha" } : { shift, alpha }, layer);
  /** The character a tap on the key types in the open sheet, as drawn (the space bar's is a blank: ␣). */
  const typed = (k: Key): string | undefined => {
    const t = sheetOf(k)?.text;
    return t === " " ? "␣" : t;
  };
  /** R864: a face or legend drawn as its runs (variable.ts parts): a template's letter an <i>, in the variable face (raised: class
   *  r); a user's own legend (a free key, a user cell) as typed; R583: a unit cell's variant (gal_US) lowered (units/pad.ts legend). An attachment: it redraws when the text changes. */
  const runs = (s: string, k: Key) => (el: HTMLElement): void =>
    el.replaceChildren(...(ownFace(s, k) ?? sheetChunk.pad?.legend(s, k) ?? parts(s, !k.user && k.pad !== "user").map((p) => (p.v ? Object.assign(document.createElement("i"), { textContent: p.t, className: p.r ? "r" : "" }) : p.t))));
  /** R1037: a free key whose slot holds a constant or unit from Find draws its symbol (σ, Ω, μ₀), not the stored word: the legend `s`
   *  is the word one of the key's slots stores. Only the drawing: the stored label, the key's spoken name and Your keys' rows stay the word.
   *  The rule is keyFace.ts, a chunk of its own once a free key holds a slot (the start chunk is at its pin): the word shows till it is in. */
  let faceCode = $state.raw<typeof import("./keyFace.ts")>();
  $effect(() => {
    if (!faceCode && keys.some((k) => k.user && Object.keys(userKeys.slots(k.id)).length > 0)) void import("./keyFace.ts").then((m) => (faceCode = m));
  });
  const ownFace = (s: string, k: Key): (string | HTMLElement)[] | undefined => {
    const b = k.user ? USER_LAYERS.map((l) => userKeys.slots(k.id)[l]).find((x) => x?.label === s) : undefined;
    const runs = faceCode && b ? faceCode.keyFace(b) : undefined;
    return runs && (runs.length !== 1 || runs[0]?.t !== s) ? faceCode?.faceNodes(runs) : undefined; // (the word itself: drawn as every legend is)
  };
  const face = (k: Key): string => typed(k) ?? legend(k.label.primary || "");
  /** K4 (owner, 2026-11-20): Shift's flick up is its lock (⇧), Alpha's up and down the two letter locks in the case each types here. */
  const lockSign = (k: Key, up: boolean): string =>
    k.id === "shift" ? (up ? t("flick.shiftLock") : "") : alphaLower(up, true, cas) ? t("flick.lowerLock") : t("flick.capsLock");
  const hint = (k: Key): string => (isMod(k) ? lockSign(k, true) : k.label.shift ? legend(k.label.shift) : "");
  // (R820: while the face shows the key's letter, its letter line is empty: the letter is not drawn twice)
  // (R728, R729: the letter in the case Alpha types in the view and state: lower case in CAS, R58, and under Shift + Alpha in Home)
  const alphaHint = (k: Key): string =>
    k.id === "alpha" ? lockSign(k, false) : !k.label.alpha || typed(k)?.toLowerCase() === k.label.alpha.toLowerCase() ? "" : labelFor(k, shift && alpha, true, cas);
  // R820: a letter typed into a query is upright (R142 is for a variable on the line): the data-v layers it would italicise are left out
  const varsOf = (k: Key): string | undefined => {
    const v = varLayers(k);
    return v !== undefined && typed(k) !== undefined ? v.replace(shift ? /[pas]/g : /[pa]/g, "") || undefined : v;
  };
  // R143: a legend whose layer opens a sheet carries the mark ▾ (CSS, on data-opens); the letter line never does
  // R142: a legend is italic, in every mode, exactly when its action types one letter (a variable, ISO 80000-2; variable.ts):
  // the key says which layers type one (data-v), the CSS picks the face or legend that shows that layer
  /** Rows with a letter on some key reserve the letter line on every key, so the faces of a row stay level. The upper
   *  cluster has no letters, and no line for them (vertical space, docs/03 rule 9). */
  const letterRows = new Set(keyboard.keys.filter((k) => k.label.alpha).map((k) => k.row));
  // (a lower-case lock holds Shift on with it: the Shift key is filled too)
  const locked = (k: Key): boolean => (k.id === "alpha" && alphaLock) || (k.id === "shift" && (shiftLock || (alphaLock && capsLock)));
  /** What a tap on the key does in the current layer. */
  const act = (k: Key) => actionFor(k, shift, alpha, false, cas);
  /** A key that does nothing in the current layer (a key we don't have yet, or a layer it has no function in). */
  const dead = (k: Key): boolean => {
    // (not drawn dead before the sheet's code is in; R820: the keys that do nothing there, from the function that routes the tap)
    if (sheet) return sheetOf(k)?.dead === true;
    const p = k.actions.primary;
    if (p?.kind === "special" && (p.name === "shift" || p.name === "alpha")) return false; // the modifiers work in every layer
    const a = act(k);
    return !a || (a.kind === "special" && a.name === "none") ? !k.user : app && a.kind === "insert" && a.units === true; // R705: an empty free key opens its row in Your keys
  };

  /** R1045: whether a part of the key (0 the face, 1 the Shift legend, 2 the letter) is drawn and fitted as the face. A layer's legend takes the face's place: the armed or locked one (Alpha wins), where the key is live and has
   *  a legend for it. Not the modifiers, not under a sheet, whose faces already say what a tap types (R820). */
  const fitAs = (k: Key, part: number): string =>
    ((!sheet && !isMod(k) && !dead(k) && (alpha ? alphaHint(k) && 2 : shift && hint(k) && 1)) || 0) === part ? "face" : "legend";

  let padEl: HTMLDivElement | undefined = $state();
  // R41: the names a screen reader says, from their own chunk after the first paint (a button is named by its face till then)
  $effect(loadKeyNames);
  $effect(() => keyNames()?.noFling(padEl)); // R838f1: a flick starts no fling (noFling.ts; with the key names, after the first paint)
  $effect(() => {
    const m = keyNames();
    if (m && padEl) m.labelKeys(padEl, keys, shift, alpha, cas);
  });

  // Every face and legend is shrunk until it fits its key: never cut, never overlapping (U0, docs/05 3.7).
  $effect(() => {
    // re-fit per view (the letters' case), when the pad's width changes, and with Shift and Alpha (R1045: a swapped legend is fitted as the
    // face, its face as the legend; Find's `sin`: g, Shift sin); R820: when a sheet opens or closes, its code comes in, its query empties or fills; R821: when a free key's slot is set or the Alpha switch turns (its letter line comes or goes)
    void [shift, alpha, cas, units, sheet?.kind, sheet?.empty, sheet?.filter, sheetChunk.keys, keys, faceCode];
    if (!padEl) return;
    const pad = padEl;
    fitLegends(pad);
    if (typeof ResizeObserver === "undefined") return;
    let width = pad.clientWidth;
    const ro = new ResizeObserver(() => {
      if (pad.clientWidth !== width) {
        width = pad.clientWidth;
        fitLegends(pad);
      }
    });
    ro.observe(pad);
    return () => ro.disconnect();
  });

  // ---- gestures (docs/decisions.md P7). One pointer handler on the whole pad, one gesture per finger.
  // The trackpad (K1): the four arrow keys are its tap zones; a drag steps in 2D (gestures.ts), a tap is one step. The
  // hub at its centre (R15c) is the surface too: a drag from it steps, a tap on it is no zone and does nothing.
  const [ui, down, move, up, cancelled] = createKeypadPointer(
    () => [shift, alpha, sheet, pops, cas, shiftLock, alphaLock, capsLock],
    () => keys,
    () => padEl,
    typed, hint, alphaHint, sheetOf, dead,
    (key, drawnDead) => quiet(key, drawnDead),
    (key, layer) => onpress(key, layer),
    (touch, layer) => oncount(touch, layer),
    () => ontouch(),
  );
</script>

<div
  class="pad"
  class:shifted={shift}
  class:alphaed={alpha}
  style:grid-template-columns={`repeat(${keyboard.units}, 1fr)`}
  style:--pad-units={keyboard.units}
  style:--pad-span={padArea?.span ?? 0}
  bind:this={padEl}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={cancelled}
  onlostpointercapture={cancelled}
  onclick={(ev) => ev.preventDefault()}
  role="presentation"
>
  {#if padArea}<div class="trackpad" data-trackpad style:grid-row={padArea.rows} style:grid-column={padArea.cols}>
      <svg class="arrows" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true"><path data-arrow="up" d="M50 12l5 10H45z" /><path data-arrow="down" d="M50 88l5-10H45z" />
        <path data-arrow="left" d="M12 50l10-5v10z" /><path data-arrow="right" d="M88 50l-10-5v10z" /></svg>
    </div>{/if}
  {#each keys as key (key.id)}
    <!-- the letter line: the row's, or a pad cell's own flick down (the cluster has none otherwise) -->
    {@const lettered = letterRows.has(key.row) || (key.pad && key.label.alpha) || (key.user && userKeys.alphaLayer)}
    {@const place = gridPlace(keyboard, key)}
    {@const handed = handPlace(keyboard, key)}
    <button
      type="button"
      class={`key ${key.cls}`}
      data-key={key.id}
      tabindex="-1"
      aria-pressed={key.id === "shift" ? shift : key.id === "alpha" ? alpha : undefined}
      data-locked={locked(key) ? "true" : undefined}
      style:grid-row={key.row + 1}
      style:grid-column={`${place.start} / span ${place.span}`}
      style:--hand-col={handed && `${handed.start} / span ${handed.span}`}
      data-run={handed && "true"}
      data-dead={dead(key) ? "true" : undefined} aria-disabled={dead(key) && quiet(key, true) && key.pad !== "user" && key.pad !== "empty" ? "true" : undefined}
      data-fallback={fallsBack(key) ? "true" : undefined}
      data-zone={isPadKey(key) ? "true" : undefined}
      data-mod={isMod(key) || undefined}
      data-letters={lettered ? "true" : undefined}
      data-user={key.user ? (userKeys.isEmpty(key) ? "empty" : "set") : undefined}
      data-lift={(key.user && userKeys.isEmpty(key) && hint(key) === "") || undefined}
      data-pad={key.pad}
      data-v={varsOf(key)}
    >
      <span class="shiftlegend" data-fit={fitAs(key, 1)} data-opens={opensSheet(key.actions.shift) || undefined} {@attach runs(hint(key), key)}></span>
      <span class="main" data-fit={fitAs(key, 0)} data-opens={(typed(key) === undefined && opensSheet(actionFor(key, false, false, false, cas))) || undefined} {@attach runs(face(key), key)}></span>
      {#if lettered}<span class="alphalegend" data-fit={fitAs(key, 2)} {@attach runs(alphaHint(key), key)}></span>{/if}
    </button>
  {/each}
  {#if padArea}<div class="hub" data-trackpad data-testid="pad-hub" style:grid-row={padArea.rows} style:grid-column={padArea.cols}></div>{/if}
  {#if ui.pop}
    <div class="bubble pop" data-testid="key-pop" data-var={ui.pop.variable} data-layer={ui.pop.layer} style:left={`${ui.pop.x}px`} style:top={`${ui.pop.y}px`} bind:this={ui.popNode} aria-hidden="true" {@attach runs(ui.pop.text, ui.pop.key)}></div>
  {/if}
  {#if ui.bubble}
    <div
      class="bubble"
      data-testid="flick-bubble"
      data-dir={ui.bubble.dir}
      data-none={ui.bubble.none ? "true" : undefined}
      data-tap={ui.bubble.tap ? "true" : undefined}
      data-var={ui.bubble.variable}
      data-sign={ui.bubble.lock?.sign}
      data-fill={ui.bubble.lock?.fill}
      style:left={`${ui.bubble.x}px`}
      style:top={`${ui.bubble.y}px`}
      bind:this={ui.bubbleNode}
      aria-hidden="true"
      {@attach runs(ui.bubble.text, ui.bubble.key)}></div>
  {/if}
</div>

<style>
  .pad {
    position: relative;
    display: grid;
    gap: var(--sp-1);
    padding: var(--sp-1);
    background: var(--panel);
    user-select: none;
    -webkit-user-select: none;
    /* no scrolling or zooming from the pad: every touch is a key, a flick or a trackpad drag (noFling.ts: nor a fling) */
    touch-action: none;
    -webkit-touch-callout: none;
    /* Key shadows off (R156): an empty shadow, so a rule that adds it to an inset edge stays valid */
    --key-drop: 0 0 transparent;
    /* R729: the layer colours, set once for Enter and Plain keys; --dim is a text the next press does not type, a dead key's too */
    --c-shift: var(--key-shift);
    --c-alpha: var(--key-alpha);
    --on-c-shift: var(--on-key-shift);
    --on-c-alpha: var(--on-key-alpha);
    --dim: var(--key-text-dead);
    --find-ink: var(--ring); /* R865: the Find key's lens and bar */
  }
  /* Key shadows (R156, Appearance): a solid line under each key and the round pad, in the row gap, drawn as a shadow so
     no key's box or touch area moves; an empty slot (outlined) and the pad's arrow zones have none */
  :global(:root[data-shadow="on"]) .pad {
    --key-drop: 0 var(--key-shadow) 0 var(--key-edge);
  }
  /* R781: Hand = Left (data-hand on the root, theme/lookApply.ts) runs the grid right to left, the text in each item left to right.
     R781f1: a run's keys (spec/keyboard.yaml `runs:`) take their place in it from keyboard.ts handPlace, so a run keeps its reading
     order in its mirrored cells: 7 8 9, Undo before Redo, the pad's ◀ left of ▶ (handZones.test.ts) */
  :global(:root[data-hand="left"]) .pad { direction: rtl; }
  :global(:root[data-hand="left"]) .pad > * { direction: ltr; }
  :global(:root[data-hand="left"]) .key[data-run] { grid-column: var(--hand-col) !important; }
  /* Each key has a legend line above the face (the shift function, top left) and one below it (the letter, bottom
     left), never overlapping it (P7 point 2); fit.ts shrinks what is too wide. */
  .key {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: var(--legend-h) 1fr;
    min-height: var(--key-h);
    /* R1034: a key's row is sized by its min-height alone, never by what it draws: the wide layout's larger faces would share the
       rows unevenly, and differently in the unit view (docs/03 rule 8). fit.ts fits the text into the key */
    contain: size;
    min-width: 0;
    padding: 0 var(--key-pad) var(--sp-05);
    border: 0;
    border-radius: var(--radius);
    color: var(--key-text);
    font: inherit;
    font-size: var(--fs-key);
    background: var(--key-num);
    box-shadow: var(--key-drop);
    -webkit-tap-highlight-color: transparent;
  }
  .key[data-letters="true"] {
    grid-template-rows: var(--legend-h) 1fr var(--legend-h);
  }
  /* R729: a legend and the Shift and Alpha keys' faces keep one padding in every state, so a ring or a fill moves nothing; a legend
     hangs it into the key's side padding, so its text stays where it was */
  .shiftlegend,
  .alphalegend {
    justify-self: start;
    padding: 0 var(--sp-05);
    margin-left: calc(-1 * var(--sp-05));
    border-radius: var(--stroke-thick);
    height: var(--legend-h);
    line-height: var(--legend-h);
    font-size: var(--fs-legend);
    white-space: nowrap;
  }
  .main {
    align-self: center;
    justify-self: center;
    white-space: nowrap;
    line-height: 1.1;
  }
  /* R142: a legend that types a variable is italic in every mode (ISO 80000-2; the Alpha letters, x, y, Greek letters a layer
     types), in the face the entry line draws a typed letter in (MathLive's math italic, from mathlive/static.css, loaded
     for the entry line) and a real italic serif behind it, never a synthesised slant. Functions, units, numbers and
     constants stay upright. No bold anywhere: the meaning is the position and the colour. R864: and a template's letter (an <i>
     run, variable.ts parts), the rest of its legend upright; a raised one (ʸ ˣ ⁿ, which the face lacks) is its letter raised. */
  .pad :global(i),
  .bubble[data-var="true"],
  .key[data-v*="s"] .shiftlegend,
  .key[data-v*="a"] .alphalegend,
  .key[data-v*="p"] .main {
    font-style: italic;
    font-family: KaTeX_Math, "STIX Two Text", "Times New Roman", "Times", serif;
    font-weight: 400;
  }
  .pad :global(.r) {
    position: relative;
    bottom: var(--raise-lift);
    font-size: var(--raise-size);
  }
  /* R143 (owner, 2026-11-06): a legend whose layer opens a menu or grid instead of typing ends in ▾, the sign the status
     line's place name uses for "opens a list". In the legend's own colour (so Plain keys and every family keep it), the
     same everywhere. It hangs after the text out of the flow (R913: a zero-wide inline block on the text's baseline, line-height 0
     so the line keeps its height; absolute, a face's hung ≈ 4 px high), its glyph in the key's side padding, so the text keeps
     its place: fit.ts counts it, and a face is shifted left by half of it to stay centred as one unit. */
  .main[data-opens="true"] {
    translate: var(--mark-shift) 0;
  }
  [data-opens="true"]:not(:empty)::after {
    content: "▾";
    display: inline-block;
    width: 0;
    line-height: 0;
    margin-left: var(--mark-gap);
    margin-right: calc(-1 * var(--mark-gap));
    font-size: var(--mark-size);
  }
  /* The press (R12c): the key's own text colour laid over it at once, no fade, a layer of its own so it shows over every
     background, Plain keys' and High contrast's too. It is the only motion in the app. */
  .key:global([data-down])::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: color-mix(in srgb, var(--key-text) 32%, transparent);
    pointer-events: none;
  }
  .key.enter:global([data-down])::after {
    background: color-mix(in srgb, var(--on-enter) 28%, transparent);
  }
  .key.op {
    background: var(--key-op);
  }
  .key.fn {
    background: var(--key-fn);
    font-size: var(--fs-key-fn);
  }
  .key.ctl {
    background: var(--key-ctl);
    font-size: var(--fs-body);
  }
  .key.nav {
    min-height: var(--nav-h);
    background: var(--key-nav);
    font-size: var(--fs-ui);
  }
  /* a free key (U1–U6, R15b, R15c): an empty one is an outlined slot, a set one is drawn as any key, with no ring (R1038) */
  .key[data-user="empty"] {
    background: transparent;
    box-shadow: inset 0 0 0 var(--stroke-thin) var(--line);
  }
  /* R793 (owner's K10): its ＋ sits in the face row under the legend line, so when that line is empty (data-lift: no Shift
     legend shown) it is lifted by half the difference of that line and the bottom padding, into the key's centre; a Shift
     legend keeps the face below it (P7 point 2) */
  .key[data-lift="true"] .main {
    translate: 0 calc((var(--sp-05) - var(--legend-h)) / 2);
  }
  /* R865 (owner, 2026-11-22, way A): Find (the Math place's tap, the same key in the unit view) stands out without a fill (Enter's)
     or a ring (armed, R729): a lens in its free top-right corner and a bar along its foot, in --ring, 3:1 on --key-fn in every
     look; Plain keys --key-text, drawn dead --key-text-dead. Gradients, no mask (Chromium reads it bare only from 120, floor 111);
     out of the flow, so the face and the legends keep their places */
  :global(:root[data-keys="plain"]) .pad {
    --find-ink: var(--key-text);
  }
  .key[data-key="math"][data-dead="true"] {
    --find-ink: var(--key-text-dead);
  }
  .key[data-key="math"] {
    box-shadow: inset 0 calc(-1 * var(--find-bar)) 0 var(--find-ink), var(--key-drop);
  }
  .key[data-key="math"]::before {
    content: "";
    position: absolute;
    top: var(--sp-05);
    right: var(--key-pad);
    width: var(--find-lens);
    height: var(--find-lens);
    color: var(--find-ink);
    background:
      radial-gradient(circle at 41% 41%, transparent calc(var(--find-lens) * 0.22), currentColor calc(var(--find-lens) * 0.235) calc(var(--find-lens) * 0.335), transparent calc(var(--find-lens) * 0.35)) no-repeat,
      linear-gradient(45deg, transparent calc(50% - var(--find-lens) * 0.06), currentColor calc(50% - var(--find-lens) * 0.05) calc(50% + var(--find-lens) * 0.05), transparent calc(50% + var(--find-lens) * 0.06)) right bottom / 36% 36% no-repeat;
    pointer-events: none;
  }
  /* the unit pad's prefix cells (R24b): their own colour and a slot line after the letter (R866): the colour alone differed by 1.1:1 */
  .key[data-pad="prefix"] {
    background: var(--key-pfx);
  }
  /* R907: a unit or prefix cell keeps its key's class (colour and gestures), not its size: every unit face is the digits'
     20 px, whether a function (17 px) or control key (16 px) lies under it; fit.ts still shrinks a long one */
  .key:is([data-pad="unit"], [data-pad="prefix"]) {
    font-size: var(--fs-key);
  }
  /* R866: the slot line (G_), drawn, never typed: text and spoken name stay the letter. An empty inline block sits on the baseline in
     any font; its negative margin hangs it out of the flow as ▾ hangs (fit.ts counts it), the face shifted left by half to stay
     centred. In the face's colour at 80 %, Plain keys too. σ (Shift + 1, a sheet) is no prefix: ▾ only. R908: a prefix cell's legend (T, h, f)
     ends in it too, in its em and 1 px high, so the hecto h and the hour h differ at rest; a legend is left-aligned: no shift */
  .key[data-pad="prefix"] .main:not([data-opens="true"], :empty) {
    translate: var(--slot-shift) 0;
  }
  .key[data-pad="prefix"] .main:not([data-opens="true"], :empty)::after,
  .key[data-pad="prefix"] :is(.shiftlegend, .alphalegend):not([data-opens="true"], :empty)::after {
    content: "";
    display: inline-block;
    vertical-align: baseline;
    width: var(--slot-w);
    height: var(--stroke);
    margin-left: var(--slot-gap);
    margin-right: calc(-1 * (var(--slot-w) + var(--slot-gap)));
    background: currentColor;
    opacity: 0.8;
  }
  .key[data-pad="prefix"] :is(.shiftlegend, .alphalegend):not([data-opens="true"], :empty)::after {
    height: var(--stroke-thin);
  }
  /* High contrast leaves the key colours little room to differ: the prefix cells keep an outline there too */
  :global(:root[data-contrast="high"]) .key[data-pad="prefix"] {
    box-shadow: inset 0 0 0 var(--stroke-thin) var(--line), var(--key-drop);
  }
  /* R906, R1038: only an outlined key, an empty free key or unit U cell (a set one is drawn as any key), drops its Shift legend off
     that outline in every look, as High contrast drops every one (R792, theme/modes.css, a lazy sheet: so here). A translate: no
     box, face or Alpha legend moves */
  .key:is([data-user="empty"], [data-pad="empty"]) .shiftlegend {
    translate: 0 var(--legend-drop);
  }
  /* a user cell with a flick down has the letter line in the cluster too, and a free key while the Alpha switch is on (R821): the face's track may shrink to what is left of
     the key's 36 px less its 2 px padding (a fixed track, the face overflows it evenly), so the keys below do not move (docs/03 rule 8) */
  .key:is([data-pad="user"], [data-user])[data-letters="true"] {
    grid-template-rows: var(--legend-h) calc(var(--nav-h) - var(--sp-05) - 2 * var(--legend-h)) var(--legend-h);
  }
  .key[data-pad="empty"] {
    background: transparent;
    box-shadow: inset 0 0 0 var(--stroke-thin) var(--line);
  }
  /* the trackpad in the upper cluster: as low as the keys beside it */
  .key[data-zone="true"] {
    min-height: var(--nav-h);
  }
  /* R82: a short screen (bars, a larger font scale) lowers the rows, so the bar, the keypad and the Plot readout still
     fit the column without a scroll; a taller screen keeps the full rows. R148: from 760 px tall (was 700), because
     360 × 740 reaches the viewport floor of docs/03 rule 9 only with them (S25, r19 §3; owner, 2026-11-06). R722: under
     1000 px tall, a notch taller (43 and 33 px; owner, 2026-11-17), so a phone gives the history the room the bar left. This query decides the breakpoint: Sheet.svelte's
     short-row padding follows it (R722f1) */
  @media (max-height: 999px) {
    .key {
      --legend-h: var(--sp-25);
      min-height: var(--key-h-short);
    }
    .key[data-letters="true"] .main {
      line-height: 1; /* a letter row holds two legend lines: 10 + 20 + 10 + 2 = 42 px, in a 43 px key */
    }
    .key.nav,
    .key[data-zone="true"] {
      min-height: var(--nav-h-short);
    }
    /* the user cell's letter line at the short height: the same track, from the short nav height */
    .key:is([data-pad="user"], [data-user])[data-letters="true"] {
      grid-template-rows: var(--legend-h) calc(var(--nav-h-short) - var(--sp-05) - 2 * var(--legend-h)) var(--legend-h);
    }
  }
  /* the trackpad (K1): one surface under the four arrow keys, which stay as its tap zones; drawn as a true circle (R15c, R3,
     R141) whose diameter is the smaller side of its grid area, centred in it. The area's width is two columns, worked out
     from the pad's own width (a container, so cqw is the pad's content box); its height is the rows'. The hub at the centre
     is the same-sized invisible drag surface: a drag may start there, a tap on it does nothing. */
  .pad {
    container-type: inline-size;
  }
  .trackpad {
    --area-w: calc(
      (100cqw - (var(--pad-units) - 1) * var(--sp-1)) / var(--pad-units) * var(--pad-span) + (var(--pad-span) - 1) * var(--sp-1)
    );
    place-self: center;
    height: min(100%, var(--area-w));
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--key-disc); /* R873: its own fill, 1.25:1 from the keypad (theme-gen.ts withKeyDisc) */
    box-shadow: var(--key-drop);
  }
  .hub {
    position: relative;
    z-index: 2;
    place-self: center;
    width: 28%;
    height: 30%;
    border-radius: 50%;
  }
  .key[data-zone="true"] {
    background: transparent;
    box-shadow: none;
  }
  /* R794: a zone draws no glyph (the round pad draws the four arrows); its face stays, transparent: the zone keeps its rows'
     height, the keys beside the pad do not move, and its arrow still names it till keyNames.ts labels it (R794f1) */
  .key[data-zone="true"] .main {
    opacity: 0;
  }
  /* a zone is a transparent rectangle over the round trackpad: no press layer (its corners would spill past the circle) */
  .key[data-zone="true"]:global([data-down])::after {
    content: none;
  }
  /* R794 (owner's K9): the arrows are the round pad's drawing, not the zones' glyphs (those sat off centre): an inline SVG of
     four equal triangles in the layer's colour (currentColor), 10 % of the diameter, on the axes at 33 % from the centre (placeDot in
     keyNames.ts puts the press dot there); 0.7 opacity, full while a zone is held, a dead zone's arrow dimmed. Not a CSS
     mask: Chromium reads the bare mask only from 120 (WebView floor 111), and it moved the user keys' faces 1.2 px. */
  .trackpad {
    position: relative;
    overflow: hidden;
    isolation: isolate;
  }
  .arrows {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    color: var(--key-text);
    opacity: 0.7;
    pointer-events: none;
  }
  .pad:has(.key[data-zone="true"]:global([data-down])) .arrows {
    opacity: 1;
  }
  /* R774: and a round dot behind the arrow (40 px, the key's text colour at 32 %), drawn by the round pad itself so its edge clips
     it: placeDot (keyNames.ts) sets --dot-x and --dot-y, the arrow's centre in the pad */
  .pad:has(.key[data-zone="true"]:global([data-down])) .trackpad::after {
    content: "";
    position: absolute;
    inset: var(--dot-y, 50%) auto auto var(--dot-x, 50%);
    width: var(--pad-dot);
    height: var(--pad-dot);
    margin: calc(var(--pad-dot) / -2);
    visibility: var(--dot-on, hidden); /* placeDot sets both: before it has run (an arrow pressed before the key names are in) no dot, not one on the hub */
    border-radius: 50%;
    background: color-mix(in srgb, var(--key-text) 32%, transparent);
  }
  /* R729 (docs/05 3.10): Enter sets the layer colours of .pad to --on-enter for both (Plain keys: theme/modes.css) */
  .key.enter {
    --c-shift: var(--on-enter);
    --c-alpha: var(--on-enter);
    --on-c-shift: var(--key-enter);
    --on-c-alpha: var(--key-enter);
    --dim: color-mix(in srgb, var(--on-enter) 75%, var(--key-enter));
    background: var(--key-enter);
    color: var(--on-enter);
    font-size: var(--fs-body);
  }
  .shiftlegend,
  .key[data-key="shift"] .main {
    color: var(--c-shift);
  }
  .alphalegend,
  .key[data-key="alpha"] .main {
    color: var(--c-alpha);
  }
  .key[data-mod] .main {
    padding: var(--stroke) var(--sp-15);
    border-radius: var(--radius-s);
  }
  .shifted .arrows {
    color: var(--key-shift);
  }
  .alphaed .arrows {
    color: var(--key-alpha);
  }
  /* the next press is lit, the rest dims: Shift lights the Shift legends, Alpha the letters (a key with no letter keeps its face:
     Alpha there is its tap, R728); a key that does nothing in this layer is dimmed, still readable, and so is a dead zone's arrow */
  .shifted:not(.alphaed) .key:not([data-mod]) .alphalegend,
  .shifted:not(.alphaed) .key:not([data-mod], [data-zone]) .main,
  .alphaed .key:not([data-mod]) .shiftlegend,
  .alphaed .key:not([data-mod], [data-zone], [data-fallback="true"]) .main,
  .key[data-dead="true"] :is(.main, .shiftlegend, .alphalegend),
  .pad:has(.key[data-key="up"][data-dead="true"]) .arrows [data-arrow="up"],
  .pad:has(.key[data-key="down"][data-dead="true"]) .arrows [data-arrow="down"],
  .pad:has(.key[data-key="left"][data-dead="true"]) .arrows [data-arrow="left"],
  .pad:has(.key[data-key="right"][data-dead="true"]) .arrows [data-arrow="right"] {
    color: var(--dim);
  }
  /* R1045 (owner, 2026-12-15): the swap. Armed or locked, the lit legend takes the face's row at face size and the face the legend's
     corner at legend size; the grid's rows and the key's size stay. A translate that centres a ▾ or a slot line goes with the text. */
  .key:has(> .main[data-fit="legend"]) .main {
    justify-self: start;
    align-self: stretch;
    height: var(--legend-h);
    font-size: var(--fs-legend);
    line-height: var(--legend-h);
    translate: none;
  }
  .key:has(> .shiftlegend[data-fit="face"]) .main {
    grid-row: 1;
  }
  .key:has(> .alphalegend[data-fit="face"]) .main {
    grid-row: 3;
  }
  .key:has(> .shiftlegend[data-fit="face"]) .shiftlegend,
  .key:has(> .alphalegend[data-fit="face"]) .alphalegend {
    grid-row: 2;
    justify-self: center;
    align-self: center;
    height: auto;
    padding: 0;
    margin: 0;
    line-height: 1.1;
    translate: none;
  }
  .key:has(> .shiftlegend[data-fit="face"]) .shiftlegend {
    font-size: calc(var(--fs-key) * 0.85);
  }
  .key:has(> .alphalegend[data-fit="face"]) .alphalegend {
    font-size: var(--fs-key);
  }
  .key:has(> .shiftlegend[data-fit="face"]) .shiftlegend[data-opens="true"] {
    translate: var(--mark-shift) 0;
  }
  .key:has(> .main[data-fit="legend"])[data-pad="prefix"] :is(.shiftlegend, .alphalegend):not([data-opens="true"], :empty) {
    translate: none;
  }
  .key:has(> .shiftlegend[data-fit="face"])[data-pad="prefix"] .shiftlegend:not([data-opens="true"], :empty),
  .key:has(> .alphalegend[data-fit="face"])[data-pad="prefix"] .alphalegend:not([data-opens="true"], :empty) {
    translate: var(--slot-shift) 0;
  }
  /* (the face in the top corner of an outlined key, or of any key in High contrast, drops off the outline as the Shift legend does, R792, R906) */
  :global(:root[data-contrast="high"]) .key:has(> .shiftlegend[data-fit="face"]) .main,
  .key:has(> .shiftlegend[data-fit="face"])[data-pad="empty"] .main {
    translate: 0 var(--legend-drop);
  }
  @media (max-height: 999px) {
    .key:has(> .main[data-fit="legend"])[data-letters="true"] .main {
      line-height: var(--legend-h);
    }
    .key:has(> .shiftlegend[data-fit="face"])[data-letters="true"] .shiftlegend,
    .key:has(> .alphalegend[data-fit="face"])[data-letters="true"] .alphalegend {
      line-height: 1;
    }
  }
  /* armed is an outline outside the Shift or Alpha key's edge, in its colour; locked the key is filled (R1045). No legend is ringed or filled */
  .key[data-key="shift"][aria-pressed="true"]:not([data-locked]),
  .key[data-key="alpha"][aria-pressed="true"]:not([data-locked]) {
    box-shadow: 0 0 0 var(--stroke) var(--mod-c), var(--key-drop);
  }
  .key[data-key="shift"] {
    --mod-c: var(--c-shift);
    --on-mod-c: var(--on-c-shift);
  }
  .key[data-key="alpha"] {
    --mod-c: var(--c-alpha);
    --on-mod-c: var(--on-c-alpha);
  }
  .key[data-mod][data-locked="true"] {
    background: var(--mod-c);
  }
  .key[data-mod][data-locked="true"] :is(.main, .shiftlegend, .alphalegend) {
    color: var(--on-mod-c);
  }
  /* the flick bubble (P7 point 2): above the key, in the colour of the layer it fires; ✕ dimmed when nothing fires */
  .bubble {
    position: absolute;
    z-index: 5;
    transform: translate(-50%, calc(-100% - var(--sp-15)));
    min-width: var(--touch);
    padding: var(--sp-15) var(--sp-25);
    border-radius: var(--radius-m);
    background: var(--panel);
    border: var(--stroke) solid var(--shift);
    color: var(--shift);
    font-size: var(--fs-input);
    line-height: 1.1;
    text-align: center;
    white-space: nowrap;
    pointer-events: none;
  }
  .bubble[data-dir="down"] {
    border-color: var(--alpha);
    color: var(--alpha);
  }
  /* the key pop (R162): the same box in the key's own text colour; no fade, no motion. R728: so is a flick down that is the tap */
  .bubble.pop,
  .bubble[data-tap="true"] {
    border-color: var(--key-text);
    color: var(--key-text);
  }
  .bubble[data-none="true"] {
    border-color: var(--text-dead);
    color: var(--text-dead);
  }
  /* R729: the pop in the colour of the layer it types; a lock flick's sign in its modifier's, filled when the lift locks, plain when it ends the lock */
  .bubble.pop[data-layer="shift"],
  .bubble[data-sign="shift"] {
    border-color: var(--shift);
    color: var(--shift);
  }
  .bubble.pop[data-layer="alpha"],
  .bubble[data-sign="alpha"] {
    border-color: var(--alpha);
    color: var(--alpha);
  }
  .bubble[data-fill="true"] {
    background: var(--shift);
    color: var(--on-shift);
  }
  .bubble[data-sign="alpha"][data-fill="true"] {
    background: var(--alpha);
    color: var(--on-alpha);
  }
</style>
