export const GOOGLE_CLIENT_ID = "califit-test.apps.googleusercontent.com";

export async function installGoogleCerts(): Promise<{
  token: (claims?: Record<string, unknown>) => Promise<string>;
  restore: () => void;
}> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const previous = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ keys: [{ ...jwk, kid: "kid-1", alg: "RS256" }] }), {
      status: 200,
      headers: { "cache-control": "public, max-age=3600" },
    });
  return {
    restore() {
      globalThis.fetch = previous;
    },
    token(claims = {}) {
      return signRs256(pair.privateKey, claims);
    },
  };
}

async function signRs256(key: CryptoKey, claims: Record<string, unknown>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid: "kid-1" })));
  const payload = base64url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: "https://accounts.google.com",
        aud: GOOGLE_CLIENT_ID,
        iat: now,
        exp: now + 600,
        sub: "sub-lina",
        ...claims,
      }),
    ),
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, key, new TextEncoder().encode(`${header}.${payload}`)),
  );
  return `${header}.${payload}.${base64url(signature)}`;
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
