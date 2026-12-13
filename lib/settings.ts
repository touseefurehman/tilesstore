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
};

export const DEFAULT_SETTINGS: Settings = {
  businessName: "Emir Tiles", address: "", phone: "", email: "", province: "AB", taxes: PROVINCES.AB.taxes, taxNumber: "",
  invoiceNote: "Thank you for your business!",
  returnPolicy: "**Return Policy:** You have **30 days** from the date of purchase to return your items.\nReturns after 30 days are subject to a **20%** stocking fee.\nReturned items must be unused, undamaged, and in their original packaging.\nTiles bought in pallets are sold as is, no returns.",
  invoiceTheme: DEFAULT_INVOICE_THEME,
  timezone: PROVINCES.AB.timezone, cloverDevice: "", live: false,
};

export const validTimezone = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
