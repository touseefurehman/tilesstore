import { requireUser } from "@/lib/auth";
import { CashierHome } from "./CashierHome";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { buckets, forecast, bestSellers } from "@/lib/analytics";
import { summarizeAccounts } from "@/lib/accounts";
import { accountNo } from "@/lib/types";
import { money, money0, num, plural, dateShort } from "@/lib/format";
import { ComboChart } from "@/components/Charts";
import BestSellersCard from "@/components/BestSellersCard";
import RunOutCard, { type RunOutItem } from "@/components/RunOutCard";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireUser();
  if (user.role === "cashier") return <CashierHome user={user} />;
  const ytd = (await searchParams).p === "ytd";
  const store = getStore();
  const [products, sales, expenses, accounts] = await Promise.all([store.listProducts(), store.listSales(), store.listExpenses(), store.listAccounts()]);
  const now = new Date();
  const months = buckets(sales, "monthly", now);
  // MTD: from the 1st of this month; YTD: from Jan 1. Compared with the same stretch of last month / last year.
  const from = ytd ? new Date(now.getFullYear(), 0, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
  const prevFrom = ytd ? new Date(now.getFullYear() - 1, 0, 1) : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevTo = ytd ? new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()) : new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate()), now.getHours(), now.getMinutes());
  const totals = (a: Date, b: Date) => {
    let revenue = 0, cost = 0;
    for (const s of sales) { const t = +new Date(s.createdAt); if (t >= +a && t < +b) for (const i of s.items) { revenue += i.qty * i.unitPriceCents; cost += i.qty * i.unitCostCents; } }
    return { revenue, profit: revenue - cost };
  };
  const cur = totals(from, now), prev = totals(prevFrom, prevTo);
  const delta = prev.revenue ? ((cur.revenue - prev.revenue) / prev.revenue) * 100 : 0;
  const day = (d: Date) => d.toLocaleDateString("en-CA");
  const ex = { inv: 0, op: 0 };
  for (const e of expenses) if (e.date >= day(from) && e.date <= day(now)) ex[e.kind === "inventory" ? "inv" : "op"] += e.amountCents;
  const tag = ytd ? "YTD" : "MTD";
  const pastDue = summarizeAccounts(accounts, sales, +now).filter((a) => !a.closedAt && a.pastDue);
  const low = products.filter((p) => p.stock <= p.minStock);
  const runOut = forecast(sales, products.filter((p) => p.active), now)
    .map((f) => ({ id: f.product.id, name: f.product.name, daysLeft: f.product.stock <= 0 ? 0 : f.daysLeft }))
    .filter((f): f is RunOutItem => f.daysLeft !== null)
    .sort((a, b) => a.daysLeft - b.daysLeft);
  const lastDays = (n: number) => bestSellers(sales, products, +now - n * 86400000, +now);
  const top = { week: lastDays(7), month: lastDays(30), quarter: lastDays(90) };
  const net = cur.profit - ex.op;

  return (
    <>
      <div className="row between wrap"><h1>Dashboard</h1><Link className="btn" href="/pos">New sale</Link></div>
      <p className="sub">Everything the store needs at a glance — updated the moment a sale is paid.</p>
      {!products.length && <div className="note" style={{ marginBottom: 16 }}>Start by filling in your <Link href="/settings"><u>business details</u></Link>, then <Link href="/manage/products/new"><u>add your first product</u></Link>.</div>}
      {pastDue.length > 0 && (
        <div className="card" style={{ marginBottom: 16, borderColor: "#efc6cd" }}>
          <div className="row between"><h2 style={{ color: "var(--bad)" }}>Invoices past due <span className="badge b-bad">{pastDue.length}</span></h2><Link className="btn ghost sm" href="/accounts">Open accounts</Link></div>
          <ul className="list">
            {pastDue.slice(0, 6).map((a) => <li key={a.id}><Link className="tlink" href={`/accounts/${a.id}`}>{accountNo(a.id)} · <b>{a.customer}</b></Link><span><b>{money(a.totalCents)}</b> <small className="mute">opened {dateShort(a.openedAt)} · {a.daysOpen} days</small></span></li>)}
          </ul>
        </div>
      )}
      <div className="tabs" role="group" aria-label="Period">
        <Link className={ytd ? "" : "on"} href="/">Month to date (MTD)</Link>
        <Link className={ytd ? "on" : ""} href="/?p=ytd">Year to date (YTD)</Link>
      </div>
      <div className="grid g4">
        <div className="card kpi"><div className="l">Sales ({tag})</div><div className="v">{money0(cur.revenue)}</div><div className="d">{ytd ? "Last year" : "Last month"} to date: {money0(prev.revenue)} ({delta >= 0 ? "+" : "−"}{Math.abs(delta).toFixed(0)}%)</div></div>
        <div className="card kpi"><div className="l">Gross profit ({tag})</div><div className="v">{money0(cur.profit)}</div><div className="d">{cur.revenue ? ((cur.profit / cur.revenue) * 100).toFixed(0) : 0}% margin on {money0(cur.revenue)}</div></div>
        <div className="card kpi"><div className="l">Operating expenses ({tag})</div><div className="v">{money0(ex.op)}</div><div className="d">Inventory purchases: {money0(ex.inv)}</div></div>
        <div className="card kpi"><div className="l">Est. net profit ({tag})</div><div className="v" style={{ color: net >= 0 ? "var(--ok)" : "var(--bad)" }}>{money0(net)}</div><div className="d">Gross profit − operating expenses</div></div>
      </div>
      <div className="grid split-wide" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="row between"><h2>Revenue vs profit — last 12 months</h2><Link className="btn ghost sm" href="/reports">Full reports</Link></div>
          <ComboChart labels={months.map((m) => m.label)} bars={[{ name: "Revenue", color: "#820019", values: months.map((m) => m.revenue) }]} lines={[{ name: "Profit", color: "#2f7d4f", values: months.map((m) => m.profit) }]} />
        </div>
        <div className="card">
          <div className="row between"><h2>Low-stock alerts <span className="badge b-bad">{low.length}</span></h2><Link className="btn ghost sm" href="/inventory">Inventory</Link></div>
          <ul className="list">
            {low.slice(0, 6).map((p) => (
              <li key={p.id}><span>{p.name}</span><span><b>{num(p.stock)}</b> <small style={{ color: "var(--mute)" }}>/ min {p.minStock} {plural(p.unit)}</small></span></li>
            ))}
            {!low.length && <li>All products are above their minimum.</li>}
          </ul>
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <RunOutCard items={runOut} />
        <BestSellersCard presets={top} />
      </div>
    </>
  );
}
