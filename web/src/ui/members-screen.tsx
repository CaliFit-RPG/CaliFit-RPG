import { useState } from "preact/hooks";
import { MAX_MEMBERS, cleanMemberName, type Member, type PersonId } from "../engine";
import { Portrait } from "../bilderbuch/figure";
import { OrangeButton } from "./stil/orange-button";
import { isValidPin } from "./pin";

export function MembersScreen(props: {
  members: readonly Member[];
  currentPerson: PersonId;
  canEdit: boolean;
  hasPin: boolean;
  onAdd: (name: string) => void;
  onRename: (memberId: PersonId, name: string) => void;
  onArchive: (memberId: PersonId, archived: boolean) => void;
  onSwitch: (memberId: PersonId) => void;
  onSetPin: (pin: string) => void;
  onClearPin: () => void;
  onReset: () => void;
  onBack: () => void;
}) {
  const active = props.members.filter((member) => !member.archived);
  const archived = props.members.filter((member) => member.archived);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<PersonId | null>(null);
  const [editName, setEditName] = useState("");
  const [pinDraft, setPinDraft] = useState("");
  const [confirmArchiveId, setConfirmArchiveId] = useState<PersonId | null>(null);
  const [confirmPinClear, setConfirmPinClear] = useState(false);

  const cleanNew = cleanMemberName(newName);
  const canAdd = props.canEdit && active.length < MAX_MEMBERS && cleanNew.length > 0;

  const submitAdd = () => {
    if (!canAdd) {
      return;
    }
    props.onAdd(cleanNew);
    setNewName("");
  };

  const startEdit = (member: Member) => {
    setEditingId(member.id);
    setEditName(member.name);
  };

  const commitEdit = (memberId: PersonId) => {
    const clean = cleanMemberName(editName);
    if (clean.length > 0) {
      props.onRename(memberId, clean);
    }
    setEditingId(null);
    setEditName("");
  };

  return (
    <section class="stil-screen" data-testid="screen-members" aria-label="Gruppe">
      <h2 class="screen-title">
        Gruppe <span class="members-count" data-testid="members-count">{active.length} / {MAX_MEMBERS}</span>
      </h2>
      <div class="stil-screen-body">
        <div class="members-list" data-testid="members-active">
          {active.map((member) => {
            const isSelf = member.id === props.currentPerson;
            const isEditing = editingId === member.id;
            return (
              <article
                key={member.id}
                class={isSelf ? "member-row mine" : "member-row"}
                data-testid={`member-row-${member.id}`}
              >
                <Portrait person={member.id} level={1} frame="who" />
                <div class="member-main">
                  {isEditing ? (
                    <div class="member-edit">
                      <input
                        type="text"
                        maxLength={24}
                        value={editName}
                        aria-label="Name"
                        data-testid={`member-rename-input-${member.id}`}
                        onInput={(event) => setEditName(event.currentTarget.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            commitEdit(member.id);
                          }
                        }}
                      />
                      <button
                        type="button"
                        class="wood-btn member-mini"
                        data-testid={`member-rename-save-${member.id}`}
                        onClick={() => commitEdit(member.id)}
                      >
                        OK
                      </button>
                    </div>
                  ) : (
                    <div class="member-head">
                      <strong class="member-name" data-testid={`member-name-${member.id}`}>{member.name}</strong>
                      {member.role === "admin" ? <span class="member-badge">Admin</span> : null}
                      {isSelf ? <span class="member-badge self">Aktiv</span> : null}
                    </div>
                  )}
                  <div class="member-actions">
                    {!isSelf ? (
                      <button
                        type="button"
                        class="wood-btn member-mini"
                        data-testid={`member-switch-${member.id}`}
                        onClick={() => props.onSwitch(member.id)}
                      >
                        Wechseln
                      </button>
                    ) : null}
                    {props.canEdit && !isEditing ? (
                      <button
                        type="button"
                        class="wood-btn member-mini"
                        data-testid={`member-rename-${member.id}`}
                        onClick={() => startEdit(member)}
                      >
                        Name
                      </button>
                    ) : null}
                    {props.canEdit && member.role !== "admin" && !isSelf ? (
                      confirmArchiveId === member.id ? (
                        <>
                          <button
                            type="button"
                            class="wood-btn member-mini menu-danger"
                            data-testid={`member-archive-confirm-${member.id}`}
                            onClick={() => {
                              setConfirmArchiveId(null);
                              props.onArchive(member.id, true);
                            }}
                          >
                            Archivieren? ✓
                          </button>
                          <button
                            type="button"
                            class="wood-btn member-mini"
                            data-testid={`member-archive-cancel-${member.id}`}
                            aria-label="Archivieren abbrechen"
                            onClick={() => setConfirmArchiveId(null)}
                          >
                            ×
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          class="wood-btn member-mini"
                          data-testid={`member-archive-${member.id}`}
                          onClick={() => setConfirmArchiveId(member.id)}
                        >
                          Archiv
                        </button>
                      )
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {props.canEdit && active.length < MAX_MEMBERS ? (
          <div class="member-add" data-testid="member-add-form">
            <input
              type="text"
              maxLength={24}
              placeholder="Neues Mitglied …"
              aria-label="Neues Mitglied"
              data-testid="member-add-input"
              value={newName}
              onInput={(event) => setNewName(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  submitAdd();
                }
              }}
            />
            <OrangeButton label="Hinzufügen" testId="member-add-submit" disabled={!canAdd} onClick={submitAdd} />
          </div>
        ) : null}

        {props.canEdit && archived.length > 0 ? (
          <div class="members-archived" data-testid="members-archived">
            <p class="members-section-label">Archiviert</p>
            {archived.map((member) => (
              <div key={member.id} class="member-row archived" data-testid={`member-archived-${member.id}`}>
                <strong class="member-name">{member.name}</strong>
                <button
                  type="button"
                  class="wood-btn member-mini"
                  disabled={active.length >= MAX_MEMBERS}
                  data-testid={`member-restore-${member.id}`}
                  onClick={() => props.onArchive(member.id, false)}
                >
                  {active.length >= MAX_MEMBERS ? `Max. ${MAX_MEMBERS}` : "Wiederherstellen"}
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {props.canEdit ? (
          <div class="pin-box" data-testid="pin-box">
            <p class="members-section-label">Geräte-PIN</p>
            {props.hasPin ? (
              <div class="pin-row">
                <span class="member-badge self" data-testid="pin-active">PIN aktiv</span>
                {confirmPinClear ? (
                  <>
                    <button
                      type="button"
                      class="wood-btn member-mini menu-danger"
                      data-testid="pin-clear-confirm"
                      onClick={() => {
                        setConfirmPinClear(false);
                        props.onClearPin();
                      }}
                    >
                      Löschen? ✓
                    </button>
                    <button
                      type="button"
                      class="wood-btn member-mini"
                      data-testid="pin-clear-cancel"
                      aria-label="PIN löschen abbrechen"
                      onClick={() => setConfirmPinClear(false)}
                    >
                      ×
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    class="wood-btn member-mini"
                    data-testid="pin-clear"
                    onClick={() => setConfirmPinClear(true)}
                  >
                    Entfernen
                  </button>
                )}
              </div>
            ) : (
              <div class="pin-row">
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  placeholder="4 Ziffern"
                  aria-label="4-stellige PIN"
                  data-testid="pin-input"
                  value={pinDraft}
                  onInput={(event) => setPinDraft(event.currentTarget.value.replace(/\D/g, "").slice(0, 4))}
                />
                <button
                  type="button"
                  class="wood-btn member-mini"
                  disabled={!isValidPin(pinDraft)}
                  data-testid="pin-save"
                  onClick={() => {
                    if (isValidPin(pinDraft)) {
                      props.onSetPin(pinDraft);
                      setPinDraft("");
                    }
                  }}
                >
                  PIN setzen
                </button>
              </div>
            )}
          </div>
        ) : null}

        {props.canEdit ? (
          <button type="button" class="wood-btn menu-danger" data-testid="members-reset" onClick={props.onReset}>
            Sicherungen & Zurücksetzen
          </button>
        ) : null}

        <button type="button" class="wood-btn" data-testid="nav-back" onClick={props.onBack}>
          Zurück
        </button>
      </div>
    </section>
  );
}
