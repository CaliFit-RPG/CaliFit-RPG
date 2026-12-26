import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { revisionMaterial } from "../src/precache-revision";

describe("precache revision", () => {
  it("changes when index.html or the manifest content changes", () => {
    const base = [
      { url: "/index.html", sha256: "aaa" },
      { url: "/manifest.webmanifest", sha256: "bbb" },
      { url: "/sw.js", sha256: "ccc" },
    ];
    const original = revisionMaterial(base);
    const indexChanged = revisionMaterial(base.map((entry) => (entry.url === "/index.html" ? { ...entry, sha256: "zzz" } : entry)));
    const manifestChanged = revisionMaterial(
      base.map((entry) => (entry.url === "/manifest.webmanifest" ? { ...entry, sha256: "yyy" } : entry)),
    );
    const sameFiles = revisionMaterial([...base].reverse());
    expect(indexChanged).not.toBe(original);
    expect(manifestChanged).not.toBe(original);
    expect(sameFiles).toBe(original);
    expect(revisionMaterial(base.map(({ url }) => ({ url })))).toBe(revisionMaterial([...base].reverse().map(({ url }) => ({ url }))));
  });

  it("is what the vite precache plugin hashes", () => {
    const source = readFileSync(resolve(import.meta.dirname, "../vite.config.ts"), "utf8");
    expect(source).toContain("revisionMaterial");
    expect(source).toContain("readFileSync");
    expect(source).not.toContain("unique.join");
    expect(source).toContain('join(outDir, "art", "stil")');
    expect(source).toContain('name.endsWith(".webp")');
  });
});
