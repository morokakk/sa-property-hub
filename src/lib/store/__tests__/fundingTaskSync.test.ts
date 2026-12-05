import { describe, it, expect, beforeEach } from 'vitest';
import { usePortfolioStore } from '../usePortfolioStore';
import { INITIAL_DEVELOPMENTS, INITIAL_FUNDING, INITIAL_TASKS } from '../initialData';
import {
  syncFundingTasks,
  countMissingFundingReminders,
  isAutoSyncedTaskId,
  getTodayISO,
  shiftIsoDate,
} from '../utils/taskSync';
import { FundingSource } from '@/types';

function makeFunding(overrides: Partial<FundingSource> = {}): FundingSource {
  const base = JSON.parse(JSON.stringify(INITIAL_FUNDING[0])) as FundingSource;
  return {
    ...base,
    id: 'fund-test-1',
    lenderName: 'Ubuntu Private Debt',
    entityOrContact: 'Ubuntu Credit Fund',
    linkedDealId: 'flip-test-1',
    linkedDealName: 'Rosebank Courtyard Flip',
    disbursementDate: '2026-06-15',
    maturityDate: '2028-06-15',
    originalMaturityDate: '2028-06-15',
    status: 'Active',
    ...overrides,
  };
}

describe('Funding & Capital Clocks (taskSync & fundingSlice)', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('recognizes all funding auto-synced task prefixes via isAutoSyncedTaskId', () => {
    expect(isAutoSyncedTaskId('task-funding-maturity-fund-1')).toBe(true);
    expect(isAutoSyncedTaskId('task-funding-coupon-fund-1')).toBe(true);
    expect(isAutoSyncedTaskId('task-funding-delay-fund-1')).toBe(true);
    expect(isAutoSyncedTaskId('task-2')).toBe(false);
  });

  it('spawns Maturity (-30d) and Recurring Coupon clocks for Active external facilities, and respects Monthly/Quarterly/Bi-Annual schedules', () => {
    const today = getTodayISO();
    const monthlyFacility = makeFunding({
      id: 'fund-monthly',
      paymentSchedule: 'Monthly Interest',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 14,
      maturityDate: '2028-06-15',
    });

    const afterMonthly = syncFundingTasks([], monthlyFacility);
    expect(afterMonthly).toHaveLength(2);

    const matTask = afterMonthly.find((t) => t.id === 'task-funding-maturity-fund-monthly');
    expect(matTask).toBeDefined();
    expect(matTask?.dueDate).toBe('2028-05-16'); // maturityDate - 30d
    expect(matTask?.priority).toBe('High');
    expect(matTask?.title).toContain('Facility Maturity Runway: Ubuntu Private Debt');

    const couponTask = afterMonthly.find((t) => t.id === 'task-funding-coupon-fund-monthly');
    expect(couponTask).toBeDefined();
    expect(couponTask?.recurrence).toBe('Monthly');
    expect(couponTask?.recurrenceEndDate).toBe('2028-06-15');
    expect(couponTask!.dueDate >= today).toBe(true);
    expect(couponTask!.dueDate <= '2028-06-15').toBe(true);

    // Quarterly
    const quarterlyFacility = makeFunding({
      id: 'fund-quarterly',
      paymentSchedule: 'Quarterly',
      returnTermsType: 'Monthly Coupon',
    });
    const afterQuarterly = syncFundingTasks([], quarterlyFacility);
    const qCoupon = afterQuarterly.find((t) => t.id === 'task-funding-coupon-fund-quarterly');
    expect(qCoupon?.recurrence).toBe('Quarterly');

    // Bi-Annual maps cleanly to Quarterly union with descriptive note
    const biAnnualFacility = makeFunding({
      id: 'fund-biannual',
      paymentSchedule: 'Bi-Annual',
      returnTermsType: 'Fixed Interest',
    });
    const afterBiAnnual = syncFundingTasks([], biAnnualFacility);
    const biCoupon = afterBiAnnual.find((t) => t.id === 'task-funding-coupon-fund-biannual');
    expect(biCoupon?.recurrence).toBe('Quarterly');
    expect(biCoupon?.description).toContain('Bi-Annual 6-month cycle');
  });

  it('skips Standby, Settled, Phased Own-Cash, and limits Coupon tasks for Accruing/Matured/At Exit/Bullet/Equity Split', () => {
    // 1. Standby
    expect(syncFundingTasks([], makeFunding({ id: 'f-sb', status: 'Standby' }))).toHaveLength(0);
    // 2. Settled
    expect(syncFundingTasks([], makeFunding({ id: 'f-st', status: 'Settled' }))).toHaveLength(0);
    // 3. Phased Own-Cash (Brick-by-Brick)
    expect(
      syncFundingTasks(
        [],
        makeFunding({ id: 'f-own', fundingType: 'Phased Own-Cash (Brick-by-Brick)' })
      )
    ).toHaveLength(0);

    // 4. Bullet Repayment / Equity Profit Split / At Exit (Maturity) -> Maturity clock only (no Coupon)
    for (const cfg of [
      { id: 'f-bullet', returnTermsType: 'Bullet Repayment' as const },
      { id: 'f-eq', returnTermsType: 'Equity Profit Split' as const },
      { id: 'f-exit', paymentSchedule: 'At Exit (Maturity)' as const },
    ]) {
      const res = syncFundingTasks([], makeFunding(cfg));
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe(`task-funding-maturity-${cfg.id}`);
    }

    // 5. Accruing -> Maturity clock (High), no Coupon clock
    const accruing = syncFundingTasks(
      [],
      makeFunding({ id: 'f-acc', status: 'Accruing', paymentSchedule: 'Monthly Interest' })
    );
    expect(accruing).toHaveLength(1);
    expect(accruing[0].priority).toBe('High');

    // 6. Matured -> Urgent Maturity clock, no Coupon clock
    const matured = syncFundingTasks(
      [],
      makeFunding({ id: 'f-mat', status: 'Matured', maturityDate: '2020-01-15' })
    );
    expect(matured).toHaveLength(1);
    expect(matured[0].priority).toBe('Urgent');
    expect(matured[0].dueDate).toBe(getTodayISO());
  });

  it('preserves Completed status and +7d snooze dates on unrelated updateFunding edits', () => {
    const store = usePortfolioStore.getState();
    const facility = makeFunding({ id: 'fund-snooze-1' });
    store.addFunding(facility);

    // User completes coupon and snoozes maturity by +7d
    const snoozedDueDate = shiftIsoDate(getTodayISO(), 7);
    store.updateTask('task-funding-coupon-fund-snooze-1', { status: 'Completed' });
    store.updateTask('task-funding-maturity-fund-snooze-1', { dueDate: snoozedDueDate });

    // Unrelated edit (interest logged / notes updated)
    store.updateFunding('fund-snooze-1', {
      totalInterestPaidZAR: 17_500,
      lastPaymentReference: 'EFT-TEST-001',
      notes: 'Paid December coupon on time',
    });

    let tasks = usePortfolioStore.getState().tasks;
    expect(tasks.find((t) => t.id === 'task-funding-coupon-fund-snooze-1')?.status).toBe('Completed');
    expect(tasks.find((t) => t.id === 'task-funding-maturity-fund-snooze-1')?.dueDate).toBe(
      snoozedDueDate
    );

    // Changing maturityDate resets maturity clock cleanly
    store.updateFunding('fund-snooze-1', { maturityDate: '2028-09-15' });
    tasks = usePortfolioStore.getState().tasks;
    expect(tasks.find((t) => t.id === 'task-funding-maturity-fund-snooze-1')?.dueDate).toBe(
      '2028-08-16'
    );
  });

  it('creates Urgent/High +2d delay notice and shifts maturity clock on syncFundingWithDealDelay', () => {
    const store = usePortfolioStore.getState();
    const today = getTodayISO();
    const facility = makeFunding({
      id: 'fund-delay-1',
      maturityDate: '2028-06-01',
      originalMaturityDate: '2028-06-01',
    });
    store.addFunding(facility);

    store.syncFundingWithDealDelay('fund-delay-1', 30, 'City of Tshwane Sec 118 delay');

    const tasks = usePortfolioStore.getState().tasks;
    const delayTask = tasks.find((t) => t.id === 'task-funding-delay-fund-delay-1');
    expect(delayTask).toBeDefined();
    expect(delayTask?.dueDate).toBe(shiftIsoDate(today, 2));
    expect(delayTask?.priority).toBe('High');
    expect(delayTask?.title).toContain('+30d Maturity Extension');
    expect(delayTask?.description).toContain('City of Tshwane Sec 118 delay');
    expect(delayTask?.description).toContain('2028-07-01');

    const matTask = tasks.find((t) => t.id === 'task-funding-maturity-fund-delay-1');
    expect(matTask?.dueDate).toBe('2028-06-01'); // 2028-07-01 minus 30d
  });

  it('activates clocks from Standby -> Active, clears pending auto-tasks on Settled (preserving manual), and removes all tasks on deleteFunding', () => {
    const store = usePortfolioStore.getState();
    const facility = makeFunding({ id: 'fund-lifecycle-1', status: 'Standby' });
    store.addFunding(facility);

    expect(
      usePortfolioStore.getState().tasks.some((t) => t.linkedEntity?.id === 'fund-lifecycle-1')
    ).toBe(false);

    // Activate Standby -> Active
    store.updateFunding('fund-lifecycle-1', { status: 'Active' });
    expect(
      usePortfolioStore
        .getState()
        .tasks.some((t) => t.id === 'task-funding-maturity-fund-lifecycle-1')
    ).toBe(true);
    expect(
      usePortfolioStore
        .getState()
        .tasks.some((t) => t.id === 'task-funding-coupon-fund-lifecycle-1')
    ).toBe(true);

    // Add manual task linked to the facility
    store.addTask({
      id: 'manual-fund-task-1',
      title: 'Send signed surety addendum to lender',
      dueDate: '2027-04-01',
      priority: 'Medium',
      status: 'Pending',
      linkedEntity: { type: 'funding', id: 'fund-lifecycle-1', name: 'Ubuntu Private Debt' },
    });

    // Settle -> clears pending auto tasks, preserves manual task
    store.updateFunding('fund-lifecycle-1', { status: 'Settled', totalRepaidZAR: 1_500_000 });
    const afterSettled = usePortfolioStore.getState().tasks;
    expect(afterSettled.some((t) => t.id === 'task-funding-maturity-fund-lifecycle-1')).toBe(false);
    expect(afterSettled.some((t) => t.id === 'task-funding-coupon-fund-lifecycle-1')).toBe(false);
    expect(afterSettled.some((t) => t.id === 'manual-fund-task-1')).toBe(true);

    // Delete -> removes all remaining linked tasks including manual
    store.deleteFunding('fund-lifecycle-1');
    expect(
      usePortfolioStore.getState().tasks.some((t) => t.linkedEntity?.id === 'fund-lifecycle-1')
    ).toBe(false);
  });

  it('clears pending auto-synced funding tasks when developmentSlice.sellDevelopmentUnit auto-settles linked debt', () => {
    const store = usePortfolioStore.getState();
    // Sync fund-dev-ferndale reminders first
    const syncedCount = store.syncFundingReminders('fund-dev-ferndale');
    expect(syncedCount).toBeGreaterThan(0);
    expect(
      usePortfolioStore
        .getState()
        .tasks.some((t) => t.id === 'task-funding-maturity-fund-dev-ferndale')
    ).toBe(true);

    // dev-1 has 1,450,000 remaining limit/repaid delta; selling 2 units settles fund-dev-ferndale
    const dev1 = INITIAL_DEVELOPMENTS[0];
    expect(dev1.linkedFundingSourceId).toBe('fund-dev-ferndale');
    store.sellDevelopmentUnit('dev-1', 'dev1-u3', 'Buyer One', 1_395_000);
    store.sellDevelopmentUnit('dev-1', 'dev1-u4', 'Buyer Two', 1_425_000);

    const updatedFacility = usePortfolioStore
      .getState()
      .funding.find((f) => f.id === 'fund-dev-ferndale');
    expect(updatedFacility?.status).toBe('Settled');

    const remainingAutoTasks = usePortfolioStore
      .getState()
      .tasks.filter(
        (t) =>
          t.linkedEntity?.id === 'fund-dev-ferndale' &&
          t.status === 'Pending' &&
          isAutoSyncedTaskId(t.id)
      );
    expect(remainingAutoTasks).toHaveLength(0);
  });

  it('keeps INITIAL_TASKS untouched and supports countMissingFundingReminders + syncFundingReminders', () => {
    const store = usePortfolioStore.getState();
    expect(store.tasks.length).toBe(INITIAL_TASKS.length);

    const fund1 = store.funding.find((f) => f.id === 'fund-1')!;
    const missing = countMissingFundingReminders(store.tasks, fund1);
    expect(missing).toBe(2); // Maturity + Monthly Coupon

    const added = store.syncFundingReminders('fund-1');
    expect(added).toBe(2);
    expect(countMissingFundingReminders(usePortfolioStore.getState().tasks, fund1)).toBe(0);
  });
});
