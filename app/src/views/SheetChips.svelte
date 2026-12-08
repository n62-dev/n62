<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // R819: the filter chips under the title row of Vars and Memory: one line that scrolls sideways when it is wider than the sheet;
  // the chosen chip is drawn as the sheet's picked state (a value button's, as in Sheet.svelte). Nothing here takes focus.
  import { pressFlag } from "../input/pressFlag.ts";
  import type { Level } from "./sheet.svelte.ts";

  let { level }: { level: Level } = $props();
  const chips = $derived(level.chips?.() ?? []);
</script>

{#if chips.length}
  <div class="chips" role="group" data-testid="sheet-chips">
    {#each chips as c (c.id)}
      <button type="button" class="chip" use:pressFlag data-chip={c.id || "all"} aria-label={c.spoken} aria-pressed={c.id === level.chosen} onclick={() => level.pickChip(c.id)}>{c.label}</button>
    {/each}
  </div>
{/if}

<style>
  .chips {
    display: flex;
    flex: none;
    gap: var(--sp-1);
    padding: 0 var(--sp-2) var(--sp-1);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .chip {
    all: unset;
    box-sizing: border-box;
    flex: none;
    min-width: var(--touch);
    height: var(--touch);
    padding: 0 var(--sp-2);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--fs-note);
    color: var(--muted);
    white-space: nowrap;
    cursor: pointer;
    border: var(--stroke-thin) solid var(--line);
    border-radius: var(--radius);
  }
  .chip[aria-pressed="true"] {
    background: var(--chip-bg);
    color: var(--text);
    font-weight: 700;
  }
  .chip:global([data-down]) {
    color: var(--shift);
  }
</style>
