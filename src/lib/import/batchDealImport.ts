import { DealSource, PropertyTitleType, Province } from '@/types';
import {
  parseBooleanFlag,
  parseDateString,
  parseNumber,
  parsePropertyType,
  parseProvince,
} from '@/lib/import/excelImport';
import { findInvestmentNode } from '@/lib/constants/investmentNodes';
import { sanitizeSafeExternalUrl } from '@/lib/utils/urlSanitizer';

export const BATCH_DEAL_TEMPLATE_HEADERS = [
  'Property / Address',
  'Suburb / City',
  'Province',
  'Property Type',
  'Deal Channel',
  'Auction Date',
  'Sheriff District / Auction House',
  'Asking / Reserve Price (ZAR)',
  'No Reserve (Yes/No)',
  'Open Market Value (ZAR)',
  'Est. Monthly Rent (ZAR)',
  'Known Arrears (ZAR)',
  'Est. Rehab / Capex (ZAR)',
  'Listing Link / Notes',
] as const;

export type BatchDealColumnKey =
  | 'property'
  | 'suburbCity'
  | 'province'
  | 'propertyType'
  | 'source'
  | 'auctionDate'
  | 'sheriffOffice'
  | 'askingOrReserve'
  | 'isNoReserve'
  | 'omv'
  | 'rent'
  | 'arrears'
  | 'rehab'
  | 'notes';

export interface BatchDealRowInput {
  id: string;
  rowNumber: number;
  title: string;
  address: string;
  suburbCity: string;
  province?: Province;
  propertyType: PropertyTitleType;
  source: DealSource;
  auctionDate?: string;
  sheriffOffice?: string;
  askingOrReservePriceZAR: number;
  isNoReserve: boolean;
  openMarketValueZAR: number;
  estMonthlyRentZAR?: number;
  knownArrearsZAR: number | null;
  estRehabCostZAR: number;
  notes?: string;
  listingUrl?: string;
}

export interface BatchDealParseResult {
  rows: BatchDealRowInput[];
  warnings: string[];
  detectedSheetName?: string;
  headerRowIndex: number;
  skippedCount: number;
}

const COLUMN_ALIASES: Record<BatchDealColumnKey, string[]> = {
  property: [
    'property / address',
    'property/address',
    'address',
    'property',
    'deal title',
    'title',
    'property address',
  ],
  suburbCity: [
    'suburb / city',
    'suburb/city',
    'comp area',
    'suburb',
    'city',
    'area',
    'location',
    'node',
  ],
  province: ['province', 'region'],
  propertyType: ['property type', 'type', 'title type'],
  source: [
    'deal channel',
    'auction channel',
    'source',
    'channel',
    'sourcing channel',
  ],
  auctionDate: ['auction date', 'date', 'sale date'],
  sheriffOffice: [
    'sheriff district / auction house',
    'sheriff district/auction house',
    'sheriff',
    'auction house',
    'sheriff office',
    'auctioneer',
  ],
  askingOrReserve: [
    'asking / reserve price (zar)',
    'asking / reserve price',
    'asking/reserve price',
    'reserve price (zar)',
    'reserve price',
    'reserve',
    'asking price (zar)',
    'asking price',
    'target purchase price (zar)',
    'purchase price (zar)',
    'purchase price',
    'price',
  ],
  isNoReserve: [
    'no reserve (yes/no)',
    'no reserve',
    'no res?',
    'no res',
  ],
  omv: [
    'open market value (zar)',
    'open market value',
    'market value est.',
    'market value est',
    'market value',
    'omv',
    'valuation',
  ],
  rent: [
    'est. monthly rent (zar)',
    'est. monthly rent',
    'est monthly rent',
    'est monthly rental',
    'monthly rental',
    'monthly rent',
    'est. monthly rental',
    'rent',
  ],
  arrears: [
    'known arrears (zar)',
    'known arrears',
    'arrears',
    'municipal arrears',
    'section 118 municipal arrears',
    'sec 118 arrears',
  ],
  rehab: [
    'est. rehab / capex (zar)',
    'est. rehab / capex',
    'est rehab / capex',
    'rehab',
    'renovation',
    'capex',
    'estimated rehab cost',
  ],
  notes: [
    'listing link / notes',
    'listing link/notes',
    'notes',
    'comp source',
    'sasheriff link',
    'sa sheriff link',
    'property24 link',
    'listing url',
    'link',
    'listing link',
    'url',
  ],
};

function stripFormulaPrefix(val: string): string {
  return /^'[=+\-@]/.test(val) ? val.slice(1) : val;
}

function normalizeBatchHeader(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  return raw
    .toString()
    .toLowerCase()
    .replace(/[\r\n]+/g, ' ')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapBatchHeaderToKey(raw: unknown): BatchDealColumnKey | null {
  const normalized = normalizeBatchHeader(raw);
  if (!normalized) return null;
  const withoutTrailingPunct = normalized.replace(/[?.]+$/, '').trim();

  for (const [key, aliases] of Object.entries(COLUMN_ALIASES) as Array<
    [BatchDealColumnKey, string[]]
  >) {
    if (
      aliases.includes(normalized) ||
      aliases.includes(withoutTrailingPunct)
    ) {
      return key;
    }
  }

  return null;
}

interface DetectedHeaderInfo {
  headerRowIndex: number;
  columnMap: Map<BatchDealColumnKey, number>;
  rawHeadersByKey: Map<BatchDealColumnKey, string>;
  matchCount: number;
}

function detectHeaderRow(rows: unknown[][]): DetectedHeaderInfo | null {
  const maxScan = Math.min(5, rows.length);
  let best: DetectedHeaderInfo | null = null;

  for (let r = 0; r < maxScan; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    const columnMap = new Map<BatchDealColumnKey, number>();
    const rawHeadersByKey = new Map<BatchDealColumnKey, string>();

    for (let c = 0; c < row.length; c++) {
      const matchedKey = mapBatchHeaderToKey(row[c]);
      if (matchedKey && !columnMap.has(matchedKey)) {
        columnMap.set(matchedKey, c);
        rawHeadersByKey.set(matchedKey, normalizeBatchHeader(row[c]));
      }
    }

    const matchCount = columnMap.size;
    if (matchCount < 2) continue;

    const hasCore = columnMap.has('property') || columnMap.has('omv');
    const bestHasCore = best
      ? best.columnMap.has('property') || best.columnMap.has('omv')
      : false;

    if (
      !best ||
      matchCount > best.matchCount ||
      (matchCount === best.matchCount && hasCore && !bestHasCore)
    ) {
      best = {
        headerRowIndex: r,
        columnMap,
        rawHeadersByKey,
        matchCount,
      };
    }
  }

  return best;
}

function parseBatchPropertyType(raw: unknown): PropertyTitleType {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 'Sectional Title Apartment';
  }
  const lower = String(raw).trim().toLowerCase();
  if (
    lower.includes('estate/cluster') ||
    lower.includes('cluster') ||
    lower.includes('townhouse') ||
    lower.includes('hoa')
  ) {
    return 'Townhouse / Cluster';
  }
  if (
    lower.includes('freehold') ||
    lower.includes('house') ||
    lower.includes('standalone')
  ) {
    return 'Freehold House';
  }
  if (
    lower.includes('commercial') ||
    lower.includes('retail') ||
    lower.includes('office') ||
    lower.includes('industrial')
  ) {
    return 'Multi-unit Commercial';
  }
  if (
    lower.includes('sectional') ||
    lower.includes('apartment') ||
    lower.includes('flat')
  ) {
    return 'Sectional Title Apartment';
  }
  return parsePropertyType(raw);
}

function resolveBatchDealSource(params: {
  rawSource: string;
  sheriffOffice: string;
  sheriffHeaderText: string;
  askingHeaderText: string;
  isNoReserve: boolean;
}): DealSource {
  const lower = params.rawSource.trim().toLowerCase();

  if (lower) {
    if (
      lower.includes('sheriff') ||
      lower.includes('sale in execution') ||
      lower.includes('execution')
    ) {
      return 'Sheriff Auction';
    }
    if (lower.includes('igrow')) {
      return 'iGrow Rentals';
    }
    if (lower.includes('auction')) {
      return 'High-Street Auction';
    }
    if (
      lower.includes('distress') ||
      lower.includes('repo') ||
      lower.includes('bank')
    ) {
      return 'Distressed Sale / Repo';
    }
    if (
      lower.includes('direct') ||
      lower.includes('owner') ||
      lower.includes('private seller')
    ) {
      return 'Direct Owner';
    }
    if (lower.includes('agent') || lower.includes('mls')) {
      return 'Private Agent';
    }
  }

  // Fallback inference when channel cell is blank
  const sheriffHeaderIsDedicated = params.sheriffHeaderText === 'sheriff' ||
    params.sheriffHeaderText === 'sheriff office';
  const officeLower = params.sheriffOffice.trim().toLowerCase();

  if (sheriffHeaderIsDedicated || officeLower.includes('sheriff')) {
    return 'Sheriff Auction';
  }
  if (
    officeLower.length > 0 ||
    params.isNoReserve ||
    (params.askingHeaderText.includes('reserve') &&
      !params.askingHeaderText.includes('asking'))
  ) {
    return 'High-Street Auction';
  }
  return 'Private Agent';
}

function isRowCompletelyBlank(row: unknown[]): boolean {
  return row.every(
    (cell) => cell === undefined || cell === null || String(cell).trim() === ''
  );
}

function extractUrlFromText(text: string): string | undefined {
  const match = text.match(/https?:\/\/\S+/i);
  return match ? match[0] : undefined;
}

/**
 * Pure synchronous parser for testing and workbook processing.
 * Auto-detects multi-row header banners, maps known aliases, and ignores extra calculated columns.
 */
export function parseBatchDealMatrix(
  rows: unknown[][],
  hyperlinksByCell?: Map<string, string>,
  sheetName?: string
): BatchDealParseResult {
  const warnings: string[] = [];

  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      rows: [],
      warnings: ['No rows found in the uploaded file.'],
      detectedSheetName: sheetName,
      headerRowIndex: -1,
      skippedCount: 0,
    };
  }

  const headerInfo = detectHeaderRow(rows);
  if (!headerInfo) {
    return {
      rows: [],
      warnings: [
        'Could not detect valid deal columns. Download the Moremela Batch Deal Scout template or include at least "Property / Address" and "Open Market Value (ZAR)" headers.',
      ],
      detectedSheetName: sheetName,
      headerRowIndex: -1,
      skippedCount: 0,
    };
  }

  const { headerRowIndex, columnMap, rawHeadersByKey } = headerInfo;
  const colIdx = (key: BatchDealColumnKey) => columnMap.get(key);
  const cellVal = (row: unknown[], key: BatchDealColumnKey): unknown => {
    const idx = colIdx(key);
    return idx !== undefined ? row[idx] : undefined;
  };
  const cellStr = (row: unknown[], key: BatchDealColumnKey): string => {
    const raw = cellVal(row, key);
    if (raw === undefined || raw === null) return '';
    return stripFormulaPrefix(String(raw).trim());
  };

  const parsedRows: BatchDealRowInput[] = [];
  let skippedCount = 0;

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || isRowCompletelyBlank(row)) continue;

    const displayRowNum = r + 1;
    const rawProperty = cellStr(row, 'property');
    const omv = parseNumber(cellVal(row, 'omv'));

    if (!rawProperty) {
      skippedCount += 1;
      warnings.push(`Row ${displayRowNum} skipped: missing Property / Address.`);
      continue;
    }

    if (omv === null || omv <= 0) {
      skippedCount += 1;
      warnings.push(
        `Row ${displayRowNum} (${rawProperty}) skipped: Open Market Value must be greater than R 0.`
      );
      continue;
    }

    const suburbCity = cellStr(row, 'suburbCity') || 'Johannesburg';
    const matchedNode = findInvestmentNode(suburbCity);
    const province = parseProvince(cellVal(row, 'province')) ?? matchedNode?.province;
    const propertyType = parseBatchPropertyType(cellVal(row, 'propertyType'));
    const sheriffOffice = cellStr(row, 'sheriffOffice') || undefined;
    const isNoReserve = Boolean(parseBooleanFlag(cellVal(row, 'isNoReserve')));
    const rawSource = cellStr(row, 'source');

    const source = resolveBatchDealSource({
      rawSource,
      sheriffOffice: sheriffOffice || '',
      sheriffHeaderText: rawHeadersByKey.get('sheriffOffice') || '',
      askingHeaderText: rawHeadersByKey.get('askingOrReserve') || '',
      isNoReserve,
    });

    const parsedDate = parseDateString(cellVal(row, 'auctionDate'));
    const auctionDate = /^\d{4}-\d{2}-\d{2}$/.test(parsedDate)
      ? parsedDate
      : undefined;

    const parsedAsking = parseNumber(cellVal(row, 'askingOrReserve'));
    const askingOrReservePriceZAR =
      parsedAsking !== null && parsedAsking > 0 ? Math.round(parsedAsking) : 0;

    const parsedRent = parseNumber(cellVal(row, 'rent'));
    const estMonthlyRentZAR =
      parsedRent !== null && parsedRent > 0 ? Math.round(parsedRent) : undefined;

    const parsedArrears = parseNumber(cellVal(row, 'arrears'));
    const knownArrearsZAR =
      parsedArrears !== null && parsedArrears >= 0 ? Math.round(parsedArrears) : null;

    const parsedRehab = parseNumber(cellVal(row, 'rehab'));
    const estRehabCostZAR =
      parsedRehab !== null && parsedRehab > 0 ? Math.round(parsedRehab) : 0;

    const notesRaw = cellStr(row, 'notes');
    const notesCol = colIdx('notes');
    const propCol = colIdx('property');
    const rawHyperlink =
      (notesCol !== undefined
        ? hyperlinksByCell?.get(`${r}:${notesCol}`)
        : undefined) ??
      (propCol !== undefined
        ? hyperlinksByCell?.get(`${r}:${propCol}`)
        : undefined) ??
      (notesRaw ? extractUrlFromText(notesRaw) : undefined);
    const hyperlink = sanitizeSafeExternalUrl(rawHyperlink);

    parsedRows.push({
      id: `batch-row-${displayRowNum}-${parsedRows.length + 1}`,
      rowNumber: displayRowNum,
      title: rawProperty,
      address: rawProperty,
      suburbCity,
      province,
      propertyType,
      source,
      auctionDate,
      sheriffOffice,
      askingOrReservePriceZAR,
      isNoReserve,
      openMarketValueZAR: Math.round(omv),
      estMonthlyRentZAR,
      knownArrearsZAR,
      estRehabCostZAR,
      notes: notesRaw || undefined,
      listingUrl: hyperlink,
    });
  }

  return {
    rows: parsedRows,
    warnings,
    detectedSheetName: sheetName,
    headerRowIndex,
    skippedCount,
  };
}

/**
 * Generates and downloads Moremela's lean 14-column input-only Batch Deal Scout template (.xlsx).
 */
export async function downloadBatchDealScoutTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const sampleRows: Array<Array<string | number>> = [
    [
      '42 4th Avenue, Parkhurst',
      'Rosebank & Parkhurst',
      'Gauteng',
      'Freehold House',
      'Sheriff Auction',
      '2027-02-18',
      'Sheriff Johannesburg North',
      1_250_000,
      'No',
      2_150_000,
      22_000,
      45_000,
      250_000,
      'High Court Sale in Execution — confirm Sec 118 clearance',
    ],
    [
      '14 The Boulevard, Umhlanga Ridge',
      'Umhlanga',
      'KwaZulu-Natal',
      'Sectional Title',
      'Private Agent',
      '',
      '',
      1_650_000,
      '',
      1_850_000,
      16_500,
      0,
      40_000,
      'Motivated seller — verified sectional title comps',
    ],
    [
      'Unit 304 Greencreek Riverwalk',
      'Pretoria East',
      'Gauteng',
      'Sectional Title',
      'iGrow Rentals',
      '',
      '',
      949_000,
      '',
      1_050_000,
      9_200,
      0,
      0,
      'Off-plan VAT-inclusive developer unit — R0 Transfer Duty',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet([
    [...BATCH_DEAL_TEMPLATE_HEADERS],
    ...sampleRows,
  ]);
  ws['!cols'] = [
    { wch: 34 },
    { wch: 22 },
    { wch: 15 },
    { wch: 20 },
    { wch: 18 },
    { wch: 13 },
    { wch: 28 },
    { wch: 22 },
    { wch: 16 },
    { wch: 20 },
    { wch: 20 },
    { wch: 18 },
    { wch: 20 },
    { wch: 44 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Batch Deal Scout');
  XLSX.writeFile(wb, 'Moremela_Batch_Deal_Scout_Template.xlsx');
}

/**
 * Parses an uploaded .xlsx or .csv file, auto-selecting the first worksheet
 * matching >= 2 known columns (falling back to Sheet 1) and extracting hyperlinks.
 */
export async function parseBatchDealFile(
  file: File
): Promise<BatchDealParseResult> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    return {
      rows: [],
      warnings: ['The uploaded workbook contains no worksheets.'],
      headerRowIndex: -1,
      skippedCount: 0,
    };
  }

  let selectedSheetName = wb.SheetNames[0];
  let selectedMatrix: unknown[][] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: true,
    });
    if (detectHeaderRow(matrix)) {
      selectedSheetName = sheetName;
      selectedMatrix = matrix;
      break;
    }
    if (sheetName === wb.SheetNames[0]) {
      selectedMatrix = matrix;
    }
  }

  const chosenWs = wb.Sheets[selectedSheetName];
  const hyperlinksByCell = new Map<string, string>();
  if (chosenWs && chosenWs['!ref']) {
    const range = XLSX.utils.decode_range(chosenWs['!ref']);
    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = chosenWs[addr];
        const target = cell?.l?.Target;
        if (typeof target === 'string' && target.trim().length > 0) {
          const safeTarget = sanitizeSafeExternalUrl(target.trim());
          if (safeTarget) {
            // Adjust relative to range.s.r / range.s.c since sheet_to_json starts from range start
            hyperlinksByCell.set(`${r - range.s.r}:${c - range.s.c}`, safeTarget);
          }
        }
      }
    }
  }

  return parseBatchDealMatrix(
    selectedMatrix,
    hyperlinksByCell,
    selectedSheetName
  );
}
