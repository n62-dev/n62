// SPDX-License-Identifier: GPL-3.0-or-later
// R131f2: vitest setup. Settings › Help starts the desktop keys import and nothing waits for it; a test file that built the sections would end with it still
// loading ("Cannot load src/entry/boxes.ts … after the environment was torn down"). Wait for it here, when it was started.
import { afterAll } from "vitest";
import { desktopKeysSettled } from "./views/desktopKeysLoad.ts";

afterAll(desktopKeysSettled);
