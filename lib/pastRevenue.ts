import "server-only";
import { getStore } from "./store";

/**
 * Monthly revenue totals typed in by hand for months before the store used this app
 * (e.g. from the old accounting system). Year -> 12 values in cents, null where nothing was entered.
 * Only the year-over-year revenue chart uses them: they carry no cost, product or customer detail.
 */
export type PastRevenue = Record<string, (number | null)[]>;

const KEY = "pastRevenue";
export const FIRST_YEAR = 2000;
const MAX_CENTS = 100_000_000_00; // $100M a month is plenty

/** Keeps only valid years (FIRST_YEAR..this year), whole-cent amounts and months that have started; drops empty years. */
export function cleanPastRevenue(input: unknown, now = new Date()): PastRevenue {
  const out: PastRevenue = {};
  if (!input || typeof input !== "object") return out;
  for (const [y, row] of Object.entries(input as Record<string, unknown>)) {
    const year = Number(y);
    if (!Number.isInteger(year) || year < FIRST_YEAR || year > now.getFullYear() || !Array.isArray(row)) continue;
    const months = Array.from({ length: 12 }, (_, m) => {
      const v = row[m];
      if (year === now.getFullYear() && m > now.getMonth()) return null;
      return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_CENTS ? Math.round(v) : null;
    });
    if (months.some((v) => v !== null)) out[year] = months;
  }
  return out;
}

export async function getPastRevenue(): Promise<PastRevenue> {
  const raw = await getStore().kvGet(KEY);
  if (!raw) return {};
  try { return cleanPastRevenue(JSON.parse(raw)); } catch { return {}; }
}

export async function setPastRevenue(data: PastRevenue) {
  await getStore().kvSet(KEY, Object.keys(data).length ? JSON.stringify(data) : null);
}
