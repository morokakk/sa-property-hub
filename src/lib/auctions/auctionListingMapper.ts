import {
  AuctionChannel,
  AuctionListing,
  AuctionReserveStatus,
  AuctionSyncStatus,
} from '@/types';
import { Database } from '@/types/supabase';
import { parseSaDateToISO } from '@/lib/utils/saDate';

export type AuctionListingDbRow = Database['public']['Tables']['auction_listings']['Row'];
export type AuctionListingDbInsert = Database['public']['Tables']['auction_listings']['Insert'];

const VALID_CHANNELS = new Set<AuctionChannel>(['Sheriff Auction', 'High-Street Auction']);
const VALID_RESERVE_STATUSES = new Set<AuctionReserveStatus>([
  'Reserve Set',
  'No Reserve',
  'Undisclosed',
]);
const VALID_SYNC_STATUSES = new Set<AuctionSyncStatus>([
  'New',
  'Verified',
  'Published',
  'Expired',
  'Cancelled',
]);

/**
 * Parses South African currency strings such as "R500,000", "R 791,592.50", or "ZAR 45000".
 * Returns 0 for empty, invalid, or negative values.
 */
export function parseZarAmount(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw * 100) / 100 : 0;
  }
  if (typeof raw !== 'string') return 0;
  const cleaned = raw
    .trim()
    .replace(/^ZAR\s*/i, '')
    .replace(/^R\s*/i, '')
    .replace(/[\s,]/g, '');
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : 0;
}

/**
 * Parses optional ZAR currency fields (e.g. est_omv_zar, est_monthly_rent_zar).
 * Returns null when blank/empty/absent rather than coercing to 0.
 */
export function parseOptionalZarAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/^ZAR\s*/i, '')
    .replace(/^R\s*/i, '')
    .replace(/[\s,]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null;
}

/**
 * Parses integer spreadsheet values such as "1,414", "1,907", or "21".
 */
export function parseIntegerField(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : fallback;
  }
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/[\s,]/g, '');
  if (!cleaned) return fallback;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : fallback;
}

function asTrimmedString(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim();
}

function asNullableString(raw: unknown): string | null {
  const s = asTrimmedString(raw);
  return s.length > 0 ? s : null;
}

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, quoted commas, escaped quotes (""),
 * and CRLF/LF line endings.
 */
export function parseCsvToRowObjects(csvText: string): Record<string, string>[] {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim().length > 0));
  if (nonEmptyRows.length < 2) return [];

  const headers = nonEmptyRows[0].map((h) => h.trim());
  const objects: Record<string, string>[] = [];

  for (let r = 1; r < nonEmptyRows.length; r++) {
    const row = nonEmptyRows[r];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const header = headers[c];
      if (!header) continue;
      obj[header] = row[c] !== undefined ? row[c].trim() : '';
    }
    objects.push(obj);
  }

  return objects;
}

/**
 * Converts a Google Sheets JSON payload (2D array `[headers, ...rows]`,
 * `{ values: [...] }`, or array of row objects) into normalized row objects.
 */
export function parseSheetPayloadToRowObjects(payload: unknown): Record<string, unknown>[] {
  let matrix: unknown[] | null = null;

  if (Array.isArray(payload)) {
    matrix = payload;
  } else if (
    payload &&
    typeof payload === 'object' &&
    'values' in payload &&
    Array.isArray((payload as { values?: unknown }).values)
  ) {
    matrix = (payload as { values: unknown[] }).values;
  }

  if (!matrix || matrix.length === 0) return [];

  if (Array.isArray(matrix[0])) {
    if (matrix.length < 2) return [];
    const headers = (matrix[0] as unknown[]).map((h) => asTrimmedString(h));
    const results: Record<string, unknown>[] = [];
    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!Array.isArray(row)) continue;
      const obj: Record<string, unknown> = {};
      let hasValue = false;
      for (let c = 0; c < headers.length; c++) {
        const key = headers[c];
        if (!key) continue;
        const val = row[c] ?? '';
        if (asTrimmedString(val).length > 0) hasValue = true;
        obj[key] = val;
      }
      if (hasValue) results.push(obj);
    }
    return results;
  }

  return matrix.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item)
  );
}

/**
 * Normalizes and validates one raw spreadsheet row into a Supabase insert payload.
 * Returns null if required fields or enums are missing/invalid.
 */
export function normalizeSheetRowToDbInsert(
  rawRow: Record<string, unknown>
): AuctionListingDbInsert | null {
  const dedupeKey = asTrimmedString(rawRow.dedupe_key);
  const gazetteNumber = asTrimmedString(rawRow.gazette_number);
  const channelRaw = asTrimmedString(rawRow.auction_channel) as AuctionChannel;
  const auctionDateIso = parseSaDateToISO(asTrimmedString(rawRow.auction_date));
  const province = asTrimmedString(rawRow.province);
  const citySuburb = asTrimmedString(rawRow.city_suburb);
  const physicalAddress = asTrimmedString(rawRow.physical_address);
  const propertyType = asTrimmedString(rawRow.property_type);
  const sheriffOrAuctioneer = asTrimmedString(rawRow.sheriff_or_auctioneer);
  const reserveStatusRaw = asTrimmedString(rawRow.reserve_status) as AuctionReserveStatus;

  if (
    !dedupeKey ||
    !gazetteNumber ||
    !VALID_CHANNELS.has(channelRaw) ||
    !auctionDateIso ||
    !province ||
    !citySuburb ||
    !physicalAddress ||
    !propertyType ||
    !sheriffOrAuctioneer ||
    !VALID_RESERVE_STATUSES.has(reserveStatusRaw)
  ) {
    return null;
  }

  const syncStatusCandidate = asTrimmedString(rawRow.sync_status) as AuctionSyncStatus;
  const syncStatus: AuctionSyncStatus = VALID_SYNC_STATUSES.has(syncStatusCandidate)
    ? syncStatusCandidate
    : 'Verified';

  const gazettePubDateIso = parseSaDateToISO(asTrimmedString(rawRow.gazette_pub_date));

  return {
    dedupe_key: dedupeKey,
    gazette_number: gazetteNumber,
    gazette_pub_date: gazettePubDateIso,
    gazette_pdf_name: asNullableString(rawRow.gazette_pdf_name),
    auction_channel: channelRaw,
    case_or_master_ref: asNullableString(rawRow.case_or_master_ref),
    auction_date: auctionDateIso,
    auction_time: asNullableString(rawRow.auction_time),
    province,
    city_suburb: citySuburb,
    physical_address: physicalAddress,
    erf_or_scheme_desc: asNullableString(rawRow.erf_or_scheme_desc),
    property_type: propertyType,
    extent_sqm: parseIntegerField(rawRow.extent_sqm, 0),
    improvements_summary: asNullableString(rawRow.improvements_summary),
    sheriff_or_auctioneer: sheriffOrAuctioneer,
    auction_venue: asNullableString(rawRow.auction_venue),
    reserve_price_zar: parseZarAmount(rawRow.reserve_price_zar),
    reserve_status: reserveStatusRaw,
    registration_fee_zar: parseZarAmount(rawRow.registration_fee_zar),
    guarantee_days: parseIntegerField(rawRow.guarantee_days, 21),
    known_arrears_zar: parseZarAmount(rawRow.known_arrears_zar),
    est_omv_zar: parseOptionalZarAmount(rawRow.est_omv_zar),
    est_monthly_rent_zar: parseOptionalZarAmount(rawRow.est_monthly_rent_zar),
    attorney_contact: asNullableString(rawRow.attorney_contact),
    sync_status: syncStatus,
  };
}

export interface PartitionedAuctionSyncRows {
  publishableRows: AuctionListingDbInsert[];
  statusUpdateRows: AuctionListingDbInsert[];
}

/**
 * Deduplicates all valid normalized rows by dedupe_key (last entry wins across all statuses)
 * and partitions them into publishable upserts (Verified/Published) vs. status transitions
 * for already-existing rows (Cancelled/Expired/New).
 */
export function partitionSyncNormalizedRows(
  rows: readonly AuctionListingDbInsert[]
): PartitionedAuctionSyncRows {
  const byKey = new Map<string, AuctionListingDbInsert>();
  for (const row of rows) {
    byKey.set(row.dedupe_key, row);
  }

  const publishableRows: AuctionListingDbInsert[] = [];
  const statusUpdateRows: AuctionListingDbInsert[] = [];

  for (const row of byKey.values()) {
    if (row.sync_status === 'Verified' || row.sync_status === 'Published') {
      publishableRows.push(row);
    } else {
      statusUpdateRows.push(row);
    }
  }

  return { publishableRows, statusUpdateRows };
}

/**
 * Keeps only Verified/Published rows and deduplicates by dedupe_key (last entry wins).
 */
export function filterPublishableNormalizedRows(
  rows: readonly AuctionListingDbInsert[]
): AuctionListingDbInsert[] {
  const byKey = new Map<string, AuctionListingDbInsert>();
  for (const row of rows) {
    if (row.sync_status === 'Verified' || row.sync_status === 'Published') {
      byKey.set(row.dedupe_key, row);
    }
  }
  return Array.from(byKey.values());
}

/**
 * Converts a Supabase public.auction_listings row into the camelCase domain interface.
 */
export function mapDbRowToAuctionListing(row: AuctionListingDbRow): AuctionListing {
  const toNum = (v: unknown, fallback = 0): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const toNullableNum = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  return {
    id: row.id,
    dedupeKey: row.dedupe_key,
    gazetteNumber: row.gazette_number,
    gazettePubDate: row.gazette_pub_date,
    gazettePdfName: row.gazette_pdf_name,
    auctionChannel: VALID_CHANNELS.has(row.auction_channel as AuctionChannel)
      ? (row.auction_channel as AuctionChannel)
      : 'Sheriff Auction',
    caseOrMasterRef: row.case_or_master_ref,
    auctionDate: row.auction_date,
    auctionTime: row.auction_time,
    province: row.province,
    citySuburb: row.city_suburb,
    physicalAddress: row.physical_address,
    erfOrSchemeDesc: row.erf_or_scheme_desc,
    propertyType: row.property_type,
    extentSqm: toNum(row.extent_sqm, 0),
    improvementsSummary: row.improvements_summary,
    sheriffOrAuctioneer: row.sheriff_or_auctioneer,
    auctionVenue: row.auction_venue,
    reservePriceZAR: toNum(row.reserve_price_zar, 0),
    reserveStatus: VALID_RESERVE_STATUSES.has(row.reserve_status as AuctionReserveStatus)
      ? (row.reserve_status as AuctionReserveStatus)
      : 'Undisclosed',
    registrationFeeZAR: toNum(row.registration_fee_zar, 0),
    guaranteeDays: toNum(row.guarantee_days, 21),
    knownArrearsZAR: toNum(row.known_arrears_zar, 0),
    estOmvZAR: toNullableNum(row.est_omv_zar),
    estMonthlyRentZAR: toNullableNum(row.est_monthly_rent_zar),
    attorneyContact: row.attorney_contact,
    syncStatus: VALID_SYNC_STATUSES.has(row.sync_status as AuctionSyncStatus)
      ? (row.sync_status as AuctionSyncStatus)
      : 'Verified',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
