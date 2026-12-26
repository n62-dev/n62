<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script lang="ts">
  // Plot view: JSXGraph (D7), loaded the first time Plot opens. Curves are drawn with our own evaluator
  // (compile.ts); the trace readout and every analysis number come from the engine (FunctionApp).
  // Pan with one finger, pinch or wheel to zoom, tap to move the trace; ◀▶ trace, ▲▼ switch function.
  import type JXGType from "jsxgraph";
  import { onMount } from "svelte";
  import { t } from "../../i18n/index.ts";
  import { numText } from "../../i18n/enNum.ts";
  import { mark } from "../../marks.ts";
  import { longpress } from "../longpress.ts";
  import Grouped from "../Grouped.svelte";
  import { plotHook } from "./plotHook.ts";
  import { curveColors, DEFAULT_X, type FunctionApp, type PlotWindow } from "./app.svelte.ts";
  import { readoutLineText } from "../infoLine.ts";
  import { plotInk } from "./plotInk.svelte.ts";

  let { app }: { app: FunctionApp } = $props();

  type JXGModule = typeof JXGType;
  type Board = ReturnType<JXGModule["JSXGraph"]["initBoard"]>;

  let box: HTMLElement | undefined = $state();
  let ready = $state(false);
  let board: Board | undefined;
  let JXG: JXGModule | undefined;
  let markEls: { remove(): void }[] = [];
  // R710: the axes', ticks' and trace dot's colours as literal values (a canvas cannot resolve var(--…), plotInk.svelte.ts);
  // JSXGraph reads them through functions at each draw, the look effect below reads them again and redraws.
  let ink = plotInk();

  // D7 (desktop, CPU 4x slower): canvas 6.4 ms vs SVG 10.2 ms; plain sampling while moving, adaptive (clean poles) at rest.
  type Curve = { setAttribute(a: Record<string, unknown>): unknown };
  let curves: Curve[] = [];
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  let moving = false;
  function setAdaptive(on: boolean): void {
    for (const c of curves) c.setAttribute({ doAdvancedPlot: on });
  }

  /** An axis's colours, read at each draw (the label is the tick numbers). */
  function axisInk(): Record<string, unknown> {
    const axis = (): string => ink.axis;
    return { strokeColor: axis, ticks: { strokeColor: (): string => ink.tick, label: { strokeColor: axis } } };
  }

  function defaultWindow(): PlotWindow {
    const w = box?.clientWidth || 1;
    const h = box?.clientHeight || 1;
    const half = ((DEFAULT_X[1] - DEFAULT_X[0]) / 2) * (h / w);
    return { xmin: DEFAULT_X[0], xmax: DEFAULT_X[1], ymin: -half, ymax: half, h };
  }
  /** R928: a window saved at another board height (folded, then Symb, Num or a reload) at the box's height now: ymax stays,
   *  ymin = ymax − span·hNow/hSaved. */
  function fit(w: PlotWindow): PlotWindow {
    const h = box?.clientHeight || 0;
    if (!h || !w.h || !Number.isFinite(w.h) || w.h <= 0 || w.h === h) return w;
    return { ...w, ymin: w.ymax - ((w.ymax - w.ymin) * h) / w.h, h };
  }
  const bbox = (w: PlotWindow): [number, number, number, number] => [w.xmin, w.ymax, w.xmax, w.ymin];

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  function windowChanged(): void {
    if (!board) return;
    const [x1, y1, x2, y2] = board.getBoundingBox() as [number, number, number, number];
    clearTimeout(saveTimer);
    const h = board.canvasHeight;
    saveTimer = setTimeout(() => app.setWindow({ xmin: x1, xmax: x2, ymin: y2, ymax: y1, h }), 150);
    if (!moving) {
      moving = true;
      setAdaptive(false);
    }
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      moving = false;
      setAdaptive(true);
      board?.update();
    }, 120);
  }

  /** R928: the board's box changed size (⌄ folds the keys in Plot, a readout line comes or goes): the window keeps its units per
   *  pixel. x and ymax stay and the y span follows the height (ymin = ymax − span·hNew/hOld); saved. JSXGraph's own resize,
   *  off here, keeps the box and stretches y. */
  function resized(): void {
    if (!board || !box) return;
    const w = box.clientWidth;
    const h = box.clientHeight;
    const hOld = board.canvasHeight;
    if (!w || !h || (w === board.canvasWidth && h === hOld)) return;
    const [x1, y1, x2, y2] = board.getBoundingBox() as [number, number, number, number];
    board.resizeContainer(w, h, true, true);
    const ymin = hOld > 0 ? y1 - ((y1 - y2) * h) / hOld : y2;
    board.setBoundingBox([x1, y1, x2, ymin], false);
    clearTimeout(saveTimer);
    app.setWindow({ xmin: x1, xmax: x2, ymin, ymax: y1, h });
  }

  const drawn = new Set<number>();
  /** A curve for each slot on that has none yet (R1088f1: a refused slot may come on while Plot is open). */
  function addCurves(b: NonNullable<typeof board>): void {
    for (const i of app.active) {
      if (drawn.has(i)) continue;
      drawn.add(i);
      // (R361f1: every slot on has a curve, NaN until it can draw: which stored names a slot reads is the engine's
      // answer, so one may get its evaluator from readStored after the board is made)
      // read through the app, so a recompile for another angle mode is drawn at once (R64a)
      const c = b.create("functiongraph", [(x: number): number => app.compiled[i]?.fn?.(x) ?? NaN], {
        strokeColor: (): string => curveColors()[i] ?? "",
        strokeWidth: 2,
        highlight: false,
        fixed: true,
        doAdvancedPlot: true,
        numberPointsHigh: 400,
        numberPointsLow: 120,
      });
      curves.push(c as unknown as Curve);
    }
  }
  // R1088f1: a slot come on, or its evaluator read, after the board was made. In a microtask, as below (R64a's effects).
  $effect(() => {
    void app.active;
    void app.compiled;
    queueMicrotask(() => {
      if (!ready || !board) return;
      addCurves(board);
      plotHook.curves = curves.length;
      board.update();
    });
  });

  onMount(() => {
    let disposed = false;
    const sized = new ResizeObserver(resized);
    const t0 = performance.now();
    // R361: the stored names the slots read, asked of the engine once per open; their curves are drawn when it answers
    void app.readStored().then(() => {
      if (!disposed && ready) board?.update();
    });
    void import("jsxgraph").then((m) => {
      if (disposed || !box) return;
      const t1 = performance.now();
      JXG = (m as unknown as { default: JXGModule }).default;
      const win = app.win ? fit(app.win) : defaultWindow();
      // A204: functiongraph makes its x term from the text "x", which JSXGraph compiles with eval; the page's policy refuses
      // that and JSXGraph then gives a function of nothing (a blank plot). Not compiled, it is interpreted.
      JXG.Options.jc.compile = false;
      const b = JXG.JSXGraph.initBoard(box, {
        boundingbox: bbox(win),
        axis: true,
        grid: false,
        renderer: "canvas",
        showCopyright: false,
        showNavigation: false,
        showInfobox: false,
        keepAspectRatio: false,
        resize: { enabled: false, throttle: 0 }, // (resized, R928)
        pan: { enabled: true, needTwoFingers: false },
        zoom: { enabled: true, wheel: true, needShift: false, pinchHorizontal: true, pinchVertical: true, pinchSensitivity: 7, factorX: 1.15, factorY: 1.15 },
        defaultAxes: { x: axisInk(), y: axisInk() },
      } as Parameters<JXGModule["JSXGraph"]["initBoard"]>[1]);
      board = b;
      b.suspendUpdate();
      addCurves(b);
      // The trace cursor: drawn with the evaluator, its numbers come from the engine.
      b.create(
        "point",
        [
          () => app.traceX,
          () => {
            const fn = app.compiled[app.trace.slot]?.fn;
            const y = fn ? fn(app.traceX) : NaN;
            return Number.isFinite(y) ? y : NaN;
          },
        ],
        { name: "", size: 4, fixed: true, highlight: false, strokeColor: (): string => ink.trace, fillColor: (): string => ink.trace, visible: () => app.trace.on && app.active.length > 0 },
      );
      b.unsuspendUpdate();
      b.on("boundingbox", windowChanged);
      if (win !== app.win) app.setWindow({ ...win });
      ready = true;
      sized.observe(box);
      plotHook.board = b;
      plotHook.curves = curves.length;
      // Measurement builds: time from opening Plot to the first drawn board (JSXGraph loads on first open).
      requestAnimationFrame(() =>
        mark("plot-ready", { openMs: performance.now() - t0, importMs: t1 - t0, curves: app.active.length, renderer: "canvas", sampling: "hybrid" }),
      );
    });
    return () => {
      disposed = true;
      sized.disconnect();
      clearTimeout(saveTimer);
      clearTimeout(restTimer);
      curves = [];
      drawn.clear();
      if (plotHook.board === board) plotHook.board = undefined;
      if (board && JXG) JXG.JSXGraph.freeBoard(board);
      board = undefined;
    };
  });

  // Default window from the menu (app.win set to null): back to the default box.
  $effect(() => {
    if (!ready || !board || app.win) return;
    const w = defaultWindow();
    board.setBoundingBox(bbox(w), false);
    app.setWindow(w);
  });

  // R371: Menu › Window set the window: the board moves to it (its resize and save then follow as for a pan).
  let seenSeq = 0;
  $effect(() => {
    const seq = app.winSeq;
    if (!ready || !board || seq === seenSeq) return;
    seenSeq = seq;
    const w = app.win;
    if (w) board.setBoundingBox(bbox(w), false);
  });

  // The angle mode changed while Plot is open: the evaluators are rebuilt, the last analysis goes and the trace y is
  // asked again (R257, in syncAngle), redraw.
  $effect(() => {
    void app.angle;
    if (app.syncAngle() && ready) board?.update();
  });

  // The brightness changed: the curves take the other list. The look changed (R710): the axes, ticks and trace dot take its tokens.
  $effect(() => {
    void curveColors();
    ink = plotInk();
    if (ready) board?.update();
  });

  // Trace moved or switched: redraw the cursor.
  $effect(() => {
    void app.trace.x;
    void app.trace.slot;
    if (ready) board?.update();
  });

  // Analysis marks.
  $effect(() => {
    const marks = app.marks;
    if (!ready || !board) return;
    for (const m of markEls) m.remove();
    markEls = [];
    board.suspendUpdate();
    for (const m of marks)
      markEls.push(
        board.create("point", [m.x, m.y], {
          name: "",
          size: 5,
          face: "x",
          fixed: true,
          highlight: false,
          strokeColor: curveColors()[m.slot],
        }) as unknown as { remove(): void },
      );
    board.unsuspendUpdate();
  });

  // A tap (not a pan) moves the trace there.
  let down: { x: number; y: number; t: number } | undefined;
  function pointerDown(e: PointerEvent): void {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  }
  function pointerUp(e: PointerEvent): void {
    if (!down || !board || !JXG) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 400;
    down = undefined;
    if (moved > 6 || !quick) return;
    const [x] = board.getUsrCoordsOfMouse(e);
    if (Number.isFinite(x)) app.traceTo(x);
  }

  const traceName = $derived(app.slots.names[app.trace.slot] ?? "");
</script>

<!-- data-floor: the readout keeps its lines on a short screen, the board gives way (R82, App.svelte .stage) -->
<div class="plot" data-floor>
  <div class="board" bind:this={box} onpointerdown={pointerDown} onpointerup={pointerUp} aria-label={numText("plot.label")} role="img"></div>
  {#if !ready}<p class="note">{numText("plot.loading")}</p>{/if}
  {#if ready && app.active.length === 0 && app.notes.length === 0}<p class="note">{numText("plot.empty")}</p>{/if}
  {#if ready && app.notes.length > 0}<p class="note" data-testid="plot-notes">{#each app.notes as n (n)}<span class="line">{n}</span>{/each}</p>{/if}
  {#if app.active.length > 0}
    <div class="readout" data-testid="readout">
      {#if app.readout}
        {#each app.readout.lines as l (l.label)}
          <span class="pair"><span class="k">{l.label}</span> <span class="v" data-testid={`readout-${l.label}`} use:longpress={l.cell ? () => void app.copyReadout(l) : undefined}><Grouped text={app.drawn(l.value)} /></span>{#if l.warn}<span class="warn" data-testid="mark" title={t("mark.warn")}> ⚠</span>{/if}</span>
        {/each}
        {#if readoutLineText(app.readout)}
          <span class="info" class:warn={app.readout.warn} class:late={app.readout.lead === t("history.working")} data-testid="readout-info"
            >{#if app.readout.warn}⚠ {/if}{readoutLineText(app.readout)}</span>
        {/if}
      {:else}
        <span class="pair" style:color={curveColors()[app.trace.slot]}>{traceName}</span>
        <span class="pair"><span class="k">x</span> <span class="v" data-testid="trace-x"><Grouped text={app.drawn(app.fmtX(app.trace.x))} /></span></span>
        <span class="pair"><span class="k">y</span> <span class="v" data-testid="trace-y" data-text={app.traceY ? app.fmt(app.traceY) : ""}><Grouped text={app.drawn(app.fmt(app.traceY))} /></span>{#if app.warned(app.traceY)}<span class="warn" data-testid="mark" title={t("mark.warn")}> ⚠</span>{/if}</span>
      {/if}
    </div>
  {/if}
</div>

<style>
  .pair > .warn {
    color: var(--warn);
  }
  .plot {
    position: relative;
    flex: 1;
    min-height: auto;
    display: flex;
    flex-direction: column;
  }
  .board {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    touch-action: none;
    background: var(--bg);
  }
  .board :global(svg),
  .board :global(canvas) {
    position: absolute;
    inset: 0;
  }
  /* a hint sits in a box at the top of the board, above the axes, never drawn over them */
  .note {
    position: absolute;
    inset: var(--sp-2) var(--sp-3) auto;
    margin: 0;
    padding: var(--sp-2) var(--sp-3);
    border-radius: var(--radius);
    text-align: center;
    background: var(--panel);
    color: var(--muted);
    pointer-events: none;
  }
  .note .line {
    display: block;
  }
  .readout {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-35);
    padding: var(--sp-15) var(--sp-3);
    border-top: var(--stroke-thin) solid var(--line);
    font-variant-numeric: tabular-nums;
    font-size: var(--fs-ui);
    min-height: var(--line-h);
  }
  .k {
    color: var(--muted);
  }
  .info {
    flex-basis: 100%;
    font-size: var(--fs-small);
    color: var(--muted);
  }
  .info.warn {
    color: var(--warn);
  }
</style>
