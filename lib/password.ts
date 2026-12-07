import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Password hashes are stored as   scrypt:N:r:p:<salt base64>:<hash base64>
 * (colons, not "$", so the value survives .env variable expansion).
 */
const scrypt = (pw: string, salt: Buffer, len: number, opts: ScryptOptions) =>
  new Promise<Buffer>((res, rej) => scryptCb(pw, salt, len, opts, (e, k) => (e ? rej(e) : res(k))));

const DEFAULTS = { N: 2 ** 17, r: 8, p: 1 }; // ~128 MiB, ~0.3 s per guess
const maxmem = 256 * 1024 * 1024;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, { ...DEFAULTS, maxmem });
  return `scrypt:${DEFAULTS.N}:${DEFAULTS.r}:${DEFAULTS.p}:${salt.toString("base64")}:${key.toString("base64")}`;
}

// A fixed, valid hash used when the username is wrong, so both paths take the same time.
let dummy: Promise<string> | null = null;

export async function verifyPassword(pw: string, stored: string | undefined): Promise<boolean> {
  const parts = stored?.split(":");
  const valid = parts?.length === 6 && parts[0] === "scrypt";
  if (!valid) stored = await (dummy ??= hashPassword("tiletrack-dummy-password"));
  const [, n, r, p, saltB64, hashB64] = stored!.split(":");
  const expected = Buffer.from(hashB64, "base64");
  const key = await scrypt(pw.slice(0, 1024), Buffer.from(saltB64, "base64"), expected.length, { N: +n, r: +r, p: +p, maxmem });
  return valid && key.length === expected.length && timingSafeEqual(key, expected);
}
