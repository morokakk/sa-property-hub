'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { FlipProject } from '@/types';
import { formatZAR } from '@/lib/formatters';
import { ArrowRightLeft, RefreshCw, X } from 'lucide-react';
import { calculateGrossYield } from '@/lib/calculations/rentals';
import { calculateFlipFinancials } from '@/lib/calculations/flips';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';

export interface FlipToRentalModalProps {
  isOpen: boolean;
  flip: FlipProject | null;
  totalAllInCostZAR: number;
  onClose: () => void;
  onConverted: (conversionDetails: {
    marketValuationZAR: number;
    monthlyGrossRentZAR: number;
    numberOfUnits?: number;
    unitsToGraduateNow?: number;
    loanTermYears?: number;
    tenantName?: string;
  }) => void;
  // Breakdown & controlled props for Phase 4A backward compatibility
  totalBOQActual?: number;
  totalHoldingCost?: number;
  flipHoldingMonths?: number;
  convertMarketValue?: number;
  setConvertMarketValue?: (v: number) => void;
  convertGrossRent?: number;
  setConvertGrossRent?: (v: number) => void;
  convertTenantName?: string;
  setConvertTenantName?: (v: string) => void;
  convertTenantPhone?: string;
  setConvertTenantPhone?: (v: string) => void;
  convertTenantEmail?: string;
  setConvertTenantEmail?: (v: string) => void;
  convertManagementType?: 'Agency' | 'Self-Managed';
  setConvertManagementType?: (v: 'Agency' | 'Self-Managed') => void;
  convertAgencyName?: string;
  setConvertAgencyName?: (v: string) => void;
  convertAgencyCommission?: number;
  setConvertAgencyCommission?: (v: number) => void;
  convertNotes?: string;
  setConvertNotes?: (v: string) => void;
  onSubmit?: (e: React.FormEvent) => void;
}

export const FlipToRentalModal: React.FC<FlipToRentalModalProps> = ({
  isOpen,
  flip,
  totalAllInCostZAR,
  onClose,
  onConverted,
  totalBOQActual,
  totalHoldingCost,
  flipHoldingMonths,
  convertMarketValue: propMarketValue,
  setConvertMarketValue: propSetMarketValue,
  convertGrossRent: propGrossRent,
  setConvertGrossRent: propSetGrossRent,
  convertTenantName: propTenantName,
  setConvertTenantName: propSetTenantName,
  convertTenantPhone: propTenantPhone,
  setConvertTenantPhone: propSetTenantPhone,
  convertTenantEmail: propTenantEmail,
  setConvertTenantEmail: propSetTenantEmail,
  convertManagementType: propManagementType,
  setConvertManagementType: propSetManagementType,
  convertAgencyName: propAgencyName,
  setConvertAgencyName: propSetAgencyName,
  convertAgencyCommission: propAgencyCommission,
  setConvertAgencyCommission: propSetAgencyCommission,
  convertNotes: propNotes,
  setConvertNotes: propSetNotes,
  onSubmit: propOnSubmit,
}) => {
  const [localMarketValue, setLocalMarketValue] = useState<number>(0);
  const [localGrossRent, setLocalGrossRent] = useState<number>(0);
  const [localTenantName, setLocalTenantName] = useState<string>('');
  const [localTenantPhone, setLocalTenantPhone] = useState<string>('');
  const [localTenantEmail, setLocalTenantEmail] = useState<string>('');
  const [localManagementType, setLocalManagementType] = useState<'Agency' | 'Self-Managed'>('Agency');
  const [localAgencyName, setLocalAgencyName] = useState<string>('Pam Golding Sandton');
  const [localAgencyCommission, setLocalAgencyCommission] = useState<number>(8.0);
  const [localNotes, setLocalNotes] = useState<string>('');
  const [localNumberOfUnits, setLocalNumberOfUnits] = useState<number>(1);
  const [localLoanTermYears, setLocalLoanTermYears] = useState<number>(20);

  const fallbackFinancials = useMemo(() => {
    if (
      !flip ||
      (totalBOQActual !== undefined &&
        totalHoldingCost !== undefined &&
        flipHoldingMonths !== undefined)
    ) {
      return null;
    }
    return calculateFlipFinancials(flip);
  }, [flip, totalBOQActual, totalHoldingCost, flipHoldingMonths]);

  const resolvedBOQActual = totalBOQActual ?? fallbackFinancials?.effectiveRenoCostZAR ?? 0;
  const resolvedHoldingCost = totalHoldingCost ?? fallbackFinancials?.totalHoldingCostZAR ?? 0;
  const resolvedHoldingMonths = flipHoldingMonths ?? fallbackFinancials?.flipHoldingMonths ?? 0;

  const totalPlannedUnits = Math.max(1, flip?.numberOfUnits ?? 1);
  const alreadyGraduated = flip?.graduatedUnitsCount ?? 0;
  const remainingUnits = Math.max(1, totalPlannedUnits - alreadyGraduated);
  const isMultiUnitProject = totalPlannedUnits > 1;
  const hasPreviousPhase = Boolean(flip?.linkedRentalPropertyId) && alreadyGraduated > 0;

  useEffect(() => {
    if (flip && isOpen && propMarketValue === undefined) {
      const totalUnits = Math.max(1, flip.numberOfUnits || 1);
      const graduated = flip.graduatedUnitsCount || 0;
      const remaining = Math.max(1, totalUnits - graduated);
      const totalEstimatedRent = Math.round(((flip.targetExitPriceZAR || 0) * 0.008) / 500) * 500 || 18000;
      const defaultPhaseRent =
        totalUnits > 1
          ? Math.max(1000, Math.round(((totalEstimatedRent / totalUnits) * remaining) / 500) * 500)
          : totalEstimatedRent;
      const targetValuation = flip.targetExitPriceZAR || 0;
      const unitsInTargetRental = graduated > 0 ? graduated + remaining : remaining;
      const defaultPhaseMarketValue =
        totalUnits > 1
          ? Math.round((targetValuation / totalUnits) * unitsInTargetRental)
          : targetValuation;
      setLocalMarketValue(defaultPhaseMarketValue);
      setLocalGrossRent(defaultPhaseRent);
      setLocalTenantName('Tenant Pending Placement');
      setLocalTenantPhone('');
      setLocalTenantEmail('');
      setLocalManagementType('Agency');
      setLocalAgencyName('Pam Golding Sandton');
      setLocalAgencyCommission(8.0);
      setLocalNotes('');
      setLocalNumberOfUnits(remaining);
      setLocalLoanTermYears(totalUnits > 1 || flip.projectStrategy === 'build_to_rent' ? 15 : 20);
    }
  }, [flip, isOpen, propMarketValue]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({ onClose });

  if (!isOpen || !flip) return null;

  const marketValue = propMarketValue !== undefined ? propMarketValue : localMarketValue;
  const grossRent = propGrossRent !== undefined ? propGrossRent : localGrossRent;
  const tenantName = propTenantName !== undefined ? propTenantName : localTenantName;
  const tenantPhone = propTenantPhone !== undefined ? propTenantPhone : localTenantPhone;
  const tenantEmail = propTenantEmail !== undefined ? propTenantEmail : localTenantEmail;
  const managementType = propManagementType !== undefined ? propManagementType : localManagementType;
  const agencyName = propAgencyName !== undefined ? propAgencyName : localAgencyName;
  const agencyCommission = propAgencyCommission !== undefined ? propAgencyCommission : localAgencyCommission;
  const notes = propNotes !== undefined ? propNotes : localNotes;

  const handleMarketValueChange = (v: number) => {
    if (propSetMarketValue) propSetMarketValue(v);
    else setLocalMarketValue(v);
  };

  const handleGrossRentChange = (v: number) => {
    if (propSetGrossRent) propSetGrossRent(v);
    else setLocalGrossRent(v);
  };

  const handleTenantNameChange = (v: string) => {
    if (propSetTenantName) propSetTenantName(v);
    else setLocalTenantName(v);
  };

  const handleTenantPhoneChange = (v: string) => {
    if (propSetTenantPhone) propSetTenantPhone(v);
    else setLocalTenantPhone(v);
  };

  const handleTenantEmailChange = (v: string) => {
    if (propSetTenantEmail) propSetTenantEmail(v);
    else setLocalTenantEmail(v);
  };

  const handleManagementTypeChange = (v: 'Agency' | 'Self-Managed') => {
    if (propSetManagementType) propSetManagementType(v);
    else setLocalManagementType(v);
  };

  const handleAgencyNameChange = (v: string) => {
    if (propSetAgencyName) propSetAgencyName(v);
    else setLocalAgencyName(v);
  };

  const handleAgencyCommissionChange = (v: number) => {
    if (propSetAgencyCommission) propSetAgencyCommission(v);
    else setLocalAgencyCommission(v);
  };

  const handleNotesChange = (v: string) => {
    if (propSetNotes) propSetNotes(v);
    else setLocalNotes(v);
  };

  const clampedUnitsToGraduate = Math.min(remainingUnits, Math.max(1, localNumberOfUnits));
  const startUnitNum = alreadyGraduated + 1;
  const endUnitNum = alreadyGraduated + clampedUnitsToGraduate;
  const isPartialHandover = isMultiUnitProject && clampedUnitsToGraduate < remainingUnits;
  const isFinalPhaseMerge = hasPreviousPhase && clampedUnitsToGraduate >= remainingUnits;
  const halfRemainingUnits = Math.max(1, Math.floor(remainingUnits / 2));

  const handleUnitsGraduatingChange = (nextRaw: number) => {
    const nextUnits = Math.min(remainingUnits, Math.max(1, Math.round(nextRaw) || 1));
    if (propGrossRent === undefined && clampedUnitsToGraduate > 0 && nextUnits !== clampedUnitsToGraduate) {
      const perUnitRent = localGrossRent / clampedUnitsToGraduate;
      setLocalGrossRent(Math.max(500, Math.round(perUnitRent * nextUnits)));
    }
    if (propMarketValue === undefined && totalPlannedUnits > 1 && nextUnits !== clampedUnitsToGraduate) {
      const nextTargetUnits = hasPreviousPhase ? alreadyGraduated + nextUnits : nextUnits;
      setLocalMarketValue(
        Math.round(((flip.targetExitPriceZAR || 0) / totalPlannedUnits) * nextTargetUnits)
      );
    }
    setLocalNumberOfUnits(nextUnits);
  };

  const handleSubmit = (e: React.FormEvent) => {
    if (propOnSubmit) {
      propOnSubmit(e);
      return;
    }
    e.preventDefault();
    if (marketValue <= 0 || grossRent <= 0) return;
    onConverted({
      marketValuationZAR: marketValue,
      monthlyGrossRentZAR: grossRent,
      numberOfUnits: clampedUnitsToGraduate,
      unitsToGraduateNow: clampedUnitsToGraduate,
      loanTermYears: localLoanTermYears,
      tenantName: tenantName || undefined,
    });
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 overflow-y-auto cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        className="bg-white rounded-t-3xl sm:rounded-xl max-w-xl w-full p-5 sm:p-6 shadow-xl border border-slate-200 animate-in fade-in sm:my-8 max-h-[88svh] sm:max-h-[90vh] overflow-y-auto cursor-default"
      >
        <BottomSheetHandle className="-mt-2.5 mb-1.5" {...dragHandleProps} />
        <div
          {...dragHandleProps}
          className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100 touch-none sm:touch-auto select-none sm:select-auto"
        >
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-indigo-600" />
            <span>Convert to Rental (BRRRR Transition)</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-4">
          Transition <strong>{flip.title}</strong> into a long-term cashflowing rental asset. This marks the Flip phase as Completed, copies over all CoCs and drive documents, and passes the <strong>total accumulated cost</strong> (Purchase + BOQ + Carrying Costs) as the rental&apos;s initial capital basis.
        </p>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs">
          {/* Cost Basis Breakdown Card */}
          <div className="p-3.5 bg-indigo-50/60 rounded-xl border border-indigo-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-indigo-900 uppercase tracking-wide">
                Initial Capital Basis Breakdown
              </span>
              <span className="text-[10px] bg-indigo-200/60 text-indigo-900 font-semibold px-2 py-0.5 rounded-full">
                BRRRR Step 3: Rent
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-slate-700">
              <div className="bg-white p-2 rounded-lg border border-indigo-100/80">
                <span className="text-[10px] text-slate-400 block font-medium">Purchase + Duty</span>
                <strong className="text-xs text-slate-900">{formatZAR((flip.purchasePriceZAR || 0) + (flip.acquisitionCostsZAR || 0))}</strong>
              </div>
              <div className="bg-white p-2 rounded-lg border border-indigo-100/80">
                <span className="text-[10px] text-slate-400 block font-medium">BOQ Rehab Spend</span>
                <strong className="text-xs text-indigo-700">{formatZAR(resolvedBOQActual)}</strong>
              </div>
              <div className="bg-white p-2 rounded-lg border border-indigo-100/80">
                <span className="text-[10px] text-slate-400 block font-medium">Holding ({resolvedHoldingMonths} mos)</span>
                <strong className="text-xs text-amber-700">{formatZAR(resolvedHoldingCost)}</strong>
              </div>
              <div className="bg-indigo-600 text-white p-2 rounded-lg shadow-2xs">
                <span className="text-[10px] text-indigo-100 block font-medium">Total Capital Basis</span>
                <strong className="text-xs text-white font-extrabold">{formatZAR(totalAllInCostZAR)}</strong>
              </div>
            </div>
          </div>

          {/* Target Valuation & Gross Rent Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Market Valuation on Handover (ZAR) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={marketValue || ''}
                onChange={(e) => handleMarketValueChange(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-slate-900 text-sm focus:ring-1 focus:ring-indigo-500"
                placeholder="e.g. 3200000"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Target sale price from flip analysis
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-slate-700">
                  Estimated Monthly Gross Rent (ZAR) *
                </label>
                {grossRent > 0 && totalAllInCostZAR > 0 && (
                  <span className="text-[10px] font-bold text-emerald-600">
                    {calculateGrossYield(grossRent, totalAllInCostZAR).toFixed(1)}% Gross Yield
                  </span>
                )}
              </div>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={grossRent || ''}
                onChange={(e) => handleGrossRentChange(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-emerald-700 text-sm focus:ring-1 focus:ring-emerald-500"
                placeholder="e.g. 24000"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                {clampedUnitsToGraduate > 1
                  ? `Scaffolds ${clampedUnitsToGraduate} leases (Unit ${startUnitNum}–Unit ${endUnitNum}) at ~${formatZAR(Math.round(grossRent / clampedUnitsToGraduate))}/unit/mo`
                  : isMultiUnitProject
                    ? `Lease rate for Unit ${startUnitNum} in this phase`
                    : 'Starting rental rate for incoming lease'}
              </span>
            </div>
          </div>

          {/* Multi-Unit Phased Graduation & Loan Term */}
          <div className="space-y-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {isMultiUnitProject ? (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Units Graduating in This Phase
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={remainingUnits}
                    step="1"
                    aria-label="Units Graduating in This Phase"
                    value={clampedUnitsToGraduate}
                    onChange={(e) => handleUnitsGraduatingChange(Number(e.target.value) || 1)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold text-indigo-700"
                  />
                  {remainingUnits >= 2 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      <button
                        type="button"
                        onClick={() => handleUnitsGraduatingChange(halfRemainingUnits)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                          clampedUnitsToGraduate === halfRemainingUnits
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                        }`}
                      >
                        First Half ({halfRemainingUnits} {halfRemainingUnits === 1 ? 'Unit' : 'Units'})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUnitsGraduatingChange(remainingUnits)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                          clampedUnitsToGraduate === remainingUnits
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                        }`}
                      >
                        All Remaining ({remainingUnits} Units)
                      </button>
                    </div>
                  )}
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    {alreadyGraduated > 0
                      ? `${alreadyGraduated} of ${totalPlannedUnits} units already live • ${remainingUnits} remaining`
                      : `Auto-creates Unit ${startUnitNum}..${endUnitNum} + defaults utility to Prepaid Sub-Meter`}
                  </span>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Units to Scaffold in Leases[]
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={localNumberOfUnits}
                    onChange={(e) => setLocalNumberOfUnits(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold text-indigo-700"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    {localNumberOfUnits > 1
                      ? `Auto-creates Unit 1..${localNumberOfUnits} + defaults utility to Prepaid Sub-Meter`
                      : 'Single-unit lease (Main Unit)'}
                  </span>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Facility Amortization Term
                </label>
                <input type="hidden" name="loanTermYears" value={localLoanTermYears} />
                <div
                  role="group"
                  aria-label="Facility Amortization Term"
                  className="grid grid-cols-5 gap-1.5"
                >
                  {[
                    { years: 5, label: '5y', title: '5 Years — Micro / Bridge' },
                    { years: 10, label: '10y', title: '10 Years — Commercial Bank' },
                    { years: 15, label: '15y', title: '15 Years — DFI (TUHF / uMaStandi)' },
                    { years: 20, label: '20y', title: '20 Years — Retail Home Loan' },
                    { years: 30, label: '30y', title: '30 Years — Extended Retail' },
                  ].map((opt) => {
                    const isActive = localLoanTermYears === opt.years;
                    return (
                      <button
                        key={opt.years}
                        type="button"
                        data-testid={`flip-convert-loan-term-${opt.years}y`}
                        aria-pressed={isActive}
                        title={opt.title}
                        onClick={() => setLocalLoanTermYears(opt.years)}
                        className={`py-1.5 px-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer text-center ${
                          isActive
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Used to derive bond balance &amp; long-term payoff curve
                </span>
              </div>
            </div>

            {isMultiUnitProject && (
              <div
                data-testid="phased-handover-helper-banner"
                className={`p-2.5 rounded-lg border text-[11px] leading-relaxed ${
                  isPartialHandover
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                    : isFinalPhaseMerge
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                {isPartialHandover ? (
                  <>
                    <strong>Phased Handover:</strong> Scaffolds Unit {startUnitNum}–Unit {endUnitNum} in{' '}
                    <code>/rentals</code> now for immediate tenant onboarding while keeping this project
                    active in <code>/flips</code> to finish building the remaining{' '}
                    {remainingUnits - clampedUnitsToGraduate} units.
                  </>
                ) : isFinalPhaseMerge ? (
                  <>
                    <strong>Final Phase Merge:</strong> Appends Unit {startUnitNum}–Unit {endUnitNum}{' '}
                    directly into your existing linked Rental Property under the same title deed and closes
                    out the construction phase.
                  </>
                ) : (
                  <>
                    <strong>Full Project Handover:</strong> Scaffolds Unit 1–Unit {endUnitNum} in{' '}
                    <code>/rentals</code> with Prepaid Sub-Meter utilities and closes out the construction
                    phase.
                  </>
                )}
              </div>
            )}
          </div>

          {/* Tenant Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tenant Name</label>
              <input
                type="text"
                value={tenantName}
                onChange={(e) => handleTenantNameChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                placeholder="Tenant Pending Placement"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tenant Phone</label>
              <input
                type="text"
                value={tenantPhone}
                onChange={(e) => handleTenantPhoneChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                placeholder="+27 82 000 0000"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tenant Email</label>
              <input
                type="email"
                value={tenantEmail}
                onChange={(e) => handleTenantEmailChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                placeholder="tenant@email.co.za"
              />
            </div>
          </div>

          {/* Management Model */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Management Type</label>
              <select
                value={managementType}
                onChange={(e) => handleManagementTypeChange(e.target.value as 'Agency' | 'Self-Managed')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="Agency">Agency Managed</option>
                <option value="Self-Managed">Self-Managed (0%)</option>
              </select>
            </div>
            {managementType === 'Agency' && (
              <>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Agency Name</label>
                  <input
                    type="text"
                    value={agencyName}
                    onChange={(e) => handleAgencyNameChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    placeholder="Pam Golding Sandton"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Commission % (excl. VAT)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="20"
                    value={agencyCommission}
                    onChange={(e) => handleAgencyCommissionChange(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}
          </div>

          {/* Transition Notes */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Transition Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => handleNotesChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              placeholder="e.g. Completed luxury finishes, placed executive tenant at R24k/mo"
            />
          </div>

          <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
            <RefreshCw className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Next BRRRR Step: Refinance &amp; Repeat</span>
              <p className="text-amber-800 mt-0.5">
                Once the tenant is placed and rental income is seasoned, go to the <strong>Rentals</strong> module and click <strong>&quot;Refinance / Pull Out Equity&quot;</strong> to recycle your capital into your Liquid Cash Reserve for the next property.
              </p>
            </div>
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
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <ArrowRightLeft className="w-4 h-4 text-indigo-200" />
              <span>Finalize Conversion to Rental</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default FlipToRentalModal;
