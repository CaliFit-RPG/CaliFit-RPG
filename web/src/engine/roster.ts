import { MAX_MEMBERS, PERSON_ID_PATTERN, type GameEvent, type Member, type MemberRole, type PersonId } from "./types";

export const DEFAULT_ROSTER: readonly Member[] = [
  { id: "Held1", name: "Held 1", role: "admin", archived: false },
  { id: "Held2", name: "Held 2", role: "member", archived: false },
  { id: "Held3", name: "Held 3", role: "member", archived: false },
  { id: "Held4", name: "Held 4", role: "member", archived: false },
];

export function cleanMemberName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, 24);
}

/**
 * Parst optionale weitere Familienmitglieder aus einem Onboarding-Textfeld
 * (getrennt durch Komma, Semikolon oder Zeilenumbruch), dedupliziert gegen den Admin-Namen.
 */
export function parseExtraMemberNames(raw: string, adminName: string, maxExtra = MAX_MEMBERS - 1): string[] {
  const seen = new Set<string>();
  const cleanAdmin = cleanMemberName(adminName).toLowerCase();
  if (cleanAdmin.length > 0) {
    seen.add(cleanAdmin);
  }
  const out: string[] = [];
  for (const part of raw.split(/[,;\r\n]+/)) {
    if (out.length >= maxExtra) {
      break;
    }
    const clean = cleanMemberName(part);
    if (clean.length === 0) {
      continue;
    }
    const key = clean.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function compareEventsChronological(left: GameEvent, right: GameEvent): number {
  const diff = Date.parse(left.createdAt) - Date.parse(right.createdAt);
  if (Number.isFinite(diff) && diff !== 0) {
    return diff;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/**
 * Projektion der Gruppen-Mitglieder (1 Admin + bis zu 11 Mitglieder = max. 12 aktiv).
 * Ohne explizite `MemberAdded`-Ereignisse werden bestehende Bestands-Gruppen dynamisch
 * aus den vorhandenen `personId`s in chronologischer Reihenfolge abgeleitet (erster Eintrag = Admin),
 * damit ältere Drive-Dateien auch ohne Klarnamen im Quellcode unverändert weiterlaufen.
 * Bei leerem Log gilt das neutrale `DEFAULT_ROSTER`.
 */
export function rosterOf(events: readonly GameEvent[]): readonly Member[] {
  const memberEvents = events
    .filter((event) => event.payload.type === "MemberAdded" || event.payload.type === "MemberUpdated")
    .slice()
    .sort(compareEventsChronological);

  const hasExplicitAdd = memberEvents.some((event) => event.payload.type === "MemberAdded");
  let list: Member[];
  if (hasExplicitAdd) {
    list = [];
  } else if (events.length > 0) {
    const ordered = events.slice().sort(compareEventsChronological);
    const seen = new Set<string>();
    const derived: Member[] = [];
    for (const event of ordered) {
      if (derived.length >= MAX_MEMBERS) {
        break;
      }
      if (!PERSON_ID_PATTERN.test(event.personId) || seen.has(event.personId)) {
        continue;
      }
      seen.add(event.personId);
      derived.push({
        id: event.personId,
        name: event.personId,
        role: derived.length === 0 ? "admin" : "member",
        archived: false,
      });
    }
    list = derived.length > 0 ? derived : DEFAULT_ROSTER.map((entry) => ({ ...entry }));
  } else {
    list = DEFAULT_ROSTER.map((entry) => ({ ...entry }));
  }

  const indexById = new Map<string, number>();
  list.forEach((entry, index) => indexById.set(entry.id, index));
  let explicitAdminSet = !hasExplicitAdd;

  for (const event of memberEvents) {
    if (event.payload.type === "MemberAdded") {
      const { memberId, role } = event.payload;
      const name = cleanMemberName(event.payload.name);
      if (!PERSON_ID_PATTERN.test(memberId) || name.length === 0 || indexById.has(memberId)) {
        continue;
      }
      const activeCount = list.filter((entry) => !entry.archived).length;
      if (activeCount >= MAX_MEMBERS) {
        continue;
      }
      let effectiveRole: MemberRole = "member";
      if (role === "admin" && !explicitAdminSet) {
        // Falls zuvor ein Nicht-Admin als vorläufiger Fallback gesetzt war, übernimmt der explizite Admin.
        for (let i = 0; i < list.length; i += 1) {
          if (list[i]?.role === "admin") {
            list[i] = { ...list[i], role: "member" };
          }
        }
        effectiveRole = "admin";
        explicitAdminSet = true;
      } else if (list.length === 0) {
        effectiveRole = "admin";
      }
      indexById.set(memberId, list.length);
      list.push({ id: memberId, name, role: effectiveRole, archived: false });
    } else if (event.payload.type === "MemberUpdated") {
      const idx = indexById.get(event.payload.memberId);
      if (idx === undefined) {
        continue;
      }
      const current = list[idx];
      if (!current) {
        continue;
      }
      const name = cleanMemberName(event.payload.name) || current.name;
      let archived = event.payload.archived;
      if (archived && current.role === "admin") {
        // Der Admin kann nicht archiviert werden.
        archived = false;
      }
      if (!archived && current.archived) {
        const activeCount = list.filter((entry) => !entry.archived).length;
        if (activeCount >= MAX_MEMBERS) {
          archived = true;
        }
      }
      list[idx] = { ...current, name, archived };
    }
  }

  // Abwärtskompatibilität: falls Events für nicht gelistete Bestands-IDs existieren, bleiben sie sichtbar.
  if (hasExplicitAdd) {
    const orderedLogs = events
      .filter((event) => event.payload.type === "ExerciseLogged")
      .slice()
      .sort(compareEventsChronological);
    for (const event of orderedLogs) {
      const legacy = event.personId;
      if (!PERSON_ID_PATTERN.test(legacy) || indexById.has(legacy)) {
        continue;
      }
      const activeCount = list.filter((entry) => !entry.archived).length;
      if (activeCount >= MAX_MEMBERS) {
        break;
      }
      indexById.set(legacy, list.length);
      list.push({
        id: legacy,
        name: legacy,
        role: !list.some((m) => m.role === "admin") ? "admin" : "member",
        archived: false,
      });
    }
  }

  return list.length > 0 ? list : DEFAULT_ROSTER;
}

export function activeMembers(events: readonly GameEvent[]): readonly Member[] {
  return rosterOf(events).filter((entry) => !entry.archived);
}

export function memberById(events: readonly GameEvent[], personId: PersonId): Member | undefined {
  return rosterOf(events).find((entry) => entry.id === personId);
}

export function memberName(events: readonly GameEvent[], personId: PersonId): string {
  return memberById(events, personId)?.name ?? personId;
}

export function isAdminMember(events: readonly GameEvent[], personId: PersonId): boolean {
  const found = memberById(events, personId);
  if (found) {
    return found.role === "admin";
  }
  return rosterOf(events)[0]?.id === personId;
}

export function canAddMember(events: readonly GameEvent[]): boolean {
  return activeMembers(events).length < MAX_MEMBERS;
}
