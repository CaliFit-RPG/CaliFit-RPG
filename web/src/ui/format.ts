/**
 * Kompakte Zahlenformatierung für mobile Header, Preise und XP.
 * Bis 9.999 mit Tausenderpunkt (ab 1.000), ab 10.000 kompakt (12,4k / 1,2M / 1Mrd).
 */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) {
    return "0";
  }
  const rounded = Math.round(value);
  const neg = rounded < 0;
  const abs = Math.abs(rounded);
  const prefix = neg ? "−" : "";
  if (abs < 1_000) {
    return `${prefix}${abs}`;
  }
  if (abs < 10_000) {
    const thousands = Math.floor(abs / 1_000);
    const rest = String(abs % 1_000).padStart(3, "0");
    return `${prefix}${thousands}.${rest}`;
  }
  if (abs < 1_000_000) {
    const k = abs / 1_000;
    const text = k >= 100 ? String(Math.floor(k)) : (Math.floor(k * 10) / 10).toFixed(1).replace(".", ",").replace(/,0$/, "");
    return `${prefix}${text}k`;
  }
  if (abs < 1_000_000_000) {
    const m = abs / 1_000_000;
    const text = m >= 100 ? String(Math.floor(m)) : (Math.floor(m * 10) / 10).toFixed(1).replace(".", ",").replace(/,0$/, "");
    return `${prefix}${text}M`;
  }
  const b = abs / 1_000_000_000;
  const text = b >= 100 ? String(Math.floor(b)) : (Math.floor(b * 10) / 10).toFixed(1).replace(".", ",").replace(/,0$/, "");
  return `${prefix}${text}Mrd`;
}

/** Fehlbetrag in Gold, wenn ein Preis noch nicht bezahlbar ist. */
export function formatMissingGold(price: number, gold: number): string | null {
  const diff = Math.ceil(price - gold);
  return diff > 0 ? `noch ${formatCompact(diff)}` : null;
}
