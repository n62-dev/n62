#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-pwa.sh (A306): which diffs plan the pwa check (npm run test:pwa) and the port it serves on; sourced by pipeline.sh.
# A306: the service worker's files: the registration (pwa.ts), the worker and its kill switch (pwa/), the plugins that write and guard the
# built page (the worker's list and hashes, the policy: vite-plugin-pwa-lite.ts, vite-plugin-csp.ts), the build config and the tests that
# run the production build (test-pwa/, playwright.pwa.config.ts). A change of these plans pwa (npm run test:pwa), besides e2e (all under app/).
PWA_RE='^app/(src/pwa\.ts$|pwa/|vite-plugin-pwa-lite\.ts$|vite-plugin-csp\.ts$|vite\.config\.ts$|test-pwa/|playwright\.pwa\.config\.ts$)'
pwa_selected() { grep -qE "$PWA_RE"; }
# pwa_port <PW_PORT>: the pwa check's preview-server port, beside the job's dev-server port (5200 + n % 100 -> 5300 + n % 100)
pwa_port() { echo $(($1 + 100)); }
