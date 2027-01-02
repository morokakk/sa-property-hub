import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  DEMO_DEV_IDS,
  DEMO_DEVELOPMENT_IDS,
  DEMO_RENTAL_IDS,
  DEMO_FLIP_IDS,
  DEMO_OPP_IDS,
  DEMO_FUNDING_IDS,
  DEMO_TASK_IDS,
  DEMO_BOQ_IDS,
  isDemoTask,
  countRemainingDemoItems,
  hasAnyDemoItems,
  formatDemoItemsBreakdown,
} from '@/lib/db/mergePortfolioState';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_DEVELOPMENTS,
  INITIAL_OPPORTUNITIES,
  INITIAL_FUNDING,
  INITIAL_TASKS,
  INITIAL_SUPPLIERS,
  INITIAL_MUNICIPAL_DIRECTORY,
  INITIAL_INVESTOR_PROFILE,
} from '@/lib/store/initialData';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import {
  hydrateNow,
  startPortfolioMutationListener,
  cancelPendingPush,
  __resetAutoCloudSyncForTests,
  SYNC_DEBOUNCE_MS,
} from '@/hooks/useAutoCloudSync';
import { hydrateFromCloud, isApplyingCloudSnapshot } from '@/lib/db/hydrateFromCloud';
import { migrateToCloud } from '@/lib/db/migrateToCloud';
import type {
  RentalProperty,
  FlipProject,
  DevelopmentProject,
  OpportunityDeal,
  FundingSource,
  TaskItem,
  LocalSupplier,
  MunicipalContact,
} from '@/types';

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

function makeRealRental(id = 'real-rental-1'): RentalProperty {
  return {
    ...INITIAL_RENTALS[0],
    id,
    title: 'Real Bryanston Townhouse',
    address: '99 Bryanston Drive, Sandton',
    leases: [],
    maintenanceHistory: [],
    utilityStatements: [],
    meterReadings: [],
    meterRegistry: [],
    paymentRecords: [],
    applicants: [],
  };
}

function makeRealFlip(id = 'real-flip-1'): FlipProject {
  return {
    ...INITIAL_FLIPS[0],
    id,
    title: 'Real Linden Renovation',
    address: '12 4th Avenue, Linden',
    boq: [
      {
        id: 'real-boq-1',
        category: 'Painting & Finishes',
        itemDescription: 'Exterior repaint',
        unit: 'lump sum',
        quantity: 1,
        baselineUnitCostZAR: 25_000,
        baselineTotalZAR: 25_000,
        actualCostZAR: 20_000,
        varianceZAR: -5_000,
        supplierOrContractor: 'Real Contractor',
        status: 'In Progress',
      },
    ],
  };
}

function makeRealDevelopment(id = 'real-dev-1'): DevelopmentProject {
  return {
    ...INITIAL_DEVELOPMENTS[0],
    id,
    title: 'Real Midrand 4-Unit Cluster',
    address: '45 Lever Road, Midrand',
  };
}

function makeRealOpportunity(id = 'real-opp-1'): OpportunityDeal {
  return {
    ...INITIAL_OPPORTUNITIES[0],
    id,
    title: 'Real Fourways Bargain',
    address: '8 Cedar Road, Fourways',
  };
}

function makeRealFunding(id = 'real-fund-1'): FundingSource {
  return {
    ...INITIAL_FUNDING[0],
    id,
    lenderName: 'Real Private Backer',
  };
}

function makeTask(id: string, linkedId?: string, linkedType: TaskItem['linkedEntity']['type'] = 'rental'): TaskItem {
  return {
    id,
    title: `Task ${id}`,
    dueDate: '2027-02-01',
    priority: 'Medium',
    status: 'Pending',
    linkedEntity: linkedId
      ? { type: linkedType, id: linkedId, name: `Entity ${linkedId}` }
      : { type: 'general', name: 'General' },
    createdAt: '2027-01-01T00:00:00Z',
  };
}

describe('clearDemoItemsOnly & demo-detection helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    __resetAutoCloudSyncForTests();
    isApplyingCloudSnapshot.current = false;
    usePortfolioStore.getState().resetToDemoData();
  });

  afterEach(() => {
    cancelPendingPush();
    vi.useRealTimers();
    isApplyingCloudSnapshot.current = false;
  });

  describe('pure demo-detection helpers', () => {
    it('exports DEMO_DEVELOPMENT_IDS as an alias of DEMO_DEV_IDS', () => {
      expect(DEMO_DEVELOPMENT_IDS).toBe(DEMO_DEV_IDS);
      expect(DEMO_DEVELOPMENT_IDS.has('dev-1')).toBe(true);
      expect(DEMO_DEVELOPMENT_IDS.has('dev-2')).toBe(true);
    });

    it('counts all stock demo items accurately and formats breakdown', () => {
      const counts = countRemainingDemoItems({
        rentals: INITIAL_RENTALS,
        flips: INITIAL_FLIPS,
        developments: INITIAL_DEVELOPMENTS,
        opportunities: INITIAL_OPPORTUNITIES,
        funding: INITIAL_FUNDING,
        tasks: INITIAL_TASKS,
      });

      expect(counts).toEqual({
        rentals: 4,
        flips: 4,
        developments: 2,
        opportunities: 5,
        funding: 5,
        tasks: 19,
        total: 39,
      });
      expect(
        hasAnyDemoItems({
          rentals: INITIAL_RENTALS,
          flips: INITIAL_FLIPS,
          developments: INITIAL_DEVELOPMENTS,
          opportunities: INITIAL_OPPORTUNITIES,
          funding: INITIAL_FUNDING,
          tasks: INITIAL_TASKS,
        })
      ).toBe(true);
      expect(formatDemoItemsBreakdown(counts)).toBe(
        '4 rentals, 4 flips, 2 developments, 5 opportunities, 5 funding facilities, 19 tasks'
      );
    });

    it('handles mixed and real-only portfolios and singular pluralization', () => {
      const mixed = countRemainingDemoItems({
        rentals: [INITIAL_RENTALS[0], makeRealRental()],
        flips: [INITIAL_FLIPS[0]],
        developments: [INITIAL_DEVELOPMENTS[0]],
        opportunities: [INITIAL_OPPORTUNITIES[0]],
        funding: [INITIAL_FUNDING[0]],
        tasks: [INITIAL_TASKS[0], makeTask('real-task-1')],
      });
      expect(mixed).toEqual({
        rentals: 1,
        flips: 1,
        developments: 1,
        opportunities: 1,
        funding: 1,
        tasks: 1,
        total: 6,
      });
      expect(formatDemoItemsBreakdown(mixed)).toBe(
        '1 rental, 1 flip, 1 development, 1 opportunity, 1 funding facility, 1 task'
      );

      const realOnly = countRemainingDemoItems({
        rentals: [makeRealRental()],
        flips: [makeRealFlip()],
        developments: [makeRealDevelopment()],
        opportunities: [makeRealOpportunity()],
        funding: [makeRealFunding()],
        tasks: [makeTask('real-task-1', 'real-rental-1')],
      });
      expect(realOnly.total).toBe(0);
      expect(
        hasAnyDemoItems({
          rentals: [makeRealRental()],
          flips: [makeRealFlip()],
          developments: [makeRealDevelopment()],
          opportunities: [makeRealOpportunity()],
          funding: [makeRealFunding()],
          tasks: [makeTask('real-task-1', 'real-rental-1')],
        })
      ).toBe(false);
    });

    it('classifies auto-synced demo tasks as demo while protecting manual, mandate, and accountant tasks', () => {
      expect(isDemoTask(makeTask('task-flip-rcc-flip-1', 'flip-1', 'flip'))).toBe(true);
      expect(isDemoTask(makeTask('task-lease-expiry-lease-99', 'rental-1', 'rental'))).toBe(true);
      expect(isDemoTask(makeTask('task-manual-on-demo', 'rental-1', 'rental'))).toBe(false);
      expect(isDemoTask(makeTask('task-flip-rcc-real-flip-1', 'real-flip-1', 'flip'))).toBe(false);
      expect(isDemoTask(makeTask('task-mandate-expiry-m1', 'rental-1', 'rental'))).toBe(false);
      expect(isDemoTask(makeTask('task-mandate-custom-1', 'rental-2', 'rental'))).toBe(false);
      expect(isDemoTask(makeTask('task-accountant-expiry-e1', 'rental-1', 'rental'))).toBe(false);
    });
  });

  describe('clearDemoItemsOnly() store action', () => {
    it('removes all demo items, derived auto-synced demo tasks, and demo proposal overrides while keeping user data and directories intact', () => {
      const customSupplier: LocalSupplier = {
        id: 'real-sup-1',
        name: 'Real Plumbers CC',
        category: 'Plumbing Supplies',
        branchLocation: 'Sandton',
        phone: '+27 11 555 0000',
        hasCoC: true,
        rating: 5,
      };
      const customMuni: MunicipalContact = {
        id: 'real-muni-1',
        municipalityName: 'Custom Metro',
        shortCode: 'CMT',
        revenueEmail: 'billing@custommetro.gov.za',
        phone: '011 555 1234',
        isCustom: true,
      };
      const customProfile = {
        ...INITIAL_INVESTOR_PROFILE,
        entityName: 'Apex Family Trust',
      };
      const customAi = {
        provider: 'anthropic' as const,
        model: 'claude-sonnet-4-6',
        apiKey: 'sk-test-keep',
      };

      const extraAutoDemoTask = makeTask('task-flip-rcc-flip-1', 'flip-1', 'flip');
      const manualTaskOnDemo = makeTask('user-task-on-demo', 'rental-1', 'rental');
      const mandateTaskOnDemo = makeTask('task-mandate-expiry-mandate-1', 'rental-1', 'rental');
      const accountantTaskOnDemo = makeTask('task-accountant-expiry-eng-1', 'rental-1', 'rental');
      const realTask = makeTask('user-task-1', 'real-rental-1', 'rental');

      usePortfolioStore.setState({
        rentals: [...INITIAL_RENTALS, makeRealRental()],
        flips: [...INITIAL_FLIPS, makeRealFlip()],
        developments: [...INITIAL_DEVELOPMENTS, makeRealDevelopment()],
        opportunities: [...INITIAL_OPPORTUNITIES, makeRealOpportunity()],
        funding: [...INITIAL_FUNDING, makeRealFunding()],
        tasks: [
          ...INITIAL_TASKS,
          extraAutoDemoTask,
          manualTaskOnDemo,
          mandateTaskOnDemo,
          accountantTaskOnDemo,
          realTask,
        ],
        suppliers: [...INITIAL_SUPPLIERS, customSupplier],
        municipalDirectory: [...INITIAL_MUNICIPAL_DIRECTORY, customMuni],
        investorProfile: customProfile,
        aiSettings: customAi,
        completedGuideSteps: ['step-1', 'step-2'],
        liquidCapitalReserve: 925_000,
        proposalOverridesByDealId: {
          'rental-1': { executiveSummary: 'Demo override' },
          'real-rental-1': { executiveSummary: 'Real override' },
        },
      });

      const removed = usePortfolioStore.getState().clearDemoItemsOnly();
      // 39 stock demo items + 1 extra auto-synced demo task (task-flip-rcc-flip-1)
      expect(removed).toBe(40);

      const after = usePortfolioStore.getState();
      expect(hasAnyDemoItems(after)).toBe(false);

      expect(after.rentals.map((r) => r.id)).toEqual(['real-rental-1']);
      expect(after.flips.map((f) => f.id)).toEqual(['real-flip-1']);
      expect(after.developments.map((d) => d.id)).toEqual(['real-dev-1']);
      expect(after.opportunities.map((o) => o.id)).toEqual(['real-opp-1']);
      expect(after.funding.map((f) => f.id)).toEqual(['real-fund-1']);
      expect(after.tasks.map((t) => t.id)).toEqual([
        'user-task-on-demo',
        'task-mandate-expiry-mandate-1',
        'task-accountant-expiry-eng-1',
        'user-task-1',
      ]);

      // Preserved non-demo & directory state
      expect(after.suppliers.some((s) => s.id === 'real-sup-1')).toBe(true);
      expect(after.suppliers.length).toBe(INITIAL_SUPPLIERS.length + 1);
      expect(after.municipalDirectory.some((m) => m.id === 'real-muni-1')).toBe(true);
      expect(after.investorProfile.entityName).toBe('Apex Family Trust');
      expect(after.aiSettings.apiKey).toBe('sk-test-keep');
      expect(after.completedGuideSteps).toEqual(['step-1', 'step-2']);
      expect(after.liquidCapitalReserve).toBe(925_000);
      expect(after.proposalOverridesByDealId).toEqual({
        'real-rental-1': { executiveSummary: 'Real override' },
      });

      // Idempotent on second call
      expect(usePortfolioStore.getState().clearDemoItemsOnly()).toBe(0);
    });
  });

  describe('cloud sync demo-ID tombstoning', () => {
    it('marks affected slices dirty and records explicitDeletes only for removed demo IDs (including N -> 0 and demo flip BOQ items)', async () => {
      vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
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

      const unsub = startPortfolioMutationListener();
      try {
        // Keep 1 real rental so rentals drops 5 -> 1; all other collections drop N -> 0
        usePortfolioStore.setState({
          rentals: [...INITIAL_RENTALS, makeRealRental()],
          flips: [...INITIAL_FLIPS],
          developments: [...INITIAL_DEVELOPMENTS],
          opportunities: [...INITIAL_OPPORTUNITIES],
          funding: [...INITIAL_FUNDING],
          tasks: [...INITIAL_TASKS],
        });
        await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);
        vi.mocked(migrateToCloud).mockClear();

        vi.mocked(migrateToCloud).mockResolvedValueOnce({
          success: true,
          counts: {
            profile: 0,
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

        const expectedBoqIds = INITIAL_FLIPS.flatMap((f) => f.boq.map((b) => b.id));
        const removed = usePortfolioStore.getState().clearDemoItemsOnly();
        expect(removed).toBe(39);

        await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);
        expect(migrateToCloud).toHaveBeenCalledTimes(1);

        const pushArg = vi.mocked(migrateToCloud).mock.calls[0]?.[0];
        expect(pushArg?.dirtySlices?.has('rentals')).toBe(true);
        expect(pushArg?.dirtySlices?.has('flips')).toBe(true);
        expect(pushArg?.dirtySlices?.has('developments')).toBe(true);
        expect(pushArg?.dirtySlices?.has('opportunities')).toBe(true);
        expect(pushArg?.dirtySlices?.has('funding')).toBe(true);
        expect(pushArg?.dirtySlices?.has('tasks')).toBe(true);
        expect(pushArg?.dirtySlices?.has('suppliers')).toBe(false);
        expect(pushArg?.dirtySlices?.has('investorProfile')).toBe(false);

        const deletes = pushArg?.explicitDeletes;
        expect(deletes).toBeDefined();
        expect(new Set(deletes?.properties)).toEqual(DEMO_RENTAL_IDS);
        expect(deletes?.properties).not.toContain('real-rental-1');
        expect(new Set(deletes?.flips)).toEqual(DEMO_FLIP_IDS);
        expect(new Set(deletes?.developments)).toEqual(DEMO_DEV_IDS);
        expect(new Set(deletes?.opportunities)).toEqual(DEMO_OPP_IDS);
        expect(new Set(deletes?.funding_sources)).toEqual(DEMO_FUNDING_IDS);
        expect(new Set(deletes?.tasks)).toEqual(DEMO_TASK_IDS);
        expect(new Set(deletes?.boq_items)).toEqual(new Set(expectedBoqIds));
        expect(expectedBoqIds.every((id) => DEMO_BOQ_IDS.has(id))).toBe(true);
      } finally {
        unsub();
      }
    });

    it('never adds non-demo IDs to explicitDeletes on bulk N -> 0 removal (DBSYNC-01 guard preserved)', async () => {
      vi.mocked(hydrateFromCloud).mockResolvedValueOnce({ success: true, hydrated: true });
      await hydrateNow();

      vi.mocked(migrateToCloud).mockResolvedValue({
        success: true,
        counts: {
          profile: 0,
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
        usePortfolioStore.setState({
          rentals: [makeRealRental('real-r1'), makeRealRental('real-r2')],
        });
        await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);
        vi.mocked(migrateToCloud).mockClear();

        usePortfolioStore.setState({ rentals: [] });
        await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS);

        expect(migrateToCloud).toHaveBeenCalledTimes(1);
        const pushArg = vi.mocked(migrateToCloud).mock.calls[0]?.[0];
        expect(pushArg?.explicitDeletes?.properties).toBeUndefined();
      } finally {
        unsub();
      }
    });
  });
});
