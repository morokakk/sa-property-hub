'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  X,
  CheckCircle2,
  CheckCheck,
  Clock,
  Activity,
  Loader2,
  Building2,
  Printer,
  ReceiptText,
} from 'lucide-react';
import type { RentalProperty } from '@/types';
import type { CommissionInvoiceItem, MandateNotificationItem } from '@/types/mandates';
import { updateCommissionInvoiceStatus } from '@/app/actions/commissionInvoices';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { supabase } from '@/lib/supabaseClient';
import { formatZAR, formatDate } from '@/lib/formatters';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import {
  formatBillingMonthLabel,
  getCommissionStatusMeta,
} from './CommissionInvoicePrintModal';

const CATEGORY_LABELS: Record<string, string> = {
  maintenance_approval: 'Maintenance Approval',
  arrears_escalation: 'Arrears Escalation',
  lease_renewal: 'Lease Renewal',
  municipal_dispute: 'Municipal Dispute',
  applicant_approval: 'Applicant Approval',
  general: 'General Update',
  manager_maintenance_logged: 'Maintenance Logged',
  manager_meter_logged: 'Meter Reading Logged',
  manager_payment_logged: 'Payment Recorded',
  manager_applicant_upserted: 'Applicant Logged',
  mandate_role_changed: 'Access Role Changed',
  mandate_created: 'Mandate Created',
  mandate_accepted: 'Mandate Accepted',
  mandate_revoked: 'Mandate Revoked',
};

function formatCategoryBadge(category: string): string {
  return CATEGORY_LABELS[category] || category.replace(/_/g, ' ');
}

function formatActivityTimestamp(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = formatDate(iso.slice(0, 10));
  const timePart = d.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });
  return `${datePart} • ${timePart}`;
}

export interface OwnerMandateActivityDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  rentals: RentalProperty[];
  onShowToast?: (message: string) => void;
  onViewInvoice?: (invoice: CommissionInvoiceItem) => void;
  initialTab?: 'escalations' | 'invoices' | 'all';
  initialPayInvoiceId?: string | null;
}

export const OwnerMandateActivityDrawer: React.FC<OwnerMandateActivityDrawerProps> = ({
  isOpen,
  onClose,
  rentals,
  onShowToast,
  onViewInvoice,
  initialTab = 'escalations',
  initialPayInvoiceId = null,
}) => {
  const storeOwnerActivity = useManagedRentalsStore((s) => s.ownerActivity);
  const storeOwnerInvoices = useManagedRentalsStore((s) => s.ownerCommissionInvoices);
  const storeUnreadCount = useManagedRentalsStore((s) => s.unreadEscalationCount);
  const ownerActivity =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().ownerActivity
      : storeOwnerActivity;
  const ownerCommissionInvoices =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().ownerCommissionInvoices
      : storeOwnerInvoices;
  const unreadEscalationCount =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().unreadEscalationCount
      : storeUnreadCount;
  const isLoadingActivity = useManagedRentalsStore((s) => s.isLoadingActivity);
  const fetchOwnerActivity = useManagedRentalsStore((s) => s.fetchOwnerActivity);
  const acknowledgeOwnerAlerts = useManagedRentalsStore((s) => s.acknowledgeOwnerAlerts);
  const updateOwnerInvoiceStatusLocally = useManagedRentalsStore(
    (s) => s.updateOwnerInvoiceStatusLocally
  );

  const [filterTab, setFilterTab] = useState<'escalations' | 'invoices' | 'all'>(initialTab);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [approvingInvoiceId, setApprovingInvoiceId] = useState<string | null>(null);
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(initialPayInvoiceId);
  const [paymentRefInput, setPaymentRefInput] = useState('');
  const [confirmingPayId, setConfirmingPayId] = useState<string | null>(null);

  // Refresh activity when drawer opens so new escalations appear without hard page refresh
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        if (typeof supabase.auth.getSession !== 'function') return;
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || cancelled) return;
        await fetchOwnerActivity(token);
      } catch {
        // Non-blocking
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, fetchOwnerActivity]);

  const backdropDismiss = useModalBackdropDismiss(onClose);

  const propertyTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rentals) {
      map.set(r.id, r.title);
    }
    return map;
  }, [rentals]);

  const invoiceById = useMemo(() => {
    const map = new Map<string, CommissionInvoiceItem>();
    for (const inv of ownerCommissionInvoices) {
      map.set(inv.id, inv);
    }
    return map;
  }, [ownerCommissionInvoices]);

  const escalations = useMemo(
    () => ownerActivity.filter((item) => item.kind === 'owner_alert'),
    [ownerActivity]
  );

  const openEscalationIds = useMemo(
    () =>
      ownerActivity
        .filter((item) => item.kind === 'owner_alert' && item.status === 'open')
        .map((item) => item.id),
    [ownerActivity]
  );

  const openInvoiceCount = useMemo(
    () => ownerCommissionInvoices.filter((inv) => inv.status === 'open').length,
    [ownerCommissionInvoices]
  );

  const displayedItems: MandateNotificationItem[] =
    filterTab === 'escalations' ? escalations : ownerActivity;

  const handleApproveInvoice = async (invoice: CommissionInvoiceItem) => {
    setApprovingInvoiceId(invoice.id);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) {
        onShowToast?.('Please sign in again to approve invoices.');
        return;
      }
      const res = await updateCommissionInvoiceStatus({
        invoiceId: invoice.id,
        status: 'acknowledged',
        accessToken: token,
      });
      if (!res.success || !res.invoice) {
        onShowToast?.(res.error || 'Failed to approve commission invoice.');
        return;
      }
      updateOwnerInvoiceStatusLocally(res.invoice);
      onShowToast?.(`${res.invoice.metadata.invoiceNumber} approved.`);
    } finally {
      setApprovingInvoiceId(null);
    }
  };

  const handleConfirmPaidInvoice = async (invoice: CommissionInvoiceItem) => {
    setConfirmingPayId(invoice.id);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) {
        onShowToast?.('Please sign in again to mark invoices as paid.');
        return;
      }
      const res = await updateCommissionInvoiceStatus({
        invoiceId: invoice.id,
        status: 'resolved',
        paymentReference: paymentRefInput.trim() || undefined,
        accessToken: token,
      });
      if (!res.success || !res.invoice) {
        onShowToast?.(res.error || 'Failed to mark commission invoice as paid.');
        return;
      }
      updateOwnerInvoiceStatusLocally(res.invoice);
      setPayingInvoiceId(null);
      setPaymentRefInput('');
      onShowToast?.(`${res.invoice.metadata.invoiceNumber} marked as paid.`);
    } finally {
      setConfirmingPayId(null);
    }
  };

  const renderCommissionInvoiceCard = (invoice: CommissionInvoiceItem) => {
    const m = invoice.metadata;
    const statusMeta = getCommissionStatusMeta(invoice.status);
    const propertyTitle =
      m.propertyTitle || propertyTitleMap.get(invoice.propertyId) || 'Delegated Property';
    const isPayingThis = payingInvoiceId === invoice.id;
    const isBusyApprove = approvingInvoiceId === invoice.id;
    const isBusyPay = confirmingPayId === invoice.id;

    return (
      <div
        key={invoice.id}
        data-testid={`owner-invoice-item-${invoice.id}`}
        className={`p-3.5 rounded-xl border text-xs space-y-2.5 transition-colors ${
          invoice.status === 'open'
            ? 'bg-amber-50/60 border-amber-200'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono font-bold text-slate-900 text-xs">
                {m.invoiceNumber || invoice.title}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  m.settlementDirection === 'deducted_from_trust'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {m.settlementDirection === 'deducted_from_trust'
                  ? 'Deducted from Trust'
                  : 'Invoice Owner (EFT)'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 mt-0.5 flex-wrap">
              <Building2 className="w-3 h-3 text-slate-400 shrink-0" strokeWidth={1.75} />
              <span className="font-semibold truncate">{propertyTitle}</span>
              <span>•</span>
              <span>{formatBillingMonthLabel(m.billingMonth)}</span>
            </div>
          </div>

          <span
            data-testid={`owner-invoice-status-${invoice.id}`}
            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${statusMeta.classes}`}
          >
            {statusMeta.icon === 'check' ? (
              <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            ) : (
              <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            )}
            {statusMeta.label}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-200/70">
          <div>
            <span className="text-slate-500 block">Commission Incl. VAT</span>
            <strong className="font-mono text-slate-900 tabular-nums">
              {formatZAR(m.totalCommissionInclVatZAR, { includeDecimals: true })}
            </strong>
          </div>
          <div className="text-right">
            <span className="text-slate-500 block">
              {m.settlementDirection === 'deducted_from_trust'
                ? 'Net Disbursement'
                : 'Collected Rent'}
            </span>
            <strong className="font-mono text-emerald-700 tabular-nums">
              {formatZAR(
                m.settlementDirection === 'deducted_from_trust'
                  ? m.netDisbursementToOwnerZAR
                  : m.collectedRentZAR,
                { includeDecimals: true }
              )}
            </strong>
          </div>
        </div>

        {m.paymentReference && (
          <div className="text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 font-medium">
            {`Payment Ref: `}
            <strong className="font-mono">{m.paymentReference}</strong>
          </div>
        )}

        {isPayingThis && (
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <label
              htmlFor={`invoice-pay-ref-${invoice.id}`}
              className="block text-[10px] font-bold uppercase tracking-wider text-slate-600"
            >
              EFT / Payment Reference (Optional)
            </label>
            <input
              id={`invoice-pay-ref-${invoice.id}`}
              data-testid={`invoice-pay-ref-input-${invoice.id}`}
              type="text"
              autoComplete="off"
              value={paymentRefInput}
              onChange={(e) => setPaymentRefInput(e.target.value)}
              placeholder="e.g. EFT-202612"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs font-mono focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPayingInvoiceId(null);
                  setPaymentRefInput('');
                }}
                disabled={isBusyPay}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[11px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid={`confirm-paid-invoice-btn-${invoice.id}`}
                disabled={isBusyPay}
                onClick={() => handleConfirmPaidInvoice(invoice)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                <span>{isBusyPay ? 'Saving...' : 'Confirm Paid'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 flex-wrap">
          <button
            type="button"
            data-testid={`view-owner-invoice-btn-${invoice.id}`}
            onClick={() => onViewInvoice?.(invoice)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-semibold text-[11px] cursor-pointer"
          >
            <Printer className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            <span>View / Print</span>
          </button>

          <div className="flex items-center gap-1.5">
            {invoice.status === 'open' && (
              <button
                type="button"
                data-testid={`approve-invoice-btn-${invoice.id}`}
                disabled={isBusyApprove}
                onClick={() => handleApproveInvoice(invoice)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold text-[11px] cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                <span>{isBusyApprove ? 'Approving...' : 'Approve'}</span>
              </button>
            )}
            {(invoice.status === 'open' || invoice.status === 'acknowledged') && !isPayingThis && (
              <button
                type="button"
                data-testid={`mark-paid-invoice-btn-${invoice.id}`}
                onClick={() => {
                  setPayingInvoiceId(invoice.id);
                  setPaymentRefInput('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                <span>Mark Paid</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const handleAcknowledge = async (id: string) => {
    setAcknowledgingId(id);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) {
        onShowToast?.('Please sign in again to acknowledge alerts.');
        return;
      }
      const res = await acknowledgeOwnerAlerts([id], token);
      if (res.success) {
        onShowToast?.('Escalation acknowledged.');
      } else {
        onShowToast?.(res.error || 'Failed to acknowledge escalation.');
      }
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (openEscalationIds.length === 0) return;
    setIsMarkingAll(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) {
        onShowToast?.('Please sign in again to acknowledge alerts.');
        return;
      }
      const res = await acknowledgeOwnerAlerts(openEscalationIds, token);
      if (res.success) {
        onShowToast?.(
          `Marked ${openEscalationIds.length} escalation${openEscalationIds.length === 1 ? '' : 's'} as acknowledged.`
        );
      } else {
        onShowToast?.(res.error || 'Failed to mark alerts as read.');
      }
    } finally {
      setIsMarkingAll(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="owner-activity-drawer"
      {...backdropDismiss}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end animate-in fade-in duration-150 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="owner-activity-drawer-title"
        className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col cursor-default"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3
                id="owner-activity-drawer-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                Manager Activity &amp; Escalations
              </h3>
              <p className="text-[11px] text-slate-500">
                {unreadEscalationCount > 0
                  ? `${unreadEscalationCount} open item${unreadEscalationCount === 1 ? '' : 's'} awaiting review`
                  : 'All escalations and invoices up to date'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close manager activity drawer"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Filter Bar & Mark All Read (escalations only — invoices require explicit approval) */}
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex flex-wrap items-center p-1 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
            <button
              type="button"
              data-testid="activity-filter-escalations"
              onClick={() => setFilterTab('escalations')}
              className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
                filterTab === 'escalations'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Escalations ({escalations.length})</span>
              {openEscalationIds.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                  {openEscalationIds.length}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="owner-activity-tab-invoices"
              onClick={() => setFilterTab('invoices')}
              className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
                filterTab === 'invoices'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Commission Invoices ({ownerCommissionInvoices.length})</span>
              {openInvoiceCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                  {openInvoiceCount}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="activity-filter-all"
              onClick={() => setFilterTab('all')}
              className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                filterTab === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Activity ({ownerActivity.length})
            </button>
          </div>

          {openEscalationIds.length > 0 && filterTab !== 'invoices' && (
            <button
              type="button"
              data-testid="activity-mark-all-read-btn"
              disabled={isMarkingAll}
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <CheckCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{isMarkingAll ? 'Updating...' : 'Mark All Read'}</span>
            </button>
          )}
        </div>

        {/* Feed Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {filterTab === 'invoices' ? (
            isLoadingActivity && ownerCommissionInvoices.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-slate-400" strokeWidth={1.75} />
                <span>Loading commission invoices...</span>
              </div>
            ) : ownerCommissionInvoices.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <ReceiptText className="w-7 h-7 text-slate-300 mx-auto" strokeWidth={1.75} />
                <p className="text-xs font-semibold text-slate-600">
                  No commission invoices received yet.
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                  When a Full Managing Agent issues a monthly commission or tax invoice, it appears here for approval and payment.
                </p>
              </div>
            ) : (
              ownerCommissionInvoices.map((inv) => renderCommissionInvoiceCard(inv))
            )
          ) : isLoadingActivity && ownerActivity.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" strokeWidth={1.75} />
              <span>Loading manager activity...</span>
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Activity className="w-7 h-7 text-slate-300 mx-auto" strokeWidth={1.75} />
              <p className="text-xs font-semibold text-slate-600">
                {filterTab === 'escalations'
                  ? 'No manager escalations yet.'
                  : 'No manager activity recorded yet.'}
              </p>
              <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                When delegated managers log maintenance, meter readings, payments, or send alerts, they appear here.
              </p>
            </div>
          ) : (
            displayedItems.map((item) => {
              // Guardrail 3: resolve commission_invoice rows against full typed ownerCommissionInvoices by id
              if (item.kind === 'commission_invoice') {
                const fullInvoice = invoiceById.get(item.id);
                if (fullInvoice) {
                  return renderCommissionInvoiceCard(fullInvoice);
                }
              }

              const isEscalation = item.kind === 'owner_alert';
              const isOpenAlert = isEscalation && item.status === 'open';
              const propertyTitle = propertyTitleMap.get(item.propertyId) || 'Delegated Property';

              return (
                <div
                  key={item.id}
                  data-testid={`activity-item-${item.id}`}
                  className={`p-3.5 rounded-xl border text-xs space-y-2 transition-colors ${
                    isOpenAlert
                      ? 'bg-amber-50/70 border-amber-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          isOpenAlert
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : isEscalation
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {formatCategoryBadge(item.category)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 truncate">
                        <Building2 className="w-3 h-3 text-slate-400 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">{propertyTitle}</span>
                      </span>
                    </div>

                    {isEscalation && !isOpenAlert && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
                        <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                        Acknowledged
                      </span>
                    )}
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-900 text-xs leading-snug">{item.title}</h4>
                    {item.body && (
                      <p className="text-[11px] text-slate-600 mt-1 whitespace-pre-line leading-relaxed">
                        {item.body}
                      </p>
                    )}
                  </div>

                  {typeof item.estimatedCostZAR === 'number' && item.estimatedCostZAR > 0 && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-[11px] font-semibold text-slate-800">
                      <span className="text-slate-500">Est. Cost:</span>
                      <span className="font-mono font-bold text-amber-900">
                        {formatZAR(item.estimatedCostZAR)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 flex-wrap">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                      {item.managerEmail && (
                        <span className="font-medium text-slate-700">{item.managerEmail}</span>
                      )}
                      {item.managerEmail && <span>•</span>}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400 shrink-0" strokeWidth={1.75} />
                        {formatActivityTimestamp(item.createdAt)}
                      </span>
                    </div>

                    {isOpenAlert && (
                      <button
                        type="button"
                        data-testid={`acknowledge-alert-btn-${item.id}`}
                        disabled={acknowledgingId === item.id}
                        onClick={() => handleAcknowledge(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-[11px] transition-colors cursor-pointer shrink-0"
                      >
                        <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                        <span>{acknowledgingId === item.id ? 'Saving...' : 'Acknowledge'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default OwnerMandateActivityDrawer;
