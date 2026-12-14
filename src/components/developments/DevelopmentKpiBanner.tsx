'use client';

import React, { useState } from 'react';
import { DevelopmentProject } from '@/types';
import { DevelopmentFinancialSummary } from '@/lib/calculations/developments';
import { formatZAR, formatPercent } from '@/lib/formatters';
import {
  Coins,
  TrendingUp,
  Building2,
  Hammer,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Scale,
} from 'lucide-react';

export interface DevelopmentKpiBannerProps {
  development: DevelopmentProject;
  financials: DevelopmentFinancialSummary;
  showAfterTax?: boolean;
  onToggleAfterTax?: () => void;
}

export function DevelopmentKpiBanner({
  development,
  financials,
  showAfterTax: propShowAfterTax,
  onToggleAfterTax: propOnToggleAfterTax,
}: DevelopmentKpiBannerProps) {
  const [internalAfterTax, setInternalAfterTax] = useState(false);
  const isAfterTax = propShowAfterTax !== undefined ? propShowAfterTax : internalAfterTax;
  const toggleAfterTax = propOnToggleAfterTax || (() => setInternalAfterTax((prev) => !prev));

  // Profit on Cost headline polarity (strictly Rose when negative; neutral slate otherwise)
  const activePoc = isAfterTax ? financials.afterTaxPocPercent : financials.pocPercent;
  const isNegativePoc = activePoc < 0;

  // Hard Build Rate actual spend per m2
  const actualSpendPerSqm = financials.actualBoqSpendPerSqmZAR;

  // Pre-sales hurdle progress
  const hurdleProgressRatio = financials.preSalesHurdleProgressRatioPercent;

  // Wipeout coverage ratio
  const wipeoutCoveragePercent = financials.debtFacilityRepaidPercent;

  // Hybrid Split-Exit Section 13sex availability inside scheme
  const availableUnitsInSchemeCount = (development.units || []).filter(
    (u) => u.status === 'Available'
  ).length;

  return (
    <div
      data-testid="development-kpi-banner"
      data-sensitive="true"
      className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-4"
    >
      {/* 1. Total Development Cost (TDC) */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-slate-500 mb-1 gap-1">
          <span
            className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider leading-tight"
            title="Total Development Cost (TDC)"
          >
            Total Build Cost
          </span>
          <Coins className="w-4 h-4 text-slate-400 shrink-0" />
        </div>
        <div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight">
            {formatZAR(financials.tdcZAR)}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <span className="text-[11px] font-medium bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200 tabular-nums">
              {formatZAR(financials.tdcPerSqmZAR)}/m²
            </span>
            <span className="text-[11px] font-medium bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200 tabular-nums">
              {formatZAR(financials.tdcPerUnitZAR)}/unit
            </span>
          </div>
        </div>
      </div>

      {/* 2. Gross Development Value (GDV) */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-slate-500 mb-1 gap-1">
          <span
            className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider leading-tight"
            title="Gross Development Value (GDV)"
          >
            Target Sale Value
          </span>
          <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
        </div>
        <div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight">
            {formatZAR(financials.gdvInclVatZAR)}
          </div>
          <div className="mt-2">
            {development.isVatRegisteredDeveloper ? (
              <span className="text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-slate-500 shrink-0" />
                <span>15% VAT • R0 Buyer Duty</span>
              </span>
            ) : (
              <span className="text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-full">
                Direct / Non-VAT
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. Profit on Cost (POC %) */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-slate-500 mb-1 gap-1">
          <span
            className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider leading-tight"
            title="Profit on Cost (POC)"
          >
            Est. Margin (POC)
          </span>
          <TrendingUp className="w-4 h-4 text-slate-400 shrink-0" />
        </div>
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <span
              className={`text-lg sm:text-xl font-extrabold tracking-tight tabular-nums leading-tight ${
                isNegativePoc ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {formatPercent(activePoc)}
            </span>
            <span className="text-[11px] sm:text-xs font-semibold px-1.5 py-0.5 rounded border bg-slate-100 text-slate-600 border-slate-200 whitespace-nowrap">
              {isAfterTax ? 'After Tax' : 'Pre-Tax'}
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {isAfterTax
              ? formatZAR(financials.netProfitAfterTaxZAR)
              : formatZAR(financials.netProfitBeforeTaxZAR)}
          </div>
          <div className="mt-2">
            <button
              type="button"
              onClick={toggleAfterTax}
              aria-label="Toggle 27% Corporate Tax"
              className="text-[10px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded border border-slate-300 transition-colors cursor-pointer"
            >
              {isAfterTax ? 'Switch to Pre-Tax' : 'Apply 27% Tax'}
            </button>
          </div>
        </div>
      </div>

      {/* 4. Hard Build Rate */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-slate-500 mb-1 gap-1">
          <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider leading-tight">Hard Build Rate</span>
          <Hammer className="w-4 h-4 text-slate-400 shrink-0" />
        </div>
        <div>
          <div className="text-sm sm:text-base font-bold text-slate-900 tabular-nums leading-tight">
            {formatZAR(development.budgetedHardCostPerSqmZAR)}/m²
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Actual BOQ:{' '}
            <span className="font-semibold text-slate-800">
              {actualSpendPerSqm > 0 ? `${formatZAR(actualSpendPerSqm)}/m²` : 'R 0/m²'}
            </span>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
            Spend: {formatZAR(financials.actualBoqSpendZAR)} / {formatZAR(financials.budgetedHardBuildCostZAR)}
          </div>
        </div>
      </div>

      {/* 5. Pre-Sales Hurdle & Debt Wipeout */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-slate-500 mb-1 gap-1">
          <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider leading-tight">Pre-Sales & Debt</span>
          {financials.isPreSalesHurdleMet ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
          )}
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs mb-1">
            <span className="font-semibold text-slate-800 tabular-nums">
              {`${financials.preSoldUnitsCount}/${financials.totalUnitsCount} Units`}
            </span>
            <span
              className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                financials.isPreSalesHurdleMet
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {financials.isPreSalesHurdleMet ? (
                <span className="inline-flex items-center gap-1">
                  <span>Hurdle Met</span>
                  <CheckCircle2 className="w-3 h-3 text-emerald-700 inline" />
                </span>
              ) : (
                'Pending'
              )}
            </span>
          </div>
          {/* Hurdle progress bar */}
          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                financials.isPreSalesHurdleMet ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              style={{ width: `${hurdleProgressRatio}%` }}
            />
          </div>
          <div className="text-[10px] text-slate-500 mt-1.5 flex justify-between gap-1 tabular-nums">
            <span>Pre-sold: {formatPercent(financials.preSoldGdvPercent)}</span>
            <span>Target: {formatPercent(development.preSalesHurdlePercent)}</span>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
            Wipeout: {financials.unitsRequiredForDebtWipeout} units required
          </div>
        </div>
      </div>

      {/* 6. Hybrid Split-Exit Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-slate-500 mb-1 gap-1">
          <span
            className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider leading-tight"
            title="Hybrid Split-Exit: Sold vs. Retained for Rental"
          >
            Sales vs. Kept Units
          </span>
          <Scale className="w-4 h-4 text-slate-400 shrink-0" />
        </div>
        <div>
          <div className="text-xs font-bold text-slate-900 tabular-nums">
            {`${financials.unitsSoldAndTransferredCount} Sold • ${financials.unitsRetainedCount} Retained`}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Rent:{' '}
            <span className="font-semibold text-slate-800">
              <span>{formatZAR(financials.retainedMonthlyGrossRentZAR)}</span>
              <span className="ml-0.5 font-normal text-slate-400">/mo</span>
            </span>
          </div>
          <div className="mt-2">
            {financials.isSection13SexEligible ? (
              <span className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded-full inline-flex items-center">
                <span>Section 13sex Active</span>
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 tabular-nums">
                {financials.unitsRetainedCount >= 5
                  ? 'Eligible for Sec 13sex'
                  : availableUnitsInSchemeCount === 0
                  ? `${financials.unitsRetainedCount} Retained • Need ${financials.unitsNeededForSection13Sex} more ${financials.unitsNeededForSection13Sex === 1 ? 'unit' : 'units'} portfolio-wide for Sec 13sex`
                  : `${financials.unitsNeededForSection13Sex} more for Sec 13sex`}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
