// SPDX-License-Identifier: GPL-3.0-or-later
// vr probe (night review 2026-12-08): R964's silent-restore test (sync/backupSync.ts) for a row deleted here, not a cleared view.
// Device A: rows r1 r2 r3; B restored A's backup (r1 r2 r3), made r4 and left. A deleted r3 (☰ › Delete the last row) and left.
// On A's start (backupSync.ts:198): rowsKept = sawRows(A, B) && !removedHere(A, B, A.made) (R994; `cleared` before it). True means the history asks nothing,
// so with no made part differing, Restore silently applies B's file (state/restore.ts replaces the history) and r3 is back.
// backupSync.ts imports the keyboard spec (a .yaml tsx cannot load), so uidTime, sawRows and removedHere are copied here verbatim
// from app/src/sync/backupSync.ts after R994 (the review's copy of c68f690f4:227-264 held `cleared`, which R994 replaced).
// Run: env -C <worktree>/app npx tsx <this file>
function uidTime(uid: unknown): number {
  const m = typeof uid === "string" ? /^([0-9a-z]+)-/.exec(uid) : null;
  const t = m?.[1] === undefined ? NaN : parseInt(m[1], 36);
  return Number.isFinite(t) ? t : -Infinity;
}
function sawRows(store: unknown, file: unknown): boolean {
  const rows = (h: unknown, view: string): readonly { uid?: unknown }[] => {
    const xs = typeof h === "object" && h !== null ? (h as Record<string, unknown>)[view] : undefined;
    return Array.isArray(xs) ? xs.filter((x): x is { uid?: unknown } => typeof x === "object" && x !== null) : [];
  };
  return ["home", "cas"].every((view) => {
    const mine = rows(store, view);
    if (mine.length === 0) return true;
    const theirs = rows(file, view);
    const uids = new Set(theirs.map((r) => r.uid).filter((u) => typeof u === "string"));
    const has = (r: { uid?: unknown }): boolean => typeof r.uid === "string" && uids.has(r.uid);
    const oldest = theirs.reduce((t, r) => Math.min(t, uidTime(r.uid)), Infinity);
    const newest = mine.reduce((a, r) => (uidTime(r.uid) >= uidTime(a.uid) ? r : a));
    return has(newest) && mine.every((r) => uidTime(r.uid) < oldest || has(r));
  });
}
function removedHere(store: unknown, file: unknown, before: string | undefined): boolean {
  if (before === undefined) return false;
  const t = Date.parse(before);
  const rows = (h: unknown, view: string): readonly { uid?: unknown }[] => {
    const xs = typeof h === "object" && h !== null ? (h as Record<string, unknown>)[view] : undefined;
    return Array.isArray(xs) ? xs.map((x: unknown) => (typeof x === "object" && x !== null ? (x as { uid?: unknown }) : {})) : [];
  };
  return ["home", "cas"].some((view) => {
    const mine = rows(store, view);
    const uids = new Set(mine.map((r) => r.uid).filter((u) => typeof u === "string"));
    const oldest = mine.reduce((o, r) => Math.min(o, uidTime(r.uid)), Infinity);
    const from = mine.length === 0 ? -Infinity : oldest;
    return rows(file, view).some((r) => !(typeof r.uid === "string" && uids.has(r.uid)) && uidTime(r.uid) <= t && uidTime(r.uid) >= from);
  });
}

const t0 = Date.parse("2026-12-08T10:00:00Z");
const uid = (min: number, n: number): string => `${(t0 + min * 60_000).toString(36)}-${n}`;
const row = (min: number, n: number) => ({ uid: uid(min, n), status: "done", latex: String(n) });
const r1 = row(0, 1), r2 = row(1, 2), r3 = row(2, 3), r4 = row(30, 4);
const bFile = { home: [r1, r2, r3, r4], cas: [] };
const aMade = new Date(t0 + 20 * 60_000).toISOString(); // A's own file, written when A left after the delete
const kept = (a: unknown): boolean => sawRows(a, bFile) && !removedHere(a, bFile, aMade);
console.log("A deleted its last row r3: rowsKept =", kept({ home: [r1, r2], cas: [] }), "(R994: false, an offer naming the history; c68f690f4: true)");
console.log("A deleted a middle row r2: rowsKept =", kept({ home: [r1, r3], cas: [] }), "(R994: false; c68f690f4: true)");
console.log("control, A cleared Home: rowsKept =", kept({ home: [], cas: [] }), "(false: an offer, R964)");
