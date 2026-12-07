export type Tax = { name: string; pct: number };
export type TaxLine = Tax & { cents: number };

const gst = (...more: Tax[]): Tax[] => [{ name: "GST", pct: 5 }, ...more];
const hst = (pct: number): Tax[] => [{ name: "HST", pct }];

/** Standard rates (2026) and main time zone of each province. Rates can be overridden in Settings. */
export const PROVINCES: Record<string, { name: string; timezone: string; taxes: Tax[] }> = {
  AB: { name: "Alberta", timezone: "America/Edmonton", taxes: gst() },
  BC: { name: "British Columbia", timezone: "America/Vancouver", taxes: gst({ name: "PST", pct: 7 }) },
  MB: { name: "Manitoba", timezone: "America/Winnipeg", taxes: gst({ name: "RST", pct: 7 }) },
  NB: { name: "New Brunswick", timezone: "America/Moncton", taxes: hst(15) },
  NL: { name: "Newfoundland and Labrador", timezone: "America/St_Johns", taxes: hst(15) },
  NS: { name: "Nova Scotia", timezone: "America/Halifax", taxes: hst(14) },
  NT: { name: "Northwest Territories", timezone: "America/Yellowknife", taxes: gst() },
  NU: { name: "Nunavut", timezone: "America/Iqaluit", taxes: gst() },
  ON: { name: "Ontario", timezone: "America/Toronto", taxes: hst(13) },
  PE: { name: "Prince Edward Island", timezone: "America/Halifax", taxes: hst(15) },
  QC: { name: "Quebec", timezone: "America/Toronto", taxes: gst({ name: "QST", pct: 9.975 }) },
  SK: { name: "Saskatchewan", timezone: "America/Regina", taxes: gst({ name: "PST", pct: 6 }) },
  YT: { name: "Yukon", timezone: "America/Whitehorse", taxes: gst() },
};

export const TIMEZONES: [string, string][] = [
  ["America/St_Johns", "Newfoundland (St. John's)"], ["America/Halifax", "Atlantic (Halifax)"], ["America/Moncton", "Atlantic (Moncton)"],
  ["America/Toronto", "Eastern (Toronto, Montreal)"], ["America/Iqaluit", "Eastern (Iqaluit)"], ["America/Winnipeg", "Central (Winnipeg)"],
  ["America/Regina", "Saskatchewan (Regina)"], ["America/Edmonton", "Mountain (Edmonton, Calgary)"], ["America/Yellowknife", "Mountain (Yellowknife)"],
  ["America/Whitehorse", "Yukon (Whitehorse)"], ["America/Vancouver", "Pacific (Vancouver)"],
];

/** Each tax is worked out on the subtotal and rounded on its own. */
export const taxLines = (subtotalCents: number, taxes: Tax[]): TaxLine[] =>
  taxes.map((t) => ({ ...t, cents: Math.round((subtotalCents * t.pct) / 100) }));
