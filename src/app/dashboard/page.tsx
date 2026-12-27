'use client';

import React from 'react';
import TopHeader from '@/components/navigation/TopHeader';
import AssetAllocationChart from '@/components/dashboard/AssetAllocationChart';
import UpcomingDeadlines from '@/components/dashboard/UpcomingDeadlines';
import PriorityTasksWidget from '@/components/dashboard/PriorityTasksWidget';
import ActualVsBudgetKpiStrip from '@/components/dashboard/ActualVsBudgetKpiStrip';
import ConsolidatedTaxCard from '@/components/dashboard/ConsolidatedTaxCard';
import EquityExtractionCard from '@/components/dashboard/EquityExtractionCard';
import { usePortfolioStore, usePortfolioSummary } from '@/lib/store/usePortfolioStore';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';
import { formatZAR, formatPercent, formatDate } from '@/lib/formatters';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import { calculateDevelopmentFinancials } from '@/lib/calculations/developments';
import { getEffectiveBoqItemCostZAR } from '@/lib/calculations/flips';
import type { DevelopmentProject } from '@/types';
import {
  TrendingUp,
  ShieldCheck,
  Building2,
  Hammer,
  Layers,
  Coins,
  ArrowUpRight,
  Plus,
  FileCheck2,
  Users,
  Wallet,
  Pencil,
  ArrowRight,
  Check,
  AlertTriangle,
  Landmark,
  Compass,
  X,
} from 'lucide-react';
import Link from 'next/link';

const EMPTY_DEVELOPMENTS: DevelopmentProject[] = [];

export default function GlobalDashboardPage() {
  const summary = usePortfolioSummary();
  const rentals = usePortfolioStore((state) => state.rentals);
  const flips = usePortfolioStore((state) => state.flips);
  const developments = usePortfolioStore((state) => state.developments) ?? EMPTY_DEVELOPMENTS;
  const funding = usePortfolioStore((state) => state.funding);
  const updateLiquidReserve = usePortfolioStore((state) => state.updateLiquidReserve);

  const activeRentals = React.useMemo(
    () => rentals.filter((r) => r && r.status !== 'Sold'),
    [rentals]
  );

  const activeFlips = React.useMemo(
    () => flips.filter((f) => f && (f.status === 'Active' || f.status === 'Delayed')),
    [flips]
  );

  const activeDevelopmentsWithFinancials = React.useMemo(
    () =>
      developments
        .filter((d) => d && d.currentPhase !== 'Completed')
        .map((dev) => ({ dev, financials: calculateDevelopmentFinancials(dev) })),
    [developments]
  );

  const [activePortfolioTab, setActivePortfolioTab] = React.useState<'rentals' | 'flips' | 'developments'>('rentals');
  const [showEditSeedModal, setShowEditSeedModal] = React.useState(false);
  const [seedAmount, setSeedAmount] = React.useState(summary.liquidCapitalReserve);
  const seedModalBackdropDismiss = useModalBackdropDismiss(() => setShowEditSeedModal(false));
  const seedSheetDrag = useBottomSheetDragToDismiss({
    onClose: () => setShowEditSeedModal(false),
  });

  const equityRatio = summary.totalGrossAssetValue > 0
    ? (summary.netEquity / summary.totalGrossAssetValue) * 100
    : 0;

  return (
    <div className="flex-1 flex flex-col">
      <TopHeader
        title="Global Portfolio Dashboard"
        subtitle="Executive South African real estate portfolio overview, net equity, and operations"
        actionButton={
          <Link
            href="/analyzer"
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-xs border-t border-white/15 transition-colors shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Analyze New Deal</span>
          </Link>
        }
      />

      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
        {/* Available Buying Power Banner */}
        <div
          data-sensitive="true"
          className="bg-slate-900 rounded-xl p-4 sm:p-5 text-white border border-slate-800 shadow-xs relative overflow-hidden"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch relative z-10">
            {/* Primary Hero Block (4 of 12 columns) */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-2.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 bg-slate-800/90 px-2 py-0.5 rounded border border-slate-700">
                    Available Buying Power
                  </span>
                  <span className="text-xs text-slate-400">Ready for next acquisition</span>
                </div>
                <div className="mt-2">
                  <div className="text-2xl sm:text-3xl font-bold text-white tracking-tight tabular-nums whitespace-nowrap">
                    {formatZAR(summary.totalAvailablePurchasingPower)}
                  </div>
                </div>
              </div>

              <div
                className="text-xs text-slate-300 bg-slate-950/80 px-2.5 py-2 rounded-lg border border-slate-800 space-y-1"
                title={`Free Cash: ${formatZAR(summary.freeUnallocatedCash)} (${formatZAR(summary.liquidCapitalReserve)} Bank − ${formatZAR(summary.ringFencedWorkingCapital)} Committed to Projects) + Standby Credit: ${formatZAR(summary.unallocatedFundingReserve)} = Available Buying Power: ${formatZAR(summary.totalAvailablePurchasingPower)}`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] text-slate-300">
                  <span>Free Cash:</span>
                  <strong className="font-semibold text-white tabular-nums whitespace-nowrap">{formatZAR(summary.freeUnallocatedCash)}</strong>
                </div>
                <div className="flex items-center justify-between gap-1 text-[11px] text-slate-300 border-t border-slate-800/80 pt-1">
                  <span className="text-slate-400">+ Standby Credit:</span>
                  <strong className="font-semibold text-emerald-300 tabular-nums whitespace-nowrap">+{formatZAR(summary.unallocatedFundingReserve)}</strong>
                </div>
              </div>
            </div>

            {/* Breakdown Cards (8 of 12 columns: 3 balanced tiles by default, 4 when realized profits > 0) */}
            <div
              className={`lg:col-span-8 grid grid-cols-1 gap-3 ${
                summary.totalRealizedFlipProfits > 0
                  ? 'sm:grid-cols-2 xl:grid-cols-4'
                  : 'sm:grid-cols-3'
              }`}
            >
              <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Free Cash</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSeedAmount(summary.liquidCapitalReserve);
                        setShowEditSeedModal(true);
                      }}
                      className="text-emerald-400 hover:text-emerald-300 p-0.5 rounded hover:bg-slate-700/60 transition-colors cursor-pointer"
                      title="Edit Seed Capital Reserve"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="text-base sm:text-lg font-bold text-white tabular-nums tracking-tight whitespace-nowrap">
                    {formatZAR(summary.freeUnallocatedCash)}
                  </div>
                </div>
                <div
                  className="text-[10px] text-slate-400 mt-2 leading-tight"
                  title={`${formatZAR(summary.ringFencedWorkingCapital)} is committed to active contractor draws and council deposits, leaving ${formatZAR(summary.freeUnallocatedCash)} unallocated cash from the ${formatZAR(summary.liquidCapitalReserve)} bank balance.`}
                >
                  {summary.ringFencedWorkingCapital > 0 ? (
                    <span>
                      {formatZAR(summary.ringFencedWorkingCapital)} committed to active draws &amp; deposits
                    </span>
                  ) : (
                    <span>Of {formatZAR(summary.liquidCapitalReserve)} total reserve</span>
                  )}
                </div>
              </div>

              <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700/60 flex flex-col justify-between">
                <div>
                  <div
                    className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5"
                    title="Ring-fenced working capital committed to active projects"
                  >
                    Committed to Projects
                  </div>
                  <div className="text-base sm:text-lg font-bold text-amber-300 tabular-nums tracking-tight whitespace-nowrap">
                    {formatZAR(summary.ringFencedWorkingCapital)}
                  </div>
                </div>
                <div className="text-[10px] text-slate-400 mt-2 leading-tight" title="Retentions, pending milestone draws, and municipal rates deposits">
                  Contractor draws, retentions &amp; council deposits
                </div>
              </div>

              <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700/60 flex flex-col justify-between">
                <div>
                  <div
                    className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5"
                    title="Pre-approved standby credit lines ready for acquisition"
                  >
                    Standby Credit
                  </div>
                  <div className="text-base sm:text-lg font-bold text-white tabular-nums tracking-tight whitespace-nowrap">
                    {formatZAR(summary.unallocatedFundingReserve)}
                  </div>
                </div>
                <div className="text-[10px] text-slate-400 mt-2 leading-tight">
                  Pre-approved lines ready for acquisition
                </div>
              </div>

              {summary.totalRealizedFlipProfits > 0 && (
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700/60 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">Realized Profit</div>
                    <div className="text-base sm:text-lg font-bold text-emerald-400 tabular-nums tracking-tight whitespace-nowrap">
                      {formatZAR(summary.totalRealizedFlipProfits)}
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-2 leading-tight">
                    From {summary.completedFlipsCount} completed exits
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Clean Slate Onboarding Guide (Shown when portfolio is empty) */}
        {rentals.length === 0 && flips.length === 0 && activeDevelopmentsWithFinancials.length === 0 && (
          <div className="bg-white rounded-2xl p-6 border-2 border-dashed border-emerald-300 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Clean Slate: Ready to Model Your Real Portfolio
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Demo records have been cleared. Begin entering your own South African assets, or analyze potential acquisition deals below.
                  </p>
                </div>
              </div>
              <div className="text-xs text-slate-400">
                Tip: You can restore demo data anytime via <strong className="text-slate-700">Reset Demo</strong> in the top bar.
              </div>
            </div>

            <Link
              href="/get-started"
              data-testid="clean-slate-quick-start-link"
              className="mt-4 flex items-center gap-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-3 shadow-sm transition-colors"
            >
              <Compass className="w-5 h-5 shrink-0" />
              <span className="text-sm font-bold">New here? Follow the 5-minute Quick Start Guide →</span>
            </Link>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4">
              <Link
                href="/analyzer"
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 hover:border-emerald-300 transition-all group cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                    <Plus className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-slate-900 group-hover:text-emerald-800">1. Analyze Deal</span>
                </div>
                <p className="text-[11px] text-slate-500">Calculate SARS transfer duty, bond repayments, and Day-1 outlays.</p>
              </Link>

              <Link
                href="/rentals"
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 hover:border-emerald-300 transition-all group cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div className="p-1.5 bg-slate-100 text-slate-600 rounded-lg group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-slate-900 group-hover:text-emerald-800">2. Add Rental Unit</span>
                </div>
                <p className="text-[11px] text-slate-500">Track leases, Sectional Title levies, agency fees, and utility arrears.</p>
              </Link>

              <Link
                href="/flips"
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 hover:border-emerald-300 transition-all group cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div className="p-1.5 bg-slate-100 text-slate-600 rounded-lg group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                    <Hammer className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-slate-900 group-hover:text-emerald-800">3. Start Flip Project</span>
                </div>
                <p className="text-[11px] text-slate-500">Manage renovation budgets, monthly holding costs, and target sale profit.</p>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setSeedAmount(summary.liquidCapitalReserve);
                  setShowEditSeedModal(true);
                }}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 hover:border-emerald-300 transition-all group text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div className="p-1.5 bg-slate-100 text-slate-600 rounded-lg group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-slate-900 group-hover:text-emerald-800">4. Set Liquid Reserve</span>
                </div>
                <p className="text-[11px] text-slate-500">Configure your starting cash balance to measure purchasing power.</p>
              </button>
            </div>
          </div>
        )}

        {/* Top Executive KPI Metric Cards */}
        <div id="dashboard-kpis" data-sensitive="true" className="scroll-mt-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {/* Total Portfolio Value */}
          <div className="min-w-0 bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Portfolio Value</span>
              <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums tracking-tight mt-1">
              {formatZAR(summary.totalGrossAssetValue)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Gross Assets</span>
              <span className="font-medium text-slate-700 shrink-0">
                {summary.activeRentalsCount + summary.activeFlipsCount + (summary.activeDevelopmentsCount ?? activeDevelopmentsWithFinancials.length)} assets
              </span>
            </div>
          </div>

          {/* Total Liabilities */}
          <div className="min-w-0 bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Liabilities</span>
              <Coins className="w-4 h-4 text-slate-500 shrink-0" />
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums tracking-tight mt-1">
              {formatZAR(summary.totalFundingLiabilities)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="min-w-0">Drawn Bonds + Active Private Debt</span>
              <span
                className="text-rose-600 font-medium tabular-nums shrink-0 whitespace-nowrap"
                title="Loan-to-Value (LTV) / Gearing"
              >
                {formatPercent(100 - equityRatio)} Debt-to-Value
              </span>
            </div>
          </div>

          {/* Net Equity */}
          <div className="min-w-0 bg-slate-900 text-white rounded-xl p-4 border border-slate-800 shadow-xs">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Net Equity (ZAR)</span>
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            </div>
            <div className="text-xl font-bold text-emerald-400 tabular-nums tracking-tight mt-1">
              {formatZAR(summary.netEquity)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Assets minus Debt</span>
              <span className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-400 border border-slate-700 font-semibold tabular-nums text-[10px] shrink-0">
                {formatPercent(equityRatio)} Equity
              </span>
            </div>
          </div>

          {/* Monthly Net Cash Flow */}
          <div className="min-w-0 bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Net Monthly Cash Flow</span>
              <TrendingUp className="w-4 h-4 text-slate-500 shrink-0" />
            </div>
            <div className={`text-xl font-bold tabular-nums tracking-tight mt-1 ${summary.monthlyNetRentalCashflow >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
              <span>{formatZAR(summary.monthlyNetRentalCashflow)}</span>
              <span className="ml-0.5 text-xs font-normal text-slate-400">/mo</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Rentals Net Cash</span>
              <span className="text-emerald-600 font-medium shrink-0">After Levies & Bonds</span>
            </div>
          </div>

          {/* Flip Pipeline Upside */}
          <div
            className="min-w-0 bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs flex flex-col justify-between"
            title="Reflects Projected Flip Profits & Build-to-Rent Equity across active construction projects (Build-to-Rent holds incur R 0 sale commission and R 0 SARS flip disposal tax)."
          >
            <div>
              <div className="flex items-center justify-between text-slate-500 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Projected Flip Profits</span>
                <Hammer className="w-4 h-4 text-slate-500 shrink-0" />
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mt-1">
                <div className="text-xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatZAR(summary.totalGrossProjectedFlipProfits)}
                </div>
                <span className="text-[10px] font-semibold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200 tabular-nums shrink-0 whitespace-nowrap">
                  Gross Pre-Tax
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                  <span className="text-rose-600 font-medium tabular-nums">− {formatZAR(summary.totalSarsFlipTaxReserve)}</span>
                  <span className="text-slate-400 text-[10px] shrink-0">Flip Prov. Tax (27%)</span>
                </div>
                <div className="text-[11px] flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-bold text-emerald-800 bg-emerald-50 px-2 py-1 rounded border border-emerald-100/80">
                  <span>Net Realizable:</span>
                  <span className="tabular-nums shrink-0">{formatZAR(summary.totalNetProjectedFlipProfits)}</span>
                </div>
              </div>
            </div>
            <div className="text-[10px] text-slate-400 mt-2 flex items-center justify-between gap-1">
              <span className="truncate" title="Projected Flip Profits & Build-to-Rent Equity">
                Active Flips &amp; Builds
              </span>
              <span className="text-slate-600 font-medium shrink-0">{summary.activeFlipsCount} in progress</span>
            </div>
          </div>
        </div>

        {/* Operations Row: Asset Allocation + Deadlines + Priority Tasks (Promoted above Tax & Refinance) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          <AssetAllocationChart summary={summary} />
          <UpcomingDeadlines />
          <PriorityTasksWidget />
        </div>

        {/* Tax Reserve & Refinance Insights Row (2-Column Grid) */}
        <div id="dashboard-tax-reserve" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <ConsolidatedTaxCard summary={summary} rentals={rentals} />
          <EquityExtractionCard summary={summary} rentals={rentals} />
        </div>

        {/* Actuals YTD vs. Budget KPI Strip (SA Tax Year 1 Mar - 28/29 Feb) - Default Collapsed on Dashboard */}
        <div id="dashboard-actuals" className="scroll-mt-20">
          <ActualVsBudgetKpiStrip rentals={rentals} collapsible defaultCollapsed />
        </div>

        {/* Unified Full-Width Tabbed Active Portfolio Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs">
          {/* Responsive Header: wraps cleanly on 390px with zero overflow or button clipping */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
            <div className="flex items-center justify-between gap-2 md:contents">
              <div className="flex items-center gap-2 md:order-1 min-w-0">
                {activePortfolioTab === 'rentals' ? (
                  <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                ) : activePortfolioTab === 'flips' ? (
                  <Hammer className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <Layers className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <h3 className="font-semibold text-slate-900 text-sm truncate">Active Portfolio</h3>
              </div>

              <Link
                href={
                  activePortfolioTab === 'rentals'
                    ? '/rentals'
                    : activePortfolioTab === 'flips'
                    ? '/flips'
                    : '/developments'
                }
                className="text-xs text-emerald-700 hover:text-emerald-800 font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 md:order-3"
              >
                <span>
                  {activePortfolioTab === 'rentals'
                    ? 'View Rentals'
                    : activePortfolioTab === 'flips'
                    ? 'View Flips'
                    : 'View Developments'}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </div>

            <div
              role="tablist"
              aria-label="Active portfolio categories"
              className="flex items-center bg-slate-100/80 p-1 rounded-lg border border-slate-200/80 w-full md:w-auto md:order-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activePortfolioTab === 'rentals'}
                onClick={() => setActivePortfolioTab('rentals')}
                className={`flex-1 md:flex-none px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap text-center cursor-pointer ${
                  activePortfolioTab === 'rentals'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Rentals ({activeRentals.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePortfolioTab === 'flips'}
                onClick={() => setActivePortfolioTab('flips')}
                className={`flex-1 md:flex-none px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap text-center cursor-pointer ${
                  activePortfolioTab === 'flips'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Flips ({activeFlips.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePortfolioTab === 'developments'}
                onClick={() => setActivePortfolioTab('developments')}
                className={`flex-1 md:flex-none px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap text-center cursor-pointer ${
                  activePortfolioTab === 'developments'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Developments ({activeDevelopmentsWithFinancials.length})
              </button>
            </div>
          </div>

          {/* Tab Panel: Rentals */}
          {activePortfolioTab === 'rentals' && (
            activeRentals.length === 0 ? (
              <div className="p-6 rounded-lg border border-dashed border-slate-200 text-center bg-slate-50/50">
                <Building2 className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-700">No active rental units</p>
                <p className="text-[11px] text-slate-400 mt-0.5 mb-3">Track leases, Sectional Title levies, and cashflows.</p>
                <Link
                  href="/rentals"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-md border border-emerald-200 transition-colors"
                >
                  <Plus className="w-3 h-3" /> Add Rental Property
                </Link>
              </div>
            ) : (
              <div data-sensitive="true" className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeRentals.map((rental) => {
                  const { netMonthlyCashflowZAR: netMonthly, totalGrossIncomeZAR } = calculateRentalCashflow(rental);
                  const arrearsInfo = calculatePropertyArrears(rental);
                  const totalArrears = Math.max(0, arrearsInfo.totalArrearsZAR);
                  const hasArrears = totalArrears > 0;
                  const statusClass =
                    rental.status === 'Occupied'
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : rental.status === 'Notice Given' || rental.status === 'Partially Vacant'
                      ? 'bg-amber-100 text-amber-900 border-amber-200'
                      : 'bg-rose-100 text-rose-800 border-rose-200';

                  return (
                    <div
                      key={rental.id}
                      className="p-3.5 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100/70 transition-colors flex flex-col justify-between"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-slate-900 truncate">{rental.title}</h4>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {(rental.leases?.length || 0) > 1 ? (
                              <span className="font-medium text-slate-700">
                                {rental.leases.length} Units • {rental.leases.filter((l) => l.status !== 'Vacant').length} Occupied • {formatZAR(rental.leases.filter((l) => l.status !== 'Vacant').reduce((s, l) => s + l.monthlyRentZAR, 0))}/mo
                              </span>
                            ) : (
                              <>Tenant: <span className="font-medium text-slate-700">{rental.leases?.[0]?.tenantName}</span> (Lease to {formatDate(rental.leases?.[0]?.leaseEndDate || '')})</>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                          {hasArrears && (
                            <span className="text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1 tabular-nums whitespace-nowrap">
                              <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                              <span>Rent Overdue: -{formatZAR(totalArrears)}</span>
                            </span>
                          )}
                          <span className={`text-[10px] font-semibold border px-2 py-0.5 rounded-full whitespace-nowrap ${statusClass}`}>
                            {rental.status}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs mt-3 pt-2.5 border-t border-slate-200/60 items-end">
                        <div>
                          <span className="text-[10px] uppercase font-semibold text-slate-400 block">Market Value</span>
                          <span className="font-semibold text-slate-900 tabular-nums whitespace-nowrap">{formatZAR(rental.marketValueZAR)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-semibold text-slate-400 block">Gross Rent</span>
                          <span className="font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            <span>{formatZAR(totalGrossIncomeZAR)}</span>
                            <span className="ml-0.5 text-[10px] font-normal text-slate-400">/mo</span>
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] uppercase font-semibold text-slate-400 block">Net Cashflow</span>
                          <span className={`text-sm font-extrabold tabular-nums whitespace-nowrap ${netMonthly >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                            <span>{formatZAR(netMonthly)}</span>
                            <span className="ml-0.5 text-[10px] font-normal text-slate-400">/mo</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* Tab Panel: Flips */}
          {activePortfolioTab === 'flips' && (
            activeFlips.length === 0 ? (
              <div className="p-6 rounded-lg border border-dashed border-slate-200 text-center bg-slate-50/50">
                <Hammer className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-700">No active flips in pipeline</p>
                <p className="text-[11px] text-slate-400 mt-0.5 mb-3">Model your renovation, carrying costs, and exit upside.</p>
                <Link
                  href="/flips"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-md border border-emerald-200 transition-colors"
                >
                  <Plus className="w-3 h-3" /> New Flip Project
                </Link>
              </div>
            ) : (
              <div data-sensitive="true" className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeFlips.map((flip) => {
                  const totalBoqActual = (flip.boq || []).reduce(
                    (sum, item) => sum + getEffectiveBoqItemCostZAR(item),
                    0
                  );
                  const progressPct =
                    flip.baselineRenovationBudgetZAR > 0
                      ? Math.min(100, (totalBoqActual / flip.baselineRenovationBudgetZAR) * 100)
                      : 0;

                  return (
                    <div
                      key={flip.id}
                      className="p-3.5 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100/70 transition-colors flex flex-col justify-between"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-slate-900 truncate">{flip.title}</h4>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{flip.address}, {flip.city}</p>
                        </div>
                        <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap">
                          {flip.currentPhase}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mt-3 pt-2.5 border-t border-slate-200/60 items-end">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Purchase</span>
                          <span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">{formatZAR(flip.purchasePriceZAR)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Target Exit</span>
                          <span className="text-sm font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">{formatZAR(flip.targetExitPriceZAR)}</span>
                        </div>
                        <div title="Bill of Quantities (BOQ) renovation spend">
                          <span className="text-[10px] text-slate-400 block">Reno Spend</span>
                          <span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            {formatZAR(totalBoqActual)} ({formatPercent(progressPct)})
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Holding Costs ({flip.estimatedDurationMonths ?? 6}m)</span>
                          <span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            -{formatZAR((flip.estimatedDurationMonths ?? 6) * (flip.monthlyHoldingCostZAR ?? 0))}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* Tab Panel: Developments */}
          {activePortfolioTab === 'developments' && (
            activeDevelopmentsWithFinancials.length === 0 ? (
              <div className="p-6 rounded-lg border border-dashed border-slate-200 text-center bg-slate-50/50">
                <Layers className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-700">No active developments in pipeline</p>
                <p className="text-[11px] text-slate-400 mt-0.5 mb-3">Model ground-up clusters, statutory approvals, and split-exit units.</p>
                <Link
                  href="/developments"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-md border border-emerald-200 transition-colors"
                >
                  <Plus className="w-3 h-3" /> New Development Project
                </Link>
              </div>
            ) : (
              <div data-sensitive="true" className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeDevelopmentsWithFinancials.map(({ dev, financials }) => {
                  const pocColor = financials.pocPercent >= 0 ? 'text-emerald-700' : 'text-rose-600';

                  return (
                    <div
                      key={dev.id}
                      className="p-3.5 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100/70 transition-colors flex flex-col justify-between"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-slate-900 truncate">{dev.title}</h4>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{dev.address}, {dev.city}</p>
                        </div>
                        <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap">
                          {dev.currentPhase}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mt-3 pt-2.5 border-t border-slate-200/60 items-end">
                        <div title="Total Development Cost (TDC)">
                          <span className="text-[10px] text-slate-400 block">Total Build Cost</span>
                          <span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">{formatZAR(financials.tdcZAR)}</span>
                        </div>
                        <div title="Gross Development Value (GDV)">
                          <span className="text-[10px] text-slate-400 block">Target Sale Value</span>
                          <span className="font-semibold text-emerald-700 tabular-nums whitespace-nowrap">{formatZAR(financials.gdvInclVatZAR)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Scale</span>
                          <span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            {dev.units?.length || 0} Units ({dev.totalBuildableAreaSqm} m²)
                          </span>
                        </div>
                        <div title="Profit on Cost (POC) margin">
                          <span className="text-[10px] text-slate-400 block">Est. Margin</span>
                          <span className={`text-sm font-extrabold tabular-nums whitespace-nowrap ${pocColor}`}>
                            {financials.pocPercent >= 0 ? `+${financials.pocPercent.toFixed(1)}%` : `${financials.pocPercent.toFixed(1)}%`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>

        {/* Centralized Financing Summary Banner */}
        <div
          data-sensitive="true"
          className="bg-slate-900 rounded-xl p-5 text-white border border-slate-800 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold tracking-tight">Funding & Capital Facility Status</h4>
              <p className="text-xs text-slate-300 mt-0.5">
                {funding.length} Active capital sources registered across private lenders, joint ventures, and angel investors.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-right">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">Active Private Debt</span>
              <span className="text-base font-bold text-white tabular-nums">{formatZAR(summary.totalPrivateFundingLiability)}</span>
            </div>
            <Link
              href="/funding"
              className="bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
            >
              Manage Ledger
            </Link>
          </div>
        </div>

        {/* Quick Edit Seed Capital Modal (Mobile Bottom-Sheet / Desktop Centered Dialog) */}
        {showEditSeedModal && (
          <div
            {...seedModalBackdropDismiss}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150 cursor-pointer"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={seedSheetDrag.sheetStyle}
              className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[88svh] sm:max-h-none overflow-y-auto cursor-default"
            >
              {/* Mobile Drag Indicator */}
              <BottomSheetHandle className="-mt-2.5 mb-1.5" {...seedSheetDrag.dragHandleProps} />
              <div
                {...seedSheetDrag.dragHandleProps}
                className="flex items-center justify-between pb-3 sm:pb-4 border-b border-slate-100 touch-none sm:touch-auto select-none sm:select-auto"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Adjust Liquid Cash Reserve</h3>
                    <p className="text-xs text-slate-500">Unallocated cash reserve for future deals</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowEditSeedModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="py-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Liquid Cash in Reserve (ZAR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">R</span>
                    <input
                      type="number"
                      name="liquidCashReserveZAR"
                      autoComplete="off"
                      min="0"
                      step="any"
                      value={seedAmount}
                      onChange={(e) => setSeedAmount(Number(e.target.value))}
                      className="w-full pl-8 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-bold text-lg focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
                      placeholder="650000"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
                    Note: Marking flipped projects or sold rental properties as completed will automatically credit 100% of their net sale cash proceeds into this liquid balance.
                  </p>
                </div>

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200/60 flex items-start gap-2.5 text-xs text-emerald-900">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Automatic Multi-Property Flow</p>
                    <p className="text-emerald-700 text-[11px] mt-0.5">
                      Current realized profits from closed exits: <span className="font-bold">{formatZAR(summary.totalRealizedFlipProfits)}</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  onClick={() => setShowEditSeedModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    updateLiquidReserve(Number(seedAmount));
                    setShowEditSeedModal(false);
                  }}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
                >
                  Save Reserve Balance
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
