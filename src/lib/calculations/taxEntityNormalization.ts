/**
 * Pure Tier 4 Tax Entity Normalization Helper
 *
 * Unifies the existing tax-entity enum drift across portfolio models with zero DB schema churn:
 * - RentalProperty / FlipProject / InvestorProfile: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax'
 * - DevelopmentProject: 'Company (27%)' | 'Individual' | 'Trust'
 * - FundingSource: no taxEntityType field (resolved via linkedDealId, else unlinked pool)
 */

import type {
  DevelopmentProject,
  FlipProject,
  FundingSource,
  InvestorProfile,
  RentalProperty,
} from '@/types';

export type CanonicalTaxEntityBucket = 'Company (27%)' | 'Individual' | 'Trust' | 'Pre-Tax';

export type TaxEntityFilterValue = 'All Entities' | CanonicalTaxEntityBucket;

export const TAX_ENTITY_FILTER_OPTIONS: readonly TaxEntityFilterValue[] = [
  'All Entities',
  'Company (27%)',
  'Individual',
  'Trust',
  'Pre-Tax',
];

/**
 * Normalizes any module's tax entity string into a canonical Workbench filter bucket.
 * Falls back to `defaultTaxEntityType` when the asset override is unset.
 */
export function normalizeTaxEntityBucket(
  raw?: string | null,
  defaultTaxEntityType?: InvestorProfile['defaultTaxEntityType'] | string | null
): CanonicalTaxEntityBucket {
  const candidate = (raw && raw.trim()) || (defaultTaxEntityType && defaultTaxEntityType.trim()) || 'Company (27%)';

  if (candidate === 'Individual (45%)' || candidate === 'Individual') {
    return 'Individual';
  }
  if (candidate === 'Trust') {
    return 'Trust';
  }
  if (candidate === 'Pre-Tax') {
    return 'Pre-Tax';
  }
  return 'Company (27%)';
}

export function matchesTaxEntityFilter(
  raw: string | null | undefined,
  defaultTaxEntityType: InvestorProfile['defaultTaxEntityType'] | string | null | undefined,
  filter: TaxEntityFilterValue
): boolean {
  if (filter === 'All Entities') return true;
  return normalizeTaxEntityBucket(raw, defaultTaxEntityType) === filter;
}

export interface FundingEntityPartitionResult {
  matched: FundingSource[];
  unlinkedPortfolioFacilities: FundingSource[];
}

/**
 * Partitions FundingSource rows for the Workbench Tax Entity Filter:
 * - When `filter === 'All Entities'`, returns all facilities in `matched`.
 * - Otherwise, resolves each facility's `linkedDealId` against owned rentals/flips/developments;
 *   unlinked facilities (general liquidity / standby lines) are returned separately in
 *   `unlinkedPortfolioFacilities` so total portfolio debt never silently disappears.
 */
export function partitionFundingByTaxEntity(
  funding: ReadonlyArray<FundingSource>,
  context: {
    rentals?: ReadonlyArray<Pick<RentalProperty, 'id' | 'taxEntityTypeOverride'>>;
    flips?: ReadonlyArray<Pick<FlipProject, 'id' | 'taxEntityType' | 'linkedFundingIds'>>;
    developments?: ReadonlyArray<Pick<DevelopmentProject, 'id' | 'taxEntityType' | 'linkedFundingSourceId'>>;
    defaultTaxEntityType?: InvestorProfile['defaultTaxEntityType'] | string | null;
  },
  filter: TaxEntityFilterValue
): FundingEntityPartitionResult {
  const list = Array.isArray(funding) ? funding.filter(Boolean) : [];
  if (filter === 'All Entities') {
    return { matched: list, unlinkedPortfolioFacilities: [] };
  }

  const entityByDealId = new Map<string, CanonicalTaxEntityBucket>();
  const entityBucketsByFundingId = new Map<string, Set<CanonicalTaxEntityBucket>>();
  const addReverseFundingEntity = (fundingId: string | undefined | null, bucket: CanonicalTaxEntityBucket) => {
    const cleanId = typeof fundingId === 'string' ? fundingId.trim() : '';
    if (!cleanId) return;
    let set = entityBucketsByFundingId.get(cleanId);
    if (!set) {
      set = new Set<CanonicalTaxEntityBucket>();
      entityBucketsByFundingId.set(cleanId, set);
    }
    set.add(bucket);
  };

  for (const r of context.rentals || []) {
    if (!r?.id) continue;
    entityByDealId.set(
      r.id,
      normalizeTaxEntityBucket(r.taxEntityTypeOverride, context.defaultTaxEntityType)
    );
  }
  for (const f of context.flips || []) {
    if (!f?.id) continue;
    const bucket = normalizeTaxEntityBucket(f.taxEntityType, context.defaultTaxEntityType);
    entityByDealId.set(f.id, bucket);
    for (const fid of f.linkedFundingIds || []) {
      addReverseFundingEntity(fid, bucket);
    }
  }
  for (const d of context.developments || []) {
    if (!d?.id) continue;
    const bucket = normalizeTaxEntityBucket(d.taxEntityType, context.defaultTaxEntityType);
    entityByDealId.set(d.id, bucket);
    if (d.linkedFundingSourceId) {
      addReverseFundingEntity(d.linkedFundingSourceId, bucket);
    }
  }

  const matched: FundingSource[] = [];
  const unlinkedPortfolioFacilities: FundingSource[] = [];

  for (const fs of list) {
    const dealId = (fs.linkedDealId || '').trim();
    if (dealId && entityByDealId.has(dealId)) {
      if (entityByDealId.get(dealId) === filter) {
        matched.push(fs);
      }
      continue;
    }
    const reverseBuckets = entityBucketsByFundingId.get(fs.id);
    if (reverseBuckets) {
      if (reverseBuckets.has(filter)) {
        matched.push(fs);
      }
      continue;
    }
    unlinkedPortfolioFacilities.push(fs);
  }

  return { matched, unlinkedPortfolioFacilities };
}
