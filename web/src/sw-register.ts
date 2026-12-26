const SHELL_CACHE_PREFIX = "califit-shell-";

export async function readShellRevision(): Promise<string | null> {
  const storage = (globalThis as unknown as { caches?: CacheStorage }).caches;
  if (!storage) {
    return null;
  }
  const keys = await storage.keys();
  const shells = keys.filter((key) => key.startsWith(SHELL_CACHE_PREFIX)).sort();
  const newest = shells.at(-1);
  if (!newest) {
    return null;
  }
  const revision = newest.slice(SHELL_CACHE_PREFIX.length);
  return revision.length > 0 ? revision : null;
}

function browserNavigator(): Navigator | undefined {
  return (globalThis as unknown as { navigator?: Navigator }).navigator;
}

function browserWindow(): Window {
  return globalThis as unknown as Window;
}

export async function requestServiceWorkerUpdate(): Promise<void> {
  const nav = browserNavigator();
  if (!nav || !("serviceWorker" in nav)) {
    return;
  }
  const registration = await nav.serviceWorker.getRegistration();
  await registration?.update();
}

const boundContainers = new WeakSet<object>();

export async function registerServiceWorker(): Promise<void> {
  const nav = browserNavigator();
  if (!nav || !("serviceWorker" in nav)) {
    return;
  }
  const container = nav.serviceWorker as unknown as object;
  if (boundContainers.has(container)) {
    return;
  }
  boundContainers.add(container);

  const notifyUpdate = (revision: string | null): void => {
    browserWindow().dispatchEvent(new CustomEvent("califit:update-available", { detail: { revision } }));
  };

  let sawController = Boolean(nav.serviceWorker.controller);

  nav.serviceWorker.addEventListener("controllerchange", () => {
    if (sawController) {
      notifyUpdate(null);
    } else {
      sawController = true;
    }
  });

  nav.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as { type?: string; revision?: string } | null;
    if (data?.type === "califit:update") {
      notifyUpdate(typeof data.revision === "string" && data.revision.length > 0 ? data.revision : null);
    }
  });

  try {
    const reg = await nav.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    await nav.serviceWorker.ready;
    if (nav.serviceWorker.controller) {
      sawController = true;
    }
    let lastCheck = Date.now();
    void reg.update().catch(() => undefined);
    const doc = (globalThis as unknown as { document?: Document }).document;
    doc?.addEventListener("visibilitychange", () => {
      if (doc.visibilityState !== "visible") {
        return;
      }
      const now = Date.now();
      if (now - lastCheck < 60_000) {
        return;
      }
      lastCheck = now;
      void reg.update().catch(() => undefined);
    });
  } catch {
    // W0: no telemetry; registration failure is non-fatal for shell
  }
}