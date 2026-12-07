import Link from "next/link";
import { getStore } from "@/lib/store";
import { buckets, forecast, productStats, expenseTotals } from "@/lib/analytics";
import { money0, num, plural } from "@/lib/format";
import { ComboChart } from "@/components/Charts";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const store = getStore();
  const [products, sales, expenses] = await Promise.all([store.listProducts(), store.listSales(), store.listExpenses()]);
  const now = new Date();
  const months = buckets(sales, "monthly", now);
  const cur = months[months.length - 1], prev = months[months.length - 2];
  const delta = prev.revenue ? ((cur.revenue - prev.revenue) / prev.revenue) * 100 : 0;
  const low = products.filter((p) => p.stock <= p.minStock);
  const fc = forecast(sales, products.filter((p) => p.active), now).filter((f) => f.risk === "1m" || f.risk === "out").sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
  const top = productStats(sales, products, +new Date(now.getFullYear(), now.getMonth() - 2, 1), +now).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const ex = expenseTotals(expenses, now);
  const yr = months.reduce((a, b) => ({ revenue: a.revenue + b.revenue, profit: a.profit + b.profit }), { revenue: 0, profit: 0 });
  const net = yr.profit - ex.op;

  return (
    <>
      <h1>Dashboard</h1>
      <p className="sub">Everything the store needs at a glance — updated the moment a sale is paid.</p>
      <div className="grid g4">
        <div className="card kpi"><div className="l">Sales this month (so far)</div><div className="v">{money0(cur.revenue)}</div><div className="d">Last month: {money0(prev.revenue)} ({delta >= 0 ? "+" : "−"}{Math.abs(delta).toFixed(0)}% so far)</div></div>
        <div className="card kpi"><div className="l">Gross profit (12 mo)</div><div className="v">{money0(yr.profit)}</div><div className="d">{((yr.profit / yr.revenue) * 100).toFixed(0)}% margin on {money0(yr.revenue)}</div></div>
        <div className="card kpi"><div className="l">Operating expenses (12 mo)</div><div className="v">{money0(ex.op)}</div><div className="d">Inventory purchases: {money0(ex.inv)}</div></div>
        <div className="card kpi"><div className="l">Est. net profit (12 mo)</div><div className="v" style={{ color: net >= 0 ? "var(--ok)" : "var(--bad)" }}>{money0(net)}</div><div className="d">Gross profit − operating expenses</div></div>
      </div>
      <div className="grid g2" style={{ marginTop: 16, gridTemplateColumns: "1.6fr 1fr" }}>
        <div className="card">
          <div className="row between"><h2>Revenue vs profit — last 12 months</h2><Link className="btn ghost sm" href="/reports">Full reports</Link></div>
          <ComboChart labels={months.map((m) => m.label)} bars={[{ name: "Revenue", color: "#b4532a", values: months.map((m) => m.revenue) }]} lines={[{ name: "Profit", color: "#2f7d4f", values: months.map((m) => m.profit) }]} />
        </div>
        <div className="card">
          <div className="row between"><h2>Low-stock alerts <span className="badge b-bad">{low.length}</span></h2><Link className="btn ghost sm" href="/inventory">Inventory</Link></div>
          <ul className="list">
            {low.slice(0, 6).map((p) => (
              <li key={p.id}><span>{p.name}</span><span><b>{num(p.stock)}</b> <small style={{ color: "var(--mute)" }}>/ min {p.minStock} {plural(p.unit)}</small></span></li>
            ))}
            {!low.length && <li>All products above minimum 🎉</li>}
          </ul>
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Will run out within a month</h2>
          <ul className="list">
            {fc.slice(0, 6).map((f) => (
              <li key={f.product.id}><span>{f.product.name}</span><span className="badge b-warn">{f.daysLeft !== null ? `~${Math.max(0, Math.round(f.daysLeft))} days left` : "out"}</span></li>
            ))}
            {!fc.length && <li>Nothing at risk in the next 30 days.</li>}
          </ul>
        </div>
        <div className="card">
          <h2>Best sellers — last 3 months</h2>
          <ul className="list">
            {top.map((t) => <li key={t.product.id}><span>{t.product.name}</span><span><b>{money0(t.revenue)}</b> <small style={{ color: "var(--mute)" }}>{num(t.units)} {plural(t.product.unit)}</small></span></li>)}
          </ul>
        </div>
      </div>
    </>
  );
}
