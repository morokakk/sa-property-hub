import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildPortfolioWorkbook,
  exportPortfolioToExcel,
} from '@/lib/export/excelExport';
import {
  buildBOQCSV,
  buildRentalsCSV,
  buildSuppliersCSV,
  exportDevelopmentBOQCSV,
  exportFlipBOQCSV,
  exportSuppliersCSV,
} from '@/lib/export/csvExport';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_DEVELOPMENTS,
  INITIAL_OPPORTUNITIES,
  INITIAL_FUNDING,
  INITIAL_SUPPLIERS,
  INITIAL_INVESTOR_PROFILE,
} from '@/lib/store/initialData';
import { computePortfolioSummary } from '@/lib/store/selectors/portfolioSummarySelector';
import type { DevelopmentProject } from '@/types';

const writeFileMock = vi.fn();

vi.mock('xlsx', async () => {
  const actual = await vi.importActual<typeof import('xlsx')>('xlsx');
  return {
    ...actual,
    writeFile: (...args: unknown[]) => writeFileMock(...args),
  };
});

describe('Portfolio Multi-Tab Excel Workbook Export', () => {
  beforeEach(() => {
    writeFileMock.mockClear();
  });

  it('includes Developments tab, reconciles Sheet 1 Summary 100% with portfolioSummarySelector, and keeps raw numeric ZAR cells', async () => {
    // Include one development with unlinked debt & sold/graduated units alongside seeded developments
    const unlinkedDev: DevelopmentProject = {
      ...structuredClone(INITIAL_DEVELOPMENTS[0]),
      id: 'dev-unlinked-test',
      title: 'Tshwane Unlinked Test Estate',
      linkedFundingSourceId: undefined,
      developmentFacilityDrawnZAR: 1_200_000,
      developmentFacilityRepaidZAR: 200_000,
      units: [
        {
          ...structuredClone(INITIAL_DEVELOPMENTS[0].units[0]),
          id: 'u-sold',
          unitNumber: 'Unit 1',
          listPriceVatInclZAR: 1_100_000,
          status: 'Sold & Transferred',
        },
        {
          ...structuredClone(INITIAL_DEVELOPMENTS[0].units[0]),
          id: 'u-graduated',
          unitNumber: 'Unit 2',
          listPriceVatInclZAR: 1_100_000,
          status: 'Retained for Rental',
          graduatedRentalId: 'rental-grad-1',
        },
        {
          ...structuredClone(INITIAL_DEVELOPMENTS[0].units[0]),
          id: 'u-unsold',
          unitNumber: 'Unit 3',
          listPriceVatInclZAR: 1_250_000,
          status: 'Available',
        },
      ],
    };

    const developments = [...structuredClone(INITIAL_DEVELOPMENTS), unlinkedDev];
    const liquidCapitalReserve = 650_000;
    const summary = computePortfolioSummary({
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      liquidCapitalReserve,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    await exportPortfolioToExcel({
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      suppliers: INITIAL_SUPPLIERS,
      summary,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    expect(writeFileMock).toHaveBeenCalledTimes(1);
    const [wb, filename] = writeFileMock.mock.calls[0] as [XLSX.WorkBook, string];
    expect(filename).toMatch(/^sa-property-portfolio-\d{4}-\d{2}-\d{2}\.xlsx$/);

    // Every sheet tab name <= 31 Excel limit
    wb.SheetNames.forEach((name) => expect(name.length).toBeLessThanOrEqual(31));
    expect(wb.SheetNames).toEqual([
      'Assumptions & Guide',
      'Summary',
      'Rentals',
      'Buy & Flips',
      'Renovation BOQ',
      'Developments',
      'Pipeline Deals',
      'Private Funding',
      'Suppliers',
    ]);

    // --- Sheet 1: Summary Reconciliation ---
    const wsSummary = wb.Sheets['Summary'];
    const sumRows = XLSX.utils.sheet_to_json<(string | number)[]>(wsSummary, { header: 1 });
    const getKpi = (label: string) => {
      const row = sumRows.find((r) => r[0] === label);
      expect(row, `Missing Summary KPI: ${label}`).toBeDefined();
      expect(typeof row![1]).toBe('number');
      return Number(row![1]);
    };

    const rentalVal = getKpi('Rental Portfolio Value');
    const flipVal = getKpi('Buy-and-Flip Portfolio Value');
    const devVal = getKpi('Development Portfolio Value');
    const liquidVal = getKpi('Liquid Capital Reserve');
    const grossVal = getKpi('Total Gross Asset Value');

    expect(rentalVal + flipVal + devVal + liquidVal).toBe(grossVal);

    const privDebt = getKpi('Private Funding Liabilities');
    const bondDebt = getKpi('Bank Mortgage Bond Liabilities');
    const unlinkedDevDebt = getKpi('Development Debt Liabilities (Unlinked)');
    const totalDebt = getKpi('Total Debt Liabilities');
    const netEquity = getKpi('Net Equity');

    expect(unlinkedDevDebt).toBe(1_000_000);
    expect(privDebt + bondDebt + unlinkedDevDebt).toBe(totalDebt);
    expect(grossVal - totalDebt).toBe(netEquity);
    expect(getKpi('Total Senior Development Debt (incl. Linked Facilities)')).toBe(
      summary.totalDevelopmentLiabilities
    );
    expect(getKpi('Active Developments Count')).toBe(summary.activeDevelopmentsCount);

    // --- Sheet 5: Developments ---
    const wsDevs = wb.Sheets['Developments'];
    const devRows = XLSX.utils.sheet_to_json<(string | number)[]>(wsDevs, { header: 1 });
    const devHeaders = devRows[0] as string[];
    const exitStrategyColIdx = devHeaders.indexOf('Exit Strategy');
    expect(exitStrategyColIdx).toBeGreaterThan(-1);
    const unsoldColIdx = devHeaders.indexOf('Unsold / Retained Asset Value (ZAR)');
    expect(unsoldColIdx).toBeGreaterThan(-1);

    const unlinkedRowIdx = devRows.findIndex((r) => r[0] === 'Tshwane Unlinked Test Estate');
    expect(unlinkedRowIdx).toBeGreaterThan(0);
    expect(devRows[unlinkedRowIdx][exitStrategyColIdx]).toBe('Hybrid Split-Exit');
    // Excludes sold unit (1.1m) and graduated rental unit (1.1m), keeps only unsold (1.25m)
    expect(devRows[unlinkedRowIdx][unsoldColIdx]).toBe(1_250_000);
    const cellAddr = XLSX.utils.encode_cell({ r: unlinkedRowIdx, c: unsoldColIdx });
    expect(wsDevs[cellAddr]?.t).toBe('n');

    // Sum of Unsold / Retained Asset Value column matches Development Portfolio Value on Summary
    const sumUnsoldDevs = devRows
      .slice(1)
      .reduce((acc, r) => acc + Number(r[unsoldColIdx] || 0), 0);
    expect(sumUnsoldDevs).toBe(devVal);
  });

  it('syncs Sheet 2 Rentals, Sheet 3 Flips, Sheet 4 BOQ, Sheet 6 Pipeline, and Sheet 7 Funding columns', () => {
    const multiUnitRental = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'rental-multi-wb',
      title: 'Fourways 2-Unit Cluster',
      leases: [
        { ...structuredClone(INITIAL_RENTALS[0].leases[0]), depositHeldZAR: 15_000, status: 'Occupied' as const },
        { ...structuredClone(INITIAL_RENTALS[0].leases[0]), id: 'lease-2', depositHeldZAR: 12_000, status: 'Vacant' as const },
      ],
      numberOfUnits: 2,
      applicants: [
        {
          id: 'app-1',
          unitName: 'Unit 2',
          fullName: 'Sipho Dlamini',
          phone: '+27 82 000 0000',
          monthlyBudgetZAR: 18_000,
          status: 'Viewing' as const,
          createdAt: '2026-11-20',
        },
      ],
    };

    const summary = computePortfolioSummary({
      rentals: [multiUnitRental],
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      liquidCapitalReserve: 500_000,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    const wb = buildPortfolioWorkbook(XLSX, {
      rentals: [multiUnitRental],
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      suppliers: INITIAL_SUPPLIERS,
      summary,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    // Sheet 2: Rentals
    const rentalRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Rentals'], { header: 1 });
    const rHeaders = rentalRows[0] as string[];
    expect(rHeaders).toContain('Occupied Units');
    expect(rHeaders).toContain('Deposit Held (ZAR)');
    expect(rHeaders).toContain('Applicants Count');
    expect(rHeaders).toContain('Zoning Summary');
    expect(rentalRows[1][rHeaders.indexOf('Occupied Units')]).toBe('1 / 2');
    expect(rentalRows[1][rHeaders.indexOf('Deposit Held (ZAR)')]).toBe(27_000);
    expect(rentalRows[1][rHeaders.indexOf('Applicants Count')]).toBe(1);

    // Sheet 3: Buy & Flips
    const flipRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Buy & Flips'], { header: 1 });
    const fHeaders = flipRows[0] as string[];
    expect(fHeaders).toContain('Project Strategy');
    expect(fHeaders).toContain('Graduated Units Count');
    expect(fHeaders).toContain('Tax Entity Type');
    expect(fHeaders).toContain('Section 118 Municipal Arrears (ZAR)');
    expect(fHeaders).toContain('Zoning Summary');

    // Sheet 4: Renovation BOQ synced with exportFlipBOQCSV
    const boqRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Renovation BOQ'], { header: 1 });
    const bHeaders = boqRows[0] as string[];
    expect(bHeaders).toContain('Milestone Draw Phase');
    expect(bHeaders).toContain('Retention (%)');
    expect(bHeaders).toContain('Is Sponsored / Barter');
    expect(bHeaders).toContain('Commercial Retail Value (ZAR)');
    expect(bHeaders).toContain('Actual Cash Outflow (ZAR)');

    // Sheet 6: Pipeline Deals
    const oppRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Pipeline Deals'], { header: 1 });
    const oHeaders = oppRows[0] as string[];
    expect(oHeaders).toContain('Strategy');
    expect(oHeaders).toContain('Units');
    expect(oHeaders).toContain('Floor Area (m²)');
    expect(oHeaders).toContain('VAT-Inclusive Developer Sale');
    expect(oHeaders).toContain('Pass Reason');

    // Sheet 7: Private Funding
    const fundRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Private Funding'], { header: 1 });
    const fnHeaders = fundRows[0] as string[];
    expect(fnHeaders).toContain('Disbursement Date');
    expect(fnHeaders).toContain('Maturity Date');
    expect(fnHeaders).toContain('Delay Extension Days');
    expect(fnHeaders).toContain('Drawn Amount (ZAR)');
    expect(fnHeaders).toContain('Undrawn Standby Capacity (ZAR)');
    expect(fnHeaders).toContain('Tranches Progress');

    // Sheet 8: Suppliers
    const supRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Suppliers'], { header: 1 });
    expect(supRows[0]).toEqual([
      'Name',
      'Category',
      'Branch / Location',
      'Contact Person',
      'Phone',
      'Email',
      'Account No.',
      'Discount Terms',
      'CoC / NHBRC Accredited',
      'Rating (1-5)',
    ]);
    expect(supRows.length).toBe(1 + INITIAL_SUPPLIERS.length);
    const cocSupplierRow = supRows.find((r) => r[0] === 'Master Electricians SA');
    expect(cocSupplierRow).toBeDefined();
    expect(cocSupplierRow![8]).toBe('Yes');
    expect(cocSupplierRow![9]).toBe(5);
  });

  it('builds Tab 1 "Assumptions & Guide" with plain-English SA baselines, raw numeric cells, and zero jargon or Excel errors', () => {
    const customProfile = {
      ...INITIAL_INVESTOR_PROFILE,
      tradingAs: 'Moremela Syndicate Holdings',
      defaultTaxEntityType: 'Company (27%)' as const,
      marginalTaxRatePercent: 36.0,
      defaultPrimeRatePercent: 11.25,
      defaultAgentCommissionPercent: 6.0,
      vatExemptAgent: false,
      defaultBondCancellationFeeZAR: 6500,
      minNetYieldPercent: 9.5,
      minMonthlyCashflowZAR: 2500,
      minFlipRoiPercent: 22.0,
      maxDay1CashZAR: 750_000,
      minDevPocPercent: 24.0,
      defaultHardBuildRatePerSqmZAR: 10_500,
    };

    const summary = computePortfolioSummary({
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      liquidCapitalReserve: 500_000,
      investorProfile: customProfile,
    });

    const wb = buildPortfolioWorkbook(XLSX, {
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      suppliers: INITIAL_SUPPLIERS,
      summary,
      investorProfile: customProfile,
    });

    expect(wb.SheetNames[0]).toBe('Assumptions & Guide');
    const wsGuide = wb.Sheets['Assumptions & Guide'];
    expect(wsGuide).toBeDefined();
    expect(wsGuide['!cols']).toEqual([{ wch: 44 }, { wch: 30 }, { wch: 76 }]);

    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wsGuide, { header: 1 });
    const getRow = (label: string) => {
      const idx = rows.findIndex((r) => r[0] === label);
      expect(idx, `Missing cover row: ${label}`).toBeGreaterThan(-1);
      const cellAddr = XLSX.utils.encode_cell({ r: idx, c: 1 });
      return { row: rows[idx], cell: wsGuide[cellAddr] as XLSX.CellObject | undefined };
    };

    // Section 1: Metadata & Active Module Counts
    expect(getRow('Investor / Entity Name').row[1]).toBe('Moremela Syndicate Holdings');
    expect(String(getRow('Export Date').row[1])).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const rentalsCount = getRow('Active Rental Properties');
    expect(rentalsCount.cell?.t).toBe('n');
    expect(rentalsCount.cell?.v).toBe(summary.activeRentalsCount);
    expect(rentalsCount.cell?.z).toBe('#,##0');

    // Section 2: Active SA Baselines (true Excel decimals + ZAR formats)
    expect(getRow('Tax Entity Type').row[1]).toBe('Company / Pty Ltd (27%)');
    const effTax = getRow('Effective Tax Rate');
    expect(effTax.cell?.t).toBe('n');
    expect(effTax.cell?.v).toBeCloseTo(0.27, 6);
    expect(effTax.cell?.z).toBe('0.0%');

    const marginalFallback = getRow('Individual Marginal Tax Rate (Rental Fallback)');
    expect(marginalFallback.cell?.t).toBe('n');
    expect(marginalFallback.cell?.v).toBeCloseTo(0.36, 6);
    expect(marginalFallback.cell?.z).toBe('0.0%');

    const primeRate = getRow('Default Prime / Bond Interest Rate');
    expect(primeRate.cell?.t).toBe('n');
    expect(primeRate.cell?.v).toBeCloseTo(0.1125, 6);
    expect(primeRate.cell?.z).toBe('0.00%');

    const vatRate = getRow('Standard SARS VAT Rate');
    expect(vatRate.cell?.t).toBe('n');
    expect(vatRate.cell?.v).toBeCloseTo(0.15, 6);
    expect(vatRate.cell?.z).toBe('0.0%');

    const agentComm = getRow('Default Exit Agent Sales Commission');
    expect(agentComm.cell?.t).toBe('n');
    expect(agentComm.cell?.v).toBeCloseTo(0.06, 6);
    expect(agentComm.cell?.z).toBe('0.00%');
    expect(String(agentComm.row[2])).toContain('6.90%');

    const bondCancel = getRow('Default Bond Cancellation Legal Fee');
    expect(bondCancel.cell?.t).toBe('n');
    expect(bondCancel.cell?.v).toBe(6500);
    expect(bondCancel.cell?.z).toBe('"R" #,##0');

    expect(getRow('Buy Box: Minimum Net Rental Yield').cell?.v).toBeCloseTo(0.095, 6);
    expect(getRow('Buy Box: Minimum Monthly Rental Cashflow').cell?.v).toBe(2500);
    expect(getRow('Buy Box: Minimum Flip ROI Hurdle').cell?.v).toBeCloseTo(0.22, 6);
    expect(getRow('Buy Box: Maximum Day-1 Cash Outlay').cell?.v).toBe(750_000);
    expect(getRow('Development Hurdle: Minimum Profit on Cost (POC)').cell?.v).toBeCloseTo(0.24, 6);
    expect(getRow('Development Baseline: Hard Build Cost per m²').cell?.v).toBe(10_500);

    // Section 3: Every generated sheet name is documented in the Tab Guide
    const tabGuideRows = rows.filter((r) =>
      ['Overview', 'Active Portfolio', 'Growth & Capital'].includes(String(r[1]))
    );
    expect(tabGuideRows.map((r) => r[0])).toEqual(
      expect.arrayContaining(wb.SheetNames)
    );
    expect(tabGuideRows).toHaveLength(wb.SheetNames.length);

    // Section 4: Key Drivers & 3 Safety Bullets
    expect(rows.some((r) => r[0] === 'Purchase Price & Deposit / LTV')).toBe(true);
    expect(rows.some((r) => r[0] === 'Levies, Rates & Agency Fee (+15% VAT)')).toBe(true);
    expect(rows.some((r) => String(r[0]).startsWith('1. All Rand (R) and percentage (%) cells'))).toBe(true);
    expect(rows.some((r) => String(r[0]).startsWith('2. Upfront acquisition & renovation costs'))).toBe(true);
    expect(rows.some((r) => String(r[0]).startsWith('3. This workbook is a reporting export'))).toBe(true);

    // Guardrail: No corporate-finance jargon on cover tab & no Excel error strings anywhere in workbook
    const coverText = rows.flat().join(' ');
    expect(coverText).not.toMatch(/\b(WACC|CAPM|Beta)\b/i);

    const excelErrors = ['#REF!', '#DIV/0!', '#VALUE!', '#N/A', '#NAME?'];
    for (const sheetName of wb.SheetNames) {
      const sheetRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets[sheetName], { header: 1 });
      for (const cellVal of sheetRows.flat()) {
        for (const err of excelErrors) {
          expect(String(cellVal)).not.toContain(err);
        }
      }
    }
  });

  it('degrades gracefully to South African defaults when investorProfile is omitted', () => {
    const summary = computePortfolioSummary({
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      liquidCapitalReserve: 500_000,
    });

    const wb = buildPortfolioWorkbook(XLSX, {
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      suppliers: INITIAL_SUPPLIERS,
      summary,
    });

    expect(wb.SheetNames[0]).toBe('Assumptions & Guide');
    const wsGuide = wb.Sheets['Assumptions & Guide'];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wsGuide, { header: 1 });
    const getVal = (label: string) => rows.find((r) => r[0] === label)?.[1];
    const getCell = (label: string) => {
      const idx = rows.findIndex((r) => r[0] === label);
      return wsGuide[XLSX.utils.encode_cell({ r: idx, c: 1 })] as XLSX.CellObject | undefined;
    };

    expect(getVal('Investor / Entity Name')).toBe('Portfolio Owner');
    expect(getVal('Tax Entity Type')).toBe('Individual (Marginal Rate)');
    expect(getCell('Effective Tax Rate')?.t).toBe('n');
    expect(getCell('Effective Tax Rate')?.v).toBeCloseTo(0.31, 6);
    expect(rows.some((r) => r[0] === 'Individual Marginal Tax Rate (Rental Fallback)')).toBe(false);
    expect(getCell('Default Prime / Bond Interest Rate')?.v).toBeCloseTo(0.1075, 6);
    expect(getCell('Standard SARS VAT Rate')?.v).toBeCloseTo(0.15, 6);
    expect(getCell('Default Bond Cancellation Legal Fee')?.v).toBe(5200);
  });

  it('builds RFC 4180 escaped Suppliers CSV and triggers UTF-8 BOM download', () => {
    const csv = buildSuppliersCSV([
      {
        id: 's-csv-1',
        name: 'Ace "Plumbing", Co.',
        category: 'Maintenance & Handyman',
        branchLocation: 'Rivonia, Sandton',
        contactPerson: 'Sipho Dlamini',
        phone: '+27 82 555 1234',
        email: 'sipho@ace.co.za',
        accountNumber: 'AC-01',
        discountTerms: '5% Cash, Net 7',
        hasCoC: true,
        rating: 4,
      },
    ]);

    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(
      'Name,Category,Branch / Location,Contact Person,Phone,Email,Account No.,Discount Terms,CoC / NHBRC Accredited,Rating (1-5)'
    );
    expect(lines[1]).toBe(
      '"Ace ""Plumbing"", Co.",Maintenance & Handyman,"Rivonia, Sandton",Sipho Dlamini,\'+27 82 555 1234,sipho@ace.co.za,AC-01,"5% Cash, Net 7",Yes,4'
    );

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;

    const blobParts: BlobPart[][] = [];
    const OriginalBlob = globalThis.Blob;
    class MockBlob extends OriginalBlob {
      constructor(parts?: BlobPart[], opts?: BlobPropertyBag) {
        super(parts, opts);
        if (parts) blobParts.push(parts);
      }
    }
    vi.stubGlobal('Blob', MockBlob);
    URL.createObjectURL = vi.fn(() => 'blob:mock-suppliers');
    URL.revokeObjectURL = vi.fn();

    const linkClick = vi.fn();
    const mockLink = { href: '', download: '', click: linkClick } as unknown as HTMLAnchorElement;
    vi.stubGlobal('document', { createElement: vi.fn(() => mockLink) });

    try {
      exportSuppliersCSV(INITIAL_SUPPLIERS);
      expect(blobParts).toHaveLength(1);
      expect(String(blobParts[0][0]).startsWith('\uFEFF')).toBe(true);
      expect(mockLink.download).toMatch(/^sa-property-suppliers-\d{4}-\d{2}-\d{2}\.csv$/);
      expect(linkClick).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it('uses live arrears, canonical cashflow gross rent, and active multi-unit leases on Rentals tab when leases[0] is vacant', () => {
    const multiRental = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'rental-parity-multi',
      title: 'Midrand Duplex Parity',
      status: 'Partially Vacant' as const,
      numberOfUnits: 3,
      monthlyGrossRentZAR: 99_999, // stale legacy field that must NOT win over active lease sum
      unpaidUtilityArrearsZAR: 0, // stale legacy field that must NOT win over live effectiveArrearsZAR
      arrearsOpeningBalanceZAR: 4_250,
      paymentRecords: [],
      arrearsWriteOffs: [],
      leases: [
        {
          ...structuredClone(INITIAL_RENTALS[0].leases[0]),
          id: 'l-vacant',
          unitName: 'Unit 1',
          tenantName: 'Vacant Slot',
          tenantPhone: '+27 00 000 0000',
          leaseEndDate: '2026-01-01',
          monthlyRentZAR: 8_000,
          depositHeldZAR: 0,
          status: 'Vacant' as const,
        },
        {
          ...structuredClone(INITIAL_RENTALS[0].leases[0]),
          id: 'l-occ-2',
          unitName: 'Unit 2',
          tenantName: 'Thabo Mokoena',
          tenantPhone: '+27 82 111 2222',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2027-06-30',
          monthlyRentZAR: 9_500,
          depositHeldZAR: 9_500,
          status: 'Occupied' as const,
        },
        {
          ...structuredClone(INITIAL_RENTALS[0].leases[0]),
          id: 'l-occ-3',
          unitName: 'Unit 3',
          tenantName: 'Naledi Khumalo',
          tenantPhone: '+27 83 333 4444',
          leaseStartDate: '2026-02-01',
          leaseEndDate: '2027-03-31',
          monthlyRentZAR: 10_500,
          depositHeldZAR: 10_500,
          status: 'Occupied' as const,
        },
      ],
    };

    const summary = computePortfolioSummary({
      rentals: [multiRental],
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      liquidCapitalReserve: 500_000,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    const wb = buildPortfolioWorkbook(XLSX, {
      rentals: [multiRental],
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      suppliers: INITIAL_SUPPLIERS,
      summary,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    const rentalRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Rentals'], { header: 1 });
    const headers = rentalRows[0] as string[];
    const row = rentalRows[1];

    expect(row[headers.indexOf('Occupied Units')]).toBe('2 / 3');
    expect(row[headers.indexOf('Tenant Name')]).toBe('Thabo Mokoena | Naledi Khumalo');
    expect(row[headers.indexOf('Tenant Phone')]).toBe('+27 82 111 2222 | +27 83 333 4444');
    expect(row[headers.indexOf('Lease Expiry')]).toBe('2027-03-31');
    // Canonical cashflow.grossRentZAR = 9,500 + 10,500 = 20,000 (not stale 99,999)
    expect(row[headers.indexOf('Monthly Gross Rent (ZAR)')]).toBe(20_000);
    // Live effectiveArrearsZAR must reflect at least the R 4,250 opening balance (not stale 0)
    expect(Number(row[headers.indexOf('Unpaid Utility Arrears (ZAR)')])).toBeGreaterThanOrEqual(4_250);
  });

  it('includes Portfolio Group column on Master Excel Rentals tab and buildRentalsCSV (blank when unset)', () => {
    const groupedRental = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'rental-grouped',
      portfolioGroup: '  Sandton Cluster  ',
    };
    const ungroupedRental = {
      ...structuredClone(INITIAL_RENTALS[0]),
      id: 'rental-ungrouped',
      portfolioGroup: undefined,
    };

    const summary = computePortfolioSummary({
      rentals: [groupedRental, ungroupedRental],
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      liquidCapitalReserve: 500_000,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    const wb = buildPortfolioWorkbook(XLSX, {
      rentals: [groupedRental, ungroupedRental],
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      suppliers: INITIAL_SUPPLIERS,
      summary,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    const rentalRows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets['Rentals'], { header: 1 });
    const headers = rentalRows[0] as string[];
    const groupIdx = headers.indexOf('Portfolio Group');
    expect(groupIdx).toBe(headers.length - 1);
    expect(rentalRows[1][groupIdx]).toBe('Sandton Cluster');
    expect(rentalRows[2][groupIdx]).toBe('');

    const csv = buildRentalsCSV([groupedRental, ungroupedRental]);
    const csvLines = csv.split('\r\n');
    expect(csvLines[0].endsWith(',Portfolio Group')).toBe(true);
    expect(csvLines[1].endsWith(',Sandton Cluster')).toBe(true);
    expect(csvLines[2].endsWith(',')).toBe(true);
  });

  it('emits Development Project header for Dev BOQ CSV while keeping Flip Project header for Flips', () => {
    const boqItems = [
      {
        id: 'boq-1',
        category: 'Electrical & Lighting' as const,
        itemDescription: 'Main DB board',
        unit: 'sum',
        quantity: 1,
        baselineUnitCostZAR: 15_000,
        baselineTotalZAR: 15_000,
        actualCostZAR: 14_500,
        varianceZAR: -500,
        supplierOrContractor: 'Spark Elec',
        status: 'Completed' as const,
        retentionPercent: 10,
        isSponsoredOrBarter: false,
      },
    ];

    const flipCsv = buildBOQCSV('Parkhurst Flip', boqItems);
    expect(flipCsv.split('\r\n')[0].startsWith('Flip Project,')).toBe(true);

    const devCsv = buildBOQCSV('Ferndale Estate', boqItems, 'Development Project');
    expect(devCsv.split('\r\n')[0].startsWith('Development Project,')).toBe(true);

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const blobParts: BlobPart[][] = [];
    const OriginalBlob = globalThis.Blob;
    class MockBlob extends OriginalBlob {
      constructor(parts?: BlobPart[], opts?: BlobPropertyBag) {
        super(parts, opts);
        if (parts) blobParts.push(parts);
      }
    }
    vi.stubGlobal('Blob', MockBlob);
    URL.createObjectURL = vi.fn(() => 'blob:mock-boq');
    URL.revokeObjectURL = vi.fn();
    const linkClick = vi.fn();
    const mockLink = { href: '', download: '', click: linkClick } as unknown as HTMLAnchorElement;
    vi.stubGlobal('document', { createElement: vi.fn(() => mockLink) });

    try {
      exportFlipBOQCSV({ ...structuredClone(INITIAL_FLIPS[0]), title: 'Parkhurst Flip', boq: boqItems });
      expect(mockLink.download).toMatch(/^boq-parkhurst-flip-\d{4}-\d{2}-\d{2}\.csv$/);
      expect(String(blobParts[0][0])).toContain('\uFEFFFlip Project,');

      exportDevelopmentBOQCSV({ title: 'Ferndale Estate', boqItems });
      expect(mockLink.download).toMatch(/^dev-boq-ferndale-estate-\d{4}-\d{2}-\d{2}\.csv$/);
      expect(String(blobParts[1][0])).toContain('\uFEFFDevelopment Project,');
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it('omits Pipeline Deals sheet and cover-sheet references when includePipeline is false', () => {
    const summary = computePortfolioSummary({
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      liquidCapitalReserve: 650_000,
      investorProfile: INITIAL_INVESTOR_PROFILE,
    });

    const wb = buildPortfolioWorkbook(XLSX, {
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      developments: INITIAL_DEVELOPMENTS,
      opportunities: INITIAL_OPPORTUNITIES,
      funding: INITIAL_FUNDING,
      suppliers: [],
      summary,
      investorProfile: INITIAL_INVESTOR_PROFILE,
      includePipeline: false,
    });

    expect(wb.SheetNames).not.toContain('Pipeline Deals');
    const guideRows = XLSX.utils.sheet_to_json<(string | number)[]>(
      wb.Sheets['Assumptions & Guide'],
      { header: 1 }
    );
    const guideText = guideRows.flat().map((c) => String(c ?? '')).join(' | ');
    expect(guideText).not.toContain('Pipeline Deals');
  });
});
