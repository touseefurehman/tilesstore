import type { TaxLine } from "./tax";
import type { Discount } from "./discount";

export type Product = {
  id: number;
  sku: string;
  name: string;
  category: string; // e.g. Tile, Setting materials
  subcategory: string; // e.g. Porcelain, Grout ("" = none)
  supplier: string;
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
/** Units given away: charged nothing, but they had a price. */
export const isFree = (i: SaleItem) => i.unitPriceCents === 0 && i.listPriceCents > 0;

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
  accountId: number | null; // open-account invoice this sale was charged to
  discountBy: string; // who signed off a price change ("" = none)
  cashier: string; // username of who rang it up ("" = before staff accounts existed)
};

/** A cashier account. The admin account comes from the server settings, not from here. */
/** A sign-in account kept in the database: an admin (sees everything) or a cashier (sales only). The owner account lives in the server settings instead. */
export type StaffRole = "admin" | "cashier";
export type Staff = { id: number; username: string; name: string; role: StaffRole; active: boolean; version: number; createdAt: string; lastLoginAt: string | null };
export type StaffLogin = Staff & { passwordHash: string };

/** One line of the activity log: who did what, and when. */
export type ActivityKind = "sale" | "product" | "stock" | "purchase" | "expense" | "customer" | "account" | "document" | "staff" | "settings" | "security" | "data";
export type Activity = { id: number; at: string; actor: string; role: string; kind: ActivityKind; action: string; detail: string; link: string; ip: string };
export type ActivityInput = Omit<Activity, "id" | "at">;

/** An open-account invoice: sales on account compile here until the customer pays. */
export type Account = {
  id: number;
  customerId: number;
  customer: string;
  openedAt: string; // ISO
  closedAt: string | null; // ISO, set when paid
  paidMethod: string;
  paidRef: string;
};
export const ACCOUNT_DUE_DAYS = 30;
export const accountNo = (id: number) => `ACC-${String(id).padStart(5, "0")}`;
export const isPastDue = (a: Account, now = Date.now()) => !a.closedAt && now - +new Date(a.openedAt) > ACCOUNT_DUE_DAYS * 86400000;

export type DocFolder = { id: number; name: string; parentId: number | null; createdAt: string };
export type DocFile = { id: number; folderId: number | null; name: string; mime: string; size: number; note: string; createdAt: string };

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
  discountBy?: string;
  /** Set on the server from the signed-in user, never taken from the browser. */
  cashier?: string;
  /** `free`: how many of `qty` are given away (still taken out of stock, charged $0). */
  lines: { productId: number; qty: number; discount?: Discount; free?: number }[];
};

export type ExpenseInput = Omit<Expense, "id">;

export const PAYMENT_METHODS = { cash: "Cash", card: "Card", check: "Cheque", account: "Open account", other: "Other" } as const;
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

export const EXPENSE_CATEGORIES = ["Rent", "Utilities", "Payroll", "Insurance", "Processing fees", "Marketing", "Supplies", "Other"];
