'use client';

import React, { useState, useRef, useEffect } from 'react';
import { formatZAR, formatPercent } from '@/lib/formatters';
import { Plus, Check, ArrowDownCircle, ChevronUp, Coins, X } from 'lucide-react';
import { DealSource, DealStrategy } from '@/types';
import { useViewportDropdownPosition } from '@/hooks/useViewportDropdownPosition';

export interface AnalyzerStickyRibbonProps {
  strategy?: DealStrategy;
  dayOneCapitalRequired: number;
  builtInEquity: number;
  builtInEquityPercent: number;
  grossYield: number;
  netCapRate: number;
  monthlyNetCashFlow: number;
  netRoi?: number;
  dscr?: number | null;
  fiveYearIrrPercent?: number;
  projectedFlipProfit: number;
  projectedFlipROI: number;
  annualizedFlipROI?: number;
  monthlyHoldingBurnZAR?: number;
  brrrrPostRefiCashflowZAR?: number;
  brrrrEquityExtractedZAR?: number;
  brrrrCashLeftInDealZAR?: number;
  // Development Strategy Ribbon Props
  devTdcZAR?: number;
  devGdvInclVatZAR?: number;
  devNetProfitBeforeTaxZAR?: number;
  devPocPercent?: number;
  minDevPocHurdle?: number;
  devUnitsRequiredForDebtWipeout?: number;
  devIsSection13SexEligible?: boolean;
  devLandAndAcquisitionZAR?: number;
  devHardBuildCostZAR?: number;
  devContingencyZAR?: number;
  devSoftCostsZAR?: number;
  devTotalCarryingCostZAR?: number;
  devSeniorFacilityLimitZAR?: number;
  isEditing?: boolean;
  onSaveDeal: () => void;
  onScrollToResults?: () => void;
  // Itemized breakdown details for the popover
  cashDeposit?: number;
  transferDuty?: number;
  legalFees?: number;
  rehabCost?: number;
  auctioneerCommission?: number;
  municipalArrears?: number;
  source?: DealSource;
  evictionLegalCostZAR?: number;
}

export function AnalyzerStickyRibbon({
  strategy = 'Rental',
  dayOneCapitalRequired,
  builtInEquity,
  builtInEquityPercent,
  grossYield,
  netCapRate,
  monthlyNetCashFlow,
  netRoi = 0,
  dscr = null,
  fiveYearIrrPercent = 0,
  projectedFlipProfit,
  projectedFlipROI,
  annualizedFlipROI = 0,
  monthlyHoldingBurnZAR = 0,
  brrrrPostRefiCashflowZAR = 0,
  brrrrEquityExtractedZAR = 0,
  brrrrCashLeftInDealZAR = 0,
  devTdcZAR = 0,
  devGdvInclVatZAR = 0,
  devNetProfitBeforeTaxZAR = 0,
  devPocPercent = 0,
  minDevPocHurdle = 20.0,
  devUnitsRequiredForDebtWipeout = 0,
  devIsSection13SexEligible = false,
  devLandAndAcquisitionZAR,
  devHardBuildCostZAR,
  devContingencyZAR,
  devSoftCostsZAR,
  devTotalCarryingCostZAR,
  devSeniorFacilityLimitZAR,
  isEditing = false,
  onSaveDeal,
  onScrollToResults,
  cashDeposit,
  transferDuty,
  legalFees,
  rehabCost,
  auctioneerCommission,
  municipalArrears,
  source,
  evictionLegalCostZAR,
}: AnalyzerStickyRibbonProps) {
  const [showBreakdownPopover, setShowBreakdownPopover] = useState(false);
  const meetsDevPocHurdle = devPocPercent >= minDevPocHurdle;
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverPosition = useViewportDropdownPosition(popoverRef, showBreakdownPopover, {
    width: 320,
    smWidth: 384,
  });

  // Close breakdown popover on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setShowBreakdownPopover(false);
      }
    }
    if (showBreakdownPopover) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showBreakdownPopover]);

  const handleJumpToResults = () => {
    setShowBreakdownPopover(false);
    onScrollToResults?.();
  };

  return (
    <div className="fixed bottom-20 md:bottom-5 left-3 right-3 md:left-[calc(var(--sidebar-width,256px)+20px)] md:right-8 transition-[left] duration-200 ease-out z-30 bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/80 shadow-2xl px-3.5 sm:px-4 py-2.5 rounded-2xl animate-in fade-in slide-in-from-bottom-3 duration-200">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        {/* Metric Pills Strip */}
        <div className="flex items-center gap-2 overflow-x-auto text-xs flex-1 no-scrollbar">
          {/* Day-1 Cash / Developer Equity */}
          <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
            <span className="text-[10px] text-slate-400 block uppercase font-medium">
              {strategy === 'Development' ? 'Dev Equity Req.' : 'Day-1 Cash'}
            </span>
            <span className="font-bold text-white font-mono">{formatZAR(dayOneCapitalRequired)}</span>
          </div>

          {strategy === 'Development' ? (
            <>
              <div
                className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0"
                title="Total Development Cost (TDC)"
              >
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Total Build Cost</span>
                <span className="font-bold text-white font-mono">{formatZAR(devTdcZAR)}</span>
              </div>
              <div
                className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0"
                title="Completed Scheme Gross Development Value (GDV)"
              >
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Target Sale Value</span>
                <span className="font-bold text-emerald-400 font-mono">{formatZAR(devGdvInclVatZAR)}</span>
              </div>
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Net Dev Profit / POC</span>
                <span
                  className={`font-bold font-mono ${
                    devNetProfitBeforeTaxZAR < 0
                      ? 'text-rose-400'
                      : meetsDevPocHurdle
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                  }`}
                >
                  {formatZAR(devNetProfitBeforeTaxZAR)} ({formatPercent(devPocPercent)})
                </span>
              </div>
              <div
                className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0"
                title="Senior Debt Wipeout Breakeven / Tax"
              >
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Debt Payoff / Tax</span>
                <span className="font-bold text-white font-mono">
                  {devUnitsRequiredForDebtWipeout}u Breakeven{devIsSection13SexEligible ? ' • Sec 13sex ✓' : ''}
                </span>
              </div>
            </>
          ) : (
            <>
              {/* Built-in Equity */}
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Built-in Equity</span>
                <span className={`font-bold font-mono ${builtInEquity >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {formatZAR(builtInEquity)}
                  <span className="text-[10px] font-normal ml-1">
                    ({builtInEquityPercent >= 0 ? '+' : ''}{formatPercent(builtInEquityPercent)})
                  </span>
                </span>
              </div>

              {/* Yields */}
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Gross / Net Yield</span>
                <span className="font-bold text-emerald-400 font-mono">
                  {formatPercent(grossYield)} / {formatPercent(netCapRate)}
                </span>
              </div>
            </>
          )}

          {/* Strategy-Matched Primary KPIs */}
          {strategy === 'Rental' && (
            <>
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Net Cashflow / CoC</span>
                <span className={`font-bold font-mono ${monthlyNetCashFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  <span>{formatZAR(monthlyNetCashFlow)}</span>
                  <span className="ml-0.5 font-normal text-slate-400">/mo</span> ({formatPercent(netRoi)})
                </span>
              </div>
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                  {dscr === null ? 'DSCR / 5Y IRR' : 'DSCR / 5Y IRR'}
                </span>
                <span className="font-bold text-white font-mono">
                  {dscr === null ? 'N/A (Cash)' : `${dscr.toFixed(2)}x`} &bull; {formatPercent(fiveYearIrrPercent)} IRR
                </span>
              </div>
            </>
          )}

          {strategy === 'Flip' && (
            <>
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Monthly Burn</span>
                <span className="font-bold text-rose-400 font-mono">
                  <span>-{formatZAR(monthlyHoldingBurnZAR)}</span>
                  <span className="ml-0.5 font-normal text-slate-400">/mo</span>
                </span>
              </div>
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Flip Profit / ROI (Ann.)</span>
                <span className={`font-bold font-mono ${projectedFlipProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {formatZAR(projectedFlipProfit)} ({formatPercent(projectedFlipROI)} &bull; {formatPercent(annualizedFlipROI)}/yr)
                </span>
              </div>
            </>
          )}

          {strategy === 'BRRRR' && (
            <>
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Post-Refi Cashflow</span>
                <span className={`font-bold font-mono ${brrrrPostRefiCashflowZAR >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  <span>{formatZAR(brrrrPostRefiCashflowZAR)}</span>
                  <span className="ml-0.5 font-normal text-slate-400">/mo</span>
                </span>
              </div>
              <div className="bg-slate-800/90 border border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Cash Left / Extracted</span>
                <span className={`font-bold font-mono ${brrrrCashLeftInDealZAR === 0 ? 'text-emerald-400' : 'text-white'}`}>
                  {brrrrCashLeftInDealZAR === 0 ? 'R 0 (Infinite ROI)' : formatZAR(brrrrCashLeftInDealZAR)} &bull; +{formatZAR(brrrrEquityExtractedZAR)}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Action Buttons & Popover */}
        <div className="relative flex items-center gap-2 shrink-0 self-end lg:self-center" ref={popoverRef}>
          {/* Breakdown Popover */}
          {showBreakdownPopover && (
            <div
              style={popoverPosition.style}
              className={`absolute bottom-full ${popoverPosition.alignClass} mb-3 w-80 sm:w-96 max-w-[calc(100vw-2rem)] bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-700 p-4 z-50 animate-in fade-in zoom-in-95 duration-150`}
            >
              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-700">
                <div className="flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                    Day-1 Capital Breakdown
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBreakdownPopover(false)}
                  className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 text-xs cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Itemized Table */}
              <div className="space-y-1.5 text-xs">
                {strategy === 'Development' ? (
                  <>
                    {devLandAndAcquisitionZAR !== undefined && (
                      <div className="flex justify-between text-slate-300">
                        <span>Land &amp; Acquisition:</span>
                        <span className="font-semibold text-slate-200 font-mono">
                          {formatZAR(devLandAndAcquisitionZAR)}
                        </span>
                      </div>
                    )}
                    {(devHardBuildCostZAR !== undefined || devContingencyZAR !== undefined) && (
                      <div className="flex justify-between text-slate-300">
                        <span>Hard Build &amp; Contingency:</span>
                        <span className="font-semibold text-slate-200 font-mono">
                          {formatZAR((devHardBuildCostZAR ?? 0) + (devContingencyZAR ?? 0))}
                        </span>
                      </div>
                    )}
                    {devSoftCostsZAR !== undefined && (
                      <div className="flex justify-between text-slate-300">
                        <span>Professional &amp; Soft Costs:</span>
                        <span className="font-semibold text-slate-200 font-mono">
                          {formatZAR(devSoftCostsZAR)}
                        </span>
                      </div>
                    )}
                    {devTotalCarryingCostZAR !== undefined && (
                      <div className="flex justify-between text-slate-300">
                        <span>2-Stage Carrying &amp; Interest:</span>
                        <span className="font-semibold text-slate-200 font-mono">
                          {formatZAR(devTotalCarryingCostZAR)}
                        </span>
                      </div>
                    )}
                    {devSeniorFacilityLimitZAR !== undefined && devSeniorFacilityLimitZAR > 0 && (
                      <div className="flex justify-between text-emerald-300">
                        <span>Less: Senior Bank Facility:</span>
                        <span className="font-semibold font-mono">
                          -{formatZAR(devSeniorFacilityLimitZAR)}
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {cashDeposit !== undefined && (
                      <div className="flex justify-between text-slate-300">
                        <span>Cash Deposit:</span>
                        <span className="font-semibold text-emerald-400 font-mono">{formatZAR(cashDeposit)}</span>
                      </div>
                    )}
                    {transferDuty !== undefined && (
                      <div className="flex justify-between text-slate-300">
                        <span>SARS Transfer Duty:</span>
                        <span className="font-semibold text-slate-200 font-mono">{formatZAR(transferDuty)}</span>
                      </div>
                    )}
                    {legalFees !== undefined && (
                      <div className="flex justify-between text-slate-300">
                        <span>Legal &amp; Bond Fees:</span>
                        <span className="font-semibold text-slate-200 font-mono">{formatZAR(legalFees)}</span>
                      </div>
                    )}
                    {rehabCost !== undefined && (
                      <div className="flex justify-between text-slate-300">
                        <span>Renovation / Capex:</span>
                        <span className="font-semibold text-slate-200 font-mono">{formatZAR(rehabCost)}</span>
                      </div>
                    )}
                    {auctioneerCommission !== undefined && auctioneerCommission > 0 && (
                      <div className="flex justify-between text-amber-300">
                        <span>{source === 'Sheriff Auction' ? 'Sheriff Commission:' : 'Auctioneer Commission:'}</span>
                        <span className="font-semibold font-mono">{formatZAR(auctioneerCommission)}</span>
                      </div>
                    )}
                    {municipalArrears !== undefined && municipalArrears > 0 && (
                      <div className="flex justify-between text-rose-300">
                        <span>Rates &amp; Taxes Arrears:</span>
                        <span className="font-semibold font-mono">{formatZAR(municipalArrears)}</span>
                      </div>
                    )}
                    {evictionLegalCostZAR !== undefined && evictionLegalCostZAR > 0 && (
                      <div className="flex justify-between text-rose-300">
                        <span>PIE Act Eviction Reserve:</span>
                        <span className="font-semibold font-mono">{formatZAR(evictionLegalCostZAR)}</span>
                      </div>
                    )}
                  </>
                )}

                <div className="pt-2 mt-2 border-t border-slate-700 flex justify-between items-center font-bold">
                  <span className="text-white text-xs">
                    {strategy === 'Development' ? 'Total Developer Equity Required:' : 'Total Day-1 Capital Required:'}
                  </span>
                  <span className="text-emerald-400 font-mono text-sm">{formatZAR(dayOneCapitalRequired)}</span>
                </div>
              </div>

              {/* Jump Button */}
              {onScrollToResults && (
                <button
                  type="button"
                  onClick={handleJumpToResults}
                  className="w-full mt-3 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-600 rounded-lg py-2 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <ArrowDownCircle className="w-3.5 h-3.5 text-slate-400" />
                  <span>Jump to Full Results &amp; Projections ↓</span>
                </button>
              )}
            </div>
          )}

          {/* Breakdown Toggle Button */}
          <button
            type="button"
            onClick={() => {
              if (!showBreakdownPopover) {
                popoverPosition.updatePosition();
              }
              setShowBreakdownPopover((prev) => !prev);
            }}
            className={`text-[11px] px-2.5 py-1.5 rounded-lg border transition-colors flex items-center gap-1 cursor-pointer ${
              showBreakdownPopover
                ? 'bg-slate-700 text-white border-slate-500 shadow-inner'
                : 'text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border-slate-600'
            }`}
            title="Inspect itemized cost and capital breakdown"
          >
            <ArrowDownCircle className="w-3.5 h-3.5 text-slate-400" />
            <span>Breakdown ▾</span>
          </button>

          {/* Save / Update Deal Button */}
          <button
            type="button"
            onClick={onSaveDeal}
            className={`text-xs font-bold px-3.5 py-1.5 rounded-lg shadow-sm flex items-center gap-1.5 transition-all cursor-pointer ${
              isEditing
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {isEditing ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Update Deal</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Save Deal</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default AnalyzerStickyRibbon;
