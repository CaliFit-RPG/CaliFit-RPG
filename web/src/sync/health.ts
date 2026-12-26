export type HealthFlags = {
  readonly familyJoin: boolean;
  readonly cloudSync: boolean;
  readonly cloudSetupDone: boolean;
  readonly cloudAuthenticated: boolean;
};

export const EMPTY_HEALTH_FLAGS: HealthFlags = {
  familyJoin: false,
  cloudSync: false,
  cloudSetupDone: false,
  cloudAuthenticated: false,
};

export type HealthResult =
  | { readonly ok: true; readonly flags: HealthFlags }
  | { readonly ok: false };

export async function loadHealthFlags(fetchImpl: typeof fetch, timeoutMs = 5_000): Promise<HealthResult> {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const fetchPromise = fetchImpl(
      "/v1/health",
      controller
        ? { method: "GET", signal: controller.signal, cache: "no-store", credentials: "same-origin" }
        : { method: "GET", cache: "no-store", credentials: "same-origin" },
    );
    const response =
      timeoutMs > 0 && Number.isFinite(timeoutMs)
        ? await Promise.race([
            fetchPromise,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => {
                controller?.abort();
                reject(new Error("health_timeout"));
              }, timeoutMs);
            }),
          ])
        : await fetchPromise;
    if (!response.ok) {
      return { ok: false };
    }
    const data = (await response.json()) as {
      familyJoin?: unknown;
      cloudSync?: unknown;
      cloudSetupDone?: unknown;
      cloudAuthenticated?: unknown;
    };
    return {
      ok: true,
      flags: {
        familyJoin: data.familyJoin !== false,
        cloudSync: data.cloudSync === true,
        cloudSetupDone: data.cloudSetupDone === true,
        cloudAuthenticated: data.cloudAuthenticated === true,
      },
    };
  } catch {
    return { ok: false };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}
