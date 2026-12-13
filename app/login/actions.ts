"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authConfigured, clientIp } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { getStore } from "@/lib/store";
import { canOpen } from "@/lib/access";
import { clearAttempts, registerAttempt } from "@/lib/rateLimit";
import { SESSION_COOKIE, SESSION_MAX_AGE, createSessionToken } from "@/lib/session";

export type LoginState = { error?: string };

function safeNext(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/";
}

function waitText(sec: number) {
  return sec < 90 ? `${sec} seconds` : `${Math.ceil(sec / 60)} minutes`;
}

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  if (!authConfigured()) return { error: "Login is not configured on the server. See README → Login." };

  const username = String(form.get("username") ?? "").slice(0, 200);
  const password = String(form.get("password") ?? "");
  if (!username || !password) return { error: "Enter your user ID and password." };

  const ip = await clientIp();
  const gate = await registerAttempt(ip, username);
  if (!gate.allowed) return { error: `Too many attempts. Try again in ${waitText(gate.retryAfterSec)}.` };

  // The admin comes from the server settings; cashiers from the staff list.
  // Always run exactly one (slow) hash check, even for a wrong or disabled user ID, so timing reveals nothing.
  const isAdmin = username === process.env.ADMIN_USERNAME;
  const staff = isAdmin ? null : await getStore().staffLogin(username);
  const passOk = await verifyPassword(password, isAdmin ? process.env.ADMIN_PASSWORD_HASH : staff?.active ? staff.passwordHash : undefined);
  if (!passOk || (!isAdmin && !staff?.active)) return { error: "Wrong user ID or password." };

  await clearAttempts(ip, username);
  const token = isAdmin ? await createSessionToken(username, "admin") : await createSessionToken(staff!.username, "cashier", staff!.version);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  const next = safeNext(form.get("next"));
  redirect(canOpen(isAdmin ? "admin" : "cashier", next.split("?")[0]) ? next : "/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
