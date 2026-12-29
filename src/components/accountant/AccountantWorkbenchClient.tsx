'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  Briefcase,
  Building2,
  CheckCircle2,
  Coins,
  Hammer,
  HardHat,
  LayoutDashboard,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import { resolveEffectiveAccountantStatus } from '@/lib/accountant/projectAccountantClientSnapshot';
import {
  logAccountantExportEvent,
  respondToAccountantEngagement,
} from '@/app/actions/accountantEngagements';
import {
  TAX_ENTITY_FILTER_OPTIONS,
  type TaxEntityFilterValue,
} from '@/lib/calculations/taxEntityNormalization';
import {
  buildAccountantWorkbenchViewModel,
  buildSaTaxYearOptions,
  countOpenAccountantQueries,
} from '@/lib/calculations/accountantWorkbench';
import type { AccountantEntityType, IncomingAccountantEngagement } from '@/types/accountant';
import type { CommissionInvoiceItem } from '@/types/mandates';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import AccountantExportsMenu from './AccountantExportsMenu';
import RaiseAccountantQueryModal from './RaiseAccountantQueryModal';
import OverviewTaxProfileTab from './tabs/OverviewTaxProfileTab';
import RentalsGlTab from './tabs/RentalsGlTab';
import FlipsBoqTab from './tabs/FlipsBoqTab';
import DevelopmentsTab from './tabs/DevelopmentsTab';
import FundingDebtTab from './tabs/FundingDebtTab';
import CommissionsTab from './tabs/CommissionsTab';
import QueriesTab from './tabs/QueriesTab';

const CommissionInvoicePrintModal = dynamic(
  () => import('@/components/mandates/CommissionInvoicePrintModal'),
  { ssr: false }
);

type WorkbenchTabKey =
  | 'overview'
  | 'rentals'
  | 'flips'
  | 'developments'
  | 'funding'
  | 'commissions'
  | 'queries';

const WORKBENCH_TABS: { key: WorkbenchTabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Overview & Tax Profile', icon: LayoutDashboard },
  { key: 'rentals', label: 'Rentals & GL', icon: Building2 },
  { key: 'flips', label: 'Flips & BOQs', icon: Hammer },
  { key: 'developments', label: 'Developments', icon: HardHat },
  { key: 'funding', label: 'Funding & Debt', icon: Coins },
  { key: 'commissions', label: 'Commissions', icon: ReceiptText },
  { key: 'queries', label: 'Queries', icon: MessageSquare },
];

function mapTabToEntityScope(tab: WorkbenchTabKey): AccountantEntityType {
  if (tab === 'rentals') return 'rental';
  if (tab === 'flips') return 'flip';
  if (tab === 'developments') return 'development';
  if (tab === 'funding') return 'funding';
  if (tab === 'commissions') return 'commission_invoice';
  return 'portfolio';
}

export default function AccountantWorkbenchClient() {
  const isAuthenticated = useCloudSyncStore((s) => s.isAuthenticated);
  const incomingEngagements = useAccountantWorkbenchStore((s) => s.incomingEngagements);
  const activeEngagementId = useAccountantWorkbenchStore((s) => s.activeEngagementId);
  const clientSnapshot = useAccountantWorkbenchStore((s) => s.clientSnapshot);
  const clientQueries = useAccountantWorkbenchStore((s) => s.clientQueries);
  const isLoading = useAccountantWorkbenchStore((s) => s.isLoading);
  const isLoadingClient = useAccountantWorkbenchStore((s) => s.isLoadingClient);
  const error = useAccountantWorkbenchStore((s) => s.error);
  const fetchIncomingEngagements = useAccountantWorkbenchStore((s) => s.fetchIncomingEngagements);
  const loadClientPortfolio = useAccountantWorkbenchStore((s) => s.loadClientPortfolio);
  const refreshClientQueries = useAccountantWorkbenchStore((s) => s.refreshClientQueries);

  const openQueriesCount = useMemo(
    () => countOpenAccountantQueries(clientQueries),
    [clientQueries]
  );

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [didCheckSession, setDidCheckSession] = useState(false);

  const taxYearOptions = useMemo(() => buildSaTaxYearOptions(), []);
  const [selectedTaxYearKey, setSelectedTaxYearKey] = useState<string>(
    taxYearOptions[0]?.key || 'FY2027'
  );
  const [taxEntityFilter, setTaxEntityFilter] = useState<TaxEntityFilterValue>('All Entities');
  const [activeTab, setActiveTab] = useState<WorkbenchTabKey>('overview');

  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [busySubExport, setBusySubExport] = useState(false);
  const [pendingDecline, setPendingDecline] = useState<IncomingAccountantEngagement | null>(null);
  const [inspectedInvoice, setInspectedInvoice] = useState<CommissionInvoiceItem | null>(null);
  const [isRaiseQueryOpen, setIsRaiseQueryOpen] = useState(false);

  const showNotice = useCallback((text: string, isError = false) => {
    setNotice({ text, isError });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Resolve effective expiry statuses (Guardrail #2)
  const { activeEngagements, pendingEngagements } = useMemo(() => {
    const active: IncomingAccountantEngagement[] = [];
    const pending: IncomingAccountantEngagement[] = [];
    for (const eng of incomingEngagements) {
      const effective = resolveEffectiveAccountantStatus(eng.status, eng.expiresAt);
      if (effective === 'active') active.push(eng);
      else if (effective === 'pending') pending.push(eng);
    }
    return { activeEngagements: active, pendingEngagements: pending };
  }, [incomingEngagements]);

  // Hydrate session token & incoming engagements when authenticated
  useEffect(() => {
    let mounted = true;
    async function sync() {
      if (!isAuthenticated) {
        if (mounted) {
          setAccessToken(null);
          setDidCheckSession(true);
        }
        return;
      }
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token ?? null;
        if (!mounted) return;
        setAccessToken(token);
        setDidCheckSession(true);
        if (token && incomingEngagements.length === 0) {
          await fetchIncomingEngagements(token);
        }
      } catch {
        if (mounted) setDidCheckSession(true);
      }
    }
    void sync();
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setAccessToken(null);
        return;
      }
      if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        setAccessToken(session?.access_token ?? null);
      }
    });
    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [isAuthenticated, incomingEngagements.length, fetchIncomingEngagements]);

  // Automatically load the first active non-expired client engagement when available
  useEffect(() => {
    if (!isAuthenticated || !accessToken || activeEngagements.length === 0) return;
    const isCurrentActive =
      activeEngagementId !== null &&
      activeEngagements.some((e) => e.id === activeEngagementId);
    if (!isCurrentActive) {
      void loadClientPortfolio(accessToken, activeEngagements[0].id);
    } else if (!clientSnapshot && !isLoadingClient && !error) {
      void loadClientPortfolio(accessToken, activeEngagementId);
    }
  }, [
    isAuthenticated,
    accessToken,
    activeEngagements,
    activeEngagementId,
    clientSnapshot,
    isLoadingClient,
    error,
    loadClientPortfolio,
  ]);

  const selectedTaxYear = useMemo(
    () =>
      taxYearOptions.find((opt) => opt.key === selectedTaxYearKey) ||
      taxYearOptions[0],
    [taxYearOptions, selectedTaxYearKey]
  );

  const selectedEngagement = useMemo(() => {
    if (!activeEngagementId) return null;
    return activeEngagements.find((e) => e.id === activeEngagementId) || null;
  }, [activeEngagements, activeEngagementId]);

  const activeSnapshot =
    clientSnapshot &&
    selectedEngagement &&
    clientSnapshot.engagement.id === selectedEngagement.id &&
    resolveEffectiveAccountantStatus(
      clientSnapshot.engagement.status,
      clientSnapshot.engagement.expiresAt
    ) === 'active'
      ? clientSnapshot
      : null;

  const viewModel = useMemo(() => {
    if (!activeSnapshot) return null;
    return buildAccountantWorkbenchViewModel(
      activeSnapshot,
      taxEntityFilter,
      selectedTaxYear.key
    );
  }, [activeSnapshot, taxEntityFilter, selectedTaxYear.key]);

  const handleSelectClient = (engagementId: string) => {
    if (!accessToken) return;
    const target = activeEngagements.find((e) => e.id === engagementId);
    if (!target) return;
    setTaxEntityFilter('All Entities');
    void loadClientPortfolio(accessToken, target.id);
  };

  const handleRespondPending = async (
    eng: IncomingAccountantEngagement,
    decision: 'accept' | 'decline'
  ) => {
    if (!accessToken) {
      showNotice('Session expired. Please sign in again.', true);
      return;
    }
    setBusyInviteId(eng.id);
    try {
      const res = await respondToAccountantEngagement(accessToken, eng.id, decision);
      if (!res.success) {
        showNotice(res.error || 'Could not update invitation status.', true);
        return;
      }
      await fetchIncomingEngagements(accessToken);
      if (decision === 'accept') {
        showNotice(`Accepted read-only access for ${eng.ownerEntityName}.`);
        await loadClientPortfolio(accessToken, eng.id);
      } else {
        showNotice(`Declined invitation from ${eng.ownerEntityName}.`);
      }
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleAuditedSubExport = useCallback(
    async (
      exportType: string,
      label: string,
      execute: () => Promise<void> | void
    ) => {
      if (busySubExport) return;
      if (!activeSnapshot || !accessToken) {
        showNotice('Session expired. Please sign in again.', true);
        return;
      }
      setBusySubExport(true);
      try {
        const auditRes = await logAccountantExportEvent({
          engagementId: activeSnapshot.engagement.id,
          exportType,
          taxYear: selectedTaxYear.key,
          entityFilter: taxEntityFilter,
          accessToken,
        });
        if (!auditRes.success) {
          showNotice(auditRes.error || 'Exports are not permitted for this engagement.', true);
          return;
        }
        await execute();
        showNotice(`${label} downloaded.`);
      } catch (err: unknown) {
        showNotice(
          err instanceof Error ? err.message : `Failed to export ${label}.`,
          true
        );
      } finally {
        setBusySubExport(false);
      }
    },
    [busySubExport, activeSnapshot, accessToken, selectedTaxYear.key, taxEntityFilter, showNotice]
  );

  // Access Guard for unauthenticated or 0 non-expired engagements
  const hasOnlyInactiveEngagements =
    !isLoading &&
    incomingEngagements.length > 0 &&
    activeEngagements.length === 0 &&
    pendingEngagements.length === 0;

  if (
    !isAuthenticated ||
    hasOnlyInactiveEngagements ||
    (didCheckSession && !isLoading && activeEngagements.length === 0 && pendingEngagements.length === 0)
  ) {
    return (
      <div
        data-sensitive="true"
        data-testid="accountant-workbench-root"
        className="flex-1 p-4 sm:p-8 max-w-4xl mx-auto w-full"
      >
        <div
          data-testid="accountant-access-guard"
          className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs space-y-4 mt-8"
        >
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Briefcase className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900">Accountant Workbench Access Required</h1>
            <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
              {!isAuthenticated
                ? 'Sign in with an invited accountant account to review shared client financial books.'
                : 'You do not currently have any active or pending client accounting engagements.'}
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      data-sensitive="true"
      data-testid="accountant-workbench-root"
      className="flex-1 min-w-0 bg-slate-50 min-h-screen"
    >
      {/* Slim Persistent Read-Only Banner */}
      <div className="bg-slate-900 text-slate-100 px-4 sm:px-6 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-semibold truncate">
            {activeSnapshot
              ? `Viewing ${activeSnapshot.investorProfile.entityName}'s Financial Books (Read-Only)`
              : 'Accountant Workbench (Read-Only)'}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-semibold text-emerald-300">
          <ShieldCheck className="w-3 h-3" />
          POPIA Minimized Snapshot
        </span>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Pending Incoming Invites Banner */}
        {pendingEngagements.length > 0 && (
          <div
            data-testid="pending-accountant-invites-banner"
            className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5"
          >
            <div className="text-xs font-bold text-amber-900">
              Pending Client Invitations ({pendingEngagements.length})
            </div>
            <div className="space-y-2">
              {pendingEngagements.map((eng) => (
                <div
                  key={eng.id}
                  className="bg-white border border-amber-200 rounded-lg px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{eng.ownerEntityName}</div>
                    <div className="text-[11px] text-slate-600">
                      {eng.allowExports ? 'Exports Enabled' : 'View-Only Review'} • Expiry:{' '}
                      {eng.expiresAt || 'Ongoing'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyInviteId === eng.id}
                      onClick={() => void handleRespondPending(eng, 'accept')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {busyInviteId === eng.id ? 'Processing...' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      disabled={busyInviteId === eng.id}
                      onClick={() => setPendingDecline(eng)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Controls Header */}
        {activeEngagements.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div>
                <label
                  htmlFor="acct-client-switcher"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Client Entity
                </label>
                <select
                  id="acct-client-switcher"
                  data-testid="accountant-client-switcher"
                  value={activeEngagementId || ''}
                  onChange={(e) => handleSelectClient(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 min-w-[200px]"
                >
                  {activeEngagements.map((eng) => (
                    <option key={eng.id} value={eng.id}>
                      {eng.ownerEntityName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="acct-tax-year"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
                >
                  SA Tax Year
                </label>
                <select
                  id="acct-tax-year"
                  data-testid="accountant-tax-year-select"
                  value={selectedTaxYear.key}
                  onChange={(e) => setSelectedTaxYearKey(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                >
                  {taxYearOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="acct-tax-entity"
                  className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Tax Entity Filter
                </label>
                <select
                  id="acct-tax-entity"
                  data-testid="accountant-tax-entity-filter"
                  value={taxEntityFilter}
                  onChange={(e) => setTaxEntityFilter(e.target.value as TaxEntityFilterValue)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                >
                  {TAX_ENTITY_FILTER_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeSnapshot && viewModel && (
              <div className="self-start lg:self-end flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="accountant-raise-query-btn"
                  onClick={() => setIsRaiseQueryOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-700" />
                  Raise Query
                </button>
                <AccountantExportsMenu
                  engagement={activeSnapshot.engagement}
                  accessToken={accessToken}
                  selectedTaxYear={selectedTaxYear}
                  taxEntityFilter={taxEntityFilter}
                  viewModel={viewModel}
                  snapshot={activeSnapshot}
                  onNotice={showNotice}
                />
              </div>
            )}
          </div>
        )}

        {/* Inline Notice */}
        {notice && (
          <div
            role={notice.isError ? 'alert' : 'status'}
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              notice.isError
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            {notice.isError ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{notice.text}</span>
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2.5 rounded-lg border bg-rose-50 border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Active Snapshot Tabs & Body */}
        {isLoadingClient ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
            Loading client financial snapshot...
          </div>
        ) : activeSnapshot && viewModel ? (
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Accountant workbench sections"
              className="flex items-center gap-1 overflow-x-auto bg-white border border-slate-200 rounded-xl p-1.5 shadow-xs"
            >
              {WORKBENCH_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`accountant-tab-${tab.key}`}
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                    {tab.key === 'queries' && openQueriesCount > 0 && (
                      <span
                        data-testid="accountant-queries-tab-badge"
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                          isActive
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {openQueriesCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeTab === 'overview' && (
              <OverviewTaxProfileTab
                profile={activeSnapshot.investorProfile}
                viewModel={viewModel}
                taxEntityFilter={taxEntityFilter}
              />
            )}

            {activeTab === 'rentals' && (
              <RentalsGlTab
                rows={viewModel.rentalRows}
                totals={viewModel.rentalTotals}
              />
            )}

            {activeTab === 'flips' && (
              <FlipsBoqTab
                rows={viewModel.flipRows}
                totals={viewModel.flipTotals}
                allowExports={activeSnapshot.engagement.allowExports}
                isExporting={busySubExport}
                onExportAudit={handleAuditedSubExport}
              />
            )}

            {activeTab === 'developments' && (
              <DevelopmentsTab
                rows={viewModel.developmentRows}
                totals={viewModel.developmentTotals}
                sponsorEntityName={activeSnapshot.investorProfile.entityName}
                allowExports={activeSnapshot.engagement.allowExports}
                isExporting={busySubExport}
                onExportAudit={handleAuditedSubExport}
              />
            )}

            {activeTab === 'funding' && (
              <FundingDebtTab
                matchedRows={viewModel.matchedFundingRows}
                matchedTotals={viewModel.matchedFundingTotals}
                unlinkedRows={viewModel.unlinkedFundingRows}
                unlinkedTotals={viewModel.unlinkedFundingTotals}
                taxEntityFilter={taxEntityFilter}
              />
            )}

            {activeTab === 'commissions' && (
              <CommissionsTab
                selectedTaxYearKey={selectedTaxYear.key}
                ownerInvoicesAll={viewModel.ownerInvoicesAll}
                ownerInvoicesForFy={viewModel.ownerInvoicesForFy}
                managerInvoicesAll={viewModel.managerInvoicesAll}
                managerInvoicesForFy={viewModel.managerInvoicesForFy}
                ownerTotalsAll={viewModel.ownerTotalsAll}
                ownerTotalsForFy={viewModel.ownerTotalsForFy}
                managerTotalsAll={viewModel.managerTotalsAll}
                managerTotalsForFy={viewModel.managerTotalsForFy}
                onInspectInvoice={(inv) => setInspectedInvoice(inv)}
              />
            )}

            {activeTab === 'queries' && (
              <QueriesTab
                queries={clientQueries}
                accessToken={accessToken}
                engagementId={activeSnapshot.engagement.id}
                onOpenRaiseModal={() => setIsRaiseQueryOpen(true)}
                onNotice={showNotice}
                onRefreshQueries={refreshClientQueries}
              />
            )}
          </div>
        ) : activeEngagements.length === 0 && pendingEngagements.length > 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            Accept a pending invitation above to inspect the client&apos;s read-only financial books.
          </div>
        ) : null}
      </div>

      <CommissionInvoicePrintModal
        invoice={inspectedInvoice}
        isOpen={inspectedInvoice !== null}
        isAccountantReadOnly={true}
        onClose={() => setInspectedInvoice(null)}
        onShowToast={(msg) => showNotice(msg)}
      />

      {activeSnapshot && (
        <RaiseAccountantQueryModal
          isOpen={isRaiseQueryOpen}
          onClose={() => setIsRaiseQueryOpen(false)}
          engagementId={activeSnapshot.engagement.id}
          accessToken={accessToken}
          snapshot={activeSnapshot}
          defaultTaxYear={selectedTaxYear.key}
          initialEntityType={mapTabToEntityScope(activeTab)}
          onQueryCreated={(msg) => {
            showNotice(msg);
            setActiveTab('queries');
          }}
        />
      )}

      <ConfirmActionModal
        isOpen={pendingDecline !== null}
        title="Decline Accountant Invitation"
        message={
          pendingDecline
            ? `Decline read-only Accountant Workbench access for ${pendingDecline.ownerEntityName}?`
            : ''
        }
        confirmLabel="Decline Invitation"
        tone="danger"
        onConfirm={() => {
          const target = pendingDecline;
          setPendingDecline(null);
          if (target) void handleRespondPending(target, 'decline');
        }}
        onCancel={() => setPendingDecline(null)}
      />
    </div>
  );
}
