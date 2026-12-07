"use client";
import { useRef, useState } from "react";
import { bestSellersBetween } from "@/app/actions";
import type { BestSeller } from "@/lib/analytics";
import { money0, num, plural } from "@/lib/format";

const TABS = [
  { key: "week", tab: "Week", label: "last 7 days" },
  { key: "month", tab: "1 month", label: "last 30 days" },
  { key: "quarter", tab: "3 months", label: "last 90 days" },
  { key: "custom", tab: "Custom", label: "custom dates" },
] as const;
type Key = (typeof TABS)[number]["key"];
type Custom = { status: "idle" | "loading" | "error" } | { status: "done"; items: BestSeller[] };

/** Midnight in the browser's own time zone, `add` days after a YYYY-MM-DD date. */
const midnight = (ymd: string, add = 0) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return +new Date(y, m - 1, d + add);
};

export default function BestSellersCard({ presets }: { presets: Record<Exclude<Key, "custom">, BestSeller[]> }) {
  const [key, setKey] = useState<Key>("quarter");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [custom, setCustom] = useState<Custom>({ status: "idle" });
  const request = useRef(0); // ignore replies for dates that have since changed

  async function load(f: string, t: string) {
    const me = ++request.current;
    setFrom(f);
    setTo(t);
    if (!f || !t || f > t) return setCustom({ status: "idle" });
    setCustom({ status: "loading" });
    let next: Custom;
    try {
      next = { status: "done", items: await bestSellersBetween(midnight(f), midnight(t, 1)) };
    } catch {
      next = { status: "error" };
    }
    if (me === request.current) setCustom(next);
  }

  const items = key !== "custom" ? presets[key] : custom.status === "done" ? custom.items : null;
  const message =
    items ? (items.length ? null : "No sales in this period.")
    : from && to && from > to ? "The start date must be on or before the end date."
    : custom.status === "loading" ? "Loading…"
    : custom.status === "error" ? "Could not load sales. Change a date to try again."
    : "Pick a start and end date.";

  return (
    <div className="card">
      <h2>Best sellers — {TABS.find((t) => t.key === key)!.label}</h2>
      <div className="tabs wrap" role="group" aria-label="Best sellers period">
        {TABS.map((t) => (
          <button key={t.key} type="button" aria-pressed={t.key === key} className={t.key === key ? "on" : ""} onClick={() => setKey(t.key)}>{t.tab}</button>
        ))}
      </div>
      {key === "custom" && (
        <div className="row" style={{ marginBottom: 12 }}>
          <div style={{ flex: 1 }}><label htmlFor="bs-from">From</label><input id="bs-from" type="date" value={from} max={to || undefined} onChange={(e) => load(e.target.value, to)} /></div>
          <div style={{ flex: 1 }}><label htmlFor="bs-to">To</label><input id="bs-to" type="date" value={to} min={from || undefined} onChange={(e) => load(from, e.target.value)} /></div>
        </div>
      )}
      <ul className="list" aria-live="polite">
        {items?.map((t) => <li key={t.id}><span>{t.name}</span><span><b>{money0(t.revenue)}</b> <small style={{ color: "var(--mute)" }}>{num(t.units)} {plural(t.unit)}</small></span></li>)}
        {message && <li>{message}</li>}
      </ul>
    </div>
  );
}
