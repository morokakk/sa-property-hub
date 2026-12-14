'use client';

import React, { useState } from 'react';
import { FlipProject } from '@/types';
import { FlipFinancialSummary } from '@/lib/calculations/flips';
import { formatZAR, formatPercent, formatDate } from '@/lib/formatters';

export interface FlipMetricsCardsProps {
  flip: FlipProject;
  financials: FlipFinancialSummary;
  onOpenDelayMatrix?: () => void;
}

export function FlipMetricsCards({
  flip,
  financials,
}: FlipMetricsCardsProps) {
  const [showHoldingBreakdown, setShowHoldingBreakdown] = useState(false);

  const {
    totalBOQBaselineZAR: boqBaselineTotal,
    effectiveRenoCostZAR,
    totalBOQVarianceZAR: totalBOQVariance,
    remainingContingencyBufferZAR,
    flipHoldingMonths,
    flipMonthlyHoldingCostZAR: flipMonthlyHoldingCost,
    totalHoldingCostZAR: totalHoldingCost,
    totalMunicipalClearanceOutlayZAR: totalMunicipalClearanceOutlay,
    projectedNetProfitZAR: projectedNetProfit,
    projectedRoiPercent: projectedROI,
    effectiveTaxRatePercent: effectiveTaxRate,
    netProfitAfterTaxZAR: netProfitAfterTax,
    afterTaxRoiPercent: afterTaxROI,
    numberOfUnits,
    rehabCostPerUnitZAR,
    allInCostPerUnitZAR,
    isBuildToRent,
  } = financials;
  const isMultiUnit = (numberOfUnits || 1) > 1;
  const hasBoqItems = (flip.boq?.length || 0) > 0;
  const isOverMasterBudget =
    (flip.baselineRenovationBudgetZAR || 0) > 0 &&
    effectiveRenoCostZAR > (flip.baselineRenovationBudgetZAR || 0);
  const displayedUpside = effectiveTaxRate > 0 ? netProfitAfterTax : projectedNetProfit;
  const isUpsidePositive = displayedUpside >= 0;

  return (
    <div data-sensitive="true" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
      {/* 1. Purchase & Costs */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-[112px]">
        <div>
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Purchase &amp; Costs</span>
          <div className="text-xl font-bold text-slate-900 tabular-nums tracking-tight mt-0.5">
            {formatZAR(flip.purchasePriceZAR + flip.acquisitionCostsZAR + totalMunicipalClearanceOutlay)}
          </div>
        </div>
        <div
          className="text-[11px] text-slate-500 mt-1 leading-tight"
          title={`Purchase Price: ${formatZAR(flip.purchasePriceZAR)} • Conveyancing & Duty: ${formatZAR(flip.acquisitionCostsZAR)}${totalMunicipalClearanceOutlay > 0 ? ` • Sec 118 RCC Outlay: ${formatZAR(totalMunicipalClearanceOutlay)}` : ''}${isMultiUnit ? ` • All-In Cost / Unit: ${formatZAR(allInCostPerUnitZAR)}` : ''}`}
        >
          <div>Acq &amp; Legal: {formatZAR(flip.purchasePriceZAR + flip.acquisitionCostsZAR, { compact: true })}</div>
          {isMultiUnit ? (
            <div className="text-[10px] font-semibold text-slate-600">
              All-In: {formatZAR(allInCostPerUnitZAR, { compact: true })} / unit ({numberOfUnits}u)
            </div>
          ) : (
            <div className="text-[10px] text-slate-400">
              {totalMunicipalClearanceOutlay > 0 ? `Sec 118: ${formatZAR(totalMunicipalClearanceOutlay, { compact: true })}` : 'Rates Clearance: R 0'}
            </div>
          )}
        </div>
      </div>

      {/* 2. Renovation Spend */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-[112px]">
        <div>
          <span
            className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider"
            title="Bill of Quantities (BOQ) renovation spend"
          >
            {hasBoqItems ? 'Renovation Spend' : 'Renovation Budget'}
          </span>
          <div className="text-xl font-bold text-slate-900 tabular-nums tracking-tight mt-0.5">
            {formatZAR(effectiveRenoCostZAR)}
          </div>
        </div>
        <div
          className="text-[11px] text-slate-500 mt-1 leading-tight"
          title={`Master Budget: ${formatZAR(flip.baselineRenovationBudgetZAR)} (${formatZAR(boqBaselineTotal)} allocated BOQ baseline • ${formatZAR(remainingContingencyBufferZAR)} remaining contingency buffer)${isMultiUnit ? ` • Build Cost / Unit: ${formatZAR(rehabCostPerUnitZAR)}` : ''}`}
        >
          <div>
            {hasBoqItems
              ? `BOQ Baseline: ${formatZAR(boqBaselineTotal, { compact: true })}`
              : 'No BOQ items logged yet'}
          </div>
          {isMultiUnit ? (
            <div className="text-[10px] text-slate-600 font-semibold">
              Build: {formatZAR(rehabCostPerUnitZAR, { compact: true })} / unit
            </div>
          ) : (
            <div
              className={`text-[10px] font-medium ${
                isOverMasterBudget
                  ? 'text-rose-600'
                  : remainingContingencyBufferZAR > 0
                  ? 'text-emerald-600'
                  : 'text-amber-700'
              }`}
            >
              {isOverMasterBudget
                ? 'Contingency Depleted'
                : `Contingency: ${formatZAR(remainingContingencyBufferZAR, { compact: true })} Buffer`}
            </div>
          )}
        </div>
      </div>

      {/* 3. Total Holding Cost Card (Expandable Itemization) */}
      <div
        id="flips-holding-cost"
        className="scroll-mt-20 bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-[112px] relative"
      >
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Holding Cost</span>
            <span className="text-[10px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded font-semibold border border-slate-200 tabular-nums">
              {flipHoldingMonths} Mos
            </span>
          </div>
          <div className="text-xl font-bold text-slate-900 tabular-nums tracking-tight mt-0.5">
            {formatZAR(totalHoldingCost)}
          </div>
        </div>

        <div className="mt-1 pt-1.5 border-t border-slate-100 flex items-center justify-between">
          <div className="text-[10px] text-slate-600 font-medium" title={`${formatZAR(flipMonthlyHoldingCost)}/mo carrying burn`}>
            <span>{formatZAR(flipMonthlyHoldingCost, { compact: true })}</span>
            <span className="ml-0.5 text-slate-400 font-normal">/mo</span> burn
          </div>
          <button
            type="button"
            onClick={() => setShowHoldingBreakdown((prev) => !prev)}
            className="text-[10px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer transition-colors shrink-0"
          >
            {showHoldingBreakdown ? '▲ Hide' : '▼ Breakdown'}
          </button>
        </div>

        {showHoldingBreakdown && (
          <div className="absolute left-0 right-0 top-full mt-1.5 z-20 space-y-1 text-[10px] text-slate-600 bg-white p-3 rounded-xl border border-slate-200 shadow-xl animate-in fade-in zoom-in-95 duration-100">
            <div className="font-bold text-slate-800 border-b border-slate-100 pb-1 mb-1.5">Monthly Carrying Burn Breakdown</div>
            <div className="flex justify-between">
              <span>Interim Bond:</span>
              <strong className="text-slate-800 font-semibold tabular-nums">{formatZAR(flip.monthlyBondPaymentZAR || 0)}/mo</strong>
            </div>
            <div className="flex justify-between">
              <span>{flip.propertyType === 'Freehold House' ? 'Levies (N/A):' : 'Body Corporate / HOA:'}</span>
              <strong className="text-slate-800 font-semibold">
                {flip.propertyType === 'Freehold House' ? 'R 0 (Freehold)' : `${formatZAR(flip.monthlyLeviesZAR || 0)}/mo`}
              </strong>
            </div>
            <div className="flex justify-between">
              <span>Rates &amp; Taxes:</span>
              <strong className="text-slate-800 font-semibold tabular-nums">{formatZAR(flip.monthlyRatesTaxesZAR || 0)}/mo</strong>
            </div>
            <div className="flex justify-between">
              <span>Security &amp; Other:</span>
              <strong className="text-slate-800 font-semibold tabular-nums">{formatZAR(flip.monthlyOtherHoldingCostZAR || 0)}/mo</strong>
            </div>
          </div>
        )}
      </div>

      {/* 4. Budget Variance */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-[112px]">
        <div>
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Budget Variance</span>
          <div
            className={`text-xl font-bold tabular-nums tracking-tight mt-0.5 ${
              totalBOQVariance <= 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {totalBOQVariance > 0 ? `+${formatZAR(totalBOQVariance)}` : formatZAR(totalBOQVariance)}
          </div>
        </div>
        <div
          className="text-[11px] text-slate-500 mt-1 leading-tight"
          title={`Net Trade Variance vs ${formatZAR(boqBaselineTotal)} BOQ Baseline: ${formatZAR(totalBOQVariance)}`}
        >
          <div>{totalBOQVariance <= 0 ? 'Under BOQ Baseline' : 'Over BOQ Baseline'}</div>
          <div
            className={`text-[10px] font-medium ${
              isOverMasterBudget
                ? 'text-rose-600'
                : remainingContingencyBufferZAR > 0
                ? 'text-emerald-600'
                : 'text-amber-700'
            }`}
          >
            {isOverMasterBudget
              ? 'Master Budget Exceeded'
              : `${formatZAR(remainingContingencyBufferZAR, { compact: true })} Buffer Remaining`}
          </div>
        </div>
      </div>

      {/* 5. Target Sale Price */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-[112px]">
        <div>
          <span
            className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider"
            title="Target Exit Valuation"
          >
            Target Sale Price
          </span>
          <div className="text-xl font-bold text-slate-900 tabular-nums tracking-tight mt-0.5">
            {formatZAR(flip.targetExitPriceZAR)}
          </div>
        </div>
        <div className="text-[11px] text-slate-500 mt-1 leading-tight">
          <div className="text-[10px] uppercase font-semibold text-slate-400">Target Date</div>
          <div className="font-medium text-slate-700">{formatDate(flip.targetCompletionDate)}</div>
        </div>
      </div>

      {/* 6. Projected Net Profit / Post-Build Equity Created */}
      <div className="bg-slate-900 text-white p-3.5 rounded-xl border border-slate-800 shadow-xs flex flex-col justify-between min-h-[112px]">
        <div>
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            {isBuildToRent ? 'Post-Build Equity Created' : 'Projected Net Profit'}
          </span>
          <div className={`text-xl font-bold tabular-nums tracking-tight mt-0.5 ${isUpsidePositive ? 'text-emerald-400' : 'text-rose-400'}`}>
            {formatZAR(displayedUpside)}
          </div>
        </div>
        <div className="text-[11px] text-slate-300 mt-1 font-semibold leading-tight flex items-center justify-between gap-1">
          <span>
            {isBuildToRent
              ? `${formatPercent(projectedROI)} Equity Gain`
              : `${effectiveTaxRate > 0 ? formatPercent(afterTaxROI) : formatPercent(projectedROI)} ${
                  effectiveTaxRate > 0 ? 'After-Tax ROI' : 'Net ROI'
                }`}
          </span>
          <span className="text-[10px] text-slate-300 font-medium bg-slate-800 border border-slate-700 px-1.5 py-0.5 rounded tabular-nums">
            {isBuildToRent
              ? 'Hold for Rent (0% Tax)'
              : effectiveTaxRate > 0
                ? `${effectiveTaxRate}% Tax`
                : 'Pre-Tax'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default FlipMetricsCards;
