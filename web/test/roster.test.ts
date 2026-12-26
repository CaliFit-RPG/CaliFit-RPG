import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROSTER,
  MAX_MEMBERS,
  activeMembers,
  canAddMember,
  canonicalEventJson,
  isAdminMember,
  memberName,
  parseEventJson,
  project,
  rosterOf,
  type GameEvent,
} from "../src/engine";
import { exerciseEvent, memberAddedEvent, memberUpdatedEvent } from "../src/ui/journal";
import { hashPin, isValidPin, verifyPin } from "../src/ui/pin";

describe("dynamische Gruppe (1 Admin + bis zu 11 Mitglieder)", () => {
  it("behält bei leerem Log die 4 neutralen Standard-Profile", () => {
    const roster = rosterOf([]);
    expect(roster.map((m) => m.id)).toEqual(DEFAULT_ROSTER.map((m) => m.id));
    expect(roster.map((m) => m.id)).toEqual(["Held1", "Held2", "Held3", "Held4"]);
    expect(isAdminMember([], "Held1")).toBe(true);
    expect(isAdminMember([], "Held2")).toBe(false);
    expect(canAddMember([])).toBe(true);
  });

  it("leitet Bestands-Gruppen ohne MemberAdded dynamisch aus den Events ab (Zero-Breakage)", () => {
    const base = Date.parse("2026-12-08T16:33:24Z");
    const legacyEvents: GameEvent[] = [
      exerciseEvent({ personId: "Held1", deviceId: "d1", exercise: "PUSHUP", amount: 10, localDate: "2026-12-08", nowMs: base }),
      exerciseEvent({ personId: "Held3", deviceId: "d1", exercise: "SQUAT", amount: 15, localDate: "2026-12-08", nowMs: base + 1000 }),
      exerciseEvent({ personId: "Held4", deviceId: "d1", exercise: "SITUP", amount: 10, localDate: "2026-12-08", nowMs: base + 2000 }),
      exerciseEvent({ personId: "Held2", deviceId: "d1", exercise: "PLANK", amount: 30, localDate: "2026-12-08", nowMs: base + 3000 }),
    ];
    const roster = rosterOf(legacyEvents);
    expect(roster.map((m) => m.id)).toEqual(["Held1", "Held3", "Held4", "Held2"]);
    expect(isAdminMember(legacyEvents, "Held1")).toBe(true);
    expect(isAdminMember(legacyEvents, "Held3")).toBe(false);
    expect(isAdminMember(legacyEvents, "Held4")).toBe(false);
    expect(isAdminMember(legacyEvents, "Held2")).toBe(false);
    const family = project(legacyEvents, "2026-12-08");
    expect(family.Held1?.view.lifetimeTenths).toBeGreaterThan(0);
    expect(family.Held2?.view.lifetimeTenths).toBeGreaterThan(0);
  });

  it("parst optionale weitere Mitglieder im Onboarding sauber (Trim, Dedup, Max-11-Cap)", async () => {
    const { parseExtraMemberNames } = await import("../src/engine");
    const { defaultChoice } = await import("../src/ui/hero-screen-model");
    expect(parseExtraMemberNames("  Alex , sam; ALEX\nMia, ,  Ben ", "Alex")).toEqual(["sam", "Mia", "Ben"]);
    const many = Array.from({ length: 20 }, (_, i) => `Mitglied${i + 1}`).join(", ");
    expect(parseExtraMemberNames(many, "Admin")).toHaveLength(MAX_MEMBERS - 1);
    expect(() => defaultChoice("m_custom99")).not.toThrow();
    expect(() => defaultChoice("Held1")).not.toThrow();
  });

  it("erlaubt 1 Admin + 11 Mitglieder (max 12 aktiv) und blockiert das 13. Mitglied", () => {
    const events: GameEvent[] = [];
    const base = Date.parse("2026-05-01T10:00:00Z");
    events.push(
      memberAddedEvent({
        personId: "admin1",
        deviceId: "dev1",
        memberId: "admin1",
        name: "Alex",
        role: "admin",
        nowMs: base,
      }),
    );
    for (let i = 1; i <= 12; i++) {
      events.push(
        memberAddedEvent({
          personId: "admin1",
          deviceId: "dev1",
          memberId: `user_${i}`,
          name: `Freund ${i}`,
          role: "member",
          nowMs: base + i * 1000,
        }),
      );
    }

    const active = activeMembers(events);
    expect(active).toHaveLength(MAX_MEMBERS);
    expect(active[0]).toEqual({ id: "admin1", name: "Alex", role: "admin", archived: false });
    expect(active.some((m) => m.id === "user_11")).toBe(true);
    expect(active.some((m) => m.id === "user_12")).toBe(false);
    expect(canAddMember(events)).toBe(false);
  });

  it("unterstützt Umbenennen, Archivieren, Wiederherstellen und schützt den Admin", () => {
    const base = Date.parse("2026-05-01T10:00:00Z");
    const events: GameEvent[] = [
      memberAddedEvent({ personId: "adm", deviceId: "d1", memberId: "adm", name: "Sarah", role: "admin", nowMs: base }),
      memberAddedEvent({ personId: "adm", deviceId: "d1", memberId: "u1", name: "Ben", role: "member", nowMs: base + 1000 }),
      // Versuch Admin zu archivieren -> wird ignoriert, Name wird übernommen
      memberUpdatedEvent({ personId: "adm", deviceId: "d1", memberId: "adm", name: "Sarah M.", archived: true, nowMs: base + 2000 }),
      // Mitglied umbenennen & archivieren
      memberUpdatedEvent({ personId: "adm", deviceId: "d1", memberId: "u1", name: "Benni", archived: true, nowMs: base + 3000 }),
    ];

    expect(memberName(events, "adm")).toBe("Sarah M.");
    expect(isAdminMember(events, "adm")).toBe(true);
    expect(activeMembers(events).map((m) => m.id)).toEqual(["adm"]);
    expect(rosterOf(events).find((m) => m.id === "u1")).toEqual({ id: "u1", name: "Benni", role: "member", archived: true });

    // Wiederherstellen
    events.push(
      memberUpdatedEvent({ personId: "adm", deviceId: "d1", memberId: "u1", name: "Benni", archived: false, nowMs: base + 4000 }),
    );
    expect(activeMembers(events).map((m) => m.id)).toEqual(["adm", "u1"]);
  });

  it("projiziert Übungen und kanonisches JSON für beliebige dynamische Mitglieder", () => {
    const base = Date.parse("2026-05-02T12:00:00Z");
    const added = memberAddedEvent({ personId: "m_clara", deviceId: "d1", memberId: "m_clara", name: "Clara", role: "admin", nowMs: base });
    const updated = memberUpdatedEvent({ personId: "m_clara", deviceId: "d1", memberId: "m_clara", name: "Clara K.", archived: false, nowMs: base + 1000 });
    const workout = exerciseEvent({ personId: "m_clara", deviceId: "d1", exercise: "PUSHUP", amount: 20, localDate: "2026-05-02", nowMs: base + 2000 });

    const roundtripped = [added, updated, workout].map((ev) => parseEventJson(canonicalEventJson(ev))!);
    expect(roundtripped.every(Boolean)).toBe(true);

    const family = project(roundtripped, "2026-05-02");
    expect(family.m_clara).toBeDefined();
    expect(family.m_clara.view.lifetimeTenths).toBeGreaterThan(0);
    expect(memberName(roundtripped, "m_clara")).toBe("Clara K.");
  });

  it("prüft und hasht 4-stellige Geräte-PINs", async () => {
    expect(isValidPin("1234")).toBe(true);
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("abcd")).toBe(false);

    const hashed = await hashPin("4829");
    expect(await verifyPin("4829", hashed)).toBe(true);
    expect(await verifyPin("0000", hashed)).toBe(false);
  });
});
