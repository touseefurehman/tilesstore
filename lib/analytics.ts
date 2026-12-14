import type { Product, Sale, Expense } from "./types";
import { MONTHS } from "./format";

export type Period = "monthly" | "quarterly" | "yearly";
const DAY = 86400000;

export type Bucket = { label: string; start: number; end: number; revenue: number; cost: number; profit: number; units: number; orders: number };

export function buckets(sales: Sale[], period: Period, now = new Date()): Bucket[] {
  const list: Bucket[] = [];
  const y = now.getFullYear(), m = now.getMonth();
  if (period === "monthly") {
    for (let i = 11; i >= 0; i--) {
      const s = new Date(y, m - i, 1), e = new Date(y, m - i + 1, 1);
      list.push(mk(`${MONTHS[s.getMonth()]} ${String(s.getFullYear()).slice(2)}`, s, e));
    }
  } else if (period === "quarterly") {
    const cq = Math.floor(m / 3);
    for (let i = 7; i >= 0; i--) {
      const s = new Date(y, (cq - i) * 3, 1), e = new Date(y, (cq - i) * 3 + 3, 1);
      list.push(mk(`Q${Math.floor(s.getMonth() / 3) + 1} ${s.getFullYear()}`, s, e));
    }
  } else {
    for (let i = 2; i >= 0; i--) list.push(mk(String(y - i), new Date(y - i, 0, 1), new Date(y - i + 1, 0, 1)));
  }
  function mk(label: string, s: Date, e: Date): Bucket {
    return { label, start: +s, end: +e, revenue: 0, cost: 0, profit: 0, units: 0, orders: 0 };
  }
  for (const s of sales) {
    const t = +new Date(s.createdAt);
    const b = list.find((x) => t >= x.start && t < x.end);
    if (!b) continue;
    b.orders++;
    for (const i of s.items) {
      b.revenue += i.qty * i.unitPriceCents;
      b.cost += i.qty * i.unitCostCents;
      b.units += i.qty;
    }
  }
  for (const b of list) b.profit = b.revenue - b.cost;
  return list;
}

export type ProductStat = { product: Product; units: number; revenue: number; profit: number; marginPct: number };

export function productStats(sales: Sale[], products: Product[], from: number, to: number): ProductStat[] {
  const map = new Map<number, ProductStat>();
  for (const p of products) map.set(p.id, { product: p, units: 0, revenue: 0, profit: 0, marginPct: 0 });
  for (const s of sales) {
    const t = +new Date(s.createdAt);
    if (t < from || t >= to) continue;
    for (const i of s.items) {
      const st = map.get(i.productId)!;
      st.units += i.qty;
      st.revenue += i.qty * i.unitPriceCents;
      st.profit += i.qty * (i.unitPriceCents - i.unitCostCents);
    }
  }
  const out = [...map.values()];
  for (const o of out) o.marginPct = o.revenue ? (o.profit / o.revenue) * 100 : 0;
  return out;
}

/**
 * Revenue per calendar month for year-over-year comparison: every year with any revenue (at most the
 * latest `maxYears`), always including this year and the two before it.
 * `past` holds totals typed in for months before the app was used: where a month has one, it replaces
 * that month's recorded sales (it is the full total), so nothing is counted twice.
 */
export function yoy(sales: Sale[], now = new Date(), past: Record<string, (number | null)[]> = {}, maxYears = 6) {
  const data: Record<number, number[]> = {};
  const row = (y: number) => (data[y] ??= Array(12).fill(0));
  for (const s of sales) {
    const d = new Date(s.createdAt);
    row(d.getFullYear())[d.getMonth()] += s.items.reduce((a, i) => a + i.qty * i.unitPriceCents, 0);
  }
  for (const [y, months] of Object.entries(past)) months.forEach((v, m) => { if (v !== null) row(+y)[m] = v; });
  const cur = now.getFullYear();
  for (const y of [cur - 2, cur - 1, cur]) row(y);
  const years = Object.keys(data).map(Number)
    .filter((y) => y <= cur && (y >= cur - 2 || data[y].some((v) => v > 0)))
    .sort((a, b) => a - b).slice(-maxYears);
  return { years, data };
}

/* -------------------------------- Forecast -------------------------------- */
export type Forecast = {
  product: Product;
  perDay: number;
  daysLeft: number | null; // null = not selling
  runOutDate: string | null;
  need30: number; need90: number; need180: number;
  risk: "ok" | "6m" | "3m" | "1m" | "out";
  reorderQty: number;
};

export function forecast(sales: Sale[], products: Product[], now = new Date()): Forecast[] {
  const t0 = +now;
  // index sales by product once for speed
  const byProd = new Map<number, { t: number; q: number }[]>();
  for (const s of sales) for (const i of s.items) {
    const arr = byProd.get(i.productId) ?? [];
    arr.push({ t: +new Date(s.createdAt), q: i.qty });
    byProd.set(i.productId, arr);
  }
  const sum = (pid: number, a: number, b: number) => (byProd.get(pid) ?? []).reduce((x, r) => (r.t >= a && r.t < b ? x + r.q : x), 0);

  return products.map((p) => {
    const r30 = sum(p.id, t0 - 30 * DAY, t0) / 30;
    const r90 = sum(p.id, t0 - 90 * DAY, t0) / 90;
    const perDay = r30 * 0.6 + r90 * 0.4; // recent trend weighted a bit higher
    // Seasonality: how did the same upcoming window compare with the trailing window a year ago?
    const demand = (H: number) => {
      const ly = t0 - 365 * DAY;
      const back = sum(p.id, ly - H * DAY, ly), fwd = sum(p.id, ly, ly + H * DAY);
      const factor = back > 0 ? Math.min(1.8, Math.max(0.6, fwd / back)) : 1;
      return perDay * H * factor;
    };
    const need30 = demand(30), need90 = demand(90), need180 = demand(180);
    const daysLeft = perDay > 0 ? p.stock / perDay : null;
    let risk: Forecast["risk"] = "ok";
    if (p.stock <= 0) risk = "out";
    else if (p.stock < need30) risk = "1m";
    else if (p.stock < need90) risk = "3m";
    else if (p.stock < need180) risk = "6m";
    const reorderQty = Math.max(0, Math.ceil(need90 + p.minStock - p.stock));
    return {
      product: p, perDay, daysLeft,
      runOutDate: daysLeft !== null ? new Date(t0 + daysLeft * DAY).toISOString() : null,
      need30, need90, need180, risk, reorderQty,
    };
  });
}

export function expenseTotals(expenses: Expense[], now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth() - 11, 1).getTime();
  let inv = 0, op = 0;
  for (const e of expenses) {
    if (+new Date(e.date) < from) continue;
    if (e.kind === "inventory") inv += e.amountCents; else op += e.amountCents;
  }
  return { inv, op };
}

export type BestSeller = { id: number; name: string; unit: string; units: number; revenue: number };

/** Top 5 products by revenue sold in [from, to). */
export function bestSellers(sales: Sale[], products: Product[], from: number, to: number): BestSeller[] {
  return productStats(sales, products, from, to)
    .filter((s) => s.units > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5)
    .map((s) => ({ id: s.product.id, name: s.product.name, unit: s.product.unit, units: s.units, revenue: s.revenue }));
}
