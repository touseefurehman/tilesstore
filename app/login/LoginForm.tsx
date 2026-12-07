"use client";
import { useActionState } from "react";
import { login, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="login-form">
      <input type="hidden" name="next" value={next} />
      <label>
        User ID
        <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={200} autoFocus />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required maxLength={1024} />
      </label>
      {state.error && <div className="login-error" role="alert">{state.error}</div>}
      <button className="btn" disabled={pending}>{pending ? "Checking…" : "Sign in"}</button>
    </form>
  );
}
