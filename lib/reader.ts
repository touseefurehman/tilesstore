import "server-only";
import { UserError } from "./store";
import { EXPENSE_CATEGORIES } from "./types";

export type ReadLine = { description: string; sku: string; qty: number; unit: string; unitCostCents: number; free: boolean };
/** Amounts are in the invoice's own currency (cents of it). `extraCents`: freight, pallets, tooling and other non-product charges. */
export type ReadInvoice = { supplier: string; invoiceNo: string; date: string; currency: string; totalCents: number; extraCents: number; lines: ReadLine[] };

const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];

const TOOL = {
  name: "record_invoice",
  description: "Record what the supplier invoice says.",
  input_schema: {
    type: "object",
    properties: {
      supplier: { type: "string", description: "Company that issued the invoice" },
      invoice_no: { type: "string" },
      date: { type: "string", description: "Invoice date as YYYY-MM-DD, or empty" },
      currency: { type: "string", description: "Currency of the prices as a 3-letter code, e.g. USD, CAD, EUR. Overseas manufacturers usually bill in USD." },
      total: { type: "number", description: "Invoice grand total, in the invoice currency" },
      extra_charges: { type: "number", description: "Sum of freight, shipping, pallet, mould/tooling and other charges that are not products, in the invoice currency (0 if none). Not deposits, balances or subtotals." },
      lines: {
        type: "array",
        description: "Every product line, including free-of-charge (FOC) and sample products. Skip freight, pallet, mould fee, tax, deposit, balance and subtotal lines.",
        items: {
          type: "object",
          properties: {
            description: { type: "string", description: "Product name as printed" },
            sku: { type: "string", description: "Item / product code as printed, or empty" },
            qty: { type: "number", description: "Quantity ordered or shipped" },
            unit: { type: "string", description: "Unit such as box, bag, pallet, sq ft, piece" },
            unit_price: { type: "number", description: "Price per unit in the invoice currency, before tax" },
            free: { type: "boolean", description: "True if the line is free of charge (FOC, no charge, sample, value for customs only)" },
          },
          required: ["description", "qty", "unit_price"],
        },
      },
    },
    required: ["supplier", "lines"],
  },
};

/** Sends one PDF or photo to Claude and returns the forced tool call's input. */
async function readWithClaude(base64: string, mime: string, tool: { name: string }, prompt: string, maxTokens: number) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new UserError("Reading documents is not set up yet: add ANTHROPIC_API_KEY to the server settings.");
  if (!TYPES.includes(mime)) throw new UserError("Upload a PDF or a photo (PNG or JPG).");
  const source = { type: "base64", media_type: mime, data: base64 };
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: maxTokens,
      tools: [tool],
      tool_choice: { type: "tool", name: tool.name },
      messages: [{
        role: "user",
        content: [
          { type: mime === "application/pdf" ? "document" : "image", source },
          { type: "text", text: prompt },
        ],
      }],
    }),
  }).catch(() => null);
  if (!res?.ok) {
    console.error("document reader", res?.status, await res?.text().catch(() => ""));
    throw new UserError("The document could not be read. Try again, or a clearer photo.");
  }
  const body = (await res.json()) as { content?: { type: string; input?: Record<string, unknown> }[] };
  return body.content?.find((c) => c.type === "tool_use")?.input;
}

const cents = (n: unknown) => Math.max(0, Math.round((Number(n) || 0) * 100));
const isoDate = (d: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? String(d) : "");

/** Reads a supplier invoice (PDF or photo) with Claude and returns its lines. */
export async function readInvoice(base64: string, mime: string): Promise<ReadInvoice> {
  const out = (await readWithClaude(base64, mime, TOOL,
    "This is an invoice or proforma invoice from a supplier or overseas manufacturer to a tile store in Canada. Record the supplier (the company that issued it, not the buyer), invoice or contract number, date, currency, total, freight and other non-product charges, and every product line with its quantity, unit and unit price. Mark free-of-charge lines.", 8000)) as
    | { supplier?: string; invoice_no?: string; date?: string; currency?: string; total?: number; extra_charges?: number; lines?: { description?: string; sku?: string; qty?: number; unit?: string; unit_price?: number; free?: boolean }[] }
    | undefined;
  if (!out) throw new UserError("No invoice lines were found in that file.");
  return {
    supplier: String(out.supplier ?? "").slice(0, 120),
    invoiceNo: String(out.invoice_no ?? "").slice(0, 60),
    date: isoDate(out.date),
    currency: /^[A-Za-z]{3}$/.test(String(out.currency ?? "")) ? String(out.currency).toUpperCase() : "CAD",
    totalCents: cents(out.total),
    extraCents: cents(out.extra_charges),
    lines: (out.lines ?? []).slice(0, 200).map((l) => ({
      description: String(l.description ?? "").slice(0, 200),
      sku: String(l.sku ?? "").slice(0, 40),
      qty: Math.max(1, Math.round(Number(l.qty) || 1)),
      unit: String(l.unit ?? "").slice(0, 30),
      unitCostCents: cents(l.unit_price),
      free: l.free === true,
    })),
  };
}

export type ReadReceipt = { vendor: string; date: string; totalCents: number; kind: "operating" | "inventory"; category: string; description: string };

const RECEIPT_TOOL = {
  name: "record_receipt",
  description: "Record what the receipt or bill says.",
  input_schema: {
    type: "object",
    properties: {
      vendor: { type: "string", description: "Business that issued the receipt or bill" },
      date: { type: "string", description: "Receipt / bill date as YYYY-MM-DD, or empty" },
      total: { type: "number", description: "Grand total paid or due in dollars, including tax" },
      kind: { type: "string", enum: ["operating", "inventory"], description: "inventory if it is stock bought to resell (tiles, grout, setting materials); otherwise operating" },
      category: { type: "string", enum: EXPENSE_CATEGORIES, description: "Best category for an operating expense" },
      description: { type: "string", description: "Short summary of what was bought, under 80 characters" },
    },
    required: ["vendor", "total", "kind", "category", "description"],
  },
};

/** Reads an expense receipt or bill (PDF or photo) with Claude. */
export async function readReceipt(base64: string, mime: string): Promise<ReadReceipt> {
  const out = (await readWithClaude(base64, mime, RECEIPT_TOOL,
    "This is a receipt or bill paid by a tile store. Record the vendor, date, grand total, whether it is inventory or an operating expense, its category and a short description.", 1000)) as
    | { vendor?: string; date?: string; total?: number; kind?: string; category?: string; description?: string }
    | undefined;
  if (!out) throw new UserError("Nothing could be read from that file.");
  const kind = out.kind === "inventory" ? "inventory" : "operating";
  return {
    vendor: String(out.vendor ?? "").slice(0, 120),
    date: isoDate(out.date),
    totalCents: cents(out.total),
    kind,
    category: kind === "inventory" ? "Inventory purchase" : EXPENSE_CATEGORIES.includes(String(out.category)) ? String(out.category) : "Other",
    description: String(out.description ?? "").slice(0, 200),
  };
}
