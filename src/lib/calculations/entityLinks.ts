import type { DevelopmentProject, FlipProject, FundingSource } from '@/types';

/**
 * Shared predicate matching a FundingSource to a FlipProject via either side of the link.
 */
export function isFundingLinkedToFlip(
  f: FundingSource | null | undefined,
  flip: Pick<FlipProject, 'id' | 'linkedFundingIds'> | null | undefined
): boolean {
  if (!f || !flip) return false;
  return f.linkedDealId === flip.id || (flip.linkedFundingIds || []).includes(f.id);
}

/**
 * Shared predicate matching a FundingSource to a DevelopmentProject via either side of the link.
 */
export function isFundingLinkedToDevelopment(
  f: FundingSource | null | undefined,
  dev: Pick<DevelopmentProject, 'id' | 'linkedFundingSourceId'> | null | undefined
): boolean {
  if (!f || !dev) return false;
  return f.id === dev.linkedFundingSourceId || f.linkedDealId === dev.id;
}

/**
 * Shared predicate identifying unallocated general liquidity / operational reserve facilities.
 */
export function isUnallocatedLiquidityFacility(f: FundingSource | null | undefined): boolean {
  if (!f) return false;
  return (
    !f.linkedDealId ||
    f.linkedDealName === 'General Portfolio Liquidity' ||
    f.linkedDealName === 'General Operational Reserve' ||
    f.linkedDealName === 'Liquid Operational Reserve'
  );
}
