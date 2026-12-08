// SPDX-License-Identifier: GPL-3.0-or-later
// R514: the use counters' chunk (state/uses.svelte.ts), one door through lazyOnce (R263): a failed load (a tab open across
// a redeploy: the hashed file is gone) is forgotten, so the next Session.uses() tries again.
import { lazyOnce } from "../lazyOnce.ts";

export const loadUses = lazyOnce(() => import("./uses.svelte.ts"));
