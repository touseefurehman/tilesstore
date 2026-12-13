import { clientIp, currentUser } from "./auth";
import { getStore } from "./store";
import { money } from "./format";
import { PAYMENT_METHODS, isFree, type ActivityKind, type Sale } from "./types";

export const ACTIVITY_KINDS: Record<ActivityKind, string> = {
  sale: "Sales", product: "Products", stock: "Stock", purchase: "Supplier invoices", expense: "Expenses", customer: "Customers",
  account: "Open accounts", document: "Documents", staff: "Staff", settings: "Settings", security: "Sign-ins", data: "Data",
};

/**
 * Writes one line to the activity log as the signed-in user (or `who`, e.g. for sign-ins).
 * Never throws: a log failure must not undo or block the change itself.
 */
export async function record(kind: ActivityKind, action: string, detail = "", link = "", who?: { username: string; role: string }) {
  try {
    const user = who ?? (await currentUser());
    let ip = "";
    try { ip = await clientIp(); } catch { /* outside a request */ }
    await getStore().logActivity({ actor: user?.username ?? "", role: user?.role ?? "", kind, action: action.slice(0, 120), detail: detail.slice(0, 500), link: link.slice(0, 200), ip: ip.slice(0, 60) });
  } catch (e) {
    console.error("activity log:", e);
  }
}

/** Logs a completed sale, with free items and who approved a discount. */
export function recordSale(sale: Sale) {
  const free = sale.items.filter(isFree).reduce((a, i) => a + i.qty, 0);
  const off = sale.items.some((i) => !isFree(i) && i.unitPriceCents < i.listPriceCents);
  const extra = [free && `${free} free`, off && "discounted", sale.discountBy && `approved by ${sale.discountBy}`].filter(Boolean).join(", ");
  return record("sale", `Sale ${sale.invoiceNo}`, `${sale.customer} · ${money(sale.totalCents)} · ${PAYMENT_METHODS[sale.paymentMethod]}${sale.accountId ? " (on account)" : ""}${extra ? ` · ${extra}` : ""}`, `/invoices/${sale.id}`);
}
