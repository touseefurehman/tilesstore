import Link from "next/link";
import { getStore } from "@/lib/store";
import { money, dateShort } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page() {
  const sales = (await getStore().listSales()).slice(-60).reverse();
  return (
    <>
      <h1>Invoices</h1>
      <p className="sub">Every paid sale creates an invoice automatically — no Excel.</p>
      <div className="card">
        <table><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Payment ref</th><th className="r">Total</th><th /></tr></thead>
          <tbody>{sales.map((s) => <tr key={s.id}><td><b>{s.invoiceNo}</b></td><td>{dateShort(s.createdAt)}</td><td>{s.customerId ? <Link href={`/customers/${s.customerId}`} style={{ textDecoration: "underline" }}>{s.customer}</Link> : s.customer}</td><td>{s.paymentRef}</td><td className="r">{money(s.totalCents)}</td><td className="r"><Link className="btn ghost sm" href={`/invoices/${s.id}`}>Open</Link></td></tr>)}</tbody></table>
        <p style={{ color: "var(--mute)", fontSize: 13 }}>Showing the latest 60.</p>
      </div>
    </>
  );
}
