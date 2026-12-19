import type { RentalProperty } from '@/types';
import { calculatePropertyArrears } from './arrears';
import { calculateRentalCashflow } from './propertyMetrics';

export const UNGROUPED_PORTFOLIO_KEY = '__ungrouped__';

export interface PortfolioGroupBucket {
  /** Case-folded key (lowercase canonical name) or UNGROUPED_PORTFOLIO_KEY */
  key: string;
  /** Canonical display label (first-seen casing) or 'Ungrouped' */
  groupName: string;
  isUngrouped: boolean;
  properties: RentalProperty[];
  propertyCount: number;
  totalUnits: number;
  totalMonthlyRentZAR: number;
  totalArrearsZAR: number;
}

/**
 * Collapses repeated whitespace and trims a portfolio group label.
 * Empty/blank strings normalize to `undefined`.
 */
export function normalizePortfolioGroupName(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Extracts sorted, deduplicated non-empty portfolio group names.
 * Deduplicates case-insensitively while preserving the first-seen casing.
 */
export function extractPortfolioGroups(rentals: RentalProperty[] = []): string[] {
  const seen = new Map<string, string>();
  for (const r of rentals) {
    const normalized = normalizePortfolioGroupName(r?.portfolioGroup);
    if (!normalized) continue;
    const foldedKey = normalized.toLowerCase();
    if (!seen.has(foldedKey)) {
      seen.set(foldedKey, normalized);
    }
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, 'en-ZA', { sensitivity: 'base' })
  );
}

/**
 * Groups rentals into ordered portfolio buckets with canonical rent, unit, and arrears totals.
 * - Normalizes whitespace and folds group names case-insensitively (preserving first-seen casing).
 * - Uses `calculateRentalCashflow(r).totalGrossIncomeZAR` so folder totals match the cards inside.
 * - Appends `Ungrouped` last (only when at least 1 property has no portfolio group).
 */
export function groupRentalsByPortfolio(rentals: RentalProperty[] = []): PortfolioGroupBucket[] {
  const namedBuckets = new Map<
    string,
    { groupName: string; properties: RentalProperty[] }
  >();
  const ungrouped: RentalProperty[] = [];

  for (const r of rentals) {
    if (!r) continue;
    const normalized = normalizePortfolioGroupName(r.portfolioGroup);
    if (!normalized) {
      ungrouped.push(r);
      continue;
    }
    const foldedKey = normalized.toLowerCase();
    const existing = namedBuckets.get(foldedKey);
    if (existing) {
      existing.properties.push(r);
    } else {
      namedBuckets.set(foldedKey, { groupName: normalized, properties: [r] });
    }
  }

  const buildBucket = (
    key: string,
    groupName: string,
    isUngrouped: boolean,
    properties: RentalProperty[]
  ): PortfolioGroupBucket => {
    let totalUnits = 0;
    let totalMonthlyRentZAR = 0;
    let totalArrearsZAR = 0;

    for (const prop of properties) {
      totalUnits += Math.max(1, prop.leases?.length || prop.numberOfUnits || 1);
      totalMonthlyRentZAR += calculateRentalCashflow(prop).totalGrossIncomeZAR;
      totalArrearsZAR += Math.max(0, calculatePropertyArrears(prop).totalArrearsZAR);
    }

    return {
      key,
      groupName,
      isUngrouped,
      properties,
      propertyCount: properties.length,
      totalUnits,
      totalMonthlyRentZAR: Math.round(totalMonthlyRentZAR),
      totalArrearsZAR: Math.round(totalArrearsZAR),
    };
  };

  const orderedNamed = Array.from(namedBuckets.entries())
    .sort(([, a], [, b]) =>
      a.groupName.localeCompare(b.groupName, 'en-ZA', { sensitivity: 'base' })
    )
    .map(([key, entry]) => buildBucket(key, entry.groupName, false, entry.properties));

  if (ungrouped.length > 0) {
    orderedNamed.push(buildBucket(UNGROUPED_PORTFOLIO_KEY, 'Ungrouped', true, ungrouped));
  }

  return orderedNamed;
}
