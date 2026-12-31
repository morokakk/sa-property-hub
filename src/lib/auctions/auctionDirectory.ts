import {
  AnalyzerDraft,
  AuctionChannel,
  AuctionListing,
  AuctionReserveStatus,
  DealStrategy,
  OpportunityDeal,
  PropertyTitleType,
  Province,
} from '@/types';
import {
  calculatePrivateAuctionCommissionZAR,
  calculateSheriffCommissionZAR,
  calculateUnknownArrearsBufferZAR,
  computeAcquisitionCosts,
} from '@/lib/calculations/sarsTax';
import { findInvestmentNode } from '@/lib/constants/investmentNodes';
import { EMPTY_ANALYZER_DRAFT } from '@/lib/store/initialData';
import { formatSastDateISO } from '@/lib/utils/saDate';

export const SA_PROVINCES: readonly Province[] = [
  'Gauteng',
  'Western Cape',
  'KwaZulu-Natal',
  'Eastern Cape',
  'Free State',
  'Limpopo',
  'Mpumalanga',
  'North West',
  'Northern Cape',
] as const;

export type AuctionDirectorySort =
  | 'auctionDateAsc'
  | 'reserveAsc'
  | 'reserveDesc'
  | 'newestGazette';

export interface AuctionDirectoryFilters {
  query: string;
  province: string;
  sheriff: string;
  channel: 'All' | AuctionChannel;
  propertyType: string;
  reserveStatus: 'All' | AuctionReserveStatus;
  minPriceZAR: number | null;
  maxPriceZAR: number | null;
  hideExpired: boolean;
  sortBy: AuctionDirectorySort;
}

export const DEFAULT_AUCTION_FILTERS: AuctionDirectoryFilters = {
  query: '',
  province: 'All',
  sheriff: 'All',
  channel: 'All',
  propertyType: 'All',
  reserveStatus: 'All',
  minPriceZAR: null,
  maxPriceZAR: null,
  hideExpired: true,
  sortBy: 'auctionDateAsc',
};

export interface AuctionDirectorySummary {
  totalUpcoming: number;
  sheriffCount: number;
  noReserveCount: number;
  provinces: string[];
  sheriffs: string[];
  propertyTypes: string[];
  latestGazetteNumber: string | null;
  latestGazettePubDate: string | null;
}

function parseIsoUtcMs(isoDate: string): number | null {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

/**
 * Returns true if the auction date is strictly before the reference SAST ISO date.
 */
export function isAuctionExpired(
  auctionDate: string,
  todayIso: string = formatSastDateISO()
): boolean {
  if (!auctionDate) return false;
  return auctionDate < todayIso;
}

/**
 * Returns true when the auction date is today or within the next `days` calendar days (inclusive).
 */
export function isAuctionWithinDays(
  auctionDate: string,
  days = 7,
  todayIso: string = formatSastDateISO()
): boolean {
  const targetMs = parseIsoUtcMs(auctionDate);
  const todayMs = parseIsoUtcMs(todayIso);
  if (targetMs === null || todayMs === null) return false;
  const diffDays = Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1000));
  return diffDays >= 0 && diffDays <= days;
}

/**
 * Computes the factual statutory/buyer commission preview for a listing's reserve price.
 * Returns 0 when reservePriceZAR <= 0 so Undisclosed / No Reserve lots never display
 * the Rule 68 R 3,450 minimum floor on a R 0 base.
 */
export function computeListingCommissionPreviewZAR(listing: AuctionListing): number {
  const reserve = Number(listing.reservePriceZAR);
  if (!Number.isFinite(reserve) || reserve <= 0) {
    return 0;
  }
  if (listing.auctionChannel === 'Sheriff Auction') {
    return calculateSheriffCommissionZAR(reserve, true).total;
  }
  return calculatePrivateAuctionCommissionZAR(reserve, 10, true).total;
}

/**
 * Filters and sorts auction listings using pure, deterministic rules.
 */
export function filterAndSortAuctionListings(
  listings: readonly AuctionListing[],
  filters: Partial<AuctionDirectoryFilters> = {},
  todayIso: string = formatSastDateISO()
): AuctionListing[] {
  const f: AuctionDirectoryFilters = {
    ...DEFAULT_AUCTION_FILTERS,
    ...filters,
  };

  const query = f.query.trim().toLowerCase();
  const minPrice =
    typeof f.minPriceZAR === 'number' && Number.isFinite(f.minPriceZAR) && f.minPriceZAR > 0
      ? f.minPriceZAR
      : null;
  const maxPrice =
    typeof f.maxPriceZAR === 'number' && Number.isFinite(f.maxPriceZAR) && f.maxPriceZAR > 0
      ? f.maxPriceZAR
      : null;

  const filtered = listings.filter((listing) => {
    if (f.hideExpired && isAuctionExpired(listing.auctionDate, todayIso)) {
      return false;
    }
    if (f.province !== 'All' && listing.province !== f.province) {
      return false;
    }
    if (f.sheriff !== 'All' && listing.sheriffOrAuctioneer !== f.sheriff) {
      return false;
    }
    if (f.channel !== 'All' && listing.auctionChannel !== f.channel) {
      return false;
    }
    if (f.propertyType !== 'All' && listing.propertyType !== f.propertyType) {
      return false;
    }
    if (f.reserveStatus !== 'All' && listing.reserveStatus !== f.reserveStatus) {
      return false;
    }
    if (minPrice !== null && listing.reservePriceZAR < minPrice) {
      return false;
    }
    if (maxPrice !== null && listing.reservePriceZAR > maxPrice) {
      return false;
    }
    if (query.length > 0) {
      const haystack = [
        listing.physicalAddress,
        listing.citySuburb,
        listing.sheriffOrAuctioneer,
        listing.erfOrSchemeDesc ?? '',
        listing.improvementsSummary ?? '',
        listing.caseOrMasterRef ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (f.sortBy) {
      case 'reserveAsc': {
        const diff = a.reservePriceZAR - b.reservePriceZAR;
        if (diff !== 0) return diff;
        return a.auctionDate.localeCompare(b.auctionDate);
      }
      case 'reserveDesc': {
        const diff = b.reservePriceZAR - a.reservePriceZAR;
        if (diff !== 0) return diff;
        return a.auctionDate.localeCompare(b.auctionDate);
      }
      case 'newestGazette': {
        const pubA = a.gazettePubDate ?? '';
        const pubB = b.gazettePubDate ?? '';
        const pubDiff = pubB.localeCompare(pubA);
        if (pubDiff !== 0) return pubDiff;
        const gazDiff = b.gazetteNumber.localeCompare(a.gazetteNumber, undefined, {
          numeric: true,
        });
        if (gazDiff !== 0) return gazDiff;
        return a.auctionDate.localeCompare(b.auctionDate);
      }
      case 'auctionDateAsc':
      default: {
        const dateDiff = a.auctionDate.localeCompare(b.auctionDate);
        if (dateDiff !== 0) return dateDiff;
        const timeDiff = (a.auctionTime ?? '').localeCompare(b.auctionTime ?? '');
        if (timeDiff !== 0) return timeDiff;
        return a.dedupeKey.localeCompare(b.dedupeKey);
      }
    }
  });

  return sorted;
}

/**
 * Produces factual directory summary counts and sorted filter dropdown options.
 */
export function summarizeAuctionDirectory(
  listings: readonly AuctionListing[],
  todayIso: string = formatSastDateISO()
): AuctionDirectorySummary {
  const upcoming = listings.filter((l) => !isAuctionExpired(l.auctionDate, todayIso));
  const sheriffSet = new Set<string>();
  const provinceSet = new Set<string>();
  const propertyTypeSet = new Set<string>();

  for (const l of listings) {
    if (l.province) provinceSet.add(l.province);
    if (l.sheriffOrAuctioneer) sheriffSet.add(l.sheriffOrAuctioneer);
    if (l.propertyType) propertyTypeSet.add(l.propertyType);
  }

  let latestGazetteNumber: string | null = null;
  let latestGazettePubDate: string | null = null;

  for (const l of listings) {
    const pubDate = l.gazettePubDate ?? '';
    const currPub = latestGazettePubDate ?? '';
    if (
      latestGazetteNumber === null ||
      pubDate > currPub ||
      (pubDate === currPub &&
        l.gazetteNumber.localeCompare(latestGazetteNumber, undefined, { numeric: true }) > 0)
    ) {
      latestGazetteNumber = l.gazetteNumber;
      latestGazettePubDate = l.gazettePubDate ?? null;
    }
  }

  const upcomingSheriffs = new Set(upcoming.map((l) => l.sheriffOrAuctioneer));

  return {
    totalUpcoming: upcoming.length,
    sheriffCount: upcomingSheriffs.size,
    noReserveCount: upcoming.filter((l) => l.reserveStatus === 'No Reserve').length,
    provinces: Array.from(provinceSet).sort((a, b) => a.localeCompare(b)),
    sheriffs: Array.from(sheriffSet).sort((a, b) => a.localeCompare(b)),
    propertyTypes: Array.from(propertyTypeSet).sort((a, b) => a.localeCompare(b)),
    latestGazetteNumber,
    latestGazettePubDate,
  };
}

/**
 * Maps gazette property type text into the Analyzer's canonical PropertyTitleType union.
 */
export function mapAuctionPropertyTypeToTitleType(rawType: string): PropertyTitleType {
  const normalized = rawType.trim().toLowerCase();
  if (
    normalized.includes('sectional') ||
    normalized.includes('apartment') ||
    normalized.includes('flat')
  ) {
    return 'Sectional Title Apartment';
  }
  if (
    normalized.includes('townhouse') ||
    normalized.includes('cluster') ||
    normalized.includes('simplex') ||
    normalized.includes('duplex')
  ) {
    return 'Townhouse / Cluster';
  }
  if (
    normalized.includes('commercial') ||
    normalized.includes('industrial') ||
    normalized.includes('multi-unit') ||
    normalized.includes('retail') ||
    normalized.includes('office')
  ) {
    return 'Multi-unit Commercial';
  }
  return 'Freehold House';
}

export function normalizeProvince(raw: string): Province {
  const trimmed = raw.trim().toLowerCase();
  const match = SA_PROVINCES.find((p) => p.toLowerCase() === trimmed);
  return match ?? 'Other';
}

export function buildAuctionConciseTitle(listing: AuctionListing): string {
  const firstSegment = listing.physicalAddress.split(',')[0]?.trim();
  if (firstSegment && listing.citySuburb) {
    return `${firstSegment}, ${listing.citySuburb}`;
  }
  return listing.physicalAddress || listing.citySuburb;
}

/**
 * Formats a gazette guarantee period for display and Analyzer notes.
 * Any missing, zero, negative, or non-finite value renders as "Per conditions".
 */
export function formatAuctionGuaranteePeriod(days?: number | null): string {
  if (typeof days === 'number' && Number.isFinite(days) && days > 0) {
    return `${Math.round(days)} days`;
  }
  return 'Per conditions';
}

/**
 * Formats structured Gazette & legal notice metadata for Analyzer/Pipeline notes.
 */
export function buildAuctionStructuredNotes(listing: AuctionListing): string {
  const lines: string[] = [];
  const pubPart = listing.gazettePubDate ? ` (${listing.gazettePubDate})` : '';
  lines.push(`Gazette No.: ${listing.gazetteNumber}${pubPart}`);
  if (listing.caseOrMasterRef) {
    lines.push(`Case / Master Ref: ${listing.caseOrMasterRef}`);
  }
  lines.push(`Listing Ref: ${listing.dedupeKey}`);
  if (listing.erfOrSchemeDesc) {
    lines.push(`Erf / Title Deed: ${listing.erfOrSchemeDesc}`);
  }
  if (listing.extentSqm > 0) {
    lines.push(`Property Type: ${listing.propertyType} (${listing.extentSqm.toLocaleString('en-ZA')} m²)`);
  } else {
    lines.push(`Property Type: ${listing.propertyType}`);
  }
  if (listing.auctionVenue) {
    lines.push(`Venue: ${listing.auctionVenue}`);
  }
  lines.push(`Guarantee Period: ${formatAuctionGuaranteePeriod(listing.guaranteeDays)}`);
  if (listing.improvementsSummary) {
    lines.push(`Improvements: ${listing.improvementsSummary}`);
  }
  if (listing.attorneyContact) {
    lines.push(`Attorney Contact: ${listing.attorneyContact}`);
  }
  return lines.join('\n');
}

/**
 * Resolves the evaluation price for commission and acquisition draft math.
 * Returns 0 when neither Reserve Price nor Est. OMV is available.
 */
export function resolveAuctionEvalPriceZAR(listing: AuctionListing): number {
  if (listing.reservePriceZAR > 0) {
    return listing.reservePriceZAR;
  }
  if (listing.estOmvZAR && listing.estOmvZAR > 0) {
    return Math.round(listing.estOmvZAR * 0.7);
  }
  return 0;
}

/**
 * Maps an AuctionListing into a complete AnalyzerDraft built on EMPTY_ANALYZER_DRAFT
 * so prior BRRRR / multi-unit / development draft fields never leak into newly loaded auctions.
 * Guards evalPrice <= 0 so Undisclosed/No-Reserve lots without Est. OMV yield R 0 commission
 * rather than applying the Rule 68 R 3,450 minimum floor.
 */
export function buildAnalyzerDraftFromAuctionListing(
  listing: AuctionListing
): AnalyzerDraft {
  const evalPrice = resolveAuctionEvalPriceZAR(listing);
  const auctioneerCommission =
    evalPrice <= 0
      ? 0
      : listing.auctionChannel === 'Sheriff Auction'
      ? calculateSheriffCommissionZAR(evalPrice, true).total
      : calculatePrivateAuctionCommissionZAR(evalPrice, 10, true).total;

  const matchedNode = findInvestmentNode(listing.citySuburb);
  const isNoReserve = listing.reserveStatus === 'No Reserve';
  const mappedPropertyType = mapAuctionPropertyTypeToTitleType(listing.propertyType);
  const hasRent = Boolean(listing.estMonthlyRentZAR && listing.estMonthlyRentZAR > 0);
  const strategy: DealStrategy = hasRent ? 'Rental' : 'Flip';
  const loanToValue = hasRent ? 80 : 0;
  const depositZAR = evalPrice > 0 ? Math.round(evalPrice * (1 - loanToValue / 100)) : 0;
  const floorAreaSqm =
    mappedPropertyType === 'Sectional Title Apartment' ||
    mappedPropertyType === 'Townhouse / Cluster'
      ? listing.extentSqm || 0
      : 0;
  const estOmv = listing.estOmvZAR && listing.estOmvZAR > 0 ? listing.estOmvZAR : 0;
  const hasKnownArrears = listing.knownArrearsZAR > 0;
  const useUnknownArrearsBuffer = !hasKnownArrears && estOmv > 0;
  const municipalArrears = hasKnownArrears
    ? listing.knownArrearsZAR
    : useUnknownArrearsBuffer
    ? calculateUnknownArrearsBufferZAR(estOmv, 10)
    : 0;

  return {
    ...EMPTY_ANALYZER_DRAFT,
    strategy,
    source: listing.auctionChannel,
    title: buildAuctionConciseTitle(listing),
    address: listing.physicalAddress,
    city: matchedNode ? matchedNode.name : listing.citySuburb,
    province: normalizeProvince(listing.province),
    propertyType: mappedPropertyType,
    agmDate: undefined,
    numberOfUnits: 1,
    floorAreaSqm,
    purchasePrice: evalPrice,
    openMarketValue: listing.estOmvZAR ?? 0,
    targetExitPrice: listing.estOmvZAR ?? 0,
    rehabCost: 0,
    monthlyRent: listing.estMonthlyRentZAR ?? 0,
    monthlyLevies: 0,
    monthlyRates: 0,
    annualInsurance: 0,
    monthlyCommunalServicesZAR: 0,
    monthlyMaintenanceReserveZAR: undefined,
    monthlyPrepaidVendingFeeZAR: undefined,
    loanToValue,
    depositZAR,
    extraMonthlyPaymentZAR: 0,
    isVatInclusiveDeveloperSale: false,
    auctionReservePriceZAR: isNoReserve ? 0 : listing.reservePriceZAR,
    isNoReserveAuction: isNoReserve,
    sheriffVatRegistered: true,
    privateAuctionCommissionPercent: 10,
    auctioneerCommission,
    municipalArrears,
    useUnknownArrearsBuffer,
    auctionRegistrationFeeZAR: listing.registrationFeeZAR,
    auctionDate: listing.auctionDate,
    sheriffOffice: listing.sheriffOrAuctioneer,
    occupantRisk: undefined,
    zoningProfile: undefined,
    bondCancellationFeeZAR: undefined,
    earlyTerminationNoticeGiven: true,
    earlyTerminationPenaltyZAR: undefined,
    exitCommissionPercent: undefined,
    developmentType: undefined,
    developmentExitMode: undefined,
    unitsRetainedCount: undefined,
    hardCostPerSqmZAR: undefined,
    contingencyPercent: undefined,
    softCostAllowancePercent: undefined,
    useCustomSoftCosts: undefined,
    softCosts: undefined,
    preApprovalMonths: undefined,
    constructionMonths: undefined,
    monthlyPreApprovalBurnZAR: undefined,
    monthlyConstructionBurnZAR: undefined,
    seniorDebtLtcPercent: undefined,
    sCurveUtilizationPercent: undefined,
    preSalesHurdlePercent: undefined,
    notes: buildAuctionStructuredNotes(listing),
  };
}

/**
 * Constructs a factual Screening OpportunityDeal for the Save to Pipeline action.
 * Uses only verified gazette inputs and statutory SARS/Rule 68 costs (zero fabricated OpEx/rehab).
 */
export function buildScreeningOpportunityFromAuctionListing(
  listing: AuctionListing,
  primeRatePercent = 10.75
): OpportunityDeal {
  const draft = buildAnalyzerDraftFromAuctionListing(listing);
  const evalPrice = draft.purchasePrice ?? 0;
  const openMarketValueZAR = draft.openMarketValue ?? 0;
  const monthlyRentalEstimate = draft.monthlyRent ?? 0;
  const auctioneerCommissionZAR = draft.auctioneerCommission ?? 0;
  const municipalArrearsZAR = draft.municipalArrears ?? 0;
  const costs = computeAcquisitionCosts(evalPrice, 0);

  const builtInEquityZAR =
    openMarketValueZAR > 0 && evalPrice > 0 ? openMarketValueZAR - evalPrice : 0;
  const builtInEquityPercent =
    openMarketValueZAR > 0 && evalPrice > 0
      ? Number(((builtInEquityZAR / openMarketValueZAR) * 100).toFixed(1))
      : 0;
  const grossYield =
    evalPrice > 0 && monthlyRentalEstimate > 0
      ? Number((((monthlyRentalEstimate * 12) / evalPrice) * 100).toFixed(1))
      : 0;

  return {
    id: `opp-auc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: draft.title ?? buildAuctionConciseTitle(listing),
    address: listing.physicalAddress,
    city: draft.city ?? listing.citySuburb,
    province: draft.province ?? normalizeProvince(listing.province),
    propertyType: draft.propertyType,
    source: listing.auctionChannel,
    openMarketValueZAR,
    purchasePrice: evalPrice,
    builtInEquityZAR,
    builtInEquityPercent,
    estimatedRehabCost: 0,
    monthlyRentalEstimate,
    monthlyLevies: 0,
    monthlyRatesTaxes: 0,
    annualInsurance: 0,
    managementFeePercent: 0,
    vacancyRatePercent: 0,
    targetExitPrice: openMarketValueZAR,
    holdingPeriodMonths: 6,
    strategy: monthlyRentalEstimate > 0 ? 'Rental' : 'Flip',
    floorAreaSqm: listing.extentSqm,
    loanToValuePercent: 0,
    bondLTV: 0,
    depositZAR: evalPrice,
    interestRatePercent: primeRatePercent,
    loanTermYears: 20,
    auctioneerCommissionZAR,
    municipalArrearsZAR,
    auctionReservePriceZAR: draft.auctionReservePriceZAR,
    isNoReserveAuction: draft.isNoReserveAuction,
    sheriffVatRegistered: draft.sheriffVatRegistered,
    privateAuctionCommissionPercent: draft.privateAuctionCommissionPercent,
    useUnknownArrearsBuffer: draft.useUnknownArrearsBuffer,
    sheriffOffice: listing.sheriffOrAuctioneer,
    auctionDate: listing.auctionDate,
    auctionRegistrationFeeZAR: listing.registrationFeeZAR,
    costs,
    grossYield,
    capRate: 0,
    netRoi: 0,
    monthlyCashFlow: 0,
    initialCapitalRequired:
      costs.totalAcquisitionCost + auctioneerCommissionZAR + municipalArrearsZAR,
    projectedFlipNetProfit: 0,
    projectedFlipRoi: 0,
    status: 'Screening',
    notes: draft.notes,
    createdAt: formatSastDateISO(),
  };
}

/**
 * Checks whether an auction listing is already bookmarked in the user's pipeline.
 */
export function isAuctionListingInPipeline(
  listing: AuctionListing,
  opportunities: readonly OpportunityDeal[]
): boolean {
  const targetAddr = listing.physicalAddress.trim().toLowerCase();
  return opportunities.some((opp) => {
    if (listing.dedupeKey && opp.notes && opp.notes.includes(listing.dedupeKey)) {
      return true;
    }
    if (
      targetAddr &&
      opp.address &&
      opp.address.trim().toLowerCase() === targetAddr &&
      opp.auctionDate === listing.auctionDate
    ) {
      return true;
    }
    return false;
  });
}
