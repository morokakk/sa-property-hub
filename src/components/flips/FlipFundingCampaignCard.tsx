'use client';

import React from 'react';
import Link from 'next/link';
import { FlipProject, FundingSource } from '@/types';
import {
  FundingCampaignSummary,
  getTrancheBoqSignOffStatus,
} from '@/lib/calculations/flips';
import { formatZAR } from '@/lib/formatters';
import { Coins, RotateCcw, ArrowUpRight, Layers } from 'lucide-react';

export interface FlipFundingCampaignCardProps {
  flip: FlipProject;
  fundingSummary: FundingCampaignSummary;
  linkedFunding?: FundingSource[];
  onOpenFundingModal: () => void;
  totalCostBasis?: number;
  preExitCashOutlayZAR?: number;
  onSyncLedgerToDeal?: () => void;
}

export function FlipFundingCampaignCard({
  flip,
  fundingSummary,
  linkedFunding = [],
  onOpenFundingModal,
  totalCostBasis = 0,
  preExitCashOutlayZAR,
  onSyncLedgerToDeal,
}: FlipFundingCampaignCardProps) {
  const {
    fundingRequiredZAR: fundingRequiredVal,
    capitalRaisedZAR: capitalRaisedVal,
    capitalRemainingZAR: capitalRemainingVal,
    fundingProgressPercent,
    rawFundingProgressPercent,
    totalCapitalCommittedZAR,
    totalCapitalDisbursedZAR,
    totalCapitalUndrawnZAR,
  } = fundingSummary;

  const effectivePreExitBasis =
    preExitCashOutlayZAR !== undefined && preExitCashOutlayZAR > 0
      ? preExitCashOutlayZAR
      : totalCostBasis;
  const ownEquityOrBondGapZAR = Math.max(0, effectivePreExitBasis - fundingRequiredVal);

  return (
    <div
      data-sensitive="true"
      className="bg-slate-900 text-white rounded-xl shadow-xs border border-slate-800 overflow-hidden"
    >
      <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-200 shrink-0">
            <Coins className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-white tracking-tight">
                Funding Campaign &amp; Capital Progress
              </h3>
              <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-emerald-400 font-semibold border border-slate-700 tabular-nums">
                {rawFundingProgressPercent}% Raised
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Track target facility, capital secured to date, lead funder, and promised return structure
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {onSyncLedgerToDeal && (
            <button
              type="button"
              onClick={onSyncLedgerToDeal}
              className="px-2.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Sync 'Capital Raised' with active linked ledger tranches"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Sync from Ledger</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenFundingModal}
            className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-xs border-t border-white/15 transition-colors cursor-pointer"
          >
            Edit Funding Terms
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {/* Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-800/60 p-3 rounded-lg border border-slate-700/60">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 block">Funding Required</span>
            <div className="text-base sm:text-lg font-bold text-white tabular-nums tracking-tight mt-0.5">
              {formatZAR(fundingRequiredVal)}
            </div>
            <span className="text-[10px] text-slate-400">Target raise facility</span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-lg border border-slate-700/60">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 block">Capital Raised</span>
            <div className="text-base sm:text-lg font-bold text-emerald-400 tabular-nums tracking-tight mt-0.5">
              {formatZAR(capitalRaisedVal)}
            </div>
            <span className="text-[10px] text-slate-400">
              {totalCapitalCommittedZAR > 0 && totalCapitalUndrawnZAR > 0
                ? `${formatZAR(totalCapitalDisbursedZAR, { compact: true })} disbursed • ${formatZAR(totalCapitalUndrawnZAR, { compact: true })} undrawn`
                : 'Committed to date'}
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-lg border border-slate-700/60">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 block">Remaining Required</span>
            <div
              className={`text-base sm:text-lg font-bold tabular-nums tracking-tight mt-0.5 ${
                capitalRemainingVal === 0 ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {formatZAR(capitalRemainingVal)}
            </div>
            <span className="text-[10px] text-slate-400">
              {capitalRemainingVal === 0 ? 'Fully funded' : 'Still to secure'}
            </span>
          </div>

          <div
            className="bg-slate-800/60 p-3 rounded-lg border border-slate-700/60"
            title="Pre-exit cash outlay: Purchase + Acquisition Legal + BOQ Spend + Sec 118 Clearance + Holding Costs (excludes exit commission & exit legal deducted from sale proceeds)"
          >
            <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 block">
              Total Project Cost
            </span>
            <div className="text-base sm:text-lg font-bold text-white tabular-nums tracking-tight mt-0.5">
              {formatZAR(effectivePreExitBasis)}
            </div>
            <span className="text-[10px] text-slate-400 block truncate">
              Own Equity / Bond: {formatZAR(ownEquityOrBondGapZAR, { compact: true })}
            </span>
          </div>
        </div>

        {/* Visual Progress Bar */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-slate-300 text-[11px]">Fundraising Progress</span>
            <span className="font-bold text-emerald-400 text-xs tabular-nums">
              {formatZAR(capitalRaisedVal)} / {formatZAR(fundingRequiredVal)} ({rawFundingProgressPercent}%)
            </span>
          </div>
          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden border border-slate-700/60">
            <div
              className={`h-full transition-all duration-500 rounded-full ${
                fundingProgressPercent >= 100
                  ? 'bg-emerald-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, fundingProgressPercent))}%` }}
            />
          </div>
        </div>

        {/* Primary Funder & Promised Terms Detailed Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          <div className="bg-slate-800/40 p-3 rounded-lg border border-slate-700/60 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                Primary Funder / Syndicate Lead
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                {flip.primaryFunderType || 'Private Lender'}
              </span>
            </div>
            <div className="text-sm font-bold text-white">
              {flip.primaryFunderName || 'No Lead Funder Assigned'}
            </div>
            {flip.primaryFunderContact && (
              <div className="text-[11px] text-slate-400">{flip.primaryFunderContact}</div>
            )}
            {flip.coFundersNotes && (
              <div className="text-[10px] text-slate-300 italic pt-0.5">
                Co-funders: {flip.coFundersNotes}
              </div>
            )}
          </div>

          <div className="bg-slate-800/40 p-3 rounded-lg border border-slate-700/60 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                Promised Return &amp; Collateral
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                {flip.promisedReturnType || 'Fixed Interest'}
              </span>
            </div>
            <div className="text-sm font-bold text-white">
              {flip.promisedReturnType === 'Zero Interest'
                ? '0% Zero Interest'
                : `${flip.promisedReturnRatePercent ?? 14}% ${
                    flip.promisedReturnType === 'Fixed Interest'
                      ? 'p.a. Fixed Interest'
                      : flip.promisedReturnType === 'Equity Profit Split'
                      ? 'Net Flip Profit Split'
                      : flip.promisedReturnType || 'Fixed Interest'
                  }`}
            </div>
            <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-2">
              <span>Payout: {flip.promisedPayoutSchedule || 'Monthly Interest'}</span>
              <span>•</span>
              <span className="text-slate-400">{flip.securityOffered || 'Registered 2nd Mortgage Bond'}</span>
            </div>
          </div>
        </div>

        {/* Linked Ledger Facilities & Tranches Summary */}
        <div className="pt-2 border-t border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>Linked Ledger Facilities &amp; Tranches ({linkedFunding.length})</span>
            </span>
            <Link
              href="/funding"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              <span>Open in Funding Ledger</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {linkedFunding.length === 0 ? (
            <div className="bg-slate-800/40 border border-slate-700/60 rounded-lg px-3 py-2.5 text-[11px] text-slate-400">
              {capitalRaisedVal > 0 ? (
                <>
                  {formatZAR(capitalRaisedVal)} is tracked as an off-ledger / manual commitment (not yet registered in the Funding Ledger). Add a facility on{' '}
                  <Link href="/funding" className="text-slate-200 underline hover:text-white">
                    Funding &amp; Capital
                  </Link>{' '}
                  to track tranche disbursements, interest coupons, and maturity alerts.
                </>
              ) : (
                <>
                  No facilities linked to this deal in the Funding Ledger yet. Link a facility on{' '}
                  <Link href="/funding" className="text-slate-200 underline hover:text-white">
                    Funding &amp; Capital
                  </Link>{' '}
                  to track tranche disbursements and interest coupons.
                </>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {linkedFunding.map((facility) => {
                const tranches = facility.tranches || [];
                const disbursedTotal =
                  tranches.length > 0
                    ? tranches
                        .filter((t) => t.isDisbursed)
                        .reduce((s, t) => s + (t.amountZAR || 0), 0)
                    : facility.capitalAmountZAR || 0;
                const undrawnTotal = Math.max(
                  0,
                  (facility.capitalAmountZAR || 0) - disbursedTotal
                );
                const statusClass =
                  facility.status === 'Active'
                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60'
                    : facility.status === 'Standby' || facility.status === 'Accruing'
                    ? 'bg-amber-950/70 text-amber-300 border-amber-800/60'
                    : 'bg-slate-800 text-slate-300 border-slate-700';

                return (
                  <div
                    key={facility.id}
                    className="bg-slate-800/50 border border-slate-700/60 rounded-lg p-3 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-white">
                          {facility.lenderName}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${statusClass}`}
                        >
                          {facility.status}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {facility.fundingType} • {facility.returnRatePercent}% {facility.returnTermsType}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] tabular-nums flex-wrap">
                        <span className="text-slate-300">
                          Disbursed:{' '}
                          <strong className="text-emerald-400">
                            {formatZAR(disbursedTotal, { compact: true })}
                          </strong>
                        </span>
                        {undrawnTotal > 0 && (
                          <span className="text-amber-300 font-semibold">
                            • {formatZAR(undrawnTotal, { compact: true })} Undrawn
                          </span>
                        )}
                        {(facility.totalInterestPaidZAR || 0) > 0 && (
                          <span className="text-slate-400">
                            • Interest Paid: {formatZAR(facility.totalInterestPaidZAR || 0, { compact: true })}
                          </span>
                        )}
                      </div>
                    </div>

                    {tranches.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-700/50">
                        {tranches.map((tranche) => {
                          const signOff = getTrancheBoqSignOffStatus(tranche, flip);
                          const pillClass =
                            signOff.statusKey === 'signed_disbursed'
                              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                              : signOff.statusKey === 'signed_ready' ||
                                signOff.statusKey === 'early_disbursed'
                              ? 'bg-amber-950/60 text-amber-300 border-amber-800/60'
                              : 'bg-slate-800 text-slate-300 border-slate-700';

                          return (
                            <span
                              key={tranche.id}
                              data-testid={`tranche-alignment-pill-${tranche.id}`}
                              className={`inline-flex items-center gap-1.5 text-[10px] font-medium px-2.5 py-1 rounded border flex-wrap ${pillClass}`}
                              title={signOff.label}
                            >
                              <span className="font-semibold text-white">{tranche.name}</span>
                              <span className="text-slate-400">•</span>
                              <span className="font-bold tabular-nums text-white whitespace-nowrap">
                                {formatZAR(tranche.amountZAR, { compact: true })}
                              </span>
                              <span className="text-slate-400">•</span>
                              <span className="font-semibold">{signOff.label}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default FlipFundingCampaignCard;
