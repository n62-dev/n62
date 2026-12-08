// SPDX-License-Identifier: GPL-3.0-or-later
// G92 canary (F64): raw Giac still leaves an assumption after the commands of app/src/engine/assumed.ts ASSUMING_WORDS,
// or removes one (G614, F429: sum, on its index), which is why the host reads and puts them back after such an input. `simplify` sets assume(x>0) for a fractional power
// and keeps it when its work throws (subst.cc:2419, 2802 of the pinned tarball); fourier_an leaves assume(n,integer).
// sum with a symbolic answer purges the user's assume(k>0) on its index (about(k) is k after it).
// When Giac stops leaving or removing them, this fails: the read after the input may then go (and the words with it).
// Needs the engine build (GIAC_OUT or GIAC_MJS, as nodeGiac.ts).
//   GIAC_OUT=<abs dir> node tests/engine/assume-canary.ts
import { loadNodeGiac } from "../../app/src/engine/nodeGiac.ts";

const { giac } = await loadNodeGiac();
// the input, the name, what about() prints after it on a fresh name
const CASES: [string, string, string][] = [
  ["simplify(integrate(tanh(sqrt(x)),x))", "x", "assume[[],[line[0,+infinity]],[0]]"],
  ["fourier_an(x^2,x,2*pi,n,0)", "n", "assume[integer]"],
];
const fails: string[] = [];
for (const [input, name, left] of CASES) {
  giac.eval(`purge(${name})`);
  const before = giac.eval(`about(${name})`);
  giac.eval(input);
  const got = giac.eval(`about(${name})`);
  if (before !== name) fails.push(`${name} was not free before ${input}: ${before}`);
  else if (got !== left) fails.push(`${input}: about(${name}) is ${got}, not ${left}: Giac no longer leaves the assumption (G92)`);
  giac.eval(`purge(${name})`);
}
// the input, the name, the assumption set before it: Giac removes it (about() is the bare name after the input)
// (somme and add are the same _sum, intg.cc)
const REMOVING: [string, string, string][] = [
  ["sum(1/k^2,k,1,n)", "k", "assume(k>0)"],
  ["somme(1/k^2,k,1,n)", "k", "assume(k>0)"],
  ["add(1/k^2,k,1,n)", "k", "assume(k>0)"],
];
for (const [input, name, set] of REMOVING) {
  giac.eval(`purge(${name})`);
  giac.eval(set);
  const before = giac.eval(`about(${name})`);
  giac.eval(input);
  const got = giac.eval(`about(${name})`);
  if (before === name) fails.push(`${set} did not set an assumption: about(${name}) is ${before}`);
  else if (got !== name) fails.push(`${input}: about(${name}) is ${got}, not ${name}: Giac no longer removes the assumption (G614)`);
  giac.eval(`purge(${name})`);
}
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`assume canary: ${CASES.length} inputs still leave their assumption and ${REMOVING.length} remove one in raw Giac`);
