// SPDX-License-Identifier: GPL-3.0-or-later
// A300: ui-map.json on disk, one state and one edge per line (a diff of it says something, an audit reads it). The same JSON as
// JSON.stringify makes, the same keys in the same order: JSON.parse and every reader of the map see no difference.
//   {"profiles":{
//   "tablet":{"made":"…","viewport":{…},"states":[
//   {…state…},
//   {…state…}
//   ],"edges":[
//   {…edge…}
//   ]}
//   }}
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export type MapFile = { profiles: Record<string, unknown> };

/** The map as text: a profile's arrays (states, edges) get one element per line, everything else stays on its line. */
export function mapText(all: MapFile): string {
  const profiles = Object.entries(all.profiles).map(([name, p]) => {
    if (p === null || typeof p !== "object") return `${JSON.stringify(name)}:${JSON.stringify(p)}`;
    const parts = Object.entries(p as Record<string, unknown>).map(([k, v]) =>
      Array.isArray(v) ? `${JSON.stringify(k)}:[${v.length ? `\n${v.map((x) => JSON.stringify(x)).join(",\n")}\n` : ""}]` : `${JSON.stringify(k)}:${JSON.stringify(v)}`,
    );
    return `${JSON.stringify(name)}:{${parts.join(",")}}`;
  });
  const rest = Object.entries(all).filter(([k]) => k !== "profiles").map(([k, v]) => `,${JSON.stringify(k)}:${JSON.stringify(v)}`).join("");
  return `{"profiles":{\n${profiles.join(",\n")}\n}${rest}}\n`;
}

export const readMap = (file: string): MapFile => JSON.parse(readFileSync(file, "utf8")) as MapFile;
export const readMapIfAny = (file: string): MapFile => (existsSync(file) ? readMap(file) : { profiles: {} });
export const writeMap = (file: string, all: MapFile): void => writeFileSync(file, mapText(all));
