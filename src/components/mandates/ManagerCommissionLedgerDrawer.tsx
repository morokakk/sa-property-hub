'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ReceiptText,
  X,
  Download,
  FileSpreadsheet,
  Printer,
  CheckCircle2,
  Clock,
  Building2,
  Loader2,
} from 'lucide-react';
import type { CommissionInvoiceItem, ManagedRentalProperty } from '@/types/mandates';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { supabase } from '@/lib/supabaseClient';
import { formatZAR } from '@/lib/formatters';
import { formatSastDateISO } from '@/lib/utils/saDate';
import {
  buildManagerCommissionRegisterCsv,
  resolveManagedOwnerLabel,
  summarizeManagerCommissionLedger,
  type ManagerCommissionStatusFilter,
} from '@/lib/calculations/agencyCommission';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import {
  formatBillingMonthLabel,
  getCommissionStatusMeta,
} from './CommissionInvoicePrintModal';

export interface ManagerCommissionLedgerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  managedRentals: ReadonlyArray<ManagedRentalProperty>;
  activeMandateIds: ReadonlySet<string>;
  isPrintModalOpen?: boolean;
  onViewInvoice: (invoice: CommissionInvoiceItem) => void;
  onExportItr12?: () => void;
  onShowToast?: (message: string) => void;
  initialStatusFilter?: ManagerCommissionStatusFilter;
  initialPeriodFilter?: string;
}

const STATUS_TABS: ReadonlyArray<{
  key: ManagerCommissionStatusFilter;
  label: string;
}> = [
  { key: 'all', label: 'All' },
  { key: 'resolved', label: 'Paid' },
  { key: 'acknowledged', label: 'Approved' },
  { key: 'open', label: 'Awaiting' },
];

export const ManagerCommissionLedgerDrawer: React.FC<ManagerCommissionLedgerDrawerProps> = ({
  isOpen,
  onClose,
  managedRentals,
  activeMandateIds,
  isPrintModalOpen = false,
  onViewInvoice,
  onExportItr12,
  onShowToast,
  initialStatusFilter = 'all',
  initialPeriodFilter = 'all',
}) => {
  const storeInvoices = useManagedRentalsStore((s) => s.managerCommissionInvoices);
  const storeIsLoading = useManagedRentalsStore((s) => s.isLoadingInvoices);
  const managerCommissionInvoices =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().managerCommissionInvoices
      : storeInvoices;
  const isLoadingInvoices =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().isLoadingInvoices
      : storeIsLoading;
  const fetchManagerCommissionInvoices = useManagedRentalsStore(
    (s) => s.fetchManagerCommissionInvoices
  );

  const [statusFilter, setStatusFilter] =
    useState<ManagerCommissionStatusFilter>(initialStatusFilter);
  const [periodFilter, setPeriodFilter] = useState<string>(initialPeriodFilter);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        if (typeof supabase.auth.getSession !== 'function') return;
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || cancelled) return;
        await fetchManagerCommissionInvoices(token);
      } catch {
        // Non-blocking freshness refresh
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, fetchManagerCommissionInvoices]);

  useEffect(() => {
    if (!isOpen || isPrintModalOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPrintModalOpen, onClose]);

  const backdropDismiss = useModalBackdropDismiss(onClose, Boolean(isPrintModalOpen));

  const { ownerNameByMandateId, ownerNameByUserId } = useMemo(() => {
    const byMandate = new Map<string, string>();
    const byUser = new Map<string, string>();
    for (const prop of managedRentals) {
      if (!prop?.mandate) continue;
      const label = resolveManagedOwnerLabel(prop);
      byMandate.set(prop.mandate.id, label);
      if (prop.mandate.ownerUserId && !byUser.has(prop.mandate.ownerUserId)) {
        byUser.set(prop.mandate.ownerUserId, label);
      }
    }
    return { ownerNameByMandateId: byMandate, ownerNameByUserId: byUser };
  }, [managedRentals]);

  const summary = useMemo(
    () =>
      summarizeManagerCommissionLedger(managerCommissionInvoices, {
        statusFilter,
        periodFilter,
        activeMandateIds,
      }),
    [managerCommissionInvoices, statusFilter, periodFilter, activeMandateIds]
  );

  // Guard against stale periodFilter after account switch or invoice refresh
  const isPeriodFilterValid =
    periodFilter === 'all' ||
    summary.availableMonths.includes(periodFilter) ||
    summary.availableTaxYears.some((fy) => fy.key === periodFilter);

  useEffect(() => {
    if (periodFilter !== 'all' && !isPeriodFilterValid) {
      setPeriodFilter('all');
    }
  }, [periodFilter, isPeriodFilterValid]);

  const effectivePeriodFilter = isPeriodFilterValid ? periodFilter : 'all';

  const handleExportCsv = () => {
    if (summary.rows.length === 0) return;
    const csv = buildManagerCommissionRegisterCsv(
      summary.rows.map((r) => r.invoice),
      { ownerNameByMandateId, ownerNameByUserId }
    );
    const periodSlug =
      effectivePeriodFilter === 'all' ? 'all-periods' : effectivePeriodFilter.toLowerCase();
    const filename = `commission-register-${periodSlug}-${formatSastDateISO()}.csv`;
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    onShowToast?.(`Exported ${summary.rows.length} commission invoice${summary.rows.length === 1 ? '' : 's'} to CSV.`);
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="manager-commission-ledger-drawer"
      {...backdropDismiss}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end animate-in fade-in duration-150 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manager-commission-ledger-title"
        className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col cursor-default"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ReceiptText className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3
                id="manager-commission-ledger-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                Commission Ledger
              </h3>
              <p className="text-[11px] text-slate-500">
                Portfolio earnings, historical tax invoices &amp; accountant register
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close commission ledger drawer"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Summary Strip (3 compact cards scoped to selected Period) */}
        <div className="px-5 py-3.5 border-b border-slate-100 space-y-2.5 shrink-0">
          <div className="grid grid-cols-3 gap-2">
            <div
              data-testid="ledger-summary-paid"
              className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 min-w-0"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block truncate">
                Paid
              </span>
              <strong className="text-xs sm:text-sm font-extrabold font-mono text-emerald-900 tabular-nums block truncate mt-0.5">
                {formatZAR(summary.paidTotalZAR, { includeDecimals: true })}
              </strong>
              <span className="text-[10px] text-emerald-700/80 block">
                {summary.paidCount} invoice{summary.paidCount === 1 ? '' : 's'}
              </span>
            </div>

            <div
              data-testid="ledger-summary-approved"
              className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 min-w-0"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 block">
                Approved
              </span>
              <strong className="text-xs sm:text-sm font-extrabold font-mono text-slate-900 tabular-nums block truncate mt-0.5">
                {formatZAR(summary.approvedTotalZAR, { includeDecimals: true })}
              </strong>
              <span className="text-[10px] text-slate-500 block truncate">
                {summary.approvedCount} invoice{summary.approvedCount === 1 ? '' : 's'} • Pending EFT
              </span>
            </div>

            <div
              data-testid="ledger-summary-awaiting"
              className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 min-w-0"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 block">
                Awaiting
              </span>
              <strong className="text-xs sm:text-sm font-extrabold font-mono text-amber-950 tabular-nums block truncate mt-0.5">
                {formatZAR(summary.awaitingTotalZAR, { includeDecimals: true })}
              </strong>
              <span className="text-[10px] text-amber-800/80 block">
                {summary.awaitingCount} invoice{summary.awaitingCount === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          <p
            data-testid="ledger-vat-subtitle"
            className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums"
          >
            <span>
              Total Excl. VAT:{' '}
              <strong className="font-mono text-slate-900">
                {formatZAR(summary.totalExclVatZAR, { includeDecimals: true })}
              </strong>
            </span>
            <span className="text-slate-300">•</span>
            <span>
              Output VAT (15%):{' '}
              <strong className="font-mono text-slate-900">
                {formatZAR(summary.totalVatZAR, { includeDecimals: true })}
              </strong>
            </span>
            <span className="text-slate-300">•</span>
            <span className="text-slate-500">
              {summary.invoiceCount} shown
            </span>
          </p>
        </div>

        {/* Compact Filter Bar */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-col gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`ledger-filter-${tab.key}`}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1.5 flex-wrap">
              {onExportItr12 && (
                <button
                  type="button"
                  data-testid="ledger-export-itr12-btn"
                  onClick={onExportItr12}
                  title="Export SARS ITR12 / ITR14 Tax Schedule (.xlsx) incl. Managing Agency Income"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.75} />
                  <span>ITR12 (.xlsx)</span>
                </button>
              )}

              <button
                type="button"
                data-testid="ledger-export-csv-btn"
                disabled={summary.rows.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 border border-slate-300 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.75} />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="manager-ledger-period-select"
              className="text-[11px] font-semibold text-slate-500 shrink-0"
            >
              Period:
            </label>
            <select
              id="manager-ledger-period-select"
              data-testid="ledger-period-select"
              value={effectivePeriodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            >
              <option value="all">All Periods</option>
              {summary.availableTaxYears.length > 0 && (
                <optgroup label="SA Tax Years">
                  {summary.availableTaxYears.map((fy) => (
                    <option key={fy.key} value={fy.key}>
                      {fy.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {summary.availableMonths.length > 0 && (
                <optgroup label="Billing Months">
                  {summary.availableMonths.map((month) => (
                    <option key={month} value={month}>
                      {formatBillingMonthLabel(month)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        {/* Invoice List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {isLoadingInvoices && managerCommissionInvoices.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" strokeWidth={1.75} />
              <span>Loading commission invoices...</span>
            </div>
          ) : summary.rows.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <ReceiptText className="w-7 h-7 text-slate-300 mx-auto" strokeWidth={1.75} />
              <p className="text-xs font-semibold text-slate-600">
                No commission invoices match this filter.
              </p>
              <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                Issued invoices remain archived here for viewing, printing, and accountant CSV export even after a mandate ends.
              </p>
            </div>
          ) : (
            summary.rows.map(({ invoice, isMandateActive }) => {
              const m = invoice.metadata;
              const statusMeta = getCommissionStatusMeta(invoice.status);
              const ownerName =
                ownerNameByMandateId.get(invoice.mandateId) ||
                ownerNameByUserId.get(invoice.ownerUserId) ||
                'Property Owner';
              const propertyTitle = m.propertyTitle || invoice.propertyId || 'Delegated Property';

              return (
                <div
                  key={invoice.id}
                  data-testid={`ledger-invoice-row-${invoice.id}`}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-900">
                          {m.invoiceNumber || invoice.title}
                        </span>
                        {!isMandateActive && (
                          <span
                            data-testid={`ledger-mandate-ended-${invoice.id}`}
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200"
                          >
                            Mandate Ended
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600 mt-0.5 flex-wrap">
                        <Building2 className="w-3 h-3 text-slate-400 shrink-0" strokeWidth={1.75} />
                        <span className="font-semibold text-slate-800 truncate">{propertyTitle}</span>
                        <span className="text-slate-300">•</span>
                        <span className="truncate">{ownerName}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {formatBillingMonthLabel(m.billingMonth)}
                      </div>
                    </div>

                    <span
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

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px] tabular-nums">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Excl. VAT</span>
                      <strong className="font-mono text-slate-800">
                        {formatZAR(m.commissionExclVatZAR, { includeDecimals: true })}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">VAT (15%)</span>
                      <strong className="font-mono text-slate-800">
                        {formatZAR(m.vatAmountZAR, { includeDecimals: true })}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-500 block">Total Incl. VAT</span>
                      <strong className="font-mono text-slate-900">
                        {formatZAR(m.totalCommissionInclVatZAR, { includeDecimals: true })}
                      </strong>
                    </div>
                  </div>

                  {m.paymentReference && (
                    <div className="text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 font-medium">
                      Payment Ref: <strong className="font-mono">{m.paymentReference}</strong>
                    </div>
                  )}

                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      data-testid={`ledger-view-print-${invoice.id}`}
                      onClick={() => onViewInvoice(invoice)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.75} />
                      <span>View / Print</span>
                    </button>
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

export default ManagerCommissionLedgerDrawer;
