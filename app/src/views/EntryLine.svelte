<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- R317: the entry line, out of App.svelte: its box (MathLive's field goes into `host`), the label, the outline's state
     (data-ring, from App.svelte's ring) and the running dash. App.svelte keeps what the outline says and when a job runs. -->
<script lang="ts">
  import type { AppShell } from "../apps/shell.svelte.ts";
  import type { Ring } from "../entry/ringState.ts";
  import { t } from "../i18n/index.ts";

  let { shell, ring, working, host = $bindable(), entryBox = $bindable(), entryHeight = $bindable(0) }: {
    shell: AppShell;
    /** What the entry field's outline says (entry/ringState.ts). */
    ring: Ring;
    /** R155: a job runs or the engine starts. */
    working: boolean;
    /** The field's box, where main.ts puts MathLive's field (App.svelte's onMount, entry.setHost). */
    host?: HTMLElement | undefined;
    /** The entry row (keyboard/Fold.svelte's swipe reads it). */
    entryBox?: HTMLDivElement | undefined;
    /** The entry row's height: a sheet rises from just above it. */
    entryHeight?: number;
  } = $props();
  let dash = $state(false);
  $effect(() => {
    if (!working) return void (dash = false);
    const id = setTimeout(() => (dash = true), 150); // as Working… (style.css .late): a job that ends sooner never shows it
    return () => clearTimeout(id);
  });
</script>

<div class="entry" class:hidden={!shell.showsEntry} data-testid="entry" data-ring={ring} data-running={dash} aria-label={t("entry.label")} bind:clientHeight={entryHeight} bind:this={entryBox}>
  {#if shell.entryLabel}<span class="entrylabel" class:asking={!!shell.prompt} data-testid="entry-label">{shell.entryLabel}</span>{/if}
  <!-- R155: one flat dash on the outline's path while a job runs (aria-hidden: the hidden status line names the job); in the
       field's box, where the unit view (units/open.ts) hides it with the field -->
  <div class="field" bind:this={host}>
    {#if dash}<svg class="rundash" data-testid="entry-dash" aria-hidden="true"><rect pathLength="100" /></svg>{/if}
  </div>
</div>

<style>
  .entry {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    padding: var(--sp-2) var(--sp-3);
    /* room for the field before MathLive has loaded, so nothing jumps */
    min-height: var(--entry-h);
    /* R53: a vertical swipe on the line folds or unfolds the keypad; the browser pans nothing vertically here */
    touch-action: pan-x;
  }
  /* (R786: ⌄ is on the bar, so the field keeps no room for it; the row stays the containing block of what sits on it) */
  .entry {
    position: relative;
  }
  .entry.hidden {
    display: none;
  }
  .entrylabel {
    color: var(--muted);
    white-space: nowrap;
  }
  .entrylabel.asking {
    color: var(--text); /* R776: a name prompt's label is the question, not a hint */
  }
  .field {
    position: relative;
    flex: 1;
    min-width: 0;
    /* R155f1: the box has the mounted field's height (--field-h) before MathLive has put the field in: an empty box was
       0 px high, and the dash, which fills it, with it. After the mount the field's own height is within a pixel of it. */
    min-height: var(--field-h);
  }
  /* R155: over the field's outline (R154), which is --ring-on wide while a job runs, with the dash on the same path:
     a rounded rectangle through the outline's middle, the field's radius less half its width. Flat --text, no gradient. */
  .rundash {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }
  .rundash rect {
    x: calc(var(--ring-on) / 2);
    y: calc(var(--ring-on) / 2);
    width: calc(100% - var(--ring-on));
    height: calc(100% - var(--ring-on));
    rx: calc(var(--radius) - var(--ring-on) / 2);
    ry: calc(var(--radius) - var(--ring-on) / 2);
    fill: none;
    stroke: var(--text);
    stroke-width: var(--ring-on);
    stroke-dasharray: var(--run-dash) var(--run-gap);
    stroke-linecap: round;
    animation: rundash var(--run-lap) linear infinite;
  }
  @keyframes rundash {
    to {
      stroke-dashoffset: -100;
    }
  }
  .entry[data-running="true"] :global(math-field) {
    --ring-w: var(--ring-on);
  }

  .entry :global(math-field) {
    display: block;
    width: 100%;
    font-size: var(--fs-entry);
    padding: var(--sp-2) var(--sp-25);
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--text);
    /* R154: the outline says what the keypad will do: --ring at rest, --shift, --alpha or --error otherwise (data-ring,
       entry/ringState.ts). Flat colour, no transition; drawn inside the box with a negative offset, so neither the box
       nor its text moves between the states. The border keeps the box's size. */
    --ring-c: var(--ring);
    --ring-w: var(--ring-rest);
    border: var(--stroke-thin) solid transparent;
    outline: var(--ring-w) solid var(--ring-c);
    outline-offset: calc(-1 * var(--ring-w));
    /* R116: MathLive's highlights as theme tokens, so they follow our look and never the system's scheme (the unit
       view's field is in .entry too): the caret in the Alpha hue; the box of the bracket that holds the cursor on
       --pick with --text on it, the selection on its own --sel with --on-sel (R274: it must not look like the box) */
    --caret-color: var(--alpha);
    --contains-highlight-background-color: var(--pick);
    --contains-highlight-color: var(--text);
    --selection-background-color: var(--sel);
    --selection-color: var(--on-sel);
  }
  .entry[data-ring="shift"] :global(math-field),
  .entry[data-ring="alpha"] :global(math-field),
  .entry[data-ring="error"] :global(math-field) {
    --ring-w: var(--ring-on);
  }
  .entry[data-ring="shift"] :global(math-field) {
    --ring-c: var(--shift);
  }
  .entry[data-ring="alpha"] :global(math-field) {
    --ring-c: var(--alpha);
  }
  .entry[data-ring="error"] :global(math-field) {
    --ring-c: var(--error);
  }
  /* reduced motion: nothing moves, so no dash; the whole outline stands in --text while the job runs */
  @media (prefers-reduced-motion: reduce) {
    .rundash rect {
      display: none;
    }
    .entry[data-running="true"] :global(math-field) {
      --ring-c: var(--text);
    }
  }
  .entry :global(math-field::part(virtual-keyboard-toggle)),
  .entry :global(math-field::part(menu-toggle)) {
    display: none;
  }
</style>
