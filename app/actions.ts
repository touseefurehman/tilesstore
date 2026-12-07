"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { bestSellers, type BestSeller } from "@/lib/analytics";
import { validDiscount } from "@/lib/discount";
import { requireUser } from "@/lib/auth";
import { getStore, UserError } from "@/lib/store";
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

/** Runs a mutation with auth + friendly errors. Real (non-user) errors are logged, not shown. */
async function guarded(fn: () => Promise<FormState | void>): Promise<FormState> {
  await requireUser();
  try {
    return (await fn()) ?? {};
  } catch (e) {
    if (e instanceof Invalid || e instanceof UserError) return { error: e.message };
    if ((e as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw e;
    console.error(e);
    return { error: "Something went wrong. Please try again." };
  }
}

const refresh = () => revalidatePath("/", "layout");

/* ------------------------------ sales / expenses ------------------------------ */
export async function checkout(input: CheckoutInput) {
  await requireUser();
  const lines = (input.lines ?? []).map((l) => ({ productId: id(l.productId), qty: Number(l.qty), discount: l.discount ? { kind: l.discount.kind, value: Number(l.discount.value) } : undefined }));
  if (lines.some((l) => !Number.isInteger(l.qty) || l.qty < 0 || l.qty > 100_000)) throw new Error("Bad quantity");
  if (lines.some((l) => l.discount && !validDiscount(l.discount))) throw new Error("Bad discount");
  const sale = await getStore().createSale({
    customerId: input.customerId ? id(input.customerId) : null,
    customer: String(input.customer ?? "").slice(0, 200),
    customerPhone: String(input.customerPhone ?? "").trim().slice(0, 40),
    paymentRef: String(input.paymentRef ?? "").slice(0, 200),
    lines,
  });
  refresh();
  return { id: sale.id, invoiceNo: sale.invoiceNo };
}

export async function saveExpense(input: ExpenseInput) {
  await requireUser();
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

/**
 * DEMO ONLY: pretends to read a receipt. In the real build this sends the image/PDF to a
 * vision model (e.g. Claude) with a JSON schema and returns vendor, date, total and line items.
 */
export async function scanReceipt(fileName: string, size: number) {
  await requireUser();
  await new Promise((r) => setTimeout(r, 1400));
  const vendors = ["Apex Ceramics", "StoneSource Co.", "City Power & Light", "Home Depot", "Hartley Insurance"];
  const h = [...String(fileName).slice(0, 200)].reduce((a, c) => a + c.charCodeAt(0), Number(size) || 0);
  const vendor = vendors[h % vendors.length];
  const operating = ["City Power & Light", "Hartley Insurance"].includes(vendor);
  return {
    vendor,
    date: new Date().toISOString().slice(0, 10),
    amountCents: 25000 + (h % 90) * 1375,
    kind: (operating ? "operating" : "inventory") as "operating" | "inventory",
    category: operating ? (vendor.startsWith("City") ? "Utilities" : "Insurance") : "Inventory purchase",
    description: `Scanned from ${fileName}`,
    confidence: 0.94,
  };
}

/* ------------------------------ product management ------------------------------ */
function productInput(f: FormData): ProductInput {
  const costCents = dollars(f, "cost", "Cost");
  const priceCents = dollars(f, "price", "Price");
  return {
    sku: str(f, "sku", "SKU", 40).toUpperCase(),
    name: str(f, "name", "Name"),
    category: str(f, "category", "Category", 80),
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

/* ------------------------------- dashboard ------------------------------- */
export async function bestSellersBetween(from: number, to: number): Promise<BestSeller[]> {
  await requireUser();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const store = getStore();
  const [products, sales] = await Promise.all([store.listProducts(), store.listSales()]);
  return bestSellers(sales, products, from, to);
}
