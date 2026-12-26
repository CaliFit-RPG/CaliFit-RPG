import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/** Findet optional eine Legacy-Kotlin-Datei (`Protocol.kt`, `FakeRelay.kt`, …) ohne hartkodierten Paketnamen im Web-Code. */
export function findKotlinSyncFile(repoRoot: string, fileName: string): string | null {
  const base = resolve(repoRoot, "sync/src/main/kotlin");
  if (!existsSync(base)) {
    return null;
  }
  const stack = [base];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.name === fileName) {
        return full;
      }
    }
  }
  return null;
}

export function findKotlinProtocolPath(repoRoot: string): string | null {
  return findKotlinSyncFile(repoRoot, "Protocol.kt");
}
