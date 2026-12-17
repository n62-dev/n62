// SPDX-License-Identifier: GPL-3.0-or-later
// R849: the free key whose slots Settings › Your keys' window shows under its grid (views/yourKeys.ts). A state, so the rows refill
// when another key is picked; the window picks the first key again each time it opens.
import { USER_KEY_IDS } from "../keyboard/userKeys.svelte.ts";

export class KeyPick {
  /** The picked key's id: u1 … u6. */
  id = $state(USER_KEY_IDS[0] as string);
  /** R1042: what the window shows: the free keys or the unit pad's cells. */
  view = $state<"keys" | "pad">("keys");
}
