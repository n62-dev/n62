// SPDX-License-Identifier: GPL-3.0-or-later
// R367f1: an app's Num line reads Ans through the shell (AppShell.session, set by main.ts), never through the Playwright
// test hook window.n62, so a build without the hook keeps Ans on a Num line. Fails before R367f1: the host read
// window.n62, which is not there (no window here), so `ans()` threw.
import { describe, expect, it } from "vitest";
import type { Chip } from "../input/chips.ts";
import type { AppShell } from "./shell.svelte.ts";
import { host } from "./shellOpen.ts";

describe("R367f1: an app's host reads Ans from the shell", () => {
  it("ans() is the shell's session's, with no window.n62", () => {
    const chip: Chip = { value: "1/7", exact: true };
    expect(typeof (globalThis as { window?: unknown }).window).toBe("undefined");
    expect(host({ session: { lastChip: (v: string) => (v === "home" ? chip : undefined) } } as unknown as AppShell).ans?.()).toBe(chip);
    expect(host({} as unknown as AppShell).ans?.()).toBeUndefined();
  });
});
