/** A price change on one unit of a product: a percentage off, or a new unit price in cents. */
export type Discount = { kind: "pct" | "price"; value: number };

export const validDiscount = (d: Discount) =>
  d.kind === "pct" ? Number.isFinite(d.value) && d.value >= 0 && d.value <= 100
  : d.kind === "price" && Number.isInteger(d.value) && d.value >= 0 && d.value <= 100_000_000;

/** Unit price after the change, in whole cents and never below zero. */
export const discounted = (priceCents: number, d?: Discount) =>
  !d ? priceCents : Math.max(0, d.kind === "pct" ? Math.round(priceCents * (1 - d.value / 100)) : d.value);
