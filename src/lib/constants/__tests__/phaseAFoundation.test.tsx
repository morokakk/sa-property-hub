import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveStrictInvestmentNodeId } from '@/lib/constants/investmentNodes';
import { mapFlips, mapOpportunities, mapRentals } from '@/lib/db/migrateToCloud';
import { unmapFlips, unmapOpportunities, unmapRentals } from '@/lib/db/hydrateFromCloud';
import { sanitizeTelemetryProperties } from '@/lib/analytics/posthogClient';
import { diffCommittedNodeBenchmarkOverrides } from '@/components/settings/NodeBenchmarkEditor';
import {
  RentalFormModal,
  parseOptionalPositiveSqm,
} from '@/components/rentals/modals/RentalFormModal';
import { FlipProjectModal } from '@/components/flips/modals/FlipProjectModal';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import type { DevelopmentProject, FlipProject, OpportunityDeal, RentalProperty } from '@/types';

vi.mock('next/dynamic', () => ({
  default: () => () => null,
}));

function makeBaseOpportunity(overrides: Partial<OpportunityDeal> = {}): OpportunityDeal {
  return {
    id: 'opp-phase-a-1',
    title: 'Ferndale Cluster Opp',
    address: '422 York Avenue, Ferndale',
    city: 'Johannesburg',
    province: 'Gauteng',
    source: 'Private Agent',
    propertyType: 'Freehold House',
    strategy: 'Flip',
    openMarketValueZAR: 2_200_000,
    purchasePrice: 1_500_000,
    builtInEquityZAR: 700_000,
    builtInEquityPercent: 31.8,
    estimatedRehabCost: 300_000,
    monthlyRentalEstimate: 18_000,
    monthlyLevies: 0,
    monthlyRatesTaxes: 1_500,
    annualInsurance: 7_200,
    managementFeePercent: 8,
    vacancyRatePercent: 6,
    targetExitPrice: 2_400_000,
    holdingPeriodMonths: 6,
    loanToValuePercent: 80,
    bondLTV: 80,
    depositZAR: 300_000,
    interestRatePercent: 11.75,
    loanTermYears: 20,
    costs: {
      purchasePrice: 1_500_000,
      transferDuty: 16_875,
      conveyancingFee: 32_000,
      bondRegistrationFee: 30_000,
      deedsOfficeFee: 1_400,
      ficaSundries: 3_500,
      totalAcquisitionCost: 1_583_775,
    },
    grossYield: 10.2,
    capRate: 8.1,
    netRoi: 12.5,
    monthlyCashFlow: 2_000,
    projectedFlipNetProfit: 350_000,
    projectedFlipRoi: 19.5,
    status: 'Screening',
    createdAt: '2027-01-01',
    ...overrides,
  };
}

describe('Phase A — resolveStrictInvestmentNodeId (Non-Polluting CBD Guardrail)', () => {
  it('resolves canonical node IDs, canonical node names, and unambiguous suburbs', () => {
    expect(resolveStrictInvestmentNodeId('sandton_bryanston')).toBe('sandton_bryanston');
    expect(resolveStrictInvestmentNodeId('Atlantic Seaboard (Sea Point & Green Point)')).toBe(
      'atlantic_seaboard'
    );
    expect(resolveStrictInvestmentNodeId('Ferndale')).toBe('randburg_ferndale_blairgowrie');
    expect(resolveStrictInvestmentNodeId('Green Point')).toBe('atlantic_seaboard');
    expect(resolveStrictInvestmentNodeId('Umhlanga')).toBe('umhlanga_gateway');
    expect(resolveStrictInvestmentNodeId('Sandton')).toBe('sandton_bryanston');
    expect(resolveStrictInvestmentNodeId('422 York Avenue, Ferndale, Johannesburg')).toBe(
      'randburg_ferndale_blairgowrie'
    );
  });

  it('disambiguates Morningside and Rosebank only when province is supplied', () => {
    expect(resolveStrictInvestmentNodeId('Morningside')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Morningside', 'Gauteng')).toBe('sandton_bryanston');
    expect(resolveStrictInvestmentNodeId('Morningside', 'KwaZulu-Natal')).toBe('morningside_berea');

    expect(resolveStrictInvestmentNodeId('Rosebank')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Rosebank', 'Gauteng')).toBe('rosebank_parkhurst');
    expect(resolveStrictInvestmentNodeId('Rosebank', 'Western Cape')).toBe('southern_suburbs');
  });

  it('returns undefined for bare metros, provinces, blank values, and out-of-corridor towns', () => {
    expect(resolveStrictInvestmentNodeId('Johannesburg')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Cape Town')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Durban')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Pretoria')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Ekurhuleni')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Gauteng')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Krugersdorp')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Tembisa')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('Mbombela')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId('   ')).toBeUndefined();
    expect(resolveStrictInvestmentNodeId(null)).toBeUndefined();
  });
});

describe('Phase A — Sold Flip exitStrategy Hygiene & Lifecycle investmentNodeId Preservation', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('explicitly sets exitStrategy to Sold in markFlipAsCompleted', () => {
    const store = usePortfolioStore.getState();
    const flip = store.flips[0];
    expect(flip).toBeDefined();

    store.markFlipAsCompleted(flip.id, 3_900_000, 1_200_000, '2027-01-01', 'Sold cleanly');
    const updated = usePortfolioStore.getState().flips.find((f) => f.id === flip.id);
    expect(updated?.status).toBe('Completed');
    expect(updated?.exitStrategy).toBe('Sold');
  });

  it('preserves investmentNodeId across all 5 promotion and graduation lifecycle flows', () => {
    // 1. promoteOpportunityToFlip (explicit node ID)
    const oppFlip = makeBaseOpportunity({
      id: 'opp-to-flip',
      investmentNodeId: 'sandton_bryanston',
      city: 'Sandton & Bryanston',
    });
    usePortfolioStore.getState().addOpportunity(oppFlip);
    usePortfolioStore.getState().promoteOpportunityToFlip('opp-to-flip');
    const createdFlip = usePortfolioStore
      .getState()
      .flips.find((f) => f.title.startsWith('Ferndale Cluster Opp (Flip)'));
    expect(createdFlip?.investmentNodeId).toBe('sandton_bryanston');

    // 2. promoteOpportunityToRental (strict fallback from suburb city)
    const oppRental = makeBaseOpportunity({
      id: 'opp-to-rental',
      title: 'Green Point Rental Opp',
      city: 'Green Point',
      province: 'Western Cape',
      investmentNodeId: undefined,
    });
    usePortfolioStore.getState().addOpportunity(oppRental);
    usePortfolioStore.getState().promoteOpportunityToRental('opp-to-rental');
    const createdRental = usePortfolioStore
      .getState()
      .rentals.find((r) => r.title === 'Green Point Rental Opp');
    expect(createdRental?.investmentNodeId).toBe('atlantic_seaboard');

    // 3. promoteOpportunityToDevelopment (explicit + bare-metro undefined)
    const oppDevExplicit = makeBaseOpportunity({
      id: 'opp-to-dev-explicit',
      title: 'Umhlanga Dev Opp',
      city: 'Umhlanga & Gateway',
      province: 'KwaZulu-Natal',
      investmentNodeId: 'umhlanga_gateway',
    });
    const oppDevMetro = makeBaseOpportunity({
      id: 'opp-to-dev-metro',
      title: 'Bare JHB Dev Opp',
      city: 'Johannesburg',
      province: 'Gauteng',
      investmentNodeId: undefined,
    });
    usePortfolioStore.getState().addOpportunity(oppDevExplicit);
    usePortfolioStore.getState().addOpportunity(oppDevMetro);
    const devExplicitId = usePortfolioStore
      .getState()
      .promoteOpportunityToDevelopment('opp-to-dev-explicit');
    const devMetroId = usePortfolioStore
      .getState()
      .promoteOpportunityToDevelopment('opp-to-dev-metro');
    const devExplicit = usePortfolioStore.getState().developments.find((d) => d.id === devExplicitId);
    const devMetro = usePortfolioStore.getState().developments.find((d) => d.id === devMetroId);
    expect(devExplicit?.investmentNodeId).toBe('umhlanga_gateway');
    expect(devMetro?.investmentNodeId).toBeUndefined();

    // 4. convertFlipToRental preserves flip.investmentNodeId
    const graduatedFromFlip = usePortfolioStore.getState().convertFlipToRental({
      flipId: createdFlip!.id,
      initialGrossRentZAR: 22_000,
    });
    expect(graduatedFromFlip.investmentNodeId).toBe('sandton_bryanston');

    // 5. graduateRetainedUnitsToRental preserves dev.investmentNodeId
    const devWithRetained: DevelopmentProject = {
      ...devExplicit!,
      id: 'dev-retained-node',
      investmentNodeId: 'randburg_ferndale_blairgowrie',
      units: [
        {
          id: 'u-ret-1',
          unitNumber: '1',
          configuration: '2 Bed 1 Bath',
          floorAreaSqm: 65,
          allocatedCostBasisZAR: 900_000,
          listPriceVatInclZAR: 1_250_000,
          estimatedMonthlyRentZAR: 11_000,
          status: 'Retained for Rental',
        },
      ],
    };
    usePortfolioStore.getState().addDevelopment(devWithRetained);
    const graduatedFromDev = usePortfolioStore
      .getState()
      .graduateRetainedUnitsToRental('dev-retained-node');
    expect(graduatedFromDev.investmentNodeId).toBe('randburg_ferndale_blairgowrie');
  });
});

describe('Phase A — Cloud Sync investment_node_id Round-Trip & Normalization', () => {
  it('round-trips investment_node_id and normalizes empty strings to null/undefined', () => {
    const rentalWithNode: RentalProperty = {
      id: 'r-node-1',
      title: 'Sandton Unit',
      address: '10 Alice Ln',
      city: 'Sandton & Bryanston',
      province: 'Gauteng',
      investmentNodeId: ' sandton_bryanston ',
      propertyType: 'Sectional Title Apartment',
      marketValueZAR: 2_000_000,
      purchasePriceZAR: 1_800_000,
      purchaseDate: '2026-01-01',
      outstandingBondBalanceZAR: 1_000_000,
      bondInterestRatePercent: 11.25,
      monthlyBondPaymentZAR: 10_500,
      leases: [],
      monthlyGrossRentZAR: 15_000,
      monthlyLeviesZAR: 2_000,
      monthlyRatesTaxesZAR: 1_000,
      monthlyAgentFeeZAR: 0,
      monthlyMaintenanceReserveZAR: 500,
      maintenanceHistory: [],
      status: 'Vacant',
    };
    const rentalBlankNode: RentalProperty = {
      ...rentalWithNode,
      id: 'r-node-blank',
      investmentNodeId: '   ',
    };
    const [mappedR1, mappedR2] = mapRentals([rentalWithNode, rentalBlankNode], 'u1');
    expect(mappedR1.investment_node_id).toBe('sandton_bryanston');
    expect(mappedR2.investment_node_id).toBeNull();
    const [unmappedR1, unmappedR2] = unmapRentals([mappedR1 as any, mappedR2 as any]);
    expect(unmappedR1.investmentNodeId).toBe('sandton_bryanston');
    expect(unmappedR2.investmentNodeId).toBeUndefined();

    const flipWithNode: FlipProject = {
      id: 'f-node-1',
      title: 'Gardens Flip',
      address: '74 Kloof St',
      city: 'City Bowl (Gardens, Tamboerskloof, Woodstock)',
      province: 'Western Cape',
      investmentNodeId: 'city_bowl',
      purchaseDate: '2026-01-01',
      purchasePriceZAR: 2_000_000,
      acquisitionCostsZAR: 100_000,
      baselineRenovationBudgetZAR: 300_000,
      targetExitPriceZAR: 3_100_000,
      targetCompletionDate: '2026-07-01',
      currentPhase: 'Acquisition & Conveyancing',
      boq: [],
      linkedFundingIds: [],
      status: 'Active',
    };
    const flipBlankNode: FlipProject = { ...flipWithNode, id: 'f-node-blank', investmentNodeId: '' };
    const [mappedF1, mappedF2] = mapFlips([flipWithNode, flipBlankNode], 'u1');
    expect(mappedF1.investment_node_id).toBe('city_bowl');
    expect(mappedF2.investment_node_id).toBeNull();
    const [unmappedF1, unmappedF2] = unmapFlips([mappedF1 as any, mappedF2 as any], []);
    expect(unmappedF1.investmentNodeId).toBe('city_bowl');
    expect(unmappedF2.investmentNodeId).toBeUndefined();

    const oppWithNode = makeBaseOpportunity({
      id: 'o-node-1',
      investmentNodeId: 'hatfield_brooklyn',
    });
    const oppBlankNode = makeBaseOpportunity({
      id: 'o-node-blank',
      investmentNodeId: '  ',
    });
    const [mappedO1, mappedO2] = mapOpportunities([oppWithNode, oppBlankNode], 'u1');
    expect(mappedO1.investment_node_id).toBe('hatfield_brooklyn');
    expect(mappedO2.investment_node_id).toBeNull();
    const [unmappedO1, unmappedO2] = unmapOpportunities([mappedO1 as any, mappedO2 as any]);
    expect(unmappedO1.investmentNodeId).toBe('hatfield_brooklyn');
    expect(unmappedO2.investmentNodeId).toBeUndefined();
  });
});

describe('Phase A — RentalFormModal & FlipProjectModal Optional Floor Area & Province Guardrail', () => {
  it('parses blank or non-positive floor area inputs strictly as undefined', () => {
    expect(parseOptionalPositiveSqm('')).toBeUndefined();
    expect(parseOptionalPositiveSqm('   ')).toBeUndefined();
    expect(parseOptionalPositiveSqm('0')).toBeUndefined();
    expect(parseOptionalPositiveSqm('-45')).toBeUndefined();
    expect(parseOptionalPositiveSqm('95.5')).toBe(95.5);
    expect(parseOptionalPositiveSqm('120,25')).toBe(120.25);
    expect(parseOptionalPositiveSqm(240)).toBe(240);
  });

  it('renders floorAreaSqm inputs blank on create and hydrated on edit', () => {
    const rentalCreateHtml = renderToStaticMarkup(
      <RentalFormModal isOpen={true} editingProperty={null} onClose={vi.fn()} onSave={vi.fn()} />
    );
    expect(rentalCreateHtml).toContain('data-testid="rental-floor-area-input"');
    expect(rentalCreateHtml).toContain('name="floorAreaSqm"');

    const rentalEditHtml = renderToStaticMarkup(
      <RentalFormModal
        isOpen={true}
        editingProperty={{
          ...usePortfolioStore.getState().rentals[0],
          floorAreaSqm: 112,
        }}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );
    expect(rentalEditHtml).toContain('data-testid="rental-floor-area-input"');
    expect(rentalEditHtml).toContain('value="112"');

    const flipCreateHtml = renderToStaticMarkup(
      <FlipProjectModal isOpen={true} editingFlip={null} onClose={vi.fn()} onSave={vi.fn()} />
    );
    expect(flipCreateHtml).toContain('data-testid="flip-floor-area-input"');
    expect(flipCreateHtml).toContain('name="floorAreaSqm"');

    const flipEditHtml = renderToStaticMarkup(
      <FlipProjectModal
        isOpen={true}
        editingFlip={{
          ...usePortfolioStore.getState().flips[0],
          floorAreaSqm: 315,
        }}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );
    expect(flipEditHtml).toContain('data-testid="flip-floor-area-input"');
    expect(flipEditHtml).toContain('value="315"');
  });

  it('re-derives investmentNodeId via resolveStrictInvestmentNodeId on province change across all 3 modals', () => {
    const modalPaths = [
      path.resolve(__dirname, '../../../components/rentals/modals/RentalFormModal.tsx'),
      path.resolve(__dirname, '../../../components/flips/modals/FlipProjectModal.tsx'),
      path.resolve(__dirname, '../../../components/developments/DevelopmentProjectModal.tsx'),
    ];
    for (const filePath of modalPaths) {
      const src = fs.readFileSync(filePath, 'utf-8');
      expect(src).toContain('resolveStrictInvestmentNodeId');
      expect(src).toMatch(/prev(Flip)?ProvinceRef\.current !== (flipP|p)rovince/);
    }
  });
});

describe('Phase A — Zero-ZAR Directional Telemetry & Key Sanitizer', () => {
  it('emits directional override signals only for committed fields that differ from baseline', () => {
    const signals = diffCommittedNodeBenchmarkOverrides(
      {},
      {
        sandton_bryanston: {
          typicalVacancyPercent: 9.0, // higher than 6.5 baseline
          typicalCapitalGrowthPercent: 2.5, // lower than 4.0 baseline
          grossYieldRangePercent: [6.5, 11.2], // same midpoint 8.85 -> changed
          pricePerSqmRangeZAR: [22000, 40000], // higher midpoint -> higher
          centsInRandAnnual: 1.1, // higher than 0.9889 baseline
          source: 'TPN Q1 2027',
        },
      }
    );

    expect(signals).toEqual([
      { nodeId: 'sandton_bryanston', field: 'gross_yield', direction: 'changed' },
      { nodeId: 'sandton_bryanston', field: 'vacancy', direction: 'higher' },
      { nodeId: 'sandton_bryanston', field: 'capital_growth', direction: 'lower' },
      { nodeId: 'sandton_bryanston', field: 'sqm_band', direction: 'higher' },
      { nodeId: 'sandton_bryanston', field: 'municipal_rates', direction: 'higher' },
    ]);

    // Unchanged on re-save emits nothing
    expect(
      diffCommittedNodeBenchmarkOverrides(
        { sandton_bryanston: { typicalVacancyPercent: 9.0 } },
        { sandton_bryanston: { typicalVacancyPercent: 9.0 } }
      )
    ).toEqual([]);

    // Resetting back to baseline emits nothing
    expect(
      diffCommittedNodeBenchmarkOverrides(
        { sandton_bryanston: { typicalVacancyPercent: 9.0 } },
        { sandton_bryanston: { typicalVacancyPercent: 6.5 } }
      )
    ).toEqual([]);
  });

  it('passes node_defaults_applied and node_benchmark_overridden payloads through sanitizeTelemetryProperties intact', () => {
    const defaultsPayload = {
      nodeId: 'sandton_bryanston',
      isOverridden: true,
      strategy: 'Rental',
    };
    expect(sanitizeTelemetryProperties(defaultsPayload)).toEqual(defaultsPayload);

    const overridePayload = {
      nodeId: 'sandton_bryanston',
      field: 'sqm_band',
      direction: 'higher',
    };
    expect(sanitizeTelemetryProperties(overridePayload)).toEqual(overridePayload);
  });
});
