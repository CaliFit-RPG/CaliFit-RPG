/** DOM-free game rules land here (W1+). Graphics may use Canvas/WebGL later without relaxing script CSP. */

export const ENGINE_ID = "califit-engine-w0";

/**
 * Öffentliche Schnittstelle für P3b (Bildschirme).
 * `project(events, today)` liefert je Familienperson die Projektion und die Bestenlisten-Zeile.
 * `today` ist ein Berliner Kalendertag `YYYY-MM-DD` (Europe/Berlin).
 * `board(...).periods` ist Woche (Mo–So), Monat, Jahr und All-Time in Zehnteln; `periods.all` = `lifetimeTenths`.
 * `board(...).dayTenths` sind sieben Werte Mo–So der laufenden Woche.
 * `preview(...)` ist die Differenz einer hypothetischen Buchung, inklusive Deckel und Pool.
 * `displayXp(tenths)` rundet Zehntel kaufmännisch auf ganze XP (93,5 → 94).
 * `ATTRIBUTE_WEIGHTS` verteilt die Basis: Plank je 25 Hundertstel auf alle vier Eigenschaften, Joggen 100 auf Ausdauer.
 * `classifyEventJson` legt unbekannte Übungen als `pending` beiseite, statt sie zu verwerfen.
 */

export type {
  Attribute,
  AttributeScore,
  AttributeWeights,
  BoardLine,
  CharacterView,
  Exercise,
  ExercisePreview,
  ExerciseRecord,
  FamilyProjection,
  GameEvent,
  LookChoice,
  Member,
  MemberRole,
  Payload,
  Sex,
  PeriodTenths,
  PersonId,
  PersonProjection,
  SeriesState,
} from "./types";

export { ATTRIBUTE_ORDER, ATTRIBUTE_WEIGHTS, CHARM_IDS, EXERCISE_ORDER, EXERCISES, FAMILY_IDS, MAX_MEMBERS, PERSON_ID_PATTERN, isFamilyId } from "./types";
export type { CharmId } from "./types";
export { DEFAULT_ROSTER, activeMembers, canAddMember, cleanMemberName, isAdminMember, memberById, memberName, parseExtraMemberNames, rosterOf } from "./roster";
export type { Clock } from "./time";
export { berlinDate, instantString, plusDays, today } from "./time";
export { KNOWN_PASSIVE_SKILL_IDS, KNOWN_SKILL_IDS, canonicalEventJson, classifyEventJson, classifyStrictEventJson, parseEventJson, parseStrictEventJson, type IncomingEvent } from "./json";
export { isUlid, newUlid } from "./ulid";
export { board, chosenLook, leveledUp, lifeTotal, preview, project, projectMember, projectPerson, sportTotals, type AmountPeriods } from "./project";
export { displayXp, encodeExerciseAmount, isQualifyingSet, normalizedAmount, roundJogMinutes } from "./mechanics";
export { CORRECTION_DAYS, envelopeAccepted, livingEntries, type LivingEntry } from "./entries";
