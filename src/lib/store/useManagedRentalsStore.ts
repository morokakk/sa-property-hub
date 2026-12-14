'use client';

import { create } from 'zustand';
import type { ManagedRentalProperty, PropertyMandate } from '@/types/mandates';
import {
  fetchManagedProperties,
  listIncomingMandates,
  listOwnerMandates,
} from '@/app/actions/propertyMandates';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { syncMandateExpiryTasks } from '@/lib/store/utils/taskSync';

export interface ManagedRentalsStoreState {
  managedRentals: ManagedRentalProperty[];
  incomingMandates: PropertyMandate[];
  ownerMandates: PropertyMandate[];
  isLoading: boolean;
  error: string | null;
  lastFetchedAt: string | null;
  fetchManagedPortfolio: (accessToken: string) => Promise<void>;
  fetchOwnerMandates: (accessToken: string, propertyId?: string) => Promise<void>;
  resetManagedPortfolio: () => void;
}

const INITIAL_MANAGED_STATE = {
  managedRentals: [] as ManagedRentalProperty[],
  incomingMandates: [] as PropertyMandate[],
  ownerMandates: [] as PropertyMandate[],
  isLoading: false,
  error: null as string | null,
  lastFetchedAt: null as string | null,
};

/**
 * Non-persisted, cloud-only store for delegated Property Manager portfolios and mandates.
 * Intentionally isolated from `usePortfolioStore` and `sa_property_portfolio_hub_v1` so:
 *  - Client tenant PII never touches `localStorage`
 *  - Managed properties never contaminate owner Net Equity, Tax, or BRRRR selectors
 *  - Mutations never trigger `useAutoCloudSync` / `migrateToCloud`
 */
export const useManagedRentalsStore = create<ManagedRentalsStoreState>((set) => ({
  ...INITIAL_MANAGED_STATE,

  fetchManagedPortfolio: async (accessToken: string) => {
    set({ isLoading: true, error: null });
    try {
      const [propsRes, mandatesRes] = await Promise.all([
        fetchManagedProperties(accessToken),
        listIncomingMandates(accessToken),
      ]);

      if (!propsRes.success) {
        set({
          isLoading: false,
          error: propsRes.error || 'Failed to load managed properties.',
        });
        return;
      }

      if (!mandatesRes.success) {
        set({
          managedRentals: propsRes.properties,
          isLoading: false,
          error: mandatesRes.error || 'Failed to load incoming mandates.',
          lastFetchedAt: new Date().toISOString(),
        });
        return;
      }

      set({
        managedRentals: propsRes.properties,
        incomingMandates: mandatesRes.mandates,
        isLoading: false,
        error: null,
        lastFetchedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to load managed portfolio.',
      });
    }
  },

  fetchOwnerMandates: async (accessToken: string, propertyId?: string) => {
    set({ isLoading: true, error: null });
    try {
      const res = await listOwnerMandates(accessToken, propertyId);
      if (!res.success) {
        set({
          isLoading: false,
          error: res.error || 'Failed to load owner mandates.',
        });
        return;
      }
      set({
        ownerMandates: res.mandates,
        isLoading: false,
        error: null,
        lastFetchedAt: new Date().toISOString(),
      });
      // Sync 30-day Expiring Mandate alerts into owner tasks only when tasks actually change
      if (!propertyId) {
        const portfolioState = usePortfolioStore.getState();
        const nextTasks = syncMandateExpiryTasks(
          portfolioState.tasks,
          res.mandates,
          portfolioState.rentals
        );
        if (nextTasks !== portfolioState.tasks) {
          usePortfolioStore.setState({ tasks: nextTasks });
        }
      }
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to load owner mandates.',
      });
    }
  },

  resetManagedPortfolio: () => {
    set({ ...INITIAL_MANAGED_STATE });
  },
}));
