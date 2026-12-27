// SPDX-License-Identifier: GPL-3.0-or-later
// F615: ☰ › Share session with the sheet closed without sharing says nothing (not "Shared") and copies nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EntryController } from "../entry/controller.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { Session } from "../state/session.svelte.ts";
import { ClipActions } from "./actions.svelte.ts";
import { choosePort } from "./native.ts";
import { webClipboard, type ClipboardPort } from "./port.ts";

const cap = vi.hoisted(() => ({ write: vi.fn(async () => {}), share: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true }, registerPlugin: () => ({}) }));
vi.mock("@capacitor/clipboard", () => ({ Clipboard: { write: cap.write, read: vi.fn() } }));
vi.mock("@capacitor/share", () => ({ Share: { share: cap.share } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function share(port: ClipboardPort): Promise<string | null> {
  const item = { status: "done", latex: "2", facts: {} };
  const session = { items: [item], display: () => ({ text: "2", latex: "2" }), mark: () => null, displayContext: () => ({}) } as unknown as Session;
  const c = new ClipActions(session, { app: null } as unknown as AppShell, {} as EntryController, { insert() {} }, port);
  await c.shareSession();
  return c.notice;
}

describe("Share session on the web", () => {
  const run = async (answer: () => Promise<void>): Promise<{ notice: string | null; copies: number }> => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { share: answer, clipboard: { writeText } });
    return { notice: await share(webClipboard), copies: writeText.mock.calls.length };
  };
  it("says Shared for a resolved share", async () => {
    expect(await run(async () => {})).toEqual({ notice: "Shared", copies: 0 });
  });
  it("says nothing and copies nothing for a closed sheet", async () => {
    expect(await run(() => Promise.reject(new DOMException("closed", "AbortError")))).toEqual({ notice: null, copies: 0 });
  });
  it("copies instead on a failure", async () => {
    expect(await run(() => Promise.reject(new Error("no")))).toEqual({ notice: "This device cannot share: copied instead", copies: 1 });
  });
});

describe("Share session on Android", () => {
  const run = async (answer: () => Promise<unknown>): Promise<{ notice: string | null; copies: number }> => {
    cap.share.mockImplementation(answer);
    return { notice: await share(await choosePort()), copies: cap.write.mock.calls.length };
  };
  it("says Shared for a resolved share", async () => {
    expect(await run(async () => ({}))).toEqual({ notice: "Shared", copies: 0 });
  });
  it("says nothing and copies nothing for a closed sheet", async () => {
    expect(await run(() => Promise.reject(new Error("Share canceled")))).toEqual({ notice: null, copies: 0 });
  });
  it("copies instead on a failure", async () => {
    expect(await run(() => Promise.reject(new Error("boom")))).toEqual({ notice: "This device cannot share: copied instead", copies: 1 });
  });
});
