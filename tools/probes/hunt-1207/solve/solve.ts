// SPDX-License-Identifier: GPL-3.0-or-later
// Hunt probe: Solve app and Function analysis as the app asks them; prints display, mark and facts.
//   node solve.ts eq 'x^2=2' x 1            (equations: eq;eq..  unknowns a,b  guesses 1,2)  KNOWNS='a=3'
//   node solve.ts poly 'x^3-x=0' x
//   node solve.ts root|extremum 'f' x0 [lo hi]; isect f g x0 [lo hi]; slope f x0; area f a b [g]
//   node solve.ts home 'expr'  (Home)
const W = "../../../../app/src/engine/";
const { EngineHost } = await import(W + "host.ts");
const { loadNodeGiac } = await import(W + "nodeGiac.ts");
const { defaultHomeSettings } = await import(W + "homeEval.ts");
const { markOf, formatConfirmed } = await import(W + "format.ts");
const { precisionFacts } = await import(W + "precisionFacts.ts");
const digits = Number(process.env.DIGITS ?? 12);
const angle = process.env.ANGLE === "deg" ? "deg" : "rad";
const fmt = (process.env.FMT ?? "STD") as "STD";
const { giac, bridge } = await loadNodeGiac();
const host = new EngineHost(giac, bridge);
const s = { ...defaultHomeSettings, digits, angle, workDigits: Math.max(30, digits + 10) };
for (const pre of (process.env.PRE ?? "").split(";;").filter(Boolean)) console.log("pre", pre, "=>", host.home(pre, s).result.display);
const o = { format: fmt, digits, fixed: Number(process.env.FIXED ?? 4) };
const show = (label: string, r: any) => {
  if (!r) return console.log(" ", label, "-");
  const pf = precisionFacts(r); const m = markOf(pf, o);
  console.log(" ", label, (m ? m.mark + (m.n !== undefined ? " " + m.n : "") : "(no mark)"), formatConfirmed(pf, o) ?? r.display, "| display", r.display, "| rd", r.facts?.reliableDigits, "exact", r.facts?.exact, "warn", r.facts?.warn ?? "", "full", (r.full ?? "").slice(0, 45));
};
const cases: string[][] = process.argv[2] === "batch" ? (await import("node:fs")).readFileSync(process.argv[3], "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split("\t")) : [process.argv.slice(2)];
for (const [kind, ...a] of cases) {
if (kind === "pre") { console.log("pre", a[0], "=>", host.home(a[0], s).result.display); continue; }
try {
const knowns = (process.env.KNOWNS ?? "").split(";").filter(Boolean).map((k) => { const [name, value] = k.split("="); return { name, value }; });
if (kind === "home") { show("home", host.home(a[0], s).result); }
else if (kind === "eq" || kind === "poly") {
  const req = kind === "eq" ? { kind: "equations", equations: a[0].split(";"), unknowns: a[1].split(","), guesses: a[2].split(","), knowns } : { kind: "poly", equation: a[0], unknown: a[1], knowns };
  const out = host.solve(req as any, s);
  console.log(kind, JSON.stringify(a), "ok", out.ok, "method", out.method, "warn", out.warn, "res", out.residualRel, "err", out.error ?? "", "info:", out.info);
  for (const r of out.roots) show(r.name ?? "root", r.result);
} else {
  let req: any;
  if (kind === "root" || kind === "extremum") req = { kind, f: a[0], x0: a[1], lo: a[2], hi: a[3] };
  else if (kind === "isect") req = { kind: "intersection", f: a[0], g: a[1], x0: a[2], lo: a[3], hi: a[4] };
  else if (kind === "slope") req = { kind, f: a[0], x0: a[1] };
  else if (kind === "area") req = { kind, f: a[0], a: a[1], b: a[2], g: a[3] };
  const r = host.analyze(req, s);
  console.log(kind, JSON.stringify(a), "ok", r.ok, "method", r.method, "warn", r.warn, "ext", r.extremum ?? "", "err", r.error ?? "", "info:", r.info);
  show("x", r.x); show("y", r.y); show("value", r.value);
}
} catch (e) { console.log(kind, JSON.stringify(a), "THROW", String(e).slice(0, 200)); }
}
