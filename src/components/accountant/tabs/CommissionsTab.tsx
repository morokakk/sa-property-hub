'use client';

import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import type { CommissionInvoiceItem } from '@/types/mandates';
import type { AccountantCommissionTotals } from '@/lib/calculations/accountantWorkbench';
import { formatZAR } from '@/lib/formatters';

interface CommissionsTabProps {
  selectedTaxYearKey: string;
  ownerInvoicesAll: CommissionInvoiceItem[];
  ownerInvoicesForFy: CommissionInvoiceItem[];
  managerInvoicesAll: CommissionInvoiceItem[];
  managerInvoicesForFy: CommissionInvoiceItem[];
  ownerTotalsAll: AccountantCommissionTotals;
  ownerTotalsForFy: AccountantCommissionTotals;
  managerTotalsAll: AccountantCommissionTotals;
  managerTotalsForFy: AccountantCommissionTotals;
  onInspectInvoice: (invoice: CommissionInvoiceItem) => void;
}

function getStatusClasses(status: CommissionInvoiceItem['status']): { label: string; classes: string } {
  if (status === 'resolved') {
    return { label: 'Paid', classes: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  }
  if (status === 'acknowledged') {
    return { label: 'Approved', classes: 'bg-slate-100 text-slate-800 border-slate-300' };
  }
  return { label: 'Awaiting Approval', classes: 'bg-amber-50 text-amber-800 border-amber-200' };
}

function CommissionTable({
  title,
  subtitle,
  invoices,
  totals,
  emptyMessage,
  onInspectInvoice,
}: {
  title: string;
  subtitle: string;
  invoices: CommissionInvoiceItem[];
  totals: AccountantCommissionTotals;
  emptyMessage: string;
  onInspectInvoice: (invoice: CommissionInvoiceItem) => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <p className="text-[11px] text-slate-500">{subtitle}</p>
        </div>
        <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
          {totals.count} {totals.count === 1 ? 'Invoice' : 'Invoices'}
        </span>
      </div>

      {invoices.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">{emptyMessage}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Invoice No</th>
                <th className="py-2.5 px-3 font-semibold">Property</th>
                <th className="py-2.5 px-3 font-semibold">Billing Month</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Excl. VAT</th>
                <th className="py-2.5 px-3 font-semibold text-right">VAT (15%)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Incl. VAT</th>
                <th className="py-2.5 px-3 font-semibold text-right">Document</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => {
                const m = inv.metadata;
                const badge = getStatusClasses(inv.status);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {m.invoiceNumber || inv.title}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {m.propertyTitle || inv.propertyId}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                      {m.billingMonth || '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(m.commissionExclVatZAR, { includeDecimals: true })}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-slate-600">
                      {formatZAR(m.vatAmountZAR, { includeDecimals: true })}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap text-slate-900">
                      {formatZAR(m.totalCommissionInclVatZAR, { includeDecimals: true })}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectInvoice(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3 h-3" />
                        View / Print Tax Invoice
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-slate-900 tabular-nums">
              <tr>
                <td colSpan={4} className="py-2.5 px-3 text-[11px] uppercase tracking-wider">
                  Totals ({totals.count})
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  {formatZAR(totals.exclVatZAR, { includeDecimals: true })}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  {formatZAR(totals.vatZAR, { includeDecimals: true })}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  {formatZAR(totals.inclVatZAR, { includeDecimals: true })}
                </td>
                <td className="py-2.5 px-3" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

export default function CommissionsTab({
  selectedTaxYearKey,
  ownerInvoicesAll,
  ownerInvoicesForFy,
  managerInvoicesAll,
  managerInvoicesForFy,
  ownerTotalsAll,
  ownerTotalsForFy,
  managerTotalsAll,
  managerTotalsForFy,
  onInspectInvoice,
}: CommissionsTabProps) {
  const [scope, setScope] = useState<'fy' | 'all'>('fy');

  const ownerInvoices = scope === 'fy' ? ownerInvoicesForFy : ownerInvoicesAll;
  const ownerTotals = scope === 'fy' ? ownerTotalsForFy : ownerTotalsAll;
  const managerInvoices = scope === 'fy' ? managerInvoicesForFy : managerInvoicesAll;
  const managerTotals = scope === 'fy' ? managerTotalsForFy : managerTotalsAll;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-1.5">
        <span className="text-[11px] font-semibold text-slate-500 mr-1">Invoice Period:</span>
        <button
          type="button"
          onClick={() => setScope('fy')}
          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
            scope === 'fy'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
          }`}
        >
          Selected FY ({selectedTaxYearKey})
        </button>
        <button
          type="button"
          onClick={() => setScope('all')}
          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
            scope === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
          }`}
        >
          All Periods
        </button>
      </div>

      <CommissionTable
        title="Owner Agency Expenses"
        subtitle="Deductible property management commission invoices payable by this client (issuer bank account numbers redacted)"
        invoices={ownerInvoices}
        totals={ownerTotals}
        emptyMessage={
          scope === 'fy'
            ? `No owner commission expenses in ${selectedTaxYearKey}.`
            : 'No owner commission expenses recorded.'
        }
        onInspectInvoice={onInspectInvoice}
      />

      {managerInvoicesAll.length > 0 && (
        <CommissionTable
          title="Managing Agency Income"
          subtitle="Taxable agency service revenue earned by this client managing third-party properties (isolated from Rental Codes 4210/4211)"
          invoices={managerInvoices}
          totals={managerTotals}
          emptyMessage={
            scope === 'fy'
              ? `No managing agency income invoices in ${selectedTaxYearKey}.`
              : 'No managing agency income invoices recorded.'
          }
          onInspectInvoice={onInspectInvoice}
        />
      )}
    </div>
  );
}
