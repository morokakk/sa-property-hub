import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_RENTALS, INITIAL_FLIPS, INITIAL_OPPORTUNITIES, INITIAL_INVESTOR_PROFILE } from '@/lib/store/initialData';
import { renderAgencyContactLinks } from '@/components/rentals/RentalCardHeader';
import { mapProfile, mapRentals, mapFlips, mapOpportunities } from '@/lib/db/migrateToCloud';
import { unmapProfile, unmapRentals, unmapFlips, unmapOpportunities } from '@/lib/db/hydrateFromCloud';
import * as propertyMetrics from '@/lib/calculations/propertyMetrics';
import RentalForecastSection from '@/components/rentals/RentalForecastSection';

describe('Tier-P2 Hardening Verification', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('SEC-V2-05: auto-mints statementToken on newly added leases while leaving demo leases un-tokenized', () => {
    const demoRental = usePortfolioStore.getState().rentals.find((r) => r.id === 'prop-1');
    expect(demoRental?.leases[0]?.statementToken).toBeUndefined();

    const baseRental = {
      ...INITIAL_RENTALS[0],
      id: 'prop-new-token-test',
      title: 'New Tokenized Unit',
      leases: [
        {
          ...INITIAL_RENTALS[0].leases[0],
          id: 'lease-new-1',
          statementToken: undefined,
        },
      ],
    };

    usePortfolioStore.getState().addRental(baseRental);
    const created = usePortfolioStore.getState().rentals.find((r) => r.id === 'prop-new-token-test');
    expect(created?.leases[0]?.statementToken).toBeTruthy();
    expect(typeof created?.leases[0]?.statementToken).toBe('string');
  });

  it('SEC-V2-05: normalizes SA local 0xx agency phone numbers to 27xx for WhatsApp links', () => {
    const element = renderAgencyContactLinks('082 555 1234');
    const html = renderToStaticMarkup(element as React.ReactElement);
    expect(html).toContain('https://wa.me/27825551234');
  });

  it('DB-07: resetToDemoData clears completedGuideSteps', () => {
    usePortfolioStore.setState({ completedGuideSteps: ['step-1', 'step-2'] });
    expect(usePortfolioStore.getState().completedGuideSteps).toEqual(['step-1', 'step-2']);

    usePortfolioStore.getState().resetToDemoData();
    expect(usePortfolioStore.getState().completedGuideSteps).toEqual([]);
  });

  it('LS-03 & DB-06: mapRentals strips UtilityStatement.rawText and round-trips secondary fields cleanly', () => {
    const rentalWithRawText = {
      ...INITIAL_RENTALS[0],
      bondCancellationFeeZAR: 6500,
      earlyTerminationNoticeGiven: false,
      earlyTerminationPenaltyZAR: 18500,
      exitCommissionPercent: 5.5,
      convertedFromDevelopmentId: 'dev-1',
      section13SexEligible: true,
      totalCapitalDeployedZAR: 1_250_000,
      utilityStatements: [
        {
          id: 'util-1',
          billingMonth: '2026-10',
          uploadedAt: '2026-10-05',
          rawText: 'SENSITIVE_HUGE_OCR_PAYLOAD_SHOULD_BE_STRIPPED',
          totalMunicipalChargeZAR: 1850,
          electricityChargeZAR: 1100,
          waterChargeZAR: 750,
          sewerageChargeZAR: 0,
          refuseChargeZAR: 0,
        },
      ],
    };

    const mappedRentals = mapRentals([rentalWithRawText as any], 'user-1');
    const serializedStatements = mappedRentals[0].utility_statements as any[];
    expect(serializedStatements).toHaveLength(1);
    expect(serializedStatements[0].rawText).toBeUndefined();

    const unmappedRentals = unmapRentals(mappedRentals as any);
    expect(unmappedRentals[0].bondCancellationFeeZAR).toBe(6500);
    expect(unmappedRentals[0].earlyTerminationNoticeGiven).toBe(false);
    expect(unmappedRentals[0].earlyTerminationPenaltyZAR).toBe(18500);
    expect(unmappedRentals[0].exitCommissionPercent).toBe(5.5);
    expect(unmappedRentals[0].convertedFromDevelopmentId).toBe('dev-1');
    expect(unmappedRentals[0].section13SexEligible).toBe(true);
    expect(unmappedRentals[0].totalCapitalDeployedZAR).toBe(1_250_000);
    // Internal _exitMeta key must be stripped from cocChecklist
    expect((unmappedRentals[0].cocChecklist as any)?._exitMeta).toBeUndefined();

    // Profile defaultBondCancellationFeeZAR round-trip
    const mappedProfile = mapProfile(
      { ...INITIAL_INVESTOR_PROFILE, defaultBondCancellationFeeZAR: 5800 },
      { analyzerDraft: { dealTitle: 'Test' } as any },
      'user-1'
    );
    const unmappedProfile = unmapProfile(mappedProfile as any);
    expect(unmappedProfile.profile?.defaultBondCancellationFeeZAR).toBe(5800);
    expect((unmappedProfile.analyzerDraft as any)?._defaultBondCancellationFeeZAR).toBeUndefined();

    // Flip & Opportunity secondary fields round-trip
    const mappedFlips = mapFlips(
      [
        {
          ...INITIAL_FLIPS[0],
          bondCancellationFeeZAR: 5200,
          earlyTerminationNoticeGiven: false,
          earlyTerminationPenaltyZAR: 14000,
          commentsLedger: [
            {
              id: 'c-1',
              authorName: 'QS',
              authorRole: 'QS',
              sectionTag: 'BOQ',
              body: 'Check tiling rate',
              status: 'Open',
              createdAt: '2026-10-01T10:00:00Z',
            },
          ],
        } as any,
      ],
      'user-1'
    );
    const unmappedFlips = unmapFlips(mappedFlips as any, []);
    expect(unmappedFlips[0].bondCancellationFeeZAR).toBe(5200);
    expect(unmappedFlips[0].earlyTerminationNoticeGiven).toBe(false);
    expect(unmappedFlips[0].earlyTerminationPenaltyZAR).toBe(14000);
    expect(unmappedFlips[0].commentsLedger).toHaveLength(1);
    expect((unmappedFlips[0].cocChecklist as any)?._exitMeta).toBeUndefined();

    const mappedOpps = mapOpportunities(
      [
        {
          ...INITIAL_OPPORTUNITIES[0],
          bondCancellationFeeZAR: 4900,
          earlyTerminationNoticeGiven: true,
          earlyTerminationPenaltyZAR: 0,
        } as any,
      ],
      'user-1'
    );
    const unmappedOpps = unmapOpportunities(mappedOpps as any);
    expect(unmappedOpps[0].bondCancellationFeeZAR).toBe(4900);
    expect(unmappedOpps[0].earlyTerminationNoticeGiven).toBe(true);
    expect(unmappedOpps[0].earlyTerminationPenaltyZAR).toBe(0);
  });

  it('PERF-V2-03: RentalForecastSection skips generateRentalLongTermProjection while collapsed', () => {
    const spy = vi.spyOn(propertyMetrics, 'generateRentalLongTermProjection');
    renderToStaticMarkup(
      <RentalForecastSection
        property={INITIAL_RENTALS[0]}
        isExpanded={false}
        forecastView="wealth-only"
        onForecastViewChange={() => {}}
      />
    );
    expect(spy).not.toHaveBeenCalled();

    renderToStaticMarkup(
      <RentalForecastSection
        property={INITIAL_RENTALS[0]}
        isExpanded={true}
        forecastView="wealth-only"
        onForecastViewChange={() => {}}
      />
    );
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
