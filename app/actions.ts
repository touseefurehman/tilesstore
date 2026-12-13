"use server";
import { revalidatePath } from "next/cache";
import { cleanTheme } from "@/lib/invoiceTheme";
import { redirect } from "next/navigation";
import { bestSellers, type BestSeller } from "@/lib/analytics";
import { parseCheckout } from "@/lib/checkout";
import { CloverError, disconnect, pingMachine } from "@/lib/clover";
import { requireAdmin, requireUser, type User } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { getStore, UserError } from "@/lib/store";
import { PROVINCES } from "@/lib/tax";
import { validTimezone } from "@/lib/settings";
import { WALK_IN, type CheckoutInput, type CustomerInput, type ExpenseInput, type ProductInput } from "@/lib/types";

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
    const sale = await getStore().createSale({ ...parseCheckout(input), cashier: user.username });
    saleId = sale.id;
    refresh();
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
  });
  if (r.error) return r;
  redirect(`/manage/products/${newId}?saved=1`);
}

export async function updateProduct(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().updateProduct(id(f.get("id")), productInput(f));
    refresh();
    return { ok: "Saved." };
  });
}

export async function adjustStock(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const mode = f.get("mode");
    const qty = int(f, "qty", "Quantity", 0);
    const reason = str(f, "reason", "Reason", 200);
    const pid = id(f.get("id"));
    let delta: number;
    if (mode === "set") {
      const p = (await getStore().listProducts()).find((x) => x.id === pid);
      if (!p) throw new Invalid("Product not found.");
      delta = qty - p.stock;
    } else delta = mode === "remove" ? -qty : qty;
    if (delta === 0) return { ok: "No change." };
    await getStore().adjustStock(pid, delta, reason);
    refresh();
    return { ok: `Stock ${delta > 0 ? "increased" : "reduced"} by ${Math.abs(delta)}.` };
  });
}

export async function setProductActive(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const active = f.get("active") === "1";
    await getStore().setProductActive(id(f.get("id")), active);
    refresh();
    return { ok: active ? "Product restored." : "Product archived. It no longer appears in POS or ordering." };
  });
}

export async function deleteProduct(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => {
    await getStore().deleteProduct(id(f.get("id")));
    refresh();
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
    return { ok: "Saved." };
  });
}

export async function deleteExpense(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => {
    await getStore().deleteExpense(id(f.get("id")));
    refresh();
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
    newId = (await getStore().createCustomer(customerInput(f))).id;
    refresh();
  });
  if (r.error) return r;
  redirect(`/customers/${newId}?saved=1`);
}

export async function updateCustomer(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().updateCustomer(id(f.get("id")), customerInput(f));
    refresh();
    return { ok: "Saved." };
  });
}

export async function deleteCustomer(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => {
    await getStore().deleteCustomer(id(f.get("id")));
    refresh();
  });
  if (r.error) return r;
  redirect("/customers?deleted=1");
}

/* ------------------------------ open accounts ------------------------------ */
export async function closeAccount(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    if (f.get("paid") !== "1") throw new Invalid("Tick the box to confirm the payment was received.");
    const method = str(f, "method", "Payment method", 40);
    await getStore().closeAccount(id(f.get("id")), method, optStr(f, "ref", 100));
    refresh();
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
    return { ok: `Uploaded ${files.length} file${files.length === 1 ? "" : "s"}.` };
  });
}

export async function createFolder(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().createFolder(str(f, "name", "Folder name", 80), folderId(f.get("parent")));
    refresh();
    return { ok: "Folder created." };
  });
}

export async function deleteFolder(_: FormState, f: FormData): Promise<FormState> {
  const r = await guarded(async () => { await getStore().deleteFolder(id(f.get("id"))); refresh(); });
  if (r.error) return r;
  const parent = String(f.get("parent") ?? "");
  redirect(parent ? `/documents?folder=${parent}` : "/documents");
}

export async function moveDoc(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().moveDoc(id(f.get("id")), folderId(f.get("folder")));
    refresh();
    return { ok: "Moved." };
  });
}

export async function deleteDoc(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().deleteDoc(id(f.get("id")));
    refresh();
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
const MIN_PASSWORD = 8;
const newPassword = (f: FormData) => {
  const pw = String(f.get("password") ?? "");
  if (pw.length < MIN_PASSWORD) throw new Invalid(`The password needs at least ${MIN_PASSWORD} characters.`);
  if (pw.length > 200) throw new Invalid("The password is too long.");
  return pw;
};

export async function createStaff(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const username = str(f, "username", "User ID", 30).toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Invalid("The user ID can use letters, numbers, dots, dashes and underscores (3 to 30).");
    if (username === process.env.ADMIN_USERNAME?.toLowerCase()) throw new Invalid("That user ID is the admin's.");
    await getStore().createStaff({ username, name: str(f, "name", "Name", 60), passwordHash: await hashPassword(newPassword(f)) });
    refresh();
    return { ok: `Account created. ${username} can sign in now.` };
  });
}

export async function updateStaff(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const active = f.get("active") === "1";
    await getStore().updateStaff(id(f.get("id")), { name: str(f, "name", "Name", 60), active });
    refresh();
    return { ok: active ? "Saved." : "Saved. The account is turned off and signed out everywhere." };
  });
}

export async function resetStaffPassword(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().setStaffPassword(id(f.get("id")), await hashPassword(newPassword(f)));
    refresh();
    return { ok: "Password changed. They are signed out and must use the new one." };
  });
}

export async function deleteStaff(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    await getStore().deleteStaff(id(f.get("id")));
    refresh();
    return { ok: "Account deleted. Their past sales keep their name." };
  });
}

/* ------------------------------- settings ------------------------------- */
export async function saveSettings(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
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
    await getStore().saveSettings({
      businessName: str(f, "businessName", "Business name", 120), address: optStr(f, "address"), phone: optStr(f, "phone", 40),
      email: optStr(f, "email", 200), invoiceNote: optStr(f, "invoiceNote"), returnPolicy: optStr(f, "returnPolicy", 1500), taxNumber: optStr(f, "taxNumber", 120), province, taxes, timezone,
    });
    refresh();
    return { ok: "Settings saved." };
  });
}

export async function saveInvoiceTheme(input: unknown): Promise<FormState> {
  return guarded(async () => {
    await getStore().saveSettings({ invoiceTheme: cleanTheme(input) });
    refresh();
    return { ok: "Invoice colours saved." };
  });
}

export async function startFresh(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    if (String(f.get("confirm") ?? "").trim() !== "DELETE") throw new Invalid("Type DELETE in capitals to confirm.");
    await getStore().startFresh(f.get("products") === "1");
    refresh();
    return { ok: "Sample data cleared." };
  });
}

export async function keepData(): Promise<FormState> {
  return guarded(async () => {
    await getStore().saveSettings({ live: true });
    refresh();
  });
}

/* ------------------------------ card machine ------------------------------ */
export async function saveMachine(_: FormState, f: FormData): Promise<FormState> {
  return guarded(async () => {
    const cloverDevice = str(f, "cloverDevice", "Serial number", 40).toUpperCase();
    if (!/^[A-Z0-9]{6,40}$/.test(cloverDevice)) throw new Invalid("The serial number has only letters and numbers.");
    await getStore().saveSettings({ cloverDevice });
    refresh();
    try { await pingMachine(); } catch (e) { if (e instanceof CloverError) throw new Invalid(`Saved, but: ${e.message}`); throw e; }
    return { ok: "Saved. The card machine is answering." };
  });
}

export async function disconnectClover(): Promise<FormState> {
  return guarded(async () => { await disconnect(); refresh(); });
}
