import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { RevenuePoint } from '../types';

interface RevenueChartProps {
  title: string;
  subtitle: string;
  data: RevenuePoint[];
}

export function RevenueChart({ title, subtitle, data }: RevenueChartProps) {
  const prefersReduced = useReducedMotion();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const safeData = Array.isArray(data) ? data : [];
  const maxValue = Math.max(...safeData.map((d) => d.amount), 10);
  const totalSum = safeData.reduce((sum, d) => sum + d.amount, 0);

  return (
    <div className="white-card card-hover-lift rounded-2xl p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-5">
        <div>
          <h3 className="font-display text-base font-bold text-[#093C2D]">{title}</h3>
          <p className="text-xs text-[#0F5C45]/75 mt-0.5">{subtitle}</p>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold font-mono tabular-nums text-[#093C2D]">₹{totalSum.toFixed(2)}</div>
          <div className="text-xs text-[#0F5C45]/75">7-day settled volume</div>
        </div>
      </div>

      <div className="relative h-44 flex items-end gap-2 pt-6 pb-1 border-b border-[#0F5C45]/15">
        {safeData.map((point, idx) => {
          const pct = Math.max((point.amount / maxValue) * 100, point.amount > 0 ? 10 : 4);
          const isHovered = hoveredIdx === idx;
          const shortDate = point.date.slice(5);

          return (
            <div
              key={point.date}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer relative"
            >
              <AnimatePresence>
                {isHovered && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 4, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: 2, scale: 0.95 }}
                    transition={{ duration: 0.14 }}
                    className="absolute -top-1 bg-[#093C2D] text-[#FFFFFF] border border-[#F28C28] text-[11px] font-mono tabular-nums px-2 py-0.5 rounded whitespace-nowrap z-10 shadow-md"
                  >
                    ₹{point.amount.toFixed(2)}
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="w-full max-w-[44px] flex-1 flex items-end">
                <motion.div
                  initial={prefersReduced ? false : { height: 0 }}
                  animate={{ height: `${pct}%` }}
                  transition={{ duration: 0.45, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                  style={{
                    backgroundColor:
                      point.amount > 0 ? (isHovered ? '#F28C28' : '#0F5C45') : 'rgba(15, 92, 69, 0.14)',
                    border: point.amount > 0 && isHovered ? '1px solid #093C2D' : 'none',
                  }}
                  className="w-full rounded-t-md transition-colors duration-150"
                />
              </div>
              <span className="mt-2 text-[11px] font-mono tabular-nums text-[#0F5C45]/80 transition-colors group-hover:text-[#093C2D] group-hover:font-semibold">
                {shortDate}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
