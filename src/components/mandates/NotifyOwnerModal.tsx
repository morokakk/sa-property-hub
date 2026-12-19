'use client';

import React, { useState, useEffect } from 'react';
import { Bell, X, Send, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import type {
  ManagedRentalProperty,
  ManagerEscalationCategory,
  MandateNotificationItem,
} from '@/types/mandates';
import {
  createOwnerEscalation,
  listManagerSentEscalations,
} from '@/app/actions/managedPropertyWrites';
import { supabase } from '@/lib/supabaseClient';
import { formatDate, formatZAR } from '@/lib/formatters';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';

const ESCALATION_CATEGORY_OPTIONS: Array<{
  value: ManagerEscalationCategory;
  label: string;
  hint: string;
}> = [
  {
    value: 'maintenance_approval',
    label: 'Maintenance Approval',
    hint: 'Request owner sign-off on a repair quote or urgent contractor call-out.',
  },
  {
    value: 'arrears_escalation',
    label: 'Arrears Escalation',
    hint: 'Flag overdue rent, payment arrangement requests, or RHA notice steps.',
  },
  {
    value: 'lease_renewal',
    label: 'Lease Renewal',
    hint: 'Propose renewal terms, rental escalation %, or new tenant placement.',
  },
  {
    value: 'municipal_dispute',
    label: 'Municipal Dispute',
    hint: 'Alert owner to an estimated council bill, meter discrepancy, or tariff query.',
  },
  {
    value: 'general',
    label: 'General',
    hint: 'Send a general operational update or compliance notice to the owner.',
  },
];

const CATEGORY_LABEL_MAP: Record<string, string> = Object.fromEntries(
  ESCALATION_CATEGORY_OPTIONS.map((o) => [o.value, o.label])
);

function formatAlertTimestamp(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = formatDate(iso.slice(0, 10));
  const timePart = d.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });
  return `${datePart} • ${timePart}`;
}

export interface NotifyOwnerModalProps {
  isOpen: boolean;
  property: ManagedRentalProperty | null;
  onClose: () => void;
  onSuccess: (toastMessage: string) => void;
  initialSentAlerts?: MandateNotificationItem[];
  initialTab?: 'new' | 'sent';
}

export const NotifyOwnerModal: React.FC<NotifyOwnerModalProps> = ({
  isOpen,
  property,
  onClose,
  onSuccess,
  initialSentAlerts,
  initialTab = 'new',
}) => {
  const [activeTab, setActiveTab] = useState<'new' | 'sent'>(initialTab);
  const [category, setCategory] = useState<ManagerEscalationCategory>('maintenance_approval');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAlerts, setSentAlerts] = useState<MandateNotificationItem[]>(initialSentAlerts || []);
  const [isLoadingAlerts, setIsLoadingAlerts] = useState(false);

  useEffect(() => {
    if (!isOpen || !property?.id) return;
    setActiveTab('new');
    setCategory('maintenance_approval');
    setTitle('');
    setMessage('');
    setEstimatedCost('');
    setError(null);
    setIsSubmitting(false);

    let cancelled = false;
    (async () => {
      setIsLoadingAlerts(true);
      try {
        if (typeof supabase.auth.getSession !== 'function') return;
        const { data } = await supabase.auth.getSession();
        const accessToken = data?.session?.access_token;
        if (!accessToken || cancelled) return;
        const res = await listManagerSentEscalations({
          propertyId: property.id,
          mandateId: property.mandate.id,
          accessToken,
        });
        if (!cancelled && res.success) {
          setSentAlerts(res.items);
        }
      } catch {
        // Non-blocking
      } finally {
        if (!cancelled) setIsLoadingAlerts(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, property?.id, property?.mandate?.id]);

  const backdropDismiss = useModalBackdropDismiss(onClose, isSubmitting);
  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({
    onClose,
    disabled: isSubmitting,
  });

  if (!isOpen || !property) return null;

  const isCostHighlighted = category === 'maintenance_approval' || category === 'municipal_dispute';
  const activeOption = ESCALATION_CATEGORY_OPTIONS.find((opt) => opt.value === category);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();
    if (!trimmedTitle) {
      setError('Please enter a subject for the owner.');
      return;
    }
    if (!trimmedMessage) {
      setError('Please include details for the owner.');
      return;
    }

    let parsedCost: number | undefined;
    if (estimatedCost.trim() !== '') {
      const n = Number(estimatedCost);
      if (!Number.isFinite(n) || n < 0) {
        setError('Estimated cost must be zero or a positive amount.');
        return;
      }
      parsedCost = n;
    }

    setIsSubmitting(true);
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (!accessToken) {
        setError('Your session has expired. Please sign in again.');
        return;
      }

      const res = await createOwnerEscalation({
        mandateId: property.mandate.id,
        propertyId: property.id,
        category,
        title: trimmedTitle,
        message: trimmedMessage,
        estimatedCostZAR: parsedCost,
        appOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
        accessToken,
      });

      if (!res.success) {
        setError(res.error || 'Failed to notify the owner.');
        return;
      }

      if (res.notification) {
        const created = res.notification;
        setSentAlerts((prev) => [
          created,
          ...prev.filter((item) => item.id !== created.id),
        ].slice(0, 10));
      }

      onSuccess(
        res.emailSent
          ? 'Owner notified — alert logged & email dispatched.'
          : 'Owner alert logged in their Manager Activity inbox.'
      );
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unexpected error notifying owner.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-testid="notify-owner-modal"
      {...backdropDismiss}
      className={`fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150 ${
        isSubmitting ? 'cursor-wait' : 'cursor-pointer'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notify-owner-modal-title"
        className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[88svh] sm:max-h-[90vh] flex flex-col overflow-hidden cursor-default"
      >
        <BottomSheetHandle className="mt-1" {...dragHandleProps} />

        {/* Header */}
        <div
          {...dragHandleProps}
          className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 touch-none sm:touch-auto select-none sm:select-auto"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
              <Bell className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3
                id="notify-owner-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Notify Owner
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {property.title} • {property.statementIssuerProfile.entityName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close notify owner dialog"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
          <div className="bg-slate-100 p-1 rounded-xl inline-flex items-center border border-slate-200">
            <button
              type="button"
              data-testid="notify-owner-tab-new"
              onClick={() => setActiveTab('new')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'new'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              New Alert
            </button>
            <button
              type="button"
              data-testid="notify-owner-tab-sent"
              onClick={() => setActiveTab('sent')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'sent'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {`Sent Alerts (${sentAlerts.length})`}
            </button>
          </div>
          {activeTab === 'sent' && isLoadingAlerts && (
            <span className="text-[10px] text-slate-400 font-medium">Refreshing...</span>
          )}
        </div>

        {/* Body: New Alert Form vs. Sent Alerts List */}
        {activeTab === 'new' ? (
        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4 overflow-y-auto text-xs">
          {error && (
            <div
              data-testid="notify-owner-error"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span className="font-medium">{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="notify-owner-category"
              className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
            >
              Escalation Category
            </label>
            <select
              id="notify-owner-category"
              data-testid="notify-owner-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ManagerEscalationCategory)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              {ESCALATION_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {activeOption && (
              <p className="text-[11px] text-slate-500 mt-1">{activeOption.hint}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="notify-owner-title"
              className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
            >
              Subject / Title *
            </label>
            <input
              id="notify-owner-title"
              data-testid="notify-owner-title"
              type="text"
              required
              autoComplete="off"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Geyser burst quote approval — Unit 2"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="notify-owner-message"
              className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
            >
              Details / Message *
            </label>
            <textarea
              id="notify-owner-message"
              data-testid="notify-owner-message"
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Provide context, contractor quotes, tenant feedback, or recommended next steps..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500 resize-y"
            />
          </div>

          <div
            className={`p-3 rounded-xl border transition-colors ${
              isCostHighlighted
                ? 'bg-amber-50/70 border-amber-200'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <label
              htmlFor="notify-owner-cost"
              className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${
                isCostHighlighted ? 'text-amber-900' : 'text-slate-700'
              }`}
            >
              Estimated Cost (ZAR) {isCostHighlighted ? '— Recommended' : '(Optional)'}
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                R
              </span>
              <input
                id="notify-owner-cost"
                data-testid="notify-owner-cost"
                type="number"
                min="0"
                step="any"
                autoComplete="off"
                value={estimatedCost}
                onChange={(e) => setEstimatedCost(e.target.value)}
                placeholder="0"
                className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs font-mono font-semibold focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {isCostHighlighted && (
              <p className="text-[11px] text-amber-800 mt-1">
                Include the estimated repair or disputed amount so the owner can approve faster.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="notify-owner-submit-btn"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{isSubmitting ? 'Sending...' : 'Send to Owner'}</span>
            </button>
          </div>
        </form>
        ) : (
          <div
            data-testid="notify-owner-sent-alerts"
            className="p-5 overflow-y-auto text-xs space-y-2.5"
          >
            {sentAlerts.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                No alerts sent for this property yet.
              </p>
            ) : (
              sentAlerts.map((alert) => {
                const isAcknowledged =
                  alert.status === 'acknowledged' || alert.status === 'resolved';
                return (
                  <div
                    key={alert.id}
                    data-testid={`sent-alert-item-${alert.id}`}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                        {CATEGORY_LABEL_MAP[alert.category] || alert.category}
                      </span>
                      {isAcknowledged ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" strokeWidth={1.75} />
                          Acknowledged
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200 shrink-0">
                          <Clock className="w-3 h-3 text-amber-600" strokeWidth={1.75} />
                          Awaiting Owner
                        </span>
                      )}
                    </div>

                    <div>
                      <h4 className="font-bold text-slate-900 text-xs leading-snug">
                        {alert.title}
                      </h4>
                      {alert.body && (
                        <p className="text-[11px] text-slate-600 mt-1 whitespace-pre-line leading-relaxed">
                          {alert.body}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 flex-wrap text-[10px] text-slate-500">
                      {typeof alert.estimatedCostZAR === 'number' && alert.estimatedCostZAR > 0 ? (
                        <span className="font-mono font-bold text-slate-800 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                          {`Est. Cost: ${formatZAR(alert.estimatedCostZAR)}`}
                        </span>
                      ) : (
                        <span />
                      )}
                      <span>{formatAlertTimestamp(alert.createdAt)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default NotifyOwnerModal;
