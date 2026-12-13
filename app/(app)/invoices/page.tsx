import Link from "next/link";
import { getStore } from "@/lib/store";
import { requireUser } from "@/lib/auth";
import { Filters } from "@/components/Filters";
import { Pager } from "@/components/Pager";
import { discountOf, filterSales, flat, paginate, profitOf, rangeLabel } from "@/lib/filters";
import { money, num, dateShort } from "@/lib/format";
import { PAYMENT_METHODS } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = flat(await searchParams);
  const user = await requireUser();
  const cashier = user.role === "cashier"; // a cashier sees only the sales they made, and no costs or profit
  const store = getStore();
  const [everything, products, customers] = await Promise.all([store.listSales(), store.listProducts(), cashier ? [] : store.listCustomers()]);
  const all = cashier ? everything.filter((s) => s.cashier === user.username) : everything;
  const sales = filterSales(all, products, p);
  const { rows, page, pages } = paginate(sales, p);
  const sum = (f: (s: (typeof sales)[number]) => number) => sales.reduce((a, s) => a + f(s), 0);
  const total = sum((s) => s.totalCents), net = sum((s) => s.subtotalCents), profit = sum(profitOf);
  const taxTotals = new Map<string, number>();
  for (const s of sales) for (const t of s.taxes) taxTotals.set(t.name, (taxTotals.get(t.name) ?? 0) + t.cents);
  const taxText = [...taxTotals].map(([n, c]) => `${n} ${money(c)}`).join(" · ");
  const byName = <T extends { id: number; name: string }>(l: T[]) => [...l].sort((a, b) => a.name.localeCompare(b.name)).map((x): [number, string] => [x.id, x.name]);

  return (
    <>
      <div className="row between wrap"><div><h1>{cashier ? "My sales" : "Sales & invoices"}</h1><p className="sub">{rangeLabel(p)} · {num(sales.length)} sales</p></div><Link className="btn" href="/pos">New sale</Link></div>
      <Filters action="/invoices" params={p} exportKind={cashier ? undefined : "sales"} fields={[
        { type: "search", name: "q", label: "Invoice, customer or reference" },
        { type: "range" },
        ...(cashier ? [] : [{ type: "select" as const, name: "customer", label: "Customer", any: "All customers", options: [["walkin", "Walk-in only"] as [string, string], ...byName(customers)] }]),
        { type: "select", name: "product", label: "Product", any: "All products", options: byName(products) },
        { type: "select", name: "cat", label: "Category", any: "All categories", options: [...new Set(products.map((x) => x.category))].sort().map((c) => [c, c]) },
        { type: "select", name: "pay", label: "Payment", any: "All methods", options: Object.entries(PAYMENT_METHODS) },
        { type: "select", name: "disc", label: "Discount", any: "Any", options: [["yes", "Discounted"], ["no", "Full price"]] },
        { type: "money", name: "min", label: "Total from" }, { type: "money", name: "max", label: "Total to" },
        { type: "select", name: "sort", label: "Sort by", options: [["new", "Newest first"], ["old", "Oldest first"], ["high", "Highest total"], ["low", "Lowest total"], ["customer", "Customer A–Z"]] },
      ]} />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Collected (incl. tax)</div><div className="v">{money(total)}</div><div className="d">{taxText || "No tax"}</div></div>
        <div className="card kpi"><div className="l">Sales before tax</div><div className="v">{money(net)}</div><div className="d">Average sale {money(sales.length ? net / sales.length : 0)}</div></div>
        {!cashier && <div className="card kpi"><div className="l">Gross profit</div><div className="v">{money(profit)}</div><div className="d">{net ? ((profit / net) * 100).toFixed(1) : 0}% margin</div></div>}
        <div className="card kpi"><div className="l">Discounts given</div><div className="v">{money(sum(discountOf))}</div></div>
      </div>
      <div className="card table-card">
        <table>
          <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Payment</th><th className="r">Items</th><th className="r">Discount</th><th className="r">Total</th><th /></tr></thead>
          <tbody>
            {rows.map((s) => { const d = discountOf(s); return (
              <tr key={s.id}>
                <td><Link href={`/invoices/${s.id}`} prefetch={false}><b>{s.invoiceNo}</b></Link></td><td>{dateShort(s.createdAt)}</td>
                <td>{s.customerId && !cashier ? <Link className="tlink" href={`/customers/${s.customerId}`} prefetch={false}>{s.customer}</Link> : <span className="mute">{s.customer}</span>}</td>
                <td><span className="badge b-mute">{PAYMENT_METHODS[s.paymentMethod]}</span> <small className="mute">{s.paymentRef}</small></td>
                <td className="r">{num(s.items.reduce((a, i) => a + i.qty, 0))}</td><td className="r">{d ? money(d) : "—"}</td><td className="r"><b>{money(s.totalCents)}</b></td>
                <td className="r"><Link className="btn ghost sm" href={`/invoices/${s.id}`} prefetch={false}>Open</Link></td>
              </tr>); })}
            {!rows.length && <tr><td colSpan={8} className="empty">No sales match these filters.</td></tr>}
          </tbody>
        </table>
        <Pager path="/invoices" params={p} page={page} pages={pages} total={sales.length} />
      </div>
    </>
  );
}
