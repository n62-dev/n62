// SPDX-License-Identifier: GPL-3.0-or-later
// A240: a self-test of the UI walk's walker, run on the device before each walk (tools/uiwalk-device.sh), so a broken walker is not read
// as a broken app. It makes a map of four edges out of the committed one and replays it with the walk itself:
//   a status control (the place, or the menu button) → its sheet, a key (☰ or Help) → its sheet, Back from the first sheet → Home:
//   all three must be as mapped; the first edge again with the wrong `to` (the second sheet): must fail.
//   (The place chip opened the Apps sheet at the first map, the menu button the History sheet in today's: the first edge that opens a
//   sheet is taken, so a regenerated map does not break the self-test.)
//   ANDROID_SERIAL=<s> node test-device/uiwalk.selftest.ts [--profile phone|tablet] [--out ../tests/ui-walk]
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const arg = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] !== undefined ? (process.argv[i + 1] as string) : dflt;
};
const PROFILE = arg("profile", "phone");
const OUT = resolve(arg("out", "../tests/ui-walk"));

interface Action { k: string; desc?: string }
interface State { id: string; root: string; path: unknown[]; label: string; foreign?: string; sig: { sheets: string[] } }
interface Edge { from: string; action: Action; to: string; errors: string[]; back?: string; [k: string]: unknown }
const all = JSON.parse(readFileSync(join(OUT, "ui-map.json"), "utf8")) as { profiles: Record<string, { states: State[]; edges: Edge[] } | undefined> };
const map = all.profiles[PROFILE];
const fail = (why: string): never => { console.log(`SELFTEST uiwalk ${PROFILE}: FAILED (${why})`); process.exit(1); };
if (!map) fail(`no ${PROFILE} map in ${OUT}/ui-map.json`);
const { states, edges } = map as { states: State[]; edges: Edge[] };
const rest = states.find((s) => s.root === "home" && s.path.length === 0 && !s.foreign);
if (!rest) fail("the map has no resting state of the home root");
const sheet = (e: Edge): boolean => {
  const to = states.find((x) => x.id === e.to);
  return !!to && !to.foreign && to.sig.sheets.length > 0;
};
const fromRest = edges.filter((e) => e.from === (rest as State).id && e.action.k === "tap" && sheet(e));
const place = fromRest.find((e) => /\|place\|/.test(e.action.desc ?? "")) ?? fromRest.find((e) => /\|menu-button\|/.test(e.action.desc ?? ""));
const menu = fromRest.find((e) => /^key:(menu|help)$/.test(e.action.desc ?? "") && e.to !== place?.to);
const back = place ? edges.find((e) => e.from === place.to && e.action.k === "back" && e.to === (rest as State).id) : undefined;
if (!place || !menu || !back) fail(`the map lacks a status control → sheet (${!!place}), a ☰ or Help key → sheet (${!!menu}) or Back from the first sheet (${!!back}) edge`);
const wrong: Edge = { ...(place as Edge), to: (menu as Edge).to };
const four = [place as Edge, menu as Edge, back as Edge, wrong];

const dir = mkdtempSync(join(tmpdir(), "uiwalk-selftest-"));
try {
  // the three good edges keep their Back records out: the self-test judges where the action leads
  const plain = four.map((e) => { const { back: _b, ...rest2 } = e; return rest2; });
  writeFileSync(join(dir, "ui-map.json"), JSON.stringify({ profiles: { [PROFILE]: { made: "selftest", viewport: null, states, edges: plain } } }));
  const results = join(dir, "results.json");
  try {
    execFileSync(process.execPath, ["test-device/uiwalk.ts", "--mode", "walk", "--profile", PROFILE, "--out", dir, "--roots", "home", "--results", results, "--fails", join(dir, "fails")], { stdio: ["ignore", "inherit", "inherit"], timeout: 300_000 });
  } catch (e) {
    fail(`the walk did not run: ${String(e).slice(0, 120)}`);
  }
  const got = JSON.parse(readFileSync(results, "utf8")) as { ok: boolean; got: string; expect: string; action: string }[];
  if (got.length !== 4) fail(`${got.length} edges replayed, 4 expected`);
  const names = ["status control → sheet", "key → sheet", "Back from the sheet", "wrong to"];
  const bad = [0, 1, 2].filter((i) => !got[i]?.ok).map((i) => `${names[i]}: got ${got[i]?.got}, expected ${got[i]?.expect}`);
  if (bad.length) fail(`an edge that must pass failed: ${bad.join("; ")}`);
  if (got[3]?.ok) fail("the edge with the wrong `to` passed: the walker does not compare");
  if (!existsSync(join(dir, "fails")) || readdirSync(join(dir, "fails")).length === 0) fail("the failed edge left no screenshot (--fails)");
  console.log(`SELFTEST uiwalk ${PROFILE}: ok (3 edges as mapped, 1 wrong \`to\` fails, with its screenshot)`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
