"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { savePastRevenue } from "@/app/actions";
import { MONTHS, money } from "@/lib/format";
import type { PastRevenue } from "@/lib/pastRevenue";

type Grid = Record<number, string[]>;

const toText = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(/\.00$/, ""));
/** Dollars as typed ("$12,345.60", "12345.6") to cents; null when empty; NaN when not a number. */
const toCents = (t: string) => {
  const v = t.replace(/[$,\s]/g, "");
  if (!v) return null;
  return /^\d{1,9}(\.\d{1,2})?$/.test(v) ? Math.round(parseFloat(v) * 100) : NaN;
};

export function PastRevenueEditor({ initial, year, month }: { initial: PastRevenue; year: number; month: number }) {
  const [grid, setGrid] = useState<Grid>(() => {
    const g: Grid = {};
    for (const y of new Set([...Object.keys(initial).map(Number), year - 3, year - 2, year - 1, year])) g[y] = Array.from({ length: 12 }, (_, m) => toText(initial[y]?.[m]));
    return g;
  });
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const years = Object.keys(grid).map(Number).sort((a, b) => a - b);
  const future = (y: number, m: number) => y === year && m > month;

  const set = (y: number, m: number, v: string) => { setMsg({}); setGrid((g) => ({ ...g, [y]: g[y].map((x, i) => (i === m ? v : x)) })); };

  /** Pasting from a spreadsheet: a row (or a column of up to 12 months) fills across from this cell; several rows fill the years below too. */
  const paste = (y: number, m: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text").replace(/\r/g, "").replace(/\n+$/, "");
    if (!/[\t\n]/.test(text)) return;
    e.preventDefault();
    let rows = text.split("\n").map((r) => r.split("\t"));
    if (rows.every((r) => r.length === 1)) rows = [rows.map((r) => r[0])];
    setMsg({});
    setGrid((g) => {
      const next = { ...g };
      rows.forEach((cells, r) => {
        const yr = years[years.indexOf(y) + r];
        if (yr === undefined) return;
        const row = [...next[yr]];
        cells.forEach((c, k) => { if (m + k < 12 && !future(yr, m + k)) row[m + k] = c.trim(); });
        next[yr] = row;
      });
      return next;
    });
  };

  const addYear = () => { const y = years[0] - 1; if (y >= 2000) setGrid((g) => ({ ...g, [y]: Array(12).fill("") })); };

  const save = () => {
    const out: Record<number, (number | null)[]> = {};
    for (const y of years) {
      const row = grid[y].map((t, m) => (future(y, m) ? null : toCents(t)));
      const bad = row.findIndex((v) => Number.isNaN(v));
      if (bad >= 0) return setMsg({ error: `${MONTHS[bad]} ${y}: “${grid[y][bad]}” isn’t an amount. Use numbers like 12500 or 12,500.50.` });
      out[y] = row;
    }
    start(async () => setMsg(await savePastRevenue(out)));
  };

  return (
    <div className="card">
      <p className="hint" style={{ marginTop: 0 }}>
        Type the <b>total revenue before tax</b> for each month, in dollars. Leave a month empty to use the sales recorded in the app instead.
        A month you fill in <b>replaces</b> the app’s sales for that month, so don’t fill in months you sold through the app.
        Tip: copy a row of 12 months from Excel or Google Sheets and paste it into January.
      </p>
      <div className="past-rev-wrap">
        <table className="past-rev">
          <thead><tr><th>Year</th>{MONTHS.map((m) => <th key={m} className="r">{m}</th>)}<th className="r">Total</th></tr></thead>
          <tbody>
            {years.map((y) => {
              const total = grid[y].reduce((a, t, m) => { const c = future(y, m) ? null : toCents(t); return a + (c && !Number.isNaN(c) ? c : 0); }, 0);
              return (
                <tr key={y}>
                  <th scope="row">{y}</th>
                  {grid[y].map((v, m) => (
                    <td key={m}>
                      <input value={v} inputMode="decimal" maxLength={16} disabled={future(y, m)} placeholder={future(y, m) ? "" : "—"}
                        aria-label={`${MONTHS[m]} ${y} revenue in dollars`} onChange={(e) => set(y, m, e.target.value)} onPaste={(e) => paste(y, m, e)} />
                    </td>
                  ))}
                  <td className="r"><b>{total ? money(total) : "—"}</b></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {years[0] > 2000 && <button type="button" className="btn ghost sm" style={{ marginTop: 10 }} onClick={addYear}>+ Add {years[0] - 1}</button>}
      {msg.error && <div className="msg err" role="alert">{msg.error}</div>}
      {msg.ok && <div className="msg ok" role="status" style={{ margin: "12px 0 0" }}>{msg.ok} <Link href="/reports" style={{ color: "inherit", textDecoration: "underline" }}>See Reports</Link></div>}
      <div><button type="button" className="btn" disabled={pending} style={{ marginTop: 12 }} onClick={save}>{pending ? "Saving…" : "Save past revenue"}</button></div>
      <p className="hint" style={{ margin: "10px 0 0" }}>These totals only feed the month-by-month comparison chart on Reports. Profit, best sellers and stock still come from real sales only. The chart shows up to the 6 most recent years.</p>
    </div>
  );
}
