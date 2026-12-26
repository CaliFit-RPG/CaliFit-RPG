/** Must match web/public/_headers (shell route). */
export const EXPECTED_CSP =
  "default-src 'self'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** An Dritte nur der Origin, nie Pfad oder Query. Muss zu _headers passen. */
export const EXPECTED_REFERRER = "strict-origin-when-cross-origin";
