'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Briefcase,
  Check,
  Copy,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import {
  createAccountantEngagement,
  resendAccountantInviteEmail,
  updateOrRevokeAccountantEngagement,
} from '@/app/actions/accountantEngagements';
import { resolveEffectiveAccountantStatus } from '@/lib/accountant/projectAccountantClientSnapshot';
import {
  computeAccountantExpiryDate,
  type AccountantExpiryPreset,
} from '@/lib/calculations/accountantWorkbench';
import type { AccountantEngagement, AccountantEngagementStatus } from '@/types/accountant';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';

const OwnerAccountantQueriesDrawer = dynamic(
  () => import('@/components/accountant/OwnerAccountantQueriesDrawer'),
  { ssr: false }
);

function getStatusBadgeMeta(status: AccountantEngagementStatus): {
  label: string;
  classes: string;
} {
  if (status === 'active') {
    return {
      label: 'Active',
      classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (status === 'pending') {
    return {
      label: 'Pending',
      classes: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (status === 'expired') {
    return {
      label: 'Expired',
      classes: 'bg-slate-100 text-slate-600 border-slate-300',
    };
  }
  return {
    label: 'Revoked',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
  };
}

function buildInviteLink(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/invite/accountant/${encodeURIComponent(token)}`;
}

export default function OwnerAccountantAccessCard() {
  const ownerEngagements = useAccountantWorkbenchStore((s) => s.ownerEngagements);
  const unreadQueryCount = useAccountantWorkbenchStore((s) => s.unreadQueryCount);
  const isLoading = useAccountantWorkbenchStore((s) => s.isLoading);
  const lastFetchedAt = useAccountantWorkbenchStore((s) => s.lastFetchedAt);
  const fetchOwnerAccountantSummary = useAccountantWorkbenchStore(
    (s) => s.fetchOwnerAccountantSummary
  );

  const [accountantEmail, setAccountantEmail] = useState('');
  const [firmLabel, setFirmLabel] = useState('');
  const [allowExports, setAllowExports] = useState(true);
  const [expiryPreset, setExpiryPreset] = useState<AccountantExpiryPreset>('ongoing');

  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean; inviteUrl?: string } | null>(
    null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<AccountantEngagement | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function hydrate() {
      if (lastFetchedAt !== null) return;
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!mounted || !token) return;
        await fetchOwnerAccountantSummary(token);
      } catch {
        // Non-blocking hydration
      }
    }
    void hydrate();
    return () => {
      mounted = false;
    };
  }, [lastFetchedAt, fetchOwnerAccountantSummary]);

  const getAccessToken = async (): Promise<string | null> => {
    try {
      const { data } = await supabase.auth.getSession();
      return data?.session?.access_token ?? null;
    } catch {
      return null;
    }
  };

  const handleCopyLink = async (id: string, url: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2500);
    } catch {
      setNotice({ text: 'Could not copy link automatically. Please copy it manually.', isError: true, inviteUrl: url });
    }
  };

  const handleInviteSubmit = async () => {
    if (submitting) return;
    setNotice(null);
    const trimmedEmail = accountantEmail.trim();
    if (!trimmedEmail) {
      setNotice({ text: 'Please enter your accountant email address.', isError: true });
      return;
    }

    const token = await getAccessToken();
    if (!token) {
      setNotice({ text: 'Please sign in again to send an accountant invitation.', isError: true });
      return;
    }

    setSubmitting(true);
    try {
      const expiresAt = computeAccountantExpiryDate(expiryPreset);
      const res = await createAccountantEngagement(token, {
        accountantEmail: trimmedEmail,
        firmLabel: firmLabel.trim() || undefined,
        allowExports,
        expiresAt,
        appOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
      });

      if (!res.success) {
        setNotice({ text: res.error || 'Could not create accountant invitation.', isError: true });
        return;
      }

      setAccountantEmail('');
      setFirmLabel('');
      setAllowExports(true);
      setExpiryPreset('ongoing');

      await fetchOwnerAccountantSummary(token);

      if (res.emailSent) {
        setNotice({
          text: `Invitation email sent to ${trimmedEmail}.`,
          inviteUrl: res.inviteUrl,
        });
      } else {
        setNotice({
          text: res.emailError
            ? `Invitation created, but email was not sent: ${res.emailError}`
            : 'Invitation created. Share the link below with your accountant.',
          isError: false,
          inviteUrl: res.inviteUrl,
        });
      }
    } catch (err: unknown) {
      setNotice({
        text: err instanceof Error ? err.message : 'Unexpected error creating invitation.',
        isError: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleExports = async (eng: AccountantEngagement) => {
    if (busyId !== null) return;
    const effectiveStatus = resolveEffectiveAccountantStatus(eng.status, eng.expiresAt);
    if (effectiveStatus !== 'active' && effectiveStatus !== 'pending') return;

    const token = await getAccessToken();
    if (!token) {
      setNotice({ text: 'Session expired. Please sign in again.', isError: true });
      return;
    }

    setBusyId(eng.id);
    setNotice(null);
    try {
      const res = await updateOrRevokeAccountantEngagement(token, {
        engagementId: eng.id,
        allowExports: !eng.allowExports,
      });
      if (!res.success) {
        setNotice({ text: res.error || 'Failed to update export permission.', isError: true });
        return;
      }
      await fetchOwnerAccountantSummary(token);
      setNotice({
        text: res.engagement?.allowExports
          ? `Exports enabled for ${eng.accountantEmail}.`
          : `Exports disabled for ${eng.accountantEmail} (view-only review mode).`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleResendInvite = async (eng: AccountantEngagement) => {
    if (busyId !== null) return;
    const effectiveStatus = resolveEffectiveAccountantStatus(eng.status, eng.expiresAt);
    if (effectiveStatus !== 'pending') return;

    const token = await getAccessToken();
    if (!token) {
      setNotice({ text: 'Session expired. Please sign in again.', isError: true });
      return;
    }

    setBusyId(eng.id);
    setNotice(null);
    try {
      const res = await resendAccountantInviteEmail(
        token,
        eng.id,
        typeof window !== 'undefined' ? window.location.origin : undefined
      );
      if (!res.success) {
        setNotice({ text: res.error || 'Failed to resend invitation email.', isError: true });
        return;
      }
      setNotice({
        text: res.emailSent
          ? `Invitation resent to ${eng.accountantEmail}.`
          : res.emailError || 'Could not send email; copy the invite link below.',
        isError: !res.emailSent,
        inviteUrl: res.inviteUrl,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRevoke = async () => {
    if (busyId !== null) return;
    const eng = pendingRevoke;
    setPendingRevoke(null);
    if (!eng) return;

    const token = await getAccessToken();
    if (!token) {
      setNotice({ text: 'Session expired. Please sign in again.', isError: true });
      return;
    }

    setBusyId(eng.id);
    setNotice(null);
    try {
      const res = await updateOrRevokeAccountantEngagement(token, {
        engagementId: eng.id,
        revoke: true,
      });
      if (!res.success) {
        setNotice({ text: res.error || 'Failed to revoke accountant access.', isError: true });
        return;
      }
      await fetchOwnerAccountantSummary(token);
      setNotice({ text: `Access revoked for ${eng.accountantEmail}.` });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      id="settings-accountant"
      data-testid="owner-accountant-access-card"
      className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-emerald-50 rounded-lg text-emerald-700">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Accountant Access (Read-Only Workbench)</h2>
            <p className="text-xs text-slate-500">
              Share your finalized financial books with an external accountant or tax practitioner. Pipeline drafts, API keys, and tenant contacts stay redacted.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            data-testid="settings-open-accountant-drawer-btn"
            onClick={() => setIsDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 px-2.5 py-1 rounded-full border border-slate-300 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
            <span>View Queries &amp; Export Log</span>
            {unreadQueryCount > 0 && (
              <span className="min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                {unreadQueryCount}
              </span>
            )}
          </button>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            1:1 POPIA Read-Only
          </span>
        </div>
      </div>

      {/* Invite Controls (div, not <form>, because this card mounts inside /settings' outer <form>) */}
      <div
        role="region"
        aria-label="Invite External Accountant"
        className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs"
      >
        <div className="font-bold text-slate-900">Invite External Accountant</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label htmlFor="acct-invite-email" className="block font-semibold text-slate-700 mb-1">
              Accountant Email
            </label>
            <input
              id="acct-invite-email"
              type="email"
              value={accountantEmail}
              onChange={(e) => setAccountantEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleInviteSubmit();
                }
              }}
              placeholder="tax@practice.co.za"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label htmlFor="acct-invite-firm" className="block font-semibold text-slate-700 mb-1">
              Firm / Practice Label (Optional)
            </label>
            <input
              id="acct-invite-firm"
              type="text"
              maxLength={120}
              value={firmLabel}
              onChange={(e) => setFirmLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleInviteSubmit();
                }
              }}
              placeholder="e.g. Pretorius Tax & Audit"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label htmlFor="acct-invite-expiry" className="block font-semibold text-slate-700 mb-1">
              Access Duration
            </label>
            <select
              id="acct-invite-expiry"
              value={expiryPreset}
              onChange={(e) => setExpiryPreset(e.target.value as AccountantExpiryPreset)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ongoing">Ongoing (Until Revoked)</option>
              <option value="90d">90 Days (Tax Season)</option>
              <option value="1y">1 Year</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allowExports}
              onChange={(e) => setAllowExports(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4"
            />
            <span className="font-semibold text-slate-800">Allow Accounting Exports</span>
            <span className="text-[11px] text-slate-500">
              (ITR12, GL Journal, Workbook &amp; CSVs — never JSON backups)
            </span>
          </label>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleInviteSubmit()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'Sending Invite...' : 'Send Invite'}
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.isError ? 'alert' : 'status'}
          className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            notice.isError
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>{notice.text}</span>
          {notice.inviteUrl && (
            <button
              type="button"
              onClick={() => void handleCopyLink('notice-url', notice.inviteUrl || '')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50 shrink-0 cursor-pointer"
            >
              {copiedId === 'notice-url' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Invite Link
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* Engagements List */}
      <div data-sensitive="true" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Active &amp; Past Engagements
          </h3>
          {isLoading && <span className="text-[11px] text-slate-400">Refreshing...</span>}
        </div>

        {ownerEngagements.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-lg p-5 text-center text-xs text-slate-500">
            No accountants invited yet. Invite your external accountant above to grant read-only access to your financial books.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Accountant</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Expiry</th>
                  <th className="py-2.5 px-3 font-semibold">Allow Exports</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ownerEngagements.map((eng) => {
                  const effectiveStatus = resolveEffectiveAccountantStatus(
                    eng.status,
                    eng.expiresAt
                  );
                  const badge = getStatusBadgeMeta(effectiveStatus);
                  const isManageable =
                    effectiveStatus === 'active' || effectiveStatus === 'pending';
                  const isPending = effectiveStatus === 'pending';
                  const isRowBusy = busyId === eng.id;
                  const inviteLink = eng.inviteToken ? buildInviteLink(eng.inviteToken) : null;

                  return (
                    <tr
                      key={eng.id}
                      data-testid={`accountant-engagement-row-${eng.id}`}
                      className="hover:bg-slate-50/60"
                    >
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{eng.accountantEmail}</div>
                        {eng.firmLabel && (
                          <div className="text-[11px] text-slate-500">{eng.firmLabel}</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {eng.expiresAt || 'Ongoing'}
                      </td>
                      <td className="py-3 px-3">
                        <label
                          className={`inline-flex items-center gap-2 select-none ${
                            isManageable && !isRowBusy ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Allow exports for ${eng.accountantEmail}`}
                            checked={eng.allowExports}
                            disabled={!isManageable || isRowBusy}
                            onChange={() => void handleToggleExports(eng)}
                            className="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4"
                          />
                          <span className="text-[11px] font-medium text-slate-700">
                            {eng.allowExports ? 'Enabled' : 'View-Only'}
                          </span>
                        </label>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {isPending && inviteLink && (
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => void handleCopyLink(eng.id, inviteLink)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                            >
                              {copiedId === eng.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy Link
                                </>
                              )}
                            </button>
                          )}
                          {isPending && (
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => void handleResendInvite(eng)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                            >
                              <Mail className="w-3 h-3" />
                              Resend
                            </button>
                          )}
                          {isManageable && (
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => setPendingRevoke(eng)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              Revoke Access
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmActionModal
        isOpen={pendingRevoke !== null}
        title="Revoke Accountant Access"
        message={
          pendingRevoke
            ? `Immediately revoke read-only Accountant Workbench access for ${pendingRevoke.accountantEmail}? Your portfolio records remain completely untouched.`
            : ''
        }
        confirmLabel="Revoke Access"
        tone="danger"
        onConfirm={() => void handleConfirmRevoke()}
        onCancel={() => setPendingRevoke(null)}
      />

      {isDrawerOpen && (
        <OwnerAccountantQueriesDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          onShowToast={(text, isError) => setNotice({ text, isError })}
        />
      )}
    </div>
  );
}
