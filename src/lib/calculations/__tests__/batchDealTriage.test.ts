import { describe, it, expect } from 'vitest';
import {
  buildAnalyzerDraftPatchFromBatchRow,
  buildOpportunityFromBatchRow,
  filterAndSortBatchDeals,
  scoreBatchDeals,
  summarizeBatchDeals,
} from '../batchDealTriage';
import { BatchDealRowInput } from '@/lib/import/batchDealImport';
import { INITIAL_INVESTOR_PROFILE } from '@/lib/store/initialData';

const makeRow = (overrides: Partial<BatchDealRowInput> = {}): BatchDealRowInput => ({
  id: 'row-1',
  rowNumber: 2,
  title: '10 Test Street, Parkhurst',
  address: '10 Test Street, Parkhurst',
  suburbCity: 'Rosebank & Parkhurst',
  province: 'Gauteng',
  propertyType: 'Freehold House',
  source: 'Sheriff Auction',
  askingOrReservePriceZAR: 2_200_000,
  isNoReserve: false,
  openMarketValueZAR: 3_000_000,
  estMonthlyRentZAR: 26_000,
  knownArrearsZAR: null,
  estRehabCostZAR: 100_000,
  ...overrides,
});

describe('Universal Batch Deal Scout Scoring Engine', () => {
  it('applies Rule 68 cap (R 46,000 incl. VAT) vs High-Street 10%+VAT, and R 0 commission/duty correctly per channel', () => {
    const rows: BatchDealRowInput[] = [
      makeRow({ id: 'sheriff', source: 'Sheriff Auction', askingOrReservePriceZAR: 2_200_000, openMarketValueZAR: 3_000_000 }),
      makeRow({ id: 'private-auc', source: 'High-Street Auction', askingOrReservePriceZAR: 2_200_000, openMarketValueZAR: 3_000_000 }),
      makeRow({ id: 'repo', source: 'Distressed Sale / Repo', askingOrReservePriceZAR: 2_200_000, openMarketValueZAR: 3_000_000 }),
      makeRow({ id: 'igrow', source: 'iGrow Rentals', propertyType: 'Sectional Title Apartment', askingOrReservePriceZAR: 1_500_000, openMarketValueZAR: 1_650_000, estRehabCostZAR: 0 }),
      makeRow({ id: 'agent', source: 'Private Agent', propertyType: 'Townhouse / Cluster', askingOrReservePriceZAR: 1_500_000, openMarketValueZAR: 1_650_000, estRehabCostZAR: 0 }),
      makeRow({ id: 'direct', source: 'Direct Owner', propertyType: 'Freehold House', askingOrReservePriceZAR: 1_500_000, openMarketValueZAR: 1_650_000, estRehabCostZAR: 0 }),
    ];

    const scored = scoreBatchDeals(rows, {
      strategy: 'Rental',
      investorProfile: INITIAL_INVESTOR_PROFILE,
      applyUnknownArrearsBuffer: true,
      sheriffVatRegistered: true,
      defaultLtvPercent: 80,
    });

    const byId = new Map(scored.map((s) => [s.input.id, s]));

    // Sheriff Auction: capped at R 46,000 + 10% unknown arrears buffer (R 300,000)
    expect(byId.get('sheriff')!.auctionCommissionZAR).toBe(46_000);
    expect(byId.get('sheriff')!.effectiveArrearsZAR).toBe(300_000);
    expect(byId.get('sheriff')!.arrearsSource).toBe('assumed_10pct');

    // High-Street Auction: 10% + 15% VAT = 253,000
    expect(byId.get('private-auc')!.auctionCommissionZAR).toBe(253_000);
    expect(byId.get('private-auc')!.effectiveArrearsZAR).toBe(300_000);

    // Distressed Sale / Repo: R 0 commission + 10% unknown arrears buffer
    expect(byId.get('repo')!.auctionCommissionZAR).toBe(0);
    expect(byId.get('repo')!.effectiveArrearsZAR).toBe(300_000);

    // iGrow Rentals: R 0 transfer duty, R 0 commission, R 0 arrears, R 1,800 Sectional Title levy
    expect(byId.get('igrow')!.costs.transferDuty).toBe(0);
    expect(byId.get('igrow')!.auctionCommissionZAR).toBe(0);
    expect(byId.get('igrow')!.effectiveArrearsZAR).toBe(0);
    expect(byId.get('igrow')!.monthlyLeviesZAR).toBe(1_800);

    // Private Agent & Direct Owner: standard duty, R 0 commission/arrears, default levies by type
    expect(byId.get('agent')!.costs.transferDuty).toBeGreaterThan(0);
    expect(byId.get('agent')!.monthlyLeviesZAR).toBe(1_400);
    expect(byId.get('direct')!.monthlyLeviesZAR).toBe(0);
    expect(byId.get('direct')!.effectiveArrearsZAR).toBe(0);

    // Verify ZERO double-counting in totalAllInAtPriceZAR
    const s = byId.get('sheriff')!;
    expect(s.totalAllInAtPriceZAR).toBe(
      Math.round(
        s.costs.totalAcquisitionCost +
          s.auctionCommissionZAR +
          s.effectiveArrearsZAR +
          s.input.estRehabCostZAR
      )
    );
  });

  it('preserves explicit knownArrearsZAR (including explicit 0) even when 10% unknown arrears buffer is ON', () => {
    const scored = scoreBatchDeals(
      [
        makeRow({ id: 'known-pos', knownArrearsZAR: 190_397, openMarketValueZAR: 2_500_000 }),
        makeRow({ id: 'known-zero', knownArrearsZAR: 0, openMarketValueZAR: 2_500_000 }),
        makeRow({ id: 'unknown-null', knownArrearsZAR: null, openMarketValueZAR: 2_500_000 }),
      ],
      {
        strategy: 'Flip',
        investorProfile: INITIAL_INVESTOR_PROFILE,
        applyUnknownArrearsBuffer: true,
        sheriffVatRegistered: true,
        defaultLtvPercent: 0,
      }
    );

    expect(scored[0].effectiveArrearsZAR).toBe(190_397);
    expect(scored[0].arrearsSource).toBe('known');
    expect(scored[1].effectiveArrearsZAR).toBe(0);
    expect(scored[1].arrearsSource).toBe('none');
    expect(scored[2].effectiveArrearsZAR).toBe(250_000);
    expect(scored[2].arrearsSource).toBe('assumed_10pct');
  });

  it('uses 70% of OMV for No-Reserve auctions and OMV fallback for blank retail asking prices', () => {
    const scored = scoreBatchDeals(
      [
        makeRow({ id: 'nr', source: 'Sheriff Auction', askingOrReservePriceZAR: 0, isNoReserve: true, openMarketValueZAR: 2_000_000 }),
        makeRow({ id: 'retail-blank', source: 'Private Agent', askingOrReservePriceZAR: 0, isNoReserve: false, openMarketValueZAR: 1_500_000 }),
      ],
      {
        strategy: 'Rental',
        investorProfile: INITIAL_INVESTOR_PROFILE,
        applyUnknownArrearsBuffer: false,
        sheriffVatRegistered: true,
        defaultLtvPercent: 80,
      }
    );

    expect(scored[0].evalPriceZAR).toBe(1_400_000);
    expect(scored[0].effectiveIsNoReserve).toBe(true);
    expect(scored[0].priceBasis).toBe('no_reserve_70pct');

    expect(scored[1].evalPriceZAR).toBe(1_500_000);
    expect(scored[1].effectiveIsNoReserve).toBe(false);
    expect(scored[1].priceBasis).toBe('omv_fallback');
  });

  it('flags existing pipeline duplicates, excludes them from selectable winners, and hides distressed toggle on pure retail batches', () => {
    const existing = [{ title: '10 Test Street, Parkhurst', address: '10 Test Street, Parkhurst' }];
    const retailOnly = scoreBatchDeals(
      [
        makeRow({
          id: 'r1',
          source: 'iGrow Rentals',
          propertyType: 'Sectional Title Apartment',
          askingOrReservePriceZAR: 900_000,
          openMarketValueZAR: 1_100_000,
          estMonthlyRentZAR: 12_500,
          estRehabCostZAR: 0,
        }),
      ],
      {
        strategy: 'Rental',
        investorProfile: {
          ...INITIAL_INVESTOR_PROFILE,
          minNetYieldPercent: 6,
          minMonthlyCashflowZAR: -5_000,
          minNetRoiPercent: -5,
          minDscr: 0.5,
          maxDay1CashZAR: 500_000,
        },
        applyUnknownArrearsBuffer: true,
        sheriffVatRegistered: true,
        defaultLtvPercent: 80,
        existingOpportunities: existing,
      }
    );
    const retailSummary = summarizeBatchDeals(retailOnly, new Set());
    expect(retailSummary.hasDistressedRows).toBe(false);
    expect(retailSummary.availableChannels).toEqual(['iGrow Rentals']);

    const withDup = scoreBatchDeals(
      [
        makeRow({
          id: 'dup',
          askingOrReservePriceZAR: 1_000_000,
          openMarketValueZAR: 2_000_000,
          estRehabCostZAR: 50_000,
        }),
      ],
      {
        strategy: 'Flip',
        investorProfile: {
          ...INITIAL_INVESTOR_PROFILE,
          minFlipRoiPercent: 5,
          maxDay1CashZAR: 5_000_000,
        },
        applyUnknownArrearsBuffer: false,
        sheriffVatRegistered: true,
        defaultLtvPercent: 0,
        existingOpportunities: existing,
      }
    );
    expect(withDup[0].isAlreadyInPipeline).toBe(true);
    const dupSummary = summarizeBatchDeals(withDup, new Set());
    expect(dupSummary.buyBoxWinnerCount).toBe(1);
    expect(dupSummary.selectableWinnerIds).toEqual([]);
  });

  it('filters, sorts, and builds complete OpportunityDeal and AnalyzerDraft patch with P0 auction fields', () => {
    const scored = scoreBatchDeals(
      [
        makeRow({
          id: 'a',
          title: 'Alpha Lot',
          address: '1 Alpha Rd',
          source: 'Sheriff Auction',
          sheriffOffice: 'Sheriff Randburg',
          auctionDate: '2027-03-01',
          askingOrReservePriceZAR: 1_100_000,
          openMarketValueZAR: 2_200_000,
          listingUrl: 'https://example.com/alpha',
        }),
        makeRow({
          id: 'b',
          title: 'Beta Listing',
          address: '2 Beta Rd',
          source: 'Private Agent',
          askingOrReservePriceZAR: 2_000_000,
          openMarketValueZAR: 2_100_000,
        }),
      ],
      {
        strategy: 'Flip',
        investorProfile: INITIAL_INVESTOR_PROFILE,
        applyUnknownArrearsBuffer: true,
        sheriffVatRegistered: true,
        defaultLtvPercent: 0,
      }
    );

    const onlySheriff = filterAndSortBatchDeals(scored, {
      searchQuery: '',
      channelFilter: 'Sheriff Auction',
      onlyBuyBoxPass: false,
      onlyPositiveHeadroom: false,
      sortBy: 'maoHeadroom',
    });
    expect(onlySheriff).toHaveLength(1);
    expect(onlySheriff[0].input.id).toBe('a');

    const opp = buildOpportunityFromBatchRow(onlySheriff[0], {
      strategy: 'Flip',
      sheriffVatRegistered: true,
    });
    expect(opp.source).toBe('Sheriff Auction');
    expect(opp.auctionReservePriceZAR).toBe(1_100_000);
    expect(opp.sheriffOffice).toBe('Sheriff Randburg');
    expect(opp.auctionDate).toBe('2027-03-01');
    expect(opp.sheriffVatRegistered).toBe(true);
    expect(opp.useUnknownArrearsBuffer).toBe(true);
    expect(opp.driveVault?.masterFolderUrl).toBe('https://example.com/alpha');

    const patch = buildAnalyzerDraftPatchFromBatchRow(onlySheriff[0], {
      strategy: 'Flip',
      sheriffVatRegistered: true,
    });
    expect(patch.source).toBe('Sheriff Auction');
    expect(patch.auctionReservePriceZAR).toBe(1_100_000);
    expect(patch.municipalArrears).toBe(220_000);
    expect(patch.useUnknownArrearsBuffer).toBe(true);
    expect(patch.numberOfUnits).toBe(1);
    expect(patch.floorAreaSqm).toBe(0);
    expect(patch.holdingPeriodMonths).toBe(6);
    expect(patch.monthlyMaintenanceReserveZAR).toBe(800);
    expect(patch.monthlyPrepaidVendingFeeZAR).toBe(150);
    expect(patch.monthlyCommunalServicesZAR).toBe(0);
    expect(patch.occupantRisk).toBeUndefined();
    expect(patch.notes).toBe('Listing URL: https://example.com/alpha');
  });

  it('resets stale occupantRisk, OpEx defaults, and notes from EMPTY_ANALYZER_DRAFT and sanitizes driveVault URLs', () => {
    const scored = scoreBatchDeals(
      [
        makeRow({
          id: 'bad-url',
          source: 'iGrow Rentals',
          propertyType: 'Sectional Title Apartment',
          askingOrReservePriceZAR: 950_000,
          openMarketValueZAR: 1_100_000,
          listingUrl: 'javascript:alert(1)',
          notes: '',
        }),
        makeRow({
          id: 'bare-domain',
          source: 'Private Agent',
          propertyType: 'Freehold House',
          askingOrReservePriceZAR: 1_200_000,
          openMarketValueZAR: 1_400_000,
          listingUrl: 'www.property24.com/lot',
          notes: 'Verify title deed',
        }),
      ],
      {
        strategy: 'Rental',
        investorProfile: INITIAL_INVESTOR_PROFILE,
        applyUnknownArrearsBuffer: true,
        sheriffVatRegistered: true,
        defaultLtvPercent: 80,
      }
    );

    const oppBad = buildOpportunityFromBatchRow(scored[0], {
      strategy: 'Rental',
      sheriffVatRegistered: true,
    });
    expect(oppBad.driveVault).toBeUndefined();

    const oppBare = buildOpportunityFromBatchRow(scored[1], {
      strategy: 'Rental',
      sheriffVatRegistered: true,
    });
    expect(oppBare.driveVault?.masterFolderUrl).toBe('https://www.property24.com/lot');

    const staleDraft = {
      numberOfUnits: 8,
      floorAreaSqm: 500,
      holdingPeriodMonths: 18,
      monthlyMaintenanceReserveZAR: 4_000,
      monthlyPrepaidVendingFeeZAR: 900,
      monthlyCommunalServicesZAR: 2_500,
      occupantRisk: {
        status: 'unlawful' as const,
        budgetedLegalEvictionCostZAR: 65_000,
        estimatedEvictionDelayDays: 180,
        monthlySiteSecurityZAR: 4_500,
      },
      notes: 'Stale Sheriff Gazette notes',
    };
    const merged = {
      ...staleDraft,
      ...buildAnalyzerDraftPatchFromBatchRow(scored[0], {
        strategy: 'Rental',
        sheriffVatRegistered: true,
      }),
    };
    expect(merged.numberOfUnits).toBe(1);
    expect(merged.floorAreaSqm).toBe(0);
    expect(merged.holdingPeriodMonths).toBe(6);
    expect(merged.monthlyMaintenanceReserveZAR).toBe(800);
    expect(merged.monthlyPrepaidVendingFeeZAR).toBe(150);
    expect(merged.monthlyCommunalServicesZAR).toBe(0);
    expect(merged.occupantRisk).toBeUndefined();
    expect(merged.notes).toBe('');
    expect(merged.isVatInclusiveDeveloperSale).toBe(true);
  });

  it('excludes No Reserve MAO=0 rows from onlyPositiveHeadroom and ranks Reserve Set positive headroom fairly', () => {
    const scored = scoreBatchDeals(
      [
        makeRow({
          id: 'nr-zero-mao',
          source: 'Sheriff Auction',
          isNoReserve: true,
          askingOrReservePriceZAR: 0,
          openMarketValueZAR: 2_000_000,
          estMonthlyRentZAR: 2_000, // negative NOI -> MAO = 0
          knownArrearsZAR: 0,
          estRehabCostZAR: 500_000,
        }),
        makeRow({
          id: 'nr-overvalued',
          source: 'Sheriff Auction',
          isNoReserve: true,
          askingOrReservePriceZAR: 0,
          openMarketValueZAR: 2_000_000, // evalPrice = 1,400,000
          estMonthlyRentZAR: 14_000,
          knownArrearsZAR: 0,
          estRehabCostZAR: 200_000,
        }),
        makeRow({
          id: 'rs-discount',
          source: 'Sheriff Auction',
          isNoReserve: false,
          askingOrReservePriceZAR: 900_000,
          openMarketValueZAR: 2_000_000,
          estMonthlyRentZAR: 22_000,
          knownArrearsZAR: 0,
          estRehabCostZAR: 50_000,
        }),
      ],
      {
        strategy: 'Rental',
        investorProfile: {
          ...INITIAL_INVESTOR_PROFILE,
          minNetYieldPercent: 8.0,
        },
        applyUnknownArrearsBuffer: false,
        sheriffVatRegistered: true,
        defaultLtvPercent: 80,
      }
    );

    const nrZero = scored.find((s) => s.input.id === 'nr-zero-mao')!;
    expect(nrZero.maoZAR).toBe(0);

    const posHeadroom = filterAndSortBatchDeals(scored, {
      searchQuery: '',
      channelFilter: 'all',
      onlyBuyBoxPass: false,
      onlyPositiveHeadroom: true,
      sortBy: 'maoHeadroom',
    });
    expect(posHeadroom.map((r) => r.input.id)).not.toContain('nr-zero-mao');

    const sortedAll = filterAndSortBatchDeals(scored, {
      searchQuery: '',
      channelFilter: 'all',
      onlyBuyBoxPass: false,
      onlyPositiveHeadroom: false,
      sortBy: 'maoHeadroom',
    });
    expect(sortedAll[0].input.id).toBe('rs-discount');
  });
});
