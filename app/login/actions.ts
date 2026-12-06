"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authConfigured, clientIp } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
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

  // Always run the (slow) hash check, even for a wrong username, so timing reveals nothing.
  const passOk = await verifyPassword(password, process.env.ADMIN_PASSWORD_HASH);
  const userOk = username === process.env.ADMIN_USERNAME;
  if (!(passOk && userOk)) return { error: "Wrong user ID or password." };

  await clearAttempts(ip, username);
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(username), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  redirect(safeNext(form.get("next")));
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
