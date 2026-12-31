import { describe, it, expect } from 'vitest';
import { AuctionListing } from '@/types';
import {
  buildAnalyzerDraftFromAuctionListing,
  buildScreeningOpportunityFromAuctionListing,
  computeListingCommissionPreviewZAR,
  filterAndSortAuctionListings,
  formatAuctionGuaranteePeriod,
  isAuctionListingInPipeline,
  isAuctionWithinDays,
  summarizeAuctionDirectory,
} from '../auctionDirectory';
import {
  filterPublishableNormalizedRows,
  mapDbRowToAuctionListing,
  normalizeSheetRowToDbInsert,
  parseCsvToRowObjects,
  parseIntegerField,
  parseOptionalZarAmount,
  parseSheetPayloadToRowObjects,
  parseZarAmount,
  partitionSyncNormalizedRows,
} from '../auctionListingMapper';
import {
  calculatePrivateAuctionCommissionZAR,
  calculateSheriffCommissionZAR,
} from '@/lib/calculations/sarsTax';

const TODAY = '2026-12-24';

const BASE_LISTINGS: AuctionListing[] = [
  {
    id: 'a1',
    dedupeKey: '021951/2024|T92435/2012',
    gazetteNumber: '55917',
    gazettePubDate: '2026-12-18',
    gazettePdfName: '55917 18-12 Legal B.pdf',
    auctionChannel: 'Sheriff Auction',
    caseOrMasterRef: '021951/2024',
    auctionDate: '2027-03-05',
    auctionTime: '09:00',
    province: 'Gauteng',
    citySuburb: 'Vanderbijlpark',
    physicalAddress: '427 Miami Sand, Vanderbijl Park Central East No. 3, 1900',
    erfOrSchemeDesc: 'Portion 429 Erf 540, Deed T92435/2012',
    propertyType: 'Freehold House',
    extentSqm: 459,
    improvementsSummary: '3 Bed, 1 Bath, Living Room, Kitchen',
    sheriffOrAuctioneer: 'Sheriff Vanderbijlpark',
    auctionVenue: 'Lamees Building, Vanderbijlpark',
    reservePriceZAR: 500_000,
    reserveStatus: 'Reserve Set',
    registrationFeeZAR: 0,
    guaranteeDays: 21,
    knownArrearsZAR: 0,
    estOmvZAR: null,
    estMonthlyRentZAR: null,
    attorneyContact: 'Bham & Dahya Attorneys',
    syncStatus: 'Verified',
  },
  {
    id: 'a2',
    dedupeKey: 'LP/TBZ/RC/56/2024|T16921/2015',
    gazetteNumber: '55917',
    gazettePubDate: '2026-12-18',
    auctionChannel: 'Sheriff Auction',
    caseOrMasterRef: 'LP/TBZ/RC/56/2024',
    auctionDate: '2027-02-15',
    auctionTime: '09:00',
    province: 'North West',
    citySuburb: 'The Islands Estate, Brits',
    physicalAddress: 'Erf 105, The Islands Estate Extension 1, Brits',
    erfOrSchemeDesc: 'Erf 105 The Islands Estate Ext 1, Deed T16921/2015',
    propertyType: 'Vacant Land',
    extentSqm: 1907,
    improvementsSummary: 'Vacant residential stand',
    sheriffOrAuctioneer: 'Sheriff Brits',
    auctionVenue: '62 Ludorf Street, Brits',
    reservePriceZAR: 791_592,
    reserveStatus: 'Reserve Set',
    registrationFeeZAR: 20_000,
    guaranteeDays: 21,
    knownArrearsZAR: 0,
    estOmvZAR: null,
    estMonthlyRentZAR: null,
    attorneyContact: 'Noordmans Attorneys',
    syncStatus: 'Verified',
  },
  {
    id: 'a3',
    dedupeKey: 'B36/2024|T4387/1930',
    gazetteNumber: '55917',
    gazettePubDate: '2026-12-18',
    auctionChannel: 'High-Street Auction',
    caseOrMasterRef: 'B36/2024',
    auctionDate: '2026-12-28',
    auctionTime: '11:00',
    province: 'Western Cape',
    citySuburb: 'Tergniet, Mossel Bay',
    physicalAddress: '66 Harris Street, Tergniet, Mossel Bay',
    erfOrSchemeDesc: 'Erf 78 Mossel Bay RD, Deed T4387/1930',
    propertyType: 'Freehold House',
    extentSqm: 0,
    improvementsSummary: '3 Bed residential property; insolvent estate',
    sheriffOrAuctioneer: 'BidX Auction / Bekker Group',
    auctionVenue: '66 Harris Street, Tergniet',
    reservePriceZAR: 0,
    reserveStatus: 'Undisclosed',
    registrationFeeZAR: 0,
    guaranteeDays: 30,
    knownArrearsZAR: 0,
    estOmvZAR: null,
    estMonthlyRentZAR: null,
    attorneyContact: 'Bekker Group',
    syncStatus: 'Verified',
  },
  {
    id: 'a4',
    dedupeKey: 'NR/2026|SS99/2010',
    gazetteNumber: '55920',
    gazettePubDate: '2026-12-22',
    auctionChannel: 'Sheriff Auction',
    caseOrMasterRef: 'NR/2026',
    auctionDate: '2027-01-10',
    auctionTime: '10:00',
    province: 'Gauteng',
    citySuburb: 'Sandton',
    physicalAddress: 'Unit 12 Sandton Views, Rivonia Road, Sandton',
    erfOrSchemeDesc: 'SS99/2010',
    propertyType: 'Sectional Title Apartment',
    extentSqm: 85,
    improvementsSummary: '2 Bed modern apartment',
    sheriffOrAuctioneer: 'Sheriff Sandton North',
    auctionVenue: 'Sandton Auction Hall',
    reservePriceZAR: 0,
    reserveStatus: 'No Reserve',
    registrationFeeZAR: 10_000,
    guaranteeDays: 21,
    knownArrearsZAR: 0,
    estOmvZAR: 1_500_000,
    estMonthlyRentZAR: 13_500,
    attorneyContact: 'JHB Legal Inc',
    syncStatus: 'Published',
  },
  {
    id: 'a5',
    dedupeKey: 'OLD/2025|T111/2000',
    gazetteNumber: '55800',
    gazettePubDate: '2026-10-01',
    auctionChannel: 'High-Street Auction',
    caseOrMasterRef: 'OLD/2025',
    auctionDate: '2026-12-01',
    auctionTime: '10:00',
    province: 'Western Cape',
    citySuburb: 'Cape Town CBD',
    physicalAddress: '10 Adderley Street, Cape Town',
    propertyType: 'Multi-unit Commercial',
    extentSqm: 320,
    sheriffOrAuctioneer: 'High Street Auctions',
    reservePriceZAR: 1_000_000,
    reserveStatus: 'Reserve Set',
    registrationFeeZAR: 50_000,
    guaranteeDays: 21,
    knownArrearsZAR: 45_000,
    estOmvZAR: 1_400_000,
    estMonthlyRentZAR: 18_000,
    syncStatus: 'Published',
  },
];

describe('auctionDirectory helpers', () => {
  it('hides expired listings by default and includes them when hideExpired is false', () => {
    const activeOnly = filterAndSortAuctionListings(BASE_LISTINGS, {}, TODAY);
    expect(activeOnly.map((l) => l.id)).toEqual(['a3', 'a4', 'a2', 'a1']);

    const withPast = filterAndSortAuctionListings(BASE_LISTINGS, { hideExpired: false }, TODAY);
    expect(withPast.length).toBe(5);
    expect(withPast[0].id).toBe('a5');
  });

  it('filters by sheriff, province, channel, propertyType, reserveStatus, price range, and free-text query', () => {
    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { sheriff: 'Sheriff Brits' }, TODAY).map((l) => l.id)
    ).toEqual(['a2']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { province: 'Gauteng' }, TODAY).map((l) => l.id)
    ).toEqual(['a4', 'a1']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { channel: 'High-Street Auction' }, TODAY).map((l) => l.id)
    ).toEqual(['a3']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { propertyType: 'Vacant Land' }, TODAY).map((l) => l.id)
    ).toEqual(['a2']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { reserveStatus: 'No Reserve' }, TODAY).map((l) => l.id)
    ).toEqual(['a4']);

    expect(
      filterAndSortAuctionListings(
        BASE_LISTINGS,
        { minPriceZAR: 400_000, maxPriceZAR: 600_000 },
        TODAY
      ).map((l) => l.id)
    ).toEqual(['a1']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { query: 'T92435/2012' }, TODAY).map((l) => l.id)
    ).toEqual(['a1']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { query: 'insolvent estate' }, TODAY).map((l) => l.id)
    ).toEqual(['a3']);
  });

  it('sorts by auctionDateAsc, reserveAsc, reserveDesc, and newestGazette', () => {
    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { sortBy: 'auctionDateAsc' }, TODAY).map((l) => l.id)
    ).toEqual(['a3', 'a4', 'a2', 'a1']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { sortBy: 'reserveAsc' }, TODAY).map((l) => l.id)
    ).toEqual(['a3', 'a4', 'a1', 'a2']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { sortBy: 'reserveDesc' }, TODAY).map((l) => l.id)
    ).toEqual(['a2', 'a1', 'a3', 'a4']);

    expect(
      filterAndSortAuctionListings(BASE_LISTINGS, { sortBy: 'newestGazette' }, TODAY)[0].id
    ).toBe('a4');
  });

  it('summarizes upcoming directory metrics and sorted dropdown options', () => {
    const summary = summarizeAuctionDirectory(BASE_LISTINGS, TODAY);
    expect(summary.totalUpcoming).toBe(4);
    expect(summary.sheriffCount).toBe(4);
    expect(summary.noReserveCount).toBe(1);
    expect(summary.provinces).toEqual(['Gauteng', 'North West', 'Western Cape']);
    expect(summary.latestGazetteNumber).toBe('55920');
    expect(summary.latestGazettePubDate).toBe('2026-12-22');
  });

  it('evaluates urgent 7-day window accurately', () => {
    expect(isAuctionWithinDays('2026-12-24', 7, TODAY)).toBe(true);
    expect(isAuctionWithinDays('2026-12-28', 7, TODAY)).toBe(true);
    expect(isAuctionWithinDays('2026-12-31', 7, TODAY)).toBe(true);
    expect(isAuctionWithinDays('2027-01-01', 7, TODAY)).toBe(false);
    expect(isAuctionWithinDays('2026-12-23', 7, TODAY)).toBe(false);
  });

  it('guards zero-price commission preview against Rule 68 R3,450 floor', () => {
    // Undisclosed reserve = 0 -> MUST return 0, not 3450
    const undisclosedSheriff: AuctionListing = { ...BASE_LISTINGS[0], reservePriceZAR: 0, reserveStatus: 'Undisclosed' };
    expect(computeListingCommissionPreviewZAR(undisclosedSheriff)).toBe(0);
    expect(computeListingCommissionPreviewZAR(BASE_LISTINGS[2])).toBe(0);
    expect(computeListingCommissionPreviewZAR(BASE_LISTINGS[3])).toBe(0);

    // Non-zero reserves compute statutory Rule 68 or 10% + VAT
    expect(computeListingCommissionPreviewZAR(BASE_LISTINGS[0])).toBe(
      calculateSheriffCommissionZAR(500_000, true).total
    );
    expect(computeListingCommissionPreviewZAR(BASE_LISTINGS[4])).toBe(
      calculatePrivateAuctionCommissionZAR(1_000_000, 10, true).total
    );
  });

  it('builds AnalyzerDraft accurately for Sheriff Reserve Set, No Reserve + OMV, Undisclosed zero-price, High-Street, and Vacant Land', () => {
    // 1. Sheriff Auction with Reserve Set (estOmvZAR is null -> buffer OFF, arrears 0)
    const sheriffDraft = buildAnalyzerDraftFromAuctionListing(BASE_LISTINGS[0]);
    expect(sheriffDraft.source).toBe('Sheriff Auction');
    expect(sheriffDraft.purchasePrice).toBe(500_000);
    expect(sheriffDraft.auctionReservePriceZAR).toBe(500_000);
    expect(sheriffDraft.isNoReserveAuction).toBe(false);
    expect(sheriffDraft.sheriffVatRegistered).toBe(true);
    expect(sheriffDraft.useUnknownArrearsBuffer).toBe(false);
    expect(sheriffDraft.municipalArrears).toBe(0);
    expect(sheriffDraft.auctioneerCommission).toBe(
      calculateSheriffCommissionZAR(500_000, true).total
    );
    expect(sheriffDraft.notes).toContain('Gazette No.: 55917');
    expect(sheriffDraft.notes).toContain('021951/2024|T92435/2012');
    expect(sheriffDraft.notes).toContain('Bham & Dahya Attorneys');

    // 2. Vacant Land maps to Freehold House
    const landDraft = buildAnalyzerDraftFromAuctionListing(BASE_LISTINGS[1]);
    expect(landDraft.propertyType).toBe('Freehold House');
    expect(landDraft.purchasePrice).toBe(791_592);
    expect(landDraft.auctionRegistrationFeeZAR).toBe(20_000);

    // 3. Undisclosed reserve with blank estOmvZAR -> purchasePrice 0 and commission 0 (NO R3,450 floor!)
    const zeroDraft = buildAnalyzerDraftFromAuctionListing({
      ...BASE_LISTINGS[0],
      reservePriceZAR: 0,
      reserveStatus: 'Undisclosed',
      estOmvZAR: null,
    });
    expect(zeroDraft.purchasePrice).toBe(0);
    expect(zeroDraft.auctioneerCommission).toBe(0);

    // 4. No Reserve with Est. OMV -> 70% fallback, node matched city, 10% OMV arrears buffer applied immediately
    const noReserveDraft = buildAnalyzerDraftFromAuctionListing(BASE_LISTINGS[3]);
    expect(noReserveDraft.isNoReserveAuction).toBe(true);
    expect(noReserveDraft.auctionReservePriceZAR).toBe(0);
    expect(noReserveDraft.purchasePrice).toBe(1_050_000);
    expect(noReserveDraft.city).toBe('Sandton & Bryanston');
    expect(noReserveDraft.useUnknownArrearsBuffer).toBe(true);
    expect(noReserveDraft.municipalArrears).toBe(150_000);
    expect(noReserveDraft.auctioneerCommission).toBe(
      calculateSheriffCommissionZAR(1_050_000, true).total
    );

    // 5. High-Street Auction with known arrears > 0
    const privateDraft = buildAnalyzerDraftFromAuctionListing(BASE_LISTINGS[4]);
    expect(privateDraft.source).toBe('High-Street Auction');
    expect(privateDraft.useUnknownArrearsBuffer).toBe(false);
    expect(privateDraft.municipalArrears).toBe(45_000);
    expect(privateDraft.auctioneerCommission).toBe(
      calculatePrivateAuctionCommissionZAR(1_000_000, 10, true).total
    );
  });

  it('prevents stale BRRRR/multi-unit draft leakage when handing off an undisclosed zero-price auction', () => {
    const stalePollutedDraft = {
      strategy: 'BRRRR' as const,
      numberOfUnits: 6,
      floorAreaSqm: 420,
      targetExitPrice: 8_370_000,
      rehabCost: 30_000,
      depositZAR: 250_000,
      loanToValue: 80,
      monthlyLevies: 4_500,
      monthlyRates: 2_200,
      annualInsurance: 12_000,
      monthlyCommunalServicesZAR: 1_800,
      isVatInclusiveDeveloperSale: true,
    };

    const merged = {
      ...stalePollutedDraft,
      ...buildAnalyzerDraftFromAuctionListing(BASE_LISTINGS[2]),
    };

    expect(merged.strategy).toBe('Flip');
    expect(merged.numberOfUnits).toBe(1);
    expect(merged.floorAreaSqm).toBe(0);
    expect(merged.rehabCost).toBe(0);
    expect(merged.targetExitPrice).toBe(0);
    expect(merged.loanToValue).toBe(0);
    expect(merged.depositZAR).toBe(0);
    expect(merged.monthlyLevies).toBe(0);
    expect(merged.monthlyRates).toBe(0);
    expect(merged.annualInsurance).toBe(0);
    expect(merged.monthlyCommunalServicesZAR).toBe(0);
    expect(merged.isVatInclusiveDeveloperSale).toBe(false);
    expect(merged.purchasePrice).toBe(0);
    expect(merged.auctioneerCommission).toBe(0);

    // Listing with estMonthlyRentZAR > 0 switches to Rental (80% LTV, 20% deposit) & preserves Sectional Title floorAreaSqm
    const rentalDraft = buildAnalyzerDraftFromAuctionListing(BASE_LISTINGS[3]);
    expect(rentalDraft.strategy).toBe('Rental');
    expect(rentalDraft.loanToValue).toBe(80);
    expect(rentalDraft.depositZAR).toBe(Math.round(1_050_000 * 0.2));
    expect(rentalDraft.targetExitPrice).toBe(1_500_000);
    expect(rentalDraft.floorAreaSqm).toBe(85);
    expect(rentalDraft.numberOfUnits).toBe(1);
    expect(rentalDraft.rehabCost).toBe(0);

    // Freehold House with non-zero erf extent sets floorAreaSqm to 0 (erf != floor area)
    const freeholdDraft = buildAnalyzerDraftFromAuctionListing(BASE_LISTINGS[0]);
    expect(freeholdDraft.floorAreaSqm).toBe(0);
    expect(freeholdDraft.strategy).toBe('Flip');
    expect(freeholdDraft.loanToValue).toBe(0);
    expect(freeholdDraft.depositZAR).toBe(500_000);
  });

  it('builds factual Screening OpportunityDeal and detects duplicates in pipeline', () => {
    const opp = buildScreeningOpportunityFromAuctionListing(BASE_LISTINGS[0], 10.75);
    expect(opp.status).toBe('Screening');
    expect(opp.strategy).toBe('Flip');
    expect(opp.estimatedRehabCost).toBe(0);
    expect(opp.monthlyRentalEstimate).toBe(0);
    expect(opp.monthlyRatesTaxes).toBe(0);
    expect(opp.auctioneerCommissionZAR).toBe(
      calculateSheriffCommissionZAR(500_000, true).total
    );
    expect(isAuctionListingInPipeline(BASE_LISTINGS[0], [opp])).toBe(true);
    expect(isAuctionListingInPipeline(BASE_LISTINGS[1], [opp])).toBe(false);

    const rentOpp = buildScreeningOpportunityFromAuctionListing(BASE_LISTINGS[3], 10.75);
    expect(rentOpp.strategy).toBe('Rental');
    expect(rentOpp.monthlyRentalEstimate).toBe(13_500);
    expect(rentOpp.useUnknownArrearsBuffer).toBe(true);
    expect(rentOpp.municipalArrearsZAR).toBe(150_000);
    expect(rentOpp.initialCapitalRequired).toBe(
      rentOpp.costs.totalAcquisitionCost + rentOpp.auctioneerCommissionZAR! + 150_000
    );

    expect(opp.useUnknownArrearsBuffer).toBe(false);
    expect(opp.municipalArrearsZAR).toBe(0);
  });

  it('formats guarantee periods cleanly and never outputs "0 days" in Analyzer notes', () => {
    expect(formatAuctionGuaranteePeriod(21)).toBe('21 days');
    expect(formatAuctionGuaranteePeriod(0)).toBe('Per conditions');
    expect(formatAuctionGuaranteePeriod(-5)).toBe('Per conditions');
    expect(formatAuctionGuaranteePeriod(null)).toBe('Per conditions');
    expect(formatAuctionGuaranteePeriod(undefined)).toBe('Per conditions');

    const zeroGuaranteeDraft = buildAnalyzerDraftFromAuctionListing({
      ...BASE_LISTINGS[0],
      guaranteeDays: 0,
    });
    expect(zeroGuaranteeDraft.notes).toContain('Guarantee Period: Per conditions');
    expect(zeroGuaranteeDraft.notes).not.toContain('0 days');

    const nullGuaranteeDraft = buildAnalyzerDraftFromAuctionListing({
      ...BASE_LISTINGS[0],
      guaranteeDays: null as unknown as number,
    });
    expect(nullGuaranteeDraft.notes).toContain('Guarantee Period: Per conditions');
    expect(nullGuaranteeDraft.notes).not.toContain('0 days');
  });
});

describe('auctionListingMapper helpers', () => {
  it('parses formatted SA currency strings, integers, and optional values cleanly', () => {
    expect(parseZarAmount('R500,000')).toBe(500_000);
    expect(parseZarAmount('R 791,592')).toBe(791_592);
    expect(parseZarAmount('R0')).toBe(0);
    expect(parseZarAmount('')).toBe(0);

    expect(parseOptionalZarAmount('')).toBeNull();
    expect(parseOptionalZarAmount('  ')).toBeNull();
    expect(parseOptionalZarAmount(null)).toBeNull();
    expect(parseOptionalZarAmount('R1,250,000')).toBe(1_250_000);

    expect(parseIntegerField('1,414')).toBe(1414);
    expect(parseIntegerField('1,907')).toBe(1907);
    expect(parseIntegerField('', 21)).toBe(21);
  });

  it('parses RFC-4180 CSV with quoted commas and UTF-8 BOM', () => {
    const csv =
      '\uFEFFdedupe_key,physical_address,reserve_price_zar\r\n' +
      '"CASE1|T1","427 Miami Sand, Vanderbijlpark","R500,000"\r\n';
    const rows = parseCsvToRowObjects(csv);
    expect(rows).toEqual([
      {
        dedupe_key: 'CASE1|T1',
        physical_address: '427 Miami Sand, Vanderbijlpark',
        reserve_price_zar: 'R500,000',
      },
    ]);
  });

  it('normalizes Google Sheets 2D array payloads and filters publishable rows', () => {
    const payload = [
      [
        'dedupe_key',
        'gazette_number',
        'gazette_pub_date',
        'auction_channel',
        'auction_date',
        'province',
        'city_suburb',
        'physical_address',
        'property_type',
        'extent_sqm',
        'sheriff_or_auctioneer',
        'reserve_price_zar',
        'reserve_status',
        'registration_fee_zar',
        'guarantee_days',
        'known_arrears_zar',
        'est_omv_zar',
        'est_monthly_rent_zar',
        'sync_status',
      ],
      [
        'LP/TBZ/RC/56/2024|T16921/2015',
        '55917',
        '2026-12-18',
        'Sheriff Auction',
        '2027-02-15',
        'North West',
        'The Islands Estate, Brits',
        'Erf 105, Brits',
        'Vacant Land',
        '1,907',
        'Sheriff Brits',
        'R791,592',
        'Reserve Set',
        'R20,000',
        '21',
        'R0',
        '',
        '',
        'Verified',
      ],
      [
        'SKIP/1|T2',
        '55917',
        '2026-12-18',
        'Sheriff Auction',
        '2027-02-15',
        'Gauteng',
        'Midrand',
        '1 Test Rd',
        'Freehold House',
        '300',
        'Sheriff Midrand',
        'R0',
        'Undisclosed',
        'R0',
        '21',
        'R0',
        '',
        '',
        'Expired',
      ],
    ];

    const objs = parseSheetPayloadToRowObjects(payload);
    expect(objs.length).toBe(2);
    const normalized = objs
      .map(normalizeSheetRowToDbInsert)
      .filter((r): r is NonNullable<typeof r> => r !== null);
    const publishable = filterPublishableNormalizedRows(normalized);

    expect(publishable.length).toBe(1);
    expect(publishable[0].reserve_price_zar).toBe(791_592);
    expect(publishable[0].extent_sqm).toBe(1907);
    expect(publishable[0].est_omv_zar).toBeNull();
    expect(publishable[0].est_monthly_rent_zar).toBeNull();

    const mapped = mapDbRowToAuctionListing({
      id: 'db-1',
      ...publishable[0],
      gazette_pub_date: publishable[0].gazette_pub_date ?? null,
      gazette_pdf_name: null,
      case_or_master_ref: null,
      auction_time: null,
      erf_or_scheme_desc: null,
      extent_sqm: publishable[0].extent_sqm ?? 0,
      improvements_summary: null,
      auction_venue: null,
      reserve_price_zar: publishable[0].reserve_price_zar ?? 0,
      registration_fee_zar: publishable[0].registration_fee_zar ?? 0,
      guarantee_days: publishable[0].guarantee_days ?? 21,
      known_arrears_zar: publishable[0].known_arrears_zar ?? 0,
      est_omv_zar: publishable[0].est_omv_zar ?? null,
      est_monthly_rent_zar: publishable[0].est_monthly_rent_zar ?? null,
      attorney_contact: null,
      sync_status: 'Verified',
      created_at: '2026-12-24T00:00:00Z',
      updated_at: '2026-12-24T00:00:00Z',
    });
    expect(mapped.reservePriceZAR).toBe(791_592);
    expect(mapped.estOmvZAR).toBeNull();
  });

  it('partitions Cancelled, Expired, and New rows into statusUpdateRows and lets later Cancelled supersede earlier Published', () => {
    const base = {
      gazette_number: '55917',
      gazette_pub_date: '2026-12-18',
      auction_channel: 'Sheriff Auction' as const,
      auction_date: '2027-02-15',
      province: 'Gauteng',
      city_suburb: 'Sandton',
      physical_address: '1 Test St',
      property_type: 'Freehold House',
      sheriff_or_auctioneer: 'Sheriff Sandton',
      reserve_status: 'Reserve Set' as const,
      reserve_price_zar: 500_000,
    };

    const partitioned = partitionSyncNormalizedRows([
      { ...base, dedupe_key: 'K1', sync_status: 'Published' },
      { ...base, dedupe_key: 'K2', sync_status: 'Verified' },
      { ...base, dedupe_key: 'K1', sync_status: 'Cancelled' },
      { ...base, dedupe_key: 'K3', sync_status: 'Expired' },
      { ...base, dedupe_key: 'K4', sync_status: 'New' },
    ]);

    expect(partitioned.publishableRows.map((r) => r.dedupe_key)).toEqual(['K2']);
    expect(
      partitioned.statusUpdateRows.map((r) => ({ key: r.dedupe_key, status: r.sync_status }))
    ).toEqual([
      { key: 'K1', status: 'Cancelled' },
      { key: 'K3', status: 'Expired' },
      { key: 'K4', status: 'New' },
    ]);
  });

  it('normalizes blank, zero, or negative guarantee_days to 0 sentinel instead of 21', () => {
    const baseRaw = {
      dedupe_key: '7472/2020|T86412/2013',
      gazette_number: '55972',
      gazette_pub_date: '2026-12-31',
      auction_channel: 'Sheriff Auction',
      auction_date: '2027-01-21',
      province: 'Gauteng',
      city_suburb: 'Esther Park Ext 1, Kempton Park',
      physical_address: '2C Camwood Street, Esther Park Ext 1',
      property_type: 'Freehold House',
      extent_sqm: '524',
      sheriff_or_auctioneer: 'Sheriff Kempton Park & Tembisa',
      reserve_price_zar: 'R500,000',
      reserve_status: 'Reserve Set',
      registration_fee_zar: 'R0',
      known_arrears_zar: 'R0',
      sync_status: 'Verified',
    };

    expect(normalizeSheetRowToDbInsert({ ...baseRaw, guarantee_days: '' })?.guarantee_days).toBe(0);
    expect(normalizeSheetRowToDbInsert({ ...baseRaw, guarantee_days: '0' })?.guarantee_days).toBe(0);
    expect(normalizeSheetRowToDbInsert({ ...baseRaw, guarantee_days: '-5' })?.guarantee_days).toBe(0);
    expect(normalizeSheetRowToDbInsert({ ...baseRaw, guarantee_days: '21' })?.guarantee_days).toBe(21);
  });
});
