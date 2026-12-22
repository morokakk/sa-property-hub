'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Lease,
  RentalApplicant,
  RentalApplicantSource,
  RentalApplicantStatus,
  RentalProperty,
  TenantVettingScorecard,
} from '@/types';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { formatDate, formatZAR } from '@/lib/formatters';
import { normalizeWhatsAppPhone } from '@/lib/calculations/inspections';
import {
  formatApplicantApprovalForWhatsApp,
  formatApplicantDeclineForWhatsApp,
  formatApplicantDocsRequestForWhatsApp,
} from '@/lib/whatsappFormatter';
import { TenantVettingDrawer } from './TenantVettingDrawer';
import { createApplicantQuickCaptureDefaults } from '@/lib/rentals/modalDraftDefaults';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import {
  calculateRecommendedDeposit,
  isTenantScorecardVetted,
  reevaluateTenantScorecard,
} from '@/lib/calculations/vettingEngine';
import type { NoticeReplacementPrefill } from '@/hooks/rentals/useRentalModalState';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';

export interface BudgetMatchResult {
  tier: 'match' | 'close' | 'below';
  label: string;
}

/**
 * Compares an applicant's stated monthly budget against a target unit's rent.
 */
export function evaluateBudgetMatch(
  budgetZAR: number,
  targetRentZAR: number
): BudgetMatchResult {
  const safeBudget = Math.max(0, Number(budgetZAR) || 0);
  const safeRent = Math.max(0, Number(targetRentZAR) || 0);
  if (safeRent <= 0 || safeBudget >= safeRent) {
    return { tier: 'match', label: 'Matches Rent' };
  }
  if (safeBudget >= safeRent * 0.9) {
    return { tier: 'close', label: 'Within 10%' };
  }
  return { tier: 'below', label: 'Below Rent' };
}

/**
 * Counts Vacant or Notice Given leases whose rent fits within the applicant's budget.
 */
export function countOpenUnitsWithinBudget(
  budgetZAR: number,
  leases: Lease[] = []
): number {
  const safeBudget = Math.max(0, Number(budgetZAR) || 0);
  return (leases || []).filter(
    (l) =>
      (l.status === 'Vacant' || l.status === 'Notice Given') &&
      safeBudget >= (l.monthlyRentZAR || 0)
  ).length;
}

const APPLICANT_STAGES: RentalApplicantStatus[] = [
  'Viewing',
  'Applied',
  'Vetted',
  'Declined',
];

const STAGE_BADGE_CLASSES: Record<RentalApplicantStatus, string> = {
  Viewing: 'bg-slate-100 text-slate-700 border-slate-200',
  Applied: 'bg-blue-50 text-blue-700 border-blue-200',
  Vetted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Declined: 'bg-rose-50 text-rose-700 border-rose-200',
};

const SOURCE_OPTIONS: RentalApplicantSource[] = [
  'Walk-In',
  'WhatsApp',
  'Property24',
  'Facebook',
  'Referral',
];

function addOneYear(isoDate: string): string {
  const base = isoDate ? new Date(isoDate) : new Date();
  if (Number.isNaN(base.getTime())) {
    return new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  }
  return new Date(base.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
}

function getDefaultTargetUnit(
  leases: Lease[],
  initialUnitFilter?: string | null
): string {
  if (initialUnitFilter) {
    if (
      initialUnitFilter === 'Any / Waitlist' ||
      leases.some((l) => l.unitName === initialUnitFilter)
    ) {
      return initialUnitFilter;
    }
  }
  const openLeases = leases.filter(
    (l) => l.status === 'Vacant' || l.status === 'Notice Given'
  );
  if (openLeases.length === 1) {
    return openLeases[0].unitName || 'Main Unit';
  }
  if (leases.length > 1) {
    return 'Any / Waitlist';
  }
  return leases[0]?.unitName || 'Main Unit';
}

function resolveUnitMonthlyRent(
  property: RentalProperty,
  unitName: string
): number {
  const leases = property.leases || [];
  if (unitName && unitName !== 'Any / Waitlist') {
    const matched = leases.find((l) => l.unitName === unitName);
    if (matched) return matched.monthlyRentZAR || 0;
  }
  const openLeases = leases.filter(
    (l) => l.status === 'Vacant' || l.status === 'Notice Given'
  );
  const pool = openLeases.length > 0 ? openLeases : leases;
  if (pool.length > 0) {
    return Math.min(...pool.map((l) => l.monthlyRentZAR || 0));
  }
  return property.monthlyGrossRentZAR || 0;
}

export type ManagedApplicantUpsertPayload = Partial<RentalApplicant> & {
  fullName: string;
  phone: string;
  unitName: string;
  monthlyBudgetZAR: number;
  status: RentalApplicantStatus;
};

function resolveInitialPlacementState(
  property: RentalProperty | null | undefined,
  applicantId?: string | null
) {
  if (!property || !applicantId) return null;
  const applicant = (property.applicants || []).find((a) => a.id === applicantId);
  if (!applicant) return null;
  const openLeases = (property.leases || []).filter(
    (l) => l.status === 'Vacant' || l.status === 'Notice Given'
  );
  const directVacant =
    applicant.unitName === 'Any / Waitlist'
      ? openLeases.find((l) => l.status === 'Vacant')
      : openLeases.find(
          (l) => l.unitName === applicant.unitName && l.status === 'Vacant'
        );
  if (!directVacant) return null;
  const todayIso = new Date().toISOString().split('T')[0];
  const startDefault = applicant.desiredMoveInDate || todayIso;
  const rent = directVacant.monthlyRentZAR || 0;
  const liveScorecard = applicant.vettingScorecard
    ? reevaluateTenantScorecard(rent, applicant.vettingScorecard)
    : undefined;
  const vettedRecommended =
    isTenantScorecardVetted(liveScorecard) && liveScorecard
      ? calculateRecommendedDeposit(rent, liveScorecard.recommendedDepositMultiplier)
      : 0;
  return {
    applicantId: applicant.id,
    leaseId: directVacant.id,
    startDate: startDefault,
    endDate: addOneYear(startDefault),
    rent,
    deposit:
      applicant.recommendedDepositZAR ??
      (vettedRecommended > 0 ? vettedRecommended : rent),
  };
}

export interface RentalApplicantsModalProps {
  isOpen: boolean;
  property: RentalProperty | null;
  propertyOverride?: RentalProperty | null;
  accessMode?: 'owner' | 'ops_manager' | 'full_agent';
  onManagedUpsertApplicant?: (
    applicant: ManagedApplicantUpsertPayload,
    notifyOwner?: boolean
  ) => Promise<{ success: boolean; applicant?: RentalApplicant; error?: string }>;
  initialUnitFilter?: string | null;
  initialPlacingApplicantId?: string | null;
  initialPlacingVettingOpen?: boolean;
  onClose: () => void;
  onShowToast?: (message: string) => void;
  onHandOffToNoticeModal: (
    property: RentalProperty,
    leaseId: string,
    prefill: NoticeReplacementPrefill
  ) => void;
}

export function RentalApplicantsModal({
  isOpen,
  property,
  propertyOverride,
  accessMode = 'owner',
  onManagedUpsertApplicant,
  initialUnitFilter,
  initialPlacingApplicantId,
  initialPlacingVettingOpen = false,
  onClose,
  onShowToast,
  onHandOffToNoticeModal,
}: RentalApplicantsModalProps) {
  const uid = useId();
  const headingId = `${uid}-heading`;
  const optionalPanelId = `${uid}-optional-panel`;

  const isManagedMode = accessMode === 'ops_manager' || accessMode === 'full_agent';

  const liveProperty = usePortfolioStore((s) =>
    !isManagedMode && property
      ? s.rentals.find((r) => r.id === property.id)
      : undefined
  );
  const addRentalApplicant = usePortfolioStore((s) => s.addRentalApplicant);
  const updateRentalApplicant = usePortfolioStore((s) => s.updateRentalApplicant);
  const deleteRentalApplicant = usePortfolioStore((s) => s.deleteRentalApplicant);
  const onboardApplicantToVacantUnit = usePortfolioStore(
    (s) => s.onboardApplicantToVacantUnit
  );

  const activeProperty = isManagedMode
    ? propertyOverride ?? property
    : liveProperty || property;
  const leases = useMemo(() => activeProperty?.leases || [], [activeProperty]);
  const applicants = useMemo(
    () => activeProperty?.applicants || [],
    [activeProperty]
  );
  const openLeases = useMemo(
    () =>
      leases.filter((l) => l.status === 'Vacant' || l.status === 'Notice Given'),
    [leases]
  );

  // Quick-capture form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [monthlyBudgetInput, setMonthlyBudgetInput] = useState('');
  const [targetUnitName, setTargetUnitName] = useState('Main Unit');
  const [showOptional, setShowOptional] = useState(false);
  const [statedNetIncomeInput, setStatedNetIncomeInput] = useState('');
  const [desiredMoveInDate, setDesiredMoveInDate] = useState('');
  const [source, setSource] = useState<RentalApplicantSource>('Walk-In');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // List filters & per-card inline states
  const [stageFilter, setStageFilter] = useState<'All' | RentalApplicantStatus>('All');
  const [unitFilter, setUnitFilter] = useState<string | null>(null);
  const [vettingApplicantId, setVettingApplicantId] = useState<string | null>(null);
  const [copiedApplicantId, setCopiedApplicantId] = useState<string | null>(null);

  // Managed mode async & buffered vetting states (prevents keystroke RPC spam)
  const [isSubmittingManaged, setIsSubmittingManaged] = useState(false);
  const [busyApplicantId, setBusyApplicantId] = useState<string | null>(null);
  const [managedError, setManagedError] = useState<string | null>(null);
  const [draftVettingByApplicantId, setDraftVettingByApplicantId] = useState<
    Record<string, TenantVettingScorecard>
  >({});

  // Inline "Place Tenant" confirmation state (for Vacant units)
  const initialPlacement = !isManagedMode
    ? resolveInitialPlacementState(activeProperty, initialPlacingApplicantId)
    : null;
  const [placingApplicantId, setPlacingApplicantId] = useState<string | null>(
    initialPlacement?.applicantId ?? null
  );
  const [placingLeaseId, setPlacingLeaseId] = useState<string>(
    initialPlacement?.leaseId ?? ''
  );
  const [placingStartDate, setPlacingStartDate] = useState<string>(
    initialPlacement?.startDate ?? ''
  );
  const [placingEndDate, setPlacingEndDate] = useState<string>(
    initialPlacement?.endDate ?? ''
  );
  const [placingRent, setPlacingRent] = useState<number>(
    initialPlacement?.rent ?? 0
  );
  const [placingDeposit, setPlacingDeposit] = useState<number>(
    initialPlacement?.deposit ?? 0
  );
  const [isPlacingVettingOpen, setIsPlacingVettingOpen] = useState<boolean>(
    Boolean(initialPlacement && initialPlacingVettingOpen)
  );
  const [declineCompeting, setDeclineCompeting] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen || !activeProperty) return;
    setTargetUnitName(getDefaultTargetUnit(activeProperty.leases || [], initialUnitFilter));
    setUnitFilter(initialUnitFilter || null);
    setStageFilter('All');
    setVettingApplicantId(null);
    const nextPlacement = !isManagedMode
      ? resolveInitialPlacementState(activeProperty, initialPlacingApplicantId)
      : null;
    if (nextPlacement) {
      setPlacingApplicantId(nextPlacement.applicantId);
      setPlacingLeaseId(nextPlacement.leaseId);
      setPlacingStartDate(nextPlacement.startDate);
      setPlacingEndDate(nextPlacement.endDate);
      setPlacingRent(nextPlacement.rent);
      setPlacingDeposit(nextPlacement.deposit);
      setIsPlacingVettingOpen(Boolean(initialPlacingVettingOpen));
    } else {
      setPlacingApplicantId(null);
      setIsPlacingVettingOpen(false);
    }
    const captureDefaults = createApplicantQuickCaptureDefaults();
    setFullName(captureDefaults.fullName);
    setPhone(captureDefaults.phone);
    setMonthlyBudgetInput(captureDefaults.monthlyBudgetInput);
    setStatedNetIncomeInput(captureDefaults.statedNetIncomeInput);
    setDesiredMoveInDate(captureDefaults.desiredMoveInDate);
    setSource(captureDefaults.source);
    setNotes(captureDefaults.notes);
    setShowOptional(captureDefaults.showOptional);
    setDeclineCompeting(true);
    setCopiedApplicantId(null);
    setFormError(null);
    setManagedError(null);
    setDraftVettingByApplicantId({});
  }, [
    isOpen,
    activeProperty?.id,
    initialUnitFilter,
    initialPlacingApplicantId,
    initialPlacingVettingOpen,
    isManagedMode,
  ]);

  const isDismissDisabled = isSubmittingManaged || Boolean(busyApplicantId);
  const backdropDismiss = useModalBackdropDismiss(onClose, isDismissDisabled);
  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({
    onClose,
    disabled: isDismissDisabled,
  });

  useEffect(() => {
    if (!isOpen || isDismissDisabled || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDismissDisabled, onClose]);

  const unitScopedApplicants = useMemo(() => {
    if (!unitFilter) return applicants;
    return applicants.filter(
      (a) => a.unitName === unitFilter || a.unitName === 'Any / Waitlist'
    );
  }, [applicants, unitFilter]);

  const stageCounts = useMemo(() => {
    const counts: Record<'All' | RentalApplicantStatus, number> = {
      All: unitScopedApplicants.length,
      Viewing: 0,
      Applied: 0,
      Vetted: 0,
      Declined: 0,
    };
    for (const a of unitScopedApplicants) {
      counts[a.status] = (counts[a.status] || 0) + 1;
    }
    return counts;
  }, [unitScopedApplicants]);

  const filteredApplicants = useMemo(() => {
    if (stageFilter === 'All') return unitScopedApplicants;
    return unitScopedApplicants.filter((a) => a.status === stageFilter);
  }, [unitScopedApplicants, stageFilter]);

  if (!isOpen || !activeProperty) return null;

  const parsedBudget = Number(monthlyBudgetInput);
  const hasBudgetInput = monthlyBudgetInput.trim() !== '' && Number.isFinite(parsedBudget);
  const targetRentForCapture = resolveUnitMonthlyRent(activeProperty, targetUnitName);
  const captureMatch =
    hasBudgetInput && targetUnitName !== 'Any / Waitlist'
      ? evaluateBudgetMatch(parsedBudget, targetRentForCapture)
      : null;
  const openUnitsFitCount =
    hasBudgetInput && targetUnitName === 'Any / Waitlist'
      ? countOpenUnitsWithinBudget(parsedBudget, leases)
      : 0;

  const clearDraftVetting = (applicantId: string) => {
    setDraftVettingByApplicantId((prev) => {
      if (!(applicantId in prev)) return prev;
      const next = { ...prev };
      delete next[applicantId];
      return next;
    });
  };

  const runManagedUpsert = async (
    applicantId: string,
    payload: ManagedApplicantUpsertPayload,
    notifyOwner = false,
    successMessage?: string,
    clearDraftOnSuccess = false
  ) => {
    if (!onManagedUpsertApplicant) {
      setManagedError('Managed applicant updates are currently unavailable.');
      return;
    }
    setBusyApplicantId(applicantId);
    setManagedError(null);
    try {
      const res = await onManagedUpsertApplicant(payload, notifyOwner);
      if (!res.success) {
        setManagedError(res.error || 'Failed to save applicant update.');
        return;
      }
      if (clearDraftOnSuccess) {
        clearDraftVetting(applicantId);
      }
      if (successMessage) {
        onShowToast?.(successMessage);
      }
    } finally {
      setBusyApplicantId(null);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();
    const budget = Number(monthlyBudgetInput);

    if (!trimmedName || !trimmedPhone || !Number.isFinite(budget) || budget <= 0) {
      setFormError('Enter full name, WhatsApp number, and a valid monthly budget.');
      return;
    }

    const parsedIncome = Number(statedNetIncomeInput);
    const payload = {
      unitName: targetUnitName || 'Main Unit',
      fullName: trimmedName,
      phone: trimmedPhone,
      monthlyBudgetZAR: Math.round(budget),
      status: 'Viewing' as RentalApplicantStatus,
      source,
      desiredMoveInDate: desiredMoveInDate || undefined,
      statedNetIncomeZAR:
        statedNetIncomeInput.trim() && Number.isFinite(parsedIncome) && parsedIncome > 0
          ? Math.round(parsedIncome)
          : undefined,
      notes: notes.trim() || undefined,
    };

    if (isManagedMode) {
      if (!onManagedUpsertApplicant) {
        setFormError('Managed applicant updates are currently unavailable.');
        return;
      }
      setIsSubmittingManaged(true);
      setFormError(null);
      setManagedError(null);
      try {
        const res = await onManagedUpsertApplicant(payload, false);
        if (!res.success) {
          setFormError(res.error || 'Failed to add applicant.');
          return;
        }
      } finally {
        setIsSubmittingManaged(false);
      }
    } else {
      addRentalApplicant(activeProperty.id, payload);
    }

    setFullName('');
    setPhone('');
    setMonthlyBudgetInput('');
    setStatedNetIncomeInput('');
    setDesiredMoveInDate('');
    setNotes('');
    setFormError(null);
    onShowToast?.(`Added ${trimmedName} to shortlist`);
  };

  const handleOpenWhatsApp = (applicant: RentalApplicant) => {
    const unitRent = resolveUnitMonthlyRent(activeProperty, applicant.unitName);
    const depositZAR = applicant.recommendedDepositZAR ?? unitRent;

    let msg = '';
    if (applicant.status === 'Vetted') {
      msg = formatApplicantApprovalForWhatsApp({
        applicantName: applicant.fullName,
        propertyTitle: activeProperty.title,
        unitName: applicant.unitName,
        monthlyRentZAR: unitRent,
        depositZAR,
        moveInDate: applicant.desiredMoveInDate,
      });
    } else if (applicant.status === 'Declined') {
      msg = formatApplicantDeclineForWhatsApp({
        applicantName: applicant.fullName,
        propertyTitle: activeProperty.title,
        unitName: applicant.unitName,
      });
    } else {
      msg = formatApplicantDocsRequestForWhatsApp({
        applicantName: applicant.fullName,
        propertyTitle: activeProperty.title,
        unitName: applicant.unitName,
        monthlyRentZAR: unitRent,
      });
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(msg).catch(() => {});
      setCopiedApplicantId(applicant.id);
      setTimeout(() => setCopiedApplicantId(null), 2500);
    }

    const normalizedPhone = normalizeWhatsAppPhone(applicant.phone);
    const waUrl = normalizedPhone
      ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    if (typeof window !== 'undefined') {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const startPlaceTenant = (applicant: RentalApplicant, targetLease: Lease) => {
    const todayIso = new Date().toISOString().split('T')[0];
    const startDefault = applicant.desiredMoveInDate || todayIso;
    const rent = targetLease.monthlyRentZAR || 0;
    const liveScorecard = applicant.vettingScorecard
      ? reevaluateTenantScorecard(rent, applicant.vettingScorecard)
      : undefined;
    const vettedRecommended =
      isTenantScorecardVetted(liveScorecard) && liveScorecard
        ? calculateRecommendedDeposit(rent, liveScorecard.recommendedDepositMultiplier)
        : 0;
    setVettingApplicantId(null);
    setIsPlacingVettingOpen(false);
    setPlacingApplicantId(applicant.id);
    setPlacingLeaseId(targetLease.id);
    setPlacingStartDate(startDefault);
    setPlacingEndDate(addOneYear(startDefault));
    setPlacingRent(rent);
    setPlacingDeposit(
      applicant.recommendedDepositZAR ?? (vettedRecommended > 0 ? vettedRecommended : rent)
    );
    setDeclineCompeting(true);
  };

  const handleConfirmVacantPlacement = (
    e: React.FormEvent,
    applicant: RentalApplicant
  ) => {
    e.preventDefault();
    if (!placingLeaseId || !placingStartDate || !placingEndDate) return;

    onboardApplicantToVacantUnit(activeProperty.id, placingLeaseId, applicant.id, {
      monthlyRentZAR: Math.max(0, Number(placingRent) || 0),
      depositHeldZAR: Math.max(0, Number(placingDeposit) || 0),
      leaseStartDate: placingStartDate,
      leaseEndDate: placingEndDate,
      declineCompetingForUnit: declineCompeting,
    });
    setPlacingApplicantId(null);
    onShowToast?.(`${applicant.fullName} placed as tenant`);
  };

  const renderMatchBadge = (match: BudgetMatchResult) => {
    if (match.tier === 'match') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>{match.label}</span>
        </span>
      );
    }
    if (match.tier === 'close') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>{match.label}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
        <XCircle className="w-3 h-3 shrink-0" />
        <span>{match.label}</span>
      </span>
    );
  };

  return (
    <div
      data-testid="rental-applicants-modal"
      {...backdropDismiss}
      className={`fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150 ${
        isDismissDisabled ? 'cursor-wait' : 'cursor-pointer'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl flex flex-col overflow-hidden text-slate-900 cursor-default"
      >
        {/* Mobile Grab Handle */}
        <div
          aria-hidden="true"
          data-testid="bottom-sheet-handle"
          {...dragHandleProps}
          className="sm:hidden w-full flex justify-center touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
        >
          <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 mb-1" />
        </div>

        {/* Header */}
        <div
          {...dragHandleProps}
          className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0 touch-none sm:touch-auto select-none sm:select-auto"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
              <Users className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h2 id={headingId} className="font-bold text-sm text-slate-900 truncate">
                Open-Day Applicants & Waitlist ({applicants.length})
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {activeProperty.title} • {activeProperty.status}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDismissDisabled}
            aria-label="Close applicants modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Managed Mode Owner-Only Placement Notice */}
        {isManagedMode && (
          <div
            data-testid="managed-applicants-owner-only-notice"
            className="px-5 py-2 bg-slate-100 border-b border-slate-200 flex items-center gap-2 text-[11px] font-medium text-slate-700 shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.75} />
            <span>Final tenant placement &amp; lease execution is owner-only.</span>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 pt-5 pb-[env(safe-area-inset-bottom)] space-y-4">
        {isManagedMode && managedError && (
          <div
            role="alert"
            className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-[11px] font-semibold text-rose-700 flex items-center justify-between gap-2"
          >
            <span>{managedError}</span>
            <button
              type="button"
              onClick={() => setManagedError(null)}
              className="text-rose-500 hover:text-rose-800 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {/* 5-Second Open-Day Quick Capture */}
        <form
          onSubmit={handleQuickAdd}
          className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
              <span>Open-Day Quick Capture</span>
            </span>
            {hasBudgetInput && (
              <div>
                {targetUnitName === 'Any / Waitlist' ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      openUnitsFitCount > 0
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {openUnitsFitCount > 0 ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                    )}
                    <span>Fits {openUnitsFitCount} open unit(s)</span>
                  </span>
                ) : (
                  captureMatch && renderMatchBadge(captureMatch)
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label
                htmlFor={`${uid}-name`}
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Full Name *
              </label>
              <input
                id={`${uid}-name`}
                name="fullName"
                type="text"
                required
                autoFocus
                autoComplete="name"
                placeholder="e.g. Thabo Mokoena"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>

            <div>
              <label
                htmlFor={`${uid}-phone`}
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                WhatsApp Number *
              </label>
              <input
                id={`${uid}-phone`}
                name="phone"
                type="tel"
                inputMode="tel"
                required
                autoComplete="tel"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="082 123 4567"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>

            <div>
              <label
                htmlFor={`${uid}-budget`}
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Monthly Budget (ZAR) *
              </label>
              <input
                id={`${uid}-budget`}
                name="monthlyBudgetZAR"
                type="number"
                inputMode="numeric"
                min={0}
                required
                placeholder={
                  targetRentForCapture > 0 ? String(targetRentForCapture) : '9500'
                }
                value={monthlyBudgetInput}
                onChange={(e) => {
                  setMonthlyBudgetInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold tabular-nums focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>

            <div>
              <label
                htmlFor={`${uid}-unit`}
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Target Unit
              </label>
              <select
                id={`${uid}-unit`}
                name="unitName"
                value={targetUnitName}
                onChange={(e) => setTargetUnitName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              >
                {leases.length > 1 && (
                  <option value="Any / Waitlist">Any / Waitlist</option>
                )}
                {leases.length === 0 ? (
                  <option value="Main Unit">Main Unit</option>
                ) : (
                  leases.map((l) => (
                    <option key={l.id} value={l.unitName || 'Main Unit'}>
                      {l.unitName || 'Main Unit'} ({l.status} •{' '}
                      {formatZAR(l.monthlyRentZAR)}/mo)
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2">
            <button
              type="button"
              aria-expanded={showOptional}
              aria-controls={optionalPanelId}
              onClick={() => setShowOptional((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {showOptional ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>{showOptional ? 'Hide Optional Details' : 'Optional Details'}</span>
            </button>

            <button
              type="submit"
              disabled={isSubmittingManaged}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg shadow-2xs transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isSubmittingManaged ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{isSubmittingManaged ? 'Saving...' : 'Add Lead'}</span>
            </button>
          </div>

          {formError && (
            <p role="alert" className="text-[11px] font-semibold text-rose-700">
              {formError}
            </p>
          )}

          {showOptional && (
            <div
              id={optionalPanelId}
              className="pt-2.5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              <div>
                <label
                  htmlFor={`${uid}-income`}
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Stated Net Income (ZAR)
                </label>
                <input
                  id={`${uid}-income`}
                  name="statedNetIncomeZAR"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="e.g. 32000"
                  value={statedNetIncomeInput}
                  onChange={(e) => setStatedNetIncomeInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>

              <div>
                <label
                  htmlFor={`${uid}-movein`}
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Desired Move-In Date
                </label>
                <input
                  id={`${uid}-movein`}
                  name="desiredMoveInDate"
                  type="date"
                  value={desiredMoveInDate}
                  onChange={(e) => setDesiredMoveInDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>

              <div>
                <label
                  htmlFor={`${uid}-source`}
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Lead Source
                </label>
                <select
                  id={`${uid}-source`}
                  name="source"
                  value={source}
                  onChange={(e) =>
                    setSource(e.target.value as RentalApplicantSource)
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {SOURCE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor={`${uid}-notes`}
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Quick Notes
                </label>
                <textarea
                  id={`${uid}-notes`}
                  name="notes"
                  rows={2}
                  placeholder="e.g. Viewed Saturday open day, works in Sandton, has 1 small pet."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
            </div>
          )}
        </form>

        {/* Stage Filter Pills & Unit Filter Chip */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter applicants by stage">
            {(['All', ...APPLICANT_STAGES] as const).map((stage) => {
              const isSelected = stageFilter === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setStageFilter(stage)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {stage} ({stageCounts[stage]})
                </button>
              );
            })}
          </div>

          {unitFilter && (
            <button
              type="button"
              onClick={() => setUnitFilter(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 cursor-pointer"
            >
              <span>Unit: {unitFilter}</span>
              <X className="w-3 h-3" />
              <span>Show all units</span>
            </button>
          )}
        </div>

        {/* Applicants Shortlist */}
        {filteredApplicants.length === 0 ? (
          <div className="p-8 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
            No applicants logged{stageFilter !== 'All' ? ` in "${stageFilter}" stage` : ''}. Use the form above during viewings to log leads.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredApplicants.map((applicant) => {
              const targetRent = resolveUnitMonthlyRent(
                activeProperty,
                applicant.unitName
              );
              const match =
                applicant.unitName === 'Any / Waitlist'
                  ? null
                  : evaluateBudgetMatch(applicant.monthlyBudgetZAR, targetRent);
              const waitlistOpenCount =
                applicant.unitName === 'Any / Waitlist'
                  ? countOpenUnitsWithinBudget(applicant.monthlyBudgetZAR, leases)
                  : 0;

              const directOpenLease =
                applicant.unitName === 'Any / Waitlist'
                  ? undefined
                  : openLeases.find((l) => l.unitName === applicant.unitName);

              const candidateOpenLeases =
                applicant.unitName === 'Any / Waitlist'
                  ? openLeases
                  : directOpenLease
                  ? [directOpenLease]
                  : [];

              const selectedPlacementLease =
                placingApplicantId === applicant.id
                  ? candidateOpenLeases.find((l) => l.id === placingLeaseId) ||
                    candidateOpenLeases[0]
                  : candidateOpenLeases.find((l) => l.status === 'Vacant') ||
                    candidateOpenLeases[0];

              const isVettingOpen = vettingApplicantId === applicant.id;
              const isPlacingOpen = placingApplicantId === applicant.id;
              const isBusy = busyApplicantId === applicant.id;
              const isPlaced = (applicant.status as string) === 'Placed';
              const draftVetting = draftVettingByApplicantId[applicant.id];

              const whatsappActionLabel =
                applicant.status === 'Vetted'
                  ? 'Send Approval'
                  : applicant.status === 'Declined'
                  ? 'Polite Decline'
                  : 'Request Docs';

              const showWhatsAppButton =
                !isManagedMode || applicant.status !== 'Vetted';

              const canSubmitForOwnerApproval =
                isManagedMode &&
                (applicant.status === 'Applied' || applicant.status === 'Vetted') &&
                !isPlaced;

              const vettingInitialScorecard =
                applicant.vettingScorecard ??
                (applicant.statedNetIncomeZAR
                  ? ({
                      verifiedNetMonthlyIncomeZAR: applicant.statedNetIncomeZAR,
                    } as TenantVettingScorecard)
                  : undefined);

              const displayedVettingScorecard = isManagedMode
                ? draftVetting ?? vettingInitialScorecard
                : vettingInitialScorecard;

              const livePlacementScorecard =
                !isManagedMode && isPlacingOpen && applicant.vettingScorecard
                  ? reevaluateTenantScorecard(placingRent, applicant.vettingScorecard)
                  : undefined;
              const isPlacementVetted = isTenantScorecardVetted(livePlacementScorecard);
              const liveRecommendedDepositZAR =
                isPlacementVetted && livePlacementScorecard
                  ? calculateRecommendedDeposit(
                      placingRent,
                      livePlacementScorecard.recommendedDepositMultiplier
                    )
                  : 0;
              const placementGradeBadgeClass =
                livePlacementScorecard?.riskGrade === 'Grade A (Low Risk)'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : livePlacementScorecard?.riskGrade === 'Grade B (Moderate Risk)'
                  ? 'bg-slate-100 text-slate-800 border-slate-200'
                  : livePlacementScorecard?.riskGrade === 'Grade C (High Risk)'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200';
              const placementGradeShortLabel =
                livePlacementScorecard?.riskGrade === 'Grade A (Low Risk)'
                  ? 'Grade A'
                  : livePlacementScorecard?.riskGrade === 'Grade B (Moderate Risk)'
                  ? 'Grade B'
                  : livePlacementScorecard?.riskGrade === 'Grade C (High Risk)'
                  ? 'Grade C'
                  : 'Grade D';

              return (
                <div
                  key={applicant.id}
                  data-sensitive="true"
                  className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-2.5"
                >
                  {/* Card Header & Details */}
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0 flex-1">
                        <strong className="text-sm text-slate-900">
                          {applicant.fullName}
                        </strong>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            STAGE_BADGE_CLASSES[applicant.status]
                          }`}
                        >
                          {applicant.status}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          {applicant.unitName}
                        </span>
                        {applicant.source && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                            {applicant.source}
                          </span>
                        )}
                        {applicant.loggedByManager && (
                          <span
                            data-testid="applicant-logged-by-manager-badge"
                            title={
                              applicant.loggedByManagerName
                                ? `Logged by ${applicant.loggedByManagerName}`
                                : 'Logged by Property Manager'
                            }
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200"
                          >
                            Logged by Manager
                          </span>
                        )}
                        {!isManagedMode &&
                          applicant.submittedForOwnerApprovalAt &&
                          !isPlaced && (
                            <span
                              data-testid="owner-manager-recommended-badge"
                              className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200"
                            >
                              <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              <span>Manager Recommended</span>
                            </span>
                          )}
                        {applicant.vettingScorecard &&
                          !applicant.vettingScorecard.isPendingInputs && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                              {applicant.vettingScorecard.riskGrade} •{' '}
                              {applicant.vettingScorecard.compositeScore}/100
                            </span>
                          )}
                      </div>

                      {!isManagedMode && (
                        <button
                          type="button"
                          onClick={() =>
                            deleteRentalApplicant(activeProperty.id, applicant.id)
                          }
                          aria-label={`Remove applicant ${applicant.fullName}`}
                          title="Delete applicant"
                          className="p-1.5 -mr-1 -mt-0.5 shrink-0 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px] text-slate-600">
                      <a
                        href={`tel:${applicant.phone.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-emerald-700 font-medium"
                      >
                        <Phone className="w-3 h-3 text-slate-400" strokeWidth={1.75} />
                        <span>{applicant.phone}</span>
                      </a>
                      <span>
                        Budget:{' '}
                        <strong className="text-slate-900 tabular-nums">
                          {formatZAR(applicant.monthlyBudgetZAR)}/mo
                        </strong>
                      </span>
                      {match ? (
                        renderMatchBadge(match)
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-600">
                          Fits {waitlistOpenCount} open unit(s)
                        </span>
                      )}
                      {applicant.statedNetIncomeZAR && (
                        <span>
                          Stated Net:{' '}
                          <strong className="text-slate-800 tabular-nums">
                            {formatZAR(applicant.statedNetIncomeZAR)}/mo
                          </strong>
                        </span>
                      )}
                      {applicant.desiredMoveInDate && (
                        <span>Move-In: {formatDate(applicant.desiredMoveInDate)}</span>
                      )}
                    </div>

                    {applicant.notes && (
                      <p className="text-[11px] text-slate-500 italic bg-slate-50 px-2 py-1 rounded border border-slate-100">
                        {applicant.notes}
                      </p>
                    )}
                  </div>

                  {/* Stage Switcher + Action Strip */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2">
                    {/* 1-Tap Stage Transitions */}
                    <div className="flex items-center gap-1 flex-wrap">
                      {APPLICANT_STAGES.map((stage) => {
                        const isCurrent = applicant.status === stage;
                        return (
                          <button
                            key={stage}
                            type="button"
                            disabled={isManagedMode && (isBusy || isPlaced)}
                            onClick={() => {
                              if (isManagedMode) {
                                if (isCurrent || isPlaced) return;
                                void runManagedUpsert(
                                  applicant.id,
                                  {
                                    ...applicant,
                                    ...(draftVetting ? { vettingScorecard: draftVetting } : {}),
                                    status: stage,
                                  },
                                  false,
                                  `Updated ${applicant.fullName} to ${stage}`,
                                  Boolean(draftVetting)
                                );
                              } else {
                                updateRentalApplicant(activeProperty.id, applicant.id, {
                                  status: stage,
                                });
                              }
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                              isCurrent
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {stage}
                          </button>
                        );
                      })}
                    </div>

                    {/* Contextual Actions */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {showWhatsAppButton && (
                        <button
                          type="button"
                          onClick={() => handleOpenWhatsApp(applicant)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors cursor-pointer"
                        >
                          {copiedApplicantId === applicant.id ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <MessageCircle className="w-3 h-3" />
                          )}
                          <span>
                            {copiedApplicantId === applicant.id
                              ? 'Copied & Opening...'
                              : whatsappActionLabel}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        aria-expanded={isVettingOpen}
                        onClick={() =>
                          setVettingApplicantId(isVettingOpen ? null : applicant.id)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors cursor-pointer"
                      >
                        <Scale className="w-3 h-3 text-slate-500" strokeWidth={1.75} />
                        <span>Vet Applicant</span>
                      </button>

                      {canSubmitForOwnerApproval &&
                        (applicant.submittedForOwnerApprovalAt ? (
                          <span
                            data-testid="applicant-sent-to-owner-pill"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                          >
                            <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                            <span>Sent to Owner</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            data-testid="submit-applicant-owner-approval-btn"
                            disabled={isBusy}
                            onClick={() => {
                              void runManagedUpsert(
                                applicant.id,
                                {
                                  ...applicant,
                                  ...(draftVetting ? { vettingScorecard: draftVetting } : {}),
                                },
                                true,
                                `Submitted ${applicant.fullName} for owner approval`,
                                Boolean(draftVetting)
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-2xs transition-colors cursor-pointer disabled:cursor-not-allowed"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Send className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                            )}
                            <span>Submit for Owner Approval</span>
                          </button>
                        ))}

                      {!isManagedMode &&
                        applicant.status !== 'Declined' &&
                        selectedPlacementLease &&
                        (selectedPlacementLease.status === 'Vacant' ? (
                          <button
                            type="button"
                            aria-expanded={isPlacingOpen}
                            onClick={() =>
                              isPlacingOpen
                                ? setPlacingApplicantId(null)
                                : startPlaceTenant(applicant, selectedPlacementLease)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Place Tenant</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onHandOffToNoticeModal(
                                activeProperty,
                                selectedPlacementLease.id,
                                {
                                  applicantId: applicant.id,
                                  tenantName: applicant.fullName,
                                  tenantPhone: applicant.phone,
                                  vettingScorecard: applicant.vettingScorecard,
                                  recommendedDepositZAR:
                                    applicant.recommendedDepositZAR,
                                }
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-2xs transition-colors cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            <span>Assign as Replacement</span>
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Inline Vetting Accordion */}
                  {isVettingOpen && (
                    <div className="pt-2 space-y-2">
                      <TenantVettingDrawer
                        scorecard={displayedVettingScorecard}
                        monthlyRentZAR={targetRent}
                        defaultExpanded={true}
                        onUpdateScorecard={(scorecard) => {
                          if (isManagedMode) {
                            setDraftVettingByApplicantId((prev) => ({
                              ...prev,
                              [applicant.id]: scorecard,
                            }));
                            return;
                          }
                          const shouldAdvance =
                            scorecard.popiaConsentRecorded &&
                            !scorecard.isPendingInputs &&
                            (applicant.status === 'Viewing' ||
                              applicant.status === 'Applied');
                          updateRentalApplicant(activeProperty.id, applicant.id, {
                            vettingScorecard: scorecard,
                            ...(shouldAdvance ? { status: 'Vetted' } : {}),
                          });
                        }}
                        onApplyDeposit={(depositZAR) => {
                          if (isManagedMode) {
                            const scorecardToSave = draftVetting ?? applicant.vettingScorecard;
                            const shouldAdvance =
                              scorecardToSave &&
                              scorecardToSave.popiaConsentRecorded &&
                              !scorecardToSave.isPendingInputs &&
                              (applicant.status === 'Viewing' ||
                                applicant.status === 'Applied');
                            void runManagedUpsert(
                              applicant.id,
                              {
                                ...applicant,
                                ...(scorecardToSave ? { vettingScorecard: scorecardToSave } : {}),
                                recommendedDepositZAR: depositZAR,
                                ...(shouldAdvance ? { status: 'Vetted' as const } : {}),
                              },
                              false,
                              `Saved recommended deposit (${formatZAR(depositZAR)})`,
                              Boolean(draftVetting)
                            );
                            return;
                          }
                          updateRentalApplicant(activeProperty.id, applicant.id, {
                            recommendedDepositZAR: depositZAR,
                          });
                          onShowToast?.(
                            `Saved recommended deposit (${formatZAR(depositZAR)})`
                          );
                        }}
                      />
                      {isManagedMode && (
                        <div className="flex items-center justify-between flex-wrap gap-2 px-1">
                          <span className="text-[10px] text-slate-500">
                            {draftVetting
                              ? 'Unsaved vetting changes — click Save Vetting to record them.'
                              : 'Edit vetting inputs above, then save once to avoid extra sync calls.'}
                          </span>
                          <button
                            type="button"
                            data-testid="save-managed-vetting-btn"
                            disabled={!draftVetting || isBusy || isPlaced}
                            onClick={() => {
                              if (!draftVetting) return;
                              const shouldAdvance =
                                draftVetting.popiaConsentRecorded &&
                                !draftVetting.isPendingInputs &&
                                (applicant.status === 'Viewing' ||
                                  applicant.status === 'Applied');
                              void runManagedUpsert(
                                applicant.id,
                                {
                                  ...applicant,
                                  vettingScorecard: draftVetting,
                                  ...(shouldAdvance ? { status: 'Vetted' as const } : {}),
                                },
                                false,
                                `Saved vetting scorecard for ${applicant.fullName}`,
                                true
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-2xs transition-colors cursor-pointer disabled:cursor-not-allowed"
                          >
                            {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>Save Vetting</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Inline Vacant Unit Placement Confirmation */}
                  {!isManagedMode && isPlacingOpen && selectedPlacementLease && (
                    <form
                      onSubmit={(e) => handleConfirmVacantPlacement(e, applicant)}
                      className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2.5"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[11px] font-bold text-emerald-950">
                          Confirm Placement into {selectedPlacementLease.unitName}
                        </span>
                        {candidateOpenLeases.length > 1 && (
                          <select
                            aria-label="Select open unit for placement"
                            value={selectedPlacementLease.id}
                            onChange={(e) => {
                              const next = candidateOpenLeases.find(
                                (l) => l.id === e.target.value
                              );
                              if (!next) return;
                              if (next.status === 'Notice Given') {
                                setPlacingApplicantId(null);
                                onHandOffToNoticeModal(activeProperty, next.id, {
                                  applicantId: applicant.id,
                                  tenantName: applicant.fullName,
                                  tenantPhone: applicant.phone,
                                  vettingScorecard: applicant.vettingScorecard,
                                  recommendedDepositZAR:
                                    applicant.recommendedDepositZAR,
                                });
                              } else {
                                setPlacingLeaseId(next.id);
                                setPlacingRent(next.monthlyRentZAR || 0);
                                setPlacingDeposit(
                                  applicant.recommendedDepositZAR ??
                                    (next.monthlyRentZAR || 0)
                                );
                              }
                            }}
                            className="px-2 py-1 text-[11px] border border-emerald-300 rounded-md bg-white"
                          >
                            {candidateOpenLeases.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.unitName} ({l.status} •{' '}
                                {formatZAR(l.monthlyRentZAR)}/mo)
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {/* Pre-Lease Credit & Vetting Status Strip */}
                      <div
                        data-testid="placement-vetting-status"
                        className={`rounded-lg border p-2.5 space-y-2 ${
                          isPlacementVetted && livePlacementScorecard
                            ? 'bg-white border-slate-200'
                            : 'bg-amber-50 border-amber-200'
                        }`}
                      >
                        {isPlacementVetted && livePlacementScorecard ? (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11px] text-slate-700">
                                <span
                                  data-testid="placement-vetting-grade-pill"
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${placementGradeBadgeClass}`}
                                >
                                  {livePlacementScorecard.riskGrade === 'Grade A (Low Risk)' ? (
                                    <ShieldCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                                  ) : livePlacementScorecard.riskGrade === 'Grade B (Moderate Risk)' ? (
                                    <Info className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                                  ) : livePlacementScorecard.riskGrade === 'Grade C (High Risk)' ? (
                                    <ShieldAlert className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                                  ) : (
                                    <XCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                                  )}
                                  <span>{placementGradeShortLabel}</span>
                                </span>
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {livePlacementScorecard.compositeScore}/100
                                </span>
                                {livePlacementScorecard.bureauCreditScore > 0 && (
                                  <span className="text-slate-600 tabular-nums">
                                    • Bureau {livePlacementScorecard.bureauCreditScore}
                                  </span>
                                )}
                                {livePlacementScorecard.recommendedDepositMultiplier > 0 && (
                                  <span className="text-slate-600 tabular-nums">
                                    • {livePlacementScorecard.recommendedDepositMultiplier.toFixed(1)}× •{' '}
                                    {formatZAR(liveRecommendedDepositZAR)}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {liveRecommendedDepositZAR > 0 &&
                                  liveRecommendedDepositZAR !== placingDeposit && (
                                    <button
                                      type="button"
                                      data-testid="placement-apply-recommended-deposit-btn"
                                      onClick={() => {
                                        setPlacingDeposit(liveRecommendedDepositZAR);
                                        updateRentalApplicant(activeProperty.id, applicant.id, {
                                          recommendedDepositZAR: liveRecommendedDepositZAR,
                                        });
                                        onShowToast?.(
                                          `Applied recommended deposit (${formatZAR(
                                            liveRecommendedDepositZAR
                                          )})`
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer tabular-nums"
                                    >
                                      <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                                      <span>
                                        Apply Recommended Deposit ({formatZAR(liveRecommendedDepositZAR)})
                                      </span>
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  data-testid="placement-toggle-vetting-btn"
                                  aria-expanded={isPlacingVettingOpen}
                                  onClick={() => setIsPlacingVettingOpen((prev) => !prev)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors cursor-pointer"
                                >
                                  <Scale className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                                  <span>
                                    {isPlacingVettingOpen ? 'Hide Scorecard' : 'View / Edit Scorecard'}
                                  </span>
                                </button>
                              </div>
                            </div>

                            {livePlacementScorecard.riskGrade === 'Grade C (High Risk)' && (
                              <div
                                data-testid="placement-grade-c-warning"
                                className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-800"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                                <span>High risk: Deed of Suretyship / guarantor recommended.</span>
                              </div>
                            )}

                            {livePlacementScorecard.riskGrade === 'Grade D (Decline)' && (
                              <div
                                data-testid="placement-grade-d-warning"
                                className="flex items-start gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-semibold text-rose-800"
                              >
                                <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                                <span>Critical risk / Decline recommended under PIE Act underwriting.</span>
                              </div>
                            )}
                          </>
                        ) : (
                          <div
                            data-testid="placement-unvetted-banner"
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                  <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" strokeWidth={1.75} />
                                  <span>Unvetted / Risk Pending</span>
                                </span>
                              </div>
                              <p className="text-[10px] text-amber-900 leading-snug">
                                No pre-lease credit or affordability scorecard recorded yet. Run vetting now or continue to confirm placement.
                              </p>
                            </div>
                            <button
                              type="button"
                              data-testid="placement-toggle-vetting-btn"
                              aria-expanded={isPlacingVettingOpen}
                              onClick={() => setIsPlacingVettingOpen((prev) => !prev)}
                              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-white hover:bg-amber-100/70 text-amber-900 border border-amber-300 transition-colors cursor-pointer shrink-0"
                            >
                              <Scale className="w-3 h-3 text-amber-700 shrink-0" strokeWidth={1.75} />
                              <span>
                                {isPlacingVettingOpen ? 'Hide Scorecard' : 'Run Pre-Lease Vetting'}
                              </span>
                            </button>
                          </div>
                        )}

                        {isPlacingVettingOpen && (
                          <div className="pt-1">
                            <TenantVettingDrawer
                              scorecard={livePlacementScorecard ?? vettingInitialScorecard}
                              monthlyRentZAR={placingRent}
                              defaultExpanded={true}
                              onUpdateScorecard={(scorecard) => {
                                const shouldAdvance =
                                  scorecard.popiaConsentRecorded &&
                                  !scorecard.isPendingInputs &&
                                  (applicant.status === 'Viewing' ||
                                    applicant.status === 'Applied');
                                updateRentalApplicant(activeProperty.id, applicant.id, {
                                  vettingScorecard: scorecard,
                                  ...(shouldAdvance ? { status: 'Vetted' } : {}),
                                });
                              }}
                              onApplyDeposit={(depositZAR) => {
                                setPlacingDeposit(depositZAR);
                                updateRentalApplicant(activeProperty.id, applicant.id, {
                                  recommendedDepositZAR: depositZAR,
                                });
                                onShowToast?.(
                                  `Applied recommended deposit (${formatZAR(depositZAR)})`
                                );
                              }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <label
                            htmlFor={`${uid}-place-start-${applicant.id}`}
                            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
                          >
                            Start Date
                          </label>
                          <input
                            id={`${uid}-place-start-${applicant.id}`}
                            type="date"
                            required
                            value={placingStartDate}
                            onChange={(e) => setPlacingStartDate(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`${uid}-place-end-${applicant.id}`}
                            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
                          >
                            End Date
                          </label>
                          <input
                            id={`${uid}-place-end-${applicant.id}`}
                            type="date"
                            required
                            value={placingEndDate}
                            onChange={(e) => setPlacingEndDate(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`${uid}-place-rent-${applicant.id}`}
                            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
                          >
                            Monthly Rent (ZAR)
                          </label>
                          <input
                            id={`${uid}-place-rent-${applicant.id}`}
                            type="number"
                            min={0}
                            required
                            value={placingRent}
                            onChange={(e) =>
                              setPlacingRent(Math.max(0, Number(e.target.value) || 0))
                            }
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white font-bold tabular-nums focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`${uid}-place-dep-${applicant.id}`}
                            className="block text-[10px] font-semibold text-slate-600 mb-0.5"
                          >
                            Deposit (ZAR)
                          </label>
                          <input
                            id={`${uid}-place-dep-${applicant.id}`}
                            type="number"
                            min={0}
                            required
                            value={placingDeposit}
                            onChange={(e) =>
                              setPlacingDeposit(Math.max(0, Number(e.target.value) || 0))
                            }
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white tabular-nums focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-emerald-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={declineCompeting}
                            onChange={(e) => setDeclineCompeting(e.target.checked)}
                            className="w-3.5 h-3.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>Auto-decline competing applicants for this unit</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPlacingApplicantId(null)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold shadow-2xs cursor-pointer"
                          >
                            Confirm Placement
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="h-4 shrink-0" aria-hidden="true" />
      </div>
      </div>
    </div>
  );
}

export default RentalApplicantsModal;
