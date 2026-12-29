'use client';

import React from 'react';
import Link from 'next/link';
import { Cloud, X } from 'lucide-react';
import { sanitizeInternalReturnTo } from '@/lib/utils/urlSanitizer';

export const LOCAL_BACKUP_NUDGE_SESSION_KEY = 'moremela_local_backup_nudge_seen_v1';

export function hasSeenLocalBackupNudge(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(LOCAL_BACKUP_NUDGE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markLocalBackupNudgeSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(LOCAL_BACKUP_NUDGE_SESSION_KEY, '1');
  } catch {
    // Ignore storage access errors in private/restricted browsers
  }
}

/**
 * Marks the one-time session nudge as shown and returns true if it should display now.
 */
export function tryShowLocalBackupNudge(isAuthenticated: boolean): boolean {
  if (isAuthenticated) return false;
  if (hasSeenLocalBackupNudge()) return false;
  markLocalBackupNudgeSeen();
  return true;
}

export interface LocalBackupNudgeBannerProps {
  isVisible: boolean;
  returnTo: string;
  onDismiss: () => void;
}

export default function LocalBackupNudgeBanner({
  isVisible,
  returnTo,
  onDismiss,
}: LocalBackupNudgeBannerProps) {
  if (!isVisible) return null;

  const safeReturnTo = sanitizeInternalReturnTo(returnTo, '/dashboard');
  const signInHref = `/settings?returnTo=${encodeURIComponent(safeReturnTo)}&action=signin`;

  return (
    <div
      role="status"
      data-testid="local-backup-nudge-banner"
      className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
        <div className="p-1.5 rounded-lg bg-amber-100 text-amber-800 shrink-0">
          <Cloud className="w-4 h-4" />
        </div>
        <p className="leading-relaxed">
          Saved locally in this browser. Sign in for free to back up your property to the cloud and
          enable live tenant links.
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <Link
          href={signInHref}
          data-testid="local-backup-nudge-signin-link"
          className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white transition-colors whitespace-nowrap"
        >
          Sign In
        </Link>
        <button
          type="button"
          data-testid="local-backup-nudge-dismiss-btn"
          onClick={onDismiss}
          aria-label="Dismiss backup reminder"
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-amber-100 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
