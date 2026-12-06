/**
 * Signed, stateless session tokens (HMAC-SHA256 over a small JSON payload).
 * Uses Web Crypto only, so it runs both in proxy.ts and in server code.
 *
 * Rotating AUTH_SECRET invalidates every existing session (= "log everyone out").
 */
export const SESSION_COOKIE = "tt_session";
export const SESSION_MAX_AGE = 12 * 60 * 60; // seconds

type Payload = { u: string; iat: number; exp: number };

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let keyPromise: Promise<CryptoKey> | null = null;
let keyFor: string | undefined;

function getKey(): Promise<CryptoKey> | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) return null; // fail closed: no secret, no sessions
  if (!keyPromise || keyFor !== secret) {
    keyFor = secret;
    keyPromise = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  }
  return keyPromise;
}

export async function createSessionToken(username: string): Promise<string> {
  const key = getKey();
  if (!key) throw new Error("AUTH_SECRET is missing or shorter than 32 characters");
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(enc.encode(JSON.stringify({ u: username, iat: now, exp: now + SESSION_MAX_AGE } satisfies Payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key, enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** Returns the username for a valid, unexpired token, otherwise null. */
export async function verifySessionToken(token: string | undefined): Promise<string | null> {
  if (!token || token.length > 1024) return null;
  const key = getKey();
  if (!key) return null;
  const dot = token.indexOf(".");
  if (dot < 1 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  try {
    // subtle.verify compares in constant time.
    const ok = await crypto.subtle.verify("HMAC", await key, fromB64url(token.slice(dot + 1)), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Payload;
    if (typeof p.u !== "string" || typeof p.exp !== "number") return null;
    if (p.exp <= Math.floor(Date.now() / 1000)) return null;
    if (p.u !== process.env.ADMIN_USERNAME) return null; // username changed → old sessions die
    return p.u;
  } catch {
    return null;
  }
}
