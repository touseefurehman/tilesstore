/** Money off one unit of a product: a percentage, or an amount in cents. */
export type Discount = { kind: "pct" | "amt"; value: number };

export const validDiscount = (d: Discount) =>
  d.kind === "pct" ? Number.isFinite(d.value) && d.value >= 0 && d.value <= 100
  : d.kind === "amt" && Number.isInteger(d.value) && d.value >= 0;

/** Unit price after the discount, in whole cents and never below zero. */
export const discounted = (priceCents: number, d?: Discount) =>
  !d ? priceCents : Math.max(0, d.kind === "pct" ? Math.round(priceCents * (1 - d.value / 100)) : priceCents - d.value);
