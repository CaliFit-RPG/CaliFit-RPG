# CaliFit RPG

CaliFit RPG ist ein Familien-Fitness-Rollenspiel direkt für den Browser (Handy, Tablet oder PC). Es lässt sich wie eine ganz normale App auf dem Startbildschirm ablegen. Jede Familie startet ihre eigene, kostenlose und private Version: **ohne Werbung, ohne Tracking und ohne dass Fremde eure Daten sehen**.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/CaliFit-RPG/CaliFit-RPG)

Was euch erwartet:
- **5 Abenteuer-Gebiete (100 Etappen)** vom Räuberwald bis zum Glutkamm
- **5 Sportarten:** Liegestütze, Kniebeugen, Sit-ups, Plank und Laufen (Joggen oder Spazieren). Für jede Sportart gilt eine kleine, faire Mindestleistung, damit ein Eintrag zählt.
- **40 Fähigkeiten, Begleiter, Glücksbringer, besondere Schätze, ein Familien-Marktplatz** und ein wöchentlicher **Familienboss**, den ihr gemeinsam besiegt
- **Saisonale Aktionen** (unter anderem Winterwacht und Silvester/Neujahr)
- **Datenschutz:** Keine Kamera, keine Bewegungssensoren, kein GPS, keine fremde Datenbank

---

## So startet ihr in 3 bis 5 Minuten (komplett online)

**Wichtig vorab:** Ihr müsst **nichts auf dem Computer installieren** und nichts programmieren. Alles passiert direkt im Browser.

1. **Zwei kostenlose Konten anlegen:**
   - Ein kostenloses **GitHub-Konto** (dort liegt eure eigene Kopie des Spiels, damit ihr später einfache Updates bekommt).
   - Ein kostenloses **Cloudflare-Konto** (dort läuft eure private Familien-Version, dauerhaft kostenlos und ohne Kreditkarte).
2. **Eigene Familien-App automatisch starten:**
   - Klickt oben auf den Button **Deploy to Cloudflare**.
   - Meldet euch kurz bei GitHub und Cloudflare an und bestätigt den Start.
   - Cloudflare richtet eure private Version samt eigenem Familienspeicher automatisch ein.
3. **Eure eigene Internetadresse merken:**
   - Nach wenigen Minuten zeigt Cloudflare euch eure persönliche Adresse. Sie endet auf **`.workers.dev`** (zum Beispiel `https://califit-rpg.dein-name.workers.dev`).
   - Das ist einfach die kostenlose Internetadresse eurer eigenen Familien-App, damit ihr keine eigene Domain kaufen müsst.
4. **Familie anlegen und loslegen:**
   - Öffnet eure neue Adresse im Browser.
   - Tragt euren Namen (Admin), optional die Namen der anderen Familienmitglieder und ein **Familien-Passwort** ein.
   - Tippt auf **Familiengruppe starten**. Fertig!

Eine ausführliche Schritt-für-Schritt-Anleitung (inkl. Handy-Installation, Backups und Updates) findet ihr in **[`docs/ADMIN-TUTORIAL.md`](docs/ADMIN-TUTORIAL.md)**.

---

## Ein Gerät, Familien-PC oder eigene Handys?

- **Ein einziges Gerät reicht völlig:** Ihr braucht keine vier Handys. Spielt einfach zusammen am **Familien-PC im Browser**, auf einem **Familien-Tablet** oder auf einem **Eltern-Handy**. Alle wechseln mit einem Tipp über **Menü > Profil wechseln**.
- **Tipp für gemeinsame Geräte:** Legt unter **Menü > Gruppe** eine 4-stellige **Geräte-PIN** fest, damit Kinder nicht versehentlich Einstellungen ändern oder Daten zurücksetzen.
- **Eigene Handys (auch mit Google Family Link):** Öffnet im Menü **Familien-Sync** und schickt den **Einladungslink** per WhatsApp oder Signal an die anderen Geräte. Weil CaliFit RPG ohne Google-Anmeldung arbeitet, klappt das auch auf Kinderhandys mit **Google Family Link**. Falls dort eine Webseiten-Sperre aktiv ist, gebt einmalig eure eigene `.workers.dev`-Adresse (die ihr in Schritt 3 von Cloudflare bekommen habt) in Family Link frei.

---

## Updates (z. B. neue Events), Sicherungen & Datenschutz

- **Updates ganz einfach abholen:** Aktiviert in eurer eigenen GitHub-Kopie einmalig den Tab **Actions** → Workflow **Sync Upstream**. Danach werden neue Events, Verbesserungen und Fehlerbehebungen **täglich automatisch** (oder sofort per Klick auf **Run workflow**) in eure App übernommen. Cloudflare baut und aktualisiert alles automatisch, euer Spielstand bleibt dabei 100 % erhalten.
- **Automatische Sicherungen:** Euer Spielstand wird automatisch **stündlich (bis zu 24 Stände rückwirkend)** in eurem eigenen Cloudflare-Konto gesichert und lässt sich bei Bedarf mit einem Klick wiederherstellen.
- **Eigene Sicherungsdatei:** Zusätzlich könnt ihr jederzeit unter **Menü > Familien-Sync > Spielstand sichern (.jsonl)** eine Datei herunterladen und selbst aufbewahren.

---

## Feedback & Kontakt

Fragen, Wünsche oder Fehler gefunden? Schreibt einfach an **[CaliFit-RPG@proton.me](mailto:CaliFit-RPG@proton.me)**.
