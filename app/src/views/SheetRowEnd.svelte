<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // R952: what follows a sheet row's label (split from Sheet.svelte): the value buttons (R86), ◀ ▶ (R21a), the value, the ✓ and the ›.
  // Its one wrapper, .end, is the row's flex child that wraps under the label (R909). The highlighted and disabled row's colours for these
  // classes are Sheet.svelte's (:global there, written once). Nothing here takes focus.
  import { pressFlag } from "../input/pressFlag.ts";
  import { sheetText } from "../i18n/enSheet.ts";
  import type { MenuItem } from "../apps/types.ts";
  import type { Sheet } from "./sheet.svelte.ts";
  import { hasSteps, isInfo } from "./sheetFit.ts";

  let {
    item,
    index,
    sheet,
    onoption,
  }: {
    item: MenuItem;
    /** The row's index in the level's full list. */
    index: number;
    sheet: Sheet;
    /** A value button of the row was tapped (R86): the row's index and the option's id. */
    onoption: (index: number, option: string) => void;
  } = $props();

  /** R818: a name's tag beside its value (CSS draws it, so the value's text stays as it was); not where it repeats the value (a function's). */
  const tag = $derived(item.tag === item.value ? undefined : item.tag);
  const steps = $derived(hasSteps(item));
  /** R877: an info row's value is muted (orange: a value you change). */
  const info = $derived(isInfo(item));
</script>

<span class="end">{#if item.options}<span class="seg" class:dense={item.denseOptions} data-testid="row-options">{#each item.options as o (o.id)}<button type="button" class="opt" use:pressFlag data-option={o.id} aria-label={o.spoken} aria-pressed={o.selected} disabled={item.disabled || o.disabled} onclick={(e) => { e.stopPropagation(); onoption(index, o.id); }}>{o.label}</button>{/each}</span>{/if}{#if steps}<button type="button" class="step" use:pressFlag data-testid="step-down" aria-label={sheetText("sheet.stepDown")} disabled={item.disabled} onclick={(e) => { e.stopPropagation(); sheet.adjustAt(index, -1); }}>◀</button>{/if}{#if item.value !== undefined}<span class="value" class:info data-testid="sheet-value" data-tag={tag}>{item.value}</span>{/if}{#if steps}<button type="button" class="step" use:pressFlag data-testid="step-up" aria-label={sheetText("sheet.stepUp")} disabled={item.disabled} onclick={(e) => { e.stopPropagation(); sheet.adjustAt(index, 1); }}>▶</button>{/if}{#if item.selected !== undefined}{#if item.kind === "switch"}<span class="switch" data-testid="row-switch" data-on={item.selected} aria-hidden="true"></span>{:else if item.kind === "box"}<span class="box" data-testid="row-box" data-on={item.selected} aria-hidden="true">{item.selected ? "✓" : ""}</span>{:else}<span class="tick" aria-hidden="true">{item.selected ? "✓" : ""}</span>{/if}{/if}{#if item.submenu || item.opens}<span class="more" aria-hidden="true">›</span>{/if}</span>

<style>
  /* R909: the row's end as one box, so ◀ value ▶ and the buttons wrap together (Sheet.svelte's .row.wrap) */
  .end {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--sp-3);
    margin-left: auto;
  }
  .end:empty {
    display: none;
  }
  .value {
    color: var(--shift);
    font-size: var(--fs-value);
    white-space: nowrap;
  }
  /* R818: what a name holds, before its value in the value's colour (a pseudo-element: no text of its own), a caption size */
  .value[data-tag]::before {
    content: attr(data-tag) " ";
    font-size: var(--fs-caption);
    opacity: 0.7;
  }
  .value.info {
    color: var(--muted);
  }
  :global(.row[aria-disabled="true"]) .value {
    color: var(--text-dead);
  }
  /* ◀ ▶ beside a value, for the thumb (R21a): at least 44 × 44 px */
  .step {
    all: unset;
    box-sizing: border-box;
    flex: none;
    width: var(--touch);
    height: var(--touch);
    margin: 0 calc(-1 * var(--sp-2));
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--fs-ui);
    color: var(--muted);
    cursor: pointer;
  }
  .step:global([data-down]) {
    color: var(--shift);
  }
  .step:disabled {
    color: var(--text-dead);
    cursor: default;
  }
  /* a button per value (R86): the current one marked, each at least 44 × 44 px */
  .seg {
    display: flex;
    flex: none;
    border: var(--stroke-thin) solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
    margin-right: calc(-1 * var(--sp-1));
  }
  .opt {
    all: unset;
    box-sizing: border-box;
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
  }
  /* R876: Uncertainty's three words (σ on tap, Muted, Rounded; `denseOptions`) beside a label at 360 px: tighter buttons, so the label fits; no other row has them */
  .seg.dense .opt {
    padding: 0 var(--sp-1);
    font-size: var(--fs-small);
  }
  .opt + .opt {
    border-left: var(--stroke-thin) solid var(--line);
  }
  .opt[aria-pressed="true"] {
    background: var(--chip-bg);
    color: var(--text);
    font-weight: 700;
  }
  .opt:global([data-down]) {
    color: var(--shift);
  }
  .opt:disabled {
    color: var(--text-dead);
    cursor: default;
  }
  .tick {
    color: var(--shift);
    min-width: 1ch;
  }
  /* R877: a switch drawn in both states, track and knob (the whole row toggles; this is only the picture). Off: an outline in --muted,
     the knob at the left; on: --key-on filled, the knob --on-key-on at the right. Each state's edge is at least 3:1 on --panel and --pick. */
  .switch {
    flex: none;
    box-sizing: border-box;
    position: relative;
    width: var(--switch-w);
    height: var(--switch-h);
    border-radius: var(--switch-h);
    border: var(--stroke) solid var(--muted);
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 50%;
    left: var(--sp-05);
    width: var(--switch-knob);
    height: var(--switch-knob);
    margin-top: calc(var(--switch-knob) / -2);
    border-radius: 50%;
    background: var(--muted);
  }
  .switch[data-on="true"] {
    background: var(--key-on);
    border-color: var(--key-on);
  }
  .switch[data-on="true"]::after {
    left: calc(100% - var(--switch-knob) - var(--sp-05));
    background: var(--on-key-on);
  }
  /* R877: a box for one of several that may be on: empty, or --key-on filled with a ✓ */
  .box {
    flex: none;
    box-sizing: border-box;
    width: var(--box-size);
    height: var(--box-size);
    border-radius: var(--radius-s);
    border: var(--stroke) solid var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--fs-note);
    line-height: 1;
    color: var(--on-key-on);
  }
  .box[data-on="true"] {
    background: var(--key-on);
    border-color: var(--key-on);
  }
  .more {
    color: var(--muted);
    font-size: var(--fs-key);
  }
</style>
