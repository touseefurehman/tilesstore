import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { forecast } from "@/lib/analytics";
import { money, num, dateShort, plural } from "@/lib/format";
import { Filters } from "@/components/Filters";
import { filterForecast, flat } from "@/lib/filters";
import Link from "next/link";

export const dynamic = "force-dynamic";

const RISK = {
  out: ["Out of stock", "b-bad"], "1m": ["Runs out < 1 month", "b-bad"], "3m": ["Runs out < 3 months", "b-warn"], "6m": ["Runs out < 6 months", "b-blue"], ok: ["OK for 6+ months", "b-ok"],
} as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const params = flat(await searchParams);
  const store = getStore();
  const [products, sales] = await Promise.all([store.listProducts(), store.listSales()]);
  const active = products.filter((p) => p.active);
  const all = forecast(sales, active);
  const fc = filterForecast(all, params);
  const count = (r: string) => all.filter((f) => f.risk === r).length;
  return (
    <>
      <h1>Inventory & Forecast</h1>
      <p className="sub">Live stock, margins and a run-out forecast built from your own sales history (recent trend + same-season last year).</p>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Out / run out &lt; 1 month</div><div className="v" style={{ color: "var(--bad)" }}>{count("out") + count("1m")}</div></div>
        <div className="card kpi"><div className="l">Run out in 1–3 months</div><div className="v" style={{ color: "var(--warn)" }}>{count("3m")}</div></div>
        <div className="card kpi"><div className="l">Run out in 3–6 months</div><div className="v" style={{ color: "var(--blue)" }}>{count("6m")}</div></div>
        <div className="card kpi"><div className="l">Below minimum level</div><div className="v">{products.filter((p) => p.active && p.stock <= p.minStock).length}</div></div>
      </div>
      <Filters action="/inventory" params={params} exportKind="inventory" fields={[
        { type: "search", name: "q", label: "Product or SKU" },
        { type: "select", name: "cat", label: "Category", any: "All categories", options: [...new Set(active.map((p) => p.category))].sort().map((c) => [c, c]) },
        { type: "select", name: "status", label: "Status", any: "All", options: [["low", "Below minimum"], ["reorder", "Needs reordering"], ...Object.entries(RISK).map(([k, [l]]): [string, string] => [k, l]), ["idle", "Not selling"]] },
        { type: "select", name: "sort", label: "Sort by", options: [["soon", "Runs out soonest"], ["name", "Name A–Z"], ["stock", "Lowest stock"], ["fast", "Fastest selling"], ["order", "Largest order"], ["margin", "Highest profit per unit"]] },
      ]} />
      <div className="card table-card">
        <table>
          <thead><tr><th>Product</th><th className="r">In stock</th><th className="r">Min</th><th className="r">Cost</th><th className="r">Price</th><th className="r">Profit / unit</th><th className="r">Avg / day</th><th className="r">Need 1 / 3 / 6 mo</th><th>Forecast</th><th>Est. run-out</th><th className="r">Suggested order</th></tr></thead>
          <tbody>
            {fc.map((f) => {
              const p = f.product, [label, cls] = RISK[f.risk];
              return (
                <tr key={p.id}>
                  <td><Link href={`/manage/products/${p.id}`}><b>{p.name}</b></Link><br /><small style={{ color: "var(--mute)" }}>{p.sku} · {p.category}</small></td>
                  <td className="r"><b>{num(p.stock)}</b> <small>{plural(p.unit)}</small>{p.stock <= p.minStock && <><br /><span className="badge b-bad">Low stock</span></>}</td>
                  <td className="r">{p.minStock}</td>
                  <td className="r">{money(p.costCents)}</td>
                  <td className="r">{money(p.priceCents)}</td>
                  <td className="r">{money(p.priceCents - p.costCents)} <small style={{ color: "var(--mute)" }}>({(p.priceCents ? ((p.priceCents - p.costCents) / p.priceCents) * 100 : 0).toFixed(0)}%)</small></td>
                  <td className="r">{f.perDay.toFixed(1)}</td>
                  <td className="r">{Math.round(f.need30)} / {Math.round(f.need90)} / {Math.round(f.need180)}</td>
                  <td><span className={`badge ${cls}`}>{label}</span></td>
                  <td>{f.runOutDate && f.risk !== "ok" ? dateShort(f.runOutDate) : f.daysLeft === null ? "not selling" : "> 6 months"}</td>
                  <td className="r">{f.reorderQty ? <Link className="btn ghost sm" href={`/expenses?product=${p.id}&qty=${f.reorderQty}`}>Order {f.reorderQty}</Link> : "—"}</td>
                </tr>
              );
            })}
            {!fc.length && <tr><td colSpan={11} className="empty">No products match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
