'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPlus,
  Download,
  Loader2,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { replyToAccountantQuery } from '@/app/actions/accountantEngagements';
import {
  buildAccountantQueryTaskId,
  formatExportTypeLabel,
  mapAccountantQueryToTaskInput,
  parseAccountantQueryBody,
} from '@/lib/calculations/accountantWorkbench';
import { formatDate } from '@/lib/formatters';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import type { AccountantActivityItem, AccountantEngagement } from '@/types/accountant';

type DrawerTab = 'open' | 'cleared' | 'exports';

function formatDrawerTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = formatDate(iso.slice(0, 10));
  const timePart = d.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });
  return `${datePart} • ${timePart}`;
}

export interface OwnerAccountantQueriesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: DrawerTab;
  onShowToast?: (message: string, isError?: boolean) => void;
}

export function OwnerAccountantQueriesDrawer({
  isOpen,
  onClose,
  initialTab = 'open',
  onShowToast,
}: OwnerAccountantQueriesDrawerProps) {
  const titleId = useId();

  const storeActivity = useAccountantWorkbenchStore((s) => s.ownerActivity);
  const storeEngagements = useAccountantWorkbenchStore((s) => s.ownerEngagements);
  const storeUnreadCount = useAccountantWorkbenchStore((s) => s.unreadQueryCount);
  const isLoading = useAccountantWorkbenchStore((s) => s.isLoading);
  const fetchOwnerAccountantSummary = useAccountantWorkbenchStore(
    (s) => s.fetchOwnerAccountantSummary
  );

  const ownerActivity =
    typeof window === 'undefined'
      ? useAccountantWorkbenchStore.getState().ownerActivity
      : storeActivity;
  const ownerEngagements =
    typeof window === 'undefined'
      ? useAccountantWorkbenchStore.getState().ownerEngagements
      : storeEngagements;
  const unreadQueryCount =
    typeof window === 'undefined'
      ? useAccountantWorkbenchStore.getState().unreadQueryCount
      : storeUnreadCount;

  const storeTasks = usePortfolioStore((s) => s.tasks);
  const tasks =
    typeof window === 'undefined' ? usePortfolioStore.getState().tasks : storeTasks;
  const addTask = usePortfolioStore((s) => s.addTask);

  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    let cancelled = false;
    (async () => {
      try {
        if (typeof supabase.auth.getSession !== 'function') return;
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token || cancelled) return;
        await fetchOwnerAccountantSummary(token);
      } catch {
        // Non-blocking refresh
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialTab, fetchOwnerAccountantSummary]);

  const backdropDismiss = useModalBackdropDismiss(onClose);

  useEffect(() => {
    if (!isOpen) return;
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

  const engagementById = useMemo(() => {
    const map = new Map<string, AccountantEngagement>();
    for (const eng of ownerEngagements || []) {
      map.set(eng.id, eng);
    }
    return map;
  }, [ownerEngagements]);

  const existingTaskIds = useMemo(
    () => new Set((tasks || []).map((t) => t.id)),
    [tasks]
  );

  const openQueries = useMemo(
    () => (ownerActivity || []).filter((i) => i.kind === 'query' && i.status !== 'cleared'),
    [ownerActivity]
  );

  const clearedQueries = useMemo(
    () => (ownerActivity || []).filter((i) => i.kind === 'query' && i.status === 'cleared'),
    [ownerActivity]
  );

  const exportAuditLogs = useMemo(
    () => (ownerActivity || []).filter((i) => i.kind === 'export_audit'),
    [ownerActivity]
  );

  if (!isOpen) return null;

  const handleSendReply = async (query: AccountantActivityItem) => {
    const draft = (replyDrafts[query.id] || '').trim();
    if (!draft) {
      onShowToast?.('Please type a reply before sending.', true);
      return;
    }

    setSendingReplyId(query.id);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) {
        onShowToast?.('Session expired. Please sign in again.', true);
        return;
      }

      const res = await replyToAccountantQuery(token, query.id, draft);
      if (!res.success) {
        onShowToast?.(res.error || 'Failed to send reply.', true);
        return;
      }

      setReplyDrafts((prev) => ({ ...prev, [query.id]: '' }));
      await fetchOwnerAccountantSummary(token);
      onShowToast?.('Reply sent to your accountant.');
    } finally {
      setSendingReplyId(null);
    }
  };

  const handleAddToTasks = (query: AccountantActivityItem) => {
    const taskId = buildAccountantQueryTaskId(query.id);
    if (existingTaskIds.has(taskId)) {
      onShowToast?.('This query is already in your Tasks & Reminders.');
      return;
    }
    const taskInput = mapAccountantQueryToTaskInput(query);
    addTask(taskInput);
    onShowToast?.('Accountant query added to Tasks & Reminders.');
  };

  const getAccountantLabel = (engagementId: string): string => {
    const eng = engagementById.get(engagementId);
    if (!eng) return 'External Accountant';
    return eng.firmLabel ? `${eng.firmLabel} (${eng.accountantEmail})` : eng.accountantEmail;
  };

  return (
    <div
      data-testid="owner-accountant-queries-drawer"
      {...backdropDismiss}
      className="fixed inset-0 z-[65] bg-slate-900/60 backdrop-blur-xs flex justify-end cursor-pointer"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-sensitive="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col cursor-default"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 id={titleId} className="text-sm font-bold truncate">
                Accountant Queries &amp; Export Log
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Reply to accountant queries, push to /tasks, and audit downloads
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close accountant queries drawer"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Accountant queries and audit tabs"
          className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'open'}
            data-testid="drawer-tab-open"
            onClick={() => setActiveTab('open')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
              activeTab === 'open'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>Open Queries</span>
            {unreadQueryCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold tabular-nums leading-none">
                {unreadQueryCount}
              </span>
            ) : (
              <span className="text-[10px] opacity-75 tabular-nums">({openQueries.length})</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cleared'}
            data-testid="drawer-tab-cleared"
            onClick={() => setActiveTab('cleared')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
              activeTab === 'cleared'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>Cleared</span>
            <span className="text-[10px] opacity-75 tabular-nums">({clearedQueries.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'exports'}
            data-testid="drawer-tab-exports"
            onClick={() => setActiveTab('exports')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap cursor-pointer ${
              activeTab === 'exports'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>Export Audit Log</span>
            <span className="text-[10px] opacity-75 tabular-nums">({exportAuditLogs.length})</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {isLoading && (
            <div className="flex items-center justify-center gap-2 py-4 text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Refreshing accountant activity...</span>
            </div>
          )}

          {activeTab === 'open' && (
            <>
              {openQueries.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-slate-500">
                  No open accountant queries right now.
                </div>
              ) : (
                openQueries.map((query) => {
                  const parsed = parseAccountantQueryBody(query.body);
                  const taskId = buildAccountantQueryTaskId(query.id);
                  const alreadyInTasks = existingTaskIds.has(taskId);
                  const isSending = sendingReplyId === query.id;

                  return (
                    <div
                      key={query.id}
                      data-testid={`owner-query-card-${query.id}`}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                                query.status === 'owner_replied'
                                  ? 'bg-slate-100 text-slate-800 border-slate-300'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {query.status === 'owner_replied' ? 'Owner Replied' : 'Needs Owner'}
                            </span>
                            {parsed.category && (
                              <span className="inline-flex px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-slate-700 text-[10px] font-semibold">
                                {parsed.category}
                              </span>
                            )}
                            {query.taxYear && (
                              <span className="inline-flex px-2 py-0.5 rounded-full border border-slate-200 bg-white text-slate-600 text-[10px] font-semibold tabular-nums">
                                {query.taxYear}
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-slate-900 text-sm">{query.title}</h3>
                          <p className="text-[11px] text-slate-500">
                            {query.entityLabel ? `${query.entityLabel} • ` : ''}
                            {getAccountantLabel(query.engagementId)}
                          </p>
                        </div>
                        <span className="text-[10px] text-slate-400 whitespace-nowrap tabular-nums shrink-0">
                          {formatDrawerTimestamp(query.createdAt)}
                        </span>
                      </div>

                      {parsed.details && (
                        <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                          {parsed.details}
                        </p>
                      )}

                      {query.ownerReply && (
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-0.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                            Your Previous Reply
                          </span>
                          <p className="text-slate-800 whitespace-pre-line">{query.ownerReply}</p>
                        </div>
                      )}

                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <textarea
                          rows={2}
                          value={replyDrafts[query.id] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [query.id]: e.target.value }))
                          }
                          placeholder="Write your reply for the accountant..."
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            data-testid={`add-query-task-btn-${query.id}`}
                            disabled={alreadyInTasks}
                            onClick={() => handleAddToTasks(query)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                              alreadyInTasks
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-default'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
                            }`}
                          >
                            {alreadyInTasks ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Added to /tasks
                              </>
                            ) : (
                              <>
                                <ClipboardPlus className="w-3.5 h-3.5" />
                                Add to /tasks
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isSending}
                            data-testid={`send-owner-reply-btn-${query.id}`}
                            onClick={() => void handleSendReply(query)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {isSending ? 'Sending...' : 'Send Reply'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'cleared' && (
            <>
              {clearedQueries.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-slate-500">
                  No cleared queries yet.
                </div>
              ) : (
                clearedQueries.map((query) => {
                  const parsed = parseAccountantQueryBody(query.body);
                  return (
                    <div
                      key={query.id}
                      className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex px-2 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 text-[10px] font-semibold">
                            Cleared
                          </span>
                          {parsed.category && (
                            <span className="inline-flex px-2 py-0.5 rounded-full border border-slate-200 bg-white text-slate-600 text-[10px] font-semibold">
                              {parsed.category}
                            </span>
                          )}
                          {query.taxYear && (
                            <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                              {query.taxYear}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {formatDrawerTimestamp(query.clearedAt || query.createdAt)}
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-900 text-sm">{query.title}</h3>
                      {parsed.details && <p className="text-slate-600">{parsed.details}</p>}
                      {query.ownerReply && (
                        <p className="text-slate-700 bg-white border border-slate-200 rounded-lg p-2.5">
                          <strong>Reply:</strong> {query.ownerReply}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'exports' && (
            <>
              {exportAuditLogs.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-slate-500">
                  No accountant exports have been downloaded yet.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Export</th>
                        <th className="py-2.5 px-3 font-semibold">Tax Year</th>
                        <th className="py-2.5 px-3 font-semibold">Entity Filter</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Downloaded</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {exportAuditLogs.map((ev) => {
                        const rawType =
                          typeof ev.payload?.exportType === 'string'
                            ? ev.payload.exportType
                            : ev.title;
                        const entityFilter =
                          typeof ev.payload?.entityFilter === 'string' && ev.payload.entityFilter
                            ? ev.payload.entityFilter
                            : 'All Entities';
                        return (
                          <tr key={ev.id} data-testid={`export-audit-row-${ev.id}`}>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                                <Download className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                <span>{formatExportTypeLabel(rawType)}</span>
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {getAccountantLabel(ev.engagementId)}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 tabular-nums whitespace-nowrap">
                              {ev.taxYear || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                              {entityFilter}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-500 tabular-nums whitespace-nowrap">
                              {formatDrawerTimestamp(ev.createdAt)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default OwnerAccountantQueriesDrawer;
