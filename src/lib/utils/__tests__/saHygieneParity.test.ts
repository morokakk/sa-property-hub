import { describe, expect, it } from 'vitest';
import type { FlipProject, RentalProperty } from '@/types';
import {
  DEFAULT_BOND_CANCELLATION_FEE_ZAR,
  DEFAULT_NCA_BOND_INITIATION_FEE_ZAR,
  RULE_68_SHERIFF_TARIFF,
  SA_CORPORATE_TAX_RATE,
  SA_CORPORATE_TAX_RATE_PERCENT,
  SA_SECTION_13SEX_ANNUAL_RATE,
  SA_SECTION_13SEX_BUILDING_BASE_RATIO,
  SA_SECTION_13SEX_MIN_UNITS,
  SA_TOP_MARGINAL_TAX_RATE,
  SA_TOP_MARGINAL_TAX_RATE_PERCENT,
  SA_VAT_FRACTION,
  SA_VAT_MULTIPLIER,
  SA_VAT_RATE,
  calculateSheriffCommissionZAR,
} from '@/lib/calculations/sarsTax';
import { calculateFlipMao } from '@/lib/calculations/maoSolver';
import { calculateDealMetrics } from '@/lib/calculations/propertyMetrics';
import { calculateFlipFinancials } from '@/lib/calculations/flips';
import {
  calculateDisposalMetrics,
  calculatePortfolioOccupancyYtd,
  getSaTaxYearInfo as getSaTaxYearInfoFromRentals,
} from '@/lib/calculations/rentals';
import {
  SA_VAT_RATE as AGENCY_SA_VAT_RATE,
  getSaTaxYearKeyForBillingMonth as getFyKeyFromAgency,
} from '@/lib/calculations/agencyCommission';
import {
  SA_TAX_YEAR_START_MONTH,
  getSaTaxYearInfo,
  getSaTaxYearKeyForBillingMonth,
} from '@/lib/utils/saDate';
import { buildAccountantJournalRows } from '@/lib/export/csvExport';
import { generateOwnerEscalationEmailHtml } from '@/lib/email/ownerEscalationEmailTemplate';
import { formatZAR } from '@/lib/formatters';

function makeMinimalRental(overrides: Partial<RentalProperty> = {}): RentalProperty {
  return {
    id: 'parity-r1',
    title: 'Parity Flat 1',
    address: '1 Parity St',
    city: 'Johannesburg',
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 1_200_000,
    purchasePriceZAR: 1_000_000,
    purchaseDate: '2020-01-01',
    outstandingBondBalanceZAR: 600_000,
    bondInterestRatePercent: 11.5,
    monthlyBondPaymentZAR: 6_500,
    leases: [],
    managementType: 'Self-Managed',
    monthlyGrossRentZAR: 12_000,
    monthlyLeviesZAR: 1_500,
    monthlyRatesTaxesZAR: 800,
    monthlyAgentFeeZAR: 0,
    monthlyMaintenanceReserveZAR: 400,
    maintenanceHistory: [],
    status: 'Occupied',
    ...overrides,
  };
}

function makeMinimalFlip(overrides: Partial<FlipProject> = {}): FlipProject {
  return {
    id: 'parity-f1',
    title: 'Parity Flip 1',
    address: '2 Parity Ave',
    city: 'Pretoria',
    province: 'Gauteng',
    source: 'Private Estate Agent',
    stage: 'Renovating',
    purchasePriceZAR: 1_000_000,
    targetExitPriceZAR: 1_500_000,
    openMarketValueZAR: 1_450_000,
    bondAmountZAR: 800_000,
    monthlyBondPaymentZAR: 8_000,
    bondInterestRatePercent: 11.5,
    holdingPeriodMonths: 6,
    monthlyLeviesZAR: 1_000,
    monthlyRatesTaxesZAR: 500,
    estimatedRehabBudgetZAR: 100_000,
    boqItems: [],
    fundingSources: [],
    ...overrides,
  } as FlipProject;
}

describe('SA Hygiene Statutory & Formatter Consolidation Parity', () => {
  describe('Canonical statutory constants', () => {
    it('exports consistent decimal, multiplier, fraction, and percent constants from sarsTax.ts', () => {
      expect(SA_VAT_RATE).toBe(0.15);
      expect(AGENCY_SA_VAT_RATE).toBe(SA_VAT_RATE);
      expect(SA_VAT_MULTIPLIER).toBe(1.15);
      expect(SA_VAT_FRACTION).toBe(15 / 115);

      expect(SA_CORPORATE_TAX_RATE).toBe(0.27);
      expect(SA_CORPORATE_TAX_RATE_PERCENT).toBe(27);
      expect(SA_TOP_MARGINAL_TAX_RATE).toBe(0.45);
      expect(SA_TOP_MARGINAL_TAX_RATE_PERCENT).toBe(45);

      expect(SA_SECTION_13SEX_BUILDING_BASE_RATIO).toBe(0.55);
      expect(SA_SECTION_13SEX_ANNUAL_RATE).toBe(0.05);
      expect(SA_SECTION_13SEX_MIN_UNITS).toBe(5);

      expect(DEFAULT_BOND_CANCELLATION_FEE_ZAR).toBe(5_200);
      expect(DEFAULT_NCA_BOND_INITIATION_FEE_ZAR).toBe(6_037);
    });
  });

  describe('Explicit 0 bond cancellation fee preservation (zero-swallowing guard)', () => {
    it('preserves explicit 0 in calculateDisposalMetrics and defaults to 5200 when undefined', () => {
      const zeroOverride = calculateDisposalMetrics(1_500_000, 1_000_000, 600_000, {
        hasActiveBond: true,
        bondCancellationFeeZAR: 0,
      });
      expect(zeroOverride.bondCancellationFeeZAR).toBe(0);

      const zeroDefault = calculateDisposalMetrics(1_500_000, 1_000_000, 600_000, {
        hasActiveBond: true,
        defaultBondCancellationFeeZAR: 0,
      });
      expect(zeroDefault.bondCancellationFeeZAR).toBe(0);

      const fallback = calculateDisposalMetrics(1_500_000, 1_000_000, 600_000, {
        hasActiveBond: true,
      });
      expect(fallback.bondCancellationFeeZAR).toBe(DEFAULT_BOND_CANCELLATION_FEE_ZAR);
    });

    it('preserves explicit 0 in calculateFlipFinancials and defaults to 5200 when undefined', () => {
      const zeroFeeFlip = calculateFlipFinancials(makeMinimalFlip({ bondCancellationFeeZAR: 0 }));
      expect(zeroFeeFlip.bondCancellationFeeZAR).toBe(0);

      const zeroDefaultFlip = calculateFlipFinancials(makeMinimalFlip({ bondCancellationFeeZAR: undefined }), 0);
      expect(zeroDefaultFlip.bondCancellationFeeZAR).toBe(0);

      const fallbackFlip = calculateFlipFinancials(makeMinimalFlip({ bondCancellationFeeZAR: undefined }));
      expect(fallbackFlip.bondCancellationFeeZAR).toBe(DEFAULT_BOND_CANCELLATION_FEE_ZAR);
    });

    it('preserves explicit 0 in calculateDealMetrics and defaults to 5200 when undefined', () => {
      const baseParams = {
        purchasePrice: 1_000_000,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 12_000,
        monthlyLevies: 1_000,
        monthlyRatesTaxes: 800,
        annualInsurance: 0,
        managementFeePercent: 8,
        vacancyRatePercent: 5,
        targetExitPrice: 1_500_000,
        holdingPeriodMonths: 6,
        loanToValuePercent: 80,
        depositZAR: 200_000,
        bondLTV: 80,
        interestRatePercent: 11.5,
        loanTermYears: 20,
        costs: {
          purchasePrice: 1_000_000,
          transferDuty: 0,
          conveyancingFee: 25_000,
          deedsOfficeFee: 1_500,
          bondRegistrationFee: 25_000,
          ficaSundries: 2_250,
          totalAcquisitionCost: 1_053_750,
        },
        exitCommissionPercent: 5,
      };

      const zeroOverride = calculateDealMetrics({ ...baseParams, bondCancellationFeeZAR: 0 });
      const fallback = calculateDealMetrics({ ...baseParams, bondCancellationFeeZAR: undefined });
      expect(zeroOverride.projectedFlipNetProfit - fallback.projectedFlipNetProfit).toBe(
        DEFAULT_BOND_CANCELLATION_FEE_ZAR
      );

      const zeroDefault = calculateDealMetrics({
        ...baseParams,
        bondCancellationFeeZAR: undefined,
        defaultBondCancellationFeeZAR: 0,
      });
      expect(zeroDefault.projectedFlipNetProfit).toBe(zeroOverride.projectedFlipNetProfit);
    });

    it('preserves explicit 0 in calculateFlipMao and differs from fallback by exact 5200', () => {
      const baseMao = {
        targetExitPrice: 2_000_000,
        desiredRoiPercent: 0,
        rehabCost: 100_000,
        holdingCost: 50_000,
        estimatedAcquisitionCostRate: 0,
        bondLtvPercent: 80,
        interestRatePercent: 11.5,
        earlyTerminationNoticeGiven: true,
      };

      const zeroOverride = calculateFlipMao({ ...baseMao, bondCancellationFeeZAR: 0 });
      const zeroDefault = calculateFlipMao({ ...baseMao, defaultBondCancellationFeeZAR: 0 });
      const fallback = calculateFlipMao(baseMao);

      expect(zeroDefault.maxAllowableBid).toBe(zeroOverride.maxAllowableBid);
      expect(zeroOverride.maxAllowableBid - fallback.maxAllowableBid).toBe(
        DEFAULT_BOND_CANCELLATION_FEE_ZAR
      );
    });
  });

  describe('Rule 68 Sheriff parity (sarsTax.ts SSOT & maoSolver.ts inverse solver)', () => {
    it('matches RULE_68_SHERIFF_TARIFF across floor, tier boundaries, and cap (incl. VAT & ex VAT)', () => {
      const cases = [
        { price: 0, exVat: 0, vatIncl: 0, floor: false, cap: false },
        { price: NaN, exVat: 0, vatIncl: 0, floor: false, cap: false },
        { price: 10_000, exVat: 3_000, vatIncl: 3_450, floor: true, cap: false },
        { price: 50_000, exVat: 3_000, vatIncl: 3_450, floor: false, cap: false },
        { price: 100_000, exVat: 6_000, vatIncl: 6_900, floor: false, cap: false },
        { price: 400_000, exVat: 16_500, vatIncl: 18_975, floor: false, cap: false },
        { price: 1_000_000, exVat: 25_500, vatIncl: 29_325, floor: false, cap: false },
        { price: RULE_68_SHERIFF_TARIFF.CAP_THRESHOLD_ZAR, exVat: 40_000, vatIncl: 46_000, floor: false, cap: false },
        { price: 3_000_000, exVat: 40_000, vatIncl: 46_000, floor: false, cap: true },
      ];

      for (const c of cases) {
        const incl = calculateSheriffCommissionZAR(c.price, true);
        expect(incl.baseExVat).toBe(c.exVat);
        expect(incl.total).toBe(c.vatIncl);
        expect(incl.isFloorApplied).toBe(c.floor);
        expect(incl.isCapped).toBe(c.cap);

        const excl = calculateSheriffCommissionZAR(c.price, false);
        expect(excl.baseExVat).toBe(c.exVat);
        expect(excl.vat).toBe(0);
        expect(excl.total).toBe(c.exVat);
      }
    });

    it('round-trips maoSolver Sheriff Auction maxAllowableBid against calculateSheriffCommissionZAR across all 5 segments', () => {
      const targetBids = [
        30_000, // floor (<= R 50k)
        80_000, // Tier 1 (R 50k–100k)
        250_000, // Tier 2 (R 100k–400k)
        1_000_000, // Tier 3 (R 400k–1,966,666.67)
        2_500_000, // cap (>= R 1,966,666.67)
      ];

      for (const vatRegistered of [true, false]) {
        for (const bid of targetBids) {
          const expectedComm = calculateSheriffCommissionZAR(bid, vatRegistered).total;
          const result = calculateFlipMao({
            targetExitPrice: bid + expectedComm,
            desiredRoiPercent: 0,
            rehabCost: 0,
            holdingCost: 0,
            estimatedAcquisitionCostRate: 0,
            bondLtvPercent: 0,
            source: 'Sheriff Auction',
            sheriffVatRegistered: vatRegistered,
          });
          expect(Math.abs(result.maxAllowableBid - bid)).toBeLessThanOrEqual(1);
        }
      }
    });
  });

  describe('Consolidated SA tax-year boundary parity (1 March – 28/29 February)', () => {
    it('aligns saDate.ts, rentals.ts, agencyCommission.ts, and csvExport.ts on key boundaries', () => {
      expect(SA_TAX_YEAR_START_MONTH).toBe(3);
      expect(getSaTaxYearInfoFromRentals).toBe(getSaTaxYearInfo);
      expect(getFyKeyFromAgency).toBe(getSaTaxYearKeyForBillingMonth);

      const cases = [
        { date: new Date(2026, 1, 28), billingMonth: '2026-02', fy: 'FY2026', start: '2025-03-01', end: '2026-02-28', elapsed: 12, first: '2025-03', last: '2026-02' },
        { date: new Date(2026, 2, 1), billingMonth: '2026-03', fy: 'FY2027', start: '2026-03-01', end: '2027-02-28', elapsed: 1, first: '2026-03', last: '2026-03' },
        { date: new Date(2028, 1, 29), billingMonth: '2028-02', fy: 'FY2028', start: '2027-03-01', end: '2028-02-29', elapsed: 12, first: '2027-03', last: '2028-02' },
        { date: new Date(2026, 11, 31), billingMonth: '2026-12', fy: 'FY2027', start: '2026-03-01', end: '2027-02-28', elapsed: 10, first: '2026-03', last: '2026-12' },
      ];

      const rental = makeMinimalRental();

      for (const c of cases) {
        const info = getSaTaxYearInfo(c.date);
        expect(info.startDateStr).toBe(c.start);
        expect(info.endDateStr).toBe(c.end);
        expect(info.elapsedMonths).toBe(c.elapsed);
        expect(info.elapsedMonthKeys[0]).toBe(c.first);
        expect(info.elapsedMonthKeys[info.elapsedMonthKeys.length - 1]).toBe(c.last);
        expect(getSaTaxYearKeyForBillingMonth(c.billingMonth)).toBe(c.fy);

        const occupancy = calculatePortfolioOccupancyYtd([rental], c.date);
        expect(occupancy.elapsedMonths).toBe(c.elapsed);

        const journalRows = buildAccountantJournalRows([rental], c.date);
        const budgetMonths = Array.from(
          new Set(
            journalRows
              .filter((row) => row.reference.startsWith('BUD-'))
              .map((row) => row.date.slice(0, 7))
          )
        ).sort();
        expect(budgetMonths).toEqual(info.elapsedMonthKeys);
      }
    });
  });

  describe('Formatter skip & edge-case normalization guards', () => {
    it('keeps ownerEscalationEmailTemplate ASCII-space output untouched and normalizes formatZAR safely', () => {
      const html = generateOwnerEscalationEmailHtml({
        ownerEntityName: 'Owner',
        propertyTitle: 'Prop',
        managerEmail: 'mgr@example.com',
        category: 'maintenance_approval',
        title: 'Test',
        message: 'Body',
        estimatedCostZAR: 6500,
        dashboardUrl: 'https://example.com',
      });
      expect(html).toContain('R 6 500');

      const safeFormat = (amount: number) =>
        formatZAR(Number.isFinite(amount) ? Math.round(amount) || 0 : 0);
      expect(safeFormat(-0.4)).toBe('R 0');
      expect(safeFormat(NaN)).toBe('R 0');
      expect(safeFormat(12500.5)).toBe('R 12\u00a0501');
      expect(safeFormat(-4500)).toBe('-R 4\u00a0500');
    });
  });
});
