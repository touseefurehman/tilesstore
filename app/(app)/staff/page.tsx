import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { createStaff, deleteStaff, resetStaffPassword, updateStaff } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { dateShort } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page() {
  const admin = await requireAdmin();
  const staff = await getStore().listStaff();
  return (
    <>
      <h1>Staff accounts</h1>
      <p className="sub">Cashiers sign in with their own user ID and password. They can only make sales, see their own sales and print those invoices: no costs, profit, products, customers, expenses, reports or settings.</p>
      <div className="grid split-form">
        <ActionForm action={createStaff} submit="Create account" className="card">
          <h2>Add a cashier</h2>
          <label htmlFor="st-name">Name (shown on invoices)</label><input id="st-name" name="name" required maxLength={60} placeholder="e.g. Sara" />
          <label htmlFor="st-user">User ID (to sign in)</label><input id="st-user" name="username" required maxLength={30} autoComplete="off" autoCapitalize="none" placeholder="e.g. sara" pattern="[A-Za-z0-9._\-]{3,30}" />
          <label htmlFor="st-pw">Password (8 characters or more)</label><input id="st-pw" name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" />
          <p className="hint" style={{ marginTop: 8 }}>Give them the password in person. You can change it any time below.</p>
        </ActionForm>

        <div className="grid">
          <div className="card"><b>{admin.name}</b> <span className="badge b-blue">Admin</span><p className="hint" style={{ margin: "6px 0 0" }}>The admin account is set in the server settings (ADMIN_USERNAME and ADMIN_PASSWORD_HASH in Vercel) and sees everything.</p></div>
          {staff.map((m) => (
            <div key={m.id} className="card" style={m.active ? undefined : { opacity: 0.7 }}>
              <div className="row between wrap" style={{ marginBottom: 8 }}>
                <div><b>{m.name}</b> <small className="mute">· {m.username} · added {dateShort(m.createdAt)}</small></div>
                {m.active ? <span className="badge b-ok">Cashier · active</span> : <span className="badge b-mute">Turned off</span>}
              </div>
              <div className="grid g3">
                <ActionForm action={updateStaff} submit="Save" ghost>
                  <input type="hidden" name="id" value={m.id} />
                  <label>Name</label><input name="name" required maxLength={60} defaultValue={m.name} />
                  <label className="check"><input type="checkbox" name="active" value="1" defaultChecked={m.active} /> Can sign in</label>
                </ActionForm>
                <ActionForm action={resetStaffPassword} submit="Change password" ghost>
                  <input type="hidden" name="id" value={m.id} />
                  <label>New password</label><input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" />
                  <p className="hint" style={{ margin: "6px 0 0" }}>Signs them out everywhere.</p>
                </ActionForm>
                <ActionForm action={deleteStaff} submit="Delete account" danger confirm={`Delete ${m.name}'s account? Their past sales keep their name.`}>
                  <input type="hidden" name="id" value={m.id} />
                  <p className="hint" style={{ margin: 0 }}>To stop someone signing in but keep the account, untick &ldquo;Can sign in&rdquo; instead.</p>
                </ActionForm>
              </div>
            </div>
          ))}
          {!staff.length && <div className="card empty">No cashier accounts yet.</div>}
        </div>
      </div>
    </>
  );
}
