import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import { exportITR12TaxReport } from '@/lib/export/excelExport';
import { INITIAL_RENTALS } from '@/lib/store/initialData';

import type { CommissionInvoiceItem, ManagedRentalProperty } from '@/types/mandates';

const FORBIDDEN_LINE_ITEM_CODES_RE = /Code\s*421[2468]|Code\s*422[0246]/;

function makeCommissionInvoice(
  overrides: Partial<CommissionInvoiceItem> & {
    id: string;
    propertyId: string;
    billingMonth: string;
    commissionExclVatZAR: number;
    vatAmountZAR: number;
    totalCommissionInclVatZAR: number;
    status: CommissionInvoiceItem['status'];
    invoiceNumber?: string;
    paymentReference?: string | null;
    propertyTitle?: string;
    settlementDirection?: 'deducted_from_trust' | 'invoice_owner';
    vatApplicable?: boolean;
    commissionBasis?: 'collected_rent' | 'contractual_rent' | 'fixed_fee';
    collectedRentZAR?: number;
  }
): CommissionInvoiceItem {
  const {
    id,
    propertyId,
    billingMonth,
    commissionExclVatZAR,
    vatAmountZAR,
    totalCommissionInclVatZAR,
    status,
    invoiceNumber = `INV-${billingMonth.replace('-', '')}-0001`,
    paymentReference = status === 'resolved' ? 'EFT-9001' : null,
    propertyTitle = 'Delegated Unit',
    settlementDirection = 'invoice_owner',
    vatApplicable = vatAmountZAR > 0,
    commissionBasis = 'collected_rent',
    collectedRentZAR = 10_000,
    ...rest
  } = overrides;
  return {
    id,
    mandateId: 'mandate-1',
    ownerUserId: 'owner-1',
    propertyId,
    actorUserId: 'mgr-1',
    title: invoiceNumber,
    body: null,
    status,
    createdAt: `${billingMonth}-25T10:00:00Z`,
    metadata: {
      invoiceNumber,
      billingMonth,
      propertyTitle,
      commissionBasis,
      collectedRentZAR,
      commissionPercent: commissionBasis === 'fixed_fee' ? 0 : 8,
      vatApplicable,
      collectionModel: settlementDirection === 'deducted_from_trust' ? 'agency_trust' : 'owner_direct',
      commissionExclVatZAR,
      vatAmountZAR,
      totalCommissionInclVatZAR,
      netDisbursementToOwnerZAR:
        settlementDirection === 'deducted_from_trust'
          ? Math.max(0, collectedRentZAR - totalCommissionInclVatZAR)
          : collectedRentZAR,
      settlementDirection,
      paymentReference,
    },
    ...rest,
  };
}

const writeFileMock = vi.fn();

vi.mock('xlsx', async () => {
  const actual = await vi.importActual<typeof import('xlsx')>('xlsx');
  return {
    ...actual,
    writeFile: (...args: unknown[]) => writeFileMock(...args),
  };
});

describe('SARS Rental Income & Expenses Tax Excel Export', () => {
  beforeEach(() => {
    writeFileMock.mockClear();
  });

  it('uses entity-neutral Section 11(a) headers and keeps profit/loss source codes on the net line only', async () => {
    await exportITR12TaxReport([INITIAL_RENTALS[0]], 2026);

    expect(writeFileMock).toHaveBeenCalledTimes(1);
    const [workbook, filename] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];

    expect(filename).toBe('sars-itr12-rental-tax-report-2026.xlsx');
    const ws = workbook.Sheets['ITR12 Tax 2026'];
    expect(ws).toBeDefined();

    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
    expect(rows[0]).toContain('SARS RENTAL INCOME & EXPENSES TAX SCHEDULE (ITR12 / ITR14)');

    const headerRow = rows.find(
      (r) => Array.isArray(r) && r.includes('Section 11(a) Bond Interest (Deductible Expense)')
    );
    expect(headerRow).toBeDefined();
    expect(headerRow).toContain('Gross Rental Income');
    expect(headerRow).not.toContain('Gross Rent (Code 4210)');
    expect(headerRow).toContain('Section 11(a) Bond Interest (Deductible Expense)');
    expect(headerRow).toContain('Net Taxable Rental Income / Loss (Code 4210 Profit / 4211 Loss)');

    const allCells = rows.flat().map((cell) => String(cell ?? ''));
    for (const cell of allCells) {
      expect(cell).not.toMatch(FORBIDDEN_LINE_ITEM_CODES_RE);
    }
  });

  it('includes Ancillary Income, Communal Services OpEx, and Prepaid Vending Fees in ITR12/ITR14 net taxable math', async () => {
    const rental = {
      ...structuredClone(INITIAL_RENTALS[0]),
      propertyType: 'Sectional Title Apartment' as const,
      managementType: 'Self-Managed' as const,
      leases: [],
      monthlyGrossRentZAR: 10_000,
      monthlyRatesTaxesZAR: 1_000,
      monthlyLeviesZAR: 1_500,
      outstandingBondBalanceZAR: 500_000,
      bondInterestRatePercent: 10.0,
      monthlyMaintenanceReserveZAR: 500,
      monthlyCommunalServicesZAR: 800,
      monthlyPrepaidVendingFeeZAR: 150,
      section13sexAnnualShieldZAR: 10_000,
      arrearsWriteOffs: [],
      transactions: [],
      ancillaryIncomes: [
        {
          id: 'anc-1',
          type: 'parking' as const,
          tenantName: 'Parking Tenant',
          monthlyRentZAR: 1_200,
          annualEscalationPercent: 6,
          contractStartDate: '2026-01-01',
          contractEndDate: '2027-01-01',
          vatApplicable: false,
        },
      ],
    };

    await exportITR12TaxReport([rental], 2026);
    const [workbook] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    const ws = workbook.Sheets['ITR12 Tax 2026'];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1 });

    const headerIdx = rows.findIndex(
      (r) => Array.isArray(r) && r.includes('Gross Rental Income')
    );
    const headers = rows[headerIdx] as string[];
    const dataRow = rows[headerIdx + 1];
    const totalsRow = rows[headerIdx + 2];

    expect(headers).toContain('Ancillary Income');
    expect(headers).toContain('Communal Services OpEx');
    expect(headers).toContain('Prepaid Vending Fees');

    const gross = 120_000;
    const ancillary = 14_400; // 1200 * 12
    const rates = 12_000;
    const levies = 18_000;
    const bondInterest = 50_000; // 500,000 * 10%
    const repairs = 6_000;
    const communal = 9_600; // 800 * 12
    const vending = 1_800; // 150 * 12
    const sec13 = 10_000;
    const expectedDeductions = rates + levies + bondInterest + repairs + communal + vending + sec13;
    const expectedNetTaxable = gross + ancillary - expectedDeductions;

    expect(dataRow[headers.indexOf('Ancillary Income')]).toBe(ancillary);
    expect(dataRow[headers.indexOf('Communal Services OpEx')]).toBe(communal);
    expect(dataRow[headers.indexOf('Prepaid Vending Fees')]).toBe(vending);
    expect(dataRow[headers.indexOf('Total Allowable Deductions')]).toBe(expectedDeductions);
    expect(
      dataRow[headers.indexOf('Net Taxable Rental Income / Loss (Code 4210 Profit / 4211 Loss)')]
    ).toBe(expectedNetTaxable);

    expect(totalsRow[headers.indexOf('Ancillary Income')]).toBe(ancillary);
    expect(totalsRow[headers.indexOf('Communal Services OpEx')]).toBe(communal);
    expect(totalsRow[headers.indexOf('Prepaid Vending Fees')]).toBe(vending);
    expect(totalsRow[headers.indexOf('Total Allowable Deductions')]).toBe(expectedDeductions);
    expect(
      totalsRow[headers.indexOf('Net Taxable Rental Income / Loss (Code 4210 Profit / 4211 Loss)')]
    ).toBe(expectedNetTaxable);

    const allCells = rows.flat().map((cell) => String(cell ?? ''));
    for (const cell of allCells) {
      expect(cell).not.toMatch(FORBIDDEN_LINE_ITEM_CODES_RE);
    }
  });

  it('appends Managing Agency Income worksheet for FY2027 manager invoices with exact Excl. VAT vs 15% Output VAT (Issued vs Paid)', async () => {
    const managerInvoices: CommissionInvoiceItem[] = [
      makeCommissionInvoice({
        id: 'inv-paid',
        propertyId: 'prop-client-1',
        billingMonth: '2026-03', // FY2027
        status: 'resolved',
        invoiceNumber: 'INV-202603-0001',
        commissionExclVatZAR: 1000,
        vatAmountZAR: 150,
        totalCommissionInclVatZAR: 1150,
        settlementDirection: 'deducted_from_trust',
        collectedRentZAR: 12_500,
        paymentReference: 'TRUST-MAR',
      }),
      makeCommissionInvoice({
        id: 'inv-approved',
        propertyId: 'prop-client-1',
        billingMonth: '2026-04', // FY2027
        status: 'acknowledged',
        invoiceNumber: 'INV-202604-0001',
        commissionExclVatZAR: 800,
        vatAmountZAR: 120,
        totalCommissionInclVatZAR: 920,
        commissionBasis: 'contractual_rent',
        collectedRentZAR: 10_000,
      }),
      makeCommissionInvoice({
        id: 'inv-open',
        propertyId: 'prop-client-1',
        billingMonth: '2026-05', // FY2027
        status: 'open',
        invoiceNumber: 'INV-202605-0001',
        commissionExclVatZAR: 500,
        vatAmountZAR: 0,
        totalCommissionInclVatZAR: 500,
        vatApplicable: false,
        commissionBasis: 'fixed_fee',
        collectedRentZAR: 0,
      }),
      makeCommissionInvoice({
        id: 'inv-prev-fy',
        propertyId: 'prop-client-1',
        billingMonth: '2026-02', // FY2026 -> must be excluded from FY2027
        status: 'resolved',
        invoiceNumber: 'INV-202602-9999',
        commissionExclVatZAR: 2000,
        vatAmountZAR: 300,
        totalCommissionInclVatZAR: 2300,
      }),
    ];

    const managedRentals = [
      {
        id: 'prop-client-1',
        mandate: { id: 'mandate-1', ownerUserId: 'owner-1' },
        statementIssuerProfile: {
          collectionModel: 'owner_direct',
          entityName: 'Thabo Holdings (Pty) Ltd',
          attributionLabel: 'Thabo Holdings (Pty) Ltd',
        },
      },
    ] as unknown as ManagedRentalProperty[];

    await exportITR12TaxReport([INITIAL_RENTALS[0]], 2027, {
      managerCommissionInvoices: managerInvoices,
      managedRentals,
    });

    const [workbook, filename] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    expect(filename).toBe('sars-itr12-rental-tax-report-2027.xlsx');
    expect(workbook.SheetNames).toEqual(['ITR12 Tax 2027', 'Managing Agency Income']);

    const wsMgr = workbook.Sheets['Managing Agency Income'];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wsMgr, { header: 1 });
    const flatText = rows.flat().map((c) => String(c ?? '')).join(' | ');

    expect(flatText).toContain('FY2027');
    expect(flatText).toContain('Thabo Holdings (Pty) Ltd');
    expect(flatText).toContain('INV-202603-0001');
    expect(flatText).toContain('INV-202604-0001');
    expect(flatText).toContain('INV-202605-0001');
    expect(flatText).not.toContain('INV-202602-9999');

    // Issued (Accrual) totals: 1000+800+500 = 2300 excl VAT, 150+120+0 = 270 VAT, 2570 incl VAT
    const issuedRow = rows.find((r) => r[0] === 'Total Issued (Accrual / Invoice Basis)')!;
    expect(issuedRow).toEqual(['Total Issued (Accrual / Invoice Basis)', 3, 2300, 270, 2570]);

    // Paid (Cash) totals: 1000 excl VAT, 150 VAT, 1150 incl VAT
    const paidRow = rows.find((r) => r[0] === 'Paid / Settled (Cash / Payments Basis)')!;
    expect(paidRow).toEqual(['Paid / Settled (Cash / Payments Basis)', 1, 1000, 150, 1150]);

    const approvedRow = rows.find((r) => r[0] === 'Approved (Pending EFT)')!;
    expect(approvedRow).toEqual(['Approved (Pending EFT)', 1, 800, 120, 920]);

    const awaitingRow = rows.find((r) => r[0] === 'Awaiting Owner Approval')!;
    expect(awaitingRow).toEqual(['Awaiting Owner Approval', 1, 500, 0, 500]);

    const totalsRow = rows.find((r) => r[0] === 'TOTAL MANAGING AGENCY INCOME')!;
    expect(totalsRow[8]).toBe(22_500);
    expect(totalsRow[9]).toBe(2300);
    expect(totalsRow[10]).toBe(270);
    expect(totalsRow[11]).toBe(2570);

    // Ensure no forbidden SARS line-item source codes appear on Sheet 2
    for (const cell of rows.flat().map((c) => String(c ?? ''))) {
      expect(cell).not.toMatch(FORBIDDEN_LINE_ITEM_CODES_RE);
    }

    // Confirm Sheet 1 Rental Codes 4210/4211 do not mix in manager commission totals
    const ws1Rows = XLSX.utils.sheet_to_json<(string | number)[]>(workbook.Sheets['ITR12 Tax 2027'], { header: 1 });
    const ws1Flat = ws1Rows.flat().map((c) => String(c ?? '')).join(' | ');
    expect(ws1Flat).not.toContain('INV-202603-0001');
  });

  it('writes Managing Agency Income sheet even when a manager owns zero personal rental properties', async () => {
    const managerInvoices = [
      makeCommissionInvoice({
        id: 'inv-zero-own',
        propertyId: 'client-prop-1',
        billingMonth: '2026-06',
        status: 'resolved',
        commissionExclVatZAR: 1200,
        vatAmountZAR: 180,
        totalCommissionInclVatZAR: 1380,
      }),
    ];

    await exportITR12TaxReport([], 2027, {
      managerCommissionInvoices: managerInvoices,
    });

    expect(writeFileMock).toHaveBeenCalledTimes(1);
    const [workbook] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    expect(workbook.SheetNames).toEqual(['ITR12 Tax 2027', 'Managing Agency Income']);

    const wsMgr = workbook.Sheets['Managing Agency Income'];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wsMgr, { header: 1 });
    const issuedRow = rows.find((r) => r[0] === 'Total Issued (Accrual / Invoice Basis)')!;
    expect(issuedRow).toEqual(['Total Issued (Accrual / Invoice Basis)', 1, 1200, 180, 1380]);
  });

  it('omits Managing Agency Income tab when manager invoices are empty or outside the selected tax year', async () => {
    await exportITR12TaxReport([INITIAL_RENTALS[0]], 2027, {
      managerCommissionInvoices: [],
    });
    let [wb] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    expect(wb.SheetNames).toEqual(['ITR12 Tax 2027']);

    writeFileMock.mockClear();
    await exportITR12TaxReport([INITIAL_RENTALS[0]], 2027, {
      managerCommissionInvoices: [
        makeCommissionInvoice({
          id: 'inv-fy2026-only',
          propertyId: 'client-prop-1',
          billingMonth: '2026-02', // FY2026
          status: 'resolved',
          commissionExclVatZAR: 1000,
          vatAmountZAR: 150,
          totalCommissionInclVatZAR: 1150,
        }),
      ],
    });
    [wb] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    expect(wb.SheetNames).toEqual(['ITR12 Tax 2027']);
  });

  it('uses approved/paid ownerCommissionInvoices for ITR12 deductions (incl. Self-Managed) and avoids double-counting manual transactions', async () => {
    const selfManagedDelegated = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'prop-self',
      managementType: 'Self-Managed' as const,
      agencyCommissionPercent: 0,
      monthlyAgentFeeZAR: 0,
      transactions: [],
    };
    const agencyWithManualOverlap = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'prop-agency',
      managementType: 'Agency' as const,
      monthlyGrossRentZAR: 10_000,
      agencyCommissionPercent: 10,
      agencyVatApplicable: true,
      monthlyAgentFeeZAR: 0,
      transactions: [
        {
          id: 'tx-apr',
          propertyId: 'prop-agency',
          date: '2026-04-15',
          category: 'agent_commission' as const,
          amountZAR: 950,
        },
        {
          id: 'tx-prev-fy',
          propertyId: 'prop-agency',
          date: '2026-02-15', // FY2026 -> excluded when FY2027 invoices exist
          category: 'agent_commission' as const,
          amountZAR: 999,
        },
      ],
    };

    const ownerInvoices: CommissionInvoiceItem[] = [
      // prop-self: paid (1150) + approved (920) = 2070; open (500) and FY2026 (2300) excluded
      makeCommissionInvoice({
        id: 'o-self-paid',
        propertyId: 'prop-self',
        billingMonth: '2026-03',
        status: 'resolved',
        commissionExclVatZAR: 1000,
        vatAmountZAR: 150,
        totalCommissionInclVatZAR: 1150,
      }),
      makeCommissionInvoice({
        id: 'o-self-ack',
        propertyId: 'prop-self',
        billingMonth: '2026-04',
        status: 'acknowledged',
        commissionExclVatZAR: 800,
        vatAmountZAR: 120,
        totalCommissionInclVatZAR: 920,
      }),
      makeCommissionInvoice({
        id: 'o-self-open',
        propertyId: 'prop-self',
        billingMonth: '2026-05',
        status: 'open',
        commissionExclVatZAR: 500,
        vatAmountZAR: 0,
        totalCommissionInclVatZAR: 500,
      }),
      makeCommissionInvoice({
        id: 'o-self-old',
        propertyId: 'prop-self',
        billingMonth: '2026-02',
        status: 'resolved',
        commissionExclVatZAR: 2000,
        vatAmountZAR: 300,
        totalCommissionInclVatZAR: 2300,
      }),
      // prop-agency: 2026-04 overlaps manual tx (950) -> invoice suppressed; 2026-05 (1150) included; no 12-mo budget added
      makeCommissionInvoice({
        id: 'o-agency-apr',
        propertyId: 'prop-agency',
        billingMonth: '2026-04',
        status: 'acknowledged',
        commissionExclVatZAR: 1000,
        vatAmountZAR: 150,
        totalCommissionInclVatZAR: 1150,
      }),
      makeCommissionInvoice({
        id: 'o-agency-may',
        propertyId: 'prop-agency',
        billingMonth: '2026-05',
        status: 'resolved',
        commissionExclVatZAR: 1000,
        vatAmountZAR: 150,
        totalCommissionInclVatZAR: 1150,
      }),
    ];

    await exportITR12TaxReport([selfManagedDelegated, agencyWithManualOverlap], 2027, {
      ownerCommissionInvoices: ownerInvoices,
    });

    const [workbook] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    expect(workbook.SheetNames).toEqual(['ITR12 Tax 2027']);

    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(workbook.Sheets['ITR12 Tax 2027'], { header: 1 });
    const headerIdx = rows.findIndex((r) => Array.isArray(r) && r.includes('Gross Rental Income'));
    const headers = rows[headerIdx] as string[];
    const agentIdx = headers.indexOf('Agent Commission / Management Fees');

    expect(rows[headerIdx + 1][agentIdx]).toBe(2070);
    expect(rows[headerIdx + 2][agentIdx]).toBe(950 + 1150);
    expect(rows[headerIdx + 3][agentIdx]).toBe(2070 + 2100);
  });

  it('uses calculateRentalCashflow(r).grossRentZAR * 12 for multi-unit ITR12 budget fallback', async () => {
    const multiUnit = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'prop-multi-itr12',
      status: 'Partially Vacant' as const,
      monthlyGrossRentZAR: 99_999, // stale field must not override active leases sum
      transactions: [],
      leases: [
        {
          ...structuredClone(INITIAL_RENTALS[0].leases[0]),
          id: 'l-vac',
          unitName: 'Unit 1',
          monthlyRentZAR: 8_000,
          status: 'Vacant' as const,
        },
        {
          ...structuredClone(INITIAL_RENTALS[0].leases[0]),
          id: 'l-occ-1',
          unitName: 'Unit 2',
          monthlyRentZAR: 9_500,
          status: 'Occupied' as const,
        },
        {
          ...structuredClone(INITIAL_RENTALS[0].leases[0]),
          id: 'l-occ-2',
          unitName: 'Unit 3',
          monthlyRentZAR: 10_500,
          status: 'Occupied' as const,
        },
      ],
    };

    await exportITR12TaxReport([multiUnit], 2027);

    const [workbook] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(workbook.Sheets['ITR12 Tax 2027'], { header: 1 });
    const headerIdx = rows.findIndex((r) => Array.isArray(r) && r.includes('Gross Rental Income'));
    const headers = rows[headerIdx] as string[];
    const grossIdx = headers.indexOf('Gross Rental Income');

    expect(rows[headerIdx + 1][grossIdx]).toBe(240_000); // (9,500 + 10,500) * 12
  });

  it('strictly scopes transactions and bad debts to selected prior SA tax year, includes mid-FY Sold rentals pro-rated, excludes post-FY purchases, and preserves missing purchaseDate', async () => {
    const base = structuredClone(INITIAL_RENTALS[0]);

    const soldMidFy = {
      ...structuredClone(base),
      id: 'prop-sold-mid',
      title: 'Sold Mid FY2026',
      status: 'Sold' as const,
      purchaseDate: '2024-01-10',
      soldDate: '2025-08-15', // Mar..Aug 2025 = 6 months in FY2026
      leases: [],
      managementType: 'Self-Managed' as const,
      monthlyGrossRentZAR: 10_000,
      monthlyRatesTaxesZAR: 1_000,
      monthlyLeviesZAR: 500,
      monthlyMaintenanceReserveZAR: 0,
      monthlyCommunalServicesZAR: 0,
      monthlyPrepaidVendingFeeZAR: 0,
      outstandingBondBalanceZAR: 0,
      section13sexAnnualShieldZAR: 0,
      ancillaryIncomes: [],
      transactions: [
        { id: 't-in', propertyId: 'prop-sold-mid', date: '2025-05-01', category: 'rates_taxes' as const, amountZAR: 4_000 },
        { id: 't-out', propertyId: 'prop-sold-mid', date: '2026-04-01', category: 'rates_taxes' as const, amountZAR: 9_999 }, // FY2027 -> must be excluded
      ],
      arrearsWriteOffs: [
        { id: 'w-in', date: '2025-07-01', amountZAR: 1_500, reason: 'Uncollectable' as const, allocations: [{ periodMonth: '2025-06', amountZAR: 1_500 }], createdAt: '2025-07-01' },
        { id: 'w-out', date: '2026-05-01', amountZAR: 8_888, reason: 'Uncollectable' as const, allocations: [{ periodMonth: '2026-05', amountZAR: 8_888 }], createdAt: '2026-05-01' },
      ],
    };

    const postFyPurchase = {
      ...structuredClone(base),
      id: 'prop-future',
      title: 'Bought in FY2027',
      status: 'Occupied' as const,
      purchaseDate: '2026-04-01', // strictly after FY2026 end (2026-02-28)
      leases: [],
    };

    const legacyNoPurchaseDate = {
      ...structuredClone(base),
      id: 'prop-legacy',
      title: 'Legacy No PurchaseDate',
      status: 'Occupied' as const,
      purchaseDate: '',
      leases: [],
      managementType: 'Self-Managed' as const,
      monthlyGrossRentZAR: 5_000,
      monthlyRatesTaxesZAR: 0,
      monthlyLeviesZAR: 0,
      monthlyMaintenanceReserveZAR: 0,
      monthlyCommunalServicesZAR: 0,
      monthlyPrepaidVendingFeeZAR: 0,
      outstandingBondBalanceZAR: 0,
      section13sexAnnualShieldZAR: 0,
      ancillaryIncomes: [],
      transactions: [],
      arrearsWriteOffs: [],
    };

    await exportITR12TaxReport([soldMidFy, postFyPurchase, legacyNoPurchaseDate], 2026);
    const [wb] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['ITR12 Tax 2026'], { header: 1 });
    const headerIdx = rows.findIndex((r) => Array.isArray(r) && r.includes('Gross Rental Income'));
    const headers = rows[headerIdx] as string[];
    const flatTitles = rows.map((r) => String(r[0] ?? ''));

    // Post-FY purchase excluded; sold mid-FY & legacy missing purchaseDate included
    expect(flatTitles).toContain('Sold Mid FY2026');
    expect(flatTitles).toContain('Legacy No PurchaseDate');
    expect(flatTitles).not.toContain('Bought in FY2027');

    const soldRow = rows.find((r) => r[0] === 'Sold Mid FY2026')!;
    expect(soldRow[headers.indexOf('Gross Rental Income')]).toBe(60_000); // 10,000 * 6 months
    expect(soldRow[headers.indexOf('Rates & Taxes')]).toBe(4_000); // strictly FY2026 tx (ignores FY2027 9,999)
    expect(soldRow[headers.indexOf('Bad Debts Written Off')]).toBe(1_500); // strictly FY2026 allocation (ignores FY2027 8,888)

    const legacyRow = rows.find((r) => r[0] === 'Legacy No PurchaseDate')!;
    expect(legacyRow[headers.indexOf('Gross Rental Income')]).toBe(60_000); // full 12 * 5,000
  });

  it('zeros phantom budget rent on Vacant properties while preserving actual gross_rent transactions recorded earlier in the FY (P1-4)', async () => {
    const vacantNoTx = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'vac-no-tx',
      title: 'Vacant No Tx',
      status: 'Vacant' as const,
      purchaseDate: '2024-01-01',
      leases: [],
      monthlyGrossRentZAR: 15_000,
      transactions: [],
      ancillaryIncomes: [],
      arrearsWriteOffs: [],
    };
    const vacantWithTx = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'vac-with-tx',
      title: 'Vacant With Early FY Tx',
      status: 'Vacant' as const,
      purchaseDate: '2024-01-01',
      leases: [],
      monthlyGrossRentZAR: 15_000,
      transactions: [
        {
          id: 'tx-early-fy',
          propertyId: 'vac-with-tx',
          date: '2025-04-05',
          category: 'gross_rent' as const,
          amountZAR: 14_500,
        },
        {
          id: 'tx-second-fy',
          propertyId: 'vac-with-tx',
          date: '2025-05-05',
          category: 'gross_rent' as const,
          amountZAR: 14_500,
        },
      ],
      ancillaryIncomes: [],
      arrearsWriteOffs: [],
    };

    await exportITR12TaxReport([vacantNoTx, vacantWithTx], 2026);
    const [wb] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['ITR12 Tax 2026'], { header: 1 });
    const headerIdx = rows.findIndex((r) => Array.isArray(r) && r.includes('Gross Rental Income'));
    const headers = rows[headerIdx] as string[];
    const grossCol = headers.indexOf('Gross Rental Income');

    const noTxRow = rows.find((r) => r[0] === 'Vacant No Tx')!;
    expect(noTxRow[grossCol]).toBe(0);

    const withTxRow = rows.find((r) => r[0] === 'Vacant With Early FY Tx')!;
    expect(withTxRow[grossCol]).toBe(29_000);
  });
});
