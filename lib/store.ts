import "server-only";
import { neon } from "@neondatabase/serverless";
import { buildSeed } from "./seed";
import type { CheckoutInput, Expense, ExpenseInput, Product, Sale } from "./types";
import { TAX_RATE } from "./types";

export interface Store {
  mode: "demo" | "neon";
  listProducts(): Promise<Product[]>;
  listSales(): Promise<Sale[]>;
  getSale(id: number): Promise<Sale | null>;
  listExpenses(): Promise<Expense[]>;
  createSale(input: CheckoutInput): Promise<Sale>;
  addExpense(input: ExpenseInput): Promise<Expense>;
}

function priceLines(input: CheckoutInput, products: Product[]) {
  const items = input.lines
    .filter((l) => l.qty > 0)
    .map((l) => {
      const p = products.find((x) => x.id === l.productId);
      if (!p) throw new Error("Unknown product");
      if (p.stock < l.qty) throw new Error(`Not enough stock for ${p.name} (have ${p.stock})`);
      return { productId: p.id, qty: l.qty, unitPriceCents: p.priceCents, unitCostCents: p.costCents };
    });
  if (!items.length) throw new Error("Cart is empty");
  const subtotalCents = items.reduce((a, i) => a + i.qty * i.unitPriceCents, 0);
  const taxCents = Math.round(subtotalCents * TAX_RATE);
  return { items, subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

/* ------------------------------ DEMO (memory) ------------------------------ */
function memoryStore(): Store {
  const g = globalThis as unknown as { __tiles?: ReturnType<typeof buildSeed> };
  const db = (g.__tiles ??= buildSeed());
  return {
    mode: "demo",
    async listProducts() { return db.products.map((p) => ({ ...p })); },
    async listSales() { return db.sales; },
    async getSale(id) { return db.sales.find((s) => s.id === id) ?? null; },
    async listExpenses() { return db.expenses; },
    async createSale(input) {
      const priced = priceLines(input, db.products);
      const id = Math.max(0, ...db.sales.map((s) => s.id)) + 1;
      const sale: Sale = {
        id, invoiceNo: `INV-${String(id).padStart(5, "0")}`, createdAt: new Date().toISOString(),
        customer: input.customer || "Walk-in", paymentRef: input.paymentRef, ...priced,
      };
      for (const i of priced.items) db.products.find((p) => p.id === i.productId)!.stock -= i.qty;
      db.sales.push(sale);
      return sale;
    },
    async addExpense(input) {
      const e: Expense = { ...input, id: Math.max(0, ...db.expenses.map((x) => x.id)) + 1 };
      if (e.kind === "inventory" && e.productId && e.qty) db.products.find((p) => p.id === e.productId)!.stock += e.qty;
      db.expenses.push(e);
      return e;
    },
  };
}

/* ------------------------------ NEON (Postgres) ----------------------------- */
function neonStore(url: string): Store {
  const sql = neon(url);
  const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => sql.query(text, params) as Promise<T[]>;

  const init = (async () => {
    await q(`create table if not exists products (
      id int primary key, sku text unique not null, name text not null, category text not null, unit text not null,
      cost_cents int not null, price_cents int not null, stock int not null, min_stock int not null)`);
    await q(`create sequence if not exists sales_id_seq`);
    await q(`create table if not exists sales (
      id int primary key default nextval('sales_id_seq'), invoice_no text not null, created_at timestamptz not null default now(),
      customer text not null, subtotal_cents int not null, tax_cents int not null, total_cents int not null, payment_ref text not null)`);
    await q(`create table if not exists sale_items (
      id serial primary key, sale_id int not null references sales(id), product_id int not null references products(id),
      qty int not null, unit_price_cents int not null, unit_cost_cents int not null)`);
    await q(`create index if not exists sale_items_sale on sale_items(sale_id)`);
    await q(`create sequence if not exists expenses_id_seq`);
    await q(`create table if not exists expenses (
      id int primary key default nextval('expenses_id_seq'), date date not null, vendor text not null, kind text not null,
      category text not null, description text not null, amount_cents int not null, product_id int references products(id), qty int)`);

    const [{ n }] = await q<{ n: number }>(`select count(*)::int n from products`);
    if (n > 0) return;
    const seed = buildSeed();
    await q(
      `insert into products select * from unnest($1::int[],$2::text[],$3::text[],$4::text[],$5::text[],$6::int[],$7::int[],$8::int[],$9::int[]) on conflict do nothing`,
      [seed.products.map((p) => p.id), seed.products.map((p) => p.sku), seed.products.map((p) => p.name), seed.products.map((p) => p.category), seed.products.map((p) => p.unit),
       seed.products.map((p) => p.costCents), seed.products.map((p) => p.priceCents), seed.products.map((p) => p.stock), seed.products.map((p) => p.minStock)],
    );
    const B = 400;
    for (let i = 0; i < seed.sales.length; i += B) {
      const s = seed.sales.slice(i, i + B);
      await q(
        `insert into sales select * from unnest($1::int[],$2::text[],$3::timestamptz[],$4::text[],$5::int[],$6::int[],$7::int[],$8::text[]) on conflict do nothing`,
        [s.map((x) => x.id), s.map((x) => x.invoiceNo), s.map((x) => x.createdAt), s.map((x) => x.customer), s.map((x) => x.subtotalCents), s.map((x) => x.taxCents), s.map((x) => x.totalCents), s.map((x) => x.paymentRef)],
      );
      const it = s.flatMap((x) => x.items.map((l) => ({ sid: x.id, ...l })));
      await q(
        `insert into sale_items(sale_id,product_id,qty,unit_price_cents,unit_cost_cents) select * from unnest($1::int[],$2::int[],$3::int[],$4::int[],$5::int[])`,
        [it.map((x) => x.sid), it.map((x) => x.productId), it.map((x) => x.qty), it.map((x) => x.unitPriceCents), it.map((x) => x.unitCostCents)],
      );
    }
    for (let i = 0; i < seed.expenses.length; i += B) {
      const e = seed.expenses.slice(i, i + B);
      await q(
        `insert into expenses select * from unnest($1::int[],$2::date[],$3::text[],$4::text[],$5::text[],$6::text[],$7::int[],$8::int[],$9::int[]) on conflict do nothing`,
        [e.map((x) => x.id), e.map((x) => x.date), e.map((x) => x.vendor), e.map((x) => x.kind), e.map((x) => x.category), e.map((x) => x.description), e.map((x) => x.amountCents), e.map((x) => x.productId), e.map((x) => x.qty)],
      );
    }
    await q(`select setval('sales_id_seq', (select max(id) from sales))`);
    await q(`select setval('expenses_id_seq', (select max(id) from expenses))`);
  })();

  type ProductRow = { id: number; sku: string; name: string; category: string; unit: string; cost_cents: number; price_cents: number; stock: number; min_stock: number };
  type SaleRow = { id: number; invoice_no: string; created_at: string; customer: string; subtotal_cents: number; tax_cents: number; total_cents: number; payment_ref: string; items: Sale["items"] | null };
  const mapProduct = (r: ProductRow): Product => ({ id: r.id, sku: r.sku, name: r.name, category: r.category, unit: r.unit, costCents: r.cost_cents, priceCents: r.price_cents, stock: r.stock, minStock: r.min_stock });
  const mapSale = (r: SaleRow): Sale => ({ id: r.id, invoiceNo: r.invoice_no, createdAt: r.created_at, customer: r.customer, subtotalCents: r.subtotal_cents, taxCents: r.tax_cents, totalCents: r.total_cents, paymentRef: r.payment_ref, items: r.items ?? [] });
  const SALE_SELECT = `select s.id, s.invoice_no, to_char(s.created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"') created_at, s.customer, s.subtotal_cents, s.tax_cents, s.total_cents, s.payment_ref,
    coalesce((select json_agg(json_build_object('productId', i.product_id, 'qty', i.qty, 'unitPriceCents', i.unit_price_cents, 'unitCostCents', i.unit_cost_cents)) from sale_items i where i.sale_id = s.id), '[]'::json) items
    from sales s`;

  const self: Store = {
    mode: "neon",
    async listProducts() { await init; return (await q<ProductRow>(`select * from products order by id`)).map(mapProduct); },
    async listSales() { await init; return (await q<SaleRow>(`${SALE_SELECT} order by s.id`)).map(mapSale); },
    async getSale(id) { await init; const r = await q<SaleRow>(`${SALE_SELECT} where s.id = $1`, [id]); return r[0] ? mapSale(r[0]) : null; },
    async listExpenses() {
      await init;
      const rows = await q<{ id: number; date: string; vendor: string; kind: string; category: string; description: string; amount_cents: number; product_id: number | null; qty: number | null }>(
        `select id, to_char(date,'YYYY-MM-DD') date, vendor, kind, category, description, amount_cents, product_id, qty from expenses order by date, id`);
      return rows.map((r) => ({ id: r.id, date: r.date, vendor: r.vendor, kind: r.kind as Expense["kind"], category: r.category, description: r.description, amountCents: r.amount_cents, productId: r.product_id, qty: r.qty }));
    },
    async createSale(input) {
      await init;
      const priced = priceLines(input, await self.listProducts());
      // One atomic statement: insert sale, insert lines, deduct stock.
      const rows = await q<{ id: number }>(
        `with n as (select nextval('sales_id_seq') id),
         ins as (insert into sales(id, invoice_no, customer, subtotal_cents, tax_cents, total_cents, payment_ref)
                 select n.id, 'INV-' || lpad(n.id::text, 5, '0'), $1, $2, $3, $4, $5 from n returning id),
         li as (insert into sale_items(sale_id, product_id, qty, unit_price_cents, unit_cost_cents)
                select ins.id, x.pid, x.q, x.pr, x.c from ins, unnest($6::int[],$7::int[],$8::int[],$9::int[]) as x(pid,q,pr,c) returning product_id, qty),
         upd as (update products p set stock = p.stock - li.qty from li where p.id = li.product_id returning p.id)
         select id from ins`,
        [input.customer || "Walk-in", priced.subtotalCents, priced.taxCents, priced.totalCents, input.paymentRef,
         priced.items.map((i) => i.productId), priced.items.map((i) => i.qty), priced.items.map((i) => i.unitPriceCents), priced.items.map((i) => i.unitCostCents)],
      );
      return (await self.getSale(rows[0].id))!;
    },
    async addExpense(input) {
      await init;
      const rows = await q<{ id: number }>(
        `with ins as (insert into expenses(date, vendor, kind, category, description, amount_cents, product_id, qty)
           values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, product_id, qty, kind),
         upd as (update products p set stock = p.stock + ins.qty from ins where ins.kind = 'inventory' and p.id = ins.product_id and ins.qty is not null returning p.id)
         select id from ins`,
        [input.date, input.vendor, input.kind, input.category, input.description, input.amountCents, input.productId, input.qty],
      );
      return { ...input, id: rows[0].id };
    },
  };
  return self;
}

export function getStore(): Store {
  const g = globalThis as unknown as { __store?: Store };
  if (!g.__store) g.__store = process.env.DATABASE_URL ? neonStore(process.env.DATABASE_URL) : memoryStore();
  return g.__store;
}
