import { useState } from 'react';
import type { RevenuePoint } from '../types';

interface RevenueChartProps {
  title: string;
  subtitle: string;
  data: RevenuePoint[];
  accentColor?: string;
}

export function RevenueChart({ title, subtitle, data, accentColor = '#2563EB' }: RevenueChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxValue = Math.max(...data.map((d) => d.amount), 10);
  const totalSum = data.reduce((sum, d) => sum + d.amount, 0);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <div className="text-right">
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            ₹{totalSum.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500">7-day settled volume</div>
        </div>
      </div>

      <div className="relative h-44 flex items-end gap-2 pt-6 pb-1 border-b border-slate-200">
        {data.map((point, idx) => {
          const pct = Math.max((point.amount / maxValue) * 100, point.amount > 0 ? 6 : 2);
          const isHovered = hoveredIdx === idx;
          const shortDate = point.date.slice(5);

          return (
            <div
              key={point.date}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer relative"
            >
              {isHovered && (
                <div className="absolute -top-1 bg-slate-900 text-white text-[11px] font-mono tabular-nums px-2 py-0.5 rounded whitespace-nowrap z-10">
                  ₹{point.amount.toFixed(2)}
                </div>
              )}
              <div className="w-full max-w-[40px] flex-1 flex items-end">
                <div
                  style={{
                    height: `${pct}%`,
                    backgroundColor: point.amount > 0 ? accentColor : '#E2E8F0',
                    opacity: isHovered ? 1 : point.amount > 0 ? 0.88 : 0.7,
                  }}
                  className="w-full rounded-t transition-all duration-150"
                />
              </div>
              <span className="mt-2 text-[11px] font-mono tabular-nums text-slate-500">{shortDate}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
