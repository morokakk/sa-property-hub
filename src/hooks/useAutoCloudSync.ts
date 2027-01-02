'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { supabase } from '@/lib/supabaseClient';
import { hydrateFromCloud, isApplyingCloudSnapshot } from '@/lib/db/hydrateFromCloud';
import { resetKnownHydratedManagerIds } from '@/lib/db/cloudSyncState';
import { migrateToCloud, type CloudCollectionTable } from '@/lib/db/migrateToCloud';
import {
  DEMO_RENTAL_IDS,
  DEMO_FLIP_IDS,
  DEMO_DEV_IDS,
  DEMO_BOQ_IDS,
  DEMO_FUNDING_IDS,
  DEMO_OPP_IDS,
  isDemoTask,
} from '@/lib/db/mergePortfolioState';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import { PORTFOLIO_STORAGE_KEY } from '@/lib/store/persistence/portfolioMigrations';
import type { RootStoreState } from '@/lib/store/types';
import {
  resetAnalyticsSession,
  syncAnalyticsStorageMode,
  trackPrivacySafeEvent,
  captureSanitizedError,
  identifyAnalyticsUser,
} from '@/lib/analytics/posthogClient';

export type CloudSyncStatus = 'local_only' | 'syncing' | 'synced' | 'error';

export interface CloudSyncState {
  status: CloudSyncStatus;
  lastSyncedAt: string | null;
  error: string | null;
  isAuthenticated: boolean;
}

export const SYNC_DEBOUNCE_MS = 1500;
export const VISIBILITY_HYDRATE_STALE_MS = 30_000;

/** Persisted portfolio slices whose mutation triggers an outbound push. */
export const SYNCED_SLICE_KEYS = [
  'rentals',
  'flips',
  'developments',
  'opportunities',
  'funding',
  'suppliers',
  'tasks',
  'municipalDirectory',
  'liquidCapitalReserve',
  'investorProfile',
  'rentalForecastView',
  'aiSettings',
  'analyzerDraft',
  'proposalOverridesByDealId',
] as const satisfies readonly (keyof RootStoreState)[];

/** Shared (non-persisted) sync status consumed by the TopHeader pill. */
export const useCloudSyncStore = create<CloudSyncState>(() => ({
  status: 'local_only',
  lastSyncedAt: null,
  error: null,
  isAuthenticated: false,
}));

// Module-level singletons: one listener / one debounce timer globally.
export const isHydratingFromCloud = { current: false };
export const isPushing = { current: false };
let hasHydratedThisSession = false;
let pendingRepush = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastFailedOp: 'hydrate' | 'push' | null = null;
let activeSessionUserId: string | null = null;

function setSync(patch: Partial<CloudSyncState>) {
  useCloudSyncStore.setState(patch);
}

function recordSyncedNow() {
  const ts = new Date().toISOString();
  lastFailedOp = null;
  setSync({ status: 'synced', lastSyncedAt: ts, error: null });
}

export function cancelPendingPush() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

/** Inbound: pull cloud portfolio into Zustand without triggering an outbound push. */
let mutatedDuringHydration = false;
let mutatedBeforeHydration = false;
const pendingExplicitDeletes: Partial<Record<CloudCollectionTable, Set<string>>> = {};
const pendingDirtySlices = new Set<string>();

function clearPendingExplicitDeletes() {
  for (const key of Object.keys(pendingExplicitDeletes) as CloudCollectionTable[]) {
    delete pendingExplicitDeletes[key];
  }
}

/** Resets the portfolio store to stock demo state without marking slices dirty for cloud sync. */
export function resetPortfolioToDemoSilently() {
  isApplyingCloudSnapshot.current = true;
  try {
    usePortfolioStore.getState().resetToDemoData();
  } finally {
    isApplyingCloudSnapshot.current = false;
  }
}

export function hasPendingCloudWrites(): boolean {
  return (
    debounceTimer !== null ||
    pendingDirtySlices.size > 0 ||
    Object.keys(pendingExplicitDeletes).length > 0
  );
}

const COLLECTION_SLICE_TO_TABLE: ReadonlyArray<{
  sliceKey: 'rentals' | 'flips' | 'developments' | 'funding' | 'opportunities' | 'tasks' | 'suppliers';
  table: CloudCollectionTable;
}> = [
  { sliceKey: 'rentals', table: 'properties' },
  { sliceKey: 'flips', table: 'flips' },
  { sliceKey: 'developments', table: 'developments' },
  { sliceKey: 'funding', table: 'funding_sources' },
  { sliceKey: 'opportunities', table: 'opportunities' },
  { sliceKey: 'tasks', table: 'tasks' },
  { sliceKey: 'suppliers', table: 'suppliers' },
];

export async function hydrateNow(options?: { forceFresh?: boolean }): Promise<void> {
  cancelPendingPush();
  setSync({ isAuthenticated: true, status: 'syncing', error: null });
  const hadPreHydrationEdits =
    mutatedBeforeHydration ||
    pendingDirtySlices.size > 0 ||
    Object.keys(pendingExplicitDeletes).length > 0;
  mutatedDuringHydration = false;
  isHydratingFromCloud.current = true;
  let shouldResyncLocalEdits = false;
  try {
    const res = await hydrateFromCloud({
      shouldSkipApply: () => mutatedDuringHydration || hadPreHydrationEdits,
      forceFresh: options?.forceFresh,
    });
    if (res.success) {
      hasHydratedThisSession = true;
      if (res.crossUserPurged) {
        mutatedBeforeHydration = false;
        mutatedDuringHydration = false;
        pendingDirtySlices.clear();
        clearPendingExplicitDeletes();
        recordSyncedNow();
        syncAnalyticsStorageMode('cloud_synced');
        trackPrivacySafeEvent('cloud_sync_triggered', { status: 'synced' });
      } else if (mutatedDuringHydration || hadPreHydrationEdits || pendingDirtySlices.size > 0) {
        mutatedBeforeHydration = false;
        shouldResyncLocalEdits = true;
      } else {
        pendingDirtySlices.clear();
        recordSyncedNow();
        syncAnalyticsStorageMode('cloud_synced');
        trackPrivacySafeEvent('cloud_sync_triggered', { status: 'synced' });
      }
    } else if (res.error === 'NO_AUTH') {
      hasHydratedThisSession = false;
      setSync({ isAuthenticated: false, status: 'local_only', error: null });
      syncAnalyticsStorageMode('local_only');
    } else {
      lastFailedOp = 'hydrate';
      setSync({ status: 'error', error: res.error || 'Cloud hydration failed' });
      trackPrivacySafeEvent('cloud_sync_triggered', { status: 'error' });
      captureSanitizedError('CLOUD_HYDRATE_FAILED', { operation: 'hydrate' });
    }
  } catch (err: any) {
    lastFailedOp = 'hydrate';
    setSync({ status: 'error', error: err?.message || 'Cloud hydration failed' });
    trackPrivacySafeEvent('cloud_sync_triggered', { status: 'error' });
    captureSanitizedError('CLOUD_HYDRATE_EXCEPTION', { operation: 'hydrate' });
  } finally {
    isHydratingFromCloud.current = false;
    mutatedDuringHydration = false;
    if (shouldResyncLocalEdits) {
      schedulePush();
    }
  }
}

/** Outbound: push current portfolio state to Supabase immediately with single-flight mutex. */
export async function pushNow(options?: { allowPreHydrationFlush?: boolean }): Promise<void> {
  cancelPendingPush();
  const { isAuthenticated } = useCloudSyncStore.getState();
  const allowPreHydration = Boolean(options?.allowPreHydrationFlush);
  if (!isAuthenticated || (!hasHydratedThisSession && !allowPreHydration)) return;

  if (isPushing.current) {
    pendingRepush = true;
    return;
  }

  isPushing.current = true;
  let shouldRehydrateAfterDemoGuard = false;
  try {
    do {
      pendingRepush = false;
      if (!useCloudSyncStore.getState().isAuthenticated || (!hasHydratedThisSession && !allowPreHydration)) break;

      setSync({ status: 'syncing', error: null });
      const dirtySlicesForPush =
        pendingDirtySlices.size > 0 ? new Set(pendingDirtySlices) : undefined;
      if (dirtySlicesForPush) {
        pendingDirtySlices.clear();
      }
      try {
        const explicitDeletesPayload: Partial<Record<CloudCollectionTable, string[]>> = {};
        for (const [tbl, idSet] of Object.entries(pendingExplicitDeletes) as Array<
          [CloudCollectionTable, Set<string> | undefined]
        >) {
          if (idSet && idSet.size > 0) {
            explicitDeletesPayload[tbl] = Array.from(idSet);
          }
        }
        const res = await migrateToCloud({
          state: usePortfolioStore.getState(),
          explicitDeletes:
            Object.keys(explicitDeletesPayload).length > 0 ? explicitDeletesPayload : undefined,
          dirtySlices: dirtySlicesForPush,
        });
        if (res?.success) {
          for (const [tbl, ids] of Object.entries(explicitDeletesPayload) as Array<
            [CloudCollectionTable, string[]]
          >) {
            const setRef = pendingExplicitDeletes[tbl];
            if (setRef) {
              ids.forEach((id) => setRef.delete(id));
              if (setRef.size === 0) delete pendingExplicitDeletes[tbl];
            }
          }
          mutatedBeforeHydration = false;
          recordSyncedNow();
          syncAnalyticsStorageMode('cloud_synced');
          trackPrivacySafeEvent('cloud_sync_triggered', { status: 'synced' });
        } else if (res?.error === 'NO_AUTH') {
          setSync({ isAuthenticated: false, status: 'local_only', error: null });
          syncAnalyticsStorageMode('local_only');
        } else if (
          typeof res?.error === 'string' &&
          res.error.startsWith('CLOUD_PORTFOLIO_EXISTS')
        ) {
          pendingDirtySlices.clear();
          clearPendingExplicitDeletes();
          mutatedBeforeHydration = false;
          pendingRepush = false;
          shouldRehydrateAfterDemoGuard = true;
          break;
        } else {
          if (dirtySlicesForPush) {
            dirtySlicesForPush.forEach((s) => pendingDirtySlices.add(s));
          }
          lastFailedOp = 'push';
          setSync({ status: 'error', error: res?.error || 'Cloud sync failed' });
          trackPrivacySafeEvent('cloud_sync_triggered', { status: 'error' });
          captureSanitizedError('CLOUD_SYNC_FAILED', { operation: 'push' });
        }
      } catch (err: any) {
        if (dirtySlicesForPush) {
          dirtySlicesForPush.forEach((s) => pendingDirtySlices.add(s));
        }
        lastFailedOp = 'push';
        setSync({ status: 'error', error: err?.message || 'Cloud sync failed' });
        trackPrivacySafeEvent('cloud_sync_triggered', { status: 'error' });
        captureSanitizedError('CLOUD_SYNC_EXCEPTION', { operation: 'push' });
      }
    } while (
      pendingRepush &&
      useCloudSyncStore.getState().isAuthenticated &&
      (hasHydratedThisSession || allowPreHydration) &&
      !isHydratingFromCloud.current
    );
  } finally {
    isPushing.current = false;
    pendingRepush = false;
  }

  if (shouldRehydrateAfterDemoGuard) {
    await hydrateNow();
  }
}

/**
 * Safely flushes any pending debounced or dirty local writes before pulling from cloud.
 * If the flush fails, aborts hydration so local edits are never overwritten by stale cloud rows.
 */
export async function flushPendingPushThenHydrate(): Promise<{
  success: boolean;
  hydrated: boolean;
  hasNewLocalItems?: boolean;
  flushedPending?: boolean;
  error?: string;
}> {
  let flushedPending = false;
  if (hasPendingCloudWrites()) {
    cancelPendingPush();
    if (useCloudSyncStore.getState().isAuthenticated) {
      flushedPending = true;
      await pushNow({ allowPreHydrationFlush: true });
      const syncState = useCloudSyncStore.getState();
      if (syncState.status === 'error' || hasPendingCloudWrites()) {
        return {
          success: false,
          hydrated: false,
          flushedPending,
          error:
            syncState.error ||
            'Failed to save pending local changes before refreshing from cloud. Your local edits were preserved.',
        };
      }
    }
  }

  const res = await hydrateFromCloud();
  if (res.success) {
    hasHydratedThisSession = true;
    mutatedBeforeHydration = false;
    pendingDirtySlices.clear();
    recordSyncedNow();
    syncAnalyticsStorageMode('cloud_synced');
  } else if (res.error === 'NO_AUTH') {
    hasHydratedThisSession = false;
    setSync({ isAuthenticated: false, status: 'local_only', error: null });
    syncAnalyticsStorageMode('local_only');
  } else {
    lastFailedOp = 'hydrate';
    setSync({ status: 'error', error: res.error || 'Cloud hydration failed' });
  }
  return { ...res, flushedPending };
}

/** Debounced outbound push (1500ms). */
export function schedulePush() {
  const { isAuthenticated } = useCloudSyncStore.getState();
  if (!isAuthenticated || !hasHydratedThisSession || isHydratingFromCloud.current) return;
  cancelPendingPush();
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void pushNow();
  }, SYNC_DEBOUNCE_MS);
}

/** Retries whichever operation failed last (hydration is retried before any push). */
export async function retrySync(): Promise<void> {
  if (lastFailedOp === 'hydrate' || !hasHydratedThisSession) {
    await hydrateNow();
  } else {
    await pushNow();
  }
}

export function markSignedOut() {
  cancelPendingPush();
  isPushing.current = false;
  pendingRepush = false;
  hasHydratedThisSession = false;
  mutatedBeforeHydration = false;
  mutatedDuringHydration = false;
  lastFailedOp = null;
  activeSessionUserId = null;
  pendingDirtySlices.clear();
  clearPendingExplicitDeletes();
  resetKnownHydratedManagerIds();
  useManagedRentalsStore.getState().resetManagedPortfolio();
  useAccountantWorkbenchStore.getState().resetAccountantWorkbench();
  setSync({ isAuthenticated: false, status: 'local_only', error: null, lastSyncedAt: null });
}

/** Subscribes to portfolio data slice mutations; returns unsubscribe. */
export function startPortfolioMutationListener(): () => void {
  return usePortfolioStore.subscribe((state, prev) => {
    if (isApplyingCloudSnapshot.current) return;
    const changedKeys = SYNCED_SLICE_KEYS.filter((k) => state[k] !== prev[k]);
    if (changedKeys.length === 0) return;

    for (const k of changedKeys) {
      pendingDirtySlices.add(k);
    }

    // Track explicit single-collection 1 -> 0 deletes (never bulk multi-collection clears)
    const addExplicitDelete = (table: CloudCollectionTable, id: string) => {
      if (!pendingExplicitDeletes[table]) {
        pendingExplicitDeletes[table] = new Set();
      }
      pendingExplicitDeletes[table]!.add(id);
    };

    const emptiedCollections = COLLECTION_SLICE_TO_TABLE.filter(({ sliceKey }) => {
      const prevArr = prev[sliceKey];
      const nextArr = state[sliceKey];
      return Array.isArray(prevArr) && Array.isArray(nextArr) && prevArr.length === 1 && nextArr.length === 0;
    });
    if (emptiedCollections.length === 1) {
      const { sliceKey, table } = emptiedCollections[0];
      const deletedId = (prev[sliceKey] as Array<{ id?: string }>)[0]?.id;
      if (deletedId) {
        addExplicitDelete(table, deletedId);
      }
    }

    // Track explicit removed demo IDs (including N -> 0 transitions) without ever tombstoning non-demo IDs
    const demoDeleteRules: ReadonlyArray<{
      sliceKey: 'rentals' | 'flips' | 'developments' | 'funding' | 'opportunities' | 'tasks';
      table: CloudCollectionTable;
      isDemo: (item: any) => boolean;
    }> = [
      { sliceKey: 'rentals', table: 'properties', isDemo: (r) => DEMO_RENTAL_IDS.has(r.id) },
      { sliceKey: 'flips', table: 'flips', isDemo: (f) => DEMO_FLIP_IDS.has(f.id) },
      { sliceKey: 'developments', table: 'developments', isDemo: (d) => DEMO_DEV_IDS.has(d.id) },
      { sliceKey: 'funding', table: 'funding_sources', isDemo: (f) => DEMO_FUNDING_IDS.has(f.id) },
      { sliceKey: 'opportunities', table: 'opportunities', isDemo: (o) => DEMO_OPP_IDS.has(o.id) },
      { sliceKey: 'tasks', table: 'tasks', isDemo: (t) => isDemoTask(t) },
    ];
    for (const { sliceKey, table, isDemo } of demoDeleteRules) {
      const prevArr = prev[sliceKey];
      const nextArr = state[sliceKey];
      if (prevArr === nextArr || !Array.isArray(prevArr) || !Array.isArray(nextArr)) continue;
      const nextIds = new Set(
        nextArr.map((item) => (item as { id?: string })?.id).filter((id): id is string => Boolean(id))
      );
      for (const item of prevArr) {
        const id = (item as { id?: string })?.id;
        if (id && !nextIds.has(id) && isDemo(item)) {
          addExplicitDelete(table, id);
        }
      }
    }

    // Track explicit 1 -> 0 transition on flattened BOQ item IDs across flips (P1-07)
    // and removed BOQ item IDs belonging to removed demo flips or DEMO_BOQ_IDS
    if (state.flips !== prev.flips) {
      const prevFlips = prev.flips || [];
      const nextFlips = state.flips || [];
      const prevBoqIds = prevFlips.flatMap((f) =>
        Array.isArray(f?.boq)
          ? f.boq.map((b) => b?.id).filter((id): id is string => Boolean(id))
          : []
      );
      const nextBoqIds = nextFlips.flatMap((f) =>
        Array.isArray(f?.boq)
          ? f.boq.map((b) => b?.id).filter((id): id is string => Boolean(id))
          : []
      );
      if (
        prevBoqIds.length === 1 &&
        nextBoqIds.length === 0 &&
        (emptiedCollections.length === 0 ||
          (emptiedCollections.length === 1 && emptiedCollections[0].sliceKey === 'flips'))
      ) {
        addExplicitDelete('boq_items', prevBoqIds[0]);
      }

      const nextFlipIds = new Set(
        nextFlips.map((f) => f?.id).filter((id): id is string => Boolean(id))
      );
      const nextBoqIdSet = new Set(nextBoqIds);
      for (const prevFlip of prevFlips) {
        const isRemovedDemoFlip = Boolean(
          prevFlip?.id && DEMO_FLIP_IDS.has(prevFlip.id) && !nextFlipIds.has(prevFlip.id)
        );
        if (!Array.isArray(prevFlip?.boq)) continue;
        for (const boqItem of prevFlip.boq) {
          if (
            boqItem?.id &&
            !nextBoqIdSet.has(boqItem.id) &&
            (isRemovedDemoFlip || DEMO_BOQ_IDS.has(boqItem.id))
          ) {
            addExplicitDelete('boq_items', boqItem.id);
          }
        }
      }
    }

    if (isHydratingFromCloud.current) {
      mutatedDuringHydration = true;
      return;
    }
    if (!hasHydratedThisSession) {
      mutatedBeforeHydration = true;
      return;
    }
    schedulePush();
  });
}

/** Subscribes to cross-tab localStorage updates and stale-tab visibility rehydration. */
export function startMultiTabSyncListeners(): () => void {
  let hiddenAt: number | null = null;

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== PORTFOLIO_STORAGE_KEY) return;
    if (isHydratingFromCloud.current || isPushing.current) return;
    const persistApi = (usePortfolioStore as typeof usePortfolioStore & {
      persist?: { rehydrate?: () => Promise<void> | void };
    }).persist;
    if (persistApi && typeof persistApi.rehydrate === 'function') {
      void persistApi.rehydrate();
    }
  };

  const handleVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (document.visibilityState === 'visible') {
      const elapsed = hiddenAt !== null ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      const { isAuthenticated } = useCloudSyncStore.getState();
      if (
        elapsed >= VISIBILITY_HYDRATE_STALE_MS &&
        isAuthenticated &&
        !isHydratingFromCloud.current &&
        !isPushing.current
      ) {
        if (hasPendingCloudWrites()) {
          void flushPendingPushThenHydrate();
        } else {
          void hydrateNow();
        }
      }
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', handleStorage);
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  return () => {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('storage', handleStorage);
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  };
}

/** Test helper: reset module singletons. */
export function __resetAutoCloudSyncForTests() {
  cancelPendingPush();
  isHydratingFromCloud.current = false;
  isPushing.current = false;
  pendingRepush = false;
  hasHydratedThisSession = false;
  mutatedDuringHydration = false;
  mutatedBeforeHydration = false;
  lastFailedOp = null;
  activeSessionUserId = null;
  pendingDirtySlices.clear();
  resetKnownHydratedManagerIds();
  clearPendingExplicitDeletes();
  useCloudSyncStore.setState({ status: 'local_only', lastSyncedAt: null, error: null, isAuthenticated: false });
}

/**
 * Global automatic cross-device cloud sync. Mount exactly once (AuthHydrator).
 * - INITIAL_SESSION / SIGNED_IN: hydrate Zustand from Supabase, record lastSyncedAt.
 * - Portfolio mutations (when authenticated): debounced 1500ms migrateToCloud.
 * - SIGNED_OUT: reset to demo data and clear sync keys (DBSYNC-02 contamination guard).
 */
export function useAutoCloudSync() {
  // 1. Outbound mutation listener
  useEffect(() => {
    const unsubscribe = startPortfolioMutationListener();
    return () => {
      unsubscribe();
      cancelPendingPush();
    };
  }, []);

  // 2. Multi-tab localStorage & stale-tab visibility rehydration
  useEffect(() => {
    return startMultiTabSyncListeners();
  }, []);

  // 3. Auth lifecycle (kept last so its cleanup is the final effect cleanup)
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        markSignedOut();
        resetAnalyticsSession();
        syncAnalyticsStorageMode('local_only');
        try {
          resetPortfolioToDemoSilently();
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('last_sync_user_id');
            localStorage.removeItem('cloud_sync_completed');
            localStorage.removeItem('cloud_sync_timestamp');
            localStorage.removeItem('sa_prop_hub_feedback_log');
          }
        } catch (err) {
          console.error('useAutoCloudSync: Failed to reset state on sign out', err);
        }
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/settings')) {
          window.location.href = `/settings${window.location.hash || '#recovery'}`;
        }
        return;
      }

      if (session?.user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
        let lastSyncUserId: string | null = null;
        if (typeof localStorage !== 'undefined') {
          try {
            lastSyncUserId = localStorage.getItem('last_sync_user_id');
          } catch {
            // Non-blocking
          }
        }
        const isCrossUserSwitch = Boolean(
          (activeSessionUserId && activeSessionUserId !== session.user.id) ||
          (lastSyncUserId && lastSyncUserId !== session.user.id)
        );
        if (isCrossUserSwitch) {
          cancelPendingPush();
          isPushing.current = false;
          pendingRepush = false;
          hasHydratedThisSession = false;
          mutatedBeforeHydration = false;
          mutatedDuringHydration = false;
          lastFailedOp = null;
          pendingDirtySlices.clear();
          clearPendingExplicitDeletes();
          resetKnownHydratedManagerIds();
          useManagedRentalsStore.getState().resetManagedPortfolio();
  useAccountantWorkbenchStore.getState().resetAccountantWorkbench();
          resetPortfolioToDemoSilently();
        }
        activeSessionUserId = session.user.id;

        identifyAnalyticsUser(session.user.id);
        syncAnalyticsStorageMode('cloud_synced');

        if (typeof localStorage !== 'undefined') {
          try {
            const signupKey = `ph_signup_tracked_${session.user.id}`;
            const isAlreadyTracked = localStorage.getItem(signupKey);
            const userCreatedAtMs = session.user.created_at
              ? new Date(session.user.created_at).getTime()
              : 0;
            const isRecentCreation =
              userCreatedAtMs > 0 && Date.now() - userCreatedAtMs < 60000;

            if (!isAlreadyTracked && isRecentCreation) {
              const provider =
                session.user.app_metadata?.provider ||
                session.user.app_metadata?.providers?.[0] ||
                'google';
              trackPrivacySafeEvent('account_created', {
                method: provider,
                requires_verification: false,
              });
              localStorage.setItem(signupKey, 'true');
            }
          } catch (err) {
            console.warn('useAutoCloudSync: localStorage signup tracking skipped:', err);
          }
        }

        if (isHydratingFromCloud.current && !isCrossUserSwitch) return;
        await hydrateNow({ forceFresh: isCrossUserSwitch });
        // Non-blocking mandate, commission invoice & accountant metadata hydration on session startup
        if (session.access_token) {
          const managedStore = useManagedRentalsStore.getState();
          const accountantStore = useAccountantWorkbenchStore.getState();
          void Promise.all([
            managedStore.fetchOwnerMandates(session.access_token),
            managedStore.fetchManagedPortfolio(session.access_token),
            managedStore.fetchOwnerActivity(session.access_token),
            managedStore.fetchManagerCommissionInvoices(session.access_token),
            accountantStore.fetchIncomingEngagements(session.access_token),
            accountantStore.fetchOwnerAccountantSummary(session.access_token),
          ]).catch(() => {
            // Non-blocking
          });
        }
        return;
      }

      if (event === 'INITIAL_SESSION' && !session?.user) {
        markSignedOut();
        syncAnalyticsStorageMode('local_only');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);
}

export default useAutoCloudSync;
