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
};

export type SaleItem = {
  productId: number;
  qty: number;
  unitPriceCents: number;
  unitCostCents: number;
};

export type Sale = {
  id: number;
  invoiceNo: string;
  createdAt: string; // ISO
  customer: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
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
  customer: string;
  paymentRef: string;
  lines: { productId: number; qty: number }[];
};

export type ExpenseInput = Omit<Expense, "id">;

export const TAX_RATE = 0.08;
