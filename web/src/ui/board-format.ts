const SPACE = "\u00a0";

/** Ganze Zahl. Ab 10 000 mit k oder Mio, abgeschnitten, nicht gerundet. */
export function formatCount(value: number): string {
  if (!Number.isFinite(value) || value < 0) {
    return "0";
  }
  const whole = Math.trunc(value);
  if (whole < 10_000) {
    return String(whole);
  }
  if (whole < 100_000) {
    const scaled = Math.trunc(whole / 100);
    const major = Math.trunc(scaled / 10);
    const minor = scaled % 10;
    return minor === 0 ? `${major}k` : `${major},${minor}k`;
  }
  if (whole < 1_000_000) {
    return `${Math.trunc(whole / 1_000)}k`;
  }
  if (whole < 10_000_000) {
    const scaled = Math.trunc(whole / 100_000);
    const major = Math.trunc(scaled / 10);
    const minor = scaled % 10;
    return minor === 0 ? `${major}${SPACE}Mio` : `${major},${minor}${SPACE}Mio`;
  }
  return `${Math.trunc(whole / 1_000_000)}${SPACE}Mio`;
}

/** Plank für die Liste: m:ss, ab 100 Minuten h:mmh, ab 100 Stunden kompakt in Stunden. */
export function formatBoardPlank(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const safe = Math.trunc(seconds);
  if (safe >= 100 * 3_600) {
    return `${formatCount(Math.trunc(safe / 3_600))}h`;
  }
  if (safe >= 100 * 60) {
    const minutes = Math.trunc(safe / 60);
    return `${Math.trunc(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}h`;
  }
  return `${Math.trunc(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** Joggen für die Liste: Minuten oder m:ss, ab 100 Minuten h:mmh, ab 100 Stunden kompakt in Stunden. */
export function formatBoardJog(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) {
    return "0m";
  }
  const totalSec = Math.max(0, Math.round(minutes * 60));
  const wholeMin = Math.trunc(totalSec / 60);
  const restSec = totalSec % 60;
  if (wholeMin >= 100 * 60) {
    return `${formatCount(Math.trunc(wholeMin / 60))}h`;
  }
  if (wholeMin >= 100) {
    return `${Math.trunc(wholeMin / 60)}:${String(wholeMin % 60).padStart(2, "0")}h`;
  }
  if (restSec > 0) {
    return `${wholeMin}:${String(restSec).padStart(2, "0")}`;
  }
  return `${wholeMin}m`;
}
