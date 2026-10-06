import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { images } from "../lib/landing/images.gen.ts";

const landing = path.join(import.meta.dirname, "..", "public", "landing");

test("every pre-rendered image set matches its master and has all of its files (run `npm run images` otherwise)", () => {
  for (const [name, set] of Object.entries(images)) {
    const master = path.join(landing, set.file);
    assert.ok(existsSync(master), `${name}: master ${set.file} is missing`);
    const hash = createHash("sha256").update(readFileSync(master)).digest("hex").slice(0, 8);
    assert.equal(hash, set.hash, `${name}: ${set.file} changed since the variants were generated`);
    assert.equal(set.widths.at(-1), set.width, `${name}: the largest variant should be the master's width`);
    for (const width of set.widths) {
      for (const ext of ["avif", "webp"]) {
        assert.ok(existsSync(path.join(landing, "v", `${name}.${set.hash}-${width}.${ext}`)), `${name}: missing ${width}.${ext}`);
      }
    }
  }
});
