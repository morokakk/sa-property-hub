'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Coins,
  Download,
  FileSpreadsheet,
  Lock,
  ReceiptText,
} from 'lucide-react';
import type { AccountantClientSnapshot, AccountantEngagement } from '@/types/accountant';
import type { TaxEntityFilterValue } from '@/lib/calculations/taxEntityNormalization';
import {
  downloadCsvWithBom,
  type AccountantWorkbenchViewModel,
  type SaTaxYearOption,
} from '@/lib/calculations/accountantWorkbench';
import { logAccountantExportEvent } from '@/app/actions/accountantEngagements';
import {
  exportAccountantJournalCSV,
  exportFundingCSV,
  exportRentalsCSV,
} from '@/lib/export/csvExport';
import { buildManagerCommissionRegisterCsv } from '@/lib/calculations/agencyCommission';
import { formatSastDateISO } from '@/lib/utils/saDate';

interface AccountantExportsMenuProps {
  engagement: AccountantEngagement;
  accessToken: string | null;
  selectedTaxYear: SaTaxYearOption;
  taxEntityFilter: TaxEntityFilterValue;
  viewModel: AccountantWorkbenchViewModel;
  snapshot: AccountantClientSnapshot;
  onNotice: (message: string, isError?: boolean) => void;
}

export default function AccountantExportsMenu({
  engagement,
  accessToken,
  selectedTaxYear,
  taxEntityFilter,
  viewModel,
  snapshot,
  onNotice,
}: AccountantExportsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!engagement.allowExports) {
    return (
      <div className="inline-flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled
          data-testid="accountant-exports-disabled"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed"
        >
          <Lock className="w-3.5 h-3.5" />
          Exports
        </button>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
          Exports disabled by owner — review mode
        </span>
      </div>
    );
  }

  const runAuditedExport = async (
    exportType: string,
    label: string,
    execute: () => Promise<void> | void
  ) => {
    if (!accessToken) {
      onNotice('Session expired. Please sign in again to export.', true);
      return;
    }

    setBusyExport(exportType);
    setIsOpen(false);
    try {
      const auditRes = await logAccountantExportEvent({
        engagementId: engagement.id,
        exportType,
        taxYear: selectedTaxYear.key,
        entityFilter: taxEntityFilter,
        accessToken,
      });

      if (!auditRes.success) {
        onNotice(auditRes.error || 'Exports are not permitted for this engagement.', true);
        return;
      }

      await execute();
      onNotice(`${label} downloaded.`);
    } catch (err: unknown) {
      onNotice(err instanceof Error ? err.message : `Failed to export ${label}.`, true);
    } finally {
      setBusyExport(null);
    }
  };

  const hasManagerInvoices = snapshot.managerCommissionInvoices.length > 0;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={busyExport !== null}
        data-testid="accountant-exports-trigger"
        onClick={() => setIsOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{busyExport ? 'Exporting...' : 'Exports'}</span>
        <ChevronDown className="w-3.5 h-3.5" />
      </button>

      {isOpen && (
        <div
          role="menu"
          data-testid="accountant-exports-menu"
          className="absolute right-0 mt-1.5 w-72 bg-white border border-slate-200 rounded-xl shadow-xl z-40 py-1.5 text-xs"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Audited Exports ({selectedTaxYear.key})
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              void runAuditedExport('gl_journal_csv', 'Accountant GL Journal (.csv)', () => {
                exportAccountantJournalCSV(
                  viewModel.filteredRentals,
                  selectedTaxYear.asOfDate,
                  {
                    ownerCommissionInvoices: snapshot.ownerCommissionInvoices,
                    referenceToday: new Date(),
                  }
                );
              })
            }
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900">Accountant GL Journal (.csv)</div>
              <div className="text-[11px] text-slate-500">Xero / Sage / QuickBooks journal</div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              void runAuditedExport('itr12_xlsx', 'SARS ITR12 Tax Schedule (.xlsx)', async () => {
                const { exportITR12TaxReport } = await import('@/lib/export/excelExport');
                await exportITR12TaxReport(viewModel.filteredRentals, selectedTaxYear.endYear, {
                  ownerCommissionInvoices: snapshot.ownerCommissionInvoices,
                  managerCommissionInvoices: snapshot.managerCommissionInvoices,
                });
              })
            }
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900">SARS ITR12 Tax Schedule (.xlsx)</div>
              <div className="text-[11px] text-slate-500">Scoped strictly to {selectedTaxYear.key}</div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              void runAuditedExport(
                'portfolio_xlsx',
                'Master Portfolio Workbook (.xlsx)',
                async () => {
                  const { exportPortfolioToExcel } = await import('@/lib/export/excelExport');
                  await exportPortfolioToExcel({
                    rentals: viewModel.filteredRentals,
                    flips: viewModel.filteredFlips,
                    developments: viewModel.filteredDevelopments,
                    opportunities: [],
                    funding: viewModel.allVisibleFunding,
                    suppliers: [],
                    summary: viewModel.summary,
                    investorProfile: viewModel.adaptedProfile,
                    includePipeline: false,
                  });
                }
              )
            }
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900">Master Portfolio Workbook (.xlsx)</div>
              <div className="text-[11px] text-slate-500">Excludes unbought deal pipeline</div>
            </div>
          </button>

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              void runAuditedExport('rentals_csv', 'Rentals Register (.csv)', () => {
                exportRentalsCSV(viewModel.filteredRentals);
              })
            }
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="font-medium text-slate-800">Rentals Register (.csv)</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              void runAuditedExport('funding_csv', 'Funding & Debt Ledger (.csv)', () => {
                exportFundingCSV(viewModel.allVisibleFunding);
              })
            }
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="font-medium text-slate-800">Funding &amp; Debt Ledger (.csv)</span>
          </button>

          {hasManagerInvoices && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                void runAuditedExport(
                  'manager_commissions_csv',
                  'Manager Commission Register (.csv)',
                  () => {
                    const csv = buildManagerCommissionRegisterCsv(
                      snapshot.managerCommissionInvoices
                    );
                    downloadCsvWithBom(
                      csv,
                      `manager-commission-register-${formatSastDateISO()}.csv`
                    );
                  }
                )
              }
              className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
            >
              <ReceiptText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="font-medium text-slate-800">Manager Commission Register (.csv)</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
