import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BATCH_DEAL_TEMPLATE_HEADERS,
  downloadBatchDealScoutTemplate,
  parseBatchDealMatrix,
} from '../batchDealImport';
import { parseNumber } from '../excelImport';

const writeFileMock = vi.fn();

vi.mock('xlsx', async () => {
  const actual = await vi.importActual<typeof import('xlsx')>('xlsx');
  return {
    ...actual,
    writeFile: (...args: unknown[]) => writeFileMock(...args),
  };
});

describe('Universal Batch Deal Scout Importer', () => {
  beforeEach(() => {
    writeFileMock.mockClear();
  });

  it('defines exactly 14 input-only columns and downloads the official 3-sample template', async () => {
    expect(BATCH_DEAL_TEMPLATE_HEADERS).toHaveLength(14);
    expect(BATCH_DEAL_TEMPLATE_HEADERS[0]).toBe('Property / Address');
    expect(BATCH_DEAL_TEMPLATE_HEADERS[4]).toBe('Deal Channel');
    expect(BATCH_DEAL_TEMPLATE_HEADERS[7]).toBe('Asking / Reserve Price (ZAR)');
    expect(BATCH_DEAL_TEMPLATE_HEADERS[9]).toBe('Open Market Value (ZAR)');
    expect(BATCH_DEAL_TEMPLATE_HEADERS[13]).toBe('Listing Link / Notes');

    await downloadBatchDealScoutTemplate();
    expect(writeFileMock).toHaveBeenCalledTimes(1);
    const [wb, filename] = writeFileMock.mock.calls[0];
    expect(filename).toBe('Moremela_Batch_Deal_Scout_Template.xlsx');
    const sheet = wb.Sheets['Batch Deal Scout'];
    expect(sheet).toBeDefined();
    expect(sheet['E2']?.v).toBe('Sheriff Auction');
    expect(sheet['E3']?.v).toBe('Private Agent');
    expect(sheet['E4']?.v).toBe('iGrow Rentals');
  });

  it('auto-detects Row 2 headers below a grouped Row 1 banner and ignores extra calculated columns', () => {
    const matrix: unknown[][] = [
      ['PROPERTY', '', '', 'AUCTION DATA', '', '', 'MARKET COMPARABLE', '', 'CALCULATED'],
      [
        'Property',
        'Comp Area',
        'Type',
        'Sheriff',
        'Auction Date',
        'No Res?\n(Y/N)',
        'Reserve Price',
        'Market Value Est.',
        'Max Bid',
        'Deal Rating',
        'Total All-In',
        'Transfer Duty',
        'SA Sheriff Link',
      ],
      [
        '18 Main Road, Bryanston',
        'Sandton',
        'Estate/Cluster',
        'Sheriff Sandton South',
        46436, // Excel serial date (2027-02-18)
        'No',
        'R 1 400 000',
        'R 2,200,000',
        999999,
        'HOT',
        2500000,
        50000,
        'View lot',
      ],
    ];

    const hyperlinks = new Map<string, string>([
      ['2:12', 'https://example.com/sheriff-lot-18'],
    ]);

    const result = parseBatchDealMatrix(matrix, hyperlinks, 'Lots');
    expect(result.headerRowIndex).toBe(1);
    expect(result.rows).toHaveLength(1);
    expect(result.skippedCount).toBe(0);

    const lot = result.rows[0];
    expect(lot.title).toBe('18 Main Road, Bryanston');
    expect(lot.suburbCity).toBe('Sandton');
    expect(lot.province).toBe('Gauteng');
    expect(lot.propertyType).toBe('Townhouse / Cluster');
    expect(lot.source).toBe('Sheriff Auction');
    expect(lot.sheriffOffice).toBe('Sheriff Sandton South');
    expect(lot.askingOrReservePriceZAR).toBe(1_400_000);
    expect(lot.openMarketValueZAR).toBe(2_200_000);
    expect(lot.isNoReserve).toBe(false);
    expect(lot.auctionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(lot.listingUrl).toBe('https://example.com/sheriff-lot-18');
  });

  it('auto-detects all 6 channels accurately including blank-channel fallbacks', () => {
    const matrix: unknown[][] = [
      [
        'Property / Address',
        'Suburb / City',
        'Deal Channel',
        'Sheriff District / Auction House',
        'Property Type',
        'Asking / Reserve Price (ZAR)',
        'Open Market Value (ZAR)',
      ],
      ['Lot 1', 'Parkhurst', 'Sheriff Auction', 'Sheriff JHB North', 'House', 1_200_000, 2_000_000],
      ['Lot 2', 'Sandton', 'Private Auction', 'High Street Auctions', 'Commercial', 2_000_000, 3_000_000],
      ['Lot 3', 'Fourways', 'Bank Repo', '', 'Sectional Title', 900_000, 1_300_000],
      ['Lot 4', 'Pretoria East', 'iGrow Rentals', '', 'Sectional Title', 950_000, 1_050_000],
      ['Lot 5', 'Umhlanga', 'Direct Owner', '', 'Townhouse', 1_500_000, 1_800_000],
      ['Lot 6', 'Sea Point', '', '', 'Apartment', 2_100_000, 2_400_000],
    ];

    const result = parseBatchDealMatrix(matrix);
    expect(result.rows.map((r) => r.source)).toEqual([
      'Sheriff Auction',
      'High-Street Auction',
      'Distressed Sale / Repo',
      'iGrow Rentals',
      'Direct Owner',
      'Private Agent',
    ]);
    expect(result.rows[0].propertyType).toBe('Freehold House');
    expect(result.rows[1].propertyType).toBe('Multi-unit Commercial');
    expect(result.rows[4].propertyType).toBe('Townhouse / Cluster');
    expect(result.rows[5].propertyType).toBe('Sectional Title Apartment');
    expect(result.rows[5].province).toBe('Western Cape');
  });

  it('skips blank rows silently and records warnings for invalid rows without crashing', () => {
    const matrix: unknown[][] = [
      ['Property / Address', 'Suburb / City', 'Open Market Value (ZAR)', 'Known Arrears (ZAR)'],
      ['', '', '', ''],
      ['', 'Sandton', 1_500_000, 0],
      ['10 Bad Row Ave', 'Sandton', 0, 0],
      ['12 Valid Ave', 'Sandton', 'R 1 800 000', 'R 45 000'],
    ];

    const result = parseBatchDealMatrix(matrix);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].title).toBe('12 Valid Ave');
    expect(result.rows[0].openMarketValueZAR).toBe(1_800_000);
    expect(result.rows[0].knownArrearsZAR).toBe(45_000);
    expect(result.skippedCount).toBe(2);
    expect(result.warnings).toHaveLength(2);
  });

  it('distinguishes explicit 0 known arrears from blank arrears and rejects non-finite numbers', () => {
    const matrix: unknown[][] = [
      ['Property / Address', 'Suburb / City', 'Open Market Value (ZAR)', 'Known Arrears (ZAR)'],
      ['1 Zero Arrears Ave', 'Sandton', 1_500_000, 0],
      ['2 Blank Arrears Ave', 'Sandton', 1_500_000, ''],
      ['3 String Zero Ave', 'Sandton', 1_500_000, 'R0'],
    ];

    const result = parseBatchDealMatrix(matrix);
    expect(result.rows.map((r) => r.knownArrearsZAR)).toEqual([0, null, 0]);
    expect(parseNumber('Infinity')).toBeNull();
    expect(parseNumber('-Infinity')).toBeNull();
    expect(parseNumber(Infinity)).toBeNull();
  });

  it('sanitizes malicious Excel hyperlinks and normalizes bare domains to https', () => {
    const matrix: unknown[][] = [
      ['Property / Address', 'Suburb / City', 'Open Market Value (ZAR)', 'Listing Link / Notes'],
      ['1 Bad JS', 'Sandton', 1_500_000, 'lot link'],
      ['2 Bad Data', 'Sandton', 1_500_000, 'lot link'],
      ['3 Bare Domain', 'Sandton', 1_500_000, 'lot link'],
    ];
    const hyperlinks = new Map<string, string>([
      ['1:3', 'javascript:alert(1)'],
      ['2:3', 'data:text/html,<script>alert(1)</script>'],
      ['3:3', 'www.property24.com/lot'],
    ]);

    const result = parseBatchDealMatrix(matrix, hyperlinks);
    expect(result.rows[0].listingUrl).toBeUndefined();
    expect(result.rows[1].listingUrl).toBeUndefined();
    expect(result.rows[2].listingUrl).toBe('https://www.property24.com/lot');
  });
});
