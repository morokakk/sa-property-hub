import { describe, it, expect, beforeEach } from 'vitest';
import {
  usePortfolioStore,
  syncAuctionReminderTasks,
  cleanupCompletedOpportunityAuctionTasks,
  isAutoSyncedTaskId,
} from '../usePortfolioStore';
import { buildTaskICS } from '@/lib/export/calendarExport';
import { formatSastDateISO } from '@/lib/utils/saDate';
import { shiftIsoDate } from '../utils/taskSync';
import type { OpportunityDeal, TaskItem } from '@/types';
import { computeAcquisitionCosts } from '@/lib/calculations/sarsTax';

function makeAuctionOpportunity(overrides: Partial<OpportunityDeal> = {}): OpportunityDeal {
  const today = formatSastDateISO();
  return {
    id: 'opp-auc-test-1',
    title: '427 Miami Sand, Vanderbijlpark',
    address: '427 Miami Sand, Vanderbijl Park Central East No. 3, 1900',
    city: 'Vanderbijlpark',
    province: 'Gauteng',
    propertyType: 'Freehold House',
    source: 'Sheriff Auction',
    openMarketValueZAR: 650_000,
    purchasePrice: 500_000,
    builtInEquityZAR: 150_000,
    builtInEquityPercent: 23.1,
    estimatedRehabCost: 0,
    monthlyRentalEstimate: 0,
    monthlyLevies: 0,
    monthlyRatesTaxes: 0,
    annualInsurance: 0,
    managementFeePercent: 0,
    vacancyRatePercent: 0,
    targetExitPrice: 650_000,
    holdingPeriodMonths: 6,
    strategy: 'Flip',
    floorAreaSqm: 459,
    loanToValuePercent: 0,
    bondLTV: 0,
    depositZAR: 500_000,
    interestRatePercent: 10.75,
    loanTermYears: 20,
    auctioneerCommissionZAR: 20_700,
    municipalArrearsZAR: 0,
    auctionReservePriceZAR: 500_000,
    isNoReserveAuction: false,
    sheriffVatRegistered: true,
    sheriffOffice: 'Sheriff Vanderbijlpark',
    auctionDate: shiftIsoDate(today, 30),
    auctionRegistrationFeeZAR: 0,
    costs: computeAcquisitionCosts(500_000, 0),
    grossYield: 0,
    capRate: 0,
    netRoi: 0,
    monthlyCashFlow: 0,
    initialCapitalRequired: 541_776,
    projectedFlipNetProfit: 0,
    projectedFlipRoi: 0,
    status: 'Screening',
    createdAt: today,
    ...overrides,
  };
}

describe('auctionTaskSync — Deterministic Opportunity Auction Reminders', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  describe('syncAuctionReminderTasks pure rules', () => {
    const TODAY = '2027-01-01';

    it('spawns both prep (-3d, High) and auction-day (Urgent) tasks for dates > +1d', () => {
      const tasks = syncAuctionReminderTasks([], 'opp-1', '427 Miami Sand', '2027-03-05', {
        todayIso: TODAY,
      });

      const prep = tasks.find((t) => t.id === 'task-auction-prep-opp-1');
      const day = tasks.find((t) => t.id === 'task-auction-day-opp-1');

      expect(prep).toBeDefined();
      expect(prep?.dueDate).toBe('2027-03-02');
      expect(prep?.priority).toBe('High');
      expect(prep?.status).toBe('Pending');
      expect(prep?.title).toBe('Auction Prep & FICA Registration: 427 Miami Sand');
      expect(prep?.description).toContain('2027-03-05');
      expect(prep?.linkedEntity).toEqual({
        type: 'opportunity',
        id: 'opp-1',
        name: '427 Miami Sand',
      });

      expect(day).toBeDefined();
      expect(day?.dueDate).toBe('2027-03-05');
      expect(day?.priority).toBe('Urgent');
      expect(day?.status).toBe('Pending');
      expect(day?.title).toBe('Auction Day: 427 Miami Sand');
      expect(day?.description).toContain('2027-03-05');
      expect(day?.linkedEntity).toEqual({
        type: 'opportunity',
        id: 'opp-1',
        name: '427 Miami Sand',
      });

      expect(isAutoSyncedTaskId('task-auction-prep-opp-1')).toBe(true);
      expect(isAutoSyncedTaskId('task-auction-day-opp-1')).toBe(true);
    });

    it('spawns only auction-day task for today or tomorrow and removes stale pending prep task', () => {
      const sameDayTasks = syncAuctionReminderTasks([], 'opp-2', 'Same Day Lot', TODAY, {
        todayIso: TODAY,
      });
      expect(sameDayTasks.some((t) => t.id === 'task-auction-prep-opp-2')).toBe(false);
      expect(sameDayTasks.find((t) => t.id === 'task-auction-day-opp-2')?.dueDate).toBe(TODAY);

      const initial = syncAuctionReminderTasks([], 'opp-3', 'Moved Lot', '2027-01-20', {
        todayIso: TODAY,
      });
      expect(initial.some((t) => t.id === 'task-auction-prep-opp-3')).toBe(true);

      const movedToTomorrow = syncAuctionReminderTasks(initial, 'opp-3', 'Moved Lot', '2027-01-02', {
        prevAuctionDate: '2027-01-20',
        todayIso: TODAY,
      });
      expect(movedToTomorrow.some((t) => t.id === 'task-auction-prep-opp-3')).toBe(false);
      expect(movedToTomorrow.find((t) => t.id === 'task-auction-day-opp-3')?.dueDate).toBe(
        '2027-01-02'
      );
    });

    it('clamps prep dueDate to today when auction is +2d out', () => {
      const tasks = syncAuctionReminderTasks([], 'opp-4', 'Soon Lot', '2027-01-03', {
        todayIso: TODAY,
      });
      expect(tasks.find((t) => t.id === 'task-auction-prep-opp-4')?.dueDate).toBe(TODAY);
      expect(tasks.find((t) => t.id === 'task-auction-day-opp-4')?.dueDate).toBe('2027-01-03');
    });

    it('spawns neither task for past auctionDate and cleans up pending tasks while keeping Completed history', () => {
      expect(
        syncAuctionReminderTasks([], 'opp-past', 'Past Lot', '2026-12-28', { todayIso: TODAY })
      ).toEqual([]);

      const existing: TaskItem[] = [
        {
          id: 'task-auction-prep-opp-past',
          title: 'Auction Prep & FICA Registration: Past Lot',
          dueDate: '2026-12-25',
          priority: 'High',
          status: 'Completed',
          linkedEntity: { type: 'opportunity', id: 'opp-past', name: 'Past Lot' },
          createdAt: '2026-12-20',
        },
        {
          id: 'task-auction-day-opp-past',
          title: 'Auction Day: Past Lot',
          dueDate: '2026-12-28',
          priority: 'Urgent',
          status: 'Pending',
          linkedEntity: { type: 'opportunity', id: 'opp-past', name: 'Past Lot' },
          createdAt: '2026-12-20',
        },
      ];

      const cleaned = syncAuctionReminderTasks(existing, 'opp-past', 'Past Lot', '2026-12-28', {
        todayIso: TODAY,
      });
      expect(cleaned.some((t) => t.id === 'task-auction-prep-opp-past')).toBe(true);
      expect(cleaned.some((t) => t.id === 'task-auction-day-opp-past')).toBe(false);
    });

    it('preserves Completed status, +7d snoozes, and array reference when auctionDate is unchanged; updates on reschedule', () => {
      const created = syncAuctionReminderTasks([], 'opp-s', 'Snooze Lot', '2027-02-15', {
        todayIso: TODAY,
      });

      // Verify exact array reference stability on no-op sync
      const sameRef = syncAuctionReminderTasks(created, 'opp-s', 'Snooze Lot', '2027-02-15', {
        prevAuctionDate: '2027-02-15',
        todayIso: TODAY,
      });
      expect(sameRef).toBe(created);

      // Simulate user completing prep task and snoozing auction-day task by +7d
      const modified = created.map((t) =>
        t.id === 'task-auction-prep-opp-s'
          ? { ...t, status: 'Completed' as const }
          : t.id === 'task-auction-day-opp-s'
          ? { ...t, dueDate: '2027-02-22' }
          : t
      );

      const afterUnrelatedEdit = syncAuctionReminderTasks(
        modified,
        'opp-s',
        'Snooze Lot',
        '2027-02-15',
        { prevAuctionDate: '2027-02-15', todayIso: TODAY }
      );
      expect(afterUnrelatedEdit).toBe(modified);
      expect(
        afterUnrelatedEdit.find((t) => t.id === 'task-auction-prep-opp-s')?.status
      ).toBe('Completed');
      expect(
        afterUnrelatedEdit.find((t) => t.id === 'task-auction-day-opp-s')?.dueDate
      ).toBe('2027-02-22');

      // Reschedule auction -> both re-open to Pending with updated due dates
      const rescheduled = syncAuctionReminderTasks(
        afterUnrelatedEdit,
        'opp-s',
        'Snooze Lot',
        '2027-03-10',
        { prevAuctionDate: '2027-02-15', todayIso: TODAY }
      );
      expect(rescheduled.find((t) => t.id === 'task-auction-prep-opp-s')?.status).toBe('Pending');
      expect(rescheduled.find((t) => t.id === 'task-auction-prep-opp-s')?.dueDate).toBe(
        '2027-03-07'
      );
      expect(rescheduled.find((t) => t.id === 'task-auction-day-opp-s')?.dueDate).toBe('2027-03-10');
    });

    it('exports synced auction tasks cleanly into RFC 5545 .ics VEVENT entries', () => {
      const tasks = syncAuctionReminderTasks([], 'opp-ics', 'Vanderbijlpark Lot', '2027-03-05', {
        todayIso: TODAY,
      });
      const ics = buildTaskICS(tasks, new Date('2027-01-01T10:00:00Z'));

      expect(ics).toContain('UID:task-auction-prep-opp-ics@moremela.property');
      expect(ics).toContain('DTSTART;VALUE=DATE:20270302');
      expect(ics).toContain('[High] Auction Prep & FICA Registration: Vanderbijlpark Lot');

      expect(ics).toContain('UID:task-auction-day-opp-ics@moremela.property');
      expect(ics).toContain('DTSTART;VALUE=DATE:20270305');
      expect(ics).toContain('[Urgent] Auction Day: Vanderbijlpark Lot');
    });

    it('cleanupCompletedOpportunityAuctionTasks preserves array reference when no pending auction tasks exist', () => {
      const unrelated: TaskItem[] = [
        {
          id: 'task-manual-1',
          title: 'Call sheriff',
          dueDate: '2027-01-10',
          priority: 'Medium',
          status: 'Pending',
          linkedEntity: { type: 'opportunity', id: 'opp-clean', name: 'Clean Lot' },
          createdAt: TODAY,
        },
      ];
      expect(cleanupCompletedOpportunityAuctionTasks(unrelated, 'opp-clean')).toBe(unrelated);
    });
  });

  describe('usePortfolioStore opportunity lifecycle wiring', () => {
    it('syncs on addOpportunity, bulkAddOpportunities, updateOpportunity, passOpportunity, reactivateOpportunity, duplicateOpportunity, and deleteOpportunity', () => {
      const today = formatSastDateISO();
      const futureDate = shiftIsoDate(today, 25);
      const rescheduledDate = shiftIsoDate(today, 40);
      const opp = makeAuctionOpportunity({ id: 'opp-auc-life', auctionDate: futureDate });

      usePortfolioStore.getState().addOpportunity(opp);
      let tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.id === 'task-auction-prep-opp-auc-life')).toBe(true);
      expect(tasks.some((t) => t.id === 'task-auction-day-opp-auc-life')).toBe(true);

      // Add a manual linked task & mark prep task Completed
      usePortfolioStore.getState().addTask({
        id: 'task-manual-opp-auc-life',
        title: 'Inspect exterior of property',
        dueDate: shiftIsoDate(today, 5),
        priority: 'Medium',
        status: 'Pending',
        linkedEntity: { type: 'opportunity', id: opp.id, name: opp.title },
        createdAt: today,
      });
      usePortfolioStore.getState().updateTask('task-auction-prep-opp-auc-life', {
        status: 'Completed',
      });

      // Unrelated edit preserves Completed prep task
      usePortfolioStore.getState().updateOpportunity(opp.id, { notes: 'Updated attorney ref' });
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.find((t) => t.id === 'task-auction-prep-opp-auc-life')?.status).toBe(
        'Completed'
      );

      // Reschedule updates due date and re-opens prep
      usePortfolioStore.getState().updateOpportunity(opp.id, { auctionDate: rescheduledDate });
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.find((t) => t.id === 'task-auction-prep-opp-auc-life')?.status).toBe('Pending');
      expect(tasks.find((t) => t.id === 'task-auction-day-opp-auc-life')?.dueDate).toBe(
        rescheduledDate
      );

      // Mark prep Completed, then passOpportunity -> clears pending day task, keeps Completed prep & manual task
      usePortfolioStore.getState().updateTask('task-auction-prep-opp-auc-life', {
        status: 'Completed',
      });
      usePortfolioStore.getState().passOpportunity(opp.id, 'Seller Countered Above MAO');
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.id === 'task-auction-day-opp-auc-life')).toBe(false);
      expect(tasks.find((t) => t.id === 'task-auction-prep-opp-auc-life')?.status).toBe(
        'Completed'
      );
      expect(tasks.some((t) => t.id === 'task-manual-opp-auc-life')).toBe(true);

      // reactivateOpportunity restores pending auction-day reminder
      usePortfolioStore.getState().reactivateOpportunity(opp.id);
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.id === 'task-auction-day-opp-auc-life')).toBe(true);

      // duplicateOpportunity does NOT spawn duplicate reminders for the scenario clone
      const beforeDupCount = tasks.filter((t) => t.id.startsWith('task-auction-')).length;
      usePortfolioStore.getState().duplicateOpportunity(opp.id);
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.filter((t) => t.id.startsWith('task-auction-')).length).toBe(beforeDupCount);

      // Clearing auctionDate removes pending auction tasks
      usePortfolioStore.getState().updateOpportunity(opp.id, { auctionDate: undefined });
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.id === 'task-auction-day-opp-auc-life')).toBe(false);
      expect(tasks.some((t) => t.id === 'task-manual-opp-auc-life')).toBe(true);

      // deleteOpportunity removes all linked tasks (including manual and Completed)
      usePortfolioStore.getState().deleteOpportunity(opp.id);
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.linkedEntity?.id === opp.id)).toBe(false);

      // bulkAddOpportunities spawns reminders for upcoming auction lots
      const bulkOpp = makeAuctionOpportunity({
        id: 'opp-auc-bulk',
        title: 'Bulk Auction Lot',
        auctionDate: futureDate,
      });
      usePortfolioStore.getState().bulkAddOpportunities([bulkOpp]);
      tasks = usePortfolioStore.getState().tasks;
      expect(tasks.some((t) => t.id === 'task-auction-prep-opp-auc-bulk')).toBe(true);
      expect(tasks.some((t) => t.id === 'task-auction-day-opp-auc-bulk')).toBe(true);
    });

    it('clears pending auction tasks on promoteOpportunityToFlip, promoteOpportunityToRental, and promoteOpportunityToDevelopment', () => {
      const today = formatSastDateISO();
      const futureDate = shiftIsoDate(today, 20);

      for (const mode of ['flip', 'rental', 'dev'] as const) {
        usePortfolioStore.getState().resetToDemoData();
        const oppId = `opp-auc-promo-${mode}`;
        usePortfolioStore.getState().addOpportunity(
          makeAuctionOpportunity({ id: oppId, title: `Promo ${mode}`, auctionDate: futureDate })
        );
        // Mark prep Completed, leave day Pending, add manual task
        usePortfolioStore.getState().updateTask(`task-auction-prep-${oppId}`, {
          status: 'Completed',
        });
        usePortfolioStore.getState().addTask({
          id: `task-manual-${oppId}`,
          title: 'Manual due diligence note',
          dueDate: shiftIsoDate(today, 2),
          priority: 'Low',
          status: 'Pending',
          linkedEntity: { type: 'opportunity', id: oppId, name: `Promo ${mode}` },
          createdAt: today,
        });

        if (mode === 'flip') {
          usePortfolioStore.getState().promoteOpportunityToFlip(oppId);
        } else if (mode === 'rental') {
          usePortfolioStore.getState().promoteOpportunityToRental(oppId);
        } else {
          usePortfolioStore.getState().promoteOpportunityToDevelopment(oppId);
        }

        const tasks = usePortfolioStore.getState().tasks;
        expect(tasks.some((t) => t.id === `task-auction-day-${oppId}`)).toBe(false);
        expect(tasks.find((t) => t.id === `task-auction-prep-${oppId}`)?.status).toBe('Completed');
        expect(tasks.some((t) => t.id === `task-manual-${oppId}`)).toBe(true);
      }
    });
  });
});
