'use client';

import React, { useState, useEffect } from 'react';
import { FlipProject } from '@/types';
import {
  FlipFinancialSummary,
  resolveMunicipalityName,
  evaluateRccValidity,
} from '@/lib/calculations/flips';
import { formatZAR } from '@/lib/formatters';
import { Landmark, ShieldAlert, Clock, AlertCircle, Pencil, Check, X } from 'lucide-react';

export interface FlipRatesClearanceCardProps {
  flip: FlipProject;
  financials: FlipFinancialSummary;
  onUpdateClearance: (updates: Partial<NonNullable<FlipProject['municipalClearance']>>) => void;
  onOpenDelayMatrix?: () => void;
}

export function FlipRatesClearanceCard({
  flip,
  financials,
  onUpdateClearance,
  onOpenDelayMatrix,
}: FlipRatesClearanceCardProps) {
  const {
    sec118ArrearsZAR: sec118ArrearsVal,
    advanceCouncilDepositZAR: advanceCouncilDepositVal,
    totalMunicipalClearanceOutlayZAR: totalMunicipalClearanceOutlay,
    rccStatus: rccStatusVal,
    isRccDisputed,
    flipMonthlyHoldingCostZAR: flipMonthlyHoldingCost,
  } = financials;

  const municipalityName = resolveMunicipalityName(flip.city);
  const rccIssueDate = flip.municipalClearance?.rccIssueDate || '';
  const councilRefNumber = flip.municipalClearance?.councilRefNumber || '';
  const validity = evaluateRccValidity(rccStatusVal, rccIssueDate);

  const [isEditing, setIsEditing] = useState(false);
  const [draftArrears, setDraftArrears] = useState<number>(sec118ArrearsVal);
  const [draftDeposit, setDraftDeposit] = useState<number>(advanceCouncilDepositVal);
  const [draftAppDate, setDraftAppDate] = useState<string>(
    flip.municipalClearance?.rccApplicationDate || ''
  );
  const [draftIssueDate, setDraftIssueDate] = useState<string>(rccIssueDate);
  const [draftCouncilRef, setDraftCouncilRef] = useState<string>(councilRefNumber);
  const [draftDisputeNotes, setDraftDisputeNotes] = useState<string>(
    flip.municipalClearance?.disputeNotes || ''
  );

  useEffect(() => {
    setDraftArrears(sec118ArrearsVal);
    setDraftDeposit(advanceCouncilDepositVal);
    setDraftAppDate(flip.municipalClearance?.rccApplicationDate || '');
    setDraftIssueDate(flip.municipalClearance?.rccIssueDate || '');
    setDraftCouncilRef(flip.municipalClearance?.councilRefNumber || '');
    setDraftDisputeNotes(flip.municipalClearance?.disputeNotes || '');
    setIsEditing(false);
  }, [
    flip.id,
    sec118ArrearsVal,
    advanceCouncilDepositVal,
    flip.municipalClearance?.rccApplicationDate,
    flip.municipalClearance?.rccIssueDate,
    flip.municipalClearance?.councilRefNumber,
    flip.municipalClearance?.disputeNotes,
  ]);

  const handleSaveInline = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateClearance({
      sec118ArrearsZAR: Math.max(0, Number(draftArrears) || 0),
      advanceCouncilDepositZAR: Math.max(0, Number(draftDeposit) || 0),
      rccApplicationDate: draftAppDate.trim() || undefined,
      rccIssueDate: draftIssueDate.trim() || undefined,
      councilRefNumber: draftCouncilRef.trim() || undefined,
      disputeNotes: draftDisputeNotes.trim() || undefined,
    });
    setIsEditing(false);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900">
                Section 118 Municipal Rates Clearance (RCC) &amp; Arrears Tracker
              </h3>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  rccStatusVal === 'Certificate Issued'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : rccStatusVal === 'Disputed'
                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                    : rccStatusVal === 'Paid & Awaiting Certificate'
                    ? 'bg-slate-100 text-slate-700 border-slate-200'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
              >
                {rccStatusVal}
              </span>

              {validity.status === 'valid' && (
                <span
                  data-testid="rcc-validity-badge"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-800 border-emerald-200"
                  title={`Expires ${validity.expiryDateStr} (60 days from issue under Municipal Systems Act Sec 118(1A))`}
                >
                  {validity.label}
                </span>
              )}
              {validity.status === 'expiring_soon' && (
                <span
                  data-testid="rcc-validity-badge"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-900 border-amber-300"
                  title={`Expires ${validity.expiryDateStr} — lodge at Deeds Office before expiry`}
                >
                  {validity.label}
                </span>
              )}
              {validity.status === 'expired' && (
                <span
                  data-testid="rcc-validity-badge"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-rose-50 text-rose-800 border-rose-300"
                  title={`Expired on ${validity.expiryDateStr}`}
                >
                  {validity.label}
                </span>
              )}
              {validity.status === 'missing_issue_date' && (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 cursor-pointer transition-colors"
                >
                  {validity.label}
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {municipalityName} • Municipal Systems Act Section 118(1) 2-year clearance, advance rates deposit &amp; Deeds Registry clearance
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg px-2.5 py-1.5 cursor-pointer shadow-2xs transition-colors"
          >
            <Pencil className="w-3 h-3 text-slate-500" />
            <span>{isEditing ? 'Close Editor' : 'Edit Figures & Dates'}</span>
          </button>

          <select
            value={rccStatusVal}
            onChange={(e) => {
              const nextStatus = e.target.value as NonNullable<
                FlipProject['municipalClearance']
              >['rccStatus'];
              const autoIssueDate =
                nextStatus === 'Certificate Issued' && !flip.municipalClearance?.rccIssueDate
                  ? new Date().toISOString().split('T')[0]
                  : flip.municipalClearance?.rccIssueDate;
              onUpdateClearance({
                sec118ArrearsZAR: sec118ArrearsVal,
                advanceCouncilDepositZAR: advanceCouncilDepositVal,
                rccStatus: nextStatus,
                rccApplicationDate: flip.municipalClearance?.rccApplicationDate,
                rccIssueDate: autoIssueDate,
                councilRefNumber: flip.municipalClearance?.councilRefNumber,
                disputeNotes: flip.municipalClearance?.disputeNotes,
              });
            }}
            className="text-xs font-bold bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 cursor-pointer text-slate-800 shadow-2xs"
          >
            <option value="Pending Application">Pending Application</option>
            <option value="Figures Issued">Figures Issued</option>
            <option value="Paid & Awaiting Certificate">Paid &amp; Awaiting Certificate</option>
            <option value="Disputed">Disputed ({municipalityName} Billing Error)</option>
            <option value="Certificate Issued">Certificate Issued (Clear for Transfer)</option>
          </select>
        </div>
      </div>

      {/* Inline Editor Panel */}
      {isEditing && (
        <form
          onSubmit={handleSaveInline}
          className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs animate-in fade-in"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Section 118(1) 2-Yr Arrears (ZAR)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={draftArrears}
                onChange={(e) => setDraftArrears(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Advance Council Deposit (ZAR)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={draftDeposit}
                onChange={(e) => setDraftDeposit(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Council Reference #
              </label>
              <input
                type="text"
                placeholder="e.g. CCT-RCC-2026-88412"
                value={draftCouncilRef}
                onChange={(e) => setDraftCouncilRef(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                RCC Application Date
              </label>
              <input
                type="date"
                value={draftAppDate}
                onChange={(e) => setDraftAppDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                RCC Issue Date (60-Day Clock)
              </label>
              <input
                type="date"
                value={draftIssueDate}
                onChange={(e) => setDraftIssueDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Dispute / Conveyancer Notes
              </label>
              <input
                type="text"
                placeholder="Optional meter / billing dispute notes"
                value={draftDisputeNotes}
                onChange={(e) => setDraftDisputeNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-white font-semibold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save RCC Details</span>
            </button>
          </div>
        </form>
      )}

      {/* Arrears and Advance Deposit Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">Section 118(1) 2-Yr Arrears</span>
          <div className="text-base font-extrabold text-slate-900 mt-0.5">
            {formatZAR(sec118ArrearsVal)}
          </div>
          <span className="text-[9px] text-slate-400">Statutory municipal historical debt</span>
        </div>

        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">Advance Council Deposit</span>
          <div className="text-base font-extrabold text-slate-900 mt-0.5">
            {formatZAR(advanceCouncilDepositVal)}
          </div>
          <span className="text-[9px] text-slate-400">4–6 months rates required upfront</span>
        </div>

        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">Total RCC Cash Outlay</span>
          <div className="text-base font-extrabold text-slate-900 mt-0.5">
            {formatZAR(totalMunicipalClearanceOutlay)}
          </div>
          <span className="text-[9px] text-slate-400">Total payable for clearance certificate</span>
        </div>

        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">
            {rccIssueDate ? 'RCC Issued / Lodged' : 'RCC Application Date'}
          </span>
          <div className="text-base font-extrabold text-slate-800 mt-0.5 tabular-nums">
            {rccIssueDate || flip.municipalClearance?.rccApplicationDate || 'Not Lodged'}
          </div>
          <span className="text-[9px] text-slate-400 block truncate">
            {rccIssueDate && flip.municipalClearance?.rccApplicationDate
              ? `Lodged ${flip.municipalClearance.rccApplicationDate}${councilRefNumber ? ` • ${councilRefNumber}` : ''}`
              : councilRefNumber || 'Conveyancer lodgement date'}
          </span>
        </div>
      </div>

      {/* Expired Certificate Warning (SA Sec 118(1A) 60-Day Limit) */}
      {validity.status === 'expired' && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-900">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Section 118(1A) 60-Day Validity Expired:</span>
              <p className="text-[11px] text-rose-800 mt-0.5">
                Certificate issued on <strong>{rccIssueDate}</strong> expired on{' '}
                <strong>{validity.expiryDateStr}</strong>. Instruct conveyancer to apply for updated{' '}
                {municipalityName} clearance figures before Deeds Office lodgement.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dispute & Holding Burn Warning */}
      {isRccDisputed && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2 text-rose-900">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">{municipalityName} Municipal Rates Dispute Active:</span>
              <p className="text-[11px] text-rose-800 mt-0.5">
                Municipal figures are disputed. Property transfer is halted while carrying costs burn at{' '}
                <strong>{formatZAR(flipMonthlyHoldingCost)}/mo</strong>.
                {flip.municipalClearance?.disputeNotes && (
                  <span className="block mt-1 italic text-rose-900">
                    Notes: {flip.municipalClearance.disputeNotes}
                  </span>
                )}
              </p>
            </div>
          </div>
          {onOpenDelayMatrix && (
            <button
              type="button"
              onClick={onOpenDelayMatrix}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold text-xs shrink-0 shadow-2xs cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Simulate Dispute Delay (+30–120d)</span>
            </button>
          )}
        </div>
      )}

      {!isRccDisputed && flip.municipalClearance?.disputeNotes && (
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-[11px]">
          <span className="font-semibold text-slate-800">Conveyancer Notes: </span>
          <span>{flip.municipalClearance.disputeNotes}</span>
        </div>
      )}

      {!isRccDisputed && rccStatusVal === 'Pending Application' && (
        <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-amber-900 text-[11px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              Conveyancer awaiting {municipalityName} rates clearance figures. Council turnaround standard is 14 to 30 days.
            </span>
          </div>
          {onOpenDelayMatrix && (
            <button
              type="button"
              onClick={onOpenDelayMatrix}
              className="text-amber-900 hover:text-amber-950 font-bold underline cursor-pointer shrink-0 text-[10px]"
            >
              Check Delay Exposure →
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default FlipRatesClearanceCard;
