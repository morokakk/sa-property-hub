import { describe, it, expect, beforeEach } from 'vitest';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { computePortfolioSummary } from '@/lib/store/selectors/portfolioSummarySelector';
import {
  calculateLinkedSyndicateDebtMetrics,
  calculateArchivedFlipFinancials,
} from '@/lib/calculations/flips';
import type { DevelopmentProject, FlipProject, FundingSource } from '@/types';

describe('Developments & Buy & Flip Pass 1 — 10 P0 Regression Tests', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('P0 #1: sellDevelopmentUnit on an already Sold & Transferred unit updates metadata only without double-repaying debt or double-crediting liquid reserve', () => {
    const dev = usePortfolioStore.getState().developments.find((d) => d.id === 'dev-1')!;
    const unitToSell = dev.units!.find((u) => u.status !== 'Sold & Transferred')!;

    usePortfolioStore.getState().sellDevelopmentUnit('dev-1', unitToSell.id, 'First Buyer', 1_200_000, 'CONV-001');
    const afterFirstSale = usePortfolioStore.getState();
    const reserveAfterFirst = afterFirstSale.liquidCapitalReserve;
    const repaidAfterFirst = afterFirstSale.developments.find((d) => d.id === 'dev-1')!.developmentFacilityRepaidZAR;
    const facilityRepaidAfterFirst = afterFirstSale.funding.find((f) => f.id === dev.linkedFundingSourceId)?.totalRepaidZAR;

    // Metadata correction on already-sold unit must NOT re-run waterfall or double-credit cash
    usePortfolioStore.getState().sellDevelopmentUnit('dev-1', unitToSell.id, 'Corrected Buyer Name', 1_200_000, 'CONV-002');
    const afterMetadataEdit = usePortfolioStore.getState();
    const updatedDev = afterMetadataEdit.developments.find((d) => d.id === 'dev-1')!;
    const updatedUnit = updatedDev.units!.find((u) => u.id === unitToSell.id)!;

    expect(updatedUnit.buyerName).toBe('Corrected Buyer Name');
    expect(updatedUnit.conveyancerRef).toBe('CONV-002');
    expect(afterMetadataEdit.liquidCapitalReserve).toBe(reserveAfterFirst);
    expect(updatedDev.developmentFacilityRepaidZAR).toBe(repaidAfterFirst);
    expect(afterMetadataEdit.funding.find((f) => f.id === dev.linkedFundingSourceId)?.totalRepaidZAR).toBe(facilityRepaidAfterFirst);
  });

  it('P0 #2 & #3: graduateRetainedUnitsToRental prevents Net Equity double-deduction of residual debt, zeros vacant gross rent & agency fee, mints statementToken, and leaves tenantEmail blank', () => {
    const customDev: DevelopmentProject = {
      ...usePortfolioStore.getState().developments[1],
      id: 'dev-grad-p0',
      title: 'Graduated 5-Unit BTR Scheme',
      linkedFundingSourceId: 'fund-grad-p0',
      developmentFacilityLimitZAR: 3_000_000,
      developmentFacilityDrawnZAR: 2_000_000,
      developmentFacilityRepaidZAR: 500_000,
      units: Array.from({ length: 5 }, (_, i) => ({
        id: `u-grad-${i + 1}`,
        unitNumber: String(i + 1),
        configuration: '2 Bed 1 Bath',
        floorAreaSqm: 60,
        allocatedCostBasisZAR: 800_000,
        listPriceVatInclZAR: 1_100_000,
        estimatedMonthlyRentZAR: 9_000,
        status: 'Retained for Rental' as const,
      })),
    };
    const customFund: FundingSource = {
      id: 'fund-grad-p0',
      lenderName: 'Dev DFI',
      entityOrContact: 'Credit Ops',
      emailPhone: 'credit@dfi.co.za',
      fundingType: 'DFI / Commercial Facility',
      capitalAmountZAR: 3_000_000,
      drawnAmountZAR: 2_000_000,
      totalRepaidZAR: 500_000,
      disbursementDate: '2026-01-01',
      maturityDate: '2028-01-01',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 11.5,
      paymentSchedule: 'Monthly Interest',
      linkedDealId: 'dev-grad-p0',
      linkedDealName: 'Graduated 5-Unit BTR Scheme',
      status: 'Active',
    };

    usePortfolioStore.setState((s) => ({
      developments: [customDev, ...s.developments],
      funding: [customFund, ...s.funding],
    }));

    const summaryBefore = computePortfolioSummary(usePortfolioStore.getState());
    const newRental = usePortfolioStore.getState().graduateRetainedUnitsToRental('dev-grad-p0');
    const stateAfter = usePortfolioStore.getState();
    const summaryAfter = computePortfolioSummary(stateAfter);

    // P0 #3 checks
    expect(newRental.monthlyGrossRentZAR).toBe(0);
    expect(newRental.monthlyAgentFeeZAR).toBe(0);
    expect(newRental.leases.every((l) => Boolean(l.statementToken))).toBe(true);
    expect(newRental.leases.every((l) => l.tenantEmail === '')).toBe(true);

    // P0 #2 check: residual debt 1,500,000 transferred to rental bond must NOT be double-deducted via totalPrivateFundingLiability
    expect(newRental.outstandingBondBalanceZAR).toBe(1_500_000);
    const migratedFund = stateAfter.funding.find((f) => f.id === 'fund-grad-p0')!;
    expect(migratedFund.linkedDealId).toBe(newRental.id);
    expect(migratedFund.fundingType).toBe('Bank Bond');
    expect(summaryAfter.totalBondLiabilities - summaryBefore.totalBondLiabilities).toBe(1_500_000);
    // Private liability dropped by 1,500,000 when moved to Bank Bond, so totalFundingLiabilities changes by 0
    expect(summaryAfter.totalFundingLiabilities).toBe(summaryBefore.totalFundingLiabilities);
  });

  it('P0 #4, #7, #8: convertFlipToRental stores gross 5% Section 13sex allowance (not *0.27), includes syndicate interest, zeros vacant rent/fees, and mints statementToken', () => {
    const baseFlip = usePortfolioStore.getState().flips[0];
    const flip: FlipProject = {
      ...baseFlip,
      id: 'flip-5unit-btr',
      title: 'Five Unit BTR (Flip)',
      address: '10 Main Road',
      city: 'Johannesburg',
      propertyType: 'Sectional Title Apartment',
      numberOfUnits: 5,
      purchasePriceZAR: 2_000_000,
      acquisitionCostsZAR: 100_000,
      purchaseDate: '2026-01-01',
      targetCompletionDate: '2026-07-01',
      estimatedDurationMonths: 6,
      monthlyHoldingCostZAR: 10_000,
      monthlyBondPaymentZAR: 0,
      baselineRenovationBudgetZAR: 400_000,
      boq: [
        {
          id: 'boq-5u-1',
          category: 'Roofing & Structural',
          itemDescription: 'Full build',
          unit: 'lump sum',
          quantity: 1,
          baselineUnitCostZAR: 400_000,
          baselineTotalZAR: 400_000,
          actualCostZAR: 400_000,
          varianceZAR: 0,
          supplierOrContractor: 'BuildCo',
          status: 'Completed',
        },
      ],
      targetExitPriceZAR: 3_500_000,
      currentPhase: 'Finishes & Tiling',
      status: 'Active',
      linkedFundingIds: ['fund-5u-1'],
    };
    const fund: FundingSource = {
      id: 'fund-5u-1',
      lenderName: 'Bridge Co',
      entityOrContact: 'Rep',
      emailPhone: 'rep@bridge.co.za',
      fundingType: 'Private Lender',
      capitalAmountZAR: 600_000,
      drawnAmountZAR: 600_000,
      disbursementDate: '2026-01-01',
      maturityDate: '2026-09-01',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 12,
      paymentSchedule: 'Monthly Interest',
      linkedDealId: 'flip-5unit-btr',
      linkedDealName: flip.title,
      totalRepaidZAR: 0,
      status: 'Active',
    };

    usePortfolioStore.setState((s) => ({
      flips: [flip, ...s.flips],
      funding: [fund, ...s.funding],
    }));

    const rental = usePortfolioStore.getState().convertFlipToRental({
      flipId: 'flip-5unit-btr',
      initialGrossRentZAR: 35_000,
      marketValuationZAR: 3_500_000,
      unitsToGraduateNow: 5,
      managementType: 'Agency',
      agencyCommissionPercent: 8,
    });

    // Syndicate interest = round(600,000 * 0.12 / 12) * 6 = 36,000
    // Total cost basis = 2,000,000 + 100,000 + 400,000 + 60,000 + 36,000 = 2,596,000
    expect(rental.purchasePriceZAR).toBe(2_596_000);
    // Gross 5% of 55% = Math.round(2,596,000 * 0.55 * 0.05) = 71,390 (NOT pre-multiplied by 0.27)
    expect(rental.section13sexAnnualShieldZAR).toBe(Math.round(2_596_000 * 0.55 * 0.05));
    // All 5 units are Vacant initially -> gross rent & agency fee must be 0
    expect(rental.monthlyGrossRentZAR).toBe(0);
    expect(rental.monthlyAgentFeeZAR).toBe(0);
    expect(rental.leases.every((l) => Boolean(l.statementToken))).toBe(true);
  });

  it('P0 #5 & #6: markFlipAsCompleted is idempotent and persists exit friction; reopenFlip preserves occupied rental ledgers and reverts funding link', () => {
    const flip = usePortfolioStore.getState().flips[0];
    const startReserve = usePortfolioStore.getState().liquidCapitalReserve;

    usePortfolioStore.getState().markFlipAsCompleted(flip.id, 2_500_000, 400_000, '2026-12-01', 'Sold', {
      exitCommissionPercent: 0,
      bondCancellationFeeZAR: 0,
      earlyTerminationNoticeGiven: false,
      earlyTerminationPenaltyZAR: 15_000,
    });
    expect(usePortfolioStore.getState().liquidCapitalReserve).toBe(startReserve + 400_000);

    // Repeat completion must be a no-op
    usePortfolioStore.getState().markFlipAsCompleted(flip.id, 2_500_000, 400_000, '2026-12-01', 'Dup');
    expect(usePortfolioStore.getState().liquidCapitalReserve).toBe(startReserve + 400_000);

    const completed = usePortfolioStore.getState().flips.find((f) => f.id === flip.id)!;
    expect(completed.exitCommissionPercent).toBe(0);
    expect(completed.earlyTerminationPenaltyZAR).toBe(15_000);

    // Non-destructive reopen for BRRRR flip with an occupied unit
    const rental = usePortfolioStore.getState().convertFlipToRental({
      flipId: flip.id,
      initialGrossRentZAR: 18_000,
      marketValuationZAR: 2_600_000,
      tenantName: 'Active Tenant',
      tenantEmail: 'tenant@example.com',
      tenantPhone: '+27 82 555 0000',
    });
    const migratedFund = usePortfolioStore.getState().funding.find((f) => f.linkedDealId === rental.id);
    expect(migratedFund).toBeDefined();

    usePortfolioStore.getState().reopenFlip(flip.id);
    const stateAfterReopen = usePortfolioStore.getState();
    // Occupied rental must be preserved, NOT silently deleted
    expect(stateAfterReopen.rentals.some((r) => r.id === rental.id)).toBe(true);
    // Funding link must revert back to flip.id
    if (migratedFund) {
      expect(stateAfterReopen.funding.find((f) => f.id === migratedFund.id)?.linkedDealId).toBe(flip.id);
    }
  });

  it('P0 #9 & #10: calculateLinkedSyndicateDebtMetrics respects drawnAmountZAR, calculateArchivedFlipFinancials respects sponsored BOQ actualCashOutflowZAR === 0, and addBOQItem generates unique IDs', () => {
    const drawnFacility: FundingSource = {
      id: 'fund-drawn-only',
      lenderName: 'Dev Draw Lender',
      entityOrContact: 'Contact',
      emailPhone: 'a@b.co.za',
      fundingType: 'DFI / Commercial Facility',
      capitalAmountZAR: 2_000_000,
      drawnAmountZAR: 500_000,
      disbursementDate: '2026-01-01',
      maturityDate: '2027-01-01',
      returnTermsType: 'Fixed Interest',
      returnRatePercent: 12,
      paymentSchedule: 'Monthly Interest',
      linkedDealId: 'flip-1',
      linkedDealName: 'Test Flip',
      totalRepaidZAR: 0,
      status: 'Active',
    };
    const debt = calculateLinkedSyndicateDebtMetrics([drawnFacility]);
    expect(debt.syndicateDebtDrawnPrincipalZAR).toBe(500_000);
    expect(debt.monthlySyndicateInterestZAR).toBe(5_000);

    const baseFlip: FlipProject = {
      ...usePortfolioStore.getState().flips[0],
      status: 'Completed',
      actualSalePriceZAR: 2_600_000,
      boq: [
        {
          id: 'boq-sponsored-1',
          category: 'Kitchen & Cabinetry',
          itemDescription: '100% Sponsored Kitchen',
          unit: 'lump sum',
          quantity: 1,
          baselineUnitCostZAR: 120_000,
          baselineTotalZAR: 120_000,
          actualCostZAR: 120_000,
          varianceZAR: 0,
          supplierOrContractor: 'Sponsor Co',
          status: 'Completed',
          isSponsoredOrBarter: true,
          actualCashOutflowZAR: 0,
        },
      ],
    };
    const unsponsoredFlip: FlipProject = {
      ...baseFlip,
      boq: [{ ...baseFlip.boq[0], isSponsoredOrBarter: false, actualCashOutflowZAR: 120_000 }],
    };
    const sponsoredFin = calculateArchivedFlipFinancials(baseFlip);
    const unsponsoredFin = calculateArchivedFlipFinancials(unsponsoredFlip);
    expect(unsponsoredFin.fullCostBasisZAR - sponsoredFin.fullCostBasisZAR).toBe(120_000);

    const flipId = usePortfolioStore.getState().flips[0].id;
    const beforeCount = usePortfolioStore.getState().flips[0].boq.length;
    usePortfolioStore.getState().addBOQItem(flipId, {
      category: 'Painting & Finishes',
      itemDescription: 'Item A',
      unit: 'lump sum',
      quantity: 1,
      baselineUnitCostZAR: 1000,
      baselineTotalZAR: 1000,
      actualCostZAR: 1000,
      varianceZAR: 0,
      supplierOrContractor: 'PaintCo',
      status: 'Not Started',
    });
    usePortfolioStore.getState().addBOQItem(flipId, {
      category: 'Painting & Finishes',
      itemDescription: 'Item B',
      unit: 'lump sum',
      quantity: 1,
      baselineUnitCostZAR: 2000,
      baselineTotalZAR: 2000,
      actualCostZAR: 2000,
      varianceZAR: 0,
      supplierOrContractor: 'PaintCo',
      status: 'Not Started',
    });
    const afterBoq = usePortfolioStore.getState().flips[0].boq;
    expect(afterBoq.length).toBe(beforeCount + 2);
    const newIds = new Set(afterBoq.map((b) => b.id));
    expect(newIds.size).toBe(afterBoq.length);
  });
});
