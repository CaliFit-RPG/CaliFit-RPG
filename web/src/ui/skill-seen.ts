/** Gesehene, bezahlbare Fähigkeiten auf diesem Gerät. Wird nie geleert. */
export function skillSeenKey(person: string): string {
  return `califit-skill-seen-${person}`;
}

/** Fehlt der Eintrag oder ist er kaputt, ist die Liste leer. */
export function readSkillSeen(person: string): Set<string> {
  try {
    const raw = localStorage.getItem(skillSeenKey(person));
    if (raw === null) {
      return new Set();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return new Set();
    }
    return new Set(parsed.filter((id): id is string => typeof id === "string"));
  } catch {
    return new Set();
  }
}

export function writeSkillSeen(person: string, seen: ReadonlySet<string>): void {
  try {
    localStorage.setItem(skillSeenKey(person), JSON.stringify([...seen]));
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function clearSkillSeen(person: string | null = null): void {
  try {
    if (person !== null) {
      localStorage.removeItem(skillSeenKey(person));
      return;
    }
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key !== null && key.startsWith("califit-skill-seen-")) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore private mode errors
  }
}
