import { money } from "@/lib/format";
import { themeStyle, type InvoiceTheme } from "@/lib/invoiceTheme";

export type InvoiceRow = { qty: number; unit: string; name: string; sku: string; listCents: number; offCents: number; free: boolean; amountCents: number };
export type InvoiceSheetProps = {
  biz: { businessName: string; legalName?: string; address: string; phone: string; email: string; website?: string; taxNumber: string; returnPolicy: string; invoiceNote: string };
  theme: InvoiceTheme;
  soldTo: { name: string; lines: string[] };
  meta: [string, React.ReactNode][];
  rows: InvoiceRow[];
  subtotalCents: number; // before discounts
  savedCents: number;
  taxes: { name: string; pct: number; cents: number }[];
  totalLabel: string;
  totalCents: number;
  after?: [string, string][]; // rows under the total, e.g. cash rounding
  children?: React.ReactNode; // shown under the thank-you line, on screen only
};

/** One line of text where **stars** mark bold words. */
const Rich = ({ text }: { text: string }) => <>{text.split("**").map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t))}</>;
const amount = (cents: number) => (cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The printed customer invoice. Used by the invoice page and by the live preview in Settings → Invoice colours. */
export function InvoiceSheet({ biz, theme, soldTo, meta, rows, subtotalCents, savedCents, taxes, totalLabel, totalCents, after = [], children }: InvoiceSheetProps) {
  const policy = biz.returnPolicy.split("\n").filter((l) => l.trim());
  return (
    <div className="invoice inv" style={themeStyle(theme)}>
      <div className="inv-band"><span className="inv-name">{biz.businessName}</span><span className="inv-word">INVOICE</span></div>
      <div className="inv-biz">
        {biz.legalName && biz.legalName !== biz.businessName && <div>{biz.legalName}</div>}
        {biz.address && <div style={{ whiteSpace: "pre-line" }}>{biz.address}</div>}
        <div>{[biz.phone, biz.email, biz.website].filter(Boolean).join(" · ")}</div>
        {biz.taxNumber && <div>GST No. {biz.taxNumber}</div>}
      </div>

      <div className="inv-head">
        <div>
          <div className="inv-label">SOLD TO:</div>
          <div className="inv-sold"><b>{soldTo.name}</b></div>
          {soldTo.lines.map((t) => <div key={t} style={{ whiteSpace: "pre-line" }}>{t}</div>)}
        </div>
        <table className="inv-meta">
          <tbody>{meta.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody>
        </table>
      </div>

      <table className="inv-lines">
        <thead><tr><th className="c">QTY</th><th>DESCRIPTION</th><th className="r">UNIT PRICE</th><th className="r">DISCOUNT</th><th className="r">AMOUNT</th></tr></thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={k}>
              <td className="c">{r.qty}<br /><small>{r.unit}</small></td>
              <td>{r.name}{r.sku && <><br /><small>{r.sku}</small></>}</td>
              <td className="r">{amount(r.listCents)}</td>
              <td className="r">{r.free ? <b className="inv-free">FREE</b> : r.offCents > 0 ? `−${amount(r.offCents)}` : ""}</td>
              <td className="r">{amount(r.amountCents)}</td>
            </tr>
          ))}
          <tr className="inv-fill"><td /><td /><td /><td /><td /></tr>
        </tbody>
      </table>

      <div className="inv-foot">
        <div className="inv-policy">{policy.map((l, k) => <div key={k}><Rich text={l} /></div>)}</div>
        <table className="inv-totals">
          <tbody>
            <tr><th>SUBTOTAL</th><td>{amount(subtotalCents)}</td></tr>
            {savedCents > 0 && <tr><th>DISCOUNT</th><td>−{amount(savedCents)}</td></tr>}
            {taxes.map((t) => <tr key={t.name}><th>{t.name.toUpperCase()} ({t.pct}%)</th><td>{amount(t.cents)}</td></tr>)}
            <tr className="inv-total"><th>{totalLabel}</th><td>{money(totalCents)}</td></tr>
            {after.map(([k, v]) => <tr key={k} className="inv-after"><th>{k}</th><td>{v}</td></tr>)}
          </tbody>
        </table>
      </div>

      {biz.invoiceNote && <p className="inv-thanks">{biz.invoiceNote.toUpperCase()}</p>}
      {children}
    </div>
  );
}
