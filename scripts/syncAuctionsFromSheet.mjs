#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000;
const VALID_CHANNELS = new Set(['Sheriff Auction', 'High-Street Auction']);
const VALID_RESERVE_STATUSES = new Set(['Reserve Set', 'No Reserve', 'Undisclosed']);
const VALID_SYNC_STATUSES = new Set(['New', 'Verified', 'Published', 'Expired', 'Cancelled']);

function getSastTodayISO() {
  const shifted = new Date(Date.now() + SAST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function parseSaDateToISO(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  let year;
  let month;
  let day;
  const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:$|\s)/);
  if (ymdMatch) {
    year = parseInt(ymdMatch[1], 10);
    month = parseInt(ymdMatch[2], 10);
    day = parseInt(ymdMatch[3], 10);
  } else if (dmyMatch) {
    day = parseInt(dmyMatch[1], 10);
    month = parseInt(dmyMatch[2], 10);
    year = parseInt(dmyMatch[3], 10);
  } else {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseZarAmount(raw) {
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

function parseOptionalZarAmount(raw) {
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

function parseIntegerField(raw, fallback = 0) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : fallback;
  }
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/[\s,]/g, '');
  if (!cleaned) return fallback;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : fallback;
}

function asStr(raw) {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim();
}

function asNullStr(raw) {
  const s = asStr(raw);
  return s.length > 0 ? s : null;
}

function parseCsvToRowObjects(csvText) {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows = [];
  let currentRow = [];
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
  const objects = [];
  for (let r = 1; r < nonEmptyRows.length; r++) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      obj[headers[c]] = nonEmptyRows[r][c] !== undefined ? nonEmptyRows[r][c].trim() : '';
    }
    objects.push(obj);
  }
  return objects;
}

function parseSheetPayloadToRowObjects(payload) {
  let matrix = null;
  if (Array.isArray(payload)) {
    matrix = payload;
  } else if (payload && typeof payload === 'object' && Array.isArray(payload.values)) {
    matrix = payload.values;
  }
  if (!matrix || matrix.length === 0) return [];
  if (Array.isArray(matrix[0])) {
    if (matrix.length < 2) return [];
    const headers = matrix[0].map((h) => asStr(h));
    const results = [];
    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!Array.isArray(row)) continue;
      const obj = {};
      let hasValue = false;
      for (let c = 0; c < headers.length; c++) {
        if (!headers[c]) continue;
        const val = row[c] ?? '';
        if (asStr(val).length > 0) hasValue = true;
        obj[headers[c]] = val;
      }
      if (hasValue) results.push(obj);
    }
    return results;
  }
  return matrix.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
}

function normalizeRow(rawRow) {
  const dedupeKey = asStr(rawRow.dedupe_key);
  const gazetteNumber = asStr(rawRow.gazette_number);
  const auctionChannel = asStr(rawRow.auction_channel);
  const auctionDate = parseSaDateToISO(asStr(rawRow.auction_date));
  const province = asStr(rawRow.province);
  const citySuburb = asStr(rawRow.city_suburb);
  const physicalAddress = asStr(rawRow.physical_address);
  const propertyType = asStr(rawRow.property_type);
  const sheriffOrAuctioneer = asStr(rawRow.sheriff_or_auctioneer);
  const reserveStatus = asStr(rawRow.reserve_status);

  if (
    !dedupeKey ||
    !gazetteNumber ||
    !VALID_CHANNELS.has(auctionChannel) ||
    !auctionDate ||
    !province ||
    !citySuburb ||
    !physicalAddress ||
    !propertyType ||
    !sheriffOrAuctioneer ||
    !VALID_RESERVE_STATUSES.has(reserveStatus)
  ) {
    return null;
  }

  const syncRaw = asStr(rawRow.sync_status);
  const syncStatus = VALID_SYNC_STATUSES.has(syncRaw) ? syncRaw : 'Verified';

  return {
    dedupe_key: dedupeKey,
    gazette_number: gazetteNumber,
    gazette_pub_date: parseSaDateToISO(asStr(rawRow.gazette_pub_date)),
    gazette_pdf_name: asNullStr(rawRow.gazette_pdf_name),
    auction_channel: auctionChannel,
    case_or_master_ref: asNullStr(rawRow.case_or_master_ref),
    auction_date: auctionDate,
    auction_time: asNullStr(rawRow.auction_time),
    province,
    city_suburb: citySuburb,
    physical_address: physicalAddress,
    erf_or_scheme_desc: asNullStr(rawRow.erf_or_scheme_desc),
    property_type: propertyType,
    extent_sqm: parseIntegerField(rawRow.extent_sqm, 0),
    improvements_summary: asNullStr(rawRow.improvements_summary),
    sheriff_or_auctioneer: sheriffOrAuctioneer,
    auction_venue: asNullStr(rawRow.auction_venue),
    reserve_price_zar: parseZarAmount(rawRow.reserve_price_zar),
    reserve_status: reserveStatus,
    registration_fee_zar: parseZarAmount(rawRow.registration_fee_zar),
    guarantee_days: parseIntegerField(rawRow.guarantee_days, 21),
    known_arrears_zar: parseZarAmount(rawRow.known_arrears_zar),
    est_omv_zar: parseOptionalZarAmount(rawRow.est_omv_zar),
    est_monthly_rent_zar: parseOptionalZarAmount(rawRow.est_monthly_rent_zar),
    attorney_contact: asNullStr(rawRow.attorney_contact),
    sync_status: syncStatus,
  };
}

function parseArgs(argv) {
  const args = { input: null, dryRun: false, expireOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--expire-only') {
      args.expireOnly = true;
    } else if ((arg === '--input' || arg === '-i') && argv[i + 1]) {
      args.input = argv[i + 1];
      i++;
    }
  }
  return args;
}

async function main() {
  loadEnvFile(path.resolve(process.cwd(), '.env.local'));
  loadEnvFile(path.resolve(process.cwd(), '.env'));

  const args = parseArgs(process.argv.slice(2));
  const sastToday = getSastTodayISO();

  if (!args.expireOnly && !args.input) {
    console.error(
      'Usage: node scripts/syncAuctionsFromSheet.mjs --input <path.csv|path.json> [--dry-run] [--expire-only]'
    );
    process.exit(1);
  }

  let publishableRows = [];
  let statusUpdateRows = [];
  let rawCount = 0;
  let skippedInvalid = 0;

  if (!args.expireOnly) {
    const resolvedInput = path.resolve(process.cwd(), args.input);
    if (!fs.existsSync(resolvedInput)) {
      console.error(`Input file not found: ${resolvedInput}`);
      process.exit(1);
    }

    const rawText = fs.readFileSync(resolvedInput, 'utf8');
    const trimmed = rawText.trim();
    let rowObjects = [];

    if (resolvedInput.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed);
      rowObjects = parseSheetPayloadToRowObjects(parsed);
    } else {
      rowObjects = parseCsvToRowObjects(rawText);
    }

    rawCount = rowObjects.length;
    const byKey = new Map();

    for (const rawRow of rowObjects) {
      const normalized = normalizeRow(rawRow);
      if (!normalized) {
        skippedInvalid++;
        continue;
      }
      // Last entry wins across all valid statuses so a later Cancelled/Expired/New
      // row supersedes an earlier Published/Verified row for the same dedupe_key.
      byKey.set(normalized.dedupe_key, normalized);
    }

    for (const row of byKey.values()) {
      if (row.sync_status === 'Verified' || row.sync_status === 'Published') {
        publishableRows.push(row);
      } else {
        statusUpdateRows.push(row);
      }
    }
  }

  console.log('====================================================');
  console.log('SA AUCTIONS SYNC (GPW LEGAL B -> SUPABASE)');
  console.log('====================================================');
  console.log(`SAST Today: ${sastToday}`);
  console.log(`Mode: ${args.dryRun ? 'DRY-RUN (no writes)' : args.expireOnly ? 'EXPIRE-ONLY' : 'LIVE UPSERT + STATUS SYNC + EXPIRE'}`);

  if (!args.expireOnly) {
    console.log(`Raw Rows Parsed: ${rawCount}`);
    console.log(`Publishable (Verified/Published, deduped): ${publishableRows.length}`);
    console.log(`Status transitions (Cancelled/Expired/New, existing rows only): ${statusUpdateRows.length}`);
    console.log(`Skipped (invalid/incomplete): ${skippedInvalid}\n`);
    if (publishableRows.length > 0) {
      console.table(
        publishableRows.map((r) => ({
          dedupe_key: r.dedupe_key,
          date: r.auction_date,
          channel: r.auction_channel,
          province: r.province,
          reserve_zar: r.reserve_price_zar,
          status: r.reserve_status,
          extent_sqm: r.extent_sqm,
          omv: r.est_omv_zar,
          rent: r.est_monthly_rent_zar,
        }))
      );
    }
    if (statusUpdateRows.length > 0) {
      console.log('Status transitions to apply to existing rows:');
      console.table(
        statusUpdateRows.map((r) => ({
          dedupe_key: r.dedupe_key,
          date: r.auction_date,
          target_status: r.sync_status,
        }))
      );
    }
  }

  if (args.dryRun) {
    console.log('\nDRY-RUN COMPLETE. No database changes made.');
    process.exit(0);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      'Missing required environment variables: NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.'
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (!args.expireOnly && publishableRows.length > 0) {
    const { error: upsertError } = await supabase
      .from('auction_listings')
      .upsert(publishableRows, { onConflict: 'dedupe_key' });
    if (upsertError) {
      console.error('Upsert failed:', upsertError.message);
      process.exit(1);
    }
    console.log(`Upserted ${publishableRows.length} auction row(s) on conflict dedupe_key.`);
  }

  let statusUpdatedCount = 0;
  if (!args.expireOnly && statusUpdateRows.length > 0) {
    const keysByStatus = new Map();
    for (const row of statusUpdateRows) {
      const existing = keysByStatus.get(row.sync_status) ?? [];
      existing.push(row.dedupe_key);
      keysByStatus.set(row.sync_status, existing);
    }

    for (const [targetStatus, keys] of keysByStatus.entries()) {
      const { data: updatedRows, error: statusError } = await supabase
        .from('auction_listings')
        .update({ sync_status: targetStatus })
        .in('dedupe_key', keys)
        .neq('sync_status', targetStatus)
        .select('id');

      if (statusError) {
        console.error(`Status transition update failed for ${targetStatus}:`, statusError.message);
        process.exit(1);
      }

      const count = updatedRows ? updatedRows.length : 0;
      statusUpdatedCount += count;
      console.log(`Updated ${count} existing auction row(s) to sync_status='${targetStatus}'.`);
    }
  }

  const { data: expiredRows, error: expireError } = await supabase
    .from('auction_listings')
    .update({ sync_status: 'Expired' })
    .lt('auction_date', sastToday)
    .in('sync_status', ['New', 'Verified', 'Published'])
    .select('id');

  if (expireError) {
    console.error('Auto-expire update failed:', expireError.message);
    process.exit(1);
  }

  console.log(`Status transitions applied: ${statusUpdatedCount}`);
  console.log(`Marked ${expiredRows ? expiredRows.length : 0} past listing(s) as Expired.`);
  console.log('SYNC COMPLETE.');
}

main().catch((err) => {
  console.error('Unexpected sync error:', err?.message || err);
  process.exit(1);
});
