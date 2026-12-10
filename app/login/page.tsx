import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in – Emir", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await currentUser()) redirect(dest);
  return (
    <div className="login-wrap">
      <div className="login-card card">
        <div className="login-logo"><img src="/brand/emir-logo.png" alt="Emir — Quality in Every Square." /></div>
        <h1>Sign in</h1>
        <p className="sub">Staff access only.</p>
        <LoginForm next={dest} />
      </div>
    </div>
  );
}
