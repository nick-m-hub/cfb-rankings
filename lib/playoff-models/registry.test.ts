import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PLAYOFF_MODELS } from "./registry";

test("every playoff model has a page, and slugs are unique URL segments", () => {
  const slugs = PLAYOFF_MODELS.map((m) => m.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const m of PLAYOFF_MODELS) {
    assert.match(m.slug, /^[a-z0-9-]+$/);
    assert.ok(existsSync(join(process.cwd(), "app/playoff-models", m.slug, "page.tsx")), `missing app/playoff-models/${m.slug}/page.tsx`);
  }
});
