/** Must match web/public/_headers (shell route). */
export const EXPECTED_CSP =
  "default-src 'self'; object-src 'none'; script-src 'self' https://accounts.google.com/gsi/client https://apis.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: https://*.gstatic.com https://*.googleusercontent.com; connect-src 'self' https://accounts.google.com/gsi/ https://apis.google.com https://www.googleapis.com; frame-src https://accounts.google.com/gsi/ https://docs.google.com https://apis.google.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** An Dritte nur der Origin, nie Pfad oder Query. Muss zu _headers passen. */
export const EXPECTED_REFERRER = "strict-origin-when-cross-origin";
