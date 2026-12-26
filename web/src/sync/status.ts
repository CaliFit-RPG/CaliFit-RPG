export const STATUS_SYNCHRON = "synchron";
export const STATUS_NOT_SYNCED = "Noch nicht abgeglichen";
export const STATUS_FEHLER = "Fehler";
export const STATUS_APP_UPDATE = "App aktualisieren";
export const STATUS_APP_UPDATE_LONG = "Bitte die App aktualisieren";
export const STATUS_NEW_CODE = "Neuen Familien-Code scannen";
export const STATUS_SIGN_IN = "Bitte neu anmelden";

export function statusOffline(unsent: number): string {
  return `offline, ${unsent} ungesendet`;
}

/** Kopfzeile: sperrende Texte bleiben, sonst die Warteschlange, sonst der gemerkte Stand. */
export function bannerLabel(stored: string, unsent: number): string {
  if (stored === STATUS_APP_UPDATE || stored === STATUS_NEW_CODE || stored === STATUS_SIGN_IN || stored === STATUS_FEHLER) {
    return stored;
  }
  if (unsent > 0) {
    return statusOffline(unsent);
  }
  if (stored.length > 0) {
    return stored;
  }
  return STATUS_NOT_SYNCED;
}
