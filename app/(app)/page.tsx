import Link from "next/link";
import { getStore } from "@/lib/store";
import { buckets, forecast, bestSellers, expenseTotals } from "@/lib/analytics";
import { money0, num, plural } from "@/lib/format";
import { ComboChart } from "@/components/Charts";
import BestSellersCard from "@/components/BestSellersCard";
import RunOutCard, { type RunOutItem } from "@/components/RunOutCard";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const store = getStore();
  const [products, sales, expenses] = await Promise.all([store.listProducts(), store.listSales(), store.listExpenses()]);
  const now = new Date();
  const months = buckets(sales, "monthly", now);
  const cur = months[months.length - 1], prev = months[months.length - 2];
  const delta = prev.revenue ? ((cur.revenue - prev.revenue) / prev.revenue) * 100 : 0;
  const low = products.filter((p) => p.stock <= p.minStock);
  const runOut = forecast(sales, products.filter((p) => p.active), now)
    .map((f) => ({ id: f.product.id, name: f.product.name, daysLeft: f.product.stock <= 0 ? 0 : f.daysLeft }))
    .filter((f): f is RunOutItem => f.daysLeft !== null)
    .sort((a, b) => a.daysLeft - b.daysLeft);
  const lastDays = (n: number) => bestSellers(sales, products, +now - n * 86400000, +now);
  const top = { week: lastDays(7), month: lastDays(30), quarter: lastDays(90) };
  const ex = expenseTotals(expenses, now);
  const yr = months.reduce((a, b) => ({ revenue: a.revenue + b.revenue, profit: a.profit + b.profit }), { revenue: 0, profit: 0 });
  const net = yr.profit - ex.op;

  return (
    <>
      <div className="row between wrap"><h1>Dashboard</h1><Link className="btn" href="/pos">New sale</Link></div>
      <p className="sub">Everything the store needs at a glance — updated the moment a sale is paid.</p>
      {!products.length && <div className="note" style={{ marginBottom: 16 }}>Start by filling in your <Link href="/settings"><u>business details</u></Link>, then <Link href="/manage/products/new"><u>add your first product</u></Link>.</div>}
      <div className="grid g4">
        <div className="card kpi"><div className="l">Sales this month (so far)</div><div className="v">{money0(cur.revenue)}</div><div className="d">Last month: {money0(prev.revenue)} ({delta >= 0 ? "+" : "−"}{Math.abs(delta).toFixed(0)}% so far)</div></div>
        <div className="card kpi"><div className="l">Gross profit (12 mo)</div><div className="v">{money0(yr.profit)}</div><div className="d">{yr.revenue ? ((yr.profit / yr.revenue) * 100).toFixed(0) : 0}% margin on {money0(yr.revenue)}</div></div>
        <div className="card kpi"><div className="l">Operating expenses (12 mo)</div><div className="v">{money0(ex.op)}</div><div className="d">Inventory purchases: {money0(ex.inv)}</div></div>
        <div className="card kpi"><div className="l">Est. net profit (12 mo)</div><div className="v" style={{ color: net >= 0 ? "var(--ok)" : "var(--bad)" }}>{money0(net)}</div><div className="d">Gross profit − operating expenses</div></div>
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
