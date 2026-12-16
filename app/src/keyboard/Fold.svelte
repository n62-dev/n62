<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- R53 (decisions.md P16), R283, R724: results mode's controls, in the keypad's box (App.svelte `.keys`). The swipe on the
     entry line (foldSwipe.ts) folds and unfolds; ⌄ at the bar's left end (views/StatusLine.svelte, R786) folds by a tap. Folded: the folded
     bar, one 44 px row over the hidden keypad: ⌃, the bar's tabs (views/StatusLine.svelte with `folded`), a free stretch
     (a tap on it does nothing, R773), the bar's ⇧ α slot and modes group (R856: `STD 12 ▾ │ RAD`, the word where it stands open;
     a picked row changes none of it, R940), the bar's ☰. ⌃ unfolds, and so does a drag up of FOLD_PX begun anywhere on the row, on its lift (it drops the click
     of the button it began on). Its own chunk, loaded when the browser is idle after the start, so the start chunk carries only the fold's state. -->
<script module lang="ts">
  import { foldTap } from "./foldHint.ts";
  /** The mounted component's `onfold` (App.svelte's fold; mounted as soon as this chunk is in, so before ⌄ is drawn). */
  let foldBy: ((as: "fold.tap") => void) | undefined;
  /** R882: ⌄'s tap (App.svelte hands it to the bar): the fold hint the first time on this device, the fold at once after that (foldHint.ts). */
  export const tap = (): void => void (foldBy && foldTap(foldBy));
</script>

<script lang="ts">
  import { tick } from "svelte";
  import { swipedFold, unitsHint } from "./foldHint.ts";
  import type { Key, Layer } from "./keyboard.ts";
  import type { EntryController } from "../entry/controller.ts";
  import type { RouteCtx } from "./route.ts";
  import { keyFeelText as t } from "../i18n/enKeyFeel.ts";
  import StatusLine from "../views/StatusLine.svelte";
  import { BACK_PX, foldSwipe, liftOf, swipeOf } from "./foldSwipe.ts";

  let { folded, line, entry, swipes, onfold, onunfold, ctx, busy, onpress }: {
    folded: boolean;
    /** The entry line's box, where the swipe starts. */
    line: HTMLElement | undefined;
    entry: EntryController;
    /** The line's swipes are taken now (Home and CAS, R928: Plot has no line; not wide, no sheet over the keys while unfolded). */
    swipes: () => boolean;
    onfold: (as?: "fold.tap") => void;
    onunfold: () => void;
    /** The folded bar's StatusLine: the models and the Mode sheet (App.svelte's key routing), a job running, a control's tap. */
    ctx: RouteCtx;
    busy: boolean;
    onpress: (key: Key, layer: Layer) => void;
  } = $props();

  /** R938: a fold or unfold by the swipe or ⌃ (not Esc, Back, a tap on the line, ⌄ or a key) brings the history's newest row into view,
   *  or keeps the picked row in view (the fold changes the viewport); the history is not scrolled by any other way of folding. */
  const bring = (): void =>
    void tick().then(() => {
      const h = document.querySelector<HTMLElement>("section.history");
      const row = h?.querySelector('[data-selected="true"]');
      if (row) row.scrollIntoView({ block: "nearest" });
      else if (h) h.scrollTop = h.scrollHeight;
    });
  const swipeFold = (): void => {
    if (!folded) bring();
    swipedFold(); // R882: the fold hint shows the swipe, which is known now
    onfold();
  };
  const swipeUnfold = (tap?: boolean): void => {
    if (folded && !tap) bring();
    onunfold();
  };

  /** A drag up anywhere on the row arms the unfold when it is FOLD_PX up and mostly vertical; the lift acts if the finger is
   *  still that far up, and a finger back within BACK_PX of its start cancels (R773). The click of the button the drag began
   *  on is dropped, armed or cancelled. */
  let from: { id: number; x: number; y: number; armed: boolean } | undefined;
  let dragged = false;
  const start = (e: PointerEvent): void => {
    e.preventDefault(); // the caret stays in the line
    if (!e.isPrimary) return;
    from = { id: e.pointerId, x: e.clientX, y: e.clientY, armed: false };
    dragged = false;
    // the lift is heard on the window: the row is the pointer's until it ends, and `dragged` lives only for the click this
    // gesture may still send (a moved touch sends none), so it is cleared after the lift's click task (else a keyboard or
    // screen-reader click, which has no pointerdown, would be eaten the next time the keys are down)
    const lift = (u: PointerEvent): void => {
      if (from && u.pointerId !== from.id) return;
      removeEventListener("pointerup", lift, true);
      removeEventListener("pointercancel", lift, true);
      const f = from;
      from = undefined;
      setTimeout(() => (dragged = false));
      if (f?.armed && u.type === "pointerup" && liftOf(u.clientX - f.x, u.clientY - f.y) === "up") swipeUnfold();
    };
    addEventListener("pointerup", lift, true);
    addEventListener("pointercancel", lift, true);
  };
  const drag = (e: PointerEvent): void => {
    if (!from || from.id !== e.pointerId) return;
    const dy = e.clientY - from.y;
    if (from.armed) {
      if (Math.abs(dy) < BACK_PX) from.armed = false; // back at the start: cancelled
    } else if (!dragged && swipeOf(e.clientX - from.x, dy, 0) === "up") {
      from.armed = dragged = true;
    }
  };
  const eat = (e: MouseEvent): void => {
    if (dragged) e.stopPropagation();
    dragged = false;
  };
  /** ⌃: a keyboard activation removes the focused button, and focus would fall to <body>, where no hardware key is heard:
   *  hand it back to the line (a touch never takes it: `start` prevents the pointerdown's focus). */
  const show = (e: MouseEvent): void => {
    const was = e.currentTarget === document.activeElement;
    swipeUnfold();
    if (was) void tick().then(() => entry.focus());
  };

  $effect(() => void (foldBy = onfold));

  // a new fold starts clean
  $effect(() => {
    if (folded) dragged = false;
  });

  // R1011: the first open of Units, however it was reached (the Apps sheet, the units key, a launch there), shows its card;
  // unitsHint waits, so the `line` target (the effect below) is marked by then
  const inUnits = (): boolean => ctx.session.view === "units" && ctx.shell.app === null;
  $effect(() => {
    if (line && inUnits()) unitsHint(inUnits);
  });

  // The swipe on the entry line: down folds, up unfolds, both on the lift; folded, a finger's tap unfolds (R868); any other pointer is the line's
  $effect(() => {
    if (!line) return;
    line.dataset["hint"] = "line"; // R882: the fold hint's target (views/hintRegistry.ts), marked from this chunk, not the start chunk
    return foldSwipe(line, {
      on: swipes,
      snapshot: () => entry.field?.selection,
      restore: (s) => {
        const f = entry.field;
        if (f && s) f.selection = s as typeof f.selection;
      },
      fire: (dir, tap) => (dir === "down" ? swipeFold() : swipeUnfold(tap)),
      tapUnfolds: () => folded,
    });
  });
</script>

{#if folded}
  <div class="folded" data-testid="folded-bar" onpointerdowncapture={start} onpointermovecapture={drag} onclickcapture={eat} role="presentation">
    <button type="button" class="unfold" data-testid="fold-slice" data-item="unfold" aria-label={t("keys.unfold")} onclick={show}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 10.5 8 5.5l5 5" /></svg>
    </button>
    <StatusLine session={ctx.session} shell={ctx.shell} {busy} cas={ctx.casKeys} {onpress} onmode={(at, list) => ctx.openMode(at, list)} folded />
    <span class="free" data-testid="fold-free" aria-hidden="true"></span>
  </div>
{/if}

<style>
  .folded {
    position: absolute;
    z-index: 3; /* under the sheets (z 5) */
    inset: 0;
    display: flex;
    align-items: stretch;
    --unfold-w: calc(2 * var(--sp-3) + var(--icon-w)); /* ⌃'s width; views/StatusLine.svelte keeps APP▾'s room less its difference from ⌄'s cell */
    background: var(--panel);
    box-shadow: inset 0 var(--stroke-thin) 0 var(--line);
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
  }
  /* in ⌄'s spot (R786): the bar's left end, its icon centred where ⌄'s is (the middle of the 28 px cell) */
  .unfold {
    flex: none;
    width: var(--unfold-w);
    padding: 0 0 0 calc((var(--bar-h) - var(--icon-w)) / 2);
    border: 0;
    background: none;
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: flex-start;
    font: inherit;
  }
  /* R781: Hand = Left mirrors the row (StatusLine.svelte mirrors its margins): ⌃ at the right end, its icon where ⌄'s is */
  :global(:root[data-hand="left"]) .folded {
    flex-direction: row-reverse;
  }
  :global(:root[data-hand="left"]) .unfold {
    padding: 0 calc((var(--bar-h) - var(--icon-w)) / 2) 0 0;
    justify-content: flex-end;
  }
  /* the row's order (views/StatusLine.svelte places the tabs 1, the slot and the modes 3 and ☰ 5; the page order is the row's but
     for the free stretch, which no focus reaches) */
  .unfold {
    order: 0;
  }
  .free {
    order: 2;
    flex: 1;
    min-width: 0;
  }
  svg {
    width: var(--icon-w);
    height: var(--icon-w);
    fill: none;
    stroke: currentColor;
    stroke-width: var(--chev-stroke);
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
