import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { summarizeAccounts } from "@/lib/accounts";
import { money, dateShort } from "@/lib/format";
import { ACCOUNT_DUE_DAYS, accountNo } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const { show } = await searchParams;
  const store = getStore();
  const [accounts, sales] = await Promise.all([store.listAccounts(), store.listSales()]);
  const all = summarizeAccounts(accounts, sales);
  const open = all.filter((a) => !a.closedAt);
  const list = show === "paid" ? all.filter((a) => a.closedAt) : open;
  const pastDue = open.filter((a) => a.pastDue);
  const tab = (v: string, label: string) => <Link className={(show === "paid") === (v === "paid") ? "on" : ""} href={v === "paid" ? "/accounts?show=paid" : "/accounts"}>{label}</Link>;

  return (
    <>
      <div className="row between wrap"><h1>Open accounts</h1><Link className="btn" href="/pos">New sale</Link></div>
      <p className="sub">Customers who buy through the month and pay once. Every sale paid by “Open account” is added to the customer&apos;s current invoice until it is marked as paid. Payment is due {ACCOUNT_DUE_DAYS} days after the invoice was opened.</p>
      {pastDue.length > 0 && <div className="msg err" role="alert" style={{ margin: "0 0 16px" }}><b>{pastDue.length} invoice{pastDue.length === 1 ? " is" : "s are"} past due</b> — {pastDue.map((a) => a.customer).join(", ")}.</div>}
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Open invoices</div><div className="v">{open.length}</div></div>
        <div className="card kpi"><div className="l">Owed to the store</div><div className="v">{money(open.reduce((t, a) => t + a.totalCents, 0))}</div></div>
        <div className="card kpi"><div className="l">Past due</div><div className="v" style={pastDue.length ? { color: "var(--bad)" } : undefined}>{money(pastDue.reduce((t, a) => t + a.totalCents, 0))}</div><div className="d">{pastDue.length} invoice{pastDue.length === 1 ? "" : "s"}</div></div>
      </div>
      <div className="card table-card">
        <div className="tabs">{tab("open", "Open")}{tab("paid", "Paid")}</div>
        <table>
          <thead><tr><th>Invoice</th><th>Customer</th><th>Opened</th><th>{show === "paid" ? "Paid" : "Due"}</th><th className="r">Purchases</th><th className="r">Total</th><th>Status</th><th /></tr></thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id}>
                <td><Link className="tlink" href={`/accounts/${a.id}`}><b>{accountNo(a.id)}</b></Link></td>
                <td><Link className="tlink" href={`/customers/${a.customerId}`}>{a.customer}</Link></td>
                <td className="nowrap">{dateShort(a.openedAt)}</td>
                <td className="nowrap">{a.closedAt ? dateShort(a.closedAt) : dateShort(a.dueAt)}</td>
                <td className="r">{a.sales.length}</td>
                <td className="r">{money(a.totalCents)}</td>
                <td>{a.closedAt ? <span className="badge b-ok">Paid</span> : a.pastDue ? <span className="badge b-bad">Past due · {a.daysOpen} days</span> : <span className="badge b-warn">Open · {a.daysOpen} days</span>}</td>
                <td className="r"><Link className="btn ghost sm" href={`/accounts/${a.id}`}>Open</Link></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="empty">{show === "paid" ? "No paid account invoices yet." : "No open accounts. Choose “Open account” as the payment in New sale to start one."}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
