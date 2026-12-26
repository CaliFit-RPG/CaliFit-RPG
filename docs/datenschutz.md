# Datenschutz (CaliFit RPG)

CaliFit RPG ist als **datensparsame Self-Hosting-Anwendung** für Familien entwickelt:

- **Keine fremde Datenbank:** Jede Familie betreibt ihre eigene, private Instanz im eigenen kostenlosen Cloudflare-Konto (inkl. eigener SQLite-Datenbank D1). Kein Drittanbieter erhält Zugriff auf eure Trainingsdaten oder Profile.
- **Keine Werbung, kein Tracking:** Es gibt keine Werbenetzwerke, keine Analyse-Skripte, keine Cookies zu Werbezwecken und keine Datenweitergabe.
- **Technisch notwendiges Cookie:** Für die Anmeldung im Familien-Sync setzt ausschließlich euer eigener Worker ein `HttpOnly; SameSite=Strict; Secure`-Sitzungs-Cookie (`califit_cs`).
- **Keine Geräte-Sensoren:** CaliFit RPG nutzt weder Kamera noch Mikrofon, GPS oder Bewegungssensoren.
- **Volle Datenkontrolle:** Euer kompletter Spielstand lässt sich jederzeit im Menü unter **Familien-Sync > Spielstand sichern (.jsonl)** exportieren oder unter **Sicherungen & Zurücksetzen** vollständig löschen.
- **Optionaler Google-Drive-Modus:** Falls eine Instanz ausdrücklich im älteren Google-Drive-Modus betrieben wird, greift sie über den eingeschränkten Scope `drive.file` ausschließlich auf die selbst erstellte oder ausgewählte Datei `califit-gruppe.jsonl` zu.
