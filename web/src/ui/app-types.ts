import { ATTRIBUTE_ORDER, today, type GameEvent, type LookChoice, type PersonId } from "../engine";
import type { Snapshot, StoreOptions } from "../store";
import { defaultChoice, needsHero, type HeroTab } from "./hero-screen-model";
import type { BandItemId } from "./band-icon";
import { AUTO_RELOAD_MARK } from "./sync-warn";

export type BandPage = "character" | "gear" | "skills" | "quests";
export type Page = BandPage | "board" | "profile" | "members" | "about" | "export" | "sync" | "reset" | "correct" | "requests";
export type Destination = Page | "capture";
export type BandId = BandItemId;

export type Phase =
  | { kind: "loading" }
  | { kind: "failed"; detail?: string }
  | { kind: "setup-failed"; message: string }
  | { kind: "who" }
  | {
      kind: "home";
      person: PersonId;
      events: readonly GameEvent[];
      deviceId: string;
      page: Page;
      anchor: BandPage;
      capture: boolean;
      reward: string | null;
      exportText: string;
      levelUp: boolean;
    }
  | {
      kind: "hero";
      person: PersonId;
      events: readonly GameEvent[];
      deviceId: string;
      draft: LookChoice;
      tab: HeroTab;
      moment: boolean;
    }
  | {
      kind: "request";
      credential: string;
      person: PersonId | null;
      hint: string | null;
      dropLocal: boolean;
    }
  | {
      kind: "waiting";
      credential: string;
      requestId: string;
      person: PersonId;
      deviceId: string;
      dropLocal: boolean;
    };

export type InstallPrompt = Event & { prompt: () => Promise<void> };
export type Access = { family: string; pending: string; admin: boolean };

export const ATTRIBUTES = ATTRIBUTE_ORDER;

export const SPORT_EVENT_TYPES = new Set<string>([
  "ExerciseLogged",
  "EntryVoided",
  "EntryCorrected",
  "PointAllocated",
  "PointsReset",
  "LookChosen",
  "MemberAdded",
  "MemberUpdated",
]);

export function sameEventList(prev: readonly GameEvent[], next: readonly GameEvent[]): boolean {
  if (prev.length !== next.length) {
    return false;
  }
  for (let i = 0; i < prev.length; i += 1) {
    if (prev[i]?.id !== next[i]?.id) {
      return false;
    }
  }
  return true;
}

export function sameIds(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) {
    return false;
  }
  for (const id of left) {
    if (!right.has(id)) {
      return false;
    }
  }
  return true;
}

export function bootOptions(): StoreOptions {
  const host = window.location.hostname;
  const allowFaultParams = import.meta.env.DEV || host === "localhost" || host === "127.0.0.1";
  if (!allowFaultParams) {
    return { readDelayMs: 0, failReads: 0 };
  }
  const params = new URLSearchParams(window.location.search);
  const delay = Number(params.get("delay") ?? "0");
  const fail = Number(params.get("fail") ?? "0");
  return {
    readDelayMs: Number.isFinite(delay) && delay > 0 ? Math.min(5_000, delay) : 0,
    failReads: Number.isFinite(fail) && fail > 0 ? Math.min(5, Math.trunc(fail)) : 0,
  };
}

export async function readPersisted(): Promise<boolean> {
  const storage = navigator.storage;
  if (typeof storage?.persisted !== "function") {
    return false;
  }
  try {
    return await storage.persisted();
  } catch {
    return false;
  }
}

export function bandCurrent(capture: boolean, page: Page): BandId | null {
  if (capture) {
    return "capture";
  }
  if (page === "character" || page === "gear" || page === "skills" || page === "quests" || page === "board") {
    return page;
  }
  return null;
}

export function phaseFor(snap: Snapshot, current: Phase, nowMs: number): Phase {
  if (current.kind === "request" || current.kind === "waiting") {
    return current;
  }
  if (snap.personId === null) {
    return { kind: "who" };
  }
  const person = snap.personId;
  const day = today({ now: () => nowMs });
  if (current.kind === "hero" && current.person === person && (current.moment || needsHero(snap.events, person, day))) {
    return { ...current, events: snap.events, deviceId: snap.deviceId };
  }
  return {
    kind: "home",
    person,
    events: snap.events,
    deviceId: snap.deviceId,
    page: current.kind === "home" ? current.page : "character",
    anchor: current.kind === "home" ? current.anchor : "character",
    capture: current.kind === "home" ? current.capture : false,
    reward: current.kind === "home" ? current.reward : null,
    exportText: current.kind === "home" ? current.exportText : "",
    levelUp: current.kind === "home" ? current.levelUp : false,
  };
}

/** Dialog, wenn diese Person noch kein Aussehen hat. */
export function openHero(snap: Snapshot, nowMs: number): Phase {
  const person = snap.personId;
  if (person !== null && needsHero(snap.events, person, today({ now: () => nowMs }))) {
    return {
      kind: "hero",
      person,
      events: snap.events,
      deviceId: snap.deviceId,
      draft: defaultChoice(person),
      tab: "haar",
      moment: false,
    };
  }
  return phaseFor(snap, { kind: "loading" }, nowMs);
}

export function readReloadMark(): string | null {
  try {
    return sessionStorage.getItem(AUTO_RELOAD_MARK);
  } catch {
    return null;
  }
}

export function bootStepLabel(step: string): string {
  switch (step) {
    case "open-db":
      return "Datenbank öffnen …";
    case "read-db":
      return "Spielstand lesen …";
    case "parse":
      return "Spielstand vorbereiten …";
    case "retry":
      return "Zweiter Versuch …";
    default:
      return "Wird geladen …";
  }
}

export function formatBootFailure(input: {
  readonly version: string;
  readonly step: string;
  readonly error: unknown;
  readonly elapsedMs: number;
  readonly heldLocks?: readonly string[];
}): string {
  const raw =
    input.error instanceof Error
      ? input.error.message || input.error.name
      : typeof input.error === "string"
        ? input.error
        : "unknown";
  const reason = (raw.trim().length > 0 ? raw.trim() : "unknown").slice(0, 48);
  const secs = (Math.max(0, input.elapsedMs) / 1000).toFixed(1).replace(".", ",");
  const base = `v${input.version} · ${input.step} · ${reason} (${secs} s)`;
  const locks = input.heldLocks?.filter((l) => l.length > 0) ?? [];
  return locks.length > 0 ? `${base} · Lock: ${locks.join(", ")}` : base;
}
