'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Coins, Plus, X } from 'lucide-react';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { formatZAR } from '@/lib/formatters';
import { FundingSource, FundingTranche, FundingType, ReturnTermType } from '@/types';
import { buildFourPhaseBoqTranches, BOQ_MILESTONE_PHASE_CONFIG } from '@/lib/calculations/flips';
import {
  computeFundingFacilityBalances,
  isActiveSeniorDevFacility,
} from '@/lib/calculations/fundingBalances';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';

function scaleTranchesToPrincipal(
  tranches: FundingTranche[],
  targetPrincipalZAR: number,
  status: FundingSource['status']
): FundingTranche[] {
  if (tranches.length === 0) return tranches;
  const safeTarget = Math.max(0, Math.round(targetPrincipalZAR));
  const currentTotal = tranches.reduce((sum, t) => sum + (Number(t.amountZAR) || 0), 0);
  let allocated = 0;
  return tranches.map((t, idx) => {
    const isLast = idx === tranches.length - 1;
    const nextAmount = isLast
      ? Math.max(0, safeTarget - allocated)
      : currentTotal > 0
      ? Math.round((safeTarget * (Number(t.amountZAR) || 0)) / currentTotal)
      : Math.round(safeTarget / tranches.length);
    allocated += nextAmount;
    return {
      ...t,
      amountZAR: nextAmount,
      isDisbursed: status === 'Standby' ? false : t.isDisbursed,
    };
  });
}

const TERM_MONTH_PRESETS = [6, 12, 18, 60, 180] as const;

const PAYMENT_SCHEDULE_OPTIONS: Array<{
  value: 'Monthly Interest' | 'Quarterly' | 'Bi-Annual' | 'At Exit (Maturity)';
  label: string;
}> = [
  { value: 'Monthly Interest', label: 'Monthly' },
  { value: 'Quarterly', label: 'Quarterly' },
  { value: 'Bi-Annual', label: 'Bi-Annual' },
  { value: 'At Exit (Maturity)', label: 'At Exit' },
];

function addMonthsToIsoDate(baseIsoDate: string, months: number): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}$/.test(baseIsoDate)
    ? baseIsoDate
    : new Date().toISOString().split('T')[0];
  const date = new Date(`${safeBase}T00:00:00`);
  if (Number.isNaN(date.getTime())) return safeBase;
  date.setMonth(date.getMonth() + months);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface AddFundingModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingFacility?: FundingSource | null;
  initialValues?: Partial<FundingSource>;
  onSuccess?: (savedFunding: FundingSource) => void;
}

export default function AddFundingModal({
  isOpen,
  onClose,
  editingFacility,
  initialValues,
  onSuccess,
}: AddFundingModalProps) {
  const isEditMode = Boolean(editingFacility);
  const flips = usePortfolioStore((s) => s.flips);
  const developments = usePortfolioStore((s) => s.developments);
  const rentals = usePortfolioStore((s) => s.rentals);
  const opportunities = usePortfolioStore((s) => s.opportunities);
  const addFunding = usePortfolioStore((s) => s.addFunding);
  const updateFunding = usePortfolioStore((s) => s.updateFunding);
  const updateDevelopment = usePortfolioStore((s) => s.updateDevelopment);

  const [lenderName, setLenderName] = useState('');
  const [entityOrContact, setEntityOrContact] = useState('');
  const [emailPhone, setEmailPhone] = useState('');
  const [securityOffered, setSecurityOffered] = useState('');
  const [fundingType, setFundingType] = useState<FundingType>('Private Lender');
  const [facilityStatus, setFacilityStatus] = useState<FundingSource['status']>('Active');
  const [capitalAmountZAR, setCapitalAmountZAR] = useState<number>(500_000);
  const [returnTermsType, setReturnTermsType] = useState<ReturnTermType>('Fixed Interest');
  const [returnRatePercent, setReturnRatePercent] = useState<number>(14);
  const [paymentSchedule, setPaymentSchedule] = useState<'Monthly Interest' | 'Quarterly' | 'At Exit (Maturity)' | 'Bi-Annual'>('Monthly Interest');
  const [linkedDealId, setLinkedDealId] = useState('');
  const [disbursementDate, setDisbursementDate] = useState(new Date().toISOString().split('T')[0]);
  const [maturityDate, setMaturityDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  });
  const [notes, setNotes] = useState('');
  const [enableTranches, setEnableTranches] = useState(false);
  const prevEnableTranchesRef = useRef(false);
  const [customTranches, setCustomTranches] = useState<FundingTranche[]>([
    { id: 'tr-1', name: 'Tranche 1: Deposit', amountZAR: 250_000, isDisbursed: true, linkedMilestonePhase: 'Deposit' },
    { id: 'tr-2', name: 'Tranche 2: Renovation', amountZAR: 250_000, isDisbursed: false, linkedMilestonePhase: 'Finishes' },
  ]);

  // Scale tranches to edited Principal when toggled on, and clear disbursed flags on Standby
  useEffect(() => {
    if (!isOpen) return;
    const turningOn = !prevEnableTranchesRef.current && enableTranches;
    prevEnableTranchesRef.current = enableTranches;

    if (turningOn) {
      setCustomTranches((prev) => {
        const currentTotal = prev.reduce((sum, t) => sum + (Number(t.amountZAR) || 0), 0);
        if (currentTotal !== Math.round(capitalAmountZAR)) {
          return scaleTranchesToPrincipal(prev, capitalAmountZAR, facilityStatus);
        }
        return facilityStatus === 'Standby'
          ? prev.map((t) => (t.isDisbursed ? { ...t, isDisbursed: false } : t))
          : prev;
      });
    }
  }, [isOpen, enableTranches, capitalAmountZAR, facilityStatus]);

  useEffect(() => {
    if (!isOpen || facilityStatus !== 'Standby') return;
    setCustomTranches((prev) =>
      prev.some((t) => t.isDisbursed)
        ? prev.map((t) => ({ ...t, isDisbursed: false }))
        : prev
    );
  }, [isOpen, facilityStatus]);

  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Synchronize state whenever modal opens or editingFacility / initialValues change
  useEffect(() => {
    if (!isOpen) return;

    const source: Partial<FundingSource> | undefined = editingFacility ?? initialValues;
    const defLender = source?.lenderName || '';
    const defEntity = source?.entityOrContact || source?.contactPerson || '';
    const defEmailPhone = source?.emailPhone || '';
    const defSecurity = source?.securityOffered || '';
    const defFundingType = source?.fundingType || 'Private Lender';
    const defStatus: FundingSource['status'] = source?.status || 'Active';
    const defAmount = source?.capitalAmountZAR ?? 500_000;
    const defReturnType: ReturnTermType = source?.returnTermsType || 'Fixed Interest';
    const defReturnRate = source?.returnRatePercent ?? (defReturnType === 'Equity Profit Split' ? 50 : 14);

    let defSchedule = source?.paymentSchedule;
    if (!defSchedule) {
      if (defReturnType === 'Equity Profit Split' || defReturnType === 'Bullet Repayment') {
        defSchedule = 'At Exit (Maturity)';
      } else {
        defSchedule = 'Monthly Interest';
      }
    }

    const defLinkedDeal = source?.linkedDealId || '';
    const defDisbursement = source?.disbursementDate || new Date().toISOString().split('T')[0];
    const defMaturity = source?.maturityDate || (() => {
      const d = new Date();
      d.setFullYear(d.getFullYear() + 1);
      return d.toISOString().split('T')[0];
    })();

    const defNotes = source?.notes || '';

    setLenderName(defLender);
    setEntityOrContact(defEntity);
    setEmailPhone(defEmailPhone);
    setSecurityOffered(defSecurity);
    setFundingType(defFundingType);
    setFacilityStatus(defStatus);
    setCapitalAmountZAR(defAmount);
    setReturnTermsType(defReturnType);
    setReturnRatePercent(defReturnRate);
    setPaymentSchedule(defSchedule as any);
    setLinkedDealId(defLinkedDeal);
    setDisbursementDate(defDisbursement);
    setMaturityDate(defMaturity);
    setNotes(defNotes);

    if (source?.tranches && source.tranches.length > 0) {
      prevEnableTranchesRef.current = true;
      setEnableTranches(true);
      setCustomTranches(
        defStatus === 'Standby'
          ? source.tranches.map((t) => ({ ...t, isDisbursed: false }))
          : source.tranches.map((t) => ({ ...t }))
      );
    } else {
      prevEnableTranchesRef.current = false;
      setEnableTranches(false);
      const half = Math.round(defAmount / 2);
      setCustomTranches([
        { id: `tr-${Date.now()}-1`, name: 'Tranche 1: Deposit', amountZAR: half, isDisbursed: defStatus !== 'Standby', linkedMilestonePhase: 'Deposit' },
        { id: `tr-${Date.now()}-2`, name: 'Tranche 2: Renovation', amountZAR: defAmount - half, isDisbursed: false, linkedMilestonePhase: 'Finishes' },
      ]);
    }
  }, [isOpen, editingFacility, initialValues]);

  const handleReturnTermsChange = (newStructure: ReturnTermType) => {
    setReturnTermsType(newStructure);

    if (newStructure === 'Zero Interest') {
      setReturnRatePercent(0);
    } else if (newStructure === 'Equity Profit Split') {
      setPaymentSchedule('At Exit (Maturity)');
      if (returnRatePercent === 14 || returnRatePercent === 14.5 || returnRatePercent === 0) {
        setReturnRatePercent(50);
      }
    } else if (newStructure === 'Bullet Repayment') {
      setPaymentSchedule('At Exit (Maturity)');
      if (returnRatePercent === 50 || returnRatePercent === 0) {
        setReturnRatePercent(14);
      }
    } else if (newStructure === 'Monthly Coupon') {
      setPaymentSchedule('Monthly Interest');
      if (returnRatePercent === 50 || returnRatePercent === 0) {
        setReturnRatePercent(14);
      }
    } else if (newStructure === 'Fixed Interest') {
      if (paymentSchedule === 'At Exit (Maturity)') {
        setPaymentSchedule('Monthly Interest');
      }
      if (returnRatePercent === 50 || returnRatePercent === 0) {
        setReturnRatePercent(14);
      }
    }
  };

  const selectedLinkedFlip = flips.find((f) => f.id === linkedDealId);

  const applyFourPhaseMilestonePreset = (totalAmount: number) => {
    setEnableTranches(true);
    setCustomTranches(
      buildFourPhaseBoqTranches({
        totalAmountZAR: totalAmount,
      })
    );
  };

  const handleMatchFlipBoq = () => {
    if (!selectedLinkedFlip) return;
    const matchedTranches = buildFourPhaseBoqTranches({
      totalAmountZAR: capitalAmountZAR,
      flip: selectedLinkedFlip,
    });
    const matchedTotal = matchedTranches.reduce((s, t) => s + t.amountZAR, 0);
    setEnableTranches(true);
    setCustomTranches(matchedTranches);
    if (matchedTotal > 0) {
      setCapitalAmountZAR(matchedTotal);
    }
  };

  const handleAddFunding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lenderName.trim()) {
      alert('Please enter a lender or investor name.');
      return;
    }

    const linkedDev = developments.find((d) => d.id === linkedDealId);
    const linkedDeal =
      linkedDev ||
      flips.find((f) => f.id === linkedDealId) ||
      rentals.find((r) => r.id === linkedDealId) ||
      opportunities.find((o) => o.id === linkedDealId);

    let finalTranches: FundingTranche[] | undefined = undefined;
    let finalPrincipal = capitalAmountZAR;

    if (enableTranches && customTranches.length > 0) {
      finalTranches = customTranches.map((t, idx) => {
        const isDisbursed = facilityStatus === 'Standby' ? false : Boolean(t.isDisbursed);
        return {
          id: t.id || `tr-${Date.now()}-${idx + 1}`,
          name: t.name,
          amountZAR: Number(t.amountZAR) || 0,
          isDisbursed,
          disbursedDate: isDisbursed ? (t.disbursedDate || disbursementDate) : undefined,
          linkedMilestonePhase: t.linkedMilestonePhase,
          ...(t.verifiedPhysicalProgress !== undefined
            ? { verifiedPhysicalProgress: t.verifiedPhysicalProgress }
            : {}),
        };
      });
      const trTotal = finalTranches.reduce((sum, tr) => sum + tr.amountZAR, 0);
      if (trTotal > 0) {
        finalPrincipal = trTotal;
      }
    }

    if (editingFacility) {
      const computedDrawnZAR = computeFundingFacilityBalances({
        ...editingFacility,
        fundingType,
        capitalAmountZAR: finalPrincipal,
        status: facilityStatus,
        tranches: finalTranches,
        drawnAmountZAR: undefined,
      }).drawnZAR;
      const updates: Partial<FundingSource> = {
        lenderName: lenderName.trim(),
        entityOrContact: entityOrContact.trim(),
        contactPerson: entityOrContact.trim(),
        emailPhone: emailPhone.trim(),
        fundingType,
        capitalAmountZAR: finalPrincipal,
        drawnAmountZAR: computedDrawnZAR,
        disbursementDate,
        maturityDate,
        returnTermsType,
        returnRatePercent,
        paymentSchedule,
        linkedDealId: linkedDealId || undefined,
        linkedDealName: linkedDeal
          ? linkedDeal.title
          : linkedDealId
          ? editingFacility.linkedDealName
          : 'General Portfolio Liquidity',
        status: facilityStatus,
        securityOffered: securityOffered.trim() || undefined,
        notes: notes.trim(),
        tranches: finalTranches,
      };
      updateFunding(editingFacility.id, updates);
      onSuccess?.({ ...editingFacility, ...updates });
      onClose();
      return;
    }

    const newSource: FundingSource = {
      id: `fund-${Date.now()}`,
      lenderName: lenderName.trim(),
      entityOrContact: entityOrContact.trim(),
      emailPhone: emailPhone.trim(),
      fundingType,
      capitalAmountZAR: finalPrincipal,
      disbursementDate,
      maturityDate,
      originalMaturityDate: maturityDate,
      returnTermsType,
      returnRatePercent,
      paymentSchedule,
      linkedDealId: linkedDealId || undefined,
      linkedDealName: linkedDeal ? linkedDeal.title : (initialValues?.linkedDealName || 'General Portfolio Liquidity'),
      totalRepaidZAR: 0,
      totalInterestPaidZAR: 0,
      status: facilityStatus,
      contactPerson: entityOrContact.trim(),
      securityOffered: securityOffered.trim() || undefined,
      notes: notes.trim(),
      tranches: finalTranches,
    };
    const { drawnZAR: initialDrawnZAR } = computeFundingFacilityBalances(newSource);
    newSource.drawnAmountZAR = initialDrawnZAR;

    addFunding(newSource);
    if (linkedDev) {
      const hasExistingSeniorFacility =
        Boolean(linkedDev.linkedFundingSourceId) ||
        (linkedDev.developmentFacilityDrawnZAR || 0) > 0 ||
        (linkedDev.developmentFacilityLimitZAR || 0) > 0;
      if (isActiveSeniorDevFacility(newSource) && !hasExistingSeniorFacility) {
        updateDevelopment(linkedDev.id, {
          linkedFundingSourceId: newSource.id,
          developmentFacilityLimitZAR: finalPrincipal,
          developmentFacilityDrawnZAR: initialDrawnZAR,
        });
      }
    }
    const linkedDealType: 'opportunity' | 'flip' | 'rental' | 'development' | 'unlinked' = linkedDev
      ? 'development'
      : flips.some((f) => f.id === linkedDealId)
      ? 'flip'
      : rentals.some((r) => r.id === linkedDealId)
      ? 'rental'
      : opportunities.some((o) => o.id === linkedDealId)
      ? 'opportunity'
      : 'unlinked';
    trackPrivacySafeEvent('funding_facility_created', {
      linkedDealType,
      fundingType,
      hasMilestones: Boolean(finalTranches && finalTranches.length > 0),
    });
    onSuccess?.(newSource);
    onClose();
  };

  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({ onClose });

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        className="bg-white rounded-t-3xl sm:rounded-xl max-w-xl w-full p-5 sm:p-6 shadow-xl border border-slate-200 max-h-[88svh] sm:max-h-[90vh] overflow-y-auto cursor-default"
      >
        <BottomSheetHandle className="-mt-2.5 mb-1.5" {...dragHandleProps} />
        <div
          {...dragHandleProps}
          className="flex items-center justify-between mb-4 touch-none sm:touch-auto select-none sm:select-auto"
        >
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Coins className="w-5 h-5 text-emerald-600" />
            {isEditMode ? 'Edit Financing / Capital Source' : 'Add Financing / Capital Source'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            title="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleAddFunding} noValidate className="space-y-4 text-xs">
          {/* Quick Micro-Developer & Build-to-Rent Facility Templates (Create mode only) */}
          {!isEditMode && (
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Quick Construction &amp; Micro-Developer Templates (4-Phase BOQ Tranches)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!lenderName.trim()) setLenderName('Personal Cashflow Build');
                  setFundingType('Phased Own-Cash (Brick-by-Brick)');
                  setReturnTermsType('Zero Interest');
                  setReturnRatePercent(0);
                  setPaymentSchedule('At Exit (Maturity)');
                  applyFourPhaseMilestonePreset(capitalAmountZAR);
                }}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all text-left cursor-pointer ${
                  fundingType === 'Phased Own-Cash (Brick-by-Brick)'
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="font-bold">Brick-by-Brick Cash</div>
                <div className={`text-[9px] ${fundingType === 'Phased Own-Cash (Brick-by-Brick)' ? 'text-emerald-100' : 'text-slate-400'}`}>
                  0% Interest • R 0 External Debt
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!lenderName.trim()) setLenderName('Property Stokvel Syndicate');
                  setFundingType('Stokvel / Micro-Syndicate');
                  setReturnTermsType('Fixed Interest');
                  setReturnRatePercent(15);
                  setPaymentSchedule('Monthly Interest');
                  applyFourPhaseMilestonePreset(capitalAmountZAR);
                }}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all text-left cursor-pointer ${
                  fundingType === 'Stokvel / Micro-Syndicate'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="font-bold">Stokvel / Syndicate</div>
                <div className={`text-[9px] ${fundingType === 'Stokvel / Micro-Syndicate' ? 'text-slate-300' : 'text-slate-400'}`}>
                  Phased Draws • Pooled Return
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!lenderName.trim()) setLenderName('uMaStandi / TUHF Development Facility');
                  setFundingType('DFI / Commercial Facility');
                  setReturnTermsType('Fixed Interest');
                  setReturnRatePercent(13.25);
                  setPaymentSchedule('Monthly Interest');
                  applyFourPhaseMilestonePreset(capitalAmountZAR);
                }}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all text-left cursor-pointer ${
                  fundingType === 'DFI / Commercial Facility'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="font-bold">DFI (TUHF / uMaStandi)</div>
                <div className={`text-[9px] ${fundingType === 'DFI / Commercial Facility' ? 'text-slate-300' : 'text-slate-400'}`}>
                  Prime + 2.5% • 4-Stage Draws
                </div>
              </button>
            </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Lender / Investor Name *</label>
              <input
                type="text"
                name="lenderName"
                autoComplete="organization"
                required
                placeholder="e.g. Johan Meyer"
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Entity / Trust (Optional)</label>
              <input
                type="text"
                name="contactPerson"
                autoComplete="name"
                placeholder="e.g. Meyer Family Trust"
                value={entityOrContact}
                onChange={(e) => setEntityOrContact(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Funding Category</label>
                <select
                  value={fundingType}
                  onChange={(e) => {
                    const nextType = e.target.value as FundingType;
                    setFundingType(nextType);
                    if (nextType === 'Phased Own-Cash (Brick-by-Brick)') {
                      setReturnTermsType('Zero Interest');
                      setReturnRatePercent(0);
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Private Lender">Private Lender (Angel / HNW)</option>
                  <option value="Proposal-backed">Proposal-backed (Syndicate / JV)</option>
                  <option value="Ad-hoc Friends & Family">Ad-hoc Friends &amp; Family</option>
                  <option value="Equity Partner">Equity Partner</option>
                  <option value="Bank Bond">Bank Bond</option>
                  <option value="Phased Own-Cash (Brick-by-Brick)">Phased Own-Cash (Brick-by-Brick)</option>
                  <option value="Stokvel / Micro-Syndicate">Stokvel / Micro-Syndicate</option>
                  <option value="DFI / Commercial Facility">DFI / Commercial Facility (TUHF / uMaStandi)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Principal Amount (ZAR)</label>
                <input
                  type="number"
                  name="capitalAmountZAR"
                  autoComplete="off"
                  min="0"
                  step="any"
                  value={capitalAmountZAR}
                  onChange={(e) => setCapitalAmountZAR(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Facility Status</label>
              {isEditMode ? (
                <select
                  name="status"
                  aria-label="Facility Status"
                  value={facilityStatus}
                  onChange={(e) => setFacilityStatus(e.target.value as FundingSource['status'])}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-slate-900"
                >
                  <option value="Active">Active (Disbursed / Accruing)</option>
                  <option value="Standby">Standby (Pre-Approved / Undrawn)</option>
                  <option value="Accruing">Accruing</option>
                  <option value="Matured">Matured</option>
                  <option value="Settled">Settled</option>
                </select>
              ) : (
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Facility Status">
                  <button
                    type="button"
                    onClick={() => setFacilityStatus('Active')}
                    aria-pressed={facilityStatus === 'Active'}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      facilityStatus === 'Active'
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-bold text-xs leading-tight">Active</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        facilityStatus === 'Active' ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      Disbursed / Accruing
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFacilityStatus('Standby')}
                    aria-pressed={facilityStatus === 'Standby'}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      facilityStatus === 'Standby'
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-bold text-xs leading-tight">Standby</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        facilityStatus === 'Standby' ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      Pre-Approved / Undrawn
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Return Structure</label>
              <select
                value={returnTermsType}
                onChange={(e) => handleReturnTermsChange(e.target.value as ReturnTermType)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Fixed Interest">Fixed Interest (% per annum)</option>
                <option value="Equity Profit Split">Equity Profit Split (% of Net Profit)</option>
                <option value="Monthly Coupon">Monthly Coupon</option>
                <option value="Bullet Repayment">Bullet Repayment</option>
                <option value="Zero Interest">Zero Interest (0% Self-Funded / Interest-Free)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {returnTermsType === 'Equity Profit Split'
                  ? 'Investor Profit Share (% of Net Profit)'
                  : returnTermsType === 'Bullet Repayment'
                  ? 'Bullet Return Rate (% p.a.)'
                  : returnTermsType === 'Monthly Coupon'
                  ? 'Monthly Coupon Rate (% p.a.)'
                  : 'Annual Interest Rate (% p.a.)'}
              </label>
              <input
                type="number"
                name="returnRatePercent"
                autoComplete="off"
                min="0"
                step="any"
                value={returnRatePercent}
                onChange={(e) => setReturnRatePercent(Number(e.target.value))}
                placeholder={returnTermsType === 'Equity Profit Split' ? '50' : '14'}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                {returnTermsType === 'Equity Profit Split'
                  ? 'e.g. 50% for 50/50 JV split, or 25% of net profit upon sale'
                  : returnTermsType === 'Bullet Repayment'
                  ? 'Principal + return repaid as lump sum at maturity'
                  : returnTermsType === 'Monthly Coupon'
                  ? 'Regular monthly coupon payments on drawn facility'
                  : 'Annual interest rate charged on active drawn principal'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-slate-700">Payment Schedule</label>
                {returnTermsType === 'Equity Profit Split' && (
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                    Locked to Exit
                  </span>
                )}
              </div>
              <div
                className="grid grid-cols-2 gap-1.5"
                role="group"
                aria-label="Payment Schedule"
              >
                {PAYMENT_SCHEDULE_OPTIONS.map((opt) => {
                  const isScheduleLocked = returnTermsType === 'Equity Profit Split';
                  const isSelected = paymentSchedule === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={isScheduleLocked}
                      aria-pressed={isSelected}
                      onClick={() => setPaymentSchedule(opt.value)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                        isScheduleLocked
                          ? isSelected
                            ? 'bg-slate-200 text-slate-700 border-slate-300 cursor-not-allowed'
                            : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : isSelected
                          ? 'bg-slate-900 text-white border-slate-900 shadow-2xs cursor-pointer'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {returnTermsType === 'Equity Profit Split' && (
                <p className="text-[11px] text-amber-700 mt-1">
                  Profit share is distributed upon deal exit &amp; deed transfer.
                </p>
              )}
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Link to Active Deal / Project</label>
              <select
                value={linkedDealId}
                onChange={(e) => setLinkedDealId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- General Operational Reserve --</option>
                {developments.length > 0 && (
                  <optgroup label="Active Developments">
                    {developments.map((dev) => (
                      <option key={dev.id} value={dev.id}>
                        [DEVELOPMENT] {dev.title} ({dev.city})
                      </option>
                    ))}
                  </optgroup>
                )}
                {flips.length > 0 && (
                  <optgroup label="Active Flips">
                    {flips.map((flip) => (
                      <option key={flip.id} value={flip.id}>
                        [FLIP] {flip.title} ({flip.city})
                      </option>
                    ))}
                  </optgroup>
                )}
                {opportunities.length > 0 && (
                  <optgroup label="Pipeline Opportunities">
                    {opportunities.map((opp) => (
                      <option key={opp.id} value={opp.id}>
                        [OPPORTUNITY] {opp.title} ({opp.city})
                      </option>
                    ))}
                  </optgroup>
                )}
                {rentals.length > 0 && (
                  <optgroup label="Portfolio Rentals">
                    {rentals.map((rental) => (
                      <option key={rental.id} value={rental.id}>
                        [RENTAL] {rental.title} ({rental.city})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Disbursement Date</label>
                <input
                  type="date"
                  name="disbursementDate"
                  autoComplete="off"
                  value={disbursementDate}
                  onChange={(e) => setDisbursementDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Maturity / Due Date</label>
                <input
                  type="date"
                  name="maturityDate"
                  autoComplete="off"
                  value={maturityDate}
                  onChange={(e) => setMaturityDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick Facility Term">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">Quick Term:</span>
              {TERM_MONTH_PRESETS.map((months) => {
                const targetMaturity = addMonthsToIsoDate(disbursementDate, months);
                const isSelected = targetMaturity === maturityDate;
                return (
                  <button
                    key={months}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setMaturityDate(targetMaturity)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {months}m
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contact Email / Phone</label>
              <input
                type="text"
                name="emailPhone"
                autoComplete="off"
                placeholder="Email or phone (e.g. +27 82 555 1234)"
                value={emailPhone}
                onChange={(e) => setEmailPhone(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Security / Collateral (Optional)</label>
              <input
                type="text"
                name="securityOffered"
                autoComplete="off"
                placeholder="e.g. 2nd Mortgage Bond / Surety"
                value={securityOffered}
                onChange={(e) => setSecurityOffered(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Facility Notes</label>
            <input
              type="text"
              name="fundingNotes"
              autoComplete="off"
              placeholder="e.g. Drawdown conditions, covenants, or lender reference"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          {/* Phased Milestone Tranches Toggle & Configuration */}
          <div className="border-t border-slate-200 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={enableTranches}
                  onChange={(e) => setEnableTranches(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 accent-emerald-600"
                />
                <span>Configure Phased Milestone Tranches</span>
              </label>
              <div className="flex items-center gap-2">
                {selectedLinkedFlip && (
                  <button
                    type="button"
                    onClick={handleMatchFlipBoq}
                    className="text-[11px] font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                    title={`Match 4 tranches to ${selectedLinkedFlip.title}'s 4-phase BOQ (20/30/30/20)`}
                  >
                    Match 4-Phase BOQ (20/30/30/20)
                  </button>
                )}
                {enableTranches && (
                  <button
                    type="button"
                    onClick={() =>
                      setCustomTranches([
                        ...customTranches,
                        {
                          id: `tr-${Date.now()}-${customTranches.length + 1}`,
                          name: `Tranche ${customTranches.length + 1}`,
                          amountZAR: 100_000,
                          isDisbursed: false,
                          linkedMilestonePhase: 'Finishes',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Add Tranche</span>
                  </button>
                )}
              </div>
            </div>

            {enableTranches && (
              <div className="space-y-2.5 mt-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <p className="text-[11px] text-slate-500">
                  Private lender interest only begins accruing on tranches marked as <strong>Disbursed</strong>.
                </p>
                {customTranches.map((tr, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs"
                  >
                    <div className="sm:col-span-4">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Tranche Label</label>
                      <input
                        type="text"
                        placeholder="e.g. Tranche 1: Deposit"
                        value={tr.name}
                        onChange={(e) => {
                          const updated = [...customTranches];
                          updated[idx] = { ...updated[idx], name: e.target.value };
                          setCustomTranches(updated);
                        }}
                        className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-medium"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[10px] text-slate-400 block mb-0.5">BOQ Phase</label>
                      <select
                        value={tr.linkedMilestonePhase || 'Deposit'}
                        onChange={(e) => {
                          const updated = [...customTranches];
                          updated[idx] = {
                            ...updated[idx],
                            linkedMilestonePhase: e.target.value as FundingTranche['linkedMilestonePhase'],
                          };
                          setCustomTranches(updated);
                        }}
                        className="w-full px-1.5 py-1 border border-slate-200 rounded text-[11px] bg-white font-medium text-slate-700"
                      >
                        {BOQ_MILESTONE_PHASE_CONFIG.map((cfg) => (
                          <option key={cfg.phase} value={cfg.phase}>
                            P{cfg.phaseNumber}: {cfg.phase}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Amount (ZAR)</label>
                      <input
                        type="number"
                        min="0"
                        placeholder="Amount"
                        value={tr.amountZAR}
                        onChange={(e) => {
                          const updated = [...customTranches];
                          updated[idx] = { ...updated[idx], amountZAR: Number(e.target.value) };
                          setCustomTranches(updated);
                        }}
                        className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center pt-3.5 sm:pt-0">
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={tr.isDisbursed}
                          onChange={(e) => {
                            const updated = [...customTranches];
                            updated[idx] = { ...updated[idx], isDisbursed: e.target.checked };
                            setCustomTranches(updated);
                          }}
                          className="w-3.5 h-3.5 accent-emerald-600 rounded"
                        />
                        <span>Drawn</span>
                      </label>
                    </div>
                    <div className="sm:col-span-1 text-right">
                      {customTranches.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setCustomTranches(customTranches.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-rose-600 text-xs p-1"
                          title="Delete Tranche"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <div className="text-[11px] text-slate-600 pt-1 flex justify-between font-semibold">
                  <span>Total Phased Facility:</span>
                  <span className="text-emerald-700 font-bold tabular-nums">
                    {formatZAR(customTranches.reduce((s, t) => s + (Number(t.amountZAR) || 0), 0))}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg shadow-sm cursor-pointer"
            >
              {isEditMode ? 'Save Changes' : 'Save Capital Source'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
