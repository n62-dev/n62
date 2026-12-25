#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Tests of tools/docs-check.mjs (A22): each rule that must fail has a fixture repo that breaks it; a clean fixture passes.
//   node tools/docs-check.test.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";

const check = join(dirname(fileURLToPath(import.meta.url)), "docs-check.mjs");

/** A fixture repo with `files` committed (tracked); returns the docs check's exit code and output (`args`: the check's options). */
function run(files, args = []) {
  const dir = mkdtempSync(join(tmpdir(), "docs-check-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), text);
    }
    execFileSync("git", ["add", "-A"], { cwd: dir });
    const r = spawnSync("node", [check, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, DOCS_CHECK_REPO: dir } });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const pkg = (id) => `### annabell, ${id}: a task, branch \`p1/x\`\nbody\n`;
const note = "<!-- SPDX -->\n# R9: a note\n\n**Status (2026-10-27): reference.** Nothing to decide.\n";
const lines = (n) => "x\n".repeat(n);
const base = {
  "docs/shifts/packages/A1.md": pkg("A1"),
  "docs/README.md": "[b](backlog.md) [r](research/r9.md)\n",
  "docs/backlog.md": "- **F1.** one\n- **F2.** two\n",
  "docs/research/r9.md": note,
  "tools/line-baseline.yaml": "# baseline\napp/src/big.ts: 900\n",
  "app/src/big.ts": lines(900),
};

test("the clean fixture passes", () => {
  const r = run(base);
  assert.equal(r.code, 0, r.out);
});

test("two package files with one id fail", () => {
  const r = run({ ...base, "docs/shifts/packages/A1b.md": pkg("A1") });
  assert.equal(r.code, 1);
  assert.match(r.out, /duplicate id A1/);
});

// S99f1: scripts/pipeline.test.sh reads the headings of the phase-1 worktree only, so the branch's own are checked here.
test("a package heading without the word branch fails, naming the file and the line (S99f1)", () => {
  const r = run({ ...base, "docs/shifts/packages/A2.md": "### annabell, A2: a task, `p1/x`\nbody, branch `p1/x`\n" });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^heading: docs\/shifts\/packages\/A2\.md: .*### annabell, A2: a task, `p1\/x`$/m);
});

test("a package heading with a bracket and the branch passes (S99f1)", () => {
  const r = run({ ...base, "docs/shifts/packages/A2.md": "### ron, A2 (first part): a task: two, branch `p1/x`, more\n" });
  assert.equal(r.code, 0, r.out);
});

test("a sofia heading is skipped (S99f1)", () => {
  const r = run({ ...base, "docs/shifts/packages/A2.md": "### sofia, A2: a review with no branch\n" });
  assert.equal(r.code, 0, r.out);
});

// A rule written twice: docs-check.mjs and scripts/pipeline.test.sh hold the same heading pattern. A sandbox of the pipeline's
// tests copies tools/ alone (no scripts/ directory), and there is nothing to compare there.
const root = join(dirname(check), "..");
test("the heading pattern is pipeline.test.sh's (S99f1)", { skip: !existsSync(join(root, "scripts")) }, () => {
  const shell = /^re='(.*)'$/m.exec(readFileSync(join(root, "scripts/pipeline.test.sh"), "utf8"));
  const mjs = /^const HEADING = \/(.*)\/;$/m.exec(readFileSync(check, "utf8"));
  assert.ok(shell, "no re='…' line in scripts/pipeline.test.sh");
  assert.ok(mjs, "no HEADING line in tools/docs-check.mjs");
  assert.equal(mjs[1], shell[1]);
});

test("two backlog bug lines with one id fail", () => {
  const r = run({ ...base, "docs/backlog.md": "- **F1.** one\n- **F1.** again\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /duplicate id F1/);
});

test("a research note with no status line fails", () => {
  const r = run({ ...base, "docs/research/r10.md": "# R10: no status\n\ntext\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /r10\.md.*status/);
});

test("research notes over 150 kB fail", () => {
  const r = run({ ...base, "docs/research/big.md": note + "x".repeat(151_000) });
  assert.equal(r.code, 1);
  assert.match(r.out, /docs\/research.*150 kB/);
});

test("a source file past its line fails", () => {
  const r = run({ ...base, "app/src/big.ts": lines(901) });
  assert.equal(r.code, 1);
  assert.match(r.out, /app\/src\/big\.ts.*901.*900/);
});

test("a new source file past 800 lines fails", () => {
  const r = run({ ...base, "app/src/new.ts": lines(801) });
  assert.equal(r.code, 1);
  assert.match(r.out, /app\/src\/new\.ts.*801/);
});

// A289: a line counts ceil(length / 200) lines, at least 1, for the 800 rule and every baseline line alike.
const longLine = (n) => "y".repeat(n) + "\n";
test("700 lines with one line of 30,000 characters fail, the message naming both counts (A289)", () => {
  const r = run({ ...base, "app/src/new.ts": lines(699) + longLine(30000) });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /lines: app\/src\/new\.ts has 700 lines, 849 counted, over its line 800/);
});

test("790 short lines pass (A289)", () => {
  const r = run({ ...base, "app/src/new.ts": lines(790) });
  assert.equal(r.code, 0, r.out);
});

test("a baselined file is held to its line in counted lines (A289)", () => {
  const files = { "tools/line-baseline.yaml": "# baseline\napp/src/big.ts: 900   # a reason\n" };
  const ok = run({ ...base, ...files, "app/src/big.ts": lines(899) + longLine(200) });
  assert.equal(ok.code, 0, ok.out);
  const r = run({ ...base, ...files, "app/src/big.ts": lines(899) + longLine(201) });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /app\/src\/big\.ts has 900 lines, 901 counted, over its line 900/);
});

test("the end of a long line's last piece counts whole: 199 and 200 characters are one line, 201 two (A289)", () => {
  const r = run({ ...base, "app/src/new.ts": lines(797) + longLine(200) + longLine(199) + longLine(200) });
  assert.equal(r.code, 0, r.out);
});

test("a split file under its line passes", () => {
  const r = run({ ...base, "app/src/big.ts": lines(700) });
  assert.equal(r.code, 0, r.out);
});

test("a live doc missing from docs/README.md fails, naming it", () => {
  const r = run({ ...base, "docs/extra.md": "# extra\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /index: docs\/extra\.md is linked 0 times/);
});

test("a dated shift report needs no index link, a second one of the day (-report-2.md) neither (S30)", () => {
  const r = run({ ...base, "docs/shifts/2026-11-01-night-report.md": "# r\n", "docs/shifts/2026-11-01-night-report-2.md": "# r2\n" });
  assert.equal(r.code, 0, r.out);
});

test("a live doc linked twice in docs/README.md fails", () => {
  const r = run({ ...base, "docs/README.md": "[b](backlog.md) [b2](backlog.md) [r](research/r9.md)\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /index: docs\/backlog\.md is linked 2 times/);
});

test("a source comment naming a missing docs path fails (G145), one naming a real doc passes", () => {
  const r = run({ ...base, "app/src/x.ts": "// see docs/research/gone.md section 2\nexport {};\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /path: app\/src\/x\.ts names docs\/research\/gone\.md/);
  const ok = run({ ...base, "app/src/x.ts": "// see docs/research/r9.md section 2\nexport {};\n" });
  assert.equal(ok.code, 0, ok.out);
});

const conflict = "intro\n<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> p1/branch\noutro\n";

test("conflict markers in a tracked doc fail with path:line (A267)", () => {
  const r = run({ ...base, "docs/x.md": conflict, "docs/README.md": "[b](backlog.md) [r](research/r9.md) [x](x.md)\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /markers: docs\/x\.md:2\b/);
  assert.match(r.out, /markers: docs\/x\.md:4\b/);
  assert.match(r.out, /markers: docs\/x\.md:6\b/);
});

test("conflict markers in a tracked source file fail (A267)", () => {
  const r = run({ ...base, "app/src/x.ts": "export {};\n" + conflict });
  assert.equal(r.code, 1);
  assert.match(r.out, /markers: app\/src\/x\.ts:3\b/);
});

test("a lone ======= line (a setext heading underline) passes (A267)", () => {
  const r = run({ ...base, "docs/research/r9.md": note + "\nTitle\n=======\ntext\n" });
  assert.equal(r.code, 0, r.out);
});

test("markers inside a .patch file pass (A267)", () => {
  const r = run({ ...base, "engine/giac/patches/0001.patch": conflict });
  assert.equal(r.code, 0, r.out);
});

test("a line that holds <<<<<<< only after other text passes (A267)", () => {
  const r = run({ ...base, "app/src/x.ts": "// a line with <<<<<<< HEAD inside\n  <<<<<<< HEAD\n// >>>>>>> x\nexport {};\n" });
  assert.equal(r.code, 0, r.out);
});

test("conflict markers under docs/archive/ pass (A267)", () => {
  const r = run({ ...base, "docs/archive/old.md": conflict });
  assert.equal(r.code, 0, r.out);
});

// A287: --budgets warn (the pipeline's runs): an over-budget shared file warns and passes; every other rule still fails.
const big = (kb) => "x".repeat(kb * 1000 + 1);
const overShared = {
  "docs/shifts/brief.md": big(40), "docs/backlog.md": big(20), "docs/decisions.md": big(40), "docs/04-architecture.md": big(70),
};
const indexAll = "[b](backlog.md) [r](research/r9.md) [d](decisions.md) [a](04-architecture.md) [s](shifts/brief.md)\n";

test("an over-budget shared file fails without --budgets warn (A287)", () => {
  const r = run({ ...base, ...overShared, "docs/README.md": indexAll });
  assert.equal(r.code, 1, r.out);
  for (const f of Object.keys(overShared)) assert.match(r.out, new RegExp(`^budget: ${f}`, "m"));
});

test("--budgets warn: over-budget brief, backlog, decisions and docs/04 warn and pass (A287)", () => {
  const r = run({ ...base, ...overShared, "docs/README.md": indexAll }, ["--budgets", "warn"]);
  assert.equal(r.code, 0, r.out);
  for (const f of Object.keys(overShared)) assert.match(r.out, new RegExp(`^warning: budget: ${f} is [0-9.]+ kB, over`, "m"));
  assert.doesNotMatch(r.out, /^budget: /m);
});

test("--budgets warn: research notes over 150 kB warn and pass (A287)", () => {
  const r = run({ ...base, "docs/research/r9.md": note + "x".repeat(151 * 1000) }, ["--budgets", "warn"]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^warning: budget: docs\/research is/m);
});

test("--budgets warn: a package file over 6 kB, a broken link, a line baseline and an index line still fail (A287)", () => {
  for (const [files, re] of [
    [{ "docs/shifts/packages/A2.md": pkg("A2") + big(6) }, /^budget: docs\/shifts\/packages\/A2\.md/m],
    [{ "docs/x.md": "[y](nowhere.md)\n", "docs/README.md": base["docs/README.md"] + "[x](x.md)\n" }, /^link: docs\/x\.md/m],
    [{ "app/src/big.ts": lines(901) }, /^lines: app\/src\/big\.ts/m],
    [{ "docs/y.md": "y\n" }, /^index: docs\/y\.md/m],
    [{ "docs/shifts/packages/A1b.md": pkg("A1") }, /^ids: duplicate id A1/m],
  ]) {
    const r = run({ ...base, ...files }, ["--budgets", "warn"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, re);
  }
});

test("--budgets with another word is refused (A287)", () => {
  const r = run(base, ["--budgets", "soft"]);
  assert.equal(r.code, 2, r.out);
});

// A251: a tracked binary (a NUL in its first 8 kB) or a file over 1 MB raw passes only under a glob of tools/weight-allow.txt.
const png = "\x89PNG\x00\x00data";
const allow = { "tools/weight-allow.txt": "# SPDX\nlogo/**        # the logo\n" };
const overMB = "x\n".repeat(524_289); // 1,048,578 bytes: text, over 1 MB raw

test("a tracked binary outside the allow-list fails, naming it (A251)", () => {
  const r = run({ ...base, ...allow, "docs/x.png": png, "docs/README.md": base["docs/README.md"] + "[x](x.png)\n" });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^binary not in tools\/weight-allow\.txt: docs\/x\.png$/m);
  assert.match(r.out, /1 binaries, 0\.0 MB, 1 not allowed/);
});

test("a binary under a glob of the allow-list passes and is counted (A251)", () => {
  const r = run({ ...base, ...allow, "logo/a.png": png, "logo/deep/b.png": png });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /2 binaries, 0\.0 MB, all allowed/);
});

test("with no allow-list every binary fails (A251)", () => {
  const r = run({ ...base, "logo/a.png": png });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^binary not in tools\/weight-allow\.txt: logo\/a\.png$/m);
});

test("a NUL past the first 8 kB is no binary (A251)", () => {
  const r = run({ ...base, "app/x.txt": "x".repeat(8192) + "\x00" });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /0 binaries, 0\.0 MB, all allowed/);
});

test("a tracked text file over 1 MB raw outside the allow-list fails (A251)", () => {
  const r = run({ ...base, ...allow, "app/big.json": overMB });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^file over 1 MB not in tools\/weight-allow\.txt: app\/big\.json$/m);
});

const realAllow = join(root, "tools/weight-allow.txt");
test("the repo's allow-list lets the UI map pass (A251)", { skip: !existsSync(realAllow) }, () => {
  const r = run({ ...base, "tools/weight-allow.txt": readFileSync(realAllow, "utf8"), "tests/ui-walk/ui-map.json": overMB });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /all allowed/);
});

test("a binary with a non-ASCII name is not skipped (A251)", () => {
  const r = run({ ...base, "app/ü.bin": png });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^binary not in tools\/weight-allow\.txt: app\/ü\.bin$/m);
});
