'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ReceiptText,
  X,
  AlertCircle,
  CheckCircle2,
  Clock,
  Printer,
  Send,
} from 'lucide-react';
import type { CommissionInvoiceItem, ManagedRentalProperty } from '@/types/mandates';
import {
  calculateAgencyCommission,
  sumCollectedRentForPeriod,
  sumContractualRentForProperty,
} from '@/lib/calculations/agencyCommission';
import { createCommissionInvoice } from '@/app/actions/commissionInvoices';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { supabase } from '@/lib/supabaseClient';
import { formatZAR, formatDate } from '@/lib/formatters';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';
import {
  formatBillingMonthLabel,
  getCommissionStatusMeta,
} from './CommissionInvoicePrintModal';

function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export interface CommissionInvoiceModalProps {
  isOpen: boolean;
  property: ManagedRentalProperty | null;
  onClose: () => void;
  onViewInvoice: (invoice: CommissionInvoiceItem) => void;
  onShowToast?: (message: string) => void;
  initialTab?: 'generate' | 'issued';
  initialBillingMonth?: string;
}

export const CommissionInvoiceModal: React.FC<CommissionInvoiceModalProps> = ({
  isOpen,
  property,
  onClose,
  onViewInvoice,
  onShowToast,
  initialTab = 'generate',
  initialBillingMonth,
}) => {
  const storeManagerInvoices = useManagedRentalsStore((s) => s.managerCommissionInvoices);
  const managerCommissionInvoices =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().managerCommissionInvoices
      : storeManagerInvoices;
  const isLoadingInvoices = useManagedRentalsStore((s) => s.isLoadingInvoices);
  const fetchManagerCommissionInvoices = useManagedRentalsStore(
    (s) => s.fetchManagerCommissionInvoices
  );
  const prependManagerCommissionInvoice = useManagedRentalsStore(
    (s) => s.prependManagerCommissionInvoice
  );

  const [activeTab, setActiveTab] = useState<'generate' | 'issued'>(initialTab);
  const [billingMonth, setBillingMonth] = useState<string>(
    initialBillingMonth || getCurrentMonthKey()
  );
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset form & trigger lightweight invoice refresh on open so Approved / Paid updates appear fresh
  useEffect(() => {
    if (!isOpen || !property?.id) return;
    setActiveTab(initialTab);
    setBillingMonth(initialBillingMonth || getCurrentMonthKey());
    setNotes('');
    setError(null);
    setIsSubmitting(false);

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
  }, [isOpen, property?.id, property?.mandate?.id, fetchManagerCommissionInvoices, initialTab, initialBillingMonth]);

  const backdropDismiss = useModalBackdropDismiss(onClose, isSubmitting);
  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({
    onClose,
    disabled: isSubmitting,
  });

  const propertyInvoices = useMemo(() => {
    if (!property) return [];
    return managerCommissionInvoices
      .filter((inv) =>
        inv.mandateId ? inv.mandateId === property.mandate.id : inv.propertyId === property.id
      )
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [managerCommissionInvoices, property]);

  const existingInvoiceForMonth = useMemo(() => {
    return propertyInvoices.find((inv) => inv.metadata.billingMonth === billingMonth) || null;
  }, [propertyInvoices, billingMonth]);

  const collectedRentZAR = useMemo(() => {
    if (!property) return 0;
    return sumCollectedRentForPeriod(property.paymentRecords, billingMonth, {
      leases: property.leases,
      archivedLeases: property.archivedLeases,
      monthlyGrossRentZAR: property.monthlyGrossRentZAR,
    });
  }, [property, billingMonth]);

  const contractualRentZAR = useMemo(() => {
    if (!property) return 0;
    return sumContractualRentForProperty(property.leases, property.monthlyGrossRentZAR);
  }, [property]);

  const preview = useMemo(() => {
    if (!property) {
      return calculateAgencyCommission({
        collectedRentZAR: 0,
        commissionPercent: 0,
        vatApplicable: false,
        collectionModel: 'owner_direct',
      });
    }
    return calculateAgencyCommission({
      collectedRentZAR,
      contractualRentZAR,
      commissionBasis: property.mandate.commissionBasis,
      commissionPercent: property.mandate.commissionPercent || 0,
      fixedMonthlyFeeZAR: property.mandate.fixedMonthlyFeeZAR,
      vatApplicable: property.mandate.vatApplicable,
      collectionModel: property.mandate.collectionModel,
    });
  }, [property, collectedRentZAR, contractualRentZAR]);

  if (!isOpen || !property) return null;

  const isFixedFee = preview.commissionBasis === 'fixed_fee';
  const isContractualRent = preview.commissionBasis === 'contractual_rent';
  const isZeroRate = isFixedFee
    ? (property.mandate.fixedMonthlyFeeZAR || 0) <= 0
    : (property.mandate.commissionPercent || 0) <= 0;
  const isDuplicateMonth = Boolean(existingInvoiceForMonth);
  const isZeroRent = isFixedFee
    ? property.mandate.collectionModel === 'agency_trust' && collectedRentZAR <= 0
    : isContractualRent
      ? contractualRentZAR <= 0
      : collectedRentZAR <= 0;
  const isInvalidMonth = !/^\d{4}-\d{2}$/.test(billingMonth);
  const canSubmit = !isSubmitting && !isZeroRate && !isDuplicateMonth && !isZeroRent && !isInvalidMonth;

  const submitLabel = property.mandate.vatApplicable
    ? 'Issue Tax Invoice'
    : 'Issue Commission Invoice';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setIsSubmitting(true);

    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (!accessToken) {
        setError('Your session has expired. Please sign in again.');
        return;
      }

      const res = await createCommissionInvoice({
        propertyId: property.id,
        mandateId: property.mandate.id,
        billingMonth,
        notes: notes.trim() || undefined,
        accessToken,
      });

      if (!res.success || !res.invoice) {
        setError(res.error || 'Failed to issue commission invoice.');
        return;
      }

      prependManagerCommissionInvoice(res.invoice);
      setNotes('');
      setActiveTab('issued');
      onShowToast?.(
        `${res.invoice.metadata.invoiceNumber} issued for ${formatBillingMonthLabel(billingMonth)}.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unexpected error issuing invoice.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-testid="commission-invoice-modal"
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
        aria-labelledby="commission-invoice-modal-title"
        className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[88svh] sm:max-h-[90vh] flex flex-col overflow-hidden cursor-default"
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
                id="commission-invoice-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Commission Invoice
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {`${property.title} • ${property.statementIssuerProfile.entityName}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close commission invoice dialog"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
          <div className="bg-slate-100 p-1 rounded-xl inline-flex items-center border border-slate-200">
            <button
              type="button"
              data-testid="commission-tab-generate"
              onClick={() => setActiveTab('generate')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'generate'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Generate Invoice
            </button>
            <button
              type="button"
              data-testid="commission-tab-issued"
              onClick={() => setActiveTab('issued')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'issued'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {`Issued Invoices (${propertyInvoices.length})`}
            </button>
          </div>
          {activeTab === 'issued' && isLoadingInvoices && (
            <span className="text-[10px] text-slate-400 font-medium">Refreshing...</span>
          )}
        </div>

        {/* Body */}
        {activeTab === 'generate' ? (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="p-5 space-y-4 overflow-y-auto text-xs"
          >
            {error && (
              <div
                data-testid="commission-invoice-error"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* Billing Month Selector */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="commission-billing-month"
                  className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Billing Month
                </label>
                <input
                  id="commission-billing-month"
                  data-testid="commission-billing-month"
                  type="month"
                  value={billingMonth}
                  onChange={(e) => {
                    setBillingMonth(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs font-semibold tabular-nums focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <span
                data-testid="commission-settlement-pill"
                className={`inline-flex items-center px-2.5 py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap shrink-0 self-start sm:self-end ${
                  preview.settlementDirection === 'deducted_from_trust'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {preview.settlementDirection === 'deducted_from_trust'
                  ? 'Deducted from Trust'
                  : 'Invoice Owner (EFT)'}
              </span>
            </div>

            {/* Live Calculation Preview */}
            <div
              data-testid="commission-preview-card"
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
            >
              {isContractualRent ? (
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Contractual Rent (Leases)</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatZAR(preview.commissionBaseZAR, { includeDecimals: true })}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Collected Rent ({formatBillingMonthLabel(billingMonth)})</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatZAR(preview.collectedRentZAR, { includeDecimals: true })}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  {isFixedFee
                    ? 'Fixed Monthly Management Fee'
                    : isContractualRent
                      ? `Commission (${preview.commissionPercent}% of Contractual Rent)`
                      : `Commission (${preview.commissionPercent}%)`}
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatZAR(preview.commissionExclVatZAR, { includeDecimals: true })}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>{preview.vatApplicable ? '15% SA VAT' : 'Non-VAT Vendor'}</span>
                <span className="font-mono font-semibold text-slate-700 tabular-nums">
                  {preview.vatApplicable
                    ? formatZAR(preview.vatAmountZAR, { includeDecimals: true })
                    : 'R 0.00'}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                <span className="font-bold text-slate-900 text-xs">
                  Total Commission Incl. VAT
                </span>
                <span
                  data-testid="commission-preview-total"
                  className="font-mono font-black text-sm text-slate-900 tabular-nums"
                >
                  {formatZAR(preview.totalCommissionInclVatZAR, { includeDecimals: true })}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-[11px]">
                <span className="text-slate-600 font-medium">
                  {preview.settlementDirection === 'deducted_from_trust'
                    ? 'Net Disbursement to Owner'
                    : 'Collected Rent'}
                </span>
                <span
                  data-testid="commission-preview-net"
                  className="font-mono font-bold text-emerald-700 tabular-nums"
                >
                  {formatZAR(
                    preview.settlementDirection === 'deducted_from_trust'
                      ? preview.netDisbursementToOwnerZAR
                      : preview.collectedRentZAR,
                    { includeDecimals: true }
                  )}
                </span>
              </div>
            </div>

            {/* Smart Guards */}
            {isZeroRate && (
              <div
                data-testid="commission-guard-zero-rate"
                className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>
                  {isFixedFee
                    ? 'The fixed monthly fee on this mandate is R 0. Ask the property owner to update the mandate terms before issuing a commission invoice.'
                    : 'The commission rate on this mandate is 0%. Ask the property owner to update the mandate terms before issuing a commission invoice.'}
                </span>
              </div>
            )}

            {!isZeroRate && isDuplicateMonth && existingInvoiceForMonth && (
              <div
                data-testid="commission-guard-duplicate"
                className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span className="font-medium">
                    {`Invoice ${existingInvoiceForMonth.metadata.invoiceNumber} already issued for ${billingMonth}.`}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="commission-guard-view-existing-btn"
                  onClick={() => onViewInvoice(existingInvoiceForMonth)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-950 font-semibold text-[11px] shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>View / Print Invoice</span>
                </button>
              </div>
            )}

            {!isZeroRate && !isDuplicateMonth && isZeroRent && (
              <div
                data-testid="commission-guard-zero-rent"
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>
                  {isContractualRent
                    ? 'No contractual rent is configured on this property. Update active lease rent before issuing an invoice.'
                    : isFixedFee
                      ? `No rent payments are logged for ${formatBillingMonthLabel(billingMonth)}. Cannot deduct a fixed fee from an empty agency trust balance.`
                      : `No rent payments are logged for ${formatBillingMonthLabel(billingMonth)}. Record tenant payments first before issuing an invoice.`}
                </span>
              </div>
            )}

            {/* Optional Notes */}
            <div>
              <label
                htmlFor="commission-invoice-notes"
                className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Notes (Optional)
              </label>
              <textarea
                id="commission-invoice-notes"
                data-testid="commission-invoice-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remittance note or reference for the owner..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500 resize-y"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="commission-submit-btn"
                disabled={!canSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{isSubmitting ? 'Issuing...' : submitLabel}</span>
              </button>
            </div>
          </form>
        ) : (
          <div
            data-testid="commission-issued-list"
            className="p-5 overflow-y-auto text-xs space-y-2.5"
          >
            {propertyInvoices.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                No commission invoices issued for this property yet.
              </p>
            ) : (
              propertyInvoices.map((inv) => {
                const statusMeta = getCommissionStatusMeta(inv.status);
                const m = inv.metadata;
                return (
                  <div
                    key={inv.id}
                    data-testid={`issued-invoice-item-${inv.id}`}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-900 text-xs">
                          {m.invoiceNumber || inv.title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatBillingMonthLabel(m.billingMonth)}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${statusMeta.classes}`}
                      >
                        {statusMeta.icon === 'check' ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        ) : (
                          <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        )}
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-slate-200/70">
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

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 flex-wrap">
                      <div className="text-[10px] text-slate-500 space-x-1.5">
                        {m.paymentReference ? (
                          <span className="font-mono font-semibold text-emerald-800">
                            {`Ref: ${m.paymentReference}`}
                          </span>
                        ) : (
                          <span>{inv.createdAt ? formatDate(inv.createdAt.slice(0, 10)) : ''}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid={`view-issued-invoice-${inv.id}`}
                        onClick={() => onViewInvoice(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-semibold text-[11px] cursor-pointer"
                      >
                        <Printer className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span>View / Print</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default CommissionInvoiceModal;
