'use client';

import React, { useState, useEffect } from 'react';
import { DevelopmentProject } from '@/types';
import {
  DevelopmentFinancialSummary,
  calculateDevelopmentDebtWipeoutMatrix,
  calculateIncreasedAmount,
} from '@/lib/calculations/developments';
import { formatZAR, formatPercent } from '@/lib/formatters';
import {
  Coins,
  CheckCircle2,
  Clock,
  ShieldCheck,
  TrendingUp,
  AlertCircle,
  Building2,
  ArrowRight,
  Layers,
  Plus,
  X,
} from 'lucide-react';

function QuickFillAmountChips({
  presets,
  value,
  onSelect,
  ariaLabel,
  thresholdLabel,
}: {
  presets: Array<{ label: string; amount: number }>;
  value: number;
  onSelect: (amount: number) => void;
  ariaLabel: string;
  thresholdLabel: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label={ariaLabel}>
      {presets.map((preset) => {
        const isDisabled = preset.label === thresholdLabel && preset.amount <= 0;
        const isSelected = !isDisabled && value === preset.amount;
        return (
          <button
            key={preset.label}
            type="button"
            disabled={isDisabled}
            aria-pressed={isSelected}
            onClick={() => onSelect(preset.amount)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold tabular-nums whitespace-nowrap ${
              isDisabled
                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                : isSelected
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800 shadow-2xs cursor-pointer'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 cursor-pointer'
            }`}
          >
            {preset.label}
          </button>
        );
      })}
    </div>
  );
}

export interface DevelopmentFinanceTabProps {
  development: DevelopmentProject;
  financials: DevelopmentFinancialSummary;
  readOnly?: boolean;
  onUpdateDevelopment: (updates: Partial<DevelopmentProject>) => void;
  onOpenFundingModal?: () => void;
  onPayDownDebt?: (amountZAR: number) => void;
}

export function DevelopmentFinanceTab({
  development,
  financials,
  readOnly = false,
  onUpdateDevelopment,
  onOpenFundingModal,
  onPayDownDebt,
}: DevelopmentFinanceTabProps) {
  const [isRepayModalOpen, setIsRepayModalOpen] = useState(false);
  const [repayAmount, setRepayAmount] = useState(500000);
  const [isDrawModalOpen, setIsDrawModalOpen] = useState(false);
  const [drawAmount, setDrawAmount] = useState(500000);

  useEffect(() => {
    if (readOnly) {
      setIsRepayModalOpen(false);
      setIsDrawModalOpen(false);
    }
  }, [readOnly]);

  useEffect(() => {
    if (!isRepayModalOpen && !isDrawModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsRepayModalOpen(false);
        setIsDrawModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRepayModalOpen, isDrawModalOpen]);

  const availableToDraw = financials.availableFacilityUndrawnZAR;
  const maxRepayable = financials.outstandingDevFacilityZAR;

  const handleRecordRepayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || repayAmount <= 0 || maxRepayable <= 0) return;
    const clampedRepay = Math.min(repayAmount, maxRepayable);
    if (onPayDownDebt) {
      onPayDownDebt(clampedRepay);
    } else {
      const newRepaid = calculateIncreasedAmount(
        development.developmentFacilityRepaidZAR,
        clampedRepay
      );
      onUpdateDevelopment({ developmentFacilityRepaidZAR: newRepaid });
    }
    setIsRepayModalOpen(false);
  };

  const handleRecordDrawdown = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || drawAmount <= 0 || availableToDraw <= 0) return;
    const clampedDraw = Math.min(drawAmount, availableToDraw);
    const newDrawn = calculateIncreasedAmount(
      development.developmentFacilityDrawnZAR,
      clampedDraw
    );
    onUpdateDevelopment({ developmentFacilityDrawnZAR: newDrawn });
    setIsDrawModalOpen(false);
  };

  // Pre-sales hurdle metrics
  const hurdleRatio = financials.preSalesHurdleProgressRatioPercent;

  const wipeoutMatrix = calculateDevelopmentDebtWipeoutMatrix(development, financials);
  const wipeoutUnitsCount = wipeoutMatrix.unitsRequiredForDebtWipeout;
  const visualUnits = wipeoutMatrix.unitsWaterfall;

  return (
    <div data-testid="development-finance-tab" className="space-y-6">
      {/* Top 3 Scoreboard Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Facility Health Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Senior Bank Facility
            </span>
            <Coins className="w-4 h-4 text-slate-400" />
          </div>

          <div>
            <div className="text-xs text-slate-400">Outstanding Facility Debt:</div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">
              {formatZAR(financials.outstandingDevFacilityZAR)}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Facility Limit:</span>
              <span className="font-semibold tabular-nums">{formatZAR(development.developmentFacilityLimitZAR)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Total Drawn:</span>
              <span className="font-semibold tabular-nums">{formatZAR(development.developmentFacilityDrawnZAR)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Total Repaid:</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                {formatZAR(development.developmentFacilityRepaidZAR)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Available Undrawn:</span>
              <span className="font-semibold text-slate-900 tabular-nums">{formatZAR(availableToDraw)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              disabled={readOnly || availableToDraw <= 0}
              onClick={() => {
                if (readOnly || availableToDraw <= 0) return;
                setDrawAmount(Math.min(500000, availableToDraw));
                setIsDrawModalOpen(true);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1 text-center text-xs font-semibold px-2.5 py-1.5 rounded border transition-colors ${
                readOnly || availableToDraw <= 0
                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                  : 'border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Record Drawdown</span>
            </button>
            <button
              type="button"
              disabled={readOnly || maxRepayable <= 0}
              onClick={() => {
                if (readOnly || maxRepayable <= 0) return;
                setRepayAmount(Math.min(500000, maxRepayable));
                setIsRepayModalOpen(true);
              }}
              className={`flex-1 text-center text-xs font-semibold px-2.5 py-1.5 rounded transition-colors ${
                readOnly || maxRepayable <= 0
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
              }`}
            >
              Record Repayment
            </button>
          </div>
        </div>

        {/* Card 2: Pre-Sales Hurdle Meter */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Pre-Sales Bank Gate
            </span>
            {financials.isPreSalesHurdleMet ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <Clock className="w-4 h-4 text-amber-500" />
            )}
          </div>

          <div>
            <div className="text-xs text-slate-400">Current Pre-Sold GDV:</div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">
              {formatPercent(financials.preSoldGdvPercent)}
            </div>
          </div>

          {/* Progress bar */}
          <div className="space-y-1">
            <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  financials.isPreSalesHurdleMet ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                style={{ width: `${hurdleRatio}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
              <span>Pre-Sold: {formatZAR(financials.preSoldGdvZAR)}</span>
              <span>Hurdle Target: {formatPercent(development.preSalesHurdlePercent)}</span>
            </div>
          </div>

          <div
            className={`p-2.5 rounded-lg border text-xs font-medium ${
              financials.isPreSalesHurdleMet
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {financials.isPreSalesHurdleMet ? (
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>HURDLE MET: Construction draws unlocked by senior bank.</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>HURDLE PENDING: Bank construction draws ring-fenced.</span>
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-500 tabular-nums">
            {financials.preSoldUnitsCount} of {financials.totalUnitsCount} units contracted (Reserved, Bond Approved, or Sold).
          </div>
        </div>

        {/* Card 3: Debt Payoff Breakeven */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span
              className="text-xs font-semibold uppercase tracking-wider"
              title="Units required for 100% senior debt wipeout"
            >
              Debt Payoff Breakeven
            </span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>

          <div>
            <div className="text-xs text-slate-400">Units for 100% Debt Wipeout:</div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">
              {wipeoutUnitsCount} Units
            </div>
          </div>

          <div className="space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>{development.isVatRegisteredDeveloper ? 'Avg Net List Price (excl. VAT):' : 'Avg Net List Price:'}</span>
              <span className="font-semibold tabular-nums">{formatZAR(financials.avgNetUnitProceedsZAR)}</span>
            </div>
            <div className="flex justify-between">
              <span>Outstanding Debt:</span>
              <span className="font-semibold text-rose-700 tabular-nums">
                {formatZAR(financials.outstandingDevFacilityZAR)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Debt-Free Units Left:</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                {financials.unencumberedUnitsCount} Units
              </span>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            Once {wipeoutUnitsCount} units are transferred, senior facility is fully settled (R 0 debt balance). All remaining units become unencumbered sponsor profit or free-carry rental equity.
          </div>
        </div>
      </div>

      {/* Visual Debt Wipeout & Equity Free-Carry Stack */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-500" />
              <span>Sales Payoff Waterfall: Bank Debt vs. Your Profit</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Interactive waterfall showing which sales extinguish senior debt (Units 1..K) and which units represent pure equity/profit (Units K+1..N).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <span className="w-3 h-3 rounded-xs bg-slate-300 inline-block" />
              Settled Sale
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-3 h-3 rounded-xs bg-slate-600 inline-block" />
              Pays Off Bank Debt
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
              <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block" />
              Debt-Free Profit
            </span>
          </div>
        </div>

        {/* Visual Units Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {visualUnits.map((item) => {
            const isSettled = item.waterfallRole === 'Settled Sale';
            const isRetained = item.status === 'Retained for Rental';
            return (
              <div
                key={item.unitId}
                className={`rounded-lg border p-3 flex flex-col justify-between text-xs space-y-2 transition-all ${
                  isSettled
                    ? 'border-slate-200 bg-slate-50/40 text-slate-600'
                    : item.isDebtExtinguisher
                      ? 'border-slate-300 bg-slate-50/80 hover:bg-slate-100/80'
                      : 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50/70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-slate-900">{item.unitNumber}</span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                        isSettled
                          ? 'bg-slate-100 text-slate-600 border border-slate-200'
                          : item.isDebtExtinguisher
                            ? 'bg-slate-200/90 text-slate-800'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {item.roleBadgeText}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{item.configuration}</div>
                  <div className="font-mono font-semibold text-slate-800 mt-1 tabular-nums">
                    {formatZAR(item.listPriceVatInclZAR)}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/60">
                  <span
                    title={item.status}
                    className={`text-[10px] font-medium block truncate ${
                      isSettled
                        ? 'text-emerald-700 font-bold'
                        : isRetained
                          ? 'text-purple-700 font-bold'
                          : 'text-slate-600'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Record Repayment Modal */}
      {isRepayModalOpen && !readOnly && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setIsRepayModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150 cursor-default"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-base font-bold text-slate-900">Record Facility Repayment</h4>
              <button
                type="button"
                onClick={() => setIsRepayModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRecordRepayment} noValidate className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Repayment Amount (ZAR)
                </label>
                <QuickFillAmountChips
                  presets={[
                    { label: 'R250k', amount: 250000 },
                    { label: 'R500k', amount: 500000 },
                    { label: 'R1M', amount: 1000000 },
                    { label: 'Full Balance', amount: financials.outstandingDevFacilityZAR },
                  ]}
                  value={repayAmount}
                  onSelect={setRepayAmount}
                  ariaLabel="Quick-Fill Repayment Amounts"
                  thresholdLabel="Full Balance"
                />
                <input
                  type="number"
                  required
                  min={0}
                  max={maxRepayable}
                  step="any"
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(Math.min(maxRepayable, Math.max(0, Number(e.target.value))))}
                  className="w-full rounded border border-slate-300 px-3 py-1.5 font-semibold tabular-nums focus:ring-1 focus:ring-emerald-500"
                />
                <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  Outstanding debt: {formatZAR(financials.outstandingDevFacilityZAR)}.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRepayModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  Save Repayment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Drawdown Modal */}
      {isDrawModalOpen && !readOnly && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setIsDrawModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150 cursor-default"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-base font-bold text-slate-900">Record Tranche Drawdown</h4>
              <button
                type="button"
                onClick={() => setIsDrawModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRecordDrawdown} noValidate className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Drawdown Amount (ZAR)
                </label>
                <QuickFillAmountChips
                  presets={[
                    { label: 'R250k', amount: 250000 },
                    { label: 'R500k', amount: 500000 },
                    { label: 'R1M', amount: 1000000 },
                    { label: 'Max Available', amount: availableToDraw },
                  ]}
                  value={drawAmount}
                  onSelect={setDrawAmount}
                  ariaLabel="Quick-Fill Drawdown Amounts"
                  thresholdLabel="Max Available"
                />
                <input
                  type="number"
                  required
                  min={0}
                  max={availableToDraw}
                  step="any"
                  value={drawAmount}
                  onChange={(e) => setDrawAmount(Math.min(availableToDraw, Math.max(0, Number(e.target.value))))}
                  className="w-full rounded border border-slate-300 px-3 py-1.5 font-semibold tabular-nums focus:ring-1 focus:ring-slate-400"
                />
                <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  Available undrawn: {formatZAR(availableToDraw)}.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsDrawModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                >
                  Save Drawdown
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
