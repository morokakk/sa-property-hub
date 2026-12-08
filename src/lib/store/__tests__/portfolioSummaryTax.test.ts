import { describe, it, expect, beforeEach } from 'vitest';
import { computePortfolioSummary, usePortfolioStore } from '../usePortfolioStore';
import { FlipProject, FundingSource, InvestorProfile, RentalProperty } from '@/types';
import { INITIAL_RENTALS } from '../initialData';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import {
  calculateRentalTaxProvision,
  calculatePortfolioActualsVsBudgetYtd,
} from '@/lib/calculations/rentals';

describe('Portfolio Summary: Ring-Fenced Working Capital & SARS Provisional Tax Engine', () => {
  const sampleFlip1: FlipProject = {
    id: 'test-flip-1',
    title: 'Kloof Street Victorian Reno',
    address: '12 Kloof St',
    city: 'Cape Town',
    purchaseDate: '2026-06-01',
    purchasePriceZAR: 2_000_000,
    acquisitionCostsZAR: 150_000,
    baselineRenovationBudgetZAR: 500_000,
    monthlyHoldingCostZAR: 10_000,
    estimatedDurationMonths: 6,
    targetExitPriceZAR: 3_500_000,
    targetCompletionDate: '2026-12-01',
    linkedFundingIds: [],
    status: 'Active',
    currentPhase: 'Finishes & Tiling',
    taxEntityType: 'Company (27%)',
    exitCommissionPercent: 0,
    municipalClearance: {
      sec118ArrearsZAR: 20_000,
      advanceCouncilDepositZAR: 30_000,
      rccStatus: 'Certificate Issued',
    },
    drawSchedule: {
      depositPaid: true,
      firstFixApproved: true,
      finishesApproved: false,
      retentionReleased: false,
    },
    boq: [
      {
        id: 'b-1',
        category: 'Demolition & Prep',
        itemDescription: 'Strip out old kitchen',
        unit: 'lump sum',
        quantity: 1,
        baselineUnitCostZAR: 50_000,
        baselineTotalZAR: 50_000,
        actualCostZAR: 50_000,
        varianceZAR: 0,
        supplierOrContractor: 'Demo Pros',
        status: 'Completed',
        milestonePhase: 'Deposit',
        retentionPercent: 0,
      },
      {
        id: 'b-2',
        category: 'Plumbing & Wet Works',
        itemDescription: 'New copper plumbing & geyser',
        unit: 'lump sum',
        quantity: 1,
        baselineUnitCostZAR: 100_000,
        baselineTotalZAR: 100_000,
        actualCostZAR: 100_000,
        varianceZAR: 0,
        supplierOrContractor: 'Cape Plumbers',
        status: 'Completed',
        milestonePhase: 'First Fix / Wet Works',
        retentionPercent: 10, // R10,000 retained
      },
      {
        id: 'b-3',
        category: 'Kitchen & Cabinetry',
        itemDescription: 'Custom cabinetry installation',
        unit: 'lump sum',
        quantity: 1,
        baselineUnitCostZAR: 200_000,
        baselineTotalZAR: 200_000,
        actualCostZAR: 200_000,
        varianceZAR: 0,
        supplierOrContractor: 'Joinery Master',
        status: 'In Progress',
        milestonePhase: 'Finishes',
        retentionPercent: 10, // R20,000 retention + R180,000 pending draw = R200,000 ring-fenced
      },
    ],
  };

  const sampleFlip2: FlipProject = {
    id: 'test-flip-2',
    title: 'Waterkloof Diplomatic Fixer',
    address: '45 Victoria St',
    city: 'Pretoria',
    purchaseDate: '2026-07-01',
    purchasePriceZAR: 1_800_000,
    acquisitionCostsZAR: 120_000,
    baselineRenovationBudgetZAR: 300_000,
    monthlyHoldingCostZAR: 8_000,
    estimatedDurationMonths: 4,
    targetExitPriceZAR: 2_600_000,
    targetCompletionDate: '2026-11-15',
    linkedFundingIds: [],
    status: 'Active',
    currentPhase: 'First Fix (Plumbing/Elec)',
    taxEntityType: 'Company (27%)',
    municipalClearance: {
      sec118ArrearsZAR: 40_000,
      advanceCouncilDepositZAR: 25_000,
      rccStatus: 'Disputed',
      disputeNotes: 'City of Tshwane meter dispute',
    },
    drawSchedule: {
      depositPaid: true,
      firstFixApproved: false,
      finishesApproved: false,
      retentionReleased: false,
    },
    boq: [
      {
        id: 'b-4',
        category: 'Plumbing & Wet Works',
        itemDescription: 'Drainage repairs',
        unit: 'lump sum',
        quantity: 1,
        baselineUnitCostZAR: 80_000,
        baselineTotalZAR: 80_000,
        actualCostZAR: 80_000,
        varianceZAR: 0,
        supplierOrContractor: 'Pretoria Pipes',
        status: 'In Progress',
        milestonePhase: 'First Fix / Wet Works',
        retentionPercent: 10, // R8,000 retention + R72,000 pending draw = R80,000
      },
    ],
  };

  it('accurately calculates ringFencedWorkingCapital (retentions + pending draws + unpaid advance council deposits)', () => {
    // Flip 1 (rccStatus: 'Certificate Issued' -> 30,000 advance council deposit already paid & released):
    // Retentions: b-2 completed (10% of 100k = 10,000) + b-3 in progress (10% of 200k = 20,000) = 30,000
    // Pending draws: b-3 in progress (90% of 200k = 180,000)
    // Flip 1 ring-fenced = 30,000 + 180,000 = 210,000
    //
    // Flip 2 (rccStatus: 'Disputed' -> 25,000 advance council deposit still ring-fenced):
    // Advance Council Deposit: 25,000
    // Retentions: b-4 in progress (10% of 80k = 8,000)
    // Pending draws: b-4 in progress (90% of 80k = 72,000)
    // Flip 2 ring-fenced = 25,000 + 8,000 + 72,000 = 105,000
    //
    // Total Ring-Fenced = 210,000 + 105,000 = 315,000
    const summary = computePortfolioSummary({
      rentals: [],
      flips: [sampleFlip1, sampleFlip2],
      funding: [],
      liquidCapitalReserve: 1_000_000,
    });

    expect(summary.ringFencedWorkingCapital).toBe(315_000);
    // Free unallocated cash = 1,000,000 - 315,000 = 685,000
    expect(summary.freeUnallocatedCash).toBe(685_000);
  });

  it('surfaces negative freeUnallocatedCash shortfall honestly when reserves are insufficient', () => {
    const summary = computePortfolioSummary({
      rentals: [],
      flips: [sampleFlip1, sampleFlip2],
      funding: [],
      liquidCapitalReserve: 200_000, // Less than 315,000 ring-fenced -> -115,000 shortfall
    });

    expect(summary.ringFencedWorkingCapital).toBe(315_000);
    expect(summary.freeUnallocatedCash).toBe(-115_000);
    expect(summary.totalAvailablePurchasingPower).toBe(0);
  });

  it('releases retention pool from ring-fenced capital when retentionReleased is true', () => {
    const flipWithRetentionReleased: FlipProject = {
      ...sampleFlip1,
      drawSchedule: {
        depositPaid: true,
        firstFixApproved: true,
        finishesApproved: true,
        retentionReleased: true, // Retentions signed off and paid out
      },
    };

    const summary = computePortfolioSummary({
      rentals: [],
      flips: [flipWithRetentionReleased],
      funding: [],
      liquidCapitalReserve: 1_000_000,
    });

    // Advance council: 0 (Certificate Issued -> already paid)
    // Retentions: 0 (released)
    // Pending draws: b-3 (90% of 200k = 180,000)
    // Total = 180,000
    expect(summary.ringFencedWorkingCapital).toBe(180_000);
    expect(summary.freeUnallocatedCash).toBe(820_000);
  });

  it('accurately computes pre-tax profits and 27% SARS corporate provisional tax reserve', () => {
    // Flip 1 Costs:
    // Purchase: 2,000,000
    // Acquisition: 150,000
    // BOQ actual: 50,000 + 100,000 + 200,000 = 350,000
    // Holding: 6 * 10,000 = 60,000
    // Sec 118: 20,000 + 30,000 = 50,000
    // Total Cost = 2,610,000
    // Exit = 3,500,000
    // Gross Pre-Tax Profit = 3,500,000 - 2,610,000 = 890,000
    // 27% Company Tax = 890,000 * 0.27 = 240,300
    // Net Profit = 890,000 - 240,300 = 649,700

    const summary = computePortfolioSummary({
      rentals: [],
      flips: [sampleFlip1],
      funding: [],
      liquidCapitalReserve: 500_000,
    });

    expect(summary.totalGrossProjectedFlipProfits).toBe(890_000);
    expect(summary.totalSarsProvisionalTaxReserve).toBe(240_300);
    expect(summary.totalNetProjectedFlipProfits).toBe(649_700);
    // Backward compatibility check
    expect(summary.totalProjectedFlipProfits).toBe(890_000);
  });

  it('applies 45% tax for individual flips and 0% for pre-tax entities', () => {
    const individualFlip: FlipProject = {
      ...sampleFlip1,
      id: 'ind-flip',
      taxEntityType: 'Individual (45%)',
    };

    const summary = computePortfolioSummary({
      rentals: [],
      flips: [individualFlip],
      funding: [],
      liquidCapitalReserve: 500_000,
    });

    // Gross = 890,000
    // Tax @ 45% = 890,000 * 0.45 = 400,500
    // Net = 489,500
    expect(summary.totalGrossProjectedFlipProfits).toBe(890_000);
    expect(summary.totalSarsProvisionalTaxReserve).toBe(400_500);
    expect(summary.totalNetProjectedFlipProfits).toBe(489_500);
  });

  it('does not accrue tax reserve on loss-making pipeline flips', () => {
    const lossFlip: FlipProject = {
      ...sampleFlip1,
      targetExitPriceZAR: 2_000_000, // Total cost is 2,610,000 -> Loss of -610,000
    };

    const summary = computePortfolioSummary({
      rentals: [],
      flips: [lossFlip],
      funding: [],
      liquidCapitalReserve: 500_000,
    });

    expect(summary.totalGrossProjectedFlipProfits).toBe(-610_000);
    expect(summary.totalSarsProvisionalTaxReserve).toBe(0);
    expect(summary.totalNetProjectedFlipProfits).toBe(-610_000);
  });

  it('synchronizes funding maturity dates and records delay extensions via syncFundingWithDealDelay', () => {
    const testFunding: FundingSource = {
      id: 'test-fund-sync',
      lenderName: 'Investec Private Debt',
      entityOrContact: 'Credit Committee',
      emailPhone: 'private@investec.co.za',
      fundingType: 'Private Lender',
      capitalAmountZAR: 1_200_000,
      disbursementDate: '2026-03-01',
      maturityDate: '2026-09-01',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 13.5,
      paymentSchedule: 'Monthly Interest',
      linkedDealId: 'test-flip-1',
      linkedDealName: 'Kloof Street Victorian Reno',
      totalRepaidZAR: 0,
      status: 'Active',
    };

    usePortfolioStore.getState().addFunding(testFunding);

    // Initial check
    let stored = usePortfolioStore.getState().funding.find((f) => f.id === 'test-fund-sync');
    expect(stored).toBeDefined();
    expect(stored?.maturityDate).toBe('2026-09-01');

    // Execute +60 Days extension due to Deeds Office delay
    usePortfolioStore.getState().syncFundingWithDealDelay(
      'test-fund-sync',
      60,
      'CoJ Section 118 clearance certificate dispute'
    );

    stored = usePortfolioStore.getState().funding.find((f) => f.id === 'test-fund-sync');
    expect(stored?.originalMaturityDate).toBe('2026-09-01');
    expect(stored?.delayExtensionDays).toBe(60);
    expect(stored?.delayNotes).toContain('CoJ Section 118 clearance certificate dispute');

    // Expected maturity = '2026-09-01' + 60 days = '2026-10-31'
    expect(stored?.maturityDate).toBe('2026-10-31');

    // Clean up
    usePortfolioStore.getState().deleteFunding('test-fund-sync');
  });

  it('calculates private funding liability strictly from drawn capital, excluding undrawn tranches and standby lines', () => {
    const fundingSources: FundingSource[] = [
      {
        id: 'fund-tranches',
        lenderName: 'Tranche Lender',
        entityOrContact: 'Lender Trust',
        emailPhone: 'lender@test.co.za',
        fundingType: 'Private Lender',
        capitalAmountZAR: 1_500_000,
        disbursementDate: '2026-03-01',
        maturityDate: '2026-11-30',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 14.0,
        paymentSchedule: 'Monthly Interest',
        linkedDealId: 'deal-1',
        totalRepaidZAR: 105_000,
        status: 'Active',
        tranches: [
          { id: 't-1', name: 'Tranche 1', amountZAR: 900_000, isDisbursed: true },
          { id: 't-2', name: 'Tranche 2', amountZAR: 400_000, isDisbursed: true },
          { id: 't-3', name: 'Tranche 3', amountZAR: 200_000, isDisbursed: false }, // Undrawn: R 200k
        ],
      },
      {
        id: 'fund-active-no-tranches',
        lenderName: 'Syndicate',
        entityOrContact: 'Syndicate MD',
        emailPhone: 'syndicate@test.co.za',
        fundingType: 'Proposal-backed',
        capitalAmountZAR: 800_000,
        disbursementDate: '2026-05-15',
        maturityDate: '2027-03-01',
        returnTermsType: 'Equity Profit Split',
        returnRatePercent: 25.0,
        paymentSchedule: 'At Exit (Maturity)',
        linkedDealId: 'deal-2',
        totalRepaidZAR: 0,
        status: 'Active',
      },
      {
        id: 'fund-standby',
        lenderName: 'Oom Piet (Standby)',
        entityOrContact: 'Personal',
        emailPhone: 'piet@test.co.za',
        fundingType: 'Ad-hoc Friends & Family',
        capitalAmountZAR: 450_000,
        disbursementDate: '2026-04-01',
        maturityDate: '2027-04-01',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 11.5,
        paymentSchedule: 'At Exit (Maturity)',
        linkedDealId: undefined,
        linkedDealName: 'Liquid Operational Reserve',
        totalRepaidZAR: 0,
        status: 'Standby',
      },
    ];

    const summary = computePortfolioSummary({
      rentals: [],
      flips: [],
      funding: fundingSources,
      liquidCapitalReserve: 650_000,
    });

    // fund-tranches: drawn = 1.3M, repaid = 105k -> liability = 1,195,000 (excludes 200k undrawn)
    // fund-active-no-tranches: drawn = 800k, repaid = 0 -> liability = 800,000
    // fund-standby: drawn = 0 -> liability = 0 (excludes 450k standby)
    // Total private funding liability = 1,195,000 + 800,000 = 1,995,000
    expect(summary.totalPrivateFundingLiability).toBe(1_995_000);

    // Unallocated reserve: fund-standby has status 'Standby' and no linkedDealId -> 450,000
    expect(summary.unallocatedFundingReserve).toBe(450_000);

    // Free unallocated cash = liquidCapitalReserve (650k) - ringFenced (0) = 650,000
    expect(summary.freeUnallocatedCash).toBe(650_000);

    // Deployable War Chest = 650,000 + 450,000 = 1,100,000
    expect(summary.deployableWarChest).toBe(1_100_000);

    // Total deployable purchasing power = 650,000 (free cash) + 450,000 (standby facility) = 1,100,000
    expect(summary.totalAvailablePurchasingPower).toBe(1_100_000);
  });

  it('correctly calculates initial portfolio summary from store with updated accounting', () => {
    const summary = computePortfolioSummary(usePortfolioStore.getState());

    // Private debt strictly drawn: R 2,100,000 (flips) + R 3,658,696 (developments: dev-1 outstanding 1,808,696 after VAT-stripped
    // repayments of 2,391,304 + dev-2 1,850,000) = R 5,758,696
    expect(summary.totalPrivateFundingLiability).toBe(5_758_696);

    // Unallocated funding reserve should include Oom Piet's standby facility: R 450,000
    expect(summary.unallocatedFundingReserve).toBe(450_000);

    // Liquid cash reserve is R 650,000
    expect(summary.liquidCapitalReserve).toBe(650_000);

    // Deployable War Chest (Cash + Pre-Approved Standby Facility) = R 650,000 + R 450,000 = R 1,100,000
    expect(summary.deployableWarChest).toBe(1_100_000);

    // In initial store, active flips ring-fence R 707,150 against R 650,000 cash -> -R 57,150 cash shortfall
    expect(summary.freeUnallocatedCash).toBe(-57_150);
    // Net purchasing power deducts shortfall before standby: -57,150 + 450,000 = 392,850
    expect(summary.totalAvailablePurchasingPower).toBe(392_850);

    // Total bond liabilities across 4 active rentals = 1.28M + 940k + 1.55M + 520k = R 4,290,000
    expect(summary.totalBondLiabilities).toBe(4_290_000);

    // Total funding liabilities = R 5,758,696 (private) + R 4,290,000 (bonds) = R 10,048,696
    expect(summary.totalFundingLiabilities).toBe(10_048_696);
  });

  it('ensures settled funding facilities with tranches carry 0 liability', () => {
    const settledFacility: FundingSource = {
      id: 'fund-settled',
      lenderName: 'Settled Funder',
      entityOrContact: 'Settled Trust',
      emailPhone: 'settled@test.co.za',
      fundingType: 'Private Lender',
      capitalAmountZAR: 1_000_000,
      disbursementDate: '2025-01-01',
      maturityDate: '2026-01-01',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 12.0,
      paymentSchedule: 'At Exit (Maturity)',
      totalRepaidZAR: 500_000,
      status: 'Settled',
      tranches: [
        { id: 'st-1', name: 'Tranche 1', amountZAR: 1_000_000, isDisbursed: true },
      ],
    };

    const summary = computePortfolioSummary({
      rentals: [],
      flips: [],
      funding: [settledFacility],
      liquidCapitalReserve: 500_000,
    });

    expect(summary.totalPrivateFundingLiability).toBe(0);
  });

  it('validates Unified Net & Gross War Chest bridge metrics across dashboard and funding ledger', () => {
    const state = usePortfolioStore.getState();
    const summary = computePortfolioSummary(state);

    // Initial state invariants matching user requirements:
    // 1. Gross War Chest = liquid reserve (650k) + unallocated standby facilities (450k) = 1,100,000
    expect(summary.deployableWarChest).toBe(1_100_000);
    expect(summary.liquidCapitalReserve).toBe(650_000);
    expect(summary.unallocatedFundingReserve).toBe(450_000);

    // 2. Active flips ring-fenced working capital is R 707,150 (contractor draws, retentions, unpaid council deposits; paid/issued council deposits released)
    expect(summary.ringFencedWorkingCapital).toBe(707_150);

    // 3. Free Unallocated Cash surfaces the exact -R 57,150 shortfall because 650k < 707,150
    expect(summary.freeUnallocatedCash).toBe(-57_150);

    // 4. Net Purchasing Power deducts shortfall before standby: -57,150 + 450,000 = 392,850
    expect(summary.totalAvailablePurchasingPower).toBe(392_850);

    // 5. Deduction bridge equation holds exactly:
    // Gross War Chest (1,100,000) - Ring-Fenced (707,150) = Net Deployable Purchasing Power (392,850)
    const effectivePurchasingPower = Math.max(0, summary.liquidCapitalReserve - summary.ringFencedWorkingCapital + summary.unallocatedFundingReserve);
    expect(summary.totalAvailablePurchasingPower).toBe(effectivePurchasingPower);
    expect(summary.deployableWarChest - summary.ringFencedWorkingCapital).toBe(summary.totalAvailablePurchasingPower);
  });

  it('dynamically adapts Unified Net & Gross bridge when seed reserve increases or decreases', () => {
    const baseState = usePortfolioStore.getState();

    // Case A: Increased liquid reserve to R 1,000,000 (exceeding R 707,150 ring-fenced capital)
    const surplusSummary = computePortfolioSummary({
      ...baseState,
      liquidCapitalReserve: 1_000_000,
    });
    // Gross War Chest: 1M cash + 450k standby = 1,450,000
    expect(surplusSummary.deployableWarChest).toBe(1_450_000);
    // Free cash: 1,000,000 - 707,150 = 292,850
    expect(surplusSummary.freeUnallocatedCash).toBe(292_850);
    // Net purchasing power: 292,850 + 450,000 = 742,850
    expect(surplusSummary.totalAvailablePurchasingPower).toBe(742_850);
    // Exact gross-to-net bridge equation holds: 1,450,000 - 707,150 = 742,850
    expect(surplusSummary.deployableWarChest - surplusSummary.ringFencedWorkingCapital).toBe(surplusSummary.totalAvailablePurchasingPower);

    // Case B: Zero cash reserve (all liquidity relies on pre-approved facilities)
    const zeroCashSummary = computePortfolioSummary({
      ...baseState,
      liquidCapitalReserve: 0,
    });
    expect(zeroCashSummary.deployableWarChest).toBe(450_000);
    expect(zeroCashSummary.freeUnallocatedCash).toBe(-707_150);
    // Net purchasing power floors at 0 when shortfall (-707,150) exceeds standby (450,000)
    expect(zeroCashSummary.totalAvailablePurchasingPower).toBe(0);

    // Case C: Activating Oom Piet's standby facility (fund-3) credits liquid cash reserve cleanly without vanishing R 450k
    const beforeActivation = computePortfolioSummary(baseState);
    const activatedFunding = baseState.funding.map((f) =>
      f.id === 'fund-3' ? { ...f, status: 'Active' as const } : f
    );
    const activatedSummary = computePortfolioSummary({
      ...baseState,
      funding: activatedFunding,
    });
    // Standby is now drawn active cash, so unallocated standby lines drop to 0 and liquid cash rises to 1,100,000
    expect(activatedSummary.unallocatedFundingReserve).toBe(0);
    expect(activatedSummary.liquidCapitalReserve).toBe(1_100_000);
    // Gross War Chest and Net Deployable Purchasing Power remain preserved (no R 450k vanishing)
    expect(activatedSummary.deployableWarChest).toBe(1_100_000);
    expect(activatedSummary.freeUnallocatedCash).toBe(392_850);
    expect(activatedSummary.totalAvailablePurchasingPower).toBe(392_850);
    // Total private funding liability increases by 450,000 (from 5,758,696 to 6,208,696), leaving Net Equity unchanged
    expect(activatedSummary.totalPrivateFundingLiability).toBe(6_208_696);
    expect(activatedSummary.netEquity).toBe(beforeActivation.netEquity);
  });

  it('calculates rental tax reserve property-by-property with individual overrides and global default fallback', () => {
    const baseState = usePortfolioStore.getState();

    // Rental A: Net cashflow R10,000/mo (R120,000/yr), no override -> inherits global default Company 27% (tax: R32,400)
    const rentalA: RentalProperty = {
      id: 'test-tax-a',
      title: 'Company Default Rental',
      address: '10 Test St',
      city: 'Johannesburg',
      purchasePriceZAR: 1_000_000,
      marketValueZAR: 1_200_000,
      purchaseDate: '2025-01-01',
      propertyType: 'Sectional Title Apartment',
      monthlyGrossRentZAR: 15_000,
      monthlyLeviesZAR: 2_000,
      monthlyRatesTaxesZAR: 1_000,
      monthlyMaintenanceReserveZAR: 500,
      monthlyBondPaymentZAR: 1_500,
      outstandingBondBalanceZAR: 100_000,
      bondInterestRatePercent: 11.5,
      monthlyAgentFeeZAR: 0,
      maintenanceHistory: [],
      status: 'Occupied',
      managementType: 'Self-Managed',
      leases: [
        {
          id: 'lease-a',
          unitName: 'Unit A',
          tenantName: 'Tenant A',
          monthlyRentZAR: 15_000,
          depositHeldZAR: 15_000,
          annualEscalationPercent: 7,
          leaseStartDate: '2025-01-01',
          leaseEndDate: '2026-01-01',
          status: 'Occupied',
        },
      ],
      // No override -> inherits defaultTaxEntityType
    };

    // Rental B: Net cashflow R10,000/mo (R120,000/yr), override to Individual 45% (tax: R54,000)
    const rentalB: RentalProperty = {
      ...rentalA,
      id: 'test-tax-b',
      title: 'Individual Override Rental',
      taxEntityTypeOverride: 'Individual (45%)',
    };

    // Rental C: Net cashflow R10,000/mo (R120,000/yr), override to Pre-Tax 0% (tax: R0)
    const rentalC: RentalProperty = {
      ...rentalA,
      id: 'test-tax-c',
      title: 'Pre-Tax Override Rental',
      taxEntityTypeOverride: 'Pre-Tax',
    };

    // Test with default Company (27%)
    const summaryDefaultCompany = computePortfolioSummary({
      ...baseState,
      investorProfile: {
        ...baseState.investorProfile,
        defaultTaxEntityType: 'Company (27%)',
      },
      rentals: [rentalA, rentalB, rentalC],
    });

    // Under SARS Section 11(a) interest-only deduction:
    // Gross rent: 15,000 * 12 = 180,000
    // Deductible expenses: Levies (24k) + Rates (12k) + Maint (6k) + Bond Interest (100k * 11.5% = 11,500) = 53,500
    // Non-deductible capital repayment: 18,000 bond payments - 11,500 interest = 6,500
    // Taxable income = 180,000 - 53,500 = 126,500
    // Rental A: 126,500 * 27% = 34,155
    // Rental B: 126,500 * 45% = 56,925
    // Rental C: 126,500 * 0% = 0
    // Total Annual Reserve: 34,155 + 56,925 + 0 = 91,080
    expect(summaryDefaultCompany.annualRentalTaxReserve).toBe(91_080);
    expect(summaryDefaultCompany.monthlyRentalTaxReserve).toBe(Math.round(91_080 / 12));

    // Now test changing global default to Individual (45%)
    // Rental A (inheriting default) now uses 45% -> 126,500 * 45% = 56,925
    // Rental B (explicit override 45%) remains 56,925
    // Rental C (explicit override Pre-Tax) remains 0
    // Total Annual Reserve: 56,925 + 56,925 + 0 = 113,850
    const summaryDefaultIndividual = computePortfolioSummary({
      ...baseState,
      investorProfile: {
        ...baseState.investorProfile,
        defaultTaxEntityType: 'Individual (45%)',
      },
      rentals: [rentalA, rentalB, rentalC],
    });
    expect(summaryDefaultIndividual.annualRentalTaxReserve).toBe(113_850);
  });

  it('strictly adheres to SARS Section 11(a) by deducting only bond interest, verifying the R2,015 tax liability difference under a 31% marginal rate', () => {
    const baseState = usePortfolioStore.getState();

    // Rental with R18,000 annual bond installment (R1,500/mo) but only R11,500 deductible interest (R100k @ 11.5%)
    const rental: RentalProperty = {
      id: 'test-sec11a-prop',
      title: 'Sec 11a Test Asset',
      address: '100 Sandton Dr',
      city: 'Johannesburg',
      purchasePriceZAR: 1_000_000,
      marketValueZAR: 1_200_000,
      purchaseDate: '2025-01-01',
      propertyType: 'Sectional Title Apartment',
      monthlyGrossRentZAR: 15_000, // R180,000 / yr
      monthlyLeviesZAR: 2_000,      // R24,000 / yr
      monthlyRatesTaxesZAR: 1_000,  // R12,000 / yr
      monthlyMaintenanceReserveZAR: 500, // R6,000 / yr
      monthlyBondPaymentZAR: 1_500, // R18,000 / yr total bond installment
      outstandingBondBalanceZAR: 100_000,
      bondInterestRatePercent: 11.5, // R11,500 deductible interest; R6,500 non-deductible capital repayment
      monthlyAgentFeeZAR: 0,
      maintenanceHistory: [],
      status: 'Occupied',
      managementType: 'Self-Managed',
      leases: [],
    };

    // Under Section 11(a):
    // Deductibles = 24k + 12k + 6k + 11.5k = 53,500
    // Taxable Income = 180,000 - 53,500 = 126,500
    // At marginal rate 31%: Tax = 126,500 * 0.31 = 39,215
    const summarySec11a = computePortfolioSummary({
      ...baseState,
      investorProfile: {
        ...baseState.investorProfile,
        defaultTaxEntityType: undefined,
        marginalTaxRatePercent: 31.0,
      },
      rentals: [rental],
    });

    expect(summarySec11a.annualRentalTaxReserve).toBe(39_215);

    // If full installment (including R6,500 capital repayment) were erroneously deducted:
    // Deductibles would be 24k + 12k + 6k + 18k = 60,000
    // Taxable income would be 180,000 - 60,000 = 120,000
    // At marginal rate 31%: Tax would be 120,000 * 0.31 = 37,200
    // Disallowing the R6,500 non-deductible bond principal at 31% creates exactly R2,015 of additional tax liability:
    const hypotheticalFullInstallmentTax = 120_000 * 0.31;
    const taxDifference = summarySec11a.annualRentalTaxReserve - hypotheticalFullInstallmentTax;
    expect(taxDifference).toBe(2_015);
  });

  it('dynamically reflects newly added capital sources in the Deployable War Chest and liquid reserves', () => {
    const baseState = usePortfolioStore.getState();
    const initialSummary = computePortfolioSummary(baseState);

    // Initial baseline: 650k cash + 450k standby = 1,100,000
    expect(initialSummary.liquidCapitalReserve).toBe(650_000);
    expect(initialSummary.unallocatedFundingReserve).toBe(450_000);
    expect(initialSummary.deployableWarChest).toBe(1_100_000);

    // 1. User adds an Active general liquidity facility (e.g. mmmtest R500,000)
    const newActiveSource: FundingSource = {
      id: 'fund-new-active-500k',
      lenderName: 'mmmtest',
      entityOrContact: 'Test Entity',
      emailPhone: 'test@example.com',
      fundingType: 'Private Lender',
      capitalAmountZAR: 500_000,
      disbursementDate: '2026-10-17',
      maturityDate: '2027-10-17',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 14.0,
      paymentSchedule: 'Monthly Interest',
      linkedDealName: 'General Portfolio Liquidity',
      totalRepaidZAR: 0,
      status: 'Active',
    };

    const activeSummary = computePortfolioSummary({
      ...baseState,
      funding: [newActiveSource, ...baseState.funding],
    });

    // Liquid cash reserve increases by 500k: 650,000 + 500,000 = 1,150,000
    expect(activeSummary.liquidCapitalReserve).toBe(1_150_000);
    // Unallocated standby facilities remain 450,000 (Oom Piet)
    expect(activeSummary.unallocatedFundingReserve).toBe(450_000);
    // Deployable War Chest increases from 1.1M to 1.65M: 1,150,000 + 450,000 = 1,600,000
    expect(activeSummary.deployableWarChest).toBe(1_600_000);

    // 2. User adds a Standby unallocated facility (e.g. R300,000)
    const newStandbySource: FundingSource = {
      id: 'fund-new-standby-300k',
      lenderName: 'New Standby Facility',
      entityOrContact: 'Standby Partner',
      emailPhone: 'standby@example.com',
      fundingType: 'Private Lender',
      capitalAmountZAR: 300_000,
      disbursementDate: '2026-10-17',
      maturityDate: '2027-10-17',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 12.0,
      paymentSchedule: 'At Exit (Maturity)',
      linkedDealName: 'General Operational Reserve',
      totalRepaidZAR: 0,
      status: 'Standby',
    };

    const standbySummary = computePortfolioSummary({
      ...baseState,
      funding: [newStandbySource, ...baseState.funding],
    });

    // Liquid cash remains 650,000
    expect(standbySummary.liquidCapitalReserve).toBe(650_000);
    // Standby reserve increases: 450,000 + 300,000 = 750,000
    expect(standbySummary.unallocatedFundingReserve).toBe(750_000);
    // War chest increases: 650,000 + 750,000 = 1,400,000
    expect(standbySummary.deployableWarChest).toBe(1_400_000);

    // 3. User adds a Deal-Linked active facility (e.g. Sandhurst R735,000)
    const newDealLinkedSource: FundingSource = {
      id: 'fund-new-sandhurst-735k',
      lenderName: 'sdfsd',
      entityOrContact: 'sdfsd contact',
      emailPhone: 'sdfsd@example.com',
      fundingType: 'Private Lender',
      capitalAmountZAR: 735_000,
      disbursementDate: '2026-10-16',
      maturityDate: '2027-10-16',
      returnTermsType: 'Monthly Coupon',
      returnRatePercent: 13.5,
      paymentSchedule: 'Monthly Interest',
      linkedDealId: 'rental-1',
      linkedDealName: 'Sandhurst Executive Suite',
      totalRepaidZAR: 0,
      status: 'Active',
    };

    const dealLinkedSummary = computePortfolioSummary({
      ...baseState,
      funding: [newDealLinkedSource, ...baseState.funding],
    });

    // Deal-linked active debt does not artificially inflate general company cash
    expect(dealLinkedSummary.liquidCapitalReserve).toBe(650_000);
    expect(dealLinkedSummary.unallocatedFundingReserve).toBe(450_000);
    expect(dealLinkedSummary.deployableWarChest).toBe(1_100_000);
    // But it is recorded in total private funding liabilities: 5,758,696 + 735k = 6,493,696
    expect(dealLinkedSummary.totalPrivateFundingLiability).toBe(6_493_696);
  });

  describe('Rental Cashflow & SARS Section 11(a) Tax Parity (Cards vs Store KPI vs YTD Budget)', () => {
    const testInvestorProfile: InvestorProfile = {
      entityName: 'L&M Trading (Pty) Ltd',
      registrationOrId: '2020/123456/07',
      contactNumber: '+27 82 000 0000',
      email: 'ops@lmtrading.co.za',
      bioSummary: 'SA property investment SPV',
      defaultPrimeRatePercent: 10.75,
      baselineHurdleYieldPercent: 10.0,
      defaultAgentCommissionPercent: 8.0,
      defaultTaxEntityType: 'Company (27%)',
      marginalTaxRatePercent: 31.0,
    };

    it('reconciles monthly net cashflow to the exact rand across Rental Cards, portfolioSummarySelector, and Actuals YTD Budget', () => {
      const summary = computePortfolioSummary({
        rentals: INITIAL_RENTALS,
        flips: [],
        funding: [],
        liquidCapitalReserve: 500_000,
      });

      const rentalCardsMonthlyNetSum = INITIAL_RENTALS.filter((r) => r.status !== 'Sold').reduce(
        (sum, r) => sum + calculateRentalCashflow(r).netMonthlyCashflowZAR,
        0
      );

      const ytd = calculatePortfolioActualsVsBudgetYtd(INITIAL_RENTALS, new Date(2026, 11, 7));

      expect(rentalCardsMonthlyNetSum).toBe(9_554);
      expect(summary.monthlyNetRentalCashflow).toBe(9_554);
      expect(ytd.budgetedNetCashflowYTD / ytd.elapsedMonths).toBe(9_554);
    });

    it('reconciles sum of Rental Card Est. SARS Tax to portfolioSummarySelector RENTAL TAX RESERVE to the exact rand', () => {
      const defaultTaxEntityType = 'Company (27%)' as const;
      const marginalTaxRatePercent = 31.0;

      const summary = computePortfolioSummary({
        rentals: INITIAL_RENTALS,
        flips: [],
        funding: [],
        liquidCapitalReserve: 500_000,
        investorProfile: testInvestorProfile,
      });

      const sumOfCardAnnualTaxes = INITIAL_RENTALS.filter((r) => r.status !== 'Sold').reduce(
        (sum, r) => {
          const cf = calculateRentalCashflow(r);
          const tax = calculateRentalTaxProvision(
            r,
            cf.netMonthlyCashflowZAR,
            defaultTaxEntityType,
            marginalTaxRatePercent
          );
          return sum + tax.annualTaxZAR;
        },
        0
      );

      expect(sumOfCardAnnualTaxes).toBe(summary.annualRentalTaxReserve);
      expect(summary.annualRentalTaxReserve).toBeGreaterThan(0);
    });

    it('produces identical positive Section 11(a) tax on Rental Card and Store KPI for a negatively-geared bond-amortizing property', () => {
      const negativelyGearedRental: RentalProperty = {
        id: 'neg-geared-1',
        title: 'Negatively Geared Bond Property',
        address: '10 Main Rd',
        city: 'Johannesburg',
        propertyType: 'Sectional Title Apartment',
        marketValueZAR: 2_000_000,
        purchasePriceZAR: 1_800_000,
        purchaseDate: '2024-01-01',
        outstandingBondBalanceZAR: 1_100_000,
        bondInterestRatePercent: 11.5, // Annual interest = 126,500
        monthlyBondPaymentZAR: 16_000, // Heavy capital repayment -> negative monthly cashflow
        monthlyGrossRentZAR: 18_500, // Annual rent = 222,000
        monthlyLeviesZAR: 2_500, // Annual levies = 30,000
        monthlyRatesTaxesZAR: 1_500, // Annual rates = 18,000
        monthlyAgentFeeZAR: 0,
        monthlyMaintenanceReserveZAR: 500, // Annual maint = 6,000
        monthlyCommunalServicesZAR: 500, // Annual communal = 6,000
        managementType: 'Self-Managed',
        status: 'Occupied',
        leases: [],
        maintenanceHistory: [],
      };
      // Monthly OpEx = 2,500 + 1,500 + 500 + 500 = 5,000 -> Net cashflow = 18,500 - 5,000 - 16,000 = -2,500/mo
      // Section 11(a) Taxable = 222,000 - (60,000 OpEx + 126,500 interest) = 35,500
      // Company (27%) annual tax = round(35,500 * 0.27) = 9,585
      const cf = calculateRentalCashflow(negativelyGearedRental);
      expect(cf.netMonthlyCashflowZAR).toBe(-2_500);

      const cardTax = calculateRentalTaxProvision(
        negativelyGearedRental,
        cf.netMonthlyCashflowZAR,
        'Company (27%)',
        31.0
      );
      const summary = computePortfolioSummary({
        rentals: [negativelyGearedRental],
        flips: [],
        funding: [],
        liquidCapitalReserve: 500_000,
        investorProfile: testInvestorProfile,
      });

      expect(cardTax.taxableIncomeZAR).toBe(35_500);
      expect(cardTax.annualTaxZAR).toBe(9_585);
      expect(summary.annualRentalTaxReserve).toBe(9_585);
    });
  });

  describe('Funding Pass 1 — drawnAmountZAR Sync & Bank Bond Exclusion', () => {
    it('honors explicit drawnAmountZAR on tranched and non-tranched facilities in liabilities and Net Equity', () => {
      const baseState = usePortfolioStore.getState();
      const before = computePortfolioSummary(baseState);

      // Simulate Record Drawdown (+R 600,000) on Kempton Park's TUHF facility (fund-tuhf-kempton: 1.85M -> 2.45M)
      const drawnFunding = baseState.funding.map((f) =>
        f.id === 'fund-tuhf-kempton' ? { ...f, drawnAmountZAR: 2_450_000 } : f
      );
      const afterDraw = computePortfolioSummary({
        ...baseState,
        funding: drawnFunding,
      });

      expect(afterDraw.totalPrivateFundingLiability).toBe(before.totalPrivateFundingLiability + 600_000);
      expect(afterDraw.netEquity).toBe(before.netEquity - 600_000);

      // Non-tranched facility with partial drawnAmountZAR (1M drawn of 3M limit) counts 1M, not 3M
      const partialNonTranched: FundingSource = {
        id: 'fund-partial-dev',
        lenderName: 'Partial Dev Bank',
        entityOrContact: 'Credit Desk',
        emailPhone: 'credit@bank.co.za',
        fundingType: 'DFI / Commercial Facility',
        capitalAmountZAR: 3_000_000,
        drawnAmountZAR: 1_000_000,
        disbursementDate: '2026-10-01',
        maturityDate: '2027-10-01',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 11.5,
        paymentSchedule: 'Monthly Interest',
        linkedDealId: 'dev-custom',
        linkedDealName: 'Custom Dev',
        totalRepaidZAR: 0,
        status: 'Active',
      };
      const partialSummary = computePortfolioSummary({
        rentals: [],
        flips: [],
        funding: [partialNonTranched],
        liquidCapitalReserve: 500_000,
      });
      expect(partialSummary.totalPrivateFundingLiability).toBe(1_000_000);
    });

    it('excludes Bank Bond entries from totalPrivateFundingLiability so rental bonds are never double-counted', () => {
      const baseState = usePortfolioStore.getState();
      const before = computePortfolioSummary(baseState);

      const bankBondEntry: FundingSource = {
        id: 'fund-bank-bond-rental-1',
        lenderName: 'Standard Bank Home Loans',
        entityOrContact: 'Bond Desk',
        emailPhone: 'bonds@sb.co.za',
        fundingType: 'Bank Bond',
        capitalAmountZAR: 1_280_000,
        disbursementDate: '2024-01-01',
        maturityDate: '2044-01-01',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 10.75,
        paymentSchedule: 'Monthly Interest',
        linkedDealId: 'rental-1',
        linkedDealName: 'Sandhurst Executive Suite',
        totalRepaidZAR: 0,
        status: 'Active',
      };

      const withBankBond = computePortfolioSummary({
        ...baseState,
        funding: [bankBondEntry, ...baseState.funding],
      });

      expect(withBankBond.totalPrivateFundingLiability).toBe(before.totalPrivateFundingLiability);
      expect(withBankBond.totalFundingLiabilities).toBe(before.totalFundingLiabilities);
      expect(withBankBond.netEquity).toBe(before.netEquity);
    });
  });
});
