/** Reading a product list exported from a spreadsheet or from Zoho Inventory (CSV). Runs in the browser and on the server. */

export type ImportRow = {
  name: string; sku: string; skuMade: boolean; category: string; unit: string; supplier: string;
  costCents: number; priceCents: number; minStock: number; stock: number;
  exists: boolean; // a product with this SKU is already saved: its details are updated, its stock is not
  problem: string; // why the row is skipped ("" = fine)
};

/** Splits CSV text into rows of cells (quoted cells may hold commas, quotes and line breaks). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** Column names we understand, first match wins (Zoho's own names included). */
const COLUMNS = {
  name: ["item name", "name", "product name", "product"],
  sku: ["sku", "item code", "code"],
  category: ["category name", "category"],
  unit: ["unit", "usage unit", "sold by"],
  cost: ["purchase price", "purchase rate", "cost price", "cost"],
  price: ["selling price", "rate", "price", "sales price"],
  min: ["reorder level", "reorder point", "minimum stock", "min stock"],
  stock: ["stock on hand", "opening stock", "stock", "quantity on hand", "qty"],
  supplier: ["manufacturer", "preferred vendor", "vendor", "supplier"],
} as const;
export type Column = keyof typeof COLUMNS;

/** Zoho's units, in the words the store uses. */
const UNITS: Record<string, string> = { ft: "sq ft", sqft: "sq ft", "sq. ft": "sq ft", pcs: "piece", pc: "piece", pce: "piece", ea: "piece", each: "piece", bx: "box" };

const cents = (s: string) => { const n = Number(String(s).replace(/[^\d.-]/g, "")); return s.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
const whole = (s: string) => { const n = Number(String(s).replace(/[^\d.-]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };

/** A SKU made from the product name, e.g. 24"x48" Tiles-FK12002 → 24X48-TILES-FK12002. */
export const skuFrom = (name: string) =>
  name.toUpperCase().replace(/["”“'’]/g, "").replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36).replace(/-+$/, "") || "ITEM";

/** Which column holds what, from the header row. */
export function findColumns(header: string[]): Partial<Record<Column, number>> {
  const h = header.map((c) => c.trim().toLowerCase());
  const out: Partial<Record<Column, number>> = {};
  for (const [key, names] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
    const i = names.map((n) => h.indexOf(n)).find((i) => i >= 0);
    if (i !== undefined) out[key] = i;
  }
  return out;
}

/** Turns the sheet into product rows. `existingSkus`: SKUs already saved (any case). */
export function readProductSheet(cells: string[][], existingSkus: string[]): { rows: ImportRow[]; missing: Column[] } {
  const [header = [], ...body] = cells;
  const col = findColumns(header);
  const missing = (["name", "price"] as Column[]).filter((k) => col[k] === undefined);
  if (missing.length) return { rows: [], missing };
  const saved = new Set(existingSkus.map((s) => s.toUpperCase()));
  const used = new Set<string>();
  const get = (r: string[], k: Column) => (col[k] === undefined ? "" : String(r[col[k]!] ?? "").trim());
  const rows = body.map((r): ImportRow => {
    const name = get(r, "name").replace(/\s+/g, " ").slice(0, 200);
    let sku = get(r, "sku").toUpperCase().slice(0, 40);
    const skuMade = !sku;
    if (skuMade) {
      const base = skuFrom(name);
      sku = base;
      // a made-up SKU must not land on a saved product by accident
      for (let n = 2; used.has(sku) || saved.has(sku); n++) sku = `${base}-${n}`;
    }
    const unitRaw = get(r, "unit").toLowerCase();
    const costCents = cents(get(r, "cost")), priceCents = cents(get(r, "price"));
    const row: ImportRow = {
      name, sku, skuMade, category: get(r, "category").slice(0, 80) || "Other", unit: (UNITS[unitRaw] ?? unitRaw).slice(0, 30) || "piece",
      supplier: get(r, "supplier").slice(0, 120), costCents: Number.isNaN(costCents) ? 0 : costCents, priceCents,
      minStock: whole(get(r, "min")), stock: whole(get(r, "stock")), exists: saved.has(sku), problem: "",
    };
    if (!name) row.problem = "No name";
    else if (Number.isNaN(priceCents)) row.problem = "No selling price";
    else if (used.has(sku)) row.problem = `SKU ${sku} appears twice in the file`;
    if (!row.problem) used.add(sku);
    return row;
  });
  return { rows, missing };
}
