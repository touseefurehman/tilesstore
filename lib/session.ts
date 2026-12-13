/**
 * Signed, stateless session tokens (HMAC-SHA256 over a small JSON payload).
 * Uses Web Crypto only, so it runs both in proxy.ts and in server code.
 *
 * Rotating AUTH_SECRET invalidates every existing session (= "log everyone out").
 */
export const SESSION_COOKIE = "tt_session";
export const SESSION_MAX_AGE = 12 * 60 * 60; // seconds

export type Role = "admin" | "cashier";
/** r: role (missing on sessions made before roles existed = admin). v: the cashier's password version, so a reset or disable ends old sessions. */
// k: "s" = an account from the staff table (admin or cashier); missing = the owner account from the server settings
type Payload = { u: string; r?: Role; v?: number; k?: "s"; iat: number; exp: number };
export type Session = { username: string; role: Role; version: number; staff: boolean };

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

/** `staff`: the account is in the staff table (checked against the database on every request); otherwise it is the owner. */
export async function createSessionToken(username: string, role: Role = "admin", version = 0, maxAge = SESSION_MAX_AGE, staff = role === "cashier"): Promise<string> {
  const key = getKey();
  if (!key) throw new Error("AUTH_SECRET is missing or shorter than 32 characters");
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(enc.encode(JSON.stringify({ u: username, r: role, v: version, ...(staff ? { k: "s" as const } : {}), iat: now, exp: now + maxAge } satisfies Payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key, enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/**
 * Returns who a valid, unexpired token belongs to, otherwise null.
 * For a cashier this only proves the token is genuine: the server also checks the account is still active (lib/auth).
 */
export async function verifySessionToken(token: string | undefined): Promise<Session | null> {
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
    const role: Role = p.r === "cashier" ? "cashier" : "admin";
    const staff = p.k === "s" || role === "cashier"; // older cashier tokens have no k
    if (!staff && p.u !== process.env.ADMIN_USERNAME) return null; // owner username changed → old sessions die
    return { username: p.u, role, version: typeof p.v === "number" ? p.v : 0, staff };
  } catch {
    return null;
  }
}
