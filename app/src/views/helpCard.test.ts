// SPDX-License-Identifier: GPL-3.0-or-later
// R869: the help card of a unit, prefix or constant, on the generated index (`npm run index`; FIND_INDEX=required fails instead of
// skipping without it). Every expected value is the index's own text or derived from it here (the `si` fraction, the units menu's
// category); none from memory.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import type { MenuItem } from "../apps/types.ts";
import { entryText } from "../clipboard/plaintext.ts";
import { unitNote } from "../find/finder.ts";
import type { FindItem, IndexItem } from "../find/types.ts";
import { siUnit } from "../units/dims.ts";
import { approx, cardRows, exactDecimal, exactText, unitExprText } from "./helpCard.ts";

const here = dirname(fileURLToPath(import.meta.url));
const indexFile = join(here, "../find/_gen/find-index.json");
const items = (existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : []) as IndexItem[];
const hasIndex = items.some((it) => it.kind === "unit");
const menu = parse(readFileSync(join(here, "../../../spec/units-menu.yaml"), "utf8")) as { categories: { name: string; dims: string[] }[] };

const item = (id: string): FindItem => {
  const it = items.find((x) => x.id === id);
  if (!it) throw new Error(`${id} is not in the index`);
  return { ...it, insert: it.insert ?? "" };
};
const card = (id: string): MenuItem[] => cardRows(item(id)) ?? [];
const rowOf = (id: string, row: string): MenuItem | undefined => card(id).find((r) => r.id === row);

const big = (s: string): bigint => BigInt(s);
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));
/** The reduced p/q of an `si` with only integers and one `/`; undefined for any other form. */
const fraction = (si: string): [bigint, bigint] | undefined => {
  const m = /^(\d+)(?:\/(\d+))?$/.exec(si);
  if (!m) return undefined;
  const [n, d] = [big(m[1] as string), big(m[2] ?? "1")];
  const g = gcd(n, d);
  return [n / g, d / g];
};
/** Whether p/q's decimal ends within 30 digits: q = 2^a·5^b with max(a, b) ≤ 30. */
const ends = (d: bigint): boolean => {
  let [q, a, b] = [d, 0, 0];
  while (q % 2n === 0n) (q /= 2n), a++;
  while (q % 5n === 0n) (q /= 5n), b++;
  return q === 1n && Math.max(a, b) <= 30;
};
/** The ≈ text's number and its significant digits. */
const approxOf = (hint: string | undefined): { value: number; sig: number } => {
  const m = /^≈ (\S+)/.exec(hint ?? "");
  const t = m?.[1] ?? "NaN";
  return { value: Number(t), sig: t.replace(/E.*$/, "").replace(/[-.]/g, "").replace(/^0+/, "").length };
};

describe.skipIf(!hasIndex)("R869: the help card from the Find index", () => {
  it("unit:ft: its names, the quantity from the units menu, the exact value in m", () => {
    const ft = item("unit:ft");
    const cat = menu.categories.find((c) => c.dims.includes(ft.dim ?? ""));
    expect(cat?.name).toBe("Length");
    const [n, d] = fraction(ft.si ?? "") ?? [0n, 1n];
    expect(rowOf("unit:ft", "names")?.label).toBe(`ft · ${ft.names.filter((x) => x !== "ft").join(", ")}`);
    expect(rowOf("unit:ft", "quantity")?.label).toBe("Length");
    expect(rowOf("unit:ft", "value")?.label).toBe(`1 ft = ${Number(n) / Number(d)} ${siUnit(ft.dim ?? "").text}`);
    expect(rowOf("unit:ft", "value")?.label).toBe("1 ft = 0.3048 m");
    expect(rowOf("unit:ft", "value")?.hint).toBe("exact");
    expect(card("unit:ft").every((r) => r.keep === true)).toBe(true);
  });

  it("a unit whose decimal does not end within 30 digits: = p/q, then ≈ with 12 digits", () => {
    const it0 = items.find((x) => x.kind === "unit" && x.tier === 0 && x.si !== undefined && fraction(x.si) && !ends((fraction(x.si) as [bigint, bigint])[1]));
    expect(it0).toBeDefined();
    const [n, d] = fraction(it0?.si ?? "") ?? [0n, 1n];
    const value = rowOf(it0?.id ?? "", "value");
    expect(value?.label).toContain(` = ${n}/${d} ${siUnit(it0?.dim ?? "").text}`);
    const a = approxOf(value?.hint);
    expect(a.sig).toBeLessThanOrEqual(12);
    expect(Math.abs(a.value / (Number(n) / Number(d)) - 1)).toBeLessThan(1e-11);
  });

  it("a unit with π in si (the degree): π/180 rad, then ≈ with 12 digits", () => {
    const deg = item("unit:deg");
    expect(deg.si).toBe("pi/180");
    expect(rowOf("unit:deg", "value")?.label).toBe("1° = π/180 rad");
    expect(rowOf("unit:deg", "value")?.hint).toBe(`≈ ${(Math.PI / 180).toPrecision(12)} rad`);
    expect(rowOf("unit:deg", "quantity")?.label).toBe("Angle");
  });

  it("°C and °F: the offset scale's formula and the size of a difference", () => {
    const c = item("unit:oC");
    const [k, off] = (c.si ?? "").split("+");
    expect(k).toBe("1");
    const [n, d] = fraction(off ?? "") ?? [0n, 1n];
    expect(rowOf("unit:oC", "value")?.label).toBe(`°C = K − ${Number(n) / Number(d)}`);
    expect(rowOf("unit:oC", "value")?.label).toBe("°C = K − 273.15");
    expect(rowOf("unit:oC", "value")?.hint).toBe("a difference of 1 °C is 1 K");
    // °F: K = a·x + b, so x = K/a − b/a (a = 5/9, b/a = 459.67 from the index's fractions)
    const [fa, fb] = (item("unit:oF").si ?? "").split("+").map((x) => fraction(x) ?? [0n, 1n]) as [[bigint, bigint], [bigint, bigint]];
    expect(rowOf("unit:oF", "value")?.label).toBe(`°F = ${Number(fa[1]) / Number(fa[0])}·K − ${Number(fb[0] * fa[1]) / Number(fb[1] * fa[0])}`);
    expect(rowOf("unit:oF", "value")?.hint).toBe(`a difference of 1 °F is ${fa[0]}/${fa[1]} K`);
  });

  // R1087 (F629): the names row is the symbol as the screen draws it, then words only: no table id, Giac name or look-alike
  it.each([
    ["unit:oC", "°C · celsius, centigrade, degree celsius"],
    ["unit:oF", "°F · fahrenheit, degree fahrenheit"],
    ["unit:lb", "lb · pound, pound mass"],
    ["unit:K", "K · kelvin"],
    ["unit:gal_US", "gal (US) · gallon"],
    ["unit:cal", "cal (th) · calorie"],
    ["unit:Wh", "W·h · watt hour"],
    ["unit:m^2", "m²"], // one form: once
    ["unit:Torr", "Torr"], // a word that is the symbol again
    ["unit:deg", "° · degree"],
    ["unit:ohm", "Ω · ohm"], // a word that is also the id stays
    ["unit:gal_UK", "gal (UK) · uk gallon"],
    // R1087f1: the id goes unless it is the title's word; no word left: the title's, once if it is the symbol again
    ["unit:kohm", "kΩ · kiloohm"],
    ["unit:mohm", "mΩ · milliohm"],
    ["unit:kcal", "kcal (th) · kilocalorie"],
    ["unit:angstrom", "Å · ångström"],
    ["unit:permille", "‰ · per mille, per mil"],
    ["unit:gee", "StandardGravity · standard gravity"],
    ["unit:mdarcy", "millidarcy"],
    ["unit:kbit", "kilobit"],
  ])("%s: the names row is %s", (id, label) => {
    expect(rowOf(id, "names")?.label).toBe(label);
  });

  // a variant's base ("minim" of minim_US) is not its id; `own`: the title in lower case without its bracket
  it("no unit's names row holds the unit's id after the dot, unless the id is the unit's own word", () => {
    const bad = items
      .filter((x) => x.kind === "unit")
      .filter((x) => {
        const id = x.id.slice(x.id.indexOf(":") + 1);
        const own = x.title.replace(/\s*\([^)]*\)/g, "").toLowerCase();
        const after = rowOf(x.id, "names")?.label.split(" · ").slice(1).join(" · ") ?? "";
        return id !== own && after.split(", ").includes(id);
      })
      .map((x) => `${x.id}: ${rowOf(x.id, "names")?.label}`);
    expect(bad).toEqual([]);
  });

  it("no unit's card row keeps a raw power or suffix, or loses a bracket", () => {
    const bad = items
      .filter((x) => x.kind === "unit")
      .flatMap((x) => card(x.id).flatMap((r) => [r.label, r.hint ?? ""]))
      .filter((line) => /[_^*]/.test(line) || line.split("(").length !== line.split(")").length);
    expect(bad).toEqual([]);
  });

  it("the value rows write the same symbol", () => {
    expect(rowOf("unit:gal_US", "value")?.label).toMatch(/^1 gal \(US\) = [\d.]+ m³$/);
    expect(rowOf("unit:Wh", "value")?.label).toBe("1 W·h = 3600 J");
  });

  it("pfx:k: kilo, × 1000 = 10³, exact; a binary prefix as a power of 2", () => {
    const k = item("pfx:k");
    expect(rowOf("pfx:k", "names")?.label).toBe("k · kilo");
    expect(rowOf("pfx:k", "value")?.label).toBe(`× ${k.si} = 10³`);
    expect(rowOf("pfx:k", "value")?.hint).toBe("exact");
    expect(rowOf("pfx:m", "value")?.label).toBe(`× ${1 / Number((item("pfx:m").si ?? "").split("/")[1])} = 10⁻³`);
    expect(rowOf("pfx:Ki", "value")?.label).toBe(`× ${item("pfx:Ki").si} = 2¹⁰`);
  });

  it("const:c is exact (SI definition); G is the index's value ± unc with CODATA; h is in J·s (G801)", () => {
    const c = item("const:c");
    expect(c.unc).toBeUndefined();
    expect(rowOf("const:c", "names")?.label?.startsWith(`${entryText(item("const:c").insert)} · `)).toBe(true);
    expect(rowOf("const:c", "value")?.label).toBe(`${c.value} m/s`);
    expect(rowOf("const:c", "value")?.hint).toBe("exact (SI definition)");
    const g = item("const:G");
    expect(g.unc).toBeDefined();
    expect(rowOf("const:G", "value")?.label).toBe(`${g.value} ± ${g.unc} m³/(kg·s²)`);
    expect(rowOf("const:G", "value")?.hint).toBe("CODATA");
    const h = item("const:planck");
    expect(h.ownUnit).toBe("J*s");
    expect(rowOf("const:planck", "value")?.label).toBe(`${h.value} J·s`);
    expect(rowOf("const:planck", "names")?.label?.startsWith(`${entryText(h.insert)} · `)).toBe(true);
  });

  // the audit of run 1638: an exact constant the index holds as qalc's fraction text (ℏ, σ) showed it raw (`*pi^5`, 41 zeros)
  const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  const sup = (k: number): string => [...String(k)].map((c) => SUP[Number(c)]).join("");
  /** A run of trailing zeros split off: [the digits before it, how many]. */
  const zeros = (s: string): [string, number] => {
    const m = /^(\d*?)(0*)$/.exec(s) as RegExpExecArray;
    return [m[1] as string, (m[2] as string).length];
  };
  const unitOf = (it: FindItem): string => ` ${unitExprText(it.ownUnit ?? it.unit ?? "")}`;

  it("const:planck2pi (ℏ): π as π, the denominator's zeros as a power of ten, exact, then ≈ with 12 digits", () => {
    const h = item("const:planck2pi");
    expect(h.unc).toBeUndefined();
    const m = /^(\d+)\/\((\d+)\*pi\)$/.exec(h.value ?? "") as RegExpExecArray;
    expect(m).not.toBeNull();
    const [num, den] = [m[1] as string, m[2] as string];
    expect(gcd(big(num), big(den))).toBe(1n);
    const [d, k] = zeros(den);
    const u = unitOf(h);
    // one symbol for ℏ: Copy's and export's (clipboard/plaintext.ts), not a table of the card's own (the audit of run 1638)
    expect(rowOf("const:planck2pi", "names")?.label?.startsWith(`${entryText(h.insert)} · `)).toBe(true);
    expect(rowOf("const:planck2pi", "value")?.label).toBe(`${num}/(${d}·10${sup(k)}·π)${u}`);
    expect(rowOf("const:planck2pi", "value")?.label).not.toMatch(/\*|pi|\^/);
    expect(rowOf("const:planck2pi", "value")?.hint).toBe("exact (SI definition)");
    expect(rowOf("const:planck2pi", "approx")?.label).toBe(`≈ ${(Number(num) / (Number(den) * Math.PI)).toPrecision(12).replace("e", "E")}${u}`);
    expect(card("const:planck2pi").every((r) => r.keep === true)).toBe(true);
  });

  it("const:sigma (σ): π⁵ as π⁵, the numerator's zeros as a power of ten, exact, then ≈ with 12 digits", () => {
    const s = item("const:sigma");
    expect(s.unc).toBeUndefined();
    const m = /^(\d+)\*pi\^5\/(\d+)$/.exec(s.value ?? "") as RegExpExecArray;
    expect(m).not.toBeNull();
    const [num, den] = [m[1] as string, m[2] as string];
    const g = gcd(big(num), big(den));
    const [n, k] = zeros((big(num) / g).toString());
    const u = unitOf(s);
    expect(rowOf("const:sigma", "value")?.label).toBe(`${n}·10${sup(k)}·π⁵/${big(den) / g}${u}`);
    expect(rowOf("const:sigma", "value")?.hint).toBe("exact (SI definition)");
    expect(rowOf("const:sigma", "approx")?.label).toBe(`≈ ${((Number(num) * Math.PI ** 5) / Number(den)).toPrecision(12).replace("e", "E")}${u}`);
    // an exact constant whose decimal ends keeps it, with no ≈ row
    expect(rowOf("const:c", "approx")).toBeUndefined();
  });

  // the audit of run 1638, round 2: the symbol came from a regex over the insert's \mathrm{…}, so `\%` showed raw ("\% · %", "1 \% = 0.01")
  it("unit:percent: its symbol as plain text (%), its value 1 % = 0.01; no card row holds a backslash", () => {
    const pc = item("unit:percent");
    const sym = entryText(pc.insert);
    expect(sym).toBe("%");
    const [n, d] = fraction(pc.si ?? "") ?? [0n, 1n];
    expect(rowOf("unit:percent", "names")?.label).toBe(`${sym} · ${pc.names.filter((x) => x !== sym).join(", ")}`);
    expect(rowOf("unit:percent", "value")?.label).toBe(`1 ${sym} = ${exactDecimal(n, d)}`);
    expect(rowOf("unit:percent", "value")?.hint).toBe("exact");
    const raw = items
      .filter((x) => x.kind === "unit" || x.kind === "pfx" || x.kind === "const")
      .flatMap((x) => card(x.id).map((r) => `${x.id}: ${r.label} ${r.hint ?? ""}`))
      .filter((line) => line.includes("\\"));
    expect(raw).toEqual([]);
  });

  it("a unit without si says unitNote's words; a tier-1 unit says not checked", () => {
    for (const id of ["unit:dB", "unit:Ha"]) {
      const it0 = item(id);
      expect(it0.si).toBeUndefined();
      expect(rowOf(id, "value")?.label).toBe(unitNote(it0));
    }
    expect(rowOf("unit:dB", "value")?.label).toBe("converts only");
    const t1 = items.find((x) => x.kind === "unit" && x.tier === 1);
    expect(t1 && rowOf(t1.id, "tier")?.label).toBe("not checked");
    expect(cardRows(item("fn:sin"))).toBeUndefined(); // a function's help is R197's rows
  });
});

describe("R869: the card's numbers", () => {
  it("exactDecimal: an ending decimal within 30 digits, else none", () => {
    expect(exactDecimal(381n, 1250n)).toBe("0.3048");
    expect(exactDecimal(5463n, 20n)).toBe("273.15");
    expect(exactDecimal(1n, 3n)).toBeUndefined();
    expect(exactDecimal(1n, 10n ** 30n)).toBe(`0.${"0".repeat(29)}1`);
    expect(exactDecimal(1n, 10n ** 31n)).toBeUndefined();
  });
  it("exactText: reduced, long zero runs as powers of ten, π as π", () => {
    expect(exactText({ n: 3n, d: 4n * 10n ** 41n, pi: -1 })).toBe("3/(4·10⁴¹·π)");
    expect(exactText({ n: 6n, d: 8n, pi: 0 })).toBe("3/4");
    expect(exactText({ n: 1000n, d: 7n, pi: 0 })).toBe("1000/7");
    expect(exactText({ n: 10n ** 6n, d: 7n, pi: 2 })).toBe("10⁶·π²/7");
    expect(exactText({ n: 3n * 10n ** 6n, d: 7n * 10n ** 4n, pi: 0 })).toBe("300/7");
    expect(exactText({ n: 3n * 10n ** 9n, d: 7n * 10n ** 4n, pi: 0 })).toBe("3·10⁵/7");
    expect(exactText({ n: 7n, d: 10n ** 8n, pi: 1 })).toBe("7·π/10⁸");
  });
  it("approx: 12 significant digits, half up, E past the plain range", () => {
    expect(approx(1n, 3n)).toBe("0.333333333333");
    expect(approx(2n, 3n)).toBe("0.666666666667");
    expect(approx(5n, 9n)).toBe("0.555555555556");
    expect(approx(10n ** 20n, 3n)).toBe("3.33333333333E19");
    expect(approx(1n, 3n * 10n ** 10n)).toBe("3.33333333333E-11");
    expect(approx(999999999999999n, 10n ** 15n)).toBe("1");
  });
});

if (!hasIndex)
  it("the Find index is required", () => {
    if (process.env["FIND_INDEX"] === "required") expect.fail(`${indexFile} is missing or holds functions only`);
  });
