/** Navigationsanfragen holen die Startseite zuerst vom Netz. */
export const NAV_TIMEOUT_MS = 3_000;

export function isShellNavigation(mode: string, pathname: string): boolean {
  return mode === "navigate" || pathname === "/";
}

export function isUncachedApi(pathname: string): boolean {
  return pathname.startsWith("/v1/");
}
