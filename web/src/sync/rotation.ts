import type { ApiResponse, FamilySyncApi } from "./api";
import { STATUS_FEHLER } from "./status";
import { nextSyncDelayMs, serverRetryAfterMs } from "./timing";
import type { TokenStore } from "./memory";

export function canCallAdmin(personId: string): boolean {
  return personId === "Held1";
}

export function encodeFamilyToken(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/**
 * Neuen Familien-Code zuerst nur als pending speichern, dann schicken.
 * Erst eine Antwort 200 macht ihn zum aktiven Token. Bis dahin schickt jeder
 * Wiederholungsversuch denselben pending Code, auch nach einem Neustart.
 * Parallele Aufrufe teilen sich genau einen rotate.
 */
export class FamilyCodeRotation {
  lastSent: string | null = null;
  label = "";
  retryAfterMs = 0;
  joinedWaiters = 0;
  private inflight: Promise<ApiResponse> | null = null;

  constructor(
    private readonly tokens: TokenStore,
    private readonly api: FamilySyncApi,
  ) {}

  renew(random: Uint8Array): Promise<ApiResponse> {
    return this.fly(async () => {
      if (!canCallAdmin(this.tokens.personId)) {
        throw new Error("nur Admin");
      }
      if (this.tokens.pendingFamilyToken.length === 0) {
        if (random.length !== 32) {
          throw new Error("32 Byte");
        }
        this.tokens.pendingFamilyToken = encodeFamilyToken(random);
      }
      return this.dispatch(this.tokens.pendingFamilyToken);
    });
  }

  retry(): Promise<ApiResponse> {
    return this.fly(async () => {
      const pending = this.tokens.pendingFamilyToken;
      const token = pending.length > 0 ? pending : this.tokens.familyToken;
      if (token.length === 0) {
        throw new Error("kein Token");
      }
      return this.dispatch(token);
    });
  }

  private fly(block: () => Promise<ApiResponse>): Promise<ApiResponse> {
    if (this.inflight) {
      this.joinedWaiters += 1;
      return this.inflight.finally(() => {
        this.joinedWaiters -= 1;
      });
    }
    const run = block().finally(() => {
      this.inflight = null;
    });
    this.inflight = run;
    return run;
  }

  private async dispatch(token: string): Promise<ApiResponse> {
    this.lastSent = token;
    const response = await this.api.rotate(token, this.tokens.deviceId);
    if (response.status === 200) {
      if (this.tokens.pendingFamilyToken === token) {
        this.tokens.activatePendingFamilyToken();
      }
      this.label = "";
      this.retryAfterMs = 0;
    } else {
      this.label = STATUS_FEHLER;
      this.retryAfterMs = response.status === 429 ? (serverRetryAfterMs(response) ?? nextSyncDelayMs(0)) : 0;
    }
    return response;
  }
}
