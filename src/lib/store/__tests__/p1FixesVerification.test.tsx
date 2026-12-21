import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { usePortfolioStore } from '../usePortfolioStore';
import { buildConsolidatedMonthPaidEntries } from '@/hooks/rentals/useRentalPortfolio';
import { RentalPaymentsTab } from '@/components/rentals/RentalPaymentsTab';
import { getNextMonthKey } from '@/lib/calculations/arrears';
import { deriveNoticeFormStateForLease } from '@/components/rentals/modals/TenantNoticeModal';
import type { RentalProperty, FlipProject, DevelopmentProject, FundingSource, Lease } from '@/types';

function makeRental(id: string, leases: RentalProperty['leases'], paymentRecords: RentalProperty['paymentRecords'] = []): RentalProperty {
  return {
    id,
    title: `Test Rental ${id}`,
    address: '10 Main St',
    city: 'Sandton',
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 2_000_000,
    purchasePriceZAR: 1_500_000,
    purchaseDate: '2024-01-01',
    outstandingBondBalanceZAR: 1_000_000,
    bondInterestRatePercent: 11.5,
    monthlyBondPaymentZAR: 10_500,
    monthlyGrossRentZAR: leases.reduce((sum, l) => sum + l.monthlyRentZAR, 0),
    monthlyLeviesZAR: 2_000,
    monthlyRatesTaxesZAR: 1_000,
    monthlyAgentFeeZAR: 0,
    monthlyMaintenanceReserveZAR: 500,
    status: 'Occupied',
    leases,
    paymentRecords,
    maintenanceHistory: [],
  };
}

describe('5 P1 Bug Fixes Verification', () => {
  beforeEach(() => {
    usePortfolioStore.getState().clearAllData();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('#13 addMaintenanceLog generates unique IDs even on rapid back-to-back calls within the same millisecond', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T20:00:00.000Z'));

    usePortfolioStore.getState().addRental(
      makeRental('r-maint', [
        {
          id: 'l-1',
          unitName: 'Unit 1',
          tenantName: 'Test Tenant',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-01-01',
          monthlyRentZAR: 10_000,
          depositHeldZAR: 10_000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
      ])
    );

    const logBase = {
      dateLogged: '2026-12-21',
      category: 'Plumbing' as const,
      issueDescription: 'Leak check',
      contractorName: 'Jozi Plumbers',
      costZAR: 500,
      status: 'Open' as const,
    };

    usePortfolioStore.getState().addMaintenanceLog('r-maint', logBase);
    usePortfolioStore.getState().addMaintenanceLog('r-maint', logBase);
    usePortfolioStore.getState().addMaintenanceLog('r-maint', logBase);

    const logs = usePortfolioStore.getState().rentals.find((r) => r.id === 'r-maint')!.maintenanceHistory!;
    expect(logs).toHaveLength(3);
    const uniqueIds = new Set(logs.map((l) => l.id));
    expect(uniqueIds.size).toBe(3);
    for (const id of uniqueIds) {
      expect(id).toMatch(/^maint-\d+-[a-z0-9-]+$/i);
    }
  });

  it('#11 buildConsolidatedMonthPaidEntries strictly targets a partially paid historical month instead of currentMonthDueZAR', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T10:00:00.000Z'));

    const multiProp = makeRental(
      'r-hist',
      [
        {
          id: 'lease-a',
          unitName: 'Unit A',
          tenantName: 'Alice',
          leaseStartDate: '2026-09-01',
          leaseEndDate: '2027-08-31',
          monthlyRentZAR: 10_000,
          depositHeldZAR: 10_000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
        {
          id: 'lease-b',
          unitName: 'Unit B',
          tenantName: 'Bob',
          leaseStartDate: '2026-09-01',
          leaseEndDate: '2027-08-31',
          monthlyRentZAR: 8_000,
          depositHeldZAR: 8_000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
      ],
      [
        // 2026-10: Unit A partially paid R 4,000 (owes R 6,000); Unit B paid in full R 8,000 (owes R 0)
        {
          id: 'pay-a-oct',
          propertyId: 'r-hist',
          leaseId: 'lease-a',
          periodMonth: '2026-10',
          paymentDate: '2026-10-02',
          amountReceivedZAR: 4_000,
          paymentMethod: 'EFT',
          createdAt: '2026-10-02T00:00:00.000Z',
        },
        {
          id: 'pay-b-oct',
          propertyId: 'r-hist',
          leaseId: 'lease-b',
          periodMonth: '2026-10',
          paymentDate: '2026-10-03',
          amountReceivedZAR: 8_000,
          paymentMethod: 'EFT',
          createdAt: '2026-10-03T00:00:00.000Z',
        },
      ]
    );

    const octEntries = buildConsolidatedMonthPaidEntries(multiProp, '2026-10');
    expect(octEntries).toHaveLength(1);
    expect(octEntries[0].leaseId).toBe('lease-a');
    expect(octEntries[0].amountDueZAR).toBe(6_000);

    // Current month (2026-12) still owes both full rents
    const decEntries = buildConsolidatedMonthPaidEntries(multiProp, '2026-12');
    expect(decEntries).toHaveLength(2);
    expect(decEntries.map((e) => [e.leaseId, e.amountDueZAR])).toEqual([
      ['lease-a', 10_000],
      ['lease-b', 8_000],
    ]);
  });

  it('#10 RentalPaymentsTab disables inline opening balance edit in multi-unit All Units mode and keeps single-unit editable', () => {
    const commonProps = {
      onOpenLogPayment: vi.fn(),
      onOpenEditPayment: vi.fn(),
      onOpenWriteOff: vi.fn(),
      onUpdateOpeningBalance: vi.fn(),
      onDeletePayment: vi.fn(),
      onDeleteWriteOff: vi.fn(),
      onMarkMonthPaid: vi.fn(),
      onShowToast: vi.fn(),
      onOpenStatementModal: vi.fn(),
    };

    const multiProp = makeRental('r-multi', [
      {
        id: 'l-1',
        unitName: 'Unit 1',
        tenantName: 'One',
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-01-01',
        monthlyRentZAR: 9_000,
        depositHeldZAR: 9_000,
        annualEscalationPercent: 7,
        status: 'Occupied',
        arrearsOpeningBalanceZAR: 1_500,
      },
      {
        id: 'l-2',
        unitName: 'Unit 2',
        tenantName: 'Two',
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-01-01',
        monthlyRentZAR: 9_000,
        depositHeldZAR: 9_000,
        annualEscalationPercent: 7,
        status: 'Occupied',
        arrearsOpeningBalanceZAR: 2_500,
      },
    ]);

    const multiHtml = renderToStaticMarkup(
      <RentalPaymentsTab property={multiProp} {...commonProps} />
    );
    expect(multiHtml).toContain('data-testid="consolidated-opening-balance-hint"');
    expect(multiHtml).toContain('Select a specific unit to edit opening balance');
    expect(multiHtml).not.toContain('type="number"');

    const singleProp = makeRental('r-single', [
      {
        id: 'l-only',
        unitName: 'Main Unit',
        tenantName: 'Solo',
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-01-01',
        monthlyRentZAR: 12_000,
        depositHeldZAR: 12_000,
        annualEscalationPercent: 7,
        status: 'Occupied',
        arrearsOpeningBalanceZAR: 500,
      },
    ]);

    const singleHtml = renderToStaticMarkup(
      <RentalPaymentsTab property={singleProp} {...commonProps} />
    );
    expect(singleHtml).not.toContain('data-testid="consolidated-opening-balance-hint"');
    expect(singleHtml).toContain('type="number"');
  });

  it('#12 deleteRental clears dangling cross-module links across funding, developments, and flips', () => {
    const rental = makeRental('r-del', []);
    const otherRental = makeRental('r-keep', []);

    const fundingLinked = {
      id: 'f-linked',
      lenderName: 'Bank A',
      type: 'Bank Bond',
      totalAmountZAR: 1_000_000,
      interestRatePercent: 11,
      status: 'Committed',
      linkedDealId: 'r-del',
      linkedDealName: 'Test Rental r-del',
    } as unknown as FundingSource;

    const fundingOther = {
      id: 'f-other',
      lenderName: 'Bank B',
      type: 'Bank Bond',
      totalAmountZAR: 500_000,
      interestRatePercent: 11,
      status: 'Committed',
      linkedDealId: 'r-keep',
      linkedDealName: 'Test Rental r-keep',
    } as unknown as FundingSource;

    const dev = {
      id: 'dev-1',
      title: 'Townhouse Scheme',
      units: [
        { id: 'u-del', unitNumber: 'U1', status: 'Retained for Rental', graduatedRentalId: 'r-del' },
        { id: 'u-keep', unitNumber: 'U2', status: 'Retained for Rental', graduatedRentalId: 'r-keep' },
      ],
    } as unknown as DevelopmentProject;

    const flip = {
      id: 'flip-1',
      title: 'BRRRR Flip',
      status: 'Completed',
      convertedToRentalId: 'r-del',
      linkedRentalPropertyId: 'r-del',
    } as unknown as FlipProject;

    const otherFlip = {
      id: 'flip-2',
      title: 'Other Flip',
      status: 'Completed',
      convertedToRentalId: 'r-keep',
      linkedRentalPropertyId: 'r-keep',
    } as unknown as FlipProject;

    usePortfolioStore.setState({
      rentals: [rental, otherRental],
      funding: [fundingLinked, fundingOther],
      developments: [dev],
      flips: [flip, otherFlip],
    });

    usePortfolioStore.getState().deleteRental('r-del');

    const state = usePortfolioStore.getState();
    expect(state.rentals.map((r) => r.id)).toEqual(['r-keep']);

    // Funding cleared for r-del, preserved for r-keep
    expect(state.funding.find((f) => f.id === 'f-linked')?.linkedDealId).toBeUndefined();
    expect(state.funding.find((f) => f.id === 'f-linked')?.linkedDealName).toBeUndefined();
    expect(state.funding.find((f) => f.id === 'f-other')?.linkedDealId).toBe('r-keep');

    // Development units cleared for r-del, preserved for r-keep
    const updatedUnits = state.developments[0].units;
    expect(updatedUnits.find((u) => u.id === 'u-del')?.graduatedRentalId).toBeUndefined();
    expect(updatedUnits.find((u) => u.id === 'u-keep')?.graduatedRentalId).toBe('r-keep');

    // Flip links cleared for r-del, preserved for r-keep
    const updatedFlip = state.flips.find((f) => f.id === 'flip-1')!;
    expect(updatedFlip.convertedToRentalId).toBeUndefined();
    expect(updatedFlip.linkedRentalPropertyId).toBeUndefined();
    const keptFlip = state.flips.find((f) => f.id === 'flip-2')!;
    expect(keptFlip.convertedToRentalId).toBe('r-keep');
    expect(keptFlip.linkedRentalPropertyId).toBe('r-keep');
  });

  it('#17 getNextMonthKey rolls December over cleanly including malformed/out-of-range fallback inputs', () => {
    expect(getNextMonthKey('2026-12')).toBe('2027-01');
    expect(getNextMonthKey('2026-01')).toBe('2026-02');

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T10:00:00.000Z'));
    expect(getNextMonthKey('bad-input')).toBe('2027-01');
    expect(getNextMonthKey('2026-13')).toBe('2027-01');
    expect(getNextMonthKey('2026-00')).toBe('2027-01');
  });

  it('#16 deriveNoticeFormStateForLease resets form fields cleanly when switching between Notice Given and Occupied units', () => {
    const now = new Date('2026-12-21T10:00:00.000Z');
    const unitA: Lease = {
      id: 'lease-a',
      unitName: 'Unit A',
      tenantName: 'Outgoing Tenant',
      leaseStartDate: '2025-01-01',
      leaseEndDate: '2026-12-31',
      monthlyRentZAR: 12_000,
      depositHeldZAR: 12_000,
      annualEscalationPercent: 7,
      status: 'Notice Given',
      noticeGivenDate: '2026-11-30',
      vacationDate: '2026-12-31',
      noticeReason: 'Purchased own home',
      noticeNotes: 'Keys at security gate',
    };
    const unitB: Lease = {
      id: 'lease-b',
      unitName: 'Unit B',
      tenantName: 'Current Tenant',
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2027-01-01',
      monthlyRentZAR: 9_500,
      depositHeldZAR: 19_000,
      annualEscalationPercent: 7,
      status: 'Occupied',
    };

    const stateA = deriveNoticeFormStateForLease(unitA, null, now);
    expect(stateA.activeView).toBe('finalize');
    expect(stateA.noticeGivenDate).toBe('2026-11-30');
    expect(stateA.vacationDate).toBe('2026-12-31');
    expect(stateA.noticeReason).toBe('Purchased own home');
    expect(stateA.noticeNotes).toBe('Keys at security gate');
    expect(stateA.newMonthlyRent).toBe(12_000);

    const stateB = deriveNoticeFormStateForLease(unitB, null, now);
    expect(stateB.activeView).toBe('notice');
    expect(stateB.noticeGivenDate).toBe('2026-12-21');
    expect(stateB.noticeReason).toBe('Relocating / work transfer');
    expect(stateB.noticeNotes).toBe('');
    expect(stateB.newMonthlyRent).toBe(9_500);
    expect(stateB.newDepositHeld).toBe(19_000);
    expect(stateB.forwardingNotes).toBe('');
  });

  it('#16 markRentalAsSold is idempotent and reopenRental derives status from active leases', () => {
    const baseLease = (id: string, status: Lease['status']): Lease => ({
      id,
      unitName: id,
      tenantName: status === 'Vacant' ? 'Vacant' : 'Tenant',
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2027-01-01',
      monthlyRentZAR: 10_000,
      depositHeldZAR: 0,
      annualEscalationPercent: 7,
      status,
    });

    const vacantProp = makeRental('r-vac', [baseLease('lv1', 'Vacant')]);
    const mixedProp = makeRental('r-mix', [baseLease('lm1', 'Occupied'), baseLease('lm2', 'Vacant')]);
    const occupiedProp = makeRental('r-occ', [baseLease('lo1', 'Occupied')]);

    usePortfolioStore.setState({
      rentals: [vacantProp, mixedProp, occupiedProp],
      liquidCapitalReserve: 100_000,
    });

    // First sale credits R 500,000
    usePortfolioStore.getState().markRentalAsSold('r-vac', 1_800_000, 500_000, '2026-12-21', 'Sold once');
    expect(usePortfolioStore.getState().liquidCapitalReserve).toBe(600_000);
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'r-vac')?.actualSalePriceZAR).toBe(1_800_000);

    // Second sale call on already-Sold property is a strict no-op
    usePortfolioStore.getState().markRentalAsSold('r-vac', 2_200_000, 900_000, '2026-12-22', 'Duplicate');
    expect(usePortfolioStore.getState().liquidCapitalReserve).toBe(600_000);
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'r-vac')?.actualSalePriceZAR).toBe(1_800_000);
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'r-vac')?.exitNotes).toBe('Sold once');

    // Reopen restores Vacant and reverses proceeds once
    usePortfolioStore.getState().reopenRental('r-vac');
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'r-vac')?.status).toBe('Vacant');
    expect(usePortfolioStore.getState().liquidCapitalReserve).toBe(100_000);

    // Repeat reopen is a strict no-op
    usePortfolioStore.getState().reopenRental('r-vac');
    expect(usePortfolioStore.getState().liquidCapitalReserve).toBe(100_000);

    // Mixed multi-unit restores 'Partially Vacant'
    usePortfolioStore.getState().markRentalAsSold('r-mix', 2_000_000, 300_000, '2026-12-21', '');
    usePortfolioStore.getState().reopenRental('r-mix');
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'r-mix')?.status).toBe('Partially Vacant');

    // Fully occupied restores 'Occupied'
    usePortfolioStore.getState().markRentalAsSold('r-occ', 1_500_000, 200_000, '2026-12-21', '');
    usePortfolioStore.getState().reopenRental('r-occ');
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'r-occ')?.status).toBe('Occupied');
  });
});
