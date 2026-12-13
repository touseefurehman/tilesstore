"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authConfigured, clientIp, currentUser } from "@/lib/auth";
import { record } from "@/lib/activity";
import { verifyPassword } from "@/lib/password";
import { getStore } from "@/lib/store";
import { canOpen } from "@/lib/access";
import { clearAttempts, registerAttempt } from "@/lib/rateLimit";
import { SESSION_COOKIE, createSessionToken } from "@/lib/session";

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
  if (!gate.allowed) {
    await record("security", "Sign-in blocked", "too many attempts", "", { username, role: "" });
    return { error: `Too many attempts. Try again in ${waitText(gate.retryAfterSec)}.` };
  }

  // The admin comes from the server settings; cashiers from the staff list.
  // Always run exactly one (slow) hash check, even for a wrong or disabled user ID, so timing reveals nothing.
  const isAdmin = username === process.env.ADMIN_USERNAME;
  const staff = isAdmin ? null : await getStore().staffLogin(username);
  const passOk = await verifyPassword(password, isAdmin ? process.env.ADMIN_PASSWORD_HASH : staff?.active ? staff.passwordHash : undefined);
  if (!passOk || (!isAdmin && !staff?.active)) {
    await record("security", "Failed sign-in", staff && !staff.active ? "account is turned off" : "wrong user ID or password", "", { username, role: "" });
    return { error: "Wrong user ID or password." };
  }

  await clearAttempts(ip, username);
  const maxAge = Math.min(72, Math.max(1, (await getStore().getSettings()).sessionHours || 12)) * 3600; // Settings → Security
  const role = isAdmin ? "admin" : staff!.role;
  const token = isAdmin ? await createSessionToken(username, "admin", 0, maxAge, false) : await createSessionToken(staff!.username, role, staff!.version, maxAge, true);
  if (staff) await getStore().noteStaffLogin(staff.id);
  await record("security", "Signed in", isAdmin ? "owner" : `${role} ${staff!.name}`, "", { username: isAdmin ? username : staff!.username, role });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
  const next = safeNext(form.get("next"));
  redirect(canOpen(role, next.split("?")[0]) ? next : "/");
}

export async function logout() {
  const user = await currentUser();
  if (user) await record("security", "Signed out", "", "", user);
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
