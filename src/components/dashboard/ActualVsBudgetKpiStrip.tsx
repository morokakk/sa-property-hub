'use client';

import React from 'react';
import { RentalProperty } from '@/types';
import { formatZAR, formatPercent } from '@/lib/formatters';
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  Scale,
  Banknote,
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
  collapsible = true,
  defaultCollapsed = true,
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

  const shortTaxYear = `${taxYearInfo.startYear}/${String(taxYearInfo.endYear).slice(2)}`;

  if (collapsible && isCollapsed) {
    return (
      <div className="bg-white rounded-2xl px-4 py-3 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
            <Scale className="w-3.5 h-3.5" />
          </div>
          <span
            className="text-xs font-semibold text-slate-800 flex items-center gap-1.5 truncate"
            title={taxYearInfo.label}
          >
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">
              SA Tax Year {shortTaxYear} • Month {elapsedMonths} YTD
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-between md:justify-end">
          <div className="flex items-center gap-2 flex-wrap" data-sensitive="true">
            <span className="text-xs bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg text-slate-600 font-medium tabular-nums whitespace-nowrap">
              Rent Collected:{' '}
              <strong className="text-slate-900 font-bold">{formatZAR(effectiveActualRent)}</strong>
            </span>
            <span className="text-xs bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg text-slate-600 font-medium tabular-nums whitespace-nowrap">
              Occupancy:{' '}
              <strong className="text-slate-900 font-bold">
                {formatPercent(occupancy.occupancyRatePercent)}
              </strong>
            </span>
          </div>

          <button
            type="button"
            aria-expanded={false}
            onClick={() => setIsCollapsed(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <span>View Tax-Year Budget vs. Actuals</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
          </button>
        </div>
      </div>
    );
  }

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
              <span
                className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full border border-slate-200 flex items-center gap-1"
                title={taxYearInfo.label}
              >
                <Calendar className="w-3 h-3" />
                SA Tax Year {shortTaxYear} • Month {elapsedMonths} YTD
              </span>
            </div>
            {showSubtitle && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                {hasTransactions
                  ? 'Audited operating comparison between budgeted income/expenses and actual ledger transactions.'
                  : 'Operational overview comparing pro-rated tax-year budget against tracked revenue and expenses.'}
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
              aria-expanded={true}
              onClick={() => setIsCollapsed(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>Hide</span>
              <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
            </button>
          )}
        </div>
      </div>

      {/* 5-Column KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3" data-sensitive="true">
        {/* 1. Gross Rental Income */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div
              className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1"
              title="SARS Code 4210 — Gross rental income received year-to-date"
            >
              <span className="font-semibold uppercase tracking-wider">Rent Collected (YTD)</span>
              <Banknote className="w-3.5 h-3.5 text-slate-400 shrink-0" />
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

        {/* 2. Operating Costs */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div
              className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1"
              title="Levies, municipal rates, agency fees, insurance, and maintenance"
            >
              <span className="font-semibold uppercase tracking-wider">Operating Costs (YTD)</span>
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
              {isOpexEstimated ? 'Basis' : 'vs. Budget'}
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

        {/* 3. Net Cashflow YTD */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
              <span className="font-semibold uppercase tracking-wider">Net Cashflow (YTD)</span>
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

        {/* 4. Tax-Deductible Bond Interest */}
        <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-emerald-800 mb-1">
              <span className="font-semibold uppercase tracking-wider">Tax-Deductible Bond Interest</span>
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
            <span className="text-[10px] font-medium text-emerald-700">SARS Sec 11(a) Shield</span>
            <span className="font-bold leading-tight">Deductible Interest Active</span>
          </div>
        </div>

        {/* 5. Portfolio Occupancy Rate YTD */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 mb-1">
              <span className="font-semibold uppercase tracking-wider">Portfolio Occupancy (YTD)</span>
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
    </div>
  );
}
