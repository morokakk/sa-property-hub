import { describe, it, expect } from 'vitest';
import {
  extractPortfolioGroups,
  groupRentalsByPortfolio,
  normalizePortfolioGroupName,
  UNGROUPED_PORTFOLIO_KEY,
} from '../portfolioGroups';
import { calculateRentalCashflow } from '../propertyMetrics';
import type { RentalProperty } from '@/types';

function makeRental(overrides: Partial<RentalProperty> = {}): RentalProperty {
  return {
    id: overrides.id || 'r-1',
    title: overrides.title || 'Test Rental',
    address: '10 Main Road',
    city: 'Sandton',
    province: 'Gauteng',
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 1500000,
    purchasePriceZAR: 1200000,
    purchaseDate: '2025-01-01',
    outstandingBondBalanceZAR: 0,
    bondInterestRatePercent: 11.25,
    monthlyBondPaymentZAR: 0,
    leases: [
      {
        id: 'l-1',
        unitName: 'Unit 1',
        tenantName: 'Tenant One',
        leaseStartDate: '2025-01-01',
        leaseEndDate: '2027-12-31',
        monthlyRentZAR: 10000,
        depositHeldZAR: 10000,
        annualEscalationPercent: 7,
        status: 'Occupied',
      },
    ],
    monthlyGrossRentZAR: 10000,
    monthlyLeviesZAR: 1500,
    monthlyRatesTaxesZAR: 600,
    monthlyAgentFeeZAR: 0,
    monthlyMaintenanceReserveZAR: 500,
    maintenanceHistory: [],
    status: 'Occupied',
    ...overrides,
  };
}

describe('portfolioGroups pure helper', () => {
  it('normalizes extra whitespace and blanks to undefined', () => {
    expect(normalizePortfolioGroupName(undefined)).toBeUndefined();
    expect(normalizePortfolioGroupName('   ')).toBeUndefined();
    expect(normalizePortfolioGroupName('  Sandton   Cluster  ')).toBe('Sandton Cluster');
  });

  it('extracts sorted, case-insensitively deduplicated group names preserving first-seen casing', () => {
    const rentals = [
      makeRental({ id: '1', portfolioGroup: 'Tembisa Units' }),
      makeRental({ id: '2', portfolioGroup: '  sandton   cluster ' }),
      makeRental({ id: '3', portfolioGroup: 'Sandton Cluster' }),
      makeRental({ id: '4', portfolioGroup: '   ' }),
      makeRental({ id: '5', portfolioGroup: 'Cape Town CBD' }),
    ];

    expect(extractPortfolioGroups(rentals)).toEqual([
      'Cape Town CBD',
      'sandton cluster',
      'Tembisa Units',
    ]);
  });

  it('groups rentals alphabetically, folds case-insensitively, puts Ungrouped last, and uses canonical cashflow rent totals', () => {
    const sandtonA = makeRental({
      id: 's-1',
      title: 'Sandton A',
      portfolioGroup: 'Sandton Cluster',
      monthlyGrossRentZAR: 9000, // intentionally lower than leases+ancillary to verify canonical calc
      leases: [
        {
          id: 'ls-1',
          unitName: 'Unit 1A',
          tenantName: 'Alice',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-12-31',
          monthlyRentZAR: 12000,
          depositHeldZAR: 12000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
        {
          id: 'ls-2',
          unitName: 'Unit 1B',
          tenantName: 'Bob',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-12-31',
          monthlyRentZAR: 8000,
          depositHeldZAR: 8000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
      ],
      ancillaryIncomes: [
        {
          id: 'anc-1',
          type: 'parking',
          tenantName: 'Parking Sub',
          monthlyRentZAR: 500,
          annualEscalationPercent: 0,
          contractStartDate: '2026-01-01',
          contractEndDate: '2027-12-31',
          vatApplicable: false,
        },
      ],
    });

    const sandtonB = makeRental({
      id: 's-2',
      title: 'Sandton B',
      portfolioGroup: '  sandton  cluster ',
      arrearsOpeningBalanceZAR: 4500,
      monthlyGrossRentZAR: 10000,
    });

    const pretoria = makeRental({
      id: 'p-1',
      title: 'Pretoria Unit',
      portfolioGroup: 'Arcadia Block',
      monthlyGrossRentZAR: 7500,
      leases: [
        {
          id: 'lp-1',
          unitName: 'Flat 1',
          tenantName: 'Carol',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-12-31',
          monthlyRentZAR: 7500,
          depositHeldZAR: 7500,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
      ],
    });

    const ungrouped = makeRental({
      id: 'u-1',
      title: 'Loose Unit',
      portfolioGroup: undefined,
      monthlyGrossRentZAR: 6000,
      leases: [
        {
          id: 'lu-1',
          unitName: 'Unit 1',
          tenantName: 'Dave',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-12-31',
          monthlyRentZAR: 6000,
          depositHeldZAR: 6000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
      ],
    });

    const buckets = groupRentalsByPortfolio([sandtonA, ungrouped, sandtonB, pretoria]);
    expect(buckets.map((b) => b.groupName)).toEqual([
      'Arcadia Block',
      'Sandton Cluster',
      'Ungrouped',
    ]);

    const sandtonBucket = buckets[1];
    expect(sandtonBucket.isUngrouped).toBe(false);
    expect(sandtonBucket.propertyCount).toBe(2);
    expect(sandtonBucket.totalUnits).toBe(3); // 2 leases + 1 lease
    expect(sandtonBucket.totalMonthlyRentZAR).toBe(
      Math.round(
        calculateRentalCashflow(sandtonA).totalGrossIncomeZAR +
          calculateRentalCashflow(sandtonB).totalGrossIncomeZAR
      )
    );
    expect(sandtonBucket.totalArrearsZAR).toBeGreaterThanOrEqual(4500);

    const ungroupedBucket = buckets[2];
    expect(ungroupedBucket.key).toBe(UNGROUPED_PORTFOLIO_KEY);
    expect(ungroupedBucket.isUngrouped).toBe(true);
    expect(ungroupedBucket.propertyCount).toBe(1);
  });

  it('never nets prepayment credits against real arrears across properties in the same group (P1-3)', () => {
    const creditProp = makeRental({
      id: 'credit-prop',
      portfolioGroup: 'Cluster A',
      leases: [],
      monthlyGrossRentZAR: 0,
      arrearsOpeningBalanceZAR: -15000,
    });
    const arrearsProp = makeRental({
      id: 'arrears-prop',
      portfolioGroup: 'Cluster A',
      leases: [],
      monthlyGrossRentZAR: 0,
      arrearsOpeningBalanceZAR: 15000,
    });

    const buckets = groupRentalsByPortfolio([creditProp, arrearsProp]);
    expect(buckets).toHaveLength(1);
    expect(buckets[0].totalArrearsZAR).toBe(15000);
  });
});
