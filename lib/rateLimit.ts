import "server-only";
import { neon } from "@neondatabase/serverless";

/**
 * Brute-force protection for the login form.
 *
 * Every attempt is counted *before* the password is checked, atomically, so firing many
 * requests in parallel cannot slip extra guesses through. Two buckets are checked:
 *   - per IP address   : stops one machine from hammering the form
 *   - per username     : stops a distributed attack (many IPs) on the one account
 * When a bucket goes over its limit it is locked; each further lock doubles the lock time
 * (up to a cap). Counters live in Neon when DATABASE_URL is set, so they are shared by all
 * serverless instances; otherwise they are kept in memory (local dev / demo).
 */

type Rule = { limit: number; windowMs: number; baseLockMs: number; maxLockMs: number };
const MIN = 60_000;

export const RULES = {
  // 5 tries per 15 min per IP, then 15 min, 30 min, 1 h, … up to 24 h
  ip: { limit: 5, windowMs: 15 * MIN, baseLockMs: 15 * MIN, maxLockMs: 24 * 60 * MIN },
  // 10 tries per 15 min per account from anywhere, then 15 min, 30 min, capped at 1 h
  // (capped lower so an attacker can't lock the real owner out for days)
  user: { limit: 10, windowMs: 15 * MIN, baseLockMs: 15 * MIN, maxLockMs: 60 * MIN },
} satisfies Record<string, Rule>;

const LOCK_LEVEL_RESET_MS = 24 * 60 * MIN; // forget earlier lockouts after a quiet day

type State = { failures: number; windowStart: number; lockedUntil: number; lockLevel: number };
type Verdict = { allowed: boolean; retryAfterSec: number };

function step(prev: State | null, now: number, r: Rule): { next: State | null; verdict: Verdict } {
  const s: State = prev ? { ...prev } : { failures: 0, windowStart: now, lockedUntil: 0, lockLevel: 0 };
  if (s.lockedUntil > now) return { next: null, verdict: { allowed: false, retryAfterSec: Math.ceil((s.lockedUntil - now) / 1000) } };
  if (now - s.windowStart >= r.windowMs) {
    s.failures = 0;
    s.windowStart = now;
    if (s.lockedUntil && now - s.lockedUntil >= LOCK_LEVEL_RESET_MS) s.lockLevel = 0;
  }
  s.failures += 1;
  if (s.failures > r.limit) {
    s.lockedUntil = now + Math.min(r.maxLockMs, r.baseLockMs * 2 ** s.lockLevel);
    s.lockLevel = Math.min(s.lockLevel + 1, 20);
    s.failures = 0;
    s.windowStart = now;
    return { next: s, verdict: { allowed: false, retryAfterSec: Math.ceil((s.lockedUntil - now) / 1000) } };
  }
  return { next: s, verdict: { allowed: true, retryAfterSec: 0 } };
}

interface Backend {
  /** Atomically apply `step` to the bucket and return the verdict. */
  hit(key: string, rule: Rule): Promise<Verdict>;
  clear(keys: string[]): Promise<void>;
}

function memoryBackend(): Backend {
  const g = globalThis as unknown as { __loginBuckets?: Map<string, State> };
  const m = (g.__loginBuckets ??= new Map());
  return {
    async hit(key, rule) {
      const { next, verdict } = step(m.get(key) ?? null, Date.now(), rule);
      if (next) m.set(key, next);
      if (m.size > 50_000) m.clear(); // crude memory cap for the dev fallback
      return verdict;
    },
    async clear(keys) { for (const k of keys) m.delete(k); },
  };
}

function neonBackend(url: string): Backend {
  const sql = neon(url);
  type Row = { failures: number; window_start: string; locked_until: string; lock_level: number; version: number };
  const ready = sql.query(`create table if not exists login_attempts (
    key text primary key, failures int not null, window_start bigint not null, locked_until bigint not null,
    lock_level int not null, version int not null)`);

  return {
    async hit(key, rule) {
      await ready;
      // Optimistic concurrency: read, compute, write only if nobody else wrote in between.
      for (let attempt = 0; attempt < 8; attempt++) {
        const now = Date.now();
        const rows = (await sql.query(`select failures, window_start, locked_until, lock_level, version from login_attempts where key = $1`, [key])) as Row[];
        const row = rows[0];
        const prev: State | null = row
          ? { failures: row.failures, windowStart: Number(row.window_start), lockedUntil: Number(row.locked_until), lockLevel: row.lock_level }
          : null;
        const { next, verdict } = step(prev, now, rule);
        if (!next) return verdict; // locked, nothing to write
        const written = row
          ? await sql.query(
              `update login_attempts set failures=$2, window_start=$3, locked_until=$4, lock_level=$5, version=version+1
               where key=$1 and version=$6 returning key`,
              [key, next.failures, next.windowStart, next.lockedUntil, next.lockLevel, row.version])
          : await sql.query(
              `insert into login_attempts values ($1,$2,$3,$4,$5,1) on conflict (key) do nothing returning key`,
              [key, next.failures, next.windowStart, next.lockedUntil, next.lockLevel]);
        if ((written as unknown[]).length) return verdict;
      }
      return { allowed: false, retryAfterSec: 5 }; // heavy contention = attack in progress: fail closed
    },
    async clear(keys) {
      await ready;
      await sql.query(`delete from login_attempts where key = any($1::text[])`, [keys]);
    },
  };
}

function backend(): Backend {
  const g = globalThis as unknown as { __loginBackend?: Backend };
  return (g.__loginBackend ??= process.env.DATABASE_URL ? neonBackend(process.env.DATABASE_URL) : memoryBackend());
}

const ipKey = (ip: string) => `ip:${ip}`;
const userKey = (u: string) => `user:${u.trim().toLowerCase().slice(0, 200)}`;

/** Count one login attempt. If not allowed, the password must not be checked at all. */
export async function registerAttempt(ip: string, username: string): Promise<Verdict> {
  const b = backend();
  const byIp = await b.hit(ipKey(ip), RULES.ip);
  if (!byIp.allowed) return byIp; // don't let a blocked IP keep extending the account lock
  return b.hit(userKey(username), RULES.user);
}

/** After a successful login, forget the failures for this IP and account. */
export async function clearAttempts(ip: string, username: string) {
  await backend().clear([ipKey(ip), userKey(username)]);
}
