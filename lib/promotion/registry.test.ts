import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PROMOTION_MODELS } from "./registry";

test("every promotion model has a page and a season page", () => {
  for (const m of PROMOTION_MODELS)
    for (const page of ["page.tsx", "[season]/page.tsx"]) assert.ok(existsSync(join(process.cwd(), "app/promotion", m.slug, page)), `missing app/promotion/${m.slug}/${page}`);
});
