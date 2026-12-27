// SPDX-License-Identifier: GPL-3.0-or-later
// Probe (G906): random expressions in square roots of real constants, answered by two engines and judged against the value
// this file computes itself in complex doubles (principal roots: sqrt(-a) = i*sqrt(a)), never by Giac. Counts, per path
// (Home, CAS normal, CAS simplify): wrong on the baseline, fixed, right turned wrong or into no value, wrong on both, and a CAS
// form over 200 characters where the baseline's was not.
//   BASE_MJS=<baseline giac.mjs> GIAC_OUT=<dir of the new engine> node tools/probes/sqrt-pairs.ts
//   N=500 SEED=1 SHOW=5 …      # inputs, seed, examples printed per count
// Under tools/devlock.sh slice (N=500 is well inside one).
import { EngineHost } from "../../app/src/engine/host.ts";
import { giacMjsPath, loadNodeGiac } from "../../app/src/engine/nodeGiac.ts";
import { defaultHomeSettings, pasdegCommand } from "../../app/src/engine/homeEval.ts";
import type { DecimalValue } from "../../app/src/engine/format.ts";

const n = Number(process.env["N"] ?? 500);
const show = Number(process.env["SHOW"] ?? 5);
let seed = Number(process.env["SEED"] ?? 1) >>> 0;
const rnd = (k: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * k);
};
const pick = <T>(a: readonly T[]): T => a[rnd(a.length)]!;

/** A complex number; a real radicand keeps im exactly 0, so the principal root's branch is never a rounding's. */
type C = [number, number];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: C, b: C): C => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const root = (x: number): C => (x < 0 ? [0, Math.sqrt(-x)] : [Math.sqrt(x), 0]);

interface Radicand {
  text: string;
  value: number;
}

// real constants away from 0, both signs
const BASES: Radicand[] = [
  ["e-3", Math.E - 3], ["3-e", 3 - Math.E], ["pi-4", Math.PI - 4], ["4-pi", 4 - Math.PI], ["pi-3", Math.PI - 3],
  ["e-2", Math.E - 2], ["2-pi", 2 - Math.PI], ["pi-e", Math.PI - Math.E], ["e-pi", Math.E - Math.PI],
].map(([text, value]) => ({ text: text as string, value: value as number }));
const FACTORS: [string, number][] = [["1", 1], ["(-1)", -1], ["2", 2], ["(-2)", -2], ["(1/2)", 0.5], ["(-1/3)", -1 / 3], ["3", 3]];
const related = (b: Radicand): Radicand => {
  const [t, q] = pick(FACTORS);
  return t === "1" ? b : { text: `${t}*(${b.text})`, value: q * b.value };
};
const NUMBERS: Radicand[] = [2, -2, -4, 3].map((v) => ({ text: String(v), value: v }));

function generate(): { input: string; want: C } {
  const b = pick(BASES);
  const x = related(b);
  const y = related(b);
  const z = pick([related(b), pick(BASES), pick(NUMBERS)]);
  const [sx, sy, sz] = [x, y, z].map((r) => `sqrt(${r.text})`) as [string, string, string];
  const [vx, vy, vz] = [root(x.value), root(y.value), root(z.value)];
  const forms: (() => [string, C])[] = [
    () => [`${sx}/${sy}`, div(vx, vy)],
    () => [`${sx}*${sy}`, mul(vx, vy)],
    () => [`${sx}/${sy}+1`, [div(vx, vy)[0] + 1, div(vx, vy)[1]]],
    () => [`${sx}+${sy}`, [vx[0] + vy[0], vx[1] + vy[1]]],
    () => [`${sx}*${sy}/${sz}`, div(mul(vx, vy), vz)],
    () => [`${sx}/${sy}*${sz}`, mul(div(vx, vy), vz)],
    () => [`sqrt((${x.text})*(${y.text}))/${sx}/${sy}`, div(div(root(x.value * y.value), vx), vy)],
  ];
  const [input, want] = pick(forms)();
  return { input, want };
}

const num = (v: DecimalValue): number => (v.digits === "" ? 0 : Number(`${v.neg ? "-" : ""}0.${v.digits}e${v.exp + 1}`));
/** true = right, false = a wrong value, null = no value given (refused, symbolic, an error). */
type Verdict = boolean | null;
const judge = (got: C | null, want: C): Verdict =>
  got && got.every(Number.isFinite) ? Math.hypot(got[0] - want[0], got[1] - want[1]) <= 1e-7 * Math.max(1, Math.hypot(...want)) : null;

const PATHS = ["home", "normal", "simplify"] as const;
type Path = (typeof PATHS)[number];

/** The value given, and for CAS the length of the printed form. */
type Answer = { value: C | null; length: number };

async function engine(mjs: string): Promise<(path: Path, input: string) => Answer> {
  const L = await loadNodeGiac(mjs);
  L.giac.eval(pasdegCommand("rad"));
  const host = new EngineHost(L.giac, L.bridge);
  return (path, input) => {
    if (path === "home") {
      const r = host.home(input, { ...defaultHomeSettings }).result;
      return { value: r.ok && r.value ? [num(r.value.re), num(r.value.im)] : null, length: 0 };
    }
    L.giac.eval("Digits:=30");
    const length = L.giac.eval(`ag906:=${path}(${input})`).length;
    // Giac writes a zero with a negative sign as 0.-000
    const out = L.giac.eval("[re(evalf(ag906,30)),im(evalf(ag906,30))]").replaceAll("0.-", "-0.");
    const m = /^\[([-+0-9.e]+),([-+0-9.e]+)\]$/.exec(out);
    return { value: m ? [Number(m[1]), Number(m[2])] : null, length };
  };
}

const baseMjs = process.env["BASE_MJS"];
if (!baseMjs) throw new Error("BASE_MJS=<baseline giac.mjs> is not set");
const before = await engine(baseMjs);
const after = await engine(giacMjsPath());

const inputs = Array.from({ length: n }, generate);
for (const path of PATHS) {
  const count: Record<string, string[]> = { right: [], "wrong on the baseline": [], fixed: [], "right turned wrong": [], "wrong on both": [], "no value": [], "right turned no value": [], "long form, not on the baseline": [] };
  for (const { input, want } of inputs) {
    const [old, now] = [before(path, input), after(path, input)];
    const [a, b] = [judge(old.value, want), judge(now.value, want)];
    if (now.length > 200 && old.length <= 200) count["long form, not on the baseline"]!.push(input);
    if (a === false) count["wrong on the baseline"]!.push(input);
    if (a === false && b === true) count["fixed"]!.push(input);
    if (a === true && b === false) count["right turned wrong"]!.push(input);
    if (a === false && b === false) count["wrong on both"]!.push(input);
    if (b === true) count["right"]!.push(input);
    if (b === null) count["no value"]!.push(input);
    if (a === true && b === null) count["right turned no value"]!.push(input);
  }
  console.log(`${path}: ${n} inputs, ${Object.entries(count).map(([k, v]) => `${k} ${v.length}`).join(", ")}`);
  for (const k of ["right turned wrong", "right turned no value", "long form, not on the baseline", "wrong on both", "no value"]) for (const input of count[k]!.slice(0, show)) console.log(`   ${k}: ${input}`);
}
