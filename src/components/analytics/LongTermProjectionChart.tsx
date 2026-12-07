'use client';

import React, { useState, useMemo, useRef, useCallback, useId } from 'react';
import { LongTermProjectionYear } from '@/types';
import { formatZAR, formatPercent } from '@/lib/formatters';
import { TrendingUp, ShieldCheck, DollarSign, Calendar, ChevronRight } from 'lucide-react';

interface LongTermProjectionChartProps {
  data: LongTermProjectionYear[];
  compact?: boolean;
  showCashflowTrack?: boolean;
  showMilestones?: boolean;
  displayMode?: 'stacked' | 'wealth-only' | 'cashflow-only';
  className?: string;
}

export function formatCompactZAR(val: number): string {
  const sign = val < 0 ? '-' : '';
  const absVal = Math.abs(val);
  if (absVal >= 1_000_000) {
    return `${sign}R ${(absVal / 1_000_000).toFixed(1)}M`;
  }
  if (absVal >= 1_000) {
    return `${sign}R ${(absVal / 1_000).toFixed(0)}k`;
  }
  return `${sign}R ${Math.round(absVal)}`;
}

/**
 * Custom SVG path generator with monotone smoothing
 */
function createSmoothSvgPath(points: { x: number; y: number }[]): string {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

  let path = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cp1x = prev.x + (curr.x - prev.x) / 2;
    const cp1y = prev.y;
    const cp2x = prev.x + (curr.x - prev.x) / 2;
    const cp2y = curr.y;
    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return path;
}

/**
 * Creates closed area polygon path for gradients under curves
 */
function createAreaPath(points: { x: number; y: number }[], baselineY: number): string {
  if (!points || points.length === 0) return '';
  const line = createSmoothSvgPath(points);
  const last = points[points.length - 1];
  const first = points[0];
  return `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

export default function LongTermProjectionChart({
  data,
  compact = false,
  showCashflowTrack = true,
  showMilestones = true,
  displayMode = 'stacked',
  className = '',
}: LongTermProjectionChartProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const equityGradId = `equityGrad-${uid}`;
  const propGradId = `propGrad-${uid}`;
  const cashGradId = `cashGrad-${uid}`;

  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const chartRef = useRef<SVGSVGElement | null>(null);

  const showWealth = displayMode === 'stacked' || displayMode === 'wealth-only';
  const showCashflow = (displayMode === 'stacked' || displayMode === 'cashflow-only') && showCashflowTrack;

  if (!data || data.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
        No projection data available.
      </div>
    );
  }

  // Dimensions
  const width = 720;
  const wealthHeight = compact ? 180 : 220;
  const cashflowHeight = compact ? 130 : 150;
  const margin = { top: 20, right: 25, bottom: 30, left: 65 };
  const innerWidth = width - margin.left - margin.right;
  const innerWealthHeight = wealthHeight - margin.top - margin.bottom;
  const innerCashflowHeight = cashflowHeight - margin.top - margin.bottom;

  // X Coordinate calculation based on year index
  const getX = useCallback(
    (index: number) => {
      if (data.length <= 1) return margin.left;
      return margin.left + (index / (data.length - 1)) * innerWidth;
    },
    [data.length, innerWidth, margin.left]
  );

  // Wealth Scale (Property Value, Net Equity, Outstanding Bond)
  const maxWealth = useMemo(() => {
    const values = data.map((d) => Math.max(d.propertyValue, d.netEquity, d.outstandingBond));
    const highest = Math.max(...values, 100_000);
    return Math.ceil((highest * 1.1) / 500_000) * 500_000;
  }, [data]);

  const getYWealth = useCallback(
    (val: number) => {
      const clamped = Math.max(0, val);
      return margin.top + innerWealthHeight - (clamped / maxWealth) * innerWealthHeight;
    },
    [innerWealthHeight, margin.top, maxWealth]
  );

  // Cashflow Scale (Rent, Costs, Net Cashflow)
  const { minCash, maxCash, rangeCash } = useMemo(() => {
    const allCashValues = data.flatMap((d) => [d.rent, d.costs, d.netCashflow]);
    const lowest = Math.min(0, ...allCashValues);
    const highest = Math.max(10_000, ...allCashValues);
    const paddedMax = Math.ceil((highest * 1.15) / 50_000) * 50_000;
    const paddedMin = lowest < 0 ? Math.floor((lowest * 1.15) / 20_000) * 20_000 : 0;
    return {
      minCash: paddedMin,
      maxCash: paddedMax,
      rangeCash: paddedMax - paddedMin || 1,
    };
  }, [data]);

  const getYCash = useCallback(
    (val: number) => {
      return margin.top + innerCashflowHeight - ((val - minCash) / rangeCash) * innerCashflowHeight;
    },
    [innerCashflowHeight, margin.top, minCash, rangeCash]
  );

  // Curve Points for Wealth Track
  const propValuePoints = useMemo(
    () => data.map((d, i) => ({ x: getX(i), y: getYWealth(d.propertyValue) })),
    [data, getX, getYWealth]
  );
  const netEquityPoints = useMemo(
    () => data.map((d, i) => ({ x: getX(i), y: getYWealth(d.netEquity) })),
    [data, getX, getYWealth]
  );
  const bondPoints = useMemo(
    () => data.map((d, i) => ({ x: getX(i), y: getYWealth(d.outstandingBond) })),
    [data, getX, getYWealth]
  );

  // Curve Points for Cashflow Track
  const rentPoints = useMemo(
    () => data.map((d, i) => ({ x: getX(i), y: getYCash(d.rent) })),
    [data, getX, getYCash]
  );
  const costsPoints = useMemo(
    () => data.map((d, i) => ({ x: getX(i), y: getYCash(d.costs) })),
    [data, getX, getYCash]
  );
  const cashflowPoints = useMemo(
    () => data.map((d, i) => ({ x: getX(i), y: getYCash(d.netCashflow) })),
    [data, getX, getYCash]
  );

  // Baseline Y coordinates
  const wealthBaselineY = margin.top + innerWealthHeight;
  const cashflowZeroY = getYCash(0);

  // Grid Ticks
  const wealthTicks = [0, maxWealth * 0.33, maxWealth * 0.66, maxWealth];
  const cashTicks = [minCash, minCash + rangeCash * 0.5, maxCash];

  // Pointer & touch scrubbing helpers
  const getIndexFromClientX = (clientX: number, svgEl: SVGSVGElement | null): number | null => {
    if (!svgEl) return null;
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width) return null;
    const localX = clientX - rect.left;
    const scaleX = width / rect.width;
    const svgX = localX * scaleX;

    const boundedX = Math.max(margin.left, Math.min(width - margin.right, svgX));
    const ratio = (boundedX - margin.left) / innerWidth;
    const index = Math.round(ratio * (data.length - 1));
    return Math.max(0, Math.min(data.length - 1, index));
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const idx = getIndexFromClientX(e.clientX, e.currentTarget || chartRef.current);
    if (idx !== null) setHoverIndex(idx);
  };

  const handleMouseLeave = () => {
    setHoverIndex(null);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const idx = getIndexFromClientX(e.clientX, e.currentTarget || chartRef.current);
    if (idx === null) return;
    setPinnedIndex((prev) => (prev === idx ? null : idx));
  };

  const handleTouchScrub = (e: React.TouchEvent<SVGSVGElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    const idx = getIndexFromClientX(touch.clientX, e.currentTarget || chartRef.current);
    if (idx !== null) setPinnedIndex(idx);
  };

  const activeIndex = hoverIndex !== null ? hoverIndex : pinnedIndex;
  const activeSnapshot = activeIndex !== null ? data[activeIndex] : data[data.length - 1];
  const isDebtFreeSnapshot =
    activeSnapshot.outstandingBond === 0 && activeSnapshot.bondPayment === 0;

  // Milestone points: Year 1, Year 5, Year 10, Final Year
  const milestoneYears = useMemo(() => {
    const milestones = [1];
    if (data.length >= 5) milestones.push(5);
    if (data.length >= 10) milestones.push(10);
    milestones.push(data.length);
    const unique = Array.from(new Set(milestones));
    return unique.map((y) => data.find((d) => d.year === y)).filter(Boolean) as LongTermProjectionYear[];
  }, [data]);

  return (
    <div className={`space-y-4 print:space-y-3 ${className}`}>
      {/* Interactive Active Snapshot Bar (Hidden on print) */}
      <div className="no-print bg-slate-900 text-white rounded-xl p-3 sm:p-4 border border-slate-800 shadow-xs space-y-3">
        <div className={`flex flex-col ${compact ? 'gap-3' : 'md:flex-row md:items-center justify-between gap-3'}`}>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Snapshot: Year {activeSnapshot.year} of {data.length}
                </span>
                {activeIndex !== null ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] bg-emerald-500/30 text-emerald-300 font-semibold px-2 py-0.5 rounded-full">
                    <span>{hoverIndex !== null ? `Year ${activeSnapshot.year}` : `Pinned Year ${activeSnapshot.year}`}</span>
                    {pinnedIndex !== null && (
                      <button
                        type="button"
                        onClick={() => setPinnedIndex(null)}
                        className="underline hover:text-white cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </span>
                ) : (
                  <span className="text-[10px] bg-slate-800 text-slate-400 font-medium px-2 py-0.5 rounded-full">
                    Maturity Horizon
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-white font-mono mt-0.5 tabular-nums tracking-tight">
                Net Equity: <span className="text-emerald-400">{formatZAR(activeSnapshot.netEquity)}</span>
              </div>
            </div>
          </div>

          <div className={`grid gap-2 text-xs ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
            <div className="bg-slate-800/80 p-2 rounded-lg border border-slate-700">
              <span className="text-[10px] text-slate-400 block font-medium truncate">Property Value</span>
              <span className="font-bold text-white text-xs tabular-nums tracking-tight">
                {compact ? formatCompactZAR(activeSnapshot.propertyValue) : formatZAR(activeSnapshot.propertyValue)}
              </span>
            </div>
            <div className="bg-slate-800/80 p-2 rounded-lg border border-slate-700">
              <span className="text-[10px] text-slate-400 block font-medium truncate" title="Outstanding Bond Balance">
                Bond Balance
              </span>
              <span
                className={`font-bold text-xs tabular-nums tracking-tight ${
                  activeSnapshot.outstandingBond === 0 ? 'text-emerald-400' : 'text-white'
                }`}
              >
                {compact ? formatCompactZAR(activeSnapshot.outstandingBond) : formatZAR(activeSnapshot.outstandingBond)}
              </span>
            </div>
            <div className="bg-slate-800/80 p-2 rounded-lg border border-slate-700">
              <span className="text-[10px] text-slate-400 block font-medium truncate">Annual Rent</span>
              <span className="font-bold text-white text-xs tabular-nums tracking-tight">
                {compact ? formatCompactZAR(activeSnapshot.rent) : formatZAR(activeSnapshot.rent)}
              </span>
            </div>
            <div className="bg-slate-800/80 p-2 rounded-lg border border-slate-700">
              <span className="text-[10px] text-slate-400 block font-medium truncate">Annual Cashflow</span>
              <span
                className={`font-bold text-xs tabular-nums tracking-tight ${
                  activeSnapshot.netCashflow >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {compact ? formatCompactZAR(activeSnapshot.netCashflow) : formatZAR(activeSnapshot.netCashflow)}
              </span>
            </div>
          </div>
        </div>

        {/* Reconciliation Strip: Rent - OpEx - Bond PMT = Annual Cashflow */}
        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-3 flex-wrap tabular-nums">
            <span>
              OpEx:{' '}
              <strong className="text-slate-200 font-semibold">
                {compact ? formatCompactZAR(activeSnapshot.costs) : formatZAR(activeSnapshot.costs)}/yr
              </strong>
            </span>
            <span>
              Bond PMT:{' '}
              <strong className="text-slate-200 font-semibold">
                {compact ? formatCompactZAR(activeSnapshot.bondPayment) : formatZAR(activeSnapshot.bondPayment)}/yr
              </strong>
            </span>
          </div>
          {isDebtFreeSnapshot ? (
            <span className="text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              Debt-Free Run-Rate
            </span>
          ) : (
            <span className="text-[10px] text-slate-500">
              Hover or tap chart to inspect any year
            </span>
          )}
        </div>
      </div>

      {/* Chart 1: Wealth & Amortization Track */}
      {showWealth && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs print:border-slate-300 print:p-3 print:shadow-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-100">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Capital Growth & Bond Amortization Schedule
              </h4>
              <p className="text-[11px] text-slate-500">
                Tracking asset valuation vs. outstanding mortgage principal paydown over {data.length} years
              </p>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-2 sm:gap-3 text-[11px] font-semibold flex-wrap">
              <div className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                <span>Property Value</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500 inline-block"></span>
                <span>Net Equity</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span>
                <span>Outstanding Bond</span>
              </div>
            </div>
          </div>

          {/* Wealth Track SVG */}
          <div className="w-full overflow-hidden">
            <svg
              ref={chartRef}
              viewBox={`0 0 ${width} ${wealthHeight}`}
              className="w-full h-auto cursor-crosshair select-none touch-pan-y"
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              onClick={handleSvgClick}
              onTouchStart={handleTouchScrub}
              onTouchMove={handleTouchScrub}
            >
              <defs>
                <linearGradient id={equityGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id={propGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid Lines */}
              {wealthTicks.map((tick, i) => {
                const y = getYWealth(tick);
                return (
                  <g key={i}>
                    <line
                      x1={margin.left}
                      y1={y}
                      x2={width - margin.right}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <text
                      x={margin.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="text-[10px] fill-slate-400 font-medium font-mono"
                    >
                      {formatCompactZAR(tick)}
                    </text>
                  </g>
                );
              })}

              {/* X-Axis Ticks */}
              {data.map((d, i) => {
                // Show label every 5 years and year 1 & last
                const isKeyYear = d.year === 1 || d.year % 5 === 0 || d.year === data.length;
                if (!isKeyYear) return null;
                const x = getX(i);
                return (
                  <g key={i}>
                    <line
                      x1={x}
                      y1={wealthBaselineY}
                      x2={x}
                      y2={wealthBaselineY + 4}
                      stroke="#cbd5e1"
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={wealthBaselineY + 16}
                      textAnchor="middle"
                      className="text-[10px] fill-slate-500 font-semibold font-mono"
                    >
                      Y{d.year}
                    </text>
                  </g>
                );
              })}

              {/* Gradient Fills */}
              <path d={createAreaPath(propValuePoints, wealthBaselineY)} fill={`url(#${propGradId})`} />
              <path d={createAreaPath(netEquityPoints, wealthBaselineY)} fill={`url(#${equityGradId})`} />

              {/* Trend Lines */}
              {/* Property Value Line */}
              <path
                d={createSmoothSvgPath(propValuePoints)}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Net Equity Line */}
              <path
                d={createSmoothSvgPath(netEquityPoints)}
                fill="none"
                stroke="#06b6d4"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Outstanding Bond Line */}
              <path
                d={createSmoothSvgPath(bondPoints)}
                fill="none"
                stroke="#f43f5e"
                strokeWidth="2"
                strokeDasharray="5 3"
                strokeLinecap="round"
              />

              {/* Interactive Vertical Crosshair */}
              {activeIndex !== null && (
                <g>
                  <line
                    x1={getX(activeIndex)}
                    y1={margin.top}
                    x2={getX(activeIndex)}
                    y2={wealthBaselineY}
                    stroke="#475569"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                  {/* Dots on Curves */}
                  <circle
                    cx={propValuePoints[activeIndex].x}
                    cy={propValuePoints[activeIndex].y}
                    r={4}
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <circle
                    cx={netEquityPoints[activeIndex].x}
                    cy={netEquityPoints[activeIndex].y}
                    r={4}
                    fill="#06b6d4"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <circle
                    cx={bondPoints[activeIndex].x}
                    cy={bondPoints[activeIndex].y}
                    r={4}
                    fill="#f43f5e"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </g>
              )}
            </svg>
          </div>
        </div>
      )}

      {/* Chart 2: Cashflow & Escalating Rental Track */}
      {showCashflow && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs print:border-slate-300 print:p-3 print:shadow-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-100">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-slate-600" />
                Annual Rental Escalation & Net Cashflow Trajectory
              </h4>
              <p className="text-[11px] text-slate-500">
                Annual gross rental income vs. operating expenses and net cashflow after debt service
              </p>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-2 sm:gap-3 text-[11px] font-semibold flex-wrap">
              <div className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block"></span>
                <span>Gross Rental</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                <span>Operating Costs</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                <span>Net Cashflow</span>
              </div>
            </div>
          </div>

          {/* Cashflow Track SVG */}
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${width} ${cashflowHeight}`}
              className="w-full h-auto cursor-crosshair select-none touch-pan-y"
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              onClick={handleSvgClick}
              onTouchStart={handleTouchScrub}
              onTouchMove={handleTouchScrub}
            >
              <defs>
                <linearGradient id={cashGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid Lines */}
              {cashTicks.map((tick, i) => {
                const y = getYCash(tick);
                return (
                  <g key={i}>
                    <line
                      x1={margin.left}
                      y1={y}
                      x2={width - margin.right}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <text
                      x={margin.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="text-[10px] fill-slate-400 font-medium font-mono"
                    >
                      {formatCompactZAR(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Zero Line if minCash < 0 */}
              {minCash < 0 && (
                <line
                  x1={margin.left}
                  y1={cashflowZeroY}
                  x2={width - margin.right}
                  y2={cashflowZeroY}
                  stroke="#94a3b8"
                  strokeWidth="1"
                />
              )}

              {/* X-Axis Ticks */}
              {data.map((d, i) => {
                const isKeyYear = d.year === 1 || d.year % 5 === 0 || d.year === data.length;
                if (!isKeyYear) return null;
                const x = getX(i);
                const baseline = margin.top + innerCashflowHeight;
                return (
                  <g key={i}>
                    <line x1={x} y1={baseline} x2={x} y2={baseline + 4} stroke="#cbd5e1" strokeWidth="1" />
                    <text
                      x={x}
                      y={baseline + 16}
                      textAnchor="middle"
                      className="text-[10px] fill-slate-500 font-semibold font-mono"
                    >
                      Y{d.year}
                    </text>
                  </g>
                );
              })}

              {/* Area under Net Cashflow */}
              <path
                d={createAreaPath(cashflowPoints, margin.top + innerCashflowHeight)}
                fill={`url(#${cashGradId})`}
              />

              {/* Trend Lines */}
              {/* Gross Rent Line */}
              <path
                d={createSmoothSvgPath(rentPoints)}
                fill="none"
                stroke="#6366f1"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Costs Line */}
              <path
                d={createSmoothSvgPath(costsPoints)}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {/* Net Cashflow Line */}
              <path
                d={createSmoothSvgPath(cashflowPoints)}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                strokeLinecap="round"
              />

              {/* Interactive Crosshair */}
              {activeIndex !== null && (
                <g>
                  <line
                    x1={getX(activeIndex)}
                    y1={margin.top}
                    x2={getX(activeIndex)}
                    y2={margin.top + innerCashflowHeight}
                    stroke="#475569"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={rentPoints[activeIndex].x}
                    cy={rentPoints[activeIndex].y}
                    r="4"
                    fill="#6366f1"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <circle
                    cx={costsPoints[activeIndex].x}
                    cy={costsPoints[activeIndex].y}
                    r="4"
                    fill="#f59e0b"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <circle
                    cx={cashflowPoints[activeIndex].x}
                    cy={cashflowPoints[activeIndex].y}
                    r="4"
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </g>
              )}
            </svg>
          </div>
        </div>
      )}

      {/* Strategic Milestone Cards (Print-friendly & Responsive) */}
      {showMilestones && (
        <div className={`grid gap-2 text-xs print:grid-cols-4 print:gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
          {milestoneYears.map((snap) => {
            const isMaturity = snap.year === data.length;
            return (
              <div
                key={snap.year}
                className={`p-2.5 sm:p-3 rounded-xl border ${
                  isMaturity
                    ? 'bg-emerald-50/80 border-emerald-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      isMaturity ? 'text-emerald-800' : 'text-slate-600'
                    }`}
                  >
                    Year {snap.year} {isMaturity && '(Maturity)'}
                  </span>
                  <span
                    className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                      isMaturity ? 'bg-emerald-200/80 text-emerald-900' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {isMaturity ? 'Bond Paid Off' : `Bond: ${formatCompactZAR(snap.outstandingBond)}`}
                  </span>
                </div>

                <div className="space-y-1 mt-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">Net Equity:</span>
                    <strong className="text-slate-900 font-mono text-xs">
                      {compact ? formatCompactZAR(snap.netEquity) : formatZAR(snap.netEquity)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">Property Value:</span>
                    <span className="text-slate-700 font-mono text-[11px]">
                      {compact ? formatCompactZAR(snap.propertyValue) : formatZAR(snap.propertyValue)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">Net Cashflow:</span>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        snap.netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {compact ? `${formatCompactZAR(snap.netCashflow)}/yr` : `${formatZAR(snap.netCashflow)}/yr`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
