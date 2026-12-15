// SPDX-License-Identifier: GPL-3.0-or-later
// Find's rows (R4a): the categories of the empty query, the search, the marks and the chips, on the generated index.
// Skipped like the query test when the index is missing or holds functions only.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it, vi } from "vitest";
import { CATEGORIES, categoryItems } from "./categories.ts";
import { constChipOf, findMenu, libraryItems, itemRow, makeIndexIdle, pauseWhile, preview, unitNote, warmFirstKeys } from "./finder.ts";
import { FIRST_KEYS, forgetLastSearch, search } from "./rank.ts";
import { makeIndex } from "./testIndex.ts";
import type { FindItem, IndexItem } from "./types.ts";

const file = join(dirname(fileURLToPath(import.meta.url)), "_gen/find-index.json");
const raw = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as IndexItem[]) : [];
const full = raw.some((it) => it.kind === "unit");

describe.skipIf(!full)("Find on the generated index", () => {
  const index = makeIndex(raw);
  const picked: FindItem[] = [];
  const menu = findMenu(index, (it) => void picked.push(it));

  it("the empty query shows twelve fixed categories, Bits and then Complex last", () => {
    expect(menu.categories.map((c) => c.id)).toEqual(CATEGORIES.map((c) => `cat:${c.id}`));
    expect(menu.categories).toHaveLength(12);
    expect(menu.categories.at(-2)?.id).toBe("cat:bits");
    expect(menu.categories.at(-1)?.id).toBe("cat:complex");
    expect(menu.categories.at(-4)?.submenu?.items).toHaveLength(raw.filter((it) => it.kind === "const").length);
  });

  // G235: the word operations (G229) and Giac's bit functions, found by name and by the word a user types, in one category
  it("the eight bit functions are found by name and by and, or, xor, not, shift, rotate, and the Bits category lists all eight", () => {
    const eight = ["bitand", "bitor", "bitxor", "bnot", "shl", "shr", "rotl", "rotr"].map((n) => `fn:${n}`);
    for (const id of eight) expect(menu.search(id.slice(3))[0]?.id, id).toBe(id);
    const words: Record<string, string[]> = {
      and: ["fn:bitand"], or: ["fn:bitor"], xor: ["fn:bitxor"], not: ["fn:bnot"],
      shift: ["fn:shl", "fn:shr"], rotate: ["fn:rotl", "fn:rotr"],
    };
    for (const [w, ids] of Object.entries(words)) {
      const hits = menu.search(w).slice(0, 12).map((it) => it.id);
      for (const id of ids) expect(hits, `${w}: ${id}`).toContain(id);
    }
    const bits = menu.categories.find((c) => c.id === "cat:bits")?.submenu;
    expect(bits?.items.map((it) => it.id).sort()).toEqual([...eight].sort());
  });

  // G362: arg, re, im, conj, max, min and atan2, each with a golden case that exists and an example; Complex lists four
  it("arg, re, im, conj, max, min and atan2 are tier 0 with an example and a golden case; Complex lists arg, re, im, conj; max and min end Arithmetic", () => {
    const seven = ["arg", "re", "im", "conj", "max", "min", "atan2"].map((n) => `fn:${n}`);
    const here = dirname(fileURLToPath(import.meta.url));
    const golden = new Set(["home", "precision"].flatMap((f) => [...readFileSync(join(here, `../../../tests/golden/${f}.yaml`), "utf8").matchAll(/\bid: "([^"]+)"/g)].map((m) => m[1])));
    const curated = (parse(readFileSync(join(here, "../../../find/functions.yaml"), "utf8")) as { functions: { id: string; golden?: string; example?: { input?: string } }[] }).functions;
    for (const id of seven) {
      expect(index.byId.get(id)?.tier, id).toBe(0);
      const c = curated.find((f) => f.id === id);
      expect(c?.example?.input, `${id}: example`).toBeTruthy();
      expect(c?.golden !== undefined && golden.has(c.golden), `${id}: golden ${c?.golden}`).toBe(true);
    }
    for (const id of seven) expect(menu.search(id.slice(3))[0]?.id, id).toBe(id);
    const complex = menu.categories.find((c) => c.id === "cat:complex")?.submenu;
    expect(complex?.items.map((it) => it.id)).toEqual(["fn:arg", "fn:re", "fn:im", "fn:conj"]);
    const arith = menu.categories.find((c) => c.id === "cat:arith")?.submenu;
    expect(arith?.items.map((it) => it.id)).toEqual(["fn:abs", "fn:floor", "fn:ceil", "fn:frac", "fn:irem", "fn:gcd", "fn:lcm", "fn:factorial", "fn:comb", "fn:perm", "fn:sigfig", "fn:max", "fn:min"]);
    const trig = menu.categories.find((c) => c.id === "cat:trig")?.submenu;
    expect(trig?.items.map((it) => it.id)).toEqual(["fn:sin", "fn:cos", "fn:tan", "fn:asin", "fn:acos", "fn:atan", "fn:sinh", "fn:cosh", "fn:tanh", "fn:atan2", "tmpl:dms"]);
  });

  // G222: the normal and t distributions (density, cumulative, inverse) are curated, each with a golden case that exists
  it("the normal and Student t functions are tier 0, with a plain title and a golden case that exists", () => {
    const ids = ["fn:normald", "fn:normald_cdf", "fn:normald_icdf", "fn:student", "fn:student_cdf", "fn:student_icdf"];
    const here = dirname(fileURLToPath(import.meta.url));
    const golden = new Set(["home", "precision"].flatMap((f) => [...readFileSync(join(here, `../../../tests/golden/${f}.yaml`), "utf8").matchAll(/\bid: "([^"]+)"/g)].map((m) => m[1])));
    const curated = (parse(readFileSync(join(here, "../../../find/functions.yaml"), "utf8")) as { functions: { id: string; golden?: string }[] }).functions;
    for (const id of ids) {
      expect(index.byId.get(id)?.tier, id).toBe(0);
      const g = curated.find((f) => f.id === id)?.golden;
      expect(g !== undefined && golden.has(g), `${id}: golden ${g}`).toBe(true);
    }
    expect(["fn:normald", "fn:normald_icdf", "fn:student", "fn:student_cdf", "fn:student_icdf"].map((id) => index.byId.get(id)?.title)).toEqual([
      "Normal density", "Inverse normal", "Student t density", "Student t cumulative", "Inverse t",
    ]);
  });

  // G227: the matrix and vector functions beside det, inv, tran and cross, each with a golden case that exists
  it("dot, norm, rref, trn, eigenvals and egv are tier 0 in the Matrix category, with a golden case that exists", () => {
    const ids = ["fn:dot", "fn:norm", "fn:rref", "fn:trn", "fn:eigenvals", "fn:egv"];
    const here = dirname(fileURLToPath(import.meta.url));
    const golden = new Set(["home", "precision"].flatMap((f) => [...readFileSync(join(here, `../../../tests/golden/${f}.yaml`), "utf8").matchAll(/\bid: "([^"]+)"/g)].map((m) => m[1])));
    const curated = (parse(readFileSync(join(here, "../../../find/functions.yaml"), "utf8")) as { functions: { id: string; golden?: string }[] }).functions;
    const matrix = CATEGORIES.find((c) => c.id === "matrix");
    for (const id of ids) {
      expect(index.byId.get(id)?.tier, id).toBe(0);
      const g = curated.find((f) => f.id === id)?.golden;
      expect(g !== undefined && golden.has(g), `${id}: golden ${g}`).toBe(true);
      expect(matrix?.ids, id).toContain(id);
    }
  });

  it("every audited function and template is in exactly one category, and every category id is in the index", () => {
    const seen = CATEGORIES.flatMap((c) => categoryItems(c, index.items, index.byId).filter((it) => it.kind === "fn" || it.kind === "tmpl").map((it) => it.id));
    const tier0 = index.items.filter((it) => (it.kind === "fn" || it.kind === "tmpl") && it.tier === 0).map((it) => it.id);
    expect([...seen].sort()).toEqual([...tier0].sort());
    for (const c of CATEGORIES) for (const id of c.ids ?? []) expect(index.byId.has(id), id).toBe(true);
  });

  it("c finds the speed of light first, solve and det their functions", () => {
    expect(menu.search("c")[0]?.id).toBe("const:c");
    expect(menu.search("solve")[0]?.id).toBe("fn:solve");
    expect(menu.search("det")[0]?.id).toBe("fn:det");
  });

  it("a category's letters search within it", () => {
    const trig = menu.categories.find((c) => c.id === "cat:trig")?.submenu;
    const hits = trig?.search?.("s") ?? [];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.id).toBe("fn:sin");
    const ids = new Set(trig?.items.map((it) => it.id));
    for (const h of hits) expect(ids.has(h.id), h.id).toBe(true);
  });

  it("each of the 34 units without an exact factor is marked in its row: dB converts only, Da has no exact factor", () => {
    const marked = index.items.filter((it) => unitNote(it) !== undefined);
    expect(marked).toHaveLength(raw.filter((it) => it.kind === "unit" && it.si === undefined).length);
    expect(marked.length).toBe(34);
    expect(itemRow(index.byId.get("unit:dB") as FindItem, () => {}).note).toBe("converts only");
    expect(itemRow(index.byId.get("unit:Da") as FindItem, () => {}).note).toBe("no exact factor");
    expect(itemRow(index.byId.get("unit:km/h") as FindItem, () => {}).note).toBeUndefined();
  });

  it("the preview shows a function's syntax, a constant's value and uncertainty, and 'not checked' for tier 1", () => {
    expect(itemRow(index.byId.get("fn:solve") as FindItem, () => {}).preview).toContain("solve(eq, x)");
    expect(itemRow(index.byId.get("const:c") as FindItem, () => {}).preview).toContain("299792458");
    const g = index.byId.get("const:G") as FindItem;
    expect(itemRow(g, () => {}).preview).toContain(`± ${g.unc}`);
    const tier1 = index.items.find((it) => it.tier === 1) as FindItem;
    expect(itemRow(tier1, () => {}).preview).toContain("not checked");
  });

  // R195: the preview ends with where the key is (G230's `where`), and says nothing of it for a function with no key
  it("the preview of a keyed function ends with its key, and a function with none has no such part", () => {
    const asin = index.byId.get("fn:asin") as FindItem;
    expect(asin.where).toBe("Shift sin");
    expect(itemRow(asin, () => {}).preview).toMatch(/ · Shift sin$/);
    expect(itemRow(index.byId.get("fn:abs") as FindItem, () => {}).preview).toMatch(/ · Shift \(−\), Tmpl$/);
    const solve = index.byId.get("fn:solve") as FindItem;
    expect(solve.where).toBeUndefined();
    expect(itemRow(solve, () => {}).preview).toBe("solve(eq, x) · " + solve.desc);
  });

  it("a constant goes on the line as a chip with its value; an uncertain one is not exact", () => {
    expect(constChipOf(index.byId.get("const:c") as FindItem)).toEqual({ id: "c", symbol: "c", chip: { value: "299792458", exact: true } });
    const g = constChipOf(index.byId.get("const:G") as FindItem);
    expect(g?.chip.exact).toBe(false);
    expect(g?.chip.unc).toBeTruthy();
    expect(constChipOf(index.byId.get("fn:solve") as FindItem)).toBeUndefined();
    // G81: an inexact constant's chip carries its basis and leaves (G80); an exact one carries none
    const mu = index.byId.get("const:mu_0") as FindItem;
    expect(constChipOf(mu)?.chip).toMatchObject({ basis: mu.basis, basisLeaves: mu.basisLeaves });
    expect(constChipOf(mu)?.chip.basis).toContain("pasl_fine_structure");
    expect(constChipOf(index.byId.get("const:c") as FindItem)?.chip).not.toHaveProperty("basis");
  });

  it("picking a row runs the pick with its item", () => {
    menu.search("det")[0]?.run?.();
    expect(picked.map((it) => it.id)).toEqual(["fn:det"]);
  });
});

// R508: the library's functions (a user function with a description) are in the Math key's Find too
describe.skipIf(!full)("Find with live items (R508)", () => {
  const index = makeIndex(raw);
  const pump: FindItem = { id: "userfn:pump_head", kind: "userfn", names: ["pump_head"], title: "pump_head", desc: "pump curve of P-101", tier: 0, insert: "\\operatorname{pump\\_head}\\left(#0\\right)" };
  const live = [pump];
  const menu = findMenu(index, () => {}, undefined, undefined, live);

  it("a library function is found by its name and by a word of its description, with the description in its preview", () => {
    expect(menu.search("pump")[0]?.id).toBe("userfn:pump_head");
    expect(menu.search("curve").map((r) => r.id)).toContain("userfn:pump_head");
    const r = menu.search("pump").find((x) => x.id === "userfn:pump_head");
    expect(r?.preview).toBe("pump_head(…) · pump curve of P-101");
  });

  it("a built-in still comes first on an equal match", () => {
    expect(menu.search("sin")[0]?.id).toBe("fn:sin");
    const tie: FindItem = { ...pump, id: "userfn:sin", names: ["sin"], title: "sin" };
    const ids = findMenu(index, () => {}, undefined, undefined, [tie]).search("sin").map((r) => r.id);
    expect(ids.indexOf("fn:sin")).toBeLessThan(ids.indexOf("userfn:sin"));
  });

  it("without live items nothing of the user's is listed, and the categories are unchanged", () => {
    const plain = findMenu(index, () => {});
    expect(plain.search("pump").map((r) => r.id)).not.toContain("userfn:pump_head");
    expect(menu.categories.map((c) => c.id)).toEqual(plain.categories.map((c) => c.id));
    expect(menu.categories).toHaveLength(12);
  });

  it("only functions with a description are library items, and a slot's Find has none", () => {
    const n = { time: 1, preview: "" };
    const names = [{ name: "pump_head", kind: "fn", desc: "pump curve", ...n }, { name: "typed", kind: "fn", ...n }, { name: "A", kind: "var", desc: "a value", ...n }] as unknown as Parameters<typeof libraryItems>[0];
    expect(libraryItems(names, false).map((it) => it.id)).toEqual(["userfn:pump_head"]);
    expect(libraryItems(names, true)).toEqual([]);
  });

  it("a first key with live items gives a fresh search's hits and reads the warmed index part", () => {
    const ix = makeIndex(raw);
    const liveP: FindItem[] = [{ ...pump, id: "userfn:pa", names: ["pa"], title: "pa" }, pump];
    forgetLastSearch();
    const fresh = FIRST_KEYS.split("").map((ch) => search(ix.prepared, ch, { live: liveP, limit: 5000 }).map((h) => h.item.id));
    forgetLastSearch();
    FIRST_KEYS.split("").forEach((ch) => search(ix.prepared, ch));
    const all = ix.prepared.items;
    ix.prepared.items = []; // the index part can only come from the kept results; the live items are read
    try {
      const warm = FIRST_KEYS.split("").map((ch) => search(ix.prepared, ch, { live: liveP, limit: 5000 }).map((h) => h.item.id));
      expect(warm).toEqual(fresh);
      expect(warm[FIRST_KEYS.indexOf("p")]).toContain("userfn:pump_head");
    } finally {
      ix.prepared.items = all;
    }
  });

  it("a pick of a live row runs the pick with its item", () => {
    const picked: FindItem[] = [];
    findMenu(index, (it) => void picked.push(it), undefined, undefined, live).search("pump")[0]?.run?.();
    expect(picked.map((it) => it.id)).toEqual(["userfn:pump_head"]);
  });
});

describe.skipIf(!full)("the idle load", () => {
  it("prepares the index a slice per idle moment, never in one long task, and gives the same index", async () => {
    let calls = 0;
    // each idle moment has no time left: one slice per moment
    vi.stubGlobal("requestIdleCallback", (cb: IdleRequestCallback) => {
      calls++;
      setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 0 }), 0);
      return calls;
    });
    try {
      const idle = await makeIndexIdle(raw);
      expect(calls).toBe(Math.ceil(raw.length / 200));
      expect(idle.items.map((it) => it.id)).toEqual(makeIndex(raw).items.map((it) => it.id));
      expect(idle.byId.size).toBe(raw.length);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("prepares nothing while a job runs, and goes on when it ends", async () => {
    let calls = 0;
    let jobs = 3; // the first three idle moments come while a job runs
    vi.stubGlobal("requestIdleCallback", (cb: IdleRequestCallback) => {
      calls++;
      setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 0 }), 0);
      return calls;
    });
    pauseWhile(() => jobs-- > 0);
    try {
      const idle = await makeIndexIdle(raw);
      expect(calls).toBe(3 + Math.ceil(raw.length / 200));
      expect(idle.byId.size).toBe(raw.length);
    } finally {
      pauseWhile(() => false);
      vi.unstubAllGlobals();
    }
  });

  it("searches each first key ahead, one per idle moment with room and none while a job runs (R132)", () => {
    const moments: IdleRequestCallback[] = [];
    vi.stubGlobal("requestIdleCallback", (cb: IdleRequestCallback) => moments.push(cb));
    const ix = makeIndex(raw);
    forgetLastSearch();
    let jobs = 1;
    pauseWhile(() => jobs-- > 0);
    try {
      const fresh = FIRST_KEYS.split("").map((ch) => search(ix.prepared, ch).map((h) => h.item.id));
      forgetLastSearch();
      warmFirstKeys(ix.prepared);
      let rounds = 0;
      while (moments.length && rounds++ < 500) {
        const cb = moments.shift() as IdleRequestCallback;
        let left = 1; // one search's room: the callback asks again for the next letter
        cb({ didTimeout: false, timeRemaining: () => (rounds === 2 ? 0 : left-- > 0 ? 50 : 0) });
      }
      expect(rounds).toBe(1 + 1 + FIRST_KEYS.length); // a job running, then no room, then one letter per moment
      const all = ix.prepared.items;
      ix.prepared.items = []; // read, not searched: with no items to search, only the kept results can give hits
      const warm = FIRST_KEYS.split("").map((ch) => search(ix.prepared, ch).map((h) => h.item.id));
      ix.prepared.items = all;
      expect(warm).toEqual(fresh);
    } finally {
      pauseWhile(() => false);
      vi.unstubAllGlobals();
    }
  });
});
