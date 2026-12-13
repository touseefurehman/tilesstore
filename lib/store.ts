import "server-only";
import { neon } from "@neondatabase/serverless";
import { discounted } from "./discount";
import { buildCustomers, buildSeed } from "./seed";
import type { Activity, ActivityInput, Staff, StaffLogin, StaffRole, Account, CardPayment, CardStatus, Priced, CheckoutInput, Customer, CustomerInput, DocFile, DocFolder, Expense, ExpenseInput, ExpenseUpdate, Product, ProductInput, Sale, StockAdjustment } from "./types";
import { WALK_IN } from "./types";
import { taxLines, type Tax } from "./tax";
import { DEFAULT_SETTINGS, validTimezone, type Settings } from "./settings";
import { cleanTheme } from "./invoiceTheme";

export interface Store {
  getSettings(): Promise<Settings>;
  saveSettings(input: Partial<Settings>): Promise<void>;
  /** Deletes every sale, invoice, customer, expense and stock adjustment (and products if asked). Refused once the store is live. */
  startFresh(alsoProducts: boolean): Promise<void>;
  listProducts(): Promise<Product[]>;
  listSales(): Promise<Sale[]>;
  getSale(id: number): Promise<Sale | null>;
  listExpenses(): Promise<Expense[]>;
  /** Prices a cart and checks stock without selling it. */
  quote(input: CheckoutInput): Promise<Priced>;
  /** With `card`, uses the prices already charged and can be repeated safely: one card payment makes one sale. */
  createSale(input: CheckoutInput, card?: { id: string; priced: Priced }): Promise<Sale>;
  // card machine
  addCard(c: CardPayment): Promise<void>;
  getCard(id: string): Promise<CardPayment | null>;
  /** new -> pending. False if it was already started. */
  claimCard(id: string): Promise<boolean>;
  /** A payment known to be charged can't go back to failed or unknown. */
  setCard(id: string, status: CardStatus, data: Pick<CardPayment, "note" | "cloverId" | "saleId">): Promise<void>;
  /** Payments that were started but whose outcome isn't known. */
  openCards(): Promise<CardPayment[]>;
  kvGet(key: string): Promise<string | null>;
  kvSet(key: string, value: string | null): Promise<void>;
  lock(name: string, seconds: number): Promise<boolean>;
  unlock(name: string): Promise<void>;
  addExpense(input: ExpenseInput): Promise<Expense>;
  listCustomers(): Promise<Customer[]>;
  getCustomer(id: number): Promise<Customer | null>;
  createCustomer(input: CustomerInput): Promise<Customer>;
  updateCustomer(id: number, input: CustomerInput): Promise<void>;
  /** Only allowed when the customer has no invoices. */
  deleteCustomer(id: number): Promise<void>;
  // management
  createProduct(input: ProductInput): Promise<Product>;
  updateProduct(id: number, input: ProductInput): Promise<void>;
  setProductActive(id: number, active: boolean): Promise<void>;
  /** Adds products in bulk; a SKU that already exists has its details updated but keeps its stock and type. */
  importProducts(list: (ProductInput & { stock: number })[]): Promise<{ created: number; updated: number }>;
  /** Only allowed when the product has no sales or expenses; otherwise archive it. */
  deleteProduct(id: number): Promise<void>;
  adjustStock(id: number, delta: number, reason: string): Promise<void>;
  listAdjustments(productId: number): Promise<StockAdjustment[]>;
  updateExpense(id: number, input: ExpenseUpdate): Promise<void>;
  /** Moves every product in one category to another (renames or merges it). Returns how many moved. */
  renameCategory(from: string, to: string): Promise<number>;
  // activity log
  logActivity(input: ActivityInput): Promise<void>;
  /** Newest first, at most `limit` lines. */
  listActivity(limit?: number): Promise<Activity[]>;
  // staff (admin and cashier accounts)
  listStaff(): Promise<Staff[]>;
  /** Looks a cashier up by username, ignoring case, with the password hash, for signing in. */
  staffLogin(username: string): Promise<StaffLogin | null>;
  createStaff(input: { username: string; name: string; passwordHash: string; role: StaffRole }): Promise<Staff>;
  /** Turning an account off or changing its role signs it out everywhere. */
  updateStaff(id: number, input: { name: string; active: boolean; role: StaffRole }): Promise<void>;
  /** Ends every session of this account. */
  signOutStaff(id: number): Promise<void>;
  noteStaffLogin(id: number): Promise<void>;
  /** Also ends the cashier's open sessions. */
  setStaffPassword(id: number, passwordHash: string): Promise<void>;
  deleteStaff(id: number): Promise<void>;
  // open accounts
  listAccounts(): Promise<Account[]>;
  /** Marks an open-account invoice as paid. Later sales on account start a new one. */
  closeAccount(id: number, method: string, ref: string): Promise<void>;
  // documents
  listFolders(): Promise<DocFolder[]>;
  createFolder(name: string, parentId: number | null): Promise<DocFolder>;
  /** Only allowed when the folder is empty. */
  deleteFolder(id: number): Promise<void>;
  listDocs(): Promise<DocFile[]>;
  addDoc(input: Omit<DocFile, "id" | "createdAt">, base64: string): Promise<DocFile>;
  getDocData(id: number): Promise<{ doc: DocFile; base64: string } | null>;
  moveDoc(id: number, folderId: number | null): Promise<void>;
  deleteDoc(id: number): Promise<void>;
  /** Deleting an inventory purchase also takes its quantity back out of stock. */
  deleteExpense(id: number): Promise<void>;
}

export class UserError extends Error {}

const SKU_TAKEN = "That SKU is already used by another product.";
/** Statuses a card payment may move to `s` from. */
const CARD_FROM: Record<CardStatus, CardStatus[]> = {
  new: [], pending: ["new"], unknown: ["pending", "unknown"], failed: ["pending", "unknown"],
  approved: ["pending", "unknown", "failed", "approved"], done: ["approved", "done"],
};
/** A machine payment can take over two minutes; only then is a pending one worth worrying about. */
const CARD_WAIT_MS = 4 * 60_000;
const ALREADY_LIVE = "The store is already live, so its data can't be cleared here.";
const NAME_TAKEN = "A customer with that name already exists.";
const HAS_INVOICES = "This customer has invoices, so they can't be deleted.";
const NEED_CUSTOMER = "Choose or type the customer for an open-account sale.";
const NEED_SIGNOFF = "A price was changed: enter the name or initials of who approved it.";
const USERNAME_TAKEN = "That user ID is already used.";
const FOLDER_NOT_EMPTY = "Only empty folders can be deleted. Move or delete what is inside first.";

/** Makes dates on the server follow the store's own clock instead of the host's (UTC on Vercel). */
function applyTimezone(s: Settings) {
  if (validTimezone(s.timezone) && process.env.TZ !== s.timezone) process.env.TZ = s.timezone;
  s.invoiceTheme = cleanTheme(s.invoiceTheme);
  return s;
}

/** The typed customer name, or "" for a walk-in. */
const typedName = (input: CheckoutInput) => {
  const n = input.customer.trim().replace(/\s+/g, " ");
  return n.toLowerCase() === WALK_IN.toLowerCase() ? "" : n;
};

function priceLines(input: CheckoutInput, products: Product[], taxSetting: Tax[]): Priced {
  const items = input.lines
    .filter((l) => l.qty > 0)
    .flatMap((l) => {
      const p = products.find((x) => x.id === l.productId);
      if (!p || !p.active) throw new UserError("Unknown or archived product");
      if (p.stock < l.qty) throw new UserError(`Not enough stock for ${p.name} (have ${p.stock})`);
      const free = Math.min(l.free ?? 0, l.qty);
      const item = { productId: p.id, listPriceCents: p.priceCents, unitCostCents: p.costCents };
      // free units get a line of their own at $0, so revenue, cost and the invoice stay exact
      return [
        ...(l.qty > free ? [{ ...item, qty: l.qty - free, unitPriceCents: discounted(p.priceCents, l.discount) }] : []),
        ...(free ? [{ ...item, qty: free, unitPriceCents: 0 }] : []),
      ];
    });
  if (!items.length) throw new UserError("Cart is empty");
  if (items.some((i) => i.unitPriceCents !== i.listPriceCents) && !input.discountBy?.trim()) throw new UserError(NEED_SIGNOFF);
  const subtotalCents = items.reduce((a, i) => a + i.qty * i.unitPriceCents, 0);
  const taxes = taxLines(subtotalCents, taxSetting);
  const taxCents = taxes.reduce((a, t) => a + t.cents, 0);
  return { items, subtotalCents, taxes, taxCents, totalCents: subtotalCents + taxCents };
}

/* ----------------------- LOCAL DEVELOPMENT (memory) ------------------------------ */
function memoryStore(): Store {
  const g = globalThis as unknown as { __tiles?: ReturnType<typeof buildSeed>; __adj?: StockAdjustment[]; __customers?: Customer[]; __settings?: Settings; __cards?: Map<string, CardPayment>; __saleOf?: Map<string, number>; __kv?: Map<string, string>; __accounts?: Account[]; __folders?: DocFolder[]; __docs?: (DocFile & { base64: string })[]; __staff?: StaffLogin[]; __activity?: Activity[] };
  const accounts = (g.__accounts ??= []), folders = (g.__folders ??= []), docs = (g.__docs ??= []), staff = (g.__staff ??= []);
  const member = (id: number) => { const m = staff.find((x) => x.id === id); if (!m) throw new UserError("Staff member not found"); return m; };
  const publicStaff = ({ passwordHash: _, ...m }: StaffLogin): Staff => ({ ...m });
  const nextId = (list: { id: number }[]) => list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  const activity = (g.__activity ??= []);
  const db = (g.__tiles ??= buildSeed());
  const adj = (g.__adj ??= []);
  const customers = (g.__customers ??= buildCustomers(db.sales));
  const settings = (g.__settings ??= { ...DEFAULT_SETTINGS });
  const cards = (g.__cards ??= new Map()), saleOf = (g.__saleOf ??= new Map<string, number>()), kv = (g.__kv ??= new Map<string, string>());
  const locks = new Map<string, number>();
  const cust = (id: number) => { const c = customers.find((x) => x.id === id); if (!c) throw new UserError("Customer not found"); return c; };
  const byName = (name: string) => customers.find((c) => c.name.toLowerCase() === name.toLowerCase());
  const addCustomer = (input: CustomerInput) => {
    const c: Customer = { ...input, id: Math.max(0, ...customers.map((x) => x.id)) + 1, createdAt: new Date().toISOString() };
    customers.push(c);
    return c;
  };
  const prod = (id: number) => { const p = db.products.find((x) => x.id === id); if (!p) throw new UserError("Product not found"); return p; };
  const skuFree = (sku: string, id?: number) => { if (db.products.some((p) => p.sku.toLowerCase() === sku.toLowerCase() && p.id !== id)) throw new UserError(SKU_TAKEN); };
  const logAdj = (productId: number, delta: number, reason: string) =>
    adj.push({ id: adj.length + 1, productId, delta, reason, createdAt: new Date().toISOString() });
  return {
    async getSettings() { return applyTimezone({ ...settings }); },
    async saveSettings(input) { Object.assign(settings, input); },
    async startFresh(alsoProducts) {
      if (settings.live) throw new UserError(ALREADY_LIVE);
      for (const list of [db.sales, db.expenses, customers, adj, accounts, ...(alsoProducts ? [db.products] : [])]) list.length = 0;
      settings.live = true;
    },
    async listProducts() { return db.products.map((p) => ({ ...p })); },
    async listSales() { return db.sales; },
    async getSale(id) { return db.sales.find((s) => s.id === id) ?? null; },
    async listExpenses() { return db.expenses; },
    async quote(input) { if (input.customerId) cust(input.customerId); return priceLines(input, db.products, settings.taxes); },
    async addCard(c) { cards.set(c.id, c); },
    async getCard(id) { const c = cards.get(id); return c ? { ...c } : null; },
    async claimCard(id) { const c = cards.get(id); if (c?.status !== "new") return false; c.status = "pending"; return true; },
    async setCard(id, status, data) { const c = cards.get(id); if (c && CARD_FROM[status].includes(c.status)) Object.assign(c, data, { status }); },
    async openCards() { return [...cards.values()].filter((c) => c.status === "unknown" || c.status === "approved" || (c.status === "pending" && Date.now() - +new Date(c.createdAt) > CARD_WAIT_MS)); },
    async kvGet(key) { return kv.get(key) ?? null; },
    async kvSet(key, value) { if (value === null) kv.delete(key); else kv.set(key, value); },
    async lock(name, seconds) { if ((locks.get(name) ?? 0) > Date.now()) return false; locks.set(name, Date.now() + seconds * 1000); return true; },
    async unlock(name) { locks.delete(name); },
    async createSale(input, card) {
      const made = card && db.sales.find((s) => s.id === saleOf.get(card.id));
      if (made) return made;
      const priced = card?.priced ?? priceLines(input, db.products, settings.taxes);
      const name = typedName(input);
      let c: Customer | null = null;
      if (input.customerId && (!card || customers.some((x) => x.id === input.customerId))) c = cust(input.customerId);
      else if (name) {
        c = byName(name) ?? addCustomer({ name, phone: input.customerPhone, email: "", address: "", notes: "" });
        c.phone ||= input.customerPhone;
      }
      let accountId: number | null = null;
      if (input.paymentMethod === "account") {
        if (!c) throw new UserError(NEED_CUSTOMER);
        let a = accounts.find((x) => x.customerId === c!.id && !x.closedAt);
        if (!a) accounts.push((a = { id: nextId(accounts), customerId: c.id, customer: c.name, openedAt: new Date().toISOString(), closedAt: null, paidMethod: "", paidRef: "" }));
        accountId = a.id;
      }
      const id = Math.max(0, ...db.sales.map((s) => s.id)) + 1;
      const sale: Sale = {
        id, invoiceNo: `INV-${String(id).padStart(5, "0")}`, createdAt: new Date().toISOString(),
        customerId: c?.id ?? null, customer: c?.name ?? WALK_IN, paymentMethod: input.paymentMethod, paymentRef: input.paymentRef, ...priced,
        accountId, discountBy: input.discountBy?.trim() ?? "", cashier: input.cashier ?? "",
      };
      for (const i of priced.items) { const p = db.products.find((x) => x.id === i.productId); if (p) p.stock -= i.qty; }
      db.sales.push(sale);
      if (card) saleOf.set(card.id, id);
      return sale;
    },
    async listCustomers() { return customers.map((c) => ({ ...c })); },
    async getCustomer(id) { const c = customers.find((x) => x.id === id); return c ? { ...c } : null; },
    async createCustomer(input) {
      if (byName(input.name)) throw new UserError(NAME_TAKEN);
      return { ...addCustomer(input) };
    },
    async updateCustomer(id, input) {
      const c = cust(id), same = byName(input.name);
      if (same && same.id !== id) throw new UserError(NAME_TAKEN);
      Object.assign(c, input);
    },
    async deleteCustomer(id) {
      const c = cust(id);
      if (db.sales.some((s) => s.customerId === id)) throw new UserError(HAS_INVOICES);
      customers.splice(customers.indexOf(c), 1);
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
      Object.assign(p, { sku: input.sku, name: input.name, category: input.category, subcategory: input.subcategory, supplier: input.supplier, unit: input.unit, costCents: input.costCents, priceCents: input.priceCents, minStock: input.minStock });
    },
    async setProductActive(id, active) { prod(id).active = active; },
    async importProducts(list) {
      let created = 0, updated = 0;
      for (const { stock, ...input } of list) {
        const p = db.products.find((x) => x.sku.toLowerCase() === input.sku.toLowerCase());
        if (p) { Object.assign(p, { ...input, subcategory: p.subcategory, supplier: input.supplier || p.supplier }); updated++; }
        else { const n: Product = { ...input, stock, active: true, id: nextId(db.products) }; db.products.push(n); if (stock) logAdj(n.id, stock, "Opening stock (imported)"); created++; }
      }
      return { created, updated };
    },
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
    async listStaff() { return staff.map(publicStaff); },
    async staffLogin(username) { const m = staff.find((x) => x.username.toLowerCase() === username.toLowerCase()); return m ? { ...m } : null; },
    async createStaff(input) {
      if (staff.some((x) => x.username.toLowerCase() === input.username.toLowerCase())) throw new UserError(USERNAME_TAKEN);
      const m: StaffLogin = { ...input, id: nextId(staff), active: true, version: 1, createdAt: new Date().toISOString(), lastLoginAt: null };
      staff.push(m);
      return publicStaff(m);
    },
    async updateStaff(id, input) { const m = member(id); if (m.active !== input.active || m.role !== input.role) m.version++; Object.assign(m, input); },
    async signOutStaff(id) { member(id).version++; },
    async noteStaffLogin(id) { member(id).lastLoginAt = new Date().toISOString(); },
    async setStaffPassword(id, passwordHash) { const m = member(id); m.passwordHash = passwordHash; m.version++; },
    async deleteStaff(id) { member(id); staff.splice(staff.findIndex((x) => x.id === id), 1); },
    async renameCategory(from, to) {
      const list = db.products.filter((p) => p.category === from);
      for (const p of list) p.category = to;
      return list.length;
    },
    async logActivity(input) { activity.push({ ...input, id: nextId(activity), at: new Date().toISOString() }); if (activity.length > 20000) activity.splice(0, activity.length - 20000); },
    async listActivity(limit = 5000) { return activity.slice(-limit).reverse(); },
    async listAccounts() { return accounts.map((a) => ({ ...a, customer: customers.find((c) => c.id === a.customerId)?.name ?? a.customer })); },
    async closeAccount(id, method, ref) {
      const a = accounts.find((x) => x.id === id);
      if (!a) throw new UserError("Account invoice not found");
      if (a.closedAt) throw new UserError("This invoice is already paid.");
      Object.assign(a, { closedAt: new Date().toISOString(), paidMethod: method, paidRef: ref });
    },
    async listFolders() { return folders.map((f) => ({ ...f })); },
    async createFolder(name, parentId) {
      if (parentId && !folders.some((f) => f.id === parentId)) throw new UserError("Folder not found");
      const f: DocFolder = { id: nextId(folders), name, parentId, createdAt: new Date().toISOString() };
      folders.push(f);
      return { ...f };
    },
    async deleteFolder(id) {
      if (folders.some((f) => f.parentId === id) || docs.some((d) => d.folderId === id)) throw new UserError(FOLDER_NOT_EMPTY);
      const i = folders.findIndex((f) => f.id === id);
      if (i >= 0) folders.splice(i, 1);
    },
    async listDocs() { return docs.map(({ base64: _, ...d }) => d); },
    async addDoc(input, base64) {
      const d = { ...input, id: nextId(docs), createdAt: new Date().toISOString(), base64 };
      docs.push(d);
      const { base64: _, ...out } = d;
      return out;
    },
    async getDocData(id) { const d = docs.find((x) => x.id === id); if (!d) return null; const { base64, ...doc } = d; return { doc, base64 }; },
    async moveDoc(id, folderId) { const d = docs.find((x) => x.id === id); if (!d) throw new UserError("Document not found"); d.folderId = folderId; },
    async deleteDoc(id) { const i = docs.findIndex((x) => x.id === id); if (i >= 0) docs.splice(i, 1); },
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
  })();

  const loadSettings = async () => {
    const r = await q<{ data: Partial<Settings> }>(`select data from settings where id = 1`);
    return applyTimezone({ ...DEFAULT_SETTINGS, ...r[0]?.data });
  };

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
    await q(`alter table sales add column if not exists payment_method text not null default 'card'`);
    await q(`alter table sales add column if not exists taxes jsonb`); // null = sold before taxes were itemised
    await q(`create table if not exists settings (id int primary key check (id = 1), data jsonb not null)`);
    // a brand-new database has no sample data to clear
    await q(`insert into settings select 1, '{"live": true}'::jsonb where not exists(select 1 from products) and not exists(select 1 from sales) on conflict do nothing`);
    await q(`alter table sale_items add column if not exists list_price_cents int`); // null = sold before discounts existed
    await q(`create table if not exists customers (
      id serial primary key, name text not null, phone text not null default '', email text not null default '',
      address text not null default '', notes text not null default '', created_at timestamptz not null default now())`);
    await q(`create unique index if not exists customers_name on customers(lower(name))`);
    await q(`alter table sales add column if not exists customer_id int references customers(id)`);
    await q(`create index if not exists sales_customer on sales(customer_id)`);
    // Sales made before customers existed only have a name: create those customers and link the invoices.
    await q(`insert into customers(name, created_at)
      select distinct on (lower(trim(customer))) trim(customer), created_at from sales
      where customer_id is null and lower(trim(customer)) not in ('', 'walk-in')
      order by lower(trim(customer)), created_at on conflict do nothing`);
    await q(`update sales s set customer_id = c.id from customers c
      where s.customer_id is null and lower(trim(s.customer)) = lower(c.name) and lower(trim(s.customer)) <> 'walk-in'`);
    await q(`create table if not exists card_payments (id text primary key, status text not null, data jsonb not null, created_at timestamptz not null default now())`);
    await q(`create index if not exists card_payments_open on card_payments(status) where status in ('pending', 'unknown', 'approved')`);
    await q(`create table if not exists kv (key text primary key, value text not null)`);
    await q(`create table if not exists locks (name text primary key, until timestamptz not null)`);
    await q(`alter table sales add column if not exists card_payment_id text`);
    await q(`create unique index if not exists sales_card_payment on sales(card_payment_id)`);
    await q(`alter table products add column if not exists supplier text not null default ''`);
    await q(`alter table products add column if not exists subcategory text not null default ''`);
    await q(`create table if not exists accounts (
      id serial primary key, customer_id int not null references customers(id), opened_at timestamptz not null default now(),
      closed_at timestamptz, paid_method text not null default '', paid_ref text not null default '')`);
    await q(`create unique index if not exists accounts_open on accounts(customer_id) where closed_at is null`);
    await q(`alter table sales add column if not exists account_id int references accounts(id)`);
    await q(`alter table sales add column if not exists discount_by text not null default ''`);
    await q(`create table if not exists doc_folders (id serial primary key, name text not null, parent_id int references doc_folders(id), created_at timestamptz not null default now())`);
    await q(`create table if not exists documents (
      id serial primary key, folder_id int references doc_folders(id), name text not null, mime text not null, size int not null,
      note text not null default '', data text not null, created_at timestamptz not null default now())`);
    await q(`alter table sales add column if not exists cashier text not null default ''`);
    await q(`create table if not exists staff (
      id serial primary key, username text not null, name text not null, password_hash text not null,
      active boolean not null default true, version int not null default 1, created_at timestamptz not null default now())`);
    await q(`create unique index if not exists staff_username on staff(lower(username))`);
    await q(`alter table staff add column if not exists role text not null default 'cashier'`);
    await q(`alter table staff add column if not exists last_login_at timestamptz`);
    await q(`create table if not exists activity_log (
      id bigserial primary key, at timestamptz not null default now(), actor text not null default '', role text not null default '',
      kind text not null, action text not null, detail text not null default '', link text not null default '', ip text not null default '')`);
    await q(`create index if not exists activity_log_at on activity_log(at desc)`);
    await loadSettings();
  });
  const isUnique = (e: unknown) => (e as { code?: string })?.code === "23505";

  type ProductRow = { id: number; sku: string; name: string; category: string; subcategory: string; supplier: string; unit: string; cost_cents: number; price_cents: number; stock: number; min_stock: number; active: boolean };
  type SaleRow = { id: number; invoice_no: string; created_at: string; customer_id: number | null; customer: string; subtotal_cents: number; tax_cents: number; total_cents: number; taxes: Sale["taxes"] | null; payment_method: Sale["paymentMethod"]; payment_ref: string; items: Sale["items"] | null; account_id: number | null; discount_by: string; cashier: string };
  const mapProduct = (r: ProductRow): Product => ({ id: r.id, sku: r.sku, name: r.name, category: r.category, subcategory: r.subcategory ?? "", supplier: r.supplier ?? "", unit: r.unit, costCents: r.cost_cents, priceCents: r.price_cents, stock: r.stock, minStock: r.min_stock, active: r.active });
  const mapSale = (r: SaleRow): Sale => ({ id: r.id, invoiceNo: r.invoice_no, createdAt: r.created_at, customerId: r.customer_id, customer: r.customer, subtotalCents: r.subtotal_cents, taxCents: r.tax_cents, totalCents: r.total_cents, taxes: r.taxes ?? [{ name: "Sales tax", pct: r.subtotal_cents ? Math.round((r.tax_cents / r.subtotal_cents) * 1000) / 10 : 0, cents: r.tax_cents }], paymentMethod: r.payment_method, paymentRef: r.payment_ref, items: r.items ?? [], accountId: r.account_id, discountBy: r.discount_by ?? "", cashier: r.cashier ?? "" });
  const SALE_SELECT = `select s.id, s.invoice_no, to_char(s.created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"') created_at, s.customer_id, s.customer, s.subtotal_cents, s.tax_cents, s.total_cents, s.taxes, s.payment_method, s.payment_ref, s.account_id, s.discount_by, s.cashier,
    coalesce((select json_agg(json_build_object('productId', i.product_id, 'qty', i.qty, 'listPriceCents', coalesce(i.list_price_cents, i.unit_price_cents), 'unitPriceCents', i.unit_price_cents, 'unitCostCents', i.unit_cost_cents)) from sale_items i where i.sale_id = s.id), '[]'::json) items
    from sales s`;

  type CustomerRow = { id: number; name: string; phone: string; email: string; address: string; notes: string; created_at: string };
  const mapCustomer = (r: CustomerRow): Customer => ({ id: r.id, name: r.name, phone: r.phone, email: r.email, address: r.address, notes: r.notes, createdAt: r.created_at });
  const CUSTOMER_COLS = `id, name, phone, email, address, notes, to_char(created_at at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"') created_at`;

  const iso = (col: string) => `to_char(${col} at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
  type DocRow = { id: number; folder_id: number | null; name: string; mime: string; size: number; note: string; created_at: string };
  const DOC_COLS = `id, folder_id, name, mime, size, note, ${iso("created_at")} created_at`;
  const mapDoc = (r: DocRow): DocFile => ({ id: r.id, folderId: r.folder_id, name: r.name, mime: r.mime, size: r.size, note: r.note, createdAt: r.created_at });

  type StaffRow = { id: number; username: string; name: string; role: string; active: boolean; version: number; created_at: string; last_login_at: string | null };
  const STAFF_COLS = `id, username, name, role, active, version, ${iso("created_at")} created_at, ${iso("last_login_at")} last_login_at`;
  const mapStaff = (r: StaffRow): Staff => ({ id: r.id, username: r.username, name: r.name, role: r.role === "admin" ? "admin" : "cashier", active: r.active, version: r.version, createdAt: r.created_at, lastLoginAt: r.last_login_at });

  type CardRow = { id: string; status: CardStatus; data: Omit<CardPayment, "id" | "status" | "createdAt">; created_at: string | Date };
  const mapCard = (r: CardRow): CardPayment => ({ ...r.data, id: r.id, status: r.status, createdAt: new Date(r.created_at).toISOString() });

  const self: Store = {
    async getSettings() { await ready; return loadSettings(); },
    async saveSettings(input) {
      await ready;
      await q(`insert into settings(id, data) values (1, $1::jsonb) on conflict (id) do update set data = settings.data || excluded.data`, [JSON.stringify(input)]);
    },
    async startFresh(alsoProducts) {
      await ready;
      if ((await loadSettings()).live) throw new UserError(ALREADY_LIVE);
      await q(`truncate sale_items, sales, accounts, expenses, stock_adjustments, customers${alsoProducts ? ", products" : ""} restart identity`);
      await self.saveSettings({ live: true });
      await q(`select setval('sales_id_seq', 1, false), setval('expenses_id_seq', 1, false)`);
    },
    async listProducts() { await ready; return (await q<ProductRow>(`select * from products order by id`)).map(mapProduct); },
    async listSales() { await ready; return (await q<SaleRow>(`${SALE_SELECT} order by s.id`)).map(mapSale); },
    async getSale(id) { await ready; const r = await q<SaleRow>(`${SALE_SELECT} where s.id = $1`, [id]); return r[0] ? mapSale(r[0]) : null; },
    async listExpenses() {
      await ready;
      const rows = await q<{ id: number; date: string; vendor: string; kind: string; category: string; description: string; amount_cents: number; product_id: number | null; qty: number | null }>(
        `select id, to_char(date,'YYYY-MM-DD') date, vendor, kind, category, description, amount_cents, product_id, qty from expenses order by date, id`);
      return rows.map((r) => ({ id: r.id, date: r.date, vendor: r.vendor, kind: r.kind as Expense["kind"], category: r.category, description: r.description, amountCents: r.amount_cents, productId: r.product_id, qty: r.qty }));
    },
    async quote(input) {
      await ready;
      if (input.customerId && !(await self.getCustomer(input.customerId))) throw new UserError("Customer not found");
      return priceLines(input, await self.listProducts(), (await loadSettings()).taxes);
    },
    async addCard({ id, status, createdAt, ...data }) { await ready; await q(`insert into card_payments(id, status, data, created_at) values ($1,$2,$3::jsonb,$4)`, [id, status, JSON.stringify(data), createdAt]); },
    async getCard(id) { await ready; const r = await q<CardRow>(`select * from card_payments where id = $1`, [id]); return r[0] ? mapCard(r[0]) : null; },
    async claimCard(id) { await ready; return (await q(`update card_payments set status = 'pending' where id = $1 and status = 'new' returning id`, [id])).length > 0; },
    async setCard(id, status, data) { await ready; await q(`update card_payments set status = $2, data = data || $3::jsonb where id = $1 and status = any($4::text[])`, [id, status, JSON.stringify(data), CARD_FROM[status]]); },
    async openCards() {
      await ready;
      return (await q<CardRow>(`select * from card_payments where status in ('unknown', 'approved') or (status = 'pending' and created_at < $1) order by created_at`, [new Date(Date.now() - CARD_WAIT_MS).toISOString()])).map(mapCard);
    },
    async kvGet(key) { await ready; return (await q<{ value: string }>(`select value from kv where key = $1`, [key]))[0]?.value ?? null; },
    async kvSet(key, value) {
      await ready;
      if (value === null) await q(`delete from kv where key = $1`, [key]);
      else await q(`insert into kv(key, value) values ($1,$2) on conflict (key) do update set value = excluded.value`, [key, value]);
    },
    async lock(name, seconds) {
      await ready;
      return (await q(`insert into locks(name, until) values ($1, now() + make_interval(secs => $2::int)) on conflict (name) do update set until = excluded.until where locks.until < now() returning name`, [name, seconds])).length > 0;
    },
    async unlock(name) { await ready; await q(`delete from locks where name = $1`, [name]); },
    async createSale(input, card) {
      await ready;
      const made = async () => { const r = await q<SaleRow>(`${SALE_SELECT} where s.card_payment_id = $1`, [card?.id]); return r[0] ? mapSale(r[0]) : null; };
      const before = card && (await made());
      if (before) return before;
      const priced = card?.priced ?? priceLines(input, await self.listProducts(), (await loadSettings()).taxes);
      let picked = input.customerId ? await self.getCustomer(input.customerId) : null;
      if (input.customerId && !picked && !card) throw new UserError("Customer not found");
      let accountId: number | null = null;
      if (input.paymentMethod === "account") {
        if (!picked) {
          const name = typedName(input);
          if (!name) throw new UserError(NEED_CUSTOMER);
          picked = mapCustomer((await q<CustomerRow>(`insert into customers(name, phone) values ($1, $2)
            on conflict (lower(name)) do update set phone = case when customers.phone = '' then excluded.phone else customers.phone end returning ${CUSTOMER_COLS}`, [name, input.customerPhone]))[0]);
        }
        await q(`insert into accounts(customer_id) values ($1) on conflict (customer_id) where closed_at is null do nothing`, [picked.id]);
        accountId = (await q<{ id: number }>(`select id from accounts where customer_id = $1 and closed_at is null`, [picked.id]))[0].id;
      }
      // One atomic statement: find or add the customer, insert sale, insert lines, deduct stock.
      const rows = await q<{ id: number }>(
        `with n as (select nextval('sales_id_seq') id),
         cust as (insert into customers(name, phone) select $11::text, $12::text where $10::int is null and $11::text <> ''
                  on conflict (lower(name)) do update set phone = case when customers.phone = '' then excluded.phone else customers.phone end
                  returning id, name),
         ins as (insert into sales(id, invoice_no, customer, subtotal_cents, tax_cents, total_cents, payment_ref, customer_id, payment_method, taxes, card_payment_id, account_id, discount_by, cashier)
                 select n.id, 'INV-' || lpad(n.id::text, 5, '0'), coalesce((select name from cust), $1::text), $2, $3, $4, $5, coalesce($10::int, (select id from cust)), $14::text, $15::jsonb, $16::text, $17::int, $18::text, $19::text from n returning id),
         li as (insert into sale_items(sale_id, product_id, qty, unit_price_cents, unit_cost_cents, list_price_cents)
                select ins.id, x.pid, x.q, x.pr, x.c, x.lp from ins, unnest($6::int[],$7::int[],$8::int[],$9::int[],$13::int[]) as x(pid,q,pr,c,lp) returning product_id, qty),
         upd as (update products p set stock = p.stock - t.qty from (select product_id, sum(qty) qty from li group by product_id) t where p.id = t.product_id returning p.id)
         select id from ins`,
        [picked?.name ?? WALK_IN, priced.subtotalCents, priced.taxCents, priced.totalCents, input.paymentRef,
         priced.items.map((i) => i.productId), priced.items.map((i) => i.qty), priced.items.map((i) => i.unitPriceCents), priced.items.map((i) => i.unitCostCents),
         picked?.id ?? null, typedName(input), input.customerPhone, priced.items.map((i) => i.listPriceCents), input.paymentMethod, JSON.stringify(priced.taxes), card?.id ?? null, accountId, input.discountBy?.trim() ?? "", input.cashier ?? ""],
      ).catch((e) => { if (card && isUnique(e)) return null; throw e; });
      // two requests recorded the same card payment at once: the other one won
      if (!rows) return (await made())!;
      return (await self.getSale(rows[0].id))!;
    },
    async listCustomers() { await ready; return (await q<CustomerRow>(`select ${CUSTOMER_COLS} from customers order by id`)).map(mapCustomer); },
    async getCustomer(id) { await ready; const r = await q<CustomerRow>(`select ${CUSTOMER_COLS} from customers where id = $1`, [id]); return r[0] ? mapCustomer(r[0]) : null; },
    async createCustomer(input) {
      await ready;
      try {
        const r = await q<CustomerRow>(`insert into customers(name, phone, email, address, notes) values ($1,$2,$3,$4,$5) returning ${CUSTOMER_COLS}`,
          [input.name, input.phone, input.email, input.address, input.notes]);
        return mapCustomer(r[0]);
      } catch (e) { if (isUnique(e)) throw new UserError(NAME_TAKEN); throw e; }
    },
    async updateCustomer(id, input) {
      await ready;
      try {
        const r = await q(`update customers set name=$2, phone=$3, email=$4, address=$5, notes=$6 where id=$1 returning id`,
          [id, input.name, input.phone, input.email, input.address, input.notes]);
        if (!r.length) throw new UserError("Customer not found");
      } catch (e) { if (isUnique(e)) throw new UserError(NAME_TAKEN); throw e; }
    },
    async deleteCustomer(id) {
      await ready;
      const r = await q(`delete from customers where id=$1 and not exists(select 1 from sales where customer_id=$1) returning id`, [id]);
      if (!r.length) throw new UserError((await self.getCustomer(id)) ? HAS_INVOICES : "Customer not found");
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
          `with ins as (insert into products(sku, name, category, unit, cost_cents, price_cents, stock, min_stock, subcategory, supplier)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *),
           a as (insert into stock_adjustments(product_id, delta, reason) select id, stock, 'Opening stock' from ins where stock <> 0)
           select * from ins`,
          [input.sku, input.name, input.category, input.unit, input.costCents, input.priceCents, input.stock ?? 0, input.minStock, input.subcategory, input.supplier]);
        return mapProduct(rows[0]);
      } catch (e) { if (isUnique(e)) throw new UserError(SKU_TAKEN); throw e; }
    },
    async updateProduct(id, input) {
      await ready;
      try {
        const r = await q(`update products set sku=$2, name=$3, category=$4, unit=$5, cost_cents=$6, price_cents=$7, min_stock=$8, subcategory=$9, supplier=$10 where id=$1 returning id`,
          [id, input.sku, input.name, input.category, input.unit, input.costCents, input.priceCents, input.minStock, input.subcategory, input.supplier]);
        if (!r.length) throw new UserError("Product not found");
      } catch (e) { if (isUnique(e)) throw new UserError(SKU_TAKEN); throw e; }
    },
    async setProductActive(id, active) {
      await ready;
      const r = await q(`update products set active=$2 where id=$1 returning id`, [id, active]);
      if (!r.length) throw new UserError("Product not found");
    },
    async importProducts(list) {
      await ready;
      if (!list.length) return { created: 0, updated: 0 };
      const col = <K extends keyof (typeof list)[number]>(k: K) => list.map((p) => p[k]);
      const [r] = await q<{ created: number; updated: number }>(
        `with x as (select * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::int[], $6::int[], $7::int[], $8::int[], $9::text[]) as t(sku, name, category, unit, cost, price, stock, min, supplier)),
         up as (insert into products(sku, name, category, unit, cost_cents, price_cents, stock, min_stock, subcategory, supplier)
                select sku, name, category, unit, cost, price, stock, min, '', supplier from x
                on conflict (sku) do update set name = excluded.name, category = excluded.category, unit = excluded.unit, cost_cents = excluded.cost_cents,
                  price_cents = excluded.price_cents, min_stock = excluded.min_stock, supplier = case when excluded.supplier <> '' then excluded.supplier else products.supplier end
                returning id, stock, (xmax = 0) inserted),
         a as (insert into stock_adjustments(product_id, delta, reason) select id, stock, 'Opening stock (imported)' from up where inserted and stock <> 0)
         select count(*) filter (where inserted)::int created, count(*) filter (where not inserted)::int updated from up`,
        [col("sku"), col("name"), col("category"), col("unit"), col("costCents"), col("priceCents"), col("stock"), col("minStock"), col("supplier")]);
      return r;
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
    async listStaff() {
      await ready;
      return (await q<StaffRow>(`select ${STAFF_COLS} from staff order by lower(name)`)).map(mapStaff);
    },
    async staffLogin(username) {
      await ready;
      const r = await q<StaffRow & { password_hash: string }>(`select ${STAFF_COLS}, password_hash from staff where lower(username) = lower($1)`, [username]);
      return r[0] ? { ...mapStaff(r[0]), passwordHash: r[0].password_hash } : null;
    },
    async createStaff(input) {
      await ready;
      try {
        return mapStaff((await q<StaffRow>(`insert into staff(username, name, password_hash, role) values ($1, $2, $3, $4) returning ${STAFF_COLS}`, [input.username, input.name, input.passwordHash, input.role]))[0]);
      } catch (e) { if (isUnique(e)) throw new UserError(USERNAME_TAKEN); throw e; }
    },
    async updateStaff(id, input) {
      await ready;
      // turning an account off (or on) also ends its open sessions
      const r = await q(`update staff set name = $2, version = version + (case when active <> $3 or role <> $4 then 1 else 0 end), active = $3, role = $4 where id = $1 returning id`, [id, input.name, input.active, input.role]);
      if (!r.length) throw new UserError("Staff member not found");
    },
    async signOutStaff(id) {
      await ready;
      const r = await q(`update staff set version = version + 1 where id = $1 returning id`, [id]);
      if (!r.length) throw new UserError("Staff member not found");
    },
    async noteStaffLogin(id) {
      await ready;
      await q(`update staff set last_login_at = now() where id = $1`, [id]);
    },
    async setStaffPassword(id, passwordHash) {
      await ready;
      const r = await q(`update staff set password_hash = $2, version = version + 1 where id = $1 returning id`, [id, passwordHash]);
      if (!r.length) throw new UserError("Staff member not found");
    },
    async deleteStaff(id) { await ready; await q(`delete from staff where id = $1`, [id]); },
    async renameCategory(from, to) {
      await ready;
      const r = await q<{ n: number }>(`with u as (update products set category = $2 where category = $1 returning 1) select count(*)::int n from u`, [from, to]);
      return r[0]?.n ?? 0;
    },
    async logActivity(a) {
      await ready;
      await q(`insert into activity_log(actor, role, kind, action, detail, link, ip) values ($1,$2,$3,$4,$5,$6,$7)`, [a.actor, a.role, a.kind, a.action, a.detail, a.link, a.ip]);
    },
    async listActivity(limit = 5000) {
      await ready;
      const rows = await q<Omit<Activity, "id"> & { id: string }>(`select id::text id, ${iso("at")} at, actor, role, kind, action, detail, link, ip from activity_log order by at desc, id desc limit $1`, [limit]);
      return rows.map((r) => ({ ...r, id: Number(r.id) }));
    },
    async listAccounts() {
      await ready;
      const rows = await q<{ id: number; customer_id: number; name: string; opened_at: string; closed_at: string | null; paid_method: string; paid_ref: string }>(
        `select a.id, a.customer_id, c.name, ${iso("a.opened_at")} opened_at, ${iso("a.closed_at")} closed_at, a.paid_method, a.paid_ref
         from accounts a join customers c on c.id = a.customer_id order by a.id`);
      return rows.map((r) => ({ id: r.id, customerId: r.customer_id, customer: r.name, openedAt: r.opened_at, closedAt: r.closed_at, paidMethod: r.paid_method, paidRef: r.paid_ref }));
    },
    async closeAccount(id, method, ref) {
      await ready;
      const r = await q(`update accounts set closed_at = now(), paid_method = $2, paid_ref = $3 where id = $1 and closed_at is null returning id`, [id, method, ref]);
      if (!r.length) throw new UserError("This invoice is already paid or was not found.");
    },
    async listFolders() {
      await ready;
      return (await q<{ id: number; name: string; parent_id: number | null; created_at: string }>(`select id, name, parent_id, ${iso("created_at")} created_at from doc_folders order by lower(name)`))
        .map((r) => ({ id: r.id, name: r.name, parentId: r.parent_id, createdAt: r.created_at }));
    },
    async createFolder(name, parentId) {
      await ready;
      const r = await q<{ id: number; created_at: string }>(`insert into doc_folders(name, parent_id) values ($1, $2) returning id, ${iso("created_at")} created_at`, [name, parentId]);
      return { id: r[0].id, name, parentId, createdAt: r[0].created_at };
    },
    async deleteFolder(id) {
      await ready;
      const r = await q(`delete from doc_folders where id = $1 and not exists(select 1 from doc_folders where parent_id = $1) and not exists(select 1 from documents where folder_id = $1) returning id`, [id]);
      if (!r.length) throw new UserError(FOLDER_NOT_EMPTY);
    },
    async listDocs() {
      await ready;
      return (await q<DocRow>(`select ${DOC_COLS} from documents order by created_at desc`)).map(mapDoc);
    },
    async addDoc(input, base64) {
      await ready;
      const r = await q<DocRow>(`insert into documents(folder_id, name, mime, size, note, data) values ($1,$2,$3,$4,$5,$6) returning ${DOC_COLS}`,
        [input.folderId, input.name, input.mime, input.size, input.note, base64]);
      return mapDoc(r[0]);
    },
    async getDocData(id) {
      await ready;
      const r = await q<DocRow & { data: string }>(`select ${DOC_COLS}, data from documents where id = $1`, [id]);
      return r[0] ? { doc: mapDoc(r[0]), base64: r[0].data } : null;
    },
    async moveDoc(id, folderId) {
      await ready;
      const r = await q(`update documents set folder_id = $2 where id = $1 returning id`, [id, folderId]);
      if (!r.length) throw new UserError("Document not found");
    },
    async deleteDoc(id) { await ready; await q(`delete from documents where id = $1`, [id]); },
  };
  return self;
}

export function getStore(): Store {
  const g = globalThis as unknown as { __store?: Store };
  if (!g.__store) {
    const url = process.env.DATABASE_URL;
    // In production, never fall back to memory: sales would silently be lost on restart.
    if (!url && process.env.NODE_ENV === "production" && process.env.SAMPLE_DATA !== "1") throw new Error("DATABASE_URL is not set");
    g.__store = url ? neonStore(url) : memoryStore();
  }
  return g.__store;
}
