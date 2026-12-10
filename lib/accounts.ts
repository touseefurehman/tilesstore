import type { Account, Sale } from "./types";
import { ACCOUNT_DUE_DAYS, isPastDue } from "./types";

export type AccountSummary = Account & { sales: Sale[]; totalCents: number; dueAt: string; pastDue: boolean; daysOpen: number };

/** Each open-account invoice with the sales charged to it, newest first. */
export function summarizeAccounts(accounts: Account[], sales: Sale[], now = Date.now()): AccountSummary[] {
  return accounts
    .map((a) => {
      const list = sales.filter((s) => s.accountId === a.id);
      return {
        ...a, sales: list, totalCents: list.reduce((t, s) => t + s.totalCents, 0),
        dueAt: new Date(+new Date(a.openedAt) + ACCOUNT_DUE_DAYS * 86400000).toISOString(),
        pastDue: isPastDue(a, now), daysOpen: Math.floor((now - +new Date(a.openedAt)) / 86400000),
      };
    })
    .sort((a, b) => b.id - a.id);
}
