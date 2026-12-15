// SPDX-License-Identifier: GPL-3.0-or-later
// R276, R743: when a swiped history row goes (to the left only), and how a drag is split between a long input's sideways scroll and the row.
import { describe, expect, it } from "vitest";
import { drawnLeft, FLING_MIN_PX, FLING_SPEED, isArmed, rubber, share, swipeOut, SWIPE_SHARE } from "./rowSwipe.ts";

describe("swipeOut", () => {
  it("goes at 30 % of the width to the left (R743, R1044)", () => {
    expect(SWIPE_SHARE).toBe(0.3);
    expect(swipeOut(-120, 400, 0)).toBe(true);
    expect(swipeOut(-119, 400, 0)).toBe(false);
    expect(swipeOut(-240, 400, 0)).toBe(true);
  });
  it("reads the arm test of the move and the lift as one rule (R1044)", () => {
    for (const width of [1, 100, 320, 411, 400.5, 1000])
      for (let offset = -1.2 * width; offset <= 0.3 * width; offset += width / 97) {
        expect(swipeOut(offset, width, 0), `${offset} of ${width}`).toBe(isArmed(offset, width));
      }
    expect(isArmed(-120, 400)).toBe(true);
    expect(isArmed(-119, 400)).toBe(false);
    expect(isArmed(120, 400)).toBe(false);
    expect(isArmed(-50, 0)).toBe(false);
  });
  it("never goes to the right, however far or fast (R743: right is reserved)", () => {
    expect(swipeOut(0.6 * 400, 400, 0)).toBe(false);
    expect(swipeOut(160, 400, 0)).toBe(false);
    expect(swipeOut(FLING_MIN_PX, 400, FLING_SPEED)).toBe(false);
    expect(swipeOut(100, 400, 5)).toBe(false);
  });
  it("goes on a fling left, once the row is out a little", () => {
    expect(swipeOut(-FLING_MIN_PX, 400, -FLING_SPEED)).toBe(true);
    expect(swipeOut(-FLING_MIN_PX, 400, FLING_SPEED)).toBe(false); // flung back
    expect(swipeOut(-(FLING_MIN_PX - 1), 400, -2)).toBe(false); // the row barely moved (a long input took the drag)
    expect(swipeOut(-60, 400, -FLING_SPEED / 2)).toBe(false); // a slow lift springs back
  });
  it("never goes with the row in place or no width", () => {
    expect(swipeOut(0, 400, -5)).toBe(false);
    expect(swipeOut(-30, 0, -5)).toBe(false);
  });
});

describe("rubber", () => {
  it("is a band of at most 24 px, growing with the drag and never reaching it", () => {
    expect(rubber(0)).toBe(0);
    expect(rubber(1000)).toBeLessThan(24);
    expect(rubber(20)).toBeGreaterThan(0);
    expect(rubber(20)).toBeLessThan(rubber(100));
    expect(rubber(100)).toBeLessThan(24);
    expect(rubber(48)).toBeCloseTo(24 * (1 - Math.exp(-1)), 10);
  });
});

describe("drawnLeft", () => {
  it("is the finger's offset to 30 % of the width, then a soft band that stops under a third (R1044)", () => {
    const w = 400;
    for (const x of [0, -1, -50, -0.3 * w]) expect(drawnLeft(x, w)).toBeCloseTo(x, 10);
    let last = -0.3 * w;
    for (const x of [-0.31 * w, -0.35 * w, -0.4 * w, -0.5 * w, -0.7 * w]) {
      expect(drawnLeft(x, w)).toBeLessThan(last); // strictly further out
      expect(drawnLeft(x, w)).toBeGreaterThanOrEqual(-w / 3);
      last = drawnLeft(x, w);
    }
    expect(drawnLeft(-0.7 * w, w)).toBeCloseTo(-w / 3, 3);
    expect(drawnLeft(-10 * w, w)).toBeGreaterThanOrEqual(-w / 3);
  });
  it("is 0 for a row at rest, to the right and with no width", () => {
    expect(drawnLeft(0, 400)).toBe(0);
    expect(drawnLeft(30, 400)).toBe(0);
    expect(drawnLeft(-30, 0)).toBe(0);
  });
});

describe("share", () => {
  it("moves the row alone when nothing scrolls", () => {
    expect(share(-30, 0, 0, 0)).toMatchObject({ scroll: 0, offset: -30 });
    expect(share(30, 0, 0, 0)).toMatchObject({ scroll: 0, offset: 30 });
  });
  it("scrolls a long input first; a drag that scrolled it never slides the row (R333)", () => {
    // finger left: the content scrolls on towards its end (max 100); the rest past the end is dropped, in the same move too
    expect(share(-30, 50, 100, 0)).toMatchObject({ scroll: 80, offset: 0 });
    expect(share(-30, 80, 100, 0)).toMatchObject({ scroll: 100, offset: 0 });
    // finger right: back towards the start; the rest past it is dropped
    expect(share(30, 10, 100, 0)).toMatchObject({ scroll: 0, offset: 0 });
  });
  it("slides the row from a scroller already at its end, as before (a drag that never moved it)", () => {
    expect(share(-30, 100, 100, 0)).toMatchObject({ scroll: 100, offset: -30 });
    expect(share(30, 0, 100, 0)).toMatchObject({ scroll: 0, offset: 30 });
  });
  it("counts a fractional scrollLeft past the integer max as the end (a device pixel ratio that is not 1)", () => {
    expect(share(-30, 100.4, 100, 0)).toMatchObject({ scroll: 100, offset: -30 });
    expect(share(-30, 100.4, 100, 0, true)).toMatchObject({ scroll: 100, offset: 0 });
  });
  it("slides the row from a scroller whose true end is fractional, just under max", () => {
    expect(share(-30, 99.6, 100, 0)).toMatchObject({ scroll: 100, offset: -30 });
    expect(share(-30, 99.6, 100, 0, true)).toMatchObject({ scroll: 100, offset: 0 });
  });
  it("leaves the row at 0 for every later move of a drag that moved the scroller, both ways", () => {
    expect(share(-30, 100, 100, 0, true)).toMatchObject({ scroll: 100, offset: 0 });
    expect(share(30, 100, 100, 0, true)).toMatchObject({ scroll: 70, offset: 0 });
    expect(share(30, 0, 100, 0, true)).toMatchObject({ scroll: 0, offset: 0 });
    expect(share(-30, 0, 100, 0, true)).toMatchObject({ scroll: 30, offset: 0 });
  });
  it("decides by the room in the move's direction, so a slow drag of fractional moves scrolls and never slides the row (R333f1)", () => {
    expect(share(-0.5, 50, 100, 0)).toMatchObject({ scroll: 50.5, offset: 0, scrolled: true });
    expect(share(0.5, 50, 100, 0)).toMatchObject({ scroll: 49.5, offset: 0, scrolled: true });
    const drag = (moves: number, from: number): { scroll: number; offset: number; scrolled: boolean } => {
      let r = { scroll: from, offset: 0, scrolled: false };
      for (let i = 0; i < moves; i++) r = share(-0.5, r.scroll, 100, r.offset, r.scrolled);
      return r;
    };
    expect(drag(40, 50)).toEqual({ scroll: 70, offset: 0, scrolled: true });
    expect(drag(120, 50)).toEqual({ scroll: 100, offset: 0, scrolled: true }); // 20 moves past the end: still no slide
  });
  it("answers whether it scrolled: not at the end, not for a row coming back", () => {
    expect(share(-30, 100, 100, 0).scrolled).toBe(false);
    expect(share(-0.5, 99.6, 100, 0).scrolled).toBe(false); // under 1 px of room: at its end
    expect(share(30, 0, 100, 0).scrolled).toBe(false);
    expect(share(5, 100, 100, -10).scrolled).toBe(false);
    expect(share(-30, 100, 100, 0, true).scrolled).toBe(true); // a drag that scrolled stays one
  });
  it("a short row (no scroller) slides whatever the drag did", () => {
    expect(share(-30, 0, 0, 0, false)).toMatchObject({ scroll: 0, offset: -30 });
  });
  it("brings an out row back before the content scrolls again", () => {
    expect(share(15, 100, 100, -10)).toMatchObject({ scroll: 95, offset: 0 });
    expect(share(5, 100, 100, -10)).toMatchObject({ scroll: 100, offset: -5 });
    expect(share(-5, 0, 100, 20)).toMatchObject({ scroll: 0, offset: 15 });
  });
});
