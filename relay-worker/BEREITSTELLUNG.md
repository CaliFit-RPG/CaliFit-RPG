# Bereitstellung des optionalen Legacy-Relays

> **Hinweis für Familien:** Diese Datei beschreibt nur den älteren manuellen Relay-Modus. Für den normalen Start nutzt bitte **[`docs/ADMIN-TUTORIAL.md`](../docs/ADMIN-TUTORIAL.md)** (1-Klick-Start mit reiner Cloudflare-D1-Lösung).

Dieses Blatt enthält keine echten Tokens, keine Konto-ID und keinen Datenbankinhalt. Platzhalter stehen in spitzen Klammern.

```bash
cd relay-worker
umask 077
export CLOUDFLARE_API_TOKEN="$(cat <sicherer-pfad>/cloudflare-api-token)"
export CLOUDFLARE_ACCOUNT_ID="$(cat <sicherer-pfad>/cloudflare-account-id)"
```

`account_id` kommt nicht in `wrangler.toml`. `database_id` wird nach dem Anlegen eingetragen.

## 1. Datenbank in der EU anlegen

```bash
npx wrangler d1 create califit-rpg-db --jurisdiction=eu
```

Die ausgegebene `database_id` in `wrangler.toml` anstelle von `00000000-0000-0000-0000-000000000000` eintragen. Keine Zeile `account_id` hinzufügen.

## 2. Time Travel prüfen

```bash
npx wrangler d1 info califit-rpg-db
```

In der Ausgabe sollte `version: production` stehen (7 Tage Time Travel).

## 3. Tabellen anlegen

```bash
npx wrangler d1 migrations apply califit-rpg-db --remote
```

## 4. Geheimnisse setzen

```bash
openssl dgst -sha256 -hex < <sicherer-pfad>/family-token \
  | awk '{print $NF}' > <sicherer-pfad>/family-token.sha256
npx wrangler secret put ADMIN_TOKEN < <sicherer-pfad>/admin-token
npx wrangler secret put FAMILY_TOKEN_HASH < <sicherer-pfad>/family-token.sha256
rm -f <sicherer-pfad>/family-token.sha256
```

## 5. Veröffentlichen

```bash
npx wrangler deploy
```

## 6. Wöchentlicher Export

```bash
npx wrangler d1 export califit-rpg-db --remote \
  --output "<sicherer-pfad>/d1-$(date -u +%Y%m%d).sql"
```

## Notweg bei verlorenem Admin-Gerät

Nach der ersten Rotation liest der Worker den Familien-Hash aus `meta`. Zum Sperren alter Geräte den Hash eines neuen Familien-Tokens dort aktualisieren, alle Geräte widerrufen und `admin_device` löschen.

```bash
openssl dgst -sha256 -hex < <sicherer-pfad>/family-token-neu \
  | awk '{print $NF}' > <sicherer-pfad>/family-token.sha256
umask 077
HASH="$(cat <sicherer-pfad>/family-token.sha256)"
printf "INSERT INTO meta(key, value) VALUES ('family_token_hash', '%s') ON CONFLICT(key) DO UPDATE SET value = excluded.value;\n" "$HASH" \
  > <sicherer-pfad>/rotate-meta.sql
npx wrangler d1 execute califit-rpg-db --remote --file <sicherer-pfad>/rotate-meta.sql
npx wrangler d1 execute califit-rpg-db --remote --command "UPDATE devices SET revoked = 1;"
npx wrangler d1 execute califit-rpg-db --remote --command "DELETE FROM meta WHERE key = 'admin_device';"
npx wrangler secret put ADMIN_TOKEN < <sicherer-pfad>/admin-token-neu
rm -f <sicherer-pfad>/rotate-meta.sql <sicherer-pfad>/family-token.sha256
unset HASH
```
