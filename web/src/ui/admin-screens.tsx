import { useState } from "preact/hooks";
import { Portrait } from "../bilderbuch/figure";
import type { Member, PersonId } from "../engine";
import { LINKED_LABEL } from "../google-login";
import type { BackupSummary } from "../store";
import { GROUP_FILE_NAME, type DriveConnectionState } from "../sync/google-drive";
import { BackButton, InstallHint, PersonButton, ScreenCard } from "./app-chrome";
import { backupReasonLabel, formatBackupTime } from "./app-helpers";
import type { InstallPrompt } from "./app-types";
import { acceptSentence, formatRequestTime, type OpenRequest } from "./join-request";
import { OrangeButton } from "./stil/orange-button";
import { unsentPhrase } from "./sync-warn";
import { APP_VERSION } from "./theme";

export function RequestsScreen(props: {
  openRequests: readonly OpenRequest[];
  requestProblem: string | null;
  onDecide: (id: string, decision: "approve" | "decline") => void;
  onBack: () => void;
}) {
  return (
    <ScreenCard title="Anfragen" testId="screen-requests">
      {props.requestProblem ? (
        <p class="problem pill-line" data-testid="request-problem" role="status" aria-live="polite">
          {props.requestProblem}
        </p>
      ) : null}
      {props.openRequests.map((row) => (
        <article key={row.id} class="request-row" data-testid={`open-request-${row.id}`}>
          <Portrait person={row.personId} level={1} frame="who" />
          <div>
            <p class="board-line">{row.personId}</p>
            {row.displayHint.length > 0 ? <p>{row.displayHint}</p> : null}
            <p data-testid={`request-time-${row.id}`}>{formatRequestTime(row.createdAt)}</p>
            <p data-testid={`request-sentence-${row.id}`}>{acceptSentence(row.displayHint, row.personId)}</p>
          </div>
          <div class="request-actions">
            <button type="button" class="wood-btn" data-testid={`request-approve-${row.id}`} onClick={() => props.onDecide(row.id, "approve")}>
              Annehmen
            </button>
            <button type="button" class="wood-btn" data-testid={`request-decline-${row.id}`} onClick={() => props.onDecide(row.id, "decline")}>
              Ablehnen
            </button>
          </div>
        </article>
      ))}
      <BackButton onBack={props.onBack} />
    </ScreenCard>
  );
}

export function ProfileScreen(props: {
  person: PersonId;
  level: number;
  members: readonly Member[];
  nameById: Readonly<Record<PersonId, string>>;
  googleClientId: string | null;
  linked: boolean;
  driveState: DriveConnectionState;
  driveSyncAvailable: boolean;
  cloudSync?: boolean;
  manageFamily: boolean;
  familyJoin: boolean;
  renewDisabled: boolean;
  installPrompt: InstallPrompt | null;
  onChoose: (person: PersonId) => void;
  onSignOut: () => void;
  onResetLocalDevice: () => void;
  onRenew: () => void;
  onBack: () => void;
}) {
  const [confirmDeviceOut, setConfirmDeviceOut] = useState(false);

  return (
    <ScreenCard title="Account">
      {props.googleClientId && props.linked && !props.driveState.connected ? (
        <div class="account-card" data-testid="account-card">
          <Portrait person={props.person} level={props.level} frame="who" />
          <strong>{props.nameById[props.person] ?? props.person}</strong>
          <p class="account-status" data-testid="google-linked">
            {LINKED_LABEL}
          </p>
          <button type="button" class="wood-btn" data-testid="profile-signout" onClick={props.onSignOut}>
            Abmelden
          </button>
        </div>
      ) : (
        <>
          {props.linked ? <p data-testid="google-linked">{LINKED_LABEL}</p> : null}
          <div class="people">
            {props.members.map((member) => (
              <PersonButton key={member.id} person={member.id} label={member.name} onClick={() => props.onChoose(member.id)} />
            ))}
          </div>
          {!props.cloudSync && (props.driveState.connected || props.driveSyncAvailable) ? (
            <div class="device-signout" data-testid="device-signout-box">
              {confirmDeviceOut ? (
                <>
                  <p class="privacy-text">
                    Gerät lokal abmelden? Deine Daten in Google Drive bleiben erhalten.
                  </p>
                  <div class="drive-btn-row">
                    <button
                      type="button"
                      class="wood-btn member-mini menu-danger"
                      data-testid="device-signout-confirm"
                      onClick={() => {
                        setConfirmDeviceOut(false);
                        props.onResetLocalDevice();
                      }}
                    >
                      Abmelden ✓
                    </button>
                    <button
                      type="button"
                      class="wood-btn member-mini"
                      data-testid="device-signout-cancel"
                      onClick={() => setConfirmDeviceOut(false)}
                    >
                      Abbrechen
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  class="wood-btn member-mini"
                  data-testid="device-signout-ask"
                  onClick={() => setConfirmDeviceOut(true)}
                >
                  Gerät lokal abmelden
                </button>
              )}
            </div>
          ) : null}
        </>
      )}
      {props.manageFamily && props.familyJoin ? (
        <button type="button" class="wood-btn" data-testid="renew-code" disabled={props.renewDisabled} onClick={props.onRenew}>
          Familien-Code erneuern
        </button>
      ) : null}
      <InstallHint prompt={props.installPrompt} />
      <BackButton onBack={props.onBack} />
    </ScreenCard>
  );
}

export function AboutScreen(props: { persisted: boolean; cloudSync?: boolean; onAskStorage: () => void; onBack: () => void }) {
  return (
    <ScreenCard title="Über CaliFit RPG">
      <p>CaliFit RPG {APP_VERSION}</p>
      <p data-testid="storage-state">Speicher geschützt: {props.persisted ? "ja" : "nein"}</p>
      {props.persisted ? null : (
        <button type="button" class="wood-btn" data-testid="storage-ask" onClick={props.onAskStorage}>
          Schutz anfragen
        </button>
      )}
      <div class="privacy-box" data-testid="about-privacy">
        <p class="members-section-label">Datenschutz</p>
        <p class="privacy-text">
          {props.cloudSync
            ? "Deine Daten gehören dir. CaliFit RPG speichert Fortschritte lokal auf diesem Gerät und ausschließlich in deiner eigenen Cloudflare-Datenbank (D1). Kein Tracking, keine Werbung, keine Weitergabe."
            : (
              <>
                Deine Daten gehören dir. CaliFit RPG speichert Fortschritte lokal auf diesem Gerät und ausschließlich in deinem
                eigenen Google Drive (<code>{GROUP_FILE_NAME}</code>). Keine App-Datenbank, kein Tracking, keine Werbung.
              </>
            )}
        </p>
      </div>
      <BackButton onBack={props.onBack} />
    </ScreenCard>
  );
}

export function ResetScreen(props: {
  allMembers: readonly Member[];
  nameById: Readonly<Record<PersonId, string>>;
  unsentCount: number;
  resetScope: string | null;
  resetWord: string;
  cleanBackups?: boolean;
  revokePerson: PersonId | null;
  driveState: DriveConnectionState;
  driveSyncAvailable: boolean;
  cloudSync?: boolean;
  manageFamily: boolean;
  backups?: readonly BackupSummary[];
  backupBusy?: boolean;
  backupNotice?: string | null;
  onCreateBackup?: () => void;
  onRestoreBackup?: (backup: BackupSummary) => void;
  onToggleCleanBackups?: (checked: boolean) => void;
  onResetScope: (scope: string) => void;
  onResetWord: (value: string) => void;
  onConfirmReset: () => void;
  onPickRevoke: (person: PersonId) => void;
  onConfirmRevoke: () => void;
  onBack: () => void;
}) {
  const [confirmBackupId, setConfirmBackupId] = useState<string | null>(null);
  const backups = props.backups ?? [];
  return (
    <ScreenCard title="Daten zurücksetzen" testId="screen-reset">
      <div class="backup-box" data-testid="backup-section">
        <div class="backup-head">
          <p class="members-section-label">Sicherungen (24 Std.)</p>
          {props.onCreateBackup ? (
            <button
              type="button"
              class="wood-btn member-mini"
              data-testid="backup-create-now"
              disabled={props.backupBusy}
              onClick={props.onCreateBackup}
            >
              {props.backupBusy ? "…" : "Jetzt sichern"}
            </button>
          ) : null}
        </div>
        <p class="privacy-text">
          Automatisch alle 60 Minuten (maximal 24 Stände, älteste wird überschrieben).
        </p>
        {props.backupNotice ? (
          <p class="drive-invite-ok" data-testid="backup-notice" role="status">
            {props.backupNotice}
          </p>
        ) : null}
        {backups.length === 0 ? (
          <p class="privacy-text" data-testid="backup-empty">
            Noch keine Sicherung vorhanden.
          </p>
        ) : (
          <ul class="backup-list" data-testid="backup-list">
            {backups.map((b) => {
              const isConfirming = confirmBackupId === b.id;
              const sizeText =
                b.eventCount > 0
                  ? b.eventCount === 1
                    ? "1 Eintrag"
                    : `${b.eventCount} Einträge`
                  : `${Math.max(1, Math.round(b.byteLength / 1024))} KB`;
              return (
                <li key={`${b.source}-${b.id}`} class="backup-item" data-testid={`backup-row-${b.id}`}>
                  <div class="backup-meta">
                    <span class="backup-time">{formatBackupTime(b.createdAtMs)}</span>
                    <span class="backup-sub">
                      <span>{sizeText}</span>
                      <span class={b.source === "drive" || b.source === "cloud" ? "backup-badge is-cloud" : "backup-badge"}>
                        {b.source === "drive" || b.source === "cloud" ? "Cloud" : backupReasonLabel(b.reason)}
                      </span>
                    </span>
                  </div>
                  <div class="backup-actions">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          class="wood-btn on member-mini"
                          data-testid={`backup-restore-confirm-${b.id}`}
                          disabled={props.backupBusy}
                          onClick={() => {
                            setConfirmBackupId(null);
                            props.onRestoreBackup?.(b);
                          }}
                        >
                          Laden ✓
                        </button>
                        <button
                          type="button"
                          class="wood-btn member-mini"
                          data-testid={`backup-restore-cancel-${b.id}`}
                          aria-label="Wiederherstellung abbrechen"
                          onClick={() => setConfirmBackupId(null)}
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        class="wood-btn member-mini"
                        data-testid={`backup-restore-${b.id}`}
                        disabled={props.backupBusy}
                        onClick={() => setConfirmBackupId(b.id)}
                      >
                        Wiederherstellen
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div class="reset-divider">
        <p class="members-section-label">Fortschritt zurücksetzen</p>
      </div>
      <p class="privacy-text">
        {props.cloudSync
          ? "XP, Level, Missionen, Gold und Ausrüstung werden auf 0 gesetzt. Gruppe, Namen und Familienspeicher bleiben erhalten."
          : "XP, Level, Missionen, Gold und Ausrüstung werden auf 0 gesetzt. Gruppe, Namen und Google Drive bleiben erhalten."}
      </p>
      {props.unsentCount > 0 ? (
        <p class="problem" data-testid="reset-unsent">
          Achtung: {unsentPhrase(props.unsentCount)}. Sie gehen verloren.
        </p>
      ) : null}
      <div class="people">
        <button type="button" class={props.resetScope === "all" ? "wood-btn on" : "wood-btn"} data-testid="reset-all" onClick={() => props.onResetScope("all")}>
          Alle
        </button>
        {props.allMembers.map((member) => (
          <button
            key={member.id}
            type="button"
            class={props.resetScope === member.id ? "wood-btn on" : "wood-btn"}
            data-testid={`reset-${member.id}`}
            onClick={() => props.onResetScope(member.id)}
          >
            {member.name}
          </button>
        ))}
      </div>
      {props.resetScope === "all" && props.onToggleCleanBackups ? (
        <label class="reset-clean-toggle" data-testid="reset-clean-backups-label">
          <input
            type="checkbox"
            data-testid="reset-clean-backups"
            checked={Boolean(props.cleanBackups)}
            onChange={(event) => props.onToggleCleanBackups?.(event.currentTarget.checked)}
          />
          <span>
            <strong>Komplett-Neustart (inkl. Sicherungen)</strong>
            <small>
              Löscht auch alle alten Cloud- und Gerätesicherungen und schickt alle Mitglieder zur neuen Charakter-Erstellung.
            </small>
          </span>
        </label>
      ) : null}
      <label class="field" htmlFor="reset-word">
        Tippe ZURÜCKSETZEN
      </label>
      <input
        id="reset-word"
        class="member-input"
        data-testid="reset-word"
        value={props.resetWord}
        onInput={(event) => props.onResetWord(event.currentTarget.value)}
      />
      <OrangeButton
        label="Wirklich zurücksetzen"
        testId="reset-confirm"
        disabled={props.resetScope === null || props.resetWord.trim() !== "ZURÜCKSETZEN"}
        onClick={props.onConfirmReset}
      />
      {!props.driveState.connected && !props.driveSyncAvailable && !props.cloudSync && props.manageFamily ? (
        <div data-testid="revoke-sessions">
          <p>Anmeldungen beenden lässt den Stand stehen. Die Person meldet sich neu an.</p>
          {props.allMembers.map((member) => (
            <button
              key={`revoke-${member.id}`}
              type="button"
              class={props.revokePerson === member.id ? "wood-btn on" : "wood-btn"}
              data-testid={`revoke-${member.id}`}
              onClick={() => props.onPickRevoke(member.id)}
            >
              Anmeldungen von {member.name} beenden
            </button>
          ))}
          {props.revokePerson !== null ? (
            <>
              <p data-testid="revoke-ask">Anmeldungen von {props.nameById[props.revokePerson] ?? props.revokePerson} beenden? Der Stand bleibt.</p>
              <OrangeButton label="Ja, Anmeldungen beenden" testId="revoke-confirm" onClick={props.onConfirmRevoke} />
            </>
          ) : null}
        </div>
      ) : null}
      <BackButton onBack={props.onBack} />
    </ScreenCard>
  );
}

export function ExportScreen(props: { exportText: string; onBack: () => void }) {
  return (
    <ScreenCard title="Datenexport">
      {props.exportText === "[]" ? <p>Noch keine Einträge.</p> : <pre class="export-json" data-testid="export-json">{props.exportText}</pre>}
      <BackButton onBack={props.onBack} />
    </ScreenCard>
  );
}
