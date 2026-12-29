'use client';

import React from 'react';
import TopHeader from '@/components/navigation/TopHeader';
import { DEFAULT_BOND_CANCELLATION_FEE_ZAR } from '@/lib/calculations/sarsTax';
import { useFlipSelection, useFlipModalManager, useFlipCalculations } from '@/hooks/flips';
import { FlipProjectTabs } from '@/components/flips/FlipProjectTabs';
import { FlipActivePipeline } from '@/components/flips/FlipActivePipeline';
import { FlipSoldArchiveView } from '@/components/flips/FlipSoldArchiveView';
import dynamic from 'next/dynamic';

const FlipProjectModal = dynamic(() => import('@/components/flips/modals/FlipProjectModal').then((m) => m.FlipProjectModal), { ssr: false });
const AddBOQItemModal = dynamic(() => import('@/components/flips/modals/AddBOQItemModal').then((m) => m.AddBOQItemModal), { ssr: false });
const FlipExitModal = dynamic(() => import('@/components/flips/modals/FlipExitModal').then((m) => m.FlipExitModal), { ssr: false });
const FlipToRentalModal = dynamic(() => import('@/components/flips/modals/FlipToRentalModal').then((m) => m.FlipToRentalModal), { ssr: false });
const FlipFundingModal = dynamic(() => import('@/components/flips/modals/FlipFundingModal').then((m) => m.FlipFundingModal), { ssr: false });
const SupplierDirectoryModal = dynamic(() => import('@/components/common/SupplierDirectoryModal').then((m) => m.SupplierDirectoryModal), { ssr: false });
const DelayMatrixModal = dynamic(() => import('@/components/flips/DelayMatrixModal'), { ssr: false });
const ProjectTasksModal = dynamic(() => import('@/components/common/ProjectTasksModal'), { ssr: false });
import ImportDropdown from '@/components/common/ImportDropdown';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import LocalBackupNudgeBanner, {
  tryShowLocalBackupNudge,
} from '@/components/common/LocalBackupNudgeBanner';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { DEMO_FLIP_IDS } from '@/lib/db/mergePortfolioState';
import { Plus, Store } from 'lucide-react';
import { usePortfolioStore, countMissingFlipReminders } from '@/lib/store/usePortfolioStore';
import type { BOQItem, FlipProject } from '@/types';
import { exportFlipBOQCSV } from '@/lib/export/csvExport';
import { isTaskOverdue } from '@/lib/calculations/taskCalendar';
import { formatDateParts } from '@/lib/calculations/recurrence';
import {
  calculateMilestonePhaseTargets,
  getEffectiveBoqItemCostZAR,
} from '@/lib/calculations/flips';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';

export default function FlipsManagerPage() {
  const selection = useFlipSelection();
  const modals = useFlipModalManager();
  const { financials, fundingSummary, linkedFunding } = useFlipCalculations(selection.activeFlip);
  const active = selection.activeFlip;
  const tasks = usePortfolioStore((state) => state.tasks);
  const funding = usePortfolioStore((state) => state.funding);
  const defaultBondCancellationFeeZAR = usePortfolioStore(
    (state) => state.investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR
  );

  const isAuthenticated = useCloudSyncStore((state) => state.isAuthenticated);
  const [convertedRentalId, setConvertedRentalId] = React.useState<string | null>(null);
  const [editingBoqItem, setEditingBoqItem] = React.useState<BOQItem | null>(null);
  const [syncNotice, setSyncNotice] = React.useState<string | null>(null);
  const [showLocalBackupNudge, setShowLocalBackupNudge] = React.useState(false);
  const [pendingDeleteFlip, setPendingDeleteFlip] = React.useState<FlipProject | null>(null);

  const showSyncNotice = React.useCallback((message: string) => {
    setSyncNotice(message);
    window.setTimeout(() => {
      setSyncNotice((prev) => (prev === message ? null : prev));
    }, 4500);
  }, []);

  const activeFlipTasksMeta = React.useMemo(() => {
    if (!active) return { openCount: 0, overdueCount: 0, missingCount: 0 };
    const now = new Date();
    const todayISO = formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const linked = tasks.filter(
      (t) => t.linkedEntity?.type === 'flip' && t.linkedEntity?.id === active.id
    );
    const open = linked.filter((t) => t.status !== 'Completed');
    const overdue = open.filter((t) => isTaskOverdue(t, todayISO));
    return {
      openCount: open.length,
      overdueCount: overdue.length,
      missingCount: countMissingFlipReminders(tasks, active),
    };
  }, [active, tasks]);

  return (
    <div className="flex-1 flex flex-col">
      <TopHeader
        title="Buy-and-Flip Manager"
        subtitle="Dynamic budget tracker, Bill of Quantities (BOQ), and local South African trade suppliers"
        actionButton={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => modals.openModal('addFlip')}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-2xs hover:shadow-xs transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>New Flip Project</span>
            </button>
            <button
              type="button"
              data-testid="flips-suppliers-btn"
              onClick={() => modals.openModal('supplier')}
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-300 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              <Store className="w-4 h-4 shrink-0" />
              <span>Supplier Directory</span>
            </button>
            <ImportDropdown
              type="flips"
              label="Import / Export"
              exportCsvLabel="Export Flip BOQ (.csv)"
              exportCsvDescription="Itemized renovation BOQ line items (reporting export only — use Template to bulk-import flips)"
              onExportCsv={active ? () => exportFlipBOQCSV(active) : undefined}
              onPdfSelected={() => modals.openModal('addFlip')}
            />
          </div>
        }
      />
      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
        <LocalBackupNudgeBanner
          isVisible={showLocalBackupNudge && !isAuthenticated}
          returnTo="/flips"
          onDismiss={() => setShowLocalBackupNudge(false)}
        />
        {syncNotice && (
          <div
            role="status"
            className="bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-sm flex items-center justify-between gap-3"
          >
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="text-slate-400 hover:text-white text-[11px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        <FlipProjectTabs
          activeFlips={selection.activeFlips}
          selectedFlipId={selection.selectedFlipId}
          onSelectFlip={selection.setSelectedFlipId}
          activeFlip={active}
        />
        {selection.viewTab === 'active' ? (
          /* Onboarding tour anchors: id="flips-holding-cost" (FlipMetricsCards), id="flips-boq" (FlipBOQTable) */
          <FlipActivePipeline
            activeFlip={active}
            financials={financials}
            fundingSummary={fundingSummary}
            linkedFunding={linkedFunding}
            onOpenModal={(modal) => {
              if (modal === 'addBOQ') setEditingBoqItem(null);
              modals.openModal(modal);
            }}
            onEditBOQItem={(item) => {
              setEditingBoqItem(item);
              modals.openModal('addBOQ');
            }}
            onUpdatePhase={(phase) => active && usePortfolioStore.getState().updateFlip(active.id, { currentPhase: phase })}
            onUpdateFlip={(u) => active && usePortfolioStore.getState().updateFlip(active.id, u)}
            onUpdateBOQItem={(id, u) => {
              if (!active) return;
              usePortfolioStore.getState().updateBOQItem(active.id, id, u);
              const existingItem = (active.boq || []).find((item) => item.id === id);
              const mergedItem: BOQItem | undefined = existingItem
                ? { ...existingItem, ...u }
                : undefined;
              const milestonePhase =
                u.milestonePhase || mergedItem?.milestonePhase || 'First Fix / Wet Works';
              const itemBaseline = mergedItem
                ? (mergedItem.quantity || 0) * (mergedItem.baselineUnitCostZAR || 0)
                : 0;
              const itemActual = mergedItem ? getEffectiveBoqItemCostZAR(mergedItem) : 0;
              const updatedBoq = (active.boq || []).map((item) =>
                item.id === id ? { ...item, ...u } : item
              );
              const totalActual = updatedBoq.reduce(
                (sum, item) => sum + getEffectiveBoqItemCostZAR(item),
                0
              );
              const hasOverrun =
                itemActual > itemBaseline ||
                totalActual > (active.baselineRenovationBudgetZAR || 0);
              trackPrivacySafeEvent('boq_drawdown_updated', {
                milestonePhase,
                hasOverrun,
              });
            }}
            onDeleteBOQItem={(id) => active && usePortfolioStore.getState().deleteBOQItem(active.id, id)}
            onExportBOQCSV={() => active && exportFlipBOQCSV(active)}
            onToggleDrawPhase={(k) => {
              if (!active) return;
              usePortfolioStore.getState().updateFlip(active.id, {
                drawSchedule: {
                  ...active.drawSchedule,
                  [k]: !active.drawSchedule?.[k],
                } as any,
              });
              const phaseMap: Record<
                keyof NonNullable<FlipProject['drawSchedule']>,
                { label: string; key: 'deposit' | 'firstFix' | 'finishes' | 'retention' }
              > = {
                depositPaid: { label: 'Deposit', key: 'deposit' },
                firstFixApproved: { label: 'First Fix / Wet Works', key: 'firstFix' },
                finishesApproved: { label: 'Finishes', key: 'finishes' },
                retentionReleased: { label: 'Retention', key: 'retention' },
              };
              const mapped = phaseMap[k];
              const targets = calculateMilestonePhaseTargets(
                active.baselineRenovationBudgetZAR || 0
              );
              const phaseActual = financials?.milestoneDraws?.[mapped.key] ?? 0;
              const phaseTarget = targets[mapped.key];
              const totalBoqActual = (active.boq || []).reduce(
                (sum, item) => sum + getEffectiveBoqItemCostZAR(item),
                0
              );
              const hasOverrun =
                phaseActual > phaseTarget ||
                totalBoqActual > (active.baselineRenovationBudgetZAR || 0);
              trackPrivacySafeEvent('boq_drawdown_updated', {
                milestonePhase: mapped.label,
                hasOverrun,
              });
            }}
            onSyncLedgerToDeal={() => {
              if (!active) return;
              const activeCount = fundingSummary?.activeFacilitiesCount ?? 0;
              const committed = fundingSummary?.totalCapitalCommittedZAR ?? 0;
              if (activeCount === 0 && (active.capitalRaisedZAR || 0) > 0) {
                showSyncNotice(
                  'No active linked facilities in Funding Ledger — manual Capital Raised kept intact.'
                );
                return;
              }
              usePortfolioStore.getState().updateFlip(active.id, { capitalRaisedZAR: committed });
              showSyncNotice(
                `Synced Capital Raised to R ${committed.toLocaleString('en-ZA')} from ${activeCount} active ledger ${activeCount === 1 ? 'facility' : 'facilities'}.`
              );
            }}
            onDeleteFlip={() => active && setPendingDeleteFlip(active)}
            onSwitchToArchive={() => selection.setViewTab('archive')}
            soldFlipsCount={selection.completedFlips.length}
            openTasksCount={activeFlipTasksMeta.openCount}
            overdueTasksCount={activeFlipTasksMeta.overdueCount}
            copiedWhatsApp={selection.copiedWhatsApp}
            onCopyWhatsApp={selection.copyWhatsAppSummary}
            whatsAppShareUrl={selection.shareViaWhatsAppUrl}
          />
        ) : (
          <FlipSoldArchiveView
            completedFlips={selection.completedFlips}
            funding={funding}
            defaultBondCancellationFeeZAR={defaultBondCancellationFeeZAR}
            onReopenFlip={(id) => {
              usePortfolioStore.getState().reopenFlip(id);
              selection.setSelectedFlipId(id);
              selection.setViewTab('active');
            }}
            onSwitchToActive={() => selection.setViewTab('active')}
            convertedRentalId={convertedRentalId}
            onClearConvertedRentalBanner={() => setConvertedRentalId(null)}
          />
        )}
      </main>
      <FlipProjectModal
        isOpen={modals.isOpen('addFlip') || modals.isOpen('editFlip')}
        editingFlip={modals.isOpen('editFlip') ? active : null}
        onClose={modals.closeModal}
        onSave={(p, isNew) => {
          if (isNew) {
            const id = p.id || `flip-${Date.now()}`;
            usePortfolioStore.getState().addFlip({ ...p, id } as any);
            selection.setSelectedFlipId(id);
            if (!DEMO_FLIP_IDS.has(id) && tryShowLocalBackupNudge(isAuthenticated)) {
              setShowLocalBackupNudge(true);
            }
          } else if (active) {
            usePortfolioStore.getState().updateFlip(active.id, p);
          }
          const boqCount = isNew ? (p.boq?.length ?? 0) : (p.boq?.length ?? active?.boq?.length ?? 0);
          trackPrivacySafeEvent('flip_project_saved', {
            mode: isNew ? 'create' : 'edit',
            hasBoqItems: boqCount > 0,
          });
          modals.closeModal();
        }}
      />
      <AddBOQItemModal
        isOpen={modals.isOpen('addBOQ') && Boolean(active)}
        flipId={active ? active.id : selection.selectedFlipId}
        editingItem={editingBoqItem}
        onClose={() => {
          setEditingBoqItem(null);
          modals.closeModal();
        }}
      />
      {active && (
        <>
          <FlipExitModal
            isOpen={modals.isOpen('exit')}
            flip={active}
            totalCostBasisZAR={
              ((financials?.preExitCashOutlayZAR ?? 0) + (financials?.totalSyndicateInterestZAR ?? 0)) ||
              active.purchasePriceZAR
            }
            onClose={modals.closeModal}
            onFlipCompleted={() => selection.setViewTab('archive')}
          />
          <FlipToRentalModal
            isOpen={modals.isOpen('convert')}
            flip={active}
            totalAllInCostZAR={financials?.totalAllInCostZAR || active.purchasePriceZAR}
            totalBOQActual={financials?.effectiveRenoCostZAR ?? 0}
            totalHoldingCost={financials?.totalHoldingCostZAR ?? 0}
            flipHoldingMonths={financials?.flipHoldingMonths ?? 0}
            onClose={modals.closeModal}
            onConverted={({ marketValuationZAR, monthlyGrossRentZAR, numberOfUnits, unitsToGraduateNow, loanTermYears, tenantName }) => {
              const store = usePortfolioStore.getState();
              const created = store.convertFlipToRental({
                flipId: active.id,
                initialGrossRentZAR: monthlyGrossRentZAR,
                marketValuationZAR,
                numberOfUnits,
                unitsToGraduateNow,
                loanTermYears,
                tenantName,
              });
              setConvertedRentalId(created.id);
              const updatedFlip = usePortfolioStore.getState().flips.find((f) => f.id === active.id);
              if (updatedFlip?.status === 'Completed') {
                selection.setViewTab('archive');
              }
            }}
          />
          <FlipFundingModal isOpen={modals.isOpen('funding')} flip={active} totalCostBasisZAR={financials?.totalCostBasisZAR || active.purchasePriceZAR} totalCapitalSecuredZAR={fundingSummary?.totalCapitalSecuredZAR || 0} onClose={modals.closeModal} />
          {modals.isOpen('delayMatrix') && <DelayMatrixModal isOpen={modals.isOpen('delayMatrix')} flip={active} totalCostBasisZAR={financials?.totalCostBasisZAR || active.purchasePriceZAR} financials={financials} onClose={modals.closeModal} />}
          <ProjectTasksModal
            isOpen={modals.isOpen('tasks')}
            onClose={modals.closeModal}
            entityType="flip"
            entityId={active.id}
            entityTitle={active.title}
            missingRemindersCount={activeFlipTasksMeta.missingCount}
            onSyncMissingReminders={() => usePortfolioStore.getState().syncFlipReminders(active.id)}
          />
        </>
      )}
      <SupplierDirectoryModal isOpen={modals.isOpen('supplier')} onClose={modals.closeModal} />
      <ConfirmActionModal
        isOpen={Boolean(pendingDeleteFlip)}
        title="Delete Flip Project"
        message={
          pendingDeleteFlip
            ? `Permanently delete "${pendingDeleteFlip.title}"? This removes the flip project, its BOQ, and linked tasks. Any linked funding facilities will be unlinked.`
            : ''
        }
        confirmLabel="Delete Project"
        cancelLabel="Cancel"
        tone="danger"
        onCancel={() => setPendingDeleteFlip(null)}
        onConfirm={() => {
          if (!pendingDeleteFlip) return;
          const deleteId = pendingDeleteFlip.id;
          const deletedTitle = pendingDeleteFlip.title;
          const remainingActive = selection.activeFlips.filter((f) => f.id !== deleteId);
          usePortfolioStore.getState().deleteFlip(deleteId);
          selection.setSelectedFlipId(remainingActive[0]?.id ?? '');
          setPendingDeleteFlip(null);
          showSyncNotice(`Deleted flip project "${deletedTitle}".`);
        }}
      />
    </div>
  );
}
