'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Cloud, LogIn, ShieldCheck, Upload, X } from 'lucide-react';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { sanitizeInternalReturnTo } from '@/lib/utils/urlSanitizer';

export interface ImportAuthGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  returnTo?: string | null;
  mode?: 'spreadsheet' | 'json_restore';
}

export default function ImportAuthGateModal({
  isOpen,
  onClose,
  returnTo = '/dashboard',
  mode = 'spreadsheet',
}: ImportAuthGateModalProps) {
  const backdropDismiss = useModalBackdropDismiss(onClose);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const safeReturnTo = sanitizeInternalReturnTo(returnTo, '/dashboard');
  const signInHref = `/settings?returnTo=${encodeURIComponent(safeReturnTo)}&action=import_portfolio`;
  const isJsonRestore = mode === 'json_restore';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-auth-gate-title"
      data-testid="import-auth-gate-modal"
      {...backdropDismiss}
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-slate-800 cursor-default"
      >
        <div className="bg-slate-900 border-b border-slate-800 p-5 text-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-slate-800 border border-slate-700 text-emerald-400 flex items-center justify-center shrink-0">
              {isJsonRestore ? <Cloud className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2
                id="import-auth-gate-title"
                className="text-base font-bold tracking-tight text-white"
              >
                {isJsonRestore
                  ? 'Sign In to Restore Portfolio Backup'
                  : 'Sign In to Bulk Import Portfolio'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Free cloud backup keeps imported records safe across devices
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="import-auth-gate-close-btn"
            onClick={onClose}
            aria-label="Close dialog"
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
          <p className="font-medium text-slate-900">
            Sign in for free to bulk-import your portfolio and back it up safely beyond this
            browser.
          </p>
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              You can still add or edit single properties manually, download Excel templates, copy
              WhatsApp summaries, and print PDFs without signing in.
            </span>
          </div>
        </div>

        <div className="p-4 sm:px-5 bg-slate-50 border-t border-slate-100 flex flex-col gap-2">
          <Link
            href={signInHref}
            data-testid="import-auth-gate-signin-link"
            onClick={onClose}
            className="w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-4 rounded-xl shadow-xs transition-colors text-xs sm:text-sm cursor-pointer text-center"
          >
            <LogIn className="w-4 h-4 shrink-0" />
            <span>Sign In / Create Free Account</span>
          </Link>
          <button
            type="button"
            data-testid="import-auth-gate-cancel-btn"
            onClick={onClose}
            className="w-full text-slate-500 hover:text-slate-800 font-medium py-1.5 text-xs transition-colors cursor-pointer text-center"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
