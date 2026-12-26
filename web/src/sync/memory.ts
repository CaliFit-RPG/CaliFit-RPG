import { canonicalJson, textField, type JsonObject } from "./json";

export type AppendResult = "added" | "same" | "conflict";

export type LocalState = "pending" | "confirmed" | "conflict";

export type StoredEvent = {
  id: string;
  canonical: string;
  json: JsonObject;
  seq: number | null;
  state: LocalState;
};

export interface LocalEventStore {
  upsertPending(event: JsonObject): Promise<AppendResult>;
  markConflict(id: string): Promise<void>;
  confirm(ids: readonly string[]): Promise<void>;
  outbound(): Promise<JsonObject[]>;
  appendRemote(seq: number, event: JsonObject): Promise<AppendResult>;
  appendRemoteBatch?(items: readonly { seq: number; event: JsonObject }[]): Promise<{ conflict: boolean; lastSeq: number }>;
  cursor(): Promise<number>;
  setCursor(seq: number): Promise<void>;
  snapshot(): Promise<StoredEvent[]>;
  /** personId null leert alle Einträge. Cursor wird 0. true, wenn etwas weg war. */
  forget(personId: string | null): Promise<boolean>;
}

export class MemoryEventStore implements LocalEventStore {
  private readonly events = new Map<string, StoredEvent>();
  private cursorValue = 0;

  upsertPending(event: JsonObject): Promise<AppendResult> {
    return Promise.resolve(this.put(event, null, "pending"));
  }

  markConflict(id: string): Promise<void> {
    const current = this.events.get(id);
    if (current) {
      this.events.set(id, { ...current, state: "conflict" });
    }
    return Promise.resolve();
  }

  confirm(ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      const current = this.events.get(id);
      if (current && current.state !== "conflict") {
        this.events.set(id, { ...current, state: "confirmed" });
      }
    }
    return Promise.resolve();
  }

  outbound(): Promise<JsonObject[]> {
    const pending = [...this.events.values()].filter((event) => event.state === "pending").map((event) => event.json);
    return Promise.resolve(pending);
  }

  appendRemote(seq: number, event: JsonObject): Promise<AppendResult> {
    return Promise.resolve(this.put(event, seq, "confirmed"));
  }

  cursor(): Promise<number> {
    return Promise.resolve(this.cursorValue);
  }

  setCursor(seq: number): Promise<void> {
    if (seq > this.cursorValue) {
      this.cursorValue = seq;
    }
    return Promise.resolve();
  }

  snapshot(): Promise<StoredEvent[]> {
    return Promise.resolve([...this.events.values()]);
  }

  forget(personId: string | null): Promise<boolean> {
    let discarded = this.cursorValue > 0;
    for (const [id, event] of this.events) {
      const owner = textField(event.json, "personId");
      if (personId === null || owner === personId) {
        this.events.delete(id);
        discarded = true;
      }
    }
    this.cursorValue = 0;
    return Promise.resolve(discarded);
  }

  private put(event: JsonObject, seq: number | null, state: LocalState): AppendResult {
    const id = textField(event, "id");
    if (id === null) {
      return "conflict";
    }
    const canonical = canonicalJson(event);
    const current = this.events.get(id);
    if (current) {
      if (current.canonical !== canonical) {
        return "conflict";
      }
      const nextState = current.state === "conflict" ? "conflict" : state;
      this.events.set(id, { ...current, seq: current.seq ?? seq, state: nextState });
      return "same";
    }
    this.events.set(id, { id, canonical, json: event, seq, state });
    return "added";
  }
}

export interface HealthMemo {
  day(): Promise<number | null>;
  minimum(): Promise<string | null>;
  remember(day: number, minimum: string): Promise<void>;
}

export class MemoryHealthMemo implements HealthMemo {
  private dayValue: number | null = null;
  private minimumValue: string | null = null;

  day(): Promise<number | null> {
    return Promise.resolve(this.dayValue);
  }

  minimum(): Promise<string | null> {
    return Promise.resolve(this.minimumValue);
  }

  remember(day: number, minimum: string): Promise<void> {
    this.dayValue = day;
    this.minimumValue = minimum;
    return Promise.resolve();
  }
}

export interface DailyLimitStore {
  blockedUntilMs(): Promise<number>;
  blockUntil(epochMs: number): Promise<void>;
}

export class MemoryDailyLimit implements DailyLimitStore {
  private untilMs = 0;

  blockedUntilMs(): Promise<number> {
    return Promise.resolve(this.untilMs);
  }

  blockUntil(epochMs: number): Promise<void> {
    this.untilMs = epochMs;
    return Promise.resolve();
  }
}

/** Absolute Frist aus retryAfterMs. Getrennt vom Tageslimit, damit 429 nicht bis Mitternacht sperrt. */
export interface RetryHoldStore {
  heldUntilMs(): Promise<number>;
  holdUntil(epochMs: number): Promise<void>;
}

export class MemoryRetryHold implements RetryHoldStore {
  private untilMs = 0;

  heldUntilMs(): Promise<number> {
    return Promise.resolve(this.untilMs);
  }

  holdUntil(epochMs: number): Promise<void> {
    this.untilMs = epochMs;
    return Promise.resolve();
  }
}

export interface EpochStore {
  current(): Promise<number | null>;
  remember(epoch: number): Promise<void>;
}

export class MemoryEpoch implements EpochStore {
  value: number | null = null;

  current(): Promise<number | null> {
    return Promise.resolve(this.value);
  }

  remember(epoch: number): Promise<void> {
    this.value = epoch;
    return Promise.resolve();
  }
}

export interface NoticeStore {
  set(text: string): Promise<void>;
}

export class MemoryNotice implements NoticeStore {
  text: string | null = null;

  set(text: string): Promise<void> {
    this.text = text;
    return Promise.resolve();
  }
}

export interface TokenStore {
  familyToken: string;
  pendingFamilyToken: string;
  adminToken: string;
  deviceId: string;
  personId: string;
  multiKeyCommits: number;
  activatePendingFamilyToken(): void;
}

export class MemoryTokenStore implements TokenStore {
  multiKeyCommits = 0;

  constructor(
    public familyToken = "",
    public pendingFamilyToken = "",
    public adminToken = "",
    public deviceId = "",
    public personId = "",
  ) {}

  activatePendingFamilyToken(): void {
    const pending = this.pendingFamilyToken;
    if (pending.length === 0) {
      throw new Error("kein pending");
    }
    this.familyToken = pending;
    this.pendingFamilyToken = "";
    this.multiKeyCommits += 1;
  }
}
