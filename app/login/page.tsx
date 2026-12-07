import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in – TileTrack", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await currentUser()) redirect(dest);
  return (
    <div className="login-wrap">
      <div className="login-card card">
        <div className="logo login-logo"><i className="mark" aria-hidden="true" /><span>TileTrack</span></div>
        <h1>Sign in</h1>
        <p className="sub">Staff access only.</p>
        <LoginForm next={dest} />
      </div>
    </div>
  );
}
