'use client';

import { create } from 'zustand';
import type { MaintenanceLog, MeterReading, TenantPaymentRecord } from '@/types';
import type {
  ManagedRentalProperty,
  MandateNotificationItem,
  PropertyMandate,
} from '@/types/mandates';
import {
  fetchManagedProperties,
  listIncomingMandates,
  listOwnerMandates,
} from '@/app/actions/propertyMandates';
import {
  listOwnerMandateActivity,
  markMandateNotificationsRead,
} from '@/app/actions/managedPropertyWrites';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { syncMandateExpiryTasks } from '@/lib/store/utils/taskSync';

function countUnreadEscalations(items: MandateNotificationItem[]): number {
  return items.filter((item) => item.kind === 'owner_alert' && item.status === 'open').length;
}

export interface ManagedRentalsStoreState {
  managedRentals: ManagedRentalProperty[];
  incomingMandates: PropertyMandate[];
  ownerMandates: PropertyMandate[];
  ownerActivity: MandateNotificationItem[];
  unreadEscalationCount: number;
  isLoading: boolean;
  isLoadingActivity: boolean;
  error: string | null;
  lastFetchedAt: string | null;
  fetchManagedPortfolio: (accessToken: string) => Promise<void>;
  fetchOwnerMandates: (accessToken: string, propertyId?: string) => Promise<void>;
  fetchOwnerActivity: (accessToken: string) => Promise<void>;
  acknowledgeOwnerAlerts: (ids: string[], accessToken: string) => Promise<{ success: boolean; error?: string }>;
  appendManagedMaintenanceLog: (propertyId: string, log: MaintenanceLog) => void;
  appendManagedMeterReading: (propertyId: string, reading: MeterReading) => void;
  appendManagedPaymentRecord: (propertyId: string, payment: TenantPaymentRecord) => void;
  resetManagedPortfolio: () => void;
}

const INITIAL_MANAGED_STATE = {
  managedRentals: [] as ManagedRentalProperty[],
  incomingMandates: [] as PropertyMandate[],
  ownerMandates: [] as PropertyMandate[],
  ownerActivity: [] as MandateNotificationItem[],
  unreadEscalationCount: 0,
  isLoading: false,
  isLoadingActivity: false,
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

      const nextError = !propsRes.success
        ? propsRes.error || 'Failed to load managed properties.'
        : !mandatesRes.success
          ? mandatesRes.error || 'Failed to load incoming mandates.'
          : null;

      set((state) => ({
        managedRentals: propsRes.success ? propsRes.properties : state.managedRentals,
        incomingMandates: mandatesRes.success ? mandatesRes.mandates : state.incomingMandates,
        isLoading: false,
        error: nextError,
        lastFetchedAt:
          propsRes.success || mandatesRes.success
            ? new Date().toISOString()
            : state.lastFetchedAt,
      }));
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

  fetchOwnerActivity: async (accessToken: string) => {
    set({ isLoadingActivity: true });
    try {
      const res = await listOwnerMandateActivity(accessToken);
      if (!res.success) {
        set({
          isLoadingActivity: false,
          error: res.error || 'Failed to load manager activity.',
        });
        return;
      }
      const items = res.items || [];
      set({
        ownerActivity: items,
        unreadEscalationCount: countUnreadEscalations(items),
        isLoadingActivity: false,
      });
    } catch (err: any) {
      set({
        isLoadingActivity: false,
        error: err?.message || 'Failed to load manager activity.',
      });
    }
  },

  acknowledgeOwnerAlerts: async (ids: string[], accessToken: string) => {
    const cleanIds = ids.map((id) => id.trim()).filter(Boolean);
    if (cleanIds.length === 0) return { success: true };

    try {
      const res = await markMandateNotificationsRead(cleanIds, accessToken);
      if (!res.success) {
        return { success: false, error: res.error || 'Failed to acknowledge alert.' };
      }
      const idSet = new Set(cleanIds);
      set((state) => {
        const nextActivity = state.ownerActivity.map((item) =>
          idSet.has(item.id) ? { ...item, status: 'acknowledged' as const } : item
        );
        return {
          ownerActivity: nextActivity,
          unreadEscalationCount: countUnreadEscalations(nextActivity),
        };
      });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to acknowledge alert.' };
    }
  },

  appendManagedMaintenanceLog: (propertyId: string, log: MaintenanceLog) => {
    set((state) => ({
      managedRentals: state.managedRentals.map((prop) => {
        if (prop.id !== propertyId) return prop;
        const existing = prop.maintenanceHistory || [];
        if (existing.some((item) => item.id === log.id)) return prop;
        return {
          ...prop,
          maintenanceHistory: [log, ...existing],
        };
      }),
    }));
  },

  appendManagedMeterReading: (propertyId: string, reading: MeterReading) => {
    set((state) => ({
      managedRentals: state.managedRentals.map((prop) => {
        if (prop.id !== propertyId) return prop;
        const existing = prop.meterReadings || [];
        if (existing.some((item) => item.id === reading.id)) return prop;
        return {
          ...prop,
          meterReadings: [reading, ...existing],
        };
      }),
    }));
  },

  appendManagedPaymentRecord: (propertyId: string, payment: TenantPaymentRecord) => {
    set((state) => ({
      managedRentals: state.managedRentals.map((prop) => {
        if (prop.id !== propertyId) return prop;
        const existing = prop.paymentRecords || [];
        if (existing.some((item) => item.id === payment.id)) return prop;
        return {
          ...prop,
          paymentRecords: [...existing, payment],
        };
      }),
    }));
  },

  resetManagedPortfolio: () => {
    set({ ...INITIAL_MANAGED_STATE });
  },
}));
