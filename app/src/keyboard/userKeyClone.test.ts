// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment node-client
// R1098 (F673): an action read from the user-key store goes to the engine's worker as it is (a constant's chip carries its
// basis leaves, G81), and postMessage copies with structuredClone, which refuses a Svelte proxy.
import { describe, expect, it } from "vitest";
import { fakeKv } from "../state/fakeKv.ts";
import { keyboard, type Key } from "./keyboard.ts";
import { USER_LAYERS, UserKeys, type UserBinding } from "./userKeys.svelte.ts";

const G: UserBinding = {
  label: "gravitational constant",
  action: { insert: "\\const{G}{G}", chip: { key: "const:G", value: "6.67430E-11", exact: false, unc: "1.5E-15", basis: "pasl_newtonian_constant", basisLeaves: { newtonian_constant: { value: "6.67430E-11", unc: "1.5E-15" } } } },
};

const u3 = (): Key => keyboard.byId.get("u3") as Key;

function cloneAll(u: UserKeys): void {
  const r = u.resolve(u3());
  for (const layer of USER_LAYERS) expect(() => structuredClone(r.actions[layer]), layer).not.toThrow();
  expect(() => structuredClone(u.slots("u3"))).not.toThrow();
}

describe("actions from the user-key store are plain data (R1098)", () => {
  it("after a set, on each layer, and after a restore", async () => {
    const kv = fakeKv();
    const u = new UserKeys(kv);
    u.setAlphaLayer(true);
    for (const layer of USER_LAYERS) u.set("u3", layer, G);
    cloneAll(u);
    const again = new UserKeys(kv);
    await again.restore();
    cloneAll(again);
    expect(again.resolve(u3()).actions.primary).toMatchObject({ chip: { key: "const:G", chip: { basisLeaves: { newtonian_constant: { unc: "1.5E-15" } } } } });
  });
});
