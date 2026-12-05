import { describe, it, expect, beforeEach } from 'vitest';
import {
  usePortfolioStore,
  syncLeaseExpiryTasks,
  countMissingRentalReminders,
  isAutoSyncedTaskId,
} from '../usePortfolioStore';
import { INITIAL_RENTALS, INITIAL_TASKS } from '../initialData';
import type { RentalProperty, LeaseInspectionRecord } from '@/types';

function makeRental(overrides: Partial<RentalProperty> = {}): RentalProperty {
  const base = JSON.parse(JSON.stringify(INITIAL_RENTALS[0])) as RentalProperty;
  return {
    ...base,
    id: 'rental-rha-test-1',
    title: 'Morningside Courtyard Loft',
    agmDate: undefined,
    status: 'Occupied',
    archivedLeases: [],
    leases: [
      {
        id: 'lease-rha-1',
        unitName: 'Unit 4B',
        tenantName: 'Thandiwe Ndlovu',
        monthlyRentZAR: 14_500,
        depositHeldZAR: 14_500,
        annualEscalationPercent: 7,
        status: 'Occupied',
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-08-31',
      },
    ],
    ...overrides,
  };
}

describe('Rental Notice & RHA Deposit Settlement Clocks', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  describe('Joint Exit Inspection Clock (-7d)', () => {
    it('spawns High-priority -7d exit inspection task on markTenantNotice, suppresses renewal task, and cleans up on cancelTenantNotice', () => {
      const store = usePortfolioStore.getState();
      const rental = makeRental();
      store.addRental(rental);

      // Lease expiry task exists while Occupied
      expect(
        usePortfolioStore
          .getState()
          .tasks.some((t) => t.id === 'task-lease-expiry-lease-rha-1')
      ).toBe(true);

      // Record tenant notice vacating 2027-06-30
      store.markTenantNotice(rental.id, 'lease-rha-1', {
        noticeGivenDate: '2027-05-31',
        vacationDate: '2027-06-30',
        noticeReason: 'Relocating / work transfer',
      });

      let tasks = usePortfolioStore.getState().tasks;
      const inspTaskId = `task-rental-exit-insp-${rental.id}-lease-rha-1`;
      const inspTask = tasks.find((t) => t.id === inspTaskId);

      expect(isAutoSyncedTaskId(inspTaskId)).toBe(true);
      expect(inspTask).toBeDefined();
      expect(inspTask?.priority).toBe('High');
      expect(inspTask?.dueDate).toBe('2027-06-23'); // 7 days before 2027-06-30
      expect(inspTask?.title).toContain('Schedule RHA Exit Inspection: Thandiwe Ndlovu');
      expect(inspTask?.title).toContain('Unit 4B, Morningside Courtyard Loft');
      // Renewal task is suppressed while on notice
      expect(tasks.some((t) => t.id === 'task-lease-expiry-lease-rha-1')).toBe(false);

      // Cancel notice -> exit inspection removed, lease expiry restored
      store.cancelTenantNotice(rental.id, 'lease-rha-1');
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.id === inspTaskId)).toBe(false);
      expect(tasks.some((t) => t.id === 'task-lease-expiry-lease-rha-1')).toBe(true);
    });

    it('spawns exit inspection clock on inline updateRental notice edit and preserves +7d snooze & Completed status on unrelated edits', () => {
      const store = usePortfolioStore.getState();
      const rental = makeRental();
      store.addRental(rental);

      // Inline edit in RentalFormModal sets Notice Given + vacationDate
      store.updateRental(rental.id, {
        status: 'Notice Given',
        leases: [
          {
            ...rental.leases[0],
            status: 'Notice Given',
            noticeGivenDate: '2027-05-15',
            vacationDate: '2027-07-15',
          },
        ],
      });

      const inspTaskId = `task-rental-exit-insp-${rental.id}-lease-rha-1`;
      let inspTask = usePortfolioStore.getState().tasks.find((t) => t.id === inspTaskId)!;
      expect(inspTask).toBeDefined();
      expect(inspTask.dueDate).toBe('2027-07-08');

      // User snoozes +7d and marks Completed
      store.updateTask(inspTaskId, { dueDate: '2027-07-14', status: 'Completed' });

      // Unrelated edit on rental (monthlyLeviesZAR) must NOT overwrite snooze or Completed
      store.updateRental(rental.id, { monthlyLeviesZAR: 2_400 });
      inspTask = usePortfolioStore.getState().tasks.find((t) => t.id === inspTaskId)!;
      expect(inspTask.dueDate).toBe('2027-07-14');
      expect(inspTask.status).toBe('Completed');

      // Changing vacationDate recomputes dueDate and reopens to Pending
      const currentRental = usePortfolioStore
        .getState()
        .rentals.find((r) => r.id === rental.id)!;
      store.updateRental(rental.id, {
        leases: [
          {
            ...currentRental.leases[0],
            vacationDate: '2027-07-25',
          },
        ],
      });
      inspTask = usePortfolioStore.getState().tasks.find((t) => t.id === inspTaskId)!;
      expect(inspTask.dueDate).toBe('2027-07-18');
      expect(inspTask.status).toBe('Pending');
    });
  });

  describe('RHA Section 5(3) Deposit Settlement Clocks (+7d / +14d)', () => {
    it('clears exit inspection task and spawns Urgent +7d deposit refund task when there are zero deductions', () => {
      const store = usePortfolioStore.getState();
      const rental = makeRental();
      store.addRental(rental);
      store.markTenantNotice(rental.id, 'lease-rha-1', {
        noticeGivenDate: '2027-05-31',
        vacationDate: '2027-06-30',
        noticeReason: 'Lease expired / non-renewal',
      });

      store.finalizeTenantMoveOut(rental.id, 'lease-rha-1', {
        action: 'vacant',
        vacationDate: '2027-06-30',
        departureReason: 'Lease expired / non-renewal',
        depositRefundedZAR: 14_500,
      });

      const tasks = usePortfolioStore.getState().tasks;
      expect(
        tasks.some((t) => t.id === `task-rental-exit-insp-${rental.id}-lease-rha-1`)
      ).toBe(false);
      // Vacant slot must NOT recreate a lease expiry task
      expect(tasks.some((t) => t.id === 'task-lease-expiry-lease-rha-1')).toBe(false);

      const depTaskId = `task-rental-deposit-${rental.id}-lease-rha-1`;
      const depTask = tasks.find((t) => t.id === depTaskId);
      expect(isAutoSyncedTaskId(depTaskId)).toBe(true);
      expect(depTask).toBeDefined();
      expect(depTask?.priority).toBe('Urgent');
      expect(depTask?.dueDate).toBe('2027-07-07'); // +7d RHA Sec 5(3)(i)
      expect(depTask?.title).toBe(
        'RHA Deposit Refund (7d): Thandiwe Ndlovu — Morningside Courtyard Loft'
      );
      expect(depTask?.description).toContain('Deposit Held: R 14');
      expect(depTask?.description).toContain('Deductions: R 0');
    });

    it('spawns Urgent +14d deposit refund task when repair deductions apply and handles R 0 net refund receipt delivery', () => {
      const store = usePortfolioStore.getState();
      const rental = makeRental({ id: 'rental-rha-deduct' });
      store.addRental(rental);

      const fullDeductionInspection: LeaseInspectionRecord = {
        ingoingDate: '2026-01-01',
        ingoingTenantAgreed: true,
        exitDate: '2027-06-30',
        items: [
          {
            category: 'Walls, Paint & Ceilings',
            ingoingCondition: 'Good',
            exitCondition: 'Defective',
            repairDeductionZAR: 14_500,
          },
        ],
      };

      store.finalizeTenantMoveOut(rental.id, 'lease-rha-1', {
        action: 'replacement',
        vacationDate: '2027-06-30',
        departureReason: 'Lease expired / non-renewal',
        inspectionRecord: fullDeductionInspection,
        depositRefundedZAR: 0,
        replacementLease: {
          tenantName: 'Kagiso Mokoena',
          leaseStartDate: '2027-07-01',
          leaseEndDate: '2028-06-30',
          monthlyRentZAR: 15_500,
          depositHeldZAR: 15_500,
        },
      });

      const tasks = usePortfolioStore.getState().tasks;
      const depTask = tasks.find(
        (t) => t.id === `task-rental-deposit-${rental.id}-lease-rha-1`
      );
      expect(depTask).toBeDefined();
      expect(depTask?.priority).toBe('Urgent');
      expect(depTask?.dueDate).toBe('2027-07-14'); // +14d RHA Sec 5(3)(g)
      expect(depTask?.title).toContain('RHA Deposit Refund (14d)');
      expect(depTask?.description).toContain('Net refund R 0');
      expect(depTask?.description).toContain('itemized repair receipts');

      // Replacement tenant lease gets its own separate lease-expiry task without overwriting the archived deposit task
      const updatedRental = usePortfolioStore
        .getState()
        .rentals.find((r) => r.id === rental.id)!;
      const replacementLeaseId = updatedRental.leases[0].id;
      expect(replacementLeaseId).not.toBe('lease-rha-1');
      expect(
        tasks.some((t) => t.id === `task-lease-expiry-${replacementLeaseId}`)
      ).toBe(true);
    });

    it('does not spawn a deposit refund task when depositHeldZAR is 0', () => {
      const store = usePortfolioStore.getState();
      const rental = makeRental({
        id: 'rental-zero-dep',
        leases: [
          {
            id: 'lease-zero-dep',
            unitName: 'Main Unit',
            tenantName: 'Zero Deposit Tenant',
            monthlyRentZAR: 8_000,
            depositHeldZAR: 0,
            annualEscalationPercent: 5,
            status: 'Occupied',
            leaseStartDate: '2026-01-01',
            leaseEndDate: '2027-08-31',
          },
        ],
      });
      store.addRental(rental);
      store.finalizeTenantMoveOut(rental.id, 'lease-zero-dep', {
        action: 'vacant',
        vacationDate: '2027-06-30',
        departureReason: 'Other',
      });

      expect(
        usePortfolioStore
          .getState()
          .tasks.some((t) => t.id.startsWith(`task-rental-deposit-${rental.id}-`))
      ).toBe(false);
    });
  });

  describe('Lifecycle Cleanup, Sold Preservation & Backfill', () => {
    it('markRentalAsSold clears pending operational clocks while preserving pending RHA deposit and manual tasks; reopenRental resyncs', () => {
      const store = usePortfolioStore.getState();
      const rental = makeRental({
        id: 'rental-sale-rha',
        agmDate: '2027-09-01',
        leases: [
          {
            id: 'lease-active-s1',
            unitName: 'Unit 1',
            tenantName: 'Active Tenant',
            monthlyRentZAR: 10_000,
            depositHeldZAR: 10_000,
            annualEscalationPercent: 6,
            status: 'Notice Given',
            noticeGivenDate: '2027-06-01',
            vacationDate: '2027-07-31',
            leaseStartDate: '2026-01-01',
            leaseEndDate: '2027-12-31',
          },
          {
            id: 'lease-departing-s2',
            unitName: 'Unit 2',
            tenantName: 'Departed Tenant',
            monthlyRentZAR: 10_000,
            depositHeldZAR: 10_000,
            annualEscalationPercent: 6,
            status: 'Occupied',
            leaseStartDate: '2026-01-01',
            leaseEndDate: '2027-12-31',
          },
        ],
      });
      store.addRental(rental);

      // Finalize Unit 2 to create an active RHA deposit clock
      store.finalizeTenantMoveOut(rental.id, 'lease-departing-s2', {
        action: 'vacant',
        vacationDate: '2027-06-30',
        departureReason: 'Lease expired / non-renewal',
        depositRefundedZAR: 10_000,
      });

      // Add a manual task
      store.addTask({
        id: 'manual-rental-task-1',
        title: 'Inspect boundary wall crack',
        dueDate: '2027-07-10',
        priority: 'Medium',
        status: 'Pending',
        linkedEntity: { type: 'rental', id: rental.id, name: rental.title },
      });

      store.markRentalAsSold(rental.id, 2_200_000, 450_000, '2027-07-02');
      let tasks = usePortfolioStore.getState().tasks;

      // Operational clocks cleared
      expect(tasks.some((t) => t.id === `task-agm-${rental.id}`)).toBe(false);
      expect(
        tasks.some((t) => t.id === `task-rental-exit-insp-${rental.id}-lease-active-s1`)
      ).toBe(false);
      // Statutory deposit refund & manual task preserved
      expect(
        tasks.some((t) => t.id === `task-rental-deposit-${rental.id}-lease-departing-s2`)
      ).toBe(true);
      expect(tasks.some((t) => t.id === 'manual-rental-task-1')).toBe(true);

      // Reopen rental -> operational clocks restored
      store.reopenRental(rental.id);
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.id === `task-agm-${rental.id}`)).toBe(true);
      expect(
        tasks.some((t) => t.id === `task-rental-exit-insp-${rental.id}-lease-active-s1`)
      ).toBe(true);

      // deleteRental removes ALL tasks (auto, deposit, manual)
      store.deleteRental(rental.id);
      expect(
        usePortfolioStore
          .getState()
          .tasks.some((t) => t.linkedEntity?.id === rental.id)
      ).toBe(false);
    });

    it('keeps INITIAL_TASKS untouched and supports countMissingRentalReminders + syncRentalReminders', () => {
      const store = usePortfolioStore.getState();
      expect(store.tasks.length).toBe(INITIAL_TASKS.length);

      // Inject a rental with missing notice clock without triggering addRental sync
      const unsyncedRental = makeRental({
        id: 'rental-backfill-1',
        agmDate: '2027-10-15',
        leases: [
          {
            id: 'lease-bf-1',
            unitName: 'Unit 1',
            tenantName: 'Backfill Tenant',
            monthlyRentZAR: 11_000,
            depositHeldZAR: 11_000,
            annualEscalationPercent: 6,
            status: 'Notice Given',
            noticeGivenDate: '2027-07-01',
            vacationDate: '2027-08-31',
            leaseStartDate: '2026-01-01',
            leaseEndDate: '2027-12-31',
          },
        ],
      });
      usePortfolioStore.setState((s) => ({
        rentals: [unsyncedRental, ...s.rentals],
      }));

      expect(
        countMissingRentalReminders(usePortfolioStore.getState().tasks, unsyncedRental)
      ).toBe(2); // AGM + Notice Exit Inspection

      const added = usePortfolioStore.getState().syncRentalReminders(unsyncedRental.id);
      expect(added).toBe(2);
      expect(
        countMissingRentalReminders(usePortfolioStore.getState().tasks, unsyncedRental)
      ).toBe(0);
    });

    it('syncLeaseExpiryTasks preserves +7d snooze when leaseEndDate is unchanged', () => {
      const initial = syncLeaseExpiryTasks([], 'prop-snooze', 'Snooze Villa', [
        {
          id: 'lease-sn-1',
          unitName: 'Unit 1',
          tenantName: 'Snooze Tenant',
          monthlyRentZAR: 12_000,
          depositHeldZAR: 12_000,
          annualEscalationPercent: 6,
          status: 'Occupied',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-12-31',
        },
      ]);
      const snoozed = [{ ...initial[0], dueDate: '2027-11-15' }];
      const resynced = syncLeaseExpiryTasks(snoozed, 'prop-snooze', 'Snooze Villa', [
        {
          id: 'lease-sn-1',
          unitName: 'Unit 1',
          tenantName: 'Snooze Tenant',
          monthlyRentZAR: 13_000,
          depositHeldZAR: 13_000,
          annualEscalationPercent: 6,
          status: 'Occupied',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-12-31',
        },
      ]);
      expect(resynced[0].dueDate).toBe('2027-11-15');
    });
  });
});
