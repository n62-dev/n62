// SPDX-License-Identifier: GPL-3.0-or-later
// The Find query test (docs/04 3.8): tests/tasks/find-queries.yaml against the generated index and the real
// ranking. Gate: every active phrase in the top 3, at least 90 % first. Also the index budgets of 3.3 and 3.9.
// Needs the full generated index: `npm run index` with a qalc build. Skipped with a warning when it is missing or
// holds functions only (a --no-units build); FIND_INDEX=required (the merge gate, docs/shifts/brief.md) fails instead.
import { existsSync, readFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { functionInsert, prepare, search } from "./rank.ts";
import type { FindContext, IndexItem } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const indexFile = join(here, "_gen/find-index.json");
const indexJson = existsSync(indexFile) ? readFileSync(indexFile, "utf8") : "[]";
const hasIndex = (JSON.parse(indexJson) as IndexItem[]).some((it) => it.kind === "unit"); // functions only = --no-units

interface Query { query: string; expect: string; where?: "slot"; note?: string; status?: "pending"; needs?: string }
/** G321: a bare name finds every variant (`items`: id → a word its title holds); `none` is an id no item may have. */
interface Variant { query: string; items: Record<string, string>; none?: string }
const doc = parse(readFileSync(join(here, "../../../tests/tasks/find-queries.yaml"), "utf8")) as { schema: number; queries: Query[]; variants: Variant[] };
const active = doc.queries.filter((q) => q.status !== "pending");
/** G161: `expect: none` rows say what must not be found; the others name the item to find. */
const found = active.filter((q) => q.expect !== "none");
const absent = active.filter((q) => q.expect === "none");
/** A unit slot's Find (app/src/units/menu.ts): units and prefixes only, units first. */
const SLOT: FindContext = { filter: ["unit", "pfx"], prefer: ["unit"] };
const ctxOf = (q: Query): FindContext => (q.where === "slot" ? SLOT : {});

describe("find-queries.yaml", () => {
  it("has 205 active phrases (19 that find no unit) and 2 pending ones, each saying what it needs, no duplicates in one place", () => {
    expect(doc.schema).toBe(1);
    expect(active.length).toBe(205);
    expect(absent.length).toBe(19);
    for (const q of doc.queries) expect([undefined, "slot"], q.query).toContain(q.where);
    expect(doc.queries.length - active.length).toBe(2);
    for (const q of doc.queries.filter((r) => r.status === "pending")) expect(q.needs, q.query).toBeTruthy(); // G510: a pending row names what it waits for
    for (const q of active) expect(q.needs, q.query).toBeUndefined();
    expect(new Set(doc.queries.map((q) => `${q.where ?? ""}|${q.query}`)).size).toBe(doc.queries.length); // (G402: a phrase may be a row in a slot too)
    for (const q of doc.queries) expect(q.query, q.query).toBe(q.query.toLowerCase()); // Find types lower case only
  });
});

describe.skipIf(!hasIndex)("Find index and query test", () => {
  const json = indexJson;
  const items = JSON.parse(json) as IndexItem[];
  const index = prepare(items);
  const byId = new Map(items.map((it) => [it.id, it]));

  it("stays within its budgets: ≤ 400 kB raw, ≤ 100 kB gzip", () => {
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(400_000);
    expect(gzipSync(json, { level: 9 }).length).toBeLessThanOrEqual(100_000);
  });

  it("holds every kind, unique ids, no currencies, the fields of the schema", () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const k of ["fn", "tmpl", "const", "unit", "pfx"]) expect(items.some((i) => i.kind === k), k).toBe(true);
    for (const it of items) {
      expect(it.id.startsWith(`${it.kind}:`), it.id).toBe(true);
      expect(it.names.length, it.id).toBeGreaterThan(0);
      expect(it.title, it.id).toBeTruthy();
      // a tier-1 function's insert is left out of the index and filled in by prepare() (decisions.md G4 item 1)
      if (it.kind === "fn" && it.tier === 1) expect(it.insert, it.id).toBeUndefined();
      else expect(it.insert, it.id).toBeTruthy();
      expect([0, 1]).toContain(it.tier);
      expect(/currency|^unit:(EUR|USD|GBP|JPY|CHF|BTC)\b/i.test(`${it.id} ${it.title}`), it.id).toBe(false);
      if (it.kind === "const") expect(it.value, it.id).toBeTruthy();
    }
  });

  it("every prepared item has its insert; a tier-1 function's is the \\operatorname template of its name", () => {
    for (const p of index.items) expect(p.item.insert, p.item.id).toBeTruthy();
    const uniform = index.items.find((p) => p.item.id === "fn:uniform_cdf")?.item;
    expect(uniform?.tier).toBe(1);
    expect(uniform?.insert).toBe("\\operatorname{uniform\\_cdf}\\left(#0\\right)");
    expect(functionInsert("fn:uniform_cdf")).toBe(uniform?.insert);
  });

  it("names every expected id of an active phrase", () => {
    const missing = found.filter((q) => !byId.has(q.expect)).map((q) => `${q.query} -> ${q.expect}`);
    expect(missing).toEqual([]);
  });

  it("ranks every phrase in the top 3, at least 90 % first", () => {
    const rows = found.map((q) => {
      const hits = search(index, q.query, ctxOf(q)).slice(0, 3).map((h) => h.item.id);
      return { q, rank: hits.indexOf(q.expect) + 1, top: hits };
    });
    const first = rows.filter((r) => r.rank === 1).length;
    const report = rows.filter((r) => r.rank !== 1).map((r) => `${r.q.query} -> ${r.q.expect}: ${r.rank || "not in top 3"} [${r.top.join(", ")}]`);
    console.log(`find queries: ${first}/${rows.length} first, ${rows.filter((r) => r.rank > 0).length}/${rows.length} in the top 3`
      + (report.length ? `\n  ${report.join("\n  ")}` : ""));
    expect(rows.filter((r) => r.rank === 0).map((r) => r.q.query)).toEqual([]);
    expect(first / rows.length).toBeGreaterThanOrEqual(0.9);
  });

  it("finds no unit for a gauge reading (G161: psig is not psi, barg not bar) or a compound Find lacks (G402: s/m is not m/s)", () => {
    const wrong = absent.map((q) => ({ q: q.query, units: search(index, q.query, ctxOf(q)).slice(0, 3).filter((h) => h.item.kind === "unit").map((h) => h.item.id) }));
    expect(wrong.filter((w) => w.units.length)).toEqual([]);
  });

  it("G578: nPr is curated like nCr: its title, its plain names, tier 0", () => {
    const perm = byId.get("fn:perm");
    expect(perm?.title).toBe("Permutations (nPr)");
    expect(perm?.tier).toBe(0);
    for (const n of ["npr", "permutation", "permutations", "arrangements"]) expect(perm?.names.map((x) => x.toLowerCase()), n).toContain(n);
  });

  it("G321: a bare name finds the US and UK variants, each with its country in its title; no item keeps the bare id", () => {
    expect(doc.variants.length).toBeGreaterThan(0);
    for (const v of doc.variants) {
      const top = search(index, v.query).slice(0, 3).map((h) => h.item.id);
      for (const [id, word] of Object.entries(v.items)) {
        expect(top, `${v.query} -> ${id}`).toContain(id);
        expect(byId.get(id)?.title, id).toContain(word);
      }
      if (v.none) expect(byId.has(v.none), v.none).toBe(false);
    }
  });

  it("takes well under 16 ms per key on the desktop (the device gate is ?bench=find)", () => {
    const keys = active.flatMap((q) => [...q.query].map((_, i) => q.query.slice(0, i + 1)));
    for (const k of keys.slice(0, 50)) search(index, k); // warm up
    // the best of 3 rounds per key, so a busy machine (a typecheck alongside) does not fail it
    const times = keys.map(() => Infinity);
    for (let r = 0; r < 3; r++) keys.forEach((k, i) => { const t = performance.now(); search(index, k); times[i] = Math.min(times[i] ?? Infinity, performance.now() - t); });
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)] ?? 0;
    console.log(`find queries: ${keys.length} keys, p50 ${(times[times.length >> 1] ?? 0).toFixed(2)} ms, p95 ${p95.toFixed(2)} ms`);
    // On a busy host (1-minute load above the core count) a wall-clock bar says nothing; the device gate ?bench=find is the real one (B13).
    const busy = loadavg()[0] ?? 0;
    if (busy > cpus().length) { console.warn(`find queries: host load ${busy.toFixed(1)} > ${cpus().length} cores; the p95 assertion is skipped`); return; }
    expect(p95).toBeLessThan(8);
  }, 60_000); // 3 rounds over every key take over 5 s on a loaded host; the load check above, not vitest's timeout, decides
});

it("finds the full generated index (otherwise the query test was skipped)", () => {
  if (hasIndex) return;
  const why = existsSync(indexFile) ? "holds functions only (a --no-units build)" : "is missing";
  const msg = `app/src/find/_gen/find-index.json ${why}; run npm run index`;
  if (process.env["FIND_INDEX"] === "required") expect.fail(msg);
  console.warn(`queries.test: ${msg}; the query test was skipped`);
});
