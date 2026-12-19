'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ReceiptText,
  X,
  AlertCircle,
  CheckCircle2,
  Printer,
} from 'lucide-react';
import type { CommissionInvoiceItem, ManagedRentalProperty } from '@/types/mandates';
import {
  buildBulkCommissionPreviewRows,
  summarizeBulkCommissionBatch,
  MAX_BULK_COMMISSION_BATCH,
  type BulkCommissionPreviewRow,
} from '@/lib/calculations/agencyCommission';
import { bulkCreateCommissionInvoices } from '@/app/actions/commissionInvoices';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { supabase } from '@/lib/supabaseClient';
import { formatZAR } from '@/lib/formatters';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';
import { formatBillingMonthLabel } from './CommissionInvoicePrintModal';

function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export interface BulkCommissionInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  managedRentals: ManagedRentalProperty[];
  onViewInvoice?: (invoice: CommissionInvoiceItem) => void;
  onShowToast?: (message: string) => void;
  initialBillingMonth?: string;
}

export const BulkCommissionInvoiceModal: React.FC<BulkCommissionInvoiceModalProps> = ({
  isOpen,
  onClose,
  managedRentals,
  onViewInvoice,
  onShowToast,
  initialBillingMonth,
}) => {
  const storeManagerInvoices = useManagedRentalsStore((s) => s.managerCommissionInvoices);
  const storeIncomingMandates = useManagedRentalsStore((s) => s.incomingMandates);
  const managerCommissionInvoices =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().managerCommissionInvoices
      : storeManagerInvoices;
  const incomingMandates =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().incomingMandates
      : storeIncomingMandates;
  const isLoadingInvoices = useManagedRentalsStore((s) => s.isLoadingInvoices);
  const fetchManagerCommissionInvoices = useManagedRentalsStore(
    (s) => s.fetchManagerCommissionInvoices
  );
  const prependManagerCommissionInvoices = useManagedRentalsStore(
    (s) => s.prependManagerCommissionInvoices
  );

  const [billingMonth, setBillingMonth] = useState<string>(
    initialBillingMonth || getCurrentMonthKey()
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const initialRows = buildBulkCommissionPreviewRows({
      managedRentals,
      incomingMandates,
      existingInvoices: managerCommissionInvoices,
      billingMonth: initialBillingMonth || getCurrentMonthKey(),
    });
    return initialRows
      .filter((r) => r.eligibility === 'eligible')
      .map((r) => r.mandateId);
  });
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedItems, setFailedItems] = useState<Array<{ propertyId: string; mandateId?: string; error: string }>>([]);
  const [lastBatchMessage, setLastBatchMessage] = useState<string | null>(null);

  const prevMonthRef = useRef(billingMonth);

  const previewRows = useMemo(
    () =>
      buildBulkCommissionPreviewRows({
        managedRentals,
        incomingMandates,
        existingInvoices: managerCommissionInvoices,
        billingMonth,
      }),
    [managedRentals, incomingMandates, managerCommissionInvoices, billingMonth]
  );

  const eligibleIds = useMemo(
    () => previewRows.filter((r) => r.eligibility === 'eligible').map((r) => r.mandateId),
    [previewRows]
  );

  const rowTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of previewRows) {
      map.set(row.mandateId, row.propertyTitle);
      if (!map.has(row.propertyId)) {
        map.set(row.propertyId, row.propertyTitle);
      }
    }
    return map;
  }, [previewRows]);

  const ownerGroups = useMemo(() => {
    const map = new Map<string, { ownerUserId: string; ownerLabel: string; rows: BulkCommissionPreviewRow[] }>();
    for (const row of previewRows) {
      const existing = map.get(row.ownerUserId);
      if (existing) {
        existing.rows.push(row);
      } else {
        map.set(row.ownerUserId, {
          ownerUserId: row.ownerUserId,
          ownerLabel: row.ownerLabel,
          rows: [row],
        });
      }
    }
    return Array.from(map.values());
  }, [previewRows]);

  const hasMultipleOwners = ownerGroups.length >= 2;

  const summary = useMemo(
    () => summarizeBulkCommissionBatch(previewRows, selectedIds),
    [previewRows, selectedIds]
  );

  // Reset modal state & refresh existing invoices when opening
  useEffect(() => {
    if (!isOpen) return;
    const nextMonth = initialBillingMonth || getCurrentMonthKey();
    prevMonthRef.current = nextMonth;
    setBillingMonth(nextMonth);
    setNotes('');
    setError(null);
    setFailedItems([]);
    setLastBatchMessage(null);
    setIsSubmitting(false);

    const latestInvoices = useManagedRentalsStore.getState().managerCommissionInvoices;
    const latestMandates = useManagedRentalsStore.getState().incomingMandates;
    const initialRows = buildBulkCommissionPreviewRows({
      managedRentals,
      incomingMandates: latestMandates,
      existingInvoices: latestInvoices,
      billingMonth: nextMonth,
    });
    setSelectedIds(
      initialRows
        .filter((r) => r.eligibility === 'eligible')
        .map((r) => r.mandateId)
    );

    let cancelled = false;
    (async () => {
      try {
        if (typeof supabase.auth.getSession !== 'function') return;
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || cancelled) return;
        await fetchManagerCommissionInvoices(token);
      } catch {
        // Non-blocking
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialBillingMonth, managedRentals, fetchManagerCommissionInvoices]);

  // Auto-select eligible rows & clear prior errors/failures when billing month changes
  useEffect(() => {
    if (!isOpen) return;
    if (prevMonthRef.current === billingMonth) return;
    prevMonthRef.current = billingMonth;
    setSelectedIds(eligibleIds);
    setError(null);
    setFailedItems([]);
    setLastBatchMessage(null);
  }, [isOpen, billingMonth, eligibleIds]);

  const backdropDismiss = useModalBackdropDismiss(onClose, isSubmitting);
  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({
    onClose,
    disabled: isSubmitting,
  });

  if (!isOpen) return null;

  const isInvalidMonth = !/^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth);
  const exceedsBatchCap = summary.selectedCount > MAX_BULK_COMMISSION_BATCH;
  const canSubmit = !isSubmitting && !isInvalidMonth && !exceedsBatchCap && summary.selectedCount > 0;
  const selectedSet = new Set(selectedIds);

  const toggleRow = (mandateId: string) => {
    setSelectedIds((prev) =>
      prev.includes(mandateId) ? prev.filter((id) => id !== mandateId) : [...prev, mandateId]
    );
  };

  const handleSelectAllEligible = () => {
    setSelectedIds(eligibleIds);
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const handleMonthChange = (value: string) => {
    setBillingMonth(value);
    setError(null);
    setFailedItems([]);
    setLastBatchMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const targets = previewRows
      .filter((r) => r.eligibility === 'eligible' && selectedSet.has(r.mandateId))
      .map((r) => ({ propertyId: r.propertyId, mandateId: r.mandateId }));

    if (targets.length === 0) return;

    setError(null);
    setFailedItems([]);
    setLastBatchMessage(null);
    setIsSubmitting(true);

    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (!accessToken) {
        setError('Your session has expired. Please sign in again.');
        return;
      }

      const res = await bulkCreateCommissionInvoices({
        propertyIds: targets.map((t) => t.propertyId),
        targets,
        billingMonth,
        notes: notes.trim() || undefined,
        accessToken,
      });

      if (res.createdInvoices.length > 0) {
        prependManagerCommissionInvoices(res.createdInvoices);
      }

      const processedMandateSet = new Set([
        ...res.createdInvoices.map((inv) => inv.mandateId).filter(Boolean),
        ...(res.skippedMandateIds || []),
      ]);
      const processedLegacyPropSet = new Set([
        ...res.createdInvoices.filter((inv) => !inv.mandateId).map((inv) => inv.propertyId),
        ...(res.skippedMandateIds && res.skippedMandateIds.length > 0 ? [] : res.skippedPropertyIds),
      ]);
      setSelectedIds((prev) =>
        prev.filter((id) => !processedMandateSet.has(id) && !processedLegacyPropSet.has(id))
      );

      if (res.failedItems.length > 0) {
        setFailedItems(res.failedItems);
      }

      if (!res.success && res.createdInvoices.length === 0 && res.skippedPropertyIds.length === 0) {
        setError(res.error || 'Failed to issue commission invoices.');
        return;
      }

      const parts: string[] = [];
      if (res.createdInvoices.length > 0) {
        parts.push(
          `Issued ${res.createdInvoices.length} commission ${
            res.createdInvoices.length === 1 ? 'invoice' : 'invoices'
          } for ${formatBillingMonthLabel(billingMonth)}`
        );
      }
      if (res.skippedPropertyIds.length > 0) {
        parts.push(`${res.skippedPropertyIds.length} skipped`);
      }
      if (res.failedItems.length > 0) {
        parts.push(`${res.failedItems.length} failed`);
      }
      const message = parts.length > 0 ? `${parts.join(' • ')}.` : 'Batch complete.';
      setLastBatchMessage(message);
      onShowToast?.(message);

      if (res.createdInvoices.length > 0 && res.failedItems.length === 0) {
        setNotes('');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unexpected error issuing commission invoices.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderRow = (row: BulkCommissionPreviewRow) => {
    const isEligible = row.eligibility === 'eligible';
    const isChecked = isEligible && selectedSet.has(row.mandateId);
    const feeLabel =
      row.commissionBasis === 'fixed_fee'
        ? row.vatApplicable
          ? 'Fixed Fee (+ VAT)'
          : 'Fixed Fee'
        : row.commissionBasis === 'contractual_rent'
          ? row.vatApplicable
            ? `Fee (${row.commissionPercent}% contractual + VAT)`
            : `Fee (${row.commissionPercent}% contractual)`
          : row.vatApplicable
            ? `Fee (${row.commissionPercent}% + VAT)`
            : `Fee (${row.commissionPercent}%)`;
    const baseRentLabel =
      row.commissionBasis === 'contractual_rent'
        ? `Contractual: ${formatZAR(row.commissionBaseZAR, { includeDecimals: true })}`
        : `Collected: ${formatZAR(row.collectedRentZAR, { includeDecimals: true })}`;

    return (
      <div
        key={row.mandateId}
        data-testid={`bulk-commission-row-${row.propertyId}`}
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border transition-colors ${
          isEligible
            ? isChecked
              ? 'bg-emerald-50/40 border-emerald-200'
              : 'bg-white border-slate-200 hover:border-slate-300'
            : 'bg-slate-50/80 border-slate-200/80'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <input
            type="checkbox"
            checked={isChecked}
            disabled={!isEligible || isSubmitting}
            onChange={() => toggleRow(row.mandateId)}
            aria-label={`Select ${row.propertyTitle} for commission invoice`}
            className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`text-xs font-bold truncate ${
                  isEligible ? 'text-slate-900' : 'text-slate-500'
                }`}
              >
                {row.propertyTitle}
              </span>
              {row.propertyCity && (
                <span className="text-[11px] text-slate-400 truncate">{row.propertyCity}</span>
              )}
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${
                  row.collectionModel === 'agency_trust'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {row.collectionModel === 'agency_trust' ? 'Agency Trust' : 'Owner Direct'}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 tabular-nums">
              <span>{baseRentLabel}</span>
              {row.commissionBasis === 'contractual_rent' &&
                row.collectionModel === 'agency_trust' && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span>{`Collected: ${formatZAR(row.collectedRentZAR, { includeDecimals: true })}`}</span>
                  </>
                )}
              <span className="text-slate-300">•</span>
              <span>
                {`${feeLabel}: `}
                <span className={isEligible ? 'font-semibold text-slate-800' : 'text-slate-500'}>
                  {formatZAR(row.totalCommissionInclVatZAR, { includeDecimals: true })}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
          {row.eligibility === 'already_invoiced' && (
            <>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                {`Already invoiced (${row.existingInvoiceNumber || 'Issued'})`}
              </span>
              {row.existingInvoice && onViewInvoice && (
                <button
                  type="button"
                  data-testid={`bulk-commission-view-${row.propertyId}`}
                  onClick={() => onViewInvoice(row.existingInvoice!)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Printer className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  View
                </button>
              )}
            </>
          )}
          {row.eligibility === 'zero_rent' && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
              {row.commissionBasis === 'contractual_rent' ? 'R 0 contractual rent' : 'R 0 collected'}
            </span>
          )}
          {row.eligibility === 'zero_commission' && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
              {row.commissionBasis === 'fixed_fee' ? 'R 0 fixed fee' : '0% commission'}
            </span>
          )}
        </div>
      </div>
    );
  };

  const submitLabel = isSubmitting
    ? 'Issuing Invoices...'
    : `Issue ${summary.selectedCount} Commission ${
        summary.selectedCount === 1 ? 'Invoice' : 'Invoices'
      }`;

  return (
    <div
      data-testid="bulk-commission-modal"
      {...backdropDismiss}
      className={`fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150 ${
        isSubmitting ? 'cursor-wait' : 'cursor-pointer'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-commission-modal-title"
        className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90svh] sm:max-h-[90vh] flex flex-col overflow-hidden cursor-default"
      >
        <BottomSheetHandle className="mt-1" {...dragHandleProps} />

        {/* Header */}
        <div
          {...dragHandleProps}
          className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 touch-none sm:touch-auto select-none sm:select-auto"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
              <ReceiptText className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3
                id="bulk-commission-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Bulk Commission Invoicing
              </h3>
              <p className="text-xs text-slate-500">
                Issue monthly SARS-compliant commission invoices across your managed properties
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close bulk commission invoicing dialog"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Billing Month & Quick Selection Bar */}
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="w-full sm:w-52">
            <label
              htmlFor="bulk-commission-month-input"
              className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1"
            >
              Billing Month
            </label>
            <input
              id="bulk-commission-month-input"
              data-testid="bulk-commission-month-input"
              type="month"
              value={billingMonth}
              disabled={isSubmitting}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs font-semibold tabular-nums focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white border border-slate-200 text-slate-700 tabular-nums whitespace-nowrap">
              {`${summary.eligibleCount} of ${previewRows.length} ready`}
            </span>
            <button
              type="button"
              onClick={handleSelectAllEligible}
              disabled={isSubmitting || eligibleIds.length === 0}
              className="px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Select All Eligible
            </button>
            <button
              type="button"
              onClick={handleClearSelection}
              disabled={isSubmitting || selectedIds.length === 0}
              className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Clear
            </button>
            {isLoadingInvoices && (
              <span className="text-[10px] text-slate-400 font-medium">Refreshing...</span>
            )}
          </div>
        </div>

        {/* Form Body & Footer */}
        <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-3 overflow-y-auto flex-1 min-h-0 text-xs">
            {error && (
              <div
                data-testid="bulk-commission-error"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {lastBatchMessage && (
              <div
                data-testid="bulk-commission-result"
                className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span className="font-medium">{lastBatchMessage}</span>
              </div>
            )}

            {failedItems.length > 0 && (
              <div
                data-testid="bulk-commission-failures"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 space-y-1"
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
                  <span>{`${failedItems.length} ${failedItems.length === 1 ? 'property' : 'properties'} could not be invoiced:`}</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                  {failedItems.map((item) => (
                    <li key={item.mandateId || item.propertyId}>
                      <span className="font-semibold">
                        {(item.mandateId && rowTitleMap.get(item.mandateId)) ||
                          rowTitleMap.get(item.propertyId) ||
                          item.propertyId}:
                      </span>{' '}
                      {item.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {exceedsBatchCap && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span className="font-medium">
                  {`You can issue up to ${MAX_BULK_COMMISSION_BATCH} invoices per batch. Deselect a few properties to continue.`}
                </span>
              </div>
            )}

            {previewRows.length === 0 ? (
              <div className="py-8 text-center rounded-xl border border-slate-200 bg-slate-50/50 text-slate-500">
                No active Full Managing Agent properties available for commission invoicing.
              </div>
            ) : hasMultipleOwners ? (
              <div className="space-y-4">
                {ownerGroups.map((group) => (
                  <div
                    key={group.ownerUserId}
                    data-testid={`bulk-commission-owner-group-${group.ownerUserId}`}
                    className="space-y-2"
                  >
                    <div className="px-1 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                        {`Owner: ${group.ownerLabel}`}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {`${group.rows.length} ${group.rows.length === 1 ? 'property' : 'properties'}`}
                      </span>
                    </div>
                    <div className="space-y-2">{group.rows.map(renderRow)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">{previewRows.map(renderRow)}</div>
            )}

            {/* Optional Shared Notes */}
            <div className="pt-2">
              <label
                htmlFor="bulk-commission-notes"
                className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1"
              >
                Shared Invoice Note (Optional)
              </label>
              <textarea
                id="bulk-commission-notes"
                rows={2}
                value={notes}
                disabled={isSubmitting}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note included on all issued invoices in this batch"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>
          </div>

          {/* Sticky Summary & Actions Footer */}
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Total Commission (incl. VAT)
                </span>
                <span
                  data-testid="bulk-commission-total-incl"
                  className="text-base font-extrabold text-slate-900 tabular-nums"
                >
                  {formatZAR(summary.totalCommissionInclVatZAR, { includeDecimals: true })}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                {`${summary.selectedCount} ${
                  summary.selectedCount === 1 ? 'property' : 'properties'
                } • Collected Rent: ${formatZAR(summary.totalCollectedRentZAR, {
                  includeDecimals: true,
                })} • VAT: ${formatZAR(summary.totalVatZAR, { includeDecimals: true })}`}
              </p>
              {summary.trustSelectedCount > 0 && (
                <p className="text-[11px] text-emerald-700 tabular-nums mt-0.5">
                  {`Net Trust Disbursement (${summary.trustSelectedCount} trust): ${formatZAR(
                    summary.totalNetTrustDisbursementZAR,
                    { includeDecimals: true }
                  )}`}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
              >
                Close
              </button>
              <button
                type="submit"
                data-testid="bulk-commission-submit-btn"
                disabled={!canSubmit}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {submitLabel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BulkCommissionInvoiceModal;
