import type { TaxLine } from "./tax";
import type { Discount } from "./discount";

export type Product = {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string; // box, bag, pack
  costCents: number;
  priceCents: number;
  stock: number;
  minStock: number;
  active: boolean; // archived products are hidden from POS / ordering but kept for history
};

export type ProductInput = Omit<Product, "id" | "stock" | "active"> & { stock?: number };

export type StockAdjustment = {
  id: number;
  productId: number;
  delta: number;
  reason: string;
  createdAt: string; // ISO
};

export type ExpenseUpdate = Pick<Expense, "date" | "vendor" | "category" | "description" | "amountCents">;

export type SaleItem = {
  productId: number;
  qty: number;
  listPriceCents: number; // before any discount
  unitPriceCents: number; // actually charged, after discount
  unitCostCents: number;
};

export type Customer = {
  id: number;
  name: string; // unique, ignoring case
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: string; // ISO
};

export type CustomerInput = Omit<Customer, "id" | "createdAt">;

/** Name used on sales that aren't linked to a customer record. */
export const WALK_IN = "Walk-in";

export type Sale = {
  id: number;
  invoiceNo: string;
  createdAt: string; // ISO
  customerId: number | null; // null = walk-in
  customer: string; // name as printed on the invoice
  subtotalCents: number;
  taxCents: number; // all taxes together
  taxes: TaxLine[];
  totalCents: number;
  paymentMethod: PaymentMethod;
  paymentRef: string;
  items: SaleItem[];
};

export type Expense = {
  id: number;
  date: string; // ISO date
  vendor: string;
  kind: "inventory" | "operating";
  category: string;
  description: string;
  amountCents: number;
  productId: number | null;
  qty: number | null;
};

export type CheckoutInput = {
  customerId: number | null; // an existing customer, or…
  customer: string; // …a name: matched to an existing customer or saved as a new one. Empty = walk-in
  customerPhone: string;
  paymentMethod: PaymentMethod;
  paymentRef: string;
  lines: { productId: number; qty: number; discount?: Discount }[];
};

export type ExpenseInput = Omit<Expense, "id">;

export const PAYMENT_METHODS = { cash: "Cash", card: "Card", check: "Cheque", other: "Other" } as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;
export const isPaymentMethod = (v: unknown): v is PaymentMethod => typeof v === "string" && Object.hasOwn(PAYMENT_METHODS, v);

/** What a cart costs, worked out on the server. */
export type Priced = Pick<Sale, "items" | "subtotalCents" | "taxes" | "taxCents" | "totalCents">;

/**
 * A payment on the card machine. new: saved, machine not asked yet. pending: machine asked. unknown: no clear answer.
 * approved: charged, sale not saved yet. done: charged and sale saved. failed: not charged.
 */
export type CardStatus = "new" | "pending" | "unknown" | "approved" | "done" | "failed";
export type CardPayment = { id: string; status: CardStatus; amountCents: number; createdAt: string; input: CheckoutInput; priced: Priced; note?: string; cloverId?: string; saleId?: number };
