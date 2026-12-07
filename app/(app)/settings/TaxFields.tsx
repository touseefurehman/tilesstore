"use client";
import { useState } from "react";
import { PROVINCES, TIMEZONES, type Tax } from "@/lib/tax";

/** Choosing a province fills in its taxes and time zone; they can still be changed by hand. */
export function TaxFields({ province, timezone, taxes }: { province: string; timezone: string; taxes: Tax[] }) {
  const [prov, setProv] = useState(province);
  const [tz, setTz] = useState(timezone);
  const rows = (t: Tax[]) => [0, 1].map((i) => ({ name: t[i]?.name ?? "", pct: t[i] ? String(t[i].pct) : "" }));
  const [tax, setTax] = useState(rows(taxes));
  const change = (i: number, v: Partial<(typeof tax)[number]>) => setTax(tax.map((t, k) => (k === i ? { ...t, ...v } : t)));
  return (
    <>
      <div className="grid g2">
        <div>
          <label htmlFor="s-prov">Province or territory</label>
          <select id="s-prov" name="province" value={prov} onChange={(e) => { const p = PROVINCES[e.target.value]; setProv(e.target.value); setTz(p.timezone); setTax(rows(p.taxes)); }}>
            {Object.entries(PROVINCES).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="s-tz">Time zone</label>
          <select id="s-tz" name="timezone" value={tz} onChange={(e) => setTz(e.target.value)}>{TIMEZONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </div>
      </div>
      {tax.map((t, i) => (
        <div key={i} className="grid g2" style={{ marginTop: 10 }}>
          <div><label htmlFor={`s-tn${i}`}>{i ? "Second tax (if any)" : "Tax name"}</label><input id={`s-tn${i}`} name={`taxName${i}`} maxLength={20} value={t.name} onChange={(e) => change(i, { name: e.target.value })} /></div>
          <div><label htmlFor={`s-tp${i}`}>Rate (%)</label><input id={`s-tp${i}`} name={`taxPct${i}`} type="number" min={0} max={30} step="0.001" value={t.pct} onChange={(e) => change(i, { pct: e.target.value })} /></div>
        </div>
      ))}
    </>
  );
}
