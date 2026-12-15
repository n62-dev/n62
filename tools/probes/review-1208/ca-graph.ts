// SPDX-License-Identifier: GPL-3.0-or-later
// Night review 2026-12-08, hunt ca: the source import graph of app/src, read with import-rules.ts's own reader.
//   env -C <worktree>/app npx tsx <this file> <worktree>/app [section]
// Sections (all when none is named):
//   start   - every file the start chunk reaches (static value imports from src/main.ts), its raw bytes and its gzip
//             alone with comments stripped (a source estimate; no build), largest first, and the sum.
//   lazyin  - files in the start reach that only one start file imports (cut candidates), with what imports them.
//   rule3   - rule 3 widened: every main-thread file outside src/engine/ (all folders, not only units/views/state/apps)
//             that reaches a WORKER_ENGINE module by static value imports.
//   dead    - files no root reaches by static, dynamic (import()) or `new URL(...)` edges; roots: src/main.ts, the
//             worker entries, *.test.ts files (a file reached only from tests is listed apart).
//   exports - exported names (export function/const/class/let) that no other non-test file names at all (text search).
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { gzipSync } from "node:zlib";
import { importsOf, readSources, startReach, WORKER_ENGINE, UNIT_WORKER_FILES } from "../../../app/scripts/import-rules.ts";

const app = process.argv[2]!;
const want = process.argv[3];
// optional 4th argument: a git revision; the sources (non-test .ts and .svelte under app/src) are read from it
const rev = process.argv[4];
function readRev(r: string): Record<string, string> {
  const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
  const repo = join(app, "..");
  const names = execFileSync("git", ["-C", repo, "ls-tree", "-r", "--name-only", r, "app/src"], { encoding: "utf8" }).split("\n").filter((n) => /\.(ts|svelte)$/.test(n) && !/\.(test|spec)\.ts$/.test(n));
  const out: Record<string, string> = {};
  for (const n of names) out[n.slice(4)] = execFileSync("git", ["-C", repo, "show", `${r}:${n}`], { encoding: "utf8", maxBuffer: 1 << 26 });
  return out;
}
const src = rev ? readRev(rev) : readSources(app);
const strip = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/<!--[\s\S]*?-->/g, "").replace(/\n\s*\n/g, "\n");
const gz = (t: string): number => gzipSync(Buffer.from(t)).length;
const res = (from: string, spec: string): string | null => {
  if (!spec.startsWith(".")) return null;
  const p = posix.normalize(posix.join(posix.dirname(from), spec));
  for (const c of [p, `${p}.ts`, `${p}/index.ts`]) if (Object.hasOwn(src, c)) return c;
  return null;
};

if (!want || want === "start") {
  const reach = [...startReach(src)];
  const rows = reach.map((f) => ({ f, raw: src[f]!.length, g: gz(strip(src[f]!)) })).sort((a, b) => b.g - a.g);
  console.log(`== start reach: ${rows.length} files, ${rows.reduce((s, r) => s + r.raw, 0)} B source, ${rows.reduce((s, r) => s + gz(strip(src[r.f]!)), 0)} B gzip-alone stripped`);
  for (const r of rows) console.log(`${String(r.g).padStart(6)} gz ${String(r.raw).padStart(7)} raw  ${r.f}`);
}

if (!want || want === "lazyin") {
  const reach = startReach(src);
  const by = new Map<string, string[]>();
  for (const f of reach) for (const i of importsOf(src[f]!)) {
    if (i.type) continue;
    const to = res(f, i.spec);
    if (to && reach.has(to)) by.set(to, [...(by.get(to) ?? []), `${f}:${i.line}`]);
  }
  console.log("== start files imported by exactly one start file");
  for (const [to, from] of [...by].filter(([, v]) => v.length === 1).sort()) console.log(`${to}  <-  ${from[0]}`);
}

if (!want || want === "rule3") {
  console.log("== rule 3 widened");
  for (const f of Object.keys(src).sort()) {
    if (f.startsWith("src/engine/") || UNIT_WORKER_FILES.has(f) || f.endsWith(".worker.ts")) continue;
    const seen = new Set([f]);
    const parent = new Map<string, string>();
    const q = [f];
    while (q.length) {
      const c = q.shift()!;
      for (const i of importsOf(src[c]!)) {
        if (i.type) continue;
        const to = res(c, i.spec);
        if (!to || seen.has(to)) continue;
        seen.add(to);
        parent.set(to, c);
        if (WORKER_ENGINE.has(to)) {
          const path = [to];
          for (let p = parent.get(to); p; p = parent.get(p)) path.unshift(p);
          console.log(path.join(" -> "));
        } else q.push(to);
      }
    }
  }
}

if (!want || want === "dead") {
  const all = new Map<string, string>();
  const walk = (d: string): void => {
    for (const e of require("node:fs").readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|svelte)$/.test(e.name)) all.set(p.slice(app.length + 1).split("\\").join("/"), readFileSync(p, "utf8"));
    }
  };
  walk(join(app, "src"));
  const edges = (f: string): string[] => {
    const t = all.get(f)!;
    const out: string[] = [];
    const specs = [...t.matchAll(/(?:from\s*|import\s*\(\s*|import\s+|new URL\(\s*)["'`](\.[^"'`]+)["'`]/g)].map((m) => m[1]!);
    for (const s of specs) {
      const p = posix.normalize(posix.join(posix.dirname(f), s.replace(/\?.*$/, "")));
      for (const c of [p, `${p}.ts`, `${p}/index.ts`]) if (all.has(c)) { out.push(c); break; }
    }
    return out;
  };
  const reachFrom = (roots: string[]): Set<string> => {
    const seen = new Set<string>();
    const st = [...roots];
    while (st.length) { const f = st.pop()!; if (seen.has(f)) continue; seen.add(f); st.push(...edges(f)); }
    return seen;
  };
  const isT = (f: string): boolean => /\.(test|spec)\.ts$/.test(f) || /test-?helpers?|testing/i.test(f);
  const prod = reachFrom(["src/main.ts", ...[...all.keys()].filter((f) => f.endsWith(".worker.ts"))]);
  const tests = reachFrom([...all.keys()].filter(isT));
  console.log("== not reached from main.ts or a worker entry (static, import(), new URL)");
  for (const f of [...all.keys()].sort()) if (!prod.has(f) && !isT(f)) console.log(`${tests.has(f) ? "tests only" : "nothing   "}  ${f}  (${all.get(f)!.length} B)`);
}

if (!want || want === "cycles") {
  // strongly connected components of the static value-import graph (Tarjan); a cycle of size > 1 is listed
  const files = Object.keys(src);
  const adj = new Map(files.map((f) => [f, importsOf(src[f]!).filter((i) => !i.type).map((i) => res(f, i.spec)).filter((x): x is string => x !== null)]));
  let idx = 0;
  const index = new Map<string, number>(), low = new Map<string, number>(), on = new Set<string>(), st: string[] = [];
  const out: string[][] = [];
  const strong = (v: string): void => {
    index.set(v, idx); low.set(v, idx); idx++; st.push(v); on.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!index.has(w)) { strong(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const c: string[] = [];
      let w: string;
      do { w = st.pop()!; on.delete(w); c.push(w); } while (w !== v);
      if (c.length > 1) out.push(c.sort());
    }
  };
  for (const f of files) if (!index.has(f)) strong(f);
  console.log(`== value-import cycles: ${out.length}`);
  for (const c of out.sort((a, b) => b.length - a.length)) console.log(`${c.length}: ${c.join(" ")}`);
}

if (!want || want === "exports") {
  const prodFiles = Object.keys(src);
  const text = prodFiles.map((f) => src[f]!).join("\n");
  console.log("== exported names no other non-test source names");
  for (const f of prodFiles.sort()) {
    for (const m of src[f]!.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
      const name = m[1]!;
      const re = new RegExp(`\\b${name.replace(/\$/g, "\\$")}\\b`, "g");
      const own = (src[f]!.match(re) ?? []).length;
      const total = (text.match(re) ?? []).length;
      if (total === own) console.log(`${f}  ${name}  (${own === 1 ? "unused even inside" : "used inside only"})`);
    }
  }
}
