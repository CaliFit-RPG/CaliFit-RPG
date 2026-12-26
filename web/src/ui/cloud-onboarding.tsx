import { useRef, useState } from "preact/hooks";
import { cleanMemberName } from "../engine";
import { parseJsonlForImport } from "../sync/cloud-sync";
import { ScreenCard } from "./app-chrome";
import { OrangeButton } from "./stil/orange-button";

export function CloudOnboarding(props: {
  setupDone: boolean;
  busy: boolean;
  problem: string | null;
  invitePending: boolean;
  localEventCount: number;
  onSetup: (input: { adminName: string; extraNames: string; passcode: string; importJsonl: string | null }) => void;
  onLogin: (passcode: string) => void;
  onUseInvite: () => void;
}) {
  const [adminName, setAdminName] = useState("");
  const [extraNames, setExtraNames] = useState("");
  const [passcode, setPasscode] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [importName, setImportName] = useState<string | null>(null);
  const [importJsonl, setImportJsonl] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const canSetup =
    !props.busy &&
    passcode.trim().length >= 6 &&
    (importJsonl !== null || cleanMemberName(adminName).length > 0);
  const canLogin = !props.busy && passcode.length >= 1;

  const onFilePicked = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    setImportErr(null);
    void file
      .text()
      .then((text) => {
        const parsed = parseJsonlForImport(text);
        if (parsed.lines.length === 0) {
          setImportName(null);
          setImportJsonl(null);
          setImportErr("In dieser Datei wurden keine gültigen Einträge gefunden.");
          if (fileRef.current) {
            fileRef.current.value = "";
          }
          return;
        }
        setImportName(`${file.name} (${parsed.lines.length === 1 ? "1 Eintrag" : `${parsed.lines.length} Einträge`})`);
        setImportJsonl(text);
      })
      .catch(() => {
        setImportName(null);
        setImportJsonl(null);
        setImportErr("Die Datei konnte nicht gelesen werden.");
      });
  };

  if (props.setupDone) {
    return (
      <ScreenCard title="Willkommen" testId="screen-cloud-login">
        {props.problem ? (
          <p class="problem pill-line" data-testid="cloud-problem" role="alert">
            {props.problem}
          </p>
        ) : null}
        {props.invitePending ? (
          <>
            <div class="onboard-block" data-testid="cloud-invite-block">
              <p class="members-section-label">Einladungslink erkannt</p>
              <OrangeButton
                label={props.busy ? "Verbinde …" : "Einladung annehmen & starten"}
                testId="cloud-invite-accept"
                disabled={props.busy}
                onClick={props.onUseInvite}
              />
            </div>
            <div class="onboard-divider" aria-hidden="true">
              <span>oder mit Passwort</span>
            </div>
          </>
        ) : null}
        <form
          class="onboard-block"
          onSubmit={(event) => {
            event.preventDefault();
            if (canLogin) {
              props.onLogin(passcode);
            }
          }}
        >
          <p class="members-section-label">Familien-Passwort</p>
          <div class="pw-row">
            <input
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
              maxLength={128}
              placeholder="Passwort eingeben …"
              aria-label="Familien-Passwort"
              data-testid="cloud-login-passcode"
              value={passcode}
              onInput={(event) => setPasscode(event.currentTarget.value)}
            />
            <button
              type="button"
              class="pw-toggle"
              aria-label={showPw ? "Passwort verbergen" : "Passwort anzeigen"}
              aria-pressed={showPw}
              onClick={() => setShowPw((v) => !v)}
            >
              {showPw ? "Verbergen" : "Zeigen"}
            </button>
          </div>
          {props.invitePending ? (
            <button
              type="submit"
              class="wood-btn"
              data-testid="cloud-login-submit"
              disabled={!canLogin}
            >
              {props.busy ? "Melde an …" : "Mit Passwort anmelden"}
            </button>
          ) : (
            <OrangeButton
              type="submit"
              label={props.busy ? "Melde an …" : "Anmelden & synchronisieren"}
              testId="cloud-login-submit"
              disabled={!canLogin}
            />
          )}
        </form>
        {props.localEventCount > 0 ? (
          <p class="privacy-text" data-testid="cloud-local-keep-note">
            Vorhandene lokale Einträge bleiben geschützt und werden beim Anmelden sauber abgeglichen.
          </p>
        ) : null}
      </ScreenCard>
    );
  }

  return (
    <ScreenCard title="Familiengruppe starten" testId="screen-cloud-setup">
      {props.problem ? (
        <p class="problem pill-line" data-testid="cloud-problem" role="alert">
          {props.problem}
        </p>
      ) : null}
      {importErr ? (
        <p class="problem pill-line" data-testid="cloud-import-error" role="alert">
          {importErr}
        </p>
      ) : null}
      <form
        class="onboard-block"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSetup) {
            props.onSetup({ adminName, extraNames, passcode, importJsonl });
          }
        }}
      >
        <p class="members-section-label">Familie einrichten</p>
        {importJsonl === null ? (
          <>
            <input
              type="text"
              maxLength={24}
              placeholder="Dein Name (Admin) …"
              aria-label="Dein Name"
              data-testid="cloud-setup-admin"
              value={adminName}
              onInput={(event) => setAdminName(event.currentTarget.value)}
            />
            <input
              type="text"
              maxLength={180}
              placeholder="Weitere Namen (Komma, optional)"
              aria-label="Weitere Familienmitglieder (optional, mit Komma getrennt)"
              data-testid="cloud-setup-extra"
              value={extraNames}
              onInput={(event) => setExtraNames(event.currentTarget.value)}
            />
          </>
        ) : (
          <div class="backup-box" data-testid="cloud-import-selected">
            <p class="privacy-text">Import bereit: <strong>{importName}</strong></p>
            <button
              type="button"
              class="wood-btn member-mini"
              onClick={() => {
                setImportName(null);
                setImportJsonl(null);
                setImportErr(null);
                if (fileRef.current) {
                  fileRef.current.value = "";
                }
              }}
            >
              Entfernen
            </button>
          </div>
        )}
        <div class="pw-row">
          <input
            type={showPw ? "text" : "password"}
            autoComplete="new-password"
            maxLength={128}
            placeholder="Passwort (mind. 6 Zeichen)"
            aria-label="Familien-Passwort"
            data-testid="cloud-setup-passcode"
            value={passcode}
            onInput={(event) => setPasscode(event.currentTarget.value)}
          />
          <button
            type="button"
            class="pw-toggle"
            aria-label={showPw ? "Passwort verbergen" : "Passwort anzeigen"}
            aria-pressed={showPw}
            onClick={() => setShowPw((v) => !v)}
          >
            {showPw ? "Verbergen" : "Zeigen"}
          </button>
        </div>
        {passcode.length > 0 && passcode.trim().length < 6 ? (
          <p class="privacy-text" data-testid="cloud-pw-hint">
            Passwort: {passcode.trim().length} / 6 Zeichen
          </p>
        ) : null}
        <OrangeButton
          type="submit"
          label={props.busy ? "Richte ein …" : importJsonl !== null ? "Importieren & starten" : "Familiengruppe starten"}
          testId="cloud-setup-submit"
          disabled={!canSetup}
        />
      </form>
      {importJsonl === null ? (
        <>
          <div class="onboard-divider" aria-hidden="true">
            <span>oder</span>
          </div>
          <div class="onboard-block">
            <input
              ref={fileRef}
              type="file"
              accept=".jsonl,.ndjson,application/x-ndjson,text/plain"
              style={{ display: "none" }}
              data-testid="cloud-setup-file"
              onChange={onFilePicked}
            />
            <button
              type="button"
              class="wood-btn"
              data-testid="cloud-setup-import-btn"
              disabled={props.busy}
              onClick={() => fileRef.current?.click()}
            >
              Spielstand (.jsonl) importieren
            </button>
          </div>
        </>
      ) : null}
    </ScreenCard>
  );
}
