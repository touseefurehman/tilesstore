import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { deleteCustomer, updateCustomer } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { bestSellers } from "@/lib/analytics";
import { money, money0, num, plural, dateShort } from "@/lib/format";
import { CustomerFields } from "../CustomerFields";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^\d{1,9}$/.test(id)) notFound();
  const store = getStore();
  const c = await store.getCustomer(Number(id));
  if (!c) notFound();
  const [allSales, products] = await Promise.all([store.listSales(), store.listProducts()]);
  const sales = allSales.filter((s) => s.customerId === c.id).reverse(); // newest first
  const spent = sales.reduce((a, s) => a + s.totalCents, 0);
  const top = bestSellers(sales, products, 0, Infinity);

  return (
    <>
      <p><Link href="/customers" style={{ color: "var(--mute)" }}>← All customers</Link></p>
      {sp.saved && <div className="msg ok">Customer added.</div>}
      <div className="row between wrap">
        <div>
          <h1>{c.name}</h1>
          <p className="sub">{[c.phone, c.email].filter(Boolean).join(" · ") || `Customer since ${dateShort(c.createdAt)}`}</p>
        </div>
        <Link className="btn" href={`/pos?customer=${c.id}`}>+ New sale</Link>
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Total spent (incl. tax)</div><div className="v">{money(spent)}</div></div>
        <div className="card kpi"><div className="l">Invoices</div><div className="v">{num(sales.length)}</div></div>
        <div className="card kpi"><div className="l">Average invoice</div><div className="v">{sales.length ? money(spent / sales.length) : "—"}</div></div>
        <div className="card kpi"><div className="l">Last purchase</div><div className="v">{sales.length ? dateShort(sales[0].createdAt) : "—"}</div></div>
      </div>

      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card">
          <h2>Invoices <span className="badge b-mute">{sales.length}</span></h2>
          <div style={{ maxHeight: 620, overflow: "auto" }}>
            <table>
              <thead><tr><th>Invoice</th><th>Date</th><th className="r">Total</th><th /></tr></thead>
              <tbody>
                {sales.map((s) => <tr key={s.id}><td><b>{s.invoiceNo}</b></td><td>{dateShort(s.createdAt)}</td><td className="r">{money(s.totalCents)}</td><td className="r"><Link className="btn ghost sm" href={`/invoices/${s.id}`} prefetch={false}>Open</Link></td></tr>)}
                {!sales.length && <tr><td colSpan={4} style={{ color: "var(--mute)" }}>No invoices yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="grid">
          <ActionForm action={updateCustomer} submit="Save changes" className="card">
            <h2>Details</h2>
            <CustomerFields c={c} />
          </ActionForm>
          {top.length > 0 && (
            <div className="card">
              <h2>Buys the most</h2>
              <ul className="list">{top.map((t) => <li key={t.id}><span>{t.name}</span><span><b>{money0(t.revenue)}</b> <small style={{ color: "var(--mute)" }}>{num(t.units)} {plural(t.unit)}</small></span></li>)}</ul>
            </div>
          )}
          {!sales.length && (
            <div className="card">
              <h2>Delete</h2>
              <p style={{ color: "var(--mute)", marginTop: 0 }}>This customer has no invoices, so they can be removed.</p>
              <ActionForm action={deleteCustomer} submit="Delete customer" danger pendingText="Deleting…" confirm={`Delete ${c.name}? This cannot be undone.`}>
                <input type="hidden" name="id" value={c.id} />
              </ActionForm>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
