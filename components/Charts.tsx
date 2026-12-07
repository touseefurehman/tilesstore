"use client";
import { useState } from "react";
import { money0 } from "@/lib/format";

export type Series = { name: string; color: string; values: number[] };
type Props = {
  labels: string[];
  bars?: Series[];
  lines?: Series[];
  /** What the Bars-only and Lines-only views show. Defaults to every bar and line series. */
  series?: Series[];
  height?: number;
};

const VIEWS = [["both", "Both"], ["bars", "Bars"], ["lines", "Lines"]] as const;
const fmt = money0;

/** Combo chart: grouped bars and/or lines on one shared scale, with buttons to see them separately (pure SVG, no dependencies). */
export function ComboChart({ labels, bars: comboBars = [], lines: comboLines = [], series = [...comboBars, ...comboLines], height = 240 }: Props) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("both");
  const bars = view === "both" ? comboBars : view === "bars" ? series : [];
  const lines = view === "both" ? comboLines : view === "lines" ? series : [];
  const W = 760, H = height, pad = { l: 56, r: 12, t: 10, b: 28 };
  const max = niceMax(Math.max(1, ...[...bars, ...lines].flatMap((s) => s.values)));
  const gw = (W - pad.l - pad.r) / labels.length;
  const bw = Math.min(26, (gw * 0.76) / Math.max(1, bars.length));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const cx = (i: number) => pad.l + gw * i + gw / 2;
  return (
    <div>
      <div className="tabs noprint" role="group" aria-label="Chart view" style={{ marginBottom: 10 }}>
        {VIEWS.map(([v, label]) => <button key={v} type="button" aria-pressed={v === view} className={v === view ? "on" : ""} onClick={() => setView(v)}>{label}</button>)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="chart">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(max * t)} y2={y(max * t)} stroke="#ece9e2" />
            <text x={pad.l - 6} y={y(max * t) + 4} textAnchor="end" fontSize="10" fill="#8a867d">{fmt(max * t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (
          <g key={l}>
            {bars.map((s, k) => {
              const v = s.values[i] ?? 0;
              return (
                <rect key={s.name} x={cx(i) - (bw * bars.length) / 2 + bw * k} y={y(v)} width={bw - 2} height={Math.max(0, y(0) - y(v))} rx="3" fill={s.color} opacity={lines.length ? 0.55 : 1}>
                  <title>{`${l} · ${s.name}: ${fmt(v)}`}</title>
                </rect>
              );
            })}
            <text x={cx(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#6b6962">{l}</text>
          </g>
        ))}
        {lines.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={s.values.map((v, i) => `${cx(i)},${y(v)}`).join(" ")} />
            {s.values.map((v, i) => <circle key={i} cx={cx(i)} cy={y(v)} r="3.2" fill="#fff" stroke={s.color} strokeWidth="2"><title>{`${labels[i]} · ${s.name}: ${fmt(v)}`}</title></circle>)}
          </g>
        ))}
      </svg>
      <div className="legend">
        {bars.map((s) => <span key={s.name}><i style={{ background: s.color, opacity: lines.length ? 0.55 : 1 }} />{s.name}</span>)}
        {lines.map((s) => <span key={s.name}><i style={{ background: s.color, height: 3, borderRadius: 2, width: 14, verticalAlign: "middle" }} />{s.name}</span>)}
      </div>
    </div>
  );
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
