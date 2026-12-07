'use client';

import React from 'react';
import { RentalProperty } from '@/types';
import { formatZAR, formatPercent } from '@/lib/formatters';
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  Scale,
  Receipt,
  FileCheck2,
  Info,
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  calculatePortfolioActualsVsBudgetYtd,
  getSaTaxYearInfo,
} from '@/lib/calculations/rentals';

export { getSaTaxYearInfo };

interface ActualVsBudgetKpiStripProps {
  rentals: RentalProperty[];
  title?: string;
  showSubtitle?: boolean;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export default function ActualVsBudgetKpiStrip({
  rentals,
  title = 'Actuals YTD vs. Budget (SA Tax Year)',
  showSubtitle = true,
  collapsible = false,
  defaultCollapsed = false,
}: ActualVsBudgetKpiStripProps) {
  const [isCollapsed, setIsCollapsed] = React.useState(collapsible ? defaultCollapsed : false);
  const {
    taxYearInfo,
    elapsedMonths,
    budgetedGrossRentYTD,
    budgetedOpexYTD,
    budgetedNetCashflowYTD,
    effectiveActualRent,
    effectiveActualOpex,
    effectiveActualInterest,
    effectiveActualNet,
    resolvedMaintenanceYtdZAR,
    rentVarianceZAR,
    rentVariancePercent,
    opexVarianceZAR,
    opexVariancePercent,
    netVarianceZAR,
    currentTaxYearArrears,
    hasTransactions,
    hasExpenseTransactions,
    hasLoggedPaymentRecords,
    isOpexEstimated,
    isInterestEstimated,
    occupancy,
  } = React.useMemo(() => calculatePortfolioActualsVsBudgetYtd(rentals), [rentals]);

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
      {/* Header with SA Tax Year Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-slate-100 text-slate-600 border border-slate-200 shadow-2xs">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 tracking-tight">{title}</h3>
              <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full border border-slate-200 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {taxYearInfo.label}
              </span>
              <span className="text-[10px] font-medium bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                Month {elapsedMonths} of 12 YTD
              </span>
            </div>
            {showSubtitle && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                {hasTransactions
                  ? 'Audited Section 11(a) operating comparison between budgeted income/expenses and actual ledger transactions.'
                  : 'Section 11(a) Operational Overview comparing pro-rated annual budget against tracked revenue and expenses.'}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!hasTransactions && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 self-start sm:self-auto">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {hasLoggedPaymentRecords
                  ? `Derived from ${formatZAR(effectiveActualRent)} logged tenant payment records`
                  : currentTaxYearArrears > 0
                  ? `Adjusted for ${formatZAR(currentTaxYearArrears)} current tax year tenant arrears`
                  : 'Tracking against budgeted baseline (0 transactions logged for YTD)'}
              </span>
            </div>
          )}

          {collapsible && (
            <button
              type="button"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-colors cursor-pointer shrink-0"
            >
              {isCollapsed ? (
                <>
                  <span>Expand 5-Card Tax Audit</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>Collapse Audit</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Live Compact Performance Ribbon when Collapsed */}
      {collapsible && isCollapsed && (
        <div className="flex flex-wrap items-center gap-2 pt-1 animate-in fade-in duration-150">
          <span className="text-xs bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg text-slate-700 font-medium">
            Collected YTD: <strong className="text-slate-900 font-bold">{formatZAR(effectiveActualRent)}</strong> <span className={rentVariancePercent >= 100 ? 'text-emerald-700' : 'text-amber-700'}>({rentVariancePercent.toFixed(1)}% Pace)</span>
          </span>
          <span className="text-xs bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg text-slate-700 font-medium">
            Net YTD: <strong className={effectiveActualNet >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-600 font-bold'}>{formatZAR(effectiveActualNet)}</strong>
          </span>
          <span className="text-xs bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg text-slate-700 font-medium">
            Portfolio Occupancy YTD: <strong className="text-slate-900 font-bold">{formatPercent(occupancy.occupancyRatePercent)}</strong>
          </span>
          <span className="text-xs bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg text-emerald-800 font-medium">
            Sec 11(a) Rental Tax Shield: <strong className="font-bold">{formatZAR(effectiveActualInterest)}</strong>
          </span>
        </div>
      )}

      {/* 5-Column KPI Grid */}
      {!isCollapsed && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* 1. Gross Rental Income */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
              <span className="font-semibold uppercase tracking-wider">Collected Rent (Code 4210)</span>
              <Receipt className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-slate-900 tabular-nums">
              {formatZAR(effectiveActualRent)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center justify-between gap-1">
              <span>Budget YTD: <strong className="text-slate-700">{formatZAR(budgetedGrossRentYTD)}</strong></span>
              {!hasTransactions && !hasLoggedPaymentRecords && currentTaxYearArrears > 0 && (
                <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200" title="Active unpaid tenant arrears accrued in current tax year deducted from collected rent">
                  Tax Year Arrears: -{formatZAR(currentTaxYearArrears)}
                </span>
              )}
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex flex-col gap-0.5 text-[11px] min-w-0">
            <span className="text-[10px] text-slate-400 font-medium">Target Pace</span>
            <span className={`font-bold flex items-center gap-1 leading-tight tabular-nums ${rentVarianceZAR >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
              {rentVarianceZAR >= 0 ? <TrendingUp className="w-3 h-3 shrink-0" /> : <TrendingDown className="w-3 h-3 shrink-0" />}
              <span className="break-words">{formatPercent(rentVariancePercent)} ({rentVarianceZAR >= 0 ? '+' : ''}{formatZAR(rentVarianceZAR)})</span>
            </span>
          </div>
        </div>

        {/* 2. Operational Expense Burn */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
              <span className="font-semibold uppercase tracking-wider">Opex Burn (Levies, Rates, Fees)</span>
              <Scale className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <div className="text-lg font-black text-slate-900 tabular-nums">
              {formatZAR(effectiveActualOpex)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Budget YTD: <strong className="text-slate-700">{formatZAR(budgetedOpexYTD)}</strong>
              {!hasExpenseTransactions && resolvedMaintenanceYtdZAR > 0 && (
                <span className="block text-[10px] text-slate-500 mt-0.5">
                  Incl. {formatZAR(resolvedMaintenanceYtdZAR)} resolved maintenance
                </span>
              )}
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex flex-col gap-0.5 text-[11px] min-w-0">
            <span className="text-[10px] text-slate-400 font-medium">
              {isOpexEstimated ? 'Basis' : 'Burn Variance'}
            </span>
            {isOpexEstimated ? (
              <span className="font-semibold text-slate-600 leading-tight">Budgeted Est.</span>
            ) : (
              <span className={`font-bold flex items-center gap-1 leading-tight tabular-nums ${opexVarianceZAR <= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                {opexVarianceZAR <= 0 ? <TrendingDown className="w-3 h-3 shrink-0" /> : <TrendingUp className="w-3 h-3 shrink-0" />}
                <span className="break-words">{formatPercent(opexVariancePercent)} ({opexVarianceZAR <= 0 ? 'Under' : 'Over'} by {formatZAR(Math.abs(opexVarianceZAR))})</span>
              </span>
            )}
          </div>
        </div>

        {/* 3. Net Cash Flow YTD */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
              <span className="font-semibold uppercase tracking-wider">Net Cash Flow YTD</span>
              <TrendingUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <div className={`text-lg font-black tabular-nums ${effectiveActualNet >= 0 ? 'text-emerald-800' : 'text-rose-600'}`}>
              {formatZAR(effectiveActualNet)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Budget YTD: <strong className="text-slate-700">{formatZAR(budgetedNetCashflowYTD)}</strong>
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex flex-col gap-0.5 text-[11px] min-w-0">
            <span className="text-[10px] text-slate-400 font-medium">Net Variance</span>
            <span className={`font-bold leading-tight tabular-nums ${netVarianceZAR >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
              {netVarianceZAR >= 0 ? '+' : ''}{formatZAR(netVarianceZAR)} vs Budget
            </span>
          </div>
        </div>

        {/* 4. Section 11(a) Deductible Bond Interest */}
        <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-emerald-800 mb-1">
              <span className="font-semibold uppercase tracking-wider">Sec 11(a) Deductible Interest</span>
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </div>
            <div className="text-lg font-black text-emerald-950 tabular-nums">
              {formatZAR(effectiveActualInterest)}
            </div>
            <div className="text-[11px] text-emerald-700 mt-0.5" title="Bond interest is tax-deductible under SARS Section 11(a); capital repayments are strictly non-deductible.">
              Excludes bond capital repayments{isInterestEstimated ? ' • Budgeted Est.' : ''}
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-emerald-200/60 flex flex-col gap-0.5 text-[11px] text-emerald-800 min-w-0">
            <span className="text-[10px] font-medium text-emerald-700">Section 11(a) Interest</span>
            <span className="font-bold leading-tight">SARS Shield Active</span>
          </div>
        </div>

        {/* 5. Portfolio Occupancy Rate YTD */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
              <span className="font-semibold uppercase tracking-wider">Portfolio Occupancy YTD</span>
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <div
              className={`text-lg font-black tabular-nums ${
                occupancy.occupancyRatePercent >= occupancy.underwritingTargetPercent
                  ? 'text-slate-900'
                  : 'text-amber-700'
              }`}
            >
              {formatPercent(occupancy.occupancyRatePercent)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Target: <strong className="text-slate-700">{formatPercent(occupancy.underwritingTargetPercent)}</strong> • {occupancy.occupiedUnitMonths}/{occupancy.totalUnitMonths} unit-mo
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex flex-col gap-0.5 text-[11px] min-w-0">
            <span className="text-[10px] text-slate-400 font-medium">Occupancy Pace</span>
            <span
              className={`font-bold flex items-center gap-1 leading-tight tabular-nums ${
                occupancy.variancePercent >= 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {occupancy.variancePercent >= 0 ? (
                <TrendingUp className="w-3 h-3 shrink-0" />
              ) : (
                <TrendingDown className="w-3 h-3 shrink-0" />
              )}
              <span>
                {occupancy.variancePercent >= 0 ? '+' : ''}
                {occupancy.variancePercent.toFixed(1)}% vs Underwriting
              </span>
            </span>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
