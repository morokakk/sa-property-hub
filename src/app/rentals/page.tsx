'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import TopHeader from '@/components/navigation/TopHeader';
import { useRentalPortfolio, useRentalModalState, usePaymentModal, useWriteOffModal, useDirectPdfUpload } from '@/hooks/rentals';
import { RentalSummaryKpis } from '@/components/rentals/RentalSummaryKpis';
import { ManagedRentalSummaryKpis } from '@/components/rentals/ManagedRentalSummaryKpis';
import ActualVsBudgetKpiStrip from '@/components/dashboard/ActualVsBudgetKpiStrip';
import { RentalViewTabs } from '@/components/rentals/RentalViewTabs';
import { RentalCard } from '@/components/rentals/RentalCard';
import { RentalSoldCard } from '@/components/rentals/RentalSoldCard';
import RentalExportDropdown from '@/components/rentals/RentalExportDropdown';
import dynamic from 'next/dynamic';
import type { ValidationErrorItem } from '@/lib/import/excelImport';
import type {
  RentalProperty,
  RentalApplicant,
  RentalApplicantStatus,
  MaintenanceLog,
  MeterReading,
  TenantPaymentRecord,
} from '@/types';
import type { CommissionInvoiceItem } from '@/types/mandates';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { calculateGrossYield, calculateDisposalMetrics } from '@/lib/calculations/rentals';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import {
  extractPortfolioGroups,
  groupRentalsByPortfolio,
  normalizePortfolioGroupName,
  UNGROUPED_PORTFOLIO_KEY,
} from '@/lib/calculations/portfolioGroups';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { toManagedDisplayProperty } from '@/lib/mandates/toManagedDisplayProperty';
import { respondToMandateInvite } from '@/app/actions/propertyMandates';
import {
  managerLogMaintenance,
  managerLogMeterReading,
  managerRecordPayment,
  managerUpsertApplicant,
} from '@/app/actions/managedPropertyWrites';
import {
  buildManagedPaymentFlightKey,
  runWithManagedPaymentLock,
} from '@/lib/mandates/managedPaymentGuard';
import { supabase } from '@/lib/supabaseClient';

const ValidationErrorModal = dynamic(() => import('@/components/common/ValidationErrorModal'), { ssr: false });
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import ImportAuthGateModal from '@/components/common/ImportAuthGateModal';
import LocalBackupNudgeBanner, {
  tryShowLocalBackupNudge,
} from '@/components/common/LocalBackupNudgeBanner';
import { isDemoRentalProperty } from '@/lib/db/mergePortfolioState';
const TenantStatement = dynamic(() => import('@/components/rentals/TenantStatement'), { ssr: false });
const MeterReadingsModal = dynamic(() => import('@/components/rentals/MeterReadingsModal'), { ssr: false });
const UnifiedPdfVerificationModal = dynamic(() => import('@/components/rentals/UnifiedPdfVerificationModal'), { ssr: false });
const RentalFormModal = dynamic(() => import('@/components/rentals/modals/RentalFormModal').then((m) => m.RentalFormModal), { ssr: false });
const RefinanceModal = dynamic(() => import('@/components/rentals/modals/RefinanceModal').then((m) => m.RefinanceModal), { ssr: false });
const RefinanceAuditModal = dynamic(() => import('@/components/rentals/modals/RefinanceAuditModal').then((m) => m.RefinanceAuditModal), { ssr: false });
const MaintenanceModal = dynamic(() => import('@/components/rentals/modals/MaintenanceModal').then((m) => m.MaintenanceModal), { ssr: false });
const ExitSaleModal = dynamic(() => import('@/components/rentals/modals/ExitSaleModal').then((m) => m.ExitSaleModal), { ssr: false });
const SarbPmtModal = dynamic(() => import('@/components/rentals/modals/SarbPmtModal').then((m) => m.SarbPmtModal), { ssr: false });
const PaymentModal = dynamic(() => import('@/components/rentals/modals/PaymentModal').then((m) => m.PaymentModal), { ssr: false });
const WriteOffModal = dynamic(() => import('@/components/rentals/modals/WriteOffModal').then((m) => m.WriteOffModal), { ssr: false });
const TenantNoticeModal = dynamic(() => import('@/components/rentals/modals/TenantNoticeModal').then((m) => m.TenantNoticeModal), { ssr: false });
const RentalApplicantsModal = dynamic(() => import('@/components/rentals/modals/RentalApplicantsModal').then((m) => m.RentalApplicantsModal), { ssr: false });
const SupplierDirectoryModal = dynamic(() => import('@/components/common/SupplierDirectoryModal').then((m) => m.SupplierDirectoryModal), { ssr: false });
const ProjectTasksModal = dynamic(() => import('@/components/common/ProjectTasksModal'), { ssr: false });
const DelegatePropertyModal = dynamic(
  () => import('@/components/rentals/modals/DelegatePropertyModal').then((m) => m.DelegatePropertyModal),
  { ssr: false }
);
const NotifyOwnerModal = dynamic(
  () => import('@/components/mandates/NotifyOwnerModal').then((m) => m.NotifyOwnerModal),
  { ssr: false }
);
const OwnerMandateActivityDrawer = dynamic(
  () => import('@/components/mandates/OwnerMandateActivityDrawer').then((m) => m.OwnerMandateActivityDrawer),
  { ssr: false }
);
const CommissionInvoiceModal = dynamic(
  () => import('@/components/mandates/CommissionInvoiceModal').then((m) => m.CommissionInvoiceModal),
  { ssr: false }
);
const BulkCommissionInvoiceModal = dynamic(
  () => import('@/components/mandates/BulkCommissionInvoiceModal').then((m) => m.BulkCommissionInvoiceModal),
  { ssr: false }
);
const CommissionInvoicePrintModal = dynamic(
  () => import('@/components/mandates/CommissionInvoicePrintModal').then((m) => m.CommissionInvoicePrintModal),
  { ssr: false }
);
const ManagerCommissionLedgerDrawer = dynamic(
  () => import('@/components/mandates/ManagerCommissionLedgerDrawer').then((m) => m.ManagerCommissionLedgerDrawer),
  { ssr: false }
);
import { Sparkles, Plus, CheckCircle2, Building2, Archive, Loader2, Check, X, Pencil, RotateCcw, Store, Search, ShieldCheck, Bell, Folder, ChevronDown, ChevronRight, Users, ReceiptText } from 'lucide-react';
import { usePortfolioStore, countMissingRentalReminders } from '@/lib/store/usePortfolioStore';
import { isTaskOverdue } from '@/lib/calculations/taskCalendar';
import { formatDateParts } from '@/lib/calculations/recurrence';
import { formatZAR, formatPercent, formatDate } from '@/lib/formatters';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';

function matchesRentalQuery(property: RentalProperty, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystacks = [
    property.title,
    property.address,
    property.city,
    property.province,
    property.propertyType,
    property.agencyName,
    property.portfolioGroup,
    ...(property.leases || []).flatMap((l) => [l.tenantName, l.unitName]),
  ];
  return haystacks.some((val) => Boolean(val && val.toLowerCase().includes(q)));
}

export default function RentalPortfolioPage() {
  const { rentals, activeRentals, soldRentals, summary, investorProfile, viewTab, setViewTab, forecastView, setForecastView, feedbackToast, showToast, handleExportCsv, handleExportAccountantJournal, handleExportItr12, handleDeleteProperty, handleReopenProperty, handleMarkMonthPaid, handleAddRental } = useRentalPortfolio();
  const modals = useRentalModalState();
  const paymentModal = usePaymentModal();
  const writeOffModal = useWriteOffModal();
  const directPdf = useDirectPdfUpload(usePortfolioStore((s) => s.aiSettings));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [showImportAuthGate, setShowImportAuthGate] = useState(false);
  const [showLocalBackupNudge, setShowLocalBackupNudge] = useState(false);
  const [validationErrors, setValidationErrors] = useState<ValidationErrorItem[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'ledger'>('cards');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSuppliersOpen, setIsSuppliersOpen] = useState(false);
  const [portfolioScope, setPortfolioScope] = useState<'owned' | 'managed'>('owned');
  const [selectedOwnerFilter, setSelectedOwnerFilter] = useState<string>('all');
  const [managedSearchQuery, setManagedSearchQuery] = useState('');
  const [delegateModalState, setDelegateModalState] = useState<{
    primaryProperty: RentalProperty;
    initialPropertyIds: string[];
    bulkHeaderLabel?: string;
  } | null>(null);
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [pendingReopenProperty, setPendingReopenProperty] = useState<{
    id: string;
    title: string;
    netCashProceedsZAR: number;
  } | null>(null);

  useEffect(() => {
    const banner = modals.refinanceSuccessBanner;
    if (!banner?.rentalId) return;
    const target = rentals.find((r) => r.id === banner.rentalId);
    if (!target || (target.refinanceHistory?.length ?? 0) === 0) {
      modals.clearRefinanceBanner();
    }
  }, [rentals, modals.refinanceSuccessBanner, modals.clearRefinanceBanner]);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedPropertyIds, setSelectedPropertyIds] = useState<string[]>([]);
  const [isAssignGroupOpen, setIsAssignGroupOpen] = useState(false);
  const [assignGroupInput, setAssignGroupInput] = useState('');
  const [respondingMandateId, setRespondingMandateId] = useState<string | null>(null);
  const [isOwnerActivityOpen, setIsOwnerActivityOpen] = useState(false);
  const [managedMaintenanceMandateId, setManagedMaintenanceMandateId] = useState<string | null>(null);
  const [managedMeterMandateId, setManagedMeterMandateId] = useState<string | null>(null);
  const [managedStatementMandateId, setManagedStatementMandateId] = useState<string | null>(null);
  const [managedNotifyMandateId, setManagedNotifyMandateId] = useState<string | null>(null);
  const [managedApplicantsTarget, setManagedApplicantsTarget] = useState<{
    mandateId: string;
    propertyId: string;
    initialUnitFilter?: string;
  } | null>(null);
  const [commissionInvoiceMandateId, setCommissionInvoiceMandateId] = useState<string | null>(null);
  const [isBulkCommissionOpen, setIsBulkCommissionOpen] = useState(false);
  const [isCommissionLedgerOpen, setIsCommissionLedgerOpen] = useState(false);
  const [printingInvoice, setPrintingInvoice] = useState<CommissionInvoiceItem | null>(null);
  const [managedPaymentTarget, setManagedPaymentTarget] = useState<{
    mandateId: string;
    propertyId: string;
    initialMonth?: string;
    initialAmount?: number;
    initialLeaseId?: string;
  } | null>(null);
  const inFlightManagedPaymentKeysRef = useRef<Set<string>>(new Set());
  const [inFlightManagedPaymentKeys, setInFlightManagedPaymentKeys] = useState<string[]>([]);
  const bulkAddRentals = usePortfolioStore((s) => s.bulkAddRentals);
  const setRentalsPortfolioGroup = usePortfolioStore((s) => s.setRentalsPortfolioGroup);
  const tasks = usePortfolioStore((s) => s.tasks);

  const storeIsAuthenticated = useCloudSyncStore((s) => s.isAuthenticated);
  const isAuthenticated =
    typeof window === 'undefined'
      ? useCloudSyncStore.getState().isAuthenticated
      : storeIsAuthenticated;
  const storeManagedRentals = useManagedRentalsStore((s) => s.managedRentals);
  const storeIncomingMandates = useManagedRentalsStore((s) => s.incomingMandates);
  const managedRentals =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().managedRentals
      : storeManagedRentals;
  const incomingMandates =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().incomingMandates
      : storeIncomingMandates;
  const storeOwnerMandates = useManagedRentalsStore((s) => s.ownerMandates);
  const storeOwnerActivity = useManagedRentalsStore((s) => s.ownerActivity);
  const storeOwnerInvoices = useManagedRentalsStore((s) => s.ownerCommissionInvoices);
  const storeManagerCommissionInvoices = useManagedRentalsStore(
    (s) => s.managerCommissionInvoices
  );
  const storeUnreadEscalationCount = useManagedRentalsStore((s) => s.unreadEscalationCount);
  const ownerMandates =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().ownerMandates
      : storeOwnerMandates;
  const ownerActivity =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().ownerActivity
      : storeOwnerActivity;
  const ownerCommissionInvoices =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().ownerCommissionInvoices
      : storeOwnerInvoices;
  const managerCommissionInvoices =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().managerCommissionInvoices
      : storeManagerCommissionInvoices;
  const unreadEscalationCount =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().unreadEscalationCount
      : storeUnreadEscalationCount;
  const fetchManagedPortfolio = useManagedRentalsStore((s) => s.fetchManagedPortfolio);
  const fetchOwnerMandates = useManagedRentalsStore((s) => s.fetchOwnerMandates);
  const fetchOwnerActivity = useManagedRentalsStore((s) => s.fetchOwnerActivity);
  const fetchManagerCommissionInvoices = useManagedRentalsStore(
    (s) => s.fetchManagerCommissionInvoices
  );
  const appendManagedMaintenanceLog = useManagedRentalsStore((s) => s.appendManagedMaintenanceLog);
  const appendManagedMeterReading = useManagedRentalsStore((s) => s.appendManagedMeterReading);
  const appendManagedPaymentRecord = useManagedRentalsStore((s) => s.appendManagedPaymentRecord);
  const upsertManagedApplicant = useManagedRentalsStore((s) => s.upsertManagedApplicant);

  useEffect(() => {
    if (!isAuthenticated) {
      setPortfolioScope('owned');
      setDelegateModalState(null);
      setIsOwnerActivityOpen(false);
      setManagedMaintenanceMandateId(null);
      setManagedMeterMandateId(null);
      setManagedStatementMandateId(null);
      setManagedNotifyMandateId(null);
      setManagedApplicantsTarget(null);
      setCommissionInvoiceMandateId(null);
      setIsBulkCommissionOpen(false);
      setIsCommissionLedgerOpen(false);
      setPrintingInvoice(null);
      setManagedPaymentTarget(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (typeof supabase.auth.getSession !== 'function') return;
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || cancelled) return;
        await Promise.all([
          fetchManagedPortfolio(token),
          fetchManagerCommissionInvoices(token),
          fetchOwnerMandates(token),
          fetchOwnerActivity(token),
        ]);
      } catch {
        // Non-blocking
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    fetchManagedPortfolio,
    fetchManagerCommissionInvoices,
    fetchOwnerMandates,
    fetchOwnerActivity,
  ]);

  const pendingIncomingMandates = useMemo(
    () => incomingMandates.filter((m) => m.status === 'pending'),
    [incomingMandates]
  );

  const showPortfolioSwitcher =
    isAuthenticated &&
    (managedRentals.length > 0 ||
      pendingIncomingMandates.length > 0 ||
      managerCommissionInvoices.length > 0);

  const activeManagedMandateIds = useMemo(
    () => new Set(managedRentals.map((p) => p.mandate.id)),
    [managedRentals]
  );

  const showOwnerManagerActivity =
    isAuthenticated &&
    (ownerMandates.length > 0 || ownerActivity.length > 0 || ownerCommissionInvoices.length > 0);

  const activeManagedCommissionProp = useMemo(
    () =>
      commissionInvoiceMandateId
        ? managedRentals.find((p) => p.mandate.id === commissionInvoiceMandateId) || null
        : null,
    [commissionInvoiceMandateId, managedRentals]
  );

  const activeManagedMaintenanceProp = useMemo(
    () =>
      managedMaintenanceMandateId
        ? managedRentals.find((p) => p.mandate.id === managedMaintenanceMandateId) || null
        : null,
    [managedMaintenanceMandateId, managedRentals]
  );

  const activeManagedMeterProp = useMemo(
    () =>
      managedMeterMandateId
        ? managedRentals.find((p) => p.mandate.id === managedMeterMandateId) || null
        : null,
    [managedMeterMandateId, managedRentals]
  );

  const activeManagedStatementProp = useMemo(
    () =>
      managedStatementMandateId
        ? managedRentals.find((p) => p.mandate.id === managedStatementMandateId) || null
        : null,
    [managedStatementMandateId, managedRentals]
  );

  const activeManagedNotifyProp = useMemo(
    () =>
      managedNotifyMandateId
        ? managedRentals.find((p) => p.mandate.id === managedNotifyMandateId) || null
        : null,
    [managedNotifyMandateId, managedRentals]
  );

  const activeManagedApplicantsProp = useMemo(
    () =>
      managedApplicantsTarget
        ? managedRentals.find((p) => p.mandate.id === managedApplicantsTarget.mandateId) || null
        : null,
    [managedApplicantsTarget, managedRentals]
  );

  const activeManagedPaymentProp = useMemo(
    () =>
      managedPaymentTarget
        ? managedRentals.find((p) => p.mandate.id === managedPaymentTarget.mandateId) || null
        : null,
    [managedPaymentTarget, managedRentals]
  );

  const getAccessToken = async (): Promise<string | null> => {
    try {
      if (typeof supabase.auth.getSession !== 'function') return null;
      const { data } = await supabase.auth.getSession();
      return data?.session?.access_token || null;
    } catch {
      return null;
    }
  };

  const handleManagedLogMaintenance = async (
    propertyId: string,
    mandateId: string,
    payload: Omit<MaintenanceLog, 'id'>
  ): Promise<{ success: boolean; error?: string }> => {
    const token = await getAccessToken();
    if (!token) {
      return { success: false, error: 'Session expired. Please sign in again.' };
    }
    const res = await managerLogMaintenance({
      propertyId,
      mandateId,
      issueDescription: payload.issueDescription,
      category: payload.category,
      contractorName: payload.contractorName,
      costZAR: payload.costZAR,
      status: payload.status,
      invoiceRef: payload.invoiceRef,
      dateLogged: payload.dateLogged,
      accessToken: token,
    });
    if (!res.success || !res.log) {
      return { success: false, error: res.error || 'Failed to log maintenance.' };
    }
    appendManagedMaintenanceLog(propertyId, res.log as MaintenanceLog, mandateId);
    showToast('Maintenance ticket logged.');
    return { success: true };
  };

  const handleManagedAddMeterReading = async (
    propertyId: string,
    mandateId: string,
    reading: Omit<MeterReading, 'id' | 'createdAt'>
  ): Promise<{ success: boolean; error?: string }> => {
    const token = await getAccessToken();
    if (!token) {
      return { success: false, error: 'Session expired. Please sign in again.' };
    }
    const res = await managerLogMeterReading({
      propertyId,
      mandateId,
      utilityType: reading.utilityType,
      readingValue: reading.readingValue,
      date: reading.date,
      previousReadingValue: reading.previousReadingValue,
      consumption: reading.consumption,
      meterNumber: reading.meterNumber,
      readingType: reading.readingType,
      photoUrl: reading.photoUrl,
      notes: reading.notes,
      accessToken: token,
    });
    if (!res.success || !res.reading) {
      return { success: false, error: res.error || 'Failed to log meter reading.' };
    }
    appendManagedMeterReading(propertyId, res.reading as MeterReading, mandateId);
    showToast('Meter reading logged.');
    return { success: true };
  };

  const handleManagedSavePayment = async (
    propertyId: string,
    mandateId: string,
    payload: Omit<TenantPaymentRecord, 'id'>
  ) => {
    const targetProp = managedRentals.find((p) => p.mandate.id === mandateId);
    if (!targetProp || targetProp.mandate.accessLevel !== 'full_agent') {
      showToast('Recording payments requires Full Managing Agent access.');
      return;
    }
    const resolvedLeaseId =
      payload.leaseId ||
      (targetProp.leases || []).find((l) => l.status !== 'Vacant')?.id ||
      targetProp.leases?.[0]?.id ||
      '';
    if (!resolvedLeaseId) {
      showToast('No active lease found on this property.');
      return;
    }
    const flightKey = buildManagedPaymentFlightKey(
      propertyId,
      resolvedLeaseId,
      payload.periodMonth || payload.paymentDate.slice(0, 7)
    );
    await runWithManagedPaymentLock(
      inFlightManagedPaymentKeysRef.current,
      flightKey,
      () => setInFlightManagedPaymentKeys(Array.from(inFlightManagedPaymentKeysRef.current)),
      async () => {
        const token = await getAccessToken();
        if (!token) {
          showToast('Session expired. Please sign in again.');
          return;
        }
        const res = await managerRecordPayment({
          propertyId,
          mandateId,
          leaseId: resolvedLeaseId,
          amountReceivedZAR: payload.amountReceivedZAR,
          periodMonth: payload.periodMonth,
          paymentDate: payload.paymentDate,
          paymentMethod: payload.paymentMethod,
          reference: payload.reference,
          notes: payload.notes,
          allocations: payload.allocations,
          accessToken: token,
        });
        if (!res.success || !res.payment) {
          showToast(res.error || 'Failed to record tenant payment.');
          return;
        }
        appendManagedPaymentRecord(propertyId, res.payment as TenantPaymentRecord, mandateId);
        trackPrivacySafeEvent('lease_payment_logged', {
          isMultiLet: (targetProp.leases?.length ?? 0) > 1,
          hasPaymentRef: Boolean(payload.reference && payload.reference.trim().length > 0),
        });
        setManagedPaymentTarget(null);
        showToast(`Payment of ${formatZAR(payload.amountReceivedZAR)} recorded.`);
      }
    );
  };

  const handleManagedMarkMonthPaid = async (
    propertyId: string,
    mandateId: string,
    month: string,
    amountDue: number,
    leaseId?: string
  ) => {
    if (amountDue <= 0) return;
    await handleManagedSavePayment(propertyId, mandateId, {
      propertyId,
      leaseId,
      periodMonth: month,
      paymentDate: new Date().toISOString().split('T')[0],
      amountReceivedZAR: amountDue,
      paymentMethod: 'EFT',
      reference: 'Full Month Paid',
      createdAt: new Date().toISOString(),
      allocations: [{ periodMonth: month, amountZAR: amountDue }],
    });
  };

  const handleManagedUpsertApplicant = async (
    propertyId: string,
    mandateId: string,
    applicant: Partial<RentalApplicant> & {
      fullName: string;
      phone: string;
      unitName: string;
      monthlyBudgetZAR: number;
      status: RentalApplicantStatus;
    },
    notifyOwner = false
  ): Promise<{ success: boolean; applicant?: RentalApplicant; error?: string }> => {
    const token = await getAccessToken();
    if (!token) {
      return { success: false, error: 'Session expired. Please sign in again.' };
    }
    const res = await managerUpsertApplicant({
      propertyId,
      mandateId,
      applicant,
      notifyOwner,
      accessToken: token,
    });
    if (!res.success || !res.applicant) {
      return { success: false, error: res.error || 'Failed to save applicant.' };
    }
    upsertManagedApplicant(propertyId, res.applicant, mandateId);
    return { success: true, applicant: res.applicant };
  };

  useEffect(() => {
    if (!showPortfolioSwitcher || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('scope') === 'managed') {
      setPortfolioScope('managed');
    }
  }, [showPortfolioSwitcher]);

  const activeOwnerMandatesByPropId = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of ownerMandates) {
      if (m.status === 'active') {
        map.set(m.propertyId, (map.get(m.propertyId) || 0) + 1);
      }
    }
    return map;
  }, [ownerMandates]);

  const fullAgentManagedCount = useMemo(
    () =>
      managedRentals.filter(
        (prop) => prop.mandate.accessLevel === 'full_agent' && prop.mandate.status === 'active'
      ).length,
    [managedRentals]
  );

  const distinctManagedOwners = useMemo(() => {
    const map = new Map<string, string>();
    for (const prop of managedRentals) {
      const ownerId = prop.mandate.ownerUserId;
      if (!map.has(ownerId)) {
        map.set(ownerId, prop.statementIssuerProfile.entityName || 'Property Owner');
      }
    }
    return Array.from(map.entries()).map(([ownerUserId, label]) => ({ ownerUserId, label }));
  }, [managedRentals]);

  const filteredManagedRentals = useMemo(() => {
    const q = managedSearchQuery.trim().toLowerCase();
    return managedRentals.filter((prop) => {
      if (selectedOwnerFilter !== 'all' && prop.mandate.ownerUserId !== selectedOwnerFilter) {
        return false;
      }
      if (!q) return true;
      const haystacks = [
        prop.title,
        prop.address,
        prop.city,
        prop.province,
        prop.statementIssuerProfile.entityName,
        ...(prop.leases || []).flatMap((l) => [l.tenantName, l.unitName]),
      ];
      return haystacks.some((val) => Boolean(val && val.toLowerCase().includes(q)));
    });
  }, [managedRentals, selectedOwnerFilter, managedSearchQuery]);

  const handleRespondToInvite = async (mandateId: string, decision: 'accept' | 'decline') => {
    setRespondingMandateId(mandateId);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) {
        showToast('Please sign in again to respond to this invitation.');
        return;
      }
      const res = await respondToMandateInvite(token, mandateId, decision);
      if (!res.success) {
        showToast(res.error || 'Failed to update mandate invitation.');
        return;
      }
      await fetchManagedPortfolio(token);
      showToast(
        decision === 'accept'
          ? 'Mandate accepted! Delegated property is now visible.'
          : 'Mandate invitation declined.'
      );
    } finally {
      setRespondingMandateId(null);
    }
  };

  const noop = () => {};

  const rentalTasksMetaMap = useMemo(() => {
    const now = new Date();
    const todayISO = formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const map = new Map<string, { openCount: number; overdueCount: number }>();
    for (const t of tasks) {
      if (t.linkedEntity?.type !== 'rental' || !t.linkedEntity?.id || t.status === 'Completed') {
        continue;
      }
      const entry = map.get(t.linkedEntity.id) || { openCount: 0, overdueCount: 0 };
      entry.openCount += 1;
      if (isTaskOverdue(t, todayISO)) {
        entry.overdueCount += 1;
      }
      map.set(t.linkedEntity.id, entry);
    }
    return map;
  }, [tasks]);

  const liveTasksProperty = useMemo(() => {
    if (!modals.tasksProperty) return null;
    return rentals.find((r) => r.id === modals.tasksProperty!.id) || modals.tasksProperty;
  }, [modals.tasksProperty, rentals]);

  const missingRentalRemindersCount = useMemo(() => {
    if (!liveTasksProperty) return 0;
    return countMissingRentalReminders(tasks, liveTasksProperty);
  }, [tasks, liveTasksProperty]);

  const filteredActiveRentals = useMemo(
    () => activeRentals.filter((property) => matchesRentalQuery(property, searchQuery)),
    [activeRentals, searchQuery]
  );

  const existingGroups = useMemo(
    () => extractPortfolioGroups(activeRentals),
    [activeRentals]
  );

  const activeGroupBucketsAll = useMemo(
    () => groupRentalsByPortfolio(activeRentals),
    [activeRentals]
  );

  useEffect(() => {
    if (selectedGroupFilter === 'all') return;
    const stillExists = activeGroupBucketsAll.some((b) => b.key === selectedGroupFilter);
    if (!stillExists) {
      setSelectedGroupFilter('all');
    }
  }, [activeGroupBucketsAll, selectedGroupFilter]);

  useEffect(() => {
    if (portfolioScope !== 'owned' || viewTab !== 'active') {
      setIsSelectMode(false);
      setSelectedPropertyIds([]);
      setIsAssignGroupOpen(false);
    }
  }, [portfolioScope, viewTab]);

  const groupFilteredActiveRentals = useMemo(() => {
    if (existingGroups.length === 0 || selectedGroupFilter === 'all') {
      return filteredActiveRentals;
    }
    return filteredActiveRentals.filter((r) => {
      const normalized = normalizePortfolioGroupName(r.portfolioGroup);
      if (selectedGroupFilter === UNGROUPED_PORTFOLIO_KEY) {
        return !normalized;
      }
      return normalized?.toLowerCase() === selectedGroupFilter;
    });
  }, [existingGroups.length, selectedGroupFilter, filteredActiveRentals]);

  const groupedActiveBuckets = useMemo(
    () => (existingGroups.length > 0 ? groupRentalsByPortfolio(groupFilteredActiveRentals) : []),
    [existingGroups.length, groupFilteredActiveRentals]
  );

  const toggleSelectProperty = (propertyId: string) => {
    setSelectedPropertyIds((prev) =>
      prev.includes(propertyId) ? prev.filter((id) => id !== propertyId) : [...prev, propertyId]
    );
  };

  const toggleGroupCollapsed = (groupKey: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const openDelegateForProperties = (propsList: RentalProperty[], bulkHeaderLabel?: string) => {
    if (propsList.length === 0) return;
    setDelegateModalState({
      primaryProperty: propsList[0],
      initialPropertyIds: propsList.map((p) => p.id),
      bulkHeaderLabel,
    });
  };

  const handleApplyGroupAssignment = (groupName: string | undefined) => {
    if (selectedPropertyIds.length === 0) return;
    const normalized = normalizePortfolioGroupName(groupName);
    setRentalsPortfolioGroup(selectedPropertyIds, normalized);
    const count = selectedPropertyIds.length;
    setIsAssignGroupOpen(false);
    setAssignGroupInput('');
    setSelectedPropertyIds([]);
    setIsSelectMode(false);
    showToast(
      normalized
        ? `Assigned ${count} ${count === 1 ? 'property' : 'properties'} to "${normalized}"`
        : `Removed ${count} ${count === 1 ? 'property' : 'properties'} from portfolio group`
    );
  };

  const filteredSoldRentals = useMemo(
    () => soldRentals.filter((property) => matchesRentalQuery(property, searchQuery)),
    [soldRentals, searchQuery]
  );

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    try {
      const { parseImportFile } = await import('@/lib/import/excelImport');
      const result = await parseImportFile<any>(file, 'rentals');
      if (!result.success) {
        setValidationErrors(result.errors);
        setErrorModalOpen(true);
      } else {
        const stats = bulkAddRentals(result.data);
        let msg = `Successfully imported ${stats.addedCount} rental properties!`;
        if (stats.duplicateCount > 0) {
          msg += ` (${stats.duplicateCount} duplicate properties detected)`;
        }
        if (result.warnings.length > 0) {
          msg += ` Note: ${result.warnings[0]}`;
        }
        showToast(msg);
      }
    } catch (err) {
      console.error('Rental import error:', err);
      showToast('Failed to parse import file');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const { downloadRentalsTemplate } = await import('@/lib/import/excelImport');
      await downloadRentalsTemplate();
      showToast('Downloaded Rental Portfolio template (.xlsx)');
    } catch (err) {
      console.error('Template download error:', err);
      showToast('Failed to generate template workbook');
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <TopHeader
        title="Rental Portfolio"
        subtitle="Manage active income properties, tenant leases, trust deposits, and maintenance histories"
        actionButton={
          portfolioScope === 'managed' ? undefined : (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                const f = Array.from(e.target.files || []);
                if (f.length) directPdf.enqueueFiles(f.slice(0, 3));
                e.target.value = '';
              }}
            />
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleExcelUpload}
            />

            {/* 1. Primary CTA: Add Rental Property (Emerald solid button) */}
            <button
              id="rentals-add-property-btn"
              data-testid="add-rental-btn"
              onClick={modals.openAddRental}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors shadow-xs"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Rental Property</span>
            </button>

            {/* 2. AI Action: Smart Document Import (Neutral slate button) */}
            <button
              id="rentals-import"
              data-testid="smart-doc-import"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors shadow-xs"
              title="Upload utility bills, municipal rates or lease agreements via OCR"
            >
              <Sparkles className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Smart Document Import</span>
            </button>

            {/* 3. Unified Dropdown: Data & Exports */}
            <RentalExportDropdown
              id="rentals-itr12"
              label="Data & Exports"
              onTriggerImport={() => {
                if (!isAuthenticated) {
                  setShowImportAuthGate(true);
                  return;
                }
                excelInputRef.current?.click();
              }}
              onDownloadTemplate={handleDownloadTemplate}
              onExportCsv={handleExportCsv}
              onExportAccountantJournal={handleExportAccountantJournal}
              onExportItr12={() => handleExportItr12()}
            />

            {/* 4. Trade & Contractor Directory */}
            <button
              type="button"
              data-testid="rentals-suppliers-btn"
              onClick={() => setIsSuppliersOpen(true)}
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" />
              <span>Suppliers</span>
            </button>

            {/* 5. Owner Manager Activity & Escalations Inbox (Only when owner has mandates or activity) */}
            {showOwnerManagerActivity && (
              <button
                type="button"
                data-testid="owner-manager-activity-btn"
                onClick={() => setIsOwnerActivityOpen(true)}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                title="Review property manager activity and escalations"
              >
                <Bell className="w-3.5 h-3.5 text-slate-600 shrink-0" strokeWidth={1.75} />
                <span>Manager Activity</span>
                {unreadEscalationCount > 0 && (
                  <span
                    data-testid="owner-activity-unread-badge"
                    className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold tabular-nums"
                  >
                    {unreadEscalationCount}
                  </span>
                )}
              </button>
            )}
          </div>
          )
        }
      />
      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
        <LocalBackupNudgeBanner
          isVisible={showLocalBackupNudge && !isAuthenticated}
          returnTo="/rentals"
          onDismiss={() => setShowLocalBackupNudge(false)}
        />
        {showPortfolioSwitcher && (
          <div
            data-testid="rentals-portfolio-scope-switcher"
            className="flex flex-wrap items-center gap-2"
          >
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                data-testid="scope-owned-btn"
                onClick={() => setPortfolioScope('owned')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  portfolioScope === 'owned'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Portfolio ({activeRentals.length})
              </button>
              <button
                type="button"
                data-testid="scope-managed-btn"
                onClick={() => setPortfolioScope('managed')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  portfolioScope === 'managed'
                    ? 'bg-white text-emerald-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Managed for Clients ({managedRentals.length})</span>
                {pendingIncomingMandates.length > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                    +{pendingIncomingMandates.length} invite{pendingIncomingMandates.length > 1 ? 's' : ''}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {portfolioScope === 'managed' && showPortfolioSwitcher ? (
          <div data-testid="managed-portfolio-view" className="space-y-6">
            {/* Pending Invites Banner */}
            {pendingIncomingMandates.length > 0 && (
              <div
                data-testid="pending-mandates-banner"
                className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Pending Management {pendingIncomingMandates.length === 1 ? 'Invitation' : 'Invitations'} (
                    {pendingIncomingMandates.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {pendingIncomingMandates.map((invite) => (
                    <div
                      key={invite.id}
                      className="bg-white rounded-lg border border-amber-200/80 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div
                          data-testid={`pending-invite-property-title-${invite.id}`}
                          className="font-bold text-slate-900 truncate"
                        >
                          {invite.propertyTitle || 'Rental Property'}
                          {invite.propertyCity && (
                            <span className="font-medium text-slate-500">
                              {' '}• {invite.propertyCity}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700">
                          {invite.accessLevel === 'full_agent'
                            ? 'Full Managing Agent'
                            : 'Operations Manager'}{' '}
                          Mandate
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {invite.collectionModel === 'agency_trust'
                            ? 'Agency Trust Collection'
                            : 'Owner Direct Collection'}{' '}
                          •{' '}
                          {invite.commissionBasis === 'fixed_fee'
                            ? `${formatZAR(invite.fixedMonthlyFeeZAR || 0)}/mo`
                            : `${invite.commissionPercent}%${invite.vatApplicable ? ' + VAT' : ''}`}{' '}
                          • Expires {formatDate(invite.expiresAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={respondingMandateId === invite.id}
                          onClick={() => handleRespondToInvite(invite.id, 'accept')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs cursor-pointer disabled:opacity-60"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={respondingMandateId === invite.id}
                          onClick={() => handleRespondToInvite(invite.id, 'decline')}
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-xs cursor-pointer disabled:opacity-60"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Zero-Active-Mandates Historical Commission Access */}
            {managedRentals.length === 0 && managerCommissionInvoices.length > 0 && (
              <div
                data-testid="revoked-manager-ledger-card"
                className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <ReceiptText className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                    <span>Historical Commission Invoices</span>
                  </div>
                  <p className="text-xs text-slate-600 max-w-xl">
                    You have no active managed properties right now, but your past SARS tax and commission invoices remain archived for viewing, printing, and accountant CSV export.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="manager-commission-ledger-btn"
                  onClick={() => setIsCommissionLedgerOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-xs text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <ReceiptText className="w-4 h-4 text-slate-600 shrink-0" strokeWidth={1.75} />
                  <span>Commission Ledger ({managerCommissionInvoices.length})</span>
                </button>
              </div>
            )}

            {/* Operational KPIs, Filter & Cards (only when ≥1 active managed property) */}
            {managedRentals.length > 0 && (
              <>
                <ManagedRentalSummaryKpis properties={filteredManagedRentals} />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  {distinctManagedOwners.length >= 2 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedOwnerFilter('all')}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          selectedOwnerFilter === 'all'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        All Owners ({managedRentals.length})
                      </button>
                      {distinctManagedOwners.map((o) => (
                        <button
                          key={o.ownerUserId}
                          type="button"
                          onClick={() => setSelectedOwnerFilter(o.ownerUserId)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                            selectedOwnerFilter === o.ownerUserId
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={managedSearchQuery}
                        onChange={(e) => setManagedSearchQuery(e.target.value)}
                        placeholder="Search managed properties..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    {fullAgentManagedCount >= 2 && (
                      <button
                        type="button"
                        data-testid="managed-bulk-commission-btn"
                        onClick={() => setIsBulkCommissionOpen(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        <ReceiptText className="w-4 h-4 text-slate-600 shrink-0" strokeWidth={1.75} />
                        Bulk Commission
                      </button>
                    )}
                    {(fullAgentManagedCount > 0 || managerCommissionInvoices.length > 0) && (
                      <button
                        type="button"
                        data-testid="manager-commission-ledger-btn"
                        onClick={() => setIsCommissionLedgerOpen(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-xs text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        <ReceiptText className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                        <span>Commission Ledger</span>
                        {managerCommissionInvoices.length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold tabular-nums">
                            {managerCommissionInvoices.length}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {filteredManagedRentals.length === 0 ? (
                  <div className="bg-white rounded-xl p-8 text-center border border-slate-200 text-xs text-slate-500">
                    No managed properties match your filter.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                    {filteredManagedRentals.map((managedProp) => {
                      const isFullAgent = managedProp.mandate.accessLevel === 'full_agent';
                      return (
                        <RentalCard
                          key={`${managedProp.mandate.id}-${managedProp.id}`}
                          property={toManagedDisplayProperty(managedProp)}
                          accessMode={managedProp.mandate.accessLevel}
                          mandateMeta={{
                            expiresAt: managedProp.mandate.expiresAt,
                            ownerLabel: managedProp.statementIssuerProfile.entityName,
                            collectionModel: managedProp.mandate.collectionModel,
                          }}
                          forecastView="cashflow-only"
                          onForecastViewChange={noop}
                          onOpenEdit={noop}
                          onOpenExit={noop}
                          onOpenRefinance={noop}
                          onOpenAuditHistory={noop}
                          onOpenMaintenance={() => setManagedMaintenanceMandateId(managedProp.mandate.id)}
                          onOpenMeterModal={() => setManagedMeterMandateId(managedProp.mandate.id)}
                          onOpenStatementModal={() => setManagedStatementMandateId(managedProp.mandate.id)}
                          onOpenApplicantsModal={(prop, unitFilter) =>
                            setManagedApplicantsTarget({
                              mandateId: managedProp.mandate.id,
                              propertyId: prop.id,
                              initialUnitFilter: unitFilter,
                            })
                          }
                          onOpenNotifyOwner={() => setManagedNotifyMandateId(managedProp.mandate.id)}
                          onOpenCommissionInvoice={
                            isFullAgent
                              ? () => setCommissionInvoiceMandateId(managedProp.mandate.id)
                              : undefined
                          }
                          onOpenPmtCalculator={noop}
                          onOpenLogPayment={
                            isFullAgent
                              ? (prop, targetMonth, suggestedAmount, leaseId) =>
                                  setManagedPaymentTarget({
                                    mandateId: managedProp.mandate.id,
                                    propertyId: prop.id,
                                    initialMonth: targetMonth,
                                    initialAmount: suggestedAmount,
                                    initialLeaseId: leaseId,
                                  })
                              : noop
                          }
                          onOpenEditPayment={noop}
                          onOpenWriteOff={noop}
                          onUpdateOpeningBalance={noop}
                          onDeletePayment={noop}
                          onDeleteWriteOff={noop}
                          onMarkMonthPaid={
                            isFullAgent
                              ? (propId, month, amountDue, leaseId) => {
                                  void handleManagedMarkMonthPaid(
                                    propId,
                                    managedProp.mandate.id,
                                    month,
                                    amountDue,
                                    leaseId
                                  );
                                }
                              : noop
                          }
                          isRecordingPayment={inFlightManagedPaymentKeys.some((k) =>
                            k.startsWith(`${managedProp.id}:`)
                          )}
                          onShowToast={showToast}
                          onDeleteProperty={noop}
                          onUpdateProperty={noop}
                        />
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
        <>
        <RentalSummaryKpis
          totalRentalValue={summary.totalRentalValue}
          totalGrossMonthlyRent={summary.totalGrossMonthlyRent}
          netMonthlyCashflow={summary.monthlyNetRentalCashflow}
          totalBondLiabilities={summary.totalBondLiabilities}
          annualRentalTaxReserve={summary.annualRentalTaxReserve}
          monthlyRentalTaxReserve={summary.monthlyRentalTaxReserve}
          activeRentalsCount={activeRentals.length}
          activeUnitsCount={activeRentals.reduce(
            (sum, r) => sum + Math.max(1, r.leases?.length || r.numberOfUnits || 1),
            0
          )}
        />
        <ActualVsBudgetKpiStrip rentals={rentals} collapsible defaultCollapsed />
        <RentalViewTabs
          id="rentals-portfolio"
          viewTab={viewTab}
          onTabChange={setViewTab}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          canSelect={activeRentals.length >= 2}
          isSelectMode={isSelectMode}
          onToggleSelectMode={() => {
            setIsSelectMode((prev) => {
              if (prev) {
                setSelectedPropertyIds([]);
                setIsAssignGroupOpen(false);
                setAssignGroupInput('');
              }
              return !prev;
            });
          }}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          activeCount={activeRentals.length}
          archiveCount={soldRentals.length}
        />
        {viewTab === 'active' && existingGroups.length > 0 && (
          <div
            data-testid="portfolio-group-filter-bar"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => setSelectedGroupFilter('all')}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                selectedGroupFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All ({activeRentals.length})
            </button>
            {activeGroupBucketsAll.map((bucket) => {
              const isSelected = selectedGroupFilter === bucket.key;
              return (
                <button
                  key={bucket.key}
                  type="button"
                  data-testid={`portfolio-group-pill-${bucket.key}`}
                  onClick={() => setSelectedGroupFilter(bucket.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {!bucket.isUngrouped && (
                    <Folder className={`w-3 h-3 shrink-0 ${isSelected ? 'text-emerald-100' : 'text-slate-400'}`} strokeWidth={1.75} />
                  )}
                  <span>
                    {bucket.groupName} ({bucket.propertyCount})
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {viewTab === 'active' && isSelectMode && (
          <div
            data-testid="rentals-bulk-action-bar"
            className="bg-slate-900 text-white rounded-xl px-4 py-2.5 flex flex-col gap-2.5 shadow-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold tabular-nums">{selectedPropertyIds.length} selected</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPropertyIds(groupFilteredActiveRentals.map((p) => p.id))
                  }
                  className="text-slate-300 hover:text-white underline font-medium cursor-pointer"
                >
                  Select All
                </button>
                {selectedPropertyIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPropertyIds([]);
                      setIsAssignGroupOpen(false);
                    }}
                    className="text-slate-300 hover:text-white underline font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="bulk-assign-group-btn"
                  disabled={selectedPropertyIds.length === 0}
                  onClick={() => setIsAssignGroupOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Folder className="w-3.5 h-3.5 text-slate-300" strokeWidth={1.75} />
                  <span>Assign Group</span>
                </button>

                {isAuthenticated && (
                  <button
                    type="button"
                    data-testid="bulk-delegate-btn"
                    disabled={selectedPropertyIds.length === 0}
                    onClick={() => {
                      const selectedProps = activeRentals.filter((p) =>
                        selectedPropertyIds.includes(p.id)
                      );
                      openDelegateForProperties(selectedProps, 'Selected Portfolio');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Bulk Delegate</span>
                  </button>
                )}
              </div>
            </div>

            {isAssignGroupOpen && selectedPropertyIds.length > 0 && (
              <div
                data-testid="bulk-assign-group-popover"
                className="w-full sm:max-w-md sm:ml-auto bg-white text-slate-900 rounded-xl border border-slate-200 p-3 space-y-2.5"
              >
                <div className="text-[11px] font-bold text-slate-700">
                  Assign {selectedPropertyIds.length}{' '}
                  {selectedPropertyIds.length === 1 ? 'property' : 'properties'} to group
                </div>
                {existingGroups.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {existingGroups.map((grp) => (
                      <button
                        key={grp}
                        type="button"
                        onClick={() => handleApplyGroupAssignment(grp)}
                        className="px-2 py-1 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200 border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        {grp}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={assignGroupInput}
                    onChange={(e) => setAssignGroupInput(e.target.value)}
                    placeholder="New group name..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                  <button
                    type="button"
                    disabled={!normalizePortfolioGroupName(assignGroupInput)}
                    onClick={() => handleApplyGroupAssignment(assignGroupInput)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Apply
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyGroupAssignment(undefined)}
                  className="w-full text-center px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Remove from Group
                </button>
              </div>
            )}
          </div>
        )}
        {viewTab === 'active' ? (
          <>
            {modals.refinanceSuccessBanner && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-3 animate-in fade-in">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
                    <Check className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Equity Pulled Out & Added to Liquid Cash Reserve!</h4>
                    <p className="text-[11px] text-slate-600"><strong className="text-slate-900 tabular-nums">{formatZAR(modals.refinanceSuccessBanner.amount)}</strong> cash equity from {modals.refinanceSuccessBanner.propertyTitle} is now available in your Reserve.</p>
                  </div>
                </div>
                <button onClick={modals.clearRefinanceBanner} className="text-slate-400 hover:text-slate-700 p-1 rounded-md transition-colors cursor-pointer" aria-label="Dismiss banner">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {activeRentals.length === 0 ? (
              <div className="bg-white rounded-xl p-12 text-center border border-slate-200"><Building2 className="w-8 h-8 text-slate-400 mx-auto mb-3" /><p className="text-sm font-semibold text-slate-700">No active rental units in portfolio.</p></div>
            ) : filteredActiveRentals.length === 0 ? (
              <div className="bg-white rounded-xl p-8 text-center border border-slate-200 space-y-2">
                <p className="text-sm font-semibold text-slate-700">
                  No active rental properties match &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            ) : viewMode === 'cards' ? (
              existingGroups.length > 0 ? (
                <div className="space-y-6">
                  {groupedActiveBuckets.map((bucket) => {
                    const isCollapsed = Boolean(collapsedGroups[bucket.key]);
                    return (
                      <section
                        key={bucket.key}
                        data-testid={`portfolio-group-section-${bucket.key}`}
                        className="space-y-3"
                      >
                        <div
                          data-testid={`portfolio-group-header-${bucket.key}`}
                          className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            onClick={() => toggleGroupCollapsed(bucket.key)}
                            className="flex flex-wrap items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={1.75} />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={1.75} />
                            )}
                            <Folder className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.75} />
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {bucket.groupName}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap">
                              {bucket.propertyCount} {bucket.propertyCount === 1 ? 'property' : 'properties'} • {bucket.totalUnits} {bucket.totalUnits === 1 ? 'unit' : 'units'}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                              {formatZAR(bucket.totalMonthlyRentZAR)}/mo
                            </span>
                            {bucket.totalArrearsZAR > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 tabular-nums whitespace-nowrap">
                                Arrears: {formatZAR(bucket.totalArrearsZAR)}
                              </span>
                            )}
                          </button>

                          {isAuthenticated && !bucket.isUngrouped && (
                            <button
                              type="button"
                              data-testid={`delegate-group-btn-${bucket.groupName}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openDelegateForProperties(bucket.properties, bucket.groupName);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0 transition-colors"
                            >
                              <Users className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                              <span>Delegate Group</span>
                            </button>
                          )}
                        </div>

                        {!isCollapsed && (
                          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                            {bucket.properties.map((property) => {
                              const taskMeta = rentalTasksMetaMap.get(property.id);
                              return (
                                <RentalCard
                                  key={property.id}
                                  property={property}
                                  investorDefaultTaxType={investorProfile?.defaultTaxEntityType}
                                  investorProfile={investorProfile}
                                  forecastView={forecastView}
                                  onForecastViewChange={setForecastView}
                                  selectable={isSelectMode}
                                  isSelected={selectedPropertyIds.includes(property.id)}
                                  onToggleSelect={toggleSelectProperty}
                                  onOpenEdit={modals.openEditRental}
                                  onOpenExit={modals.openExit}
                                  onOpenRefinance={modals.openRefinance}
                                  onOpenAuditHistory={modals.openAuditHistory}
                                  onOpenMaintenance={modals.openMaintenance}
                                  onOpenMeterModal={modals.openMeterModal}
                                  onOpenStatementModal={modals.openStatementModal}
                                  onOpenPmtCalculator={modals.openPmtCalculator}
                                  onOpenNoticeModal={modals.openNoticeModal}
                                  onOpenApplicantsModal={modals.openApplicantsModal}
                                  openTasksCount={taskMeta?.openCount ?? 0}
                                  overdueTasksCount={taskMeta?.overdueCount ?? 0}
                                  onOpenTasksModal={modals.openTasksModal}
                                  onOpenLogPayment={paymentModal.openLogPayment}
                                  onOpenEditPayment={(p) => paymentModal.openEditPayment(property, p)}
                                  onOpenWriteOff={writeOffModal.openWriteOff}
                                  onUpdateOpeningBalance={(id, amt, lId) => usePortfolioStore.getState().updateArrearsOpeningBalance(id, amt, lId)}
                                  onDeletePayment={(id, pId) => usePortfolioStore.getState().deleteTenantPayment(id, pId)}
                                  onDeleteWriteOff={(id, wId) => usePortfolioStore.getState().deleteArrearsWriteOff(id, wId)}
                                  onMarkMonthPaid={handleMarkMonthPaid}
                                  onShowToast={showToast}
                                  onDeleteProperty={handleDeleteProperty}
                                  onUpdateProperty={(id, u) => usePortfolioStore.getState().updateRental(id, u)}
                                  canDelegate={isAuthenticated}
                                  onOpenDelegate={(prop) => openDelegateForProperties([prop])}
                                  mandateMeta={{
                                    activeMandateCount: activeOwnerMandatesByPropId.get(property.id) || 0,
                                  }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                  {filteredActiveRentals.map((property) => {
                    const taskMeta = rentalTasksMetaMap.get(property.id);
                    return (
                      <RentalCard
                        key={property.id}
                        property={property}
                        investorDefaultTaxType={investorProfile?.defaultTaxEntityType}
                        investorProfile={investorProfile}
                        forecastView={forecastView}
                        onForecastViewChange={setForecastView}
                        selectable={isSelectMode}
                        isSelected={selectedPropertyIds.includes(property.id)}
                        onToggleSelect={toggleSelectProperty}
                        onOpenEdit={modals.openEditRental}
                        onOpenExit={modals.openExit}
                        onOpenRefinance={modals.openRefinance}
                        onOpenAuditHistory={modals.openAuditHistory}
                        onOpenMaintenance={modals.openMaintenance}
                        onOpenMeterModal={modals.openMeterModal}
                        onOpenStatementModal={modals.openStatementModal}
                        onOpenPmtCalculator={modals.openPmtCalculator}
                        onOpenNoticeModal={modals.openNoticeModal}
                        onOpenApplicantsModal={modals.openApplicantsModal}
                        openTasksCount={taskMeta?.openCount ?? 0}
                        overdueTasksCount={taskMeta?.overdueCount ?? 0}
                        onOpenTasksModal={modals.openTasksModal}
                        onOpenLogPayment={paymentModal.openLogPayment}
                        onOpenEditPayment={(p) => paymentModal.openEditPayment(property, p)}
                        onOpenWriteOff={writeOffModal.openWriteOff}
                        onUpdateOpeningBalance={(id, amt, lId) => usePortfolioStore.getState().updateArrearsOpeningBalance(id, amt, lId)}
                        onDeletePayment={(id, pId) => usePortfolioStore.getState().deleteTenantPayment(id, pId)}
                        onDeleteWriteOff={(id, wId) => usePortfolioStore.getState().deleteArrearsWriteOff(id, wId)}
                        onMarkMonthPaid={handleMarkMonthPaid}
                        onShowToast={showToast}
                        onDeleteProperty={handleDeleteProperty}
                        onUpdateProperty={(id, u) => usePortfolioStore.getState().updateRental(id, u)}
                        canDelegate={isAuthenticated}
                        onOpenDelegate={(prop) => openDelegateForProperties([prop])}
                        mandateMeta={{
                          activeMandateCount: activeOwnerMandatesByPropId.get(property.id) || 0,
                        }}
                      />
                    );
                  })}
                </div>
              )
            ) : (
              <div
                data-testid="rentals-compact-ledger"
                data-sensitive="true"
                className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <table className="w-full table-fixed sm:table-auto text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 sm:px-4 w-[42%] sm:w-auto">Property / Suburb</th>
                      <th className="py-2.5 px-2 sm:px-3 w-[26%] sm:w-auto">Status / Arrears</th>
                      <th className="py-2.5 px-3 text-right hidden md:table-cell">Gross Rent</th>
                      <th className="py-2.5 px-3 text-right hidden sm:table-cell">Gross Yield</th>
                      <th className="py-2.5 px-3 sm:px-4 text-right w-[32%] sm:w-auto">Net Cashflow /mo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groupFilteredActiveRentals.map((property) => {
                      const cashflow = calculateRentalCashflow(property);
                      const grossYield = calculateGrossYield(cashflow.totalGrossIncomeZAR, property.marketValueZAR);
                      const arrearsInfo = calculatePropertyArrears(property);
                      const statusClass =
                        property.status === 'Occupied'
                          ? 'bg-emerald-100 text-emerald-800'
                          : property.status === 'Notice Given'
                          ? 'bg-amber-100 text-amber-900 border border-amber-200'
                          : property.status === 'Partially Vacant'
                          ? 'bg-orange-100 text-orange-800 border border-orange-200'
                          : 'bg-rose-100 text-rose-800';
                      const shortStatus =
                        property.status === 'Partially Vacant'
                          ? 'Partial'
                          : property.status === 'Notice Given'
                          ? 'Notice'
                          : property.status;

                      return (
                        <tr
                          key={property.id}
                          data-testid={`rental-ledger-row-${property.id}`}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-2.5 px-3 sm:px-4 min-w-0">
                            <button
                              type="button"
                              onClick={() => modals.openEditRental(property)}
                              className="font-bold text-slate-900 hover:text-emerald-700 truncate block max-w-full text-left cursor-pointer"
                            >
                              {property.title}
                            </button>
                            <div className="text-[10px] text-slate-500 truncate">
                              {property.city}{property.address ? ` • ${property.address}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 sm:px-3">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1 items-start">
                              <span
                                title={property.status}
                                className={`text-[10px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-full whitespace-nowrap ${statusClass}`}
                              >
                                <span className="sm:hidden">{shortStatus}</span>
                                <span className="hidden sm:inline">{property.status}</span>
                              </span>
                              {arrearsInfo.totalArrearsZAR > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 tabular-nums whitespace-nowrap">
                                  -{formatZAR(arrearsInfo.totalArrearsZAR, { compact: true })}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-700 tabular-nums hidden md:table-cell whitespace-nowrap">
                            {formatZAR(cashflow.totalGrossIncomeZAR)}/m
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums hidden sm:table-cell whitespace-nowrap">
                            {formatPercent(grossYield)}
                          </td>
                          <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span
                                className={`font-extrabold tabular-nums tracking-tight ${
                                  cashflow.netMonthlyCashflowZAR >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {formatZAR(cashflow.netMonthlyCashflowZAR)}/m
                              </span>
                              <button
                                type="button"
                                onClick={() => modals.openEditRental(property)}
                                aria-label={`Edit ${property.title}`}
                                title="Edit property"
                                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200 bg-white cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : soldRentals.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center border border-slate-200"><Archive className="w-8 h-8 text-slate-400 mx-auto mb-3" /><p className="text-sm font-semibold text-slate-700">No sold rentals in archive.</p></div>
        ) : filteredSoldRentals.length === 0 ? (
          <div className="bg-white rounded-xl p-8 text-center border border-slate-200 space-y-2">
            <p className="text-sm font-semibold text-slate-700">
              No archived rentals match &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
            >
              Clear search
            </button>
          </div>
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {filteredSoldRentals.map((property) => <RentalSoldCard key={property.id} property={property} onReopenProperty={handleReopenProperty} />)}
          </div>
        ) : (
          <div
            data-testid="rentals-archive-compact-ledger"
            data-sensitive="true"
            className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
          >
            <table className="w-full table-fixed sm:table-auto text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 sm:px-4 w-[42%] sm:w-auto">Property / Suburb</th>
                  <th className="py-2.5 px-2 sm:px-3 w-[26%] sm:w-auto">Status</th>
                  <th className="py-2.5 px-3 text-right hidden md:table-cell">Exit Price</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">Gain</th>
                  <th className="py-2.5 px-3 sm:px-4 text-right w-[32%] sm:w-auto">Net Proceeds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSoldRentals.map((property) => {
                  const salePrice = property.actualSalePriceZAR || property.marketValueZAR || 0;
                  const purchasePrice = property.purchasePriceZAR || 0;
                  const { grossCapitalGainZAR, capitalGainPercent } = calculateDisposalMetrics(
                    salePrice,
                    purchasePrice,
                    property.outstandingBondBalanceZAR || 0,
                    {
                      exitCommissionPercent: property.exitCommissionPercent,
                      bondCancellationFeeZAR: property.bondCancellationFeeZAR,
                      earlyTerminationNoticeGiven: property.earlyTerminationNoticeGiven,
                      earlyPenaltyZAR: property.earlyTerminationPenaltyZAR,
                      bondInterestRatePercent: property.bondInterestRatePercent,
                      hasActiveBond: (property.outstandingBondBalanceZAR || 0) > 0,
                    }
                  );

                  return (
                    <tr key={property.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 sm:px-4 min-w-0">
                        <div className="font-bold text-slate-900 truncate">{property.title}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {property.city}{property.soldDate ? ` • ${formatDate(property.soldDate)}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 sm:px-3">
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 whitespace-nowrap">
                          Sold
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-700 tabular-nums hidden md:table-cell whitespace-nowrap">
                        {formatZAR(salePrice, { compact: true })}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold tabular-nums hidden sm:table-cell whitespace-nowrap ${
                          grossCapitalGainZAR >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {grossCapitalGainZAR >= 0 ? `+${formatPercent(capitalGainPercent)}` : formatPercent(capitalGainPercent)}
                      </td>
                      <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className="font-extrabold text-emerald-800 tabular-nums">
                            {formatZAR(property.netCashProceedsZAR || 0, { compact: true })}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingReopenProperty({
                                id: property.id,
                                title: property.title,
                                netCashProceedsZAR: property.netCashProceedsZAR || 0,
                              });
                            }}
                            aria-label={`Reopen ${property.title}`}
                            title="Reopen unit to active portfolio"
                            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200 bg-white cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </>
        )}
      </main>
      {portfolioScope === 'owned' && (
      <>
      <ExitSaleModal isOpen={modals.isExitOpen} property={modals.exitProperty} onClose={modals.closeExit} onComplete={() => { modals.closeExit(); setViewTab('archive'); }} />
      <ConfirmActionModal
        isOpen={pendingReopenProperty !== null}
        title="Reopen Sold Rental"
        message={
          pendingReopenProperty
            ? `Reopen rental "${pendingReopenProperty.title}" back to active portfolio? This will revert the credited cash of ${formatZAR(
                pendingReopenProperty.netCashProceedsZAR
              )} from Cash in Reserve.`
            : ''
        }
        confirmLabel="Reopen Unit"
        tone="danger"
        onConfirm={() => {
          if (!pendingReopenProperty) return;
          handleReopenProperty(
            pendingReopenProperty.id,
            pendingReopenProperty.title,
            pendingReopenProperty.netCashProceedsZAR
          );
          setPendingReopenProperty(null);
        }}
        onCancel={() => setPendingReopenProperty(null)}
      />
      <RefinanceModal isOpen={modals.isRefinanceOpen} property={modals.refinanceProperty} currentLiquidReserve={summary.liquidCapitalReserve} onClose={modals.closeRefinance} onSave={(p) => { usePortfolioStore.getState().refinanceRental(p); modals.setRefinanceSuccessBanner({ amount: p.cashEquityPulledOutZAR, propertyTitle: modals.refinanceProperty?.title || 'Rental Property', rentalId: p.rentalId }); modals.closeRefinance(); }} />
      <RefinanceAuditModal isOpen={modals.isAuditHistoryOpen} property={modals.auditProperty} onClose={modals.closeAuditHistory} />
      <MaintenanceModal
        isOpen={modals.isMaintenanceOpen}
        property={modals.maintenanceProperty}
        onClose={modals.closeMaintenance}
        onOpenSuppliers={() => setIsSuppliersOpen(true)}
      />
      <SupplierDirectoryModal
        isOpen={isSuppliersOpen}
        onClose={() => setIsSuppliersOpen(false)}
      />
      {liveTasksProperty && (
        <ProjectTasksModal
          isOpen={modals.isTasksModalOpen}
          onClose={modals.closeTasksModal}
          entityType="rental"
          entityId={liveTasksProperty.id}
          entityTitle={liveTasksProperty.title}
          missingRemindersCount={missingRentalRemindersCount}
          onSyncMissingReminders={() =>
            usePortfolioStore.getState().syncRentalReminders(liveTasksProperty.id)
          }
        />
      )}
      <RentalFormModal
        isOpen={modals.isRentalFormOpen}
        editingProperty={modals.editingProperty}
        onClose={modals.closeRentalForm}
        onOpenNoticeModal={modals.openNoticeModal}
        onSave={(p, isNew) => {
          handleAddRental(p, isNew, modals.editingProperty?.id);
          if (isNew && !isDemoRentalProperty(p.id) && tryShowLocalBackupNudge(isAuthenticated)) {
            setShowLocalBackupNudge(true);
          }
          modals.closeRentalForm();
        }}
      />
      <SarbPmtModal isOpen={modals.isPmtOpen} property={modals.pmtProperty} onClose={modals.closePmtCalculator} />
      <UnifiedPdfVerificationModal isOpen={directPdf.queue.length > 0} queue={directPdf.queue} onClose={directPdf.clearQueue} onOpenTenantStatement={(id) => { directPdf.clearQueue(); modals.openStatementModal(id); }} />
      <TenantStatement propertyId={modals.statementPropertyId} isOpen={Boolean(modals.statementPropertyId)} onClose={modals.closeStatementModal} onOpenMeterReadings={() => { const id = modals.statementPropertyId; modals.closeStatementModal(); if (id) modals.openMeterModal(id); }} />
      <MeterReadingsModal propertyId={modals.meterPropertyId} isOpen={Boolean(modals.meterPropertyId)} onClose={modals.closeMeterModal} />
      <TenantNoticeModal
        isOpen={modals.isNoticeModalOpen}
        property={modals.noticeProperty}
        initialLeaseId={modals.noticeLeaseId}
        prefillReplacement={modals.noticeReplacementPrefill}
        onClose={modals.closeNoticeModal}
        onMarkNotice={(propertyId, leaseId, notice) => {
          usePortfolioStore.getState().markTenantNotice(propertyId, leaseId, notice);
          showToast('Notice recorded for tenant');
        }}
        onCancelNotice={(propertyId, leaseId) => {
          usePortfolioStore.getState().cancelTenantNotice(propertyId, leaseId);
          showToast('Notice retracted');
        }}
        onFinalizeMoveOut={(propertyId, leaseId, params) => {
          usePortfolioStore.getState().finalizeTenantMoveOut(propertyId, leaseId, params);
          showToast(params.action === 'replacement' ? 'Lease archived & replacement tenant assigned' : 'Lease archived & unit set to vacant');
        }}
      />
      <RentalApplicantsModal
        isOpen={modals.isApplicantsModalOpen}
        property={modals.applicantsProperty}
        initialUnitFilter={modals.applicantsUnitFilter}
        onClose={modals.closeApplicantsModal}
        onShowToast={showToast}
        onHandOffToNoticeModal={(prop, leaseId, prefill) => {
          modals.closeApplicantsModal();
          modals.openNoticeModal(prop, leaseId, prefill);
        }}
      />
      <PaymentModal isOpen={paymentModal.isOpen && Boolean(paymentModal.property)} property={paymentModal.property} editingPayment={paymentModal.editingPayment} initialLeaseId={paymentModal.initialLeaseId} initialMonth={paymentModal.initialMonth} initialAmount={paymentModal.initialAmount} initialAllocations={paymentModal.initialAllocations} onClose={paymentModal.closePaymentModal} onSave={(p, eId) => { if (!paymentModal.property) return; if (eId) { usePortfolioStore.getState().updateTenantPayment(paymentModal.property.id, eId, p); showToast('Payment updated'); } else { usePortfolioStore.getState().recordTenantPayment(paymentModal.property.id, p); showToast('Payment recorded'); } trackPrivacySafeEvent('lease_payment_logged', { isMultiLet: (paymentModal.property.leases?.length ?? 0) > 1, hasPaymentRef: Boolean(p.reference && p.reference.trim().length > 0) }); paymentModal.closePaymentModal(); }} />
      <WriteOffModal isOpen={writeOffModal.isOpen && Boolean(writeOffModal.property)} property={writeOffModal.property} initialLeaseId={writeOffModal.initialLeaseId} initialAmount={writeOffModal.initialAmount} initialAllocations={writeOffModal.initialAllocations} onClose={writeOffModal.closeWriteOffModal} onSave={(p) => { if (!writeOffModal.property) return; usePortfolioStore.getState().recordArrearsWriteOff(writeOffModal.property.id, p); showToast(`Written off ${formatZAR(p.amountZAR)}`); writeOffModal.closeWriteOffModal(); }} />
      <ValidationErrorModal
        isOpen={errorModalOpen}
        onClose={() => setErrorModalOpen(false)}
        fileName={uploadedFileName}
        templateType="rentals"
        errors={validationErrors}
      />
      <ImportAuthGateModal
        isOpen={showImportAuthGate}
        onClose={() => setShowImportAuthGate(false)}
        returnTo="/rentals"
        mode="spreadsheet"
      />
      {isAuthenticated && delegateModalState && (
        <DelegatePropertyModal
          isOpen={Boolean(delegateModalState)}
          property={delegateModalState.primaryProperty}
          initialPropertyIds={delegateModalState.initialPropertyIds}
          allOwnerRentals={activeRentals}
          bulkHeaderLabel={delegateModalState.bulkHeaderLabel}
          onClose={() => setDelegateModalState(null)}
          onShowToast={showToast}
        />
      )}
      {isAuthenticated && (
        <OwnerMandateActivityDrawer
          isOpen={isOwnerActivityOpen}
          onClose={() => setIsOwnerActivityOpen(false)}
          rentals={rentals}
          onShowToast={showToast}
          onViewInvoice={(inv) => setPrintingInvoice(inv)}
        />
      )}
      </>
      )}
      {portfolioScope === 'managed' && showPortfolioSwitcher && (
        <>
          <MaintenanceModal
            isOpen={Boolean(activeManagedMaintenanceProp)}
            property={
              activeManagedMaintenanceProp
                ? toManagedDisplayProperty(activeManagedMaintenanceProp)
                : null
            }
            accessMode={activeManagedMaintenanceProp?.mandate.accessLevel}
            onClose={() => setManagedMaintenanceMandateId(null)}
            onManagedSubmit={(payload) =>
              activeManagedMaintenanceProp
                ? handleManagedLogMaintenance(
                    activeManagedMaintenanceProp.id,
                    activeManagedMaintenanceProp.mandate.id,
                    payload
                  )
                : Promise.resolve({ success: false, error: 'Property not found.' })
            }
          />
          <MeterReadingsModal
            propertyId={activeManagedMeterProp?.id || null}
            propertyOverride={
              activeManagedMeterProp ? toManagedDisplayProperty(activeManagedMeterProp) : null
            }
            accessMode={activeManagedMeterProp?.mandate.accessLevel}
            isOpen={Boolean(activeManagedMeterProp)}
            onClose={() => setManagedMeterMandateId(null)}
            onManagedAddReading={(reading) =>
              activeManagedMeterProp
                ? handleManagedAddMeterReading(
                    activeManagedMeterProp.id,
                    activeManagedMeterProp.mandate.id,
                    reading
                  )
                : Promise.resolve({ success: false, error: 'Property not found.' })
            }
          />
          <TenantStatement
            propertyId={activeManagedStatementProp?.id || null}
            propertyOverride={
              activeManagedStatementProp
                ? toManagedDisplayProperty(activeManagedStatementProp)
                : null
            }
            accessMode={activeManagedStatementProp?.mandate.accessLevel}
            issuerProfileOverride={activeManagedStatementProp?.statementIssuerProfile || null}
            isOpen={Boolean(activeManagedStatementProp)}
            onClose={() => setManagedStatementMandateId(null)}
            onOpenMeterReadings={() => {
              const mandateId = managedStatementMandateId;
              setManagedStatementMandateId(null);
              if (mandateId) setManagedMeterMandateId(mandateId);
            }}
          />
          {activeManagedPaymentProp?.mandate.accessLevel === 'full_agent' && (
            <PaymentModal
              isOpen={Boolean(managedPaymentTarget && activeManagedPaymentProp)}
              property={toManagedDisplayProperty(activeManagedPaymentProp)}
              editingPayment={null}
              initialLeaseId={managedPaymentTarget?.initialLeaseId}
              initialMonth={managedPaymentTarget?.initialMonth}
              initialAmount={managedPaymentTarget?.initialAmount}
              onClose={() => setManagedPaymentTarget(null)}
              onSave={(payload) => {
                void handleManagedSavePayment(
                  activeManagedPaymentProp.id,
                  activeManagedPaymentProp.mandate.id,
                  payload
                );
              }}
            />
          )}
          <NotifyOwnerModal
            isOpen={Boolean(activeManagedNotifyProp)}
            property={activeManagedNotifyProp}
            onClose={() => setManagedNotifyMandateId(null)}
            onSuccess={showToast}
          />
          <RentalApplicantsModal
            isOpen={Boolean(activeManagedApplicantsProp)}
            property={null}
            propertyOverride={
              activeManagedApplicantsProp
                ? toManagedDisplayProperty(activeManagedApplicantsProp)
                : null
            }
            accessMode={activeManagedApplicantsProp?.mandate.accessLevel}
            initialUnitFilter={managedApplicantsTarget?.initialUnitFilter}
            onClose={() => setManagedApplicantsTarget(null)}
            onShowToast={showToast}
            onHandOffToNoticeModal={noop}
            onManagedUpsertApplicant={(applicant, notifyOwner) =>
              activeManagedApplicantsProp
                ? handleManagedUpsertApplicant(
                    activeManagedApplicantsProp.id,
                    activeManagedApplicantsProp.mandate.id,
                    applicant,
                    notifyOwner
                  )
                : Promise.resolve({ success: false, error: 'Property not found.' })
            }
          />
          {activeManagedCommissionProp?.mandate.accessLevel === 'full_agent' && (
            <CommissionInvoiceModal
              isOpen={Boolean(activeManagedCommissionProp)}
              property={activeManagedCommissionProp}
              onClose={() => setCommissionInvoiceMandateId(null)}
              onViewInvoice={(inv) => setPrintingInvoice(inv)}
              onShowToast={showToast}
            />
          )}
          {fullAgentManagedCount >= 2 && (
            <BulkCommissionInvoiceModal
              isOpen={isBulkCommissionOpen}
              onClose={() => setIsBulkCommissionOpen(false)}
              managedRentals={managedRentals}
              onViewInvoice={(inv) => setPrintingInvoice(inv)}
              onShowToast={showToast}
            />
          )}
          {(fullAgentManagedCount > 0 || managerCommissionInvoices.length > 0) && (
            <ManagerCommissionLedgerDrawer
              isOpen={isCommissionLedgerOpen}
              onClose={() => setIsCommissionLedgerOpen(false)}
              managedRentals={managedRentals}
              activeMandateIds={activeManagedMandateIds}
              isPrintModalOpen={printingInvoice !== null}
              onViewInvoice={(inv) => setPrintingInvoice(inv)}
              onExportItr12={() => handleExportItr12()}
              onShowToast={showToast}
            />
          )}
        </>
      )}
      <CommissionInvoicePrintModal
        invoice={printingInvoice}
        isOpen={Boolean(printingInvoice)}
        onClose={() => setPrintingInvoice(null)}
        onShowToast={showToast}
      />
      {directPdf.isProcessing && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs px-4 py-3 rounded-xl shadow-2xl border border-purple-500/30 flex items-center gap-3 animate-in fade-in">
          <Loader2 className="w-4 h-4 text-purple-400 animate-spin shrink-0" />
          <div><div className="font-bold">{directPdf.parsingProgress ? `Analyzing Statement (${directPdf.parsingProgress.current}/${directPdf.parsingProgress.total})...` : 'Analyzing PDF Statement...'}</div><div className="text-[10px] text-slate-400">{directPdf.parsingProgress?.filename || 'Running auto-detection'}</div></div>
        </div>
      )}
      {feedbackToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs px-4 py-3 rounded-xl shadow-2xl border border-emerald-500/40 flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><span className="font-semibold">{feedbackToast}</span></div>
      )}
    </div>
  );
}
