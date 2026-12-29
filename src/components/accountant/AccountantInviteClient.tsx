'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  LogOut,
  Mail,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { respondToAccountantEngagement } from '@/app/actions/accountantEngagements';
import { resolveEffectiveAccountantStatus } from '@/lib/accountant/projectAccountantClientSnapshot';
import type { PublicAccountantInvitePreview } from '@/types/accountant';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';

interface AccountantInviteClientProps {
  token: string;
  preview: PublicAccountantInvitePreview | null;
}

export default function AccountantInviteClient({
  token,
  preview,
}: AccountantInviteClientProps) {
  const router = useRouter();
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [authTab, setAuthTab] = useState<'signup' | 'signin'>('signup');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState<'accept' | 'decline' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [emailMismatch, setEmailMismatch] = useState(false);
  const [declinedDone, setDeclinedDone] = useState(false);
  const [showDeclineConfirm, setShowDeclineConfirm] = useState(false);

  const effectiveStatus = preview
    ? resolveEffectiveAccountantStatus(preview.status, preview.expiresAt)
    : null;

  useEffect(() => {
    let mounted = true;

    async function syncSession() {
      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        setSessionEmail(data?.session?.user?.email ?? null);
        setAccessToken(data?.session?.access_token ?? null);
      } catch {
        if (!mounted) return;
        setSessionEmail(null);
        setAccessToken(null);
      } finally {
        if (mounted) setCheckingAuth(false);
      }
    }

    void syncSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setSessionEmail(session?.user?.email ?? null);
      setAccessToken(session?.access_token ?? null);
      setCheckingAuth(false);
      setEmailMismatch(false);
      setActionError(null);
    });

    return () => {
      mounted = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    const trimmedEmail = emailInput.trim();
    if (!trimmedEmail || !passwordInput) {
      setAuthError('Please enter both your email address and password.');
      return;
    }

    setAuthBusy(true);
    try {
      if (authTab === 'signup') {
        const redirectTo = typeof window !== 'undefined' ? window.location.href : undefined;
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password: passwordInput,
          options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
        });
        if (error) {
          setAuthError(error.message);
        } else if (data?.session) {
          setSessionEmail(data.session.user.email ?? trimmedEmail);
          setAccessToken(data.session.access_token);
        } else {
          setAuthNotice(
            'Account created. Check your inbox to confirm your email, then return to this link to accept the invitation.'
          );
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password: passwordInput,
        });
        if (error) {
          setAuthError(error.message);
        } else if (data?.session) {
          setSessionEmail(data.session.user.email ?? trimmedEmail);
          setAccessToken(data.session.access_token);
        }
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthBusy(true);
    try {
      const redirectTo = typeof window !== 'undefined' ? window.location.href : undefined;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: redirectTo ? { redirectTo } : undefined,
      });
      if (error) {
        setAuthError(error.message);
        setAuthBusy(false);
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSessionEmail(null);
    setAccessToken(null);
    setEmailMismatch(false);
    setActionError(null);
  };

  const handleRespond = async (decision: 'accept' | 'decline') => {
    if (!preview || !accessToken) return;
    setActionBusy(decision);
    setActionError(null);
    setEmailMismatch(false);

    try {
      const res = await respondToAccountantEngagement(
        accessToken,
        preview.engagementId,
        decision,
        token
      );
      if (!res.success) {
        const msg = res.error || 'Could not process your response.';
        if (/email|assigned|different/i.test(msg)) {
          setEmailMismatch(true);
        }
        setActionError(msg);
        return;
      }

      if (decision === 'accept') {
        router.push('/accountant');
      } else {
        setDeclinedDone(true);
      }
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unexpected error.');
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 text-emerald-400 font-heading text-xs font-semibold tracking-wide uppercase mb-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            Moremela Property Hub
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Accountant Workbench Invitation</h1>
          <p className="text-sm text-slate-500 mt-1">
            Read-only financial books &amp; SARS tax schedules for external accountants
          </p>
        </div>

        {!preview ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <XCircle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">Invitation Not Found</h2>
            <p className="text-sm text-slate-600 mt-2">
              This accountant invitation link is invalid or has been removed. Please ask the property owner to send a fresh invitation.
            </p>
            <Link
              href="/welcome"
              className="inline-flex items-center justify-center mt-5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
            >
              Go to Moremela Home
            </Link>
          </div>
        ) : declinedDone ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">Invitation Declined</h2>
            <p className="text-sm text-slate-600 mt-2">
              You have declined read-only accountant access for <strong>{preview.ownerEntityName}</strong>. No financial data has been shared.
            </p>
            <Link
              href="/welcome"
              className="inline-flex items-center justify-center mt-5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
            >
              Go to Moremela Home
            </Link>
          </div>
        ) : effectiveStatus !== 'pending' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 ${
                effectiveStatus === 'active'
                  ? 'bg-emerald-50 text-emerald-600'
                  : effectiveStatus === 'expired'
                    ? 'bg-amber-50 text-amber-600'
                    : 'bg-rose-50 text-rose-600'
              }`}
            >
              {effectiveStatus === 'active' ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              {effectiveStatus === 'active'
                ? 'Engagement Already Active'
                : effectiveStatus === 'expired'
                  ? 'Invitation Expired'
                  : 'Invitation Revoked'}
            </h2>
            <p className="text-sm text-slate-600 mt-2">
              {effectiveStatus === 'active'
                ? `Your read-only Accountant Workbench access for ${preview.ownerEntityName} is already active.`
                : effectiveStatus === 'expired'
                  ? `This invitation for ${preview.ownerEntityName} expired on ${preview.expiresAt}. Ask the property owner to send a new invitation.`
                  : `The property owner has revoked this invitation for ${preview.ownerEntityName}.`}
            </p>
            <Link
              href={effectiveStatus === 'active' ? '/accountant' : '/welcome'}
              className="inline-flex items-center justify-center mt-5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors"
            >
              {effectiveStatus === 'active' ? 'Open Client Books' : 'Go to Moremela Home'}
            </Link>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-900 text-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Read-Only Engagement Invitation
              </p>
              <div className="flex items-start gap-3 mt-2">
                <div className="p-2 rounded-lg bg-slate-800 text-emerald-400 shrink-0">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white leading-snug">
                    {preview.ownerEntityName}
                  </h2>
                  {preview.firmLabel && (
                    <p className="text-xs text-slate-300 mt-0.5">Practice: {preview.firmLabel}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
                <div>
                  <span className="text-slate-500 font-medium block">Access Mode</span>
                  <span className="text-slate-900 font-semibold mt-0.5 block">
                    Strictly Read-Only
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block">Export Permissions</span>
                  <span
                    className={`mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                      preview.allowExports
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {preview.allowExports ? (
                      <>
                        <Download className="w-3 h-3" />
                        Exports Enabled
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" />
                        View-Only Review
                      </>
                    )}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 font-medium block">Access Duration</span>
                  <span className="text-slate-900 font-semibold mt-0.5 inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {preview.expiresAt || 'Ongoing (until revoked)'}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-600 leading-relaxed space-y-1">
                <p className="font-semibold text-slate-800">Included Financial Scope</p>
                <p>
                  Rentals &amp; GL ledger, Flips &amp; BOQs, Developments, Funding &amp; Debt facilities, Tax Profile, and Commission Invoices. Unbought deal pipeline drafts, API keys, private notes, bank account numbers, and tenant vetting/contact PII are automatically redacted.
                </p>
              </div>

              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  Invited email: <strong className="text-slate-900">{preview.maskedAccountantEmail}</strong>
                </span>
              </div>

              {checkingAuth ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Checking your sign-in status...
                </div>
              ) : sessionEmail && accessToken ? (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
                    <span className="text-emerald-900 truncate">
                      Signed in as <strong>{sessionEmail}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Switch
                    </button>
                  </div>

                  {actionError && (
                    <div
                      className={`p-3 rounded-lg border text-xs ${
                        emailMismatch
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <p className="font-medium">{actionError}</p>
                      {emailMismatch && (
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Sign Out &amp; Switch Account
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => void handleRespond('accept')}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {actionBusy === 'accept' ? 'Accepting...' : 'Accept Invitation'}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => setShowDeclineConfirm(true)}
                      className="px-4 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 pt-2 border-t border-slate-200">
                  <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('signup');
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className={`flex-1 py-1.5 rounded-md transition-colors cursor-pointer ${
                        authTab === 'signup'
                          ? 'bg-white text-slate-900 border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Create Free Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('signin');
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className={`flex-1 py-1.5 rounded-md transition-colors cursor-pointer ${
                        authTab === 'signin'
                          ? 'bg-white text-slate-900 border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Sign In
                    </button>
                  </div>

                  {authError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      {authError}
                    </div>
                  )}

                  {authNotice && (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                      {authNotice}
                    </div>
                  )}

                  <form onSubmit={handleEmailAuth} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder={preview.maskedAccountantEmail}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder={
                          authTab === 'signup'
                            ? 'Create a password (min 6 chars)'
                            : 'Enter your password'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {authBusy
                        ? 'Please wait...'
                        : authTab === 'signup'
                          ? 'Create Free Account & Continue'
                          : 'Sign In & Continue'}
                    </button>
                  </form>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                      or
                    </span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleGoogleSignIn()}
                    className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    Continue with Google
                  </button>
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
                POPIA Notice: Client financial records are only disclosed inside the dedicated read-only Accountant Workbench after you sign in with the invited email address and accept this engagement.
              </p>
            </div>
          </div>
        )}
      </div>

      <ConfirmActionModal
        isOpen={showDeclineConfirm}
        title="Decline Accountant Invitation"
        message={
          preview
            ? `Decline read-only Accountant Workbench access for ${preview.ownerEntityName}? No access will be granted.`
            : ''
        }
        confirmLabel="Decline Invitation"
        tone="danger"
        onConfirm={() => {
          setShowDeclineConfirm(false);
          void handleRespond('decline');
        }}
        onCancel={() => setShowDeclineConfirm(false)}
      />
    </div>
  );
}
