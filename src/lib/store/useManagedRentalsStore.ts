'use client';

import { create } from 'zustand';
import type { MaintenanceLog, MeterReading, RentalApplicant, TenantPaymentRecord } from '@/types';
import type {
  CommissionInvoiceItem,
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
import { listCommissionInvoices } from '@/app/actions/commissionInvoices';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { syncMandateExpiryTasks } from '@/lib/store/utils/taskSync';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { isStockDemoState } from '@/lib/db/migrateToCloud';

// Monotonic guard preventing stale async responses from resurrecting data after
// sign-out or direct cross-user switches (mirrors useAccountantWorkbenchStore).
let managedResetEpoch = 0;

function countUnreadOwnerItems(
  activity: MandateNotificationItem[],
  invoices: CommissionInvoiceItem[]
): number {
  const openIds = new Set<string>();
  for (const item of activity) {
    if ((item.kind === 'owner_alert' || item.kind === 'commission_invoice') && item.status === 'open') {
      openIds.add(item.id);
    }
  }
  for (const inv of invoices) {
    if (inv.status === 'open') {
      openIds.add(inv.id);
    }
  }
  return openIds.size;
}

export interface ManagedRentalsStoreState {
  managedRentals: ManagedRentalProperty[];
  incomingMandates: PropertyMandate[];
  ownerMandates: PropertyMandate[];
  ownerActivity: MandateNotificationItem[];
  managerCommissionInvoices: CommissionInvoiceItem[];
  ownerCommissionInvoices: CommissionInvoiceItem[];
  unreadEscalationCount: number;
  isLoading: boolean;
  isLoadingActivity: boolean;
  isLoadingInvoices: boolean;
  error: string | null;
  lastFetchedAt: string | null;
  fetchManagedPortfolio: (accessToken: string) => Promise<void>;
  fetchOwnerMandates: (accessToken: string, propertyId?: string) => Promise<void>;
  fetchOwnerActivity: (accessToken: string) => Promise<void>;
  fetchManagerCommissionInvoices: (accessToken: string) => Promise<void>;
  prependManagerCommissionInvoice: (invoice: CommissionInvoiceItem) => void;
  prependManagerCommissionInvoices: (invoices: CommissionInvoiceItem[]) => void;
  updateOwnerInvoiceStatusLocally: (updated: CommissionInvoiceItem) => void;
  acknowledgeOwnerAlerts: (ids: string[], accessToken: string) => Promise<{ success: boolean; error?: string }>;
  appendManagedMaintenanceLog: (propertyId: string, log: MaintenanceLog, mandateId?: string) => void;
  appendManagedMeterReading: (propertyId: string, reading: MeterReading, mandateId?: string) => void;
  appendManagedPaymentRecord: (propertyId: string, payment: TenantPaymentRecord, mandateId?: string) => void;
  upsertManagedApplicant: (propertyId: string, applicant: RentalApplicant, mandateId?: string) => void;
  resetManagedPortfolio: () => void;
}

const INITIAL_MANAGED_STATE = {
  managedRentals: [] as ManagedRentalProperty[],
  incomingMandates: [] as PropertyMandate[],
  ownerMandates: [] as PropertyMandate[],
  ownerActivity: [] as MandateNotificationItem[],
  managerCommissionInvoices: [] as CommissionInvoiceItem[],
  ownerCommissionInvoices: [] as CommissionInvoiceItem[],
  unreadEscalationCount: 0,
  isLoading: false,
  isLoadingActivity: false,
  isLoadingInvoices: false,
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
    const epoch = managedResetEpoch;
    set({ isLoading: true, error: null });
    try {
      const [propsRes, mandatesRes] = await Promise.all([
        fetchManagedProperties(accessToken),
        listIncomingMandates(accessToken),
      ]);
      if (epoch !== managedResetEpoch) return;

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
      if (epoch !== managedResetEpoch) return;
      set({
        isLoading: false,
        error: err?.message || 'Failed to load managed portfolio.',
      });
    }
  },

  fetchOwnerMandates: async (accessToken: string, propertyId?: string) => {
    const epoch = managedResetEpoch;
    set({ isLoading: true, error: null });
    try {
      const res = await listOwnerMandates(accessToken, propertyId);
      if (epoch !== managedResetEpoch) return;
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
      // Sync 30-day Expiring Mandate alerts into owner tasks only for authenticated
      // non-demo sessions so we never poison isStockDemoState or resurrect tasks post-sign-out.
      if (!propertyId && epoch === managedResetEpoch && useCloudSyncStore.getState().isAuthenticated) {
        const portfolioState = usePortfolioStore.getState();
        if (!isStockDemoState(portfolioState)) {
          const nextTasks = syncMandateExpiryTasks(
            portfolioState.tasks,
            res.mandates,
            portfolioState.rentals
          );
          if (nextTasks !== portfolioState.tasks) {
            usePortfolioStore.setState({ tasks: nextTasks });
          }
        }
      }
    } catch (err: any) {
      if (epoch !== managedResetEpoch) return;
      set({
        isLoading: false,
        error: err?.message || 'Failed to load owner mandates.',
      });
    }
  },

  fetchOwnerActivity: async (accessToken: string) => {
    const epoch = managedResetEpoch;
    set({ isLoadingActivity: true });
    try {
      const [activityRes, invoicesRes] = await Promise.all([
        listOwnerMandateActivity(accessToken),
        listCommissionInvoices({ role: 'owner', accessToken }),
      ]);
      if (epoch !== managedResetEpoch) return;

      const nextError = !activityRes.success
        ? activityRes.error || 'Failed to load manager activity.'
        : !invoicesRes.success
          ? invoicesRes.error || 'Failed to load commission invoices.'
          : null;

      set((state) => {
        const nextActivity = activityRes.success ? activityRes.items || [] : state.ownerActivity;
        const nextInvoices = invoicesRes.success
          ? invoicesRes.invoices || []
          : state.ownerCommissionInvoices;
        return {
          ownerActivity: nextActivity,
          ownerCommissionInvoices: nextInvoices,
          unreadEscalationCount: countUnreadOwnerItems(nextActivity, nextInvoices),
          isLoadingActivity: false,
          error: nextError ?? state.error,
        };
      });
    } catch (err: any) {
      if (epoch !== managedResetEpoch) return;
      set({
        isLoadingActivity: false,
        error: err?.message || 'Failed to load manager activity.',
      });
    }
  },

  fetchManagerCommissionInvoices: async (accessToken: string) => {
    const epoch = managedResetEpoch;
    set({ isLoadingInvoices: true });
    try {
      const res = await listCommissionInvoices({ role: 'manager', accessToken });
      if (epoch !== managedResetEpoch) return;
      if (!res.success) {
        set({
          isLoadingInvoices: false,
          error: res.error || 'Failed to load commission invoices.',
        });
        return;
      }
      set({
        managerCommissionInvoices: res.invoices || [],
        isLoadingInvoices: false,
      });
    } catch (err: any) {
      if (epoch !== managedResetEpoch) return;
      set({
        isLoadingInvoices: false,
        error: err?.message || 'Failed to load commission invoices.',
      });
    }
  },

  prependManagerCommissionInvoice: (invoice: CommissionInvoiceItem) => {
    set((state) => ({
      managerCommissionInvoices: [
        invoice,
        ...state.managerCommissionInvoices.filter((item) => item.id !== invoice.id),
      ],
    }));
  },

  prependManagerCommissionInvoices: (invoices: CommissionInvoiceItem[]) => {
    if (!Array.isArray(invoices) || invoices.length === 0) return;
    const incomingIds = new Set(invoices.map((item) => item.id));
    set((state) => ({
      managerCommissionInvoices: [
        ...invoices,
        ...state.managerCommissionInvoices.filter((item) => !incomingIds.has(item.id)),
      ],
    }));
  },

  updateOwnerInvoiceStatusLocally: (updated: CommissionInvoiceItem) => {
    set((state) => {
      const hasInvoice = state.ownerCommissionInvoices.some((inv) => inv.id === updated.id);
      const nextInvoices = hasInvoice
        ? state.ownerCommissionInvoices.map((inv) => (inv.id === updated.id ? updated : inv))
        : [updated, ...state.ownerCommissionInvoices];
      const nextActivity = state.ownerActivity.map((item) =>
        item.kind === 'commission_invoice' && item.id === updated.id
          ? { ...item, status: updated.status }
          : item
      );
      return {
        ownerCommissionInvoices: nextInvoices,
        ownerActivity: nextActivity,
        unreadEscalationCount: countUnreadOwnerItems(nextActivity, nextInvoices),
      };
    });
  },

  acknowledgeOwnerAlerts: async (ids: string[], accessToken: string) => {
    const cleanIds = ids.map((id) => id.trim()).filter(Boolean);
    if (cleanIds.length === 0) return { success: true };

    const epoch = managedResetEpoch;
    try {
      const res = await markMandateNotificationsRead(cleanIds, accessToken);
      if (epoch !== managedResetEpoch) {
        return { success: false, error: 'Session changed.' };
      }
      if (!res.success) {
        return { success: false, error: res.error || 'Failed to acknowledge alert.' };
      }
      const idSet = new Set(cleanIds);
      set((state) => {
        const nextActivity = state.ownerActivity.map((item) =>
          idSet.has(item.id) && item.kind === 'owner_alert'
            ? { ...item, status: 'acknowledged' as const }
            : item
        );
        return {
          ownerActivity: nextActivity,
          unreadEscalationCount: countUnreadOwnerItems(nextActivity, state.ownerCommissionInvoices),
        };
      });
      return { success: true };
    } catch (err: any) {
      if (epoch !== managedResetEpoch) {
        return { success: false, error: 'Session changed.' };
      }
      return { success: false, error: err?.message || 'Failed to acknowledge alert.' };
    }
  },

  appendManagedMaintenanceLog: (propertyId: string, log: MaintenanceLog, mandateId?: string) => {
    set((state) => ({
      managedRentals: state.managedRentals.map((prop) => {
        const matches = mandateId ? prop.mandate.id === mandateId : prop.id === propertyId;
        if (!matches) return prop;
        const existing = prop.maintenanceHistory || [];
        if (existing.some((item) => item.id === log.id)) return prop;
        return {
          ...prop,
          maintenanceHistory: [log, ...existing],
        };
      }),
    }));
  },

  appendManagedMeterReading: (propertyId: string, reading: MeterReading, mandateId?: string) => {
    set((state) => ({
      managedRentals: state.managedRentals.map((prop) => {
        const matches = mandateId ? prop.mandate.id === mandateId : prop.id === propertyId;
        if (!matches) return prop;
        const existing = prop.meterReadings || [];
        if (existing.some((item) => item.id === reading.id)) return prop;
        return {
          ...prop,
          meterReadings: [reading, ...existing],
        };
      }),
    }));
  },

  appendManagedPaymentRecord: (propertyId: string, payment: TenantPaymentRecord, mandateId?: string) => {
    set((state) => ({
      managedRentals: state.managedRentals.map((prop) => {
        const matches = mandateId ? prop.mandate.id === mandateId : prop.id === propertyId;
        if (!matches) return prop;
        const existing = prop.paymentRecords || [];
        if (existing.some((item) => item.id === payment.id)) return prop;
        return {
          ...prop,
          paymentRecords: [...existing, payment],
        };
      }),
    }));
  },

  upsertManagedApplicant: (propertyId: string, applicant: RentalApplicant, mandateId?: string) => {
    set((state) => ({
      managedRentals: state.managedRentals.map((prop) => {
        const matches = mandateId ? prop.mandate.id === mandateId : prop.id === propertyId;
        if (!matches) return prop;
        const existing = prop.applicants || [];
        const idx = existing.findIndex((item) => item.id === applicant.id);
        const nextApplicants =
          idx >= 0
            ? existing.map((item, i) => (i === idx ? applicant : item))
            : [applicant, ...existing];
        return {
          ...prop,
          applicants: nextApplicants,
        };
      }),
    }));
  },

  resetManagedPortfolio: () => {
    managedResetEpoch += 1;
    set({ ...INITIAL_MANAGED_STATE });
  },
}));
