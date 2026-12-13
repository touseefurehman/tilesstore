import { plural } from "./format";
import type { Customer, Expense, Product, Sale } from "./types";
import { WALK_IN } from "./types";

// Sample data for local development only (never used in production).
// Deterministic PRNG so it looks the same every time.
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Spec = {
  sku: string; name: string; category: string; unit: string;
  cost: number; price: number; stock: number; min: number;
  demand: number;               // relative popularity
  season?: "summer" | "winter"; // seasonal swing
  trend?: number;               // yearly growth (+/-)
  qty: [number, number];
};

const SPECS: Spec[] = [
  { sku: "PRC-CAR-2424", name: "Carrara Marble-Look 24x24", category: "Porcelain", unit: "box", cost: 38, price: 69, stock: 148, min: 40, demand: 10, trend: 0.25, qty: [4, 20] },
  { sku: "PRC-CAL-1224", name: "Calacatta Gold 12x24", category: "Porcelain", unit: "box", cost: 44, price: 84, stock: 22, min: 30, demand: 8, trend: 0.3, qty: [3, 16] },
  { sku: "PRC-SLT-1224", name: "Slate Gray 12x24", category: "Porcelain", unit: "box", cost: 29, price: 52, stock: 96, min: 30, demand: 6, qty: [3, 14] },
  { sku: "PRC-CEM-2424", name: "Cement Gray 24x24", category: "Porcelain", unit: "box", cost: 33, price: 58, stock: 64, min: 30, demand: 7, trend: 0.15, qty: [4, 18] },
  { sku: "WOD-OAK-848", name: "Oak Wood-Look Plank 8x48", category: "Wood-Look", unit: "box", cost: 41, price: 74, stock: 31, min: 35, demand: 9, trend: 0.1, qty: [4, 22] },
  { sku: "WOD-WAL-848", name: "Walnut Wood-Look Plank 8x48", category: "Wood-Look", unit: "box", cost: 43, price: 78, stock: 120, min: 30, demand: 4, trend: -0.15, qty: [4, 18] },
  { sku: "CER-SUB-W36", name: "Subway White 3x6", category: "Ceramic", unit: "box", cost: 14, price: 29, stock: 210, min: 60, demand: 12, qty: [2, 14] },
  { sku: "CER-SUB-B36", name: "Subway Matte Black 3x6", category: "Ceramic", unit: "box", cost: 18, price: 38, stock: 58, min: 40, demand: 5, trend: 0.2, qty: [2, 10] },
  { sku: "CER-TER-88", name: "Terracotta Spanish 8x8", category: "Ceramic", unit: "box", cost: 22, price: 41, stock: 140, min: 20, demand: 1.2, trend: -0.2, qty: [2, 8] },
  { sku: "STN-TRV-1616", name: "Travertine Beige 16x16", category: "Natural Stone", unit: "box", cost: 51, price: 96, stock: 54, min: 20, demand: 3, qty: [3, 12] },
  { sku: "STN-PAV-2424", name: "Outdoor Paver Stone 24x24", category: "Natural Stone", unit: "box", cost: 47, price: 88, stock: 70, min: 30, demand: 5, season: "summer", qty: [6, 28] },
  { sku: "MOS-HEX-W", name: "Hex White Mosaic Sheet", category: "Mosaic", unit: "sheet", cost: 6.5, price: 14.5, stock: 340, min: 100, demand: 11, qty: [6, 40] },
  { sku: "MOS-PEN-R", name: "Penny Round Mosaic Sheet", category: "Mosaic", unit: "sheet", cost: 7.2, price: 15.9, stock: 85, min: 80, demand: 6, trend: 0.1, qty: [6, 36] },
  { sku: "MOS-FSH-T", name: "Moroccan Fish Scale Teal", category: "Mosaic", unit: "sheet", cost: 11, price: 24, stock: 190, min: 40, demand: 0.9, qty: [4, 18] },
  { sku: "MOS-POOL-B", name: "Pool Blue Glass Mosaic", category: "Mosaic", unit: "sheet", cost: 9, price: 19.5, stock: 150, min: 60, demand: 4, season: "summer", qty: [10, 60] },
  { sku: "ACC-THN-50", name: "Thinset Mortar 50 lb", category: "Setting Materials", unit: "bag", cost: 15, price: 27, stock: 180, min: 80, demand: 13, qty: [2, 10] },
  { sku: "ACC-GRT-25", name: "Sanded Grout 25 lb", category: "Setting Materials", unit: "bag", cost: 12, price: 24, stock: 88, min: 70, demand: 12, qty: [1, 6] },
  { sku: "ACC-SPC-100", name: "Tile Spacers 1/8 in (100 pk)", category: "Setting Materials", unit: "pack", cost: 1.4, price: 4.5, stock: 400, min: 120, demand: 9, qty: [2, 12] },
];

const CUSTOMERS = ["Walk-in", "Walk-in", "Walk-in", "Patel Builders", "Santos Remodeling", "M. Johnson", "Greenfield Homes", "R. Alvarez", "Kim & Sons Contracting", "L. Thompson", "Walk-in", "Oakridge Pools"];

const KEEP_LOW = new Set(["PRC-CAL-1224", "WOD-OAK-848", "MOS-PEN-R"]);
const cents = (d: number) => Math.round(d * 100);

export function buildSeed(now = new Date()) {
  const rnd = mulberry32(20240607);
  const products: Product[] = SPECS.map((s, i) => ({
    id: i + 1, sku: s.sku, name: s.name, unit: s.unit, supplier: "",
    ...(s.category === "Setting Materials"
      ? { category: "Setting materials", subcategory: s.name.includes("Grout") ? "Grout" : s.name.includes("Thinset") ? "Thinset" : "Tools & spacers" }
      : { category: "Tile", subcategory: s.category }),
    costCents: cents(s.cost), priceCents: cents(s.price),
    // a few products are deliberately left low so the alerts have something to show
    stock: KEEP_LOW.has(s.sku) || s.demand < 3 ? s.stock : s.stock * 4,
    minStock: KEEP_LOW.has(s.sku) || s.demand < 3 ? s.min : s.min * 3,
    active: true,
  }));

  const DAYS = 1095;
  const start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - DAYS);

  const sales: Sale[] = [];
  let saleId = 1;
  for (let d = 0; d < DAYS; d++) {
    const day = new Date(start); day.setDate(start.getDate() + d);
    const dow = day.getDay();
    const month = day.getMonth();
    const yearsAgo = (DAYS - d) / 365;
    const base = dow === 0 ? 1.2 : dow === 6 ? 4.2 : dow === 5 ? 3.4 : 2.6;
    const growth = 1 + 0.18 * (3 - yearsAgo) / 3; // business grows over time
    const n = Math.max(0, Math.round(base * growth + (rnd() - 0.5) * 3));
    for (let k = 0; k < n; k++) {
      const hour = 8 + Math.floor(rnd() * 9), min = Math.floor(rnd() * 60);
      const created = new Date(day); created.setHours(hour, min, 0, 0);
      const lineCount = 1 + Math.floor(rnd() * 3.2);
      const weights = SPECS.map((s) => {
        let w = s.demand;
        if (s.season === "summer") w *= [0.3, 0.3, 0.6, 1.2, 2.2, 3, 3, 2.4, 1.3, 0.7, 0.4, 0.3][month];
        if (s.trend) w *= 1 + s.trend * (1 - yearsAgo / 3);
        return Math.max(0.05, w);
      });
      const total = weights.reduce((a, b) => a + b, 0);
      const picked = new Set<number>();
      const items = [];
      for (let l = 0; l < lineCount; l++) {
        let r = rnd() * total, idx = 0;
        for (; idx < weights.length - 1; idx++) { r -= weights[idx]; if (r <= 0) break; }
        if (picked.has(idx)) continue;
        picked.add(idx);
        const s = SPECS[idx], p = products[idx];
        const qty = s.qty[0] + Math.floor(rnd() * (s.qty[1] - s.qty[0] + 1));
        // prices drift up ~4%/yr
        const drift = 1 - 0.04 * yearsAgo;
        const price = Math.round(p.priceCents * drift);
        items.push({ productId: p.id, qty, listPriceCents: price, unitPriceCents: price, unitCostCents: Math.round(p.costCents * (1 - 0.03 * yearsAgo)) });
      }
      if (!items.length) continue;
      const subtotal = items.reduce((a, i) => a + i.qty * i.unitPriceCents, 0);
      const tax = Math.round(subtotal * 0.08);
      sales.push({
        id: saleId, invoiceNo: `INV-${String(saleId).padStart(5, "0")}`, createdAt: created.toISOString(),
        customerId: null, customer: CUSTOMERS[Math.floor(rnd() * CUSTOMERS.length)], subtotalCents: subtotal, taxCents: tax, taxes: [{ name: "Sales tax", pct: 8, cents: tax }],
        totalCents: subtotal + tax, paymentMethod: "card", paymentRef: `CLV-${Math.floor(rnd() * 9e6 + 1e6)}`, items, accountId: null, discountBy: "", cashier: "",
      });
      saleId++;
    }
  }

  // Expenses: monthly operating costs + quarterly-ish inventory purchases
  const expenses: Expense[] = [];
  let eid = 1;
  const op = [
    { vendor: "Main St Properties", category: "Rent", description: "Showroom & warehouse rent", amt: 4200 },
    { vendor: "City Power & Light", category: "Utilities", description: "Electric & water", amt: 410 },
    { vendor: "Clover / Fiserv", category: "Processing fees", description: "Card processing fees", amt: 520 },
    { vendor: "Hartley Insurance", category: "Insurance", description: "Business insurance", amt: 285 },
    { vendor: "Payroll", category: "Payroll", description: "Part-time staff", amt: 3100 },
  ];
  for (let m = 36; m >= 0; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    if (d > now) continue;
    for (const o of op) {
      expenses.push({ id: eid++, date: d.toISOString().slice(0, 10), vendor: o.vendor, kind: "operating", category: o.category, description: o.description, amountCents: cents(o.amt * (0.94 + rnd() * 0.12)), productId: null, qty: null });
    }
    // two inventory purchases a month
    for (let k = 0; k < 2; k++) {
      const p = products[Math.floor(rnd() * products.length)];
      const q = 40 + Math.floor(rnd() * 120);
      const dd = new Date(d); dd.setDate(6 + k * 14);
      if (dd > now) continue;
      expenses.push({ id: eid++, date: dd.toISOString().slice(0, 10), vendor: ["Mediterranean Tile Imports", "Apex Ceramics", "StoneSource Co."][Math.floor(rnd() * 3)], kind: "inventory", category: "Inventory purchase", description: `${q} ${plural(p.unit)} – ${p.name}`, amountCents: q * p.costCents, productId: p.id, qty: q });
    }
  }
  return { products, sales, expenses };
}

/** Creates a customer for every name on the sales and links the sales to them. */
export function buildCustomers(sales: Sale[]): Customer[] {
  const byName = new Map<string, Customer>();
  for (const s of sales) {
    const key = s.customer.trim().toLowerCase();
    if (!key || key === WALK_IN.toLowerCase()) continue;
    let c = byName.get(key);
    if (!c) byName.set(key, (c = { id: byName.size + 1, name: s.customer.trim(), phone: "", email: "", address: "", notes: "", createdAt: s.createdAt }));
    s.customerId = c.id;
  }
  return [...byName.values()];
}
