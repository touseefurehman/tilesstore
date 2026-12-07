"use client";
import { useState } from "react";

export type RunOutItem = { id: number; name: string; daysLeft: number };

const RANGES = [
  { days: 7, tab: "Week", label: "a week" },
  { days: 14, tab: "2 weeks", label: "2 weeks" },
  { days: 30, tab: "Month", label: "a month" },
  { days: 90, tab: "3 months", label: "3 months" },
  { days: 180, tab: "6 months", label: "6 months" },
];

const badge = (d: number) => (d <= 7 ? "b-bad" : d <= 30 ? "b-warn" : "b-blue");
const left = (d: number) => {
  const n = Math.round(d);
  return d <= 0 ? "Out of stock" : n < 1 ? "< 1 day left" : `~${n} day${n === 1 ? "" : "s"} left`;
};

/** `items` must be sorted by daysLeft, soonest first; 0 means already out of stock. */
export default function RunOutCard({ items }: { items: RunOutItem[] }) {
  const [days, setDays] = useState(30);
  const range = RANGES.find((r) => r.days === days)!;
  const shown = items.filter((i) => i.daysLeft <= days);

  return (
    <div className="card">
      <h2>Will run out within {range.label} <span className="badge b-warn">{shown.length}</span></h2>
      <div className="tabs wrap" role="group" aria-label="Run-out period">
        {RANGES.map((r) => (
          <button key={r.days} type="button" aria-pressed={r.days === days} className={r.days === days ? "on" : ""} onClick={() => setDays(r.days)}>{r.tab}</button>
        ))}
      </div>
      <ul className="list" style={{ maxHeight: 260, overflowY: "auto" }}>
        {shown.map((i) => (
          <li key={i.id}><span>{i.name}</span><span className={`badge ${badge(i.daysLeft)}`} style={{ whiteSpace: "nowrap" }}>{left(i.daysLeft)}</span></li>
        ))}
        {!shown.length && <li>Nothing expected to run out within {range.label}.</li>}
      </ul>
    </div>
  );
}
