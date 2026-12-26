import { useEffect, useRef, useState } from "preact/hooks";
import { STATUS_SYNCHRON } from "../sync/status";
import { BackButton, ScreenCard } from "./app-chrome";
import { OrangeButton } from "./stil/orange-button";
import { unsentPhrase } from "./sync-warn";

export function SyncScreen(props: {
  eventCount: number;
  syncLabel: string;
  lastSync: string;
  syncDelay: number | null;
  queueCount: number;
  cloudSyncAvailable?: boolean;
  cloudBusy?: boolean;
  cloudProblem?: string | null;
  onCloudGetInvite?: () => Promise<string>;
  onCloudRotateInvite?: () => Promise<string>;
  onCloudExport?: () => Promise<void>;
  onCloudChangePasscode?: (currentPw: string, nextPw: string) => Promise<void>;
  onCloudLogout?: () => void;
  onSyncNow: () => void;
  onOpenBackups?: () => void;
  onBack: () => void;
}) {
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [cloudInviteCopied, setCloudInviteCopied] = useState<"shared" | "copied" | null>(null);
  const [cloudInviteErr, setCloudInviteErr] = useState<string | null>(null);
  const [confirmRotateInvite, setConfirmRotateInvite] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNext, setPwNext] = useState("");
  const [pwShow, setPwShow] = useState(false);
  const [pwHint, setPwHint] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [cloudLocalBusy, setCloudLocalBusy] = useState(false);
  const appLinkTimer = useRef<number | null>(null);
  const syncTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (appLinkTimer.current !== null) {
        window.clearTimeout(appLinkTimer.current);
      }
      if (syncTimer.current !== null) {
        window.clearTimeout(syncTimer.current);
      }
    },
    [],
  );

  const isCloud = Boolean(props.cloudSyncAvailable);

  const startInviteFeedback = (kind: "shared" | "copied") => {
    setCloudInviteCopied(kind);
    if (appLinkTimer.current !== null) {
      window.clearTimeout(appLinkTimer.current);
    }
    appLinkTimer.current = window.setTimeout(() => {
      appLinkTimer.current = null;
      setCloudInviteCopied(null);
    }, 3000);
  };

  const shareCloudInvite = async (rotate: boolean) => {
    const fn = rotate ? props.onCloudRotateInvite : props.onCloudGetInvite;
    if (!fn || cloudLocalBusy) {
      return;
    }
    setCloudLocalBusy(true);
    setCloudInviteErr(null);
    let url = "";
    try {
      url = await fn();
    } catch {
      setCloudInviteErr("Einladungslink konnte nicht geladen werden.");
      setCloudLocalBusy(false);
      return;
    }
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({ title: "CaliFit RPG", text: "Tritt unserer CaliFit RPG-Familie bei:", url });
          startInviteFeedback("shared");
          return;
        } catch (err: unknown) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
        }
      }
      await navigator.clipboard.writeText(url);
      startInviteFeedback("copied");
    } catch {
      setCloudInviteErr("Link konnte nicht kopiert werden.");
    } finally {
      setCloudLocalBusy(false);
    }
  };

  const submitCloudPasscode = (event: Event) => {
    event.preventDefault();
    if (!props.onCloudChangePasscode || cloudLocalBusy || pwNext.trim().length < 6 || pwCurrent.length === 0) {
      return;
    }
    setCloudLocalBusy(true);
    setPwErr(null);
    setPwHint(null);
    void props
      .onCloudChangePasscode(pwCurrent, pwNext)
      .then(() => {
        setPwCurrent("");
        setPwNext("");
        setPwShow(false);
        setPwHint("Passwort geändert.");
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "invalid_credentials") {
          setPwErr("Aktuelles Passwort stimmt nicht.");
        } else if (msg === "rate_limited") {
          setPwErr("Zu viele Fehlversuche. Bitte später erneut probieren.");
        } else {
          setPwErr("Passwort konnte nicht geändert werden.");
        }
      })
      .finally(() => {
        setCloudLocalBusy(false);
      });
  };

  return (
    <ScreenCard title={isCloud ? "Familien-Sync" : "Abgleich"} testId="screen-sync">
      <div class="sync-summary">
        <p class="sync-line" data-testid="sync-status" data-sync-delay={props.syncDelay ?? undefined}>
          {props.syncLabel}
        </p>
        {props.lastSync.length > 0 && props.syncLabel !== STATUS_SYNCHRON ? (
          <p class="sync-line" data-testid="last-sync">
            {props.lastSync}
          </p>
        ) : null}
        <p class="sync-line" data-testid="sync-unsent">
          {unsentPhrase(props.queueCount)}
        </p>
      </div>
      <OrangeButton
        label={syncing || props.cloudBusy ? "Gleiche ab …" : "Jetzt abgleichen"}
        testId="sync-now"
        disabled={syncing || props.cloudBusy}
        onClick={() => {
          if (syncing) {
            return;
          }
          setSyncing(true);
          props.onSyncNow();
          if (syncTimer.current !== null) {
            window.clearTimeout(syncTimer.current);
          }
          syncTimer.current = window.setTimeout(() => {
            syncTimer.current = null;
            setSyncing(false);
          }, 1500);
        }}
      />
      {isCloud ? (
        <div class="drive-card" data-testid="cloud-sync-card">
          <div class="drive-head">
            <strong>{props.eventCount === 1 ? "1 Eintrag" : `${props.eventCount} Einträge`}</strong>
            {!props.cloudProblem && props.syncLabel === STATUS_SYNCHRON ? (
              <span class="member-badge self" data-testid="cloud-active">Aktiv</span>
            ) : (
              <span class="backup-badge" data-testid="cloud-active">Prüfen</span>
            )}
          </div>
          {props.cloudProblem ? (
            <p class="problem" data-testid="cloud-problem" role="alert">
              {props.cloudProblem}
            </p>
          ) : null}
          <div class="drive-actions">
            {props.onCloudGetInvite ? (
              <button
                type="button"
                class="wood-btn"
                data-testid="cloud-share-invite"
                disabled={cloudLocalBusy || props.cloudBusy}
                onClick={() => void shareCloudInvite(false)}
              >
                {cloudInviteCopied === "shared"
                  ? "Link geteilt ✓"
                  : cloudInviteCopied === "copied"
                    ? "Link kopiert ✓"
                    : "Einladungslink teilen"}
              </button>
            ) : null}
            {props.onCloudRotateInvite ? (
              confirmRotateInvite ? (
                <div class="drive-btn-row">
                  <button
                    type="button"
                    class="wood-btn member-mini menu-danger"
                    data-testid="cloud-rotate-confirm"
                    disabled={cloudLocalBusy || props.cloudBusy}
                    onClick={() => {
                      setConfirmRotateInvite(false);
                      void shareCloudInvite(true);
                    }}
                  >
                    Alten Link sperren ✓
                  </button>
                  <button
                    type="button"
                    class="wood-btn member-mini"
                    onClick={() => setConfirmRotateInvite(false)}
                  >
                    Abbrechen
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  class="wood-btn member-mini"
                  data-testid="cloud-rotate-invite"
                  disabled={cloudLocalBusy || props.cloudBusy}
                  onClick={() => setConfirmRotateInvite(true)}
                >
                  Neuen Einladungslink erzeugen
                </button>
              )
            ) : null}
            {cloudInviteErr ? (
              <p class="problem" role="alert">{cloudInviteErr}</p>
            ) : null}
            {props.onCloudExport ? (
              <button
                type="button"
                class="wood-btn member-mini"
                data-testid="cloud-export-jsonl"
                disabled={cloudLocalBusy || props.cloudBusy}
                onClick={() => void props.onCloudExport?.()}
              >
                Spielstand sichern (.jsonl)
              </button>
            ) : null}
            {props.onOpenBackups ? (
              <button
                type="button"
                class="wood-btn member-mini"
                data-testid="cloud-open-backups"
                disabled={props.cloudBusy}
                onClick={props.onOpenBackups}
              >
                Sicherungen &amp; Zurücksetzen
              </button>
            ) : null}
            {props.onCloudChangePasscode ? (
              <button
                type="button"
                class="wood-btn member-mini"
                data-testid="cloud-pw-toggle"
                onClick={() => {
                  setPwOpen((open) => {
                    if (open) {
                      setPwCurrent("");
                      setPwNext("");
                      setPwShow(false);
                    }
                    return !open;
                  });
                  setPwHint(null);
                  setPwErr(null);
                }}
              >
                {pwOpen ? "Passwort-Dialog schließen" : "Familien-Passwort ändern"}
              </button>
            ) : null}
            {pwOpen ? (
              <form class="drive-invite" onSubmit={submitCloudPasscode} data-testid="cloud-pw-form">
                <div class="pw-row">
                  <input
                    type={pwShow ? "text" : "password"}
                    class="member-input"
                    autoComplete="current-password"
                    maxLength={128}
                    placeholder="Aktuelles Passwort"
                    aria-label="Aktuelles Passwort"
                    data-testid="cloud-pw-current"
                    value={pwCurrent}
                    onInput={(e) => setPwCurrent(e.currentTarget.value)}
                  />
                  <button
                    type="button"
                    class="pw-toggle"
                    aria-label={pwShow ? "Passwörter verbergen" : "Passwörter anzeigen"}
                    aria-pressed={pwShow}
                    onClick={() => setPwShow((v) => !v)}
                  >
                    {pwShow ? "Verbergen" : "Zeigen"}
                  </button>
                </div>
                <input
                  type={pwShow ? "text" : "password"}
                  class="member-input"
                  autoComplete="new-password"
                  maxLength={128}
                  placeholder="Neues Passwort (mind. 6 Zeichen)"
                  aria-label="Neues Passwort"
                  data-testid="cloud-pw-next"
                  value={pwNext}
                  onInput={(e) => setPwNext(e.currentTarget.value)}
                />
                {pwNext.length > 0 && pwNext.trim().length < 6 ? (
                  <p class="privacy-text" data-testid="cloud-pw-next-hint">
                    Neues Passwort: {pwNext.trim().length} / 6 Zeichen
                  </p>
                ) : null}
                <button
                  type="submit"
                  class="wood-btn on member-mini"
                  data-testid="cloud-pw-save"
                  disabled={cloudLocalBusy || pwCurrent.length === 0 || pwNext.trim().length < 6}
                >
                  Speichern
                </button>
                {pwHint ? <p class="drive-invite-ok" role="status">{pwHint}</p> : null}
                {pwErr ? <p class="problem" role="alert">{pwErr}</p> : null}
              </form>
            ) : null}
            {props.onCloudLogout ? (
              confirmDisconnect ? (
                <div class="onboard-block" data-testid="cloud-logout-confirm-box">
                  {props.queueCount > 0 ? (
                    <p class="problem" role="alert" data-testid="cloud-logout-warn">
                      Achtung: {unsentPhrase(props.queueCount)}! {props.queueCount === 1 ? "Dieser geht" : "Diese gehen"} beim Abmelden verloren.
                    </p>
                  ) : null}
                  <div class="drive-btn-row">
                    <button
                      type="button"
                      class="wood-btn member-mini menu-danger"
                      data-testid="cloud-logout-confirm"
                      onClick={() => {
                        setConfirmDisconnect(false);
                        props.onCloudLogout?.();
                      }}
                    >
                      Abmelden ✓
                    </button>
                    <button
                      type="button"
                      class="wood-btn member-mini"
                      onClick={() => setConfirmDisconnect(false)}
                    >
                      Abbrechen
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  class="wood-btn member-mini"
                  data-testid="cloud-logout"
                  onClick={() => setConfirmDisconnect(true)}
                >
                  Gerät lokal abmelden
                </button>
              )
            ) : null}
          </div>
        </div>
      ) : null}
      <BackButton onBack={props.onBack} />
    </ScreenCard>
  );
}
