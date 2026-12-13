import { notFound } from "next/navigation";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { requireUser } from "@/lib/auth";
import { dateShort, money, plural } from "@/lib/format";
import { roundCash } from "@/lib/settings";
import { InvoiceSheet } from "@/components/InvoiceSheet";
import { PAYMENT_METHODS, accountNo, isFree } from "@/lib/types";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = getStore();
  const user = await requireUser();
  const [sale, products, biz] = await Promise.all([store.getSale(+id), store.listProducts(), store.getSettings()]);
  // a cashier can open only the invoices they made (changing the number in the address shows nothing else)
  if (!sale || (user.role === "cashier" && sale.cashier !== user.username)) notFound();
  const admin = user.role === "admin";
  const customer = sale.customerId ? await store.getCustomer(sale.customerId) : null;
  const servedBy = !biz.invoiceShowServedBy || !sale.cashier ? "" : sale.cashier === process.env.ADMIN_USERNAME ? sale.cashier : (await store.staffLogin(sale.cashier))?.name ?? sale.cashier;
  // Canada has no pennies: a cash payment is rounded to the nearest 5 cents (Settings → Checkout)
  const cashRounded = biz.cashRounding && sale.paymentMethod === "cash" && !sale.accountId ? roundCash(sale.totalCents) : null;
  const saved = sale.items.reduce((a, i) => a + i.qty * (i.listPriceCents - i.unitPriceCents), 0);
  return (
    <>
      <div className="row noprint" style={{ maxWidth: 816, margin: "0 auto 14px" }}>
        <Link className="btn ghost sm" href="/pos">+ New sale</Link>
        <Link className="btn ghost sm" href="/invoices">{admin ? "All invoices" : "My sales"}</Link>
        {admin && customer && <Link className="btn ghost sm" href={`/customers/${customer.id}`}>Customer history</Link>}
        {admin && sale.accountId && <Link className="btn ghost sm" href={`/accounts/${sale.accountId}`}>Account invoice {accountNo(sale.accountId)}</Link>}
        {admin && <Link className="btn ghost sm" href="/settings/invoice">Change colours</Link>}
        <PrintButton />
      </div>
      <InvoiceSheet
        biz={biz}
        theme={biz.invoiceTheme}
        soldTo={{ name: sale.customer, lines: customer ? [customer.address, customer.phone, customer.email].filter(Boolean) : [] }}
        meta={[
          ["INVOICE NUMBER", sale.invoiceNo],
          ["INVOICE DATE", dateShort(sale.createdAt)],
          ...(servedBy ? [["SERVED BY", servedBy] as [string, string]] : []),
          ["PAYMENT", sale.accountId ? `Open account ${accountNo(sale.accountId)}` : <>{PAYMENT_METHODS[sale.paymentMethod]}{sale.paymentRef && ` · ${sale.paymentRef}`}</>],
        ]}
        rows={sale.items.map((i) => {
          const p = products.find((x) => x.id === i.productId);
          return {
            qty: i.qty, unit: p ? (i.qty === 1 ? p.unit : plural(p.unit)) : "", name: p?.name ?? "", sku: biz.invoiceShowSku ? p?.sku ?? "" : "",
            listCents: i.listPriceCents, offCents: i.qty * (i.listPriceCents - i.unitPriceCents), free: isFree(i), amountCents: i.qty * i.unitPriceCents,
          };
        })}
        subtotalCents={sale.subtotalCents + saved}
        savedCents={saved}
        taxes={sale.taxes}
        totalLabel={sale.accountId ? "TOTAL ON ACCOUNT" : "TOTAL"}
        totalCents={sale.totalCents}
        after={cashRounded !== null && cashRounded !== sale.totalCents ? [["CASH ROUNDING", `${cashRounded > sale.totalCents ? "+" : "−"}${money(Math.abs(cashRounded - sale.totalCents))}`], ["PAID IN CASH", money(cashRounded)]] : []}
      >
        {sale.discountBy && <p className="noprint mute" style={{ fontSize: 13, textAlign: "center" }}>Discount or free items approved by <b>{sale.discountBy}</b>.</p>}
      </InvoiceSheet>
    </>
  );
}
