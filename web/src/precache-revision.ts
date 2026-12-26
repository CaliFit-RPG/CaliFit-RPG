/**
 * Material for the service-worker cache id.
 * Filenames alone miss a text-only edit of index.html or the manifest.
 * Each precache URL contributes its content hash. The caller hashes this string.
 */
export type RevisionEntry = {
  readonly url: string;
  readonly sha256?: string;
};

export function revisionMaterial(entries: readonly RevisionEntry[]): string {
  return entries
    .map((entry) => `${entry.url}\n${entry.sha256 ?? ""}`)
    .sort()
    .join("\n");
}
