# npm audit (Dev-Only)

`npm audit --omit=dev` (Verify-Gate): **0** Produktions-Befunde (nur `preact` / MIT als Runtime).

`npm ci` meldet zusätzlich **7** Schwachstellen in **DevDependencies** (Stand: W0). Kein Einfluss auf das gebaute `web/dist`-Bundle; betrifft ausschließlich Toolchain (Vite, ESLint, Wrangler-Transitive).

| Schwere | Einordnung |
|---------|------------|
| moderate / high / critical (dev-only) | Build-Host-Risiko, nicht PWA-Laufzeit; durch `npm audit --omit=dev` aus Verify ausgeschlossen |

**Maßnahme:** Sicherheitsupdates der DevTools in Folge-PRs ohne Breaking Changes (Wrangler ↔ Relay-Pin beachten). Kein `npm audit fix --force` in W0.