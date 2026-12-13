import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySessionToken, type Role } from "./session";
import { getStore } from "./store";

export type User = { username: string; name: string; role: Role };

export function authConfigured() {
  return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD_HASH && (process.env.AUTH_SECRET?.length ?? 0) >= 32);
}

/** The signed-in user, or null. A cashier's account must still be active, with the same password, as when they signed in. */
export const currentUser = cache(async (): Promise<User | null> => {
  const s = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) return null;
  if (s.role === "admin") return { username: s.username, name: s.username, role: "admin" };
  const m = await getStore().staffLogin(s.username);
  if (!m || !m.active || m.version !== s.version) return null;
  return { username: m.username, name: m.name, role: "cashier" };
});

/** Call at the top of every server action: proxy.ts guards pages, this guards mutations too. */
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

/** For admin-only pages, actions and downloads. A cashier is sent to their own home page. */
export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/");
  return u;
}

/** Client IP as seen by Vercel's edge (it overwrites any client-sent x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (ip || "unknown").slice(0, 64);
}
