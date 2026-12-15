<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- R36, R940: the picked history row's why line, one line for its mark and its σ (docs/05 3.3). A pick draws no buttons since
     R940 (owner, 2026-11-28): Store ▶ is Shift + ᴇ, Copy Shift + Select, Copy as › ☰ 5. Drawn only while a row is picked, so it
     loads with the clipboard code (appLoaders.ts), not in the start chunk (R147). R3: on an empty line, or with the keypad
     folded, the line lies on the entry line's bottom edge, so neither the history nor the keypad moves; with text on the line it
     stands above the line in the flow. -->
<script lang="ts">
  import type { ClipActions } from "../clipboard/actions.svelte.ts";
  import type { EntryController } from "../entry/controller.ts";
  import type { HistoryItem } from "../state/session.svelte.ts";

  let { clip, entry, row, folded = false }: {
    clip: ClipActions;
    entry: EntryController;
    row: HistoryItem;
    /** The keypad is folded (R53): the line lies over the entry line's bottom edge. */
    folded?: boolean;
  } = $props();

  const why = $derived(clip.rowWhy(row));
  /** Over the empty entry line (R3), else above it (a tap can pick a row while the line has text; ▲ cannot). Read when
   *  the pick starts or moves (entry.value is not reactive): a key that types drops the pick, so the line cannot
   *  change under the why line. */
  const over = $derived((void row, folded || entry.empty));
</script>

{#if why}
  <div class="rowslot" class:over>
    <div class="rowwhy" data-testid="row-why">{why}</div>
  </div>
{/if}

<style>
  /* the entry line is the screen's last row in the flow, so bottom 0 is its bottom edge; a long why line rises over the
     history's foot */
  .rowslot.over {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 4;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    background: var(--bg);
  }
  .rowwhy {
    padding: var(--sp-05) var(--sp-3) 0;
    font-size: var(--fs-note);
    color: var(--muted);
    /* wraps: the σ part (R40f1) comes last and must not be cut off at phone width */
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>
