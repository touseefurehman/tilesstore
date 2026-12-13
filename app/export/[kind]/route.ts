import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { forecast } from "@/lib/analytics";
import { discountOf, filterActivity, filterCustomers, filterExpenses, filterForecast, filterSales, flat, profitOf } from "@/lib/filters";
import { getStore } from "@/lib/store";
import { PAYMENT_METHODS } from "@/lib/types";

type Cell = string | number;
const usd = (c: number) => (c / 100).toFixed(2);
const localDate = (iso: string) => new Date(iso).toLocaleDateString("en-CA"); // YYYY-MM-DD
const cell = (v: Cell, numeric: boolean) => {
  let s = String(v);
  // a leading = + - @ would run as a formula when opened in a spreadsheet
  if (!numeric && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const isNumber = (v: Cell) => typeof v === "number" || /^-?\d+(\.\d+)?$/.test(v);

/** Downloads a list as CSV, using the same filters as its page. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  await requireAdmin();
  const { kind } = await params;
  const p = flat(Object.fromEntries(req.nextUrl.searchParams));
  const store = getStore();
  await store.getSettings(); // dates below follow the store's time zone
  let rows: Cell[][];
  if (kind === "sales") {
    const [sales, products] = await Promise.all([store.listSales(), store.listProducts()]);
    const list = filterSales([...sales], products, p);
    const taxNames = [...new Set(list.flatMap((s) => s.taxes.map((t) => t.name)))];
    rows = [["Invoice", "Date", "Customer", "Payment", "Reference", "Discount", "Subtotal", ...taxNames, "Total tax", "Total", "Profit"],
      ...list.map((s) => [s.invoiceNo, localDate(s.createdAt), s.customer, PAYMENT_METHODS[s.paymentMethod], s.paymentRef, usd(discountOf(s)), usd(s.subtotalCents), ...taxNames.map((n) => usd(s.taxes.find((t) => t.name === n)?.cents ?? 0)), usd(s.taxCents), usd(s.totalCents), usd(profitOf(s))])];
  } else if (kind === "expenses") {
    rows = [["Date", "Vendor", "Type", "Category", "Description", "Amount"],
      ...filterExpenses(await store.listExpenses(), p).map((e) => [e.date, e.vendor, e.kind, e.category, e.description, usd(e.amountCents)])];
  } else if (kind === "customers") {
    const [customers, sales] = await Promise.all([store.listCustomers(), store.listSales()]);
    rows = [["Name", "Phone", "Email", "Address", "Invoices", "Total spent", "Last purchase"],
      ...filterCustomers(customers, sales, p).map((c) => [c.name, c.phone, c.email, c.address, c.orders, usd(c.spent), c.last ? localDate(c.last) : ""])];
  } else if (kind === "inventory") {
    const [products, sales] = await Promise.all([store.listProducts(), store.listSales()]);
    rows = [["SKU", "Product", "Category", "Unit", "In stock", "Minimum", "Cost", "Price", "Sold per day", "Days left", "Suggested order"],
      ...filterForecast(forecast(sales, products.filter((x) => x.active)), p).map((f) => [f.product.sku, f.product.name, f.product.category, f.product.unit, f.product.stock, f.product.minStock, usd(f.product.costCents), usd(f.product.priceCents), f.perDay.toFixed(2), f.daysLeft === null ? "" : Math.round(f.daysLeft), f.reorderQty])];
  } else if (kind === "activity") {
    const at = (iso: string) => new Date(iso).toLocaleString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
    rows = [["When", "User", "Role", "Type", "Activity", "Details", "IP address"],
      ...filterActivity(await store.listActivity(20000), p).map((a) => [at(a.at), a.actor, a.role, a.kind, a.action, a.detail, a.ip])];
  } else return new Response("Not found", { status: 404 });

  const csv = "﻿" + rows.map((r) => r.map((v) => cell(v, isNumber(v))).join(",")).join("\r\n"); // BOM so Excel reads UTF-8
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${kind}-${localDate(new Date().toISOString())}.csv"`, "Cache-Control": "no-store" } });
}
