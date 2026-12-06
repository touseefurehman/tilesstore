"use client";
import { useActionState } from "react";
import type { FormState } from "@/app/actions";

type Props = {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  children: React.ReactNode;
  submit: string;
  pendingText?: string;
  danger?: boolean;
  confirm?: string;
  className?: string;
  ghost?: boolean;
};

/** A server-action form that shows the action's success / error message under the fields. */
export function ActionForm({ action, children, submit, pendingText = "Saving…", danger, confirm, className, ghost }: Props) {
  const [state, run, pending] = useActionState(action, {} as FormState);
  return (
    <form
      action={run}
      className={className}
      onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
    >
      {children}
      {state.error && <div className="msg err" role="alert">{state.error}</div>}
      {state.ok && <div className="msg ok" role="status">{state.ok}</div>}
      <button className={`btn${danger ? " danger" : ""}${ghost ? " ghost" : ""}`} disabled={pending} style={{ marginTop: 12 }}>
        {pending ? pendingText : submit}
      </button>
    </form>
  );
}
