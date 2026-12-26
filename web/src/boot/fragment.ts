type Held = { path: string; fragment: string };

function rootUrl(): string {
  return location.search.length > 0 ? `/${location.search}` : "/";
}

function readFragment(): Held {
  const path = location.pathname;
  const fragment = location.hash.length > 1 ? location.hash.slice(1) : "";
  if (location.hash.length > 0) {
    history.replaceState(null, "", rootUrl());
  }
  return { path, fragment };
}

let held: Held | null = readFragment();

/** Einmal. Der zweite Aufruf ist null. */
export function take(): Held | null {
  const value = held;
  held = null;
  return value;
}

/** Bei hashchange im offenen Fenster: Fragment lesen, Adresse auf / setzen. */
export function takeFromHash(): Held | null {
  if (location.hash.length <= 1) {
    return null;
  }
  const path = location.pathname;
  const fragment = location.hash.slice(1);
  history.replaceState(null, "", rootUrl());
  return { path, fragment };
}