'use client';

import React, { useEffect, useState } from 'react';
import {
  Printer,
  Copy,
  Check,
  X,
  ReceiptText,
  Clock,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import type { CommissionInvoiceItem, MandateActivityStatus } from '@/types/mandates';
import { formatZAR, formatDate } from '@/lib/formatters';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';

export function getCommissionStatusMeta(status: MandateActivityStatus): {
  label: string;
  classes: string;
  icon: 'clock' | 'check';
} {
  if (status === 'resolved') {
    return {
      label: 'Paid',
      classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      icon: 'check',
    };
  }
  if (status === 'acknowledged') {
    return {
      label: 'Approved',
      classes: 'bg-slate-100 text-slate-800 border-slate-300',
      icon: 'check',
    };
  }
  return {
    label: 'Awaiting Approval',
    classes: 'bg-amber-50 text-amber-900 border-amber-200',
    icon: 'clock',
  };
}

export function formatBillingMonthLabel(billingMonth: string): string {
  if (!/^\d{4}-\d{2}$/.test(billingMonth)) return billingMonth || '—';
  const [yearStr, monthStr] = billingMonth.split('-');
  const d = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 1));
  if (Number.isNaN(d.getTime())) return billingMonth;
  return d.toLocaleDateString('en-ZA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatCommissionInvoiceWhatsApp(invoice: CommissionInvoiceItem): string {
  const m = invoice.metadata;
  const heading = m.vatApplicable ? 'TAX INVOICE' : 'COMMISSION INVOICE';
  const statusLabel = getCommissionStatusMeta(invoice.status).label;
  const propertyLabel = m.propertyTitle || invoice.propertyId;
  const periodLabel = formatBillingMonthLabel(m.billingMonth);
  const isFixedFee = m.commissionBasis === 'fixed_fee';
  const isContractualRent = m.commissionBasis === 'contractual_rent';
  const baseLineLabel = isContractualRent
    ? `Contractual Rent: ${formatZAR(m.commissionBaseZAR ?? m.collectedRentZAR, { includeDecimals: true })}`
    : `Collected Rent: ${formatZAR(m.collectedRentZAR, { includeDecimals: true })}`;
  const commissionLineLabel = isFixedFee
    ? `Management Commission (Fixed Monthly Fee): ${formatZAR(m.commissionExclVatZAR, { includeDecimals: true })}`
    : isContractualRent
      ? `Management Commission (${m.commissionPercent}% of Contractual Rent): ${formatZAR(m.commissionExclVatZAR, { includeDecimals: true })}`
      : `Management Commission (${m.commissionPercent}%): ${formatZAR(m.commissionExclVatZAR, { includeDecimals: true })}`;
  const lines: string[] = [
    `*${heading} — ${m.invoiceNumber}*`,
    `Status: ${statusLabel}`,
    `Property: ${propertyLabel}`,
    ...(m.propertyAddress ? [`Address: ${m.propertyAddress}`] : []),
    `Billing Period: ${periodLabel} (${m.billingMonth})`,
    '',
    ...(isFixedFee ? [] : [baseLineLabel]),
    commissionLineLabel,
    m.vatApplicable
      ? `VAT (15%): ${formatZAR(m.vatAmountZAR, { includeDecimals: true })}`
      : 'VAT: Not Applicable (Non-VAT Vendor)',
    `*Total Commission Due: ${formatZAR(m.totalCommissionInclVatZAR, { includeDecimals: true })}*`,
    m.settlementDirection === 'deducted_from_trust'
      ? `Settlement: Deducted from Agency Trust — Net Disbursement to Owner: ${formatZAR(m.netDisbursementToOwnerZAR, { includeDecimals: true })}`
      : 'Settlement: Payable by Property Owner via EFT',
  ];

  const issuer = m.issuerSnapshot;
  if (issuer?.entityName) {
    lines.push('', `Issuer: ${issuer.entityName}`);
    if (issuer.registrationOrId) lines.push(`Reg/VAT/ID: ${issuer.registrationOrId}`);
    if (issuer.bankName && issuer.accountNumber) {
      lines.push(
        `Bank: ${issuer.bankName} | Acc: ${issuer.accountNumber}${issuer.branchCode ? ` | Branch: ${issuer.branchCode}` : ''}`
      );
    }
  }
  if (m.paymentReference) {
    lines.push(`Payment Ref: ${m.paymentReference}`);
  }
  if (m.notes) {
    lines.push(`Notes: ${m.notes}`);
  }
  return lines.join('\n');
}

export interface CommissionInvoicePrintModalProps {
  invoice: CommissionInvoiceItem | null;
  isOpen: boolean;
  isAccountantReadOnly?: boolean;
  onClose: () => void;
  onShowToast?: (message: string) => void;
}

export const CommissionInvoicePrintModal: React.FC<CommissionInvoicePrintModalProps> = ({
  invoice,
  isOpen,
  isAccountantReadOnly = false,
  onClose,
  onShowToast,
}) => {
  const [copied, setCopied] = useState(false);

  const backdropDismiss = useModalBackdropDismiss(onClose);
  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({ onClose });

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !invoice) return null;

  const m = invoice.metadata;
  const issuer = m.issuerSnapshot;
  const docTitle = m.vatApplicable ? 'TAX INVOICE' : 'COMMISSION INVOICE';
  const statusMeta = getCommissionStatusMeta(invoice.status);
  const issueDate = invoice.createdAt ? formatDate(invoice.createdAt.slice(0, 10)) : '—';
  const periodLabel = formatBillingMonthLabel(m.billingMonth);

  const hasIssuerDetails = Boolean(
    issuer &&
      (issuer.entityName ||
        issuer.tradingAs ||
        issuer.registrationOrId ||
        issuer.contactNumber ||
        issuer.email ||
        issuer.physicalAddress)
  );
  const hasBankDetails = Boolean(
    issuer &&
      (issuer.bankName ||
        issuer.accountHolder ||
        issuer.accountNumber ||
        issuer.branchCode ||
        issuer.swiftCode ||
        issuer.remittanceInstructions)
  );

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleCopySummary = async () => {
    const text = formatCommissionInvoiceWhatsApp(invoice);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopied(true);
      onShowToast?.('Commission invoice summary copied for WhatsApp.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onShowToast?.('Unable to copy summary to clipboard.');
    }
  };

  return (
    <div
      data-testid="commission-invoice-print-modal"
      {...backdropDismiss}
      className="fixed inset-0 z-[60] bg-slate-900/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150 cursor-pointer"
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              body * { visibility: hidden !important; }
              #commission-invoice-print-root,
              #commission-invoice-print-root * { visibility: visible !important; }
              #commission-invoice-print-root {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                max-width: none !important;
                max-height: none !important;
                overflow: visible !important;
                border: none !important;
                box-shadow: none !important;
                border-radius: 0 !important;
              }
              .commission-print-hidden { display: none !important; }
              @page { size: A4 portrait; margin: 12mm; }
            }
          `,
        }}
      />

      <div
        id="commission-invoice-print-root"
        data-sensitive="true"
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="commission-print-modal-title"
        className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90svh] sm:max-h-[92vh] flex flex-col overflow-hidden cursor-default"
      >
        <BottomSheetHandle className="mt-1 commission-print-hidden" {...dragHandleProps} />

        {/* Modal Chrome Toolbar (Hidden on Print) */}
        <div
          {...dragHandleProps}
          className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 commission-print-hidden touch-none sm:touch-auto select-none sm:select-auto"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ReceiptText className="w-4 h-4 text-slate-600 shrink-0" strokeWidth={1.75} />
            <span
              id="commission-print-modal-title"
              className="text-xs sm:text-sm font-bold text-slate-900 truncate"
            >
              {m.invoiceNumber || docTitle}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice preview"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Printable Invoice Document Body */}
        <div className="p-5 sm:p-7 overflow-y-auto space-y-5 text-xs text-slate-800 flex-1">
          {/* Document Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="space-y-1.5 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                <ReceiptText className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
                <span>Property Management Billing</span>
              </div>
              <h2
                data-testid="commission-print-doc-title"
                className="text-xl sm:text-2xl font-black tracking-tight text-slate-900"
              >
                {docTitle}
              </h2>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-bold text-xs text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                  {m.invoiceNumber || '—'}
                </span>
                <span
                  data-testid="commission-print-status-pill"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.classes}`}
                >
                  {statusMeta.icon === 'check' ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  ) : (
                    <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  )}
                  {statusMeta.label}
                </span>
              </div>
            </div>

            <div className="sm:text-right space-y-1 text-[11px] text-slate-600 shrink-0">
              <div>
                <span className="text-slate-400 font-medium">Issue Date: </span>
                <strong className="text-slate-900 tabular-nums">{issueDate}</strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Billing Period: </span>
                <strong className="text-slate-900">{periodLabel}</strong>
              </div>
              <div className="font-mono text-[10px] text-slate-400">{m.billingMonth}</div>
            </div>
          </div>

          {/* Issuer Snapshot & Property Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Issued By
              </div>
              {hasIssuerDetails ? (
                <>
                  {issuer?.entityName && (
                    <div className="font-bold text-slate-900 text-xs">{issuer.entityName}</div>
                  )}
                  {issuer?.tradingAs && (
                    <div className="text-[11px] text-slate-600">t/a {issuer.tradingAs}</div>
                  )}
                  {issuer?.registrationOrId && (
                    <div className="text-[11px] text-slate-600 font-mono">
                      Reg / VAT / ID: {issuer.registrationOrId}
                    </div>
                  )}
                  {issuer?.email && (
                    <div className="text-[11px] text-slate-600 break-all">{issuer.email}</div>
                  )}
                  {issuer?.contactNumber && (
                    <div className="text-[11px] text-slate-600">{issuer.contactNumber}</div>
                  )}
                  {issuer?.physicalAddress && (
                    <div className="text-[11px] text-slate-500 whitespace-pre-line">
                      {issuer.physicalAddress}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-[11px] text-slate-500">
                  {m.managerEmail || 'Full Managing Agent'}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Property &amp; Mandate
              </div>
              <div className="flex items-start gap-1.5 font-bold text-slate-900 text-xs">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{m.propertyTitle || invoice.propertyId}</span>
              </div>
              {m.propertyAddress && (
                <div className="text-[11px] text-slate-600 pl-5">{m.propertyAddress}</div>
              )}
              <div className="text-[11px] text-slate-600 pt-1">
                Role: <strong className="text-slate-800">Full Managing Agent</strong>
              </div>
              <div className="text-[11px] text-slate-600">
                Collection:{' '}
                <strong className="text-slate-800">
                  {m.collectionModel === 'agency_trust' ? 'Agency Trust' : 'Owner Direct'}
                </strong>
              </div>
            </div>
          </div>

          {/* Itemised ZAR Breakdown */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Amount (ZAR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.commissionBasis !== 'fixed_fee' && (
                  <tr>
                    <td className="py-2.5 px-4 text-slate-600">
                      {m.commissionBasis === 'contractual_rent'
                        ? `Contractual Rent for ${periodLabel}`
                        : `Collected Rent for ${periodLabel}`}
                      <span className="block text-[10px] text-slate-400">
                        {m.commissionBasis === 'contractual_rent'
                          ? 'Active lease rent basis for management commission calculation'
                          : 'Basis for management commission calculation'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {formatZAR(
                        m.commissionBasis === 'contractual_rent'
                          ? (m.commissionBaseZAR ?? m.collectedRentZAR)
                          : m.collectedRentZAR,
                        { includeDecimals: true }
                      )}
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">
                    {m.commissionBasis === 'fixed_fee'
                      ? 'Agency Management Commission (Fixed Monthly Fee)'
                      : m.commissionBasis === 'contractual_rent'
                        ? `Agency Management Commission (${m.commissionPercent}% of Contractual Rent)`
                        : `Agency Management Commission (${m.commissionPercent}%)`}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatZAR(m.commissionExclVatZAR, { includeDecimals: true })}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-slate-700">
                    {m.vatApplicable ? 'VAT (15%)' : 'VAT (Non-VAT Vendor)'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                    {formatZAR(m.vatAmountZAR, { includeDecimals: true })}
                  </td>
                </tr>
                <tr className="bg-slate-900 text-white">
                  <td className="py-3 px-4 font-bold text-xs sm:text-sm">
                    Total Commission Due (Incl. VAT)
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-black text-sm sm:text-base tabular-nums whitespace-nowrap">
                    {formatZAR(m.totalCommissionInclVatZAR, { includeDecimals: true })}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Settlement Summary */}
          <div
            data-testid="commission-print-settlement"
            className={`p-3.5 rounded-xl border text-xs ${
              m.settlementDirection === 'deducted_from_trust'
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                : 'bg-amber-50/70 border-amber-200 text-amber-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider mb-1">
              Settlement Summary
            </div>
            {m.settlementDirection === 'deducted_from_trust' ? (
              <p className="font-medium tabular-nums">
                {`Deducted from Agency Trust Account — Net Disbursement to Owner: ${formatZAR(m.netDisbursementToOwnerZAR, { includeDecimals: true })}`}
              </p>
            ) : (
              <p className="font-medium">
                {isAccountantReadOnly && !hasBankDetails
                  ? 'Payable by Property Owner via EFT (agency banking details redacted in accountant view).'
                  : 'Payable by Property Owner via EFT to Agency Account below.'}
              </p>
            )}
          </div>

          {/* Banking Snapshot (omitted gracefully when issuer has not filled banking details) */}
          {hasBankDetails && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-[11px]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Agency Banking Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                {issuer?.bankName && (
                  <div>
                    <span className="text-slate-500">Bank: </span>
                    <strong className="text-slate-900">{issuer.bankName}</strong>
                  </div>
                )}
                {issuer?.accountHolder && (
                  <div>
                    <span className="text-slate-500">Account Holder: </span>
                    <strong className="text-slate-900">{issuer.accountHolder}</strong>
                  </div>
                )}
                {issuer?.accountNumber && (
                  <div>
                    <span className="text-slate-500">Account No.: </span>
                    <strong className="font-mono text-slate-900">{issuer.accountNumber}</strong>
                  </div>
                )}
                {issuer?.accountType && (
                  <div>
                    <span className="text-slate-500">Account Type: </span>
                    <strong className="text-slate-900">{issuer.accountType}</strong>
                  </div>
                )}
                {issuer?.branchCode && (
                  <div>
                    <span className="text-slate-500">Branch Code: </span>
                    <strong className="font-mono text-slate-900">{issuer.branchCode}</strong>
                  </div>
                )}
                {issuer?.swiftCode && (
                  <div>
                    <span className="text-slate-500">SWIFT: </span>
                    <strong className="font-mono text-slate-900">{issuer.swiftCode}</strong>
                  </div>
                )}
              </div>
              {issuer?.remittanceInstructions && (
                <p className="text-slate-600 pt-1">{issuer.remittanceInstructions}</p>
              )}
            </div>
          )}

          {/* Notes & Payment Settlement Reference */}
          {(m.notes || m.paymentReference || m.settledAt) && (
            <div className="space-y-2 pt-1 text-[11px]">
              {m.notes && (
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                    Notes
                  </span>
                  <p className="text-slate-700 whitespace-pre-line">{m.notes}</p>
                </div>
              )}
              {(m.paymentReference || m.settledAt) && (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between flex-wrap gap-2">
                  {m.paymentReference && (
                    <span className="text-emerald-900 font-semibold">
                      Payment Reference:{' '}
                      <strong className="font-mono">{m.paymentReference}</strong>
                    </span>
                  )}
                  {m.settledAt && (
                    <span className="text-emerald-800 tabular-nums">
                      {`Settled: ${formatDate(m.settledAt.slice(0, 10))}`}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions (Hidden on Print) */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 commission-print-hidden">
          {!isAccountantReadOnly && (
            <button
              type="button"
              data-testid="commission-print-copy-btn"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold text-xs transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                  <span>Copied Summary</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-600 shrink-0" strokeWidth={1.75} />
                  <span>Copy WhatsApp Summary</span>
                </>
              )}
            </button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              data-testid="commission-print-pdf-btn"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CommissionInvoicePrintModal;
