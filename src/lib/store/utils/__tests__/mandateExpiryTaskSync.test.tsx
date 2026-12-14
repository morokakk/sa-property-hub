import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { syncMandateExpiryTasks, isAutoSyncedTaskId } from '../taskSync';
import UpcomingDeadlines from '@/components/dashboard/UpcomingDeadlines';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import type { TaskItem } from '@/types';
import type { PropertyMandate } from '@/types/mandates';

const baseMandate: PropertyMandate = {
  id: 'mandate-abc',
  ownerUserId: 'owner-1',
  propertyId: 'rental-1',
  managerUserId: 'mgr-1',
  managerEmail: 'agent@agency.co.za',
  accessLevel: 'full_agent',
  status: 'active',
  collectionModel: 'agency_trust',
  commissionBasis: 'collected_rent',
  commissionPercent: 8,
  fixedMonthlyFeeZAR: null,
  vatApplicable: true,
  startsAt: '2026-01-01',
  expiresAt: '2027-01-10',
  revokedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const rentals = [{ id: 'rental-1', title: 'Sandhurst Executive Suite' }];

describe('syncMandateExpiryTasks & UpcomingDeadlines mandate alerts', () => {
  beforeEach(() => {
    useManagedRentalsStore.getState().resetManagedPortfolio();
  });

  it('recognizes task-mandate-expiry- as an auto-synced task prefix', () => {
    expect(isAutoSyncedTaskId('task-mandate-expiry-mandate-abc')).toBe(true);
  });

  it('creates High priority task at 30 days, upgrades to Urgent at <= 7 days, preserves snoozes, and cleans up after renewal/revocation', () => {
    // 1. 25 days before expiry -> High priority
    const tasksAt25d = syncMandateExpiryTasks([], [baseMandate], rentals, '2026-12-16');
    expect(tasksAt25d).toHaveLength(1);
    expect(tasksAt25d[0].id).toBe('task-mandate-expiry-mandate-abc');
    expect(tasksAt25d[0].priority).toBe('High');
    expect(tasksAt25d[0].linkedEntity?.type).toBe('rental');

    // 2. Snoozing dueDate is preserved when source mandate did not change
    const snoozed: TaskItem[] = [{ ...tasksAt25d[0], dueDate: '2026-12-28' }];
    const afterSnoozeSync = syncMandateExpiryTasks(snoozed, [baseMandate], rentals, '2026-12-16');
    expect(afterSnoozeSync[0].dueDate).toBe('2026-12-28');

    // 3. 5 days before expiry -> Urgent priority
    const tasksAt5d = syncMandateExpiryTasks([], [baseMandate], rentals, '2027-01-05');
    expect(tasksAt5d).toHaveLength(1);
    expect(tasksAt5d[0].priority).toBe('Urgent');

    // 4. Renewed (> 30 days out) -> cleans up pending task
    const renewed: PropertyMandate = { ...baseMandate, expiresAt: '2028-01-10' };
    const afterRenew = syncMandateExpiryTasks(tasksAt5d, [renewed], rentals, '2027-01-05');
    expect(afterRenew).toHaveLength(0);

    // 5. Revoked -> cleans up pending task
    const revoked: PropertyMandate = { ...baseMandate, status: 'revoked' };
    const afterRevoke = syncMandateExpiryTasks(tasksAt5d, [revoked], rentals, '2027-01-05');
    expect(afterRevoke).toHaveLength(0);

    // 6. Returns identical reference when nothing changes (prevents spurious Zustand syncs)
    const noChange = syncMandateExpiryTasks([], [renewed], rentals, '2027-01-05');
    expect(noChange).toBe(noChange);
  });

  it('UpcomingDeadlines surfaces expiring owner mandates within 30 days and renders nothing extra when empty', () => {
    const today = new Date();
    const in5Days = new Date(today.getTime() + 5 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    // Empty ownerMandates -> no Mandate Expiring badge
    const emptyHtml = renderToStaticMarkup(<UpcomingDeadlines />);
    expect(emptyHtml).not.toContain('Mandate Expiring');

    // Populated urgent mandate (5 days out) -> surfaces at top of UpcomingDeadlines
    const firstRental = usePortfolioStore.getState().rentals[0];
    useManagedRentalsStore.setState({
      ownerMandates: [
        {
          ...baseMandate,
          propertyId: firstRental.id,
          expiresAt: in5Days,
        },
      ],
    });

    const withMandateHtml = renderToStaticMarkup(<UpcomingDeadlines />);
    expect(withMandateHtml).toContain('Mandate Expiring');
    expect(withMandateHtml).toContain(firstRental.title);
  });
});
