import { describe, it, expect } from 'vitest';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_DEVELOPMENTS,
  INITIAL_OPPORTUNITIES,
  INITIAL_FUNDING,
  INITIAL_TASKS,
  INITIAL_SUPPLIERS,
  INITIAL_INVESTOR_PROFILE,
} from '@/lib/store/initialData';
import {
  DEMO_RENTAL_IDS,
  DEMO_FLIP_IDS,
  DEMO_DEV_IDS,
  DEMO_BOQ_IDS,
  DEMO_OPP_IDS,
  DEMO_FUNDING_IDS,
  DEMO_TASK_IDS,
  DEMO_SUPPLIER_IDS,
} from '@/lib/db/mergePortfolioState';
import { isStockDemoState } from '@/lib/db/migrateToCloud';
import { SUPPLIER_CATEGORIES } from '@/components/common/SupplierDirectoryModal';
import {
  syncFlipTasks,
  countMissingFlipReminders,
} from '@/lib/store/utils/taskSync';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';

const EMOJI_RE =
  /[\u{1F300}-\u{1F5FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1F1E0}-\u{1F1FF}]/u;

describe('initialData.ts Integrity & Feature Coverage', () => {
  it('registers 100% of INITIAL_* record IDs and BOQ IDs in DEMO_*_IDS', () => {
    for (const r of INITIAL_RENTALS) {
      expect(DEMO_RENTAL_IDS.has(r.id), `Missing DEMO_RENTAL_IDS: ${r.id}`).toBe(true);
    }
    for (const f of INITIAL_FLIPS) {
      expect(DEMO_FLIP_IDS.has(f.id), `Missing DEMO_FLIP_IDS: ${f.id}`).toBe(true);
      for (const b of f.boq) {
        expect(DEMO_BOQ_IDS.has(b.id), `Missing DEMO_BOQ_IDS: ${b.id}`).toBe(true);
      }
    }
    for (const d of INITIAL_DEVELOPMENTS) {
      expect(DEMO_DEV_IDS.has(d.id), `Missing DEMO_DEV_IDS: ${d.id}`).toBe(true);
    }
    for (const o of INITIAL_OPPORTUNITIES) {
      expect(DEMO_OPP_IDS.has(o.id), `Missing DEMO_OPP_IDS: ${o.id}`).toBe(true);
    }
    for (const f of INITIAL_FUNDING) {
      expect(DEMO_FUNDING_IDS.has(f.id), `Missing DEMO_FUNDING_IDS: ${f.id}`).toBe(true);
    }
    for (const t of INITIAL_TASKS) {
      expect(DEMO_TASK_IDS.has(t.id), `Missing DEMO_TASK_IDS: ${t.id}`).toBe(true);
    }
    for (const s of INITIAL_SUPPLIERS) {
      expect(DEMO_SUPPLIER_IDS.has(s.id), `Missing DEMO_SUPPLIER_IDS: ${s.id}`).toBe(true);
    }
  });

  it('recognizes the complete refreshed INITIAL_* portfolio as stock demo state', () => {
    expect(
      isStockDemoState({
        rentals: INITIAL_RENTALS,
        flips: INITIAL_FLIPS,
        developments: INITIAL_DEVELOPMENTS,
        opportunities: INITIAL_OPPORTUNITIES,
        funding: INITIAL_FUNDING,
        tasks: INITIAL_TASKS,
        suppliers: INITIAL_SUPPLIERS,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      })
    ).toBe(true);
  });

  it('covers all 9 canonical SUPPLIER_CATEGORIES in INITIAL_SUPPLIERS', () => {
    const seededCategories = new Set(INITIAL_SUPPLIERS.map((s) => s.category));
    for (const category of SUPPLIER_CATEGORIES) {
      expect(seededCategories.has(category), `Missing category in INITIAL_SUPPLIERS: ${category}`).toBe(true);
    }
  });

  it('includes Development opportunity opp-5 with engine-computed metrics and non-zero floor areas across opportunities', () => {
    for (const opp of INITIAL_OPPORTUNITIES) {
      expect((opp.floorAreaSqm || 0) > 0, `${opp.id} missing positive floorAreaSqm`).toBe(true);
    }

    const opp5 = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-5');
    expect(opp5).toBeDefined();
    expect(opp5?.strategy).toBe('Development');
    expect(opp5?.zoningProfile?.requiresRezoning).toBe(true);
    expect(Number.isFinite(opp5?.projectedDevTdcZAR)).toBe(true);
    expect((opp5?.projectedDevTdcZAR || 0) > 0).toBe(true);
    expect(Number.isFinite(opp5?.projectedDevGdvZAR)).toBe(true);
    expect((opp5?.projectedDevGdvZAR || 0) > (opp5?.projectedDevTdcZAR || 0)).toBe(true);
    expect(Number.isFinite(opp5?.projectedDevPocPercent)).toBe(true);
    expect((opp5?.projectedDevPocPercent || 0) > 0).toBe(true);
  });

  it('showcases multi-unit zoning, open-day applicants, archived RHA deposit turnover, and Notice Given on INITIAL_RENTALS', () => {
    const rental2 = INITIAL_RENTALS.find((r) => r.id === 'rental-2');
    expect(rental2?.status).toBe('Notice Given');
    expect(rental2?.leases[0].status).toBe('Notice Given');
    expect(rental2?.leases[0].vacationDate).toBe('2027-01-31');

    const rental3 = INITIAL_RENTALS.find((r) => r.id === 'rental-3');
    expect(rental3?.archivedLeases || []).toHaveLength(0);
    expect(rental3?.cocChecklist?.plumbing?.status).toBe('Certified / Valid');

    const rental4 = INITIAL_RENTALS.find((r) => r.id === 'rental-4');
    expect(rental4?.zoningProfile?.currentZoning).toBe('Residential 2');
    expect(rental4?.archivedLeases).toHaveLength(1);
    expect(rental4?.archivedLeases?.[0].id).toBe('lease-4c-prev');
    expect(rental4?.archivedLeases?.[0].vacationDate).toBe('2026-11-30');
    expect(rental4?.applicants).toHaveLength(3);
    expect(rental4?.applicants?.every((a) => a.unitName === 'Cottage B (backyard)')).toBe(true);
  });

  it('seeds cross-module auto-synced & completed tasks while preserving flip-1 backfill demo and flip-2 RCC dueDate', () => {
    const entityTypes = new Set(INITIAL_TASKS.map((t) => t.linkedEntity.type));
    expect(entityTypes.has('rental')).toBe(true);
    expect(entityTypes.has('flip')).toBe(true);
    expect(entityTypes.has('development')).toBe(true);
    expect(entityTypes.has('funding')).toBe(true);
    expect(entityTypes.has('opportunity')).toBe(true);

    const completedTasks = INITIAL_TASKS.filter((t) => t.status === 'Completed');
    expect(completedTasks.length).toBeGreaterThanOrEqual(2);

    // RHA deposit refund task links to rental-4 archived lease
    const depositTask = INITIAL_TASKS.find(
      (t) => t.id === 'task-rental-deposit-rental-4-lease-4c-prev'
    );
    expect(depositTask?.priority).toBe('Urgent');
    expect(depositTask?.dueDate).toBe('2026-12-07');

    // flip-1 stays un-synced so "Sync Missing Reminders" is demonstrable
    expect(countMissingFlipReminders(INITIAL_TASKS, INITIAL_FLIPS[0])).toBeGreaterThan(0);

    // flip-2 RCC status/application date matches task-flip-rcc-flip-2 so syncFlipTasks preserves dueDate
    const flip2 = INITIAL_FLIPS.find((f) => f.id === 'flip-2')!;
    const synced = syncFlipTasks(INITIAL_TASKS, flip2);
    const rccTask = synced.find((t) => t.id === 'task-flip-rcc-flip-2');
    expect(rccTask?.dueDate).toBe('2026-12-01');
  });

  it('keeps 3 healthy demo properties at R 0 arrears and only Sandhurst 1 month overdue', () => {
    const sandhurst = INITIAL_RENTALS.find((r) => r.id === 'rental-1')!;
    const umhlanga = INITIAL_RENTALS.find((r) => r.id === 'rental-2')!;
    const greenPoint = INITIAL_RENTALS.find((r) => r.id === 'rental-3')!;
    const kruger = INITIAL_RENTALS.find((r) => r.id === 'rental-4')!;

    expect(calculatePropertyArrears(sandhurst).totalArrearsZAR).toBe(18_500);
    expect(calculatePropertyArrears(umhlanga).totalArrearsZAR).toBe(0);
    expect(calculatePropertyArrears(greenPoint).totalArrearsZAR).toBe(0);
    expect(calculatePropertyArrears(kruger).totalArrearsZAR).toBe(0);
    expect(
      calculatePropertyArrears(kruger, undefined, { leaseId: 'lease-4a' }).totalArrearsZAR
    ).toBe(0);
    expect(
      calculatePropertyArrears(kruger, undefined, { leaseId: 'lease-4b' }).totalArrearsZAR
    ).toBe(0);
  });

  it('contains zero Unicode emojis or dingbats across all seeded collections', () => {
    const serialized = JSON.stringify({
      INITIAL_RENTALS,
      INITIAL_FLIPS,
      INITIAL_DEVELOPMENTS,
      INITIAL_OPPORTUNITIES,
      INITIAL_FUNDING,
      INITIAL_TASKS,
      INITIAL_SUPPLIERS,
      INITIAL_INVESTOR_PROFILE,
    });
    expect(EMOJI_RE.test(serialized)).toBe(false);
  });
});
