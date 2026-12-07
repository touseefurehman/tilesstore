import { PROVINCES, type Tax } from "./tax";

export type Settings = {
  businessName: string;
  address: string;
  phone: string;
  email: string;
  province: string;
  taxes: Tax[];
  taxNumber: string; // GST/HST registration number(s), printed on invoices
  invoiceNote: string;
  timezone: string; // IANA name; decides which day a sale belongs to
  cloverDevice: string; // card machine serial number
  live: boolean; // true once sample data is gone (or was never there); locks the "start fresh" tool
};

export const DEFAULT_SETTINGS: Settings = {
  businessName: "Your store name", address: "", phone: "", email: "", province: "ON", taxes: PROVINCES.ON.taxes, taxNumber: "",
  invoiceNote: "Thank you for your business!", timezone: PROVINCES.ON.timezone, cloverDevice: "", live: false,
};

export const validTimezone = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
