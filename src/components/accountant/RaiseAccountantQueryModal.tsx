'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { MessageSquarePlus, Send, X } from 'lucide-react';
import type { AccountantClientSnapshot, AccountantEntityType } from '@/types/accountant';
import { createAccountantQuery } from '@/app/actions/accountantEngagements';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import {
  ACCOUNTANT_QUERY_CATEGORIES,
  buildSaTaxYearOptions,
  formatAccountantQueryBody,
  getAssetOptionsForEntityScope,
} from '@/lib/calculations/accountantWorkbench';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';

const ENTITY_SCOPE_OPTIONS: Array<{ value: AccountantEntityType; label: string }> = [
  { value: 'portfolio', label: 'Portfolio Overview' },
  { value: 'rental', label: 'Rental Property' },
  { value: 'flip', label: 'Flip Project' },
  { value: 'development', label: 'Development Project' },
  { value: 'funding', label: 'Funding Facility' },
  { value: 'commission_invoice', label: 'Commission Invoice' },
  { value: 'tax', label: 'SARS Tax Schedule' },
];

export interface RaiseAccountantQueryModalProps {
  isOpen: boolean;
  onClose: () => void;
  engagementId: string;
  accessToken: string | null;
  snapshot: AccountantClientSnapshot;
  defaultTaxYear: string;
  initialEntityType?: AccountantEntityType;
  initialEntityId?: string | null;
  onQueryCreated: (message: string) => void;
}

export default function RaiseAccountantQueryModal({
  isOpen,
  onClose,
  engagementId,
  accessToken,
  snapshot,
  defaultTaxYear,
  initialEntityType = 'portfolio',
  initialEntityId = null,
  onQueryCreated,
}: RaiseAccountantQueryModalProps) {
  const titleId = useId();
  const refreshClientQueries = useAccountantWorkbenchStore((s) => s.refreshClientQueries);
  const taxYearOptions = useMemo(() => buildSaTaxYearOptions(), []);

  const [entityType, setEntityType] = useState<AccountantEntityType>(initialEntityType);
  const [entityId, setEntityId] = useState<string>(initialEntityId || '');
  const [taxYear, setTaxYear] = useState<string>(defaultTaxYear);
  const [category, setCategory] = useState<string>(ACCOUNTANT_QUERY_CATEGORIES[0]);
  const [queryTitle, setQueryTitle] = useState('');
  const [details, setDetails] = useState('');
  const [notifyOwnerByEmail, setNotifyOwnerByEmail] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setEntityType(initialEntityType);
    setEntityId(initialEntityId || '');
    setTaxYear(defaultTaxYear);
    setCategory(ACCOUNTANT_QUERY_CATEGORIES[0]);
    setQueryTitle('');
    setDetails('');
    setNotifyOwnerByEmail(true);
    setErrorMsg(null);
  }, [isOpen, initialEntityType, initialEntityId, defaultTaxYear]);

  const assetOptions = useMemo(
    () => getAssetOptionsForEntityScope(snapshot, entityType),
    [snapshot, entityType]
  );

  const backdropDismiss = useModalBackdropDismiss(() => {
    if (!submitting) onClose();
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    const cleanTitle = queryTitle.trim();
    const cleanDetails = details.trim();
    if (!cleanTitle || !cleanDetails) {
      setErrorMsg('Please enter both a query title and details.');
      return;
    }
    if (!accessToken) {
      setErrorMsg('Session expired. Please sign in again.');
      return;
    }

    const matchedAsset = assetOptions.find((a) => a.id === entityId);
    const scopeLabel =
      ENTITY_SCOPE_OPTIONS.find((opt) => opt.value === entityType)?.label || 'Portfolio';

    setSubmitting(true);
    try {
      const res = await createAccountantQuery({
        engagementId,
        entityType,
        entityId: matchedAsset?.id || null,
        entityLabel: matchedAsset?.label || scopeLabel,
        taxYear,
        title: cleanTitle,
        body: formatAccountantQueryBody(category, cleanDetails),
        notifyOwnerByEmail,
        appOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
        accessToken,
      });

      if (!res.success) {
        setErrorMsg(res.error || 'Could not submit accountant query.');
        return;
      }

      await refreshClientQueries(accessToken, engagementId);
      onClose();
      onQueryCreated(
        notifyOwnerByEmail && res.emailSent
          ? 'Query sent to owner and email notification dispatched.'
          : 'Query logged for owner review.'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unexpected error submitting query.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="raise-accountant-query-modal"
      {...backdropDismiss}
      className="fixed inset-0 z-[65] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-sensitive="true"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden cursor-default"
      >
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquarePlus className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 id={titleId} className="text-sm font-bold truncate">
              Raise Financial Query
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close raise query dialog"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="acct-query-scope" className="block font-semibold text-slate-700 mb-1">
                Entity Scope
              </label>
              <select
                id="acct-query-scope"
                value={entityType}
                onChange={(e) => {
                  setEntityType(e.target.value as AccountantEntityType);
                  setEntityId('');
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
              >
                {ENTITY_SCOPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="acct-query-fy" className="block font-semibold text-slate-700 mb-1">
                SA Tax Year
              </label>
              <select
                id="acct-query-fy"
                value={taxYear}
                onChange={(e) => setTaxYear(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
              >
                {taxYearOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {assetOptions.length > 0 && (
            <div>
              <label htmlFor="acct-query-asset" className="block font-semibold text-slate-700 mb-1">
                Specific Asset / Record (Optional)
              </label>
              <select
                id="acct-query-asset"
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
              >
                <option value="">All in selected scope</option>
                {assetOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="acct-query-category" className="block font-semibold text-slate-700 mb-1">
              Category / Issue Type
            </label>
            <select
              id="acct-query-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
            >
              {ACCOUNTANT_QUERY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="acct-query-title" className="block font-semibold text-slate-700 mb-1">
              Title
            </label>
            <input
              id="acct-query-title"
              type="text"
              required
              maxLength={160}
              value={queryTitle}
              onChange={(e) => setQueryTitle(e.target.value)}
              placeholder="e.g. Missing municipal rates invoice for March"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label htmlFor="acct-query-details" className="block font-semibold text-slate-700 mb-1">
              Details
            </label>
            <textarea
              id="acct-query-details"
              required
              rows={4}
              maxLength={1800}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe the discrepancy, missing supporting slip, or clarification needed from the owner..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="raise-query-email-checkbox"
              checked={notifyOwnerByEmail}
              onChange={(e) => setNotifyOwnerByEmail(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4 mt-0.5"
            />
            <div>
              <span className="font-semibold text-slate-800 block">Notify owner by email</span>
              <span className="text-[11px] text-slate-500">
                Sends a rate-limited alert (max 5 per 15 min) prompting the owner to reply in-app.
              </span>
            </div>
          </label>

          {errorMsg && (
            <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Query'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
