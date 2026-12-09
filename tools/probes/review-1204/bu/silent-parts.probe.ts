// SPDX-License-Identifier: GPL-3.0-or-later
// vitest form of silent-parts.mts (backup.ts imports spec/keyboard.yaml, which needs the app's Vite YAML plugin).
it("silent restore over a part that made no row", async () => {
const R = new URL("../../../../app/src", import.meta.url).pathname;
const { SyncFolder } = await import(`${R}/sync/backupSync.ts`);
const { memKv } = await import(`${R}/sync/fakeFolder.ts`);
const { DATA_VERSION } = await import(`${R}/state/storage.ts`);
const { SYNC_KEY } = await import(`${R}/sync/record.ts`);

type Rec = { "@n62": number; value: unknown };
const rec = (value: unknown): Rec => ({ "@n62": DATA_VERSION, value });
const files = new Map<string, { text: string; modified: number }>();
const folder = (model: string) => ({
  name: async () => ({ name: "Sync" }),
  list: async () => [...files].map(([name, v]) => ({ name, size: new TextEncoder().encode(v.text).length, modified: v.modified })),
  read: async (name: string) => (files.has(name) ? { text: files.get(name)!.text } : "missing"),
  write: async (name: string, text: string) => (files.set(name, { text, modified: Date.now() }), "written"),
  model: async () => model,
});
const host = (model: string, store: Map<string, Rec>, kv: ReturnType<typeof memKv>, at: string) => ({
  folder: folder(model),
  kv,
  raw: async (k: string) => store.get(k),
  counts: () => undefined,
  library: async () => undefined,
  now: () => new Date(at),
  random: () => 0.0425,
});
const T0 = Date.UTC(2026, 10, 1, 8);
const row = (ms: number, id: number) => ({ id, uid: `${ms.toString(36)}-${id}`, view: "home", latex: `${id}+1`, status: "done", text: `${id + 1}`, approximate: false });
const rows = [row(T0, 1), row(T0 + 60_000, 2)];

// t1: B's store is A's state as B restored it earlier (same rows, F1 old), plus one row of B's own
const bStore = new Map<string, Rec>([
  ["settings", rec({ digits: 12 })],
  ["history", rec({ home: [...rows, row(Date.UTC(2026, 10, 9, 12, 30), 1)], cas: [] })],
  ["app.function", rec({ F1: "OLD" })],
]);
// t2: A edited F1 in the Function app (no history row) and left at 12:00
const aStore = new Map<string, Rec>([
  ["settings", rec({ digits: 12 })],
  ["history", rec({ home: rows, cas: [] })],
  ["app.function", rec({ F1: "NEW (A's edit after B's restore)" })],
]);
const aKv = memKv();
await aKv.set(SYNC_KEY, { mode: "silent" });
const a = host("Pixel 7", aStore, aKv, "2026-11-09T12:00:00Z");
await new SyncFolder(a).leave();
// t3: B leaves at 13:00
await new SyncFolder(host("Tab S9", bStore, memKv(), "2026-11-09T13:00:00Z")).leave();
// t4: A starts
const said: string[] = [];
const result = await new SyncFolder(a).onStart({
  offer: (f: { device: string }) => void said.push(`offer ${f.device}`),
  apply: async (f: { device: string }, checked: { parts: Record<string, unknown> }) => {
    said.push(`apply ${f.device}`);
    for (const [k, v] of Object.entries(checked.parts)) aStore.set(k, rec(v));
  },
  refused: (_f: unknown, why: string) => void said.push(`refused ${why}`),
  skipped: (_f: unknown, why: string) => void said.push(`skipped ${why}`),
});
console.log("onStart:", result, said);
console.log("A's app.function after start:", JSON.stringify(aStore.get("app.function")?.value));
}, 60000);
