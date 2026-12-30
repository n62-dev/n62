// SPDX-License-Identifier: GPL-3.0-or-later
// Android back as Esc for the open layer (R21b, backlog C8). A layer (a pick sheet, Settings in it since R49) pushes
// one history entry when it opens; the platform's back (the Android WebView's goBack(), a browser's back button,
// `history.back()`) pops it and closes the layer. A layer closed any other way (Esc, ×, a pick, a tap in the viewport)
// takes its entry back, so the history never grows and back with nothing open leaves the app. Layers can overlap (R53:
// a sheet over the folded keypad): one closed under another stays on the stack, released, and its entry goes back with
// the layer above it. A step forward in the browser is no back press (R1115): an entry at or above the layers' count goes
// back to where the app is, and no layer opens again. The layers (R700 lists them; each is taken back when its state ends some other way): an open app
// (apps/shellOpen.ts, one per app session, released by AppShell.close: back closes it to Home or CAS; R926), a pick sheet
// and Settings (App.svelte), the fold, a picked history row and an armed or locked Shift or Alpha (App.svelte), the
// unit view (units/open.ts: its alternatives row first), the first-start tips (views/tipsHost.ts), a one-time hint (views/hintHost.ts, R882), a name prompt (askName in
// views/presetsView.svelte.ts, over the Alpha lock it starts, so one back ends both; R919). The last opened closes first.
// Only a layer opened with `handOver` (App.svelte's held sheet layer) gives its entry back a task later, a layer opened meanwhile
// taking it over (R1036); every other layer's entry goes back at the task's end.
// No dependency.

interface Layer {
  readonly close: () => void;
  readonly handOver: boolean;
  /** Closed some other way while a layer lay over it: its entry waits to go back with that layer's. */
  released?: boolean;
  /** A hand-over layer in the task after its release: its entry is for the next layer opened, not to take back yet. */
  waits?: boolean;
}

/** A layer opened or closed (any way): the root back's 2 s window starts again (A271, clipboard/actions.svelte.ts listens). */
const changed = (): void => void (typeof window !== "undefined" && window.dispatchEvent(new Event("n62layer")));

const stack: Layer[] = [];
/** Our own traversal has not reached its popstate yet: that popstate is ours, not the user's back. One at a time (two
 *  in a row can merge into one popstate). */
let popping = false;
/** Layers not pushed yet: opened in this task, pushed at its end, so a layer that gives way to another in the same
 *  update (the Mode sheet to another sheet) is taken back first, whatever order the two are seen in; and while one of
 *  our own pops is pending, until it arrives (a push before it would be undone). */
const opening: Layer[] = [];

/** Take back the released layers on top, in one traversal; a pending one runs this again when it lands. */
function takeBack(): void {
  if (popping) return;
  let n = 0;
  for (let top = stack.at(-1); top?.released && !top.waits; top = stack.at(-1)) {
    stack.pop();
    n++;
  }
  if (n === 0) return;
  popping = true;
  history.go(-n);
}

let due = false;
function atTaskEnd(): void {
  if (due) return;
  due = true;
  queueMicrotask(settle);
}

function settle(): void {
  due = false;
  // (R1036: a layer that is given up and taken up again between two loads, App.svelte `held`, makes no traversal of ours, so a
  // back of the user's cannot land behind one and go on past the app's first entry. Same place, same state.)
  while (opening.length > 0 && stack.at(-1)?.waits) stack[stack.length - 1] = opening.shift() as Layer;
  takeBack();
  if (popping) return;
  if (opening.length === 0 && guard) {
    guard = false; // every layer that waited was released: the guard goes back
    popping = true;
    history.go(-1);
    return;
  }
  for (const l of opening.splice(0)) push(l);
}
let listening = false;
/** backLayerFront.ts put a guard entry on the history before this code was in (adopt): see there. */
let guard = false;

/** Called once, when the code arrives, before the layers that waited open (backLayerFront.ts). It listens from then on,
 *  layers or none: a reload keeps the entries above, and a step forward onto one is to be seen (R1115). If the front put a guard entry
 *  on the history (state 1; it is the current entry unless a back has used it up), the first layer pushed replaces it, and
 *  when none is left to push it goes back (one traversal of ours, so onPop closes nothing). A task later, so those layers
 *  have opened. A guard left by a reload is taken the same way: it only goes back to the app's own entry. */
export function adopt(): void {
  listen();
  if (history.state !== 1) return; // (no guard, or a back before the code was in has used it up: the current entry is not it)
  guard = true;
  setTimeout(settle);
}

function push(layer: Layer): void {
  try {
    const state = { n62Layer: stack.length };
    if (guard) history.replaceState(state, "");
    else history.pushState(state, "");
    guard = false;
  } catch {
    // no history here (a sandboxed frame): the layer works, back just leaves
  }
  stack.push(layer);
}

function onPop(): void {
  if (popping) {
    popping = false;
    settle();
    return;
  }
  // The entry's own depth says which way the step went (R1115): `{ n62Layer: k }` has k+1 layers under it, the front's
  // guard (state 1) one, any other none. More than are open: a forward, taken back in a traversal of ours.
  const state = history.state as 1 | { n62Layer?: number } | null;
  const above = (state === 1 ? 1 : (state?.n62Layer ?? -1) + 1) - stack.length;
  if (above > 0) {
    popping = true;
    history.go(-above);
    return;
  }
  changed();
  const top = stack.pop();
  if (!top?.released) top?.close(); // the user's back: the layer closes; its release() finds it gone and does nothing (a released one is closed: its entry only goes)
  takeBack(); // a released layer it lay over goes too
}

function listen(): void {
  if (!listening && typeof window !== "undefined") {
    window.addEventListener("popstate", onPop);
    listening = true;
  }
}

/** Open a layer: `close` runs when the platform's back pops it. Returns `release`, to call when the layer closes some other way. */
export function openLayer(close: () => void, handOver = false): () => void {
  listen();
  const layer: Layer = { close, handOver };
  changed();
  opening.push(layer);
  atTaskEnd();
  return () => {
    changed();
    const o = opening.indexOf(layer);
    if (o >= 0) {
      opening.splice(o, 1); // closed before it was pushed: it never had an entry
      return;
    }
    if (!stack.includes(layer)) return; // popped by back already
    layer.released = true;
    if (!layer.handOver) return atTaskEnd(); // (two layers closed in one update: one traversal, whatever order they are seen in)
    layer.waits = true;
    setTimeout(() => ((layer.waits = false), settle()));
  };
}
