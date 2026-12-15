// SPDX-License-Identifier: GPL-3.0-or-later
// A300: ui-map.json is written one state and one edge per line, and reads back as the same JSON.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mapText, readMap, writeMap, type MapFile } from "../test-device/uiwalk-mapfile.ts";

const small: MapFile = {
  profiles: {
    phone: { made: "2026-01-01T00:00:00Z", viewport: { w: 360, h: 640 }, states: [], edges: [] },
    tablet: {
      made: "2026-12-10T00:00:00Z",
      viewport: { w: 800, h: 1280 },
      states: [
        { id: "t001", key: "home|{\"a\":1}", root: "home", path: [], label: "home\nwith a newline" },
        { id: "t002", key: "k2", root: "home", path: [{ k: "tap", desc: "key:x", nth: 0, label: "x" }], label: "x" },
      ],
      edges: [
        { from: "t001", action: { k: "tap", desc: "key:x", nth: 0, label: "x" }, to: "t002", ms: 40, errors: [], back: "t001" },
        { from: "t002", action: { k: "back" }, to: "t001", ms: null, errors: ["console: x"] },
      ],
    },
  },
};

describe("uiwalk map file (A300)", () => {
  it("writes one state and one edge per line", () => {
    const lines = mapText(small).trimEnd().split("\n");
    expect(lines.filter((l) => l.startsWith('{"id":"t00'))).toHaveLength(2);
    expect(lines.filter((l) => l.startsWith('{"from":'))).toHaveLength(2);
    expect(lines.length).toBeLessThan(20);
  });
  it("is the same JSON, key order included", () => {
    const text = mapText(small);
    expect(JSON.parse(text)).toEqual(small);
    expect(JSON.stringify(JSON.parse(text))).toBe(JSON.stringify(small));
  });
  it("round trips through a file: parse, write, parse", () => {
    const dir = mkdtempSync(join(tmpdir(), "uimap-"));
    try {
      const f = join(dir, "ui-map.json");
      writeMap(f, small);
      const a = readMap(f);
      expect(a).toEqual(small);
      writeMap(f, a);
      expect(readFileSync(f, "utf8")).toBe(mapText(small));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
