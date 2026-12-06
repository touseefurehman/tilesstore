import { money0 } from "@/lib/format";

export type Series = { name: string; color: string; values: number[] };

/** Grouped bar chart (pure SVG, no dependencies). */
export function BarChart({ labels, series, height = 220, fmt = money0 }: { labels: string[]; series: Series[]; height?: number; fmt?: (n: number) => string }) {
  const W = 760, H = height, pad = { l: 56, r: 8, t: 10, b: 28 };
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const nice = niceMax(max);
  const gw = (W - pad.l - pad.r) / labels.length;
  const bw = Math.min(26, (gw * 0.76) / series.length);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="chart">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(nice * t)} y2={y(nice * t)} stroke="#ece9e2" />
            <text x={pad.l - 6} y={y(nice * t) + 4} textAnchor="end" fontSize="10" fill="#8a867d">{fmt(nice * t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (
          <g key={l}>
            {series.map((s, k) => {
              const x = pad.l + gw * i + (gw - bw * series.length) / 2 + bw * k;
              const v = s.values[i] ?? 0;
              return (
                <rect key={s.name} x={x} y={y(v)} width={bw - 2} height={Math.max(0, y(0) - y(v))} rx="3" fill={s.color}>
                  <title>{`${l} · ${s.name}: ${fmt(v)}`}</title>
                </rect>
              );
            })}
            <text x={pad.l + gw * i + gw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#6b6962">{l}</text>
          </g>
        ))}
      </svg>
      <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
    </div>
  );
}

/** Multi-line chart for year-over-year comparison. */
export function LineChart({ labels, series, height = 240, fmt = money0 }: { labels: string[]; series: Series[]; height?: number; fmt?: (n: number) => string }) {
  const W = 760, H = height, pad = { l: 56, r: 12, t: 10, b: 28 };
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / (labels.length - 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="line chart">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(max * t)} y2={y(max * t)} stroke="#ece9e2" />
            <text x={pad.l - 6} y={y(max * t) + 4} textAnchor="end" fontSize="10" fill="#8a867d">{fmt(max * t)}</text>
          </g>
        ))}
        {labels.map((l, i) => <text key={l} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#6b6962">{l}</text>)}
        {series.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
            {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3" fill={s.color}><title>{`${labels[i]} · ${s.name}: ${fmt(v)}`}</title></circle>)}
          </g>
        ))}
      </svg>
      <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
    </div>
  );
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
