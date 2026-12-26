<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // Num view: x and the functions that are on. One engine call per screen (FunctionApp.refreshNum);
  // numbers through the Home formatter. ▲▼ (or a swipe, or the wheel) scroll by rows; the menu sets start and step.
  // A long press on a cell copies it (R897): a value in full (as Copy table reads it), an x as it is.
  import { t } from "../../i18n/index.ts";
  import { numText } from "../../i18n/enNum.ts";
  import { curveColors, type FunctionApp } from "./app.svelte.ts";
  import { numNotes } from "./cells.ts";
  import { longpress } from "../longpress.ts";
  import Grouped from "../Grouped.svelte";

  let { app }: { app: FunctionApp } = $props();

  let box: HTMLElement | undefined = $state();
  const ROW_PX = 34;
  const whys = $derived(numNotes(app.numSlots, app.numCache, app.compiled, app.reads));
  $effect(() => {
    if (!box) return;
    const ro = new ResizeObserver(() => {
      if (box) app.setNumRows(Math.max(3, Math.floor((box.clientHeight - ROW_PX) / ROW_PX)));
    });
    ro.observe(box);
    return () => ro.disconnect();
  });

  // R257: the angle mode changed while Num is open: the rows are asked again at once (refreshNum's signature holds
  // the angle and drops the old cells). The first run on opening asks nothing new (one call per key, FunctionApp.single).
  // In a microtask, so the angle stays this effect's only dependency (no `untrack`: it would grow the start chunk).
  $effect(() => {
    void app.angle;
    queueMicrotask(() => void app.refreshNum());
  });

  let touchY: number | undefined;
  function wheel(e: WheelEvent): void {
    e.preventDefault();
    app.scrollNum(e.deltaY > 0 ? 3 : -3);
  }
  function touchMove(e: TouchEvent): void {
    const y = e.touches[0]?.clientY;
    if (touchY === undefined || y === undefined) return;
    const rows = Math.trunc((touchY - y) / ROW_PX);
    if (rows !== 0) {
      app.scrollNum(rows);
      touchY = y;
    }
  }
</script>

<div class="num" role="grid" tabindex="-1" bind:this={box} onwheel={wheel} ontouchstart={(e) => (touchY = e.touches[0]?.clientY)} ontouchmove={touchMove}>
  {#if app.numSlots.length === 0}
    <p class="empty">{numText("num.empty")}</p>
  {:else}
    <table data-testid="num-table">
      <thead>
        <tr>
          <th>x</th>
          {#each app.numSlots as s (s)}<th style:color={curveColors()[s]}>{app.slots.names[s]}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each app.numXs as x, r (r)}
          <tr>
            <td class="x" data-x={x} use:longpress={() => void app.copyNumCell(r)}><Grouped text={app.drawn(app.fmtX(x))} /></td>
            {#each app.numSlots as s, c (s)}
              {@const cell = app.numCell(r, c)}
              <td data-text={cell ? app.fmt(cell) : ""} use:longpress={cell?.ok ? () => void app.copyNumCell(r, c) : undefined}><Grouped text={app.drawn(app.fmt(cell))} />{#if app.warned(cell)}<span class="warn" data-testid="mark" title={t("mark.warn")}> ⚠</span>{/if}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</div>
{#if whys.length > 0}<p class="why" data-testid="num-notes">{#each whys as n (n)}<span>{n}</span>{/each}</p>{/if}

<style>
  .why {
    margin: 0;
    padding: var(--sp-15) var(--sp-3);
    border-top: var(--stroke-thin) solid var(--line);
    font-size: var(--fs-small);
    color: var(--muted);
  }
  .why span {
    display: block;
  }
  td > .warn {
    color: var(--warn);
  }
  .num {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    padding: 0 var(--sp-2);
    touch-action: none;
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
  td.x {
    color: var(--muted);
  }
  .empty {
    margin: var(--sp-10) auto;
    text-align: center;
    color: var(--muted);
  }
</style>
