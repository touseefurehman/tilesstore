"use server";
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import type { CheckoutInput, ExpenseInput } from "@/lib/types";

export async function checkout(input: CheckoutInput) {
  const sale = await getStore().createSale(input);
  revalidatePath("/", "layout");
  return { id: sale.id, invoiceNo: sale.invoiceNo };
}

export async function saveExpense(input: ExpenseInput) {
  await getStore().addExpense(input);
  revalidatePath("/", "layout");
}

/**
 * DEMO ONLY: pretends to read a receipt. In the real build this sends the image/PDF to a
 * vision model (e.g. Claude) with a JSON schema and returns vendor, date, total and line items.
 */
export async function scanReceipt(fileName: string, size: number) {
  await new Promise((r) => setTimeout(r, 1400));
  const vendors = ["Apex Ceramics", "StoneSource Co.", "City Power & Light", "Home Depot", "Hartley Insurance"];
  const h = [...fileName].reduce((a, c) => a + c.charCodeAt(0), size);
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
