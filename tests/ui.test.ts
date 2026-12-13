import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function listTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listTsxFiles(full));
    } else if (entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

test("UI screens and components fetch metadata from backend without hardcoded template constants or NEXT_PUBLIC vars", () => {
  const files = [
    ...listTsxFiles(join(process.cwd(), "src", "components")),
    ...listTsxFiles(join(process.cwd(), "src", "app")),
  ];

  assert.ok(files.length >= 6);
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    assert.ok(
      !content.includes("config/template"),
      `${file} must fetch template metadata from /api/meta`,
    );
    assert.ok(
      !content.includes("NEXT_PUBLIC_"),
      `${file} must never reference NEXT_PUBLIC_ variables`,
    );
  }
});
