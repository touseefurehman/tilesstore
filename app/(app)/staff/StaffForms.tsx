"use client";
import { useActionState, useState } from "react";
import { createStaff, deleteStaff, resetStaffPassword, signOutStaff, updateStaff, type FormState } from "@/app/actions";
import type { Staff, StaffRole } from "@/lib/types";

const LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ", DIGITS = "23456789";
/** A strong, easy-to-read password like "kx7Rm-Q4tzp-9wHcE". */
function makePassword() {
  const all = LETTERS + DIGITS, r = new Uint32Array(15);
  crypto.getRandomValues(r);
  const c = [...r].map((n, i) => (i % 5 === 1 ? DIGITS[n % DIGITS.length] : all[n % all.length]));
  return [c.slice(0, 5), c.slice(5, 10), c.slice(10)].map((x) => x.join("")).join("-");
}
const strength = (pw: string) => {
  if (!pw) return null;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-z0-9]/i].filter((x) => x.test(pw)).length;
  const score = pw.length >= 14 && kinds >= 3 ? 3 : pw.length >= 10 && kinds >= 2 ? 2 : pw.length >= 8 ? 1 : 0;
  return [["Too short", "bad"], ["Weak", "warn"], ["Good", "ok"], ["Strong", "ok"]][score] as [string, string];
};

function Msg({ s }: { s: FormState }) {
  return <>{s.error && <div className="msg err" role="alert">{s.error}</div>}{s.ok && <div className="msg ok" role="status" style={{ margin: "12px 0 0" }}>{s.ok}</div>}</>;
}

/** Password box with show/hide, a generator and a strength meter. */
function PasswordField({ id, label, min }: { id: string; label: string; min: number }) {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const s = strength(pw);
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="pw-row">
        <input id={id} name="password" type={show ? "text" : "password"} required minLength={min} maxLength={200} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} spellCheck={false} />
        <button type="button" className="btn ghost sm" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
        <button type="button" className="btn ghost sm" onClick={() => { setPw(makePassword()); setShow(true); }}>Generate</button>
      </div>
      {s && <div className={`pw-meter m-${s[1]}`}><span style={{ width: `${(["Too short", "Weak", "Good", "Strong"].indexOf(s[0]) + 1) * 25}%` }} /><small>{s[0]}{pw.length < min ? ` · at least ${min} characters` : ""}</small></div>}
    </>
  );
}

const MyPassword = ({ text }: { text: string }) => (
  <div className="confirm-me">
    <label>Your own password <span className="mute">(to confirm)</span></label>
    <input name="myPassword" type="password" required autoComplete="current-password" />
    <small>{text}</small>
  </div>
);

export function AddMember() {
  const [state, run, pending] = useActionState(createStaff, {} as FormState);
  const [role, setRole] = useState<StaffRole>("cashier");
  return (
    <form action={run} className="card staff-add" key={state.ok}>
      <h2>Add a team member</h2>
      <label>Access</label>
      <div className="role-pick" role="radiogroup" aria-label="Access level">
        {([["cashier", "Cashier", "New sale, their own sales and invoices. Nothing else."], ["admin", "Admin", "Everything: products, costs, reports, settings and staff."]] as const).map(([v, t, d]) => (
          <label key={v} className={`role-card${role === v ? " on" : ""}`}>
            <input type="radio" name="role" value={v} checked={role === v} onChange={() => setRole(v)} />
            <b>{t}</b><small>{d}</small>
          </label>
        ))}
      </div>
      <label htmlFor="st-name">Full name <span className="mute">(shown on invoices)</span></label><input id="st-name" name="name" required maxLength={60} placeholder="e.g. Sara Ahmed" />
      <label htmlFor="st-user">User ID <span className="mute">(to sign in)</span></label>
      <input id="st-user" name="username" required maxLength={30} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="e.g. sara" pattern="[A-Za-z0-9._\-]{3,30}" title="3 to 30 letters, numbers, dots, dashes or underscores" />
      <PasswordField id="st-pw" label={role === "admin" ? "Password (10+ characters, letters and numbers)" : "Password (8+ characters)"} min={role === "admin" ? 10 : 8} />
      {role === "admin" && <MyPassword text="Making a new admin always needs your password, so nobody can do it from a computer left signed in." />}
      <Msg s={state} />
      <button className="btn" disabled={pending} style={{ marginTop: 14, width: "100%" }}>{pending ? "Creating…" : `Create ${role} account`}</button>
      <p className="hint" style={{ margin: "10px 0 0" }}>Give the password in person, not by chat or email. They can be signed out or turned off at any time.</p>
    </form>
  );
}

/** The manage panel of one account: details & access, password, sign out, delete. */
export function ManageMember({ m, self }: { m: Staff; self: boolean }) {
  const [tab, setTab] = useState<"access" | "password" | "remove">("access");
  const [role, setRole] = useState<StaffRole>(m.role);
  const [upd, runUpd, p1] = useActionState(updateStaff, {} as FormState);
  const [pw, runPw, p2] = useActionState(resetStaffPassword, {} as FormState);
  const [out, runOut, p3] = useActionState(signOutStaff, {} as FormState);
  const [del, runDel, p4] = useActionState(deleteStaff, {} as FormState);
  const sensitiveRole = role !== m.role && (role === "admin" || m.role === "admin");
  return (
    <div className="manage">
      <div className="tabs" role="tablist">
        {([["access", "Details & access"], ["password", "Password"], ["remove", "Sign out / delete"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "access" && (
        <form action={runUpd} key={`a${upd.ok}`}>
          <input type="hidden" name="id" value={m.id} />
          <div className="grid g2">
            <div><label>Full name</label><input name="name" required maxLength={60} defaultValue={m.name} /></div>
            <div>
              <label>Access</label>
              <select name="role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)} disabled={self}>
                <option value="cashier">Cashier (sales only)</option><option value="admin">Admin (everything)</option>
              </select>
              {self && <input type="hidden" name="role" value={m.role} />}
            </div>
          </div>
          <label className="check" style={{ marginTop: 12 }}>
            <input type="checkbox" name="active" value="1" defaultChecked={m.active} disabled={self} /> Can sign in
            {self && <input type="hidden" name="active" value="1" />}
          </label>
          {self && <p className="hint" style={{ margin: "6px 0 0" }}>This is you. Another admin has to change your access.</p>}
          {sensitiveRole && <MyPassword text={role === "admin" ? "Giving admin rights needs your password." : "Removing admin rights needs your password."} />}
          <Msg s={upd} />
          <button className="btn sm" disabled={p1} style={{ marginTop: 12 }}>{p1 ? "Saving…" : "Save changes"}</button>
        </form>
      )}
      {tab === "password" && (
        <form action={runPw} key={`p${pw.ok}`}>
          <input type="hidden" name="id" value={m.id} />
          <PasswordField id={`pw-${m.id}`} label={`New password for ${m.name}`} min={m.role === "admin" ? 10 : 8} />
          {(m.role === "admin" || self) && <MyPassword text="Changing an admin's password needs your password." />}
          <Msg s={pw} />
          <button className="btn sm" disabled={p2} style={{ marginTop: 12 }}>{p2 ? "Saving…" : "Change password"}</button>
          <p className="hint" style={{ margin: "8px 0 0" }}>{self ? "You'll need to sign in again." : "They are signed out everywhere and must use the new password."}</p>
        </form>
      )}
      {tab === "remove" && (
        <div className="grid g2" style={{ alignItems: "start" }}>
          <form action={runOut}>
            <input type="hidden" name="id" value={m.id} />
            <b>Sign out everywhere</b>
            <p className="hint" style={{ margin: "4px 0 10px" }}>Ends every session (lost phone, shared computer). The account stays and can sign in again.</p>
            <Msg s={out} />
            <button className="btn ghost sm" disabled={p3}>{p3 ? "…" : "Sign out everywhere"}</button>
          </form>
          {self ? <p className="hint">You can&apos;t delete your own account.</p> : (
            <form action={runDel} onSubmit={(e) => { if (!confirm(`Delete ${m.name}'s account for good?`)) e.preventDefault(); }}>
              <input type="hidden" name="id" value={m.id} />
              <b style={{ color: "var(--bad)" }}>Delete account</b>
              <p className="hint" style={{ margin: "4px 0 8px" }}>Permanent. Their past sales keep their name. To pause instead, untick “Can sign in”.</p>
              <label>Type <b>{m.username}</b> to confirm</label><input name="confirm" autoComplete="off" required spellCheck={false} />
              {m.role === "admin" && <MyPassword text="Deleting an admin needs your password." />}
              <Msg s={del} />
              <button className="btn danger sm" disabled={p4} style={{ marginTop: 10 }}>{p4 ? "Deleting…" : "Delete account"}</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
