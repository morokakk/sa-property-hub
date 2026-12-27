import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  useCloudSyncStore,
  hydrateNow,
  pushNow,
  schedulePush,
  retrySync,
  markSignedOut,
  cancelPendingPush,
  hasPendingCloudWrites,
  flushPendingPushThenHydrate,
  resetPortfolioToDemoSilently,
  isHydratingFromCloud,
  isPushing,
  __resetAutoCloudSyncForTests,
  SYNC_DEBOUNCE_MS,
  VISIBILITY_HYDRATE_STALE_MS,
  SYNCED_SLICE_KEYS,
  startPortfolioMutationListener,
  startMultiTabSyncListeners,
} from '../useAutoCloudSync';
import { PORTFOLIO_STORAGE_KEY } from '@/lib/store/persistence/portfolioMigrations';
import { hydrateFromCloud } from '@/lib/db/hydrateFromCloud';
import { migrateToCloud } from '@/lib/db/migrateToCloud';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
    },
  },
}));

vi.mock('@/lib/db/hydrateFromCloud', () => ({
  hydrateFromCloud: vi.fn(),
  isApplyingCloudSnapshot: { current: false },
}));

vi.mock('@/lib/db/migrateToCloud', () => ({
  migrateToCloud: vi.fn(),
}));

describe('useAutoCloudSync & useCloudSyncStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    __resetAutoCloudSyncForTests();
  });

  afterEach(() => {
    cancelPendingPush();
    vi.useRealTimers();
  });

  it('initializes in local_only status', () => {
    const state = useCloudSyncStore.getState();
    expect(state.status).toBe('local_only');
    expect(state.isAuthenticated).toBe(false);
    expect(state.lastSyncedAt).toBeNull();
  });

  it('hydrates from cloud and sets synced status with lastSyncedAt timestamp', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({
      success: true,
      hydrated: true,
    });

    await hydrateNow();

    const state = useCloudSyncStore.getState();
    expect(state.status).toBe('synced');
    expect(state.isAuthenticated).toBe(true);
    expect(state.lastSyncedAt).not.toBeNull();
    expect(state.error).toBeNull();
    expect(isHydratingFromCloud.current).toBe(false);
  });

  it('transitions to error status if cloud hydration fails', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({
      success: false,
      hydrated: false,
      error: 'Network timeout',
    });

    await hydrateNow();

    const state = useCloudSyncStore.getState();
    expect(state.status).toBe('error');
    expect(state.error).toBe('Network timeout');
  });

  it('debounces outbound migrateToCloud by 1500ms after user mutation', async () => {
    // 1. Initial hydration to authenticate and mark hydrated
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({
      success: true,
      hydrated: true,
    });
    await hydrateNow();

    vi.mocked(migrateToCloud).mockResolvedValueOnce({
      success: true,
      counts: {
        profile: 1,
        properties: 1,
        flips: 0,
        developments: 0,
        boqItems: 0,
        fundingSources: 0,
        opportunities: 0,
        tasks: 0,
        suppliers: 0,
      },
    });

    // 2. Schedule push
    schedulePush();
    expect(migrateToCloud).not.toHaveBeenCalled();

    // Advance by 1000ms - should not have fired yet
    vi.advanceTimersByTime(1000);
    expect(migrateToCloud).not.toHaveBeenCalled();

    // Advance the remaining 500ms (total 1500ms)
    await vi.advanceTimersByTimeAsync(500);
    expect(migrateToCloud).toHaveBeenCalledTimes(1);

    const state = useCloudSyncStore.getState();
    expect(state.status).toBe('synced');
  });

  it('prevents outbound push when isHydratingFromCloud is true', async () => {
    useCloudSyncStore.setState({ isAuthenticated: true });
    isHydratingFromCloud.current = true;

    schedulePush();
    vi.advanceTimersByTime(SYNC_DEBOUNCE_MS + 200);

    expect(migrateToCloud).not.toHaveBeenCalled();
    isHydratingFromCloud.current = false;
  });

  it('allows retrySync() when a push fails', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
    await hydrateNow();

    vi.mocked(migrateToCloud).mockResolvedValueOnce({
      success: false,
      counts: {} as any,
      error: 'Server unavailable',
    });

    await pushNow();
    expect(useCloudSyncStore.getState().status).toBe('error');

    // Retry push
    vi.mocked(migrateToCloud).mockResolvedValueOnce({
      success: true,
      counts: { profile: 1 } as any,
    });

    await retrySync();
    expect(useCloudSyncStore.getState().status).toBe('synced');
    expect(useCloudSyncStore.getState().error).toBeNull();
  });

  it('resets to local_only when markSignedOut is called', () => {
    useCloudSyncStore.setState({
      status: 'synced',
      isAuthenticated: true,
      lastSyncedAt: '2026-11-01T10:00:00Z',
    });

    markSignedOut();

    const state = useCloudSyncStore.getState();
    expect(state.status).toBe('local_only');
    expect(state.isAuthenticated).toBe(false);
    expect(state.lastSyncedAt).toBeNull();
  });

  it('coalesces overlapping pushNow() calls via single-flight mutex into at most 1 trailing push', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
    await hydrateNow();

    let resolveFirstPush!: (value: any) => void;
    const firstPushPromise = new Promise((resolve) => {
      resolveFirstPush = resolve;
    });

    vi.mocked(migrateToCloud)
      .mockImplementationOnce(() => firstPushPromise as any)
      .mockResolvedValueOnce({ success: true, counts: { profile: 1 } as any });

    const p1 = pushNow();
    expect(isPushing.current).toBe(true);
    expect(migrateToCloud).toHaveBeenCalledTimes(1);

    // Overlapping pushes while p1 is still in flight
    await pushNow();
    await pushNow();
    expect(migrateToCloud).toHaveBeenCalledTimes(1);

    resolveFirstPush({ success: true, counts: { profile: 1 } });
    await p1;

    expect(migrateToCloud).toHaveBeenCalledTimes(2);
    expect(isPushing.current).toBe(false);
    expect(useCloudSyncStore.getState().status).toBe('synced');
  });

  it('rehydrates on cross-tab storage events and only hydrates on visibilitychange after 30s idle', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValue({ success: true, hydrated: true });
    await hydrateNow();
    vi.mocked(hydrateFromCloud).mockClear();

    const windowListeners: Record<string, (e: any) => void> = {};
    const docListeners: Record<string, () => void> = {};
    const mockDoc = {
      visibilityState: 'visible',
      addEventListener: vi.fn((evt: string, fn: () => void) => {
        docListeners[evt] = fn;
      }),
      removeEventListener: vi.fn((evt: string) => {
        delete docListeners[evt];
      }),
    };

    vi.stubGlobal('window', {
      addEventListener: vi.fn((evt: string, fn: (e: any) => void) => {
        windowListeners[evt] = fn;
      }),
      removeEventListener: vi.fn((evt: string) => {
        delete windowListeners[evt];
      }),
    });
    vi.stubGlobal('document', mockDoc);

    const rehydrateSpy = vi
      .spyOn(usePortfolioStore.persist, 'rehydrate')
      .mockResolvedValue(undefined);

    const cleanup = startMultiTabSyncListeners();

    try {
      // Unrelated storage key ignored
      windowListeners.storage({ key: 'unrelated_key' });
      expect(rehydrateSpy).not.toHaveBeenCalled();

      // Portfolio storage key triggers rehydrate when idle
      windowListeners.storage({ key: PORTFOLIO_STORAGE_KEY });
      expect(rehydrateSpy).toHaveBeenCalledTimes(1);

      // Skips rehydrate while pushing
      isPushing.current = true;
      windowListeners.storage({ key: PORTFOLIO_STORAGE_KEY });
      expect(rehydrateSpy).toHaveBeenCalledTimes(1);
      isPushing.current = false;

      // Short tab switch (< 30s) does NOT hydrate
      mockDoc.visibilityState = 'hidden';
      docListeners.visibilitychange();
      vi.advanceTimersByTime(10_000);
      mockDoc.visibilityState = 'visible';
      docListeners.visibilitychange();
      expect(hydrateFromCloud).not.toHaveBeenCalled();

      // Pending debounce timer flushes push first and skips visibility hydration if push fails
      vi.mocked(migrateToCloud).mockResolvedValueOnce({
        success: false,
        counts: {} as any,
        error: 'Push failed',
      });
      mockDoc.visibilityState = 'hidden';
      docListeners.visibilitychange();
      vi.advanceTimersByTime(VISIBILITY_HYDRATE_STALE_MS);
      schedulePush();
      mockDoc.visibilityState = 'visible';
      docListeners.visibilitychange();
      await Promise.resolve();
      await Promise.resolve();
      expect(hydrateFromCloud).not.toHaveBeenCalled();
      cancelPendingPush();

      // Stale tab switch (>= 30s) when idle hydrates
      mockDoc.visibilityState = 'hidden';
      docListeners.visibilitychange();
      vi.advanceTimersByTime(VISIBILITY_HYDRATE_STALE_MS);
      mockDoc.visibilityState = 'visible';
      docListeners.visibilitychange();
      expect(hydrateFromCloud).toHaveBeenCalledTimes(1);
    } finally {
      cleanup();
      rehydrateSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('watches proposalOverridesByDealId in SYNCED_SLICE_KEYS and debounces push on override edit', async () => {
    expect(SYNCED_SLICE_KEYS).toContain('proposalOverridesByDealId');

    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
    await hydrateNow();

    vi.mocked(migrateToCloud).mockResolvedValueOnce({
      success: true,
      counts: {
        profile: 1,
        properties: 0,
        flips: 0,
        developments: 0,
        boqItems: 0,
        fundingSources: 0,
        opportunities: 0,
        tasks: 0,
        suppliers: 0,
      },
    });

    const unsub = startPortfolioMutationListener();
    try {
      usePortfolioStore.getState().setProposalCopyOverride('deal-sync-1', {
        executiveSummary: 'Synced executive copy',
      });
      await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);
      expect(migrateToCloud).toHaveBeenCalledTimes(1);
    } finally {
      unsub();
    }
  });

  it('passes dirtySlices containing only mutated non-rental slices to migrateToCloud, and omits dirtySlices on manual full pushNow()', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
    await hydrateNow();

    vi.mocked(migrateToCloud).mockResolvedValue({
      success: true,
      counts: {
        profile: 0,
        properties: 0,
        flips: 1,
        developments: 0,
        boqItems: 0,
        fundingSources: 0,
        opportunities: 0,
        tasks: 0,
        suppliers: 0,
      },
    });

    const unsub = startPortfolioMutationListener();
    try {
      // Mutate only flips slice (leaving rentals untouched)
      const currentFlips = usePortfolioStore.getState().flips;
      usePortfolioStore.setState({ flips: [...currentFlips] });

      await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);
      expect(migrateToCloud).toHaveBeenCalledTimes(1);
      const firstCallArg = vi.mocked(migrateToCloud).mock.calls[0]?.[0];
      expect(firstCallArg?.dirtySlices).toBeInstanceOf(Set);
      expect(firstCallArg?.dirtySlices?.has('flips')).toBe(true);
      expect(firstCallArg?.dirtySlices?.has('rentals')).toBe(false);

      // Manual pushNow() with no pending dirty mutations omits dirtySlices (full sync)
      vi.mocked(migrateToCloud).mockClear();
      await pushNow();
      expect(migrateToCloud).toHaveBeenCalledTimes(1);
      const manualCallArg = vi.mocked(migrateToCloud).mock.calls[0]?.[0];
      expect(manualCallArg?.dirtySlices).toBeUndefined();
    } finally {
      unsub();
    }
  });

  it('flushPendingPushThenHydrate flushes pending dirty edits before hydrating, and aborts hydrate if flush fails', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValue({ success: true, hydrated: true });
    await hydrateNow();
    vi.mocked(hydrateFromCloud).mockClear();

    const unsub = startPortfolioMutationListener();
    try {
      // 1. Mutate rentals so a debounced push is pending
      const currentRentals = usePortfolioStore.getState().rentals;
      usePortfolioStore.setState({ rentals: [...currentRentals] });
      expect(hasPendingCloudWrites()).toBe(true);

      // 2. If push fails, flushPendingPushThenHydrate MUST NOT call hydrateFromCloud
      vi.mocked(migrateToCloud).mockResolvedValueOnce({
        success: false,
        counts: {} as any,
        error: 'Network offline',
      });

      const failedRes = await flushPendingPushThenHydrate();
      expect(failedRes.success).toBe(false);
      expect(failedRes.hydrated).toBe(false);
      expect(failedRes.error).toContain('Network offline');
      expect(hydrateFromCloud).not.toHaveBeenCalled();
      expect(hasPendingCloudWrites()).toBe(true);

      // 3. When push succeeds, flushPendingPushThenHydrate pushes FIRST, then calls hydrateFromCloud
      const callOrder: string[] = [];
      vi.mocked(migrateToCloud).mockImplementationOnce(async () => {
        callOrder.push('push');
        return { success: true, counts: { properties: 1 } as any };
      });
      vi.mocked(hydrateFromCloud).mockImplementationOnce(async () => {
        callOrder.push('hydrate');
        return { success: true, hydrated: true };
      });

      const okRes = await flushPendingPushThenHydrate();
      expect(okRes.success).toBe(true);
      expect(okRes.hydrated).toBe(true);
      expect(okRes.flushedPending).toBe(true);
      expect(callOrder).toEqual(['push', 'hydrate']);
      expect(hasPendingCloudWrites()).toBe(false);
    } finally {
      unsub();
    }
  });

  it('preserves and flushes mutations made before initial hydration completes', async () => {
    const unsub = startPortfolioMutationListener();
    try {
      // Simulate user editing rentals BEFORE initial hydration has completed (!hasHydratedThisSession)
      const currentRentals = usePortfolioStore.getState().rentals;
      usePortfolioStore.setState({ rentals: [...currentRentals] });
      expect(hasPendingCloudWrites()).toBe(true);

      // Initial hydration runs: shouldSkipApply must return true so cloud does not overwrite the local edit
      let skipApplyResult = false;
      vi.mocked(hydrateFromCloud).mockImplementationOnce(async (opts) => {
        skipApplyResult = Boolean(opts?.shouldSkipApply?.());
        return { success: true, hydrated: false };
      });

      vi.mocked(migrateToCloud).mockResolvedValueOnce({
        success: true,
        counts: { properties: 1 } as any,
      });

      await hydrateNow();
      expect(skipApplyResult).toBe(true);

      // Debounced push is scheduled automatically for the queued 'rentals' slice
      await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);
      expect(migrateToCloud).toHaveBeenCalledTimes(1);
      const pushArg = vi.mocked(migrateToCloud).mock.calls[0]?.[0];
      expect(pushArg?.dirtySlices?.has('rentals')).toBe(true);
      expect(useCloudSyncStore.getState().status).toBe('synced');
    } finally {
      unsub();
    }
  });

  it('clears dirty writes and re-hydrates from cloud when migrateToCloud returns CLOUD_PORTFOLIO_EXISTS', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
    await hydrateNow();

    const unsub = startPortfolioMutationListener();
    try {
      // Mark portfolio dirty to simulate a queued push of stock demo data
      usePortfolioStore.setState({ rentals: [...usePortfolioStore.getState().rentals] });
      expect(hasPendingCloudWrites()).toBe(true);

      vi.mocked(migrateToCloud).mockResolvedValueOnce({
        success: false,
        counts: {} as any,
        error: 'CLOUD_PORTFOLIO_EXISTS: Cannot overwrite cloud portfolio with default demo data.',
      });
      vi.mocked(hydrateFromCloud).mockResolvedValueOnce({
        success: true,
        hydrated: true,
      });

      await pushNow();

      expect(migrateToCloud).toHaveBeenCalledTimes(1);
      expect(hydrateFromCloud).toHaveBeenCalledTimes(2);
      expect(hasPendingCloudWrites()).toBe(false);
      expect(useCloudSyncStore.getState().status).toBe('synced');
      expect(useCloudSyncStore.getState().error).toBeNull();
    } finally {
      unsub();
    }
  });

  it('retries hydrateNow (not pushNow) if recovery hydration fails after CLOUD_PORTFOLIO_EXISTS', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
    await hydrateNow();

    const unsub = startPortfolioMutationListener();
    try {
      usePortfolioStore.setState({ rentals: [...usePortfolioStore.getState().rentals] });

      vi.mocked(migrateToCloud).mockResolvedValueOnce({
        success: false,
        counts: {} as any,
        error: 'CLOUD_PORTFOLIO_EXISTS: Cannot overwrite cloud portfolio with default demo data.',
      });
      vi.mocked(hydrateFromCloud).mockResolvedValueOnce({
        success: false,
        hydrated: false,
        error: 'Temporary network error during recovery',
      });

      await pushNow();

      expect(hasPendingCloudWrites()).toBe(false);
      expect(useCloudSyncStore.getState().status).toBe('error');
      expect(useCloudSyncStore.getState().error).toBe('Temporary network error during recovery');

      // Retrying must re-attempt hydrateFromCloud, never looping migrateToCloud
      vi.mocked(hydrateFromCloud).mockResolvedValueOnce({
        success: true,
        hydrated: true,
      });

      await retrySync();

      expect(migrateToCloud).toHaveBeenCalledTimes(1);
      expect(hydrateFromCloud).toHaveBeenCalledTimes(3);
      expect(useCloudSyncStore.getState().status).toBe('synced');
      expect(useCloudSyncStore.getState().error).toBeNull();
    } finally {
      unsub();
    }
  });

  it('clears pendingExplicitDeletes on markSignedOut and suppresses mutation tracking during resetPortfolioToDemoSilently (P1-05)', async () => {
    const unsub = startPortfolioMutationListener();
    try {
      const initialTasks = usePortfolioStore.getState().tasks;
      usePortfolioStore.setState({ tasks: [initialTasks[0]] });
      usePortfolioStore.setState({ tasks: [] });
      expect(hasPendingCloudWrites()).toBe(true);

      markSignedOut();
      expect(hasPendingCloudWrites()).toBe(false);

      resetPortfolioToDemoSilently();
      expect(hasPendingCloudWrites()).toBe(false);

      let skipApplyArg = false;
      vi.mocked(hydrateFromCloud).mockImplementationOnce(async (opts) => {
        skipApplyArg = Boolean(opts?.shouldSkipApply?.());
        return { success: true, hydrated: true };
      });
      await hydrateNow();
      expect(skipApplyArg).toBe(false);
    } finally {
      unsub();
    }
  });

  it('does not re-push stale local edits when hydrateFromCloud reports crossUserPurged (P0-01)', async () => {
    const unsub = startPortfolioMutationListener();
    try {
      usePortfolioStore.setState({ rentals: [...usePortfolioStore.getState().rentals] });
      expect(hasPendingCloudWrites()).toBe(true);

      vi.mocked(hydrateFromCloud).mockResolvedValueOnce({
        success: true,
        hydrated: true,
        crossUserPurged: true,
      });

      await hydrateNow({ forceFresh: true });
      await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS + 200);

      expect(migrateToCloud).not.toHaveBeenCalled();
      expect(hasPendingCloudWrites()).toBe(false);
      expect(useCloudSyncStore.getState().status).toBe('synced');
    } finally {
      unsub();
    }
  });

  it('records explicitDeletes.boq_items when deleting the last BOQ item across all flips (P1-07)', async () => {
    vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
    await hydrateNow();

    vi.mocked(migrateToCloud).mockResolvedValueOnce({
      success: true,
      counts: { flips: 1, boqItems: 0 } as any,
    });

    const unsub = startPortfolioMutationListener();
    try {
      const baseFlip = usePortfolioStore.getState().flips[0];
      usePortfolioStore.setState({
        flips: [
          {
            ...baseFlip,
            boq: [
              {
                id: 'boq-only-one',
                category: 'Electrical & Lighting',
                itemDescription: 'Single remaining line item',
                unit: 'item',
                quantity: 1,
                baselineUnitCostZAR: 1000,
                baselineTotalZAR: 1000,
                actualCostZAR: 1000,
                varianceZAR: 0,
                supplierOrContractor: 'Test',
                status: 'Not Started',
              },
            ],
          },
        ],
      });
      await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);
      vi.mocked(migrateToCloud).mockClear();

      vi.mocked(migrateToCloud).mockResolvedValueOnce({
        success: true,
        counts: { flips: 1, boqItems: 0 } as any,
      });

      // Now delete the last remaining BOQ item across all flips (1 -> 0)
      const currentFlip = usePortfolioStore.getState().flips[0];
      usePortfolioStore.setState({
        flips: [{ ...currentFlip, boq: [] }],
      });
      await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);

      expect(migrateToCloud).toHaveBeenCalledTimes(1);
      const arg = vi.mocked(migrateToCloud).mock.calls[0]?.[0];
      expect(arg?.explicitDeletes?.boq_items).toEqual(['boq-only-one']);
    } finally {
      unsub();
    }
  });
});
