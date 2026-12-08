import { describe, it, expect } from 'vitest';
import {
  calculateRentalCashflow,
  computeRentalPropertyMetrics,
  calculateDealMetrics,
  computeOpportunityDealLiveMetrics,
  evaluateDealCriteria,
  generateRentalLongTermProjection,
  estimateRemainingBondMonths,
} from '../propertyMetrics';
import { calculateBondRegistrationFee } from '../sarsTax';
import { calculateRentalMao } from '../maoSolver';
import { RentalProperty, OpportunityDeal } from '@/types';
import { computePortfolioSummary } from '@/lib/store/selectors/portfolioSummarySelector';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_RENTALS, INITIAL_OPPORTUNITIES } from '@/lib/store/initialData';
import { formatCompactZAR } from '@/components/analytics/LongTermProjectionChart';

describe('Property Metrics Calculation Engine & Communal Services OpEx', () => {
  const baseRental: RentalProperty = {
    id: 'rental-prop-test-1',
    title: '42 Kruger Multi-Let Commune',
    address: '42 Kruger St',
    city: 'Krugersdorp',
    propertyType: 'Freehold House',
    marketValueZAR: 1_200_000,
    purchasePriceZAR: 1_000_000,
    purchaseDate: '2024-01-01',
    outstandingBondBalanceZAR: 800_000,
    bondInterestRatePercent: 11.5,
    monthlyBondPaymentZAR: 8_500,
    monthlyGrossRentZAR: 20_000,
    monthlyLeviesZAR: 0,
    monthlyRatesTaxesZAR: 1_200,
    annualBuildingInsuranceZAR: 7_200, // R600/month
    monthlyMaintenanceReserveZAR: 800,
    monthlyPrepaidVendingFeeZAR: 150,
    monthlyAgentFeeZAR: 0,
    managementType: 'Self-Managed',
    maintenanceHistory: [],
    status: 'Occupied',
    leases: [
      {
        id: 'lease-test-1',
        unitName: 'Suite 1',
        roomType: 'Executive Suite',
        tenantName: 'Sipho Zulu',
        leaseStartDate: '2024-01-01',
        leaseEndDate: '2024-12-31',
        monthlyRentZAR: 12_000,
        depositHeldZAR: 12_000,
        annualEscalationPercent: 7,
        status: 'Occupied',
        guarantorName: 'Anglo American Corporate',
        guarantorContact: '+27 11 638 9111',
      },
      {
        id: 'lease-test-2',
        unitName: 'Cottage 2',
        roomType: 'Garden Cottage',
        tenantName: 'Kagiso Lekota',
        leaseStartDate: '2024-01-01',
        leaseEndDate: '2024-12-31',
        monthlyRentZAR: 8_000,
        depositHeldZAR: 8_000,
        annualEscalationPercent: 7,
        status: 'Occupied',
        guarantorName: 'Mary Lekota (Parent Guarantee)',
        guarantorContact: 'mary.lekota@gmail.com',
      },
    ],
  };

  describe('1. calculateRentalCashflow Communal OpEx Deduction & Backward Compatibility', () => {
    it('verifies that adding monthlyCommunalServicesZAR: 2500 accurately reduces netMonthlyCashflowZAR and annualized NOI by the exact Rand amount', () => {
      const withCommunal = calculateRentalCashflow({
        ...baseRental,
        monthlyCommunalServicesZAR: 2500,
      });

      const withoutCommunal = calculateRentalCashflow({
        ...baseRental,
        monthlyCommunalServicesZAR: 0,
      });

      // Total monthly expenses must be exactly R2,500 higher
      expect(withCommunal.totalMonthlyExpensesZAR - withoutCommunal.totalMonthlyExpensesZAR).toBe(2500);

      // netMonthlyCashflowZAR must be reduced by exactly R2,500
      expect(withoutCommunal.netMonthlyCashflowZAR - withCommunal.netMonthlyCashflowZAR).toBe(2500);

      // Annualized NOI must be reduced by exactly R2,500 * 12 = R30,000
      expect(withoutCommunal.annualizedNOI - withCommunal.annualizedNOI).toBe(2500 * 12);
      expect(withoutCommunal.annualNetOperatingIncome - withCommunal.annualNetOperatingIncome).toBe(30000);

      // Verified exact numbers
      // Gross Rent: 12,000 + 8,000 = 20,000
      // Expenses: Rates (1,200) + Insurance (600) + Reserve (800) + Bond (8,500) + Vending (150) + Communal (2,500) = 13,750
      expect(withCommunal.totalMonthlyExpensesZAR).toBe(13750);
      expect(withCommunal.netMonthlyCashflowZAR).toBe(20000 - 13750); // 6,250
      expect(withCommunal.monthlyNOI).toBe(20000 - (13750 - 8500)); // 14,750 (excluding bond debt)
      expect(withCommunal.annualizedNOI).toBe(14750 * 12); // 177,000
    });

    it('verifies backward compatibility: an object omitting monthlyCommunalServicesZAR defaults to 0 without errors or NaN', () => {
      const omittedCommunal = calculateRentalCashflow({
        monthlyGrossRentZAR: 15000,
        monthlyLeviesZAR: 1500,
        monthlyRatesTaxesZAR: 900,
        monthlyMaintenanceReserveZAR: 500,
        monthlyBondPaymentZAR: 9000,
        // monthlyCommunalServicesZAR omitted
      });

      expect(omittedCommunal.monthlyCommunalServicesZAR).toBe(0);
      expect(omittedCommunal.communalServicesZAR).toBe(0);
      expect(Number.isNaN(omittedCommunal.netMonthlyCashflowZAR)).toBe(false);
      expect(Number.isNaN(omittedCommunal.annualizedNOI)).toBe(false);
      expect(omittedCommunal.netMonthlyCashflowZAR).toBe(15000 - (1500 + 900 + 500 + 9000)); // 3,100
      expect(omittedCommunal.annualizedNOI).toBe((15000 - (1500 + 900 + 500)) * 12); // 145,200
    });
  });

  describe('2. computeRentalPropertyMetrics Communal OpEx Deduction & Cap Rate Alignment', () => {
    it('verifies that adding monthlyCommunalServicesZAR: 2500 accurately reduces annualized NOI and Net Cashflow in computeRentalPropertyMetrics', () => {
      const metricsWith = computeRentalPropertyMetrics({
        ...baseRental,
        monthlyCommunalServicesZAR: 2500,
      });

      const metricsWithout = computeRentalPropertyMetrics({
        ...baseRental,
        monthlyCommunalServicesZAR: 0,
      });

      // Net monthly cashflow reduction
      expect(metricsWithout.netMonthlyCashflowZAR - metricsWith.netMonthlyCashflowZAR).toBe(2500);
      expect(metricsWithout.annualNetCashflowZAR - metricsWith.annualNetCashflowZAR).toBe(30000);

      // Annualized NOI reduction
      expect(metricsWithout.annualizedNOI - metricsWith.annualizedNOI).toBe(30000);
      expect(metricsWithout.annualNetOperatingIncome - metricsWith.annualNetOperatingIncome).toBe(30000);

      // Cap Rate reflects the serviced operating burden
      expect(metricsWith.capRatePercent).toBeLessThan(metricsWithout.capRatePercent);
      const expectedCapRateDiff = ((30000) / baseRental.marketValueZAR) * 100;
      expect(metricsWithout.capRatePercent - metricsWith.capRatePercent).toBeCloseTo(expectedCapRateDiff, 4);
    });

    it('verifies backward compatibility: computeRentalPropertyMetrics with undefined or missing monthlyCommunalServicesZAR', () => {
      const metricsLegacy = computeRentalPropertyMetrics({
        ...baseRental,
        monthlyCommunalServicesZAR: undefined,
      });

      const metricsZero = computeRentalPropertyMetrics({
        ...baseRental,
        monthlyCommunalServicesZAR: 0,
      });

      expect(metricsLegacy.annualizedNOI).toBe(metricsZero.annualizedNOI);
      expect(metricsLegacy.netMonthlyCashflowZAR).toBe(metricsZero.netMonthlyCashflowZAR);
      expect(Number.isNaN(metricsLegacy.capRatePercent)).toBe(false);
      expect(Number.isNaN(metricsLegacy.cashOnCashPercent)).toBe(false);
    });
  });

  describe('3. calculateDealMetrics & 20-Year Projections with Communal OpEx', () => {
    it('accurately incorporates monthlyCommunalServicesZAR into calculateDealMetrics', () => {
      const dealWith = calculateDealMetrics({
        purchasePrice: 1_000_000,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 16_000,
        monthlyLevies: 1_000,
        monthlyRatesTaxes: 800,
        annualInsurance: 6_000,
        managementFeePercent: 8,
        agencyVatApplicable: true,
        monthlyMaintenanceReserveZAR: 500,
        monthlyPrepaidVendingFeeZAR: 150,
        monthlyCommunalServicesZAR: 2_500,
        vacancyRatePercent: 5,
        targetExitPrice: 1_400_000,
        holdingPeriodMonths: 6,
        loanToValuePercent: 80,
        interestRatePercent: 11.5,
        loanTermYears: 20,
        costs: {
          purchasePrice: 1_000_000,
          transferDuty: 0,
          conveyancingFee: 25_000,
          bondRegistrationFee: 20_000,
          deedsOfficeFee: 1_500,
          ficaSundries: 2_000,
          totalAcquisitionCost: 1_048_500,
        },
      });

      const dealWithout = calculateDealMetrics({
        purchasePrice: 1_000_000,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 16_000,
        monthlyLevies: 1_000,
        monthlyRatesTaxes: 800,
        annualInsurance: 6_000,
        managementFeePercent: 8,
        agencyVatApplicable: true,
        monthlyMaintenanceReserveZAR: 500,
        monthlyPrepaidVendingFeeZAR: 150,
        monthlyCommunalServicesZAR: 0,
        vacancyRatePercent: 5,
        targetExitPrice: 1_400_000,
        holdingPeriodMonths: 6,
        loanToValuePercent: 80,
        interestRatePercent: 11.5,
        loanTermYears: 20,
        costs: {
          purchasePrice: 1_000_000,
          transferDuty: 0,
          conveyancingFee: 25_000,
          bondRegistrationFee: 20_000,
          deedsOfficeFee: 1_500,
          ficaSundries: 2_000,
          totalAcquisitionCost: 1_048_500,
        },
      });

      expect(dealWithout.monthlyCashFlow - dealWith.monthlyCashFlow).toBe(2500);
      expect(dealWithout.annualNetOperatingIncome - dealWith.annualNetOperatingIncome).toBe(30000);
    });

    it('compounds monthlyCommunalServicesZAR over 20-year projection schedule in generateRentalLongTermProjection', () => {
      const projWith = generateRentalLongTermProjection({
        ...baseRental,
        monthlyCommunalServicesZAR: 2500,
      });

      const projWithout = generateRentalLongTermProjection({
        ...baseRental,
        monthlyCommunalServicesZAR: 0,
      });

      expect(projWith).toHaveLength(20);
      // Year 1 operating costs diff = R2,500 * 12 = R30,000
      expect(projWith[0].costs - projWithout[0].costs).toBe(30000);

      // Year 2 operating costs diff = R30,000 * 1.06 (6% inflation)
      expect(projWith[1].costs - projWithout[1].costs).toBe(Math.round(30000 * 1.06));
    });
  });

  describe('4. Circa Illovo 12-Unit SPV & Multi-Unit / Syndication Underwriting', () => {
    it('accurately models Circa Illovo 12-unit VAT-inclusive developer sale with R0 transfer duty, R/m², SPV admin fee, DSCR, and 5-Yr IRR', () => {
      const purchasePrice = 11_699_536;
      const openMarketValue = 12_609_500;
      const numberOfUnits = 12;
      const floorAreaSqm = 420;

      const metrics = calculateDealMetrics({
        strategy: 'Rental',
        purchasePrice,
        openMarketValue,
        numberOfUnits,
        floorAreaSqm,
        isVatInclusiveDeveloperSale: true,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 109_956,
        monthlyLevies: 15_000,
        monthlyRatesTaxes: 8_400,
        annualInsurance: 0,
        managementFeePercent: 6,
        agencyVatApplicable: false,
        tenantPlacementFeePercent: 3.3,
        annualSpvAdminAuditFeeZAR: 50_000,
        monthlyMaintenanceReserveZAR: 2_500,
        monthlyPrepaidVendingFeeZAR: 0,
        monthlyCommunalServicesZAR: 0,
        vacancyRatePercent: 5,
        targetExitPrice: 0,
        holdingPeriodMonths: 6,
        loanToValuePercent: 30,
        interestRatePercent: 10.0,
        loanTermYears: 10,
        annualCapitalGrowthPercent: 5.0,
        annualRentalEscalationPercent: 6.0,
        annualExpenseInflationPercent: 6.0,
      });

      // 1. VAT-Inclusive Developer Sale -> R0 Transfer Duty (saving ~R1,106,699)
      expect(metrics.transferDutyZAR).toBe(0);

      // 2. Built-in Equity
      const builtInEquityZAR = openMarketValue - purchasePrice;
      const builtInEquityPercent = Number(((builtInEquityZAR / openMarketValue) * 100).toFixed(2));
      expect(builtInEquityZAR).toBe(909_964);
      expect(builtInEquityPercent).toBeCloseTo(7.22, 2);

      // 3. Price & Valuation per m² and Average Price per Unit
      expect(metrics.purchasePricePerSqm).toBe(27_856); // Math.round(11699536 / 420)
      expect(metrics.valuationPerSqm).toBe(30_023); // Math.round(12609500 / 420)
      expect(metrics.averagePricePerUnit).toBe(Math.round(purchasePrice / 12)); // 974,961

      // 4. SPV Admin Fee & Placement Fee in OpEx
      expect(metrics.monthlySpvAdminZAR).toBe(Math.round(50_000 / 12)); // 4,167
      expect(metrics.monthlyPlacementFeeZAR).toBe(Math.round(109_956 * 0.033)); // 3,629

      // 5. DSCR & 5-Year IRR are finite numbers without NaN
      expect(metrics.dscr).not.toBeNull();
      expect(metrics.dscr).toBeCloseTo(1.38, 2);
      expect(Number.isFinite(metrics.fiveYearIrrPercent)).toBe(true);
      expect(metrics.fiveYearIrrPercent).toBeGreaterThan(8);
    });

    it('guards against division-by-zero when floorAreaSqm is 0 or omitted', () => {
      const metrics = calculateDealMetrics({
        purchasePrice: 1_500_000,
        openMarketValue: 1_800_000,
        floorAreaSqm: 0,
        numberOfUnits: 0,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 15_000,
        monthlyLevies: 1_200,
        monthlyRatesTaxes: 800,
        targetExitPrice: 1_800_000,
        loanToValuePercent: 80,
        interestRatePercent: 11.5,
        loanTermYears: 20,
      });

      expect(metrics.purchasePricePerSqm).toBe(0);
      expect(metrics.valuationPerSqm).toBe(0);
      expect(metrics.averagePricePerUnit).toBe(1_500_000);
    });
  });

  describe('5. Hybrid BRRRR Refinance & Unleveraged Cash DSCR', () => {
    it('models Hybrid BRRRR post-rehab refinance loan, trapped cash, recycled equity, and post-refi cashflow', () => {
      const metrics = calculateDealMetrics({
        strategy: 'BRRRR',
        purchasePrice: 1_000_000,
        openMarketValue: 1_200_000,
        estimatedRehabCost: 200_000,
        monthlyRentalEstimate: 18_000,
        monthlyLevies: 1_200,
        monthlyRatesTaxes: 900,
        managementFeePercent: 8,
        agencyVatApplicable: true,
        vacancyRatePercent: 5,
        targetExitPrice: 1_600_000, // Post-Rehab ARV
        refinanceLtvPercent: 75,
        loanToValuePercent: 80, // R800k initial bond, R200k deposit
        interestRatePercent: 11.0,
        loanTermYears: 20,
      });

      // Refinance loan at 75% of R1.6M ARV = R1,200,000
      expect(metrics.brrrrRefinanceLoanZAR).toBe(1_200_000);
      // Total all-in outlay includes deposit + bond + rehab + acq fees + 6m holding burn + refi bond reg + prior bond cancel
      const refiRegFee = calculateBondRegistrationFee(1_200_000);
      const expectedAllIn = Math.round(
        metrics.initialCapitalRequired +
          metrics.bondAmount +
          metrics.monthlyHoldingBurnZAR * 6 +
          refiRegFee +
          5_200
      );
      expect(metrics.brrrrAllInOutlayZAR).toBe(expectedAllIn);
      expect(metrics.brrrrCashLeftInDealZAR).toBe(Math.max(0, expectedAllIn - 1_200_000));
      expect(metrics.brrrrEquityExtractedZAR).toBe(0);
      expect(metrics.brrrrPostRefiBondPaymentZAR).toBeGreaterThan(metrics.monthlyBondPayment);
      expect(metrics.brrrrPostRefiCashflowZAR).toBe(
        Math.round(metrics.annualNetOperatingIncome / 12 - metrics.brrrrPostRefiBondPaymentZAR)
      );

      // Verify full cash-out BRRRR when ARV is R1,900,000 (75% = R1,425,000 > all-in outlay)
      const fullOutMetrics = calculateDealMetrics({
        strategy: 'BRRRR',
        purchasePrice: 1_000_000,
        openMarketValue: 1_200_000,
        estimatedRehabCost: 200_000,
        monthlyRentalEstimate: 18_000,
        monthlyLevies: 1_200,
        monthlyRatesTaxes: 900,
        targetExitPrice: 1_900_000,
        refinanceLtvPercent: 75,
        loanToValuePercent: 80,
        interestRatePercent: 11.0,
        loanTermYears: 20,
      });
      expect(fullOutMetrics.brrrrRefinanceLoanZAR).toBe(1_425_000);
      expect(fullOutMetrics.brrrrCashLeftInDealZAR).toBe(0);
      expect(fullOutMetrics.brrrrEquityExtractedZAR).toBe(
        1_425_000 - fullOutMetrics.brrrrAllInOutlayZAR
      );
    });

    it('returns dscr: null when loanToValuePercent is 0 (unleveraged cash deal)', () => {
      const cashMetrics = calculateDealMetrics({
        strategy: 'Rental',
        purchasePrice: 1_200_000,
        openMarketValue: 1_350_000,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 14_000,
        monthlyLevies: 1_500,
        monthlyRatesTaxes: 800,
        targetExitPrice: 0,
        loanToValuePercent: 0,
        interestRatePercent: 11.5,
        loanTermYears: 20,
      });

      expect(cashMetrics.monthlyBondPayment).toBe(0);
      expect(cashMetrics.dscr).toBeNull();
      expect(Number.isFinite(cashMetrics.fiveYearIrrPercent)).toBe(true);
    });

    it('deducts tenantPlacementFeePercent and annualSpvAdminAuditFeeZAR in calculateRentalMao so MAO aligns with calculateDealMetrics NOI', () => {
      const maoWithoutSyndicationFees = calculateRentalMao({
        monthlyRent: 109_956,
        vacancyRatePercent: 5,
        managementFeePercent: 6,
        agencyVatApplicable: false,
        monthlyLevies: 15_000,
        monthlyRates: 8_400,
        annualInsurance: 0,
        monthlyMaintenanceReserve: 2_500,
        monthlyPrepaidVendingFee: 0,
        monthlyCommunalServicesZAR: 0,
        tenantPlacementFeePercent: 0,
        annualSpvAdminAuditFeeZAR: 0,
        targetNetYieldPercent: 8.5,
      });

      const maoWithSyndicationFees = calculateRentalMao({
        monthlyRent: 109_956,
        vacancyRatePercent: 5,
        managementFeePercent: 6,
        agencyVatApplicable: false,
        monthlyLevies: 15_000,
        monthlyRates: 8_400,
        annualInsurance: 0,
        monthlyMaintenanceReserve: 2_500,
        monthlyPrepaidVendingFee: 0,
        monthlyCommunalServicesZAR: 0,
        tenantPlacementFeePercent: 3.3,
        annualSpvAdminAuditFeeZAR: 50_000,
        targetNetYieldPercent: 8.5,
      });

      const expectedPlacementAnnual = Math.round(109_956 * 12 * 0.033);
      const expectedSpvAnnual = 50_000;
      expect(maoWithoutSyndicationFees.stressTestedNoi - maoWithSyndicationFees.stressTestedNoi).toBe(
        expectedPlacementAnnual + expectedSpvAnnual
      );
      expect(maoWithSyndicationFees.maxAllowablePrice).toBeLessThan(maoWithoutSyndicationFees.maxAllowablePrice);
    });

    it('allows non-zero customTransferDutyZAR override even when isVatInclusiveDeveloperSale is true', () => {
      const overriddenMetrics = calculateDealMetrics({
        purchasePrice: 5_000_000,
        openMarketValue: 5_500_000,
        isVatInclusiveDeveloperSale: true,
        customTransferDutyZAR: 75_000,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 45_000,
        monthlyLevies: 4_000,
        monthlyRatesTaxes: 2_500,
        targetExitPrice: 0,
        loanToValuePercent: 70,
        interestRatePercent: 10.5,
        loanTermYears: 20,
      });

      expect(overriddenMetrics.transferDutyZAR).toBe(75_000);
    });

    it('computes rehabCostPerUnit and allInCostPerUnit for multi-let developments', () => {
      const multiLetMetrics = calculateDealMetrics({
        purchasePrice: 600_000,
        openMarketValue: 1_400_000,
        numberOfUnits: 8,
        estimatedRehabCost: 520_000, // R65,000 per room
        monthlyRentalEstimate: 22_400, // R2,800 per room
        monthlyLevies: 0,
        monthlyRatesTaxes: 1_200,
        targetExitPrice: 1_400_000,
        loanToValuePercent: 80,
        interestRatePercent: 13.25,
        loanTermYears: 15,
      });

      expect(multiLetMetrics.rehabCostPerUnit).toBe(65_000);
      expect(multiLetMetrics.allInCostPerUnit).toBeGreaterThan(140_000);
    });

    it('scaffolds N unit leases, sets prepaid_submeter utilityType, and applies loanTermYears in convertFlipToRental', () => {
      usePortfolioStore.setState({
        flips: [
          {
            id: 'flip-btr-8',
            title: 'Tembisa 8-Room Infill (Flip)',
            address: '14 Ivory Park Rd',
            city: 'Midrand & Waterfall',
            province: 'Gauteng',
            propertyType: 'Freehold House',
            projectStrategy: 'build_to_rent',
            numberOfUnits: 8,
            floorAreaSqm: 192,
            purchaseDate: '2026-01-15',
            purchasePriceZAR: 550_000,
            acquisitionCostsZAR: 35_000,
            baselineRenovationBudgetZAR: 520_000,
            monthlyBondPaymentZAR: 11_500,
            targetExitPriceZAR: 1_450_000,
            targetCompletionDate: '2026-08-01',
            currentPhase: 'Snagging',
            boq: [],
            linkedFundingIds: [],
            status: 'Active',
          },
        ],
        rentals: [],
      });

      const createdRental = usePortfolioStore.getState().convertFlipToRental({
        flipId: 'flip-btr-8',
        initialGrossRentZAR: 22_400,
        marketValuationZAR: 1_450_000,
        loanTermYears: 15,
      });

      expect(createdRental.numberOfUnits).toBe(8);
      expect(createdRental.floorAreaSqm).toBe(192);
      expect(createdRental.loanTermYears).toBe(15);
      expect(createdRental.utilityType).toBe('prepaid_submeter');
      expect(createdRental.leases).toHaveLength(8);
      expect(createdRental.leases[0].unitName).toBe('Unit 1');
      expect(createdRental.leases[7].unitName).toBe('Unit 8');
      expect(createdRental.leases.reduce((s, l) => s + l.monthlyRentZAR, 0)).toBe(22_400);
    });

    it('excludes Phased Own-Cash (Brick-by-Brick) from totalPrivateFundingLiability and newlyDrawnCapital', () => {
      const summary = computePortfolioSummary({
        rentals: [],
        flips: [],
        liquidCapitalReserve: 300_000,
        funding: [
          {
            id: 'fund-brick-1',
            lenderName: 'Personal Cashflow Build',
            entityOrContact: 'Self',
            emailPhone: '',
            fundingType: 'Phased Own-Cash (Brick-by-Brick)',
            capitalAmountZAR: 400_000,
            disbursementDate: '2026-03-01',
            maturityDate: '2027-03-01',
            returnTermsType: 'Zero Interest',
            returnRatePercent: 0,
            paymentSchedule: 'At Exit (Maturity)',
            totalRepaidZAR: 0,
            status: 'Active',
            tranches: [
              { id: 't1', name: 'Phase 1', amountZAR: 100_000, isDisbursed: true, linkedMilestonePhase: 'Deposit' },
              { id: 't2', name: 'Phase 2', amountZAR: 300_000, isDisbursed: false, linkedMilestonePhase: 'First Fix / Wet Works' },
            ],
          },
          {
            id: 'fund-stokvel-1',
            lenderName: 'Kasi Builders Stokvel',
            entityOrContact: 'Syndicate',
            emailPhone: '',
            fundingType: 'Stokvel / Micro-Syndicate',
            capitalAmountZAR: 200_000,
            disbursementDate: '2026-03-01',
            maturityDate: '2027-03-01',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 15,
            paymentSchedule: 'Monthly Interest',
            linkedDealId: 'flip-btr-8',
            linkedDealName: 'Tembisa 8-Room Infill',
            totalRepaidZAR: 0,
            status: 'Active',
            tranches: [
              { id: 'st1', name: 'Phase 1', amountZAR: 80_000, isDisbursed: true, linkedMilestonePhase: 'Deposit' },
              { id: 'st2', name: 'Phase 2', amountZAR: 120_000, isDisbursed: false, linkedMilestonePhase: 'Finishes' },
            ],
          },
        ],
      });

      // Only the drawn Stokvel tranche (R80,000) is external debt; Phased Own-Cash (R100,000) is excluded!
      expect(summary.totalPrivateFundingLiability).toBe(80_000);
      // Liquid Capital Reserve remains R300,000 (not inflated by Phased Own-Cash)
      expect(summary.liquidCapitalReserve).toBe(300_000);
    });
  });

  describe('20-Year Forecast Reconciliation, Seasoned Bond Payoff & Compact ZAR Formatting', () => {
    it('eliminates double-counted agency VAT so Year 1 matches calculateRentalCashflow * 12 on Sandhurst Executive Suite', () => {
      const sandhurst = INITIAL_RENTALS[0];
      const cf = calculateRentalCashflow(sandhurst);
      const projection = generateRentalLongTermProjection(sandhurst);
      const yr1 = projection[0];

      // Year 1 rent, OpEx, bond payment, and net cashflow reconcile exactly with monthly underwriting * 12
      expect(yr1.rent).toBe(cf.totalGrossIncomeZAR * 12);
      expect(yr1.costs).toBe(cf.monthlyOperatingExpensesZAR * 12);
      expect(yr1.bondPayment).toBe(sandhurst.monthlyBondPaymentZAR * 12);
      expect(yr1.netCashflow).toBe(cf.netMonthlyCashflowZAR * 12);
    });

    it('includes occupied leases, ancillaryIncomes, and monthlyCommunalServicesZAR in multi-let forecast (42 Kruger St)', () => {
      const kruger = INITIAL_RENTALS.find((r) => r.id === 'rental-4') || INITIAL_RENTALS[3];
      const cf = calculateRentalCashflow(kruger);
      const projection = generateRentalLongTermProjection(kruger);
      const yr1 = projection[0];

      // Vacant Cottage B is excluded, occupied leases + ancillaryIncomes are included
      expect(yr1.rent).toBe(cf.totalGrossIncomeZAR * 12);
      expect(yr1.costs).toBe(cf.monthlyOperatingExpensesZAR * 12);
      expect(yr1.netCashflow).toBe(cf.netMonthlyCashflowZAR * 12);
    });

    it('amortizes seasoned bonds using contractual monthlyBondPaymentZAR and pays off early instead of resetting to 20 years', () => {
      // Principal R900,000 @ 11.5% with contractual payment R13,300/mo -> ~111 months (~9.25 years)
      const remMonths = estimateRemainingBondMonths(900_000, 11.5, 13_300, 20);
      expect(remMonths).toBeGreaterThanOrEqual(105);
      expect(remMonths).toBeLessThanOrEqual(118);

      const seasonedProperty: RentalProperty = {
        ...baseRental,
        id: 'seasoned-bond-prop',
        outstandingBondBalanceZAR: 900_000,
        bondInterestRatePercent: 11.5,
        monthlyBondPaymentZAR: 13_300,
        loanTermYears: 20,
      };
      const projection = generateRentalLongTermProjection(seasonedProperty);

      // Bond is fully extinguished by Year 10 and incurs R0 bond payments in Year 11+
      expect(projection[9].outstandingBond).toBe(0);
      expect(projection[10].bondPayment).toBe(0);
      expect(projection[10].outstandingBond).toBe(0);
    });

    it('formats negative compact ZAR values with leading minus sign (-R 29k, -R 1.5M)', () => {
      expect(formatCompactZAR(-29_000)).toBe('-R 29k');
      expect(formatCompactZAR(-1_500_000)).toBe('-R 1.5M');
      expect(formatCompactZAR(-450)).toBe('-R 450');
      expect(formatCompactZAR(29_000)).toBe('R 29k');
      expect(formatCompactZAR(1_500_000)).toBe('R 1.5M');
      expect(formatCompactZAR(0)).toBe('R 0');
    });
  });

  describe('Analyzer Pass 1A — Development VAT Parity, Entity Tax Rate & Rental Promotion Integrity', () => {
    const devBaseParams = {
      strategy: 'Development' as const,
      purchasePrice: 1_850_000,
      openMarketValueZAR: 8_400_000,
      numberOfUnits: 6,
      floorAreaSqm: 390,
      estimatedRehabCost: 0,
      monthlyRentalEstimate: 72_000,
      monthlyLevies: 0,
      monthlyRatesTaxes: 2_500,
      targetExitPrice: 8_400_000,
      holdingPeriodMonths: 12,
      loanToValuePercent: 80,
      interestRatePercent: 11.75,
      loanTermYears: 20,
      isVatRegisteredDeveloper: true,
      hardCostPerSqmZAR: 9_800,
      contingencyPercent: 7.5,
      useCustomSoftCosts: true,
      softCosts: {
        townPlannerZAR: 65_000,
        architectZAR: 120_000,
        structuralCivilEngineerZAR: 85_000,
        quantitySurveyorZAR: 55_000,
        nhbrcEnrolmentFeeZAR: 58_000, // VAT-exempt
        councilBulkContributionsZAR: 180_000, // VAT-exempt
        planScrutinyAndSubdivisionFeesZAR: 35_000, // VAT-exempt
        marketingAndShowUnitZAR: 45_000,
      },
      preApprovalMonths: 6,
      constructionMonths: 9,
      monthlyPreApprovalBurnZAR: 12_500,
      monthlyConstructionBurnZAR: 24_000,
      seniorDebtLtcPercent: 65,
      sCurveUtilizationPercent: 60,
    };

    it('sets initialCapitalRequired to devEquityRequiredZAR in Development mode and uses 15/115 VAT excluding exempt statutory fees', () => {
      const bts = calculateDealMetrics({
        ...devBaseParams,
        developmentExitMode: 'Build-to-Sell',
      });

      // Strategy === 'Development' routes Day-1 cash to devEquityRequiredZAR
      expect(bts.initialCapitalRequired).toBe(bts.devEquityRequiredZAR);

      // VAT-bearing base = hardBuild (390 * 9800 = 3,822,000) + contingency (286,650) + VAT-bearing soft (370,000) = 4,478,650
      const expectedVatBearing = 3_822_000 + Math.round(3_822_000 * 0.075) + (65_000 + 120_000 + 85_000 + 55_000 + 45_000);
      expect(bts.devOutputVatZAR).toBe(Math.round(8_400_000 * (15 / 115)));
      expect(bts.devNetRealizableGdvZAR).toBe(8_400_000 - bts.devOutputVatZAR);
      expect(bts.devClaimableInputVatZAR).toBe(Math.round(expectedVatBearing * (15 / 115)));
    });

    it('apportions output & input VAT strictly to for-sale share in Hybrid Split-Exit and zeroes VAT for 100% Build-to-Rent Hold', () => {
      const btr = calculateDealMetrics({
        ...devBaseParams,
        developmentExitMode: 'Build-to-Rent Hold',
      });
      expect(btr.devUnitsForSaleCount).toBe(0);
      expect(btr.devUnitsRetainedCount).toBe(6);
      expect(btr.devOutputVatZAR).toBe(0);
      expect(btr.devClaimableInputVatZAR).toBe(0);
      expect(btr.devNetRealizableGdvZAR).toBe(8_400_000);

      // Hybrid: 2 of 6 retained -> 4/6 for-sale share
      const hybrid = calculateDealMetrics({
        ...devBaseParams,
        developmentExitMode: 'Split-Exit Hybrid',
        unitsRetainedCount: 2,
      });
      const forSaleShare = 4 / 6;
      const expectedVatBearing = 3_822_000 + Math.round(3_822_000 * 0.075) + 370_000;
      expect(hybrid.devOutputVatZAR).toBe(Math.round(Math.round(8_400_000 * forSaleShare) * (15 / 115)));
      expect(hybrid.devClaimableInputVatZAR).toBe(
        Math.round(expectedVatBearing * (15 / 115) * forSaleShare)
      );

      // Entity tax rate parameter overrides default 27% for Section 13sex shield
      const btrDefault27 = calculateDealMetrics({
        ...devBaseParams,
        developmentExitMode: 'Build-to-Rent Hold',
      });
      const btrTrust45 = calculateDealMetrics({
        ...devBaseParams,
        developmentExitMode: 'Build-to-Rent Hold',
        entityTaxRatePercent: 45,
      });
      expect(btrDefault27.devSection13SexAnnualShieldZAR).toBe(
        Math.round(btrDefault27.devTdcPerUnitZAR * 6 * 0.55 * 0.05 * 0.27)
      );
      expect(btrTrust45.devSection13SexAnnualShieldZAR).toBe(
        Math.round(btrTrust45.devTdcPerUnitZAR * 6 * 0.55 * 0.05 * 0.45)
      );
    });

    it('promoteOpportunityToRental stores gross Sec 13sex annualAllowanceZAR, preserves full placement fee %, and retains openMarketValueZAR / ARV', () => {
      const baseOpp = {
        ...INITIAL_OPPORTUNITIES[0],
        id: 'opp-promo-rental-test',
        strategy: 'Rental' as const,
        purchasePrice: 899_000,
        openMarketValueZAR: 1_050_000,
        targetExitPrice: 1_100_000,
        managementFeePercent: 8,
        tenantPlacementFeePercent: 8.33,
        section13sex: {
          isEligible: true,
          buildingDeductionBaseZAR: 494_450,
          annualAllowanceZAR: 24_723,
          taxRatePercent: 27,
          annualTaxSavingsZAR: 6_675,
          twentyYearCumulativeSavingsZAR: 133_500,
        },
      };

      usePortfolioStore.setState({
        opportunities: [baseOpp],
        rentals: [],
      });

      usePortfolioStore.getState().promoteOpportunityToRental('opp-promo-rental-test');
      const promoted = usePortfolioStore.getState().rentals[0];
      expect(promoted).toBeDefined();
      // Gross 5% annual allowance stored (not pre-multiplied 6,675)
      expect(promoted.section13sexAnnualShieldZAR).toBe(24_723);
      // Placement fee NOT divided by 12: 8 + 8.33 = 16.33
      expect(promoted.agencyCommissionPercent).toBe(16.33);
      // Preserves openMarketValueZAR rather than overwriting with purchasePrice
      expect(promoted.marketValueZAR).toBe(1_050_000);

      // BRRRR promotion prefers targetExitPrice (ARV) for marketValueZAR
      const brrrrOpp = {
        ...baseOpp,
        id: 'opp-promo-brrrr-test',
        strategy: 'BRRRR' as const,
        targetExitPrice: 1_350_000,
      };
      usePortfolioStore.setState({
        opportunities: [brrrrOpp],
        rentals: [],
      });
      usePortfolioStore.getState().promoteOpportunityToRental('opp-promo-brrrr-test');
      const promotedBrrrr = usePortfolioStore.getState().rentals[0];
      expect(promotedBrrrr.marketValueZAR).toBe(1_350_000);
    });

    it('reconciles monthlyHoldingBurnZAR * holdingPeriodMonths directly with totalHoldingCosts including insurance and security', () => {
      const flipMetrics = calculateDealMetrics({
        strategy: 'Flip',
        purchasePrice: 1_000_000,
        estimatedRehabCost: 100_000,
        monthlyRentalEstimate: 0,
        monthlyLevies: 0,
        monthlyRatesTaxes: 1_500,
        annualInsurance: 12_000, // R 1,000/mo freehold insurance
        targetExitPrice: 1_800_000,
        holdingPeriodMonths: 6,
        loanToValuePercent: 80, // R 800,000 bond @ 12% = R 8,000/mo interest
        interestRatePercent: 12,
        loanTermYears: 20,
        occupantRisk: {
          occupancyStatus: 'vacant',
          evictionRequired: false,
          evictionJurisdiction: 'none',
          estimatedEvictionDelayDays: 0,
          budgetedLegalEvictionCostZAR: 0,
          monthlySiteSecurityZAR: 2_000,
          totalEvictionCarryingCostZAR: 0,
        },
        costs: {
          purchasePrice: 1_000_000,
          transferDuty: 0,
          conveyancingFee: 25_000,
          deedsOfficeFee: 0,
          bondRegistrationFee: 25_000,
          ficaSundries: 0,
          totalAcquisitionCost: 1_050_000,
        },
        exitCommissionPercent: 5,
        bondCancellationFeeZAR: 0,
      });

      // Interest (8,000) + Rates (1,500) + Insurance (1,000) + Security (2,000) = R 12,500/mo
      expect(flipMetrics.monthlyHoldingBurnZAR).toBe(12_500);
      // 6 months holding = 75,000; Exit comm = 90,000; Total costs = 1,050,000 + 100,000 + 75,000 + 90,000 = 1,315,000
      expect(flipMetrics.projectedFlipNetProfit).toBe(1_800_000 - 1_315_000);
    });

    it('excludes prior bond cancellation fee on all-cash BRRRR acquisition while charging refi bond registration and holding burn', () => {
      const cashBrrrr = calculateDealMetrics({
        strategy: 'BRRRR',
        purchasePrice: 1_000_000,
        estimatedRehabCost: 150_000,
        monthlyRentalEstimate: 18_000,
        monthlyLevies: 1_200,
        monthlyRatesTaxes: 900,
        targetExitPrice: 1_600_000,
        refinanceLtvPercent: 75,
        holdingPeriodMonths: 10,
        loanToValuePercent: 0,
        interestRatePercent: 11.0,
        loanTermYears: 20,
      });

      const refiRegFee = calculateBondRegistrationFee(cashBrrrr.brrrrRefinanceLoanZAR);
      const expectedCashAllIn = Math.round(
        cashBrrrr.initialCapitalRequired +
          cashBrrrr.monthlyHoldingBurnZAR * 10 +
          refiRegFee
      );
      expect(cashBrrrr.bondAmount).toBe(0);
      expect(cashBrrrr.brrrrAllInOutlayZAR).toBe(expectedCashAllIn);

      const leveragedBrrrr = calculateDealMetrics({
        strategy: 'BRRRR',
        purchasePrice: 1_000_000,
        estimatedRehabCost: 150_000,
        monthlyRentalEstimate: 18_000,
        monthlyLevies: 1_200,
        monthlyRatesTaxes: 900,
        targetExitPrice: 1_600_000,
        refinanceLtvPercent: 75,
        holdingPeriodMonths: 10,
        loanToValuePercent: 80,
        interestRatePercent: 11.0,
        loanTermYears: 20,
      });

      expect(leveragedBrrrr.brrrrAllInOutlayZAR).toBe(
        Math.round(
          leveragedBrrrr.initialCapitalRequired +
            leveragedBrrrr.bondAmount +
            leveragedBrrrr.monthlyHoldingBurnZAR * 10 +
            calculateBondRegistrationFee(leveragedBrrrr.brrrrRefinanceLoanZAR) +
            5_200
        )
      );
    });

    it('reconciles computeOpportunityDealLiveMetrics with Development and BRRRR buy-box evaluation', () => {
      const devDeal: OpportunityDeal = {
        ...INITIAL_OPPORTUNITIES[0],
        id: 'opp-live-dev-1',
        title: 'Melville 8-Unit Infill',
        address: '42 Main Rd, Melville',
        city: 'Johannesburg',
        source: 'Private Agent',
        propertyType: 'Sectional Title Apartment',
        strategy: 'Development',
        developmentType: 'Sectional Title Apartments',
        isVatRegisteredDeveloper: true,
        developmentExitMode: 'Split-Exit Hybrid',
        unitsRetainedCount: 2,
        numberOfUnits: 8,
        floorAreaSqm: 520,
        hardCostPerSqmZAR: 9_800,
        contingencyPercent: 7.5,
        softCostAllowancePercent: 15,
        preApprovalMonths: 6,
        constructionMonths: 10,
        monthlyPreApprovalBurnZAR: 15_000,
        monthlyConstructionBurnZAR: 22_000,
        seniorDebtLtcPercent: 65,
        sCurveUtilizationPercent: 55,
        purchasePrice: 1_800_000,
        openMarketValueZAR: 1_800_000,
        estimatedRehabCost: 0,
        targetExitPrice: 12_800_000,
        monthlyRentalEstimate: 11_000,
        monthlyLevies: 1_500,
        monthlyRatesTaxes: 1_200,
        managementFeePercent: 8,
        agencyVatApplicable: true,
        vacancyRatePercent: 5,
        bondLTV: 80,
        depositZAR: 360_000,
        interestRatePercent: 11.75,
        bondTermYears: 20,
        status: 'Screening',
      };

      const testProfile = usePortfolioStore.getState().investorProfile;
      const live = computeOpportunityDealLiveMetrics(devDeal, testProfile);
      expect(live.devTdcZAR).toBeGreaterThan(0);
      expect(live.devPocPercent).toBeGreaterThan(0);
      expect(live.devYieldOnCostPercent).toBeGreaterThan(0);
      expect(live.devUnitsRequiredForDebtWipeout).toBeGreaterThan(0);

      const tightCashResult = evaluateDealCriteria(
        live,
        { ...testProfile, liquidCapitalReserveZAR: 100_000 },
        'Development'
      );
      expect(tightCashResult.criteriaMap['maxDay1Cash']).toBe(false);

      const fundedCashResult = evaluateDealCriteria(
        live,
        { ...testProfile, liquidCapitalReserveZAR: live.devEquityRequiredZAR + 50_000 },
        'Development'
      );
      expect(fundedCashResult.criteriaMap['maxDay1Cash']).toBe(true);
    });
  });
});

