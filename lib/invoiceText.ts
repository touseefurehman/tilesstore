/**
 * Reads a supplier invoice from the text inside its PDF, with no AI and no outside service.
 * Works on PDFs made by a computer (Excel, accounting software). Scans and photos have no text: their lines are typed in.
 *
 * How it finds products: a line whose numbers include a quantity × a unit price = an amount (e.g. 9288 × 0.69 = 6408.72).
 * Words on the same line, and on the lines just above and below it, make the description.
 */

export type ReadLine = { description: string; sku: string; qty: number; unit: string; unitCostCents: number; free: boolean };
/** Amounts are in the invoice's own currency (cents of it). `extraCents`: freight, pallets, tooling and other non-product charges. */
export type ReadInvoice = { supplier: string; invoiceNo: string; date: string; currency: string; totalCents: number; extraCents: number; lines: ReadLine[] };

/** One piece of text on a page; y is measured from the top. */
export type TextItem = { str: string; x: number; y: number; w: number };
type Row = { page: number; y: number; items: TextItem[]; text: string };
type Num = { value: number; decimals: number; money: boolean; x: number; alone: boolean }; // alone: the whole piece of text is this number

const ROW_GAP = 3; // pieces of text this close vertically are on the same line

function toRows(pages: TextItem[][]): Row[] {
  const rows: Row[] = [];
  pages.forEach((items, page) => {
    const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
    let cur: Row | null = null;
    for (const it of sorted) {
      if (!cur || it.y - cur.y > ROW_GAP) rows.push((cur = { page, y: it.y, items: [], text: "" }));
      cur.items.push(it);
    }
  });
  for (const r of rows) { r.items.sort((a, b) => a.x - b.x); r.text = r.items.map((i) => i.str.trim()).join(" ").replace(/\s+/g, " "); }
  return rows;
}

const NUM = /^(US\$|USD|CAD|CA\$|C\$|\$|€|¥|RMB)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/;
/** The numbers on a line (currency signs allowed, words with digits like 25KG are not numbers). */
function numbers(r: Row): Num[] {
  const out: Num[] = [];
  for (const it of r.items)
    for (const tok of it.str.trim().split(/\s+/)) {
      const m = NUM.exec(tok.replace(/[()]/g, ""));
      if (m) out.push({ value: Number(`${m[2].replace(/,/g, "")}.${m[3] ?? "0"}`), decimals: m[3]?.length ?? 0, money: !!m[1], x: it.x, alone: !/\s/.test(it.str.trim()) });
    }
  // a currency code in its own piece of text makes the number before it money too
  r.items.forEach((it, k) => { if (/^(USD|CAD|EUR)\b/.test(it.str.trim()) && k > 0) for (const n of out) if (n.x === r.items[k - 1].x) n.money = true; });
  return out;
}

/** Finds quantity × price = amount among a line's numbers; the best-scoring guess wins. */
function product(nums: Num[]) {
  let best: { qty: Num; price: Num; amount: Num; score: number } | null = null;
  for (let c = 2; c < nums.length; c++)
    for (let a = 0; a < c; a++)
      for (let b = a + 1; b < c; b++) {
        const [x, y, z] = [nums[a], nums[b], nums[c]];
        if (!x.value || !y.value || z.value < 0.01) continue;
        if (Math.abs(x.value * y.value - z.value) > Math.max(0.011, z.value * 0.0005)) continue;
        // the quantity is usually the whole number, the price and amount have cents or a currency sign
        const [qty, price] = Number.isInteger(x.value) || !Number.isInteger(y.value) ? [x, y] : [y, x];
        const score = (z.decimals === 2 || z.money ? 3 : 0) + (price.decimals >= 2 || price.money ? 2 : 0) + (Number.isInteger(qty.value) ? 1 : 0) + (c === nums.length - 1 ? 1 : 0) - (qty.value === 1 ? 1 : 0)
          + (qty.alone ? 2 : 0) + (price.alone ? 1 : 0); // a number inside a name ("5 KG") is rarely the quantity
        if (!best || score > best.score) best = { qty, price, amount: z, score };
      }
  return best;
}

const UNIT_WORDS: Record<string, string> = { bag: "bag", bags: "bag", pc: "piece", pcs: "piece", piece: "piece", pieces: "piece", box: "box", boxes: "box", ctn: "carton", ctns: "carton", carton: "carton", cartons: "carton", set: "set", sets: "set", roll: "roll", rolls: "roll", pallet: "pallet", pallets: "pallet", plt: "pallet", sqft: "sq ft", m2: "sq m", sqm: "sq m", kg: "kg", pail: "pail", pails: "pail" };
const unitOf = (s: string) => UNIT_WORDS[s.toLowerCase().replace(/[^a-z0-9]/g, "")] ?? "";
const SKIP = /\b(sub\s?-?total|total|deposit|balance|amount due|grand)\b/i;
const EXTRA = /freight|shipping|pallet|mou?ld|tooling|insurance|handling|delivery (fee|charge)|customs/i;
const FREE = /\bFOC\b|free of charge|no charge|\bsample\b|\bfree\b/i;
const CODE = /^(?:(?=.*\d)(?:[A-Z]{1,5}[-_.]?[A-Z0-9]*\d[A-Z0-9]*(?:[-_./][A-Z0-9.]+)*|[A-Z0-9]+(?:[-_./][A-Z0-9.]+)+|\d{6,})|[A-Z]{1,5}-[A-Z0-9]{1,6})$/;
/** Column headings and section headings: never part of a product's description. */
const HEADING = /\b(description|quantity|qty|unit price|amount|item code|code|picture|drawing)\b/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number) => (y > 1999 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "");
/** A date written any common way: 2026-12-07, 12/7/2026 (month first), Dec 7th, 2026, 23 OCT 2026, 14th, Nov, 2026. */
export function findDate(s: string): string {
  let m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(s);
  if (m) return +m[1] > 12 ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
  const mon = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  m = new RegExp(`${mon}[\\s,]*(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(\\d{4})`, "i").exec(s);
  if (m) return iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  m = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?[\\s,\\-]+${mon}[\\s,\\-]+(\\d{4})`, "i").exec(s);
  if (m) return iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  return "";
}

const cents = (n: number) => Math.round(n * 100);

function read(rows: Row[], buyer: string): ReadInvoice & { found: number } {
  const all = rows.map((r) => r.text).join("\n");
  const lines: (ReadLine & { row: Row; qtyX: number })[] = [];
  let extra = 0, total = 0, freeSection = false;
  const headerUnit = unitOf(/(?:qty|quantity)[^\n]*?[/(]\s*([a-z]+)/i.exec(all)?.[1] ?? "") || unitOf(/(?:price|usd|cad)\s*\/\s*([a-z]+)/i.exec(all)?.[1] ?? "");

  for (const r of rows) {
    const nums = numbers(r);
    const p = SKIP.test(r.text) ? null : product(nums);
    if (/\btotal\b|\bc(fr|if|nf)\b|grand|amount due/i.test(r.text) && !/sub\s?-?t|foc|free/i.test(r.text)) total = Math.max(total, ...nums.filter((n) => n.decimals === 2 || n.money).map((n) => n.value), 0);
    if (EXTRA.test(r.text) && !p?.score) {
      // a charge such as "The cost of pallet $112.00": only amounts with cents or a currency sign count
      const amt = nums.filter((n) => n.decimals === 2 || n.money).at(-1);
      if (amt && !SKIP.test(r.text)) extra += amt.value;
      continue;
    }
    if (!p) {
      if (FREE.test(r.text)) freeSection = true; // a heading such as "FREE OF CHARGE PRODUCTS (FOC)"
      else if (SKIP.test(r.text)) freeSection = false;
      continue;
    }
    if (EXTRA.test(r.text)) { extra += p.amount.value; continue; } // e.g. a mould fee written as 4 × 300 = 1,200
    const after = r.items.find((i) => i.x > p.qty.x)?.str.trim().split(/\s+/)[0] ?? "";
    lines.push({
      row: r, qtyX: p.qty.x, description: "", sku: "",
      qty: Math.max(1, Math.round(p.qty.value)), unit: unitOf(after) || headerUnit,
      unitCostCents: cents(p.price.value), free: freeSection || FREE.test(r.text),
    });
  }

  // description and item code: the words left of the quantity, on the product's line and the lines around it
  for (const [k, l] of lines.entries()) {
    const same = lines.filter((o) => o.row.page === l.row.page);
    const i = same.indexOf(l);
    const gapUp = i > 0 ? (l.row.y - same[i - 1].row.y) / 2 : i + 1 < same.length ? (same[i + 1].row.y - l.row.y) / 2 : 14;
    const gapDown = i + 1 < same.length ? (same[i + 1].row.y - l.row.y) / 2 : gapUp;
    const near = rows.filter((r) => r === l.row || (r.page === l.row.page && r.y > l.row.y - gapUp && r.y < l.row.y + gapDown && !numbers(r).some((n) => n.money) && !HEADING.test(r.text) && !FREE.test(r.text)));
    const left = near.flatMap((r) => r.items.filter((it) => it.x < l.qtyX - 2));
    const code = left.find((w) => CODE.test(w.str.trim()));
    const words = left.filter((it) => !NUM.test(it.str.trim().replace(/[()]/g, "")) && !/^\d+$/.test(it.str.trim()));
    l.sku = code?.str.trim().slice(0, 40) ?? "";
    l.description = words.filter((w) => w !== code).map((w) => w.str.trim()).join(" ").replace(/\s+/g, " ").slice(0, 200) || `Line ${k + 1}`;
  }

  // supplier: the first company name on the first page that isn't the buyer
  const buyerWord = buyer.toLowerCase().split(/\s+/)[0] ?? "";
  const company = rows.filter((r) => r.page === 0).flatMap((r) => r.items).find((it) => /\b(co\b|co\.|ltd|limited|inc\b|inc\.|corp|gmbh|llc|s\.a\.|a\.ş|ceramics?\b|plastic)/i.test(it.str) && !(buyerWord && it.str.toLowerCase().includes(buyerWord)) && !/beneficiary|benefic|account|bank/i.test(it.str));
  const dateRow = rows.find((r) => /\bdate\b/i.test(r.text) && findDate(r.text));
  // labelled numbers first; a bare "No" (also found in street addresses) only if nothing else, and only with a letter or dash in it
  const noMatch = [/(?:invoice|inv|contract|order|p\.?\s?o\.?|proforma)\s*(?:no\b|number|#)?\s*[.:：#]*\s*([A-Z0-9][A-Z0-9_\-/]{2,})/i, /\bno\b\s*[.:：#]*\s*((?=[A-Z0-9_\-/]*[A-Z_\-])[A-Z0-9][A-Z0-9_\-/]{2,})/i]
    .map((re) => rows.map((r) => re.exec(r.text)).find((m) => m && /\d/.test(m[1])))
    .find(Boolean);
  const cur = (re: RegExp) => (all.match(re) ?? []).length;
  const counts: [string, number][] = [["USD", cur(/US\$|\bUSD\b|<USD>/g)], ["CAD", cur(/\bCAD\b|C\$|CA\$/g)], ["EUR", cur(/\bEUR\b|€/g)], ["CNY", cur(/\bRMB\b|\bCNY\b|¥/g)]];
  const currency = counts.sort((a, b) => b[1] - a[1])[0][1] ? counts[0][0] : "CAD";

  return {
    supplier: company?.str.replace(/^(seller|supplier|from)\s*:\s*/i, "").trim().slice(0, 120) ?? "",
    invoiceNo: noMatch?.[1].slice(0, 60) ?? "",
    date: dateRow ? findDate(dateRow.text) : findDate(all),
    currency, totalCents: cents(total), extraCents: cents(extra),
    lines: lines.slice(0, 200).map(({ row: _r, qtyX: _x, ...l }) => l),
    found: lines.length,
  };
}

/** Reads the invoice. `buyer`: the store's own name, so it isn't taken for the supplier. */
export function readInvoiceText(pages: TextItem[][], buyer = ""): ReadInvoice {
  const first = read(toRows(pages), buyer);
  if (first.found || pages.length < 2) return strip(first);
  // A spreadsheet too wide for the paper prints its right-hand columns on the next page, on the same lines: put the pages side by side.
  let offset = 0;
  const wide = pages.map((items) => { const shifted = items.map((i) => ({ ...i, x: i.x + offset })); offset += Math.max(0, ...items.map((i) => i.x + i.w)) + 20; return shifted; });
  const side = read(toRows([wide.flat()]), buyer);
  return strip(side.found ? side : first);
}
const strip = ({ found: _, ...r }: ReadInvoice & { found: number }): ReadInvoice => r;

export type ReadReceipt = { vendor: string; date: string; totalCents: number };

/** Reads a receipt or bill: who issued it, the date and the total. */
export function readReceiptText(pages: TextItem[][], buyer = ""): ReadReceipt {
  const rows = toRows(pages);
  const buyerWord = buyer.toLowerCase().split(/\s+/)[0] ?? "";
  const money = (r: Row) => numbers(r).filter((n) => n.decimals === 2 || n.money).map((n) => n.value);
  // the total is on a line that says so; failing that, the largest amount on the page
  const totals = rows.filter((r) => /total|amount due|balance due|amount paid|grand/i.test(r.text) && !/sub\s?-?total/i.test(r.text)).flatMap(money);
  const total = totals.length ? Math.max(...totals) : Math.max(0, ...rows.flatMap(money));
  const vendor = rows.find((r) => r.page === 0 && /[a-z]{3}/i.test(r.text) && !/invoice|receipt|bill\b|statement|page \d/i.test(r.text) && !(buyerWord && r.text.toLowerCase().includes(buyerWord)));
  const dateRow = rows.find((r) => /\bdate\b/i.test(r.text) && findDate(r.text));
  return { vendor: vendor?.items[0]?.str.trim().slice(0, 120) ?? "", date: dateRow ? findDate(dateRow.text) : findDate(rows.map((r) => r.text).join("\n")), totalCents: cents(total) };
}
