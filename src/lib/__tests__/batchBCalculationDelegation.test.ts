import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as XLSX from 'xlsx';
import {
  INITIAL_FLIPS,
  INITIAL_FUNDING,
  INITIAL_OPPORTUNITIES,
  INITIAL_RENTALS,
  INITIAL_DEVELOPMENTS,
  INITIAL_INVESTOR_PROFILE,
} from '@/lib/store/initialData';
import {
  calculateFlipFinancials,
  getEffectiveBoqItemCostZAR,
} from '@/lib/calculations/flips';
import {
  calculateDealDscr,
  calculateDealMetrics,
  calculateRentalCashflow,
  computeOpportunityDealLiveMetrics,
  generateRentalLongTermProjection,
} from '@/lib/calculations/propertyMetrics';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import {
  formatFlipForWhatsApp,
  formatOpportunityForWhatsApp,
  formatProposalPitchForWhatsApp,
} from '@/lib/whatsappFormatter';
import { buildBOQCSV, buildRentalsCSV } from '@/lib/export/csvExport';
import {
  buildPortfolioWorkbook,
  buildDevelopmentProjectWorkbook,
  exportITR12TaxReport,
} from '@/lib/export/excelExport';
import { computePortfolioSummary } from '@/lib/store/selectors/portfolioSummarySelector';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { mapDevelopmentToProposalDeal } from '@/components/proposal/DevelopmentFeasibilitySection';
import { ManagedRentalSummaryKpis } from '@/components/rentals/ManagedRentalSummaryKpis';
import { RentalPaymentsTab } from '@/components/rentals/RentalPaymentsTab';
import { FlipBOQTable } from '@/components/flips/FlipBOQTable';
import DelayMatrixModal from '@/components/flips/DelayMatrixModal';
import type { ManagedRentalProperty } from '@/types/mandates';
import type { RentalProperty, FlipProject, FundingSource } from '@/types';

const writeFileMock = vi.fn();

vi.mock('xlsx', async () => {
  const actual = await vi.importActual<typeof import('xlsx')>('xlsx');
  return {
    ...actual,
    writeFile: (...args: unknown[]) => writeFileMock(...args),
  };
});

describe('Consolidation Batch B — SSOT Calculation Delegation', () => {
  beforeEach(() => {
    writeFileMock.mockClear();
  });

  describe('S1-01 & S1-02: Canonical Flip & Rental engines (Proposal parity)', () => {
    it('computes exact canonical profit and all-in cost for flip-1, flip-3, and flip-btr-tembisa', () => {
      const flip1 = INITIAL_FLIPS.find((f) => f.id === 'flip-1')!;
      const flip1Funding = INITIAL_FUNDING.filter(
        (fs) => fs.linkedDealId === flip1.id || (flip1.linkedFundingIds || []).includes(fs.id)
      );
      const fin1 = calculateFlipFinancials(
        flip1,
        INITIAL_INVESTOR_PROFILE.defaultBondCancellationFeeZAR ?? 5200,
        flip1Funding
      );
      expect(fin1.totalAllInCostZAR).toBe(5_375_277);
      expect(fin1.projectedNetProfitZAR).toBe(274_723);

      const flip3 = INITIAL_FLIPS.find((f) => f.id === 'flip-3')!;
      const flip3Funding = INITIAL_FUNDING.filter(
        (fs) => fs.linkedDealId === flip3.id || (flip3.linkedFundingIds || []).includes(fs.id)
      );
      const fin3 = calculateFlipFinancials(
        flip3,
        INITIAL_INVESTOR_PROFILE.defaultBondCancellationFeeZAR ?? 5200,
        flip3Funding
      );
      expect(fin3.effectiveRenoCostZAR).toBe(168_500);
      expect(fin3.projectedNetProfitZAR).toBe(516_325);

      const flipBtr = INITIAL_FLIPS.find((f) => f.id === 'flip-btr-tembisa')!;
      const finBtr = calculateFlipFinancials(
        flipBtr,
        INITIAL_INVESTOR_PROFILE.defaultBondCancellationFeeZAR ?? 5200,
        []
      );
      expect(finBtr.totalAllInCostZAR).toBe(1_040_500);
      expect(finBtr.exitCommissionZAR).toBe(0);
    });

    it('uses canonical rental debt balance and NOI for rental-1..rental-4 projections', () => {
      const expectedBonds: Record<string, number> = {
        'rental-1': 1_280_000,
        'rental-2': 940_000,
        'rental-3': 1_550_000,
        'rental-4': 520_000,
      };

      for (const [id, expectedBond] of Object.entries(expectedBonds)) {
        const rental = INITIAL_RENTALS.find((r) => r.id === id)!;
        const proj = generateRentalLongTermProjection(rental);
        expect(proj.length).toBeGreaterThanOrEqual(1);
        // Year 1 ending bond balance must be strictly below original outstanding bond balance
        expect(proj[0].outstandingBond).toBeLessThanOrEqual(expectedBond);
        expect(proj[0].outstandingBond).toBeGreaterThan(expectedBond * 0.9);
        if (id === 'rental-4') {
          expect(rental.outstandingBondBalanceZAR).toBe(520_000);
          expect(calculateRentalCashflow(rental).monthlyNOI).toBe(16_220);
        }
      }
    });
  });

  describe('S1-03: whatsappFormatter delegates to canonical engines', () => {
    it('aligns formatOpportunityForWhatsApp for opp-1 (Flip) and opp-4 (Rental) with computeOpportunityDealLiveMetrics', () => {
      const opp1 = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-1')!;
      const metrics1 = computeOpportunityDealLiveMetrics(opp1, INITIAL_INVESTOR_PROFILE);
      const wa1 = formatOpportunityForWhatsApp(opp1, INITIAL_INVESTOR_PROFILE);
      expect(metrics1.projectedFlipNetProfit).toBe(209_216);
      expect(wa1).toContain('209');
      expect(wa1).toContain('216');
      expect(wa1).toContain(`${metrics1.projectedFlipRoi.toFixed(1)}%`);

      const opp4 = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-4')!;
      const metrics4 = computeOpportunityDealLiveMetrics(opp4, INITIAL_INVESTOR_PROFILE);
      const wa4 = formatOpportunityForWhatsApp(opp4, INITIAL_INVESTOR_PROFILE);
      expect(metrics4.dscr?.toFixed(2)).toBe('1.17');
      expect(wa4).toContain('1.17x');
    });

    it('aligns formatFlipForWhatsApp with linked syndicate interest and build_to_rent zero exit commission', () => {
      const flip1 = INITIAL_FLIPS.find((f) => f.id === 'flip-1')!;
      const flip1Funding = INITIAL_FUNDING.filter(
        (fs) => fs.linkedDealId === flip1.id || (flip1.linkedFundingIds || []).includes(fs.id)
      );
      const fin1 = calculateFlipFinancials(
        flip1,
        INITIAL_INVESTOR_PROFILE.defaultBondCancellationFeeZAR ?? 5200,
        flip1Funding
      );
      const wa1 = formatFlipForWhatsApp(flip1, INITIAL_INVESTOR_PROFILE, flip1Funding);
      expect(fin1.totalSyndicateInterestZAR).toBe(91_002);
      expect(wa1).toContain('Linked Syndicate Interest:');
      expect(wa1).toContain('91');
      expect(wa1).toContain('002');
      expect(wa1).toContain('274');
      expect(wa1).toContain('723');

      const flipBtr = INITIAL_FLIPS.find((f) => f.id === 'flip-btr-tembisa')!;
      const waBtr = formatFlipForWhatsApp(flipBtr, INITIAL_INVESTOR_PROFILE, []);
      expect(waBtr).not.toContain('Exit Commission');
      expect(waBtr).toContain('040');
      expect(waBtr).toContain('500');
    });
  });

  describe('S1-04: calculateDealDscr Freehold insurance guard', () => {
    it('excludes building insurance on Sectional Title (opp-4=1.17x, opp-3=0.72x) and includes it on Freehold House', () => {
      const opp4 = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-4')!;
      const opp3 = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-3')!;
      expect(calculateDealDscr(opp4, INITIAL_INVESTOR_PROFILE).dscr?.toFixed(2)).toBe('1.17');
      expect(calculateDealDscr(opp3, INITIAL_INVESTOR_PROFILE).dscr?.toFixed(2)).toBe('0.72');

      const freehold = { ...opp4, propertyType: 'Freehold House' as const, annualInsurance: 12_000, monthlyLevies: 0 };
      const sectional = { ...opp4, propertyType: 'Sectional Title Apartment' as const, annualInsurance: 12_000, monthlyLevies: 0 };
      expect(calculateDealDscr(sectional, INITIAL_INVESTOR_PROFILE).monthlyNoi).toBe(
        calculateDealDscr(freehold, INITIAL_INVESTOR_PROFILE).monthlyNoi + 1_000
      );
    });

    it('matches Live Analyzer DSCR when loading saved opp-4 (1.17x) and opp-3 (0.72x) with Edit in Calculator fallbacks', () => {
      const loadIntoCalculator = (dealId: 'opp-4' | 'opp-3') => {
        const deal = INITIAL_OPPORTUNITIES.find((o) => o.id === dealId)!;
        const isFreehold = deal.propertyType === 'Freehold House';
        return calculateDealMetrics({
          strategy: deal.strategy ?? 'Rental',
          purchasePrice: deal.purchasePrice,
          openMarketValueZAR: deal.openMarketValueZAR,
          numberOfUnits: deal.numberOfUnits,
          floorAreaSqm: deal.floorAreaSqm,
          isVatInclusiveDeveloperSale: deal.isVatInclusiveDeveloperSale,
          estimatedRehabCost: deal.estimatedRehabCost ?? 0,
          monthlyRentalEstimate: deal.monthlyRentalEstimate ?? 0,
          monthlyLevies: isFreehold ? 0 : (deal.monthlyLevies ?? 0),
          monthlyRatesTaxes: deal.monthlyRatesTaxes ?? 0,
          annualInsurance: isFreehold ? (deal.annualInsurance ?? 0) : 0,
          managementFeePercent: deal.managementFeePercent ?? 8.0,
          agencyVatApplicable: deal.agencyVatApplicable !== false,
          vacancyRatePercent: deal.vacancyRatePercent ?? 5.0,
          monthlyMaintenanceReserveZAR: deal.monthlyMaintenanceReserveZAR ?? 0,
          monthlyPrepaidVendingFeeZAR: deal.monthlyPrepaidVendingFeeZAR ?? 0,
          monthlyCommunalServicesZAR: deal.monthlyCommunalServicesZAR ?? 0,
          tenantPlacementFeePercent: deal.tenantPlacementFeePercent ?? 0,
          annualSpvAdminAuditFeeZAR: deal.annualSpvAdminAuditFeeZAR ?? 0,
          targetExitPrice: deal.targetExitPrice ?? 0,
          holdingPeriodMonths: deal.holdingPeriodMonths ?? 6,
          loanToValuePercent: deal.bondLTV ?? deal.loanToValuePercent ?? 100,
          depositZAR: deal.depositZAR,
          bondLTV: deal.bondLTV ?? deal.loanToValuePercent ?? 100,
          interestRatePercent: deal.interestRatePercent,
          loanTermYears: deal.bondTermYears ?? deal.loanTermYears ?? 20,
          costs: deal.costs,
        });
      };

      const opp4 = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-4')!;
      const opp3 = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-3')!;

      const calc4 = loadIntoCalculator('opp-4');
      const calc3 = loadIntoCalculator('opp-3');

      expect(calc4.dscr?.toFixed(2)).toBe('1.17');
      expect(calc4.dscr).toBe(calculateDealDscr(opp4, INITIAL_INVESTOR_PROFILE).dscr);
      expect(calc4.dscr).toBe(computeOpportunityDealLiveMetrics(opp4, INITIAL_INVESTOR_PROFILE).dscr);

      expect(calc3.dscr?.toFixed(2)).toBe('0.72');
      expect(calc3.dscr).toBe(calculateDealDscr(opp3, INITIAL_INVESTOR_PROFILE).dscr);
      expect(calc3.dscr).toBe(computeOpportunityDealLiveMetrics(opp3, INITIAL_INVESTOR_PROFILE).dscr);
    });
  });

  describe('S1-06 & S1-07: ITR12 VAT exemption, BOQ effective cost & Rentals effectiveLeviesZAR', () => {
    it('preserves iGrow Rentals VAT exemption in exportITR12TaxReport', async () => {
      const igrowRental: RentalProperty = {
        ...structuredClone(INITIAL_RENTALS[0]),
        id: 'rental-igrow-test',
        title: 'iGrow VAT Exempt Test',
        managementType: 'Agency',
        agencyName: 'iGrow Rentals',
        agencyCommissionPercent: 8,
        agencyVatApplicable: true,
        monthlyAgentFeeZAR: 0,
        monthlyGrossRentZAR: 10_000,
        ancillaryIncomes: [],
        leases: [
          {
            ...structuredClone(INITIAL_RENTALS[0].leases![0]),
            id: 'lease-igrow-1',
            status: 'Occupied',
            monthlyRentZAR: 10_000,
          },
        ],
        transactions: [],
      };
      const expectedAnnualFee = calculateRentalCashflow(igrowRental).agencyCommissionZAR * 12;
      expect(expectedAnnualFee).toBe(9_600);

      await exportITR12TaxReport([igrowRental], 2027);
      const [wb] = writeFileMock.mock.calls[0] as [XLSX.WorkBook];
      const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets[wb.SheetNames[0]], {
        header: 1,
      });
      const headerIdx = rows.findIndex((r) => r.includes('Agent Commission / Management Fees'));
      const colIdx = rows[headerIdx].indexOf('Agent Commission / Management Fees');
      const dataRow = rows[headerIdx + 1];
      expect(Number(dataRow[colIdx])).toBe(9_600);
    });

    it('matches Master Workbook Sheet 4 Renovation BOQ with Sheet 3 on flip-3 and flip-btr-tembisa and emits effectiveLeviesZAR', async () => {
      const summary = computePortfolioSummary({
        rentals: INITIAL_RENTALS,
        flips: INITIAL_FLIPS,
        developments: INITIAL_DEVELOPMENTS,
        opportunities: INITIAL_OPPORTUNITIES,
        funding: INITIAL_FUNDING,
        liquidCapitalReserve: 500_000,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });
      const wb = buildPortfolioWorkbook(XLSX, {
        rentals: INITIAL_RENTALS,
        flips: INITIAL_FLIPS,
        developments: INITIAL_DEVELOPMENTS,
        opportunities: INITIAL_OPPORTUNITIES,
        funding: INITIAL_FUNDING,
        summary,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });

      const boqRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Renovation BOQ'], { header: 1 });
      const header = boqRows[0];
      const projIdx = header.indexOf('Flip Project');
      const actualIdx = header.indexOf('Actual Cost (ZAR)');

      const sumBoqForProject = (title: string) =>
        boqRows
          .slice(1)
          .filter((r) => r[projIdx] === title)
          .reduce((s, r) => s + Number(r[actualIdx] || 0), 0);

      const flip3 = INITIAL_FLIPS.find((f) => f.id === 'flip-3')!;
      const flipBtr = INITIAL_FLIPS.find((f) => f.id === 'flip-btr-tembisa')!;
      expect(sumBoqForProject(flip3.title)).toBe(168_500);
      expect(sumBoqForProject(flipBtr.title)).toBe(520_000);

      // buildBOQCSV uses getEffectiveBoqItemCostZAR
      const csv = buildBOQCSV(flip3.title, flip3.boq);
      const lines = csv.split('\r\n');
      const csvHeader = lines[0].split(',');
      const csvActualIdx = csvHeader.indexOf('Actual Cost (ZAR)');
      const csvSum = lines
        .slice(1)
        .filter(Boolean)
        .reduce((s, line) => {
          const cols = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
          return s + Number(cols[csvActualIdx] || 0);
        }, 0);
      expect(csvSum).toBe(168_500);

      // Freehold with stale monthlyLeviesZAR exports 0 levies in CSV & Excel
      const staleFreehold: RentalProperty = {
        ...structuredClone(INITIAL_RENTALS[3]),
        id: 'rental-stale-levy',
        title: 'Freehold Stale Levy Test',
        propertyType: 'Freehold House',
        monthlyLeviesZAR: 2_500,
      };
      expect(calculateRentalCashflow(staleFreehold).effectiveLeviesZAR).toBe(0);
      const rCsv = buildRentalsCSV([staleFreehold]);
      const rLines = rCsv.split('\r\n');
      const rHeader = rLines[0].split(',');
      const levyIdx = rHeader.indexOf('Monthly Levies (ZAR)');
      const rCols = rLines[1].split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
      expect(Number(rCols[levyIdx])).toBe(0);

      // Development Excel Sheet 3 uses getEffectiveBoqItemCostZAR
      const devWithUnstarted = structuredClone(INITIAL_DEVELOPMENTS[0]);
      devWithUnstarted.boqItems = [
        {
          id: 'dev-boq-1',
          category: 'Plumbing & Wet Works',
          itemDescription: 'Unstarted plumbing',
          quantity: 1,
          unit: 'sum',
          baselineUnitCostZAR: 50_000,
          baselineTotalZAR: 50_000,
          actualCostZAR: 0,
          varianceZAR: 0,
          supplierOrContractor: 'TBD',
          status: 'Not Started',
        },
      ];
      const devWb = buildDevelopmentProjectWorkbook(XLSX, devWithUnstarted);
      const sheet3Rows = XLSX.utils.sheet_to_json<(string | number)[]>(devWb.Sheets[devWb.SheetNames[2]], { header: 1 });
      const boqRow = sheet3Rows.find((r) => r.includes('Unstarted plumbing'));
      expect(boqRow).toBeDefined();
      expect(Number(boqRow![6])).toBe(getEffectiveBoqItemCostZAR(devWithUnstarted.boqItems[0]));
      expect(Number(boqRow![6])).toBe(50_000);
      expect(Number(boqRow![7])).toBe(0);
    });

    it('updates flipSlice BOQ varianceZAR using getEffectiveBoqItemCostZAR', () => {
      const state = usePortfolioStore.getState();
      const flip = state.flips[0];
      state.addBOQItem(flip.id, {
        category: 'Electrical & Lighting',
        itemDescription: 'Sponsored DB board',
        quantity: 1,
        unit: 'sum',
        baselineUnitCostZAR: 40_000,
        baselineTotalZAR: 40_000,
        actualCostZAR: 40_000,
        actualCashOutflowZAR: 0,
        isSponsoredOrBarter: true,
        varianceZAR: 0,
        supplierOrContractor: 'Sponsor Co',
        status: 'Completed',
      });
      const updatedFlip = usePortfolioStore.getState().flips.find((f) => f.id === flip.id)!;
      const added = updatedFlip.boq.find((b) => b.itemDescription === 'Sponsored DB board')!;
      expect(added.varianceZAR).toBe(-40_000);

      // Update back to baseline and clean up
      state.updateBOQItem(flip.id, added.id, { isSponsoredOrBarter: false, status: 'Not Started', actualCostZAR: 0 });
      const afterUpdate = usePortfolioStore
        .getState()
        .flips.find((f) => f.id === flip.id)!
        .boq.find((b) => b.id === added.id)!;
      expect(afterUpdate.varianceZAR).toBe(0);

      state.deleteBOQItem(flip.id, added.id);
    });
  });

  describe('S1-09: ManagedRentalSummaryKpis & RentalPaymentsTab arrears pills', () => {
    it('includes ancillaryIncomes in ManagedRentalSummaryKpis gross rent roll', () => {
      const r4 = INITIAL_RENTALS.find((r) => r.id === 'rental-4')!;
      const managed: ManagedRentalProperty = {
        id: r4.id,
        title: r4.title,
        address: r4.address,
        city: r4.city,
        province: r4.province,
        propertyType: r4.propertyType,
        numberOfUnits: r4.numberOfUnits,
        floorAreaSqm: r4.floorAreaSqm,
        leases: r4.leases || [],
        archivedLeases: r4.archivedLeases || [],
        applicants: r4.applicants || [],
        managementType: r4.managementType,
        monthlyGrossRentZAR: r4.monthlyGrossRentZAR,
        paymentRecords: r4.paymentRecords || [],
        arrearsWriteOffs: r4.arrearsWriteOffs || [],
        arrearsOpeningBalanceZAR: r4.arrearsOpeningBalanceZAR || 0,
        unpaidUtilityArrearsZAR: r4.unpaidUtilityArrearsZAR || 0,
        maintenanceHistory: r4.maintenanceHistory || [],
        status: r4.status === 'Sold' ? 'Vacant' : r4.status,
        utilityStatements: [],
        meterReadings: r4.meterReadings || [],
        meterRegistry: r4.meterRegistry || [],
        ancillaryIncomes: r4.ancillaryIncomes,
        mandate: {
          id: 'm-1',
          ownerUserId: 'u-1',
          propertyId: r4.id,
          managerUserId: 'm-user-1',
          managerEmail: 'mgr@example.com',
          accessLevel: 'full_agent',
          status: 'active',
          collectionModel: 'owner_direct',
          commissionBasis: 'collected_rent',
          commissionPercent: 8,
          fixedMonthlyFeeZAR: null,
          vatApplicable: true,
          startsAt: '2026-01-01',
          expiresAt: '2027-01-01',
          revokedAt: null,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
        statementIssuerProfile: {
          collectionModel: 'owner_direct',
          entityName: 'Owner',
          attributionLabel: 'Direct Owner',
        },
      };
      const html = renderToStaticMarkup(
        React.createElement(ManagedRentalSummaryKpis, { properties: [managed] })
      );
      // R 8,700 occupied rent + R 12,700 ancillary = R 21,400/mo
      expect(html).toMatch(/21[\s,\u00a0]400/);
    });

    it('shows live calculatePropertyArrears on RentalPaymentsTab pills when cached unpaidUtilityArrearsZAR is 0', () => {
      const r1 = structuredClone(INITIAL_RENTALS[0]);
      r1.unpaidUtilityArrearsZAR = 0;
      r1.leases = [
        {
          ...structuredClone(r1.leases![0]),
          id: 'l-a',
          unitName: 'Unit A',
          tenantName: 'Tenant A',
          monthlyRentZAR: 10_000,
          unpaidUtilityArrearsZAR: 0,
          arrearsOpeningBalanceZAR: 15_000,
        },
        {
          ...structuredClone(r1.leases![0]),
          id: 'l-b',
          unitName: 'Unit B',
          tenantName: 'Tenant B',
          monthlyRentZAR: 10_000,
          unpaidUtilityArrearsZAR: 0,
          arrearsOpeningBalanceZAR: 0,
        },
      ];
      const liveConsolidated = calculatePropertyArrears(r1).effectiveArrearsZAR;
      expect(liveConsolidated).toBeGreaterThan(0);

      const html = renderToStaticMarkup(
        React.createElement(RentalPaymentsTab, {
          property: r1,
          onOpenLogPayment: vi.fn(),
          onOpenEditPayment: vi.fn(),
          onOpenWriteOff: vi.fn(),
          onOpenStatementModal: vi.fn(),
          onUpdateOpeningBalance: vi.fn(),
          onDeletePayment: vi.fn(),
          onDeleteWriteOff: vi.fn(),
          onMarkMonthPaid: vi.fn(),
          onShowToast: vi.fn(),
        })
      );
      expect(html).toContain(`data-testid="tenant-tab-all-${r1.id}"`);
      expect(html).toContain('-R');
    });
  });

  describe('S1-05: Dashboard active rentals gross rent & Notice Given parity', () => {
    it('computes totalGrossIncomeZAR = 21,400 for rental-4 and includes Notice Given leases in occupied counts', () => {
      const r4 = INITIAL_RENTALS.find((r) => r.id === 'rental-4')!;
      expect(calculateRentalCashflow(r4).totalGrossIncomeZAR).toBe(21_400);

      const noticeRental = structuredClone(r4);
      noticeRental.leases = [
        { ...structuredClone(r4.leases![0]), id: 'ng-1', status: 'Notice Given', monthlyRentZAR: 6_500 },
        { ...structuredClone(r4.leases![0]), id: 'ng-2', status: 'Vacant', monthlyRentZAR: 3_500 },
      ];
      const activeLeases = noticeRental.leases.filter((l) => l.status !== 'Vacant');
      expect(activeLeases).toHaveLength(1);
      expect(activeLeases[0].monthlyRentZAR).toBe(6_500);
    });
  });

  describe('S1-10: Zero-swallowing ?? guards', () => {
    it('preserves 0% returnRatePercent on linked DFI funding in mapDevelopmentToProposalDeal', () => {
      const dev = structuredClone(INITIAL_DEVELOPMENTS[0]);
      const zeroRateFunding: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'fund-zero-dfi',
        linkedDealId: dev.id,
        returnRatePercent: 0,
        status: 'Active',
      };
      const mapped = mapDevelopmentToProposalDeal(dev, [zeroRateFunding]);
      expect(mapped.promisedReturnRatePercent).toBe(0);
    });

    it('preserves explicit 0 monthlyHoldingCost in formatProposalPitchForWhatsApp and formatFlipForWhatsApp', () => {
      const msg = formatProposalPitchForWhatsApp({
        deal: {
          id: 'd-zero',
          title: 'Zero Holding Test',
          address: '1 Main Rd',
          city: 'Johannesburg',
          purchasePrice: 1_000_000,
          acquisitionCosts: 50_000,
          renovationBudget: 100_000,
          targetExitPrice: 1_500_000,
          holdingDurationMonths: 6,
          monthlyHoldingCost: 0,
          monthlyBondHolding: 9_000,
          monthlyLeviesHolding: 1_500,
          monthlyRatesHolding: 800,
        },
        strategy: 'Flip',
        capitalRequested: 500_000,
        fundingOfferType: 'Fixed Interest',
        offeredRate: 12,
        securityType: '1st Bond',
      });
      expect(msg).toMatch(/R[\s\u00a0]0\/m/);

      const selfFundedFlip: FlipProject = {
        ...structuredClone(INITIAL_FLIPS[0]),
        numberOfUnits: 2,
        capitalRaisedZAR: 0,
        fundingRequiredZAR: 0,
        boq: [
          {
            id: 's1',
            category: 'Painting & Finishes',
            itemDescription: 'Fully sponsored',
            quantity: 1,
            unit: 'sum',
            baselineUnitCostZAR: 100_000,
            baselineTotalZAR: 100_000,
            actualCostZAR: 0,
            actualCashOutflowZAR: 0,
            isSponsoredOrBarter: true,
            varianceZAR: -100_000,
            supplierOrContractor: 'Sponsor',
            status: 'Completed',
          },
        ],
      };

      const boqHtml = renderToStaticMarkup(
        React.createElement(FlipBOQTable, {
          flip: selfFundedFlip,
          onOpenAddBOQ: vi.fn(),
          onUpdateBOQItem: vi.fn(),
          onDeleteBOQItem: vi.fn(),
          onExportCSV: vi.fn(),
        })
      );
      expect(boqHtml).toMatch(/R[\s\u00a0]0\s*\/\s*unit/);

      const modalHtml = renderToStaticMarkup(
        React.createElement(DelayMatrixModal, {
          isOpen: true,
          onClose: vi.fn(),
          flip: selfFundedFlip,
          totalCostBasisZAR: 2_000_000,
        })
      );
      expect(modalHtml).toContain('value="0"');
    });

    it('preserves explicit 0 fundingRequiredZAR, promisedReturnRatePercent, and interestRatePercent on opportunity promotion', () => {
      const store = usePortfolioStore.getState();
      const prevFlipIds = new Set(store.flips.map((f) => f.id));
      const prevRentalIds = new Set(store.rentals.map((r) => r.id));

      const opp = structuredClone(INITIAL_OPPORTUNITIES[0]);
      opp.id = 'opp-zero-test-batch-b';
      opp.title = 'Zero Guard Flip Test';
      opp.fundingRequiredZAR = 0;
      opp.promisedReturnRatePercent = 0;
      opp.interestRatePercent = 0;
      store.addOpportunity(opp);

      store.promoteOpportunityToFlip(opp.id);
      const promotedFlip = usePortfolioStore
        .getState()
        .flips.find((f) => !prevFlipIds.has(f.id))!;
      expect(promotedFlip).toBeDefined();
      expect(promotedFlip.fundingRequiredZAR).toBe(0);
      expect(promotedFlip.promisedReturnRatePercent).toBe(0);

      const opp2 = structuredClone(opp);
      opp2.id = 'opp-zero-rental-batch-b';
      opp2.title = 'Zero Guard Rental Test';
      store.addOpportunity(opp2);
      store.promoteOpportunityToRental(opp2.id);
      const promotedRental = usePortfolioStore
        .getState()
        .rentals.find((r) => !prevRentalIds.has(r.id))!;
      expect(promotedRental).toBeDefined();
      expect(promotedRental.bondInterestRatePercent).toBe(0);

      // Clean up
      usePortfolioStore.setState((s) => ({
        flips: s.flips.filter((f) => f.id !== promotedFlip.id),
        rentals: s.rentals.filter((r) => r.id !== promotedRental.id),
        opportunities: s.opportunities.filter((o) => o.id !== opp.id && o.id !== opp2.id),
      }));
    });
  });
});
