// SPDX-License-Identifier: GPL-3.0-or-later
// The kill switch (A49). If a deployed service worker misbehaves, serve THIS file at the same URL as sw.js (the Pages workflow's
// input `kill` copies it over dist/sw.js before the upload; app/pwa/README.md). Browsers check the worker's URL for a changed
// script; this one deletes every cache of ours and unregisters, so the page's next load comes from the network, with no worker.
// It does not reload open pages (the app registers sw.js on every load, so a reload would repeat this in a loop) and it has no
// fetch handler, so a page it controls is served by the network.
// It works in `install`, not only in `activate` (A296): Chrome activates a worker over an old one only when the old one has
// stopped, and the open page's own requests (lazy chunks, the Find index) start the old one again at once, so `activate` may
// wait for half a minute or more. Unregistering takes the registration out; the old worker serves the open page, from no
// cache, until it closes. (`install` must not wait for unregister(): it settles only after the install, a deadlock.)
async function clearCaches() {
  // A request the old worker was serving while the first sweep ran can make an empty cache of the same name again (seen: 3 ms
  // after the delete), so sweep until a pass finds none.
  for (let pass = 0; pass < 6; pass++) {
    const keys = (await caches.keys()).filter((k) => k.startsWith("n62-"));
    if (keys.length === 0) return;
    await Promise.all(keys.map((k) => caches.delete(k)));
    await new Promise((done) => setTimeout(done, 250));
  }
}

self.addEventListener("install", (event) => {
  void self.skipWaiting();
  event.waitUntil(
    clearCaches().then(() => {
      void self.registration.unregister();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(clearCaches().then(() => self.registration.unregister()));
});
