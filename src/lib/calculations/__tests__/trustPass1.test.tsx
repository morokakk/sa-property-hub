import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import {
  calculateFlipFinancials,
  calculateArchivedFlipFinancials,
} from '@/lib/calculations/flips';
import {
  isLeaseActiveInMonth,
  calculateMonthlyLedger,
} from '@/lib/calculations/arrears';
import {
  calculatePortfolioOccupancyYtd,
  getSaTaxYearInfo,
  calculateRentalTaxProvision,
} from '@/lib/calculations/rentals';
import { exportITR12TaxReport } from '@/lib/export/excelExport';
import { RentalFinancialsTab } from '@/components/rentals/RentalFinancialsTab';
import { INITIAL_FLIPS, INITIAL_FUNDING, INITIAL_RENTALS } from '@/lib/store/initialData';
import type { FlipProject, FundingSource, RentalProperty } from '@/types';

const writeFileMock = vi.fn();

vi.mock('xlsx', async () => {
  const actual = await vi.importActual<typeof import('xlsx')>('xlsx');
  return {
    ...actual,
    writeFile: (...args: unknown[]) => writeFileMock(...args),
  };
});

describe('High-Value Trust Pass 1 — 6 Targeted Regression Tests', () => {
  beforeEach(() => {
    writeFileMock.mockClear();
  });

  it('Item 1: Analyzer BRRRR post-refi rate-shock display guard checks brrrrRefinanceLoanZAR > 0 when bondAmount is 0', () => {
    const analyzerSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/analyzer/page.tsx'),
      'utf8'
    );
    expect(analyzerSource).toContain(
      "(calculatedMetrics.bondAmount > 0 || (strategy === 'BRRRR' && (calculatedMetrics.brrrrRefinanceLoanZAR ?? 0) > 0)) && rateShockScenarios.length > 0"
    );
  });

  it('Item 2: calculateArchivedFlipFinancials includes active linked syndicate interest (reconciling 1:1 with FlipExitModal) and settled facility totalInterestPaidZAR', () => {
    const flip = structuredClone(INITIAL_FLIPS[0]);
    const linked = INITIAL_FUNDING.filter(
      (f) => f.linkedDealId === flip.id || (flip.linkedFundingIds || []).includes(f.id)
    );

    const activeFin = calculateFlipFinancials(flip, 5200, linked);
    const soldFlip: FlipProject = {
      ...flip,
      status: 'Completed',
      exitStrategy: 'Sold',
      actualSalePriceZAR: flip.targetExitPriceZAR,
      exitCommissionPercent: 0,
    };
    const archivedFin = calculateArchivedFlipFinancials(soldFlip, 5200, linked);

    expect(archivedFin.totalSyndicateInterestZAR).toBe(activeFin.totalSyndicateInterestZAR);
    expect(archivedFin.totalSyndicateInterestZAR).toBeGreaterThan(0);

    // Pre-exit outlay + syndicate interest + exit legal (0% comm) matches archived fullCostBasisZAR 1:1
    const flipExitModalCostBasis =
      activeFin.preExitCashOutlayZAR + activeFin.totalSyndicateInterestZAR + activeFin.totalExitLegalCostZAR;
    expect(archivedFin.fullCostBasisZAR).toBe(flipExitModalCostBasis);

    // Settled facility falls back to actual totalInterestPaidZAR so profit does not artificially jump after payoff
    const settledFacility: FundingSource = {
      ...linked[0],
      status: 'Settled',
      totalInterestPaidZAR: 105_000,
    };
    const archivedSettled = calculateArchivedFlipFinancials(soldFlip, 5200, [settledFacility]);
    expect(archivedSettled.totalSyndicateInterestZAR).toBe(105_000);
  });

  it('Item 3: RentalFinancialsTab renders R 0/mo and Vacant target caption for a single-unit vacant rental', () => {
    const vacantSingleRental: RentalProperty = {
      ...structuredClone(INITIAL_RENTALS[0]),
      status: 'Vacant',
      monthlyGrossRentZAR: 0,
      monthlyAgentFeeZAR: 0,
      leases: [
        {
          ...structuredClone(INITIAL_RENTALS[0].leases[0]),
          status: 'Vacant',
          monthlyRentZAR: 45_000,
        },
      ],
    };

    const taxCalc = calculateRentalTaxProvision(vacantSingleRental, -21_000, 'Company (27%)');

    const collapsedHtml = renderToStaticMarkup(
      <RentalFinancialsTab
        property={vacantSingleRental}
        calculatedCashflow={{
          agencyCommissionZAR: 0,
          netMonthlyCashflowZAR: -21_000,
          grossRentZAR: 0,
          totalGrossIncomeZAR: 0,
          ancillaryIncomeZAR: 0,
        }}
        taxCalculation={taxCalc}
        onUpdateProperty={() => {}}
        onOpenPmtCalculator={() => {}}
      />
    );
    expect(collapsedHtml).toContain('Rent R 0');

    const html = renderToStaticMarkup(
      <RentalFinancialsTab
        property={vacantSingleRental}
        calculatedCashflow={{
          agencyCommissionZAR: 0,
          netMonthlyCashflowZAR: -21_000,
          grossRentZAR: 0,
          totalGrossIncomeZAR: 0,
          ancillaryIncomeZAR: 0,
        }}
        taxCalculation={taxCalc}
        defaultWaterfallExpanded={true}
        onUpdateProperty={() => {}}
        onOpenPmtCalculator={() => {}}
      />
    );

    expect(html).toContain('R 0/mo');
    expect(html).toContain('Vacant • Target R 45');
    expect(html).not.toContain('Click to edit gross monthly rent inline');
  });

  it('Item 4: calculateMonthlyLedger splits utilities 50/50 across 1 Occupied + 1 Notice Given unit and bills R 0 in pre-lease / vacant months', () => {
    const twoUnitRental: RentalProperty = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'rental-util-split',
      utilityType: 'postpaid',
      leases: [
        {
          id: 'lease-occ',
          unitName: 'Unit 1',
          tenantName: 'Occupied Tenant',
          leaseStartDate: '2026-03-01',
          leaseEndDate: '2027-02-28',
          monthlyRentZAR: 10_000,
          depositHeldZAR: 10_000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
        {
          id: 'lease-notice',
          unitName: 'Unit 2',
          tenantName: 'Notice Tenant',
          leaseStartDate: '2026-04-01',
          leaseEndDate: '2026-06-30',
          vacationDate: '2026-06-30',
          monthlyRentZAR: 10_000,
          depositHeldZAR: 10_000,
          annualEscalationPercent: 7,
          status: 'Notice Given',
        },
      ],
      utilityStatements: [
        {
          id: 'stmt-mar',
          provider: 'City of Johannesburg',
          statementDate: '2026-03-15',
          electricityZAR: 1_200,
          waterZAR: 800,
          refuseZAR: 0,
          sewerageZAR: 0,
          totalDueZAR: 2_000,
          parsedVia: 'manual',
          createdAt: '2026-03-15T00:00:00Z',
        },
        {
          id: 'stmt-apr',
          provider: 'City of Johannesburg',
          statementDate: '2026-04-15',
          electricityZAR: 1_200,
          waterZAR: 800,
          refuseZAR: 0,
          sewerageZAR: 0,
          totalDueZAR: 2_000,
          parsedVia: 'manual',
          createdAt: '2026-04-15T00:00:00Z',
        },
      ],
      paymentRecords: [],
    };

    const unit1Ledger = calculateMonthlyLedger(twoUnitRental, '2026-04-20', { leaseId: 'lease-occ' });
    const unit2Ledger = calculateMonthlyLedger(twoUnitRental, '2026-04-20', { leaseId: 'lease-notice' });

    // April: both Unit 1 (Occupied) and Unit 2 (Notice Given) are active -> 50/50 split (R 1,000 each)
    expect(unit1Ledger.find((m) => m.month === '2026-04')?.utilitiesBilled).toBe(1_000);
    expect(unit2Ledger.find((m) => m.month === '2026-04')?.utilitiesBilled).toBe(1_000);

    // March: Unit 2 has not started yet (leaseStartDate 2026-04-01) -> Unit 2 bills R 0 utilities, Unit 1 absorbs R 2,000
    expect(unit2Ledger.find((m) => m.month === '2026-03')?.utilitiesBilled ?? 0).toBe(0);
    expect(unit1Ledger.find((m) => m.month === '2026-03')?.utilitiesBilled).toBe(2_000);
  });

  it('Item 5: Occupied leases continue periodic month-to-month past leaseEndDate (Sec 5(5)), while Notice Given stops after vacationDate', () => {
    const m2mRental: RentalProperty = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'rental-m2m',
      purchaseDate: '2025-01-01',
      leases: [
        {
          id: 'lease-m2m-occ',
          unitName: 'Unit 1',
          tenantName: 'Periodic Tenant',
          leaseStartDate: '2025-03-01',
          leaseEndDate: '2026-02-28',
          monthlyRentZAR: 12_000,
          depositHeldZAR: 12_000,
          annualEscalationPercent: 7,
          status: 'Occupied',
        },
        {
          id: 'lease-m2m-notice',
          unitName: 'Unit 2',
          tenantName: 'Departing Tenant',
          leaseStartDate: '2025-03-01',
          leaseEndDate: '2026-04-30',
          vacationDate: '2026-04-30',
          monthlyRentZAR: 10_000,
          depositHeldZAR: 10_000,
          annualEscalationPercent: 7,
          status: 'Notice Given',
        },
      ],
      paymentRecords: [],
      utilityStatements: [],
    };

    // Occupied lease remains active in 2026-05 (past 2026-02-28 leaseEndDate)
    expect(isLeaseActiveInMonth(m2mRental.leases[0], '2026-05')).toBe(true);
    // Notice Given lease is active through 2026-04, inactive in 2026-05
    expect(isLeaseActiveInMonth(m2mRental.leases[1], '2026-04')).toBe(true);
    expect(isLeaseActiveInMonth(m2mRental.leases[1], '2026-05')).toBe(false);

    const ledger = calculateMonthlyLedger(m2mRental, '2026-05-15', { leaseId: 'lease-m2m-occ' });
    expect(ledger.find((m) => m.month === '2026-05')?.baseRent).toBe(12_000);

    const occ = calculatePortfolioOccupancyYtd([m2mRental], new Date('2026-05-15'));
    // Mar, Apr, May = 3 months * 2 units = 6 unit-months; Unit 1 occupied all 3, Unit 2 occupied Mar & Apr (2) -> 5/6
    expect(occ.occupiedUnitMonths).toBe(5);
    expect(occ.totalUnitMonths).toBe(6);
  });

  it('Item 6: exportITR12TaxReport defaults to dynamic getSaTaxYearInfo().endYear and excludes Sold rentals', async () => {
    const activeRental = structuredClone(INITIAL_RENTALS[0]);
    const soldRental: RentalProperty = {
      ...structuredClone(INITIAL_RENTALS[1]),
      id: 'rental-sold-excluded',
      title: 'Sold Property Must Be Excluded',
      status: 'Sold',
    };

    const expectedYear = getSaTaxYearInfo().endYear;
    await exportITR12TaxReport([activeRental, soldRental]);

    expect(writeFileMock).toHaveBeenCalledTimes(1);
    const [workbook, filename] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    expect(filename).toBe(`sars-itr12-rental-tax-report-${expectedYear}.xlsx`);

    const ws = workbook.Sheets[`ITR12 Tax ${expectedYear}`];
    expect(ws).toBeDefined();
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
    const flatText = rows.flat().map((v) => String(v ?? '')).join(' | ');
    expect(flatText).toContain(activeRental.title);
    expect(flatText).not.toContain('Sold Property Must Be Excluded');
  });
});
