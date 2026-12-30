<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  import { tick } from "svelte";
  import { t } from "../i18n/index.ts";
  import { CAS_SOFT_BUDGET_MS } from "../calc/port.ts";
  import Math from "../render/Math.svelte";
  import { mathlive } from "../render/mathlive.svelte.ts";
  import { MAX_DRAWN_LATEX } from "../render/longResult.ts";
  import { typedName } from "../render/home.ts";
  import { spokenAns } from "../entry/macros.ts";
  import { markText, noDigit as hasNoDigit } from "../state/fmtModes.ts";
  import { drawnInput, rowTap, type PickPart } from "../state/pickRows.ts";
  import { edgeFade } from "./edgeFade.ts";
  import { rowHold, rowSwipe } from "./rowGestures.ts";
  import type { MarkInfo } from "../engine/format.ts";
  import type { Drawn } from "../state/fmtModes.ts";
  import type { AngleUnit } from "../calc/port.ts";
  import type { HistoryItem, MarkStyle, UsedValue } from "../state/session.svelte.ts";

  let {
    items,
    display,
    input = (item) => item.latex,
    mark,
    sigma = () => null,
    reason = () => null,
    marks = "reason",
    angle = "rad",
    wordTag = () => null,
    units = false,
    decimalComma = false,
    onrecall,
    oninsert,
    onpick,
    onturn,
    oncancel,
    onhold,
    onswipe,
    undo = null,
    onundo,
    selected = null,
    part = "row",
    engineState,
    historyRead,
  }: {
    /** R860: the view's stored history is read; the mark and the hint of an empty view wait for it (no flash before the rows). */
    historyRead?: boolean;
    /** R133: while the engine starts only the newest FIRST_PAINT rows are drawn (their cost is on the main thread the
     *  start needs); a frame after it is ready or failed the page grows to PAGE. */
    engineState: "starting" | "ready" | "failed";
    items: HistoryItem[];
    /** P4: the row picked with Up from an empty entry line (index into items), or null. */
    selected?: number | null;
    /** R832: what the picked row has lit: the whole row, its input or its result. */
    part?: PickPart;
    display: (item: HistoryItem) => Drawn;
    /** The input as drawn (R100: `;` for its argument commas in comma mode); by default as stored. */
    input?: (item: HistoryItem) => string;
    /** The `=` / `≈` / `⚠ n` before a number result (docs/04 2.4); null for a non-number. */
    mark: (item: HistoryItem) => MarkInfo | null;
    /** R40: the σ line a tap on the row shows (a constant's σ limits its digits); null or undefined: a tap shows
     *  nothing (its code rides in the tidy chunk, Session.sigma). */
    sigma?: (item: HistoryItem) => string | null | undefined;
    /** R124: the reason line under a ⚠ row (Settings › Numbers › Marks); null: none; "": its text is not in yet (the
     *  line's place is kept, Session.reason). */
    reason?: (item: HistoryItem) => string | null;
    /** R124: how the marks are drawn: Muted, ⚠ coloured, ⚠ + reason. */
    marks?: MarkStyle;
    /** R265: the angle mode on show: a row that reads the angle and ran in the other carries its mode as a small tag. */
    angle?: AngleUnit;
    /** R552: the tag ("8s", "64u") of a row whose word op ran in another word than the one in force, else null (Session.wordTag). */
    wordTag?: (item: HistoryItem) => string | null;
    /** R1008f1: the rows are Units' own list, so a dropped unit's note does not name Home. */
    units?: boolean;
    /** The decimal mark setting (R57): "Ans, 12345" reads a comma group in point mode (R836). */
    decimalComma?: boolean;
    /** A second tap on the picked row's entry puts it back on the line, with the values of its chips (R147). */
    onrecall: (item: HistoryItem) => void;
    /** L5: a second tap on the picked row's result puts it on the entry line at the cursor, as a chip (docs/04 2.8, R147). */
    oninsert: (item: HistoryItem) => void;
    /** R147 (the G2's way), R832: a first tap on a row picks it (its index into items), lighting its input, its result or, anywhere
     *  else on it, the whole row (`part`), as ▲ does for the whole row; a tap that drops the pick, or on the history's empty part,
     *  gives null. */
    onpick: (index: number | null, part?: PickPart) => void;
    /** G930: run a row tap in its turn: behind keys that wait for code (after a restart, the code the tap itself needs) it
     *  waits with them, so a later key never overtakes it and an earlier one never drops its pick (R8; R917: behind the unit
     *  view's load too, which takes the line as it was). A waiting tap whose
     *  turn finds a unit pad or a name prompt up is dropped: a tap under those layers is dead (R918, R921f1). */
    onturn: (run: () => void) => void;
    oncancel: () => void;
    /** R276: a hold (500 ms) on a finished row's input (`latex`: as drawn) or result copies that part (docs/04 2.6). */
    onhold?: (item: HistoryItem, part: "input" | "result", latex: string) => void;
    /** R276: a swipe left or right slid the row out, or R834's ✕ was tapped: delete it (R98's path, so the Undo note row comes);
     *  false: nothing was deleted, the row comes back. Without it a row has no ✕. */
    onswipe?: (item: HistoryItem, x?: boolean) => Promise<boolean>;
    /** R98: what the last Clear history or Delete took, while Undo can bring it back: one note row, a tap on it undoes. */
    undo?: "clear" | "delete" | null;
    onundo?: () => void;
  } = $props();

  // R276: a hold on the input or the result copies it (apps/longpress.ts swallows the click after the lift, so a hold
  // never picks); a swipe deletes the row (rowSwipe.ts, which swallows a drag's click too). Both come lazily (rowGestures.ts).
  /** The hold of a part: a finished row's (a running one has nothing to copy yet; a result's button exists only on a finished row). */
  const hold = (item: HistoryItem, of: "input" | "result", latex: string): (() => void) | undefined =>
    onhold && item.status !== "pending" ? () => onhold(item, of, latex) : undefined;
  // R832: the whole row takes the tap and reads where it landed (its `.in`, its `.result`, else the row): the first tap lights that
  // part, the next acts on it, moves the light or drops the pick (rowTap). A scroll drag never reaches here: the browser cancels the
  // pointer and sends no click. A hold on the rest of the row picks nothing (rowSwipe.ts swallows its click).
  function tapRowBody(e: MouseEvent, item: HistoryItem): void {
    const target = e.target as Element;
    if (target.closest(".reason")) {
      reasonOpen = reasonOpen === item.id ? null : item.id; // R124: the line's text opens, nothing is picked
      return;
    }
    if (target.closest("button.cancel")) return; // Cancel keeps its own tap (D3)
    // R859: the parts are the row's lines, full width: the input's line (its box's height) is the input, the result's line or lines
    // (the mark included) the result; the padding between and around the lines, the extra lines and an error's message are the row
    // (a keyboard click on a button, with no point, is that button's part). R1032: a line is its content box, as a scroller's
    // padding for its ink reaches over the next line (a tap there is not that line's)
    const row = e.currentTarget as Element;
    const key = e.detail === 0;
    const box = row.getBoundingClientRect();
    if (!key && (e.clientY < box.top || e.clientY > box.bottom)) return;
    const onLine = (sel: string): boolean => {
      const el = row.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return e.clientY >= r.top + parseFloat(s.paddingTop) && e.clientY <= r.bottom - parseFloat(s.paddingBottom);
    };
    const tapped: PickPart = (key && target.closest(".in")) || onLine(".in") ? "input" : target.closest(".result") || onLine(".out:has(.result)") ? "result" : "row";
    onturn(() => {
      if (item.app) return oninsert(item); // R368: an app's row is never picked: a tap puts its answer on the line, as To Home does
      const at = items.indexOf(item); // its place when the turn comes
      if (at < 0) return; // the row or its list has gone
      const next = rowTap(selected, part, at, tapped);
      if (next === "pick") {
        if (at !== selected) sigmaOpen = sigma(item) ? item.id : null; // R40: the picking tap shows the σ line (a move of the light keeps it as it is)
        onpick(at, tapped);
        return;
      }
      sigmaOpen = null; // R40: the tap that acts or drops the pick hides the σ line
      if (next === "act") (tapped === "input" ? onrecall : oninsert)(item);
      else onpick(null);
    });
  }
  /** A press on a row's button keeps the entry line's focus. */
  const noFocus = (e: Event): void => e.preventDefault();
  /** R834: a tap on a row's ✕ deletes it as a swipe does (R98's path: the Undo note row comes); it never reaches the row's own tap (no
   *  pick, no copy). the second argument says it is the ✕, which App counts as `row.x` (R70). */
  function removeRow(e: MouseEvent, item: HistoryItem): void {
    e.stopPropagation();
    void onswipe?.(item, true);
  }
  /** R147: a tap on the history outside every row (its empty part) drops the pick. */
  function tapHistory(e: MouseEvent): void {
    if (!(e.target as Element).closest(".item")) onpick(null);
  }

  // R40, R832: the tap that picks a row with a σ line shows it, the tap that drops the pick hides it (tapRowBody)
  let sigmaOpen = $state<number | null>(null);
  // R124: a tap on a ⚠ row's reason line shows its full text (it wraps); a second tap ellipses it again
  let reasonOpen = $state<number | null>(null);

  /** R63: a unit row draws its request with the units in it (the line itself, recalled, has none: Home has no units). */
  const drawn = (item: HistoryItem): string => drawnInput(item, input);
  /** R836: the input read aloud: where it holds the value Ans had, "Ans, 5" (the name and the value); else its LaTeX, as Math reads it. */
  const spokenIn = (item: HistoryItem): string => spokenAns(drawn(item), (v) => t("history.ansValue").replace("{value}", v), decimalComma);
  // F28: the stored values a CAS result read, in one muted line: at most three names, then "+n". When all come from
  // one view it is said once at the end; otherwise after each name. Each name as typed (R260: β, not beta_).
  const USES_SHOWN = 3;
  const viewText = (v: UsedValue["view"]): string => t(v === "home" ? "history.usesHome" : v === "units" ? "history.usesUnits" : "history.usesCas");
  function usesLine(uses: UsedValue[]): string {
    const once = uses.every((u) => u.view === uses[0]?.view);
    const names = uses.slice(0, USES_SHOWN).map((u) => `${typedName(u.name)} = ${u.preview}${once ? "" : ` (${viewText(u.view)})`}`).join(", ");
    const more = uses.length > USES_SHOWN ? ` +${uses.length - USES_SHOWN}` : "";
    return `${names}${more}${once ? ` · ${viewText(uses[0]!.view)}` : ""}`;
  }

  let scroller: HTMLElement | undefined = $state();

  // Only the newest entries are drawn (layout and MathLive markup cost grow with every drawn item, which
  // slowed both the engine start and Enter with a full history). Scrolling to the top draws earlier ones.
  const PAGE = 20;
  /** R133 (F172): the rows drawn while the engine starts (the start pays for the rows drawn, by their content). */
  const FIRST_PAINT = 5;
  // Mounted with the engine already up (back from an app): the full page at once.
  // svelte-ignore state_referenced_locally (the start state only; the effect below moves it on)
  let shownCount = $state(engineState === "starting" ? FIRST_PAINT : PAGE);
  const full = $derived(shownCount >= PAGE);
  $effect(() => {
    if (engineState === "starting" || full) return;
    const frame = requestAnimationFrame(() => (shownCount = PAGE));
    return () => cancelAnimationFrame(frame);
  });
  const shown = $derived(items.length > shownCount ? items.slice(items.length - shownCount) : items);
  let sentinel: HTMLElement | undefined = $state();
  $effect(() => {
    if (!sentinel || !scroller || !full) return; // the first rows only: the sentinel waits for the page (R133)
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void showEarlier();
      },
      { root: scroller },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  });
  async function showEarlier(): Promise<void> {
    if (!scroller || shownCount >= items.length) return;
    const before = scroller.scrollHeight - scroller.scrollTop;
    shownCount += PAGE;
    await tick();
    scroller.scrollTop = scroller.scrollHeight - before; // keep what the user was looking at in place
  }

  // Keep the newest entry in view.
  $effect(() => {
    void items.length;
    void items.at(-1)?.status;
    void undo; // the note (R98) is the last row
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  });

  // R1103 (F683): a history at its end stays at its end when its box shrinks (the line grows, Back brings the keys back, a turn) or
  // a drawn row grows (MathLive's markup after a restart); a picked row that was in view stays in view. A size change scrolls nothing
  // itself, so `atEnd` is what the last scroll left; only a move up ends it (rows can grow before our own scroll's event is in), and
  // not a clamp: that lands at the end of the box `resized` last saw (a fold, then Back before the fold's scroll event).
  let atEnd = true;
  let lastTop = 0;
  let height = 0;
  function scrolled(): void {
    const { scrollTop, scrollHeight, clientHeight } = scroller!;
    if (scrollHeight - clientHeight - scrollTop < 2) atEnd = true;
    else if (scrollTop < lastTop && scrollTop < scrollHeight - height - 1) atEnd = false;
    lastTop = scrollTop;
  }
  function resized(): void {
    if (!scroller) return;
    const was = height;
    height = scroller.clientHeight;
    const row = scroller.querySelector('[data-selected="true"]');
    const box = scroller.getBoundingClientRect();
    const pick = row?.getBoundingClientRect();
    const inView = !!pick && pick.bottom > box.top && pick.top - box.top < was; // (before the scroll to the end moves it)
    // (under 2 px is the end still: a first digit makes the line 1 px higher, and a plain digit scrolls nothing)
    if (atEnd && scroller.scrollHeight - height - scroller.scrollTop >= 2) scroller.scrollTop = scroller.scrollHeight;
    if (inView) row!.scrollIntoView({ block: "nearest" });
  }
  const sizes = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(resized);
  /** The history's box and each row, under the one observer (R1103). */
  function sized(node: Element): { destroy: () => void } {
    sizes?.observe(node);
    return { destroy: () => sizes?.unobserve(node) };
  }

  // Keep the picked row in view (drawing earlier rows first if it is above the drawn page).
  $effect(() => {
    if (selected === null || !scroller) return;
    if (selected < items.length - shownCount) shownCount = items.length - selected;
    void tick().then(() => scroller?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: "nearest" }));
  });

  // A running row is as high as a one-line result: an invisible "0" drawn as a result is (MathLive's line box is
  // 0.4 px higher than a text line, so no CSS number would match). Made once, not per Enter (renderStats).
  const strut = $derived(mathlive.mod?.convertLatexToMarkup("0") ?? "0");

  // After CAS_SOFT_BUDGET_MS a running job gets a prominent Cancel (D3).
  let now = $state(performance.now());
  $effect(() => {
    if (items.at(-1)?.status !== "pending") return; // only the newest entry can be running
    const timer = setInterval(() => (now = performance.now()), 500);
    return () => clearInterval(timer);
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (R147: a tap on the empty part drops a pick; Esc does it by keys) -->
<section class="history" aria-label={t("history.label")} data-marks={marks} bind:this={scroller} use:sized onscroll={scrolled} onclick={tapHistory}>
  {#if items.length === 0 && historyRead}
    <!-- R157: the faint N62 mark, decoration only; R924 (owner, 2026-11-23): it takes no tap (the credits are N62 then Enter).
         R860: also above an Undo note, which stays the last row; .empty is its room, the space left up to --mark-h -->
    <div class="empty">
      <div class="faint" aria-hidden="true"></div>
    </div>
    <p>{t("history.empty")}</p>
  {/if}
  {#if items.length > shown.length}
    <div class="earlier" bind:this={sentinel} aria-hidden="true"></div>
  {/if}
  {#each shown as item, k (item.id)}
    {#if item.status === "note"}
      <div class="item note" use:sized data-status="note" data-testid="safe-start" role="status">{item.text}</div>
    {:else}
    {@const r = reason(item)}
    {@const at = k + items.length - shown.length}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (R40: the σ line is a touch extra; a picked row's why-line, R36, serves the keys) -->
    <article class="item" use:sized data-status={item.status} data-count={item.app && (item.app.kind === "solve" ? "solve-row" : "plot-row")}
      use:rowSwipe={{ enabled: onswipe !== undefined && item.status !== "pending", onswipe: () => onswipe?.(item) ?? false }}
      onclick={(e) => tapRowBody(e, item)}
      oncontextmenu={(e) => e.preventDefault()}
      data-alt={at % 2 === 1 ? "true" : undefined}
      data-selected={at === selected ? "true" : undefined}
      data-part={at === selected ? part : undefined}>
      {#if onswipe && item.status !== "pending"}
        <!-- R834: the visible delete (the blind use ☰ Delete, R830: aria-hidden, out of the focus order); a swipe or hold that starts here is the row's; R368: its tap counts as a button, never as the app row's (screen:solve-row) -->
        <button type="button" class="rowx" data-count="button" aria-hidden="true" tabindex="-1" onpointerdown={noFocus} onclick={(e) => removeRow(e, item)}>✕</button>
      {/if}
      <button type="button" class="in" title={t("history.recall")} use:edgeFade use:rowHold={hold(item, "input", drawn(item))} onpointerdown={noFocus}>
        <Math latex={drawn(item)} label={spokenIn(item)} products />
      </button>
      <div class="out" data-testid="result" use:edgeFade={item.status}>
        {#if item.status === "pending"}
          <span class="strut" aria-hidden="true">{@html strut}</span>
          <span class="working late">{t("history.working")}</span>
          <button type="button" class="cancel late" class:prominent={now - item.startedAt > CAS_SOFT_BUDGET_MS} onclick={oncancel}>
            {t("history.cancel")}
          </button>
        {:else if item.status === "cancelled"}
          <span class="note">{t("history.cancelled")}</span>
        {:else if item.status === "error"}
          <span class="error" role="alert">{item.text}</span>
        {:else}
          {@const d = display(item)}
          {@const m = mark(item)}
          {@const noDigit = hasNoDigit(m)}
          {#if item.readsAngle && item.angle && item.angle !== angle}<span class="angle" data-testid="row-angle">{item.angle.toUpperCase()}</span>{/if}
          {@const wt = wordTag(item)}
          {#if wt}<span class="angle" data-testid="row-word">{wt}</span>{/if}
          {#if m}<span class="mark" data-mark={m.mark} data-testid="mark" title={t(`mark.${m.mark === "=" ? "exact" : m.mark === "≈" ? "approx" : "warn"}`)}>{noDigit ? t("mark.noDigit") : markText(m)}</span>{/if}
          <!-- R158: a plain number: its groups, each unbreakable, wrap at a gap when the row is too narrow for the whole; the mark stays beside the first line -->
          {@const wrapped = !!d.wrap && !noDigit && d.latex.length <= MAX_DRAWN_LATEX}
          <button type="button" class="result" class:wrapped data-text={d.latex.length > MAX_DRAWN_LATEX ? "" : d.text} title={t("history.insert")}
            use:rowHold={hold(item, "result", d.latex)} onpointerdown={noFocus}>
            {#if !noDigit}<Math latex={d.latex} pieces={wrapped ? d.wrap : undefined} gap={wrapped && d.gap === true} size={d.text.length} />{/if}
          </button>
        {/if}
      </div>
      {#if r !== null}<div class="reason" data-testid="mark-reason" data-open={reasonOpen === item.id}>{r || "\u00a0"}</div>{/if}
      <!-- the muted lines under a row, in this order: its σ (R40), the stored values it read, a reset setting, the unit's names, a dropped unit, the angle note -->
      {#each [
        [sigmaOpen === item.id && sigma(item), "sigma"],
        [item.status === "done" && !!item.uses?.length && usesLine(item.uses!), "uses"],
        [item.settingReset && t("history.settingReset"), "setting-reset"],
        [item.status === "done" && typeof item.units?.names === "string" && item.units.names, "unit-names"],
        [item.unitDropped && t(units ? "history.unitDroppedUnits" : "history.unitDropped"), "unit-dropped"],
        [item.typedIn && t("history.angleNote", { now: (item.angle ?? angle).toUpperCase(), was: item.typedIn.toUpperCase() }), "row-angle-note"],
      ] as [line, id] (id)}
        {#if line}<div class="uses" data-testid={id}>{line}</div>{/if}
      {/each}
    </article>
    {/if}
  {/each}
  {#if undo}
    <button type="button" class="undone" data-testid="undo-note" onpointerdown={noFocus} onclick={onundo}>
      {t(undo === "clear" ? "history.cleared" : "history.deleted")}
    </button>
  {/if}
</section>

<style>
  .history {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    /* R742: the rows carry the space between them as their own padding (--row-pad above and below, so the pitch is the
       10 px gap's of before); the history's 8 px above and below gives back the first and last row's, so no row moves */
    --row-pad: calc(var(--sp-25) / 2);
    padding: calc(var(--sp-2) - var(--row-pad)) var(--sp-3);
    display: flex;
    flex-direction: column;
  }
  .earlier {
    min-height: var(--stroke-thin);
  }
  /* R860: an empty view: the mark's room, then the hint, centred in the space (above an Undo note: it stays the last row).
     The room is the space left, up to the mark and its gap to the hint (--sp-4), so
     the mark is never cropped; the hint never shrinks. Under 40 px the mark is left out */
  .empty {
    flex: 0 1 calc(var(--mark-h) + var(--sp-4));
    min-height: 0;
    margin-top: auto;
    container-type: size;
  }
  .empty + p {
    margin: 0 0 auto;
    color: var(--muted);
    text-align: center;
  }
  .empty + p + .undone {
    margin-top: 0;
  }
  @container (height < 40px) {
    .faint {
      display: none;
    }
  }
  /* R157: the mark as a mask of the one file (public/n62-mark.svg), in --mark-faint, so one file serves every theme */
  .faint {
    height: min(var(--mark-h), 100cqh);
    margin: 0 auto;
    aspect-ratio: 48.4 / 47;
    background: var(--mark-faint);
    -webkit-mask: url("/n62-mark.svg") center / contain no-repeat;
    mask: url("/n62-mark.svg") center / contain no-repeat;
    pointer-events: none; /* R924: a tap on it is a tap on the empty history */
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: var(--sp-05);
    margin-top: auto;
    /* a hold copies (R276), not the system's text selection */
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    /* R276: a drag across is the row's swipe (rowSwipe.ts), a drag down or up the history's scroll */
    touch-action: pan-y;
  }
  .item + .item {
    margin-top: 0;
  }
  /* a running row does not slide (R276): its long input scrolls by touch as the browser does it */
  .item[data-status="pending"],
  .item[data-status="pending"] .in,
  .item[data-status="pending"] .out {
    touch-action: manipulation;
  }
  .item {
    position: relative;
  }
  /* docs/05 3.5 (R742): the rows run to the history's edges and every second one, counted from the oldest, is --row-alt (a new
     row recolours none; a delete recolours the rows after it), so the eye follows an input to its result across a wide row */
  .item {
    margin-inline: calc(-1 * var(--sp-3));
    padding: var(--row-pad) var(--sp-3);
  }
  .item[data-alt="true"] {
    background: var(--row-alt);
  }
  /* the picked row (R832's whole-row pick): --pick with a --focus edge inside it and a bar at its start, no radius (a full band) */
  .item[data-selected="true"]:not([data-part="input"], [data-part="result"]) {
    background: var(--pick);
    outline: var(--stroke) solid var(--focus);
    outline-offset: calc(-1 * var(--stroke));
    box-shadow: inset var(--sp-15) 0 0 var(--focus);
  }
  /* R832: a tap on the input or the result lights that half alone: the whole row's ground and outline move to its box (inside it, so the
     data-cut fade, which masks to the box, never cuts the line); the row keeps its zebra ground */
  .item[data-part="input"] .in,
  .item[data-part="result"] .result {
    border-radius: var(--radius);
    background: var(--pick);
    outline: var(--stroke) solid var(--focus);
    outline-offset: calc(-1 * var(--stroke));
  }
  /* R834 (owner, 2026-11-20): the ✕ at the row's top right, almost not seen: a 12 px glyph in --text-dead at 60 %, full while the row is
     hovered, and in --muted at full when it is picked. Its box is 28 px (docs/05 3.2's floor) from the row's top right corner, over the padding (--sp-3 across, --row-pad
     down) and 28 - --sp-3 into the line, which a long input leaves free (the .in beside it) and a result never reaches (it is on the second line) */
  .rowx {
    all: unset;
    position: absolute;
    top: 0;
    right: 0;
    width: var(--rowx);
    line-height: var(--rowx);
    text-align: center;
    font-size: var(--fs-caption);
    color: var(--text-dead);
    opacity: 0.6;
    cursor: pointer;
  }
  /* the picked row's ground (--pick) is not one --text-dead is held 3:1 on: --muted is (style.test.ts) */
  .item[data-selected="true"] .rowx {
    color: var(--muted);
    opacity: 1;
  }
  @media (hover: hover) {
    .rowx:hover {
      opacity: 1;
    }
  }
  .rowx + .in {
    max-width: calc(100% - var(--rowx) + var(--sp-3));
  }
  .in {
    all: unset;
    cursor: pointer;
    font-size: var(--fs-input);
    color: var(--muted);
    align-self: flex-start;
    max-width: 100%;
    touch-action: pan-y; /* (as a scroller, its sideways scroll by touch is the swipe's, rowSwipe.ts) */
  }
  .out {
    align-self: flex-end;
    font-size: var(--fs-result);
    display: flex;
    gap: var(--sp-25);
    align-items: baseline;
    max-width: 100%;
    touch-action: pan-y;
  }
  /* R1032: only a line wider than its room scrolls (data-scroll, edgeFade.ts); one that fits is not clipped. The scroller's
     padding holds its ink (rowInk.ts); the negative margin takes back at most the row's own padding, so the line never
     owns a part of the row above, and the rest of the ink grows the row; 0% (a zero min() takes as a length) until the
     gesture chunk has measured it */
  .in:global([data-scroll]),
  .out:global([data-scroll]) {
    box-sizing: border-box;
    overflow-x: auto;
    overflow-y: hidden;
    padding-block: var(--ink-up, 0%) var(--ink-down, 0%);
    margin-block: calc(-1 * min(var(--ink-up, 0%), var(--row-pad))) calc(-1 * min(var(--ink-down, 0%), var(--row-pad)));
  }
  .in:global([data-scroll][data-bar]),
  .out:global([data-scroll][data-bar]) {
    margin-bottom: 0;
  }
  /* a long input or result scrolls sideways; the edge with more behind it fades (edgeFade.ts), never cut without a sign */
  .in:global([data-cut="end"]),
  .out:global([data-cut="end"]) {
    mask-image: linear-gradient(to left, transparent, var(--mask-on) var(--fade));
  }
  .in:global([data-cut="start"]),
  .out:global([data-cut="start"]) {
    mask-image: linear-gradient(to right, transparent, var(--mask-on) var(--fade));
  }
  .in:global([data-cut="both"]),
  .out:global([data-cut="both"]) {
    mask-image: linear-gradient(to right, transparent, var(--mask-on) var(--fade), var(--mask-on) calc(100% - var(--fade)), transparent);
  }
  .result {
    all: unset;
    cursor: pointer;
    color: var(--text);
  }
  /* R158: the wrapped number is a box that may shrink to the row; the pieces wrap inside (render/Math.svelte) */
  .result.wrapped {
    display: block;
    min-width: 0;
    max-width: 100%;
  }
  .mark {
    font-size: var(--fs-key);
    color: var(--muted);
    white-space: nowrap;
  }
  .angle {
    font-size: var(--fs-note);
    color: var(--muted);
    white-space: nowrap;
  }
  .uses {
    align-self: flex-end;
    max-width: 100%;
    font-size: var(--fs-note);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mark[data-mark="≈"] {
    color: var(--approx);
  }
  .mark[data-mark="⚠"] {
    color: var(--warn);
  }
  /* R124: the reason line, one line ellipsed in the mark's colour; its place is there from the row's first frame */
  .reason {
    cursor: pointer;
    align-self: flex-end;
    max-width: 100%;
    font-size: var(--fs-note);
    color: var(--warn);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .reason[data-open="true"] {
    white-space: normal;
  }
  .history[data-marks="muted"] .mark {
    color: var(--muted);
  }
  /* R368: an app's row (a Solve answer) is a muted note: smaller, muted, its marks inside its answers */
  .item[data-count] {
    font-size: var(--fs-note);
    color: var(--muted);
  }
  .note,
  .working {
    font-size: var(--fs-note);
    color: var(--muted);
  }
  .undone {
    all: unset;
    cursor: pointer;
    margin-top: auto;
    align-self: center;
    font-size: var(--fs-note);
    padding: var(--sp-15) var(--sp-3);
    color: var(--muted);
  }
  .item + .undone {
    margin-top: 0;
  }
  .strut {
    visibility: hidden;
    width: 0;
  }
  .working,
  .cancel {
    align-self: center;
  }
  .error {
    font-size: var(--fs-body);
    white-space: nowrap; /* one line (docs/05 3.5); a long message scrolls with the row */
    color: var(--error);
  }
  .cancel {
    font: inherit;
    font-size: var(--fs-note);
    padding: var(--sp-1) var(--sp-3);
    border-radius: var(--radius-s);
    border: var(--stroke-thin) solid var(--line);
    background: var(--panel);
    color: var(--text);
  }
  .cancel.prominent {
    background: var(--error);
    color: var(--on-error);
    border-color: var(--error);
    font-weight: 700;
  }
</style>
