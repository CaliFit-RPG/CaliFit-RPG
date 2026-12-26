# CaliFit RPG: Anleitung für Eltern (3 bis 5 Minuten)

Mit dieser Anleitung richtet ihr in wenigen Minuten eure eigene, kostenlose und private Version von **CaliFit RPG** ein.

**Das Wichtigste vorab:**
- **Nichts muss auf dem Computer installiert werden.** Kein Programmieren, keine komplizierten Google-Einstellungen. Alles läuft komplett online im Browser.
- **Kostenlos:** Sowohl GitHub als auch Cloudflare bieten kostenlose Konten ohne Kreditkarte, die für eine Familie dauerhaft mehr als ausreichen.
- **Privat:** Eure Trainings und Charaktere liegen ausschließlich in eurem eigenen Cloudflare-Konto. Niemand sonst hat Zugriff. Kein Tracking, keine Werbung.

---

## Schritt 1: Zwei kostenlose Konten anlegen

Falls ihr sie noch nicht habt, erstellt zuerst:

1. Ein kostenloses **GitHub-Konto** unter [github.com](https://github.com/signup). *(Dort speichert Cloudflare automatisch eure eigene Kopie des Spiels, damit ihr später einfach Updates abholen könnt.)*
2. Ein kostenloses **Cloudflare-Konto** unter [dash.cloudflare.com](https://dash.cloudflare.com/sign-up). *(Dort läuft eure App und euer privater Familienspeicher.)*

---

## Schritt 2: Eure eigene Familien-App starten

1. Klickt auf den Button **Deploy to Cloudflare** (oder auf der [CaliFit-RPG-Startseite](https://github.com/CaliFit-RPG/CaliFit-RPG)):

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/CaliFit-RPG/CaliFit-RPG)
2. Meldet euch kurz bei **GitHub** und **Cloudflare** an, wenn ihr danach gefragt werdet.
3. Bestätigt den Start mit einem Klick.
4. Wartet kurz (ca. 2 bis 3 Minuten). Cloudflare erledigt im Hintergrund alles automatisch: es legt eure eigene Kopie, euren privaten Familienspeicher und eure fertige Familien-App an.

---

## Schritt 3: Eure eigene Internetadresse (`.workers.dev`) finden

Sobald Cloudflare fertig ist, seht ihr eine eigene Internetadresse, die auf **`.workers.dev`** endet, zum Beispiel:

```text
https://califit-rpg.dein-name.workers.dev
```

- **Warum gibt es diese Adresse?** Jede Webseite braucht eine eigene Adresse, damit man sie im Browser öffnen kann. Cloudflare schenkt euch diese kostenlose Adresse automatisch, damit ihr keine eigene Domain kaufen müsst.
- **Wo finde ich sie später wieder?** Bei Cloudflare unter **Workers & Pages** auf euer Projekt (**califit-rpg**) klicken: oben rechts steht eure fertige Web-Adresse.
- **Wofür braucht ihr sie?** Zum Öffnen auf dem Handy oder PC, zum Ablegen auf dem Startbildschirm und (falls nötig) zum einmaligen Freigeben in **Google Family Link**.

---

## Schritt 4: Familie anlegen

1. Öffnet eure neue `.workers.dev`-Adresse im Browser.
2. Tragt ein:
   - **Dein Name (Admin)** (zum Beispiel `Alex`)
   - **Weitere Namen (Komma, optional)** (zum Beispiel `Sam, Mia, Leo`; bis zu 12 aktive Mitglieder möglich)
   - **Familien-Passwort** (mindestens 6 Zeichen)
   - *(Optional)* Falls ihr schon eine Sicherungsdatei (`califit-gruppe.jsonl`) besitzt, könnt ihr stattdessen **Spielstand (.jsonl) importieren** antippen.
3. Tippt auf **Familiengruppe starten**. Fertig!

*(Tipp: Öffnet oben links das Menü, geht zu **Gruppe** und vergebt eine 4-stellige **Geräte-PIN**, damit Kinder nicht versehentlich Einstellungen ändern oder Daten zurücksetzen.)*

---

## Schritt 5: Auf einem Gerät, am PC oder auf mehreren Handys spielen

### Möglichkeit A: Gemeinsam auf einem Gerät
Ihr braucht kein eigenes Handy für jede Person. Ihr könnt alle zusammen am **Familien-PC im Browser**, auf einem **Familien-Tablet** oder auf einem **Eltern-Handy** spielen. Über **Menü > Profil wechseln** wechselt ihr mit einem Tipp zwischen den Charakteren.

### Möglichkeit B: Eigene Handys einladen (auch mit Google Family Link)
1. Öffnet auf dem ersten Gerät oben links das Menü und tippt auf **Familien-Sync**.
2. Tippt auf **Einladungslink teilen** und schickt den Link per WhatsApp oder Signal an die anderen Familienmitglieder.
3. Auf den anderen Handys einfach auf den Link tippen, **Einladung annehmen & starten** wählen und das eigene Profil aussuchen.
4. **Hinweis zu Google Family Link:** Weil CaliFit RPG ohne Google-Anmeldung arbeitet, gibt es keine störenden Google-Sperren. Falls auf einem Kinderhandy in Family Link grundsätzlich nur freigegebene Webseiten erlaubt sind, tragt einmalig eure **`.workers.dev`-Adresse** aus Schritt 3 als erlaubte Webseite in Family Link ein. Danach öffnet der Einladungslink ganz normal.

---

## Schritt 6: Wie eine normale App auf dem Startbildschirm ablegen

- **Android (Chrome):** Öffnet eure `.workers.dev`-Adresse, tippt oben rechts auf die drei Punkte und wählt **App installieren** (oder **Zum Startbildschirm hinzufügen**).
- **iPhone / iPad (Safari):** Öffnet eure Adresse in Safari, tippt auf das **Teilen**-Symbol und wählt **Zum Home-Bildschirm**.

---

## Backups, Updates und kleine Tipps

### Automatische Sicherungen
- CaliFit RPG sichert euren Spielstand automatisch **stündlich (bis zu 24 Stände rückwirkend)** in eurem eigenen Cloudflare-Konto. Unter **Menü > Familien-Sync > Sicherungen & Zurücksetzen** könnt ihr einen früheren Stand mit einem Klick wiederherstellen.
- Über **Spielstand sichern (.jsonl)** könnt ihr jederzeit eine Datei auf euer Handy oder euren PC herunterladen.

### Updates abholen (z. B. neue Events & Verbesserungen)

Ohne etwas einzustellen oder zu installieren bekommt ihr neue Events und Verbesserungen direkt in eure eigene Familien-App:

1. **Automatische Updates aktivieren (einmalig):** Öffnet eure eigene GitHub-Kopie (nicht das Original) und klickt oben auf den Tab **Actions**. Falls GitHub fragt, bestätigt einmal **I understand my workflows, go ahead and enable them**. Danach sucht der Workflow **Sync Upstream** täglich automatisch nach neuen Updates.
2. **Sofort-Update auf Knopfdruck:** Wenn ein neues Event erschienen ist und ihr nicht bis zum nächsten Morgen warten wollt, klickt in eurer GitHub-Kopie auf **Actions → Sync Upstream → Run workflow**.
3. **Alles läuft automatisch:** Cloudflare erkennt die Änderung, baut eure App neu und legt eventuell neue Datenbank-Tabellen automatisch an. Nach ca. 2 Minuten ist das Update auf eurer `.workers.dev`-Adresse live. **Eure `wrangler.jsonc` und euer gesamter Spielstand bleiben dabei 100 % erhalten.**
4. **Falls ihr einen klassischen GitHub-Fork nutzt:** Alternativ könnt ihr auf der Startseite eures Forks einfach auf **Sync fork → Update branch** klicken.

*(Tipp: Auf dem Handy reicht danach meist ein normales Neuladen der App. Falls eine Meldung „Neue Version – neu laden“ erscheint, einfach darauf tippen.)*

### Feedback & Kontakt

Fragen, Wünsche für neue Events oder einen Fehler entdeckt? Schreibt einfach an **[CaliFit-RPG@proton.me](mailto:CaliFit-RPG@proton.me)**.

### Häufige Fragen

| Frage | Lösung |
| --- | --- |
| Ein Einladungslink wurde aus Versehen weitergeleitet | Unter **Menü > Familien-Sync** auf **Neuen Einladungslink erzeugen** → **Alten Link sperren ✓** tippen: der alte Link wird sofort ungültig. |
| Wir möchten unser Familien-Passwort ändern | Unter **Menü > Familien-Sync > Familien-Passwort ändern**. Andere Geräte melden sich danach einmal mit dem neuen Passwort neu an. |
| Wie prüfe ich, ob alles richtig läuft? | Öffnet `https://EURE-ADRESSE.workers.dev/v1/health`: dort steht `"cloudSync": true` und `"cloudSetupDone": true`. |

---

<details>
<summary><strong>Für Entwickler: Lokaler Start & eigene Befehle (optional, für Familien nicht nötig!)</strong></summary>

```bash
# Abhängigkeiten installieren (Node.js 22+)
npm --prefix web ci
npm --prefix relay-worker ci

# Tests & Build
npm --prefix web run typecheck
npm --prefix web run lint
npm --prefix web run test
npm --prefix web run build
npm --prefix relay-worker run typecheck
npm --prefix relay-worker test

# Optionaler manueller Deploy per Wrangler-CLI
npm run build
npm --prefix web exec -- wrangler d1 create califit-rpg-db --location weur
# UUID in wrangler.jsonc (oder relay-worker/wrangler.example.toml kopieren) eintragen
npm run deploy
```

Die frühere Google-Drive-Anbindung bleibt im Code optional enthalten und schaltet sich nur ein, wenn `GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET` im Worker gesetzt sind und `CLOUD_SYNC` nicht auf `"on"` steht.

</details>
