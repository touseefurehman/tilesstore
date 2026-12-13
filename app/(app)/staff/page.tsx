import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { dateShort } from "@/lib/format";
import { AddMember, ManageMember } from "./StaffForms";

export const dynamic = "force-dynamic";

const ago = (iso: string | null) => {
  if (!iso) return "Never signed in";
  const min = Math.round((Date.now() - +new Date(iso)) / 60000);
  if (min < 2) return "Signed in just now";
  if (min < 60) return `Signed in ${min} min ago`;
  if (min < 48 * 60) return `Signed in ${Math.round(min / 60)} h ago`;
  return `Signed in ${dateShort(iso)}`;
};

const ACCESS: [string, boolean, boolean][] = [
  ["New sale, take payments, print invoices", true, true],
  ["See their own sales", true, true],
  ["All sales, customers, open accounts", false, true],
  ["Products, stock, costs and profit", false, true],
  ["Supplier invoices and expenses", false, true],
  ["Reports and forecasts", false, true],
  ["Settings, staff accounts, activity log", false, true],
];

export default async function Page() {
  const me = await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const store = getStore();
  await store.getSettings(); // dates follow the store's time zone
  const staff = (await store.listStaff()).sort((a, b) => Number(b.role === "admin") - Number(a.role === "admin") || Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const admins = staff.filter((m) => m.role === "admin" && m.active).length + 1, cashiers = staff.filter((m) => m.role === "cashier" && m.active).length;
  const week = staff.filter((m) => m.lastLoginAt && Date.now() - +new Date(m.lastLoginAt) < 7 * 86_400_000).length;
  const owner = process.env.ADMIN_USERNAME ?? "admin";

  return (
    <>
      <div className="row between wrap">
        <div><h1>Staff & access</h1><p className="sub">Give each person their own sign-in. Admins see everything; cashiers only sell. Every sign-in and change is in the <Link href="/settings/activity?kind=staff" className="tlink">activity log</Link>.</p></div>
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Admins</div><div className="v">{admins}</div><div className="d">including the owner</div></div>
        <div className="card kpi"><div className="l">Cashiers</div><div className="v">{cashiers}</div><div className="d">active</div></div>
        <div className="card kpi"><div className="l">Turned off</div><div className="v">{staff.filter((m) => !m.active).length}</div><div className="d">can&apos;t sign in</div></div>
        <div className="card kpi"><div className="l">Signed in this week</div><div className="v">{week}</div><div className="d">of {staff.length} staff account{staff.length === 1 ? "" : "s"}</div></div>
      </div>

      <div className="staff-layout">
        <div className="grid" style={{ alignContent: "start" }}>
          <AddMember />
          <div className="card">
            <h2>Who can do what</h2>
            <table className="access-table">
              <thead><tr><th /><th>Cashier</th><th>Admin</th></tr></thead>
              <tbody>{ACCESS.map(([t, c, a]) => <tr key={t}><td>{t}</td><td>{c ? "✓" : "—"}</td><td>{a ? "✓" : "—"}</td></tr>)}</tbody>
            </table>
            <p className="hint" style={{ margin: "10px 0 0" }}>Enforced on the server: typing an admin address as a cashier just goes back to New sale.</p>
          </div>
        </div>

        <div className="grid" style={{ alignContent: "start" }}>
          <div className="card member">
            <div className="member-head">
              <span className="member-av owner">{owner.slice(0, 1).toUpperCase()}</span>
              <div className="member-id"><b>{owner}</b>{me.owner && <span className="badge b-blue">You</span>}<small>Owner account · set in the server settings</small></div>
              <span className="badge b-brand">Owner · Admin</span>
            </div>
            <p className="hint" style={{ margin: "10px 0 0" }}>The master account. It can&apos;t be turned off or deleted here, so the store is never locked out. Its password is changed in Vercel (ADMIN_PASSWORD_HASH).</p>
          </div>

          {staff.map((m) => (
            <details key={m.id} className={`card member${m.active ? "" : " off"}`}>
              <summary className="member-head">
                <span className={`member-av${m.role === "admin" ? " admin" : ""}`}>{m.name.slice(0, 1).toUpperCase()}</span>
                <div className="member-id">
                  <b>{m.name}</b>{me.staffId === m.id && <span className="badge b-blue">You</span>}
                  <small>{m.username} · {ago(m.lastLoginAt)} · added {dateShort(m.createdAt)}</small>
                </div>
                <span className="member-badges">
                  <span className={`badge ${m.role === "admin" ? "b-brand" : "b-mute"}`}>{m.role === "admin" ? "Admin" : "Cashier"}</span>
                  {m.active ? <span className="badge b-ok">Active</span> : <span className="badge b-bad">Turned off</span>}
                </span>
                <span className="member-chev" aria-hidden>Manage ▾</span>
              </summary>
              <ManageMember m={m} self={me.staffId === m.id} />
            </details>
          ))}
          {!staff.length && <div className="card empty">No staff accounts yet. Add your family members as admins and your cashiers as cashiers.</div>}
        </div>
      </div>
    </>
  );
}
