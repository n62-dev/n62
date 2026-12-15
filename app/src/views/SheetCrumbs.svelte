<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // R875: a sheet's title path in the head (docs/05 3.1): the earlier crumbs are buttons back to their level, the last is text.
  // The sheet's lazy chunk (Sheet.svelte draws it); a tap is `Sheet.backTo`, as ◀ pressed that many times. Nothing here takes focus.
  import { pressFlag } from "../input/pressFlag.ts";
  import { sheetText } from "../i18n/enSheet.ts";
  import type { Sheet } from "./sheet.svelte.ts";

  let { sheet }: { sheet: Sheet } = $props();
  const crumbs = $derived(sheet.crumbs);
</script>

<span class="title" data-testid="sheet-title">{#each crumbs as c, i (c.depth)}{#if i > 0}<span class="sep" aria-hidden="true">{" › "}</span>{/if}{#if i < crumbs.length - 1}<button type="button" class="crumb" use:pressFlag data-depth={c.depth} aria-label={sheetText("sheet.backTo", { name: c.title })} onclick={() => sheet.backTo(c.depth)}><span>{c.title}</span></button>{:else}<span class="last">{c.title}</span>{/if}{/each}</span>

<style>
  .title {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    white-space: nowrap;
  }
  /* R875: the title's texts shrink and end in … (the box itself is not clipped, so a crumb's target may reach past the row) */
  .last,
  .crumb > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .last {
    flex: 0 1 auto;
  }
  .sep {
    flex: none;
    white-space: pre;
  }
  /* R875: a crumb is a 44 px tall target in the 32 px title row, as .fill is: it reaches up over the head's and the sheet's top
     padding and down to the head's bottom edge (the head's own padding), so no row lies under it (R892) and the head keeps its height. */
  .crumb {
    all: unset;
    flex: 0 1 auto;
    min-width: 0;
    box-sizing: border-box;
    height: var(--touch);
    margin-block: calc(var(--head-h) - var(--touch) - var(--sp-05)) calc(-1 * var(--sp-05)); /* its margin box is the head's 28 px of content */
    padding-block: calc(var(--touch) - var(--head-h)) 0; /* the text on the head's middle line */
    padding-inline: var(--sp-05);
    display: flex;
    align-items: center;
    cursor: pointer;
    color: var(--text);
  }
  .crumb > span {
    text-decoration: underline;
    text-decoration-color: var(--line);
    text-underline-offset: var(--sp-05);
  }
  .crumb:global([data-down]) > span {
    color: var(--shift);
  }
</style>
