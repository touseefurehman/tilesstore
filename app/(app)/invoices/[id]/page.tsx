import { notFound } from "next/navigation";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { money, dateShort, plural } from "@/lib/format";
import { PAYMENT_METHODS, accountNo } from "@/lib/types";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getStore();
  const [sale, products, biz] = await Promise.all([store.getSale(+id), store.listProducts(), store.getSettings()]);
  if (!sale) notFound();
  const customer = sale.customerId ? await store.getCustomer(sale.customerId) : null;
  const saved = sale.items.reduce((a, i) => a + i.qty * (i.listPriceCents - i.unitPriceCents), 0);
  return (
    <>
      <div className="row noprint" style={{ maxWidth: 760, margin: "0 auto 14px" }}>
        <Link className="btn ghost sm" href="/pos">+ New sale</Link>
        <Link className="btn ghost sm" href="/invoices">All invoices</Link>
        {customer && <Link className="btn ghost sm" href={`/customers/${customer.id}`}>Customer history</Link>}
        {sale.accountId && <Link className="btn ghost sm" href={`/accounts/${sale.accountId}`}>Account invoice {accountNo(sale.accountId)}</Link>}
        <PrintButton />
      </div>
      <div className="invoice">
        <div className="row between">
          <div><div style={{ fontSize: 22, fontWeight: 700 }}>{biz.businessName}</div>{[biz.address, biz.phone, biz.email].filter(Boolean).map((t) => <div key={t} style={{ color: "var(--mute)", whiteSpace: "pre-line" }}>{t}</div>)}{biz.taxNumber && <div style={{ color: "var(--mute)" }}>GST No. {biz.taxNumber}</div>}</div>
          <div style={{ textAlign: "right" }}><div style={{ fontSize: 22, fontWeight: 700 }}>INVOICE</div><div>{sale.invoiceNo}</div><div style={{ color: "var(--mute)" }}>{dateShort(sale.createdAt)}</div></div>
        </div>
        <p style={{ margin: "22px 0 4px", color: "var(--mute)" }}>Billed to</p><b>{sale.customer}</b>
        {customer && [customer.address, customer.phone, customer.email].filter(Boolean).map((t) => <div key={t} style={{ color: "var(--mute)", whiteSpace: "pre-line" }}>{t}</div>)}
        <table style={{ marginTop: 20 }}>
          <thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Amount</th></tr></thead>
          <tbody>{sale.items.map((i, k) => { const p = products.find((x) => x.id === i.productId); return <tr key={k}><td>{p?.name}<br /><small style={{ color: "var(--mute)" }}>{p?.sku}</small></td><td className="r">{i.qty} {p ? plural(p.unit) : ""}</td><td className="r">{i.unitPriceCents < i.listPriceCents && <><s style={{ color: "var(--mute)" }}>{money(i.listPriceCents)}</s><br /></>}{money(i.unitPriceCents)}</td><td className="r">{money(i.qty * i.unitPriceCents)}</td></tr>; })}</tbody>
        </table>
        <div style={{ marginLeft: "auto", width: 260, marginTop: 16 }}>
          {saved > 0 && <>
            <div className="row between"><span>Before discount</span><span>{money(sale.subtotalCents + saved)}</span></div>
            <div className="row between" style={{ color: "var(--ok)" }}><span>Discount</span><span>−{money(saved)}</span></div>
          </>}
          <div className="row between"><span>Subtotal</span><span>{money(sale.subtotalCents)}</span></div>
          {sale.taxes.map((t) => <div key={t.name} className="row between"><span>{t.name} ({t.pct}%)</span><span>{money(t.cents)}</span></div>)}
          <div className="row between" style={{ fontWeight: 700, fontSize: 18, marginTop: 6 }}><span>{sale.accountId ? "Total on account" : "Total paid"}</span><span>{money(sale.totalCents)}</span></div>
        </div>
        <p style={{ marginTop: 28, color: "var(--mute)", fontSize: 13 }}>{sale.accountId ? `Charged to open account ${accountNo(sale.accountId)}, payable within 30 days.` : <>Paid by {PAYMENT_METHODS[sale.paymentMethod].toLowerCase()}{sale.paymentRef && ` · Ref ${sale.paymentRef}`}.</>} {biz.invoiceNote}</p>
        {sale.discountBy && <p className="noprint" style={{ color: "var(--mute)", fontSize: 13 }}>Price change approved by <b>{sale.discountBy}</b>.</p>}
      </div>
    </>
  );
}
