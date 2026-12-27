import {
  AcquisitionCostBreakdown,
  AnalyzerDraft,
  DealSource,
  InvestorProfile,
  OpportunityDeal,
  Province,
} from '@/types';
import { BatchDealRowInput } from '@/lib/import/batchDealImport';
import {
  findInvestmentNode,
  getEffectiveNodeBenchmarks,
} from '@/lib/constants/investmentNodes';
import {
  DEFAULT_BOND_CANCELLATION_FEE_ZAR,
  calculateAuctionBidHeadroom,
  calculatePrivateAuctionCommissionZAR,
  calculateSheriffCommissionZAR,
  calculateUnknownArrearsBufferZAR,
  computeAcquisitionCosts,
} from './sarsTax';
import {
  BuyBoxEvaluationResult,
  calculateDealMetrics,
  calculateEffectiveExitCommission,
  computeAmenityScore,
  computeBuiltInEquity,
  evaluateDealCriteria,
  OpportunityMetricsResult,
} from './propertyMetrics';
import { calculateFlipMao, calculateRentalMao } from './maoSolver';
import { EMPTY_ANALYZER_DRAFT } from '@/lib/store/initialData';
import { sanitizeSafeExternalUrl } from '@/lib/utils/urlSanitizer';

export type BatchScoutStrategy = 'Rental' | 'Flip' | 'BRRRR';

export type BatchDealSortKey =
  | 'buyBoxScore'
  | 'maoHeadroom'
  | 'priceToOmv'
  | 'auctionDate'
  | 'primaryReturn';

export interface BatchDealScoringOptions {
  strategy: BatchScoutStrategy;
  investorProfile: Partial<InvestorProfile> & { liquidCapitalReserveZAR?: number };
  applyUnknownArrearsBuffer: boolean;
  sheriffVatRegistered: boolean;
  defaultLtvPercent: number;
  existingOpportunities?: ReadonlyArray<Pick<OpportunityDeal, 'title' | 'address'>>;
}

export interface ScoredBatchDealRow {
  input: BatchDealRowInput;
  province: Province;
  matchedNodeName?: string;
  isAnyAuction: boolean;
  isDistressed: boolean;
  isVatInclusiveDeveloperSale: boolean;
  evalPriceZAR: number;
  priceBasis: 'asking_or_reserve' | 'no_reserve_70pct' | 'omv_fallback';
  effectiveIsNoReserve: boolean;
  monthlyRentZAR: number;
  rentIsNodeEstimate: boolean;
  monthlyLeviesZAR: number;
  monthlyRatesZAR: number;
  annualInsuranceZAR: number;
  vacancyRatePercent: number;
  depositZAR: number;
  ltvPercent: number;
  interestRatePercent: number;
  exitCommissionPercent: number;
  auctionCommissionZAR: number;
  effectiveArrearsZAR: number;
  arrearsSource: 'known' | 'assumed_10pct' | 'none';
  costs: AcquisitionCostBreakdown;
  metrics: OpportunityMetricsResult;
  buyBox: BuyBoxEvaluationResult;
  maoZAR: number;
  priceToOmvPercent: number | null;
  maoHeadroomZAR: number;
  totalAllInAtPriceZAR: number;
  primaryReturnPercent: number;
  isAlreadyInPipeline: boolean;
}

export interface BatchDealFilterState {
  searchQuery: string;
  channelFilter: 'all' | DealSource;
  onlyBuyBoxPass: boolean;
  onlyPositiveHeadroom: boolean;
  sortBy: BatchDealSortKey;
}

export interface BatchDealSummary {
  totalCount: number;
  buyBoxWinnerCount: number;
  selectableWinnerIds: string[];
  hasDistressedRows: boolean;
  availableChannels: DealSource[];
  selectedCount: number;
}

const CHANNEL_DISPLAY_ORDER: DealSource[] = [
  'Sheriff Auction',
  'High-Street Auction',
  'Distressed Sale / Repo',
  'iGrow Rentals',
  'Private Agent',
  'Direct Owner',
];

function normalizeMatchText(text?: string): string {
  return (text || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getDefaultMonthlyLevies(propertyType: BatchDealRowInput['propertyType']): number {
  if (propertyType === 'Freehold House' || propertyType === 'Multi-unit Commercial') {
    return 0;
  }
  if (propertyType === 'Townhouse / Cluster') {
    return 1_400;
  }
  return 1_800;
}

/**
 * Deterministically scores a batch of deal rows against the investor's Buy Box hurdles,
 * SA Investment Node benchmarks, and channel-specific cost engines.
 *
 * Safeguard: `computeAcquisitionCosts` returns ONLY price + transfer duty + conveyancing +
 * bond registration + deeds + FICA (no commission, arrears, or rehab). Both `calculateDealMetrics`
 * and `totalAllInAtPriceZAR` add `auctionCommissionZAR`, `effectiveArrearsZAR`, and `estRehabCostZAR`
 * exactly once.
 */
export function scoreBatchDeals(
  rows: BatchDealRowInput[],
  options: BatchDealScoringOptions
): ScoredBatchDealRow[] {
  const {
    strategy,
    investorProfile,
    applyUnknownArrearsBuffer,
    sheriffVatRegistered,
    defaultLtvPercent,
    existingOpportunities = [],
  } = options;

  const existingKeys = new Set<string>();
  for (const opp of existingOpportunities) {
    const t = normalizeMatchText(opp.title);
    const a = normalizeMatchText(opp.address);
    if (t) existingKeys.add(t);
    if (a) existingKeys.add(a);
  }

  const ltv = Math.max(0, Math.min(100, defaultLtvPercent));
  const interestRatePercent = investorProfile.defaultPrimeRatePercent ?? 10.75;
  const exitCommissionPercent = calculateEffectiveExitCommission(
    investorProfile.defaultAgentCommissionPercent ?? 5.0,
    Boolean(investorProfile.vatExemptAgent)
  );
  const defaultBondCancel = investorProfile.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR;

  return rows.map((row) => {
    const node = findInvestmentNode(row.suburbCity);
    const effectiveBenchmarks = node
      ? getEffectiveNodeBenchmarks(node, investorProfile.customNodeBenchmarks)
      : null;

    const province: Province = row.province ?? node?.province ?? 'Gauteng';
    const monthlyRatesZAR = effectiveBenchmarks
      ? Math.round(
          row.openMarketValueZAR *
            (effectiveBenchmarks.typicalMonthlyRatesPercentOfVal / 100)
        )
      : Math.round(row.openMarketValueZAR * 0.0008);
    const vacancyRatePercent = effectiveBenchmarks?.typicalVacancyPercent ?? 6.0;

    let monthlyRentZAR = 0;
    let rentIsNodeEstimate = false;
    if (row.estMonthlyRentZAR && row.estMonthlyRentZAR > 0) {
      monthlyRentZAR = Math.round(row.estMonthlyRentZAR);
    } else {
      const midGrossYield = effectiveBenchmarks
        ? (effectiveBenchmarks.grossYieldRangePercent[0] +
            effectiveBenchmarks.grossYieldRangePercent[1]) /
          2
        : 9.0;
      monthlyRentZAR = Math.round(
        (row.openMarketValueZAR * (midGrossYield / 100)) / 12
      );
      rentIsNodeEstimate = true;
    }

    const monthlyLeviesZAR = getDefaultMonthlyLevies(row.propertyType);
    const annualInsuranceZAR = row.propertyType === 'Freehold House' ? 7_200 : 0;

    const isSheriffAuction = row.source === 'Sheriff Auction';
    const isPrivateAuction = row.source === 'High-Street Auction';
    const isAnyAuction = isSheriffAuction || isPrivateAuction;
    const isDistressed = isAnyAuction || row.source === 'Distressed Sale / Repo';
    const isVatInclusiveDeveloperSale = row.source === 'iGrow Rentals';

    let evalPriceZAR: number;
    let priceBasis: ScoredBatchDealRow['priceBasis'];
    let effectiveIsNoReserve = false;

    if (isAnyAuction && (row.isNoReserve || row.askingOrReservePriceZAR <= 0)) {
      evalPriceZAR = Math.round(row.openMarketValueZAR * 0.7);
      priceBasis = 'no_reserve_70pct';
      effectiveIsNoReserve = true;
    } else if (row.askingOrReservePriceZAR > 0) {
      evalPriceZAR = Math.round(row.askingOrReservePriceZAR);
      priceBasis = 'asking_or_reserve';
    } else {
      evalPriceZAR = Math.round(row.openMarketValueZAR);
      priceBasis = 'omv_fallback';
    }

    const auctionCommissionZAR = isSheriffAuction
      ? calculateSheriffCommissionZAR(evalPriceZAR, sheriffVatRegistered).total
      : isPrivateAuction
      ? calculatePrivateAuctionCommissionZAR(evalPriceZAR, 10, true).total
      : 0;

    let effectiveArrearsZAR = 0;
    let arrearsSource: ScoredBatchDealRow['arrearsSource'] = 'none';
    if (isDistressed) {
      if (row.knownArrearsZAR !== null) {
        effectiveArrearsZAR = Math.max(0, Math.round(row.knownArrearsZAR));
        arrearsSource = effectiveArrearsZAR > 0 ? 'known' : 'none';
      } else if (applyUnknownArrearsBuffer) {
        effectiveArrearsZAR = calculateUnknownArrearsBufferZAR(
          row.openMarketValueZAR,
          10
        );
        arrearsSource = 'assumed_10pct';
      }
    }

    const depositZAR = Math.round(evalPriceZAR * (1 - ltv / 100));
    const costs = computeAcquisitionCosts(evalPriceZAR, ltv, {
      isVatInclusiveDeveloperSale,
    });
    const targetExitPrice = row.openMarketValueZAR;

    const metrics = calculateDealMetrics({
      strategy,
      purchasePrice: evalPriceZAR,
      openMarketValueZAR: row.openMarketValueZAR,
      isVatInclusiveDeveloperSale,
      estimatedRehabCost: row.estRehabCostZAR,
      monthlyRentalEstimate: monthlyRentZAR,
      monthlyLevies: monthlyLeviesZAR,
      monthlyRatesTaxes: monthlyRatesZAR,
      annualInsurance: annualInsuranceZAR,
      managementFeePercent: 8.0,
      agencyVatApplicable: true,
      vacancyRatePercent,
      monthlyMaintenanceReserveZAR: 800,
      monthlyPrepaidVendingFeeZAR: 150,
      targetExitPrice,
      holdingPeriodMonths: 6,
      loanToValuePercent: ltv,
      depositZAR,
      bondLTV: ltv,
      interestRatePercent,
      loanTermYears: 20,
      costs,
      auctioneerCommissionZAR: auctionCommissionZAR,
      municipalArrearsZAR: effectiveArrearsZAR,
      exitCommissionPercent,
      defaultBondCancellationFeeZAR: defaultBondCancel,
      refinanceLtvPercent: 75,
    });

    const buyBox = evaluateDealCriteria(metrics, investorProfile, strategy);

    const estimatedAcquisitionCostRate = isVatInclusiveDeveloperSale ? 0.025 : 0.05;
    let maoZAR = 0;

    if (strategy === 'Flip') {
      const flipHoldingReserve =
        (monthlyLeviesZAR + monthlyRatesZAR + Math.round(annualInsuranceZAR / 12)) * 6;
      const flipMao = calculateFlipMao({
        targetExitPrice,
        desiredRoiPercent: investorProfile.minFlipRoiPercent ?? 18.0,
        rehabCost: row.estRehabCostZAR,
        holdingCost: flipHoldingReserve,
        holdingPeriodMonths: 6,
        estimatedAcquisitionCostRate,
        exitCommissionPercent,
        municipalClearanceZAR: effectiveArrearsZAR,
        defaultBondCancellationFeeZAR: defaultBondCancel,
        bondLtvPercent: ltv,
        interestRatePercent,
        bondInterestRatePercent: interestRatePercent,
        roiBasis: 'cashInvested',
        includeHoldingBondInterest: true,
        source: row.source,
        sheriffVatRegistered,
      });
      maoZAR = flipMao.maxAllowableBid;
    } else {
      const rentalMao = calculateRentalMao({
        monthlyRent: monthlyRentZAR,
        vacancyRatePercent,
        managementFeePercent: 8.0,
        agencyVatApplicable: true,
        monthlyLevies: monthlyLeviesZAR,
        monthlyRates: monthlyRatesZAR,
        annualInsurance: annualInsuranceZAR,
        monthlyMaintenanceReserve: 800,
        monthlyPrepaidVendingFee: 150,
        rehabCost: row.estRehabCostZAR,
        estimatedAcquisitionCostRate,
        targetNetYieldPercent: investorProfile.minNetYieldPercent ?? 8.0,
        bondLtvPercent: ltv,
        bondInterestRatePercent: interestRatePercent,
        source: row.source,
        sheriffVatRegistered,
        municipalClearanceZAR: effectiveArrearsZAR,
      });
      maoZAR = rentalMao.maxAllowablePrice;
    }

    const headroom = calculateAuctionBidHeadroom({
      openMarketValueZAR: row.openMarketValueZAR,
      reservePriceZAR: isAnyAuction && effectiveIsNoReserve ? 0 : evalPriceZAR,
      maxBidZAR: maoZAR,
      isNoReserve: isAnyAuction && effectiveIsNoReserve,
    });

    // Each fee component is added strictly once:
    // costs.totalAcquisitionCost = evalPrice + transferDuty + conveyancing + bondReg + deeds + fica
    const totalAllInAtPriceZAR = Math.round(
      costs.totalAcquisitionCost +
        auctionCommissionZAR +
        effectiveArrearsZAR +
        row.estRehabCostZAR
    );

    const primaryReturnPercent =
      strategy === 'Flip' ? metrics.projectedFlipRoi : metrics.capRate;

    const normTitle = normalizeMatchText(row.title);
    const normAddress = normalizeMatchText(row.address);
    const isAlreadyInPipeline =
      (normTitle.length > 0 && existingKeys.has(normTitle)) ||
      (normAddress.length > 0 && existingKeys.has(normAddress));

    return {
      input: row,
      province,
      matchedNodeName: node?.name,
      isAnyAuction,
      isDistressed,
      isVatInclusiveDeveloperSale,
      evalPriceZAR,
      priceBasis,
      effectiveIsNoReserve,
      monthlyRentZAR,
      rentIsNodeEstimate,
      monthlyLeviesZAR,
      monthlyRatesZAR,
      annualInsuranceZAR,
      vacancyRatePercent,
      depositZAR,
      ltvPercent: ltv,
      interestRatePercent,
      exitCommissionPercent,
      auctionCommissionZAR,
      effectiveArrearsZAR,
      arrearsSource,
      costs,
      metrics,
      buyBox,
      maoZAR,
      priceToOmvPercent: headroom.reserveToMarketPercent,
      maoHeadroomZAR: headroom.headroomZAR,
      totalAllInAtPriceZAR,
      primaryReturnPercent,
      isAlreadyInPipeline,
    };
  });
}

function getSortableHeadroomZAR(row: ScoredBatchDealRow): number {
  return row.effectiveIsNoReserve ? row.maoZAR - row.evalPriceZAR : row.maoHeadroomZAR;
}

export function filterAndSortBatchDeals(
  scoredRows: ScoredBatchDealRow[],
  filterState: BatchDealFilterState
): ScoredBatchDealRow[] {
  const query = filterState.searchQuery.trim().toLowerCase();

  const filtered = scoredRows.filter((row) => {
    if (
      filterState.channelFilter !== 'all' &&
      row.input.source !== filterState.channelFilter
    ) {
      return false;
    }
    if (filterState.onlyBuyBoxPass && !row.buyBox.meetsBuyBox) {
      return false;
    }
    if (
      filterState.onlyPositiveHeadroom &&
      (row.maoZAR <= 0 || row.maoHeadroomZAR <= 0)
    ) {
      return false;
    }
    if (query) {
      const hay = [
        row.input.title,
        row.input.address,
        row.input.suburbCity,
        row.matchedNodeName || '',
        row.input.sheriffOffice || '',
        row.input.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filterState.sortBy) {
      case 'maoHeadroom':
        return getSortableHeadroomZAR(b) - getSortableHeadroomZAR(a);
      case 'priceToOmv': {
        if (a.priceToOmvPercent === null && b.priceToOmvPercent === null) return 0;
        if (a.priceToOmvPercent === null) return 1;
        if (b.priceToOmvPercent === null) return -1;
        return a.priceToOmvPercent - b.priceToOmvPercent;
      }
      case 'auctionDate': {
        const da = a.input.auctionDate || '';
        const db = b.input.auctionDate || '';
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db);
      }
      case 'primaryReturn':
        return b.primaryReturnPercent - a.primaryReturnPercent;
      case 'buyBoxScore':
      default: {
        if (a.buyBox.meetsBuyBox !== b.buyBox.meetsBuyBox) {
          return a.buyBox.meetsBuyBox ? -1 : 1;
        }
        const ratioA =
          a.buyBox.totalCount > 0 ? a.buyBox.passedCount / a.buyBox.totalCount : 0;
        const ratioB =
          b.buyBox.totalCount > 0 ? b.buyBox.passedCount / b.buyBox.totalCount : 0;
        if (ratioA !== ratioB) return ratioB - ratioA;
        return getSortableHeadroomZAR(b) - getSortableHeadroomZAR(a);
      }
    }
  });
}

export function summarizeBatchDeals(
  scoredRows: ScoredBatchDealRow[],
  selectedIds: ReadonlySet<string>
): BatchDealSummary {
  const presentChannels = new Set<DealSource>();
  const selectableWinnerIds: string[] = [];
  let buyBoxWinnerCount = 0;
  let hasDistressedRows = false;
  let selectedCount = 0;

  for (const row of scoredRows) {
    presentChannels.add(row.input.source);
    if (row.isDistressed) hasDistressedRows = true;
    if (row.buyBox.meetsBuyBox) {
      buyBoxWinnerCount += 1;
      if (!row.isAlreadyInPipeline) {
        selectableWinnerIds.push(row.input.id);
      }
    }
    if (selectedIds.has(row.input.id)) {
      selectedCount += 1;
    }
  }

  const availableChannels = CHANNEL_DISPLAY_ORDER.filter((ch) =>
    presentChannels.has(ch)
  );

  return {
    totalCount: scoredRows.length,
    buyBoxWinnerCount,
    selectableWinnerIds,
    hasDistressedRows,
    availableChannels,
    selectedCount,
  };
}

export function buildOpportunityFromBatchRow(
  scoredRow: ScoredBatchDealRow,
  options: {
    strategy: BatchScoutStrategy;
    sheriffVatRegistered: boolean;
  }
): OpportunityDeal {
  const { input } = scoredRow;
  const { builtInEquityZAR, builtInEquityPercent } = computeBuiltInEquity(
    input.openMarketValueZAR,
    scoredRow.evalPriceZAR
  );
  const amenityScorecard = computeAmenityScore({
    schools: '0-5km',
    policeStation: '0-5km',
    medicalClinic: '0-5km',
    shoppingMall: '0-5km',
  });
  const isSheriff = input.source === 'Sheriff Auction';
  const isPrivateAuction = input.source === 'High-Street Auction';
  const notesParts: string[] = [];
  if (input.notes) notesParts.push(input.notes);
  if (scoredRow.rentIsNodeEstimate) {
    notesParts.push('Est. monthly rent derived from SA node midpoint gross yield.');
  }
  if (scoredRow.arrearsSource === 'assumed_10pct') {
    notesParts.push('Includes conservative 10% OMV municipal arrears buffer.');
  }
  const safeListingUrl = sanitizeSafeExternalUrl(input.listingUrl);

  return {
    id: `opp-scout-${Date.now()}-${input.rowNumber}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title,
    address: input.address,
    city: scoredRow.matchedNodeName || input.suburbCity,
    province: scoredRow.province,
    propertyType: input.propertyType,
    source: input.source,
    openMarketValueZAR: input.openMarketValueZAR,
    purchasePrice: scoredRow.evalPriceZAR,
    builtInEquityZAR,
    builtInEquityPercent,
    amenityScorecard,
    estimatedRehabCost: input.estRehabCostZAR,
    monthlyRentalEstimate: scoredRow.monthlyRentZAR,
    monthlyLevies: scoredRow.monthlyLeviesZAR,
    monthlyRatesTaxes: scoredRow.monthlyRatesZAR,
    annualInsurance: scoredRow.annualInsuranceZAR,
    managementFeePercent: 8.0,
    agencyVatApplicable: true,
    vacancyRatePercent: scoredRow.vacancyRatePercent,
    targetExitPrice: input.openMarketValueZAR,
    exitCommissionPercent: scoredRow.exitCommissionPercent,
    holdingPeriodMonths: 6,
    strategy: options.strategy,
    monthlyBondPaymentZAR: scoredRow.metrics.monthlyBondPayment,
    monthlyMaintenanceReserveZAR: 800,
    monthlyPrepaidVendingFeeZAR: 150,
    monthlyOtherHoldingCostZAR: 950,
    monthlyHoldingCostZAR:
      scoredRow.monthlyLeviesZAR +
      scoredRow.monthlyRatesZAR +
      Math.round(scoredRow.annualInsuranceZAR / 12) +
      scoredRow.metrics.monthlyBondPayment +
      950,
    isVatInclusiveDeveloperSale: scoredRow.isVatInclusiveDeveloperSale,
    loanToValuePercent: scoredRow.ltvPercent,
    bondLTV: scoredRow.ltvPercent,
    depositZAR: scoredRow.depositZAR,
    interestRatePercent: scoredRow.interestRatePercent,
    loanTermYears: 20,
    bondTermYears: 20,
    annualCapitalGrowthPercent: 5.0,
    annualRentalEscalationPercent: 6.0,
    annualExpenseInflationPercent: 6.0,
    auctioneerCommissionZAR: scoredRow.auctionCommissionZAR,
    municipalArrearsZAR: scoredRow.effectiveArrearsZAR,
    auctionReservePriceZAR:
      scoredRow.isAnyAuction && !scoredRow.effectiveIsNoReserve
        ? scoredRow.evalPriceZAR
        : undefined,
    isNoReserveAuction: scoredRow.isAnyAuction
      ? scoredRow.effectiveIsNoReserve
      : undefined,
    sheriffVatRegistered: isSheriff ? options.sheriffVatRegistered : undefined,
    privateAuctionCommissionPercent: isPrivateAuction ? 10 : undefined,
    useUnknownArrearsBuffer: scoredRow.isDistressed
      ? scoredRow.arrearsSource === 'assumed_10pct'
      : undefined,
    sheriffOffice: scoredRow.isAnyAuction ? input.sheriffOffice : undefined,
    auctionDate: scoredRow.isAnyAuction ? input.auctionDate : undefined,
    driveVault: safeListingUrl
      ? { masterFolderUrl: safeListingUrl }
      : undefined,
    costs: scoredRow.costs,
    grossYield: scoredRow.metrics.grossYield,
    capRate: scoredRow.metrics.capRate,
    netRoi: scoredRow.metrics.netRoi,
    monthlyCashFlow: scoredRow.metrics.monthlyCashFlow,
    initialCapitalRequired: scoredRow.metrics.initialCapitalRequired,
    projectedFlipNetProfit: scoredRow.metrics.projectedFlipNetProfit,
    projectedFlipRoi: scoredRow.metrics.projectedFlipRoi,
    status: 'Screening',
    notes: notesParts.length > 0 ? notesParts.join(' | ') : undefined,
    createdAt: new Date().toISOString().split('T')[0],
  };
}

export function buildAnalyzerDraftPatchFromBatchRow(
  scoredRow: ScoredBatchDealRow,
  options: {
    strategy: BatchScoutStrategy;
    sheriffVatRegistered: boolean;
  }
): Partial<AnalyzerDraft> {
  const { input } = scoredRow;
  const isSheriff = input.source === 'Sheriff Auction';
  const isPrivateAuction = input.source === 'High-Street Auction';
  const safeListingUrl = sanitizeSafeExternalUrl(input.listingUrl);
  const rawNotes = input.notes?.trim() ?? '';
  const notes =
    safeListingUrl && !rawNotes.includes(safeListingUrl)
      ? rawNotes
        ? `${rawNotes}\nListing URL: ${safeListingUrl}`
        : `Listing URL: ${safeListingUrl}`
      : rawNotes;

  return {
    ...EMPTY_ANALYZER_DRAFT,
    title: input.title,
    address: input.address,
    city: scoredRow.matchedNodeName || input.suburbCity,
    province: scoredRow.province,
    propertyType: input.propertyType,
    agmDate: undefined,
    numberOfUnits: 1,
    floorAreaSqm: 0,
    source: input.source,
    strategy: options.strategy,
    openMarketValue: input.openMarketValueZAR,
    purchasePrice: scoredRow.evalPriceZAR,
    rehabCost: input.estRehabCostZAR,
    monthlyRent: scoredRow.monthlyRentZAR,
    monthlyLevies: scoredRow.monthlyLeviesZAR,
    monthlyRates: scoredRow.monthlyRatesZAR,
    annualInsurance: scoredRow.annualInsuranceZAR,
    targetExitPrice: input.openMarketValueZAR,
    holdingPeriodMonths: 6,
    vacancyRatePercent: scoredRow.vacancyRatePercent,
    managementFeePercent: 8.0,
    agencyVatApplicable: true,
    monthlyMaintenanceReserveZAR: 800,
    monthlyPrepaidVendingFeeZAR: 150,
    monthlyCommunalServicesZAR: 0,
    tenantPlacementFeePercent: 0,
    annualSpvAdminAuditFeeZAR: 0,
    refinanceLtvPercent: 75,
    extraMonthlyPaymentZAR: 0,
    isVatInclusiveDeveloperSale: scoredRow.isVatInclusiveDeveloperSale,
    loanToValue: scoredRow.ltvPercent,
    depositZAR: scoredRow.depositZAR,
    auctioneerCommission: scoredRow.auctionCommissionZAR,
    municipalArrears: scoredRow.effectiveArrearsZAR,
    auctionReservePriceZAR:
      scoredRow.isAnyAuction && !scoredRow.effectiveIsNoReserve
        ? scoredRow.evalPriceZAR
        : undefined,
    isNoReserveAuction: scoredRow.isAnyAuction
      ? scoredRow.effectiveIsNoReserve
      : false,
    sheriffVatRegistered: isSheriff ? options.sheriffVatRegistered : true,
    privateAuctionCommissionPercent: isPrivateAuction ? 10 : 10,
    useUnknownArrearsBuffer: scoredRow.isDistressed
      ? scoredRow.arrearsSource === 'assumed_10pct'
      : false,
    sheriffOffice: scoredRow.isAnyAuction ? input.sheriffOffice : undefined,
    auctionDate: scoredRow.isAnyAuction ? input.auctionDate : undefined,
    auctionRegistrationFeeZAR: undefined,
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
    notes,
  };
}
