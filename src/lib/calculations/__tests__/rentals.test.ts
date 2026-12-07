import { describe, it, expect } from 'vitest';
import {
  calculateRentalTaxProvision,
  calculateGrossYield,
  calculateBrrrrRefinanceProposal,
  calculateAgencyCommission,
  calculateDisposalMetrics,
  calculateAggregateRentalKPIs,
  calculateRentalSec11aTax,
  calculatePortfolioOccupancyYtd,
  calculatePortfolioActualsVsBudgetYtd,
  reconcilePropertyStatus,
  isArchivedLeaseActiveInMonth,
} from '../rentals';
import { calculateRentalCashflow } from '../propertyMetrics';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import { RentalProperty, Lease, ArchivedLease } from '@/types';

describe('Rentals Pure Calculations Engine', () => {
  const baseRental: RentalProperty = {
    id: 'rental-test-1',
    title: 'Rosebank Executive Suite',
    address: '15 Tyrwhitt Ave, Rosebank',
    city: 'Johannesburg',
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 1_800_000,
    purchasePriceZAR: 1_500_000,
    purchaseDate: '2025-01-10',
    outstandingBondBalanceZAR: 1_100_000,
    bondInterestRatePercent: 11.5,
    monthlyBondPaymentZAR: 11_700,
    monthlyGrossRentZAR: 18_000,
    monthlyLeviesZAR: 2_400,
    monthlyRatesTaxesZAR: 1_200,
    monthlyAgentFeeZAR: 1_656,
    monthlyMaintenanceReserveZAR: 600,
    status: 'Occupied',
    leases: [],
    maintenanceHistory: [],
  };

  describe('calculateGrossYield', () => {
    it('calculates annualized gross yield accurately', () => {
      // 18,000 * 12 = 216,000 / 1,800,000 = 12%
      const yieldPct = calculateGrossYield(18_000, 1_800_000);
      expect(yieldPct).toBeCloseTo(12.0, 4);
    });

    it('returns 0 when market value is 0 or negative', () => {
      expect(calculateGrossYield(18_000, 0)).toBe(0);
      expect(calculateGrossYield(18_000, -500_000)).toBe(0);
    });

    it('returns 0 when gross rent is 0', () => {
      expect(calculateGrossYield(0, 1_800_000)).toBe(0);
    });
  });

  describe('calculateRentalTaxProvision', () => {
    // baseRental Section 11(a) interest-only breakdown:
    // Annual gross rent: 18,000 * 12 = 216,000
    // Annual OpEx: levies (28,800) + rates (14,400) + maintenance (7,200) + agent (0 since managementType undefined) = 50,400
    // Annual bond interest: 1,100,000 * 11.5% = 126,500
    // Deductibles = 176,900 -> Base Section 11(a) taxable income = 39,100

    it('calculates company tax provision at 27% using SARS Section 11(a) interest-only deductions', () => {
      const netCashflow = 5_000; // annual cashflow = 60,000
      const result = calculateRentalTaxProvision(baseRental, netCashflow);

      expect(result.entityType).toBe('Company (27%)');
      expect(result.taxRate).toBe(0.27);
      expect(result.taxRateLabel).toBe('Company 27%');
      expect(result.annualCashflowZAR).toBe(60_000);
      expect(result.taxableIncomeZAR).toBe(39_100);
      expect(result.annualTaxZAR).toBe(Math.round(39_100 * 0.27)); // 10,557
      expect(result.monthlyTaxZAR).toBe(Math.round(10_557 / 12)); // 880
      expect(result.postTaxCashflowZAR).toBe(5_000 - 880); // 4,120
      expect(result.yieldPostTaxPercent).toBeCloseTo(((4_120 * 12) / 1_800_000) * 100, 4);
    });

    it('applies individual 45% tax rate override on Section 11(a) taxable income', () => {
      const rentalWithIndividual = {
        ...baseRental,
        taxEntityTypeOverride: 'Individual (45%)' as const,
      };
      const result = calculateRentalTaxProvision(rentalWithIndividual, 10_000);

      expect(result.entityType).toBe('Individual (45%)');
      expect(result.taxRate).toBe(0.45);
      expect(result.taxRateLabel).toBe('Individual 45%');
      expect(result.annualCashflowZAR).toBe(120_000);
      expect(result.taxableIncomeZAR).toBe(39_100);
      expect(result.annualTaxZAR).toBe(Math.round(39_100 * 0.45)); // 17,595
      expect(result.monthlyTaxZAR).toBe(Math.round(17_595 / 12)); // 1,466
      expect(result.postTaxCashflowZAR).toBe(10_000 - 1_466);
    });

    it('applies pre-tax 0% structure', () => {
      const rentalWithPreTax = {
        ...baseRental,
        taxEntityTypeOverride: 'Pre-Tax' as const,
      };
      const result = calculateRentalTaxProvision(rentalWithPreTax, 8_000);

      expect(result.entityType).toBe('Pre-Tax');
      expect(result.taxRate).toBe(0);
      expect(result.taxRateLabel).toBe('Pre-Tax 0%');
      expect(result.annualTaxZAR).toBe(0);
      expect(result.monthlyTaxZAR).toBe(0);
      expect(result.postTaxCashflowZAR).toBe(8_000);
    });

    it('deducts Section 13sex building tax shield and computes tax savings', () => {
      const rentalWithShield = {
        ...baseRental,
        section13sexAnnualShieldZAR: 25_000,
      };
      const netCashflow = 5_000;
      const result = calculateRentalTaxProvision(rentalWithShield, netCashflow);

      // Section 11(a) pre-shield taxable = 39,100; minus 25,000 shield = 14,100
      expect(result.sec13ShieldZAR).toBe(25_000);
      expect(result.taxableIncomeZAR).toBe(14_100);
      expect(result.annualTaxZAR).toBe(Math.round(14_100 * 0.27)); // 3,807
      expect(result.monthlyTaxZAR).toBe(Math.round(3_807 / 12)); // 317
      expect(result.taxSavingsZAR).toBe(Math.round(25_000 * 0.27)); // 6,750
    });

    it('caps Section 13sex tax savings at pre-shield taxable income when shield exceeds taxable income', () => {
      const rentalWithLargeShield = {
        ...baseRental,
        section13sexAnnualShieldZAR: 100_000,
      };
      const netCashflow = 2_000;
      const result = calculateRentalTaxProvision(rentalWithLargeShield, netCashflow);

      // Taxable income floored at 0
      expect(result.taxableIncomeZAR).toBe(0);
      expect(result.annualTaxZAR).toBe(0);
      expect(result.monthlyTaxZAR).toBe(0);
      // Tax savings capped at min(39_100, 100_000) * 0.27 = 10,557
      expect(result.taxSavingsZAR).toBe(Math.round(39_100 * 0.27));
    });

    it('deducts arrears write-offs as bad debt tax deductions', () => {
      const rentalWithWriteOffs = {
        ...baseRental,
        arrearsWriteOffs: [
          {
            id: 'wo-1',
            date: '2026-03-01',
            amountZAR: 5_000,
            reason: 'Uncollectable' as const,
            allocations: [],
            createdAt: '2026-03-01',
          },
          {
            id: 'wo-2',
            date: '2026-03-15',
            amountZAR: 3_000,
            reason: 'Tenant absconded' as const,
            allocations: [],
            createdAt: '2026-03-15',
          },
        ],
      };
      const result = calculateRentalTaxProvision(rentalWithWriteOffs, 5_000);

      // Pre-bad-debt taxable = 39,100; Bad debt = 8,000; Taxable = 31,100
      expect(result.totalBadDebtZAR).toBe(8_000);
      expect(result.taxableIncomeZAR).toBe(31_100);
      expect(result.annualTaxZAR).toBe(Math.round(31_100 * 0.27)); // 8,397
    });

    it('still assesses Section 11(a) tax when net cashflow is negative due to non-deductible bond capital', () => {
      const resultNegative = calculateRentalTaxProvision(baseRental, -2_500);
      expect(resultNegative.annualCashflowZAR).toBe(0);
      // Bond capital is NOT tax-deductible under SARS Section 11(a), so taxable income remains 39,100
      expect(resultNegative.taxableIncomeZAR).toBe(39_100);
      expect(resultNegative.annualTaxZAR).toBe(Math.round(39_100 * 0.27)); // 10,557
      expect(resultNegative.monthlyTaxZAR).toBe(Math.round(10_557 / 12)); // 880
      expect(resultNegative.postTaxCashflowZAR).toBe(-2_500 - 880);

      // When bond interest + OpEx exceed gross rent, taxable income and tax drop to 0
      const genuineTaxLossProperty: RentalProperty = {
        ...baseRental,
        outstandingBondBalanceZAR: 1_800_000, // 1.8M * 11.5% = 207,000 interest + 50,400 OpEx > 216,000 rent
      };
      const resultLoss = calculateRentalTaxProvision(genuineTaxLossProperty, -4_000);
      expect(resultLoss.taxableIncomeZAR).toBe(0);
      expect(resultLoss.annualTaxZAR).toBe(0);
      expect(resultLoss.monthlyTaxZAR).toBe(0);
      expect(resultLoss.postTaxCashflowZAR).toBe(-4_000);
    });

    it('handles zero market value without dividing by zero in yield', () => {
      const rentalZeroVal = { ...baseRental, marketValueZAR: 0 };
      const result = calculateRentalTaxProvision(rentalZeroVal, 4_000);
      expect(result.yieldPostTaxPercent).toBe(0);
    });
  });

  describe('calculateBrrrrRefinanceProposal', () => {
    it('calculates standard BRRRR refinance proposal with 15% appreciation and 70% LTV', () => {
      const currentVal = 1_000_000;
      const currentBond = 600_000;
      const proposal = calculateBrrrrRefinanceProposal(currentVal, currentBond, 11.5, 20, 0.70);

      // 1,000,000 * 1.15 = 1,150,000 (already multiple of 50,000)
      expect(proposal.estimatedNewValuationZAR).toBe(1_150_000);
      // 1,150,000 * 0.70 = 805,000 -> rounded to nearest 10,000 = 810,000
      expect(proposal.targetBondBalanceZAR).toBe(810_000);
      // Cash out = 810,000 - 600,000 = 210,000
      expect(proposal.cashEquityPulledOutZAR).toBe(210_000);
      // New bond = 600,000 + 210,000 = 810,000
      expect(proposal.newBondBalanceZAR).toBe(810_000);
      expect(proposal.estimatedMonthlyBondRepaymentZAR).toBeGreaterThan(0);
      expect(proposal.ltvPercent).toBeCloseTo((810_000 / 1_150_000) * 100, 2);
    });

    it('floors cash out to 0 when existing bond exceeds target bond', () => {
      const currentVal = 1_000_000;
      const currentBond = 900_000;
      const proposal = calculateBrrrrRefinanceProposal(currentVal, currentBond, 11.5, 20, 0.70);

      // Target bond is 810,000, current bond is 900,000 -> cash equity pulled out is 0
      expect(proposal.cashEquityPulledOutZAR).toBe(0);
      expect(proposal.newBondBalanceZAR).toBe(900_000);
    });

    it('rounds valuations to nearest R50,000 and target bonds to nearest R10,000', () => {
      // 1,234,567 * 1.15 = 1,419,752.05 -> round(1,419,752.05 / 50,000) * 50,000 = 1,400,000
      const proposal = calculateBrrrrRefinanceProposal(1_234_567, 500_000);
      expect(proposal.estimatedNewValuationZAR % 50_000).toBe(0);
      expect(proposal.targetBondBalanceZAR % 10_000).toBe(0);
    });

    it('handles zero valuation gracefully', () => {
      const proposal = calculateBrrrrRefinanceProposal(0, 0);
      expect(proposal.estimatedNewValuationZAR).toBe(0);
      expect(proposal.targetBondBalanceZAR).toBe(0);
      expect(proposal.cashEquityPulledOutZAR).toBe(0);
      expect(proposal.newBondBalanceZAR).toBe(0);
      expect(proposal.ltvPercent).toBe(0);
    });
  });

  describe('calculateAgencyCommission', () => {
    it('calculates standard commission with 15% VAT', () => {
      // 10,000 * 8% = 800; 800 * 1.15 = 920
      const result = calculateAgencyCommission(10_000, 8.0, true, 'Pam Golding');
      expect(result.monthlyAgentFeeZAR).toBe(920);
      expect(result.vatApplied).toBe(true);
      expect(result.effectiveCommissionPercent).toBe(9.2);
    });

    it('exempts VAT when agencyName is iGrow Rentals', () => {
      // iGrow Rentals charges no VAT: 10,000 * 8% = 800
      const result = calculateAgencyCommission(10_000, 8.0, true, 'iGrow Rentals');
      expect(result.monthlyAgentFeeZAR).toBe(800);
      expect(result.vatApplied).toBe(false);
      expect(result.effectiveCommissionPercent).toBe(8.0);
    });

    it('does not apply VAT when vatApplicable is false', () => {
      const result = calculateAgencyCommission(20_000, 10.0, false, 'City Properties');
      expect(result.monthlyAgentFeeZAR).toBe(2_000);
      expect(result.vatApplied).toBe(false);
      expect(result.effectiveCommissionPercent).toBe(10.0);
    });

    it('handles zero gross rent gracefully', () => {
      const result = calculateAgencyCommission(0, 8.0, true);
      expect(result.monthlyAgentFeeZAR).toBe(0);
      expect(result.effectiveCommissionPercent).toBe(8.0);
    });
  });

  describe('calculateDisposalMetrics', () => {
    it('calculates gross capital gain, percentage gain, and net liquid cash proceeds with default R5,200 bond cancellation', () => {
      const salePrice = 2_200_000;
      const purchasePrice = 1_500_000;
      const bondBalance = 900_000;

      const metrics = calculateDisposalMetrics(salePrice, purchasePrice, bondBalance);
      expect(metrics.grossCapitalGainZAR).toBe(700_000);
      expect(metrics.capitalGainPercent).toBeCloseTo((700_000 / 1_500_000) * 100, 2);
      expect(metrics.bondCancellationFeeZAR).toBe(5_200);
      expect(metrics.netCashProceedsZAR).toBe(1_294_800); // 2,200,000 - 900,000 - 5,200
      expect(metrics.shortfallToSettleZAR).toBe(0);
    });

    it('respects zero bond cancellation fee override (negotiated bank waiver)', () => {
      const metrics = calculateDisposalMetrics(2_200_000, 1_500_000, 900_000, {
        bondCancellationFeeZAR: 0,
      });
      expect(metrics.bondCancellationFeeZAR).toBe(0);
      expect(metrics.netCashProceedsZAR).toBe(1_300_000);
    });

    it('floors net cash proceeds to 0 and computes cash shortfall when outstanding debt exceeds sale price', () => {
      const metrics = calculateDisposalMetrics(1_000_000, 1_200_000, 1_300_000);
      expect(metrics.grossCapitalGainZAR).toBe(-200_000);
      expect(metrics.netCashProceedsZAR).toBe(0);
      expect(metrics.shortfallToSettleZAR).toBe(305_200); // 1,300,000 + 5,200 - 1,000,000
    });

    it('handles 0 purchase price without division by zero', () => {
      const metrics = calculateDisposalMetrics(1_500_000, 0, 500_000);
      expect(metrics.grossCapitalGainZAR).toBe(1_500_000);
      expect(metrics.capitalGainPercent).toBe(0);
      expect(metrics.netCashProceedsZAR).toBe(994_800); // 1,500,000 - 500,000 - 5,200
    });

    it('deducts exit commission and 90-day early termination penalty when notice was not given', () => {
      const metrics = calculateDisposalMetrics(2_000_000, 1_200_000, 1_000_000, {
        exitCommissionPercent: 5.75, // R115,000
        bondCancellationFeeZAR: 5_200,
        earlyTerminationNoticeGiven: false,
        bondInterestRatePercent: 11.5, // 90 days interest = 1,000,000 * 0.115 * 90 / 365 = 28,356
      });
      expect(metrics.exitCommissionZAR).toBe(115_000);
      expect(metrics.bondCancellationFeeZAR).toBe(5_200);
      expect(metrics.earlyPenaltyZAR).toBe(28_356);
      expect(metrics.totalExitFrictionZAR).toBe(115_000 + 5_200 + 28_356);
      expect(metrics.netCashProceedsZAR).toBe(2_000_000 - 1_000_000 - (115_000 + 5_200 + 28_356));
    });
  });

  describe('calculateAggregateRentalKPIs', () => {
    it('filters active vs sold properties and aggregates asset value and gross rent', () => {
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'p-1',
          status: 'Occupied',
          marketValueZAR: 2_000_000,
          monthlyGrossRentZAR: 15_000,
        },
        {
          ...baseRental,
          id: 'p-2',
          status: 'Vacant',
          marketValueZAR: 1_500_000,
          monthlyGrossRentZAR: 10_000,
        },
        {
          ...baseRental,
          id: 'p-3',
          status: 'Sold',
          marketValueZAR: 1_800_000,
          monthlyGrossRentZAR: 12_000,
        },
      ];

      const kpis = calculateAggregateRentalKPIs(properties);
      expect(kpis.activeCount).toBe(2);
      expect(kpis.soldCount).toBe(1);
      expect(kpis.totalRentalAssetValueZAR).toBe(3_500_000); // 2m + 1.5m
      expect(kpis.totalGrossMonthlyRentZAR).toBe(25_000); // 15k + 10k
      expect(kpis.totalAnnualGrossRentZAR).toBe(300_000); // 25k * 12
    });

    it('falls back to purchasePriceZAR when marketValueZAR is missing or 0', () => {
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'p-1',
          status: 'Occupied',
          marketValueZAR: 0,
          purchasePriceZAR: 1_200_000,
          monthlyGrossRentZAR: 10_000,
        },
      ];

      const kpis = calculateAggregateRentalKPIs(properties);
      expect(kpis.totalRentalAssetValueZAR).toBe(1_200_000);
    });

    it('returns zeroes for an empty portfolio', () => {
      const kpis = calculateAggregateRentalKPIs([]);
      expect(kpis.activeCount).toBe(0);
      expect(kpis.soldCount).toBe(0);
      expect(kpis.totalRentalAssetValueZAR).toBe(0);
      expect(kpis.totalGrossMonthlyRentZAR).toBe(0);
      expect(kpis.totalAnnualGrossRentZAR).toBe(0);
    });

    it('handles undefined or null portfolio input safely without crashing', () => {
      const kpisUndefined = calculateAggregateRentalKPIs(undefined as any);
      expect(kpisUndefined.activeCount).toBe(0);
      expect(kpisUndefined.totalRentalAssetValueZAR).toBe(0);
    });
  });

  describe('Edge cases and boundary resilience', () => {
    it('handles negative cashflow combined with large bad debt write-offs and active Section 13sex shield safely', () => {
      const distressedProperty: RentalProperty = {
        ...baseRental,
        section13sexAnnualShieldZAR: 55_000,
        arrearsWriteOffs: [
          {
            id: 'wo-distressed-1',
            date: '2026-02-01',
            amountZAR: 30_000,
            reason: 'Uncollectable' as const,
            allocations: [],
            createdAt: '2026-02-01',
          },
        ],
      };

      // Negative cashflow: -R4,000/mo, pre-shield Sec 11(a) taxable = 39,100 - 30,000 = 9,100
      const result = calculateRentalTaxProvision(distressedProperty, -4_000);

      expect(result.annualCashflowZAR).toBe(0); // floored at 0
      expect(result.taxableIncomeZAR).toBe(0); // 9,100 - 55,000 shield floored at 0
      expect(result.annualTaxZAR).toBe(0);
      expect(result.monthlyTaxZAR).toBe(0);
      expect(result.taxSavingsZAR).toBe(Math.round(9_100 * 0.27)); // min(9,100, 55,000) * 0.27 = 2,457
      expect(result.postTaxCashflowZAR).toBe(-4_000);
      expect(result.yieldPostTaxPercent).toBeLessThan(0);
    });

    it('matches iGrow Rentals case-insensitively and with trailing whitespace for VAT exemption', () => {
      const resLower = calculateAgencyCommission(12_000, 8.0, true, 'igrow rentals');
      expect(resLower.vatApplied).toBe(false);
      expect(resLower.monthlyAgentFeeZAR).toBe(960); // 12,000 * 8% without 1.15x VAT

      const resMixedWithSpace = calculateAgencyCommission(12_000, 8.0, true, '  iGrow Rentals  ');
      expect(resMixedWithSpace.vatApplied).toBe(false);
      expect(resMixedWithSpace.monthlyAgentFeeZAR).toBe(960);
    });

    it('handles null property input returning zero tax defaults', () => {
      const result = calculateRentalTaxProvision(null as any, 5_000);
      expect(result.annualCashflowZAR).toBe(0);
      expect(result.taxableIncomeZAR).toBe(0);
      expect(result.annualTaxZAR).toBe(0);
      expect(result.postTaxCashflowZAR).toBe(0);
    });
  });

  describe('calculateRentalSec11aTax (SARS Section 11(a) Deductions)', () => {
    it('calculates Section 11(a) tax strictly deducting bond interest and allowable expenses', () => {
      const prop: RentalProperty = {
        ...baseRental,
        outstandingBondBalanceZAR: 100_000,
        bondInterestRatePercent: 11.5,
        monthlyRatesTaxesZAR: 1_000,
        monthlyMaintenanceReserveZAR: 500,
      };

      const result = calculateRentalSec11aTax({
        rental: prop,
        totalGrossZAR: 15_000, // 180,000 / yr
        leviesZAR: 2_000,      // 24,000 / yr
        insuranceMonthlyZAR: 0,
        agentFeeZAR: 0,
        defaultTaxEntityType: 'Company (27%)',
      });

      // Deductibles = 24k + 12k + 6k + 11.5k = 53,500
      // Taxable = 180k - 53.5k = 126,500
      // Tax @ 27% = 34,155
      expect(result.annualGrossRentZAR).toBe(180_000);
      expect(result.annualBondInterestZAR).toBe(11_500);
      expect(result.deductibleExpensesZAR).toBe(53_500);
      expect(result.taxableIncomeZAR).toBe(126_500);
      expect(result.taxRate).toBe(0.27);
      expect(result.annualTaxZAR).toBe(34_155);
      expect(result.annualTax).toBe(34_155);
    });

    it('respects tax entity overrides: Individual 45% and Pre-Tax 0%', () => {
      const indProp: RentalProperty = {
        ...baseRental,
        monthlyRatesTaxesZAR: 0,
        monthlyMaintenanceReserveZAR: 0,
        taxEntityTypeOverride: 'Individual (45%)',
        outstandingBondBalanceZAR: 0,
      };

      const indResult = calculateRentalSec11aTax({
        rental: indProp,
        totalGrossZAR: 10_000, // 120k / yr
        leviesZAR: 0,
        insuranceMonthlyZAR: 0,
        agentFeeZAR: 0,
      });

      expect(indResult.taxRate).toBe(0.45);
      expect(indResult.annualTaxZAR).toBe(Math.round(120_000 * 0.45));

      const preTaxProp: RentalProperty = {
        ...baseRental,
        monthlyRatesTaxesZAR: 0,
        monthlyMaintenanceReserveZAR: 0,
        taxEntityTypeOverride: 'Pre-Tax',
      };

      const preResult = calculateRentalSec11aTax({
        rental: preTaxProp,
        totalGrossZAR: 10_000,
        leviesZAR: 0,
        insuranceMonthlyZAR: 0,
        agentFeeZAR: 0,
      });

      expect(preResult.taxRate).toBe(0);
      expect(preResult.annualTaxZAR).toBe(0);
    });

    it('deducts Section 13sex shield and bad debt write-offs', () => {
      const shieldedProp: RentalProperty = {
        ...baseRental,
        monthlyRatesTaxesZAR: 0,
        monthlyMaintenanceReserveZAR: 0,
        outstandingBondBalanceZAR: 0,
        section13sexAnnualShieldZAR: 20_000,
        arrearsWriteOffs: [
          {
            id: 'wo-1',
            date: '2026-01-01',
            amountZAR: 10_000,
            reason: 'Uncollectable',
            allocations: [],
            createdAt: '2026-01-01',
          },
        ],
      };

      const result = calculateRentalSec11aTax({
        rental: shieldedProp,
        totalGrossZAR: 10_000, // 120k gross
        leviesZAR: 0,
        insuranceMonthlyZAR: 0,
        agentFeeZAR: 0,
        defaultTaxEntityType: 'Company (27%)',
      });

      // Deductibles = 10,000 (bad debt)
      // Taxable = 120,000 - 10,000 - 20,000 (shield) = 90,000
      // Tax = 90,000 * 0.27 = 24,300
      expect(result.deductibleExpensesZAR).toBe(10_000);
      expect(result.taxableIncomeZAR).toBe(90_000);
      expect(result.annualTaxZAR).toBe(24_300);
    });
  });

  describe('calculatePortfolioOccupancyYtd', () => {
    const oct2026 = new Date(2026, 9, 15); // October 2026 -> 8 months YTD (Mar-Oct)

    it('calculates 100% occupancy when all units are occupied throughout elapsed tax year', () => {
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'rental-1',
          purchaseDate: '2024-01-01',
          leases: [
            {
              id: 'l-1',
              unitName: 'Unit A',
              tenantName: 'John',
              leaseStartDate: '2025-01-01',
              leaseEndDate: '2027-12-31',
              monthlyRentZAR: 10_000,
              depositHeldZAR: 10_000,
              annualEscalationPercent: 6,
              status: 'Occupied',
            },
          ],
        },
        {
          ...baseRental,
          id: 'rental-2',
          purchaseDate: '2024-01-01',
          leases: [
            {
              id: 'l-2',
              unitName: 'Unit B',
              tenantName: 'Jane',
              leaseStartDate: '2025-01-01',
              leaseEndDate: '2027-12-31',
              monthlyRentZAR: 12_000,
              depositHeldZAR: 12_000,
              annualEscalationPercent: 6,
              status: 'Occupied',
            },
          ],
        },
      ];

      const result = calculatePortfolioOccupancyYtd(properties, oct2026, 95.0);

      // 2 units * 8 months = 16 unit-months
      expect(result.elapsedMonths).toBe(8);
      expect(result.totalUnitMonths).toBe(16);
      expect(result.occupiedUnitMonths).toBe(16);
      expect(result.vacantUnitMonths).toBe(0);
      expect(result.occupancyRatePercent).toBe(100);
      expect(result.variancePercent).toBe(5.0); // 100% - 95% = +5%
    });

    it('tracks partial vacancy when a lease starts mid tax year', () => {
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'rental-1',
          purchaseDate: '2024-01-01',
          leases: [
            {
              id: 'l-1',
              unitName: 'Unit A',
              tenantName: 'John',
              leaseStartDate: '2026-05-01', // May 2026 (vacant Mar & Apr = 2 vacant months)
              leaseEndDate: '2027-04-30',
              monthlyRentZAR: 10_000,
              depositHeldZAR: 10_000,
              annualEscalationPercent: 6,
              status: 'Occupied',
            },
          ],
        },
      ];

      const result = calculatePortfolioOccupancyYtd(properties, oct2026, 95.0);

      // 1 unit * 8 months = 8 unit-months
      // Occupied from May to Oct = 6 months
      expect(result.totalUnitMonths).toBe(8);
      expect(result.occupiedUnitMonths).toBe(6);
      expect(result.vacantUnitMonths).toBe(2);
      expect(result.occupancyRatePercent).toBe(75.0);
      expect(result.variancePercent).toBeCloseTo(-20.0, 1); // 75% - 95% = -20%
    });

    it('handles properties acquired mid tax year without penalizing prior months', () => {
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'rental-mid-year',
          purchaseDate: '2026-07-01', // Purchased in July 2026
          leases: [
            {
              id: 'l-1',
              unitName: 'Unit A',
              tenantName: 'Sarah',
              leaseStartDate: '2026-07-01',
              leaseEndDate: '2027-06-30',
              monthlyRentZAR: 15_000,
              depositHeldZAR: 15_000,
              annualEscalationPercent: 7,
              status: 'Occupied',
            },
          ],
        },
      ];

      const result = calculatePortfolioOccupancyYtd(properties, oct2026, 95.0);

      // Owned July, Aug, Sep, Oct = 4 months available, 4 occupied
      expect(result.totalUnitMonths).toBe(4);
      expect(result.occupiedUnitMonths).toBe(4);
      expect(result.vacantUnitMonths).toBe(0);
      expect(result.occupancyRatePercent).toBe(100.0);
    });

    it('excludes sold properties from portfolio occupancy calculation', () => {
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'rental-active',
          status: 'Occupied',
          purchaseDate: '2024-01-01',
          leases: [],
        },
        {
          ...baseRental,
          id: 'rental-sold',
          status: 'Sold',
          purchaseDate: '2024-01-01',
          leases: [],
        },
      ];

      const result = calculatePortfolioOccupancyYtd(properties, oct2026, 95.0);

      // Only the active property should be counted (8 unit-months)
      expect(result.totalUnitMonths).toBe(8);
      expect(result.occupiedUnitMonths).toBe(8);
      expect(result.occupancyRatePercent).toBe(100.0);
    });

    it('falls back to property status when no leases array exists', () => {
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'rental-vacant',
          status: 'Vacant',
          purchaseDate: '2024-01-01',
          leases: [],
        },
      ];

      const result = calculatePortfolioOccupancyYtd(properties, oct2026, 95.0);

      expect(result.totalUnitMonths).toBe(8);
      expect(result.occupiedUnitMonths).toBe(0);
      expect(result.vacantUnitMonths).toBe(8);
      expect(result.occupancyRatePercent).toBe(0);
      expect(result.variancePercent).toBe(-95.0);
    });

    it('de-duplicates unit-months when outgoing and replacement tenants overlap in the same month (Feedback 1 Guardrail)', () => {
      // Outgoing tenant vacated 2026-10-10 (ArchivedLease)
      // Incoming replacement tenant moved in 2026-10-15 (active Lease)
      // Without unit-level de-duplication, October would count twice for Unit 1, inflating occupiedUnitMonths.
      const properties: RentalProperty[] = [
        {
          ...baseRental,
          id: 'rental-turnover',
          purchaseDate: '2024-01-01',
          leases: [
            {
              id: 'l-new',
              unitName: 'Unit 101',
              tenantName: 'Incoming Tenant',
              leaseStartDate: '2026-10-15',
              leaseEndDate: '2027-09-30',
              monthlyRentZAR: 12_000,
              depositHeldZAR: 12_000,
              annualEscalationPercent: 6,
              status: 'Occupied',
            },
          ],
          archivedLeases: [
            {
              id: 'l-old',
              unitName: 'Unit 101',
              tenantName: 'Outgoing Tenant',
              leaseStartDate: '2025-01-01',
              leaseEndDate: '2026-10-31',
              vacationDate: '2026-10-10',
              monthlyRentZAR: 11_500,
              depositHeldZAR: 11_500,
              annualEscalationPercent: 6,
              archivedAt: '2026-10-10T12:00:00Z',
              departureReason: 'lease_expired_vacated',
            },
          ],
        },
      ];

      const result = calculatePortfolioOccupancyYtd(properties, oct2026, 95.0);

      // 8 months elapsed (Mar to Oct).
      // Unit 101 was tenanted in Mar, Apr, May, Jun, Jul, Aug, Sep (by outgoing) and Oct (by outgoing and incoming).
      // Guardrail asserts October is clamped to 1, yielding exactly 8 unit-months and 8 occupied months (100%), NOT 9 (112.5%).
      expect(result.totalUnitMonths).toBe(8);
      expect(result.occupiedUnitMonths).toBe(8);
      expect(result.vacantUnitMonths).toBe(0);
      expect(result.occupancyRatePercent).toBe(100.0);
    });
  });

  describe('isArchivedLeaseActiveInMonth', () => {
    const sampleArchived: ArchivedLease = {
      id: 'archived-1',
      unitName: 'Unit 1',
      tenantName: 'Prior Tenant',
      leaseStartDate: '2026-03-01',
      leaseEndDate: '2026-12-31',
      vacationDate: '2026-08-15',
      monthlyRentZAR: 10_000,
      depositHeldZAR: 10_000,
      annualEscalationPercent: 6,
      archivedAt: '2026-08-15T10:00:00Z',
      departureReason: 'tenant_notice_early_termination',
    };

    it('returns true for months between leaseStartDate and vacationDate', () => {
      expect(isArchivedLeaseActiveInMonth(sampleArchived, '2026-03')).toBe(true);
      expect(isArchivedLeaseActiveInMonth(sampleArchived, '2026-06')).toBe(true);
      expect(isArchivedLeaseActiveInMonth(sampleArchived, '2026-08')).toBe(true);
    });

    it('returns false for months before leaseStartDate or after vacationDate', () => {
      expect(isArchivedLeaseActiveInMonth(sampleArchived, '2026-02')).toBe(false);
      expect(isArchivedLeaseActiveInMonth(sampleArchived, '2026-09')).toBe(false);
      expect(isArchivedLeaseActiveInMonth(sampleArchived, '2026-10')).toBe(false);
    });

    it('falls back to leaseEndDate if vacationDate is not specified', () => {
      const { vacationDate, ...withoutVacationDate } = sampleArchived;
      expect(isArchivedLeaseActiveInMonth(withoutVacationDate, '2026-10')).toBe(true);
      expect(isArchivedLeaseActiveInMonth(withoutVacationDate, '2026-12')).toBe(true);
      expect(isArchivedLeaseActiveInMonth(withoutVacationDate, '2027-01')).toBe(false);
    });
  });

  describe('reconcilePropertyStatus (Multi-Let Status Reconciliation Guardrail)', () => {
    const makeLease = (id: string, status: Lease['status']): Lease => ({
      id,
      unitName: `Unit ${id}`,
      tenantName: `Tenant ${id}`,
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2026-12-31',
      monthlyRentZAR: 10_000,
      depositHeldZAR: 10_000,
      annualEscalationPercent: 6,
      status,
    });

    it('returns Vacant when leases array is empty or undefined', () => {
      expect(reconcilePropertyStatus(undefined)).toBe('Vacant');
      expect(reconcilePropertyStatus([])).toBe('Vacant');
    });

    it('handles single-unit property correctly', () => {
      expect(reconcilePropertyStatus([makeLease('1', 'Occupied')])).toBe('Occupied');
      expect(reconcilePropertyStatus([makeLease('1', 'Notice Given')])).toBe('Notice Given');
      expect(reconcilePropertyStatus([makeLease('1', 'Vacant')])).toBe('Vacant');
    });

    it('returns Occupied for multi-unit property when all units are occupied', () => {
      const leases = [makeLease('1', 'Occupied'), makeLease('2', 'Occupied')];
      expect(reconcilePropertyStatus(leases)).toBe('Occupied');
    });

    it('returns Notice Given when at least one unit is on notice and none are vacant', () => {
      const leases = [makeLease('1', 'Occupied'), makeLease('2', 'Notice Given')];
      expect(reconcilePropertyStatus(leases)).toBe('Notice Given');
    });

    it('returns Partially Vacant for multi-unit property when one unit is vacant and others are occupied or notice given', () => {
      const leases1 = [makeLease('1', 'Occupied'), makeLease('2', 'Vacant')];
      expect(reconcilePropertyStatus(leases1)).toBe('Partially Vacant');

      const leases2 = [makeLease('1', 'Notice Given'), makeLease('2', 'Vacant')];
      expect(reconcilePropertyStatus(leases2)).toBe('Partially Vacant');
    });

    it('returns Vacant for multi-unit property when ALL units are vacant', () => {
      const leases = [makeLease('1', 'Vacant'), makeLease('2', 'Vacant')];
      expect(reconcilePropertyStatus(leases)).toBe('Vacant');
    });
  });

  describe('calculateRentalSec11aTax (Communal Services OpEx Deductibility)', () => {
    it('includes monthlyCommunalServicesZAR in Section 11(a) deductible expenses', () => {
      const withoutCommunal = calculateRentalSec11aTax({
        rental: baseRental,
        totalGrossZAR: 18_000,
        leviesZAR: 2_400,
        insuranceMonthlyZAR: 0,
        agentFeeZAR: 0,
        defaultTaxEntityType: 'Company (27%)',
      });

      const withCommunal = calculateRentalSec11aTax({
        rental: { ...baseRental, monthlyCommunalServicesZAR: 1_500 }, // 18,000/yr
        totalGrossZAR: 18_000,
        leviesZAR: 2_400,
        insuranceMonthlyZAR: 0,
        agentFeeZAR: 0,
        defaultTaxEntityType: 'Company (27%)',
      });

      expect(withCommunal.deductibleExpensesZAR - withoutCommunal.deductibleExpensesZAR).toBe(18_000);
      expect(withoutCommunal.taxableIncomeZAR - withCommunal.taxableIncomeZAR).toBe(18_000);
      expect(withCommunal.annualTaxZAR).toBe(Math.round((39_100 - 18_000) * 0.27));
    });
  });

  describe('calculatePortfolioActualsVsBudgetYtd', () => {
    const dec2026 = new Date(2026, 11, 7); // 7 Dec 2026 -> SA Tax Year 2026/27, Month 10 of 12

    it('reconciles YTD budgeted monthly run-rate to the exact rand against active Rental Cards on INITIAL_RENTALS', () => {
      const ytd = calculatePortfolioActualsVsBudgetYtd(INITIAL_RENTALS, dec2026);
      const cardNetSum = INITIAL_RENTALS.filter((r) => r.status !== 'Sold').reduce(
        (sum, r) => sum + calculateRentalCashflow(r).netMonthlyCashflowZAR,
        0
      );

      expect(ytd.elapsedMonths).toBe(10);
      expect(cardNetSum).toBe(9_554);
      expect(ytd.budgetedNetCashflowYTD).toBe(cardNetSum * 10);
    });

    it('strips municipal utility recoveries from TenantPaymentRecord when computing YTD Collected Rent', () => {
      const utilityProperty: RentalProperty = {
        ...baseRental,
        id: 'rental-util-strip',
        purchaseDate: '2025-01-01',
        monthlyGrossRentZAR: 18_500,
        leases: [
          {
            id: 'lease-util-1',
            unitName: 'Main Unit',
            tenantName: 'Test Tenant',
            leaseStartDate: '2025-01-01',
            leaseEndDate: '2027-12-31',
            monthlyRentZAR: 18_500,
            depositHeldZAR: 18_500,
            annualEscalationPercent: 6,
            status: 'Occupied',
          },
        ],
        paymentRecords: [
          // Unallocated payment bundling R18,500 base rent + R1,493.05 municipal utilities
          {
            id: 'pay-unalloc-1',
            propertyId: 'rental-util-strip',
            leaseId: 'lease-util-1',
            paymentDate: '2026-03-02',
            periodMonth: '2026-03',
            amountReceivedZAR: 19_993.05,
            paymentMethod: 'EFT',
            createdAt: '2026-03-02T08:00:00Z',
          },
          // Itemized payment explicitly tagging R1,200 utilities line alongside R18,500 rent
          {
            id: 'pay-itemized-1',
            propertyId: 'rental-util-strip',
            leaseId: 'lease-util-1',
            paymentDate: '2026-04-02',
            periodMonth: '2026-04',
            amountReceivedZAR: 19_700,
            paymentMethod: 'EFT',
            createdAt: '2026-04-02T08:00:00Z',
            allocations: [
              { periodMonth: '2026-04', amountZAR: 18_500 },
              { periodMonth: '2026-04', amountZAR: 1_200, category: 'utilities' } as any,
            ],
          },
        ],
      };

      const ytd = calculatePortfolioActualsVsBudgetYtd([utilityProperty], dec2026);
      // Both months strictly cap/strip utility recoveries -> 18,500 + 18,500 = 37,000 (not 39,693)
      expect(ytd.effectiveActualRent).toBe(37_000);
    });

    it('pro-rates YTD budget rent, OpEx, and bond strictly over elapsed months >= purchaseDate', () => {
      const midYearProperty: RentalProperty = {
        ...baseRental,
        id: 'rental-mid-year',
        purchaseDate: '2026-07-01', // Owned Jul..Dec = 6 months in SA Tax Year 2026/27 (not 10)
        monthlyGrossRentZAR: 18_000,
        monthlyBondPaymentZAR: 11_700,
      };
      const cf = calculateRentalCashflow(midYearProperty);
      const ytd = calculatePortfolioActualsVsBudgetYtd([midYearProperty], dec2026);

      expect(ytd.elapsedMonths).toBe(10);
      expect(ytd.budgetedGrossRentYTD).toBe(cf.totalGrossIncomeZAR * 6);
      expect(ytd.budgetedOpexYTD).toBe(cf.monthlyOperatingExpensesZAR * 6);
      expect(ytd.budgetedBondPaymentYTD).toBe(11_700 * 6);
    });

    it('replaces only the budgeted maintenance reserve slice with resolved SA tax-year maintenance invoices and flags estimated baselines when unlogged', () => {
      // baseRental has monthlyMaintenanceReserveZAR = 600 -> 10 months = 6,000 budgeted maintenance reserve
      // Fixed recurring OpEx = (2,400 levies + 1,200 rates) * 10 = 36,000; total budgeted OpEx = 42,000
      const unloggedYtd = calculatePortfolioActualsVsBudgetYtd([baseRental], dec2026);
      expect(unloggedYtd.isOpexEstimated).toBe(true);
      expect(unloggedYtd.isInterestEstimated).toBe(true);
      expect(unloggedYtd.resolvedMaintenanceYtdZAR).toBe(0);
      expect(unloggedYtd.budgetedOpexYTD).toBe(42_000);
      expect(unloggedYtd.effectiveActualOpex).toBe(42_000);

      // Case 2 (over reserve): Resolved invoice R8,500 replaces R6,000 reserve -> 36,000 + 8,500 = 44,500 (+2,500 over budget)
      // Open & prior-year invoices remain excluded.
      const withOverReserveMaint: RentalProperty = {
        ...baseRental,
        maintenanceHistory: [
          {
            id: 'm-1',
            dateLogged: '2026-06-15',
            issueDescription: 'Geyser replacement',
            category: 'Plumbing',
            contractorName: 'Jozi Plumbers',
            costZAR: 8_500,
            status: 'Resolved',
          },
          {
            id: 'm-2',
            dateLogged: '2026-08-10',
            issueDescription: 'Pending roof waterproof quote',
            category: 'Structural',
            contractorName: 'Apex Roofing',
            costZAR: 12_000,
            status: 'Open',
          },
          {
            id: 'm-3',
            dateLogged: '2026-02-15', // Prior SA tax year (2025/26)
            issueDescription: 'Prior year plumbing',
            category: 'Plumbing',
            contractorName: 'Jozi Plumbers',
            costZAR: 4_000,
            status: 'Resolved',
          },
        ],
      };

      const overYtd = calculatePortfolioActualsVsBudgetYtd([withOverReserveMaint], dec2026);
      expect(overYtd.resolvedMaintenanceYtdZAR).toBe(8_500);
      expect(overYtd.isOpexEstimated).toBe(false);
      expect(overYtd.effectiveActualOpex).toBe(44_500);
      expect(overYtd.opexVarianceZAR).toBe(2_500);

      // Case 3 (under reserve): Resolved invoice R2,000 replaces R6,000 reserve -> 36,000 + 2,000 = 38,000 (-4,000 under budget)
      const withUnderReserveMaint: RentalProperty = {
        ...baseRental,
        maintenanceHistory: [
          {
            id: 'm-4',
            dateLogged: '2026-09-10',
            issueDescription: 'Tap washer & seal repair',
            category: 'Plumbing',
            contractorName: 'Jozi Plumbers',
            costZAR: 2_000,
            status: 'Resolved',
          },
        ],
      };

      const underYtd = calculatePortfolioActualsVsBudgetYtd([withUnderReserveMaint], dec2026);
      expect(underYtd.resolvedMaintenanceYtdZAR).toBe(2_000);
      expect(underYtd.isOpexEstimated).toBe(false);
      expect(underYtd.effectiveActualOpex).toBe(38_000);
      expect(underYtd.opexVarianceZAR).toBe(-4_000);
    });
  });
});
