import Link from "next/link";
import { getStore } from "@/lib/store";
import type { User } from "@/lib/auth";
import { money, num } from "@/lib/format";
import { PAYMENT_METHODS } from "@/lib/types";

/** A cashier's home page: their own sales today, and nothing about costs, profit or other staff. */
export async function CashierHome({ user }: { user: User }) {
  const store = getStore();
  await store.getSettings(); // "today" follows the store's time zone
  const today = new Date().toLocaleDateString("en-CA");
  const mine = (await store.listSales()).filter((s) => s.cashier === user.username && new Date(s.createdAt).toLocaleDateString("en-CA") === today).reverse();
  const total = mine.reduce((a, s) => a + s.totalCents, 0);
  const byMethod = new Map<string, number>();
  for (const s of mine) byMethod.set(PAYMENT_METHODS[s.paymentMethod], (byMethod.get(PAYMENT_METHODS[s.paymentMethod]) ?? 0) + s.totalCents);
  return (
    <>
      <h1>Hello, {user.name}</h1>
      <p className="sub">Your sales today.</p>
      <Link className="btn big" href="/pos" style={{ maxWidth: 360, display: "block", textAlign: "center", marginBottom: 16 }}>+ New sale</Link>
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Sales today</div><div className="v">{num(mine.length)}</div></div>
        <div className="card kpi"><div className="l">Taken today (incl. tax)</div><div className="v">{money(total)}</div></div>
        <div className="card kpi"><div className="l">By payment</div><div className="d" style={{ fontSize: 14 }}>{[...byMethod].map(([m, c]) => `${m} ${money(c)}`).join(" · ") || "—"}</div></div>
      </div>
      <div className="card table-card">
        <div className="row between" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>Today</h2><Link className="btn ghost sm" href="/invoices">All my sales</Link></div>
        <table>
          <thead><tr><th>Invoice</th><th>Time</th><th>Customer</th><th>Payment</th><th className="r">Total</th></tr></thead>
          <tbody>
            {mine.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/invoices/${s.id}`} prefetch={false}><b>{s.invoiceNo}</b></Link></td>
                <td>{new Date(s.createdAt).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })}</td>
                <td>{s.customer}</td><td><span className="badge b-mute">{PAYMENT_METHODS[s.paymentMethod]}</span></td><td className="r"><b>{money(s.totalCents)}</b></td>
              </tr>
            ))}
            {!mine.length && <tr><td colSpan={5} className="empty">No sales yet today.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
