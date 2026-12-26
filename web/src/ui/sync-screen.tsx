import { useEffect, useRef, useState } from "preact/hooks";
import { GROUP_FILE_NAME, type DriveConnectionState, type DriveShare } from "../sync/google-drive";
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
  driveSyncAvailable: boolean;
  drivePickerAvailable: boolean;
  driveState: DriveConnectionState;
  driveBusy: boolean;
  driveProblem: string | null;
  cloudSyncAvailable?: boolean;
  cloudBusy?: boolean;
  cloudProblem?: string | null;
  onCloudGetInvite?: () => Promise<string>;
  onCloudRotateInvite?: () => Promise<string>;
  onCloudExport?: () => Promise<void>;
  onCloudChangePasscode?: (currentPw: string, nextPw: string) => Promise<void>;
  onCloudLogout?: () => void;
  onSyncNow: () => void;
  onConnectDrive: (pickFolder: boolean) => void;
  onJoinDriveFile: () => void;
  onDisconnectDrive: () => void;
  onLoadDriveShares: () => Promise<DriveShare[]>;
  onShareDriveEmail: (email: string) => Promise<DriveShare>;
  onRevokeDriveShare: (permissionId: string) => Promise<boolean>;
  onOpenBackups?: () => void;
  onBack: () => void;
}) {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteHint, setInviteHint] = useState<string | null>(null);
  const [inviteErr, setInviteErr] = useState<string | null>(null);
  const [driveShares, setDriveShares] = useState<DriveShare[]>([]);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [appLinkCopied, setAppLinkCopied] = useState(false);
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
  const onLoadSharesRef = useRef(props.onLoadDriveShares);
  onLoadSharesRef.current = props.onLoadDriveShares;

  useEffect(() => {
    if (!props.driveState.connected) {
      return;
    }
    let cancelled = false;
    void onLoadSharesRef
      .current()
      .then((list) => {
        if (!cancelled) {
          setDriveShares(list);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [props.driveState.connected, props.driveState.fileId]);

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

  const submitDriveInvite = (event: Event) => {
    event.preventDefault();
    if (inviteBusy) {
      return;
    }
    const trimmed = inviteEmail.trim();
    if (!trimmed) {
      return;
    }
    setInviteBusy(true);
    setInviteErr(null);
    setInviteHint(null);
    void props
      .onShareDriveEmail(trimmed)
      .then(async (created) => {
        setInviteEmail("");
        setInviteHint(`Freigegeben für ${created.email} (Mitbearbeiter)`);
        const refreshed = await props.onLoadDriveShares().catch(() => null);
        if (refreshed) {
          setDriveShares(refreshed);
        } else {
          setDriveShares((cur) => [...cur.filter((s) => s.email !== created.email), created]);
        }
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "invalid_email") {
          setInviteErr("Bitte eine gültige Gmail-Adresse eingeben.");
        } else if (msg === "drive_share_403") {
          setInviteErr("Nur der Besitzer der Datei kann neue Personen freigeben.");
        } else {
          setInviteErr("Freigabe fehlgeschlagen. Bitte Gmail-Adresse prüfen.");
        }
      })
      .finally(() => {
        setInviteBusy(false);
      });
  };

  const removeDriveShare = (permissionId: string) => {
    if (inviteBusy) {
      return;
    }
    setInviteBusy(true);
    setInviteErr(null);
    void props
      .onRevokeDriveShare(permissionId)
      .then((ok) => {
        if (ok) {
          setDriveShares((cur) => cur.filter((s) => s.id !== permissionId));
        }
      })
      .catch(() => {
        setInviteErr("Freigabe konnte nicht entfernt werden.");
      })
      .finally(() => {
        setInviteBusy(false);
      });
  };

  const shareAppUrl = async () => {
    const url = window.location.origin;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "CaliFit RPG", text: "Tritt unserer CaliFit RPG-Gruppe bei:", url });
        return;
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        // Fallback auf Zwischenablage
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setAppLinkCopied(true);
      if (appLinkTimer.current !== null) {
        window.clearTimeout(appLinkTimer.current);
      }
      appLinkTimer.current = window.setTimeout(() => {
        appLinkTimer.current = null;
        setAppLinkCopied(false);
      }, 2500);
    } catch {
      // ignoriert
    }
  };

  const isCloud = Boolean(props.cloudSyncAvailable);
  const needsDriveReconnect = !isCloud && !props.driveState.connected && props.driveState.fileId.length > 0 && props.driveSyncAvailable;
  const shownLastSync = needsDriveReconnect
    ? props.lastSync.replace(/,\s*(?:synchron|Bitte neu anmelden)$/i, "")
    : props.lastSync;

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
          // Fallback auf Zwischenablage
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
    if (!props.onCloudChangePasscode || cloudLocalBusy || pwNext.length < 6 || pwCurrent.length === 0) {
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
    <ScreenCard
      title={isCloud ? "Familien-Sync" : props.driveState.connected || props.driveSyncAvailable ? "Google Drive" : "Abgleich"}
      testId="screen-sync"
    >
      <div class="sync-summary">
        <p class="sync-line" data-testid="sync-status" data-sync-delay={props.syncDelay ?? undefined}>
          {props.syncLabel}
        </p>
        {shownLastSync.length > 0 && props.syncLabel !== STATUS_SYNCHRON ? (
          <p class="sync-line" data-testid="last-sync">
            {shownLastSync}
          </p>
        ) : null}
        {needsDriveReconnect ? (
          <p class="sync-line" data-testid="drive-reauth-hint">
            Google-Sitzung abgelaufen – kurz neu verbinden, alle lokalen Einträge bleiben erhalten.
          </p>
        ) : null}
        <p class="sync-line" data-testid="sync-unsent">
          {unsentPhrase(props.queueCount)}
        </p>
      </div>
      {!needsDriveReconnect ? (
        <OrangeButton
          label={syncing || props.driveBusy || props.cloudBusy ? "Gleiche ab …" : "Jetzt abgleichen"}
          testId="sync-now"
          disabled={syncing || props.driveBusy || props.cloudBusy}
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
      ) : null}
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
                data-testid="drive-open-backups"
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
      {!isCloud && (props.driveSyncAvailable || props.driveState.connected) ? (
        <div class="drive-card" data-testid="drive-card">
          <div class="drive-head">
            <strong>
              {props.driveState.connected
                ? `${props.driveState.fileName || GROUP_FILE_NAME} · ${props.eventCount === 1 ? "1 Eintrag" : `${props.eventCount} Einträge`}`
                : GROUP_FILE_NAME}
              {props.driveState.fileId.length >= 6 ? (
                <span class="drive-file-code" data-testid="drive-file-id">
                  {` · #${props.driveState.fileId.slice(-6)}`}
                </span>
              ) : null}
            </strong>
            {props.driveState.connected ? (
              <span class="member-badge self" data-testid="drive-active">Aktiv</span>
            ) : null}
          </div>
          {props.driveProblem ? (
            <p class="problem" data-testid="drive-problem" role="status">
              {props.driveProblem}
            </p>
          ) : null}
          {props.driveState.connected ? (
            <>
              <div class="drive-invite" data-testid="drive-invite">
                <div class="drive-invite-head">
                  <strong>Familie einladen</strong>
                  <button
                    type="button"
                    class="wood-btn member-mini"
                    data-testid="drive-share-app-link"
                    onClick={() => void shareAppUrl()}
                  >
                    {appLinkCopied ? "Link kopiert ✓" : "App-Link teilen"}
                  </button>
                </div>
                <form class="drive-invite-form" onSubmit={submitDriveInvite}>
                  <input
                    type="email"
                    class="member-input"
                    data-testid="drive-invite-email"
                    aria-label="Gmail-Adresse für Einladung"
                    placeholder="Gmail-Adresse (z. B. name@gmail.com)"
                    value={inviteEmail}
                    disabled={inviteBusy}
                    onInput={(e) => setInviteEmail(e.currentTarget.value)}
                  />
                  <button
                    type="submit"
                    class="wood-btn on member-mini"
                    data-testid="drive-invite-submit"
                    disabled={inviteBusy || inviteEmail.trim().length === 0}
                  >
                    {inviteBusy ? "…" : "Freigeben"}
                  </button>
                </form>
                {inviteHint ? (
                  <p class="drive-invite-ok" data-testid="drive-invite-ok" role="status">
                    {inviteHint}
                  </p>
                ) : null}
                {inviteErr ? (
                  <p class="problem" data-testid="drive-invite-err" role="alert">
                    {inviteErr}
                  </p>
                ) : null}
                {driveShares.filter((s) => s.role !== "owner").length > 0 ? (
                  <ul class="drive-share-list" data-testid="drive-share-list">
                    {driveShares
                      .filter((s) => s.role !== "owner")
                      .map((share) => (
                        <li key={share.id} class="drive-share-item">
                          <span>{share.email}</span>
                          {confirmRevokeId === share.id ? (
                            <span class="backup-actions">
                              <button
                                type="button"
                                class="wood-btn member-mini menu-danger"
                                data-testid={`drive-revoke-confirm-${share.id}`}
                                disabled={inviteBusy}
                                onClick={() => {
                                  setConfirmRevokeId(null);
                                  removeDriveShare(share.id);
                                }}
                              >
                                Entfernen ✓
                              </button>
                              <button
                                type="button"
                                class="wood-btn member-mini"
                                data-testid={`drive-revoke-cancel-${share.id}`}
                                aria-label="Entfernen abbrechen"
                                onClick={() => setConfirmRevokeId(null)}
                              >
                                ×
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              class="drive-share-del"
                              aria-label={`Freigabe für ${share.email} entfernen`}
                              disabled={inviteBusy}
                              onClick={() => setConfirmRevokeId(share.id)}
                            >
                              ×
                            </button>
                          )}
                        </li>
                      ))}
                  </ul>
                ) : null}
              </div>
              <div class="drive-actions">
                {props.drivePickerAvailable ? (
                  <div class="drive-btn-row">
                    <button
                      type="button"
                      class="wood-btn member-mini"
                      data-testid="drive-pick-folder"
                      disabled={props.driveBusy}
                      onClick={() => props.onConnectDrive(true)}
                    >
                      Ordner wählen
                    </button>
                    <button
                      type="button"
                      class="wood-btn member-mini"
                      data-testid="drive-join-file"
                      disabled={props.driveBusy}
                      onClick={props.onJoinDriveFile}
                    >
                      Datei wechseln
                    </button>
                  </div>
                ) : null}
                {props.onOpenBackups ? (
                  <button
                    type="button"
                    class="wood-btn member-mini"
                    data-testid="drive-open-backups"
                    disabled={props.driveBusy}
                    onClick={props.onOpenBackups}
                  >
                    Sicherungen &amp; Zurücksetzen
                  </button>
                ) : null}
                {confirmDisconnect ? (
                  <div class="drive-btn-row">
                    <button
                      type="button"
                      class="wood-btn member-mini menu-danger"
                      data-testid="drive-disconnect-confirm"
                      disabled={props.driveBusy}
                      onClick={() => {
                        setConfirmDisconnect(false);
                        props.onDisconnectDrive();
                      }}
                    >
                      Trennen ✓
                    </button>
                    <button
                      type="button"
                      class="wood-btn member-mini"
                      data-testid="drive-disconnect-cancel"
                      onClick={() => setConfirmDisconnect(false)}
                    >
                      Abbrechen
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    class="wood-btn member-mini"
                    data-testid="drive-disconnect"
                    disabled={props.driveBusy}
                    onClick={() => setConfirmDisconnect(true)}
                  >
                    Trennen
                  </button>
                )}
              </div>
            </>
          ) : (
            <div class="drive-actions">
              <OrangeButton
                label={
                  props.driveBusy
                    ? "Verbinde …"
                    : props.driveState.fileId.length > 0
                      ? "Neu verbinden"
                      : "Mit Google Drive verbinden"
                }
                testId="drive-connect"
                disabled={props.driveBusy}
                onClick={() => props.onConnectDrive(false)}
              />
              {props.drivePickerAvailable ? (
                <button
                  type="button"
                  class="wood-btn"
                  data-testid="drive-join-file"
                  disabled={props.driveBusy}
                  onClick={props.onJoinDriveFile}
                >
                  Geteilte Datei wählen
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
      <BackButton onBack={props.onBack} />
    </ScreenCard>
  );
}
