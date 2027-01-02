'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Calculator,
  Coins,
  Hammer,
  Building2,
  CheckSquare,
  FileText,
  TrendingUp,
  ShieldCheck,
  Scale,
  Settings,
  Menu,
  X,
  RotateCcw,
  Trash2,
  Upload,
  FileSpreadsheet,
  FileCode2,
  CheckCircle2,
  AlertCircle,
  Compass,
  BookOpen,
  MessageSquarePlus,
  Home,
  HardHat,
  Gavel,
  PanelLeftClose,
  PanelLeftOpen,
  Briefcase,
} from 'lucide-react';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import { resolveEffectiveAccountantStatus } from '@/lib/accountant/projectAccountantClientSnapshot';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import {
  countRemainingDemoItems,
  formatDemoItemsBreakdown,
} from '@/lib/db/mergePortfolioState';
import { exportAccountantJournalCSV } from '@/lib/export/csvExport';
import { downloadPortfolioBackupJSON } from '@/lib/export/portfolioJsonBackup';
import FeedbackModal from '@/components/common/FeedbackModal';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import ImportAuthGateModal from '@/components/common/ImportAuthGateModal';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';
import {
  SIDEBAR_WIDTH_EXPANDED,
  SIDEBAR_WIDTH_COLLAPSED,
  readSidebarCollapsedPref,
  writeSidebarCollapsedPref,
  shouldToggleSidebarShortcut,
  formatSidebarTooltipLabel,
  formatCompactRailCount,
} from '@/lib/navigation/sidebarRail';

// Top-level GTM feature flag: keep /about hidden from public navigation until official launch
export const SHOW_ABOUT_PAGE_IN_NAV = false;

export function Sidebar({ initialCollapsed }: { initialCollapsed?: boolean } = {}) {
  const pathname = usePathname();

  // Execute standalone route check unconditionally before mounting SidebarContent
  // so navigating between public routes and workspace routes never changes hook order.
  const isStandalonePublicRoute =
    pathname === '/' ||
    pathname?.startsWith('/welcome') ||
    pathname?.startsWith('/statement') ||
    pathname?.startsWith('/privacy') ||
    pathname?.startsWith('/terms') ||
    pathname?.startsWith('/about') ||
    pathname?.startsWith('/deal-room') ||
    pathname?.startsWith('/invite');
  if (isStandalonePublicRoute) {
    return null;
  }

  return <SidebarContent pathname={pathname} initialCollapsed={initialCollapsed} />;
}

export default Sidebar;

function SidebarContent({
  pathname,
  initialCollapsed,
}: {
  pathname: string | null;
  initialCollapsed?: boolean;
}) {

  const isAuthenticated = useCloudSyncStore((s) => s.isAuthenticated);
  const incomingAccountantEngagements = useAccountantWorkbenchStore((s) => s.incomingEngagements);
  const showClientBooksNav = useMemo(
    () =>
      isAuthenticated &&
      incomingAccountantEngagements.some((eng) => {
        const effective = resolveEffectiveAccountantStatus(eng.status, eng.expiresAt);
        return effective === 'active' || effective === 'pending';
      }),
    [isAuthenticated, incomingAccountantEngagements]
  );
  const pendingAccountantInvitesCount = useMemo(
    () =>
      incomingAccountantEngagements.filter(
        (eng) => resolveEffectiveAccountantStatus(eng.status, eng.expiresAt) === 'pending'
      ).length,
    [incomingAccountantEngagements]
  );
  const opportunities = usePortfolioStore((state) => state.opportunities);
  const flips = usePortfolioStore((state) => state.flips);
  const rentals = usePortfolioStore((state) => state.rentals);
  const developments = usePortfolioStore((state) => state.developments);
  const funding = usePortfolioStore((state) => state.funding);
  const pendingOpportunitiesCount = opportunities.length;
  const activeFlipsCount = flips.filter((f) => f && (f.status === 'Active' || f.status === 'Delayed')).length;
  const activeRentalsCount = rentals.length;
  const activeDevelopmentsCount = (developments || []).length;
  const tasks = usePortfolioStore((state) => state.tasks);
  const pendingTasksCount = tasks.filter((t) => t.status !== 'Completed').length;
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

  // Mobile Drawer State
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [showJsonImportGate, setShowJsonImportGate] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<'reset' | 'clear' | 'remove-demo' | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(Boolean(initialCollapsed));
  const [floatingTooltip, setFloatingTooltip] = useState<{
    label: string;
    top: number;
    left: number;
  } | null>(null);
  const [drawerNotice, setDrawerNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hideTooltip = () => setFloatingTooltip(null);

  const setCollapsedAndPersist = (next: boolean | ((prev: boolean) => boolean)) => {
    setFloatingTooltip(null);
    setIsCollapsed((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      writeSidebarCollapsedPref(resolved, typeof localStorage !== 'undefined' ? localStorage : null);
      return resolved;
    });
  };

  const showTooltipForElement = (el: HTMLElement, label: string) => {
    if (!isCollapsed) return;
    const rect = el.getBoundingClientRect();
    setFloatingTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  };

  const handleFocusTooltip = (e: React.FocusEvent<HTMLElement>, label: string) => {
    if (!isCollapsed) return;
    const isFocusVisible =
      typeof e.currentTarget.matches === 'function'
        ? e.currentTarget.matches(':focus-visible')
        : true;
    if (isFocusVisible) {
      showTooltipForElement(e.currentTarget, label);
    }
  };

  const showDrawerNotice = (text: string, isError = false) => {
    setDrawerNotice({ text, isError });
    setTimeout(() => setDrawerNotice(null), 3500);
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
      // Close the drawer so the refreshed page is visible (and clickable) behind the toast
      setIsMobileDrawerOpen(false);
      showDrawerNotice('Portfolio reset to South African demo dataset.');
    } else if (action === 'clear') {
      if (isAuthenticated) return;
      clearAllData();
      // Close the drawer so the Clean Slate card (and its Quick Start link) is not hidden behind the overlay
      setIsMobileDrawerOpen(false);
      showDrawerNotice('Portfolio cleared.');
    } else if (action === 'remove-demo') {
      if (!isAuthenticated) return;
      const removed = clearDemoItemsOnly();
      setIsMobileDrawerOpen(false);
      showDrawerNotice(
        removed > 0
          ? `Removed ${removed} demo ${removed === 1 ? 'item' : 'items'}. Your real portfolio data was kept intact.`
          : 'No demo items remained to remove.'
      );
    }
  };

  const handleExportExcel = async () => {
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
    showDrawerNotice('Exported to Excel (.xlsx).');
  };

  const handleExportJournal = () => {
    trackPrivacySafeEvent('portfolio_exported', { format: 'csv' });
    const lineCount = exportAccountantJournalCSV(usePortfolioStore.getState().rentals, new Date(), {
      ownerCommissionInvoices: useManagedRentalsStore.getState().ownerCommissionInvoices,
    });
    showDrawerNotice(
      lineCount > 0 ? `Accountant GL journal exported (${lineCount} lines).` : 'Journal exported, but no rental lines found.'
    );
  };

  const handleExportJSON = () => {
    trackPrivacySafeEvent('portfolio_exported', { format: 'json' });
    downloadPortfolioBackupJSON(usePortfolioStore.getState());
    showDrawerNotice('Exported to JSON backup.');
  };

  const handleTriggerJsonImport = () => {
    if (!isAuthenticated) {
      setIsMobileDrawerOpen(false);
      setShowJsonImportGate(true);
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result as string;
      const success = importPortfolioJSON(content);
      if (success) {
        showDrawerNotice('Portfolio restored from JSON.');
      } else {
        showDrawerNotice('Invalid JSON file format.', true);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  useEffect(() => {
    setIsMounted(true);
    if (initialCollapsed === undefined) {
      const storedCollapsed = readSidebarCollapsedPref(
        typeof localStorage !== 'undefined' ? localStorage : null
      );
      if (storedCollapsed) {
        setIsCollapsed(true);
      }
    }
  }, [initialCollapsed]);

  // Sync desktop rail width CSS variable so fixed workspace bars stay aligned
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty(
      '--sidebar-width',
      isCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED
    );
    return () => {
      document.documentElement.style.removeProperty('--sidebar-width');
    };
  }, [isCollapsed]);

  // Close mobile drawer and dismiss any floating tooltip upon route change
  useEffect(() => {
    setIsMobileDrawerOpen(false);
    setFloatingTooltip(null);
  }, [pathname]);

  // Dismiss floating tooltip on scroll or viewport resize
  useEffect(() => {
    if (!isCollapsed) return;
    const clear = () => setFloatingTooltip(null);
    window.addEventListener('scroll', clear, true);
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('scroll', clear, true);
      window.removeEventListener('resize', clear);
    };
  }, [isCollapsed]);

  // Close drawer on Escape key and toggle desktop rail on Ctrl+B / Cmd+B
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileDrawerOpen(false);
      if (shouldToggleSidebarShortcut(e, typeof window !== 'undefined' ? window.innerWidth : 1280)) {
        e.preventDefault();
        setCollapsedAndPersist((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const navItems = [
    {
      name: 'Global Portfolio',
      href: '/dashboard',
      icon: LayoutDashboard,
      badge: null,
    },
    {
      name: 'Opportunity Analyzer',
      href: '/analyzer',
      icon: Calculator,
      badge: isMounted && pendingOpportunitiesCount > 0 ? `${pendingOpportunitiesCount}` : null,
    },
    {
      name: 'SA Auctions',
      href: '/auctions',
      icon: Gavel,
      badge: null,
    },
    {
      name: 'Funding & Capital',
      href: '/funding',
      icon: Coins,
      badge: null,
    },
    {
      name: 'Buy-and-Flip Manager',
      href: '/flips',
      icon: Hammer,
      badge: isMounted && activeFlipsCount > 0 ? `${activeFlipsCount}` : null,
    },
    {
      name: 'Developments',
      href: '/developments',
      icon: HardHat,
      badge: isMounted && activeDevelopmentsCount > 0 ? `${activeDevelopmentsCount}` : null,
    },
    {
      name: 'Rental Portfolio',
      href: '/rentals',
      icon: Building2,
      badge: isMounted && activeRentalsCount > 0 ? `${activeRentalsCount}` : null,
    },
    ...(showClientBooksNav
      ? [
          {
            name: 'Client Books',
            href: '/accountant',
            icon: Briefcase,
            badge:
              isMounted && pendingAccountantInvitesCount > 0
                ? `${pendingAccountantInvitesCount}`
                : null,
            badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
          },
        ]
      : []),
    {
      name: 'Tasks & Reminders',
      href: '/tasks',
      icon: CheckSquare,
      badge: isMounted && pendingTasksCount > 0 ? `${pendingTasksCount}` : null,
      badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    },
    {
      name: 'Proposal Generator',
      href: '/proposal',
      icon: FileText,
      badge: null,
    },
    {
      name: 'Investor Profile & Settings',
      href: '/settings',
      icon: Settings,
      badge: null,
    },
  ];

  // Permanent secondary utility links (static: never reordered or hidden based on guide progress)
  const utilityNavItems = [
    {
      name: 'Welcome & Overview',
      href: '/',
      icon: Home,
    },
    {
      name: 'Get Started Guide',
      href: '/get-started',
      icon: Compass,
    },
    ...(SHOW_ABOUT_PAGE_IN_NAV
      ? [
          {
            name: 'About & Founder Story',
            href: '/about',
            icon: BookOpen,
          },
        ]
      : []),
  ];

  // Mobile Bottom Quick Navigation Tabs (4 Core Modules + More Drawer Trigger)
  const bottomTabs = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Rentals', href: '/rentals', icon: Building2 },
    { name: 'Analyzer', href: '/analyzer', icon: Calculator },
    { name: 'Flips', href: '/flips', icon: Hammer },
  ];

  return (
    <>
      {/* ========================================================================= */}
      {/* 1. DESKTOP COLLAPSIBLE SIDEBAR / ICON RAIL (Hidden on mobile < md)        */}
      {/* ========================================================================= */}
      <aside
        data-testid="desktop-sidebar"
        data-collapsed={isCollapsed ? 'true' : 'false'}
        className={`no-print hidden md:flex bg-slate-900 text-slate-100 flex-col shrink-0 min-h-screen border-r border-slate-800 transition-[width] duration-200 ease-out ${
          isCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {/* Brand Header & Explicit Collapse Toggle */}
        {isCollapsed ? (
          <div className="py-3 px-2 border-b border-slate-800 flex flex-col items-center gap-2">
            <Link
              href="/dashboard"
              aria-label="Moremela Property Hub"
              onMouseEnter={(e) => showTooltipForElement(e.currentTarget, 'Moremela Property Hub')}
              onMouseLeave={hideTooltip}
              onFocus={(e) => handleFocusTooltip(e, 'Moremela Property Hub')}
              onBlur={hideTooltip}
              onClick={hideTooltip}
              className="rounded-lg hover:opacity-90 transition-opacity"
            >
              <img
                src="/moremela-logo.svg"
                alt="Moremela Properties Logo"
                className="w-9 h-9 rounded-lg object-contain shrink-0 shadow-xs"
              />
            </Link>
            <button
              type="button"
              data-testid="sidebar-collapse-toggle"
              onClick={() => setCollapsedAndPersist(false)}
              aria-label="Expand sidebar"
              aria-expanded={false}
              title="Expand sidebar (Ctrl+B)"
              onMouseEnter={(e) => showTooltipForElement(e.currentTarget, 'Expand sidebar (Ctrl+B)')}
              onMouseLeave={hideTooltip}
              onFocus={(e) => handleFocusTooltip(e, 'Expand sidebar (Ctrl+B)')}
              onBlur={hideTooltip}
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </button>
          </div>
        ) : (
          <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
            <Link
              href="/dashboard"
              className="flex items-center gap-3 min-w-0 hover:opacity-90 transition-opacity"
            >
              <img
                src="/moremela-logo.svg"
                alt="Moremela Properties Logo"
                className="w-11 h-11 rounded-lg object-contain shrink-0 shadow-xs"
              />
              <div className="min-w-0">
                <div className="font-heading font-semibold tracking-tight text-white flex items-center gap-1.5 text-sm leading-tight">
                  Moremela Property Hub
                </div>
              </div>
            </Link>
            <button
              type="button"
              data-testid="sidebar-collapse-toggle"
              onClick={() => setCollapsedAndPersist(true)}
              aria-label="Collapse sidebar"
              aria-expanded={true}
              title="Collapse sidebar (Ctrl+B)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </button>
          </div>
        )}

        {/* Navigation Links */}
        <nav
          className={`flex-1 overflow-y-auto ${
            isCollapsed ? 'px-2 py-3 space-y-1.5' : 'p-3 space-y-1'
          }`}
        >
          {isCollapsed ? (
            <div
              role="separator"
              data-testid="sidebar-section-divider-core"
              className="border-t border-slate-800 mx-3 my-2"
            />
          ) : (
            <div className="px-2.5 py-2 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Core Modules
            </div>
          )}
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            const tooltipLabel = formatSidebarTooltipLabel(item.name, item.badge);
            const showCollapsedTasksBadge =
              isCollapsed && item.href === '/tasks' && isMounted && pendingTasksCount > 0;
            const showCollapsedAccountantBadge =
              isCollapsed &&
              item.href === '/accountant' &&
              isMounted &&
              pendingAccountantInvitesCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={isCollapsed ? tooltipLabel : undefined}
                onMouseEnter={
                  isCollapsed
                    ? (e) => showTooltipForElement(e.currentTarget, tooltipLabel)
                    : undefined
                }
                onMouseLeave={isCollapsed ? hideTooltip : undefined}
                onFocus={
                  isCollapsed ? (e) => handleFocusTooltip(e, tooltipLabel) : undefined
                }
                onBlur={isCollapsed ? hideTooltip : undefined}
                onClick={isCollapsed ? hideTooltip : undefined}
                className={
                  isCollapsed
                    ? `h-10 w-10 mx-auto flex items-center justify-center rounded-lg relative transition-colors ${
                        isActive
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`
                    : `flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`
                }
              >
                {isCollapsed ? (
                  <>
                    <Icon
                      className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
                    />
                    {showCollapsedTasksBadge && (
                      <span
                        data-testid="sidebar-tasks-rail-badge"
                        className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-bold leading-none flex items-center justify-center tabular-nums"
                      >
                        {formatCompactRailCount(pendingTasksCount)}
                      </span>
                    )}
                    {showCollapsedAccountantBadge && (
                      <span
                        data-testid="sidebar-accountant-rail-badge"
                        className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-bold leading-none flex items-center justify-center tabular-nums"
                      >
                        {formatCompactRailCount(pendingAccountantInvitesCount)}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
                      />
                      <span className="whitespace-nowrap truncate">{item.name}</span>
                    </div>
                    {item.badge && (
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                          isActive
                            ? 'bg-emerald-700 text-white'
                            : item.badgeColor || 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </Link>
            );
          })}

          {isCollapsed ? (
            <div
              role="separator"
              data-testid="sidebar-section-divider-help"
              className="border-t border-slate-800 mx-3 my-2"
            />
          ) : (
            <div className="px-2.5 pt-4 pb-2 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Help &amp; Reference
            </div>
          )}
          {utilityNavItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={isCollapsed ? item.name : undefined}
                onMouseEnter={
                  isCollapsed
                    ? (e) => showTooltipForElement(e.currentTarget, item.name)
                    : undefined
                }
                onMouseLeave={isCollapsed ? hideTooltip : undefined}
                onFocus={
                  isCollapsed ? (e) => handleFocusTooltip(e, item.name) : undefined
                }
                onBlur={isCollapsed ? hideTooltip : undefined}
                onClick={isCollapsed ? hideTooltip : undefined}
                className={
                  isCollapsed
                    ? `h-10 w-10 mx-auto flex items-center justify-center rounded-lg transition-colors ${
                        isActive
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`
                    : `flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`
                }
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-emerald-400'}`}
                />
                {!isCollapsed && (
                  <span className="whitespace-nowrap truncate">{item.name}</span>
                )}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              setIsFeedbackModalOpen(true);
            }}
            data-testid="sidebar-feedback-trigger"
            aria-label={isCollapsed ? 'Feedback & Ideas' : undefined}
            onMouseEnter={
              isCollapsed
                ? (e) => showTooltipForElement(e.currentTarget, 'Feedback & Ideas')
                : undefined
            }
            onMouseLeave={isCollapsed ? hideTooltip : undefined}
            onFocus={
              isCollapsed
                ? (e) => handleFocusTooltip(e, 'Feedback & Ideas')
                : undefined
            }
            onBlur={isCollapsed ? hideTooltip : undefined}
            className={
              isCollapsed
                ? 'h-10 w-10 mx-auto flex items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer'
                : 'w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white transition-all cursor-pointer text-left'
            }
          >
            <MessageSquarePlus className="w-4 h-4 text-emerald-400 shrink-0" />
            {!isCollapsed && (
              <span className="whitespace-nowrap truncate">Feedback &amp; Ideas</span>
            )}
          </button>
        </nav>

        {/* Legal & POPIA Footer */}
        {isCollapsed ? (
          <div className="py-3 px-2 border-t border-slate-800/80 bg-slate-950/40 flex flex-col items-center gap-1">
            <Link
              href="/privacy"
              data-testid="sidebar-privacy-link"
              title="Privacy, POPIA & Legal Disclaimer"
              aria-label="Privacy, POPIA & Legal Disclaimer"
              onMouseEnter={(e) =>
                showTooltipForElement(e.currentTarget, 'Privacy, POPIA & Legal Disclaimer')
              }
              onMouseLeave={hideTooltip}
              onFocus={(e) =>
                handleFocusTooltip(e, 'Privacy, POPIA & Legal Disclaimer')
              }
              onBlur={hideTooltip}
              onClick={hideTooltip}
              className="h-10 w-10 mx-auto flex items-center justify-center rounded-lg text-emerald-400 hover:bg-slate-800/80 hover:text-emerald-300 transition-colors"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </Link>
            <Link
              href="/terms"
              data-testid="sidebar-terms-link"
              title="Terms & Conditions"
              aria-label="Terms & Conditions"
              onMouseEnter={(e) =>
                showTooltipForElement(e.currentTarget, 'Terms & Conditions')
              }
              onMouseLeave={hideTooltip}
              onFocus={(e) =>
                handleFocusTooltip(e, 'Terms & Conditions')
              }
              onBlur={hideTooltip}
              onClick={hideTooltip}
              className="h-10 w-10 mx-auto flex items-center justify-center rounded-lg text-emerald-400 hover:bg-slate-800/80 hover:text-emerald-300 transition-colors"
            >
              <Scale className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </Link>
          </div>
        ) : (
          <div className="p-4 border-t border-slate-800/80 bg-slate-950/40 space-y-1.5 text-[10px] text-slate-500">
            <p className="font-medium text-slate-400">
              Moremela Properties (Pty) Ltd • POC Estimates Only
            </p>
            <div className="flex flex-col items-start gap-1">
              <Link
                href="/privacy"
                data-testid="sidebar-privacy-link"
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 hover:underline font-semibold transition-colors"
              >
                <ShieldCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                <span>Privacy, POPIA &amp; Legal Disclaimer</span>
              </Link>
              <Link
                href="/terms"
                data-testid="sidebar-terms-link"
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 hover:underline font-semibold transition-colors"
              >
                <Scale className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                <span>Terms &amp; AUP</span>
              </Link>
            </div>
          </div>
        )}
      </aside>

      {/* Non-Clipped Fixed Floating Tooltip for Collapsed Desktop Icon Rail */}
      {isCollapsed && floatingTooltip && (
        <div
          role="tooltip"
          data-testid="sidebar-collapsed-tooltip"
          style={{ top: floatingTooltip.top, left: floatingTooltip.left }}
          className="no-print hidden md:block fixed -translate-y-1/2 pointer-events-none z-50 bg-slate-900 text-slate-100 border border-slate-700 shadow-lg rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
        >
          {floatingTooltip.label}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. MOBILE TOP APP BAR (< md)                                              */}
      {/* ========================================================================= */}
      <header className="no-print md:hidden bg-slate-900 text-white px-4 py-3 border-b border-slate-800 flex items-center justify-between sticky top-0 z-40 shadow-xs">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <img
            src="/moremela-logo.svg"
            alt="Moremela Properties Logo"
            className="w-8 h-8 rounded-md object-contain shrink-0 shadow-xs"
          />
          <div>
            <span className="font-heading font-semibold tracking-tight text-white text-sm block leading-none">
              Moremela Property Hub
            </span>
          </div>
        </Link>
      </header>

      {/* ========================================================================= */}
      {/* 3. MOBILE SLIDE-OUT DRAWER OVERLAY (< md)                                */}
      {/* ========================================================================= */}
      {isMobileDrawerOpen && (
        <div className="no-print md:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs transition-opacity duration-200"
            onClick={() => setIsMobileDrawerOpen(false)}
            aria-hidden="true"
          />

          {/* Drawer Content */}
          <div className="relative w-72 max-w-[85vw] bg-slate-900 text-white h-full shadow-2xl flex flex-col justify-between border-r border-slate-800 z-10 animate-in slide-in-from-left duration-200">
            <div className="flex-1 overflow-y-auto">
              {/* Drawer Brand Header */}
              <div className="p-4 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-slate-900/95 backdrop-blur-xs z-10">
                <Link
                  href="/dashboard"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="flex items-center gap-3"
                >
                  <img
                    src="/moremela-logo.svg"
                    alt="Moremela Properties Logo"
                    className="w-12 h-12 rounded-lg object-contain shrink-0 shadow-xs"
                  />
                  <div className="min-w-0">
                    <span className="font-heading font-semibold tracking-tight text-white text-sm block">Moremela Property Hub</span>
                  </div>
                </Link>

                <button
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Navigation Links */}
              <nav className="p-3 space-y-1">
                <div className="px-2.5 py-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Navigation
                </div>
                {navItems.map((item) => {
                  const isActive = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setIsMobileDrawerOpen(false)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                        isActive
                          ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                        <span className="whitespace-nowrap truncate">{item.name}</span>
                      </div>
                      {item.badge && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                            isActive
                              ? 'bg-emerald-700 text-white'
                              : item.badgeColor || 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}

                <div className="px-2.5 pt-3 pb-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Help &amp; Reference
                </div>
                {utilityNavItems.map((item) => {
                  const isActive = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setIsMobileDrawerOpen(false)}
                      className={`flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                        isActive
                          ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-emerald-400'}`} />
                      <span className="whitespace-nowrap truncate">{item.name}</span>
                    </Link>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    setIsFeedbackModalOpen(true);
                  }}
                  data-testid="sidebar-mobile-feedback-trigger"
                  className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-all cursor-pointer text-left"
                >
                  <MessageSquarePlus className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="whitespace-nowrap truncate">Feedback &amp; Ideas</span>
                </button>
              </nav>

              {/* Portfolio Data & Backup Section */}
              <div className="p-3 border-t border-slate-800">
                <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Portfolio Data & Backup
                </div>
                <div className="space-y-1 mt-1">
                  <button
                    onClick={handleExportExcel}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer text-left"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Export to Excel (.xlsx)</span>
                  </button>

                  <button
                    onClick={handleExportJournal}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer text-left"
                  >
                    <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="min-w-0 flex-1 break-words">Accountant GL Journal (.csv)</span>
                  </button>

                  <button
                    onClick={handleExportJSON}
                    title="Backs up owned portfolio & settings (excludes cloud mandates, commission invoices & API keys)"
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer text-left"
                  >
                    <FileCode2 className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>Download JSON Backup</span>
                  </button>

                  <button
                    type="button"
                    data-testid="sidebar-restore-json-btn"
                    onClick={handleTriggerJsonImport}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer text-left"
                  >
                    <Upload className="w-4 h-4 text-teal-400 shrink-0" />
                    <span>Restore from JSON</span>
                  </button>

                  {showResetDemo && (
                    <button
                      onClick={handleReset}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer text-left"
                    >
                      <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Reset Demo Data</span>
                    </button>
                  )}

                  {showClearDemo && (
                    <button
                      onClick={handleClearDemo}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-300 hover:bg-rose-950/40 hover:text-rose-200 transition-colors cursor-pointer text-left"
                    >
                      <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>Clear All Portfolio Data</span>
                    </button>
                  )}

                  {showRemoveDemoData && (
                    <button
                      type="button"
                      data-testid="remove-demo-data-mobile-btn"
                      onClick={handleRemoveDemoData}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-amber-300 hover:bg-amber-950/40 hover:text-amber-200 transition-colors cursor-pointer text-left"
                    >
                      <Trash2 className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Remove Demo Data</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Drawer Legal & POPIA Footer */}
            <div className="p-4 border-t border-slate-800/80 bg-slate-950/60 shrink-0 space-y-1.5 text-[10px] text-slate-500">
              <p className="font-medium text-slate-400">
                Moremela Properties (Pty) Ltd • POC Estimates Only
              </p>
              <div className="flex flex-col items-start gap-1">
                <Link
                  href="/privacy"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  data-testid="sidebar-mobile-privacy-link"
                  className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 hover:underline font-semibold transition-colors"
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  <span>Privacy, POPIA &amp; Legal Disclaimer</span>
                </Link>
                <Link
                  href="/terms"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  data-testid="sidebar-mobile-terms-link"
                  className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 hover:underline font-semibold transition-colors"
                >
                  <Scale className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  <span>Terms &amp; AUP</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. MOBILE FIXED BOTTOM QUICK-TAB BAR (< md)                               */}
      {/* ========================================================================= */}
      <nav
        aria-label="Mobile bottom navigation"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 flex items-center justify-around px-1 py-1.5 text-[10px]"
      >
        {bottomTabs.map((tab) => {
          const isActive = pathname === tab.href;
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center py-1 px-2 rounded-md min-w-[56px] min-h-[44px] transition-colors ${
                isActive ? 'text-emerald-400 font-bold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-4 h-4 mb-0.5 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
              <span className="truncate">{tab.name}</span>
            </Link>
          );
        })}

        {/* 5th Tab: More Button (Triggers Drawer) */}
        <button
          onClick={() => setIsMobileDrawerOpen(true)}
          className="flex flex-col items-center justify-center py-1 px-2 rounded-md min-w-[56px] min-h-[44px] text-slate-400 hover:text-slate-200 transition-colors relative"
          aria-label="Open more modules"
        >
          <Menu className="w-4 h-4 mb-0.5 text-slate-400" />
          <span className="truncate">More</span>
          {isMounted && pendingTasksCount > 0 && (
            <span className="absolute top-1 right-2.5 w-2 h-2 bg-amber-400 rounded-full"></span>
          )}
        </button>
      </nav>

      {/* Mobile Toast Notification for Drawer Operations */}
      {drawerNotice && (
        <div
          role={drawerNotice.isError ? 'alert' : 'status'}
          className={`no-print md:hidden fixed bottom-18 left-4 right-4 z-50 bg-slate-950 text-white text-xs px-3.5 py-2.5 rounded-lg shadow-2xl border flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 ${
            drawerNotice.isError ? 'border-rose-500/70' : 'border-slate-700'
          }`}
        >
          {drawerNotice.isError ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="font-medium">{drawerNotice.text}</span>
        </div>
      )}

      {/* Permanent In-App Feedback Engine Modal */}
      <FeedbackModal
        isOpen={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
      />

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
        onChange={handleImportJSON}
      />

      <ImportAuthGateModal
        isOpen={showJsonImportGate}
        onClose={() => setShowJsonImportGate(false)}
        returnTo={pathname || '/dashboard'}
        mode="json_restore"
      />
    </>
  );
}
