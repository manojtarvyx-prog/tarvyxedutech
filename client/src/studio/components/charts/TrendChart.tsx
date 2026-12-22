import { useState } from "react";

/**
 * Lightweight SVG line chart (no chart library needed).
 * series: [{ key, label, color }]; data: [{ week, [key]: number }]
 */
export default function TrendChart({ data, series, xKey = "week", height = 220, min = 0, max = 100 }) {
  const [hover, setHover] = useState(null);
  if (!data?.length) return null;
  const hasAny = data.some((d) => series.some((s) => d[s.key] != null));
  if (!hasAny) return <p className="muted chart-empty">No attendance or homework recorded in the last 8 weeks yet.</p>;

  const W = 640;
  const H = height;
  const pad = { t: 16, r: 16, b: 28, l: 36 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i) => pad.l + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v) => pad.t + ih - ((v - min) / (max - min)) * ih;
  const ticks = [min, min + (max - min) / 2, max];

  return (
    <div className="chart">
      <div className="chart-legend">
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weekly class trends" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="chart-axis">{t}</text>
          </g>
        ))}
        {data.map((d, i) => (
          <text key={d[xKey]} x={x(i)} y={H - 8} textAnchor="middle" className="chart-axis">{d[xKey]}</text>
        ))}
        {series.map((s) => {
          // Weeks with no data leave a gap instead of dropping to zero.
          const runs = [];
          let cur = [];
          data.forEach((d, i) => {
            if (d[s.key] == null) {
              if (cur.length) runs.push(cur);
              cur = [];
            } else cur.push(`${x(i)},${y(d[s.key])}`);
          });
          if (cur.length) runs.push(cur);
          return (
            <g key={s.key}>
              {runs.map((pts, j) => (
                <polyline key={j} points={pts.join(" ")} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {data.map((d, i) =>
                d[s.key] == null ? null : <circle key={i} cx={x(i)} cy={y(d[s.key])} r={hover === i ? 5 : 3} fill={s.color} />
              )}
            </g>
          );
        })}
        {data.map((_, i) => (
          <rect key={i} x={x(i) - iw / data.length / 2} y={pad.t} width={iw / data.length} height={ih} fill="transparent"
            onMouseEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />
        ))}
        {hover != null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} className="chart-cursor" />
            <foreignObject x={Math.min(x(hover) + 8, W - 170)} y={pad.t} width="160" height={22 + series.length * 18}>
              <div className="chart-tip">
                <strong>{data[hover][xKey]}</strong>
                {series.map((s) => (
                  <div key={s.key}>
                    <i style={{ background: s.color }} /> {s.label}: {data[hover][s.key] == null ? "—" : `${data[hover][s.key]}%`}
                  </div>
                ))}
              </div>
            </foreignObject>
          </g>
        )}
      </svg>
    </div>
  );
}
