import "server-only";
import { neon } from "@neondatabase/serverless";
import { buildSeed } from "./seed";
import type { CheckoutInput, Expense, ExpenseInput, ExpenseUpdate, Product, ProductInput, Sale, StockAdjustment } from "./types";
import { TAX_RATE } from "./types";

export interface Store {
  mode: "demo" | "neon";
  listProducts(): Promise<Product[]>;
  listSales(): Promise<Sale[]>;
  getSale(id: number): Promise<Sale | null>;
  listExpenses(): Promise<Expense[]>;
  createSale(input: CheckoutInput): Promise<Sale>;
  addExpense(input: ExpenseInput): Promise<Expense>;
  // management
  createProduct(input: ProductInput): Promise<Product>;
  updateProduct(id: number, input: ProductInput): Promise<void>;
  setProductActive(id: number, active: boolean): Promise<void>;
  /** Only allowed when the product has no sales or expenses; otherwise archive it. */
  deleteProduct(id: number): Promise<void>;
  adjustStock(id: number, delta: number, reason: string): Promise<void>;
  listAdjustments(productId: number): Promise<StockAdjustment[]>;
  updateExpense(id: number, input: ExpenseUpdate): Promise<void>;
  /** Deleting an inventory purchase also takes its quantity back out of stock. */
  deleteExpense(id: number): Promise<void>;
}

export class UserError extends Error {}

const SKU_TAKEN = "That SKU is already used by another product.";

function priceLines(input: CheckoutInput, products: Product[]) {
  const items = input.lines
    .filter((l) => l.qty > 0)
    .map((l) => {
      const p = products.find((x) => x.id === l.productId);
      if (!p || !p.active) throw new UserError("Unknown or archived product");
      if (p.stock < l.qty) throw new UserError(`Not enough stock for ${p.name} (have ${p.stock})`);
      return { productId: p.id, qty: l.qty, unitPriceCents: p.priceCents, unitCostCents: p.costCents };
    });
  if (!items.length) throw new UserError("Cart is empty");
  const subtotalCents = items.reduce((a, i) => a + i.qty * i.unitPriceCents, 0);
  const taxCents = Math.round(subtotalCents * TAX_RATE);
  return { items, subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

/* ------------------------------ DEMO (memory) ------------------------------ */
function memoryStore(): Store {
  const g = globalThis as unknown as { __tiles?: ReturnType<typeof buildSeed>; __adj?: StockAdjustment[] };
  const db = (g.__tiles ??= buildSeed());
  const adj = (g.__adj ??= []);
  const prod = (id: number) => { const p = db.products.find((x) => x.id === id); if (!p) throw new UserError("Product not found"); return p; };
  const skuFree = (sku: string, id?: number) => { if (db.products.some((p) => p.sku.toLowerCase() === sku.toLowerCase() && p.id !== id)) throw new UserError(SKU_TAKEN); };
  const logAdj = (productId: number, delta: number, reason: string) =>
    adj.push({ id: adj.length + 1, productId, delta, reason, createdAt: new Date().toISOString() });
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
      if (e.kind === "inventory" && e.productId && e.qty) prod(e.productId).stock += e.qty;
      db.expenses.push(e);
      return e;
    },
    async createProduct(input) {
      skuFree(input.sku);
      const p: Product = { ...input, stock: input.stock ?? 0, active: true, id: Math.max(0, ...db.products.map((x) => x.id)) + 1 };
      db.products.push(p);
      if (p.stock) logAdj(p.id, p.stock, "Opening stock");
      return { ...p };
    },
    async updateProduct(id, input) {
      const p = prod(id);
      skuFree(input.sku, id);
      Object.assign(p, { sku: input.sku, name: input.name, category: input.category, unit: input.unit, costCents: input.costCents, priceCents: input.priceCents, minStock: input.minStock });
    },
    async setProductActive(id, active) { prod(id).active = active; },
    async deleteProduct(id) {
      prod(id);
      if (db.sales.some((s) => s.items.some((i) => i.productId === id)) || db.expenses.some((e) => e.productId === id))
        throw new UserError("This product has sales or purchase history, so it can't be deleted. Archive it instead.");
      db.products.splice(db.products.findIndex((p) => p.id === id), 1);
      for (let i = adj.length - 1; i >= 0; i--) if (adj[i].productId === id) adj.splice(i, 1);
    },
    async adjustStock(id, delta, reason) {
      const p = prod(id);
      if (p.stock + delta < 0) throw new UserError(`Stock can't go below zero (currently ${p.stock}).`);
      p.stock += delta;
      logAdj(id, delta, reason);
    },
    async listAdjustments(productId) { return adj.filter((a) => a.productId === productId).reverse(); },
    async updateExpense(id, input) {
      const e = db.expenses.find((x) => x.id === id);
      if (!e) throw new UserError("Expense not found");
      Object.assign(e, input);
    },
    async deleteExpense(id) {
      const i = db.expenses.findIndex((x) => x.id === id);
      if (i < 0) throw new UserError("Expense not found");
      const e = db.expenses[i];
      if (e.kind === "inventory" && e.productId && e.qty) {
        const p = prod(e.productId);
        if (p.stock < e.qty) throw new UserError(`Can't delete: ${e.qty} of this purchase were already sold (only ${p.stock} left in stock). Adjust stock instead.`);
        p.stock -= e.qty;
      }
      db.expenses.splice(i, 1);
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

  // Schema additions for management features (safe to run on every cold start).
  const ready = init.then(async () => {
    await q(`alter table products add column if not exists active boolean not null default true`);
    await q(`create sequence if not exists products_id_seq`);
    await q(`select setval('products_id_seq', greatest(1, (select coalesce(max(id), 0) from products)), (select count(*) > 0 from products))`);
    await q(`alter table products alter column id set default nextval('products_id_seq')`);
    await q(`create table if not exists stock_adjustments (
      id serial primary key, product_id int not null references products(id), delta int not null,
      reason text not null, created_at timestamptz not null default now())`);
    await q(`create index if not exists stock_adjustments_product on stock_adjustments(product_id)`);
  });
  const isUnique = (e: unknown) => (e as { code?: string })?.code === "23505";

  type ProductRow = { id: number; sku: string; name: string; category: string; unit: string; cost_cents: number; price_cents: number; stock: number; min_stock: number; active: boolean };
  type SaleRow = { id: number; invoice_no: string; created_at: string; customer: string; subtotal_cents: number; tax_cents: number; total_cents: number; payment_ref: string; items: Sale["items"] | null };
  const mapProduct = (r: ProductRow): Product => ({ id: r.id, sku: r.sku, name: r.name, category: r.category, unit: r.unit, costCents: r.cost_cents, priceCents: r.price_cents, stock: r.stock, minStock: r.min_stock, active: r.active });
  const mapSale = (r: SaleRow): Sale => ({ id: r.id, invoiceNo: r.invoice_no, createdAt: r.created_at, customer: r.customer, subtotalCents: r.subtotal_cents, taxCents: r.tax_cents, totalCents: r.total_cents, paymentRef: r.payment_ref, items: r.items ?? [] });
  const SALE_SELECT = `select s.id, s.invoice_no, to_char(s.created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"') created_at, s.customer, s.subtotal_cents, s.tax_cents, s.total_cents, s.payment_ref,
    coalesce((select json_agg(json_build_object('productId', i.product_id, 'qty', i.qty, 'unitPriceCents', i.unit_price_cents, 'unitCostCents', i.unit_cost_cents)) from sale_items i where i.sale_id = s.id), '[]'::json) items
    from sales s`;

  const self: Store = {
    mode: "neon",
    async listProducts() { await ready; return (await q<ProductRow>(`select * from products order by id`)).map(mapProduct); },
    async listSales() { await ready; return (await q<SaleRow>(`${SALE_SELECT} order by s.id`)).map(mapSale); },
    async getSale(id) { await ready; const r = await q<SaleRow>(`${SALE_SELECT} where s.id = $1`, [id]); return r[0] ? mapSale(r[0]) : null; },
    async listExpenses() {
      await ready;
      const rows = await q<{ id: number; date: string; vendor: string; kind: string; category: string; description: string; amount_cents: number; product_id: number | null; qty: number | null }>(
        `select id, to_char(date,'YYYY-MM-DD') date, vendor, kind, category, description, amount_cents, product_id, qty from expenses order by date, id`);
      return rows.map((r) => ({ id: r.id, date: r.date, vendor: r.vendor, kind: r.kind as Expense["kind"], category: r.category, description: r.description, amountCents: r.amount_cents, productId: r.product_id, qty: r.qty }));
    },
    async createSale(input) {
      await ready;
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
      await ready;
      const rows = await q<{ id: number }>(
        `with ins as (insert into expenses(date, vendor, kind, category, description, amount_cents, product_id, qty)
           values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, product_id, qty, kind),
         upd as (update products p set stock = p.stock + ins.qty from ins where ins.kind = 'inventory' and p.id = ins.product_id and ins.qty is not null returning p.id)
         select id from ins`,
        [input.date, input.vendor, input.kind, input.category, input.description, input.amountCents, input.productId, input.qty],
      );
      return { ...input, id: rows[0].id };
    },
    async createProduct(input) {
      await ready;
      try {
        const rows = await q<ProductRow>(
          `with ins as (insert into products(sku, name, category, unit, cost_cents, price_cents, stock, min_stock)
             values ($1,$2,$3,$4,$5,$6,$7,$8) returning *),
           a as (insert into stock_adjustments(product_id, delta, reason) select id, stock, 'Opening stock' from ins where stock <> 0)
           select * from ins`,
          [input.sku, input.name, input.category, input.unit, input.costCents, input.priceCents, input.stock ?? 0, input.minStock]);
        return mapProduct(rows[0]);
      } catch (e) { if (isUnique(e)) throw new UserError(SKU_TAKEN); throw e; }
    },
    async updateProduct(id, input) {
      await ready;
      try {
        const r = await q(`update products set sku=$2, name=$3, category=$4, unit=$5, cost_cents=$6, price_cents=$7, min_stock=$8 where id=$1 returning id`,
          [id, input.sku, input.name, input.category, input.unit, input.costCents, input.priceCents, input.minStock]);
        if (!r.length) throw new UserError("Product not found");
      } catch (e) { if (isUnique(e)) throw new UserError(SKU_TAKEN); throw e; }
    },
    async setProductActive(id, active) {
      await ready;
      const r = await q(`update products set active=$2 where id=$1 returning id`, [id, active]);
      if (!r.length) throw new UserError("Product not found");
    },
    async deleteProduct(id) {
      await ready;
      const [{ used }] = await q<{ used: boolean }>(
        `select exists(select 1 from sale_items where product_id=$1) or exists(select 1 from expenses where product_id=$1) used`, [id]);
      if (used) throw new UserError("This product has sales or purchase history, so it can't be deleted. Archive it instead.");
      await q(`with a as (delete from stock_adjustments where product_id=$1) delete from products where id=$1`, [id]);
    },
    async adjustStock(id, delta, reason) {
      await ready;
      // Single statement: only applies if the result stays >= 0, and logs the change.
      const r = await q<{ stock: number }>(
        `with u as (update products set stock = stock + $2 where id=$1 and stock + $2 >= 0 returning id),
         a as (insert into stock_adjustments(product_id, delta, reason) select id, $2, $3 from u)
         select (select stock from products where id=$1) stock, (select count(*) from u)::int n`, [id, delta, reason]);
      const row = r[0] as unknown as { stock: number | null; n: number };
      if (row.stock === null) throw new UserError("Product not found");
      if (!row.n) throw new UserError(`Stock can't go below zero (currently ${row.stock}).`);
    },
    async listAdjustments(productId) {
      await ready;
      const rows = await q<{ id: number; product_id: number; delta: number; reason: string; created_at: string }>(
        `select id, product_id, delta, reason, to_char(created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"') created_at
         from stock_adjustments where product_id=$1 order by id desc limit 200`, [productId]);
      return rows.map((r) => ({ id: r.id, productId: r.product_id, delta: r.delta, reason: r.reason, createdAt: r.created_at }));
    },
    async updateExpense(id, input) {
      await ready;
      const r = await q(`update expenses set date=$2, vendor=$3, category=$4, description=$5, amount_cents=$6 where id=$1 returning id`,
        [id, input.date, input.vendor, input.category, input.description, input.amountCents]);
      if (!r.length) throw new UserError("Expense not found");
    },
    async deleteExpense(id) {
      await ready;
      const [e] = await q<{ kind: string; product_id: number | null; qty: number | null }>(`select kind, product_id, qty from expenses where id=$1`, [id]);
      if (!e) throw new UserError("Expense not found");
      if (e.kind === "inventory" && e.product_id && e.qty) {
        const r = await q(
          `with u as (update products set stock = stock - $2 where id=$1 and stock >= $2 returning id)
           delete from expenses where id=$3 and exists(select 1 from u) returning id`, [e.product_id, e.qty, id]);
        if (!r.length) throw new UserError(`Can't delete: some of this purchase was already sold. Adjust stock instead.`);
      } else {
        await q(`delete from expenses where id=$1`, [id]);
      }
    },
  };
  return self;
}

export function getStore(): Store {
  const g = globalThis as unknown as { __store?: Store };
  if (!g.__store) g.__store = process.env.DATABASE_URL ? neonStore(process.env.DATABASE_URL) : memoryStore();
  return g.__store;
}
