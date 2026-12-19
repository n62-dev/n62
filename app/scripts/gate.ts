// SPDX-License-Identifier: GPL-3.0-or-later
// `npm run gate`: every check a branch must pass (docs/shifts/brief.md section 8), one line each, the full log in
// app/_out/gate/<name>.log. Exit 1 on any FAIL.
//   npm run gate            # typecheck, index (when missing), vitest (FIND_INDEX=required), e2e, pwa (A306, the service worker's tests), golden (when engine or
//                           # parser code changed against phase-1), sweep (G61, the oracle sweep), seqsweep (G62), casback (G64), pydiff (G215), viewsweep (G63), unitsweep (G800), findcensus (G110), size test, docs sizes, g2check (G79), oraclecheck (G200, oracle.py when tests/golden changed)
//   npm run gate -- --list  # the plan only: RUN or SKIP <stage> <why>, nothing run
//   npm run gate -- --quick # typecheck and vitest only (engine tests skipped, and said so, when no engine build is found)
//   npm run gate -- --update-text-baseline # rules stage (G88: text matches and `.eval(` outside engine and units are counted): write app/scripts/text-baseline.json (G88) and facts-baseline.json (G502)
// The vitest stage sets ENGINE=required (G146) unless --quick finds no engine build.
// Environment: GIAC_OUT (absolute; default engine/giac/_out/gsl of this or the main checkout) for e2e and golden,
// N62_DL_DIR and N62_QALC_DL_DIR for `npm run index` (default: the main checkout's), PW_PORT for e2e's dev server, GATE_BASE (default phase-1) for the changed-files diff.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { oracleVenvPython, setupLine, touchesG2 } from "./g2check.ts";
import { problemLines, touchesOracle } from "./oraclecheck.ts";
import { checkImportDirection } from "./import-rules.ts";
import { countAll, countFacts, evalOutside, judge, judgeFacts, readBaseline, readFactsBaseline, totals, writeBaseline, writeFactsBaseline } from "./text-rules.ts";
import {
  duration, formatLine, playwrightFailedSpecs, pwaPort, retryable, summarizeDocs, summarizeGolden, summarizePlaywright, summarizeCasBack, summarizePyDiff, summarizeSeqSweep, summarizeSize, summarizeSweep, summarizeViewSweep, summarizeUnitSweep, summarizeFindCensus, summarizeTypecheck, regeneratesIndex, selectsGolden, summarizeVitest, vitestFailures,
  type Summary,
} from "./gate-summary.ts";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(app, "..");
const outDir = join(app, "_out/gate");
const quick = process.argv.includes("--quick");
const updateTextBaseline = process.argv.includes("--update-text-baseline");
const base = process.env["GATE_BASE"] ?? "phase-1";

interface Ran {
  code: number;
  out: string;
}

/** Runs a command, writes its whole output to _out/gate/<log>.log and returns it. A timeout counts as a failure. */
function run(log: string, cmd: string, args: string[], env: Record<string, string> = {}, timeoutMs = 30 * 60_000, cwd = app): Ran {
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, encoding: "utf8", timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? `\n${r.error.message}\n` : ""}`;
  writeFileSync(join(outDir, `${log}.log`), `$ ${cmd} ${args.join(" ")}\n${out}`);
  return { code: r.status ?? 1, out };
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** The engine for e2e and golden: $GIAC_OUT, else this checkout's build, else the main checkout's (a worktree). */
function giacOut(): string | null {
  const env = process.env["GIAC_OUT"];
  if (env) return isAbsolute(env) ? env : resolve(env);
  const candidates = [join(repo, "engine/giac/_out/gsl"), join(mainCheckout, "engine/giac/_out/gsl")];
  return candidates.find((c) => existsSync(join(c, "giac.mjs"))) ?? null;
}

/** The main checkout (the first worktree): where the shared download cache and engine builds live when this is a worktree. */
const mainCheckout = ((): string => {
  const common = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).stdout.trim();
  return common ? resolve(common, "..") : repo;
})();

/** The files changed against the base, or null when the diff fails (no such branch): then nothing is known and golden runs. */
const changed = ((): string[] | null => {
  const r = spawnSync("git", ["diff", "--name-only", `${base}...`], { cwd: repo, encoding: "utf8" });
  return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : null;
})();
/** A file as it is on the base (for a g2-link that the branch removed); null when it does not exist there. */
function baseText(f: string): string | null {
  const r = spawnSync("git", ["show", `${base}:${f}`], { cwd: repo, encoding: "utf8" });
  return r.status === 0 ? r.stdout : null;
}
interface Check {
  name: string;
  skip?: () => string | null;
  run: () => Summary;
}

const checks: Check[] = [
  {
    name: "typecheck",
    run: () => {
      const r = run("typecheck", "npm", ["run", "typecheck"]);
      return summarizeTypecheck(r.out, r.code);
    },
  },
  {
    // G88: text matches over Giac text only go down (scripts/text-baseline.json); no `.eval(` of the Giac API outside engine and units;
    // G147: the import direction; G502: trust facts written by hand only go down (scripts/facts-baseline.json)
    name: "rules",
    run: () => {
      const { counts, hits } = countAll(app);
      const facts = countFacts(app);
      if (updateTextBaseline) {
        writeBaseline(app, counts);
        writeFactsBaseline(app, facts.counts);
        return { ok: true, detail: `baselines written: ${JSON.stringify(totals(counts))}; facts ${JSON.stringify(totals(facts.counts))}` };
      }
      const text = judge(counts, readBaseline(app), hits, evalOutside(app));
      const trust = judgeFacts(facts.counts, readFactsBaseline(app), facts.hits);
      // G147: the import direction between the main thread and the engine (scripts/import-rules.ts)
      const direction = checkImportDirection(app);
      const failures = [...text.failures, ...trust.failures, ...direction.failures];
      return failures.length > 0 ? { ok: false, detail: `${failures.length} failed: ${failures.slice(0, 3).join("; ")}`, failures } : { ok: true, detail: `${text.detail}; ${trust.detail}; ${direction.detail}`, failures };
    },
  },
  {
    name: "index",
    skip: () => (existsSync(join(app, "src/find/_gen/find-index.json")) && !(changed !== null && regeneratesIndex(changed)) ? "present" : null),
    run: () => {
      // in a worktree: the main checkout's tarball cache and libqalculate build (rules section 5)
      const r = run("index", "npm", ["run", "index"], {
        N62_DL_DIR: process.env["N62_DL_DIR"] ?? join(mainCheckout, "engine/giac/_downloads"),
        N62_QALC_DL_DIR: process.env["N62_QALC_DL_DIR"] ?? join(mainCheckout, "engine/qalc/_downloads"),
      });
      return { ok: r.code === 0, detail: r.code === 0 ? "generated" : `exit ${r.code}: ${r.out.trim().split("\n").slice(-1)[0]}` };
    },
  },
  {
    name: "vitest",
    run: () => {
      const json = join(outDir, "vitest.json");
      const engine = giacOut();
      // G146: the full gate requires the engine (ENGINE=required: a missing one fails every engine test file, nodeGiac.ts
      // giacAvailable); --quick without one skips the engine tests and its line says so.
      const required = !quick || engine !== null;
      const go = (files: string[] = []): Summary => {
        rmSync(json, { force: true });
        run("vitest", "npx", ["vitest", "run", "--reporter=json", `--outputFile=${json}`, ...files], { FIND_INDEX: "required", ...(engine ? { GIAC_OUT: engine } : {}), ...(required ? { ENGINE: "required" } : {}) });
        const s = summarizeVitest(readJson(json));
        return required ? s : { ...s, detail: `${s.detail}; no engine build: engine tests skipped` };
      };
      const first = go();
      if (first.ok) return first;
      // The pipeline's rule (pipeline-logs.ts isTiming): only wall-clock tests are run once more, alone; any other failure stays a FAIL.
      const failed = vitestFailures(readJson(json));
      if (retryable("vitest", failed)) {
        const again = go([...new Set(failed.map((f) => f.file))]);
        if (again.ok) return { ok: true, detail: `${again.detail} (timing test re-run alone: ${failed.map((f) => f.title.slice(0, 40)).join(", ")})` };
      }
      return first;
    },
  },
  {
    name: "e2e",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const json = join(outDir, "e2e.json");
      const go = (extra: string[] = []): Summary => {
        rmSync(json, { force: true });
        run("e2e", "npx", ["playwright", "test", "--reporter=json", ...extra], { GIAC_OUT: engine, PLAYWRIGHT_JSON_OUTPUT_NAME: json });
        return summarizePlaywright(readJson(json));
      };
      const first = go();
      if (first.ok) return first;
      const failed = playwrightFailedSpecs(readJson(json));
      if (retryable("e2e", failed)) {
        const again = go(failed.map((f) => `${f.file}:${f.line}`));
        if (again.ok) return { ok: true, detail: `${again.detail} (timing test re-run alone: ${failed.map((f) => `${f.file}:${f.line}`).join(", ")})` };
      }
      return first;
    },
  },
  {
    // A306: the service worker's tests (npm run test:pwa): the production build under vite preview (app/test-pwa/); its own port (pwaPort)
    name: "pwa",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const json = join(outDir, "pwa.json");
      const port = pwaPort(process.env);
      rmSync(json, { force: true });
      run("pwa", "npx", ["playwright", "test", "-c", "playwright.pwa.config.ts", "--reporter=json"], { GIAC_OUT: engine, PLAYWRIGHT_JSON_OUTPUT_NAME: json, ...(port ? { PW_PWA_PORT: port } : {}) }, 15 * 60_000);
      return summarizePlaywright(readJson(json));
    },
  },
  {
    name: "golden",
    skip: () => {
      if (quick) return "--quick";
      if (changed === null) return null; // cannot diff: run it (the line says so)
      return !selectsGolden(changed) ? `no engine, parser, unit or Find change against ${base}` : null;
    },
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("golden", "npm", ["run", "golden"], { GIAC_OUT: engine });
      const s = summarizeGolden(r.out, r.code);
      return changed === null ? { ...s, detail: `${s.detail} (cannot diff against ${base}, so run)` } : s;
    },
  },
  {
    // G61: random keyboard-LaTeX trees through Home, judged against mpmath (scripts/sweep.ts; tests/golden/sweep-known.yaml)
    name: "sweep",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("sweep", "node", ["scripts/sweep.ts"], { GIAC_OUT: engine }, 5 * 60_000);
      return summarizeSweep(r.out, r.code);
    },
  },
  {
    // G62: random action sequences (store, Ans, chip, function, relaunch, Copy, Solve known, bound name) judged by "a value read later shows what it showed"
    name: "seqsweep",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("seqsweep", "node", ["scripts/seqsweep.ts"], { GIAC_OUT: engine }, 3 * 60_000);
      return summarizeSeqSweep(r.out, r.code);
    },
  },
  {
    // G64: CAS answers checked back (an antiderivative differentiates to the integrand, a solution substitutes to 0, …; scripts/casback.ts; tests/golden/casback-known.yaml)
    name: "casback",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("casback", "node", ["scripts/casback.ts"], { GIAC_OUT: engine }, 3 * 60_000);
      return summarizeCasBack(r.out, r.code);
    },
  },
  {
    // G215: Copy as Python runs and agrees with N62 (scripts/pydiff.ts; scripts/pydiff-rows.yaml): sympy in tests/golden/.venv,
    // which must hold the pinned packages (tests/golden/README.md): without them it fails, as golden does without the engine
    name: "pydiff",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("pydiff", "node", ["scripts/pydiff.ts"], { GIAC_OUT: engine }, 3 * 60_000);
      return summarizePyDiff(r.out, r.code);
    },
  },
  {
    // G63: one value in every view (Home, CAS, Num, the plot evaluator, Solve, Slope, Area; scripts/viewsweep.ts; tests/golden/viewsweep-known.yaml)
    name: "viewsweep",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("viewsweep", "node", ["scripts/viewsweep.ts"], { GIAC_OUT: engine }, 5 * 60_000);
      return summarizeViewSweep(r.out, r.code);
    },
  },
  {
    // G800: the unit sweep (round trips, σ against the GUM, one drawing in STD, SCI, ENG and PFX; scripts/unitsweep.ts; tests/golden/unitsweep-known.yaml)
    name: "unitsweep",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("unitsweep", "node", ["scripts/unitsweep.ts"], { GIAC_OUT: engine }, 3 * 60_000);
      return summarizeUnitSweep(r.out, r.code);
    },
  },
  {
    // G110: every Find tier-1 function's sample in Home and in CAS, classed; a class change fails (scripts/findcensus.ts; tests/golden/findcensus-known.yaml)
    name: "findcensus",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      if (!engine) return { ok: false, detail: "no engine build: set GIAC_OUT (absolute)" };
      const r = run("findcensus", "node", ["scripts/findcensus.ts"], { GIAC_OUT: engine, N62_DL_DIR: process.env["N62_DL_DIR"] ?? join(mainCheckout, "engine/giac/_downloads") }, 6 * 60_000);
      return summarizeFindCensus(r.out, r.code);
    },
  },
  {
    name: "size",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      const engine = giacOut();
      const b = run("size-build", "npm", ["run", "engine:copy"], engine ? { GIAC_OUT: engine } : {});
      const v = b.code === 0 ? run("size-build", "npx", ["vite", "build"]) : b;
      if (v.code !== 0) return { ok: false, detail: `build failed (exit ${v.code}), see size-build.log` };
      const r = run("size", "node", ["scripts/size-check.ts"]);
      return summarizeSize(r.out, r.code);
    },
  },
  {
    name: "docs",
    skip: () => (quick ? "--quick" : null),
    run: () => {
      // S7: every link resolves, and the brief, backlog, decisions, docs/04 and each package file stay within their budgets
      const r = run("docs", "node", [join(repo, "tools/docs-check.mjs")], {}, 60_000, repo);
      return summarizeDocs(r.out, r.code);
    },
  },
  {
    // G79: G2-CHECKLIST.md is generated from g2.yaml; a hand edit fails (oracle.py --g2 --check)
    name: "g2check",
    skip: () => (changed !== null && !touchesG2(changed, repo, baseText) ? `no g2.yaml, G2-CHECKLIST.md, oracle.py or g2-linked golden file changed against ${base}` : null),
    run: () => {
      const py = oracleVenvPython(repo, mainCheckout);
      if (!py) return { ok: false, detail: `no oracle venv; set it up: ${setupLine}` };
      const r = run("g2check", py, [join(repo, "tests/golden/oracle.py"), "--g2", "--check"], {}, 5 * 60_000, repo);
      const bad = r.out.split("\n").filter((l) => l.startsWith("PROBLEM"));
      return r.code === 0 ? { ok: true, detail: "checklist matches g2.yaml" } : { ok: false, detail: bad.length ? bad.slice(0, 3).join("; ") : `exit ${r.code}` };
    },
  },
  {
    // G200 (F197): every `expect` and `mark` of tests/golden/*.yaml against the oracle (oracle.py, about 10 s)
    name: "oraclecheck",
    skip: () => (changed !== null && !touchesOracle(changed) ? `no tests/golden file changed against ${base}` : null),
    run: () => {
      const py = oracleVenvPython(repo, mainCheckout);
      if (!py) return { ok: false, detail: `no oracle venv; set it up: ${setupLine}` };
      const r = run("oraclecheck", py, [join(repo, "tests/golden/oracle.py")], {}, 5 * 60_000, repo);
      const bad = problemLines(r.out);
      return r.code === 0 ? { ok: true, detail: (r.out.trim().split("\n").pop() ?? "").trim() } : { ok: false, detail: bad.length ? bad.join("; ") : `exit ${r.code}: ${(r.out.trim().split("\n").pop() ?? "").trim()}` };
    },
  },
];

if (process.argv.includes("--list")) {
  // A306: the plan, nothing run: `RUN <name>` or `SKIP <name> <why>` per stage
  for (const c of checks) console.log(`${c.skip?.() ? `SKIP ${c.name} ${c.skip()}` : `RUN ${c.name}`}`);
  process.exit(0);
}
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
let failed = 0;
const started = Date.now();
for (const c of checks) {
  const why = c.skip?.() ?? null;
  if (why !== null) {
    console.log(`SKIP ${c.name} ${why}`);
    continue;
  }
  const t = Date.now();
  let s: Summary;
  try {
    s = c.run();
  } catch (e) {
    s = { ok: false, detail: `gate error: ${(e as Error).message}` };
  }
  if (!s.ok) failed++;
  console.log(formatLine(c.name, s, Date.now() - t));
}
console.log(failed === 0 ? `GATE PASSED (${duration(Date.now() - started)})` : `GATE FAILED: ${failed} check${failed > 1 ? "s" : ""} (${duration(Date.now() - started)}); logs in app/_out/gate/`);
process.exit(failed === 0 ? 0 : 1);
