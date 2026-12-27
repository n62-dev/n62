<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // One sheet for every list (docs/05 3.1, decisions.md "R21", R770). Every sheet is drawn in the viewport, its bottom on the
  // bar, over the history or view and the entry line (R891; only a matrix grid keeps the line, R189); the keys stay live below
  // it and drive it through App.svelte and sheetKeys.ts. A sheet taller than the room scrolls inside its box.
  // Touch is a shortcut: a tap on a row picks it, ◀ ▶ step a value, ‹ goes back a level, × closes it.
  import { t } from "../i18n/index.ts";
  import { pressFlag } from "../input/pressFlag.ts";
  import { sheetText } from "../i18n/enSheet.ts";
  import { ICONS, type IconId } from "./icons.ts";
  import { glyphIcon } from "./glyphIcons.ts";
  import MathView from "../render/Math.svelte";
  import Credits from "./Credits.svelte";
  import UncHead from "./UncHead.svelte";
  import SheetCells from "./SheetCells.svelte";
  import SheetChips from "./SheetChips.svelte";
  import SheetCrumbs from "./SheetCrumbs.svelte";
  import SheetRowEnd from "./SheetRowEnd.svelte";
  import type { MenuItem } from "../apps/types.ts";
  import { numberFace, type Row, type Sheet } from "./sheet.svelte.ts";
  import { dotsUnder, hasOptions, hasSteps, hasWrapEnd, infoKind, ROW, rowHeight, rowRole, showsReason, twoLines } from "./sheetFit.ts";
  import { builtRows, keyedById, plainRow, rowKey, sameRows } from "./sheetWindow.ts";
  import { fitRows } from "./rowFit.ts";
  import { rowSwipe } from "./rowGestures.ts";
  import { sheetHold } from "./sheetHold.ts";

  /** R157f1, R856: the home icon, the sheet's title icon and a row's glyph (the other icons are the views', in icons.ts): the
   *  bar's house (views/glyphIcons.ts, a few bytes in the start chunk with StatusLine), so the Apps sheet's Home row is the bar's. */
  const HOME = glyphIcon("home");
  /** R778: the corner button's drawn marks, the corners pulled apart (fill the screen) or together (back); in `--muted`, no fill. */
  const FILL =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5h3.5V6M6 13.5H2.5V10M13.5 2.5 9.5 6.5M2.5 13.5l4-4"/></svg>';
  const UNFILL =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 6H9.5V2.5M3 10h3.5v3.5M9.5 6.5l4-4M6.5 9.5l-4 4"/></svg>';
  const icon = (id: IconId): string => (id === "home" ? HOME : ICONS[id]);

  let {
    sheet,
    testid,
    ontap,
    onoption,
    onback,
    ongear,
    onclose,
    below = 0,
  }: {
    sheet: Sheet;
    testid: string;
    /** A row was tapped (its index in the level's full list). */
    ontap: (index: number) => void;
    /** A value button of a row was tapped (R86): the row's index and the option's id. */
    onoption: (index: number, option: string) => void;
    onback: () => void;
    /** The Settings › button in the root level's title row (R145): Settings as the next level. */
    ongear: () => void;
    onclose: () => void;
    /** The height of the entry line under the sheet, kept free under a matrix grid level only (R189, R891). */
    below?: number;
  } = $props();

  const level = $derived(sheet.level);
  /** The rows drawn so far (R132): an item at the same place with the same number stays the same row object. */
  const made = new WeakMap<MenuItem, Row>();
  const rows = $derived(sameRows(made, level.rows));
  const items = $derived(rows.map((r) => r.item));
  const columns = $derived(level.columns);
  /** The line under the list: an armed item's question (R281), the level's own note, else the highlighted item's details. */
  const note = $derived(level.said ?? items.find((x) => x.id === sheet.armed)?.confirm?.note ?? level.note?.() ?? level.current?.preview); // (R357: a refusal first)
  /** R818: the highlighted name's tag, after its details line (not after a question or a note, which are not its details). */
  const tag = $derived(note === level.current?.preview ? level.current?.tag : undefined);
  /** The palettes' normal cell height: Tmpl's templates need more than the Shift palettes' one symbol or word. */
  const normalCell = $derived(sheet.id === "rel" || sheet.id === "sym" || sheet.id === "chars" ? 46 : 58);

  let overlay: HTMLDivElement | undefined = $state();
  let panel: HTMLDivElement | undefined = $state();
  let list: HTMLDivElement | undefined = $state();
  /** A list row's and a grid cell's height: the normal one; a sheet taller than its room scrolls (R770: no fit over the keys). */
  const row = ROW;
  const cell = $derived(normalCell);

  // A search's hits (Find, R132, docs/04 3.2 E3): only the rows the room shows plus a margin are built, the rest as the
  // list is scrolled or the highlight moves down, under a spacer as tall as they are (sheetWindow.ts); keyed by item.
  const searching = $derived(level.searching);
  let room = $state(0);
  $effect(() => overlay?.scrollIntoView({ block: "nearest" })); // R1089: a column scrolled down to the keys shows the sheet (App.svelte)
  $effect(() => {
    if (!overlay || typeof ResizeObserver === "undefined") return;
    // the most the list can grow to: the overlay less the sheet's title row, preview and padding
    const ro = new ResizeObserver(() => {
      if (overlay && panel && list) room = overlay.clientHeight - (panel.offsetHeight - list.offsetHeight);
    });
    ro.observe(overlay);
    return () => ro.disconnect();
  });
  /** How far down these rows were scrolled into view (px, a page ahead). */
  let scrolled = $state.raw<{ of: readonly unknown[]; px: number }>({ of: [], px: 0 });
  const at = $derived(searching ? rows.findIndex((r) => r.index === level.highlight) : -1);
  const built = $derived(searching ? builtRows(rows.length, room, scrolled.of === rows ? scrolled.px : 0, at, row) : rows.length);
  const shown = $derived(built < rows.length ? rows.slice(0, built) : rows);
  const byId = $derived(keyedById(rows, searching));
  /** Every hit drawn is plain (Find's are): the light row, the same markup without the blocks it does not need. */
  const plain = $derived(searching && shown.every((r) => plainRow(r.item)));
  const rest = $derived(rows.slice(built).reduce((h, r, k) => h + rowHeight(row, { reason: twoLines(items, built + k), steps: hasSteps(r.item), options: hasOptions(r.item) }), 0));
  function onListScroll(): void {
    measure();
    if (!list || built >= rows.length) return;
    const px = list.scrollTop + 2 * list.clientHeight;
    if (px > (scrolled.of === rows ? scrolled.px : 0)) scrolled = { of: rows, px };
  }

  // Scroll cue (fixes finding 5): a fade at each cut edge, and the item count in the title row when not all fit.
  let cutTop = $state(false);
  let cutBottom = $state(false);
  function measure(): void {
    if (!list) return;
    cutTop = list.scrollTop > 1;
    cutBottom = list.scrollTop + list.clientHeight < list.scrollHeight - 1;
  }
  $effect(() => {
    void rows.length;
    void level;
    measure();
    if (!list || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  });
  // R703: under the WebView's text zoom a row's texts shrink until its label fits (not Find's hits: a long name ends in …)
  $effect(() => {
    void [shown, room, columns];
    if (!list || searching || columns !== undefined) return;
    const rowsList = list;
    const fit = (): void => fitRows(rowsList);
    fit();
    rowsList.dataset["textfit"] = "";
    rowsList.addEventListener("n62textzoom", fit); // A318: a new text zoom with the sheet open (keyboard/zoomWatch.ts)
    return () => rowsList.removeEventListener("n62textzoom", fit);
  });
  // a text level: ▲ ▼ page through it (Level.nudge counts the pages asked for)
  $effect(() => {
    const n = level.nudge;
    if (n === 0 || !list) return;
    list.scrollBy({ top: n * list.clientHeight * 0.8 });
    level.nudge = 0;
  });
  // the highlighted row stays in view
  $effect(() => {
    void level.highlight;
    void rows.length;
    void sheet.full; // R778: the box changed size: the picked row is brought into view again
    list?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
    measure();
  });

  /** Keep the caret in the entry line: nothing in the sheet takes focus. */
  const noFocus = (e: Event): void => e.preventDefault();
  // A sheet opened by a press fires when the finger lifts (a hold on a history row, a tap on a result), and the browser's click
  // that follows lands on whatever is now under the finger: a row of the sheet. Only a click whose press began on the sheet counts.
  let pressed = false;
  function onlyPressed(e: MouseEvent): void {
    if (!pressed) {
      e.stopPropagation();
      e.preventDefault();
    }
    pressed = false;
  }
  $effect(() => {
    void sheet;
    pressed = false;
  });
  const px = (n: number | undefined): string | undefined => (n === undefined ? undefined : `${n}px`);
  /** R813: a row whose item has `swipe` (Memory's names) slides out to the left behind the red strip and runs it (rowSwipe.ts,
   *  as a history row does); a row without one gets nothing attached. */
  function swipes(node: HTMLElement, run: (() => void) | undefined): { update(r: (() => void) | undefined): void; destroy(): void } {
    let now = run;
    const opts = { enabled: true, onswipe: () => void now?.() };
    let inner = run ? rowSwipe(node, opts) : undefined;
    return {
      update(r) {
        now = r;
        if (r && !inner) inner = rowSwipe(node, opts);
        else if (!r && inner) (inner.destroy(), (inner = undefined));
      },
      destroy: () => inner?.destroy(),
    };
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the keys drive the sheet; a tap on the history beside it closes it) -->
<div
  class="overlay"
  class:matrix={level.grid !== undefined}
  class:edits={level.grid?.editing != null}
  class:full={sheet.full}
  style:--room="{below}px"
  data-testid={testid}
  bind:this={overlay}
  onpointerdown={noFocus}
  onclick={(e) => e.target === e.currentTarget && onclose()}
>
  <!-- R778, R931: a sheet with no fixed size (sheet.fillable) fills the whole screen, keypad area included, and back; a touch
       view. The button sits in the title row, left of × (and of Settings ›); a full sheet keeps it there. -->
  {#snippet fill()}
    {#if sheet.fillable || sheet.full}<button type="button" class="fill" use:pressFlag data-sheet-full aria-pressed={sheet.full} aria-label={sheetText(sheet.full ? "sheet.unfill" : "sheet.fill")} onclick={() => (sheet.full = !sheet.full)}>{@html sheet.full ? UNFILL : FILL}</button>{/if}
  {/snippet}
  <!-- svelte-ignore a11y_interactive_supports_focus (nothing in a sheet takes focus: the caret stays in the entry line) -->
  <div class="sheet" role="menu" aria-label={level.title} data-depth={sheet.depth} bind:this={panel} onpointerdowncapture={() => (pressed = true)} onpointercancel={() => (pressed = false)} onclickcapture={onlyPressed}>
    {#if columns !== undefined}
      <!-- a grid (the palettes, R10 and R18): no title row; the title, the highlighted cell's name and × share the hint
           line. Each cell is drawn as math, no numbers; a cell picked by the key at its place shows that key in its
           corner. -->
      <div class="head">
        <span class="gtitle" data-testid="sheet-title">{sheet.path}</span>
        <span class="hint" data-testid="sheet-hint">{level.said ?? level.current?.label ?? ""}</span>
        {#if cutTop || cutBottom}<span class="count" data-testid="sheet-count">{sheetText("sheet.count", { n: String(rows.length) })}</span>{/if}
        {@render fill()}
        <button type="button" class="icon" use:pressFlag aria-label={sheetText("apps.close")} onclick={onclose}>×</button>
      </div>
      <div
        class="grid"
        data-grid={sheet.id}
        style:grid-template-columns="repeat({columns}, minmax(0, 1fr))"
        style:--cell={px(cell || normalCell)}
        bind:this={list}
        onscroll={measure}
      >
        {#each rows as r, i (r.index)}
          <button
            type="button"
            role="menuitem"
            class="cell"
            use:pressFlag
            aria-label={r.item.pick ? `${r.item.pick.legend} ${r.item.label}` : r.item.label}
            disabled={r.item.disabled}
            data-active={r.index === level.highlight}
            data-id={r.item.id}
            data-count={r.item.count ?? "row"}
            onclick={() => ontap(r.index)}
          >{#if r.item.pick}<span class="pick" data-testid="cell-key">{r.item.pick.legend}</span>{:else if level.digits}<span class="pick" data-testid="cell-digit">{(r.index % columns + 1) % 10}</span>{/if}<MathView latex={r.item.latex ?? r.item.label} label={r.item.label} /></button>
        {/each}
      </div>
    {:else}
      <div class="head">
        {#if sheet.depth > 1}<button type="button" class="icon" use:pressFlag aria-label={sheetText("sheet.back")} onclick={onback}>‹</button>{/if}
        {#if sheet.icon}<span class="ticon" aria-hidden="true">{@html icon(sheet.icon)}</span>{/if}<SheetCrumbs {sheet} />
        {#if level.filter !== ""}<span class="filter" data-testid="sheet-filter">{level.filter}</span>{/if}
        {#if (cutTop || cutBottom) && level.text === undefined && !level.grid}<span class="count" data-testid="sheet-count">{sheetText("sheet.count", { n: String(rows.length) })}</span>{/if}
        {@render fill()}
        {#if sheet.hasSettings}<button type="button" class="icon gear" use:pressFlag data-testid="sheet-gear" aria-label={t("key.settings")} onclick={ongear}><span class="pill">{t("key.settings")}<span class="more" aria-hidden="true">›</span></span></button>{/if}
        <button type="button" class="icon" use:pressFlag aria-label={sheetText("apps.close")} onclick={onclose}>×</button>
      </div>
      <SheetChips {level} />
      {#if level.grid}
        <!-- R188: a stored matrix's grid (matrixGrid.svelte.ts), its view a chunk of its own -->
        {@const G = level.grid.C}
        {#if G}<G grid={level.grid} />{/if}
      {:else if level.credits !== undefined}
        <Credits blocks={level.credits} {level} />
      {:else if level.unc !== undefined}
        <UncHead head={level.unc} {level} {ontap} />
      {:else if level.text !== undefined}
        <!-- a text to read (R87, a licence): the list's scroll and fade, no rows; ▲ ▼ page through it -->
        <div class="list doc" class:cut-top={cutTop} class:cut-bottom={cutBottom} data-testid="sheet-text" bind:this={list} onscroll={measure}>{level.text}</div>
      {:else}
      <div class="list" class:cut-top={cutTop} class:cut-bottom={cutBottom} style:--row={px(row)} bind:this={list} onscroll={onListScroll}>
        {#if level.cells !== undefined}<SheetCells rows={shown.filter((r) => r.item.cell)} columns={level.cells} highlight={level.highlight} armed={sheet.armed} {ontap} />{/if}
        {#if plain}
        {#each shown as r (rowKey(r, byId))}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (the keypad drives the rows; nothing in a sheet takes focus) -->
          <div role="menuitem" class="row" aria-label={r.item.label} data-active={r.index === level.highlight} data-id={r.item.id} data-count={r.item.count ?? "row"} style:height={px(row)} use:sheetHold={r.item.copy} onclick={() => ontap(r.index)}><span class="n"></span><span class="text"><span class="label">{r.item.label}</span></span>{#if r.item.note}<span class="note" data-testid="row-note">{r.item.note}</span>{/if}<SheetRowEnd item={r.item} index={r.index} {sheet} {onoption} /></div>
        {/each}
        {:else}
        {#each shown as r, i (rowKey(r, byId))}
          {@const steps = hasSteps(r.item)}
          {@const reason = showsReason(items, i)}
          {@const second = twoLines(items, i)}
          {@const label = (r.item.id === sheet.armed && r.item.confirm?.label) || r.item.label}
          {#if !r.item.cell}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (the keypad drives the rows; nothing in a sheet takes focus) -->
          <div
            role={rowRole(r.item)}
            aria-checked={r.item.selected === undefined ? undefined : r.item.selected}
            class="row"
            aria-label={`${r.n === undefined ? "" : r.n === 11 ? sheetText("sheet.row11") : r.n === 12 ? sheetText("sheet.row12") : numberFace(r.n)} ${label}`.trim()}
            aria-disabled={r.item.disabled ? "true" : undefined}
            data-selected={r.item.selected}
            data-armed={r.item.id === sheet.armed ? "true" : undefined}
            data-info={infoKind(r.item)}
            data-active={r.index === level.highlight}
            data-id={r.item.id}
            data-count={r.item.count ?? "row"}
            class:wrap={hasWrapEnd(r.item)}
            class:wraplabel={r.item.wrapLabel}
            class:top={r.item.top}
            style:height={hasWrapEnd(r.item) || r.item.wrapLabel ? undefined : px(rowHeight(row, { reason: second, steps, options: r.item.options !== undefined }))}
            style:min-height={hasWrapEnd(r.item) || r.item.wrapLabel ? px(rowHeight(row, { reason: second, steps, options: r.item.options !== undefined })) : undefined}
            data-swipe={r.item.swipe ? "" : undefined}
            use:swipes={r.item.swipe}
            use:sheetHold={r.item.copy}
            onclick={() => ontap(r.index)}
          >
            <span class="n">{r.n === undefined ? "" : numberFace(r.n)}</span>{#if r.item.glyph}<span class="tile" class:math={"text" in r.item.glyph} class:small={"text" in r.item.glyph && r.item.glyph.text.length > 1} data-testid="row-glyph" aria-hidden="true">{@html "icon" in r.item.glyph ? glyphIcon(r.item.glyph.icon) : r.item.glyph.text}</span>{/if}<span class="text"><span class="label">{#if r.item.latex}<MathView latex={r.item.latex} label={r.item.label} />{:else}{label}{/if}</span>{#if reason}<span class="reason">{r.item.reason}</span>{:else if r.item.hint}<span class="reason" data-testid="row-hint">{r.item.hint}</span>{:else if r.item.dots && dotsUnder(r.item)}<span class="dots under" data-testid="row-dots" aria-hidden="true">{#each r.item.dots as c}<i style:background={c}></i>{/each}</span>{/if}</span>{#if r.item.dots && !dotsUnder(r.item)}<span class="dots" data-testid="row-dots" aria-hidden="true">{#each r.item.dots as c}<i style:background={c}></i>{/each}</span>{/if}{#if r.item.note}<span class="note" data-testid="row-note">{r.item.note}</span>{/if}<SheetRowEnd item={r.item} index={r.index} {sheet} {onoption} />
          </div>
          {/if}
        {/each}
        {/if}
        {#if built < rows.length}<div class="rest" data-testid="sheet-rest" aria-hidden="true" style:height={px(rest)}></div>{/if}
        {#if rows.length === 0 && !level.typed}<p class="empty" data-testid="sheet-empty">{sheetText("sheet.noMatch")}</p>{/if}
      </div>
      {/if}
      <!-- Find (R4a): the highlighted item's details (docs/04 3.6). R1041: only a level with keepNote (Vars) draws the line empty when the row has none; the store sheet, Find and Memory draw it only with text. -->
      <!-- R1041: Vars' letter grid keeps the line's height when the picked cell has no details (a free letter), so the grid does not move -->
      {#if note}<div class="preview" class:long={level.longPreview} data-testid="find-preview" data-tag={tag}>{note}</div>{:else if level.keepNote && !level.searching}<div class="preview blank" data-testid="find-preview"></div>{/if}
      {#if level.current?.put}<button type="button" class="put" use:pressFlag data-testid="find-put" onclick={() => level.current?.put?.run()}>{level.current.put.label} ▶</button>{/if}
    {/if}
  </div>
  <!-- R891: only a matrix grid keeps the entry line's room (its cells are typed there, R189); every other sheet sits on the bar,
       over the line -->
  <div class="room"></div>
</div>

<style>
  .overlay {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--bg) 55%, transparent);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    z-index: 5;
    container-type: size; /* its box is the viewport above the keys (inset 0): the query below reads its height */
  }
  /* R189: a matrix cell is edited on the entry line: the line under the sheet is not dimmed, and a tap beside the sheet
     goes through (to the line's cursor, or a history row into the cell) instead of closing it */
  .overlay.edits {
    background: linear-gradient(to bottom, color-mix(in srgb, var(--bg) 55%, transparent) calc(100% - var(--room)), transparent 0);
    pointer-events: none;
  }
  .overlay.edits > .sheet {
    pointer-events: auto;
  }
  /* the line's room, a matrix grid's only (R189, R891): it never shrinks; the grid scrolls instead */
  .room {
    flex: 0 0 0;
    min-height: 0;
    pointer-events: none;
  }
  .overlay.matrix > .room {
    flex-basis: var(--room);
  }
  .sheet {
    position: relative;
    width: min(calc(100% - var(--sp-4)), var(--sheet-max));
    margin: var(--sp-1) var(--sp-2);
    background: var(--panel);
    border: var(--stroke) solid var(--sheet-edge); /* R840: every window's edge, the theme's accent (not Shift's orange); inner lines keep --line */
    border-radius: var(--radius-l);
    padding: var(--sp-1) var(--sp-15) var(--sp-15);
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    max-height: calc(100% - var(--sp-2));
    min-height: 0;
    flex: 0 1 auto;
  }
  /* R778: the whole screen, the keypad under it; the sheet is its box (no margin, no corners) */
  .overlay.full {
    position: fixed;
    z-index: 50;
    background: var(--panel);
  }
  .overlay.full > .sheet {
    width: 100%;
    max-width: none;
    height: 100%;
    max-height: none;
    margin: 0;
    border: 0;
    border-radius: 0;
    flex: 1 1 auto;
  }
  .overlay.full > .room {
    display: none;
  }
  /* R931: a 44 × 44 target in the 32 px title row; it reaches up over the head's and the sheet's top padding and down only
     over the head's own, so no row lies under it (R892) and the row keeps its height. Its padding centres the mark (and the
     pressed shape, drawn in the content box) on the row. */
  .fill {
    all: unset;
    flex: none;
    box-sizing: border-box;
    width: var(--touch);
    height: var(--touch);
    margin-block: calc(var(--head-h) - var(--touch) + var(--sp-05)) calc(-1 * var(--sp-05));
    padding-block: calc(var(--touch) - var(--head-h) - var(--sp-05)) var(--sp-05);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    color: var(--muted);
    opacity: 0.8;
  }
  .fill :global(svg) {
    width: var(--fill-icon);
    height: var(--fill-icon);
  }
  /* R774: a pressed button of the sheet fills with its own shape, as the bar's controls do (the Android tap box is off, style.css) */
  :is(.icon, .put, .fill, button.cell):global([data-down]) {
    background: var(--key-nav);
    border-radius: var(--radius-s);
  }
  button.fill:global([data-down]) {
    background-clip: content-box;
  }
  button.cell:global([data-down]) {
    border-radius: var(--radius);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--sp-15);
    padding: var(--sp-05) var(--sp-1) var(--sp-05) var(--sp-2);
    color: var(--muted);
    font-size: var(--fs-note);
    min-height: var(--head-h);
    flex: none;
  }
  .ticon {
    display: inline-flex;
    align-items: center;
    margin-right: calc(-1 * var(--sp-05));
  }
  .ticon :global(svg) {
    width: var(--icon-w);
    height: var(--icon-h);
  }
  .gtitle {
    white-space: nowrap;
  }
  .hint {
    flex: 1;
    min-width: 0;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .filter {
    color: var(--text);
    font-weight: 700;
    padding: var(--stroke-thin) var(--sp-15);
    border-radius: var(--radius-s);
    border: var(--stroke-thin) solid var(--line);
  }
  .count {
    white-space: nowrap;
  }
  .note {
    margin-left: var(--sp-15);
    font-size: var(--fs-caption);
    color: var(--muted);
    white-space: nowrap;
  }
  .preview {
    flex: none;
    padding: var(--sp-1) var(--sp-2) 0;
    border-top: var(--stroke-thin) solid var(--line);
    font-size: var(--fs-small);
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* R1041: no text, the height of one line of it */
  .preview.blank::before {
    content: "\00a0";
  }
  /* Find in a unit slot (R24d): the row's second job, a button under the preview */
  .put {
    flex: none;
    margin: var(--sp-05) var(--sp-2) var(--sp-1);
    padding: var(--sp-1) var(--sp-25);
    min-height: var(--head-h);
    align-self: flex-start;
    border: var(--stroke-thin) solid var(--line);
    border-radius: var(--radius-s);
    background: none;
    color: var(--text);
    font-size: var(--fs-small);
  }
  .preview.long {
    white-space: pre-line;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }
  /* a licence text (R87): plain reading type, wrapped */
  .doc {
    display: block;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    padding: var(--sp-1) var(--sp-2);
    font-size: var(--fs-small);
    line-height: 1.4;
    color: var(--text);
    min-height: var(--doc-min);
  }
  .icon {
    all: unset;
    font-size: var(--fs-input);
    line-height: 1;
    padding: var(--sp-05) var(--sp-2);
    cursor: pointer;
    color: var(--text);
    position: relative;
  }
  /* R708: × and ‹ take touches in a box at least 48 px wide and the head's height, the drawn glyph and padding unchanged: over the
     head's and the sheet's padding at the edge and the room the title leaves, less where a neighbour button stands (the fill's
     blank margin, the Settings pill). The glyph is at the head's centre: the box reaches the head's height (--head-h) from it. */
  .icon:not(.gear)::after {
    content: "";
    position: absolute;
    inset-block: calc(-1 * var(--hv, calc(var(--sp-05) + var(--stroke-thin))));
    left: calc(-1 * var(--hl, var(--sp-5)));
    right: calc(-1 * var(--hr, var(--sp-1)));
  }
  .icon:last-child {
    --hl: var(--sp-5);
    --hr: calc(var(--sp-25));
  }
  .fill + .icon:last-child {
    --hl: var(--sp-35);
  }
  /* beside the Settings pill the head is 4 px taller (the pill's 48 px target) */
  .gear + .icon:last-child {
    --hl: var(--sp-25);
    --hv: calc(var(--sp-1) + var(--stroke-thin));
  }
  .head > .icon:first-child {
    --hl: var(--sp-35);
    --hr: var(--sp-3);
  }
  /* R145, R880: the word "Settings ›" as a pill (32 px tall, outlined) in a 48 px tall target; the title gives way to it, never the
     other way round (flex: none) */
  .gear {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    box-sizing: border-box;
    min-width: var(--touch);
    height: var(--touch-big);
    margin-block: calc(-1 * var(--sp-2)); /* the head stays --head-h tall: the target reaches past its padding */
    padding: 0 var(--sp-1);
    font-size: var(--fs-body);
    white-space: nowrap;
  }
  .gear .pill {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-05);
    box-sizing: border-box;
    height: var(--head-h);
    padding: 0 var(--sp-25);
    border: var(--stroke-thin) solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--text);
  }
  .gear .more {
    color: var(--muted);
  }
  .list {
    overflow-y: auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overscroll-behavior: contain;
  }
  .list.cut-bottom {
    mask-image: linear-gradient(to bottom, var(--mask-on) calc(100% - var(--fade)), transparent);
  }
  .list.cut-top {
    mask-image: linear-gradient(to top, var(--mask-on) calc(100% - var(--fade)), transparent);
  }
  .list.cut-top.cut-bottom {
    mask-image: linear-gradient(to bottom, transparent, var(--mask-on) var(--fade), var(--mask-on) calc(100% - var(--fade)), transparent);
  }
  /* R1042: a row above the grid of cells */
  .row.top {
    order: -1;
  }
  /* a row shrinks with the room (sheetFit.ts): its height is set, the type follows it, 18 px at the normal 42 */
  .row {
    display: flex;
    gap: var(--sp-3);
    align-items: center;
    box-sizing: border-box;
    padding: 0 var(--sp-3);
    border-radius: var(--radius);
    font-size: calc(var(--row, var(--sheet-row)) * 0.4286);
    cursor: pointer;
    flex-shrink: 0;
  }
  /* R909: a row with value buttons or a value (SheetRowEnd's .end): when the label and the end do not both fit one line, the end
     wraps under the label, right-aligned, and the row grows (its height is a minimum); the label keeps its whole text */
  .row.wrap {
    flex-wrap: wrap;
    row-gap: 0;
  }
  .row.wrap > .text {
    flex: 1 0 auto;
    max-width: 100%;
  }
  /* R909: an info row (wrapLabel) shows its whole label on two lines; its height is a minimum */
  .row.wraplabel .label {
    white-space: normal;
  }
  /* R813: a row that swipes out (rowSwipe.ts): the red strip sits in it past its right edge; a drag down is the list's scroll */
  .row[data-swipe] {
    position: relative;
    touch-action: pan-y;
  }
  .row[aria-disabled="true"] {
    cursor: default;
  }
  .row[aria-disabled="true"] .label,
  .row[aria-disabled="true"] .n {
    color: var(--text-dead);
  }
  .n {
    color: var(--shift);
    font-size: var(--fs-note);
    min-width: 1ch;
  }
  /* the status line's glyph tile at row size (R84) */
  .tile {
    flex: none;
    width: var(--row-tile-w);
    height: var(--row-tile-h);
    border-radius: var(--radius-s);
    background: var(--chip-bg);
    color: var(--text);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--fs-key);
  }
  .tile.small {
    font-size: var(--fs-ui);
  }
  .tile :global(svg) {
    width: var(--icon-w);
    height: var(--icon-w);
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .reason {
    contain: inline-size; /* R909: its length is not the text's width, so it never makes the row's end wrap; it ellipsizes */
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* a family's colours (Appearance, R50e) */
  .dots {
    display: flex;
    flex: none;
    gap: var(--sp-05);
    margin: 0 calc(-1 * var(--sp-05));
  }
  .dots.under {
    margin: var(--sp-05) 0 0;
    height: var(--sp-3);
    align-items: center;
  }
  .dots i {
    width: var(--dot);
    height: var(--dot);
    border-radius: 50%;
    box-shadow: inset 0 0 0 var(--stroke-thin) var(--line);
  }
  .preview[data-tag]::after {
    content: " · " attr(data-tag);
    color: var(--shift);
    opacity: 0.7;
  }
  .grid {
    display: grid;
    gap: var(--sp-1);
    overflow-y: auto;
    min-height: 0;
  }
  button.cell {
    all: unset;
    box-sizing: border-box;
    height: var(--cell);
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    position: relative; /* clips MathLive's positioned boxes too */
    border-radius: var(--radius);
    border: var(--stroke-thin) solid var(--line);
    font-size: var(--fs-cell); /* the widest template (piecewise) fits a sixth of a phone's width */
    cursor: pointer;
  }
  /* the Shift palettes hold one symbol or word per cell: larger type in lower cells */
  .grid:is([data-grid="rel"], [data-grid="sym"], [data-grid="chars"]) button.cell {
    font-size: var(--fs-ui);
  }
  .pick {
    position: absolute;
    top: var(--sp-05);
    left: calc(var(--sp-1) + var(--stroke-thin));
    font-size: var(--fs-legend);
    line-height: 1;
    color: var(--shift);
  }
  /* The highlighted row or cell (R12b): the picked-row roles, as History's picked row: the --pick ground with a --focus
     edge. Only --text and --muted read on --pick in every theme, so the row's numbers, values and ticks (--shift
     elsewhere) turn --text on it, and a disabled row's label --muted (style.test.ts). */
  .row[data-active="true"] {
    background: var(--pick);
    box-shadow: inset var(--stroke-thick) 0 0 var(--focus);
  }
  .row[data-active="true"] :is(.n, :global(.value, .tick)),
  .row[data-active="true"] :global(:is(.step, .opt)[data-down]) {
    color: var(--text);
  }
  .row[data-active="true"][aria-disabled="true"] :is(.label, .n, :global(.value, .step)) {
    color: var(--muted);
  }
  /* R857: a reset armed by its first pick (MenuItem.confirm) reads in --error, its label and its number, highlighted or
     not (after the highlighted row's rules, which it overrides) */
  /* R877: an info row's value is --muted (SheetRowEnd's .value.info), highlighted too; a line with no value reads --muted whole */
  .row[data-active="true"] :global(.value.info),
  .row[data-info="line"] .label {
    color: var(--muted);
  }
  .row[data-armed="true"] :is(.label, .n) {
    color: var(--error);
  }
  button.cell[data-active="true"] {
    background: var(--pick);
    border-color: var(--focus);
    box-shadow: inset 0 calc(-1 * var(--stroke-thick)) 0 var(--focus);
  }
  button.cell[data-active="true"] .pick {
    color: var(--text);
  }
  /* the hits not built yet (R132): their height, so the scroll and its cues are as with every row there */
  .rest {
    flex-shrink: 0;
  }
  .empty {
    margin: var(--sp-2) var(--sp-3);
    color: var(--muted);
  }

  /* R770: on a very short screen (Plot at 372 × 560 leaves 88 px above the keys) the margins and the head's padding go, so
     the sheet keeps its title row and one whole row of the list; the highlighted row is always in view */
  @container (max-height: 120px) {
    .sheet {
      margin-block: 0;
      max-height: 100%;
      padding-top: 0;
    }
    .head {
      padding-block: 0;
    }
    .list {
      min-height: var(--row, 0);
    }
  }
</style>
