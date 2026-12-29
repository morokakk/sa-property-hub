'use client';

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import TopHeader from '@/components/navigation/TopHeader';
import { usePortfolioStore, countMissingDevelopmentReminders } from '@/lib/store/usePortfolioStore';
import { isTaskOverdue } from '@/lib/calculations/taskCalendar';
import { formatDateParts } from '@/lib/calculations/recurrence';
import {
  calculateDevelopmentFinancials,
  calculateProRataUnitCostBases,
  resolveSplumaStatusPill,
} from '@/lib/calculations/developments';
import { calculateZoningEnvelope, formatZoningTransitionLabel } from '@/lib/calculations/zoning';
import {
  countOpenProjectComments,
  buildTaskFromProjectComment,
  transitionProjectCommentStatus,
  removeProjectComment,
  isDemoDevelopment,
} from '@/lib/calculations/commentsLedger';
import { formatZAR, formatPercent } from '@/lib/formatters';
import { DevelopmentKpiBanner } from '@/components/developments/DevelopmentKpiBanner';
import { DevelopmentUnitInventoryTab } from '@/components/developments/DevelopmentUnitInventoryTab';
import { DevelopmentCostStackTab } from '@/components/developments/DevelopmentCostStackTab';
import { DevelopmentApprovalsTab } from '@/components/developments/DevelopmentApprovalsTab';
import { DevelopmentFinanceTab } from '@/components/developments/DevelopmentFinanceTab';
const CloudPublishModal = dynamic(() => import('@/components/rentals/CloudPublishModal'), {
  ssr: false,
});
import { supabase } from '@/lib/supabaseClient';
import { migrateToCloud } from '@/lib/db/migrateToCloud';
import {
  Plus,
  HardHat,
  FileSpreadsheet,
  FileCheck,
  Coins,
  Pencil,
  Trash2,
  Building2,
  Copy,
  Check,
  FileText,
  MessageSquare,
  Download,
  Share2,
  ChevronDown,
  ExternalLink,
  Loader2,
  AlertCircle,
  Store,
  ListTodo,
} from 'lucide-react';
import {
  DevelopmentProject,
  DevelopmentUnit,
  DevelopmentPhase,
  ProjectComment,
  ProjectCommentStatus,
} from '@/types';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import LocalBackupNudgeBanner, {
  tryShowLocalBackupNudge,
} from '@/components/common/LocalBackupNudgeBanner';

const ProjectCommentsLedgerModal = dynamic(
  () => import('@/components/developments/ProjectCommentsLedgerModal'),
  { ssr: false }
);

const DevelopmentProjectModal = dynamic(
  () =>
    import('@/components/developments/DevelopmentProjectModal').then(
      (m) => m.DevelopmentProjectModal
    ),
  { ssr: false }
);

const SupplierDirectoryModal = dynamic(
  () =>
    import('@/components/common/SupplierDirectoryModal').then(
      (m) => m.SupplierDirectoryModal
    ),
  { ssr: false }
);

const ProjectTasksModal = dynamic(
  () => import('@/components/common/ProjectTasksModal'),
  { ssr: false }
);

type OperationalTab = 'units' | 'costs' | 'approvals' | 'finance';

const DEVELOPMENT_PHASES: DevelopmentPhase[] = [
  'Feasibility',
  'Land & Paper Rights',
  'Earthworks & Services',
  'Superstructure',
  'Finishes & Practical Completion',
  'Sell-Down / Handover',
  'Completed',
];

export default function DevelopmentsPage() {
  const storeDevelopments = usePortfolioStore((state) => state.developments);
  const developments = (typeof window === 'undefined' ? usePortfolioStore.getState().developments : storeDevelopments) ?? [];
  const storeInvestorProfile = usePortfolioStore((state) => state.investorProfile);
  const investorProfile =
    (typeof window === 'undefined'
      ? usePortfolioStore.getState().investorProfile
      : storeInvestorProfile) ?? usePortfolioStore.getState().investorProfile;
  const storeTasks = usePortfolioStore((state) => state.tasks);
  const tasks = (typeof window === 'undefined' ? usePortfolioStore.getState().tasks : storeTasks) ?? [];
  const storeFunding = usePortfolioStore((state) => state.funding);
  const funding = (typeof window === 'undefined' ? usePortfolioStore.getState().funding : storeFunding) ?? [];

  const [selectedDevId, setSelectedDevId] = useState<string>(developments[0]?.id || '');
  const [activeTab, setActiveTab] = useState<OperationalTab>('units');
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showAfterTax, setShowAfterTax] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [isLedgerOpen, setIsLedgerOpen] = useState(false);
  const isAuthenticated = useCloudSyncStore((s) => s.isAuthenticated);
  const [showLocalBackupNudge, setShowLocalBackupNudge] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [isShareMenuOpen, setIsShareMenuOpen] = useState(false);
  const [shareMenuAlign, setShareMenuAlign] = useState<'left' | 'right'>('right');
  const [shareMenuStyle, setShareMenuStyle] = useState<React.CSSProperties | undefined>(undefined);
  const [isPublishingDealRoom, setIsPublishingDealRoom] = useState(false);
  const [showCloudPublishModal, setShowCloudPublishModal] = useState(false);
  const [isSuppliersOpen, setIsSuppliersOpen] = useState(false);
  const [isTasksOpen, setIsTasksOpen] = useState(false);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const isReadOnly = false;
  const shareMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setConfirmDeleteProject(false);
  }, [selectedDevId]);

  const updateShareMenuPosition = useCallback(() => {
    if (!shareMenuRef.current || typeof window === 'undefined') return;
    const rect = shareMenuRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const padding = 16; // Matches calc(100vw - 2rem)
    const menuWidth = Math.min(256, viewportWidth - padding * 2); // w-64

    const fitsRightAligned = rect.right - menuWidth >= padding;
    const fitsLeftAligned = rect.left + menuWidth <= viewportWidth - padding;

    if (viewportWidth >= 640) {
      if (fitsRightAligned) {
        setShareMenuAlign('right');
        setShareMenuStyle(undefined);
      } else if (fitsLeftAligned) {
        setShareMenuAlign('left');
        setShareMenuStyle(undefined);
      } else {
        setShareMenuAlign('left');
        setShareMenuStyle({ left: padding - rect.left, right: 'auto' });
      }
    } else {
      if (fitsLeftAligned) {
        setShareMenuAlign('left');
        setShareMenuStyle(undefined);
      } else if (fitsRightAligned) {
        setShareMenuAlign('right');
        setShareMenuStyle(undefined);
      } else {
        const clampedScreenLeft = Math.max(padding, viewportWidth - padding - menuWidth);
        setShareMenuAlign('left');
        setShareMenuStyle({ left: clampedScreenLeft - rect.left, right: 'auto' });
      }
    }
  }, []);

  useEffect(() => {
    const handleHash = () => {
      if (typeof window === 'undefined') return;
      const hash = window.location.hash.replace('#', '');
      if (hash === 'developments-inventory') setActiveTab('units');
      else if (hash === 'developments-costs') setActiveTab('costs');
      else if (hash === 'developments-approvals') setActiveTab('approvals');
      else if (hash === 'developments-finance') setActiveTab('finance');
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  useEffect(() => {
    if (!exportToast) return;
    const timer = window.setTimeout(() => setExportToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [exportToast]);

  useEffect(() => {
    if (!shareError) return;
    const timer = window.setTimeout(() => setShareError(null), 5000);
    return () => window.clearTimeout(timer);
  }, [shareError]);

  useEffect(() => {
    if (!isShareMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsShareMenuOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setIsShareMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updateShareMenuPosition);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updateShareMenuPosition);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isShareMenuOpen, updateShareMenuPosition]);

  const activeDev = useMemo(
    () => developments.find((d) => d.id === selectedDevId) || developments[0] || null,
    [developments, selectedDevId]
  );
  const financials = useMemo(
    () =>
      activeDev
        ? calculateDevelopmentFinancials(
            activeDev,
            investorProfile?.customNodeBenchmarks,
            investorProfile?.entityName
          )
        : null,
    [activeDev, investorProfile?.customNodeBenchmarks, investorProfile?.entityName]
  );
  const activeDevFacilityRatePercent = useMemo(() => {
    if (!activeDev) return undefined;
    const linked = funding.find(
      (f) => f.id === activeDev.linkedFundingSourceId || f.linkedDealId === activeDev.id
    );
    return linked?.returnRatePercent && linked.returnRatePercent > 0
      ? linked.returnRatePercent
      : undefined;
  }, [activeDev, funding]);

  const activeDevEnvelope = useMemo(() => {
    if (!activeDev?.zoningProfile) return null;
    return calculateZoningEnvelope(
      activeDev.zoningProfile,
      activeDev.totalBuildableAreaSqm,
      activeDev.units?.length || 0
    );
  }, [activeDev]);
  const openCommentsCount = useMemo(
    () => (activeDev ? countOpenProjectComments(activeDev.commentsLedger) : 0),
    [activeDev]
  );
  const existingTaskIds = useMemo(() => new Set(tasks.map((t) => t.id)), [tasks]);
  const activeDevTasksMeta = useMemo(() => {
    if (!activeDev) return { openCount: 0, overdueCount: 0, missingCount: 0 };
    const now = new Date();
    const todayISO = formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const linked = tasks.filter(
      (t) => t.linkedEntity?.type === 'development' && t.linkedEntity?.id === activeDev.id
    );
    const open = linked.filter((t) => t.status !== 'Completed');
    const overdue = open.filter((t) => isTaskOverdue(t, todayISO));
    return {
      openCount: open.length,
      overdueCount: overdue.length,
      missingCount: countMissingDevelopmentReminders(tasks, activeDev),
    };
  }, [activeDev, tasks]);
  const devTasksToneClass =
    activeDevTasksMeta.overdueCount > 0
      ? 'text-rose-800 hover:text-rose-950 bg-rose-50 hover:bg-rose-100 border-rose-300'
      : activeDevTasksMeta.openCount > 0
      ? 'text-amber-800 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 border-amber-300'
      : 'text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border-slate-200';
  const devTasksMobileLabel = `Tasks (${activeDevTasksMeta.openCount})`;
  const devTasksDesktopLabel = `Tasks (${activeDevTasksMeta.openCount} Open)`;

  const handleDeleteProject = () => {
    if (!activeDev) return;
    usePortfolioStore.getState().deleteDevelopment(activeDev.id);
    setConfirmDeleteProject(false);
    const remaining = developments.filter((d) => d.id !== activeDev.id);
    if (remaining[0]) setSelectedDevId(remaining[0].id);
  };

  const handleSyncCostBasisFromTdc = () => {
    if (!activeDev || !financials || financials.tdcZAR <= 0) return;
    const allocatedMap = calculateProRataUnitCostBases(activeDev.units || [], financials.tdcZAR);
    const updatedUnits = (activeDev.units || []).map((u) => ({
      ...u,
      allocatedCostBasisZAR: allocatedMap.get(u.id) ?? u.allocatedCostBasisZAR,
    }));
    usePortfolioStore.getState().updateDevelopment(activeDev.id, { units: updatedUnits });
    setExportToast(`Unit costs synced to Total Build Cost (${formatZAR(financials.tdcZAR)})`);
  };

  const handleUpdateUnit = (unitId: string, updates: Partial<DevelopmentUnit>) => {
    if (!activeDev) return;
    usePortfolioStore.getState().updateDevelopmentUnit(activeDev.id, unitId, updates);
  };

  const handleAddUnit = (unit: Omit<DevelopmentUnit, 'id'>) => {
    if (!activeDev) return;
    const newUnit = { ...unit, id: `dev-unit-${Date.now()}-${(activeDev.units?.length || 0) + 1}` };
    usePortfolioStore.getState().updateDevelopment(activeDev.id, { units: [...(activeDev.units || []), newUnit] });
  };

  const handleDeleteUnit = (unitId: string) => {
    if (!activeDev) return;
    usePortfolioStore.getState().updateDevelopment(activeDev.id, {
      units: (activeDev.units || []).filter((u) => u.id !== unitId),
    });
  };

  const handleExportTeamExcel = async () => {
    if (!activeDev || !financials) return;
    const { exportDevelopmentProjectToExcel } = await import('@/lib/export/excelExport');
    await exportDevelopmentProjectToExcel(
      activeDev,
      financials,
      investorProfile?.customNodeBenchmarks,
      investorProfile?.entityName
    );
    trackPrivacySafeEvent('development_excel_team_pack_exported', {
      development_type: activeDev.developmentType,
      units_count: financials.totalUnitsCount,
    });
    setExportToast('5-Sheet External Team Workbook (.xlsx) exported!');
  };

  const handleAddComment = (comment: ProjectComment) => {
    if (!activeDev) return;
    const existing = activeDev.commentsLedger ?? [];
    if (existing.some((c) => c.id === comment.id)) return;
    usePortfolioStore.getState().updateDevelopment(activeDev.id, {
      commentsLedger: [comment, ...existing],
    });
  };

  const handleTransitionCommentStatus = (
    commentId: string,
    nextStatus: ProjectCommentStatus
  ) => {
    if (!activeDev) return;
    const updated = transitionProjectCommentStatus(
      activeDev.commentsLedger,
      commentId,
      nextStatus
    );
    usePortfolioStore.getState().updateDevelopment(activeDev.id, { commentsLedger: updated });
  };

  const handleDeleteComment = (commentId: string) => {
    if (!activeDev) return;
    const updated = removeProjectComment(activeDev.commentsLedger, commentId);
    usePortfolioStore.getState().updateDevelopment(activeDev.id, { commentsLedger: updated });
  };

  const handleSyncCommentToTask = (comment: ProjectComment) => {
    if (!activeDev) return;
    const task = buildTaskFromProjectComment(activeDev, comment);
    usePortfolioStore.getState().addTask(task);
  };

  const resolveDealRoomToken = async (): Promise<string | null> => {
    if (!activeDev) return null;
    setShareError(null);

    if (isDemoDevelopment(activeDev.id)) {
      return activeDev.shareToken || activeDev.id;
    }

    setIsPublishingDealRoom(true);
    try {
      let user = null;
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        user = sessionData?.session?.user ?? null;
        if (!user) {
          const { data: userData } = await supabase.auth.getUser();
          user = userData?.user ?? null;
        }
      } catch {
        user = null;
      }

      if (!user) {
        setShowCloudPublishModal(true);
        return null;
      }

      let token = activeDev.shareToken?.trim();
      if (!token) {
        token = crypto.randomUUID();
        usePortfolioStore.getState().updateDevelopment(activeDev.id, { shareToken: token });
      }

      const res = await migrateToCloud({ state: usePortfolioStore.getState() });
      if (!res.success) {
        setShareError(`Cloud publish failed: ${res.error || 'Unable to publish Deal Room online.'}`);
        return null;
      }

      return token;
    } catch (err: any) {
      setShareError(`Error publishing Deal Room: ${err?.message || 'Unknown error'}`);
      return null;
    } finally {
      setIsPublishingDealRoom(false);
    }
  };

  const handleShareDealRoom = async (mode: 'copy' | 'preview') => {
    if (!activeDev || isPublishingDealRoom) return;
    setIsShareMenuOpen(false);

    const token = await resolveDealRoomToken();
    if (!token) return;

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const relativePath = `/deal-room/${token}`;
    const fullUrl = `${origin}${relativePath}`;

    if (mode === 'copy') {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(fullUrl);
        }
      } catch {
        // Fallback silently if clipboard permission unavailable
      }
      trackPrivacySafeEvent('development_deal_room_link_copied', {
        development_type: activeDev.developmentType,
        is_demo: isDemoDevelopment(activeDev.id),
      });
      setExportToast(
        isDemoDevelopment(activeDev.id)
          ? `Deal Room Link copied: ${relativePath}`
          : `Deal Room published & link copied: ${relativePath}`
      );
      return;
    }

    trackPrivacySafeEvent('development_deal_room_preview_opened', {
      development_type: activeDev.developmentType,
      is_demo: isDemoDevelopment(activeDev.id),
    });
    if (typeof window !== 'undefined') {
      window.open(relativePath, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopyWhatsApp = () => {
    if (!activeDev || !financials) return;
    const lines = [
      `*DEVELOPMENT FEASIBILITY: ${activeDev.title.toUpperCase()}*`,
      `Location: ${activeDev.address}, ${activeDev.city} (${activeDev.province || 'Gauteng'})`,
      `Type: ${activeDev.developmentType} | Phase: ${activeDev.currentPhase}`,
      `----------------------------------------`,
      `*KEY METRICS*`,
      `- Total Development Cost (TDC): ${formatZAR(financials.tdcZAR)} (${formatZAR(financials.tdcPerSqmZAR)}/m2)`,
      `- Gross Development Value (GDV): ${formatZAR(financials.gdvInclVatZAR)}`,
      `- Projected Net Profit (Before Tax): ${formatZAR(financials.netProfitBeforeTaxZAR)}`,
      `- Profit on Cost (POC): ${formatPercent(financials.pocPercent)} (After Tax: ${formatPercent(financials.afterTaxPocPercent)})`,
      `----------------------------------------`,
      `*INVENTORY & SPLIT-EXIT*`,
      `- Units: ${financials.totalUnitsCount} Total (${financials.totalFloorAreaSqm} m2 buildable)`,
      `- For Sale: ${financials.unitsForSaleCount} | Retained: ${financials.unitsRetainedCount}`,
      `- Pre-Sales Hurdle: ${financials.preSoldGdvPercent.toFixed(1)}% / ${activeDev.preSalesHurdlePercent}% Target`,
      `- Debt Wipeout Breakeven: ${financials.unitsRequiredForDebtWipeout} Unit Sales Needed`,
      `----------------------------------------`,
      `Generated by Moremela Property Hub`,
    ];
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(lines.join('\n'));
    }
    trackPrivacySafeEvent('development_whatsapp_copied', {
      development_type: activeDev.developmentType,
      units_count: financials.totalUnitsCount,
    });
    setCopiedWhatsApp(true);
    setTimeout(() => setCopiedWhatsApp(false), 2500);
  };

  return (
    <div className="flex-1 flex flex-col">
      <TopHeader
        title="Developments Manager"
        subtitle="Township infill, sectional title clusters, statutory approvals, and hybrid split-exit models"
        actionButton={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setIsProjectModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-2xs hover:shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>New Development Project</span>
            </button>
            <button
              type="button"
              data-testid="developments-suppliers-btn"
              onClick={() => setIsSuppliersOpen(true)}
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Store className="w-4 h-4 shrink-0" />
              <span>Suppliers</span>
            </button>
          </div>
        }
      />

      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
        <LocalBackupNudgeBanner
          isVisible={showLocalBackupNudge && !isAuthenticated}
          returnTo="/developments"
          onDismiss={() => setShowLocalBackupNudge(false)}
        />
        {exportToast && (
          <div
            role="status"
            data-testid="export-toast-banner"
            className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold shadow-2xs"
          >
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{exportToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setExportToast(null)}
              className="text-emerald-700 hover:text-emerald-900 text-xs cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {shareError && (
          <div
            role="alert"
            data-testid="deal-room-share-error"
            className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold shadow-2xs"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{shareError}</span>
            </div>
            <button
              type="button"
              onClick={() => setShareError(null)}
              className="text-rose-700 hover:text-rose-900 text-xs cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {developments.length > 0 ? (
          <div
            data-testid="developments-header-toolbar"
            className="flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-2.5 pb-3 border-b border-slate-200"
          >
            <div className="flex items-center gap-2 flex-wrap">
              {developments.map((dev) => {
                const isSelected = activeDev?.id === dev.id;
                return (
                  <button
                    key={dev.id}
                    type="button"
                    onClick={() => setSelectedDevId(dev.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      isSelected ? 'bg-slate-900 text-white shadow-xs' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    <HardHat className={`w-3.5 h-3.5 ${isSelected ? 'text-amber-400' : 'text-slate-400'}`} />
                    <span>{dev.title}</span>
                    <span className="text-[10px] opacity-75 font-normal">({dev.units?.length || 0}u)</span>
                  </button>
                );
              })}
            </div>

            {activeDev && (
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Current Development Phase"
                  value={activeDev.currentPhase}
                  onChange={(e) =>
                    usePortfolioStore.getState().updateDevelopment(activeDev.id, {
                      currentPhase: e.target.value as DevelopmentPhase,
                    })
                  }
                  className="text-xs font-bold px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200/80 text-slate-800 cursor-pointer outline-hidden"
                >
                  {DEVELOPMENT_PHASES.map((phase) => (
                    <option key={phase} value={phase}>
                      {phase}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="open-team-ledger-btn"
                  onClick={() => setIsLedgerOpen(true)}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    openCommentsCount > 0
                      ? 'text-amber-800 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 border-amber-300'
                      : 'text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border-slate-200'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>{`Team Ledger (${openCommentsCount} Open)`}</span>
                </button>
                <button
                  type="button"
                  data-testid="developments-tasks-btn"
                  onClick={() => setIsTasksOpen(true)}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded border cursor-pointer whitespace-nowrap shrink-0 tabular-nums transition-colors ${devTasksToneClass}`}
                >
                  <ListTodo className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">{devTasksMobileLabel}</span>
                  <span className="hidden sm:inline">{devTasksDesktopLabel}</span>
                </button>

                {/* Share Deal Room Split Control */}
                <div ref={shareMenuRef} className="relative inline-flex rounded border border-slate-900 bg-slate-900 text-white shadow-2xs shrink-0">
                  <button
                    type="button"
                    disabled={isPublishingDealRoom}
                    data-testid="share-deal-room-btn"
                    onClick={() => void handleShareDealRoom('copy')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 hover:bg-slate-800 rounded-l transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {isPublishingDealRoom ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                    ) : (
                      <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>{isPublishingDealRoom ? 'Publishing...' : 'Share Deal Room'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isPublishingDealRoom}
                    data-testid="share-deal-room-menu-btn"
                    aria-label="Deal Room sharing options"
                    aria-haspopup="menu"
                    aria-expanded={isShareMenuOpen}
                    onClick={() => {
                      if (!isShareMenuOpen) {
                        updateShareMenuPosition();
                      }
                      setIsShareMenuOpen((prev) => !prev);
                    }}
                    className="inline-flex items-center justify-center px-1.5 py-1 border-l border-slate-700 hover:bg-slate-800 rounded-r transition-colors cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {isShareMenuOpen && (
                    <div
                      role="menu"
                      data-testid="share-deal-room-menu"
                      style={shareMenuStyle}
                      className={`absolute ${shareMenuAlign === 'left' ? 'left-0' : 'right-0'} top-full mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-xl bg-white text-slate-800 border border-slate-200 shadow-xl py-1.5 z-40`}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="copy-deal-room-link-item"
                        onClick={() => void handleShareDealRoom('copy')}
                        className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
                      >
                        <Copy className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-slate-900">Copy Deal Room Link</div>
                          <div className="text-[11px] text-slate-500">
                            POPIA-masked link for QS, planner & funders
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="open-external-preview-btn"
                        onClick={() => void handleShareDealRoom('preview')}
                        className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-slate-900">Open External Preview</div>
                          <div className="text-[11px] text-slate-500">
                            Launch /deal-room/[token] in a new tab
                          </div>
                        </div>
                      </button>
                      <div className="my-1 border-t border-slate-100" role="separator" />
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="copy-whatsapp-menu-item"
                        onClick={() => {
                          handleCopyWhatsApp();
                          setIsShareMenuOpen(false);
                          setExportToast('WhatsApp deal summary copied to clipboard!');
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
                      >
                        {copiedWhatsApp ? (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Copy className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">
                            {copiedWhatsApp ? 'WhatsApp Copied' : 'Copy WhatsApp'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Plain-text feasibility summary for chat
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="export-team-excel-btn"
                        onClick={() => {
                          setIsShareMenuOpen(false);
                          void handleExportTeamExcel();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-slate-900">Export Team Excel (.xlsx)</div>
                          <div className="text-[11px] text-slate-500">
                            5-sheet external workbook for QS &amp; bank
                          </div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                <Link
                  href={`/proposal?dealId=${activeDev.id}`}
                  className="inline-flex items-center gap-1 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 text-xs font-semibold px-2.5 py-1 rounded border border-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3 h-3 shrink-0" />
                  <span>Pitch Deck</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(true);
                    setIsProjectModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit</span>
                </button>
                {confirmDeleteProject ? (
                  <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg">
                    <span className="text-[11px] font-semibold text-rose-800">Delete project?</span>
                    <button
                      type="button"
                      onClick={handleDeleteProject}
                      className="text-[11px] font-bold px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProject(false)}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label="Delete development project"
                    onClick={() => setConfirmDeleteProject(true)}
                    className="p-1.5 rounded transition-colors text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-3">
            <HardHat className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-slate-800">No Development Projects</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">Get started by creating your first sectional title or township infill project.</p>
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setIsProjectModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Create Development Project</span>
            </button>
          </div>
        )}

        {activeDev && financials && (
          <div className="space-y-4">
            {activeDev.zoningProfile && activeDevEnvelope && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs shadow-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-amber-400">
                    {formatZoningTransitionLabel(
                      activeDev.zoningProfile.currentZoning,
                      activeDev.zoningProfile.targetZoning
                    )}
                  </span>
                  <span className="text-slate-500">&bull;</span>
                  <span className="text-slate-300">
                    Erf: {activeDev.zoningProfile.erfSizeSqm.toLocaleString('en-ZA')} m² &bull; FAR {activeDev.zoningProfile.farRatio} ({activeDev.totalBuildableAreaSqm} / {activeDevEnvelope.maxPermittedBulkSqm} m² Bulk &bull; {activeDevEnvelope.bulkUtilizationPercent}%)
                  </span>
                </div>
                <div>
                  {(() => {
                    const splumaPill = resolveSplumaStatusPill(
                      activeDevEnvelope.isSplumaRezoningTriggered,
                      activeDev.approvals?.splumaRezoningSubdivision
                    );
                    return (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          splumaPill.state === 'triggered'
                            ? 'bg-amber-400/20 text-amber-300 border-amber-400/40'
                            : 'bg-emerald-400/20 text-emerald-300 border-emerald-400/40'
                        }`}
                      >
                        {splumaPill.label}
                      </span>
                    );
                  })()}
                </div>
              </div>
            )}

            <DevelopmentKpiBanner
              development={activeDev}
              financials={financials}
              showAfterTax={showAfterTax}
              onToggleAfterTax={() => setShowAfterTax((prev) => !prev)}
            />

            <div className="flex flex-nowrap overflow-x-auto no-scrollbar md:flex-wrap md:overflow-x-visible max-w-full border-b border-slate-200 gap-1">
              {[
                { id: 'units', label: `Units & Sales (${activeDev.units?.length || 0})`, icon: Building2 },
                { id: 'costs', label: 'Budget & Construction (BOQ)', icon: FileSpreadsheet },
                { id: 'approvals', label: 'Approvals & Zoning (6)', icon: FileCheck },
                { id: 'finance', label: 'Bank Finance & Pre-Sales', icon: Coins },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id as OperationalTab);
                    trackPrivacySafeEvent('development_tab_switched', { tab: id });
                  }}
                  className={`inline-flex items-center gap-2 px-3 xl:px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === id
                      ? 'border-emerald-600 text-emerald-700 bg-emerald-50/40'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {activeTab === 'units' && (
              <div id="developments-inventory">
                <DevelopmentUnitInventoryTab
                  development={activeDev}
                  financials={financials}
                  onUpdateUnit={handleUpdateUnit}
                  onAddUnit={handleAddUnit}
                  onDeleteUnit={handleDeleteUnit}
                  onSyncCostBasisFromTdc={handleSyncCostBasisFromTdc}
                  onMarkUnitSold={(unitId, buyer, price, conveyancerRef) =>
                    usePortfolioStore
                      .getState()
                      .sellDevelopmentUnit(activeDev.id, unitId, buyer, price, conveyancerRef)
                  }
                  onGraduateRetainedUnits={() =>
                    usePortfolioStore.getState().graduateRetainedUnitsToRental(activeDev.id)
                  }
                />
              </div>
            )}

            {activeTab === 'costs' && (
              <div id="developments-costs">
                <DevelopmentCostStackTab
                  development={activeDev}
                  financials={financials}
                  onUpdateSoftCosts={(sc) =>
                    usePortfolioStore.getState().updateDevelopment(activeDev.id, {
                      softCosts: { ...activeDev.softCosts, ...sc },
                    })
                  }
                  onUpdateDevelopment={(updates) =>
                    usePortfolioStore.getState().updateDevelopment(activeDev.id, updates)
                  }
                  onAddBOQItem={(item) => usePortfolioStore.getState().addDevelopmentBOQItem(activeDev.id, item)}
                  onUpdateBOQItem={(id, u) => usePortfolioStore.getState().updateDevelopmentBOQItem(activeDev.id, id, u)}
                  onDeleteBOQItem={(id) => usePortfolioStore.getState().deleteDevelopmentBOQItem(activeDev.id, id)}
                />
              </div>
            )}

            {activeTab === 'approvals' && (
              <div id="developments-approvals">
                <DevelopmentApprovalsTab
                  development={activeDev}
                  financials={financials}
                  facilityInterestRatePercent={activeDevFacilityRatePercent}
                  onUpdateApproval={(key, u) =>
                    usePortfolioStore.getState().updateDevelopment(activeDev.id, {
                      approvals: {
                        ...activeDev.approvals,
                        [key]: { ...activeDev.approvals[key], ...u },
                      },
                    })
                  }
                />
              </div>
            )}

            {activeTab === 'finance' && (
              <div id="developments-finance">
                <DevelopmentFinanceTab
                  development={activeDev}
                  financials={financials}
                  onUpdateDevelopment={(u) => usePortfolioStore.getState().updateDevelopment(activeDev.id, u)}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {activeDev && (
        <>
          <ProjectCommentsLedgerModal
            isOpen={isLedgerOpen}
            onClose={() => setIsLedgerOpen(false)}
            development={activeDev}
            defaultAuthorName={investorProfile?.entityName || activeDev.seniorJvPartnerName || 'Lead Sponsor'}
            existingTaskIds={existingTaskIds}
            onAddComment={handleAddComment}
            onTransitionStatus={handleTransitionCommentStatus}
            onDeleteComment={handleDeleteComment}
            onSyncCommentToTask={handleSyncCommentToTask}
          />
          <ProjectTasksModal
            isOpen={isTasksOpen}
            onClose={() => setIsTasksOpen(false)}
            entityType="development"
            entityId={activeDev.id}
            entityTitle={activeDev.title}
            readOnly={isReadOnly}
            missingRemindersCount={activeDevTasksMeta.missingCount}
            onSyncMissingReminders={() =>
              usePortfolioStore.getState().syncDevelopmentReminders(activeDev.id)
            }
          />
        </>
      )}

      <DevelopmentProjectModal
        isOpen={isProjectModalOpen}
        editingDevelopment={isEditing ? activeDev : null}
        onClose={() => setIsProjectModalOpen(false)}
        onSave={(project, isNew) => {
          if (isNew) {
            usePortfolioStore.getState().addDevelopment(project as DevelopmentProject);
            if (project.id) setSelectedDevId(project.id);
            if (!isDemoDevelopment(project.id) && tryShowLocalBackupNudge(isAuthenticated)) {
              setShowLocalBackupNudge(true);
            }
          } else if (activeDev) {
            usePortfolioStore.getState().updateDevelopment(activeDev.id, project);
          }
          const unitCount = isNew
            ? (project.units?.length ?? 0)
            : (project.units?.length ?? activeDev?.units?.length ?? 0);
          trackPrivacySafeEvent('development_project_saved', {
            mode: isNew ? 'create' : 'edit',
            unitCount,
          });
        }}
      />

      <CloudPublishModal
        isOpen={showCloudPublishModal}
        onClose={() => setShowCloudPublishModal(false)}
        mode="development"
        offlineFallbackLabel="Copy WhatsApp Summary Instead"
        onCopyWhatsApp={() => {
          setShowCloudPublishModal(false);
          handleCopyWhatsApp();
          setExportToast('WhatsApp deal summary copied to clipboard!');
        }}
      />
      <SupplierDirectoryModal
        isOpen={isSuppliersOpen}
        onClose={() => setIsSuppliersOpen(false)}
      />
    </div>
  );
}
