'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  LogOut,
  Mail,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { respondToMandateInvite } from '@/app/actions/propertyMandates';
import type { PublicMandateInvitePreview } from '@/types/mandates';

interface MandateInviteClientProps {
  token: string;
  preview: PublicMandateInvitePreview | null;
}

function formatRoleLabel(accessLevel: PublicMandateInvitePreview['accessLevel']): string {
  return accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager';
}

function formatRoleDescription(accessLevel: PublicMandateInvitePreview['accessLevel']): string {
  return accessLevel === 'full_agent'
    ? 'Leases, tenants, rent ledger, arrears, meters, maintenance, plus levies, rates, insurance & commission.'
    : 'Leases, tenants, rent ledger, arrears, meters & maintenance. Owner financials stay private.';
}

function formatCollectionLabel(model: PublicMandateInvitePreview['collectionModel']): string {
  return model === 'agency_trust' ? 'Agency Trust Account' : 'Owner Direct (Tenant pays Owner)';
}

function formatCommissionTerms(preview: PublicMandateInvitePreview): string {
  const vatSuffix = preview.vatApplicable ? ' + VAT' : ' (No VAT)';
  if (preview.commissionBasis === 'fixed_fee' && preview.fixedMonthlyFeeZAR !== null) {
    return `R ${Math.round(preview.fixedMonthlyFeeZAR).toLocaleString('en-ZA')}/mo fixed${vatSuffix}`;
  }
  const basis = preview.commissionBasis === 'contractual_rent' ? 'contractual rent' : 'collected rent';
  return `${preview.commissionPercent}% of ${basis}${vatSuffix}`;
}

export default function MandateInviteClient({ token, preview }: MandateInviteClientProps) {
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

    syncSession();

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
            'Account created! Check your inbox to confirm your email, then return to this page to accept the mandate.'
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
      const res = await respondToMandateInvite(accessToken, preview.mandateId, decision, token);
      if (!res.success) {
        const msg = res.error || 'Could not process your response.';
        if (/email|assigned|different/i.test(msg)) {
          setEmailMismatch(true);
        }
        setActionError(msg);
        return;
      }

      if (decision === 'accept') {
        router.push('/rentals?scope=managed');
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
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 text-emerald-400 font-heading text-xs font-semibold tracking-wide uppercase mb-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            MoreMela Property Hub
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Property Management Mandate</h1>
          <p className="text-sm text-slate-500 mt-1">
            Scoped operational access for South African property managers
          </p>
        </div>

        {/* Invalid / Not Found */}
        {!preview ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <XCircle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">Invitation Not Found</h2>
            <p className="text-sm text-slate-600 mt-2">
              This mandate link is invalid or has been removed. Please ask the property owner to
              send a fresh invitation link.
            </p>
            <Link
              href="/welcome"
              className="inline-flex items-center justify-center mt-5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
            >
              Go to MoreMela Home
            </Link>
          </div>
        ) : declinedDone ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">Invitation Declined</h2>
            <p className="text-sm text-slate-600 mt-2">
              You have declined the management mandate for <strong>{preview.propertyTitle}</strong>.
              No access has been granted.
            </p>
            <Link
              href="/rentals"
              className="inline-flex items-center justify-center mt-5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
            >
              Go to Rentals
            </Link>
          </div>
        ) : preview.status !== 'pending' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 ${
                preview.status === 'active'
                  ? 'bg-emerald-50 text-emerald-600'
                  : preview.status === 'expired'
                    ? 'bg-amber-50 text-amber-600'
                    : 'bg-rose-50 text-rose-600'
              }`}
            >
              {preview.status === 'active' ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              {preview.status === 'active'
                ? 'Mandate Already Accepted'
                : preview.status === 'expired'
                  ? 'Invitation Expired'
                  : 'Invitation Revoked'}
            </h2>
            <p className="text-sm text-slate-600 mt-2">
              {preview.status === 'active'
                ? `This mandate for ${preview.propertyTitle} is already active.`
                : preview.status === 'expired'
                  ? `This invitation for ${preview.propertyTitle} expired on ${preview.expiresAt}. Ask the property owner to renew or send a new invite.`
                  : `The property owner has cancelled this invitation for ${preview.propertyTitle}.`}
            </p>
            <Link
              href={preview.status === 'active' ? '/rentals?scope=managed' : '/welcome'}
              className="inline-flex items-center justify-center mt-5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors"
            >
              {preview.status === 'active' ? 'Open Managed Portfolio' : 'Go to MoreMela Home'}
            </Link>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* POPIA-Safe Mandate Summary */}
            <div className="bg-slate-900 text-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Invitation from {preview.ownerEntityName}
              </p>
              <div className="flex items-start gap-3 mt-2">
                <div className="p-2 rounded-lg bg-slate-800 text-emerald-400 shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white leading-snug">
                    {preview.propertyTitle}
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5">{preview.propertyCity}</p>
                </div>
              </div>
            </div>

            <div className="p-5 space-y-4">
              {/* Mandate Terms Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
                <div>
                  <span className="text-slate-500 font-medium block">Access Role</span>
                  <span className="text-slate-900 font-semibold mt-0.5 block">
                    {formatRoleLabel(preview.accessLevel)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block">Rent Collection</span>
                  <span className="text-slate-900 font-semibold mt-0.5 block">
                    {formatCollectionLabel(preview.collectionModel)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block">Commission Terms</span>
                  <span className="text-slate-900 font-semibold mt-0.5 block">
                    {formatCommissionTerms(preview)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block">Valid Until</span>
                  <span className="text-slate-900 font-semibold mt-0.5 inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {preview.expiresAt}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {formatRoleDescription(preview.accessLevel)}
              </p>

              {/* Masked Email Hint */}
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  Invited email: <strong className="text-slate-900">{preview.maskedManagerEmail}</strong>
                </span>
              </div>

              {/* Auth or Accept/Decline Section */}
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
                      className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold shrink-0"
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
                          className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700 transition-colors"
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
                      onClick={() => handleRespond('accept')}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {actionBusy === 'accept' ? 'Accepting...' : 'Accept Mandate'}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => handleRespond('decline')}
                      className="px-4 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors"
                    >
                      {actionBusy === 'decline' ? 'Declining...' : 'Decline'}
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
                      className={`flex-1 py-1.5 rounded-md transition-colors ${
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
                      className={`flex-1 py-1.5 rounded-md transition-colors ${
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
                        placeholder={preview.maskedManagerEmail}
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
                        placeholder={authTab === 'signup' ? 'Create a password (min 6 chars)' : 'Enter your password'}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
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
                    onClick={handleGoogleSignIn}
                    className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors"
                  >
                    Continue with Google
                  </button>
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
                POPIA Notice: Full street address, tenant records, and operational details are only
                disclosed after you sign in with the invited email address and accept this mandate.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
