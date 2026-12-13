import type { Forecast } from "./analytics";
import type { Activity, Customer, Expense, Product, Sale } from "./types";

/** URL search parameters, flattened to one value each. */
export type Params = Record<string, string>;
export function flat(sp: Record<string, string | string[] | undefined>): Params {
  const out: Params = {};
  for (const [k, v] of Object.entries(sp)) { const s = (Array.isArray(v) ? v[0] : v)?.trim(); if (s) out[k] = s; }
  return out;
}

export const RANGES: [string, string][] = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["7d", "Last 7 days"], ["30d", "Last 30 days"], ["90d", "Last 90 days"],
  ["month", "This month"], ["lastmonth", "Last month"], ["quarter", "This quarter"], ["year", "This year"], ["lastyear", "Last year"], ["custom", "Custom dates…"],
];
const label = new Map(RANGES);
export const rangeLabel = (p: Params) => (p.range === "custom" ? [p.from, p.to].filter(Boolean).join(" to ") || "All time" : label.get(p.range) ?? "All time");

/** [start, end) in ms for the chosen date range. */
export function dateRange(p: Params, now = new Date()): [number, number] {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const at = (yy: number, mm: number, dd = 1) => +new Date(yy, mm, dd);
  const ymd = (s: string | undefined, add: number, none: number) => {
    const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
    return x ? at(+x[1], +x[2] - 1, +x[3] + add) : none;
  };
  const end = at(y, m, d + 1);
  switch (p.range) {
    case "today": return [at(y, m, d), end];
    case "yesterday": return [at(y, m, d - 1), at(y, m, d)];
    case "7d": return [at(y, m, d - 6), end];
    case "30d": return [at(y, m, d - 29), end];
    case "90d": return [at(y, m, d - 89), end];
    case "month": return [at(y, m), end];
    case "lastmonth": return [at(y, m - 1), at(y, m)];
    case "quarter": return [at(y, m - (m % 3)), end];
    case "year": return [at(y, 0), end];
    case "lastyear": return [at(y - 1, 0), at(y, 0)];
    case "custom": return [ymd(p.from, 0, -Infinity), ymd(p.to, 1, Infinity)];
    default: return [-Infinity, Infinity];
  }
}

const cents = (s: string | undefined, none: number) => { const n = parseFloat(s ?? ""); return Number.isFinite(n) ? Math.round(n * 100) : none; };
const has = (q: string | undefined, ...text: string[]) => !q || text.join(" ").toLowerCase().includes(q.toLowerCase());
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const discountOf = (s: Sale) => s.items.reduce((a, i) => a + i.qty * (i.listPriceCents - i.unitPriceCents), 0);
export const profitOf = (s: Sale) => s.items.reduce((a, i) => a + i.qty * (i.unitPriceCents - i.unitCostCents), 0);

export function filterSales(sales: Sale[], products: Product[], p: Params): Sale[] {
  const [from, to] = dateRange(p), min = cents(p.min, -Infinity), max = cents(p.max, Infinity);
  const inCat = new Set(products.filter((x) => x.category === p.cat).map((x) => x.id));
  const out = sales.filter((s) => {
    const t = +new Date(s.createdAt);
    return t >= from && t < to && s.totalCents >= min && s.totalCents <= max
      && has(p.q, s.invoiceNo, s.customer, s.paymentRef)
      && (!p.customer || (p.customer === "walkin" ? s.customerId === null : s.customerId === +p.customer))
      && (!p.pay || s.paymentMethod === p.pay)
      && (!p.product || s.items.some((i) => i.productId === +p.product))
      && (!p.cat || s.items.some((i) => inCat.has(i.productId)))
      && (!p.disc || (p.disc === "yes") === discountOf(s) > 0);
  });
  const order: Record<string, (a: Sale, b: Sale) => number> = {
    new: (a, b) => byText(b.createdAt, a.createdAt) || b.id - a.id, old: (a, b) => byText(a.createdAt, b.createdAt) || a.id - b.id,
    high: (a, b) => b.totalCents - a.totalCents, low: (a, b) => a.totalCents - b.totalCents, customer: (a, b) => a.customer.localeCompare(b.customer),
  };
  return out.sort(order[p.sort] ?? order.new);
}

export function filterExpenses(expenses: Expense[], p: Params): Expense[] {
  const [from, to] = dateRange(p), min = cents(p.min, -Infinity), max = cents(p.max, Infinity);
  const out = expenses.filter((e) => {
    const t = +new Date(e.date + "T12:00:00");
    return t >= from && t < to && e.amountCents >= min && e.amountCents <= max
      && has(p.q, e.vendor, e.description, e.category)
      && (!p.kind || e.kind === p.kind) && (!p.cat || e.category === p.cat) && (!p.vendor || e.vendor === p.vendor)
      && (!p.item || e.productId === +p.item);
  });
  const order: Record<string, (a: Expense, b: Expense) => number> = {
    new: (a, b) => byText(b.date, a.date) || b.id - a.id, old: (a, b) => byText(a.date, b.date) || a.id - b.id,
    high: (a, b) => b.amountCents - a.amountCents, low: (a, b) => a.amountCents - b.amountCents, vendor: (a, b) => a.vendor.localeCompare(b.vendor),
  };
  return out.sort(order[p.sort] ?? order.new);
}

export function filterForecast(list: Forecast[], p: Params): Forecast[] {
  const order: Record<string, (a: Forecast, b: Forecast) => number> = {
    soon: (a, b) => (a.daysLeft ?? Infinity) === (b.daysLeft ?? Infinity) ? 0 : (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity),
    name: (a, b) => a.product.name.localeCompare(b.product.name), stock: (a, b) => a.product.stock - b.product.stock,
    fast: (a, b) => b.perDay - a.perDay, order: (a, b) => b.reorderQty - a.reorderQty,
    margin: (a, b) => (b.product.priceCents - b.product.costCents) - (a.product.priceCents - a.product.costCents),
  };
  return list.filter((f) => has(p.q, f.product.name, f.product.sku) && (!p.cat || f.product.category === p.cat)
    && (!p.status || (p.status === "low" ? f.product.stock <= f.product.minStock : p.status === "idle" ? f.perDay === 0 : p.status === "reorder" ? f.reorderQty > 0 : f.risk === p.status)),
  ).sort(order[p.sort] ?? order.soon);
}

export type CustomerRow = Customer & { orders: number; spent: number; last: string };

export function filterCustomers(customers: Customer[], sales: Sale[], p: Params, now = Date.now()): CustomerRow[] {
  const stats = new Map<number, { orders: number; spent: number; last: string }>();
  for (const s of sales) {
    if (s.customerId === null) continue;
    const t = stats.get(s.customerId) ?? { orders: 0, spent: 0, last: "" };
    t.orders++;
    t.spent += s.totalCents;
    if (s.createdAt > t.last) t.last = s.createdAt;
    stats.set(s.customerId, t);
  }
  const min = cents(p.min, -Infinity);
  const active = (c: CustomerRow) => {
    const days = c.last ? (now - +new Date(c.last)) / 864e5 : Infinity;
    return p.active === "never" ? !c.orders : p.active === "30" ? days <= 30 : p.active === "90" ? days <= 90 : p.active === "lost" ? c.orders > 0 && days > 90 : true;
  };
  const order: Record<string, (a: CustomerRow, b: CustomerRow) => number> = {
    spent: (a, b) => b.spent - a.spent || a.name.localeCompare(b.name), name: (a, b) => a.name.localeCompare(b.name),
    orders: (a, b) => b.orders - a.orders, last: (a, b) => byText(b.last, a.last), added: (a, b) => byText(b.createdAt, a.createdAt),
  };
  return customers.map((c) => ({ ...c, ...(stats.get(c.id) ?? { orders: 0, spent: 0, last: "" }) }))
    .filter((c) => c.spent >= min && has(p.q, c.name, c.phone, c.email, c.address) && active(c))
    .sort(order[p.sort] ?? order.spent);
}

/** One page of a list. */
export const PAGE = 50;
export function paginate<T>(list: T[], p: Params) {
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(p.page)) || 1));
  return { page, pages, rows: list.slice((page - 1) * PAGE, page * PAGE) };
}

/** Activity log filters: search, type (kind), person (who), date range, and newest/oldest. */
export function filterActivity(list: Activity[], p: Params): Activity[] {
  const [from, to] = dateRange(p);
  const out = list.filter((a) => {
    const t = +new Date(a.at);
    return t >= from && t < to && (!p.kind || a.kind === p.kind) && (!p.who || a.actor === p.who) && has(p.q, a.action, a.detail, a.actor);
  });
  return p.sort === "old" ? out.reverse() : out;
}
