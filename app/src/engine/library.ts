// SPDX-License-Identifier: GPL-3.0-or-later
// The library file (S4, decisions.md "S4", docs/archive/r10-connector.md): a UTF-8 text file of Giac definitions, each
// with a one-line description and optional `// test:` lines. Read and checked as a whole, refused as a whole, defined
// through the engine's cas() as if typed (so the defs log gets its entries from the one existing path), then tested.
// Loaded lazily by whoever imports (dynamic import); nothing in the start chunk imports it. The engine is reached through
// the small LibraryEngine interface, so this file runs in the Worker, in Node and in tests alike. Only erasable syntax.
import { applyDefChanges, DESC_MAX, MAX_DEFS, replayOrder, type DefChange, type DefEntry } from "./defs.ts";
import type { GiacParse } from "./bridge.ts";
import { CONSTANT_NAMES } from "./defsLog.ts";
import { assignmentIn, functionTarget, stateHeads, valueTargets } from "./stores.ts";
import { defaultCasSettings, type CasResult } from "./types.ts";
import { CAS_ANS, isOurName, isOwnName, readTests, renameOurCalls, writeTests, writeUserNames } from "./ourNames.ts";
import { parseText } from "../i18n/enParser.ts";
import { angleInSpec, dropAngleFactor, PASDEG, POLAR, returnsAngle, rewriteAngles } from "./angles.ts";
import { isFlagName } from "./flags.ts";
import { typedName } from "./nameRegistry.ts";
import { afterStore, callsOf, isName, leadingName, mapNames, names, noneOpen, typedFromPrinted, walk, wordsOf } from "./giacPrint.ts";

import { HEADER, LIB_MAX_BYTES } from "./libraryHeader.ts";
export { LIB_MAX_BYTES } from "./libraryHeader.ts";

/** r10 section 1.2: the limits of one file (its bytes: libraryHeader.ts). */
export const LIB_MAX_DEFS = 200;
export interface LibTest {
  expr: string;
  /** 1-based line in the file. */
  line: number;
}
export interface LibDef {
  name: string;
  kind: "fn" | "var";
  /** The definition as written (several lines for a program). */
  text: string;
  /** A value's right side as written (`name:=<value>`), for comparing it with the log's entry. */
  value?: string;
  desc: string;
  tests: LibTest[];
  line: number;
}
export interface LibFile {
  /** The version in the stamp line (already accepted: at most the format's version). */
  version: number;
  defs: LibDef[];
}

/** What the reader needs of the stored data, passed in (G147: the engine imports nothing from state/; state/libraryFormat.ts
 *  has the app's): the newest version it accepts (DATA_VERSION, state/storage.ts) and the migration steps for a file's text. */
export interface LibraryFormat {
  version: number;
  /** G342: the version a file this app writes is stamped with (`exportLibrary`): the last one whose step rewrote library
   *  text, at most `version`; the reader's first-line message names it too. */
  written: number;
  /** The text below the stamp line, written in version `from`, brought up to `version`. */
  migrate(text: string, from: number): string;
}

/** A refusal: the first problem in the file, with its line (0: the file as a whole) and plain words. */
export class LibError extends Error {
  line: number;
  constructor(line: number, msg: string) {
    super(line ? `line ${line}: ${msg}` : msg);
    this.name = "LibError";
    this.line = line;
  }
}

/** Top-level ";" (outside brackets, braces and strings) with something after it: a second statement. */
function topLevelSemicolon(s: string): boolean {
  return walk(s, 0, (k, d, c) => c === ";" && d === 0 && s.slice(k + 1).trim() !== "", "typed") >= 0;
}

/** A function command's head as typed (`f(x,y)` of `f(x,y):=…`), when its parameters hold no `(`. */
function fnHead(cmd: string): string | null {
  const t = cmd.trimStart();
  const c = callsOf(t, undefined, "typed")[0];
  if (!c || c.at !== 0 || !isName(c.name, true) || c.close < 0 || t.slice(c.open + 1, c.close).includes("(")) return null;
  return t.slice(0, c.close + 1);
}

/** G100: what a definition or a test changes when it runs, from Giac's tree (bridge-2): the first head of the state
 *  family (purge, assume, a setting, a file reader, a string Giac evaluates; stores.ts) or a setting it reads, and the
 *  first of `targets`: a definition's value alone (valueTargets; a name stored that is neither a parameter nor a local,
 *  the defined name included: `f(x):={f:=0;…}` replaces f when it runs), a test's whole tree. */
function changes(tree: GiacParse, targets: readonly string[]): { head?: string; target?: string } {
  // a setting read is refused too (G67: a library may not use one, flags.ts)
  const head = stateHeads(tree)[0] ?? tree.reads.find(isFlagName);
  return { ...(head !== undefined ? { head } : {}), ...(targets[0] !== undefined ? { target: targets[0] } : {}) };
}

/** G341: why a name is refused, in the parser's words (input/parse.ts). */
const ourWhy = (name: string): string => parseText(name === CAS_ANS ? "parse.ourName" : "parse.reservedName", { name });

/** G341: the first name of ours (isOurName) a definition or a test names as written, outside strings. */
function namedOurs(text: string): string | undefined {
  return [...names(text, "typed")].find((n) => isOurName(n.name))?.name;
}

/** A tree Giac's parser could not read cleanly holds `undef` where it gave up (`++a` is `undef++; a`): no name of the
 *  user's, so no target. */
function readable(tree: GiacParse): GiacParse {
  const user = (l: string[]): string[] => l.filter((t) => t !== "undef");
  return tree.ok ? tree : { ...tree, targets: user(tree.targets), value: user(tree.value) };
}

/** G921 (F623): why a line that stores into a built-in name is refused, from Giac's tree (the text gives only the name as
 *  written): one of Giac's functions is the target (`sin:=3`), or a name of ours was renamed to (`median(x):=x`); a
 *  constant is (`pi`, `i`; Giac reads `Pi` as pi); or Giac reads the name itself as a call (`e:=3`, `inf:=1`, `Ans:=1`,
 *  `pi(x):=x`). A command that takes or returns an angle (angles.ts) is told by its name: asGiac puts the factor round the
 *  head (`(asin(x)/pasdeg):=x`, `sin(pasdeg*x):=x`), so the tree names no target. Undefined for any other line:
 *  `ln(x):=3` is refused by the import's own built-in check. */
function builtInStore(block: string, tree: GiacParse): string | undefined {
  const name = leadingName(block);
  if (name === null) return undefined;
  const head = fnHead(block);
  const value = afterStore(block, name) !== null; // `name:=…`
  const fn = head !== null && afterStore(block, head) !== null; // `name(…):=…`
  if (!value && !fn) return undefined;
  const top = tree.top[0] ?? "";
  if (returnsAngle(name) || angleInSpec(name) || name === POLAR) return `${name} is a built-in function`;
  if (functionTarget(block, tree) !== null || (fn && tree.form === "name" && top !== name && isOurName(top))) {
    return `${name} is a built-in function`;
  }
  // (`undef` also marks where Giac's parser gave up, so a tree it could not read names no target: `end:=1`)
  const constant = CONSTANT_NAMES.has(name) || (tree.ok && CONSTANT_NAMES.has(top));
  const readAsCall = tree.form === "call" && (value || tree.callee === "of");
  return constant || readAsCall ? parseText("parse.builtInName", { name }) : undefined;
}

/** A block that defines one name: Giac's tree is one top-level store into it, written `name(args):=…` (a function) or
 *  `name:=…` (a value, a function written with an arrow too). */
function definitionOf(block: string, tree: GiacParse): { name: string; kind: "fn" | "var" } | undefined {
  // `Beta(x):=…` names a built-in: Giac's tree stores into the call (bridge-2 form "call"), the import refuses the name
  if (tree.form === "call") return { name: tree.callee, kind: "fn" };
  if (tree.form !== "name" || tree.top.length !== 1) return undefined;
  if (assignmentIn(block, tree)) return { name: tree.top[0]!, kind: "var" };
  return tree.program ? { name: tree.top[0]!, kind: "fn" } : undefined;
}

/** R59: a file's text, checked for size and encoding, with a BOM dropped and CR LF / CR made LF (r10 section 1.2). */
function decodeLibrary(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  if (bytes.length > LIB_MAX_BYTES) throw new LibError(0, `the file is over ${LIB_MAX_BYTES / 1024} kB`);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new LibError(0, "the file is not UTF-8 text");
  }
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

/** Reads a library file: encoding, size, stamp, blocks, every rule that needs no evaluation (r10 section 1.3). Throws a
 *  LibError for the first problem. A string is taken as the text of a file already decoded. `parse`: Giac's tree of a
 *  text (bridge-2, never evaluated), which says what a body or a test stores (G100). */
export function parseLibrary(input: Uint8Array | string, parse: (text: string) => GiacParse, format: LibraryFormat): LibFile {
  const lines = decodeLibrary(input).split("\n");
  const h = HEADER.exec(lines[0]!.trim());
  if (!h) throw new LibError(1, `the first line must be \`// n62 library ${format.written}\``);
  const version = Number(h[1]);
  if (version > format.version) throw new LibError(1, `made by a newer n62 (version ${version}; this one reads up to ${format.version})`);
  // The same migration steps as the stored defs (state/storage.ts), on the text below the stamp.
  const body = format.migrate(lines.slice(1).join("\n"), version);
  const rest = body.split("\n");
  const defs: LibDef[] = [];
  let lastComment: { text: string; line: number } | null = null;
  for (let i = 0; i < rest.length; i++) {
    const lineNo = i + 2; // rest[0] is file line 2
    const raw = rest[i]!;
    const t = raw.trim();
    if (t === "") {
      lastComment = null;
      continue;
    }
    if (t.startsWith("//")) {
      const test = /^\/\/\s*test:\s*(.+)$/.exec(t);
      if (test) {
        const d = defs[defs.length - 1];
        if (!d) throw new LibError(lineNo, "a test line before any definition");
        const expr = test[1]!.trim();
        const tree = readable(parse(asGiac(expr)));
        const c = changes(tree, tree.targets);
        if (c.head) throw new LibError(lineNo, `the test changes the engine's state (${c.head})`);
        if (c.target) throw new LibError(lineNo, `a test must not assign a name (it assigns ${c.target})`);
        if (!tree.ok) throw new LibError(lineNo, "Giac cannot read the test (a syntax error)");
        if (topLevelSemicolon(expr)) throw new LibError(lineNo, "one expression per test: a second statement follows `;`");
        const ours = namedOurs(expr);
        if (ours) throw new LibError(lineNo, ourWhy(ours));
        d.tests.push({ expr, line: lineNo });
      } else lastComment = { text: t.replace(/^\/\/\s*/, ""), line: lineNo };
      continue;
    }
    if (/^\s/.test(raw)) throw new LibError(lineNo, "an indented line outside a definition");
    // A definition: this line, plus the following ones while a bracket is open or the line is indented / a closing bracket.
    const start = i;
    let block = raw;
    while (i + 1 < rest.length && (!noneOpen(block, "typed") || /^(\s+\S|[}\]\)])/.test(rest[i + 1]!))) block += "\n" + rest[++i];
    const at = start + 2;
    if (!noneOpen(block, "typed")) throw new LibError(at, "a bracket is never closed");
    if (topLevelSemicolon(block)) throw new LibError(at, "one definition per block: a second statement follows `;`");
    const tree = readable(parse(asGiac(block)));
    const builtIn = builtInStore(block, tree);
    if (builtIn) throw new LibError(at, builtIn);
    const def = definitionOf(block, tree);
    // what a body Giac cannot read stores is still checked on the part it read (a global target is the plainer reason)
    if (!def && !tree.ok) {
      const c = changes(tree, valueTargets(tree));
      if (c.head) throw new LibError(at, `the body changes the engine's state (${c.head})`);
      if (c.target) throw new LibError(at, `the body assigns ${c.target}, which is not local: declare it with \`local ${c.target};\``);
      throw new LibError(at, "Giac cannot read this definition (a syntax error)");
    }
    if (!def) throw new LibError(at, "only definitions may stand in a library (`name(args):=…` or `name:=…`)");
    const c = changes(tree, valueTargets(tree));
    if (c.head) throw new LibError(at, `the body changes the engine's state (${c.head})`);
    if (c.target && tree.program) throw new LibError(at, `the body assigns ${c.target}, which is not local: declare it with \`local ${c.target};\``);
    if (c.target) throw new LibError(at, `the value assigns ${c.target}, which is not local: a value must not itself define or change anything`);
    if (!tree.ok) throw new LibError(at, "Giac cannot read this definition (a syntax error)");
    const value = def.kind === "var" ? assignmentIn(block, tree)?.rhs : undefined;
    if (!isName(def.name, true)) throw new LibError(at, "a name is letters, digits and _ (ASCII), starting with a letter");
    if (isFlagName(def.name)) throw new LibError(at, `${def.name} is one of the engine's settings, which a library may not change`);
    // G341: a `pas` name (and pcasans) is ours, in the parser's words; a trailing `_` too (OUR_BOUND, ourNames.ts), except
    // the parser's letter stand-ins (`beta_`, `e_`: G311), the user's names
    if (isOurName(def.name)) throw new LibError(at, ourWhy(def.name));
    if (isOwnName(def.name)) throw new LibError(at, `${def.name} is one of n62's own names`);
    // R64, G341: a body that names one of ours (a `local pasdeg` would change every angle in it; a free `pasx` reads
    // Solve's root) is refused as a typed one is
    const ours = namedOurs(block);
    if (ours) throw new LibError(at, ourWhy(ours));
    if (defs.some((d) => d.name === def.name)) throw new LibError(at, `${def.name} is defined twice in this file`);
    if (!lastComment || lastComment.line !== at - 1) throw new LibError(at, `${def.name} needs its one-line description on the line above`);
    if (lastComment.text.length > DESC_MAX) throw new LibError(lastComment.line, `the description is over ${DESC_MAX} characters`);
    defs.push({ name: def.name, kind: def.kind, text: block, ...(value !== undefined ? { value } : {}), desc: lastComment.text, tests: [], line: at });
    lastComment = null;
  }
  if (defs.length > LIB_MAX_DEFS) throw new LibError(0, `more than ${LIB_MAX_DEFS} definitions`);
  return { version, defs };
}

/** What the import needs of an engine: EngineHost has both (in the Worker, cas() and eval() answer synchronously). */
export interface LibraryEngine {
  /** `later` (G912): the names the file defines again after this one, whose old definition is not read against it. */
  cas(input: string, s: typeof defaultCasSettings, src?: undefined, later?: ReadonlySet<string>): { result: Pick<CasResult, "ok" | "error" | "text">; defs: DefChange[] };
  eval(input: string): { output: string; ok: boolean };
}

/** Names the file would add, leave as they are (same commands) or replace (different commands, the user's own). */
export interface ImportPlan {
  added: string[];
  same: string[];
  replaced: string[];
}

export interface TestFailure {
  line: number;
  expr: string;
  /** What the expression gave. */
  got: string;
}

export type ImportResult =
  | {
      ok: true;
      plan: ImportPlan;
      /** The changes for the defs log (descriptions included); the caller applies and stores them. */
      changes: DefChange[];
      /** The log after the changes. */
      log: DefEntry[];
      tests: number;
      ms: number;
    }
  | {
      ok: false;
      /** First reason, in plain words (with its line where there is one). */
      error: string;
      line: number;
      plan?: ImportPlan;
      /** Own names the file would replace; set when that is the (only) reason: nothing was defined. Import again with
       *  `replace: true` once the user has seen the list. */
      clashes?: string[];
      failures?: TestFailure[];
      /** The engine was changed before the problem showed: the caller restarts it from the unchanged log
       *  (WorkerEngine.cancel path) and does not store anything. */
      dirty: boolean;
    };

function fail(error: string, line: number, extra: Partial<Extract<ImportResult, { ok: false }>> = {}): ImportResult {
  return { ok: false, error, line, dirty: false, ...extra };
}

/** G54, G46: library text is the user's, in radians: our names for Giac's functions (ourNames.ts) and the degree factor
 *  go in before Giac sees it, as the parser does for typed input. */
export function asGiac(text: string): string {
  return rewriteAngles(renameOurCalls(text), "typed");
}

/** G377: a definition's text as Giac text (asGiac), its == and ≠ tests written as the parser writes a typed one (the value
 *  test, ourNames.ts readTests), so the body defined is the one typing it stores. A test line keeps Giac's own ==. */
export function bodyAsGiac(text: string): string {
  return readTests(text, asGiac);
}

/** One `// n62 library` import into an engine that holds `log`. Checks the rest against the engine (built-in
 *  names, own names, the log's size), defines every definition through cas(), runs the tests, and returns the changes. */
export function importLibrary(engine: LibraryEngine, lib: LibFile, log: readonly DefEntry[], opts: { replace?: boolean } = {}): ImportResult {
  const t0 = performance.now();
  const byName = new Map(log.filter((e) => e.kind !== "other").map((e) => [e.name, e]));
  const plan: ImportPlan = { added: [], same: [], replaced: [] };
  for (const d of lib.defs) {
    const old = byName.get(d.name);
    if (old) {
      if (sameDefinition(engine, d, old)) plan.same.push(d.name);
      else plan.replaced.push(d.name);
    } else {
      if (engine.eval(`type(${d.name})`).output.trim() === "func") return fail(`line ${d.line}: ${d.name} is a built-in function`, d.line, { plan });
      plan.added.push(d.name);
    }
  }
  if (log.length + plan.added.length > MAX_DEFS) {
    return fail(`the definitions would pass ${MAX_DEFS} (now ${log.length}, new ${plan.added.length}); the oldest would be dropped`, 0, { plan });
  }
  if (plan.replaced.length && !opts.replace) {
    return fail(`${plan.replaced.length} of your own names would be replaced: ${plan.replaced.join(", ")}`, 0, { plan, clashes: plan.replaced });
  }
  let out = [...log];
  const changes: DefChange[] = [];
  for (const d of lib.defs) {
    const old = byName.get(d.name);
    let mine: DefChange[];
    if (plan.same.includes(d.name)) {
      // Unchanged commands; only a changed description is news.
      if (!old || old.desc === d.desc) continue;
      mine = [{ set: { ...old, desc: d.desc } }];
    } else {
      // G46: a library file is Giac text in radians, written without our degree factor; it goes in here, so a body's
      // sin(x) follows the mode at call time as a typed one does (S14 R14 section 5)
      const later = new Set(lib.defs.slice(lib.defs.indexOf(d) + 1).map((x) => x.name).filter((n) => !plan.same.includes(n)));
      const r = engine.cas(bodyAsGiac(d.text), defaultCasSettings, undefined, later);
      if (!r.result.ok) return fail(`line ${d.line}: ${d.name}: ${(r.result.error === "captured" ? r.result.text : r.result.error) ?? "the engine refused it"}`, d.line, { plan, dirty: true });
      mine = r.defs.map((c) => ("set" in c && c.set.name === d.name ? { set: { ...c.set, desc: d.desc } } : c));
    }
    changes.push(...mine);
    out = applyDefChanges(out, mine);
  }
  const failures: TestFailure[] = [];
  let tests = 0;
  // G46: a test runs in radians whatever the user's mode, with the factor put in as for a definition.
  inRadians(engine, () => {
    for (const d of lib.defs) {
      for (const t of d.tests) {
        tests++;
        const v = engine.eval(asGiac(t.expr));
        const got = v.output.trim();
        if (!v.ok || (got !== "true" && got !== "1")) failures.push({ line: t.line, expr: t.expr, got });
      }
    }
  });
  if (failures.length) {
    const f = failures[0]!;
    const more = failures.length > 1 ? ` (and ${failures.length - 1} more)` : "";
    return fail(`line ${f.line}: test failed: ${f.expr} gave ${f.got}${more}`, f.line, { plan, failures, dirty: true });
  }
  return { ok: true, plan, changes, log: out, tests, ms: performance.now() - t0 };
}

/** R59: what the worker answers to a library request: the import's result, and each definition's name with its line
 *  (the clash notice names the lines). */
export interface LibraryReply {
  result: ImportResult;
  lines: { name: string; line: number }[];
}

/** R59: the format as the worker has it: the version alone. The app brings an older stamp up to date before it sends
 *  a file (state/libraryFormat.ts upToDate: the migration steps are state/'s, G147), so no migration runs here; an
 *  older stamp that still arrives is refused, never read as if it were up to date (principle 3). */
const inWorker = ({ version, written }: Pick<LibraryFormat, "version" | "written">): LibraryFormat => ({
  version,
  written,
  migrate: (t, from) => {
    if (from < version) throw new LibError(1, `the app did not bring this file up to date (version ${from}; this one reads ${version})`);
    return t;
  },
});

/** R59, the worker's side of an import: a file (bytes, or a decoded text) read at `format.version` and checked as a whole,
 *  then imported into `engine`. A refusal of the reader is a result like the import's own, with its line. */
export function importText(engine: LibraryEngine & { parse(text: string): GiacParse }, input: Uint8Array | string, format: Pick<LibraryFormat, "version" | "written">, log: readonly DefEntry[], replace: boolean): LibraryReply {
  let lib: LibFile;
  try {
    lib = parseLibrary(input, engine.parse, inWorker(format));
  } catch (e) {
    if (e instanceof LibError) return { result: fail(e.message, e.line), lines: [] };
    throw e;
  }
  return { result: importLibrary(engine, lib, log, { replace }), lines: lib.defs.map((d) => ({ name: d.name, line: d.line })) };
}

/** `fn` with our degree factor at 1 (Giac always runs in radians, G46), and the mode's factor put back afterwards: the
 *  engine's mode setup does not run again for the same settings. */
function inRadians<T>(engine: LibraryEngine, fn: () => T): T {
  const before = engine.eval(PASDEG).output.trim();
  engine.eval(`${PASDEG}:=1`);
  try {
    return fn();
  } finally {
    engine.eval(`${PASDEG}:=${before === PASDEG || before === "" || /GIAC_ERROR/.test(before) ? "1" : before}`);
  }
}

/** A library value or function that is the same as the log's entry: the same commands (a function), or a value that
 *  evaluates to what the log holds (the log keeps `B:=(10)`, not `B:=A*2`). */
function sameDefinition(engine: LibraryEngine, d: LibDef, old: DefEntry): boolean {
  if (old.cmds.join("\n") === d.text || old.cmds.join("\n") === bodyAsGiac(d.text)) return true;
  if (d.kind !== "var" || old.kind !== "var" || d.value === undefined) return false;
  const rhs = d.value;
  // a value in a file is in radians (G46): read with the factor 1, as the import's cas() in RAD reads it
  const v = inRadians(engine, () => engine.eval(asGiac(rhs)));
  return v.ok && !wordsOf(v.output).includes("undef") && old.cmds.length === 1 && old.cmds[0] === `${d.name}:=(${typedFromPrinted(v.output.trim())})`;
}

/** A function typed on the phone has no description: its name and arguments stand for it. R260f1: written as typed
 *  (`beta_` β, `e_` e: typedName), the name, the head and the value's preview (Giac's print, which holds a stand-in it
 *  has not evaluated: `2*beta_`), as the user reads them; the definition under it keeps the stored names. */
function describe(e: DefEntry): string {
  const name = typedName(e.name);
  const head = e.kind === "fn" ? fnHead(e.cmds[0]!) : null;
  const value = e.preview ? mapNames(e.preview, (n) => typedName(n.name), "printed") : "";
  const text = e.desc ?? (head !== null ? mapNames(head, (n) => typedName(n.name), "typed") : e.kind === "fn" ? name : value ? `${name} = ${value}` : name);
  return text.replace(/\s+/g, " ").trim().slice(0, DESC_MAX) || name;
}

/** The log's functions and exact values as a library file (the same text `parseLibrary` reads). Left out, with the
 *  reason: assumptions and inputs kept as typed (no single name), and values that hold a float (their mark facts have no
 *  place in a library; the backup carries them). Tests are not kept on the phone. */
export function exportLibrary(log: readonly DefEntry[], format: LibraryFormat): { text: string; skipped: { name: string; why: string }[] } {
  const out = [`// n62 library ${format.written}`];
  const skipped: { name: string; why: string }[] = [];
  for (const e of replayOrder(log)) {
    if (e.kind === "assume" || e.kind === "other") {
      if (e.kind === "assume") skipped.push({ name: e.name, why: "an assumption, not a definition" });
      continue;
    }
    if (e.facts) {
      skipped.push({ name: e.name, why: "a decimal value with its mark facts, in the backup only" });
      continue;
    }
    // G46: the file is in radians, as typed: a body is written without our degree factor (the import puts it in);
    // G377: an == or ≠ test as the test it keeps, so the file names none of ours
    out.push("", `// ${describe(e)}`, e.cmds.map((c) => writeUserNames(dropAngleFactor(writeTests(c), "typed"))).join("\n"));
  }
  return { text: out.join("\n") + "\n", skipped };
}

/** R59, the worker's side of an export: `exportLibrary` of the client's log, stamped `format.written`. */
export function exportText(log: readonly DefEntry[], format: Pick<LibraryFormat, "version" | "written">): ReturnType<typeof exportLibrary> {
  return exportLibrary(log, inWorker(format));
}
