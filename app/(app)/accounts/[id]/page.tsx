import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { summarizeAccounts } from "@/lib/accounts";
import { closeAccount } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { money, dateShort, plural } from "@/lib/format";
import { accountNo, isFree } from "@/lib/types";
import { PrintButton } from "../../invoices/[id]/PrintButton";

export const dynamic = "force-dynamic";

const METHODS = ["Cheque", "E-transfer", "Cash", "Card", "Other"];

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const { id } = await params;
  const store = getStore();
  const [accounts, sales, products, biz] = await Promise.all([store.listAccounts(), store.listSales(), store.listProducts(), store.getSettings()]);
  const a = summarizeAccounts(accounts.filter((x) => x.id === Number(id)), sales)[0];
  if (!a) notFound();
  const customer = await store.getCustomer(a.customerId);
  const subtotal = a.sales.reduce((t, s) => t + s.subtotalCents, 0);
  const taxes = new Map<string, { pct: number; cents: number }>();
  for (const s of a.sales) for (const t of s.taxes) { const x = taxes.get(t.name) ?? { pct: t.pct, cents: 0 }; x.cents += t.cents; taxes.set(t.name, x); }

  return (
    <>
      <div className="row noprint wrap" style={{ maxWidth: 760, margin: "0 auto 14px" }}>
        <Link className="btn ghost sm" href="/accounts">All open accounts</Link>
        <Link className="btn ghost sm" href={`/customers/${a.customerId}`}>Customer history</Link>
        {!a.closedAt && <Link className="btn ghost sm" href={`/pos?customer=${a.customerId}`}>+ Add a sale</Link>}
        <PrintButton />
      </div>
      {!a.closedAt && a.pastDue && <div className="msg err noprint" role="alert" style={{ maxWidth: 760, margin: "0 auto 14px" }}>Past due: this invoice was opened {a.daysOpen} days ago and payment was due on {dateShort(a.dueAt)}.</div>}
      <div className="invoice">
        <div className="row between">
          <div><div style={{ fontSize: 22, fontWeight: 700 }}>{biz.businessName}</div>{[biz.address, biz.phone, biz.email].filter(Boolean).map((t) => <div key={t} style={{ color: "var(--mute)", whiteSpace: "pre-line" }}>{t}</div>)}{biz.taxNumber && <div style={{ color: "var(--mute)" }}>GST No. {biz.taxNumber}</div>}</div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 22, fontWeight: 700 }}>ACCOUNT INVOICE</div><div>{accountNo(a.id)}</div>
            <div style={{ color: "var(--mute)" }}>Opened {dateShort(a.openedAt)}</div>
            <div style={{ color: a.pastDue ? "var(--bad)" : "var(--mute)" }}>{a.closedAt ? `Paid ${dateShort(a.closedAt)}` : `Due ${dateShort(a.dueAt)}`}</div>
          </div>
        </div>
        <p style={{ margin: "22px 0 4px", color: "var(--mute)" }}>Billed to</p><b>{a.customer}</b>
        {customer && [customer.address, customer.phone, customer.email].filter(Boolean).map((t) => <div key={t} style={{ color: "var(--mute)", whiteSpace: "pre-line" }}>{t}</div>)}
        <table style={{ marginTop: 20 }}>
          <thead><tr><th>Date</th><th>Item</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Amount</th></tr></thead>
          <tbody>
            {a.sales.flatMap((s) => s.items.map((i, k) => {
              const p = products.find((x) => x.id === i.productId);
              return (
                <tr key={`${s.id}-${k}`}>
                  <td className="nowrap">{k === 0 ? <><Link className="tlink" href={`/invoices/${s.id}`}>{dateShort(s.createdAt)}</Link><br /><small className="mute">{s.invoiceNo}</small></> : null}</td>
                  <td>{p?.name}<br /><small style={{ color: "var(--mute)" }}>{p?.sku}</small></td>
                  <td className="r">{i.qty} {p ? plural(p.unit) : ""}</td>
                  <td className="r">{isFree(i) ? <><s className="mute">{money(i.listPriceCents)}</s> <b className="free-tag">FREE</b></> : money(i.unitPriceCents)}</td>
                  <td className="r">{money(i.qty * i.unitPriceCents)}</td>
                </tr>
              );
            }))}
            {!a.sales.length && <tr><td colSpan={5} className="empty">No purchases on this invoice yet.</td></tr>}
          </tbody>
        </table>
        <div style={{ marginLeft: "auto", width: 260, marginTop: 16 }}>
          <div className="row between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
          {[...taxes].map(([name, t]) => <div key={name} className="row between"><span>{name} ({t.pct}%)</span><span>{money(t.cents)}</span></div>)}
          <div className="row between" style={{ fontWeight: 700, fontSize: 18, marginTop: 6 }}><span>{a.closedAt ? "Total paid" : "Total due"}</span><span>{money(a.totalCents)}</span></div>
        </div>
        <p style={{ marginTop: 28, color: "var(--mute)", fontSize: 13 }}>
          {a.closedAt ? `Paid by ${a.paidMethod.toLowerCase()}${a.paidRef ? ` · Ref ${a.paidRef}` : ""}. ` : `${a.sales.length} purchase${a.sales.length === 1 ? "" : "s"} on account. Payment due by ${dateShort(a.dueAt)}. `}{biz.invoiceNote}
        </p>
      </div>

      {!a.closedAt && (
        <div className="card noprint" style={{ maxWidth: 760, margin: "16px auto 0" }}>
          <h2>Close this invoice</h2>
          <p className="hint" style={{ margin: "0 0 10px" }}>When the customer pays the full {money(a.totalCents)}, record it here. Their next sale on account will start a new invoice.</p>
          <ActionForm action={closeAccount} submit="Close invoice" confirm={`Mark ${accountNo(a.id)} (${money(a.totalCents)}) as paid?`}>
            <input type="hidden" name="id" value={a.id} />
            <div className="grid g2">
              <div><label>Paid by</label><select name="method" defaultValue="Cheque">{METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
              <div><label>Reference (optional)</label><input name="ref" maxLength={100} placeholder="Cheque or transfer number" /></div>
            </div>
            <label className="check" style={{ marginTop: 10 }}><input type="checkbox" name="paid" value="1" required />Payment of {money(a.totalCents)} received</label>
          </ActionForm>
        </div>
      )}
    </>
  );
}
