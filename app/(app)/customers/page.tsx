import Link from "next/link";
import { getStore } from "@/lib/store";
import { money, num, dateShort } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; deleted?: string }> }) {
  const sp = await searchParams;
  const store = getStore();
  const [customers, sales] = await Promise.all([store.listCustomers(), store.listSales()]);
  const stats = new Map<number, { orders: number; spent: number; last: string }>();
  for (const s of sales) {
    if (s.customerId === null) continue;
    const t = stats.get(s.customerId) ?? { orders: 0, spent: 0, last: "" };
    t.orders++;
    t.spent += s.totalCents;
    if (s.createdAt > t.last) t.last = s.createdAt;
    stats.set(s.customerId, t);
  }
  const q = (sp.q ?? "").trim().toLowerCase();
  const list = customers
    .filter((c) => !q || `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q))
    .map((c) => ({ ...c, ...(stats.get(c.id) ?? { orders: 0, spent: 0, last: "" }) }))
    .sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));

  return (
    <>
      {sp.deleted && <div className="msg ok">Customer deleted.</div>}
      <div className="row between wrap">
        <div>
          <h1>Customers</h1>
          <p className="sub">{num(customers.length)} saved. Open one to see their details and every invoice.</p>
        </div>
        <Link className="btn" href="/customers/new">+ Add customer</Link>
      </div>
      <div className="card" style={{ overflowX: "auto" }}>
        <form className="row" method="get" style={{ marginBottom: 12 }}>
          <input name="q" aria-label="Search customers" placeholder="Search name, phone or email" defaultValue={sp.q} style={{ maxWidth: 300 }} />
          <button className="btn ghost">Search</button>
        </form>
        <table>
          <thead><tr><th>Customer</th><th>Phone</th><th>Email</th><th className="r">Invoices</th><th className="r">Total spent</th><th>Last purchase</th><th /></tr></thead>
          <tbody>
            {list.map((c) => (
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
            {!list.length && <tr><td colSpan={7} style={{ color: "var(--mute)", textAlign: "center", padding: 30 }}>No customers match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
