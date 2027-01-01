import { describe, it, expect, beforeEach } from 'vitest';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import {
  countProposalOverrides,
  diffCommittedProposalCopyOverrides,
  normalizeProposalDealSource,
  parseColonBullet,
  pruneProposalCopyOverrides,
  sanitizeProposalOverridesMap,
} from '@/lib/proposalCopy';
import { sanitizeTelemetryProperties } from '@/lib/analytics/posthogClient';
import { formatProposalPitchForWhatsApp } from '@/lib/whatsappFormatter';
import { serializePortfolioBackupJSON } from '@/lib/export/portfolioJsonBackup';
import type { ProposalCopyOverrides } from '@/types';

describe('Proposal Copy Overrides (Store + Helpers + WhatsApp)', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('sets sparse overrides, stamps updatedAt, removes undefined keys, and deletes dealId when empty', () => {
    const store = usePortfolioStore.getState();

    store.setProposalCopyOverride('deal-1', {
      executiveSummary: 'Custom executive summary for syndicate.',
      strategyIntro: { flip: 'Custom flip holding burn narrative.' },
    });

    let entry = usePortfolioStore.getState().proposalOverridesByDealId['deal-1'];
    expect(entry).toBeDefined();
    expect(entry.executiveSummary).toBe('Custom executive summary for syndicate.');
    expect(entry.strategyIntro?.flip).toBe('Custom flip holding burn narrative.');
    expect(typeof entry.updatedAt).toBe('string');
    expect(countProposalOverrides(entry)).toBe(2);

    // Setting executiveSummary to undefined removes it while preserving strategyIntro
    usePortfolioStore.getState().setProposalCopyOverride('deal-1', {
      executiveSummary: undefined,
    });
    entry = usePortfolioStore.getState().proposalOverridesByDealId['deal-1'];
    expect(entry.executiveSummary).toBeUndefined();
    expect(entry.strategyIntro?.flip).toBe('Custom flip holding burn narrative.');
    expect(countProposalOverrides(entry)).toBe(1);

    // Removing the last strategyIntro key deletes the entire dealId entry
    usePortfolioStore.getState().setProposalCopyOverride('deal-1', {
      strategyIntro: { flip: undefined },
    });
    expect(usePortfolioStore.getState().proposalOverridesByDealId['deal-1']).toBeUndefined();
  });

  it('resets individual fields (including strategy-scoped strategyIntro) and preserves siblings', () => {
    const store = usePortfolioStore.getState();
    store.setProposalCopyOverride('deal-2', {
      executiveSummary: 'Custom exec',
      sponsorMandate: 'Custom mandate',
      strategyIntro: {
        flip: 'Flip custom',
        brrrr: 'BRRRR custom',
      },
      customStrengths: ['Yield Advantage: 11.4% net cap rate'],
      customMitigants: ['Vacancy Buffer: 12-month corporate headlease'],
      customConditionsNote: 'Subject to 14-day due diligence.',
    });

    expect(countProposalOverrides(usePortfolioStore.getState().proposalOverridesByDealId['deal-2'])).toBe(7);

    // Reset only flip strategyIntro -> brrrr must remain
    usePortfolioStore.getState().resetProposalCopyField('deal-2', 'strategyIntro', 'flip');
    let entry = usePortfolioStore.getState().proposalOverridesByDealId['deal-2'];
    expect(entry.strategyIntro?.flip).toBeUndefined();
    expect(entry.strategyIntro?.brrrr).toBe('BRRRR custom');

    // Reset brrrr -> strategyIntro key itself removed
    usePortfolioStore.getState().resetProposalCopyField('deal-2', 'strategyIntro', 'brrrr');
    entry = usePortfolioStore.getState().proposalOverridesByDealId['deal-2'];
    expect(entry.strategyIntro).toBeUndefined();

    // Reset scalar field
    usePortfolioStore.getState().resetProposalCopyField('deal-2', 'sponsorMandate');
    expect(usePortfolioStore.getState().proposalOverridesByDealId['deal-2'].sponsorMandate).toBeUndefined();
    expect(usePortfolioStore.getState().proposalOverridesByDealId['deal-2'].executiveSummary).toBe('Custom exec');
  });

  it('supports full deal rollback and 5-second Undo snapshot restore', () => {
    usePortfolioStore.getState().setProposalCopyOverride('deal-3', {
      executiveSummary: 'Edited summary',
      customConditionsNote: '2nd mortgage bond required.',
    });

    const snapshot: ProposalCopyOverrides = JSON.parse(
      JSON.stringify(usePortfolioStore.getState().proposalOverridesByDealId['deal-3'])
    );

    usePortfolioStore.getState().resetProposalCopyOverrides('deal-3');
    expect(usePortfolioStore.getState().proposalOverridesByDealId['deal-3']).toBeUndefined();

    usePortfolioStore.getState().restoreProposalCopyOverrides('deal-3', snapshot);
    expect(usePortfolioStore.getState().proposalOverridesByDealId['deal-3']).toEqual(snapshot);
  });

  it('purges proposalOverridesByDealId on resetToDemoData() and clearAllData(), and restores on importPortfolioJSON()', () => {
    usePortfolioStore.getState().setProposalCopyOverride('deal-private', {
      executiveSummary: 'Confidential investor memo',
    });
    expect(Object.keys(usePortfolioStore.getState().proposalOverridesByDealId)).toHaveLength(1);

    usePortfolioStore.getState().resetToDemoData();
    expect(usePortfolioStore.getState().proposalOverridesByDealId).toEqual({});

    usePortfolioStore.getState().setProposalCopyOverride('deal-private-2', {
      customConditionsNote: 'Private covenant',
    });
    usePortfolioStore.getState().clearAllData();
    expect(usePortfolioStore.getState().proposalOverridesByDealId).toEqual({});

    const imported = usePortfolioStore.getState().importPortfolioJSON(
      JSON.stringify({
        rentals: [],
        flips: [],
        funding: [],
        opportunities: [],
        developments: [],
        tasks: [],
        proposalOverridesByDealId: {
          'imp-1': { executiveSummary: 'Imported summary' },
          'imp-empty': { customConditionsNote: '   ' },
        },
      })
    );
    expect(imported).toBe(true);
    expect(usePortfolioStore.getState().proposalOverridesByDealId['imp-1']?.executiveSummary).toBe(
      'Imported summary'
    );
    expect(usePortfolioStore.getState().proposalOverridesByDealId['imp-empty']).toBeUndefined();
  });

  it('cleans up proposalOverridesByDealId when deleting rentals, flips, opportunities, or developments', () => {
    const state = usePortfolioStore.getState();
    const rentalId = state.rentals[0]?.id;
    const flipId = state.flips[0]?.id;
    const oppId = state.opportunities[0]?.id;
    const devId = state.developments[0]?.id;

    expect(rentalId && flipId && oppId && devId).toBeTruthy();

    state.setProposalCopyOverride(rentalId!, { executiveSummary: 'R' });
    state.setProposalCopyOverride(flipId!, { executiveSummary: 'F' });
    state.setProposalCopyOverride(oppId!, { executiveSummary: 'O' });
    state.setProposalCopyOverride(devId!, { executiveSummary: 'D' });

    usePortfolioStore.getState().deleteRental(rentalId!);
    expect(usePortfolioStore.getState().proposalOverridesByDealId[rentalId!]).toBeUndefined();

    usePortfolioStore.getState().deleteFlip(flipId!);
    expect(usePortfolioStore.getState().proposalOverridesByDealId[flipId!]).toBeUndefined();

    usePortfolioStore.getState().deleteOpportunity(oppId!);
    expect(usePortfolioStore.getState().proposalOverridesByDealId[oppId!]).toBeUndefined();

    usePortfolioStore.getState().deleteDevelopment(devId!);
    expect(usePortfolioStore.getState().proposalOverridesByDealId[devId!]).toBeUndefined();
  });

  it('migrates opportunity proposal copy overrides when promoting to Flip, Rental, or Development', () => {
    const opp = usePortfolioStore.getState().opportunities[0];
    expect(opp).toBeDefined();

    usePortfolioStore.getState().setProposalCopyOverride(opp.id, {
      executiveSummary: 'Promoted deal narrative',
      customConditionsNote: 'Promoted covenant',
    });

    usePortfolioStore.getState().promoteOpportunityToFlip(opp.id);
    const createdFlip = usePortfolioStore.getState().flips[0];
    expect(
      usePortfolioStore.getState().proposalOverridesByDealId[createdFlip.id]?.executiveSummary
    ).toBe('Promoted deal narrative');
    expect(
      usePortfolioStore.getState().proposalOverridesByDealId[opp.id]?.executiveSummary
    ).toBe('Promoted deal narrative');

    usePortfolioStore.getState().promoteOpportunityToRental(opp.id);
    const createdRental = usePortfolioStore.getState().rentals[0];
    expect(
      usePortfolioStore.getState().proposalOverridesByDealId[createdRental.id]?.customConditionsNote
    ).toBe('Promoted covenant');

    const newDevId = usePortfolioStore.getState().promoteOpportunityToDevelopment(opp.id);
    expect(
      usePortfolioStore.getState().proposalOverridesByDealId[newDevId]?.executiveSummary
    ).toBe('Promoted deal narrative');
  });

  it('parses Title: Detail bullets and sanitizes malformed override maps', () => {
    expect(parseColonBullet('Day-1 Equity: 22% below valuation')).toEqual({
      title: 'Day-1 Equity',
      detail: '22% below valuation',
    });
    expect(parseColonBullet('Plain bullet without colon')).toEqual({
      detail: 'Plain bullet without colon',
    });

    expect(pruneProposalCopyOverrides({ customConditionsNote: '   ' })).toBeUndefined();
    expect(pruneProposalCopyOverrides({ dealThesisQuote: '   ' })).toBeUndefined();
    expect(sanitizeProposalOverridesMap(null)).toEqual({});
    expect(sanitizeProposalOverridesMap(['bad'])).toEqual({});
    expect(
      sanitizeProposalOverridesMap({
        'deal-a': {
          executiveSummary: 'Valid',
          dealThesisQuote: 'Custom highlight quote',
          customStrengths: ['One: Two', 123],
          strategyIntro: { flip: 'Flip copy', invalidKey: 'ignored' },
        },
        'deal-empty': { customConditionsNote: '', dealThesisQuote: '  ' },
      })
    ).toEqual({
      'deal-a': {
        executiveSummary: 'Valid',
        dealThesisQuote: 'Custom highlight quote',
        customStrengths: ['One: Two'],
        strategyIntro: { flip: 'Flip copy' },
        updatedAt: expect.any(String),
      },
    });
  });

  it('supports dealThesisQuote override count, per-field reset, and WhatsApp Value-Add Thesis propagation', () => {
    usePortfolioStore.getState().setProposalCopyOverride('deal-thesis-1', {
      executiveSummary: 'Custom exec',
      dealThesisQuote: 'Turnkey Heritage Victorian upgrade.',
    });

    let entry = usePortfolioStore.getState().proposalOverridesByDealId['deal-thesis-1'];
    expect(countProposalOverrides(entry)).toBe(2);
    expect(entry.dealThesisQuote).toBe('Turnkey Heritage Victorian upgrade.');

    const whatsappText = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-thesis-1',
        title: 'Heritage Loft',
        address: '74 Kloof Street',
        city: 'Cape Town',
        purchasePrice: 3_800_000,
        acquisitionCosts: 315_000,
        renovationBudget: 750_000,
        targetExitPrice: 5_650_000,
        notes: 'Internal deal notes',
      },
      strategy: 'Flip',
      capitalRequested: 1_800_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 14,
      securityType: '2nd Mortgage Bond',
      notes: entry.dealThesisQuote,
    });
    expect(whatsappText).toContain('Value-Add Thesis: "Turnkey Heritage Victorian upgrade."');

    usePortfolioStore.getState().resetProposalCopyField('deal-thesis-1', 'dealThesisQuote');
    entry = usePortfolioStore.getState().proposalOverridesByDealId['deal-thesis-1'];
    expect(entry.dealThesisQuote).toBeUndefined();
    expect(countProposalOverrides(entry)).toBe(1);
  });

  it('appends SPECIAL CONDITIONS / COVENANTS to WhatsApp pitch only when customConditionsNote is set', () => {
    const baseParams = {
      deal: {
        id: 'opp-wa-1',
        title: 'Sandton Walk-Up',
        address: '10 West Street',
        city: 'Johannesburg',
        purchasePrice: 1_200_000,
        acquisitionCosts: 60_000,
        renovationBudget: 150_000,
        targetExitPrice: 1_850_000,
      },
      strategy: 'Flip' as const,
      capitalRequested: 1_000_000,
      fundingOfferType: 'Fixed Interest' as const,
      offeredRate: 14,
      securityType: '2nd Mortgage Bond',
    };

    const withoutConditions = formatProposalPitchForWhatsApp(baseParams);
    expect(withoutConditions).not.toContain('SPECIAL CONDITIONS / COVENANTS');

    const withConditions = formatProposalPitchForWhatsApp({
      ...baseParams,
      customConditionsNote: 'Drawdown subject to QS Stage 1 certificate.',
    });
    expect(withConditions).toContain('*SPECIAL CONDITIONS / COVENANTS*');
    expect(withConditions).toContain('• Drawdown subject to QS Stage 1 certificate.');
  });

  it('persists facilityTermMonths, fundingPosition, and drawdownMode without inflating copy override count and preserves them across narrative copy resets', () => {
    usePortfolioStore.getState().setProposalCopyOverride('rental-3', {
      executiveSummary: 'Custom narrative',
      facilityTermMonths: 24,
      fundingPosition: 'second_charge',
      drawdownMode: 'phased_scurve',
    });

    const saved = usePortfolioStore.getState().proposalOverridesByDealId['rental-3'];
    expect(saved).toBeDefined();
    expect(saved.facilityTermMonths).toBe(24);
    expect(saved.fundingPosition).toBe('second_charge');
    expect(saved.drawdownMode).toBe('phased_scurve');
    expect(countProposalOverrides(saved)).toBe(1);

    // Sanitization preserves valid structurer fields and clamps invalid ones
    const sanitized = sanitizeProposalOverridesMap({
      'rental-3': {
        facilityTermMonths: 24.4,
        fundingPosition: 'second_charge',
        drawdownMode: 'phased_scurve',
      },
      'bad-only': {
        facilityTermMonths: -5,
        fundingPosition: 'invalid_pos',
        drawdownMode: 'invalid_mode',
      },
    });
    expect(sanitized['rental-3']?.facilityTermMonths).toBe(24);
    expect(sanitized['bad-only']).toBeUndefined();

    // Resetting narrative copy preserves structurer settings
    usePortfolioStore.getState().resetProposalCopyOverrides('rental-3');
    const afterCopyReset = usePortfolioStore.getState().proposalOverridesByDealId['rental-3'];
    expect(afterCopyReset).toBeDefined();
    expect(afterCopyReset.executiveSummary).toBeUndefined();
    expect(afterCopyReset.facilityTermMonths).toBe(24);
    expect(afterCopyReset.fundingPosition).toBe('second_charge');
    expect(afterCopyReset.drawdownMode).toBe('phased_scurve');
    expect(countProposalOverrides(afterCopyReset)).toBe(0);

    // Full store reset clears everything
    usePortfolioStore.getState().resetToDemoData();
    expect(usePortfolioStore.getState().proposalOverridesByDealId['rental-3']).toBeUndefined();
  });

  it('round-trips proposalOverridesByDealId through shared JSON backup serializer and excludes aiSettings', () => {
    usePortfolioStore.getState().setProposalCopyOverride('deal-backup-1', {
      executiveSummary: 'Exported memo for syndicate backup',
      customConditionsNote: 'Subject to clean Title Deed.',
    });

    const json = serializePortfolioBackupJSON(usePortfolioStore.getState());
    const parsed = JSON.parse(json);
    expect(parsed.proposalOverridesByDealId?.['deal-backup-1']?.executiveSummary).toBe(
      'Exported memo for syndicate backup'
    );
    expect(parsed.aiSettings).toBeUndefined();

    // Reset clears in-memory state, then restore brings proposalOverridesByDealId back
    usePortfolioStore.getState().resetToDemoData();
    expect(usePortfolioStore.getState().proposalOverridesByDealId).toEqual({});

    const restored = usePortfolioStore.getState().importPortfolioJSON(json);
    expect(restored).toBe(true);
    expect(
      usePortfolioStore.getState().proposalOverridesByDealId['deal-backup-1']?.executiveSummary
    ).toBe('Exported memo for syndicate backup');
    expect(
      usePortfolioStore.getState().proposalOverridesByDealId['deal-backup-1']?.customConditionsNote
    ).toBe('Subject to clean Title Deed.');

    // Legacy JSON backup without proposalOverridesByDealId falls back safely to {}
    const legacyRestored = usePortfolioStore.getState().importPortfolioJSON(
      JSON.stringify({ rentals: [], flips: [], funding: [], opportunities: [] })
    );
    expect(legacyRestored).toBe(true);
    expect(usePortfolioStore.getState().proposalOverridesByDealId).toEqual({});
  });
});

describe('Proposal Copy Override Telemetry Helpers', () => {
  it('normalizes all DealSource variants and unknown sources to the 6-value enum', () => {
    expect(normalizeProposalDealSource('Sheriff Auction')).toBe('auction');
    expect(normalizeProposalDealSource('High-Street Auction')).toBe('auction');
    expect(normalizeProposalDealSource('iGrow Rentals')).toBe('igrow');
    expect(normalizeProposalDealSource('Direct Owner')).toBe('direct_owner');
    expect(normalizeProposalDealSource('Private Agent')).toBe('private_agent');
    expect(normalizeProposalDealSource('Distressed Sale / Repo')).toBe('distressed_repo');
    expect(normalizeProposalDealSource(undefined)).toBe('other');
    expect(normalizeProposalDealSource(null)).toBe('other');
    expect(normalizeProposalDealSource('Developer Mandate')).toBe('other');
  });

  it('diffs all 7 narrative slots, computes lengthDelta accurately, and ignores structurer fields', () => {
    const prev: ProposalCopyOverrides = {
      executiveSummary: 'Unchanged executive summary text.',
      strategyIntro: {
        flip: 'Old flip intro',
        rental: 'Existing rental intro',
      },
      facilityTermMonths: 12,
      fundingPosition: 'first_charge',
      drawdownMode: 'lump_sum',
    };

    const next: ProposalCopyOverrides = {
      executiveSummary: 'Unchanged executive summary text.',
      dealThesisQuote: 'x'.repeat(100), // default 100 -> similar
      sponsorMandate: 'x'.repeat(50), // default 100 -> shorter (< 85)
      strategyIntro: {
        flip: 'Updated flip intro text that is much longer than the default copy.', // default 40 -> longer
        rental: 'Modified rental intro that must be ignored when flip is active',
      },
      customStrengths: ['  Strong yield  ', '', 'Low vacancy'], // "Strong yield Low vacancy" = 24 chars, default 24 -> similar
      customMitigants: ['Short risk'], // 10 chars, default 50 -> shorter
      customConditionsNote: 'Subject to bond approval.', // default 0 -> longer
      facilityTermMonths: 24,
      fundingPosition: 'second_charge',
      drawdownMode: 'phased_scurve',
    };

    const signals = diffCommittedProposalCopyOverrides(prev, next, 'flip', {
      executive_summary: 33,
      deal_thesis_quote: 100,
      sponsor_mandate: 100,
      strategy_intro: 40,
      custom_strengths: 24,
      custom_mitigants: 50,
      custom_conditions_note: 0,
    });

    expect(signals).toEqual([
      { field: 'deal_thesis_quote', lengthDelta: 'similar' },
      { field: 'sponsor_mandate', lengthDelta: 'shorter' },
      { field: 'strategy_intro', lengthDelta: 'longer' },
      { field: 'custom_strengths', lengthDelta: 'similar' },
      { field: 'custom_mitigants', lengthDelta: 'shorter' },
      { field: 'custom_conditions_note', lengthDelta: 'longer' },
    ]);
  });

  it('skips cleared or whitespace-only slots and treats non-active strategyIntro changes as no-ops', () => {
    const prev: ProposalCopyOverrides = {
      executiveSummary: 'Previous custom summary',
      customStrengths: ['Old strength'],
      customConditionsNote: 'Old condition',
    };

    const next: ProposalCopyOverrides = {
      executiveSummary: '   ',
      customStrengths: ['   ', ''],
      customConditionsNote: undefined,
      strategyIntro: {
        brrrr: 'Only modified non-active strategy',
      },
      facilityTermMonths: 18,
      fundingPosition: 'first_charge',
      drawdownMode: 'phased_scurve',
    };

    expect(
      diffCommittedProposalCopyOverrides(prev, next, 'rental', {
        executive_summary: 20,
        custom_strengths: 20,
        custom_conditions_note: 0,
        strategy_intro: 20,
      })
    ).toEqual([]);
  });

  it('passes boundary lengthDelta thresholds (0.85x and 1.15x) cleanly', () => {
    const signals = diffCommittedProposalCopyOverrides(
      undefined,
      {
        executiveSummary: 'x'.repeat(84),
        dealThesisQuote: 'x'.repeat(85),
        sponsorMandate: 'x'.repeat(115),
        customConditionsNote: 'x'.repeat(116),
      },
      'flip',
      {
        executive_summary: 100,
        deal_thesis_quote: 100,
        sponsor_mandate: 100,
        custom_conditions_note: 100,
      }
    );

    expect(signals).toEqual([
      { field: 'executive_summary', lengthDelta: 'shorter' },
      { field: 'deal_thesis_quote', lengthDelta: 'similar' },
      { field: 'sponsor_mandate', lengthDelta: 'similar' },
      { field: 'custom_conditions_note', lengthDelta: 'longer' },
    ]);
  });

  it('passes proposal_copy_overridden and proposal_copy_reset payloads intact through sanitizeTelemetryProperties', () => {
    const overriddenPayload = {
      field: 'executive_summary',
      strategy: 'flip',
      dealSource: 'auction',
      lengthDelta: 'longer',
    };
    expect(sanitizeTelemetryProperties(overriddenPayload)).toEqual(overriddenPayload);

    const fieldResetPayload = {
      scope: 'field',
      field: 'strategy_intro',
      strategy: 'brrrr',
      dealSource: 'distressed_repo',
    };
    expect(sanitizeTelemetryProperties(fieldResetPayload)).toEqual(fieldResetPayload);

    const allResetPayload = {
      scope: 'all',
      field: 'all',
      resetCount: 4,
      strategy: 'development',
      dealSource: 'other',
    };
    expect(sanitizeTelemetryProperties(allResetPayload)).toEqual(allResetPayload);
  });
});
