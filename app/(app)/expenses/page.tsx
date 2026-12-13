import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { Filters } from "@/components/Filters";
import { Pager } from "@/components/Pager";
import { filterExpenses, flat, paginate, rangeLabel } from "@/lib/filters";
import { money, money0, num, dateShort } from "@/lib/format";
import { ExpenseForm } from "./ExpenseForm";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  // `product` and `qty` pre-fill the form (from "Order" links), so the list's product filter is called `item`
  const { product, qty, deleted, ...p } = flat(await searchParams);
  const store = getStore();
  const [products, all, settings] = await Promise.all([store.listProducts(), store.listExpenses(), store.getSettings()]);
  const list = filterExpenses(all, p);
  const { rows, page, pages } = paginate(list, p);
  const sum = (kind: string) => list.reduce((a, e) => a + (e.kind === kind ? e.amountCents : 0), 0);
  const byCat = new Map<string, number>();
  for (const e of list) if (e.kind === "operating") byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountCents);
  const maxCat = Math.max(1, ...byCat.values());
  const unique = (f: (e: (typeof all)[number]) => string) => [...new Set(all.map(f))].sort().map((v): [string, string] => [v, v]);

  return (
    <>
      {deleted && <div className="msg ok">Expense deleted.</div>}
      <h1>Expenses</h1>
      <p className="sub">{rangeLabel(p)} · {num(list.length)} expenses. Inventory purchases add to stock.</p>
      <Filters action="/expenses" params={p} exportKind="expenses" fields={[
        { type: "search", name: "q", label: "Vendor or description" },
        { type: "range" },
        { type: "select", name: "kind", label: "Type", any: "All types", options: [["operating", "Operating"], ["inventory", "Inventory"]] },
        { type: "select", name: "cat", label: "Category", any: "All categories", options: unique((e) => e.category) },
        { type: "select", name: "vendor", label: "Vendor", any: "All vendors", options: unique((e) => e.vendor) },
        { type: "select", name: "item", label: "Product", any: "All products", options: products.map((x) => [x.id, x.name]) },
        { type: "money", name: "min", label: "Amount from" }, { type: "money", name: "max", label: "Amount to" },
        { type: "select", name: "sort", label: "Sort by", options: [["new", "Newest first"], ["old", "Oldest first"], ["high", "Highest amount"], ["low", "Lowest amount"], ["vendor", "Vendor A–Z"]] },
      ]} />
      <div className="grid g3">
        <div className="card kpi"><div className="l">Inventory purchases</div><div className="v">{money0(sum("inventory"))}</div></div>
        <div className="card kpi"><div className="l">Operating expenses</div><div className="v">{money0(sum("operating"))}</div></div>
        <div className="card kpi"><div className="l">Total</div><div className="v">{money0(sum("inventory") + sum("operating"))}</div></div>
      </div>
      <div className="grid split-form" style={{ marginTop: 16 }}>
        <div className="grid">
          <ExpenseForm key={`${product}-${qty}`} products={products.filter((x) => x.active)} defaultProduct={product ? +product : undefined} defaultQty={qty ? +qty : undefined} buyer={settings.businessName} />
          {byCat.size > 0 && <div className="card"><h2>Operating by category</h2>{[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => <div key={c} style={{ marginBottom: 8 }}><div className="row between"><small>{c}</small><small>{money0(v)}</small></div><div className="bar"><i style={{ width: `${(v / maxCat) * 100}%` }} /></div></div>)}</div>}
        </div>
        <div className="card table-card">
          <table>
            <thead><tr><th>Date</th><th>Vendor</th><th>Type</th><th>Description</th><th className="r">Amount</th><th /></tr></thead>
            <tbody>
              {rows.map((e) => <tr key={e.id}><td className="nowrap">{dateShort(e.date + "T12:00:00")}</td><td>{e.vendor}</td><td><span className={`badge ${e.kind === "inventory" ? "b-blue" : "b-mute"}`}>{e.kind === "inventory" ? "Inventory" : e.category}</span></td><td>{e.description}</td><td className="r">{money(e.amountCents)}</td><td className="r"><Link className="btn ghost sm" href={`/expenses/${e.id}`} prefetch={false}>Edit</Link></td></tr>)}
              {!rows.length && <tr><td colSpan={6} className="empty">No expenses match these filters.</td></tr>}
            </tbody>
          </table>
          <Pager path="/expenses" params={p} page={page} pages={pages} total={list.length} />
        </div>
      </div>
    </>
  );
}
