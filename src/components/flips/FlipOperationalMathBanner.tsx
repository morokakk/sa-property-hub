'use client';

import React from 'react';
import { FlipProject } from '@/types';
import { FlipFinancialSummary } from '@/lib/calculations/flips';
import { formatZAR, formatPercent } from '@/lib/formatters';
import { Clock, ChevronDown, ChevronUp } from 'lucide-react';

export interface FlipOperationalMathBannerProps {
  flip: FlipProject;
  financials: FlipFinancialSummary;
  defaultExpanded?: boolean;
  onUpdateTaxMode?: (mode: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax') => void;
  onOpenDelayMatrix?: () => void;
}

export function FlipOperationalMathBanner({
  flip,
  financials,
  defaultExpanded = false,
  onUpdateTaxMode,
  onOpenDelayMatrix,
}: FlipOperationalMathBannerProps) {
  const [isMathExpanded, setIsMathExpanded] = React.useState(defaultExpanded);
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
    <div
      data-sensitive="true"
      className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs shadow-2xs space-y-2.5"
    >
      {/* Collapsed 1-Row Summary Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {effectiveTaxRate > 0 ? (
            <>
              <span className="text-slate-600 font-medium whitespace-nowrap">
                Pre-Tax <strong className="text-slate-900 tabular-nums">{formatZAR(preTaxProfit)}</strong>
              </span>
              <span className="text-slate-400" aria-hidden="true">→</span>
              <span className="inline-flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-600 font-medium">Net Profit</span>
                <strong
                  className={`font-black text-sm tabular-nums whitespace-nowrap ${
                    isAfterTaxPositive ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatZAR(netProfitAfterTax)}
                </strong>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border tabular-nums whitespace-nowrap ${
                    isAfterTaxPositive
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                      : 'text-rose-800 bg-rose-50 border-rose-200'
                  }`}
                >
                  {formatPercent(afterTaxROI)} After-Tax
                </span>
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 flex-wrap">
              <span className="text-slate-600 font-medium">
                {isBuildToRent ? 'Post-Build Equity' : 'Pre-Tax Profit'}
              </span>
              <strong
                className={`font-black text-sm tabular-nums whitespace-nowrap ${
                  isPreTaxPositive ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatZAR(projectedNetProfit)}
              </strong>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border tabular-nums whitespace-nowrap ${
                  isPreTaxPositive
                    ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                    : 'text-rose-800 bg-rose-50 border-rose-200'
                }`}
              >
                {isBuildToRent ? `${formatPercent(projectedROI)} Equity Gain` : `${formatPercent(projectedROI)} Pre-Tax`}
              </span>
            </span>
          )}

          {totalSponsorSavings > 0 && (
            <span
              className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full whitespace-nowrap tabular-nums"
              title={`${sponsorSavingsRetailPct}% discount on sponsored items (${formatZAR(sponsorRetailTotalZAR)} retail)`}
            >
              Saved {formatZAR(totalSponsorSavings)}
            </span>
          )}
        </div>

        {/* Right Controls: Tax Entity Toggle + Simulate Delay + Show/Hide Math */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {onUpdateTaxMode && (
            <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs">
              <span className="text-[10px] font-bold text-slate-500 uppercase px-1.5">Tax Entity:</span>
              {(['Company (27%)', 'Individual (45%)', 'Pre-Tax'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateTaxMode(mode)}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer whitespace-nowrap ${
                    currentTaxMode === mode
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}

          {onOpenDelayMatrix && (
            <button
              type="button"
              onClick={onOpenDelayMatrix}
              className="inline-flex items-center gap-1 text-[11px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
              title="Simulate Council / Transfer Delay Matrix (+30, +60, +90, +120 Days)"
            >
              <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
              <span>Simulate Delay</span>
            </button>
          )}

          <button
            type="button"
            aria-expanded={isMathExpanded}
            onClick={() => setIsMathExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
          >
            <span>{isMathExpanded ? 'Hide Math' : 'Show Math'}</span>
            {isMathExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Deduction Equation & Sponsor Barter Breakdown */}
      {isMathExpanded && (
        <div className="pt-2.5 border-t border-slate-200 space-y-2 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 flex-wrap text-slate-700">
            <span className="font-bold text-slate-900">Profit Math:</span>
            <span>Exit {formatZAR(flip.targetExitPriceZAR)}</span>
            <span className="text-slate-400">−</span>
            <span>Acquisition ({formatZAR(flip.purchasePriceZAR + flip.acquisitionCostsZAR)})</span>
            <span className="text-slate-400">−</span>
            <span>
              {hasBoqItems ? 'Renovation Spend' : 'Master Budget'} ({formatZAR(effectiveRenoCostZAR)})
            </span>
            {totalMunicipalClearanceOutlay > 0 && (
              <>
                <span className="text-slate-400">−</span>
                <span
                  className="font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded"
                  title="Section 118 Municipal Rates Clearance outlay"
                >
                  Municipal Clearance ({formatZAR(totalMunicipalClearanceOutlay)})
                </span>
              </>
            )}
            <span className="text-slate-400">−</span>
            <span className="font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded">
              Holding ({flipHoldingMonths} mos × {formatZAR(flipMonthlyHoldingCost)}/mo = {formatZAR(totalHoldingCost)})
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
            {effectiveTaxRate > 0 && (
              <>
                <span className="text-slate-400">−</span>
                <span className="font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded">
                  Est. Tax ({effectiveTaxRate}% = {formatZAR(estimatedTaxProvision)})
                </span>
              </>
            )}
          </div>

          {totalSponsorItemsCount > 0 && (
            <div className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 bg-white border border-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-medium text-[11px]">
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
          )}
        </div>
      )}
    </div>
  );
}

export default FlipOperationalMathBanner;
