"use server";
import { revalidatePath } from "next/cache";
import { cleanTheme } from "@/lib/invoiceTheme";
import { cleanPastRevenue, getPastRevenue, setPastRevenue } from "@/lib/pastRevenue";
import { redirect } from "next/navigation";
import { bestSellers, type BestSeller } from "@/lib/analytics";
import { checkCashierLimits, parseCheckout } from "@/lib/checkout";
import { record, recordSale } from "@/lib/activity";
import { money } from "@/lib/format";
import { CloverError, disconnect, pingMachine } from "@/lib/clover";
import { requireAdmin, requireUser, type User } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getStore, UserError } from "@/lib/store";
import { PROVINCES } from "@/lib/tax";
import { SUPPLIER_CURRENCIES, validTimezone, type Settings } from "@/lib/settings";
import { WALK_IN, accountNo, type CheckoutInput, type CustomerInput, type ExpenseInput, type ProductInput, type StaffRole } from "@/lib/types";

export type FormState = { error?: string; ok?: string };

/* ------------------------------ validation ------------------------------ */
class Invalid extends Error {}
const str = (f: FormData, k: string, label: string, max = 200) => {
  const v = String(f.get(k) ?? "").trim();
  if (!v) throw new Invalid(`${label} is required.`);
  if (v.length > max) throw new Invalid(`${label} is too long (max ${max} characters).`);
  return v;
};
const optStr = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const int = (f: FormData, k: string, label: string, min: number, max = 1_000_000) => {
  const raw = String(f.get(k) ?? "").trim();
  const n = Number(raw);
  if (raw === "" || !Number.isInteger(n) || n < min || n > max) throw new Invalid(`${label} must be a whole number${min === 0 ? " (0 or more)" : ""}.`);
  return n;
};
const dollars = (f: FormData, k: string, label: string) => {
  const raw = String(f.get(k) ?? "").replace(/[$,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(raw)) throw new Invalid(`${label} must be an amount like 12.50.`);
  return Math.round(parseFloat(raw) * 100);
};
const date = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(+new Date(v))) throw new Invalid("Enter a valid date.");
  return v;
};
const id = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new Invalid("Bad id.");
  return n;
};

/**
 * Runs a mutation with auth + friendly errors. Real (non-user) errors are logged, not shown.
 * Admin only unless `anyone` is set: a cashier calling an admin action is sent to their home page.
 */
async function guarded(fn: (user: User) => Promise<FormState | void>, anyone = false): Promise<FormState> {
  const user = anyone ? await requireUser() : await requireAdmin();
  try {
    return (await fn(user)) ?? {};
  } catch (e) {
    if (e instanceof Invalid || e instanceof UserError || e instanceof CloverError) return { error: e.message };
    if ((e as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw e;
    console.error(e);
    return { error: "Something went wrong. Please try again." };
  }
}

const refresh = () => revalidatePath("/", "layout");

/* ------------------------------ sales / expenses ------------------------------ */
export async function checkout(input: CheckoutInput): Promise<{ id?: number; error?: string }> {
  let saleId = 0;
  const r = await guarded(async (user) => {
    const parsed = parseCheckout(input);
    await checkCashierLimits(parsed, user.role);
    const sale = await getStore().createSale({ ...parsed, cashier: user.username });
    saleId = sale.id;
    refresh();
    await recordSale(sale);
  }, true);
  return r.error ? { error: r.error } : { id: saleId };
}

export async function saveExpense(input: ExpenseInput) {
  await requireAdmin();
  if (!Number.isInteger(input.amountCents) || input.amountCents < 0) throw new Error("Bad amount");
  if (input.kind !== "inventory" && input.kind !== "operating") throw new Error("Bad kind");
  if (input.qty !== null && (!Number.isInteger(input.qty) || input.qty < 1)) throw new Error("Bad quantity");
  await getStore().addExpense({
    ...input,
    vendor: String(input.vendor).slice(0, 200),
    category: String(input.category).slice(0, 100),
    description: String(input.description).slice(0, 500),
  });
  refresh();
  await record("expense", "Expense added", `${String(input.vendor).slice(0, 80)} · ${money(input.amountCents)}${input.kind === "inventory" ? " · inventory" : ""}`, "/expenses");
}

/* ------------------------------ product management ------------------------------ */
function productInput(f: FormData): ProductInput {
  const costCents = dollars(f, "cost", "Cost");
  const priceCents = dollars(f, "price", "Price");
  return {
    sku: str(f, "sku", "SKU", 40).toUpperCase(),
    name: str(f, "name", "Name"),
    category: str(f, "category", "Category", 80),
    subcategory: optStr(f, "subcategory", 80),
    supplier: optStr(f, "supplier", 120),
    unit: str(f, "unit", "Unit", 30).toLowerCase(),
    costCents,
    priceCents,
    minStock: int(f, "minStock", "Minimum stock", 0),
  };
}

export async function createProduct(_: FormState, f: FormData): Promise<FormState> {
  let newId = 0;
  const r = await guarded(async () => {
    const p = await getStore().createProduct({ ...productInput(f), stock: int(f, "stock", "Opening stock", 0) });
    newId = p.id;
    refresh();
    await record("product", "Product added", `${p.name} (${p.sku}) · ${p.category} · ${money(p.priceCents)} · opening stock ${p.stock}`, `/manage/products/${p.id}`);
  });
  if (r.error) return r;
  redirect(`/manage/products/${newId}?saved=1`);
}

export async function updateProduct(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const pid = id(f.get("id")), input = productInput(f);
    const before = (await getStore().listProducts()).find((x) => x.id === pid);
    await getStore().updateProduct(pid, input);
    refresh();
    const changes = before ? ([["name", before.name, input.name], ["SKU", before.sku, input.sku], ["category", before.category, input.category], ["price", money(before.priceCents), money(input.priceCents)], ["cost", money(before.costCents), money(input.costCents)], ["low-stock alert", before.minStock, input.minStock]] as const)
      .filter(([, a, b]) => a !== b).map(([k, a, b]) => `${k} ${a} → ${b}`) : [];
    await record("product", "Product edited", `${input.name}${changes.length ? ` · ${changes.join(", ")}` : ""}`, `/manage/products/${pid}`);
    return { ok: "Saved." };
  });
}

export async function adjustStock(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const mode = f.get("mode");
    const qty = int(f, "qty", "Quantity", 0);
    const reason = str(f, "reason", "Reason", 200);
    const pid = id(f.get("id"));
    const p = (await getStore().listProducts()).find((x) => x.id === pid);
    if (!p) throw new Invalid("Product not found.");
    const delta = mode === "set" ? qty - p.stock : mode === "remove" ? -qty : qty;
    if (delta === 0) return { ok: "No change." };
    await getStore().adjustStock(pid, delta, reason);
    refresh();
    await record("stock", "Stock adjusted", `${p.name}: ${delta > 0 ? "+" : ""}${delta} (${p.stock} → ${p.stock + delta}) · ${reason}`, `/manage/products/${pid}`);
    return { ok: `Stock ${delta > 0 ? "increased" : "reduced"} by ${Math.abs(delta)}.` };
  });
}

export async function setProductActive(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const active = f.get("active") === "1";
    const pid = id(f.get("id"));
    await getStore().setProductActive(pid, active);
    refresh();
    const p = (await getStore().listProducts()).find((x) => x.id === pid);
    await record("product", active ? "Product restored" : "Product archived", p ? `${p.name} (${p.sku})` : `#${pid}`, `/manage/products/${pid}`);
    return { ok: active ? "Product restored." : "Product archived. It no longer appears in POS or ordering." };
  });
}

export async function deleteProduct(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => {
    const pid = id(f.get("id"));
    const p = (await getStore().listProducts()).find((x) => x.id === pid);
    await getStore().deleteProduct(pid);
    refresh();
    await record("product", "Product deleted", p ? `${p.name} (${p.sku})` : `#${pid}`);
  });
  if (r.error) return r;
  redirect("/manage/products?deleted=1");
}

export type ImportProduct = Pick<ProductInput, "sku" | "name" | "category" | "unit" | "supplier" | "costCents" | "priceCents" | "minStock"> & { stock: number };

/** Saves a product list read from a spreadsheet (see lib/productCsv). */
export async function importProducts(list: ImportProduct[]): Promise<FormState> {
  return guarded(async () => {
    if (!Array.isArray(list) || !list.length) throw new Invalid("There are no products to import.");
    if (list.length > 3000) throw new Invalid("Import at most 3,000 products at a time.");
    const whole = (v: unknown, max: number) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= max; };
    const seen = new Set<string>();
    const clean = list.map((p, n) => {
      const t = (v: unknown, max: number) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
      const row = { sku: t(p.sku, 40).toUpperCase(), name: t(p.name, 200), category: t(p.category, 80), subcategory: "", unit: t(p.unit, 30).toLowerCase(), supplier: t(p.supplier, 120), costCents: p.costCents, priceCents: p.priceCents, minStock: p.minStock, stock: p.stock };
      if (!row.sku || !row.name || !row.category || !row.unit) throw new Invalid(`Row ${n + 1}: needs a name, SKU, category and unit.`);
      if (![row.costCents, row.priceCents].every((c) => whole(c, 100_000_000)) || !whole(row.minStock, 1_000_000) || !whole(row.stock, 10_000_000)) throw new Invalid(`Row ${n + 1} (${row.name}): a price or quantity is not valid.`);
      if (seen.has(row.sku)) throw new Invalid(`SKU ${row.sku} appears twice.`);
      seen.add(row.sku);
      return row;
    });
    const { created, updated } = await getStore().importProducts(clean);
    refresh();
    await record("product", "Product list imported", `${created} new, ${updated} updated`, "/manage/products");
    return { ok: `Imported: ${created} new product${created === 1 ? "" : "s"}${updated ? `, ${updated} existing one${updated === 1 ? "" : "s"} updated` : ""}.` };
  });
}

/* ------------------------------ expense management ------------------------------ */
export async function updateExpense(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().updateExpense(id(f.get("id")), {
      date: date(f, "date"),
      vendor: str(f, "vendor", "Vendor"),
      category: str(f, "category", "Category", 100),
      description: optStr(f, "description"),
      amountCents: dollars(f, "amount", "Amount"),
    });
    refresh();
    await record("expense", "Expense edited", `${String(f.get("vendor") ?? "")} · $${String(f.get("amount") ?? "")}`, `/expenses/${f.get("id")}`);
    return { ok: "Saved." };
  });
}

export async function deleteExpense(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => {
    const eid = id(f.get("id"));
    const e = (await getStore().listExpenses()).find((x) => x.id === eid);
    await getStore().deleteExpense(eid);
    refresh();
    await record("expense", "Expense deleted", e ? `${e.vendor} · ${money(e.amountCents)} · ${e.date}` : `#${eid}`);
  });
  if (r.error) return r;
  redirect("/expenses?deleted=1");
}

/* ------------------------------ customers ------------------------------ */
function customerInput(f: FormData): CustomerInput {
  const name = str(f, "name", "Name").replace(/\s+/g, " ");
  if (name.toLowerCase() === WALK_IN.toLowerCase()) throw new Invalid(`"${WALK_IN}" is reserved for sales without a customer.`);
  return { name, phone: optStr(f, "phone", 40), email: optStr(f, "email", 200), address: optStr(f, "address"), notes: optStr(f, "notes", 2000) };
}

export async function createCustomer(_: FormState, f: FormData): Promise<FormState> {
  let newId = 0;
  const r = await guarded(async () => {
    const c = await getStore().createCustomer(customerInput(f));
    newId = c.id;
    refresh();
    await record("customer", "Customer added", c.name, `/customers/${c.id}`);
  });
  if (r.error) return r;
  redirect(`/customers/${newId}?saved=1`);
}

export async function updateCustomer(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const cid = id(f.get("id")), c = customerInput(f);
    await getStore().updateCustomer(cid, c);
    refresh();
    await record("customer", "Customer edited", c.name, `/customers/${cid}`);
    return { ok: "Saved." };
  });
}

export async function deleteCustomer(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => {
    const cid = id(f.get("id"));
    const c = await getStore().getCustomer(cid);
    await getStore().deleteCustomer(cid);
    refresh();
    await record("customer", "Customer deleted", c?.name ?? `#${cid}`);
  });
  if (r.error) return r;
  redirect("/customers?deleted=1");
}

/* ------------------------------ open accounts ------------------------------ */
export async function closeAccount(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    if (f.get("paid") !== "1") throw new Invalid("Tick the box to confirm the payment was received.");
    const method = str(f, "method", "Payment method", 40);
    const aid = id(f.get("id"));
    await getStore().closeAccount(aid, method, optStr(f, "ref", 100));
    refresh();
    await record("account", "Account invoice paid", `${accountNo(aid)} · ${method}`, `/accounts/${aid}`);
    return { ok: "Marked as paid. The customer's next sale on account starts a new invoice." };
  });
}

/* ------------------------------ supplier invoices ------------------------------ */
export type PurchaseLine = {
  productId: number | null;
  newProduct?: { name: string; sku: string; category: string; subcategory: string; unit: string; priceCents: number; minStock: number };
  qty: number;
  unitCostCents: number; // in CAD, freight included if it was spread
  amountCents?: number; // exact line total in CAD (else qty × unit cost)
  free?: boolean; // free of charge: stock added at no cost
  updateCost: boolean;
};

/** Records a supplier invoice: adds new products, then one inventory purchase per line (which adds the stock). */
export async function savePurchase(input: { supplier: string; date: string; invoiceNo: string; note?: string; lines: PurchaseLine[] }): Promise<FormState> {
  return guarded(async () => {
    const supplier = String(input.supplier ?? "").trim().slice(0, 120);
    const ref = String(input.invoiceNo ?? "").trim().slice(0, 60);
    input.note = String(input.note ?? "").trim().slice(0, 120);
    if (!supplier) throw new Invalid("Enter the supplier.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.date))) throw new Invalid("Enter a valid date.");
    const lines = Array.isArray(input.lines) ? input.lines : [];
    if (!lines.length) throw new Invalid("There are no lines to save.");
    for (const [n, l] of lines.entries()) {
      if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 1_000_000) throw new Invalid(`Line ${n + 1}: quantity must be a whole number.`);
      if (!Number.isInteger(l.unitCostCents) || l.unitCostCents < 0) throw new Invalid(`Line ${n + 1}: enter the unit cost.`);
      if (l.amountCents !== undefined && (!Number.isInteger(l.amountCents) || l.amountCents < 0)) throw new Invalid(`Line ${n + 1}: the line total is not valid.`);
      if (!l.productId && !l.newProduct) throw new Invalid(`Line ${n + 1}: pick a product or add it as new.`);
      if (l.newProduct && (!l.newProduct.name?.trim() || !l.newProduct.sku?.trim() || !l.newProduct.category?.trim() || !l.newProduct.unit?.trim())) throw new Invalid(`Line ${n + 1}: the new product needs a name, SKU, category and unit.`);
      if (l.newProduct && (!Number.isInteger(l.newProduct.priceCents) || l.newProduct.priceCents < 0)) throw new Invalid(`Line ${n + 1}: enter a selling price.`);
    }
    const store = getStore();
    const products = await store.listProducts();
    let added = 0;
    for (const l of lines) {
      let pid = l.productId;
      const np = l.newProduct;
      if (!pid && np) {
        const p = await store.createProduct({
          sku: np.sku.trim().toUpperCase().slice(0, 40), name: np.name.trim().slice(0, 200), category: np.category.trim().slice(0, 80), subcategory: String(np.subcategory ?? "").trim().slice(0, 80),
          unit: np.unit.trim().toLowerCase().slice(0, 30), supplier, costCents: l.unitCostCents, priceCents: np.priceCents, minStock: Math.max(0, Math.floor(Number(np.minStock) || 0)), stock: 0,
        });
        pid = p.id;
        added++;
      } else if (pid && l.updateCost) {
        const p = products.find((x) => x.id === pid);
        if (!p) throw new Invalid("A chosen product no longer exists.");
        await store.updateProduct(p.id, { ...p, costCents: l.unitCostCents, supplier: p.supplier || supplier });
      }
      const p = (await store.listProducts()).find((x) => x.id === pid)!;
      await store.addExpense({
        date: input.date, vendor: supplier, kind: "inventory", category: "Inventory purchase",
        description: `${ref ? `${ref} · ` : ""}${l.qty} × ${p.name}${l.free ? " (free of charge)" : ""}${input.note ? ` · ${input.note}` : ""}`.slice(0, 500), amountCents: l.amountCents ?? l.qty * l.unitCostCents, productId: p.id, qty: l.qty,
      });
    }
    refresh();
    await record("purchase", "Supplier invoice saved", `${supplier}${ref ? ` ${ref}` : ""} · ${lines.length} line${lines.length === 1 ? "" : "s"}, ${lines.reduce((a, l) => a + l.qty, 0)} units${added ? ` · ${added} new product${added === 1 ? "" : "s"}` : ""}${input.note ? ` · ${input.note}` : ""}`, "/expenses");
    return { ok: `Saved ${lines.length} line${lines.length === 1 ? "" : "s"}${added ? `, including ${added} new product${added === 1 ? "" : "s"}` : ""}. Stock is updated.` };
  });
}

/* ------------------------------ documents ------------------------------ */
const MAX_UPLOAD = 4 * 1024 * 1024;
const folderId = (v: FormDataEntryValue | null) => (v === null || v === "" ? null : id(v));

export async function uploadDocs(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const files = f.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
    if (!files.length) throw new Invalid("Choose at least one file.");
    if (files.some((x) => x.size > MAX_UPLOAD)) throw new Invalid("Each file can be 4 MB at most.");
    const folder = folderId(f.get("folder")), note = optStr(f, "note");
    for (const file of files)
      await getStore().addDoc({ folderId: folder, name: file.name.slice(0, 200), mime: file.type || "application/octet-stream", size: file.size, note }, Buffer.from(await file.arrayBuffer()).toString("base64"));
    refresh();
    await record("document", "Files uploaded", files.map((x) => x.name).join(", "), "/documents");
    return { ok: `Uploaded ${files.length} file${files.length === 1 ? "" : "s"}.` };
  });
}

export async function createFolder(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const name = str(f, "name", "Folder name", 80);
    await getStore().createFolder(name, folderId(f.get("parent")));
    refresh();
    await record("document", "Folder created", name, "/documents");
    return { ok: "Folder created." };
  });
}

export async function deleteFolder(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => { await getStore().deleteFolder(id(f.get("id"))); refresh(); await record("document", "Folder deleted", `#${f.get("id")}`); });
  if (r.error) return r;
  const parent = String(f.get("parent") ?? "");
  redirect(parent ? `/documents?folder=${parent}` : "/documents");
}

export async function moveDoc(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().moveDoc(id(f.get("id")), folderId(f.get("folder")));
    refresh();
    await record("document", "File moved", `#${f.get("id")}`, "/documents");
    return { ok: "Moved." };
  });
}

export async function deleteDoc(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().deleteDoc(id(f.get("id")));
    refresh();
    await record("document", "File deleted", `#${f.get("id")}`);
    return { ok: "Deleted." };
  });
}

/* ------------------------------- dashboard ------------------------------- */
export async function bestSellersBetween(from: number, to: number): Promise<BestSeller[]> {
  await requireAdmin();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const store = getStore();
  const [products, sales] = await Promise.all([store.listProducts(), store.listSales()]);
  return bestSellers(sales, products, from, to);
}

/* ------------------------------- staff ------------------------------- */
/*
 * Rules, all checked here on the server:
 * - only admins manage accounts; the owner (server settings) can't be changed or removed from the app, so the store
 *   can never be locked out;
 * - nobody can turn off, demote or delete their own account;
 * - creating or removing an admin, giving admin rights, or changing an admin's password needs the acting person's
 *   own password (so a computer left signed in can't be used to make a new admin);
 * - admin passwords are longer and must mix letters and numbers.
 */
const passwordFor = (f: FormData, role: StaffRole, username: string) => {
  const pw = String(f.get("password") ?? "");
  const min = role === "admin" ? 10 : 8;
  if (pw.length < min) throw new Invalid(`The password needs at least ${min} characters${role === "admin" ? " for an admin" : ""}.`);
  if (pw.length > 200) throw new Invalid("The password is too long.");
  if (role === "admin" && !(/[a-z]/i.test(pw) && /\d/.test(pw))) throw new Invalid("An admin password needs both letters and numbers.");
  if (pw.toLowerCase().includes(username.toLowerCase())) throw new Invalid("The password can't contain the user ID.");
  if (/^(.)\1+$/.test(pw) || ["password", "12345678", "qwertyui", "11111111"].some((w) => pw.toLowerCase().includes(w))) throw new Invalid("That password is too easy to guess.");
  return pw;
};
const roleOf = (f: FormData): StaffRole => {
  const r = f.get("role");
  if (r !== "admin" && r !== "cashier") throw new Invalid("Choose Admin or Cashier.");
  return r;
};
/** The acting admin types their own password for sensitive changes. */
async function confirmMe(me: User, f: FormData) {
  const pw = String(f.get("myPassword") ?? "");
  if (!pw) throw new Invalid("Type your own password to confirm this change.");
  const hash = me.owner ? process.env.ADMIN_PASSWORD_HASH : (await getStore().staffLogin(me.username))?.passwordHash;
  if (!(await verifyPassword(pw, hash))) {
    await record("security", "Wrong password on a staff change", `by ${me.username}`, "/staff");
    throw new Invalid("Your password is not correct.");
  }
}
async function memberFor(me: User, f: FormData) {
  const sid = id(f.get("id"));
  const m = (await getStore().listStaff()).find((x) => x.id === sid);
  if (!m) throw new Invalid("This account no longer exists.");
  return { m, self: me.staffId === m.id };
}

export async function createStaff(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async (me) => {
    const username = str(f, "username", "User ID", 30).toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Invalid("The user ID can use letters, numbers, dots, dashes and underscores (3 to 30).");
    if (username === process.env.ADMIN_USERNAME?.toLowerCase()) throw new Invalid("That user ID is the owner's.");
    const role = roleOf(f), name = str(f, "name", "Name", 60);
    const password = passwordFor(f, role, username);
    if (role === "admin") await confirmMe(me, f);
    await getStore().createStaff({ username, name, role, passwordHash: await hashPassword(password) });
    refresh();
    await record("staff", `${role === "admin" ? "Admin" : "Cashier"} account created`, `${name} (${username})`, "/staff");
    return { ok: `${role === "admin" ? "Admin" : "Cashier"} account created. ${name} can sign in as “${username}” now.` };
  });
}

export async function updateStaff(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async (me) => {
    const { m, self } = await memberFor(me, f);
    const name = str(f, "name", "Name", 60), role = roleOf(f), active = f.get("active") === "1";
    if (self && (role !== m.role || !active)) throw new Invalid("You can't turn off or change the role of your own account. Ask another admin.");
    if (role !== m.role && (role === "admin" || m.role === "admin")) await confirmMe(me, f);
    await getStore().updateStaff(m.id, { name, active, role });
    refresh();
    const changes = [name !== m.name && `name ${m.name} → ${name}`, role !== m.role && `role ${m.role} → ${role}`, active !== m.active && (active ? "turned on" : "turned off")].filter(Boolean);
    if (!changes.length) return { ok: "No changes." };
    await record("staff", "Account updated", `${name} (${m.username}) · ${changes.join(", ")}`, "/staff");
    return { ok: role !== m.role || active !== m.active ? "Saved. They are signed out and must sign in again." : "Saved." };
  });
}

export async function resetStaffPassword(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async (me) => {
    const { m, self } = await memberFor(me, f);
    const password = passwordFor(f, m.role, m.username);
    if (m.role === "admin" || self) await confirmMe(me, f);
    await getStore().setStaffPassword(m.id, await hashPassword(password));
    refresh();
    await record("staff", "Password changed", `${m.name} (${m.username})`, "/staff");
    return { ok: self ? "Password changed. Sign in again with the new one." : "Password changed. They are signed out and must use the new one." };
  });
}

export async function signOutStaff(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async (me) => {
    const { m, self } = await memberFor(me, f);
    await getStore().signOutStaff(m.id);
    refresh();
    await record("staff", "Signed out everywhere", `${m.name} (${m.username})`, "/staff");
    return { ok: self ? "You are signed out on every device." : `${m.name} is signed out on every device.` };
  });
}

export async function deleteStaff(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async (me) => {
    const { m, self } = await memberFor(me, f);
    if (self) throw new Invalid("You can't delete your own account. Ask another admin.");
    if (String(f.get("confirm") ?? "").trim().toLowerCase() !== m.username) throw new Invalid(`Type ${m.username} to confirm.`);
    if (m.role === "admin") await confirmMe(me, f);
    await getStore().deleteStaff(m.id);
    refresh();
    await record("staff", `${m.role === "admin" ? "Admin" : "Cashier"} account deleted`, `${m.name} (${m.username})`, "/staff");
    return { ok: `${m.name}'s account is deleted. Their past sales keep their name.` };
  });
}

/* ------------------------------- settings ------------------------------- */
const SETTING_LABELS: Partial<Record<keyof Settings, string>> = {
  businessName: "business name", legalName: "legal name", address: "address", phone: "phone", email: "email", website: "website",
  province: "province", taxes: "taxes", taxNumber: "GST/HST number", timezone: "time zone",
  invoiceNote: "invoice message", returnPolicy: "return policy", invoiceShowSku: "show SKUs", invoiceShowServedBy: "show served by",
  cashRounding: "cash rounding", cashierMaxDiscount: "cashier discount limit", cashierCanGiveFree: "cashiers can give free items",
  defaultMinStock: "default low-stock alert", supplierCurrency: "supplier currency", supplierRate: "exchange rate", sessionHours: "auto sign-out",
};
const SECTION_NAMES: Record<string, string> = { business: "Business profile", tax: "Taxes & region", invoices: "Invoices & receipts", checkout: "Checkout", inventory: "Inventory & suppliers", security: "Security" };
const show = (v: unknown) => (typeof v === "boolean" ? (v ? "on" : "off") : Array.isArray(v) ? v.map((t: { name: string; pct: number }) => `${t.name} ${t.pct}%`).join(" + ") || "none" : String(v ?? "") || "blank");

/** Saves one section of the Settings page (the form's hidden `section` field says which). */
export async function saveSettings(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const section = String(f.get("section") ?? "");
    const on = (k: string) => f.get(k) === "1";
    let patch: Partial<Settings>;
    if (section === "business") {
      const website = optStr(f, "website", 200);
      if (website && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(website)) throw new Invalid("Enter the website like emirtile.ca");
      patch = { businessName: str(f, "businessName", "Business name", 120), legalName: optStr(f, "legalName", 160), address: optStr(f, "address"), phone: optStr(f, "phone", 40), email: optStr(f, "email", 200), website };
    } else if (section === "tax") {
      const taxes = [0, 1].flatMap((i) => {
        const name = optStr(f, `taxName${i}`, 20), pct = optStr(f, `taxPct${i}`, 10);
        if (!name && !Number(pct)) return [];
        if (!name || !pct || !(Number(pct) >= 0 && Number(pct) <= 30)) throw new Invalid("Give each tax a name and a rate between 0 and 30 percent.");
        return [{ name, pct: Number(pct) }];
      });
      if (taxes.length === 2 && taxes[0].name === taxes[1].name) throw new Invalid("The two taxes need different names.");
      const province = str(f, "province", "Province", 2);
      if (!Object.hasOwn(PROVINCES, province)) throw new Invalid("Choose a province.");
      const timezone = str(f, "timezone", "Time zone", 80);
      if (!validTimezone(timezone)) throw new Invalid("Choose a time zone from the list.");
      patch = { province, taxes, timezone, taxNumber: optStr(f, "taxNumber", 120) };
    } else if (section === "invoices") {
      patch = { invoiceNote: optStr(f, "invoiceNote"), returnPolicy: optStr(f, "returnPolicy", 1500), invoiceShowSku: on("invoiceShowSku"), invoiceShowServedBy: on("invoiceShowServedBy") };
    } else if (section === "checkout") {
      patch = { cashRounding: on("cashRounding"), cashierMaxDiscount: int(f, "cashierMaxDiscount", "Cashier discount limit", 0, 100), cashierCanGiveFree: on("cashierCanGiveFree") };
    } else if (section === "inventory") {
      const supplierCurrency = str(f, "supplierCurrency", "Currency", 3);
      if (!SUPPLIER_CURRENCIES.includes(supplierCurrency)) throw new Invalid("Choose a currency.");
      const rate = optStr(f, "supplierRate", 12);
      if (rate && !(Number(rate) > 0 && Number(rate) < 1000)) throw new Invalid("The exchange rate must be a number like 1.38.");
      patch = { defaultMinStock: int(f, "defaultMinStock", "Default low-stock alert", 0), supplierCurrency, supplierRate: supplierCurrency === "CAD" ? "" : rate };
    } else if (section === "security") {
      patch = { sessionHours: int(f, "sessionHours", "Auto sign-out", 1, 72) };
    } else throw new Invalid("Unknown settings section.");
    const store = getStore();
    const before = await store.getSettings();
    await store.saveSettings(patch);
    refresh();
    const changed = (Object.keys(patch) as (keyof Settings)[]).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(patch[k]));
    if (changed.length) {
      const detail = changed.map((k) => k === "returnPolicy" || k === "address" ? SETTING_LABELS[k] : `${SETTING_LABELS[k] ?? k}: ${show(before[k])} → ${show(patch[k])}`).join("; ");
      await record("settings", `${SECTION_NAMES[section]} changed`, detail, `/settings#${section}`);
    }
    return { ok: changed.length ? `${SECTION_NAMES[section]} saved.` : "No changes to save." };
  });
}

/** Renames a category, or merges it into another, by moving all its products. */
export async function renameCategory(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const from = str(f, "from", "Category", 80);
    const to = str(f, "to", "New name", 80).replace(/\s+/g, " ");
    if (from === to) return { ok: "No change." };
    const existing = new Set((await getStore().listProducts()).map((p) => p.category));
    const n = await getStore().renameCategory(from, to);
    refresh();
    const merged = existing.has(to);
    await record("product", merged ? "Categories merged" : "Category renamed", `${from} → ${to} (${n} product${n === 1 ? "" : "s"})`, "/settings#categories");
    return { ok: merged ? `Moved ${n} product${n === 1 ? "" : "s"} from ${from} into ${to}. ${from} is gone from the sales page.` : `Renamed to ${to}. The sales page shows the new name.` };
  });
}

export async function saveInvoiceTheme(input: unknown): Promise<FormState> {
  return guarded(async () => {
    await getStore().saveSettings({ invoiceTheme: cleanTheme(input) });
    refresh();
    await record("settings", "Invoice colours changed", "", "/settings/invoice");
    return { ok: "Invoice colours saved." };
  });
}

/** Saves the monthly revenue typed in for months before the app was used (Reports > year-over-year chart). */
export async function savePastRevenue(input: unknown): Promise<FormState> {
  return guarded(async () => {
    const data = cleanPastRevenue(input);
    const before = await getPastRevenue();
    if (JSON.stringify(before) === JSON.stringify(data)) return { ok: "No changes to save." };
    await setPastRevenue(data);
    refresh();
    const years = Object.keys(data);
    await record("settings", "Past monthly revenue changed", years.length ? `years entered: ${years.join(", ")}` : "all cleared", "/settings/past-revenue");
    return { ok: "Saved. The year-over-year chart on Reports now includes these figures." };
  });
}

export async function startFresh(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    if (String(f.get("confirm") ?? "").trim() !== "DELETE") throw new Invalid("Type DELETE in capitals to confirm.");
    await getStore().startFresh(f.get("products") === "1");
    refresh();
    await record("data", "Sample data cleared", f.get("products") === "1" ? "including all products" : "products kept");
    return { ok: "Sample data cleared." };
  });
}

export async function keepData(): Promise<FormState> {
  return guarded(async () => {
    await getStore().saveSettings({ live: true });
    refresh();
    await record("data", "Kept current data", "sample-data tool removed");
  });
}

/* ------------------------------ card machine ------------------------------ */
export async function saveMachine(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const cloverDevice = str(f, "cloverDevice", "Serial number", 40).toUpperCase();
    if (!/^[A-Z0-9]{6,40}$/.test(cloverDevice)) throw new Invalid("The serial number has only letters and numbers.");
    await getStore().saveSettings({ cloverDevice });
    refresh();
    await record("settings", "Card machine set", cloverDevice, "/settings#card");
    try { await pingMachine(); } catch (e) { if (e instanceof CloverError) throw new Invalid(`Saved, but: ${e.message}`); throw e; }
    return { ok: "Saved. The card machine is answering." };
  });
}

export async function disconnectClover(): Promise<FormState> {
  return guarded(async () => { await disconnect(); refresh(); await record("settings", "Card machine disconnected", "", "/settings#card"); });
}
