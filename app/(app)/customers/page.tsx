import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { Filters } from "@/components/Filters";
import { Pager } from "@/components/Pager";
import { filterCustomers, flat, paginate } from "@/lib/filters";
import { money, num, dateShort } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const { deleted, ...sp } = flat(await searchParams);
  const store = getStore();
  const [customers, sales] = await Promise.all([store.listCustomers(), store.listSales()]);
  const list = filterCustomers(customers, sales, sp);
  const { rows, page, pages } = paginate(list, sp);

  return (
    <>
      {deleted && <div className="msg ok">Customer deleted.</div>}
      <div className="row between wrap">
        <div>
          <h1>Customers</h1>
          <p className="sub">{num(customers.length)} saved. Open one to see their details and every invoice.</p>
        </div>
        <Link className="btn" href="/customers/new">+ Add customer</Link>
      </div>
      <Filters action="/customers" params={sp} exportKind="customers" fields={[
        { type: "search", name: "q", label: "Name, phone, email or address" },
        { type: "select", name: "active", label: "Last purchase", any: "Any time", options: [["30", "In the last 30 days"], ["90", "In the last 90 days"], ["lost", "Not for 90+ days"], ["never", "Never bought"]] },
        { type: "money", name: "min", label: "Spent at least" },
        { type: "select", name: "sort", label: "Sort by", options: [["spent", "Highest spend"], ["orders", "Most invoices"], ["last", "Latest purchase"], ["added", "Newest customer"], ["name", "Name A–Z"]] },
      ]} />
      <div className="card table-card">
        <table>
          <thead><tr><th>Customer</th><th>Phone</th><th>Email</th><th className="r">Invoices</th><th className="r">Total spent</th><th>Last purchase</th><th /></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/customers/${c.id}`}><b>{c.name}</b></Link></td>
                <td>{c.phone || "—"}</td>
                <td>{c.email || "—"}</td>
                <td className="r">{num(c.orders)}</td>
                <td className="r">{money(c.spent)}</td>
                <td>{c.last ? dateShort(c.last) : "—"}</td>
                <td className="r"><Link className="btn ghost sm" href={`/customers/${c.id}`}>Open</Link></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="empty">No customers match.</td></tr>}
          </tbody>
        </table>
        <Pager path="/customers" params={sp} page={page} pages={pages} total={list.length} />
      </div>
    </>
  );
}
