const SAST_OFFSET_MS = 2 * 60 * 60 * 1000;

/**
 * Formats a Date in South African Standard Time (SAST, UTC+2 year-round, no DST)
 * as `YYYY-MM-DD`, preventing UTC-midnight drift for local South African dates.
 */
export function formatSastDateISO(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + SAST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses `YYYY-MM-DD`, `YYYY/MM/DD`, `DD/MM/YYYY`, or `DD-MM-YYYY` into a
 * strictly validated ISO `YYYY-MM-DD` string without timezone or overflow drift.
 * Returns `null` for unrecognized formats or impossible calendar dates (e.g. `29/02/2025`).
 */
export function parseSaDateToISO(input?: string | null): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  let year: number;
  let month: number;
  let day: number;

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

/** South African tax year begins 1 March (1-indexed month = 3, 0-indexed = 2). */
export const SA_TAX_YEAR_START_MONTH = 3;
const SA_TAX_YEAR_START_MONTH_INDEX = SA_TAX_YEAR_START_MONTH - 1;

export interface SaTaxYearInfo {
  startYear: number;
  endYear: number;
  startDateStr: string;
  endDateStr: string;
  elapsedMonths: number;
  elapsedMonthKeys: string[];
  label: string;
}

/**
 * South African Tax Year Period Helper (1 March – 28/29 February).
 * Preserves local Date calendar semantics (`getFullYear()` / `getMonth()`).
 */
export function getSaTaxYearInfo(targetDate: Date = new Date()): SaTaxYearInfo {
  const year = targetDate.getFullYear();
  const month = targetDate.getMonth(); // 0 = Jan, 1 = Feb, 2 = Mar...

  const startYear = month >= SA_TAX_YEAR_START_MONTH_INDEX ? year : year - 1;
  const endYear = startYear + 1;
  const startDateStr = `${startYear}-${String(SA_TAX_YEAR_START_MONTH).padStart(2, '0')}-01`;
  const isLeap = (endYear % 4 === 0 && endYear % 100 !== 0) || endYear % 400 === 0;
  const endDateStr = `${endYear}-02-${isLeap ? '29' : '28'}`;

  const rawElapsed =
    month >= SA_TAX_YEAR_START_MONTH_INDEX
      ? month - SA_TAX_YEAR_START_MONTH_INDEX + 1
      : 12 - SA_TAX_YEAR_START_MONTH_INDEX + (month + 1);
  const elapsedMonths = Math.min(12, Math.max(1, rawElapsed));

  const elapsedMonthKeys: string[] = [];
  for (let i = 0; i < elapsedMonths; i++) {
    const calendarMonth = (SA_TAX_YEAR_START_MONTH_INDEX + i) % 12;
    const calendarYear = SA_TAX_YEAR_START_MONTH_INDEX + i >= 12 ? startYear + 1 : startYear;
    elapsedMonthKeys.push(`${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}`);
  }

  const label = `SA Tax Year ${startYear}/${String(endYear).slice(2)} (1 Mar ${startYear} – ${isLeap ? '29' : '28'} Feb ${endYear})`;

  return {
    startYear,
    endYear,
    startDateStr,
    endDateStr,
    elapsedMonths,
    elapsedMonthKeys,
    label,
  };
}

/**
 * Maps a `YYYY-MM` billing month to its South African tax year key.
 * SA tax year runs 1 March – 28/29 February (e.g. `2026-03`..`2027-02` -> `FY2027`).
 */
export function getSaTaxYearKeyForBillingMonth(billingMonth: string): string | null {
  const trimmed = (billingMonth || '').trim();
  const match = trimmed.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const fyYear = month >= SA_TAX_YEAR_START_MONTH ? year + 1 : year;
  return `FY${fyYear}`;
}
