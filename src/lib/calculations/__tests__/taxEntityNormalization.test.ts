import { describe, it, expect } from 'vitest';
import {
  matchesTaxEntityFilter,
  normalizeTaxEntityBucket,
  partitionFundingByTaxEntity,
} from '../taxEntityNormalization';
import type { FundingSource } from '@/types';

describe('taxEntityNormalization', () => {
  it('normalizes Individual (45%) and Individual into the same canonical bucket', () => {
    expect(normalizeTaxEntityBucket('Individual (45%)', 'Company (27%)')).toBe('Individual');
    expect(normalizeTaxEntityBucket('Individual', 'Company (27%)')).toBe('Individual');
    expect(normalizeTaxEntityBucket('Trust', 'Company (27%)')).toBe('Trust');
    expect(normalizeTaxEntityBucket('Pre-Tax', 'Company (27%)')).toBe('Pre-Tax');
    expect(normalizeTaxEntityBucket('Company (27%)', 'Individual (45%)')).toBe('Company (27%)');
  });

  it('inherits investorProfile.defaultTaxEntityType when asset override is unset', () => {
    expect(normalizeTaxEntityBucket(undefined, 'Individual (45%)')).toBe('Individual');
    expect(normalizeTaxEntityBucket('', 'Pre-Tax')).toBe('Pre-Tax');
    expect(normalizeTaxEntityBucket(null, undefined)).toBe('Company (27%)');
  });

  it('matches TaxEntityFilterValue accurately', () => {
    expect(matchesTaxEntityFilter('Individual (45%)', 'Company (27%)', 'All Entities')).toBe(true);
    expect(matchesTaxEntityFilter('Individual (45%)', 'Company (27%)', 'Individual')).toBe(true);
    expect(matchesTaxEntityFilter('Individual', 'Company (27%)', 'Individual')).toBe(true);
    expect(matchesTaxEntityFilter('Trust', 'Company (27%)', 'Trust')).toBe(true);
    expect(matchesTaxEntityFilter('Trust', 'Company (27%)', 'Company (27%)')).toBe(false);
  });

  it('partitions FundingSource rows into entity-matched vs unlinkedPortfolioFacilities', () => {
    const funding: FundingSource[] = [
      { id: 'f-co', lenderName: 'Co Loan', linkedDealId: 'r-co' },
      { id: 'f-trust', lenderName: 'Trust Loan', linkedDealId: 'd-trust' },
      { id: 'f-pool', lenderName: 'General Standby Line' },
      { id: 'f-orphan', lenderName: 'Old Deal Loan', linkedDealId: 'missing-id' },
    ] as FundingSource[];

    const context = {
      rentals: [{ id: 'r-co', taxEntityTypeOverride: 'Company (27%)' as const }],
      flips: [],
      developments: [{ id: 'd-trust', taxEntityType: 'Trust' as const }],
      defaultTaxEntityType: 'Company (27%)' as const,
    };

    const allRes = partitionFundingByTaxEntity(funding, context, 'All Entities');
    expect(allRes.matched).toHaveLength(4);
    expect(allRes.unlinkedPortfolioFacilities).toHaveLength(0);

    const trustRes = partitionFundingByTaxEntity(funding, context, 'Trust');
    expect(trustRes.matched.map((f) => f.id)).toEqual(['f-trust']);
    expect(trustRes.unlinkedPortfolioFacilities.map((f) => f.id)).toEqual(['f-pool', 'f-orphan']);

    const coRes = partitionFundingByTaxEntity(funding, context, 'Company (27%)');
    expect(coRes.matched.map((f) => f.id)).toEqual(['f-co']);
    expect(coRes.unlinkedPortfolioFacilities.map((f) => f.id)).toEqual(['f-pool', 'f-orphan']);
  });
});
