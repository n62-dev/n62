<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // R188: a stored matrix in rows and columns (matrixGrid.svelte.ts), drawn as the Num view's table (FunctionNum.svelte:
  // the same row height, lines, right-aligned tabular digits and muted headers): the column numbers on top, the row
  // numbers on the left, each element through the Home formatter with Home's ≈ or ⚠, the highlighted cell marked. A
  // chunk of its own. The thin space of a digit group is drawn as a gap (as apps/Grouped.svelte does; not imported: it
  // would split a chunk shared with the apps, whose preload lists are in the start chunk).
  // R189: the cell edited on the entry line is marked; the parser's refusal of it shows under the table; the grid
  // leaving (the sheet closed or replaced) ends an edit, and the line that was there comes back.
  // R190: ☰ opens the grid's menu above the table, at its right (numbered 1 to 4 as a sheet's rows are; its keys are in
  // matrixGrid.svelte.ts); a tap on a row picks it.
  // G937: a tap on a cell moves the highlight there.
  import { t } from "../i18n/index.ts";
  import { findText } from "../i18n/enFind.ts";
  import type { MatrixGrid } from "./matrixGrid.svelte.ts";

  let { grid }: { grid: MatrixGrid } = $props();
  const cells = $derived(grid.cells);
  const cols = $derived(Array.from({ length: grid.cols }, (_, c) => c));
  const rows = $derived(Array.from({ length: grid.rows }, (_, r) => r));
  $effect(() => () => grid.end()); // (an effect's teardown, as onDestroy: the start chunk exports no onDestroy for this chunk)
  let box: HTMLDivElement | undefined = $state();
  // the highlighted cell stays in sight (a tall or wide matrix scrolls; R189: it is the one the line edits)
  $effect(() => {
    const at = `${grid.row + 1},${grid.col + 1}`;
    if (Array.isArray(grid.cells)) box?.querySelector(`td[data-cell="${at}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
</script>

<div class="grid" data-testid="matrix-grid" role="grid" aria-label={grid.name} bind:this={box}>
  {#if grid.menu !== null}
    <div class="menu" data-testid="matrix-menu" role="menu" aria-label={findText("matrix.menu")}>
      {#each grid.menuRows() as row, i (row.op)}
        <button type="button" role="menuitem" class="item" data-id={row.op} data-active={i === grid.menu} aria-disabled={row.reason ? "true" : undefined} aria-label="{i + 1} {row.label}" onclick={() => grid.choose(i)}><span class="n">{i + 1}</span>{row.label}</button>
      {/each}
    </div>
  {/if}
  {#if cells === "failed"}
    <p class="empty">{findText("matrix.unread")}</p>
  {:else if cells === null}
    <p class="empty">…</p>
  {:else}
    <table>
      <thead>
        <tr>
          <th class="r"></th>
          {#each cols as c (c)}<th>{c + 1}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as r (r)}
          <tr>
            <th class="r">{r + 1}</th>
            {#each cols as c (c)}
              {@const cell = cells[r * grid.cols + c]}
              {@const text = cell ? grid.text(cell) : ""}
              {@const mark = cell ? grid.mark(cell) : null}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (the arrow keys move the highlight) -->
              <td onclick={() => grid.tap(r, c)} data-cell="{r + 1},{c + 1}" data-text={text} data-active={r === grid.row && c === grid.col} data-editing={grid.editing?.row === r && grid.editing.col === c}>{#each grid.drawn(text).split("\u2009") as p, i (i)}{#if i > 0}<span class="gsep" aria-hidden="true"></span>{/if}{p}{/each}{#if mark === "⚠"}<span class="warn" data-testid="mark" title={t("mark.warn")}> ⚠</span>{:else if mark}<span class="approx" data-testid="mark" title={t("mark.approx")}> ≈</span>{/if}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
    {#if grid.refusal}<p class="refusal" role="alert" data-testid="matrix-refusal">{grid.refusal}</p>{/if}
  {/if}
</div>

<style>
  .grid {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0 var(--sp-2);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    table-layout: fixed;
  }
  th,
  td {
    height: var(--line-h);
    padding: 0 var(--sp-15);
    text-align: right;
    border-bottom: var(--stroke-thin) solid var(--line);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--fs-ui);
  }
  th {
    color: var(--muted);
    font-weight: 600;
    background: var(--bg);
  }
  th.r {
    width: var(--row-tile-w);
  }
  td[data-active="true"] {
    background: var(--pick);
    box-shadow: inset 0 calc(-1 * var(--stroke-thick)) 0 var(--focus);
  }
  .gsep {
    display: inline-block;
    width: var(--group-gap);
  }
  td[data-editing="true"] {
    box-shadow: inset 0 0 0 var(--stroke-thick) var(--focus);
  }
  .menu {
    position: sticky;
    top: 0;
    z-index: 1;
    margin-left: auto;
    display: flex;
    flex-direction: column;
    width: 70%;
    background: var(--bg);
    border: var(--stroke) solid var(--sheet-edge); /* R840: a window that pops up */
  }
  .item {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
    height: var(--line-h);
    padding: 0 var(--sp-2);
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--fs-ui);
    text-align: left;
  }
  .item[data-active="true"] {
    background: var(--pick);
  }
  .item[aria-disabled="true"] {
    color: var(--muted);
  }
  .n {
    color: var(--muted);
    min-width: 1ch;
  }
  .refusal {
    margin: var(--sp-2) 0;
    color: var(--warn);
    font-size: var(--fs-ui);
  }
  td > .warn {
    color: var(--warn);
  }
  td > .approx {
    color: var(--muted);
  }
  .empty {
    margin: var(--sp-10) auto;
    text-align: center;
    color: var(--muted);
  }
</style>
