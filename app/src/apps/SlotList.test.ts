// SPDX-License-Identifier: GPL-3.0-or-later
// R354 (K7, audit fix round 1): the Symb view's slots draw typed input, as a history row does: a Function or Solve slot holding
// `ab` (a·b to the parser) draws the product's dot, and the slot's stored LaTeX stays as typed. Server-rendered (Math.test.ts's way).
import { afterEach, describe, expect, it } from "vitest";
import { render } from "svelte/server";
import type * as MathLive from "mathlive";
import SlotList from "./SlotList.svelte";
import { SlotsState, slotNames } from "./slots.svelte.ts";
import { mathlive } from "../render/mathlive.svelte.ts";

afterEach(() => {
  mathlive.mod = undefined;
  mathlive.options = undefined;
  mathlive.products = undefined;
});

async function realMathLive(): Promise<void> {
  const ssr = await import("mathlive/ssr");
  const { ENTRY_MACROS } = await import("../entry/macroTable.ts");
  mathlive.mod = { convertLatexToMarkup: ssr.convertLatexToMarkup } as unknown as typeof MathLive;
  mathlive.options = () => ({ macros: ENTRY_MACROS }) as never;
  mathlive.products = (await import("../input/products.ts")).drawLatex;
}

const drawSlots = (latex: string[]): { html: string; slots: SlotsState } => {
  const slots = new SlotsState(slotNames("F", latex.length));
  latex.forEach((l, i) => slots.set(i, l));
  const html = render(SlotList, { props: { slots, label: (i: number) => `F${i + 1}(x)=`, onselect: () => {} } }).body;
  return { html, slots };
};
/** One slot's markup, by its index. */
const slotHtml = (html: string, i: number): string => html.split("<li").find((li) => li.includes(`data-slot="${i}"`)) ?? "";

describe("SlotList: a product of names in a slot is drawn with its dot (R354)", () => {
  it("ab and k\\Delta T: the dot drawn, the stored LaTeX as typed", async () => {
    await realMathLive();
    const { html, slots } = drawSlots(["ab", "k\\Delta T"]);
    const ab = slotHtml(html, 0);
    expect(ab).toContain('class="impprod"');
    expect(ab).toContain('data-latex="ab"');
    expect(slotHtml(html, 1).match(/class="impprod"/g)).toHaveLength(2);
    expect(slots.latex.slice(0, 2)).toEqual(["ab", "k\\Delta T"]);
  });
  it("control: 2x and \\operatorname{ab} draw no dot", async () => {
    await realMathLive();
    const { html } = drawSlots(["2x", "\\operatorname{ab}"]);
    expect(html).not.toContain("impprod");
  });
});
