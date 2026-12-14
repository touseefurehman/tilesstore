import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { buckets, productStats, yoy, type Period } from "@/lib/analytics";
import { Filters } from "@/components/Filters";
import { dateRange, filterSales, flat, rangeLabel } from "@/lib/filters";
import { PAYMENT_METHODS } from "@/lib/types";
import { money0, num, MONTHS, plural } from "@/lib/format";
import { ComboChart } from "@/components/Charts";
import { getPastRevenue } from "@/lib/pastRevenue";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const sp = flat(await searchParams);
  const period: Period = sp.period === "quarterly" || sp.period === "yearly" ? sp.period : "monthly";
  const store = getStore();
  const [everything, rawSales, customers, past] = await Promise.all([store.listProducts(), store.listSales(), store.listCustomers(), getPastRevenue()]);
  // category / product filters narrow the lines inside each sale, so every figure below follows them
  const products = everything.filter((p) => (!sp.cat || p.category === sp.cat) && (!sp.product || p.id === +sp.product));
  const ids = new Set(products.map((p) => p.id));
  const { cat: _c, product: _p, range: _r, ...people } = sp;
  const sales = filterSales([...rawSales], everything, people)
    .map((s) => ({ ...s, items: s.items.filter((i) => ids.has(i.productId)) })).filter((s) => s.items.length);
  const now = new Date();
  const bs = buckets(sales, period, now);
  const last = bs[bs.length - 1], prev = bs[bs.length - 2];
  const picked = sp.range ? dateRange(sp, now) : null;
  const stats = picked ? productStats(sales, products, ...picked) : productStats(sales, products, last.start, Math.min(last.end, +now + 1));
  // slow movers: use a longer window so a quiet week isn't misleading
  const window = picked ? stats : productStats(sales, products, +new Date(now.getFullYear(), now.getMonth() - (period === "yearly" ? 11 : period === "quarterly" ? 5 : 2), 1), +now);
  const best = [...window].sort((a, b) => b.units - a.units).slice(0, 5);
  const slow = [...window].filter((s) => s.product.stock > 0).sort((a, b) => a.revenue - b.revenue).slice(0, 5);
  const profit = [...window].sort((a, b) => b.profit - a.profit).slice(0, 5);
  // typed-in past totals are whole-store figures, so they only apply when nothing narrows the sales
  const filtered = !!(sp.cat || sp.product || sp.customer || sp.pay);
  const y = yoy(sales, now, filtered ? {} : past);
  const colors = ["#820019", "#2b6cb0", "#a39d8f", "#c98a2b", "#4f8a63", "#7a5ea8"]; // newest year first
  const yoySeries = y.years.map((yr, i) => ({ name: String(yr), color: colors[y.years.length - 1 - i], values: y.data[yr] }));
  const thisYear = yoySeries[yoySeries.length - 1];
  const hasPast = Object.keys(past).length > 0;
  const winLabel = picked ? rangeLabel(sp) : period === "yearly" ? "last 12 months" : period === "quarterly" ? "last 6 months" : "last 3 months";
  const pct = (a: number, b: number) => (b ? `${a >= b ? "▲" : "▼"} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%` : "");

  return (
    <>
      <h1>Reports</h1>
      <p className="sub">What sells, what sits, and what makes the most money — by month, quarter or year.</p>
      <div className="tabs">{(["monthly", "quarterly", "yearly"] as const).map((p) => <Link key={p} href={`/reports?${new URLSearchParams({ ...sp, period: p })}`} className={p === period ? "on" : ""}>{p[0].toUpperCase() + p.slice(1)}</Link>)}</div>
      <Filters action="/reports" params={sp} keep={["period"]} fields={[
        { type: "range" },
        { type: "select", name: "cat", label: "Category", any: "All categories", options: [...new Set(everything.map((x) => x.category))].sort().map((c) => [c, c]) },
        { type: "select", name: "product", label: "Product", any: "All products", options: everything.map((x) => [x.id, x.name]) },
        { type: "select", name: "customer", label: "Customer", any: "All customers", options: [["walkin", "Walk-in only"], ...customers.map((c): [number, string] => [c.id, c.name])] },
        { type: "select", name: "pay", label: "Payment", any: "All methods", options: Object.entries(PAYMENT_METHODS) },
      ]} />
      <p className="hint" style={{ marginTop: -6 }}>The date filter changes the product lists. Charts always show the full {period} history.</p>

      <div className="grid g4">
        <div className="card kpi"><div className="l">Revenue · {last.label}</div><div className="v">{money0(last.revenue)}</div><div className="d">{pct(last.revenue, prev.revenue)} vs {prev.label}</div></div>
        <div className="card kpi"><div className="l">Profit · {last.label}</div><div className="v">{money0(last.profit)}</div><div className="d">{last.revenue ? ((last.profit / last.revenue) * 100).toFixed(0) : 0}% margin</div></div>
        <div className="card kpi"><div className="l">Orders</div><div className="v">{num(last.orders)}</div><div className="d">{pct(last.orders, prev.orders)} vs {prev.label}</div></div>
        <div className="card kpi"><div className="l">Units sold</div><div className="v">{num(last.units)}</div><div className="d">{pct(last.units, prev.units)} vs {prev.label}</div></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Revenue, cost & profit — {period}</h2>
        <ComboChart labels={bs.map((b) => b.label)} bars={[{ name: "Revenue", color: "#820019", values: bs.map((b) => b.revenue) }, { name: "Cost of goods", color: "#8a8478", values: bs.map((b) => b.cost) }]} lines={[{ name: "Profit", color: "#2f7d4f", values: bs.map((b) => b.profit) }]} />
      </div>

      <div className="grid g3" style={{ marginTop: 16 }}>
        <div className="card"><h2>Selling well <small style={{ color: "var(--mute)", fontWeight: 400 }}>({winLabel})</small></h2>
          <ul className="list">{best.map((s) => <li key={s.product.id}><span>{s.product.name}</span><b>{num(s.units)} {plural(s.product.unit)}</b></li>)}</ul></div>
        <div className="card"><h2>Slow-moving <small style={{ color: "var(--mute)", fontWeight: 400 }}>({winLabel})</small></h2>
          <ul className="list">{slow.map((s) => <li key={s.product.id}><span>{s.product.name}<br /><small style={{ color: "var(--mute)" }}>{s.product.stock} in stock</small></span><b>{num(s.units)} sold</b></li>)}</ul></div>
        <div className="card"><h2>Highest profit <small style={{ color: "var(--mute)", fontWeight: 400 }}>({winLabel})</small></h2>
          <ul className="list">{profit.map((s) => <li key={s.product.id}><span>{s.product.name}<br /><small style={{ color: "var(--mute)" }}>{s.marginPct.toFixed(0)}% margin</small></span><b>{money0(s.profit)}</b></li>)}</ul></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Month-by-month comparison across years (revenue)</h2>
        <ComboChart labels={MONTHS} bars={[{ ...thisYear, name: `${thisYear.name} (bars)`, color: "#e9b79c" }]} lines={yoySeries} series={yoySeries} />
        <p style={{ color: "var(--mute)", fontSize: 13, margin: "8px 0 0" }}>
          Current month is partial. Compare seasons (e.g. the summer outdoor-paver peak) year over year.{" "}
          {filtered && hasPast ? "Past monthly totals you entered are left out while a category, product, customer or payment filter is on. " : ""}
          <Link href="/settings/past-revenue" style={{ color: "var(--brand)" }}>{hasPast ? "Edit past monthly revenue" : "Add revenue from before you used this app"} →</Link>
        </p>
      </div>

      <div className="card table-card" style={{ marginTop: 16 }}>
        <h2>All products — {picked ? rangeLabel(sp) : last.label}</h2>
        <table><thead><tr><th>Product</th><th className="r">Units</th><th className="r">Revenue</th><th className="r">Profit</th><th className="r">Margin</th></tr></thead>
          <tbody>{[...stats].sort((a, b) => b.revenue - a.revenue).map((s) => <tr key={s.product.id}><td>{s.product.name}</td><td className="r">{num(s.units)}</td><td className="r">{money0(s.revenue)}</td><td className="r">{money0(s.profit)}</td><td className="r">{s.revenue ? s.marginPct.toFixed(0) + "%" : "—"}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
