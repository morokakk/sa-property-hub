import { describe, it, expect } from 'vitest';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_DEVELOPMENTS,
  INITIAL_FUNDING,
  INITIAL_INVESTOR_PROFILE,
} from '@/lib/store/initialData';
import { computePortfolioSummary } from '@/lib/store/selectors/portfolioSummarySelector';
import {
  calculateRentalCashflow,
  generateRentalLongTermProjection,
} from '@/lib/calculations/propertyMetrics';
import { calculateRentalSec11aTax } from '@/lib/calculations/rentals';
import {
  calculateFlipFinancials,
  calculateRingFencedWorkingCapital,
} from '@/lib/calculations/flips';
import { calculateDelaySensitivityMatrix } from '@/lib/calculations/holdingSensitivity';
import {
  calculateDevelopmentFinancials,
  calculateDevelopmentHoldingSensitivity,
} from '@/lib/calculations/developments';
import { calculateProposalStressScenarios } from '@/lib/calculations/proposalIntelligence';
import type { FlipProject, FundingSource } from '@/types';

describe('Cross-Module Portfolio Reconciliation Invariants', () => {
  const basePortfolioState = {
    rentals: INITIAL_RENTALS,
    flips: INITIAL_FLIPS,
    developments: INITIAL_DEVELOPMENTS,
    funding: INITIAL_FUNDING,
    liquidCapitalReserve: 650_000,
    investorProfile: INITIAL_INVESTOR_PROFILE,
  };

  describe('1. Rentals Parity (Cashflow, SARS Section 11(a) Tax & Year 1 Projection)', () => {
    const activeRentals = INITIAL_RENTALS.filter((r) => r.status !== 'Sold');

    it('reconciles sum of active calculateRentalCashflow netMonthlyCashflowZAR with computePortfolioSummary monthlyNetRentalCashflow', () => {
      const summary = computePortfolioSummary(basePortfolioState);
      const sumActiveMonthlyNet = activeRentals.reduce(
        (sum, r) => sum + calculateRentalCashflow(r).netMonthlyCashflowZAR,
        0
      );

      expect(sumActiveMonthlyNet).toBe(summary.monthlyNetRentalCashflow);
    });

    it('reconciles sum of active calculateRentalSec11aTax annualTax with computePortfolioSummary annualRentalTaxReserve', () => {
      const summary = computePortfolioSummary(basePortfolioState);
      const sumAnnualTax = activeRentals.reduce((sum, r) => {
        const cf = calculateRentalCashflow(r);
        const tax = calculateRentalSec11aTax({
          rental: r,
          totalGrossZAR: cf.totalGrossIncomeZAR,
          leviesZAR: cf.effectiveLeviesZAR,
          insuranceMonthlyZAR: cf.monthlyInsuranceZAR,
          agentFeeZAR: cf.agencyCommissionZAR,
          defaultTaxEntityType: INITIAL_INVESTOR_PROFILE.defaultTaxEntityType,
          marginalTaxRatePercent: INITIAL_INVESTOR_PROFILE.marginalTaxRatePercent ?? 31.0,
        });
        return sum + tax.annualTax;
      }, 0);

      expect(sumAnnualTax).toBe(summary.annualRentalTaxReserve);
      expect(summary.annualRentalTaxReserve).toBeGreaterThan(0);
    });

    it('reconciles Year 1 generateRentalLongTermProjection netCashflow to calculateRentalCashflow * 12 for active occupied rentals', () => {
      const occupiedRentals = activeRentals.filter((r) => r.status !== 'Vacant');
      expect(occupiedRentals.length).toBeGreaterThan(0);

      for (const rental of occupiedRentals) {
        const cf = calculateRentalCashflow(rental);
        const projection = generateRentalLongTermProjection(rental);
        const year1 = projection[0];

        expect(year1.year).toBe(1);
        expect(Math.abs(year1.netCashflow - cf.netMonthlyCashflowZAR * 12)).toBeLessThanOrEqual(12);
      }
    });
  });

  describe('2. Flips & Delay Matrix Parity (Kloof Street)', () => {
    const kloof = INITIAL_FLIPS[0];
    const kloofFunding = INITIAL_FUNDING.filter(
      (f) => f.linkedDealId === kloof.id || (kloof.linkedFundingIds || []).includes(f.id)
    );
    const defaultBondCancelFee = INITIAL_INVESTOR_PROFILE.defaultBondCancellationFeeZAR ?? 5_200;

    it('matches calculateFlipFinancials after-tax net profit 1:1 with calculateDelaySensitivityMatrix +0d Baseline', () => {
      const fin = calculateFlipFinancials(kloof, defaultBondCancelFee, kloofFunding);
      const matrix = calculateDelaySensitivityMatrix({
        baselineDurationMonths: fin.flipHoldingMonths,
        monthlyHoldingBurnZAR: fin.flipMonthlyHoldingCostZAR,
        syndicateDebtBalanceZAR: fin.syndicateDebtDrawnPrincipalZAR,
        syndicateInterestRatePercent: fin.effectiveSyndicateRatePercent,
        targetExitPriceZAR: kloof.targetExitPriceZAR,
        totalCostBasisZAR: fin.totalCostBasisZAR,
        taxRatePercent: fin.effectiveTaxRatePercent,
        sec118ArrearsZAR: fin.sec118ArrearsZAR,
        advanceCouncilDepositZAR: fin.advanceCouncilDepositZAR,
        exitCommissionZAR: fin.exitCommissionZAR,
        exitLegalCostZAR: fin.totalExitLegalCostZAR,
      });

      expect(matrix.scenarios[0].delayDays).toBe(0);
      expect(matrix.baselineNetProfitZAR).toBe(fin.netProfitAfterTaxZAR);
      expect(matrix.scenarios[0].netProfitAfterTaxZAR).toBe(fin.netProfitAfterTaxZAR);
    });

    it('matches calculateFlipFinancials totalRetentionHeldZAR with the retention component inside calculateRingFencedWorkingCapital', () => {
      const fin = calculateFlipFinancials(kloof, defaultBondCancelFee, kloofFunding);
      const ringFencedWithRetention = calculateRingFencedWorkingCapital([kloof]);

      const kloofRetentionReleased: FlipProject = {
        ...kloof,
        drawSchedule: {
          depositPaid: kloof.drawSchedule?.depositPaid ?? false,
          firstFixApproved: kloof.drawSchedule?.firstFixApproved ?? false,
          finishesApproved: kloof.drawSchedule?.finishesApproved ?? false,
          retentionReleased: true,
        },
      };
      const ringFencedWithoutRetention = calculateRingFencedWorkingCapital([kloofRetentionReleased]);
      const retentionComponentInRingFence = ringFencedWithRetention - ringFencedWithoutRetention;

      expect(fin.totalRetentionHeldZAR).toBeGreaterThan(0);
      expect(retentionComponentInRingFence).toBe(fin.totalRetentionHeldZAR);
    });
  });

  describe('3. Developments, Delay & Proposal Parity (Ferndale)', () => {
    const ferndale = INITIAL_DEVELOPMENTS[0];
    const ferndaleFunding = INITIAL_FUNDING.find(
      (f) => f.id === ferndale.linkedFundingSourceId || f.linkedDealId === ferndale.id
    );

    it('matches calculateDevelopmentFinancials netProfitAfterTaxZAR 1:1 with calculateDevelopmentHoldingSensitivity +0d Baseline', () => {
      const fin = calculateDevelopmentFinancials(ferndale);
      const facilityRate = ferndaleFunding?.returnRatePercent ?? 12.25;
      const sensitivity = calculateDevelopmentHoldingSensitivity(ferndale, fin, facilityRate);

      expect(sensitivity.scenarios[0].delayDays).toBe(0);
      expect(sensitivity.baselineNetProfitZAR).toBe(fin.netProfitAfterTaxZAR);
      expect(sensitivity.scenarios[0].netProfitAfterTaxZAR).toBe(fin.netProfitAfterTaxZAR);
    });

    it('matches calculateProposalStressScenarios Base Case projectedNetProfitZAR with calculateDevelopmentFinancials netProfitBeforeTaxZAR', () => {
      const fin = calculateDevelopmentFinancials(ferndale);
      const vatExemptRetainedGdvZAR = ferndale.units
        .filter((u) => u.status === 'Retained for Rental')
        .reduce((sum, u) => sum + (u.listPriceVatInclZAR || 0), 0);

      const stress = calculateProposalStressScenarios({
        targetExitPriceZAR: fin.gdvInclVatZAR,
        totalProjectCostZAR: fin.tdcZAR,
        capitalRequestedZAR: ferndale.developmentFacilityLimitZAR ?? 0,
        lenderReturnZAR: 0,
        exitCommissionPercent: 0,
        exitLegalCostZAR: 0,
        monthlyBurnRateZAR: ferndale.monthlyConstructionHoldingBurnZAR,
        isDevelopment: true,
        isVatRegisteredDeveloper: ferndale.isVatRegisteredDeveloper,
        estimatedInputVatCreditZAR: fin.claimableInputVatZAR,
        vatExemptRetainedGdvZAR,
      });

      const baseCase = stress.scenarios.find((s) => s.id === 'base');
      expect(baseCase).toBeDefined();
      expect(baseCase!.projectedNetProfitZAR).toBe(fin.netProfitBeforeTaxZAR);
    });
  });

  describe('4. Funding & Balance-Sheet Parity', () => {
    it('keeps netEquity unchanged and preserves totalAvailablePurchasingPower when activating fund-3 (Standby -> Active)', () => {
      const before = computePortfolioSummary(basePortfolioState);
      const activatedFunding = INITIAL_FUNDING.map((f) =>
        f.id === 'fund-3' ? { ...f, status: 'Active' as const } : f
      );
      const after = computePortfolioSummary({
        ...basePortfolioState,
        funding: activatedFunding,
      });

      expect(after.liquidCapitalReserve - before.liquidCapitalReserve).toBe(450_000);
      expect(after.totalPrivateFundingLiability - before.totalPrivateFundingLiability).toBe(450_000);
      expect(after.netEquity).toBe(before.netEquity);
      expect(after.totalAvailablePurchasingPower).toBe(before.totalAvailablePurchasingPower);
      expect(after.deployableWarChest).toBe(before.deployableWarChest);
    });

    it('does not increase totalPrivateFundingLiability or alter netEquity when adding a Bank Bond facility', () => {
      const before = computePortfolioSummary(basePortfolioState);
      const bankBondFacility: FundingSource = {
        id: 'fund-bank-bond-invariant',
        lenderName: 'FNB Home Loans',
        entityOrContact: 'Residential Bond Division',
        emailPhone: 'bonds@fnb.co.za',
        fundingType: 'Bank Bond',
        capitalAmountZAR: 1_550_000,
        disbursementDate: '2025-01-15',
        maturityDate: '2045-01-15',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 10.75,
        paymentSchedule: 'Monthly Interest',
        linkedDealId: INITIAL_RENTALS[0].id,
        linkedDealName: INITIAL_RENTALS[0].title,
        totalRepaidZAR: 0,
        status: 'Active',
      };

      const after = computePortfolioSummary({
        ...basePortfolioState,
        funding: [bankBondFacility, ...INITIAL_FUNDING],
      });

      expect(after.totalPrivateFundingLiability).toBe(before.totalPrivateFundingLiability);
      expect(after.totalFundingLiabilities).toBe(before.totalFundingLiabilities);
      expect(after.netEquity).toBe(before.netEquity);
    });
  });
});
