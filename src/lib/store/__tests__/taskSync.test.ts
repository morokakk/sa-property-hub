import { describe, it, expect, beforeEach } from 'vitest';
import {
  usePortfolioStore,
  syncFlipTasks,
  syncAgmReminderTask,
  syncDevelopmentApprovalTasks,
  countMissingFlipReminders,
  countMissingDevelopmentReminders,
} from '../usePortfolioStore';
import { INITIAL_DEVELOPMENTS, INITIAL_FLIPS, INITIAL_TASKS } from '../initialData';
import type { DevelopmentProject, FlipProject, TaskItem } from '@/types';

function makeFlip(overrides: Partial<FlipProject> = {}): FlipProject {
  const base = JSON.parse(JSON.stringify(INITIAL_FLIPS[0])) as FlipProject;
  return {
    ...base,
    id: 'flip-sync-test',
    title: 'Rosebank Townhouse Flip',
    status: 'Active',
    agmDate: undefined,
    targetCompletionDate: '2027-06-30',
    occupantRisk: undefined,
    municipalClearance: {
      sec118ArrearsZAR: 18_500,
      advanceCouncilDepositZAR: 14_000,
      rccApplicationDate: '2027-05-01',
      rccStatus: 'Pending Application',
    },
    cocChecklist: {
      electrical: { type: 'Electrical', status: 'Pending Inspection' },
      electricFence: { type: 'Electric Fence', status: 'Certified / Valid' },
      gas: { type: 'Gas', status: 'Pending Inspection' },
      approvedPlansSG: { type: 'Approved SG Plans', status: 'Not Applicable' },
      plumbing: { type: 'Plumbing (Cape Town)', status: 'Not Applicable' },
      beetle: { type: 'Beetle', status: 'Not Applicable' },
    },
    ...overrides,
  };
}

function makeDevelopment(overrides: Partial<DevelopmentProject> = {}): DevelopmentProject {
  const base = JSON.parse(JSON.stringify(INITIAL_DEVELOPMENTS[0])) as DevelopmentProject;
  return {
    ...base,
    id: 'dev-sync-test',
    title: 'Bryanston Cluster Development',
    currentPhase: 'Land & Paper Rights',
    approvals: {
      splumaRezoningSubdivision: { status: 'Not Started' },
      sgDiagramApproval: { status: 'Not Started' },
      municipalBuildingPlans: { status: 'Not Started' },
      nhbrcEnrolment: { status: 'Not Started' },
      sectionalTitleRegister: { status: 'Not Started' },
      occupancyCertificate: { status: 'Not Started' },
    },
    ...overrides,
  };
}

describe('taskSync & Lifecycle Cleanup Engine', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  describe('syncFlipTasks deterministic rules', () => {
    it('generates RCC, Target Exit (-14d), Rolled-Up Pending CoCs (-21d), AGM (-14d), and PIE Act Eviction tasks', () => {
      const flip = makeFlip({
        agmDate: '2027-04-20',
        occupantRisk: {
          occupancyStatus: 'unlawful_occupant',
          evictionRequired: true,
          evictionJurisdiction: 'high_court',
          estimatedEvictionDelayDays: 240,
          budgetedLegalEvictionCostZAR: 85_000,
          monthlySiteSecurityZAR: 4_000,
          totalEvictionCarryingCostZAR: 150_000,
        },
      });

      const tasks = syncFlipTasks([], flip);

      const agm = tasks.find((t) => t.id === 'task-agm-flip-sync-test');
      const rcc = tasks.find((t) => t.id === 'task-flip-rcc-flip-sync-test');
      const exit = tasks.find((t) => t.id === 'task-flip-exit-flip-sync-test');
      const coc = tasks.find((t) => t.id === 'task-flip-coc-flip-sync-test');
      const eviction = tasks.find((t) => t.id === 'task-flip-eviction-flip-sync-test');

      expect(agm?.dueDate).toBe('2027-04-06');
      expect(rcc?.priority).toBe('High');
      expect(rcc?.dueDate).toBe('2027-05-15'); // rccApplicationDate + 14d
      expect(exit?.dueDate).toBe('2027-06-16'); // targetCompletionDate - 14d
      expect(coc?.title).toContain('2 pending CoCs');
      expect(coc?.description).toContain('Electrical, Gas');
      expect(coc?.dueDate).toBe('2027-06-09'); // targetCompletionDate - 21d
      expect(eviction?.priority).toBe('Urgent');
      expect(eviction?.title).toContain('PIE Act Section 4(2) eviction');
      expect(eviction?.description).toContain('High Court');
    });

    it('escalates Disputed Section 118 RCC to Urgent and removes pending RCC when Certificate Issued', () => {
      const disputedFlip = makeFlip({
        municipalClearance: {
          sec118ArrearsZAR: 45_000,
          advanceCouncilDepositZAR: 15_000,
          rccStatus: 'Disputed',
          disputeNotes: 'CoJ duplicate billing',
        },
      });

      const tasks = syncFlipTasks([], disputedFlip);
      const rcc = tasks.find((t) => t.id === 'task-flip-rcc-flip-sync-test');
      expect(rcc?.priority).toBe('Urgent');
      expect(rcc?.title).toContain('Resolve Section 118 Municipal Dispute');

      const clearedFlip = makeFlip({
        municipalClearance: {
          sec118ArrearsZAR: 0,
          advanceCouncilDepositZAR: 15_000,
          rccStatus: 'Certificate Issued',
        },
      });
      const afterCleared = syncFlipTasks(tasks, clearedFlip, disputedFlip);
      expect(afterCleared.find((t) => t.id === 'task-flip-rcc-flip-sync-test')).toBeUndefined();
    });

    it('clears rolled-up CoC task once all pending certificates are certified or N/A', () => {
      const flip = makeFlip();
      const tasks = syncFlipTasks([], flip);
      expect(tasks.some((t) => t.id === 'task-flip-coc-flip-sync-test')).toBe(true);

      const certifiedFlip = makeFlip({
        cocChecklist: {
          electrical: { type: 'Electrical', status: 'Certified / Valid' },
          electricFence: { type: 'Electric Fence', status: 'Certified / Valid' },
          gas: { type: 'Gas', status: 'Certified / Valid' },
          approvedPlansSG: { type: 'Approved SG Plans', status: 'Not Applicable' },
          plumbing: { type: 'Plumbing (Cape Town)', status: 'Not Applicable' },
          beetle: { type: 'Beetle', status: 'Not Applicable' },
        },
      });
      const updated = syncFlipTasks(tasks, certifiedFlip, flip);
      expect(updated.some((t) => t.id === 'task-flip-coc-flip-sync-test')).toBe(false);
    });
  });

  describe('syncDevelopmentApprovalTasks objection handling', () => {
    it('creates Urgent task on Objection / Query even when targetApprovalDate is unset', () => {
      const dev = makeDevelopment({
        approvals: {
          splumaRezoningSubdivision: {
            status: 'Objection / Query',
            referenceNo: 'SPL-2027-01',
          },
          sgDiagramApproval: { status: 'Not Started' },
          municipalBuildingPlans: { status: 'Not Started' },
          nhbrcEnrolment: { status: 'Not Started' },
          sectionalTitleRegister: { status: 'Not Started' },
          occupancyCertificate: { status: 'Not Started' },
        },
      });

      const tasks = syncDevelopmentApprovalTasks([], dev.id, dev.title, dev.approvals);
      const splumaTask = tasks.find(
        (t) => t.id === 'task-dev-approval-dev-sync-test-splumaRezoningSubdivision'
      );
      expect(splumaTask).toBeDefined();
      expect(splumaTask?.priority).toBe('Urgent');
      expect(splumaTask?.title).toContain('Statutory Objection');

      const approvedApprovals = {
        ...dev.approvals,
        splumaRezoningSubdivision: { status: 'Approved' as const, approvedDate: '2027-03-01' },
      };
      const cleaned = syncDevelopmentApprovalTasks(
        tasks,
        dev.id,
        dev.title,
        approvedApprovals,
        dev.approvals
      );
      expect(
        cleaned.find((t) => t.id === 'task-dev-approval-dev-sync-test-splumaRezoningSubdivision')
      ).toBeUndefined();
    });
  });

  describe('Zero-Schema Snooze & Completion Protection', () => {
    it('preserves user +7d snooze and Completed status on Flips unless source date/status changes', () => {
      const flip = makeFlip({ agmDate: '2027-08-20' });
      const initialTasks = syncFlipTasks([], flip);

      // Simulate user snoozing Exit task +7d and completing CoC task
      const snoozedAndCompleted = initialTasks.map((t) => {
        if (t.id === 'task-flip-exit-flip-sync-test') {
          return { ...t, dueDate: '2027-07-05' };
        }
        if (t.id === 'task-flip-coc-flip-sync-test') {
          return { ...t, status: 'Completed' as const };
        }
        if (t.id === 'task-agm-flip-sync-test') {
          return { ...t, dueDate: '2027-08-18', status: 'Completed' as const };
        }
        return t;
      });

      // Unrelated edit (e.g. notes/phase) must NOT reset snooze or Completed status
      const phaseEditedFlip = { ...flip, currentPhase: 'First Fix (Plumbing/Elec)' as const };
      const afterUnrelatedEdit = syncFlipTasks(snoozedAndCompleted, phaseEditedFlip, flip);

      expect(afterUnrelatedEdit.find((t) => t.id === 'task-flip-exit-flip-sync-test')?.dueDate).toBe(
        '2027-07-05'
      );
      expect(afterUnrelatedEdit.find((t) => t.id === 'task-flip-coc-flip-sync-test')?.status).toBe(
        'Completed'
      );
      expect(afterUnrelatedEdit.find((t) => t.id === 'task-agm-flip-sync-test')?.status).toBe(
        'Completed'
      );
      expect(afterUnrelatedEdit.find((t) => t.id === 'task-agm-flip-sync-test')?.dueDate).toBe(
        '2027-08-18'
      );

      // Now change targetCompletionDate -> Exit & CoC should recompute & reopen
      const dateChangedFlip = { ...phaseEditedFlip, targetCompletionDate: '2027-09-30' };
      const afterSourceChange = syncFlipTasks(
        afterUnrelatedEdit,
        dateChangedFlip,
        phaseEditedFlip
      );
      expect(afterSourceChange.find((t) => t.id === 'task-flip-exit-flip-sync-test')?.dueDate).toBe(
        '2027-09-16'
      );
      expect(afterSourceChange.find((t) => t.id === 'task-flip-coc-flip-sync-test')?.status).toBe(
        'Pending'
      );
    });

    it('preserves Completed status and snooze on Developments and AGMs unless underlying trigger changes', () => {
      const dev = makeDevelopment({
        approvals: {
          ...makeDevelopment().approvals,
          municipalBuildingPlans: {
            status: 'Submitted',
            targetApprovalDate: '2027-10-20',
            referenceNo: 'BP-101',
          },
        },
      });
      const initialTasks = syncDevelopmentApprovalTasks([], dev.id, dev.title, dev.approvals);
      const snoozed = initialTasks.map((t) =>
        t.id === 'task-dev-approval-dev-sync-test-municipalBuildingPlans'
          ? { ...t, dueDate: '2027-10-18', status: 'Completed' as const }
          : t
      );

      // Updating only referenceNo (same targetApprovalDate and status) preserves snooze & Completed
      const refUpdatedApprovals = {
        ...dev.approvals,
        municipalBuildingPlans: {
          ...dev.approvals.municipalBuildingPlans,
          referenceNo: 'BP-101-REV2',
        },
      };
      const afterRefEdit = syncDevelopmentApprovalTasks(
        snoozed,
        dev.id,
        dev.title,
        refUpdatedApprovals,
        dev.approvals
      );
      const preserved = afterRefEdit.find(
        (t) => t.id === 'task-dev-approval-dev-sync-test-municipalBuildingPlans'
      );
      expect(preserved?.dueDate).toBe('2027-10-18');
      expect(preserved?.status).toBe('Completed');

      // Direct AGM helper snooze check
      const agmTasks = syncAgmReminderTask([], 'rental', 'r-1', 'Unit A', '2027-11-20');
      const snoozedAgm = [{ ...agmTasks[0], dueDate: '2027-11-18' }];
      const afterSameAgm = syncAgmReminderTask(
        snoozedAgm,
        'rental',
        'r-1',
        'Unit A (Renamed)',
        '2027-11-20',
        '2027-11-20'
      );
      expect(afterSameAgm[0].dueDate).toBe('2027-11-18');
    });
  });

  describe('Store Slice Lifecycle Cleanup & Backfill Actions', () => {
    it('leaves stock INITIAL_TASKS untouched and calculates missing reminders accurately', () => {
      const state = usePortfolioStore.getState();
      expect(state.tasks.length).toBe(INITIAL_TASKS.length);
      expect(countMissingFlipReminders(state.tasks, state.flips[0])).toBeGreaterThan(0);

      const added = state.syncFlipReminders(state.flips[0].id);
      expect(added).toBeGreaterThan(0);
      expect(countMissingFlipReminders(usePortfolioStore.getState().tasks, state.flips[0])).toBe(0);
    });

    it('cleans up pending auto-synced tasks on markFlipAsCompleted while preserving manual tasks, and restores on reopenFlip', () => {
      const store = usePortfolioStore.getState();
      const flip = makeFlip({ id: 'flip-lifecycle-1', title: 'Lifecycle Flip' });
      store.addFlip(flip);

      // Add a manual task linked to the same flip
      store.addTask({
        id: 'manual-flip-task-1',
        title: 'Meet interior designer on site',
        dueDate: '2027-05-10',
        priority: 'Medium',
        status: 'Pending',
        linkedEntity: { type: 'flip', id: flip.id, name: flip.title },
      });

      expect(
        usePortfolioStore
          .getState()
          .tasks.some((t) => t.id === `task-flip-exit-${flip.id}`)
      ).toBe(true);

      store.markFlipAsCompleted(flip.id, 3_500_000, 600_000, '2027-06-01');
      let tasksAfterSold = usePortfolioStore.getState().tasks;
      expect(tasksAfterSold.some((t) => t.id === `task-flip-exit-${flip.id}`)).toBe(false);
      expect(tasksAfterSold.some((t) => t.id === `task-flip-rcc-${flip.id}`)).toBe(false);
      expect(tasksAfterSold.some((t) => t.id === 'manual-flip-task-1')).toBe(true);

      store.reopenFlip(flip.id);
      tasksAfterSold = usePortfolioStore.getState().tasks;
      expect(tasksAfterSold.some((t) => t.id === `task-flip-exit-${flip.id}`)).toBe(true);

      store.deleteFlip(flip.id);
      expect(
        usePortfolioStore.getState().tasks.some((t) => t.linkedEntity?.id === flip.id)
      ).toBe(false);
    });

    it('cleans up pending auto-synced tasks on final BRRRR conversion and development completion/deletion', () => {
      const store = usePortfolioStore.getState();
      const flip = makeFlip({ id: 'flip-brrrr-clean', title: 'BRRRR Clean Flip', numberOfUnits: 1 });
      store.addFlip(flip);
      expect(
        usePortfolioStore.getState().tasks.some((t) => t.id === `task-flip-exit-${flip.id}`)
      ).toBe(true);

      store.convertFlipToRental({
        flipId: flip.id,
        initialGrossRentZAR: 15_000,
        marketValuationZAR: 2_000_000,
      });
      expect(
        usePortfolioStore.getState().tasks.some((t) => t.id === `task-flip-exit-${flip.id}`)
      ).toBe(false);

      // Development completion & deletion + backfill
      const dev = makeDevelopment({
        id: 'dev-lifecycle-1',
        approvals: {
          ...makeDevelopment().approvals,
          nhbrcEnrolment: { status: 'Submitted', targetApprovalDate: '2027-08-30' },
        },
      });
      store.addDevelopment(dev);
      store.addTask({
        id: 'manual-dev-task-1',
        title: 'Sign QS appointment letter',
        dueDate: '2027-04-01',
        priority: 'High',
        status: 'Pending',
        linkedEntity: { type: 'development', id: dev.id, name: dev.title },
      });

      expect(
        usePortfolioStore
          .getState()
          .tasks.some((t) => t.id === `task-dev-approval-${dev.id}-nhbrcEnrolment`)
      ).toBe(true);

      store.updateDevelopment(dev.id, { currentPhase: 'Completed' });
      expect(
        usePortfolioStore
          .getState()
          .tasks.some((t) => t.id === `task-dev-approval-${dev.id}-nhbrcEnrolment`)
      ).toBe(false);
      expect(
        usePortfolioStore.getState().tasks.some((t) => t.id === 'manual-dev-task-1')
      ).toBe(true);

      // Reopen dev phase and test backfill count
      store.updateDevelopment(dev.id, { currentPhase: 'Superstructure' });
      expect(
        countMissingDevelopmentReminders(
          usePortfolioStore.getState().tasks,
          usePortfolioStore.getState().developments.find((d) => d.id === dev.id)!
        )
      ).toBe(0);

      store.deleteDevelopment(dev.id);
      expect(
        usePortfolioStore.getState().tasks.some((t) => t.linkedEntity?.id === dev.id)
      ).toBe(false);
    });
  });
});
