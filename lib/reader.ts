import "server-only";
import { UserError } from "./store";

export type ReadLine = { description: string; sku: string; qty: number; unit: string; unitCostCents: number };
export type ReadInvoice = { supplier: string; invoiceNo: string; date: string; totalCents: number; lines: ReadLine[] };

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
      total: { type: "number", description: "Invoice grand total in dollars" },
      lines: {
        type: "array",
        description: "Every product line. Skip freight, tax, deposit and subtotal lines.",
        items: {
          type: "object",
          properties: {
            description: { type: "string", description: "Product name as printed" },
            sku: { type: "string", description: "Item / product code as printed, or empty" },
            qty: { type: "number", description: "Quantity ordered or shipped" },
            unit: { type: "string", description: "Unit such as box, bag, pallet, sq ft, piece" },
            unit_price: { type: "number", description: "Price per unit in dollars, before tax" },
          },
          required: ["description", "qty", "unit_price"],
        },
      },
    },
    required: ["supplier", "lines"],
  },
};

/** Reads a supplier invoice (PDF or photo) with Claude and returns its lines. */
export async function readInvoice(base64: string, mime: string): Promise<ReadInvoice> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new UserError("Reading invoices is not set up yet: add ANTHROPIC_API_KEY to the server settings.");
  if (!TYPES.includes(mime)) throw new UserError("Upload a PDF or a photo (PNG or JPG).");
  const source = { type: "base64", media_type: mime, data: base64 };
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: 8000,
      tools: [TOOL],
      tool_choice: { type: "tool", name: TOOL.name },
      messages: [{
        role: "user",
        content: [
          { type: mime === "application/pdf" ? "document" : "image", source },
          { type: "text", text: "This is an invoice from a supplier to a tile store. Record the supplier, invoice number, date, total and every product line with its quantity and unit price." },
        ],
      }],
    }),
  }).catch(() => null);
  if (!res?.ok) {
    console.error("invoice reader", res?.status, await res?.text().catch(() => ""));
    throw new UserError("The invoice could not be read. Try again, or a clearer photo.");
  }
  const body = (await res.json()) as { content?: { type: string; input?: Record<string, unknown> }[] };
  const out = body.content?.find((c) => c.type === "tool_use")?.input as
    | { supplier?: string; invoice_no?: string; date?: string; total?: number; lines?: { description?: string; sku?: string; qty?: number; unit?: string; unit_price?: number }[] }
    | undefined;
  if (!out) throw new UserError("No invoice lines were found in that file.");
  const cents = (n: unknown) => Math.max(0, Math.round((Number(n) || 0) * 100));
  return {
    supplier: String(out.supplier ?? "").slice(0, 120),
    invoiceNo: String(out.invoice_no ?? "").slice(0, 60),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(out.date)) ? String(out.date) : "",
    totalCents: cents(out.total),
    lines: (out.lines ?? []).slice(0, 200).map((l) => ({
      description: String(l.description ?? "").slice(0, 200),
      sku: String(l.sku ?? "").slice(0, 40),
      qty: Math.max(1, Math.round(Number(l.qty) || 1)),
      unit: String(l.unit ?? "").slice(0, 30),
      unitCostCents: cents(l.unit_price),
    })),
  };
}
