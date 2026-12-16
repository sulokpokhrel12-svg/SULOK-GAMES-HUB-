import { useState } from 'react';
import { formatNpr } from '../../lib/api.ts';

interface SeriesPoint {
  date: string;
  revenue: number;
  orders: number;
}

interface GameSharePoint {
  gameName: string;
  revenue: number;
  orders: number;
}

export function RevenueGrowthChart({ data }: { data: SeriesPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center rounded-xl border border-amber-500/15 bg-[#07090f] text-xs text-slate-400">
        No order activity recorded in the selected date window yet.
      </div>
    );
  }

  const maxRev = Math.max(100, ...data.map((d) => d.revenue));
  const width = 680;
  const height = 220;
  const padX = 44;
  const padY = 24;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const barWidth = Math.max(12, Math.min(38, Math.floor(innerW / Math.max(data.length, 1)) - 8));

  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-400">
          Selected Date:{' '}
          <span className="font-mono-tabular font-semibold text-amber-300">
            {activePoint?.date}
          </span>
        </span>
        <div className="flex items-center gap-4 font-mono-tabular">
          <span className="text-slate-300">
            Completed Revenue:{' '}
            <strong className="text-amber-300">{formatNpr(activePoint?.revenue || 0)}</strong>
          </span>
          <span className="text-slate-400">
            Orders: <strong className="text-white">{activePoint?.orders || 0}</strong>
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto rounded-xl border border-amber-500/15 bg-[#07090f] p-3">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[480px] h-52">
          <defs>
            <linearGradient id="goldBarGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padY + innerH - ratio * innerH;
            return (
              <g key={ratio}>
                <line
                  x1={padX}
                  y1={y}
                  x2={width - padX}
                  y2={y}
                  stroke="rgba(245, 158, 11, 0.12)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padX - 6}
                  y={y + 4}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {Math.round(maxRev * ratio)}
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const step = innerW / Math.max(data.length, 1);
            const x = padX + idx * step + (step - barWidth) / 2;
            const barH = Math.max(d.revenue > 0 ? 6 : 2, (d.revenue / maxRev) * innerH);
            const y = padY + innerH - barH;
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={d.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barH}
                  rx={4}
                  fill={isHovered ? '#FEF08A' : 'url(#goldBarGrad)'}
                  opacity={d.revenue > 0 ? 0.95 : 0.3}
                />
                <text
                  x={x + barWidth / 2}
                  y={height - 6}
                  textAnchor="middle"
                  fill={isHovered ? '#FDE047' : '#64748b'}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {d.date.slice(5)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function GameBreakdownChart({ data }: { data: GameSharePoint[] }) {
  if (data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center rounded-xl border border-amber-500/15 bg-[#07090f] text-xs text-slate-400">
        No game breakdown data available yet.
      </div>
    );
  }

  const maxRev = Math.max(100, ...data.map((g) => g.revenue));

  return (
    <div className="space-y-3 rounded-xl border border-amber-500/15 bg-[#07090f] p-4">
      {data.map((item) => {
        const pct = Math.max(4, Math.round((item.revenue / maxRev) * 100));
        return (
          <div key={item.gameName} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">{item.gameName}</span>
              <span className="font-mono-tabular text-amber-300">
                {formatNpr(item.revenue)} · <span className="text-slate-400">{item.orders} orders</span>
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
