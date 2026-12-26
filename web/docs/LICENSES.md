# Lizenzen CaliFit RPG Web

Stand: 26.12.2026, App-Version 1.7.0.

## Laufzeit-Abhängigkeiten (`dependencies`)

| Paket | Version (lockfile) | Lizenz | Hinweis |
| --- | --- | --- | --- |
| `preact` | ^10.26.5 | MIT | UI |

## Entwicklung / Build / Test (`devDependencies`)

Die Web-Toolchain (Vite, TypeScript, ESLint, Vitest, Playwright, Wrangler, Fake-IndexedDB, …) steht unter den in `web/package-lock.json` eingetragenen Lizenzen, überwiegend MIT, dazu Apache-2.0, ISC und BSD-Varianten. Vollständige Auflistung: `npm --prefix web ci` und `npx license-checker --start web --direct 0 --development --csv`.

## Bilderbuch-Assets

WebP unter `web/public/art/bilderbuch/`. Integritätsliste: `web/public/art/bilderbuch/SHA256SUMS` (Dateinamen und SHA-256). Herkunft, KI-generierte Grafiken und Nutzungsregeln: `web/public/art/bilderbuch/ASSETS-LICENSE.md`.

## Übungs-Icons

Die Strichfiguren in `web/src/ui/exercise-icon.tsx` (Liegestütz, Kniebeuge, Sit-up, Plank, Laufen), die kleinen Eigenschaftszeichen (Stärke als Hantel, Geschick als Schuh, Verteidigung als Helm, Ausdauer als Herz) und die drei Kampfzeichen (Schild, Pfeil, Funke) im Charakterbogen sind eigene Zeichnungen für CaliFit RPG. Die Flamme am Serien-Badge in `web/src/ui/series-badge.tsx` ist ebenfalls eine eigene Zeichnung. Die Kreisfarben sind für WCAG AA (4,5:1) abgedunkelt: `#BA592C`, `#20844E`, `#356EE3`, `#8F52E3` sowie `--grass-deep` (`#146B38`).

## Stil-Assets

WebP und Fredoka unter `web/public/art/stil/`. Integritätsliste: `web/public/art/stil/SHA256SUMS`. Herkunft und die SIL-Open-Font-License: `web/public/art/stil/ASSETS-LICENSE.md`. Die Leiste nutzt Kettlebell, Schild, Rucksack, Schriftrolle, Pokal und Fähigkeiten-Medaille daraus.

## Quellcode-Lizenz

Der Quellcode von CaliFit RPG steht unter der MIT-Lizenz (siehe `LICENSE` im Projekt-Stammverzeichnis).
