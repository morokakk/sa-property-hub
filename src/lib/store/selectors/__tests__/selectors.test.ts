import { describe, it, expect } from 'vitest';
import {
  computePortfolioSummary,
  computeEquityAlerts,
} from '../portfolioSummarySelector';
import { computeEquityAlerts as leafComputeEquityAlerts } from '../equityAlertsSelector';
import { RentalProperty } from '@/types';

describe('Portfolio Selectors: computeEquityAlerts & computePortfolioSummary', () => {
  const baseRental: RentalProperty = {
    id: 'base-prop-1',
    title: 'Base Property',
    address: '100 Main St',
    city: 'Johannesburg',
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 1_500_000,
    purchasePriceZAR: 1_200_000,
    purchaseDate: '2025-01-01',
    outstandingBondBalanceZAR: 900_000,
    bondInterestRatePercent: 11.5,
    monthlyBondPaymentZAR: 9500,
    monthlyGrossRentZAR: 14000,
    monthlyLeviesZAR: 1800,
    monthlyRatesTaxesZAR: 950,
    monthlyAgentFeeZAR: 1120,
    monthlyMaintenanceReserveZAR: 600,
    status: 'Occupied',
    leases: [],
    maintenanceHistory: [],
  };

  describe('computeEquityAlerts (BRRRR Equity Extraction)', () => {
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 7);
    const sixMonthsAgoIso = sixMonthsAgo.toISOString().split('T')[0];

    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 2);
    const threeMonthsAgoIso = threeMonthsAgo.toISOString().split('T')[0];

    it('identifies stabilized BRRRR properties with LTV < 70% as ripe for equity extraction', () => {
      const ripeProperty: RentalProperty = {
        ...baseRental,
        id: 'brrrr-ripe-1',
        title: 'Craighall Park Flip-to-Rental',
        address: '10 Clarence Ave',
        propertyType: 'Freehold House',
        marketValueZAR: 2_000_000,
        purchasePriceZAR: 1_200_000,
        purchaseDate: sixMonthsAgoIso,
        outstandingBondBalanceZAR: 1_000_000, // LTV = 50% (< 70%)
        isBrrrrProperty: true,
        status: 'Occupied',
      };

      const alerts = computeEquityAlerts([ripeProperty]);
      expect(alerts).toHaveLength(1);
      expect(alerts[0].propertyId).toBe('brrrr-ripe-1');
      expect(alerts[0].currentLTV).toBe(0.5);
      // 80% of 2M (1.6M) - 1.0M = 600,000 extractable
      expect(alerts[0].extractableEquityZAR).toBe(600_000);
      expect(alerts[0].isRipe).toBe(true);
      expect(alerts[0].monthsStabilized).toBeGreaterThanOrEqual(6);

      // Verify leaf selector matches re-exported selector exactly
      const leafAlerts = leafComputeEquityAlerts([ripeProperty]);
      expect(leafAlerts).toEqual(alerts);
    });

    it('filters out properties where isBrrrrProperty is false', () => {
      const nonBrrrr: RentalProperty = {
        ...baseRental,
        id: 'standard-rental',
        title: 'Standard Long-Term Buy & Hold',
        marketValueZAR: 2_000_000,
        purchasePriceZAR: 1_500_000,
        purchaseDate: sixMonthsAgoIso,
        outstandingBondBalanceZAR: 800_000, // LTV 40%
        isBrrrrProperty: false,
      };

      expect(computeEquityAlerts([nonBrrrr])).toHaveLength(0);
    });

    it('filters out properties with LTV >= 70%', () => {
      const highLtvBrrrr: RentalProperty = {
        ...baseRental,
        id: 'high-ltv',
        title: 'High LTV Asset',
        marketValueZAR: 1_000_000,
        purchasePriceZAR: 800_000,
        purchaseDate: sixMonthsAgoIso,
        outstandingBondBalanceZAR: 750_000, // LTV 75% >= 70%
        isBrrrrProperty: true,
      };

      expect(computeEquityAlerts([highLtvBrrrr])).toHaveLength(0);
    });

    it('filters out properties seasoned for less than 6 months', () => {
      const unseasonedBrrrr: RentalProperty = {
        ...baseRental,
        id: 'unseasoned',
        title: 'Recently Acquired BRRRR',
        marketValueZAR: 1_500_000,
        purchasePriceZAR: 1_000_000,
        purchaseDate: threeMonthsAgoIso,
        outstandingBondBalanceZAR: 600_000, // LTV 40% but < 6 months
        isBrrrrProperty: true,
      };

      expect(computeEquityAlerts([unseasonedBrrrr])).toHaveLength(0);
    });

    it('filters out Sold properties even if marked BRRRR', () => {
      const soldBrrrr: RentalProperty = {
        ...baseRental,
        id: 'sold-brrrr',
        title: 'Sold Exited Deal',
        marketValueZAR: 2_000_000,
        purchasePriceZAR: 1_000_000,
        purchaseDate: sixMonthsAgoIso,
        outstandingBondBalanceZAR: 500_000,
        isBrrrrProperty: true,
        status: 'Sold',
      };

      expect(computeEquityAlerts([soldBrrrr])).toHaveLength(0);
    });

    it('handles empty arrays, undefined inputs, and null array items safely', () => {
      expect(computeEquityAlerts([])).toEqual([]);
      expect(computeEquityAlerts(undefined as any)).toEqual([]);
      expect(computeEquityAlerts([null as any, undefined as any])).toEqual([]);
    });
  });

  describe('computePortfolioSummary resilience & aggregation', () => {
    it('returns zero-balanced summary for completely empty state without throwing', () => {
      const summary = computePortfolioSummary({
        rentals: [],
        flips: [],
        funding: [],
        liquidCapitalReserve: 0,
      });

      expect(summary.totalGrossAssetValue).toBe(0);
      expect(summary.totalRentalValue).toBe(0);
      expect(summary.totalFlipValue).toBe(0);
      expect(summary.liquidCapitalReserve).toBe(0);
      expect(summary.totalBondLiabilities).toBe(0);
      expect(summary.totalFundingLiabilities).toBe(0);
      expect(summary.netEquity).toBe(0);
      expect(summary.freeUnallocatedCash).toBe(0);
      expect(summary.activeRentalsCount).toBe(0);
      expect(summary.activeFlipsCount).toBe(0);
    });

    it('defensively handles null and undefined items within arrays without crashing', () => {
      const summary = computePortfolioSummary({
        rentals: [null as any],
        flips: [undefined as any],
        funding: [null as any],
        liquidCapitalReserve: 100_000,
      });

      expect(summary.totalGrossAssetValue).toBe(100_000);
      expect(summary.activeRentalsCount).toBe(0);
      expect(summary.activeFlipsCount).toBe(0);
      expect(summary.freeUnallocatedCash).toBe(100_000);
    });

    it('excludes Sold & Transferred and graduated units from developmentsValueZAR and reconciles 100% asset allocation', () => {
      const summary = computePortfolioSummary({
        rentals: [baseRental], // 1,500,000
        flips: [],
        funding: [],
        liquidCapitalReserve: 500_000,
        developments: [
          {
            id: 'dev-test-1',
            title: 'Test Dev',
            address: '1 Dev St',
            city: 'Johannesburg',
            developmentType: 'Subdivision & Cluster',
            isVatRegisteredDeveloper: true,
            currentPhase: 'Superstructure',
            preApprovalMonths: 6,
            constructionMonths: 9,
            sellDownMonths: 4,
            landPurchasePriceZAR: 1_000_000,
            acquisitionCostsZAR: 100_000,
            sec118ArrearsZAR: 0,
            softCosts: {
              townPlannerZAR: 0,
              architectZAR: 0,
              structuralCivilEngineerZAR: 0,
              quantitySurveyorZAR: 0,
              nhbrcEnrolmentFeeZAR: 0,
              councilBulkContributionsZAR: 0,
              planScrutinyAndSubdivisionFeesZAR: 0,
              marketingAndShowUnitZAR: 0,
            },
            totalBuildableAreaSqm: 200,
            budgetedHardCostPerSqmZAR: 9_000,
            contingencyPercent: 5,
            boqItems: [],
            monthlyPreApprovalHoldingBurnZAR: 5_000,
            monthlyConstructionHoldingBurnZAR: 10_000,
            developmentFacilityLimitZAR: 2_000_000,
            developmentFacilityDrawnZAR: 1_500_000,
            developmentFacilityRepaidZAR: 500_000,
            preSalesHurdlePercent: 60,
            approvals: {
              splumaRezoningSubdivision: { status: 'Approved' },
              sgDiagramApproval: { status: 'Approved' },
              municipalBuildingPlans: { status: 'Approved' },
              nhbrcEnrolment: { status: 'Approved' },
              sectionalTitleRegister: { status: 'Submitted' },
              occupancyCertificate: { status: 'Submitted' },
            },
            units: [
              {
                id: 'u-sold',
                unitNumber: '1',
                configuration: '2 Bed',
                floorAreaSqm: 50,
                allocatedCostBasisZAR: 600_000,
                listPriceVatInclZAR: 1_000_000,
                estimatedMonthlyRentZAR: 8_000,
                status: 'Sold & Transferred',
              },
              {
                id: 'u-graduated',
                unitNumber: '2',
                configuration: '2 Bed',
                floorAreaSqm: 50,
                allocatedCostBasisZAR: 600_000,
                listPriceVatInclZAR: 1_000_000,
                estimatedMonthlyRentZAR: 8_000,
                status: 'Retained for Rental',
                graduatedRentalId: 'base-prop-1',
              },
              {
                id: 'u-retained-ungraduated',
                unitNumber: '3',
                configuration: '2 Bed',
                floorAreaSqm: 50,
                allocatedCostBasisZAR: 600_000,
                listPriceVatInclZAR: 1_000_000,
                estimatedMonthlyRentZAR: 8_000,
                status: 'Retained for Rental',
              },
              {
                id: 'u-available',
                unitNumber: '4',
                configuration: '2 Bed',
                floorAreaSqm: 50,
                allocatedCostBasisZAR: 600_000,
                listPriceVatInclZAR: 1_000_000,
                estimatedMonthlyRentZAR: 8_000,
                status: 'Available',
              },
            ],
          },
        ],
      });

      // Only u-retained-ungraduated (1M) + u-available (1M) = 2,000,000
      expect(summary.developmentsValueZAR).toBe(2_000_000);
      expect(summary.totalDevelopmentValue).toBe(2_000_000);
      // Gross assets = 1.5M rental + 2.0M dev + 0.5M cash = 4,000,000
      expect(summary.totalGrossAssetValue).toBe(4_000_000);
      expect(summary.developmentsAllocationPercent).toBe(50);

      // Drawn (1.5M) - Repaid (0.5M) = 1,000,000
      expect(summary.totalDevelopmentDebtLiability).toBe(1_000_000);
      // Total liabilities = 900k bond + 1,000k dev = 1,900,000
      expect(summary.totalFundingLiabilities).toBe(1_900_000);
      expect(summary.netEquity).toBe(2_100_000);
    });

    it('prevents double-counting f.linkedDealId-only development debt and preserves Bank Bond development debt (P1-08)', () => {
      const baseDev = {
        id: 'dev-link-1',
        title: 'Linked Dev',
        address: '10 Oak St',
        city: 'Johannesburg',
        developmentType: 'Subdivision & Cluster' as const,
        isVatRegisteredDeveloper: true,
        currentPhase: 'Superstructure' as const,
        preApprovalMonths: 6,
        constructionMonths: 9,
        sellDownMonths: 4,
        landPurchasePriceZAR: 1_000_000,
        acquisitionCostsZAR: 0,
        sec118ArrearsZAR: 0,
        softCosts: {
          townPlannerZAR: 0,
          architectZAR: 0,
          structuralCivilEngineerZAR: 0,
          quantitySurveyorZAR: 0,
          nhbrcEnrolmentFeeZAR: 0,
          councilBulkContributionsZAR: 0,
          planScrutinyAndSubdivisionFeesZAR: 0,
          marketingAndShowUnitZAR: 0,
        },
        totalBuildableAreaSqm: 400,
        budgetedHardCostPerSqmZAR: 9500,
        contingencyPercent: 5,
        boqItems: [],
        monthlyPreApprovalHoldingBurnZAR: 0,
        monthlyConstructionHoldingBurnZAR: 0,
        developmentFacilityLimitZAR: 3_000_000,
        developmentFacilityDrawnZAR: 2_000_000,
        developmentFacilityRepaidZAR: 0,
        preSalesHurdlePercent: 40,
        approvals: {} as any,
        units: [],
      };

      // Case A: Private Lender linked ONLY via f.linkedDealId (no d.linkedFundingSourceId) -> counted ONCE (2M, not 4M)
      const privateLinkedSummary = computePortfolioSummary({
        rentals: [],
        flips: [],
        liquidCapitalReserve: 0,
        developments: [baseDev],
        funding: [
          {
            id: 'fund-priv-dev',
            lenderName: 'Syndicate Lender',
            entityOrContact: 'Desk',
            emailPhone: 'a@b.co.za',
            fundingType: 'Private Lender',
            capitalAmountZAR: 2_000_000,
            drawnAmountZAR: 2_000_000,
            disbursementDate: '2026-01-01',
            maturityDate: '2027-01-01',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 12,
            paymentSchedule: 'Monthly Interest',
            linkedDealId: 'dev-link-1',
            totalRepaidZAR: 0,
            status: 'Active',
          },
        ],
      });
      expect(privateLinkedSummary.totalFundingLiabilities).toBe(2_000_000);

      // Case B: Bank Bond linked via d.linkedFundingSourceId -> NOT dropped to R 0 (remains 2M)
      const bankBondLinkedSummary = computePortfolioSummary({
        rentals: [],
        flips: [],
        liquidCapitalReserve: 0,
        developments: [{ ...baseDev, linkedFundingSourceId: 'fund-bank-dev' }],
        funding: [
          {
            id: 'fund-bank-dev',
            lenderName: 'Senior Bank',
            entityOrContact: 'Commercial',
            emailPhone: 'c@bank.co.za',
            fundingType: 'Bank Bond',
            capitalAmountZAR: 3_000_000,
            drawnAmountZAR: 2_000_000,
            disbursementDate: '2026-01-01',
            maturityDate: '2027-01-01',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 11,
            paymentSchedule: 'Monthly Interest',
            linkedDealId: 'dev-link-1',
            totalRepaidZAR: 0,
            status: 'Active',
          },
        ],
      });
      expect(bankBondLinkedSummary.totalFundingLiabilities).toBe(2_000_000);
    });
  });
});
