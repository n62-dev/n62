<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // R707: the bar's segment while the unit view is open (docs/05 3.2): one filled segment in the views' place, the glyph and the
  // word (the glyph alone under 400 px); a tap is Esc for the view. Its code is a chunk of its own, fetched with the unit view
  // (units/open.ts sets it in sheetChunk.units, which StatusLine.svelte draws), so the start chunk holds only that hook. Styled as the Home and slot 2
  // segments (StatusLine.svelte .ptab.cur).
  import type { Key, Layer } from "../keyboard/keyboard.ts";
  import { pressFlag } from "../input/pressFlag.ts";
  import { shellText } from "../i18n/enShell.ts";

  let { onpress }: { onpress: (key: Key, layer: Layer) => void } = $props();
  /** The Esc key of the view: a sheet over it takes the press first, as it does a key's. */
  const ESC: Key = { id: "unit-place", row: 0, col: 0, span: 1, cls: "nav", label: { primary: "" }, actions: { primary: { kind: "special", name: "esc" } } };
</script>

<span class="vtrack">
  <button type="button" use:pressFlag data-testid="unit-place" aria-label={shellText("status.units")} onclick={() => onpress(ESC, "primary")}>
    <span class="pface">
      <span class="tile math" aria-hidden="true">m/s</span>
      <span class="nm" aria-hidden="true">{shellText("status.unitsName")}</span>
    </span>
  </button>
</span>

<style>
  .vtrack {
    position: relative;
    flex: none;
    display: flex;
    padding: 0 var(--sp-05);
  }
  .vtrack::before {
    content: "";
    position: absolute;
    inset: var(--sp-05) 0;
    border-radius: calc(var(--radius-s) + var(--stroke-thin));
    pointer-events: none;
    background: var(--bar-track);
    box-shadow: inset 0 0 0 var(--stroke-thin) color-mix(in srgb, var(--line) 55%, transparent);
  }
  button {
    all: unset;
    box-sizing: border-box;
    cursor: pointer;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: var(--bar-h);
    position: relative;
    width: var(--pill-w);
    color: var(--on-key-on);
    white-space: nowrap;
  }
  .pface {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--sp-05);
    box-sizing: border-box;
    width: 100%;
    height: var(--tab-h);
    border-radius: calc(var(--radius-s) - var(--stroke-thin));
    background: var(--key-on);
    font-size: var(--fs-caption);
    font-weight: 600;
  }
  .tile {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--pill-tile-w);
    height: var(--pill-tile-h);
    color: inherit;
    font-family: "STIX Two Math", "Cambria Math", "Times New Roman", serif;
    font-style: italic;
    font-size: var(--fs-cell);
    font-weight: 400;
  }
  .nm {
    min-width: 0;
    overflow: hidden;
  }
  @media (max-width: 400px) {
    .vtrack {
      padding: 0 var(--stroke-thin);
    }
    button {
      width: var(--view-w);
    }
    .nm {
      display: none;
    }
  }
</style>
