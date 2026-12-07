'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Columns3,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { DealStrategy, ReturnTermType } from '@/types';
import { formatPercent, formatZAR } from '@/lib/formatters';
import {
  CapitalStackSplitResult,
  ComparedFundingStructureRow,
  DrawdownMode,
  FundingPositionMode,
  FundingPresetOption,
  OptimalFundingRecommendation,
  ProposalStressMatrixResult,
} from '@/lib/calculations/proposalIntelligence';

export interface FacilityStructurerPanelProps {
  pitchStrategy: DealStrategy;
  isDevelopmentDeal: boolean;
  devSummary?: {
    netProfitBeforeTaxZAR: number;
    pocPercent: number;
  };
  fundingRecommendation: OptimalFundingRecommendation;
  capitalStackSplit: CapitalStackSplitResult;
  stressMatrix: ProposalStressMatrixResult | null;
  comparedStructures: ComparedFundingStructureRow[];
  capitalRequested: number;
  fundingOfferType: ReturnTermType;
  offeredRate: number;
  fundingPosition: FundingPositionMode;
  detectedSeniorDebtZAR: number;
  effectiveSeniorDebtZAR: number;
  facilityTermMonths: number;
  drawdownMode: DrawdownMode;
  onFundingPositionChange: (position: FundingPositionMode) => void;
  onFacilityTermMonthsChange: (months: number) => void;
  onDrawdownModeChange: (mode: DrawdownMode) => void;
  onApplyPreset: (preset: FundingPresetOption) => void;
}

const HEALTH_BAND_STYLES: Record<
  CapitalStackSplitResult['healthBand'],
  { label: string; className: string }
> = {
  healthy: {
    label: 'Healthy Stack',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  watch: {
    label: 'Watch / Tight',
    className: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  deficit: {
    label: 'Deficit / Breach',
    className: 'bg-rose-100 text-rose-800 border-rose-300',
  },
};

const QUICK_TERM_OPTIONS = [6, 12, 18, 24, 36] as const;

function matchesOption(
  option: FundingPresetOption,
  capitalRequested: number,
  fundingOfferType: ReturnTermType,
  offeredRate: number,
  drawdownMode: DrawdownMode
): boolean {
  const activeUtil = drawdownMode === 'phased_scurve' ? 0.6 : 1.0;
  const optionUtil = option.drawdownUtilizationFactor ?? 1.0;
  return (
    fundingOfferType === option.returnStructure &&
    Math.abs(capitalRequested - option.capitalRequestedZAR) < 1000 &&
    Math.abs(offeredRate - option.offeredRatePercent) < 0.01 &&
    Math.abs(activeUtil - optionUtil) < 0.05
  );
}

export function FacilityStructurerPanel({
  pitchStrategy,
  isDevelopmentDeal,
  devSummary,
  fundingRecommendation,
  capitalStackSplit,
  stressMatrix,
  comparedStructures,
  capitalRequested,
  fundingOfferType,
  offeredRate,
  fundingPosition,
  detectedSeniorDebtZAR,
  effectiveSeniorDebtZAR,
  facilityTermMonths,
  drawdownMode,
  onFundingPositionChange,
  onFacilityTermMonthsChange,
  onDrawdownModeChange,
  onApplyPreset,
}: FacilityStructurerPanelProps) {
  const [showCompareTable, setShowCompareTable] = useState(false);

  const isRecommendedActive = matchesOption(
    fundingRecommendation.recommended,
    capitalRequested,
    fundingOfferType,
    offeredRate,
    drawdownMode
  );

  const healthMeta = HEALTH_BAND_STYLES[capitalStackSplit.healthBand];
  const isDevContext = isDevelopmentDeal || pitchStrategy === 'Development';
  const showDevPoc = isDevelopmentDeal && Boolean(devSummary);

  const sponsorCardValue = showDevPoc
    ? devSummary!.netProfitBeforeTaxZAR
    : pitchStrategy === 'Rental'
    ? capitalStackSplit.sponsorNetMonthlyCashflowZAR
    : capitalStackSplit.sponsorNetProfitFlipZAR;

  return (
    <div className="pt-3 border-t border-slate-100 space-y-3">
      {/* Header, Optimal Button & Presets */}
      <div className="flex flex-col gap-2.5 bg-slate-50/90 border border-slate-200/80 rounded-lg p-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              Intelligent Facility Structurer
            </span>

            <span
              data-testid="facility-health-band"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${healthMeta.className}`}
            >
              <ShieldCheck className="w-3 h-3 shrink-0" />
              {healthMeta.label}
            </span>

            <button
              type="button"
              data-testid="auto-structure-terms-btn"
              onClick={() => onApplyPreset(fundingRecommendation.recommended)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold shadow-2xs transition-colors cursor-pointer ${
                isRecommendedActive
                  ? 'bg-emerald-700 text-white ring-2 ring-emerald-400/70'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
              title={fundingRecommendation.recommended.rationale}
            >
              {isRecommendedActive ? (
                <Check className="w-3 h-3 shrink-0" />
              ) : (
                <SlidersHorizontal className="w-3 h-3 shrink-0" />
              )}
              <span>
                {isRecommendedActive
                  ? `Optimal Active (${fundingRecommendation.recommended.label})`
                  : 'Auto-Structure Optimal Terms'}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-1">
              {fundingRecommendation.presets.map((preset) => {
                const isActivePreset = matchesOption(
                  preset,
                  capitalRequested,
                  fundingOfferType,
                  offeredRate,
                  drawdownMode
                );
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`funding-preset-${preset.id}`}
                    onClick={() => onApplyPreset(preset)}
                    title={preset.rationale}
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors cursor-pointer ${
                      isActivePreset
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            data-testid="compare-structures-toggle"
            onClick={() => setShowCompareTable((prev) => !prev)}
            className="self-start lg:self-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <Columns3 className="w-3.5 h-3.5 text-slate-600" />
            <span>{showCompareTable ? 'Hide Comparison' : 'Compare Structures'}</span>
          </button>
        </div>

        {/* Controls Strip: Funding Position, Facility Term, Drawdown Mode */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200/80 text-[11px]">
          {/* Funding Position Toggle */}
          <div className="flex flex-wrap items-center gap-1.5" data-testid="funding-position-toggle">
            <span className="font-semibold text-slate-600 inline-flex items-center gap-1">
              <Layers className="w-3 h-3 text-slate-400" />
              Position:
            </span>
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => onFundingPositionChange('first_charge')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                  fundingPosition === 'first_charge'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1st-Charge (R 0 Senior)
              </button>
              <button
                type="button"
                disabled={detectedSeniorDebtZAR <= 0}
                onClick={() => onFundingPositionChange('second_charge')}
                title={
                  detectedSeniorDebtZAR > 0
                    ? `Layer behind ${formatZAR(detectedSeniorDebtZAR)} existing senior debt`
                    : 'No existing senior bank bond or facility detected on this deal'
                }
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                  detectedSeniorDebtZAR <= 0
                    ? 'text-slate-400 cursor-not-allowed'
                    : fundingPosition === 'second_charge'
                    ? 'bg-slate-900 text-white cursor-pointer'
                    : 'text-slate-600 hover:text-slate-900 cursor-pointer'
                }`}
              >
                2nd-Charge / Mezz
                {detectedSeniorDebtZAR > 0 ? ` (+${formatZAR(detectedSeniorDebtZAR)})` : ''}
              </button>
            </div>
          </div>

          {/* Facility Term Selector */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="font-semibold text-slate-600">Term:</span>
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
              {QUICK_TERM_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onFacilityTermMonthsChange(m)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                    facilityTermMonths === m
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
            <input
              type="number"
              data-testid="facility-term-input"
              min={1}
              max={360}
              value={facilityTermMonths}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  onFacilityTermMonthsChange(Math.round(parsed));
                }
              }}
              aria-label="Facility term in months"
              className="w-12 px-1.5 py-0.5 border border-slate-300 rounded text-[10px] font-bold text-slate-900 bg-white text-center"
            />
            <span className="text-[10px] text-slate-500">mo</span>
          </div>

          {/* Drawdown Mode Toggle */}
          <div className="flex flex-wrap items-center gap-1.5" data-testid="drawdown-mode-toggle">
            <span className="font-semibold text-slate-600">Drawdown:</span>
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => onDrawdownModeChange('lump_sum')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                  drawdownMode === 'lump_sum'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lump Sum (100%)
              </button>
              <button
                type="button"
                onClick={() => onDrawdownModeChange('phased_scurve')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                  drawdownMode === 'phased_scurve'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Phased S-Curve (60%)
              </button>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-600 leading-snug">
          <strong className="text-slate-800">Underwriting Recommendation:</strong>{' '}
          {fundingRecommendation.recommended.rationale}
        </p>
      </div>

      {/* Collapsible Side-by-Side Structure Comparison Table */}
      {showCompareTable && comparedStructures.length > 0 && (
        <div
          data-testid="compare-structures-table"
          className="rounded-lg border border-slate-200 bg-white overflow-x-auto"
        >
          <table className="w-full text-left border-collapse text-[11px] min-w-[640px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600">
                <th className="py-2 px-3 font-bold">Structure</th>
                <th className="py-2 px-3 font-bold text-right">Facility Size</th>
                <th className="py-2 px-3 font-bold text-right">Rate / Terms</th>
                <th className="py-2 px-3 font-bold text-right">Lender Payout</th>
                <th className="py-2 px-3 font-bold text-right">
                  {pitchStrategy === 'Rental' ? 'Sponsor Cashflow' : 'Sponsor Margin'}
                </th>
                <th className="py-2 px-3 font-bold text-right">Exit LTV</th>
                <th className="py-2 px-3 font-bold text-right">Break-Even Cushion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparedStructures.map((row) => {
                const isRowActive = matchesOption(
                  row.option,
                  capitalRequested,
                  fundingOfferType,
                  offeredRate,
                  drawdownMode
                );
                const rowMargin =
                  pitchStrategy === 'Rental'
                    ? row.split.sponsorNetMonthlyCashflowZAR
                    : row.split.sponsorNetProfitFlipZAR;
                return (
                  <tr
                    key={`${row.option.id}-${row.option.returnStructure}-${row.option.offeredRatePercent}`}
                    onClick={() => onApplyPreset(row.option)}
                    className={`transition-colors cursor-pointer ${
                      isRowActive
                        ? 'bg-emerald-50/70 hover:bg-emerald-50'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-3 font-semibold text-slate-900">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.option.label}</span>
                        {row.isRecommended && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                            Recommended
                          </span>
                        )}
                        {isRowActive && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-bold">
                            Active
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatZAR(row.option.capitalRequestedZAR)}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-700">
                      {row.option.offeredRatePercent}%{' '}
                      {row.option.returnStructure === 'Equity Profit Split' ? 'Profit' : 'p.a.'}
                      {row.split.drawdownUtilizationFactor < 1
                        ? ` (${Math.round(row.split.drawdownUtilizationFactor * 100)}% util)`
                        : ''}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-800">
                      {formatZAR(row.split.lenderTotalPayoutZAR)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-semibold ${
                        rowMargin >= 0 ? 'text-slate-900' : 'text-rose-700'
                      }`}
                    >
                      {pitchStrategy === 'Rental'
                        ? `${formatZAR(rowMargin)}/mo`
                        : formatZAR(rowMargin)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-700">
                      {formatPercent(row.split.loanToExitValuePercent)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-700">
                      {row.stress.principalSafetyMarginPercent > 0
                        ? `${formatPercent(row.stress.principalSafetyMarginPercent)} buffer`
                        : `${formatPercent(row.stress.principalSafetyMarginPercent)}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Live Lender vs. Sponsor Economics & Coverage Strip */}
      <div
        data-testid="lender-sponsor-split-strip"
        data-sensitive="true"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs"
      >
        <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold uppercase text-emerald-800 block">
              Lender Total Payout
            </span>
            <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded">
              {capitalStackSplit.effectiveTermMonths} mo •{' '}
              {capitalStackSplit.drawdownUtilizationFactor < 1
                ? `${Math.round(capitalStackSplit.drawdownUtilizationFactor * 100)}% S-Curve`
                : '100% Day-1'}
            </span>
          </div>
          <span className="text-sm font-extrabold text-emerald-950 font-mono block mt-0.5">
            {formatZAR(capitalStackSplit.lenderTotalPayoutZAR)}
          </span>
          <span className="text-[10px] text-emerald-700">
            +{formatZAR(capitalStackSplit.lenderReturnZAR)} return (
            {capitalStackSplit.lenderCoverageRatio}x coverage)
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-600 block">
            {isDevContext
              ? 'Sponsor Pre-Tax Margin'
              : pitchStrategy === 'Flip' || pitchStrategy === 'BRRRR'
              ? 'Sponsor Net Take-Home'
              : 'Sponsor Monthly Cashflow'}
          </span>
          <span
            className={`text-sm font-extrabold font-mono block mt-0.5 ${
              sponsorCardValue >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {showDevPoc
              ? formatZAR(devSummary!.netProfitBeforeTaxZAR)
              : pitchStrategy === 'Rental'
              ? `${formatZAR(capitalStackSplit.sponsorNetMonthlyCashflowZAR)}/mo`
              : formatZAR(capitalStackSplit.sponsorNetProfitFlipZAR)}
          </span>
          <span className="text-[10px] text-slate-500">
            {showDevPoc
              ? `POC: ${devSummary!.pocPercent.toFixed(1)}% • Realizable exit net of VAT`
              : pitchStrategy === 'Rental'
              ? `After ${formatZAR(capitalStackSplit.monthlyLenderServiceZAR)}/mo facility service`
              : `After ${formatZAR(capitalStackSplit.lenderReturnZAR)} lender return`}
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-600 block">
            Sponsor Co-Investment
          </span>
          <span className="text-sm font-extrabold text-slate-900 font-mono block mt-0.5">
            {formatZAR(capitalStackSplit.sponsorCoInvestmentZAR)}
          </span>
          <span className="text-[10px] text-slate-500">
            Facility LTC: {formatPercent(capitalStackSplit.loanToCostPercent)} • Exit LTV:{' '}
            {formatPercent(capitalStackSplit.loanToExitValuePercent)}
            {effectiveSeniorDebtZAR > 0 ? ` (incl. senior)` : ''}
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-600 block">
            Principal Break-Even Exit
          </span>
          <span className="text-sm font-extrabold text-slate-900 font-mono block mt-0.5">
            {stressMatrix ? formatZAR(stressMatrix.principalBreakEvenExitZAR) : '—'}
          </span>
          <span
            className={`text-[10px] ${
              stressMatrix && stressMatrix.principalSafetyMarginPercent > 0
                ? 'text-emerald-700 font-medium'
                : 'text-slate-500'
            }`}
          >
            {stressMatrix && stressMatrix.principalSafetyMarginPercent > 0
              ? `${formatPercent(stressMatrix.principalSafetyMarginPercent)} below target ARV`
              : 'Requires upside exit to clear'}
          </span>
        </div>
      </div>

      {/* Guardrail Warnings */}
      {capitalStackSplit.warnings.length > 0 && (
        <div
          data-testid="capital-stack-warnings"
          className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px] space-y-1"
        >
          {capitalStackSplit.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
