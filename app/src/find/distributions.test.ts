// SPDX-License-Identifier: GPL-3.0-or-later
// G934: the discrete distributions take their arguments in an order a result cannot show when it is swapped
// (binomial_cdf(10,1,0.5) = 0 is right for p = 1, k = 0.5), so each one's Find line states it (find/functions.yaml notes).
// Needs the generated index (`npm run index`); skipped without it unless FIND_INDEX=required.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { IndexItem } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const indexFile = join(here, "_gen/find-index.json");
const required = process.env.FIND_INDEX === "required";

const ORDER: Record<string, string> = {
  binomial: "binomial(n, p, k)",
  binomial_cdf: "binomial_cdf(n, p, k)",
  binomial_icdf: "binomial_icdf(n, p, t)",
  poisson: "poisson(λ, k)",
  poisson_cdf: "poisson_cdf(λ, k)",
  poisson_icdf: "poisson_icdf(λ, t)",
  geometric: "geometric(p, k)",
  geometric_cdf: "geometric_cdf(p, k)",
  geometric_icdf: "geometric_icdf(p, t)",
  negbinomial: "negbinomial(r, p, k)",
  negbinomial_cdf: "negbinomial_cdf(r, p, k)",
  negbinomial_icdf: "negbinomial_icdf(r, p, t)",
};

describe.skipIf(!existsSync(indexFile) && !required)("G934: the discrete distributions' Find text states the argument order", () => {
  const items = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]) : [];
  it.each(Object.entries(ORDER))("fn:%s", (name, call) => {
    expect(items.find((it) => it.id === `fn:${name}`)?.desc).toContain(call);
  });
});
