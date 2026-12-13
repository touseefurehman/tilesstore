import { notFound } from "next/navigation";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { requireUser } from "@/lib/auth";
import { money, dateShort, plural } from "@/lib/format";
import { PAYMENT_METHODS, accountNo, isFree } from "@/lib/types";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

/** One line of text where **stars** mark bold words. */
const Rich = ({ text }: { text: string }) => <>{text.split("**").map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t))}</>;
const amount = (cents: number) => (cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getStore();
  const user = await requireUser();
  const [sale, products, biz] = await Promise.all([store.getSale(+id), store.listProducts(), store.getSettings()]);
  // a cashier can open only the invoices they made (changing the number in the address shows nothing else)
  if (!sale || (user.role === "cashier" && sale.cashier !== user.username)) notFound();
  const admin = user.role === "admin";
  const customer = sale.customerId ? await store.getCustomer(sale.customerId) : null;
  const servedBy = !sale.cashier ? "" : sale.cashier === process.env.ADMIN_USERNAME ? sale.cashier : (await store.staffLogin(sale.cashier))?.name ?? sale.cashier;
  const saved = sale.items.reduce((a, i) => a + i.qty * (i.listPriceCents - i.unitPriceCents), 0);
  const policy = biz.returnPolicy.split("\n").filter((l) => l.trim());
  return (
    <>
      <div className="row noprint" style={{ maxWidth: 816, margin: "0 auto 14px" }}>
        <Link className="btn ghost sm" href="/pos">+ New sale</Link>
        <Link className="btn ghost sm" href="/invoices">{admin ? "All invoices" : "My sales"}</Link>
        {admin && customer && <Link className="btn ghost sm" href={`/customers/${customer.id}`}>Customer history</Link>}
        {admin && sale.accountId && <Link className="btn ghost sm" href={`/accounts/${sale.accountId}`}>Account invoice {accountNo(sale.accountId)}</Link>}
        <PrintButton />
      </div>
      <div className="invoice inv">
        <div className="inv-band"><span className="inv-name">{biz.businessName}</span><span className="inv-word">INVOICE</span></div>
        <div className="inv-biz">
          {biz.address && <div style={{ whiteSpace: "pre-line" }}>{biz.address}</div>}
          <div>{[biz.phone, biz.email].filter(Boolean).join(" · ")}</div>
          {biz.taxNumber && <div>GST No. {biz.taxNumber}</div>}
        </div>

        <div className="inv-head">
          <div>
            <div className="inv-label">SOLD TO:</div>
            <div className="inv-sold"><b>{sale.customer}</b></div>
            {customer && [customer.address, customer.phone, customer.email].filter(Boolean).map((t) => <div key={t} style={{ whiteSpace: "pre-line" }}>{t}</div>)}
          </div>
          <table className="inv-meta">
            <tbody>
              <tr><th>INVOICE NUMBER</th><td>{sale.invoiceNo}</td></tr>
              <tr><th>INVOICE DATE</th><td>{dateShort(sale.createdAt)}</td></tr>
              {servedBy && <tr><th>SERVED BY</th><td>{servedBy}</td></tr>}
              <tr><th>PAYMENT</th><td>{sale.accountId ? `Open account ${accountNo(sale.accountId)}` : <>{PAYMENT_METHODS[sale.paymentMethod]}{sale.paymentRef && ` · ${sale.paymentRef}`}</>}</td></tr>
            </tbody>
          </table>
        </div>

        <table className="inv-lines">
          <thead><tr><th className="c">QTY</th><th>DESCRIPTION</th><th className="r">UNIT PRICE</th><th className="r">DISCOUNT</th><th className="r">AMOUNT</th></tr></thead>
          <tbody>
            {sale.items.map((i, k) => {
              const p = products.find((x) => x.id === i.productId);
              const off = i.qty * (i.listPriceCents - i.unitPriceCents);
              return (
                <tr key={k}>
                  <td className="c">{i.qty}<br /><small>{p ? (i.qty === 1 ? p.unit : plural(p.unit)) : ""}</small></td>
                  <td>{p?.name}{p?.sku && <><br /><small>{p.sku}</small></>}</td>
                  <td className="r">{amount(i.listPriceCents)}</td>
                  <td className="r">{isFree(i) ? <b className="inv-free">FREE</b> : off > 0 ? `−${amount(off)}` : ""}</td>
                  <td className="r">{amount(i.qty * i.unitPriceCents)}</td>
                </tr>
              );
            })}
            <tr className="inv-fill"><td /><td /><td /><td /><td /></tr>
          </tbody>
        </table>

        <div className="inv-foot">
          <div className="inv-policy">{policy.map((l, k) => <div key={k}><Rich text={l} /></div>)}</div>
          <table className="inv-totals">
            <tbody>
              <tr><th>SUBTOTAL</th><td>{amount(sale.subtotalCents + saved)}</td></tr>
              {saved > 0 && <tr><th>DISCOUNT</th><td>−{amount(saved)}</td></tr>}
              {sale.taxes.map((t) => <tr key={t.name}><th>{t.name.toUpperCase()} ({t.pct}%)</th><td>{amount(t.cents)}</td></tr>)}
              <tr className="inv-total"><th>{sale.accountId ? "TOTAL ON ACCOUNT" : "TOTAL"}</th><td>{money(sale.totalCents)}</td></tr>
            </tbody>
          </table>
        </div>

        {biz.invoiceNote && <p className="inv-thanks">{biz.invoiceNote.toUpperCase()}</p>}
        {sale.discountBy && <p className="noprint mute" style={{ fontSize: 13, textAlign: "center" }}>Discount or free items approved by <b>{sale.discountBy}</b>.</p>}
      </div>
    </>
  );
}
