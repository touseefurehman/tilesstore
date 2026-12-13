import "server-only";
import { validDiscount } from "./discount";
import { UserError } from "./store";
import { isPaymentMethod, type CheckoutInput } from "./types";

/** Checks a cart sent by the browser. */
export function parseCheckout(raw: CheckoutInput): CheckoutInput {
  const id = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new UserError("Bad id."); return n; };
  const lines = (Array.isArray(raw?.lines) ? raw.lines : []).map((l) => ({ productId: id(l.productId), qty: Number(l.qty), discount: l.discount ? { kind: l.discount.kind, value: Number(l.discount.value) } : undefined, free: Number(l.free ?? 0) }));
  if (lines.some((l) => !Number.isInteger(l.qty) || l.qty < 0 || l.qty > 100_000)) throw new UserError("Bad quantity.");
  if (lines.some((l) => l.discount && !validDiscount(l.discount))) throw new UserError("Bad discount.");
  if (lines.some((l) => !Number.isInteger(l.free) || l.free < 0 || l.free > l.qty)) throw new UserError("Bad number of free items.");
  if (!isPaymentMethod(raw.paymentMethod)) throw new UserError("Choose how the customer paid.");
  return {
    customerId: raw.customerId ? id(raw.customerId) : null,
    customer: String(raw.customer ?? "").slice(0, 200),
    customerPhone: String(raw.customerPhone ?? "").trim().slice(0, 40),
    paymentMethod: raw.paymentMethod,
    paymentRef: String(raw.paymentRef ?? "").trim().slice(0, 100),
    discountBy: String(raw.discountBy ?? "").trim().slice(0, 60),
    lines,
  };
}
