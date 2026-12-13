import { PROVINCES, type Tax } from "./tax";
import { DEFAULT_INVOICE_THEME, type InvoiceTheme } from "./invoiceTheme";

export type Settings = {
  businessName: string;
  address: string;
  phone: string;
  email: string;
  province: string;
  taxes: Tax[];
  taxNumber: string; // GST/HST registration number(s), printed on invoices
  invoiceNote: string;
  returnPolicy: string; // printed beside the totals; **text** prints bold
  invoiceTheme: InvoiceTheme; // colours and font of the customer invoice
  timezone: string; // IANA name; decides which day a sale belongs to
  cloverDevice: string; // card machine serial number
  live: boolean; // true once sample data is gone (or was never there); locks the "start fresh" tool
  // business profile
  legalName: string; // registered name, printed small under the business name when different
  website: string;
  // invoices
  invoiceShowSku: boolean;
  invoiceShowServedBy: boolean;
  // checkout
  cashRounding: boolean; // cash totals rounded to the nearest 5 cents (Canada has no pennies)
  cashierMaxDiscount: number; // biggest % off a cashier may give on a line (100 = no limit)
  cashierCanGiveFree: boolean;
  // inventory and supplier invoices
  defaultMinStock: number; // low-stock alert filled in for new products
  supplierCurrency: string; // currency picked first when entering a supplier invoice
  supplierRate: string; // CAD for one unit of that currency, e.g. "1.38"; "" = type it each time
  // security
  sessionHours: number; // signed out automatically after this many hours
};

export const DEFAULT_SETTINGS: Settings = {
  businessName: "Emir Tiles", address: "", phone: "", email: "", province: "AB", taxes: PROVINCES.AB.taxes, taxNumber: "",
  invoiceNote: "Thank you for your business!",
  returnPolicy: "**Return Policy:** You have **30 days** from the date of purchase to return your items.\nReturns after 30 days are subject to a **20%** stocking fee.\nReturned items must be unused, undamaged, and in their original packaging.\nTiles bought in pallets are sold as is, no returns.",
  invoiceTheme: DEFAULT_INVOICE_THEME,
  timezone: PROVINCES.AB.timezone, cloverDevice: "", live: false,
  legalName: "", website: "", invoiceShowSku: true, invoiceShowServedBy: true,
  cashRounding: true, cashierMaxDiscount: 100, cashierCanGiveFree: true,
  defaultMinStock: 0, supplierCurrency: "CAD", supplierRate: "", sessionHours: 12,
};

export const SUPPLIER_CURRENCIES = ["CAD", "USD", "EUR", "CNY", "TRY", "GBP"];

/** Canada dropped the penny: cash totals are rounded to the nearest 5 cents (1–2¢ down, 3–4¢ up, and so on). */
export const roundCash = (cents: number) => Math.round(cents / 5) * 5;

export const validTimezone = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
