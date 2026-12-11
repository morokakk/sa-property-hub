import { describe, it, expect } from 'vitest';
import {
  calculateFlipFinancials,
  calculateFundingCampaignSummary,
  calculateArchivedFlipFinancials,
  calculateMilestonePhaseTargets,
  calculateRingFencedWorkingCapital,
  buildFourPhaseBoqTranches,
  getTrancheBoqSignOffStatus,
  getEffectiveBoqItemCostZAR,
  resolveMunicipalityName,
  evaluateRccValidity,
} from '../flips';
import { calculateDelaySensitivityMatrix } from '../holdingSensitivity';
import { INITIAL_FLIPS, INITIAL_FUNDING } from '@/lib/store/initialData';
import { FlipProject, BOQItem, FundingSource, FundingTranche } from '@/types';

describe('Flips Pure Calculations Engine', () => {
  const sampleBOQ: BOQItem[] = [
    {
      id: 'boq-1',
      category: 'Demolition & Prep',
      itemDescription: 'Rip out carpets and old fittings',
      unit: 'lump sum',
      quantity: 1,
      baselineUnitCostZAR: 40_000,
      baselineTotalZAR: 40_000,
      actualCostZAR: 45_000,
      varianceZAR: 5_000,
      supplierOrContractor: 'Cape Strip Co.',
      status: 'Completed',
      milestonePhase: 'Deposit',
      retentionPercent: 0,
    },
    {
      id: 'boq-2',
      category: 'Plumbing & Wet Works',
      itemDescription: 'Copper piping replacement',
      unit: 'lump sum',
      quantity: 1,
      baselineUnitCostZAR: 80_000,
      baselineTotalZAR: 80_000,
      actualCostZAR: 75_000,
      varianceZAR: -5_000,
      supplierOrContractor: 'Rapid Plumbers',
      status: 'In Progress',
      milestonePhase: 'First Fix / Wet Works',
      retentionPercent: 10,
    },
    {
      id: 'boq-3',
      category: 'Flooring & Tiling',
      itemDescription: 'Italian porcelain tiles (Sponsored)',
      unit: 'm2',
      quantity: 100,
      baselineUnitCostZAR: 600,
      baselineTotalZAR: 60_000,
      actualCostZAR: 30_000,
      actualCashOutflowZAR: 25_000,
      commercialRetailValueZAR: 70_000,
      isSponsoredOrBarter: true,
      varianceZAR: -30_000,
      supplierOrContractor: 'Tile Direct',
      status: 'In Progress',
      milestonePhase: 'Finishes',
      retentionPercent: 10,
    },
    {
      id: 'boq-4',
      category: 'Security & Exterior',
      itemDescription: 'Perimeter retention pool holdback',
      unit: 'lump sum',
      quantity: 1,
      baselineUnitCostZAR: 20_000,
      baselineTotalZAR: 20_000,
      actualCostZAR: 20_000,
      varianceZAR: 0,
      supplierOrContractor: 'Security Solutions',
      status: 'Not Started',
      milestonePhase: 'Retention',
    },
  ];

  const sampleFlip: FlipProject = {
    id: 'flip-test-1',
    title: 'Kloof Street Heritage Redesign',
    address: '74 Kloof St, Gardens',
    city: 'Cape Town',
    purchaseDate: '2026-03-01',
    purchasePriceZAR: 2_000_000,
    acquisitionCostsZAR: 160_000,
    baselineRenovationBudgetZAR: 250_000,
    estimatedDurationMonths: 6,
    monthlyHoldingCostZAR: 15_000,
    targetExitPriceZAR: 3_200_000,
    exitCommissionPercent: 5.75,
    targetCompletionDate: '2026-09-01',
    currentPhase: 'Finishes & Tiling',
    linkedFundingIds: ['fund-1'],
    status: 'Active',
    taxEntityType: 'Company (27%)',
    municipalClearance: {
      sec118ArrearsZAR: 12_000,
      advanceCouncilDepositZAR: 24_000,
      rccStatus: 'Certificate Issued',
    },
    drawSchedule: {
      depositPaid: true,
      firstFixApproved: true,
      finishesApproved: false,
      retentionReleased: false,
    },
    boq: sampleBOQ,
  };

  describe('calculateFlipFinancials', () => {
    it('calculates comprehensive active flip financial metrics accurately', () => {
      const fin = calculateFlipFinancials(sampleFlip);

      // BOQ totals:
      // baseline = 40,000 + 80,000 + 60,000 + 20,000 = 200,000
      expect(fin.totalBOQBaselineZAR).toBe(200_000);
      // effective actual (honoring boq-3 sponsored actualCashOutflowZAR = 25,000): 45k + 75k + 25k + 20k = 165,000
      expect(fin.totalBOQActualZAR).toBe(165_000);
      expect(fin.totalBOQVarianceZAR).toBe(-35_000); // 165k - 200k
      expect(fin.effectiveRenoCostZAR).toBe(165_000);

      // Holding costs: 6 months * 15,000 = 90,000
      expect(fin.flipHoldingMonths).toBe(6);
      expect(fin.totalHoldingCostZAR).toBe(90_000);

      // Cost basis: 2,000,000 (purchase) + 160,000 (acquisition) + 165,000 (reno) = 2,325,000
      expect(fin.totalCostBasisZAR).toBe(2_325_000);

      // Municipal clearance: 12,000 + 24,000 = 36,000
      expect(fin.sec118ArrearsZAR).toBe(12_000);
      expect(fin.advanceCouncilDepositZAR).toBe(24_000);
      expect(fin.totalMunicipalClearanceOutlayZAR).toBe(36_000);
      expect(fin.rccStatus).toBe('Certificate Issued');
      expect(fin.isRccDisputed).toBe(false);

      // Exit commission: 3,200,000 * 5.75% = 184,000
      expect(fin.exitCommissionZAR).toBe(184_000);

      // All-in cost: 2,325,000 + 90,000 + 36,000 + 184,000 = 2,635,000
      expect(fin.totalAllInCostZAR).toBe(2_635_000);

      // Projected net profit: 3,200,000 - 2,635,000 = 565,000
      expect(fin.projectedNetProfitZAR).toBe(565_000);
      // ROI: (565,000 / 2,635,000) * 100 = ~21.44%
      expect(fin.projectedRoiPercent).toBeCloseTo((565_000 / 2_635_000) * 100, 2);

      // Tax calculations: Company 27%
      expect(fin.effectiveTaxRatePercent).toBe(27);
      expect(fin.estimatedTaxProvisionZAR).toBe(Math.round(565_000 * 0.27)); // 152,550
      expect(fin.netProfitAfterTaxZAR).toBe(565_000 - 152_550); // 412,450
      expect(fin.afterTaxRoiPercent).toBeCloseTo((412_450 / 2_635_000) * 100, 2);
    });

    it('handles sponsor barter dual accounting accurately', () => {
      const fin = calculateFlipFinancials(sampleFlip);

      expect(fin.totalSponsorItemsCount).toBe(1);
      expect(fin.sponsorRetailTotalZAR).toBe(70_000);
      expect(fin.sponsorCashTotalZAR).toBe(25_000);
      expect(fin.totalSponsorSavingsZAR).toBe(45_000); // 70k - 25k
      // Retail BOQ: 45k + 75k + 70k (sponsored retail) + 20k = 210,000
      expect(fin.totalRetailBOQZAR).toBe(210_000);
      expect(fin.totalActualCashBOQZAR).toBe(165_000);
    });

    it('aggregates milestone drawdown allocations and retention pool', () => {
      const fin = calculateFlipFinancials(sampleFlip);

      // Deposit: boq-1 = 45,000
      expect(fin.milestoneDraws.deposit).toBe(45_000);
      // First Fix: boq-2 = 75,000
      expect(fin.milestoneDraws.firstFix).toBe(75_000);
      // Finishes: boq-3 (sponsored cash outflow) = 25,000
      expect(fin.milestoneDraws.finishes).toBe(25_000);
      // Retention phase trade sum: boq-4 = 20,000
      expect(fin.milestoneDraws.retention).toBe(20_000);

      // Unified retention held (strictly In Progress & Completed items * retentionPercent):
      // boq-2 (10% of 75k = 7,500) + boq-3 (10% of 25k = 2,500) = 10,000 (boq-4 Not Started excluded)
      expect(fin.totalRetentionHeldZAR).toBe(10_000);
      expect(fin.retentionHeldPercent).toBe(Number(((10_000 / 165_000) * 100).toFixed(1)));
    });

    it('falls back to baselineRenovationBudgetZAR when BOQ is empty', () => {
      const flipNoBoq: FlipProject = {
        ...sampleFlip,
        boq: [],
        baselineRenovationBudgetZAR: 300_000,
      };
      const fin = calculateFlipFinancials(flipNoBoq);

      expect(fin.totalBOQActualZAR).toBe(0);
      expect(fin.effectiveRenoCostZAR).toBe(300_000);
      expect(fin.totalCostBasisZAR).toBe(2_000_000 + 160_000 + 300_000);
    });

    it('applies Individual 45% and Pre-Tax 0% tax modes', () => {
      const individualFlip: FlipProject = {
        ...sampleFlip,
        taxEntityType: 'Individual (45%)',
      };
      const finInd = calculateFlipFinancials(individualFlip);
      expect(finInd.effectiveTaxRatePercent).toBe(45);
      expect(finInd.estimatedTaxProvisionZAR).toBe(Math.round(565_000 * 0.45));

      const preTaxFlip: FlipProject = {
        ...sampleFlip,
        taxEntityType: 'Pre-Tax',
      };
      const finPre = calculateFlipFinancials(preTaxFlip);
      expect(finPre.effectiveTaxRatePercent).toBe(0);
      expect(finPre.estimatedTaxProvisionZAR).toBe(0);
      expect(finPre.netProfitAfterTaxZAR).toBe(565_000);
    });

    it('floors tax provision to 0 when flip is projected at a net loss', () => {
      const lossFlip: FlipProject = {
        ...sampleFlip,
        targetExitPriceZAR: 2_000_000, // Below totalAllInCostZAR (2.64m)
      };
      const fin = calculateFlipFinancials(lossFlip);
      expect(fin.projectedNetProfitZAR).toBeLessThan(0);
      expect(fin.estimatedTaxProvisionZAR).toBe(0);
    });

    it('detects disputed RCC status correctly', () => {
      const disputedFlip: FlipProject = {
        ...sampleFlip,
        municipalClearance: {
          sec118ArrearsZAR: 50_000,
          advanceCouncilDepositZAR: 20_000,
          rccStatus: 'Disputed',
        },
      };
      const fin = calculateFlipFinancials(disputedFlip);
      expect(fin.isRccDisputed).toBe(true);
      expect(fin.rccStatus).toBe('Disputed');
    });

    it('handles undefined or null flip input returning zero-state', () => {
      const finNull = calculateFlipFinancials(null);
      expect(finNull.totalCostBasisZAR).toBe(0);
      expect(finNull.totalAllInCostZAR).toBe(0);
      expect(finNull.projectedNetProfitZAR).toBe(0);
      expect(finNull.milestoneDraws.deposit).toBe(0);
    });

    it('deducts default R5,200 bond cancellation fee when flip has an active interim bond', () => {
      const bondedFlip: FlipProject = {
        ...sampleFlip,
        monthlyBondPaymentZAR: 9_500,
      };
      const unbondedFin = calculateFlipFinancials(sampleFlip);
      const bondedFin = calculateFlipFinancials(bondedFlip);

      expect(bondedFin.bondCancellationFeeZAR).toBe(5_200);
      expect(bondedFin.earlyPenaltyZAR).toBe(0);
      expect(bondedFin.totalExitLegalCostZAR).toBe(5_200);
      expect(bondedFin.totalAllInCostZAR).toBe(unbondedFin.totalAllInCostZAR + 5_200);
      expect(bondedFin.projectedNetProfitZAR).toBe(unbondedFin.projectedNetProfitZAR - 5_200);
    });

    it('applies 3 months interim bond penalty when earlyTerminationNoticeGiven is false', () => {
      const noNoticeFlip: FlipProject = {
        ...sampleFlip,
        monthlyBondPaymentZAR: 10_000,
        earlyTerminationNoticeGiven: false,
      };
      const fin = calculateFlipFinancials(noNoticeFlip);

      expect(fin.bondCancellationFeeZAR).toBe(5_200);
      expect(fin.earlyPenaltyZAR).toBe(30_000); // 3 * 10,000
      expect(fin.totalExitLegalCostZAR).toBe(35_200);
    });

    it('preserves strict zero-override for bond cancellation fee', () => {
      const zeroFeeFlip: FlipProject = {
        ...sampleFlip,
        monthlyBondPaymentZAR: 9_500,
        bondCancellationFeeZAR: 0,
      };
      const fin = calculateFlipFinancials(zeroFeeFlip);

      expect(fin.bondCancellationFeeZAR).toBe(0);
      expect(fin.totalExitLegalCostZAR).toBe(0);
    });

    it('zeroes out exit commission, bond cancellation fees, early termination penalties, and SARS flip tax when projectStrategy is build_to_rent and computes per-unit build economics', () => {
      const buildToRentFlip: FlipProject = {
        ...sampleFlip,
        projectStrategy: 'build_to_rent',
        numberOfUnits: 8,
        monthlyBondPaymentZAR: 10_000,
        earlyTerminationNoticeGiven: false,
      };
      const fin = calculateFlipFinancials(buildToRentFlip);

      expect(fin.isBuildToRent).toBe(true);
      expect(fin.exitCommissionPercent).toBe(0);
      expect(fin.exitCommissionZAR).toBe(0);
      expect(fin.bondCancellationFeeZAR).toBe(0);
      expect(fin.earlyPenaltyZAR).toBe(0);
      expect(fin.totalExitLegalCostZAR).toBe(0);
      expect(fin.effectiveTaxRatePercent).toBe(0);
      expect(fin.estimatedTaxProvisionZAR).toBe(0);

      // Total All-In Cost for build_to_rent: 2,325,000 (cost basis) + 90,000 (holding) + 36,000 (municipal) = 2,451,000
      expect(fin.totalAllInCostZAR).toBe(2_451_000);
      // Post-Build Equity Created: 3,200,000 - 2,451,000 = 749,000
      expect(fin.projectedNetProfitZAR).toBe(749_000);
      expect(fin.netProfitAfterTaxZAR).toBe(749_000);

      // Unit economics across 8 units:
      expect(fin.numberOfUnits).toBe(8);
      expect(fin.rehabCostPerUnitZAR).toBe(Math.round(165_000 / 8)); // 20,625
      expect(fin.allInCostPerUnitZAR).toBe(Math.round(2_451_000 / 8)); // 306,375
    });
  });

  describe('calculateFundingCampaignSummary', () => {
    const linkedFunding: FundingSource[] = [
      {
        id: 'fund-1',
        lenderName: 'Meyer Trust',
        entityOrContact: 'Johan Meyer',
        emailPhone: 'johan@meyer.co.za',
        fundingType: 'Private Lender',
        capitalAmountZAR: 1_200_000,
        disbursementDate: '2026-03-01',
        maturityDate: '2026-09-01',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 14.0,
        paymentSchedule: 'Monthly Interest',
        totalRepaidZAR: 0,
        status: 'Active',
      },
      {
        id: 'fund-2',
        lenderName: 'Syndicate Tranche B',
        entityOrContact: 'Kramer Capital',
        emailPhone: 'david@kramer.co.za',
        fundingType: 'Private Lender',
        capitalAmountZAR: 400_000,
        disbursementDate: '2026-03-15',
        maturityDate: '2026-09-15',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 15.0,
        paymentSchedule: 'At Exit (Maturity)',
        totalRepaidZAR: 0,
        status: 'Active',
      },
    ];

    it('computes funding progress using explicit flip overrides', () => {
      const flipWithFunding: FlipProject = {
        ...sampleFlip,
        fundingRequiredZAR: 2_000_000,
        capitalRaisedZAR: 1_600_000,
      };

      const summary = calculateFundingCampaignSummary(flipWithFunding, linkedFunding, 2_330_000);
      expect(summary.totalCapitalSecuredZAR).toBe(1_600_000); // 1.2m + 400k
      expect(summary.fundingRequiredZAR).toBe(2_000_000);
      expect(summary.capitalRaisedZAR).toBe(1_600_000);
      expect(summary.capitalRemainingZAR).toBe(400_000);
      expect(summary.fundingProgressPercent).toBe(80);
      expect(summary.isFullyFunded).toBe(false);
    });

    it('defaults required funding to 70% of cost basis when not explicitly specified', () => {
      const flipDefaultFunding: FlipProject = {
        ...sampleFlip,
        fundingRequiredZAR: undefined,
        capitalRaisedZAR: undefined,
      };
      const totalCostBasis = 2_000_000;
      // 70% of 2,000,000 = 1,400,000
      const summary = calculateFundingCampaignSummary(flipDefaultFunding, linkedFunding, totalCostBasis);

      expect(summary.fundingRequiredZAR).toBe(1_400_000);
      expect(summary.capitalRaisedZAR).toBe(1_600_000); // from linkedFunding (1.2m + 400k)
      expect(summary.capitalRemainingZAR).toBe(0);
      expect(summary.fundingProgressPercent).toBe(100);
      expect(summary.isFullyFunded).toBe(true);
    });

    it('handles 0 funding required without division by zero', () => {
      const flipZeroFunding: FlipProject = {
        ...sampleFlip,
        fundingRequiredZAR: 0,
        capitalRaisedZAR: 0,
      };
      const summary = calculateFundingCampaignSummary(flipZeroFunding, [], 0);
      expect(summary.fundingProgressPercent).toBe(0);
      expect(summary.isFullyFunded).toBe(true);
    });
  });

  describe('calculateArchivedFlipFinancials', () => {
    it('calculates realized sale metrics for a standard Sold flip', () => {
      const soldFlip: FlipProject = {
        ...sampleFlip,
        status: 'Completed',
        exitStrategy: 'Sold',
        actualSalePriceZAR: 3_300_000,
        exitCommissionPercent: 5.0,
      };

      const arch = calculateArchivedFlipFinancials(soldFlip);

      // BOQ effective actual (honoring boq-3 sponsored actualCashOutflowZAR = 25,000) = 165,000
      // Cost basis = 2,000,000 + 160,000 + 165,000 = 2,325,000
      // Holding = 6 * 15,000 = 90,000
      // Sec118 = 12,000 + 24,000 = 36,000
      // Exit commission = 3,300,000 * 5% = 165,000
      // Full cost basis = 2,325,000 + 90,000 + 36,000 + 165,000 = 2,616,000
      expect(arch.fullCostBasisZAR).toBe(2_616_000);
      expect(arch.realizedSalePriceZAR).toBe(3_300_000);
      expect(arch.realizedNetProfitZAR).toBe(3_300_000 - 2_616_000); // 684,000
      expect(arch.realizedRoiPercent).toBeCloseTo((684_000 / 2_616_000) * 100, 2);
    });

    it('calculates BRRRR converted flip metrics with 0 exit commission and equity created', () => {
      const brrrrFlip: FlipProject = {
        ...sampleFlip,
        status: 'Completed',
        exitStrategy: 'BRRRR',
        targetExitPriceZAR: 3_500_000, // Appraised market valuation
        actualSalePriceZAR: undefined,
      };

      const arch = calculateArchivedFlipFinancials(brrrrFlip);

      // Full cost basis with 0 commission for BRRRR:
      // Cost basis (2,325,000) + Holding (90,000) + Sec118 (36,000) + 0 commission = 2,451,000
      expect(arch.fullCostBasisZAR).toBe(2_451_000);
      expect(arch.brrrrTargetValuationZAR).toBe(3_500_000);
      // Equity created: 3,500,000 - 2,451,000 = 1,049,000
      expect(arch.brrrrEquityCreatedZAR).toBe(1_049_000);
    });

    it('includes bond cancellation fee and 90-day early penalty in fullCostBasis for a bonded Sold flip (preventing profit jump)', () => {
      const bondedSoldFlip: FlipProject = {
        ...sampleFlip,
        status: 'Completed',
        exitStrategy: 'Sold',
        actualSalePriceZAR: 3_300_000,
        exitCommissionPercent: 5.0,
        monthlyBondPaymentZAR: 10_000,
        earlyTerminationNoticeGiven: false,
      };

      const arch = calculateArchivedFlipFinancials(bondedSoldFlip);

      // Exit commission = 165,000
      // Bond cancellation = 5,200
      // Early penalty = 3 * 10,000 = 30,000
      // Total exit legal = 35,200
      // Full cost basis = 2,616,000 (unbonded) + 35,200 = 2,651,200
      expect(arch.bondCancellationFeeZAR).toBe(5_200);
      expect(arch.earlyTerminationPenaltyZAR).toBe(30_000);
      expect(arch.exitLegalCostsZAR).toBe(35_200);
      expect(arch.fullCostBasisZAR).toBe(2_651_200);
      expect(arch.realizedNetProfitZAR).toBe(3_300_000 - 2_651_200);
    });

    it('applies bond cancellation fee on bonded BRRRR flip while keeping exit commission at 0', () => {
      const bondedBrrrrFlip: FlipProject = {
        ...sampleFlip,
        status: 'Completed',
        exitStrategy: 'BRRRR',
        targetExitPriceZAR: 3_500_000,
        monthlyBondPaymentZAR: 8_000,
      };

      const arch = calculateArchivedFlipFinancials(bondedBrrrrFlip);

      // Unbonded BRRRR full cost basis = 2,451,000
      // Bond cancellation = 5,200
      // Bonded full cost basis = 2,451,000 + 5,200 = 2,456,200
      expect(arch.bondCancellationFeeZAR).toBe(5_200);
      expect(arch.earlyTerminationPenaltyZAR).toBe(0);
      expect(arch.exitLegalCostsZAR).toBe(5_200);
      expect(arch.fullCostBasisZAR).toBe(2_456_200);
      expect(arch.brrrrEquityCreatedZAR).toBe(3_500_000 - 2_456_200); // 1,043,800
    });

    it('preserves strict zero-override for bond cancellation fee on archived flip', () => {
      const zeroFeeArchivedFlip: FlipProject = {
        ...sampleFlip,
        status: 'Completed',
        exitStrategy: 'Sold',
        actualSalePriceZAR: 3_300_000,
        exitCommissionPercent: 5.0,
        monthlyBondPaymentZAR: 10_000,
        bondCancellationFeeZAR: 0,
      };

      const arch = calculateArchivedFlipFinancials(zeroFeeArchivedFlip);

      expect(arch.bondCancellationFeeZAR).toBe(0);
      expect(arch.exitLegalCostsZAR).toBe(0);
      expect(arch.fullCostBasisZAR).toBe(2_616_000);
    });

    it('respects custom bank quote override for early termination penalty on archived flip', () => {
      const customPenaltyArchivedFlip: FlipProject = {
        ...sampleFlip,
        status: 'Completed',
        exitStrategy: 'Sold',
        actualSalePriceZAR: 3_300_000,
        exitCommissionPercent: 5.0,
        monthlyBondPaymentZAR: 10_000,
        earlyTerminationNoticeGiven: false,
        earlyTerminationPenaltyZAR: 12_500,
      };

      const arch = calculateArchivedFlipFinancials(customPenaltyArchivedFlip);

      expect(arch.bondCancellationFeeZAR).toBe(5_200);
      expect(arch.earlyTerminationPenaltyZAR).toBe(12_500);
      expect(arch.exitLegalCostsZAR).toBe(17_700);
      expect(arch.fullCostBasisZAR).toBe(2_616_000 + 17_700);
    });

    it('handles null or undefined flip safely in calculateArchivedFlipFinancials', () => {
      const archNull = calculateArchivedFlipFinancials(null);
      expect(archNull.fullCostBasisZAR).toBe(0);
      expect(archNull.realizedSalePriceZAR).toBe(0);
      expect(archNull.realizedNetProfitZAR).toBe(0);
      expect(archNull.realizedRoiPercent).toBe(0);
    });
  });

  describe('calculateMilestonePhaseTargets', () => {
    it('computes 20%/30%/30%/20% milestone drawdown gates from baseline budget', () => {
      // 250,000 budget:
      // Deposit (20%): 50,000
      // First Fix (30%): 75,000
      // Finishes (30%): 75,000
      // Retention (20%): 50,000
      const targets = calculateMilestonePhaseTargets(250_000);
      expect(targets.deposit).toBe(50_000);
      expect(targets.firstFix).toBe(75_000);
      expect(targets.finishes).toBe(75_000);
      expect(targets.retention).toBe(50_000);
    });

    it('handles 0 or negative baseline budget safely', () => {
      const targetsZero = calculateMilestonePhaseTargets(0);
      expect(targetsZero.deposit).toBe(0);
      expect(targetsZero.firstFix).toBe(0);
      expect(targetsZero.finishes).toBe(0);
      expect(targetsZero.retention).toBe(0);

      const targetsNeg = calculateMilestonePhaseTargets(-100_000);
      expect(targetsNeg.deposit).toBe(0);
      expect(targetsNeg.firstFix).toBe(0);
      expect(targetsNeg.finishes).toBe(0);
      expect(targetsNeg.retention).toBe(0);
    });

    it('integrates milestoneTargets into calculateFlipFinancials', () => {
      const fin = calculateFlipFinancials(sampleFlip);
      expect(fin.milestoneTargets).toBeDefined();
      expect(fin.milestoneTargets.deposit).toBe(Math.round(sampleFlip.baselineRenovationBudgetZAR * 0.20));
      expect(fin.milestoneTargets.firstFix).toBe(Math.round(sampleFlip.baselineRenovationBudgetZAR * 0.30));
      expect(fin.milestoneTargets.finishes).toBe(Math.round(sampleFlip.baselineRenovationBudgetZAR * 0.30));
      expect(fin.milestoneTargets.retention).toBe(Math.round(sampleFlip.baselineRenovationBudgetZAR * 0.20));
    });

    it('handles undefined linked funding in calculateFundingCampaignSummary safely', () => {
      const summary = calculateFundingCampaignSummary(sampleFlip, undefined as any, 2_000_000);
      expect(summary.totalCapitalSecuredZAR).toBe(0);
      expect(summary.fundingRequiredZAR).toBeGreaterThan(0);
    });
  });

  describe('calculateRingFencedWorkingCapital', () => {
    it('aggregates advance council deposits, retentions on completed/in-progress items, and pending draws on in-progress items', () => {
      const flip1: FlipProject = {
        ...sampleFlip,
        municipalClearance: {
          advanceCouncilDepositZAR: 30_000,
          sec118ArrearsZAR: 20_000,
          rccStatus: 'Certificate Issued',
        },
        drawSchedule: {
          depositPaid: true,
          firstFixApproved: true,
          finishesApproved: true,
          retentionReleased: false,
        },
        boq: [
          {
            id: 'b-1',
            itemDescription: 'Plumbing',
            category: 'Plumbing & Wet Works',
            unit: 'sum',
            quantity: 1,
            baselineUnitCostZAR: 100_000,
            baselineTotalZAR: 100_000,
            actualCostZAR: 100_000,
            varianceZAR: 0,
            supplierOrContractor: 'Plumbers',
            status: 'Completed',
            retentionPercent: 10, // 10k retention
          },
          {
            id: 'b-2',
            itemDescription: 'Kitchen',
            category: 'Kitchen & Cabinetry',
            unit: 'sum',
            quantity: 1,
            baselineUnitCostZAR: 200_000,
            baselineTotalZAR: 200_000,
            actualCostZAR: 200_000,
            varianceZAR: 0,
            supplierOrContractor: 'Joiners',
            status: 'In Progress',
            retentionPercent: 10, // 20k retention + 180k pending draw
          },
        ],
      };

      // Certificate Issued releases the already-paid 30k advance council deposit;
      // Retentions = 10k + 20k = 30k, Pending draws = 180k -> Total = 210,000
      const ringFenced = calculateRingFencedWorkingCapital([flip1]);
      expect(ringFenced).toBe(210_000);
    });

    it('excludes retentions when retentionReleased is true on drawSchedule', () => {
      const flipReleased: FlipProject = {
        ...sampleFlip,
        municipalClearance: {
          advanceCouncilDepositZAR: 30_000,
          sec118ArrearsZAR: 0,
          rccStatus: 'Certificate Issued',
        },
        drawSchedule: {
          depositPaid: true,
          firstFixApproved: true,
          finishesApproved: true,
          retentionReleased: true,
        },
        boq: [
          {
            id: 'b-2',
            itemDescription: 'Kitchen',
            category: 'Kitchen & Cabinetry',
            unit: 'sum',
            quantity: 1,
            baselineUnitCostZAR: 200_000,
            baselineTotalZAR: 200_000,
            actualCostZAR: 200_000,
            varianceZAR: 0,
            supplierOrContractor: 'Joiners',
            status: 'In Progress',
            retentionPercent: 10, // 20k retention excluded, only 180k pending draw remains
          },
        ],
      };

      // Certificate Issued releases 30k council deposit; only 180k pending draw remains
      const ringFenced = calculateRingFencedWorkingCapital([flipReleased]);
      expect(ringFenced).toBe(180_000);
    });

    it('returns 0 for empty active flips array or flips without BOQ', () => {
      expect(calculateRingFencedWorkingCapital([])).toBe(0);
      expect(calculateRingFencedWorkingCapital(undefined as any)).toBe(0);
    });
  });

  describe('buildFourPhaseBoqTranches (20/30/30/20 Alignment)', () => {
    it('splits generic facility amount strictly 20/30/30/20 when no flip is linked', () => {
      const tranches = buildFourPhaseBoqTranches({
        totalAmountZAR: 500_000,
        idPrefix: 'test-tr',
      });
      expect(tranches).toHaveLength(4);
      expect(tranches.map((t) => t.amountZAR)).toEqual([100_000, 150_000, 150_000, 100_000]);
      expect(tranches.map((t) => t.linkedMilestonePhase)).toEqual([
        'Deposit',
        'First Fix / Wet Works',
        'Finishes',
        'Retention',
      ]);
      expect(tranches[0].isDisbursed).toBe(true);
      expect(tranches[1].isDisbursed).toBe(false);
    });

    it('uses actual BOQ phase sums when linked flip has phased BOQ items and syncs verifiedPhysicalProgress from drawSchedule', () => {
      const flipWithDrawSchedule: FlipProject = {
        ...sampleFlip,
        drawSchedule: {
          depositPaid: true,
          firstFixApproved: true,
          finishesApproved: false,
          retentionReleased: false,
        },
      };

      const tranches = buildFourPhaseBoqTranches({
        totalAmountZAR: 999_999,
        flip: flipWithDrawSchedule,
        idPrefix: 'boq-tr',
      });

      // Matches sampleBOQ effective cash outflow phase totals (45k, 75k, 25k sponsored outflow, 20k)
      expect(tranches.map((t) => t.amountZAR)).toEqual([45_000, 75_000, 25_000, 20_000]);
      expect(tranches.map((t) => t.verifiedPhysicalProgress)).toEqual([true, true, false, false]);
      expect(tranches.map((t) => t.isDisbursed)).toEqual([true, true, false, false]);
    });

    it('falls back to 20/30/30/20 of baselineRenovationBudgetZAR when flip BOQ is empty, and to capitalAmountZAR when budget is 0', () => {
      const emptyBoqFlip: FlipProject = {
        ...sampleFlip,
        boq: [],
        baselineRenovationBudgetZAR: 200_000,
      };
      const fromBudget = buildFourPhaseBoqTranches({
        totalAmountZAR: 500_000,
        flip: emptyBoqFlip,
      });
      expect(fromBudget.map((t) => t.amountZAR)).toEqual([40_000, 60_000, 60_000, 40_000]);

      const zeroBudgetFlip: FlipProject = {
        ...emptyBoqFlip,
        baselineRenovationBudgetZAR: 0,
      };
      const fromCapital = buildFourPhaseBoqTranches({
        totalAmountZAR: 400_000,
        flip: zeroBudgetFlip,
      });
      expect(fromCapital.map((t) => t.amountZAR)).toEqual([80_000, 120_000, 120_000, 80_000]);
    });

    it('preserves existing disbursement state and disbursedDate when rematching existing tranches', () => {
      const existing: FundingTranche[] = [
        {
          id: 'orig-1',
          name: 'Old Deposit',
          amountZAR: 50_000,
          isDisbursed: true,
          disbursedDate: '2026-06-01',
          linkedMilestonePhase: 'Deposit',
        },
        {
          id: 'orig-2',
          name: 'Old First Fix',
          amountZAR: 50_000,
          isDisbursed: false,
          linkedMilestonePhase: 'First Fix / Wet Works',
        },
      ];

      const rematched = buildFourPhaseBoqTranches({
        totalAmountZAR: 500_000,
        flip: {
          ...sampleFlip,
          drawSchedule: {
            depositPaid: false,
            firstFixApproved: true,
            finishesApproved: false,
            retentionReleased: false,
          },
        },
        existingTranches: existing,
      });

      expect(rematched[0].id).toBe('orig-1');
      expect(rematched[0].isDisbursed).toBe(true);
      expect(rematched[0].disbursedDate).toBe('2026-06-01');
      expect(rematched[1].id).toBe('orig-2');
      expect(rematched[1].isDisbursed).toBe(false);
    });
  });

  describe('getTrancheBoqSignOffStatus', () => {
    const flipWithSchedule: FlipProject = {
      ...sampleFlip,
      drawSchedule: {
        depositPaid: true,
        firstFixApproved: true,
        finishesApproved: false,
        retentionReleased: false,
      },
    };

    it('returns all 4 audit statuses comparing Flip drawSchedule against disbursement', () => {
      const signedDisbursed = getTrancheBoqSignOffStatus(
        { id: 't1', name: 'P1', amountZAR: 50_000, isDisbursed: true, linkedMilestonePhase: 'Deposit' },
        flipWithSchedule
      );
      expect(signedDisbursed.statusKey).toBe('signed_disbursed');
      expect(signedDisbursed.label).toBe('Phase 1: BOQ Signed Off ✓ • Disbursed');

      const signedReady = getTrancheBoqSignOffStatus(
        { id: 't2', name: 'P2', amountZAR: 75_000, isDisbursed: false, linkedMilestonePhase: 'First Fix / Wet Works' },
        flipWithSchedule
      );
      expect(signedReady.statusKey).toBe('signed_ready');
      expect(signedReady.label).toBe('Phase 2: BOQ Signed Off ✓ • Ready to Draw');

      const earlyDisbursed = getTrancheBoqSignOffStatus(
        { id: 't3', name: 'P3', amountZAR: 75_000, isDisbursed: true, linkedMilestonePhase: 'Finishes' },
        flipWithSchedule
      );
      expect(earlyDisbursed.statusKey).toBe('early_disbursed');
      expect(earlyDisbursed.label).toBe('Phase 3: Disbursed • Awaiting BOQ Sign-Off');

      const awaiting = getTrancheBoqSignOffStatus(
        { id: 't4', name: 'P4', amountZAR: 50_000, isDisbursed: false, linkedMilestonePhase: 'Retention' },
        flipWithSchedule
      );
      expect(awaiting.statusKey).toBe('awaiting_signoff');
      expect(awaiting.label).toBe('Phase 4: Awaiting On-Site Sign-Off');
    });

    it('honors tranche.verifiedPhysicalProgress === true as sign-off fallback', () => {
      const verifiedOverride = getTrancheBoqSignOffStatus(
        {
          id: 't3',
          name: 'P3',
          amountZAR: 75_000,
          isDisbursed: true,
          linkedMilestonePhase: 'Finishes',
          verifiedPhysicalProgress: true,
        },
        flipWithSchedule
      );
      expect(verifiedOverride.isBoqSignedOff).toBe(true);
      expect(verifiedOverride.statusKey).toBe('signed_disbursed');
    });
  });

  describe('Flips Pass 1 Regressions: Effective BOQ, Unified Retention, Sec 118 Release, Syndicate Debt & Funding Tranches', () => {
    it('getEffectiveBoqItemCostZAR treats Quoted actualCostZAR=0 as baseline while preserving 100%-sponsored actualCashOutflowZAR=0', () => {
      const quotedItem: BOQItem = {
        id: 'q-1',
        category: 'Painting & Finishes',
        itemDescription: 'Exterior paint quote',
        unit: 'lump sum',
        quantity: 1,
        baselineUnitCostZAR: 50_000,
        baselineTotalZAR: 50_000,
        actualCostZAR: 0,
        varianceZAR: -50_000,
        supplierOrContractor: 'ProCoat',
        status: 'Quoted',
      };
      const fullySponsoredItem: BOQItem = {
        id: 's-1',
        category: 'Flooring & Tiling',
        itemDescription: '100% Barter Tiles',
        unit: 'm2',
        quantity: 100,
        baselineUnitCostZAR: 500,
        baselineTotalZAR: 50_000,
        actualCostZAR: 0,
        actualCashOutflowZAR: 0,
        commercialRetailValueZAR: 65_000,
        isSponsoredOrBarter: true,
        varianceZAR: -50_000,
        supplierOrContractor: 'Tile Partner',
        status: 'Completed',
      };

      expect(getEffectiveBoqItemCostZAR(quotedItem)).toBe(50_000);
      expect(getEffectiveBoqItemCostZAR(fullySponsoredItem)).toBe(0);
    });

    it('unifies Retention Pool on Kloof Street (R 55 120 / 8.3%) matching calculateRingFencedWorkingCapital and excluding Quoted Painting', () => {
      const kloof = INITIAL_FLIPS[0];
      const fin = calculateFlipFinancials(kloof);

      // 10% of (148,000 + 91,200 + 188,000 + 124,000) = 55,120; boq-6 (Quoted Painting 70k) excluded
      expect(fin.totalRetentionHeldZAR).toBe(55_120);
      expect(fin.retentionHeldPercent).toBe(8.3);

      // Ring-fenced working capital on Kloof Street:
      // Certificate Issued releases R 26k advance council deposit;
      // 4 In Progress items sum to 551,200 -> 55,120 retention + 496,080 pending draws = 551,200
      const ringFenced = calculateRingFencedWorkingCapital([kloof]);
      expect(ringFenced).toBe(551_200);
    });

    it('releases advanceCouncilDepositZAR from ring-fenced working capital once Paid & Awaiting Certificate or Certificate Issued', () => {
      const baseNoBoq: FlipProject = {
        ...sampleFlip,
        boq: [],
        municipalClearance: {
          sec118ArrearsZAR: 15_000,
          advanceCouncilDepositZAR: 26_000,
          rccStatus: 'Pending Application',
        },
      };

      // Unpaid statuses keep R 26k ring-fenced
      expect(calculateRingFencedWorkingCapital([baseNoBoq])).toBe(26_000);
      expect(
        calculateRingFencedWorkingCapital([
          { ...baseNoBoq, municipalClearance: { ...baseNoBoq.municipalClearance!, rccStatus: 'Figures Issued' } },
        ])
      ).toBe(26_000);
      expect(
        calculateRingFencedWorkingCapital([
          { ...baseNoBoq, municipalClearance: { ...baseNoBoq.municipalClearance!, rccStatus: 'Disputed' } },
        ])
      ).toBe(26_000);

      // Paid / Issued statuses release R 26k from ring-fenced working capital while keeping it in totalAllInCostZAR
      const paidFlip: FlipProject = {
        ...baseNoBoq,
        municipalClearance: { ...baseNoBoq.municipalClearance!, rccStatus: 'Paid & Awaiting Certificate' },
      };
      const issuedFlip: FlipProject = {
        ...baseNoBoq,
        municipalClearance: { ...baseNoBoq.municipalClearance!, rccStatus: 'Certificate Issued' },
      };
      expect(calculateRingFencedWorkingCapital([paidFlip])).toBe(0);
      expect(calculateRingFencedWorkingCapital([issuedFlip])).toBe(0);
      expect(calculateFlipFinancials(issuedFlip).totalMunicipalClearanceOutlayZAR).toBe(41_000);
    });

    it('reconciles Operational Math (with custom defaultBondCancellationFeeZAR and linked disbursed syndicate debt) 1:1 with DelayMatrixModal +0d Baseline', () => {
      const kloof = INITIAL_FLIPS[0];
      const kloofFunding = INITIAL_FUNDING.filter(
        (f) => f.linkedDealId === kloof.id || (kloof.linkedFundingIds || []).includes(f.id)
      );
      const customBondCancelFee = 7_500;

      const fin = calculateFlipFinancials(kloof, customBondCancelFee, kloofFunding);
      // fund-1 has R 1.3M disbursed (Tranches 1+2) @ 14% = R 15,167/mo -> 6 mos = R 91,002
      expect(fin.syndicateDebtDrawnPrincipalZAR).toBe(1_300_000);
      expect(fin.effectiveSyndicateRatePercent).toBe(14);
      expect(fin.monthlySyndicateInterestZAR).toBe(15_167);
      expect(fin.totalSyndicateInterestZAR).toBe(91_002);
      expect(fin.bondCancellationFeeZAR).toBe(7_500);

      // Visible Operational Math equation sums to projectedNetProfitZAR to the exact rand
      const reconstructedPreTax =
        kloof.targetExitPriceZAR -
        (kloof.purchasePriceZAR + kloof.acquisitionCostsZAR) -
        fin.effectiveRenoCostZAR -
        fin.totalMunicipalClearanceOutlayZAR -
        fin.totalHoldingCostZAR -
        fin.totalSyndicateInterestZAR -
        fin.exitCommissionZAR -
        fin.totalExitLegalCostZAR;
      expect(reconstructedPreTax).toBe(fin.projectedNetProfitZAR);

      // DelayMatrixModal +0d Baseline matches calculateFlipFinancials netProfitAfterTaxZAR to the exact rand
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

      expect(matrix.baselineNetProfitZAR).toBe(fin.netProfitAfterTaxZAR);
      expect(matrix.scenarios[0].totalAllInCostZAR).toBe(fin.totalAllInCostZAR);
    });

    it('calculateFundingCampaignSummary excludes Settled/Standby, separates Committed vs Disbursed tranches, preserves 0 target, and exposes uncapped rawFundingProgressPercent', () => {
      const mixedFacilities: FundingSource[] = [
        {
          id: 'f-active-tranched',
          lenderName: 'Johan Meyer',
          entityOrContact: 'Meyer Trust',
          emailPhone: '',
          fundingType: 'Private Lender',
          capitalAmountZAR: 1_500_000,
          disbursementDate: '2026-03-01',
          maturityDate: '2027-02-28',
          returnTermsType: 'Fixed Interest',
          returnRatePercent: 14,
          paymentSchedule: 'Monthly Interest',
          totalRepaidZAR: 0,
          status: 'Active',
          tranches: [
            { id: 't1', name: 'T1', amountZAR: 900_000, isDisbursed: true },
            { id: 't2', name: 'T2', amountZAR: 400_000, isDisbursed: true },
            { id: 't3', name: 'T3', amountZAR: 200_000, isDisbursed: false },
          ],
        },
        {
          id: 'f-settled',
          lenderName: 'Old Bridge',
          entityOrContact: '',
          emailPhone: '',
          fundingType: 'Private Lender',
          capitalAmountZAR: 500_000,
          disbursementDate: '2025-01-01',
          maturityDate: '2025-12-31',
          returnTermsType: 'Fixed Interest',
          returnRatePercent: 15,
          paymentSchedule: 'At Exit (Maturity)',
          totalRepaidZAR: 500_000,
          status: 'Settled',
        },
        {
          id: 'f-standby',
          lenderName: 'Standby Line',
          entityOrContact: '',
          emailPhone: '',
          fundingType: 'Private Lender',
          capitalAmountZAR: 400_000,
          disbursementDate: '2026-01-01',
          maturityDate: '2027-01-01',
          returnTermsType: 'Fixed Interest',
          returnRatePercent: 12,
          paymentSchedule: 'At Exit (Maturity)',
          totalRepaidZAR: 0,
          status: 'Standby',
        },
      ];

      // Oversubscribed raise (R 1.5M raised vs R 1.2M required -> 125% raw, 100% capped bar)
      const oversubscribed = calculateFundingCampaignSummary(
        { ...sampleFlip, fundingRequiredZAR: 1_200_000, capitalRaisedZAR: undefined },
        mixedFacilities,
        2_000_000
      );
      expect(oversubscribed.activeFacilitiesCount).toBe(1);
      expect(oversubscribed.totalCapitalCommittedZAR).toBe(1_500_000);
      expect(oversubscribed.totalCapitalDisbursedZAR).toBe(1_300_000);
      expect(oversubscribed.totalCapitalUndrawnZAR).toBe(200_000);
      expect(oversubscribed.rawFundingProgressPercent).toBe(125);
      expect(oversubscribed.fundingProgressPercent).toBe(100);
      expect(oversubscribed.isFullyFunded).toBe(true);

      // Explicit fundingRequiredZAR = 0 (self-funded deal) stays 0 instead of falling back to 70%
      const selfFunded = calculateFundingCampaignSummary(
        { ...sampleFlip, fundingRequiredZAR: 0, capitalRaisedZAR: 0 },
        [],
        2_000_000
      );
      expect(selfFunded.fundingRequiredZAR).toBe(0);
      expect(selfFunded.isFullyFunded).toBe(true);
    });
  });

  describe('Flips Pass 2: Section 118(1A) 60-Day RCC Validity, Dynamic Municipality & Pre-Exit Cost Basis', () => {
    it('resolveMunicipalityName maps SA cities & suburbs dynamically without hardcoding CoJ', () => {
      expect(resolveMunicipalityName('Cape Town')).toBe('City of Cape Town');
      expect(resolveMunicipalityName('Pretoria')).toBe('City of Tshwane');
      expect(resolveMunicipalityName('Waterkloof, Pretoria')).toBe('City of Tshwane');
      expect(resolveMunicipalityName('Johannesburg')).toBe('City of Johannesburg');
      expect(resolveMunicipalityName('Sandton')).toBe('City of Johannesburg');
      expect(resolveMunicipalityName('Durban')).toBe('eThekwini Municipality');
      expect(resolveMunicipalityName('Umhlanga')).toBe('eThekwini Municipality');
      expect(resolveMunicipalityName('Tembisa')).toBe('City of Ekurhuleni');
      expect(resolveMunicipalityName('Gqeberha')).toBe('Nelson Mandela Bay Municipality');
      expect(resolveMunicipalityName('Stellenbosch')).toBe('Stellenbosch Municipality');
      expect(resolveMunicipalityName('')).toBe('Local Municipality');
    });

    it('evaluateRccValidity accurately classifies Valid (>14d), Expiring Soon (1-14d), Expired (<=0d), missing issue date, and non-issued statuses', () => {
      const refDate = new Date(2026, 11, 8); // 2026-12-08

      // Valid: issued 20 days ago -> 40 days remaining
      const validRes = evaluateRccValidity('Certificate Issued', '2026-11-18', refDate);
      expect(validRes.status).toBe('valid');
      expect(validRes.daysElapsed).toBe(20);
      expect(validRes.daysRemaining).toBe(40);
      expect(validRes.expiryDateStr).toBe('2027-01-17');
      expect(validRes.label).toBe('Valid • 40d left (Sec 118(1A))');

      // Expiring Soon: issued 50 days ago -> 10 days remaining
      const soonRes = evaluateRccValidity('Certificate Issued', '2026-10-19', refDate);
      expect(soonRes.status).toBe('expiring_soon');
      expect(soonRes.daysRemaining).toBe(10);
      expect(soonRes.label).toBe('Expiring Soon • 10d left');

      // Boundary: exactly 14 days left -> Expiring Soon
      const boundary14 = evaluateRccValidity('Certificate Issued', '2026-10-23', refDate);
      expect(boundary14.status).toBe('expiring_soon');
      expect(boundary14.daysRemaining).toBe(14);

      // Expired: issued 65 days ago -> -5 days remaining
      const expiredRes = evaluateRccValidity('Certificate Issued', '2026-10-04', refDate);
      expect(expiredRes.status).toBe('expired');
      expect(expiredRes.daysRemaining).toBe(-5);
      expect(expiredRes.label).toBe('Expired — Re-apply for Figures (60d limit exceeded)');

      // Boundary: exactly 60 days elapsed -> 0 days remaining -> Expired
      const boundary0 = evaluateRccValidity('Certificate Issued', '2026-10-09', refDate);
      expect(boundary0.status).toBe('expired');
      expect(boundary0.daysRemaining).toBe(0);

      // Missing issue date when Certificate Issued
      const missingRes = evaluateRccValidity('Certificate Issued', undefined, refDate);
      expect(missingRes.status).toBe('missing_issue_date');
      expect(missingRes.label).toBe('Set issue date to track 60d validity');

      // Non-issued status returns not_issued
      const pendingRes = evaluateRccValidity('Pending Application', '2026-11-18', refDate);
      expect(pendingRes.status).toBe('not_issued');
    });

    it('computes preExitCashOutlayZAR on Kloof Street excluding exit commission & exit legal paid from proceeds', () => {
      const kloof = INITIAL_FLIPS[0];
      const fin = calculateFlipFinancials(kloof);

      // Purchase (3.8M) + Legal (315k) + BOQ (663.7k) + Sec 118 (40.5k) + Holding (135k) = 4,954,200
      expect(fin.preExitCashOutlayZAR).toBe(4_954_200);
      expect(fin.totalAllInCostZAR).toBe(
        fin.preExitCashOutlayZAR + fin.exitCommissionZAR + fin.totalExitLegalCostZAR
      );
    });

    it('buildFourPhaseBoqTranches excludes R 0 sponsored/barter items via getEffectiveBoqItemCostZAR', () => {
      const flipWithSponsored: FlipProject = {
        ...INITIAL_FLIPS[0],
        boq: [
          {
            id: 'sp-1',
            category: 'Demolition & Prep',
            itemDescription: 'Cash deposit scope',
            unit: 'lump sum',
            quantity: 1,
            baselineUnitCostZAR: 50_000,
            baselineTotalZAR: 50_000,
            actualCostZAR: 50_000,
            varianceZAR: 0,
            supplierOrContractor: 'Cash Co',
            status: 'Completed',
            milestonePhase: 'Deposit',
          },
          {
            id: 'sp-2',
            category: 'Kitchen & Cabinetry',
            itemDescription: '100% Sponsored Kitchen Barter',
            unit: 'lump sum',
            quantity: 1,
            baselineUnitCostZAR: 120_000,
            baselineTotalZAR: 120_000,
            actualCostZAR: 0,
            varianceZAR: 0,
            supplierOrContractor: 'Sponsor Co',
            status: 'Completed',
            milestonePhase: 'Finishes',
            isSponsoredOrBarter: true,
            actualCashOutflowZAR: 0,
          },
          {
            id: 'sp-3',
            category: 'Plumbing & Wet Works',
            itemDescription: 'First fix quoted',
            unit: 'lump sum',
            quantity: 1,
            baselineUnitCostZAR: 80_000,
            baselineTotalZAR: 80_000,
            actualCostZAR: 0,
            varianceZAR: 0,
            supplierOrContractor: 'Plumb Co',
            status: 'Quoted',
            milestonePhase: 'First Fix / Wet Works',
          },
        ],
      };

      const tranches = buildFourPhaseBoqTranches({
        totalAmountZAR: 1_500_000,
        flip: flipWithSponsored,
      });

      const depositTranche = tranches.find((t) => t.linkedMilestonePhase === 'Deposit');
      const firstFixTranche = tranches.find((t) => t.linkedMilestonePhase === 'First Fix / Wet Works');
      const finishesTranche = tranches.find((t) => t.linkedMilestonePhase === 'Finishes');

      expect(depositTranche?.amountZAR).toBe(50_000);
      expect(firstFixTranche?.amountZAR).toBe(80_000);
      expect(finishesTranche?.amountZAR).toBe(0);
    });
  });
});
