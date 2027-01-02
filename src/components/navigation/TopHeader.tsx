'use client';

import React, { useRef, useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { usePortfolioStore, usePortfolioSummary } from '@/lib/store/usePortfolioStore';
import { formatZAR } from '@/lib/formatters';
import {
  RotateCcw,
  Trash2,
  Download,
  Upload,
  Coins,
  ShieldAlert,
  CheckCircle2,
  FileSpreadsheet,
  FileCode2,
  ChevronDown,
  BookOpen,
  Cloud,
  CloudOff,
  Loader2,
  AlertCircle,
  MessageSquare,
} from 'lucide-react';
import Link from 'next/link';
import { exportAccountantJournalCSV } from '@/lib/export/csvExport';
import { useCloudSyncStore, retrySync } from '@/hooks/useAutoCloudSync';
import {
  countRemainingDemoItems,
  formatDemoItemsBreakdown,
} from '@/lib/db/mergePortfolioState';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import ImportAuthGateModal from '@/components/common/ImportAuthGateModal';
import { downloadPortfolioBackupJSON } from '@/lib/export/portfolioJsonBackup';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';

const OwnerAccountantQueriesDrawer = dynamic(
  () => import('@/components/accountant/OwnerAccountantQueriesDrawer'),
  { ssr: false }
);

function CloudSyncStatusPill() {
  const status = useCloudSyncStore((s) => s.status);
  const lastSyncedAt = useCloudSyncStore((s) => s.lastSyncedAt);
  const error = useCloudSyncStore((s) => s.error);
  const base =
    'inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 transition-colors cursor-pointer';

  if (status === 'error') {
    return (
      <button
        type="button"
        data-testid="cloud-sync-status-pill"
        onClick={() => void retrySync()}
        title={error || 'Cloud sync failed - click to retry'}
        className={`${base} bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100`}
      >
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Sync Error (Retry)</span>
      </button>
    );
  }

  const config =
    status === 'syncing'
      ? { href: '/settings', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />, label: 'Syncing...', title: 'Saving changes to the cloud' }
      : status === 'synced'
      ? {
          href: '/settings',
          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
          icon: <Cloud className="w-3.5 h-3.5" />,
          label: 'Synced',
          title: lastSyncedAt ? `Last synced ${new Date(lastSyncedAt).toLocaleString('en-ZA')}` : 'Synced to cloud',
        }
      : {
          href: '/settings?action=signin',
          cls: 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100',
          icon: <CloudOff className="w-3.5 h-3.5" />,
          label: 'Local Only (Sign In)',
          title: 'Data is stored on this device only. Sign in to sync across devices.',
        };

  return (
    <Link href={config.href} data-testid="cloud-sync-status-pill" title={config.title} className={`${base} ${config.cls}`}>
      {config.icon}
      <span>{config.label}</span>
    </Link>
  );
}

interface TopHeaderProps {
  title: string;
  subtitle?: string;
  actionButton?: React.ReactNode;
}

export default function TopHeader({ title, subtitle, actionButton }: TopHeaderProps) {
  const pathname = usePathname();
  const isStandalonePublicRoute =
    pathname?.startsWith('/statement') ||
    pathname?.startsWith('/privacy') ||
    pathname?.startsWith('/terms') ||
    pathname?.startsWith('/deal-room');
  if (isStandalonePublicRoute) {
    return null;
  }

  const summary = usePortfolioSummary();
  const isAuthenticated = useCloudSyncStore((s) => s.isAuthenticated);
  const storeOwnerAccountantEngagements = useAccountantWorkbenchStore((s) => s.ownerEngagements);
  const storeUnreadAccountantQueries = useAccountantWorkbenchStore((s) => s.unreadQueryCount);
  const ownerAccountantEngagements =
    typeof window === 'undefined'
      ? useAccountantWorkbenchStore.getState().ownerEngagements
      : storeOwnerAccountantEngagements;
  const unreadAccountantQueryCount =
    typeof window === 'undefined'
      ? useAccountantWorkbenchStore.getState().unreadQueryCount
      : storeUnreadAccountantQueries;
  const showAccountantQueriesTrigger =
    isAuthenticated &&
    (ownerAccountantEngagements.length > 0 || unreadAccountantQueryCount > 0);
  const rentals = usePortfolioStore((state) => state.rentals);
  const flips = usePortfolioStore((state) => state.flips);
  const developments = usePortfolioStore((state) => state.developments);
  const opportunities = usePortfolioStore((state) => state.opportunities);
  const funding = usePortfolioStore((state) => state.funding);
  const tasks = usePortfolioStore((state) => state.tasks);
  const resetToDemoData = usePortfolioStore((state) => state.resetToDemoData);
  const clearAllData = usePortfolioStore((state) => state.clearAllData);
  const clearDemoItemsOnly = usePortfolioStore((state) => state.clearDemoItemsOnly);
  const importPortfolioJSON = usePortfolioStore((state) => state.importPortfolioJSON);

  const demoCounts = useMemo(
    () =>
      countRemainingDemoItems({
        rentals,
        flips,
        developments,
        opportunities,
        funding,
        tasks,
      }),
    [rentals, flips, developments, opportunities, funding, tasks]
  );
  const showResetDemo = !isAuthenticated;
  const showClearDemo = !isAuthenticated;
  const showRemoveDemoData = isAuthenticated && demoCounts.total > 0;

  const [notification, setNotification] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isAccountantDrawerOpen, setIsAccountantDrawerOpen] = useState(false);
  const [showJsonImportGate, setShowJsonImportGate] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<'reset' | 'clear' | 'remove-demo' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Close export dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const showNotification = (text: string, isError = false) => {
    setNotification({ text, isError });
    setTimeout(() => setNotification(null), 3500);
  };

  const handleReset = () => {
    setPendingConfirmAction('reset');
  };

  const handleClearDemo = () => {
    setPendingConfirmAction('clear');
  };

  const handleRemoveDemoData = () => {
    setPendingConfirmAction('remove-demo');
  };

  const handleConfirmAction = () => {
    const action = pendingConfirmAction;
    setPendingConfirmAction(null);
    if (action === 'reset') {
      if (isAuthenticated) return;
      resetToDemoData();
      showNotification('Portfolio reset to South African demo dataset.');
    } else if (action === 'clear') {
      if (isAuthenticated) return;
      clearAllData();
      showNotification('Portfolio cleared. Ready for your own properties and deals.');
    } else if (action === 'remove-demo') {
      if (!isAuthenticated) return;
      const removed = clearDemoItemsOnly();
      showNotification(
        removed > 0
          ? `Removed ${removed} demo ${removed === 1 ? 'item' : 'items'}. Your real portfolio data was kept intact.`
          : 'No demo items remained to remove.'
      );
    }
  };

  const handleExportExcel = async () => {
    setShowExportMenu(false);
    trackPrivacySafeEvent('portfolio_exported', { format: 'xlsx' });
    const { exportPortfolioToExcel } = await import('@/lib/export/excelExport');
    const currentState = usePortfolioStore.getState();
    await exportPortfolioToExcel({
      rentals: currentState.rentals,
      flips: currentState.flips,
      developments: currentState.developments,
      opportunities: currentState.opportunities,
      funding: currentState.funding,
      suppliers: currentState.suppliers,
      summary: currentState.getSummary(),
      investorProfile: currentState.investorProfile,
    });
    showNotification('Multi-tab portfolio spreadsheet exported to Excel (.xlsx).');
  };

  const handleExportJournal = () => {
    setShowExportMenu(false);
    trackPrivacySafeEvent('portfolio_exported', { format: 'csv' });
    const lineCount = exportAccountantJournalCSV(usePortfolioStore.getState().rentals, new Date(), {
      ownerCommissionInvoices: useManagedRentalsStore.getState().ownerCommissionInvoices,
    });
    showNotification(
      lineCount > 0
        ? `Accountant GL journal exported (${lineCount} lines, .csv).`
        : 'Accountant GL journal exported, but no rental lines were found for this tax year.'
    );
  };

  const handleExportJSON = () => {
    setShowExportMenu(false);
    trackPrivacySafeEvent('portfolio_exported', { format: 'json' });
    downloadPortfolioBackupJSON(usePortfolioStore.getState());
    showNotification('Portfolio state exported to JSON backup.');
  };

  const handleTriggerJsonImport = () => {
    if (!isAuthenticated) {
      setShowJsonImportGate(true);
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result as string;
      const success = importPortfolioJSON(content);
      if (success) {
        showNotification('Portfolio successfully restored from JSON.');
      } else {
        showNotification('Invalid JSON file format.', true);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 sm:py-3.5 sticky top-0 md:top-0 z-20 shadow-xs">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-4">
        {/* Row 1 on mobile / Left on desktop: Page Title + Net Equity Pill (on mobile) */}
        <div className="flex items-center justify-between gap-3 w-full md:w-auto">
          <div className="min-w-0">
            <h1 className="font-heading text-base sm:text-xl font-bold text-slate-900 tracking-tight truncate">{title}</h1>
            {subtitle && <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">{subtitle}</p>}
          </div>

          {/* Net Equity Quick Pill (Visible on mobile next to title) */}
          <div className="md:hidden bg-slate-50 border border-slate-200/90 px-2.5 py-1 rounded-md flex items-center gap-2 shrink-0">
            <Coins className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            <div className="text-left">
              <span className="text-[9px] uppercase font-semibold text-slate-500 tracking-wider block leading-none">
                Net Equity
              </span>
              <span className="text-xs font-bold text-slate-900 tabular-nums tracking-tight" suppressHydrationWarning>
                {isMounted ? formatZAR(summary.netEquity) : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Row 2 on mobile / Right on desktop */}
        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 sm:gap-2.5 w-full md:w-auto min-w-0">
          <CloudSyncStatusPill />
          {showAccountantQueriesTrigger && (
            <button
              type="button"
              data-testid="top-header-accountant-queries-btn"
              onClick={() => setIsAccountantDrawerOpen(true)}
              title="Open Accountant Queries & Export Audit Log"
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shrink-0 transition-colors cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Accountant Queries</span>
              {unreadAccountantQueryCount > 0 && (
                <span
                  data-testid="top-header-accountant-unread-badge"
                  className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums leading-none"
                >
                  {unreadAccountantQueryCount}
                </span>
              )}
            </button>
          )}
          {/* Net Equity Quick Pill (Visible on large desktop) */}
          <div className="hidden xl:flex bg-slate-50 border border-slate-200/90 px-3.5 py-1.5 rounded-lg items-center gap-2.5 shrink-0 shadow-2xs">
            <div className="w-6 h-6 rounded-md bg-white border border-slate-200/80 flex items-center justify-center text-slate-700 shrink-0">
              <Coins className="w-3.5 h-3.5" />
            </div>
            <div className="text-left">
              <span className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider block leading-none">
                Net Equity (ZAR)
              </span>
              <span className="text-sm font-bold text-slate-900 tabular-nums tracking-tight" suppressHydrationWarning>
                {isMounted ? formatZAR(summary.netEquity) : '—'}
              </span>
            </div>
          </div>

          {/* Action Buttons Row */}
          {actionButton && (
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
              {actionButton}
            </div>
          )}

          {/* Quick Portfolio Controls (Large Desktop Full Buttons) */}
          <div className="hidden xl:flex items-center gap-1 border-l border-slate-200 pl-2 sm:pl-3 shrink-0">
            {showResetDemo && (
              <button
                onClick={handleReset}
                title="Reset to realistic South African demo data"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors flex items-center gap-1 text-xs font-medium min-h-[36px] min-w-[36px] justify-center cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Demo</span>
              </button>
            )}

            {showClearDemo && (
              <button
                onClick={handleClearDemo}
                title="Clear all demo data to enter your own portfolio"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors flex items-center gap-1 text-xs font-medium min-h-[36px] min-w-[36px] justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Demo</span>
              </button>
            )}

            {showRemoveDemoData && (
              <button
                type="button"
                data-testid="remove-demo-data-btn"
                onClick={handleRemoveDemoData}
                title="Remove remaining starter demo items while keeping your own data intact"
                className="px-2.5 py-1.5 text-amber-700 bg-amber-50/70 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors flex items-center gap-1.5 text-xs font-semibold min-h-[36px] justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Remove Demo Data</span>
              </button>
            )}

            {/* Export Dropdown Menu */}
            <div className="relative" ref={exportMenuRef}>
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                title="Export portfolio data to Excel, accountant CSV journal or JSON"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors flex items-center gap-1 text-xs font-medium min-h-[36px] min-w-[36px] justify-center cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {showExportMenu && (
                <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Export Portfolio Data
                  </div>
                  <button
                    onClick={handleExportExcel}
                    className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-start gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center mt-0.5 shrink-0">
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900">Excel Workbook (.xlsx)</div>
                      <div className="text-[10px] text-slate-500">Multi-tab financial model & tables</div>
                    </div>
                  </button>

                  <button
                    onClick={handleExportJournal}
                    className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-start gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center mt-0.5 shrink-0">
                      <BookOpen className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 break-words">
                      <div className="font-semibold text-slate-900">Accountant GL Journal (.csv)</div>
                      <div className="text-[10px] text-slate-500">Xero · QuickBooks · Sage, tax-year-to-date</div>
                    </div>
                  </button>

                  <button
                    onClick={handleExportJSON}
                    className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-start gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center mt-0.5 shrink-0">
                      <FileCode2 className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900">Full JSON Backup (.json)</div>
                      <div className="text-[10px] text-slate-500">Owned portfolio &amp; settings (excludes cloud mandates &amp; API keys)</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="top-header-import-json-btn"
              onClick={handleTriggerJsonImport}
              title="Import state from JSON file"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium min-h-[36px] min-w-[36px] justify-center"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
          </div>

          {/* Tablet Icon-Only / Compact Controls (md to xl) */}
          <div className="hidden md:flex xl:hidden items-center gap-1 border-l border-slate-200 pl-2 shrink-0">
            {showResetDemo && (
              <button
                onClick={handleReset}
                title="Reset Demo Data"
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            {showClearDemo && (
              <button
                onClick={handleClearDemo}
                title="Clear Demo Data"
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            {showRemoveDemoData && (
              <button
                type="button"
                data-testid="remove-demo-data-tablet-btn"
                onClick={handleRemoveDemoData}
                title="Remove Demo Data"
                aria-label="Remove Demo Data"
                className="p-2 text-amber-700 bg-amber-50/70 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={handleExportExcel}
              title="Export to Excel"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="top-header-import-json-tablet-btn"
              onClick={handleTriggerJsonImport}
              title="Import JSON"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
            >
              <Upload className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Global Action Toast Notification */}
      {notification && (
        <div
          role={notification.isError ? 'alert' : 'status'}
          className={`fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg shadow-xl border flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200 ${
            notification.isError ? 'border-rose-500/70' : 'border-slate-700'
          }`}
        >
          {notification.isError ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{notification.text}</span>
        </div>
      )}

      <ConfirmActionModal
        isOpen={pendingConfirmAction !== null}
        title={
          pendingConfirmAction === 'remove-demo'
            ? 'Remove Demo Data'
            : pendingConfirmAction === 'clear'
              ? 'Clear All Demo Data'
              : 'Reset Demo Portfolio'
        }
        message={
          pendingConfirmAction === 'remove-demo'
            ? `Remove ${demoCounts.total} demo ${demoCounts.total === 1 ? 'item' : 'items'} (${formatDemoItemsBreakdown(demoCounts)})?\n\nYour own added properties, deals, funding facilities, tasks, suppliers, and settings will stay untouched. Note: if you renamed or edited a starter demo item to use as a real property, it will also be removed.`
            : pendingConfirmAction === 'clear'
              ? 'Clear all demo data and start with an empty portfolio? You can always restore the demo dataset anytime using Reset Demo.'
              : 'Reset portfolio state to South African realistic demo data? This will restore sample rentals, flips, funding and tasks.'
        }
        confirmLabel={
          pendingConfirmAction === 'remove-demo'
            ? 'Remove Demo Data'
            : pendingConfirmAction === 'clear'
              ? 'Clear Portfolio'
              : 'Reset Demo'
        }
        tone={
          pendingConfirmAction === 'clear' || pendingConfirmAction === 'remove-demo'
            ? 'danger'
            : 'primary'
        }
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingConfirmAction(null)}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleImport}
      />

      {isAccountantDrawerOpen && (
        <OwnerAccountantQueriesDrawer
          isOpen={isAccountantDrawerOpen}
          onClose={() => setIsAccountantDrawerOpen(false)}
          onShowToast={(msg, isErr) => showNotification(msg, isErr)}
        />
      )}

      <ImportAuthGateModal
        isOpen={showJsonImportGate}
        onClose={() => setShowJsonImportGate(false)}
        returnTo={pathname || '/dashboard'}
        mode="json_restore"
      />
    </header>
  );
}
