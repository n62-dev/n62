// SPDX-License-Identifier: GPL-3.0-or-later
// A50: the smallest IndexedDB stand-in storage.ts needs (open, one store, get, put and delete in a transaction), for tests in
// node; no dependency. Requests finish on a later task, and a transaction completes once its last request has run its
// callback, so a put issued from a get's onsuccess belongs to the same transaction, as in a browser.

type Handler = (() => void) | null;

interface FakeRequest<T> {
  result: T;
  error: Error | null;
  onsuccess: Handler;
  onerror: Handler;
  onupgradeneeded?: Handler;
}

/** One database's records by store and key; tests read and seed `stores` directly. A get of a key in `failGets` ends in
 *  its onerror (R38af2); a key in `failGetsOnce` only for its next get, which takes it out (R93: one failed read, then a
 *  working store). While `failOpens` is above 0, each open ends in its onerror and counts it down (R93). A transaction
 *  that puts a key in `failCommits` fails at its commit, as a full disk does (R96f1): every request succeeds, then the
 *  transaction rolls back and aborts with a QuotaExceededError, and only its onabort runs (never onerror). */
export interface FakeIdb {
  readonly stores: Map<string, Map<string, unknown>>;
  readonly failGets: Set<string>;
  readonly failGetsOnce: Set<string>;
  readonly failCommits: Set<string>;
  failOpens: number;
  /** How many times `indexedDB.open` was called (A203: one connection is kept). */
  opens: number;
  /** The connections not closed yet. */
  readonly live: Set<unknown>;
  /** Another tab asks for a schema step: every live connection gets `onversionchange`, as in a browser (A203). */
  versionChange(): void;
  /** The browser drops every live connection (storage cleared, a crash of the backing store): each gets `onclose`. */
  dropConnections(): void;
  readonly factory: { open(name: string, version: number): FakeRequest<unknown> };
}

export function fakeIndexedDb(): FakeIdb {
  const stores = new Map<string, Map<string, unknown>>();
  const failGets = new Set<string>();
  const failGetsOnce = new Set<string>();
  const failCommits = new Set<string>();
  const fails = (key: string): boolean => failGets.has(key) || failGetsOnce.delete(key);
  const later = (f: () => void): void => void setTimeout(f, 0);

  const transaction = (name: string) => {
    let pending = 0;
    let commitFails = false;
    /** What each write replaced, to roll back an aborted commit. */
    const undo: Array<() => void> = [];
    const tx = { oncomplete: null as Handler, onerror: null as Handler, onabort: null as Handler, error: null as Error | null, objectStore };
    const commit = (): void => {
      if (!commitFails) return tx.oncomplete?.();
      for (const u of undo.reverse()) u();
      tx.error = Object.assign(new Error("fake commit failed"), { name: "QuotaExceededError" });
      tx.onabort?.();
    };
    const done = (): void => {
      pending--;
      if (pending === 0) later(commit);
    };
    function request<T>(run: () => T, fail = false): FakeRequest<T | undefined> {
      const r: FakeRequest<T | undefined> = { result: undefined, error: null, onsuccess: null, onerror: null };
      pending++;
      later(() => {
        if (fail) {
          r.error = new Error("fake get failed");
          r.onerror?.();
        } else {
          r.result = run();
          r.onsuccess?.();
        }
        done();
      });
      return r;
    }
    function objectStore(s: string) {
      const store = stores.get(s);
      if (!store) throw new Error(`no store ${s}`);
      const write = (key: string, change: () => void): void => {
        const had = store.has(key);
        const old = store.get(key);
        undo.push(() => void (had ? store.set(key, old) : store.delete(key)));
        change();
      };
      return {
        get: (key: string) => request(() => (store.has(key) ? structuredClone(store.get(key)) : undefined), fails(key)),
        put: (value: unknown, key: string) => {
          if (failCommits.has(key)) commitFails = true;
          return request(() => write(key, () => void store.set(key, structuredClone(value))));
        },
        delete: (key: string) => request(() => write(key, () => void store.delete(key))),
      };
    }
    if (!stores.has(name)) throw new Error(`no store ${name}`);
    return tx;
  };

  const live = new Set<unknown>();
  interface FakeDb {
    objectStoreNames: { contains(s: string): boolean };
    createObjectStore(s: string): void;
    transaction(name: string): ReturnType<typeof transaction>;
    close(): void;
    onversionchange: Handler;
    onclose: Handler;
  }
  /** Each open gives its own connection, as a browser does; a closed one refuses a transaction (InvalidStateError). */
  const connect = (): FakeDb => {
    const c: FakeDb = {
      objectStoreNames: { contains: (s: string) => stores.has(s) },
      createObjectStore: (s: string) => void stores.set(s, new Map()),
      transaction: (name: string) => {
        if (!live.has(c)) throw Object.assign(new Error("the connection is closing"), { name: "InvalidStateError" });
        return transaction(name);
      },
      close: () => void live.delete(c),
      onversionchange: null,
      onclose: null,
    };
    live.add(c);
    return c;
  };

  const fake: FakeIdb = {
    stores,
    failGets,
    failGetsOnce,
    failCommits,
    failOpens: 0,
    opens: 0,
    live,
    versionChange: () => void [...live].forEach((c) => (c as FakeDb).onversionchange?.()),
    dropConnections: () =>
      void [...live].forEach((c) => {
        live.delete(c);
        (c as FakeDb).onclose?.();
      }),
    factory: {
      open() {
        fake.opens++;
        const r: FakeRequest<unknown> = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
        if (fake.failOpens > 0) {
          fake.failOpens--;
          r.error = new Error("UnknownError (fake open failed)");
          later(() => r.onerror?.());
          return r;
        }
        later(() => {
          r.result = connect();
          if (stores.size === 0) r.onupgradeneeded?.();
          r.onsuccess?.();
        });
        return r;
      },
    },
  };
  return fake;
}
