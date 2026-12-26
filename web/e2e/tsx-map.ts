/**
 * Zuordnung jeder geänderten TSX-Datei zu dem E2E, der ihren Bildschirm
 * auf 412×915 und 412×892 öffnet.
 * Der Rahmen liegt auf dem echten Start. Jeder Stil-Baustein erscheint
 * zusätzlich einmal auf /bausteine.html, und nur im Probe-Build.
 */
export const TSX_E2E = {
  "src/ui/App.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/band-icon.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/bar.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/earth-edge.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/gallery-main.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/gallery.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/lv-pill.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/modal.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/orange-button.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/parchment.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/pill.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/stat-pill.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/tile.tsx": "e2e/s1-stil.spec.ts",
  "src/ui/stil/wood-band.tsx": "e2e/s1-stil.spec.ts",
} as const;
