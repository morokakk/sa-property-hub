'use client';

import React, { useState } from 'react';
import { CheckCircle2, MessageSquarePlus } from 'lucide-react';
import type { AccountantActivityItem } from '@/types/accountant';
import { clearAccountantQuery } from '@/app/actions/accountantEngagements';
import { parseAccountantQueryBody } from '@/lib/calculations/accountantWorkbench';
import { formatDate } from '@/lib/formatters';

interface QueriesTabProps {
  queries: AccountantActivityItem[];
  accessToken: string | null;
  engagementId: string;
  onOpenRaiseModal: () => void;
  onNotice: (message: string, isError?: boolean) => void;
  onRefreshQueries: (accessToken: string, engagementId: string) => Promise<void>;
}

function getQueryStatusMeta(status: AccountantActivityItem['status']): {
  label: string;
  classes: string;
} {
  if (status === 'cleared') {
    return {
      label: 'Cleared',
      classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (status === 'owner_replied') {
    return {
      label: 'Owner Replied',
      classes: 'bg-slate-100 text-slate-800 border-slate-300',
    };
  }
  return {
    label: 'Needs Owner',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

function formatQueryDate(iso?: string | null): string {
  if (!iso) return '—';
  return formatDate(iso.slice(0, 10));
}

export default function QueriesTab({
  queries,
  accessToken,
  engagementId,
  onOpenRaiseModal,
  onNotice,
  onRefreshQueries,
}: QueriesTabProps) {
  const [clearingId, setClearingId] = useState<string | null>(null);

  const handleClear = async (query: AccountantActivityItem) => {
    if (!accessToken) {
      onNotice('Session expired. Please sign in again.', true);
      return;
    }
    setClearingId(query.id);
    try {
      const res = await clearAccountantQuery(accessToken, query.id);
      if (!res.success) {
        onNotice(res.error || 'Failed to mark query as cleared.', true);
        return;
      }
      await onRefreshQueries(accessToken, engagementId);
      onNotice('Query marked as cleared.');
    } finally {
      setClearingId(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Client Financial Queries</h2>
          <p className="text-[11px] text-slate-500">
            Context-anchored query threads for missing slips, VAT classifications, and reconciliations.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenRaiseModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          Raise Query
        </button>
      </div>

      {queries.length === 0 ? (
        <div className="p-8 text-center space-y-3">
          <p className="text-xs text-slate-500">
            No financial queries raised for this client yet.
          </p>
          <button
            type="button"
            onClick={onOpenRaiseModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Raise First Query
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {queries.map((query) => {
            const parsed = parseAccountantQueryBody(query.body);
            const badge = getQueryStatusMeta(query.status);
            const isClearing = clearingId === query.id;

            return (
              <div
                key={query.id}
                data-testid={`accountant-query-row-${query.id}`}
                className="p-4 space-y-2.5 text-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.classes}`}
                      >
                        {badge.label}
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
                      {query.entityLabel && (
                        <span className="text-[11px] font-medium text-slate-500">
                          {query.entityLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-slate-900 text-sm">{query.title}</h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatQueryDate(query.createdAt)}
                    </span>
                    {query.status !== 'cleared' && (
                      <button
                        type="button"
                        disabled={isClearing}
                        data-testid={`mark-cleared-btn-${query.id}`}
                        onClick={() => void handleClear(query)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-[11px] cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isClearing ? 'Clearing...' : 'Mark Cleared'}
                      </button>
                    )}
                  </div>
                </div>

                {parsed.details && (
                  <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                    {parsed.details}
                  </p>
                )}

                {query.ownerReply && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-slate-800">Owner Reply</span>
                      {query.ownerRepliedAt && (
                        <span className="text-slate-400 tabular-nums">
                          {formatQueryDate(query.ownerRepliedAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700 whitespace-pre-line">{query.ownerReply}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
