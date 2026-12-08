'use client';

import React from 'react';
import { FlipProject } from '@/types';
import { FlipFinancialSummary } from '@/lib/calculations/flips';
import { formatZAR, formatPercent } from '@/lib/formatters';
import { Clock } from 'lucide-react';

export interface FlipOperationalMathBannerProps {
  flip: FlipProject;
  financials: FlipFinancialSummary;
  onUpdateTaxMode?: (mode: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax') => void;
  onOpenDelayMatrix?: () => void;
}

export function FlipOperationalMathBanner({
  flip,
  financials,
  onUpdateTaxMode,
  onOpenDelayMatrix,
}: FlipOperationalMathBannerProps) {
  const {
    effectiveRenoCostZAR,
    flipHoldingMonths,
    flipMonthlyHoldingCostZAR: flipMonthlyHoldingCost,
    totalHoldingCostZAR: totalHoldingCost,
    monthlySyndicateInterestZAR,
    totalSyndicateInterestZAR,
    totalMunicipalClearanceOutlayZAR: totalMunicipalClearanceOutlay,
    exitCommissionPercent,
    exitCommissionZAR,
    bondCancellationFeeZAR,
    earlyPenaltyZAR,
    totalExitLegalCostZAR,
    projectedNetProfitZAR: projectedNetProfit,
    projectedRoiPercent: projectedROI,
    taxEntityType: currentTaxMode,
    effectiveTaxRatePercent: effectiveTaxRate,
    estimatedTaxProvisionZAR: estimatedTaxProvision,
    netProfitAfterTaxZAR: netProfitAfterTax,
    afterTaxRoiPercent: afterTaxROI,
    totalSponsorItemsCount,
    sponsorRetailTotalZAR,
    totalRetailBOQZAR: totalRetailBOQ,
    totalActualCashBOQZAR: totalActualCashBOQ,
    totalSponsorSavingsZAR: totalSponsorSavings,
    isBuildToRent,
  } = financials;

  const hasBoqItems = (flip.boq?.length || 0) > 0;
  const sponsorSavingsBoqPct =
    totalRetailBOQ > 0 ? ((totalSponsorSavings / totalRetailBOQ) * 100).toFixed(0) : '0';
  const sponsorSavingsRetailPct =
    sponsorRetailTotalZAR > 0
      ? ((totalSponsorSavings / sponsorRetailTotalZAR) * 100).toFixed(0)
      : '0';
  const preTaxProfit = projectedNetProfit;
  const isAfterTaxPositive = netProfitAfterTax >= 0;
  const isPreTaxPositive = projectedNetProfit >= 0;

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 px-4 space-y-2.5 text-xs shadow-2xs">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap text-slate-700">
          <span className="font-bold text-slate-900">Operational Math:</span>
          <span>Exit {formatZAR(flip.targetExitPriceZAR)}</span>
          <span className="text-slate-400">−</span>
          <span>Acquisition ({formatZAR(flip.purchasePriceZAR + flip.acquisitionCostsZAR)})</span>
          <span className="text-slate-400">−</span>
          <span>
            {hasBoqItems ? 'BOQ Spend' : 'Master Budget'} ({formatZAR(effectiveRenoCostZAR)})
          </span>
          {totalMunicipalClearanceOutlay > 0 && (
            <>
              <span className="text-slate-400">−</span>
              <span className="font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded">
                Sec 118 Clearance ({formatZAR(totalMunicipalClearanceOutlay)})
              </span>
            </>
          )}
          <span className="text-slate-400">−</span>
          <span className="inline-flex items-center gap-1.5 font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded flex-wrap">
            <span>
              Holding ({flipHoldingMonths} mos × {formatZAR(flipMonthlyHoldingCost)}/mo = {formatZAR(totalHoldingCost)})
            </span>
            {onOpenDelayMatrix && (
              <button
                type="button"
                onClick={onOpenDelayMatrix}
                className="inline-flex items-center gap-1 text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 px-2 py-0.5 rounded transition-colors cursor-pointer shadow-2xs"
                title="Simulate Council / Transfer Delay Matrix (+30, +60, +90, +120 Days)"
              >
                <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                <span>Simulate Delay Matrix (+30–120d)</span>
              </button>
            )}
          </span>
          {totalSyndicateInterestZAR > 0 && (
            <>
              <span className="text-slate-400">−</span>
              <span
                className="font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded"
                title="Accrued private syndicate debt interest on disbursed tranches across the project duration"
              >
                Syndicate Interest ({flipHoldingMonths} mos × {formatZAR(monthlySyndicateInterestZAR)}/mo = {formatZAR(totalSyndicateInterestZAR)})
              </span>
            </>
          )}
          {exitCommissionZAR > 0 && (
            <>
              <span className="text-slate-400">−</span>
              <span className="font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded">
                Exit Comm {exitCommissionPercent}% ({formatZAR(exitCommissionZAR)})
              </span>
            </>
          )}
          {totalExitLegalCostZAR > 0 && (
            <>
              <span className="text-slate-400">−</span>
              <span
                className="font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded"
                title={`Bond Cancellation Fee: ${formatZAR(bondCancellationFeeZAR)}${earlyPenaltyZAR > 0 ? ` + 90-Day Early Penalty: ${formatZAR(earlyPenaltyZAR)}` : ''}`}
              >
                Exit Legal ({formatZAR(totalExitLegalCostZAR)})
              </span>
            </>
          )}
        </div>

        {/* Entity Tax Toggle (Pre-Tax / 27% Company / 45% Individual) */}
        {onUpdateTaxMode && (
          <div className="flex items-center gap-1.5 shrink-0 bg-white p-1 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase px-1">Entity Tax:</span>
            {(['Company (27%)', 'Individual (45%)', 'Pre-Tax'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateTaxMode(mode)}
                className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                  currentTaxMode === mode
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {mode === 'Company (27%)'
                  ? 'Company (27%)'
                  : mode === 'Individual (45%)'
                  ? 'Individual (45%)'
                  : 'Pre-Tax'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between pt-2 border-t border-slate-200 gap-2">
        {/* Sponsor / Barter Summary pill */}
        <div className="flex items-center gap-2 flex-wrap text-[11px]">
          {totalSponsorItemsCount > 0 ? (
            <div className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 bg-white border border-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-medium">
              <span className="whitespace-nowrap">
                Commercial Retail Value: <strong className="text-slate-900">{formatZAR(totalRetailBOQ)}</strong>
              </span>
              <span className="text-slate-400">•</span>
              <span className="whitespace-nowrap">
                Cash Outlay: <strong className="text-slate-900">{formatZAR(totalActualCashBOQ)}</strong>
              </span>
              <span className="text-slate-400">•</span>
              <span
                className="text-emerald-700 font-semibold whitespace-nowrap"
                title={`${sponsorSavingsRetailPct}% discount on sponsored items (${formatZAR(sponsorRetailTotalZAR)} retail)`}
              >
                Saved {formatZAR(totalSponsorSavings)} ({sponsorSavingsBoqPct}% of total BOQ • {sponsorSavingsRetailPct}% off sponsored)
              </span>
            </div>
          ) : (
            <span className="text-slate-500 text-[10px]">
              Pre-Tax Operational Profit: <strong>{formatZAR(preTaxProfit)}</strong> (
              {formatPercent(projectedROI)} Pre-Tax ROI)
            </span>
          )}
        </div>

        {/* Pre-Tax vs Post-Tax Result */}
        <div className="flex items-center gap-3 shrink-0 text-right">
          {effectiveTaxRate > 0 ? (
            <>
              <div className="text-[11px] text-slate-500">
                <span>
                  Pre-Tax: <strong>{formatZAR(preTaxProfit)}</strong>
                </span>
                <span className="text-slate-500 font-medium ml-1.5">
                  (-{formatZAR(estimatedTaxProvision)} tax)
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-medium mr-1.5 text-xs">
                  = Net Cash After {effectiveTaxRate}% Tax:
                </span>
                <strong className={`${isAfterTaxPositive ? 'text-emerald-700' : 'text-rose-700'} font-black text-sm`}>
                  {formatZAR(netProfitAfterTax)}
                </strong>
                <span
                  className={`ml-1 text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                    isAfterTaxPositive
                      ? 'text-emerald-800 bg-emerald-100 border-emerald-200'
                      : 'text-rose-800 bg-rose-100 border-rose-200'
                  }`}
                >
                  {formatPercent(afterTaxROI)} After-Tax
                </span>
              </div>
            </>
          ) : (
            <div>
              <span className="text-slate-500 font-medium mr-1.5 text-xs">
                {isBuildToRent ? '= Post-Build Equity Created (ARV − All-In Cost):' : '= Pre-Tax Net Profit:'}
              </span>
              <strong className={`${isPreTaxPositive ? 'text-emerald-700' : 'text-rose-700'} font-black text-sm`}>
                {formatZAR(projectedNetProfit)}
              </strong>
              <span
                className={`ml-1 text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                  isPreTaxPositive
                    ? 'text-emerald-800 bg-emerald-100 border-emerald-200'
                    : 'text-rose-800 bg-rose-100 border-rose-200'
                }`}
              >
                {isBuildToRent ? `${formatPercent(projectedROI)} Equity Gain (0% Sale Tax)` : `${formatPercent(projectedROI)} Pre-Tax`}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default FlipOperationalMathBanner;
