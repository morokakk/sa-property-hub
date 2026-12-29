'use client';

import { create } from 'zustand';
import type {
  AccountantActivityItem,
  AccountantClientSnapshot,
  AccountantEngagement,
  IncomingAccountantEngagement,
} from '@/types/accountant';
import {
  fetchAccountantClientPortfolio,
  listAccountantActivity,
  listIncomingAccountantEngagements,
  listOwnerAccountantEngagements,
} from '@/app/actions/accountantEngagements';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { syncAccountantExpiryTasks } from '@/lib/store/utils/taskSync';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { isStockDemoState } from '@/lib/db/migrateToCloud';

// Monotonic guards preventing stale async responses from resurrecting data after
// sign-out / cross-user switches (P0-3) or rapid client-entity switching (P1-2).
let storeResetEpoch = 0;
let clientLoadSeq = 0;

function countUnreadOwnerQueries(items: AccountantActivityItem[]): number {
  let count = 0;
  for (const item of items) {
    if (item.kind === 'query' && item.status === 'needs_owner') {
      count += 1;
    }
  }
  return count;
}

export interface AccountantWorkbenchStoreState {
  incomingEngagements: IncomingAccountantEngagement[];
  ownerEngagements: AccountantEngagement[];
  ownerActivity: AccountantActivityItem[];
  unreadQueryCount: number;
  activeEngagementId: string | null;
  clientSnapshot: AccountantClientSnapshot | null;
  clientQueries: AccountantActivityItem[];
  isLoading: boolean;
  isLoadingClient: boolean;
  error: string | null;
  lastFetchedAt: string | null;
  fetchIncomingEngagements: (accessToken: string) => Promise<void>;
  fetchOwnerAccountantSummary: (accessToken: string) => Promise<void>;
  loadClientPortfolio: (accessToken: string, engagementId: string) => Promise<void>;
  refreshClientQueries: (accessToken: string, engagementId: string) => Promise<void>;
  resetAccountantWorkbench: () => void;
}

const INITIAL_ACCOUNTANT_STATE = {
  incomingEngagements: [] as IncomingAccountantEngagement[],
  ownerEngagements: [] as AccountantEngagement[],
  ownerActivity: [] as AccountantActivityItem[],
  unreadQueryCount: 0,
  activeEngagementId: null as string | null,
  clientSnapshot: null as AccountantClientSnapshot | null,
  clientQueries: [] as AccountantActivityItem[],
  isLoading: false,
  isLoadingClient: false,
  error: null as string | null,
  lastFetchedAt: null as string | null,
};

/**
 * Standalone, non-persisted, cloud-only Zustand store for the Dedicated Accountant Workbench.
 * Intentionally isolated from `usePortfolioStore`, `useManagedRentalsStore`, and
 * `sa_property_portfolio_hub_v1` so:
 *  - Client financial books never touch `localStorage`
 *  - Multi-hat users keep Owner, Manager, and Accountant state cleanly separated
 *  - Sign-out and cross-user switches wipe all client data immediately
 */
export const useAccountantWorkbenchStore = create<AccountantWorkbenchStoreState>((set, get) => ({
  ...INITIAL_ACCOUNTANT_STATE,

  fetchIncomingEngagements: async (accessToken: string) => {
    const epoch = storeResetEpoch;
    set({ isLoading: true, error: null });
    try {
      const res = await listIncomingAccountantEngagements(accessToken);
      if (epoch !== storeResetEpoch) return;
      if (!res.success) {
        set({
          isLoading: false,
          error: res.error || 'Failed to load incoming accountant engagements.',
        });
        return;
      }
      set({
        incomingEngagements: res.engagements,
        isLoading: false,
        error: null,
        lastFetchedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      if (epoch !== storeResetEpoch) return;
      set({
        isLoading: false,
        error: err?.message || 'Failed to load incoming accountant engagements.',
      });
    }
  },

  fetchOwnerAccountantSummary: async (accessToken: string) => {
    const epoch = storeResetEpoch;
    set({ isLoading: true, error: null });
    try {
      const [engRes, actRes] = await Promise.all([
        listOwnerAccountantEngagements(accessToken),
        listAccountantActivity({ role: 'owner', accessToken }),
      ]);
      if (epoch !== storeResetEpoch) return;

      const nextError = !engRes.success
        ? engRes.error || 'Failed to load accountant engagements.'
        : !actRes.success
          ? actRes.error || 'Failed to load accountant activity.'
          : null;

      set((state) => {
        const nextActivity = actRes.success ? actRes.items : state.ownerActivity;
        return {
          ownerEngagements: engRes.success ? engRes.engagements : state.ownerEngagements,
          ownerActivity: nextActivity,
          unreadQueryCount: countUnreadOwnerQueries(nextActivity),
          isLoading: false,
          error: nextError,
          lastFetchedAt:
            engRes.success || actRes.success ? new Date().toISOString() : state.lastFetchedAt,
        };
      });

      // Sync optional 30-day expiring accountant engagement alerts only for authenticated
      // non-demo sessions so we never poison isStockDemoState or trigger spurious cloud pushes.
      if (engRes.success && useCloudSyncStore.getState().isAuthenticated) {
        const portfolioState = usePortfolioStore.getState();
        if (!isStockDemoState(portfolioState)) {
          const nextTasks = syncAccountantExpiryTasks(portfolioState.tasks, engRes.engagements);
          if (nextTasks !== portfolioState.tasks) {
            usePortfolioStore.setState({ tasks: nextTasks });
          }
        }
      }
    } catch (err: any) {
      if (epoch !== storeResetEpoch) return;
      set({
        isLoading: false,
        error: err?.message || 'Failed to load accountant summary.',
      });
    }
  },

  loadClientPortfolio: async (accessToken: string, engagementId: string) => {
    const epoch = storeResetEpoch;
    const seq = ++clientLoadSeq;
    set({ isLoadingClient: true, activeEngagementId: engagementId, error: null });
    try {
      const [snapRes, actRes] = await Promise.all([
        fetchAccountantClientPortfolio(accessToken, engagementId),
        listAccountantActivity({ role: 'accountant', engagementId, accessToken }),
      ]);
      if (epoch !== storeResetEpoch || seq !== clientLoadSeq) return;

      if (!snapRes.success || !snapRes.snapshot) {
        set({
          isLoadingClient: false,
          clientSnapshot: null,
          error: snapRes.error || 'Failed to load client financial snapshot.',
        });
        return;
      }

      const queries = actRes.success
        ? actRes.items.filter((item) => item.kind === 'query')
        : [];

      set({
        activeEngagementId: engagementId,
        clientSnapshot: snapRes.snapshot,
        clientQueries: queries,
        isLoadingClient: false,
        error: null,
        lastFetchedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      if (epoch !== storeResetEpoch || seq !== clientLoadSeq) return;
      set({
        isLoadingClient: false,
        clientSnapshot: null,
        error: err?.message || 'Failed to load client financial snapshot.',
      });
    }
  },

  refreshClientQueries: async (accessToken: string, engagementId: string) => {
    const epoch = storeResetEpoch;
    try {
      const res = await listAccountantActivity({ role: 'accountant', engagementId, accessToken });
      if (epoch !== storeResetEpoch || get().activeEngagementId !== engagementId) return;
      if (!res.success) return;
      set({
        clientQueries: res.items.filter((item) => item.kind === 'query'),
      });
    } catch {
      // Non-blocking refresh
    }
  },

  resetAccountantWorkbench: () => {
    storeResetEpoch += 1;
    clientLoadSeq += 1;
    set({ ...INITIAL_ACCOUNTANT_STATE });
  },
}));
