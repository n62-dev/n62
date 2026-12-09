// SPDX-License-Identifier: GPL-3.0-or-later
// A202: two readings only a device gives. R155f1: the run dash on a cold start is as high as the field. A66: the key click's
// calls, read from the log. Needs the measurement test build (tools/device-build.sh --test --measure --install: without
// --measure the plugin logs nothing). Run by tools/core-device.sh --checks, which holds the device lock, keeps the screen
// awake and puts the system's touch-sound setting back. That the click is heard is not read here: only a person can.
import { _android as android, expect, test, type AndroidDevice, type Page } from "@playwright/test";
import { engineReady } from "../test/core-lib.ts";
import { installTouchTap } from "./touch-tap.ts";

const PKG = "dev.n62.calc"; // our app only (docs/shifts/rules.md section 3)
const RUNS = 5;
const PRESSES = ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d0"];
const MAX_DELAY_MS = 20;

let device: AndroidDevice;
const sh = async (cmd: string): Promise<string> => (await device.shell(cmd)).toString().replace(/\r/g, "").trim();
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

test.beforeAll(async () => {
  const serial = process.env["ANDROID_SERIAL"];
  if (!serial) throw new Error("ANDROID_SERIAL is not set");
  const found = (await android.devices()).find((d) => d.serial() === serial);
  if (!found) throw new Error(`device ${serial} not attached`);
  device = found;
});
test.afterAll(async () => {
  await sh(`am force-stop ${PKG}`).catch(() => undefined);
  await device?.close().catch(() => undefined);
});

/** Cleared data, then a start; the page as soon as the WebView can be attached (nothing waited for). */
async function coldStart(): Promise<Page> {
  await sh(`pm clear ${PKG}`);
  await sh(`am start -n ${PKG}/.MainActivity`);
  const view = await device.webView({ pkg: PKG }, { timeout: 30_000 });
  const page = await view.page();
  installTouchTap(page);
  return page;
}

interface Sample {
  t: number;
  dash: number;
  field: number;
  mathfield: number | null;
  engine: string;
}
interface Watch {
  attached: { t: number; engine: string; mounted: boolean };
  samples: Sample[];
  enterAt: number;
}
type WatchWindow = Window & { __a202?: Watch };

test("R155f1: the run dash on a cold start is as high as the field", async () => {
  test.setTimeout(240_000);
  const seen: Sample[][] = [];
  for (let run = 1; run <= RUNS; run++) {
    const page = await coldStart();
    // the watch goes in as soon as the app's object is there: every frame and every DOM change while the dash is up
    await page.waitForFunction(
      () => {
        const w = window as WatchWindow;
        if (w.n62 === undefined) return false;
        const watch: Watch = {
          attached: { t: Math.round(performance.now()), engine: w.n62.session.engineState, mounted: document.querySelector("math-field") !== null },
          samples: [],
          enterAt: -1,
        };
        w.__a202 = watch;
        const look = (): void => {
          const dash = document.querySelector('[data-testid="entry-dash"]');
          if (!dash?.parentElement) return;
          watch.samples.push({
            t: Math.round(performance.now()),
            dash: dash.getBoundingClientRect().height,
            field: dash.parentElement.getBoundingClientRect().height,
            mathfield: document.querySelector("math-field")?.getBoundingClientRect().height || null,
            engine: w.n62.session.engineState,
          });
        };
        new MutationObserver(look).observe(document.body, { childList: true, subtree: true, attributes: true });
        const frame = (): void => {
          look();
          requestAnimationFrame(frame);
        };
        frame();
        return true;
      },
      undefined,
      { polling: 20, timeout: 30_000 },
    );
    // the job, sent while the engine may still be starting: it waits for it, and the dash stays up until it is done
    await page.waitForFunction(() => document.querySelector("math-field") !== null, undefined, { timeout: 30_000 });
    await page.evaluate(async () => {
      const w = window as WatchWindow;
      await w.n62.entry.ready;
      w.n62.entry.set("\\int_0^1 \\exp(-x^2)\\,dx");
      w.__a202!.enterAt = Math.round(performance.now());
      w.n62.session.submit(w.n62.entry.value);
    });
    await engineReady(page);
    await page.waitForFunction(() => window.n62.session.items.at(-1)?.status === "done", undefined, { timeout: 30_000 });
    const watch = await page.evaluate(() => (window as WatchWindow).__a202!);
    const row = await page.evaluate(() => window.n62.session.items.at(-1)?.status);
    const range = (v: number[]): string => (v.length === 0 ? "none" : `${Math.min(...v).toFixed(2)}..${Math.max(...v).toFixed(2)}`);
    const before = watch.samples.filter((s) => s.mathfield === null);
    const after = watch.samples.filter((s) => s.mathfield !== null);
    console.log(
      `run ${run}: attached at ${watch.attached.t} ms (engine ${watch.attached.engine}, math-field ${watch.attached.mounted ? "mounted" : "not yet"}), ` +
        `Enter at ${watch.enterAt} ms, row ${row}; dash before mount ${range(before.map((s) => s.dash))} px (${before.length} samples), ` +
        `after mount ${range(after.map((s) => s.dash))} px (${after.length} samples), .field ${range(watch.samples.map((s) => s.field))}, ` +
        `math-field ${range(after.map((s) => s.mathfield!))}, engine while seen: ${[...new Set(watch.samples.map((s) => s.engine))].join("+")}`,
    );
    seen.push(watch.samples);
  }
  for (const samples of seen) {
    expect(samples.length, "the dash was seen").toBeGreaterThan(0);
    for (const s of samples) {
      expect(s.dash).toBeGreaterThan(0);
      expect(Math.abs(s.dash - (s.mathfield ?? s.field))).toBeLessThanOrEqual(1);
    }
  }
});

// The box R155f1 sized is the one before MathLive is in, which an attach over adb is seldom early enough to see: the same
// page once more with that chunk held back, against the mounted field of the empty line. Known to fail on the Tab One
// (63.35 px before, 66.74 px after; 2026-12-09, follow-up R155f3): it turns red when the heights agree, so drop the mark then.
test("R155f1: before MathLive is in, the dash is as high as the mounted field [known R155f3]", async () => {
  test.setTimeout(240_000);
  test.fail(true, "known R155f3");
  const read: { before: number; mounted: number }[] = [];
  for (let run = 1; run <= RUNS; run++) {
    const page = await coldStart();
    await page.waitForFunction(() => window.n62 !== undefined && document.querySelector("math-field") !== null, undefined, { timeout: 30_000 });
    await engineReady(page);
    const mounted = await page.evaluate(() => document.querySelector("math-field")!.getBoundingClientRect().height);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setBlockedURLs", { urls: ["*mathlive*.js*"] });
    await page.reload();
    const dash = page.getByTestId("entry-dash");
    await dash.waitFor({ state: "attached", timeout: 10_000 });
    const pre = await dash.evaluate((d) => ({
      dash: d.getBoundingClientRect().height,
      absent: customElements.get("math-field") === undefined && document.querySelector("math-field") === null,
    }));
    console.log(`run ${run}: MathLive held back: dash ${pre.dash.toFixed(2)} px (math-field ${pre.absent ? "absent" : "mounted"}); empty line mounted ${mounted.toFixed(2)} px`);
    if (!pre.absent || pre.dash <= 0) return; // not the state under test: no failure, so the mark turns this red
    read.push({ before: pre.dash, mounted });
  }
  for (const r of read) expect(Math.abs(r.before - r.mounted)).toBeLessThanOrEqual(1);
});

interface LogLine {
  at: number;
  text: string;
}
/** The plugin's log lines since `since` (device seconds). */
async function hapticsLog(since: number): Promise<LogLine[]> {
  const out = await sh("logcat -d -v epoch -s N62_HAPTICS");
  return out
    .split("\n")
    .flatMap((l) => {
      const m = /^\s*(\d+\.\d+)\s.*N62_HAPTICS\s*:\s(.*)$/.exec(l);
      return m ? [{ at: Number(m[1]), text: m[2]! }] : [];
    })
    .filter((l) => l.at >= since);
}
const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

test("A66: one click call per press when Key click is on, none when it is off", async () => {
  test.setTimeout(240_000);
  const page = await coldStart();
  await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined, undefined, { timeout: 30_000 });
  await engineReady(page);
  const tips = page.getByTestId("tips");
  await tips.waitFor({ state: "visible", timeout: 15_000 });
  await page.getByTestId("tips-got-it").tap();
  await tips.waitFor({ state: "detached", timeout: 10_000 });

  // where a CSS point of the page is on the screen: one real tap on the empty history, read back by the page
  await page.evaluate(() => {
    window.addEventListener("pointerdown", (e: PointerEvent) => void ((window as Window & { __at?: [number, number] }).__at = [e.clientX, e.clientY]), { capture: true });
  });
  const probe = [400, 300] as const;
  await sh(`input tap ${probe[0]} ${probe[1]}`);
  await page.waitForFunction(() => (window as Window & { __at?: [number, number] }).__at !== undefined);
  const { at, dpr } = await page.evaluate(() => ({ at: (window as Window & { __at?: [number, number] }).__at!, dpr: devicePixelRatio }));
  const origin = [probe[0] - at[0] * dpr, probe[1] - at[1] * dpr] as const;
  const keys: [number, number][] = [];
  for (const id of PRESSES) {
    const box = (await page.locator(`[data-key="${id}"]`).boundingBox())!;
    keys.push([Math.round(origin[0] + (box.x + box.width / 2) * dpr), Math.round(origin[1] + (box.y + box.height / 2) * dpr)]);
  }

  // on first, so that the "off" rows run with the click's code already loaded: only the switch keeps them quiet
  const rows = [
    { click: true, sounds: 1, want: "click system=true" },
    { click: true, sounds: 0, want: "click system=false" },
    { click: false, sounds: 1, want: null },
    { click: false, sounds: 0, want: null },
  ];
  const delays: number[] = [];
  const results: { row: (typeof rows)[number]; vibrates: number; clicks: string[] }[] = [];
  for (const row of rows) {
    await sh(`settings put system sound_effects_enabled ${row.sounds}`);
    await page.evaluate((click) => {
      window.n62.session.setHaptics({ on: true, click }); // the vibration on: its line marks each press
      window.n62.entry.clear();
    }, row.click);
    await wait(1000);
    const since = Number(await sh("date +%s.%N"));
    for (const [x, y] of keys) {
      await sh(`input tap ${x} ${y}`);
      await wait(400);
    }
    await wait(1000);
    const log = await hapticsLog(since);
    const vibrates = log.filter((l) => l.text.startsWith("vibrate "));
    const clicks = log.filter((l) => l.text.startsWith("click "));
    const own: number[] = [];
    for (let i = 0; i < vibrates.length; i++) {
      const click = clicks.find((c) => c.at >= vibrates[i]!.at && c.at < (vibrates[i + 1]?.at ?? Infinity));
      if (click) own.push(Math.round((click.at - vibrates[i]!.at) * 1000));
    }
    delays.push(...own);
    results.push({ row, vibrates: vibrates.length, clicks: clicks.map((c) => c.text) });
    const counts = (text: string): number => clicks.filter((c) => c.text === text).length;
    console.log(
      `Key click ${row.click ? "on" : "off"}, touch sounds ${row.sounds ? "on" : "off"}: ${vibrates.length} vibrate, ` +
        `${counts("click system=true")} system=true, ${counts("click system=false")} system=false` +
        (own.length > 0 ? `; delays ${own.join(",")} ms` : ""),
    );
  }
  if (delays.length > 0) console.log(`click after its pulse: median ${median(delays)} ms, max ${Math.max(...delays)} ms (${delays.length} presses)`);

  for (const r of results) {
    expect(r.vibrates, "every tap reached a key").toBe(PRESSES.length);
    expect(r.clicks).toEqual(r.row.want === null ? [] : new Array<string>(PRESSES.length).fill(r.row.want));
  }
  expect(delays.length).toBe(2 * PRESSES.length);
  expect(Math.max(...delays)).toBeLessThanOrEqual(MAX_DELAY_MS);
});
