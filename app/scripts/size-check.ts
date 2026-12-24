// SPDX-License-Identifier: GPL-3.0-or-later
// The size test (docs/04 section 8.3): reads Vite's manifest (dist/.vite/manifest.json, `build.manifest: true`) and the
// build output, and exits 1 when a chunk is over its budget. Run by `npm run build` (so by build.sh) and as `npm run size`.
//   node scripts/size-check.ts [distDir]        # default: app/dist
// The Start chunk is the entry plus every chunk it imports statically (manifest `imports`, transitively), because all of it loads at start.
// It must be one JS file, the entry (R294).
// Units are Vite's: 1 kB = 1000 B, 1 MB = 1,000,000 B (so today's 142.62 kB start chunk is 142,626 B). Gzip is zlib's
// default level, which is what `vite build` reports. Budgets for chunks that don't exist yet (Find, Units, qalc) apply
// as soon as they appear in the build; until then they print as "not built". To change a budget, change docs/04 8.3 too.
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { precacheFiles } from "../vite-plugin-pwa-lite.ts";

const KB = 1000;
const MB = 1_000_000;

interface ManifestChunk {
  file: string;
  src?: string;
  /** Rollup's name of the chunk: a shared chunk has no `src`, only a name (the file's base name, e.g. "finder"). */
  name?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  /** Manifest keys of the chunks this one imports statically (loaded with it). `dynamicImports` load later and are not listed here. */
  imports?: string[];
}

/** One budgeted thing: the files it covers (paths relative to dist) and its limits in bytes. */
interface Subject {
  rule: string;
  files: string[];
  rawMax?: number;
  gzipMax?: number;
  brotliMax?: number;
}

export interface Row {
  rule: string;
  files: string[];
  raw: number;
  gzip: number;
  brotli: number;
  rawMax: number | undefined;
  gzipMax: number | undefined;
  brotliMax: number | undefined;
  failures: string[];
}

export interface Report {
  rows: Row[];
  /** Rules whose chunk is not in this build (yet). */
  notBuilt: string[];
  failures: string[];
}

/** Vite writes sources relative to the project root, so a path in node_modules can start with "../../": strip those. */
function normalSrc(src: string | undefined): string {
  return (src ?? "").replace(/^(\.\.\/)+/, "");
}

/** G163: the app modules (paths from app/, e.g. `src/units/row.ts`) each emitted chunk holds, by chunk file, written by
 *  vite-plugin-chunk-modules.ts to dist/.vite/chunk-modules.json; the manifest lists no modules. Absent in a fake dist. */
export const CHUNK_MODULES = ".vite/chunk-modules.json";
function readChunkModules(dist: string): Record<string, string[]> | null {
  const path = join(dist, CHUNK_MODULES);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Record<string, string[]>) : null;
}

/** G163: the shared chunks (no src, not loaded at start) that hold a module under `prefix`: Rollup hoists a module that
 *  two lazy chunks import into a chunk of its own, and the entry-only sum would not see it. */
export function sharedChunksHolding(manifest: Record<string, ManifestChunk>, modules: Record<string, string[]> | null, prefix: string): string[] {
  if (modules === null) return [];
  const start = new Set(startFiles(manifest));
  return Object.values(manifest)
    .filter((c) => !c.isEntry && !c.isDynamicEntry && c.src === undefined && !start.has(c.file) && (modules[c.file] ?? []).some((m) => m.startsWith(prefix)))
    .map((c) => c.file);
}

/** A272: a file's text with every hashed name held fixed. Vite names its files `<name>-<8 characters>.<ext>` (and the Find index
 *  the same), the engine `giac.<16 hex digits>.<ext>`; the start chunk lists them, and a new hash gzips a few bytes differently with
 *  no source change. Each hash becomes the same number of `~`, so the length and everything else stay. Gzip and brotli measure this. */
export function hashFree(buf: Buffer): Buffer {
  const text = buf.toString("latin1").replace(/([-.])[\w-]{8}(?=\.(?:m?js|css|json|wasm|html|svg|png|woff2?)\b)|(\.)[0-9a-f]{16}(?=\.(?:m?js|wasm)\b)/g, (m, a?: string) => (a === undefined ? "." : a) + "~".repeat(m.length - 1));
  return Buffer.from(text, "latin1");
}
/** Files whose text names other files: only these go through hashFree (a wasm's bytes are measured as they are). */
const NAMING = /\.(?:m?js|css|json|html)$/;

function readManifest(dist: string): Record<string, ManifestChunk> {
  const path = join(dist, ".vite/manifest.json");
  if (!existsSync(path)) throw new Error(`size-check: no ${path}; build with build.manifest: true (vite.config.ts)`);
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, ManifestChunk>;
}

/** The files loaded at start: every entry chunk plus every chunk it imports, transitively (the manifest's `imports`, not `dynamicImports`). Each file once. */
export function startFiles(manifest: Record<string, ManifestChunk>): string[] {
  const files = new Set<string>();
  const seen = new Set<string>();
  const visit = (key: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (chunk === undefined) throw new Error(`size-check: the manifest imports "${key}", which it does not list`);
    files.add(chunk.file);
    for (const dep of chunk.imports ?? []) visit(dep);
  };
  for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key);
  return [...files];
}

/** R294 (archive/r21-chunks.md): the start is one JS file, the entry. Another JS file in `startFiles` means Rolldown cut a start
 *  module out of the entry (a lazy chunk imports a value from it); vite.config.ts's `$initial` group forbids that cut. Returns the extra files. */
export function extraStartFiles(manifest: Record<string, ManifestChunk>): string[] {
  const entries = new Set(Object.values(manifest).filter((c) => c.isEntry).map((c) => c.file));
  return startFiles(manifest).filter((f) => /\.m?js$/.test(f) && !entries.has(f));
}

/** G163: the unit view's entries plus the shared chunks that hold its modules, raw, pinned at their measure so they cannot
 *  grow unseen (decisions.md R24b and R24c: G163, Opus pass 62); raised only with its reason in a report, as START_PIN_GZIP
 *  is: to the branch's measure plus 0.05 kB, rounded up to the next 0.01 kB. Only the newest raise is written here; the
 *  earlier ones are in git (A161): `git log -L '/^export const UNIT_VIEW_PIN_RAW/,+1:app/scripts/size-check.ts'`.
 *  102.41 → 103.92 kB, two raises merged (R348, an equation's verdict drawn with a row, +1.20 kB in the unit view's own
 *  chunks; R521, Solve with units: G500's units/solveJob.ts now runs, from Solve's lazy withUnits.ts, so the modules it
 *  shares with the unit view, units/messages.ts the largest, are cut out of open.ts into shared chunks, and units/calc.ts
 *  exports the factor table's loader, +0.32 kB): R348 measured 103.55 kB, the merged tree 103.869 kB (R521f1); + 0.05 kB. */
export const UNIT_VIEW_PIN_RAW = 103_920;

/** The budgets of docs/04 section 8.3 that apply to files of the build; the device bars are not here. */
function subjects(manifest: Record<string, ManifestChunk>, all: string[], modules: Record<string, string[]> | null): { present: Subject[]; absent: string[]; missing: string[] } {
  const chunks = Object.values(manifest);
  const present: Subject[] = [];
  const absent: string[] = [];
  const missing: string[] = [];
  const add = (rule: string, files: string[], limits: Omit<Subject, "rule" | "files">, required = false): void => {
    if (files.length > 0) present.push({ rule, files, ...limits });
    else (required ? missing : absent).push(rule);
  };
  const dynamic = (prefix: string): string[] => chunks.filter((c) => c.isDynamicEntry && normalSrc(c.src).startsWith(prefix)).map((c) => c.file);

  add("Start chunk", startFiles(manifest), { rawMax: 180 * KB, gzipMax: 63 * KB });
  add("MathLive chunk", chunks.filter((c) => /(^|\/)mathlive\/mathlive\.min\.m?js$/.test(normalSrc(c.src))).map((c) => c.file), { rawMax: 830 * KB });
  // The chunk that holds src/find/finder.ts, whether it is a dynamic entry (src in the manifest) or a shared chunk
  // (units/find.ts and units/menu.ts import it statically, so Rollup names it "finder" and the manifest has no src).
  // Required: a build without it is a failure, not "not built yet" (the rule once matched nothing for weeks).
  add("Find UI chunk", [...new Set(chunks.filter((c) => normalSrc(c.src) === "src/find/finder.ts" || c.name === "finder").map((c) => c.file))], { rawMax: 30 * KB }, true);
  // The unit view (G16, R24c): one rule over src/units/, so it covers the UI chunk (units/open.ts) and the builder that
  // Calc.units() loads with the factor table on its first call (units/calc.ts); the bar that counts is the first unit result
  // < 1 s on the Tab One (decisions.md, Units: G81, R24b and R24c). A package that grows them raises the cap with its reason,
  // to the branch's measure plus 0.05 kB; the owner keeps such raises (2026-11-14): the code is lazy, outside the start chunk.
  // Only the newest raise is written here; the earlier ones are in git:
  // `git log -L '/^ *add."Unit view chunk"/,+1:app/scripts/size-check.ts'`.
  // 56.63 → 54.72 kB, a cut (R521, Solve with units: units/messages.ts and what else Solve shares with the view moved from
  // open into shared chunks, which the pin below counts): R348 measured 56.58 kB, the merged tree 54.664 kB (-1.92 kB); + 0.05 kB.
  add("Unit view chunk", dynamic("src/units/"), { rawMax: 54.72 * KB });
  // G163: Rollup hoists the units modules that two lazy chunks import (factors.ts with the builder, slot.ts, the cells'
  // store) into shared chunks, which the row above does not see (as finder.ts once was for Find). This row is the unit
  // view's whole code: its entries plus every shared chunk that holds a src/units/ module. Its bar is a pin at today's
  // measure, not the 39 kB (decisions.md R24b and R24c: G163, Opus pass 62); a package that grows the unit code raises it with a reason.
  const unitEntries = dynamic("src/units/");
  add("Unit view + shared", unitEntries.length > 0 ? [...unitEntries, ...sharedChunksHolding(manifest, modules, "src/units/")] : [], { rawMax: UNIT_VIEW_PIN_RAW });
  // The index and qalc have no fixed place yet (G4 and A2 decide); these match by location and name, so they apply wherever they land.
  add("Find index asset", all.filter((f) => f.startsWith("find/") || /(^|\/)find-index[^/]*$/.test(f)), { rawMax: 400 * KB, gzipMax: 100 * KB });
  add("qalc wasm + glue", all.filter((f) => /(^|\/)qalc[^/]*\.(wasm|mjs|js)$/.test(f)), { brotliMax: 1 * MB });
  present.push({ rule: "Precache total", files: all, rawMax: 18 * MB });
  return { present, absent, missing };
}

/** Views that only draw an open sheet stay out of the start chunk (R46): each must be its own dynamic chunk, not in `startFiles`. */
export const LAZY_VIEWS = ["src/views/Sheet.svelte"];

/** R91: code that only runs after a key press or once a result is in stays out of the start chunk too: the sheet's keys
 *  and the palette cells (loaded with the sheet's view), the result tidy-up, the palettes with their names. R70f1: how a
 *  key acts on the entry line's field, and the field's set-up (entry/field.ts, loaded with MathLive). R97: the update
 *  note's button and style (views/UpdateNote.svelte), which show only when an update waits. R103: the stored data's
 *  migration steps (state/migrations.ts, with the angle rewrite), loaded only for a record that has a step to run. R151:
 *  the sheet's model (views/sheet.svelte.ts), loaded with the sheet's view or by the first sheet that opens before it. A66f1: the key click's code (input/click.ts), loaded only
 *  when the Key click setting is on. R264: the stored rows' reader (state/storedItem.ts), loaded beside the history's start
 *  read, and engine/giacPrint.ts, a shared lazy chunk (the start reads its part engine/giacPrintStart.ts). R276: a history
 *  row's swipe and hold (views/rowGesturesCode.ts: rowSwipe.ts, apps/longpress.ts), fetched when idle (views/rowGestures.ts).
 *  R320: the press counters (state/taps.svelte.ts with state/pressCount.ts), fetched when idle behind the session's front
 *  (state/tapsFront.svelte.ts); and S58's five, of which three sit inside another lazy chunk (lazyFailures reads
 *  chunk-modules.json): views/statSheet.ts, views/helpSheet.ts, views/matrixGrid.svelte.ts (the matrix sheet's chunk),
 *  entry/cursorFn.ts (helpSheet's), engine/decimalLatex.ts (solve's). R362 (S58 cuts 1 and 4): the shell's app-opening part
 *  (apps/shellOpen.ts) with the view tabs' icons (views/icons.ts), loaded by the first app key. R782 (S58 cut 3 and the bar's
 *  left side): Android back's layers (input/backLayer.ts, behind input/backLayerFront.ts, loaded when idle); the bay's view
 *  icons (views/AppViews.svelte, drawn only in an open app, so it rides in the shell's app-opening chunk); the stored log's
 *  load check (engine/defsCheck.ts, split from defs.ts: the engine reads the stored log in parallel with the store, the
 *  start chunk keeps only the log's own functions). R791 (fix round 1): the renderer's macro table (render/macros.ts with
 *  entry/macroTable.ts), loaded with MathLive (render/mathlive.svelte.ts). R930: a job's call and result (state/jobRun.ts, with the
 *  item chunk), the field's set-up (entry/fieldUp.ts, with MathLive), the Apps and ☰ rows (apps/shellSheets.ts, with the sheet's
 *  model) and the port's pass of a result (calc/portKeys.ts, with the word store).
 *  G792: Fmt's cycle and FIX setters (state/modeSets.ts). R965: a number's drawing (state/displayMode.ts, sigmaDigits.ts, engine/format.ts).
 *  G505f1: the info line's words (i18n/enInfo.ts, apps/infoLine.ts), one chunk shared by Solve's and Function's views. */
export const LAZY_PARTS = ["src/views/sheetKeys.ts", "src/views/tmplSheet.ts", "src/render/tidy.ts", "src/keyboard/shiftPalettes.ts", "src/units/open.ts", "src/entry/field.ts", "src/state/handOver.ts", "src/views/UpdateNote.svelte", "src/views/tipsHost.ts", "src/state/migrations.ts", "src/keyboard/keyNames.ts", "src/views/sheet.svelte.ts", "src/input/click.ts", "src/state/resultItem.ts", "src/state/storedItem.ts", "src/engine/giacPrint.ts", "src/views/rowGesturesCode.ts", "src/apps/longpress.ts", "src/state/taps.svelte.ts", "src/state/pressCount.ts", "src/views/statSheet.ts", "src/views/helpSheet.ts", "src/views/matrixGrid.svelte.ts", "src/entry/cursorFn.ts", "src/engine/decimalLatex.ts", "src/apps/shellOpen.ts", "src/views/icons.ts", "src/input/backLayer.ts", "src/views/AppViews.svelte", "src/engine/defsCheck.ts", "src/engine/rational.ts", "src/engine/readFacts.ts", "src/render/longInsert.ts", "src/render/macros.ts", "src/entry/macroTable.ts", "src/state/jobRun.ts", "src/entry/fieldUp.ts", "src/apps/shellSheets.ts", "src/calc/portKeys.ts", "src/state/modeSets.ts", "src/state/displayMode.ts", "src/engine/format.ts", "src/state/sigmaDigits.ts", "src/i18n/enInfo.ts", "src/apps/infoLine.ts"];

/** R91's pin: the start chunk is at most this many bytes gzip, under the budget of 63 kB (the pin kept its value when the
 *  budget was raised from 61 kB, 2026-11-09). Gzip and brotli hold Vite's hashed file names fixed (hashFree, A272), so a new
 *  lazy-chunk, Find-index or engine hash does not move it. A package past the pin raises it with a reason, here and in
 *  docs/04 8.3: to its branch's size after merging phase-1 plus 0.05 kB (build noise and merges in flight), rounded up to
 *  10 B; a cut lowers it. Only the newest raise is written here; every earlier one, with its sizes and reason, is in git
 *  (A161; rules section 10): `git log -L '/^export const START_PIN_GZIP/,+1:app/scripts/size-check.ts'` and the package reports.
 *  62,410 → 62,490 B (G500, Solve's unit job): the branch merged with phase-1 c0e536261 measures 62,433 B (176,441 B
 *  raw), 62,400 B without the port's two methods the package adds (EngineCalc.unitDims, WorkerEngine.unitDims; solveJob.ts
 *  stays lazy). 62,433 B + 0.05 kB, up to 10 B. */
export const START_PIN_GZIP = 62_490;

/** R103 (vr-4): the classic inline scripts of index.html run before the first paint, outside every chunk: the stored look
 *  (R50e) and the too-old WebView check. Their gzip sizes, each script alone and summed (as the start chunk sums its
 *  files), are pinned here. 1.53 kB (R103): the build of phase-1 d075b9c measures 1528 B (the look 858 B, the check
 *  670 B; 2993 B raw), rounded up to the next 0.01 kB, since the look's map of hashed theme files moves a byte or two.
 *  A package that grows them raises the pin with a reason, here and in docs/04 8.3. */
export const INLINE_PIN_GZIP = 1_530;

/** The text of each classic inline script (a `<script>` without `src`, not a module) in an HTML page, in order. */
export function inlineScripts(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1] ?? "";
    if (!/\bsrc\s*=/i.test(attrs) && !/\btype\s*=\s*["']?module/i.test(attrs)) out.push(m[2] ?? "");
  }
  return out;
}

/** The row of index.html's inline scripts, or null when the build has no index.html. */
function inlineRow(dist: string): Row | null {
  const index = join(dist, "index.html");
  if (!existsSync(index)) return null;
  const scripts = inlineScripts(readFileSync(index, "utf8")).map((t) => Buffer.from(t));
  const raw = scripts.reduce((n, b) => n + b.length, 0);
  const gzip = scripts.reduce((n, b) => n + gzipSync(hashFree(b)).length, 0);
  const failures = gzip > INLINE_PIN_GZIP ? [`Inline scripts: index.html's inline scripts are pinned at ${kB(INLINE_PIN_GZIP)} gzip (R103), now ${kB(gzip)}: they run before the first paint; move work into the bundle, or raise INLINE_PIN_GZIP in size-check.ts with a reason`] : [];
  return { rule: "Inline scripts", files: ["index.html"], raw, gzip, brotli: 0, rawMax: undefined, gzipMax: INLINE_PIN_GZIP, brotliMax: undefined, failures };
}

/** Failures for the start chunk's row when it is over the pin. */
export function checkStartPin(row: Row): string[] {
  return row.gzip > START_PIN_GZIP ? [`${row.rule} is pinned at ${kB(START_PIN_GZIP)} gzip (R91), now ${kB(row.gzip)}: split more out of it, or raise START_PIN_GZIP in size-check.ts with a reason (it stays under the budget of ${kB(row.gzipMax ?? 0)})`] : [];
}

/** The chunk of `src` when it is loaded on demand: a dynamic entry (src in the manifest), or a shared chunk Rollup named
 *  after it (no src: a lazy chunk imports it statically too, as state/backup.ts does state/migrations.ts, R103). */
function lazyChunk(manifest: Record<string, ManifestChunk>, src: string): ManifestChunk | undefined {
  const name = src.replace(/^.*\//, "").replace(/\.[^.]+$/, "");
  const chunks = Object.values(manifest);
  return chunks.find((c) => c.isDynamicEntry && normalSrc(c.src) === src) ?? chunks.find((c) => c.src === undefined && c.name === name);
}

/** Failures for `srcs` that are loaded at start, or (R320, S58) in no chunk of the build. With chunk-modules.json (a real
 *  build), a module passes when no start file holds it, so a module inside another lazy chunk (views/matrixGrid.svelte.ts
 *  in the matrix sheet's) passes; without it (a fake dist), by name: a dynamic chunk of its own, or a shared one named after it. */
export function lazyFailures(dist: string, srcs: readonly string[]): string[] {
  const manifest = readManifest(dist);
  const start = new Set(startFiles(manifest));
  const modules = readChunkModules(dist);
  const failures: string[] = [];
  for (const src of srcs) {
    if (modules !== null) {
      const held = Object.keys(modules).filter((file) => modules[file]?.includes(src));
      const atStart = held.find((file) => start.has(file));
      if (held.length === 0) failures.push(`${src} is in no chunk of this build`);
      else if (atStart !== undefined) failures.push(`${src} (${atStart}) is loaded at start`);
      continue;
    }
    const chunk = lazyChunk(manifest, src);
    if (chunk === undefined) failures.push(`${src} is not a dynamic chunk: it is in the start chunk (import it with import())`);
    else if (start.has(chunk.file)) failures.push(`${src} (${chunk.file}) is loaded at start`);
  }
  return failures;
}

/** Failures for lazy views that are missing as a dynamic chunk, or that are loaded at start. */
export const checkSplits = (dist: string): string[] => lazyFailures(dist, LAZY_VIEWS);

/** Failures for the R91 parts, likewise. */
export const checkLazyParts = (dist: string): string[] => lazyFailures(dist, LAZY_PARTS);

/** The newest modification time (ms) of any file under `dir`; 0 when it does not exist. */
function newestMtime(dir: string): number {
  if (!existsSync(dir)) return 0;
  let newest = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    newest = Math.max(newest, e.isDirectory() ? newestMtime(p) : statSync(p).mtimeMs);
  }
  return newest;
}

/** A message when `dist/index.html` is older than the newest file under app/src/ or spec/ (a stale build measures old code); else null. */
export function staleMessage(dist: string): string | null {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  const index = join(dist, "index.html");
  if (!existsSync(index)) return null;
  const built = statSync(index).mtimeMs;
  const newest = Math.max(newestMtime(join(root, "app/src")), newestMtime(join(root, "spec")));
  return built < newest ? `size-check: ${index} is older than the newest file under app/src/ or spec/; run npm run build first` : null;
}

const kB = (n: number): string => `${(n / KB).toFixed(2)} kB`;

/** Measure `dist` against the budgets. Pure apart from reading files; the CLI prints and sets the exit code. */
export function checkSizes(dist: string): Report {
  const all = precacheFiles(dist);
  const { present, absent, missing } = subjects(readManifest(dist), all, readChunkModules(dist));
  const rows: Row[] = [];
  for (const s of present) {
    let raw = 0;
    let gzip = 0;
    let brotli = 0;
    const isTotal = s.rule === "Precache total";
    for (const f of s.files) {
      const buf = readFileSync(join(dist, f));
      raw += buf.length;
      // The precache total is a raw sum only; compressing 13 MB of wasm for a number nobody budgets would just slow the build.
      const held = isTotal || !NAMING.test(f) ? buf : hashFree(buf); // A272
      if (!isTotal && s.gzipMax !== undefined) gzip += gzipSync(held).length;
      if (!isTotal && s.brotliMax !== undefined) brotli += brotliCompressSync(held, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: held.length } }).length;
    }
    const failures: string[] = [];
    if (s.rawMax !== undefined && raw > s.rawMax) failures.push(`${s.rule}: ${kB(raw)} raw is over the budget of ${kB(s.rawMax)} (${s.files.join(", ")})`);
    if (s.gzipMax !== undefined && gzip > s.gzipMax) failures.push(`${s.rule}: ${kB(gzip)} gzip is over the budget of ${kB(s.gzipMax)} (${s.files.join(", ")})`);
    if (s.brotliMax !== undefined && brotli > s.brotliMax) failures.push(`${s.rule}: ${kB(brotli)} brotli is over the budget of ${kB(s.brotliMax)} (${s.files.join(", ")})`);
    rows.push({ rule: s.rule, files: s.files, raw, gzip, brotli, rawMax: s.rawMax, gzipMax: s.gzipMax, brotliMax: s.brotliMax, failures });
  }
  const inline = inlineRow(dist);
  if (inline !== null) rows.splice(1, 0, inline);
  else absent.unshift("Inline scripts");
  const extra = extraStartFiles(readManifest(dist));
  const startRow = rows.find((r) => r.rule === "Start chunk");
  if (startRow !== undefined && extra.length > 0) startRow.failures.push(`Start chunk: the start is one JS file, but the build splits it: ${extra.join(", ")} (a lazy chunk imports a value from a start module; the $initial group in vite.config.ts should prevent that, archive/r21-chunks.md)`);
  const missingFailures = missing.map((rule) => `${rule}: no chunk holds src/find/finder.ts (neither a dynamic entry nor a shared chunk named "finder"); the rule measures nothing`);
  return { rows, notBuilt: absent, failures: [...rows.flatMap((r) => r.failures), ...missingFailures] };
}

function format(report: Report): string {
  const cell = (value: number, max: number | undefined, label: string): string => (max === undefined ? "" : `${label} ${kB(value)} / ${kB(max)}`);
  const lines = report.rows.map((r) => {
    const parts = [cell(r.raw, r.rawMax, "raw"), cell(r.gzip, r.gzipMax, "gzip"), cell(r.brotli, r.brotliMax, "brotli")].filter(Boolean);
    return `  ${r.failures.length > 0 ? "FAIL" : "ok  "}  ${r.rule.padEnd(19)} ${parts.join("   ")}`;
  });
  lines.unshift("  gzip (hashes held): hashed file names are fixed before gzip and brotli (A272); raw is the real file");
  if (report.notBuilt.length > 0) lines.push(`  (not built yet: ${report.notBuilt.join(", ")})`);
  return lines.join("\n");
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "../dist"));
  if (!existsSync(dist) || !statSync(dist).isDirectory()) {
    console.error(`size-check: ${dist} is not a folder; run vite build first`);
    process.exit(2);
  }
  const stale = staleMessage(dist);
  if (stale !== null) {
    console.error(stale);
    process.exit(1);
  }
  try {
    const report = checkSizes(dist);
    report.failures.push(...checkSplits(dist), ...checkLazyParts(dist));
    if (!existsSync(join(dist, CHUNK_MODULES))) report.failures.push(`${CHUNK_MODULES} is missing: the unit view's rule cannot see src/units/ modules in shared chunks (vite-plugin-chunk-modules.ts writes it; build with npm run build)`);
    const start = report.rows.find((r) => r.rule === "Start chunk");
    if (start !== undefined) report.failures.push(...checkStartPin(start));
    console.log(`size-check: ${dist}\n${format(report)}`);
    if (report.failures.length > 0) {
      console.error(`\nsize-check FAILED:\n${report.failures.map((f) => `  ${f}`).join("\n")}\nA budget changes only together with docs/04-architecture.md section 8.3.`);
      process.exit(1);
    }
    console.log("size-check passed");
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(2);
  }
}
