// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A318 (F614): a configuration change the activity does not list recreates it, the page reloads and the half-typed line is
// lost. The system's font size and Bold text can be changed with N62 in front (Quick Settings, a shortcut).
describe("A318: the activity is not recreated by a font-size or Bold-text change", () => {
  it(".MainActivity's configChanges holds fontScale and fontWeightAdjustment", () => {
    const xml = readFileSync(new URL("../../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");
    const act = /<activity\b[^>]*android:name="\.MainActivity"[^>]*>/s.exec(xml)?.[0] ?? "";
    const handled = (/android:configChanges="([^"]*)"/.exec(act)?.[1] ?? "").split("|");
    expect(handled).toEqual(expect.arrayContaining(["fontScale", "fontWeightAdjustment"]));
  });
});
