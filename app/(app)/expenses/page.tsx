import Link from "next/link";
import { getStore } from "@/lib/store";
import { expenseTotals } from "@/lib/analytics";
import { money, money0, dateShort } from "@/lib/format";
import { ExpenseForm } from "./ExpenseForm";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ product?: string; qty?: string; deleted?: string }> }) {
  const sp = await searchParams;
  const store = getStore();
  const [products, expenses] = await Promise.all([store.listProducts(), store.listExpenses()]);
  const t = expenseTotals(expenses);
  const recent = [...expenses].sort((a, b) => (a.date < b.date ? 1 : -1) || b.id - a.id).slice(0, 40);
  const byCat = new Map<string, number>();
  for (const e of expenses) if (e.kind === "operating" && +new Date(e.date) > Date.now() - 365 * 864e5) byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountCents);
  const maxCat = Math.max(1, ...byCat.values());
  return (
    <>
      {sp.deleted && <div className="msg ok">Expense deleted.</div>}
      <h1>Expenses</h1>
      <p className="sub">Inventory purchases and operating costs are tracked separately. Upload a receipt and the fields fill themselves in.</p>
      <div className="grid g3">
        <div className="card kpi"><div className="l">Inventory purchases (12 mo)</div><div className="v">{money0(t.inv)}</div></div>
        <div className="card kpi"><div className="l">Operating expenses (12 mo)</div><div className="v">{money0(t.op)}</div></div>
        <div className="card"><h2>Operating by category</h2>{[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => <div key={c} style={{ marginBottom: 6 }}><div className="row between"><small>{c}</small><small>{money0(v)}</small></div><div className="bar"><i style={{ width: `${(v / maxCat) * 100}%` }} /></div></div>)}</div>
      </div>
      <div className="grid" style={{ marginTop: 16, gridTemplateColumns: "380px 1fr", alignItems: "start" }}>
        <ExpenseForm products={products.filter((p) => p.active)} defaultProduct={sp.product ? +sp.product : undefined} defaultQty={sp.qty ? +sp.qty : undefined} />
        <div className="card" style={{ overflowX: "auto" }}>
          <h2>Recent expenses</h2>
          <table><thead><tr><th>Date</th><th>Vendor</th><th>Type</th><th>Description</th><th className="r">Amount</th><th></th></tr></thead>
            <tbody>{recent.map((e) => <tr key={e.id}><td><Link href={`/expenses/${e.id}`} title="Edit">{dateShort(e.date + "T12:00:00")}</Link></td><td>{e.vendor}</td><td><span className={`badge ${e.kind === "inventory" ? "b-blue" : "b-mute"}`}>{e.kind === "inventory" ? "Inventory" : e.category}</span></td><td>{e.description}</td><td className="r">{money(e.amountCents)}</td><td><Link className="btn ghost sm" href={`/expenses/${e.id}`}>Edit</Link></td></tr>)}</tbody></table>
        </div>
      </div>
    </>
  );
}
