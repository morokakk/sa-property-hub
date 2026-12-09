import { DealStrategy, InvestorProfile } from '@/types';
import {
  InvestmentNode,
  findInvestmentNode,
  getEffectiveNodeBenchmarks,
} from '@/lib/constants/investmentNodes';
import {
  calculateDealMetrics,
  evaluateDealCriteria,
  OpportunityMetricsResult,
  BuyBoxEvaluationResult,
} from './propertyMetrics';

export type DealMetricsInputParams = Parameters<typeof calculateDealMetrics>[0];

export interface StrategyVerdictItem {
  strategy: DealStrategy;
  label: string;
  buyBox: BuyBoxEvaluationResult;
  score: number; // 0 to 100
  isNodeRecommended: boolean;
  primaryKpiLabel: string;
  primaryKpiValue: string;
  secondaryKpiLabel: string;
  secondaryKpiValue: string;
  verdictBadge: 'Optimal Fit' | 'Meets Buy-Box' | 'Partial Match' | 'Underperforms';
  summary: string;
}

export interface ThreeStrategyMatrixResult {
  strategies: Partial<Record<DealStrategy, StrategyVerdictItem>> &
    Record<'Rental' | 'Flip' | 'BRRRR', StrategyVerdictItem>;
  orderedStrategies: StrategyVerdictItem[];
  recommendedStrategy: DealStrategy;
  recommendationReason: string;
  metrics: OpportunityMetricsResult;
}

export interface HurdleDiffSummary {
  beforePassed: number;
  afterPassed: number;
  totalHurdles: number;
  fixedLabels: string[];
  newlyBrokenLabels: string[];
}

export interface DealRepairLever {
  id: 'price' | 'rent' | 'ltv' | 'exitPrice' | 'bondTerm' | 'capex' | 'strategySwitch';
  label: string;
  currentValueLabel: string;
  targetValueLabel: string;
  deltaLabel: string;
  description: string;
  fixesAllHurdles: boolean;
  targetPriceZAR?: number;
  targetMonthlyRentZAR?: number;
  targetLtvPercent?: number;
  targetSeniorDebtLtcPercent?: number;
  targetDepositZAR?: number;
  targetExitPriceZAR?: number;
  targetBondTermYears?: number;
  targetCapexZAR?: number;
  targetHardCostPerSqmZAR?: number;
  targetStrategy?: DealStrategy;
  hurdleDiff?: HurdleDiffSummary;
  realismTag?: 'realistic' | 'stretch' | 'neutral';
  realismLabel?: string;
}

export interface FailedHurdleDetail {
  key: string;
  label: string;
  actualLabel: string;
  targetLabel: string;
  gapLabel: string;
}

export interface DealRepairPrescription {
  strategy: DealStrategy;
  meetsBuyBox: boolean;
  passedCount: number;
  totalCount: number;
  failedHurdles: FailedHurdleDetail[];
  levers: DealRepairLever[];
  stressBufferBps?: number;
  effectiveRatePercent?: number;
}

const CRITERION_LABELS: Record<string, string> = {
  minNetYield: 'Net Yield',
  minMonthlyCashflow: 'Cashflow',
  minNetRoi: 'CoC ROI',
  minDscr: 'DSCR',
  maxDay1Cash: 'Max Day-1 Cash',
  minFlipRoi: 'Flip ROI',
  flipDelaySurvival: '3-Mo Delay',
  brrrrPostRefiCashflow: 'Post-Refi Cashflow',
  brrrrPostRefiDscr: 'Post-Refi DSCR',
  brrrrTrappedCash: 'Trapped Cash',
  minDevelopmentPoc: 'POC %',
  minDevelopmentYoc: 'BTR YoC %',
  maxDebtWipeoutUnits: 'Debt Wipeout',
};

function formatCompactZAR(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}R ${abs.toLocaleString('en-ZA')}`;
}

function resolveNode(nodeOrCity?: InvestmentNode | string): InvestmentNode | undefined {
  if (!nodeOrCity) return undefined;
  return typeof nodeOrCity === 'string' ? findInvestmentNode(nodeOrCity) : nodeOrCity;
}

function buildHurdleDiff(
  beforeEval: BuyBoxEvaluationResult,
  afterEval: BuyBoxEvaluationResult
): HurdleDiffSummary {
  const fixedLabels: string[] = [];
  const newlyBrokenLabels: string[] = [];

  for (const key of Object.keys(beforeEval.criteriaMap)) {
    const beforePass = Boolean(beforeEval.criteriaMap[key]);
    const afterPass = Boolean(afterEval.criteriaMap[key]);
    const label = CRITERION_LABELS[key] ?? key;
    if (!beforePass && afterPass) {
      fixedLabels.push(label);
    } else if (beforePass && !afterPass) {
      newlyBrokenLabels.push(label);
    }
  }

  return {
    beforePassed: beforeEval.passedCount,
    afterPassed: afterEval.passedCount,
    totalHurdles: afterEval.totalCount,
    fixedLabels,
    newlyBrokenLabels,
  };
}

function evaluateRentRealism(
  candidateRent: number,
  valuationBasis: number,
  node?: InvestmentNode,
  customBenchmarks?: InvestorProfile['customNodeBenchmarks']
): { realismTag: DealRepairLever['realismTag']; realismLabel?: string } {
  const effective = node ? getEffectiveNodeBenchmarks(node, customBenchmarks) : null;
  if (!effective || valuationBasis <= 0) {
    return { realismTag: 'neutral' };
  }
  const impliedGrossYield = ((candidateRent * 12) / valuationBasis) * 100;
  if (impliedGrossYield > effective.grossYieldRangePercent[1]) {
    return {
      realismTag: 'stretch',
      realismLabel: `Above Node Ceiling (${impliedGrossYield.toFixed(1)}% vs ${effective.grossYieldRangePercent[1]}% max)`,
    };
  }
  return {
    realismTag: 'realistic',
    realismLabel: 'Market Realistic',
  };
}

function evaluateExitRealism(
  candidateExit: number,
  referenceValuation: number
): { realismTag: DealRepairLever['realismTag']; realismLabel?: string } {
  if (referenceValuation <= 0) {
    return { realismTag: 'neutral' };
  }
  if (candidateExit > referenceValuation * 1.15) {
    const pctOver = Math.round(((candidateExit - referenceValuation) / referenceValuation) * 100);
    return {
      realismTag: 'stretch',
      realismLabel: `Above Market Ceiling (+${pctOver}%)`,
    };
  }
  return {
    realismTag: 'realistic',
    realismLabel: 'Market Realistic',
  };
}

/**
 * Evaluates a deal simultaneously across Rental, Flip, and BRRRR strategies (plus Development when applicable),
 * ranking each objectively against InvestorProfile Buy-Box hurdles and regional InvestmentNode profile.
 */
export function evaluateThreeStrategyMatrix(
  params: DealMetricsInputParams,
  profile: Partial<InvestorProfile> & { liquidCapitalReserveZAR?: number } = {},
  nodeOrCity?: InvestmentNode | string
): ThreeStrategyMatrixResult {
  const node = resolveNode(nodeOrCity);

  // Skip throwaway computation when params.costs is supplied
  const exactMetrics = params.costs
    ? calculateDealMetrics(params)
    : calculateDealMetrics({
        ...params,
        costs: undefined,
        recomputeBondRegFromDeposit: true,
      });

  // When Development strategy is active, a traditional Rental/Flip/BRRRR on raw land cannot earn the
  // multi-unit completed scheme rent or GDV without spending the full Hard + Soft + Contingency build cost.
  const singleFacilityMetrics =
    params.strategy === 'Development'
      ? calculateDealMetrics({
          ...params,
          strategy: 'Rental',
          estimatedRehabCost:
            exactMetrics.devHardBuildCostZAR +
            exactMetrics.devSoftCostsZAR +
            exactMetrics.devContingencyZAR,
        })
      : exactMetrics;

  const minFlipRoi = profile.minFlipRoiPercent ?? 18.0;
  const minDevPoc = profile.minDevPocPercent ?? profile.minDevelopmentPocPercent ?? 20.0;
  const maxDay1Cash = profile.maxDay1CashZAR ?? 500_000;
  const includeDevelopment =
    params.strategy === 'Development' || (params.numberOfUnits ?? 1) >= 2;

  // 1. Rental Evaluation
  const rentalBuyBox = evaluateDealCriteria(singleFacilityMetrics, profile, 'Rental');
  const rentalNodeMatch = node ? node.recommendedStrategies.includes('Rental') : true;
  let rentalScore = Math.round((rentalBuyBox.passedCount / Math.max(1, rentalBuyBox.totalCount)) * 70);
  if (rentalNodeMatch) rentalScore += 15;
  if (singleFacilityMetrics.monthlyCashFlow > 0) rentalScore += Math.min(10, Math.round(singleFacilityMetrics.netRoi / 2));
  if ((singleFacilityMetrics.dscr ?? 1.5) >= (profile.minDscr ?? 1.2)) rentalScore += 5;
  rentalScore = Math.max(0, Math.min(100, rentalScore));

  // 2. Flip Evaluation
  const flipBuyBox = evaluateDealCriteria(singleFacilityMetrics, profile, 'Flip');
  const flipNodeMatch = node ? node.recommendedStrategies.includes('Flip') : true;
  let flipScore = Math.round((flipBuyBox.passedCount / Math.max(1, flipBuyBox.totalCount)) * 70);
  if (flipNodeMatch) flipScore += 15;
  if (singleFacilityMetrics.projectedFlipNetProfit > 0) {
    flipScore += Math.min(15, Math.round((singleFacilityMetrics.projectedFlipRoi / Math.max(1, minFlipRoi)) * 10));
  }
  flipScore = Math.max(0, Math.min(100, flipScore));

  // 3. BRRRR Evaluation (dedicated 4-hurdle post-refi Buy-Box)
  const baseBrrrrBuyBox = evaluateDealCriteria(singleFacilityMetrics, profile, 'BRRRR');
  const brrrrNodeMatch = node ? node.recommendedStrategies.includes('BRRRR') : true;
  const postRefiCashflowPositive = singleFacilityMetrics.brrrrPostRefiCashflowZAR >= 0;
  const capitalRecycledWell = singleFacilityMetrics.brrrrCashLeftInDealZAR <= maxDay1Cash;
  let brrrrScore = Math.round((baseBrrrrBuyBox.passedCount / Math.max(1, baseBrrrrBuyBox.totalCount)) * 60);
  if (brrrrNodeMatch) brrrrScore += 15;
  if (postRefiCashflowPositive) brrrrScore += 12;
  if (capitalRecycledWell) brrrrScore += 8;
  if (singleFacilityMetrics.brrrrCashLeftInDealZAR === 0) brrrrScore += 5;
  brrrrScore = Math.max(0, Math.min(100, brrrrScore));

  const buildVerdictBadge = (
    meets: boolean,
    passed: number,
    total: number,
    isBest: boolean
  ): StrategyVerdictItem['verdictBadge'] => {
    if (meets && isBest) return 'Optimal Fit';
    if (meets) return 'Meets Buy-Box';
    if (passed >= Math.ceil(total * 0.6)) return 'Partial Match';
    return 'Underperforms';
  };

  const rawScores: Array<{ strategy: DealStrategy; score: number; meets: boolean }> = [
    { strategy: 'Rental', score: rentalScore, meets: rentalBuyBox.meetsBuyBox },
    { strategy: 'Flip', score: flipScore, meets: flipBuyBox.meetsBuyBox },
    { strategy: 'BRRRR', score: brrrrScore, meets: baseBrrrrBuyBox.meetsBuyBox },
  ];

  // 4. Development Evaluation (included when strategy === 'Development' or numberOfUnits >= 2)
  let devBuyBox: BuyBoxEvaluationResult | null = null;
  let devScore = 0;
  let devNodeMatch = true;
  if (includeDevelopment) {
    devBuyBox = evaluateDealCriteria(exactMetrics, profile, 'Development');
    devNodeMatch = node
      ? node.recommendedStrategies.includes('Development') ||
        node.recommendedStrategies.includes('Flip') ||
        node.recommendedStrategies.includes('BRRRR') ||
        node.benchmarks.typicalCapitalGrowthPercent >= 5.5
      : true;
    const devPoc = exactMetrics.devPocPercent ?? 0;
    const devProfit = exactMetrics.devNetProfitBeforeTaxZAR ?? 0;
    devScore = Math.round((devBuyBox.passedCount / Math.max(1, devBuyBox.totalCount)) * 70);
    if (devProfit > 0) {
      devScore += Math.min(20, Math.round((devPoc / Math.max(1, minDevPoc)) * 15));
    }
    if (exactMetrics.devIsSection13SexEligible) devScore += 10;
    devScore = Math.max(0, Math.min(100, devScore));
    rawScores.push({ strategy: 'Development', score: devScore, meets: devBuyBox.meetsBuyBox });
  }

  // Objective ranking: passing Buy-Box beats partial, then highest score
  rawScores.sort((a, b) => {
    if (a.meets !== b.meets) return a.meets ? -1 : 1;
    return b.score - a.score;
  });

  const recommendedStrategy = rawScores[0].strategy;

  const strategies: ThreeStrategyMatrixResult['strategies'] = {
    Rental: {
      strategy: 'Rental',
      label: 'Buy & Hold Rental',
      buyBox: rentalBuyBox,
      score: rentalScore,
      isNodeRecommended: rentalNodeMatch,
      primaryKpiLabel: 'Net Cashflow / CoC',
      primaryKpiValue: `${formatCompactZAR(singleFacilityMetrics.monthlyCashFlow)}/mo (${singleFacilityMetrics.netRoi.toFixed(1)}%)`,
      secondaryKpiLabel: 'Net Yield / DSCR',
      secondaryKpiValue: `${singleFacilityMetrics.capRate.toFixed(1)}% • ${singleFacilityMetrics.dscr === null ? 'Cash' : `${singleFacilityMetrics.dscr.toFixed(2)}x`}`,
      verdictBadge: buildVerdictBadge(
        rentalBuyBox.meetsBuyBox,
        rentalBuyBox.passedCount,
        rentalBuyBox.totalCount,
        recommendedStrategy === 'Rental'
      ),
      summary: rentalBuyBox.meetsBuyBox
        ? `Passes all ${rentalBuyBox.totalCount} rental hurdles with ${formatCompactZAR(singleFacilityMetrics.monthlyCashFlow)}/mo cashflow.`
        : `Meets ${rentalBuyBox.passedCount}/${rentalBuyBox.totalCount} hurdles (${singleFacilityMetrics.capRate.toFixed(1)}% Cap Rate).`,
    },
    Flip: {
      strategy: 'Flip',
      label: 'Buy & Flip',
      buyBox: flipBuyBox,
      score: flipScore,
      isNodeRecommended: flipNodeMatch,
      primaryKpiLabel: 'Net Flip Profit',
      primaryKpiValue: formatCompactZAR(singleFacilityMetrics.projectedFlipNetProfit),
      secondaryKpiLabel: 'Flip ROI (Ann.)',
      secondaryKpiValue: `${singleFacilityMetrics.projectedFlipRoi.toFixed(1)}% (${singleFacilityMetrics.annualizedFlipRoi.toFixed(1)}%/yr)`,
      verdictBadge: buildVerdictBadge(
        flipBuyBox.meetsBuyBox,
        flipBuyBox.passedCount,
        flipBuyBox.totalCount,
        recommendedStrategy === 'Flip'
      ),
      summary: flipBuyBox.meetsBuyBox
        ? `Exceeds ${minFlipRoi}% Flip ROI hurdle with ${formatCompactZAR(singleFacilityMetrics.projectedFlipNetProfit)} net profit.`
        : `Projected Flip ROI of ${singleFacilityMetrics.projectedFlipRoi.toFixed(1)}% vs ${minFlipRoi}% target.`,
    },
    BRRRR: {
      strategy: 'BRRRR',
      label: 'Hybrid BRRRR',
      buyBox: baseBrrrrBuyBox,
      score: brrrrScore,
      isNodeRecommended: brrrrNodeMatch,
      primaryKpiLabel: 'Post-Refi Cashflow',
      primaryKpiValue: `${formatCompactZAR(singleFacilityMetrics.brrrrPostRefiCashflowZAR)}/mo`,
      secondaryKpiLabel: 'Cash Left in Deal',
      secondaryKpiValue:
        singleFacilityMetrics.brrrrCashLeftInDealZAR === 0
          ? 'R 0 (100% Recycled)'
          : formatCompactZAR(singleFacilityMetrics.brrrrCashLeftInDealZAR),
      verdictBadge: buildVerdictBadge(
        baseBrrrrBuyBox.meetsBuyBox,
        baseBrrrrBuyBox.passedCount,
        baseBrrrrBuyBox.totalCount,
        recommendedStrategy === 'BRRRR'
      ),
      summary:
        singleFacilityMetrics.brrrrCashLeftInDealZAR === 0
          ? `100% capital recycled on refi with ${formatCompactZAR(singleFacilityMetrics.brrrrPostRefiCashflowZAR)}/mo post-refi flow.`
          : `Leaves ${formatCompactZAR(singleFacilityMetrics.brrrrCashLeftInDealZAR)} in deal post-refi (${singleFacilityMetrics.brrrrCapitalRecycledPercent.toFixed(0)}% recycled).`,
    },
  };

  if (includeDevelopment && devBuyBox) {
    const devProfit = exactMetrics.devNetProfitBeforeTaxZAR ?? 0;
    const devPoc = exactMetrics.devPocPercent ?? 0;
    const devTdc = exactMetrics.devTdcZAR ?? 0;
    strategies.Development = {
      strategy: 'Development',
      label: 'Development',
      buyBox: devBuyBox,
      score: devScore,
      isNodeRecommended: devNodeMatch,
      primaryKpiLabel: 'Net Dev Profit / POC',
      primaryKpiValue: `${formatCompactZAR(devProfit)} (${devPoc.toFixed(1)}%)`,
      secondaryKpiLabel: 'Total TDC / Scale',
      secondaryKpiValue: `${formatCompactZAR(devTdc)} • ${params.numberOfUnits ?? 1}u`,
      verdictBadge: buildVerdictBadge(
        devBuyBox.meetsBuyBox,
        devBuyBox.passedCount,
        devBuyBox.totalCount,
        recommendedStrategy === 'Development'
      ),
      summary: devBuyBox.meetsBuyBox
        ? `Exceeds ${minDevPoc}% POC hurdle with ${formatCompactZAR(devProfit)} pre-tax development profit.`
        : `Projected POC of ${devPoc.toFixed(1)}% vs ${minDevPoc}% target (${formatCompactZAR(devTdc)} TDC).`,
    };
  }

  const orderedStrategies = rawScores
    .map((r) => strategies[r.strategy])
    .filter((item): item is StrategyVerdictItem => Boolean(item));

  let recommendationReason = '';
  if (recommendedStrategy === 'Rental') {
    recommendationReason = `Buy & Hold Rental scores highest (${rentalScore}/100) with ${rentalBuyBox.passedCount}/${rentalBuyBox.totalCount} Buy-Box hurdles met and ${exactMetrics.fiveYearIrrPercent.toFixed(1)}% 5-Yr IRR.`;
  } else if (recommendedStrategy === 'Flip') {
    recommendationReason = `Buy & Flip scores highest (${flipScore}/100), unlocking ${formatCompactZAR(exactMetrics.projectedFlipNetProfit)} net profit (${exactMetrics.projectedFlipRoi.toFixed(1)}% ROI) over ${params.holdingPeriodMonths ?? 6} months.`;
  } else if (recommendedStrategy === 'Development') {
    recommendationReason = `Ground-Up / Subdivision Development scores highest (${devScore}/100), generating ${formatCompactZAR(exactMetrics.devNetProfitBeforeTaxZAR ?? 0)} net profit (${(exactMetrics.devPocPercent ?? 0).toFixed(1)}% POC) on ${formatCompactZAR(exactMetrics.devTdcZAR ?? 0)} TDC.`;
  } else {
    recommendationReason = `Hybrid BRRRR scores highest (${brrrrScore}/100), extracting ${formatCompactZAR(exactMetrics.brrrrEquityExtractedZAR)} on refinance and leaving ${formatCompactZAR(exactMetrics.brrrrCashLeftInDealZAR)} trapped.`;
  }

  return {
    strategies,
    orderedStrategies,
    recommendedStrategy,
    recommendationReason,
    metrics: exactMetrics,
  };
}

/**
 * Helper to run calculateDealMetrics cleanly with modified purchasePrice / LTV / rent / exitPrice
 * while recomputing acquisition costs (transfer duty, conveyancing, bond registration) accurately.
 */
function simulateModifiedDeal(
  baseParams: DealMetricsInputParams,
  overrides: Partial<DealMetricsInputParams>
): OpportunityMetricsResult {
  const merged: DealMetricsInputParams = {
    ...baseParams,
    ...overrides,
    costs: undefined,
  };
  return calculateDealMetrics(merged);
}

/**
 * Solves exact, deterministic Deal-Repair Levers when a deal fails one or more Buy-Box hurdles.
 * Enforces Guardrail #1: Exact net-to-gross math on the "Apply Target Rent" solver accounting for
 * vacancyRatePercent, managementFeePercent, tenantPlacementFeePercent, and 15% VAT multiplier,
 * verified directly against calculateDealMetrics + evaluateDealCriteria.
 */
export function solveDealRepairLevers(
  params: DealMetricsInputParams,
  profile: Partial<InvestorProfile> & { liquidCapitalReserveZAR?: number } = {},
  strategy: DealStrategy = params.strategy ?? 'Rental',
  nodeOrCity?: InvestmentNode | string,
  options?: {
    precomputedMatrix?: ThreeStrategyMatrixResult;
    stressBufferBps?: number;
  }
): DealRepairPrescription {
  const node = resolveNode(nodeOrCity);
  const stressBps =
    options?.stressBufferBps &&
    options.stressBufferBps > 0 &&
    (strategy === 'Rental' || strategy === 'BRRRR')
      ? options.stressBufferBps
      : 0;
  const baseInterestRate = params.interestRatePercent ?? 11.75;
  const effectiveRatePercent = Number((baseInterestRate + stressBps / 100).toFixed(4));
  const workingParams: DealMetricsInputParams =
    stressBps > 0 ? { ...params, interestRatePercent: effectiveRatePercent } : params;

  const currentMetrics = workingParams.costs
    ? calculateDealMetrics(workingParams)
    : simulateModifiedDeal(workingParams, {});
  const currentBuyBox = evaluateDealCriteria(currentMetrics, profile, strategy);

  const minNetYield = profile.minNetYieldPercent ?? 8.0;
  const minMonthlyCashflow = profile.minMonthlyCashflowZAR ?? 1500;
  const minNetRoi = profile.minNetRoiPercent ?? 8.0;
  const minFlipRoi = profile.minFlipRoiPercent ?? 18.0;
  const minDevPoc = profile.minDevPocPercent ?? profile.minDevelopmentPocPercent ?? 20.0;
  const minDevYoc = profile.minDevYocPercent ?? profile.minNetYieldPercent ?? 12.0;
  const maxDay1Cash = profile.maxDay1CashZAR ?? 500_000;
  const effectiveDevEquityCap =
    profile.liquidCapitalReserveZAR !== undefined && profile.liquidCapitalReserveZAR > 0
      ? profile.liquidCapitalReserveZAR
      : maxDay1Cash;
  const minDscr = profile.minDscr ?? 1.2;

  const failedHurdles: FailedHurdleDetail[] = [];

  if (strategy === 'Flip') {
    if (!currentBuyBox.criteriaMap['minFlipRoi']) {
      failedHurdles.push({
        key: 'minFlipRoi',
        label: 'Flip ROI Hurdle',
        actualLabel: `${currentMetrics.projectedFlipRoi.toFixed(1)}%`,
        targetLabel: `≥ ${minFlipRoi.toFixed(1)}%`,
        gapLabel: `${(currentMetrics.projectedFlipRoi - minFlipRoi).toFixed(1)}%`,
      });
    }
    if (!currentBuyBox.criteriaMap['maxDay1Cash']) {
      failedHurdles.push({
        key: 'maxDay1Cash',
        label: 'Max Day-1 Cash',
        actualLabel: formatCompactZAR(currentMetrics.initialCapitalRequired),
        targetLabel: `≤ ${formatCompactZAR(maxDay1Cash)}`,
        gapLabel: `+${formatCompactZAR(currentMetrics.initialCapitalRequired - maxDay1Cash)} over`,
      });
    }
    if (!currentBuyBox.criteriaMap['flipDelaySurvival']) {
      const postDelayProfit =
        currentMetrics.projectedFlipNetProfit - 3 * Math.max(0, currentMetrics.monthlyHoldingBurnZAR);
      failedHurdles.push({
        key: 'flipDelaySurvival',
        label: '+3-Mo Delay Survival',
        actualLabel: formatCompactZAR(postDelayProfit),
        targetLabel: '> R 0',
        gapLabel: `${formatCompactZAR(postDelayProfit)} after 3m burn`,
      });
    }
  } else if (strategy === 'BRRRR') {
    if (!currentBuyBox.criteriaMap['brrrrPostRefiCashflow']) {
      failedHurdles.push({
        key: 'brrrrPostRefiCashflow',
        label: 'Post-Refi Cashflow',
        actualLabel: `${formatCompactZAR(currentMetrics.brrrrPostRefiCashflowZAR)}/mo`,
        targetLabel: `≥ ${formatCompactZAR(minMonthlyCashflow)}/mo`,
        gapLabel: `${formatCompactZAR(currentMetrics.brrrrPostRefiCashflowZAR - minMonthlyCashflow)}/mo`,
      });
    }
    if (!currentBuyBox.criteriaMap['brrrrPostRefiDscr']) {
      failedHurdles.push({
        key: 'brrrrPostRefiDscr',
        label: 'Post-Refi DSCR',
        actualLabel: `${(currentMetrics.brrrrPostRefiDscr ?? 0).toFixed(2)}x`,
        targetLabel: `≥ ${minDscr.toFixed(2)}x`,
        gapLabel: `${((currentMetrics.brrrrPostRefiDscr ?? 0) - minDscr).toFixed(2)}x`,
      });
    }
    if (!currentBuyBox.criteriaMap['brrrrTrappedCash']) {
      const trappedCap =
        currentMetrics.brrrrAllInOutlayZAR > 0
          ? Math.min(maxDay1Cash, Math.round(currentMetrics.brrrrAllInOutlayZAR * 0.25))
          : maxDay1Cash;
      failedHurdles.push({
        key: 'brrrrTrappedCash',
        label: 'Trapped Equity Post-Refi',
        actualLabel: formatCompactZAR(currentMetrics.brrrrCashLeftInDealZAR),
        targetLabel: `≤ ${formatCompactZAR(trappedCap)}`,
        gapLabel: `+${formatCompactZAR(currentMetrics.brrrrCashLeftInDealZAR - trappedCap)} trapped`,
      });
    }
    if (!currentBuyBox.criteriaMap['maxDay1Cash']) {
      failedHurdles.push({
        key: 'maxDay1Cash',
        label: 'Max Day-1 Cash',
        actualLabel: formatCompactZAR(currentMetrics.initialCapitalRequired),
        targetLabel: `≤ ${formatCompactZAR(maxDay1Cash)}`,
        gapLabel: `+${formatCompactZAR(currentMetrics.initialCapitalRequired - maxDay1Cash)} over`,
      });
    }
  } else if (strategy === 'Development') {
    const devPoc = currentMetrics.devPocPercent ?? 0;
    const devYoc = currentMetrics.devYieldOnCostPercent ?? 0;
    const devEq = currentMetrics.devEquityRequiredZAR ?? currentMetrics.initialCapitalRequired;
    const plannedUnits = Math.max(1, currentMetrics.devUnitsTotalCount ?? workingParams.numberOfUnits ?? 6);
    const maxWipeoutUnits = currentMetrics.devMaxDebtWipeoutUnits ?? Math.ceil(plannedUnits * 0.65);
    const wipeoutUnits = currentMetrics.devUnitsRequiredForDebtWipeout ?? 0;

    if (!currentBuyBox.criteriaMap['minDevelopmentPoc']) {
      failedHurdles.push({
        key: 'minDevelopmentPoc',
        label: 'Profit on Cost (POC %)',
        actualLabel: `${devPoc.toFixed(1)}%`,
        targetLabel: `≥ ${minDevPoc.toFixed(1)}%`,
        gapLabel: `${(devPoc - minDevPoc).toFixed(1)}%`,
      });
    }
    if (currentBuyBox.criteriaMap['minDevelopmentYoc'] === false) {
      failedHurdles.push({
        key: 'minDevelopmentYoc',
        label: 'Yield on Cost (BTR YoC %)',
        actualLabel: `${devYoc.toFixed(1)}%`,
        targetLabel: `≥ ${minDevYoc.toFixed(1)}%`,
        gapLabel: `${(devYoc - minDevYoc).toFixed(1)}%`,
      });
    }
    if (!currentBuyBox.criteriaMap['maxDebtWipeoutUnits']) {
      failedHurdles.push({
        key: 'maxDebtWipeoutUnits',
        label: 'Debt Wipeout Breakeven',
        actualLabel: `${wipeoutUnits}/${plannedUnits} units`,
        targetLabel: `≤ ${maxWipeoutUnits} units (65%)`,
        gapLabel: `+${wipeoutUnits - maxWipeoutUnits} units over`,
      });
    }
    if (!currentBuyBox.criteriaMap['maxDay1Cash']) {
      failedHurdles.push({
        key: 'maxDay1Cash',
        label: 'Developer Equity vs War Chest',
        actualLabel: formatCompactZAR(devEq),
        targetLabel: `≤ ${formatCompactZAR(effectiveDevEquityCap)}`,
        gapLabel: `Reserve Shortfall: -${formatCompactZAR(devEq - effectiveDevEquityCap)}`,
      });
    }
  } else {
    if (!currentBuyBox.criteriaMap['minNetYield']) {
      failedHurdles.push({
        key: 'minNetYield',
        label: 'Cap Rate (Net Yield)',
        actualLabel: `${currentMetrics.capRate.toFixed(2)}%`,
        targetLabel: `≥ ${minNetYield.toFixed(1)}%`,
        gapLabel: `${(currentMetrics.capRate - minNetYield).toFixed(2)}%`,
      });
    }
    if (!currentBuyBox.criteriaMap['minMonthlyCashflow']) {
      failedHurdles.push({
        key: 'minMonthlyCashflow',
        label: 'Monthly Net Cashflow',
        actualLabel: `${formatCompactZAR(currentMetrics.monthlyCashFlow)}/mo`,
        targetLabel: `≥ ${formatCompactZAR(minMonthlyCashflow)}/mo`,
        gapLabel: `${formatCompactZAR(currentMetrics.monthlyCashFlow - minMonthlyCashflow)}/mo`,
      });
    }
    if (!currentBuyBox.criteriaMap['minNetRoi']) {
      failedHurdles.push({
        key: 'minNetRoi',
        label: 'Cash-on-Cash ROI (Yr 1)',
        actualLabel: `${currentMetrics.netRoi.toFixed(2)}%`,
        targetLabel: `≥ ${minNetRoi.toFixed(1)}%`,
        gapLabel: `${(currentMetrics.netRoi - minNetRoi).toFixed(2)}%`,
      });
    }
    if (!currentBuyBox.criteriaMap['minDscr']) {
      failedHurdles.push({
        key: 'minDscr',
        label: 'Debt Coverage (DSCR)',
        actualLabel: `${(currentMetrics.dscr ?? 0).toFixed(2)}x`,
        targetLabel: `≥ ${minDscr.toFixed(2)}x`,
        gapLabel: `${((currentMetrics.dscr ?? 0) - minDscr).toFixed(2)}x`,
      });
    }
    if (!currentBuyBox.criteriaMap['maxDay1Cash']) {
      failedHurdles.push({
        key: 'maxDay1Cash',
        label: 'Max Day-1 Cash',
        actualLabel: formatCompactZAR(currentMetrics.initialCapitalRequired),
        targetLabel: `≤ ${formatCompactZAR(maxDay1Cash)}`,
        gapLabel: `+${formatCompactZAR(currentMetrics.initialCapitalRequired - maxDay1Cash)} over`,
      });
    }
  }

  if (currentBuyBox.meetsBuyBox) {
    return {
      strategy,
      meetsBuyBox: true,
      passedCount: currentBuyBox.passedCount,
      totalCount: currentBuyBox.totalCount,
      failedHurdles: [],
      levers: [],
      stressBufferBps: stressBps,
      effectiveRatePercent,
    };
  }

  const levers: DealRepairLever[] = [];
  const effectiveLtv =
    workingParams.bondLTV !== undefined ? workingParams.bondLTV : workingParams.loanToValuePercent;
  const valuationRef =
    workingParams.openMarketValueZAR && workingParams.openMarketValueZAR > 0
      ? workingParams.openMarketValueZAR
      : workingParams.purchasePrice;

  const evalWithParams = (overrides: Partial<DealMetricsInputParams>) => {
    const simMetrics = workingParams.costs
      ? calculateDealMetrics({ ...workingParams, ...overrides })
      : simulateModifiedDeal(workingParams, overrides);
    return evaluateDealCriteria(simMetrics, profile, strategy);
  };

  // ============================================================================
  // LEVER 1: Exact Net-to-Gross Target Monthly Rent Solver (Binary Search)
  // ============================================================================
  if (strategy === 'Rental' || strategy === 'BRRRR') {
    const incomeHurdleFailed =
      strategy === 'BRRRR'
        ? !currentBuyBox.criteriaMap['brrrrPostRefiCashflow'] ||
          !currentBuyBox.criteriaMap['brrrrPostRefiDscr']
        : !currentBuyBox.criteriaMap['minNetYield'] ||
          !currentBuyBox.criteriaMap['minMonthlyCashflow'] ||
          !currentBuyBox.criteriaMap['minNetRoi'] ||
          !currentBuyBox.criteriaMap['minDscr'];

    if (incomeHurdleFailed) {
      const vacRate = (workingParams.vacancyRatePercent ?? 0) / 100;
      const vatMult = workingParams.agencyVatApplicable !== false ? 1.15 : 1.0;
      const mgmtRate = ((workingParams.managementFeePercent ?? 0) / 100) * vatMult;
      const placementRate = ((workingParams.tenantPlacementFeePercent ?? 0) / 100) * vatMult;
      const netRetentionFactor = 1 - vacRate - mgmtRate - placementRate;

      if (netRetentionFactor > 0.05) {
        let targetMonthlyNoi = 0;
        if (strategy === 'BRRRR') {
          const reqBrrrrCashflow = minMonthlyCashflow + currentMetrics.brrrrPostRefiBondPaymentZAR;
          const reqBrrrrDscr =
            currentMetrics.brrrrPostRefiBondPaymentZAR > 0
              ? minDscr * currentMetrics.brrrrPostRefiBondPaymentZAR
              : 0;
          targetMonthlyNoi = Math.max(reqBrrrrCashflow, reqBrrrrDscr);
        } else {
          const reqNoiForCashflow = minMonthlyCashflow + currentMetrics.monthlyBondPayment;
          const impliedTotalCost =
            currentMetrics.capRate > 0
              ? currentMetrics.annualNetOperatingIncome / (currentMetrics.capRate / 100)
              : workingParams.purchasePrice + workingParams.estimatedRehabCost;
          const reqNoiForYield = ((minNetYield / 100) * impliedTotalCost) / 12;
          const reqNoiForRoi =
            ((minNetRoi / 100) * currentMetrics.totalCashRequired) / 12 +
            currentMetrics.monthlyBondPayment;
          const reqNoiForDscr =
            currentMetrics.monthlyBondPayment > 0
              ? minDscr * currentMetrics.monthlyBondPayment
              : 0;
          targetMonthlyNoi = Math.max(reqNoiForCashflow, reqNoiForYield, reqNoiForRoi, reqNoiForDscr);
        }

        const noiDelta = Math.max(0, targetMonthlyNoi - currentMetrics.monthlyNOI);
        const analyticalGrossRent = workingParams.monthlyRentalEstimate + noiDelta / netRetentionFactor;

        const checkRentPassesIncome = (candRent: number) => {
          const simEval = evalWithParams({ monthlyRentalEstimate: candRent });
          const passes =
            strategy === 'BRRRR'
              ? Boolean(
                  simEval.criteriaMap['brrrrPostRefiCashflow'] &&
                    simEval.criteriaMap['brrrrPostRefiDscr']
                )
              : Boolean(
                  simEval.criteriaMap['minNetYield'] &&
                    simEval.criteriaMap['minMonthlyCashflow'] &&
                    simEval.criteriaMap['minNetRoi'] &&
                    simEval.criteriaMap['minDscr']
                );
          return { passes, simEval };
        };

        const lowStart = workingParams.monthlyRentalEstimate + 50;
        let high = Math.max(
          lowStart + 500,
          Math.ceil((analyticalGrossRent * 1.35) / 50) * 50
        );
        const maxSearchCeiling = Math.max(500_000, workingParams.monthlyRentalEstimate * 10);

        let foundUpper = false;
        while (high <= maxSearchCeiling) {
          if (checkRentPassesIncome(high).passes) {
            foundUpper = true;
            break;
          }
          high = Math.ceil((high * 2) / 50) * 50;
        }
        if (!foundUpper && checkRentPassesIncome(maxSearchCeiling).passes) {
          high = maxSearchCeiling;
          foundUpper = true;
        }

        if (foundUpper) {
          let low = lowStart;
          let solvedRent = high;
          let solvedEval: BuyBoxEvaluationResult = checkRentPassesIncome(high).simEval;

          while (low <= high) {
            const mid = Math.floor((low + high) / 2 / 50) * 50;
            const res = checkRentPassesIncome(mid);
            if (res.passes) {
              solvedRent = mid;
              solvedEval = res.simEval;
              high = mid - 50;
            } else {
              low = mid + 50;
            }
          }

          const rentDelta = solvedRent - workingParams.monthlyRentalEstimate;
          const realism = evaluateRentRealism(
            solvedRent,
            valuationRef,
            node,
            profile.customNodeBenchmarks
          );
          levers.push({
            id: 'rent',
            label: 'Target Gross Monthly Rent',
            currentValueLabel: `${formatCompactZAR(workingParams.monthlyRentalEstimate)}/mo`,
            targetValueLabel: `${formatCompactZAR(solvedRent)}/mo`,
            deltaLabel: `+${formatCompactZAR(rentDelta)}/mo (+${
              workingParams.monthlyRentalEstimate > 0
                ? Math.round((rentDelta / workingParams.monthlyRentalEstimate) * 100)
                : 100
            }%)`,
            description: `Accounts for ${workingParams.vacancyRatePercent ?? 0}% vacancy & ${workingParams.managementFeePercent ?? 0}%${workingParams.agencyVatApplicable !== false ? '+VAT' : ''} agency fees so ${
              strategy === 'BRRRR' ? 'Post-Refi Cashflow & DSCR' : 'Net Yield, Cashflow, CoC ROI & DSCR'
            } pass immediately.`,
            fixesAllHurdles: solvedEval.meetsBuyBox,
            targetMonthlyRentZAR: solvedRent,
            hurdleDiff: buildHurdleDiff(currentBuyBox, solvedEval),
            ...realism,
          });
        }
      }
    }
  }

  // ============================================================================
  // LEVER 2: Max Allowable Purchase Price / Land Bid Solver (All Strategies)
  // ============================================================================
  if (workingParams.purchasePrice > 100_000) {
    let low = 50_000;
    let high = workingParams.purchasePrice;
    let bestPrice: number | null = null;

    for (let iter = 0; iter < 30; iter++) {
      const mid = Math.floor((low + high) / 2 / 1000) * 1000;
      const midDeposit = Math.max(0, Math.round(mid * (1 - effectiveLtv / 100)));
      const simMetrics = simulateModifiedDeal(workingParams, {
        purchasePrice: mid,
        depositZAR: midDeposit,
        loanToValuePercent: effectiveLtv,
        bondLTV: effectiveLtv,
      });
      const simEval = evaluateDealCriteria(simMetrics, profile, strategy);
      if (simEval.meetsBuyBox) {
        bestPrice = mid;
        low = mid + 1000;
      } else {
        high = mid - 1000;
      }
    }

    if (bestPrice === null && strategy === 'Development') {
      let devLow = 50_000;
      let devHigh = workingParams.purchasePrice;
      for (let iter = 0; iter < 30; iter++) {
        const mid = Math.floor((devLow + devHigh) / 2 / 1000) * 1000;
        const midDeposit = Math.max(0, Math.round(mid * (1 - effectiveLtv / 100)));
        const simMetrics = simulateModifiedDeal(workingParams, {
          purchasePrice: mid,
          depositZAR: midDeposit,
          loanToValuePercent: effectiveLtv,
          bondLTV: effectiveLtv,
        });
        const simEval = evaluateDealCriteria(simMetrics, profile, 'Development');
        const pocAndWipeoutPass =
          simEval.criteriaMap['minDevelopmentPoc'] &&
          (simEval.criteriaMap['minDevelopmentYoc'] ?? true) &&
          simEval.criteriaMap['maxDebtWipeoutUnits'];
        if (pocAndWipeoutPass) {
          bestPrice = mid;
          devLow = mid + 1000;
        } else {
          devHigh = mid - 1000;
        }
      }
    }

    if (bestPrice !== null && bestPrice < workingParams.purchasePrice) {
      const finalDeposit = Math.max(0, Math.round(bestPrice * (1 - effectiveLtv / 100)));
      const verifyMetrics = simulateModifiedDeal(workingParams, {
        purchasePrice: bestPrice,
        depositZAR: finalDeposit,
        loanToValuePercent: effectiveLtv,
        bondLTV: effectiveLtv,
      });
      const verifyEval = evaluateDealCriteria(verifyMetrics, profile, strategy);
      if (
        verifyEval.meetsBuyBox ||
        (strategy === 'Development' && verifyEval.criteriaMap['minDevelopmentPoc'])
      ) {
        const discountZAR = workingParams.purchasePrice - bestPrice;
        const discountPct = Number(((discountZAR / workingParams.purchasePrice) * 100).toFixed(1));
        levers.push({
          id: 'price',
          label: strategy === 'Development' ? 'Max Allowable Land Bid' : 'Max Allowable Purchase Bid',
          currentValueLabel: formatCompactZAR(workingParams.purchasePrice),
          targetValueLabel: formatCompactZAR(bestPrice),
          deltaLabel: `-${formatCompactZAR(discountZAR)} (-${discountPct}%)`,
          description:
            strategy === 'Development'
              ? `Negotiating the raw land bid down to ${formatCompactZAR(bestPrice)} lowers TDC to ${formatCompactZAR(verifyMetrics.devTdcZAR)} (${verifyMetrics.devPocPercent.toFixed(1)}% POC) and reduces required developer equity to ${formatCompactZAR(verifyMetrics.devEquityRequiredZAR)}.`
              : `Negotiating the bid down to ${formatCompactZAR(bestPrice)} (at ${effectiveLtv}% LTV) recalibrates SARS transfer duty, bond size, and Day-1 cash to pass all ${verifyEval.totalCount}/${verifyEval.totalCount} hurdles.`,
          fixesAllHurdles: verifyEval.meetsBuyBox,
          targetPriceZAR: bestPrice,
          hurdleDiff: buildHurdleDiff(currentBuyBox, verifyEval),
        });
      }
    }
  }

  // ============================================================================
  // LEVER 3: Optimal LTV / Senior LTC Structure Solver (With Regression Guard)
  // ============================================================================
  if (strategy === 'Development' && !currentBuyBox.criteriaMap['maxDay1Cash']) {
    const currentLtc = workingParams.seniorDebtLtcPercent ?? 65;
    const candidateLtcs = [75, 80, 70];
    let targetLtc: number | null = null;
    for (const cand of candidateLtcs) {
      if (cand <= currentLtc) continue;
      const simMetrics = simulateModifiedDeal(workingParams, { seniorDebtLtcPercent: cand });
      const simEval = evaluateDealCriteria(simMetrics, profile, 'Development');
      if (simEval.criteriaMap['maxDay1Cash']) {
        targetLtc = cand;
        break;
      }
    }
    if (targetLtc === null && currentLtc < 75) {
      targetLtc = 75;
    } else if (targetLtc === null && currentLtc < 80) {
      targetLtc = 80;
    }

    if (targetLtc !== null) {
      const simMetrics = simulateModifiedDeal(workingParams, { seniorDebtLtcPercent: targetLtc });
      const simEval = evaluateDealCriteria(simMetrics, profile, 'Development');
      const curEq = currentMetrics.devEquityRequiredZAR;
      const nextEq = simMetrics.devEquityRequiredZAR;
      const eqSaved = Math.max(0, curEq - nextEq);
      levers.push({
        id: 'ltv',
        label: `Increase LTC to ${targetLtc}% (TUHF/DFI)`,
        currentValueLabel: `${currentLtc}% LTC (${formatCompactZAR(curEq)})`,
        targetValueLabel: `${targetLtc}% LTC (${formatCompactZAR(nextEq)})`,
        deltaLabel: `-${formatCompactZAR(eqSaved)} Equity`,
        description: `Securing a ${targetLtc}% LTC Senior Development Facility (TUHF / DFI inner-city or infill mandate) expands senior debt to ${formatCompactZAR(simMetrics.devSeniorFacilityLimitZAR)} and reduces Developer Equity required by ${formatCompactZAR(eqSaved)}.`,
        fixesAllHurdles: simEval.meetsBuyBox,
        targetLtvPercent: targetLtc,
        targetSeniorDebtLtcPercent: targetLtc,
        hurdleDiff: buildHurdleDiff(currentBuyBox, simEval),
      });
    }
  } else if (
    strategy !== 'Development' &&
    (!currentBuyBox.criteriaMap['maxDay1Cash'] ||
      !currentBuyBox.criteriaMap['minDscr'] ||
      !currentBuyBox.criteriaMap['minMonthlyCashflow'] ||
      !currentBuyBox.criteriaMap['brrrrPostRefiCashflow'] ||
      !currentBuyBox.criteriaMap['brrrrPostRefiDscr'] ||
      !currentBuyBox.criteriaMap['brrrrTrappedCash'])
  ) {
    interface LtvCandidate {
      ltv: number;
      evalResult: BuyBoxEvaluationResult;
      diff: HurdleDiffSummary;
      distance: number;
    }

    let bestPassing: LtvCandidate | null = null;
    let bestPartial: LtvCandidate | null = null;

    for (let candLtv = 0; candLtv <= 100; candLtv += 5) {
      if (candLtv === effectiveLtv) continue;
      const candDeposit = Math.max(0, Math.round(workingParams.purchasePrice * (1 - candLtv / 100)));
      const simMetrics = simulateModifiedDeal(workingParams, {
        loanToValuePercent: candLtv,
        bondLTV: candLtv,
        depositZAR: candDeposit,
      });
      const simEval = evaluateDealCriteria(simMetrics, profile, strategy);
      const diff = buildHurdleDiff(currentBuyBox, simEval);
      const distance = Math.abs(candLtv - effectiveLtv);

      if (simEval.meetsBuyBox) {
        if (!bestPassing || distance < bestPassing.distance) {
          bestPassing = { ltv: candLtv, evalResult: simEval, diff, distance };
        }
        continue;
      }

      // Guard: strictly reject any partial candidate that breaks a currently passing Max Day-1 Cash hurdle
      if (currentBuyBox.criteriaMap['maxDay1Cash'] && !simEval.criteriaMap['maxDay1Cash']) {
        continue;
      }

      if (simEval.passedCount > currentBuyBox.passedCount) {
        const candidate: LtvCandidate = { ltv: candLtv, evalResult: simEval, diff, distance };
        if (!bestPartial) {
          bestPartial = candidate;
        } else {
          const candZeroReg = candidate.diff.newlyBrokenLabels.length === 0;
          const bestZeroReg = bestPartial.diff.newlyBrokenLabels.length === 0;
          if (candZeroReg !== bestZeroReg) {
            if (candZeroReg) bestPartial = candidate;
          } else if (candidate.evalResult.passedCount !== bestPartial.evalResult.passedCount) {
            if (candidate.evalResult.passedCount > bestPartial.evalResult.passedCount) {
              bestPartial = candidate;
            }
          } else if (candidate.distance < bestPartial.distance) {
            bestPartial = candidate;
          }
        }
      }
    }

    const chosenLtv = bestPassing ?? bestPartial;
    if (chosenLtv) {
      const targetDeposit = Math.max(
        0,
        Math.round(workingParams.purchasePrice * (1 - chosenLtv.ltv / 100))
      );
      const ltvDelta = chosenLtv.ltv - effectiveLtv;
      levers.push({
        id: 'ltv',
        label: 'Restructure LTV / Cash Deposit',
        currentValueLabel: `${effectiveLtv}% LTV (${formatCompactZAR(currentMetrics.cashDeposit)})`,
        targetValueLabel: `${chosenLtv.ltv}% LTV (${formatCompactZAR(targetDeposit)})`,
        deltaLabel: `${ltvDelta >= 0 ? '+' : ''}${ltvDelta}% LTV`,
        description:
          chosenLtv.ltv > effectiveLtv
            ? `Increasing bond leverage to ${chosenLtv.ltv}% LTV reduces Day-1 cash deposit to ${formatCompactZAR(targetDeposit)}.`
            : `Adjusting financing to ${chosenLtv.ltv}% LTV (${formatCompactZAR(targetDeposit)} deposit) lowers monthly debt service while respecting cash limits.`,
        fixesAllHurdles: chosenLtv.evalResult.meetsBuyBox,
        targetLtvPercent: chosenLtv.ltv,
        targetDepositZAR: targetDeposit,
        hurdleDiff: chosenLtv.diff,
      });
    }
  }

  // ============================================================================
  // LEVER 4: Required Exit Valuation / BRRRR ARV / Scheme GDV (Binary Search)
  // ============================================================================
  if (
    strategy === 'Flip' &&
    (!currentBuyBox.criteriaMap['minFlipRoi'] || !currentBuyBox.criteriaMap['flipDelaySurvival'])
  ) {
    const stepSize = 25_000;
    const minStart = Math.max(
      workingParams.targetExitPrice + stepSize,
      workingParams.purchasePrice + workingParams.estimatedRehabCost
    );
    const lowStart = Math.ceil(minStart / stepSize) * stepSize;
    const maxCap = Math.max(100_000_000, lowStart * 5);

    const checkFlipExit = (candExit: number) => {
      const simEval = evalWithParams({ targetExitPrice: candExit });
      const passes = Boolean(
        simEval.criteriaMap['minFlipRoi'] && simEval.criteriaMap['flipDelaySurvival']
      );
      return { passes, simEval };
    };

    let high = lowStart;
    let found = false;
    while (high <= maxCap) {
      if (checkFlipExit(high).passes) {
        found = true;
        break;
      }
      high = Math.ceil((high * 1.5 + stepSize) / stepSize) * stepSize;
    }

    if (found) {
      let low = lowStart;
      let solvedExit = high;
      let solvedEval = checkFlipExit(high).simEval;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2 / stepSize) * stepSize;
        const res = checkFlipExit(mid);
        if (res.passes) {
          solvedExit = mid;
          solvedEval = res.simEval;
          high = mid - stepSize;
        } else {
          low = mid + stepSize;
        }
      }
      const exitDelta = solvedExit - workingParams.targetExitPrice;
      const realism = evaluateExitRealism(solvedExit, valuationRef);
      levers.push({
        id: 'exitPrice',
        label: 'Required Flip Exit Valuation',
        currentValueLabel: formatCompactZAR(workingParams.targetExitPrice),
        targetValueLabel: formatCompactZAR(solvedExit),
        deltaLabel: `+${formatCompactZAR(exitDelta)}`,
        description: `Achieving an exit price of ${formatCompactZAR(solvedExit)} covers exit agent commission and +3-month delay burn while hitting the ${minFlipRoi}% Flip ROI hurdle.`,
        fixesAllHurdles: solvedEval.meetsBuyBox,
        targetExitPriceZAR: solvedExit,
        hurdleDiff: buildHurdleDiff(currentBuyBox, solvedEval),
        ...realism,
      });
    }
  } else if (strategy === 'BRRRR' && !currentBuyBox.criteriaMap['brrrrTrappedCash']) {
    const stepSize = 25_000;
    const baseArv =
      workingParams.targetExitPrice > 0 ? workingParams.targetExitPrice : valuationRef;
    const lowStart = Math.ceil((baseArv + stepSize) / stepSize) * stepSize;
    const maxCap = Math.max(100_000_000, lowStart * 5);

    const checkBrrrrArv = (candArv: number) => {
      const simEval = evalWithParams({ targetExitPrice: candArv });
      return { passes: Boolean(simEval.criteriaMap['brrrrTrappedCash']), simEval };
    };

    let high = lowStart;
    let found = false;
    while (high <= maxCap) {
      if (checkBrrrrArv(high).passes) {
        found = true;
        break;
      }
      high = Math.ceil((high * 1.5 + stepSize) / stepSize) * stepSize;
    }

    if (found) {
      let low = lowStart;
      let solvedArv = high;
      let solvedEval = checkBrrrrArv(high).simEval;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2 / stepSize) * stepSize;
        const res = checkBrrrrArv(mid);
        if (res.passes) {
          solvedArv = mid;
          solvedEval = res.simEval;
          high = mid - stepSize;
        } else {
          low = mid + stepSize;
        }
      }
      const arvDelta = solvedArv - baseArv;
      const realism = evaluateExitRealism(solvedArv, valuationRef);
      levers.push({
        id: 'exitPrice',
        label: 'Target Post-Rehab ARV (BRRRR)',
        currentValueLabel: formatCompactZAR(baseArv),
        targetValueLabel: formatCompactZAR(solvedArv),
        deltaLabel: `+${formatCompactZAR(arvDelta)}`,
        description: `Appraising at ${formatCompactZAR(solvedArv)} post-rehab unlocks a ${workingParams.refinanceLtvPercent ?? 75}% refinance bond that reduces trapped cash within hurdle.`,
        fixesAllHurdles: solvedEval.meetsBuyBox,
        targetExitPriceZAR: solvedArv,
        hurdleDiff: buildHurdleDiff(currentBuyBox, solvedEval),
        ...realism,
      });
    }
  } else if (strategy === 'Development' && !currentBuyBox.criteriaMap['minDevelopmentPoc']) {
    const stepSize = 50_000;
    const baseGdv = currentMetrics.devGdvInclVatZAR ?? workingParams.targetExitPrice;
    const lowStart = Math.ceil(Math.max(baseGdv + stepSize, currentMetrics.devTdcZAR ?? baseGdv) / stepSize) * stepSize;
    const maxCap = Math.max(250_000_000, lowStart * 5);

    const checkDevGdv = (candGdv: number) => {
      const simEval = evalWithParams({ targetExitPrice: candGdv });
      return { passes: Boolean(simEval.criteriaMap['minDevelopmentPoc']), simEval };
    };

    let high = lowStart;
    let found = false;
    while (high <= maxCap) {
      if (checkDevGdv(high).passes) {
        found = true;
        break;
      }
      high = Math.ceil((high * 1.5 + stepSize) / stepSize) * stepSize;
    }

    if (found) {
      let low = lowStart;
      let solvedGdv = high;
      let solvedEval = checkDevGdv(high).simEval;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2 / stepSize) * stepSize;
        const res = checkDevGdv(mid);
        if (res.passes) {
          solvedGdv = mid;
          solvedEval = res.simEval;
          high = mid - stepSize;
        } else {
          low = mid + stepSize;
        }
      }
      const gdvDelta = solvedGdv - baseGdv;
      const realism = evaluateExitRealism(solvedGdv, baseGdv);
      levers.push({
        id: 'exitPrice',
        label: 'Required Completed Scheme GDV',
        currentValueLabel: formatCompactZAR(baseGdv),
        targetValueLabel: formatCompactZAR(solvedGdv),
        deltaLabel: `+${formatCompactZAR(gdvDelta)}`,
        description: `Pricing completed units for a total scheme GDV of ${formatCompactZAR(solvedGdv)} achieves the ${minDevPoc}% Profit on Cost (POC) hurdle.`,
        fixesAllHurdles: solvedEval.meetsBuyBox,
        targetExitPriceZAR: solvedGdv,
        hurdleDiff: buildHurdleDiff(currentBuyBox, solvedEval),
        ...realism,
      });
    }
  }

  // ============================================================================
  // LEVER 5: Zero-Cash Bond Term Extension (Rental & BRRRR: 25 or 30 Years)
  // ============================================================================
  const currentTerm = workingParams.loanTermYears ?? 20;
  const bondTermTargetFails =
    strategy === 'Rental'
      ? !currentBuyBox.criteriaMap['minDscr'] ||
        !currentBuyBox.criteriaMap['minMonthlyCashflow'] ||
        !currentBuyBox.criteriaMap['minNetRoi']
      : strategy === 'BRRRR'
      ? !currentBuyBox.criteriaMap['brrrrPostRefiDscr'] ||
        !currentBuyBox.criteriaMap['brrrrPostRefiCashflow']
      : false;

  if ((strategy === 'Rental' || strategy === 'BRRRR') && currentTerm < 30 && bondTermTargetFails) {
    const candidateTerms = [25, 30].filter((t) => t > currentTerm);
    let chosenTerm: { years: number; evalResult: BuyBoxEvaluationResult; diff: HurdleDiffSummary } | null =
      null;

    for (const termYears of candidateTerms) {
      const simEval = evalWithParams({ loanTermYears: termYears });
      const diff = buildHurdleDiff(currentBuyBox, simEval);
      if (simEval.meetsBuyBox) {
        chosenTerm = { years: termYears, evalResult: simEval, diff };
        break;
      }
      if (
        !chosenTerm &&
        simEval.passedCount > currentBuyBox.passedCount &&
        diff.newlyBrokenLabels.length === 0
      ) {
        chosenTerm = { years: termYears, evalResult: simEval, diff };
      }
    }

    if (chosenTerm) {
      levers.push({
        id: 'bondTerm',
        label: 'Extend Bond Term (Zero Cash)',
        currentValueLabel: `${currentTerm} yrs`,
        targetValueLabel: `${chosenTerm.years} yrs`,
        deltaLabel: `+${chosenTerm.years - currentTerm} yrs (R 0 cash)`,
        description: `Amortizing the mortgage over ${chosenTerm.years} years lowers monthly bond instalments with R 0 extra Day-1 cash required.`,
        fixesAllHurdles: chosenTerm.evalResult.meetsBuyBox,
        targetBondTermYears: chosenTerm.years,
        hurdleDiff: chosenTerm.diff,
      });
    }
  }

  // ============================================================================
  // LEVER 6: Capex / Rehab Budget Cap (Flip, BRRRR, Development)
  // ============================================================================
  if ((strategy === 'Flip' || strategy === 'BRRRR') && workingParams.estimatedRehabCost > 5_000) {
    const step = 5_000;
    const currentRehab = workingParams.estimatedRehabCost;

    const searchCapex = (requireFullPass: boolean) => {
      let low = 0;
      let high = Math.floor((currentRehab - step) / step) * step;
      let best: { amount: number; evalResult: BuyBoxEvaluationResult; diff: HurdleDiffSummary } | null =
        null;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2 / step) * step;
        const simEval = evalWithParams({ estimatedRehabCost: mid });
        const diff = buildHurdleDiff(currentBuyBox, simEval);
        const qualifies = requireFullPass
          ? simEval.meetsBuyBox
          : simEval.passedCount > currentBuyBox.passedCount && diff.newlyBrokenLabels.length === 0;
        if (qualifies) {
          best = { amount: mid, evalResult: simEval, diff };
          low = mid + step;
        } else {
          high = mid - step;
        }
      }
      return best;
    };

    const capexMatch = searchCapex(true) ?? searchCapex(false);
    if (capexMatch && capexMatch.amount < currentRehab) {
      const saved = currentRehab - capexMatch.amount;
      levers.push({
        id: 'capex',
        label: 'Cap Rehab / Capex Budget',
        currentValueLabel: formatCompactZAR(currentRehab),
        targetValueLabel: formatCompactZAR(capexMatch.amount),
        deltaLabel: `-${formatCompactZAR(saved)} Capex`,
        description: `Value-engineering renovation scope down to ${formatCompactZAR(capexMatch.amount)} preserves margin and reduces all-in capital outlay.`,
        fixesAllHurdles: capexMatch.evalResult.meetsBuyBox,
        targetCapexZAR: capexMatch.amount,
        hurdleDiff: capexMatch.diff,
      });
    }
  } else if (strategy === 'Development') {
    const currentHardRate =
      workingParams.hardCostPerSqmZAR !== undefined && workingParams.hardCostPerSqmZAR > 0
        ? workingParams.hardCostPerSqmZAR
        : 9_800;
    const minRateFloor = 6_000;
    if (currentHardRate > minRateFloor + 100) {
      const step = 100;
      const searchDevRate = (mode: 'full' | 'poc' | 'partial') => {
        let low = minRateFloor;
        let high = Math.floor((currentHardRate - step) / step) * step;
        let best: { rate: number; evalResult: BuyBoxEvaluationResult; diff: HurdleDiffSummary } | null =
          null;
        while (low <= high) {
          const mid = Math.floor((low + high) / 2 / step) * step;
          const simEval = evalWithParams({ hardCostPerSqmZAR: mid });
          const diff = buildHurdleDiff(currentBuyBox, simEval);
          const qualifies =
            mode === 'full'
              ? simEval.meetsBuyBox
              : mode === 'poc'
              ? Boolean(
                  simEval.criteriaMap['minDevelopmentPoc'] &&
                    (simEval.criteriaMap['minDevelopmentYoc'] ?? true) &&
                    simEval.criteriaMap['maxDebtWipeoutUnits']
                )
              : simEval.passedCount > currentBuyBox.passedCount && diff.newlyBrokenLabels.length === 0;
          if (qualifies) {
            best = { rate: mid, evalResult: simEval, diff };
            low = mid + step;
          } else {
            high = mid - step;
          }
        }
        return best;
      };

      const rateMatch = searchDevRate('full') ?? searchDevRate('poc') ?? searchDevRate('partial');
      if (rateMatch && rateMatch.rate < currentHardRate) {
        const rateCut = currentHardRate - rateMatch.rate;
        levers.push({
          id: 'capex',
          label: 'Value-Engineer Build Rate',
          currentValueLabel: `${formatCompactZAR(currentHardRate)}/m²`,
          targetValueLabel: `${formatCompactZAR(rateMatch.rate)}/m²`,
          deltaLabel: `-${formatCompactZAR(rateCut)}/m²`,
          description: `Value-engineering construction specifications to ${formatCompactZAR(rateMatch.rate)}/m² (floor R 6,000/m²) lifts POC and lowers senior debt wipeout units.`,
          fixesAllHurdles: rateMatch.evalResult.meetsBuyBox,
          targetHardCostPerSqmZAR: rateMatch.rate,
          hurdleDiff: rateMatch.diff,
        });
      }
    }
  }

  // ============================================================================
  // LEVER 7: Strategy Pivot Lever (Reuse precomputed matrix if provided)
  // ============================================================================
  const matrix =
    options?.precomputedMatrix ?? evaluateThreeStrategyMatrix(params, profile, nodeOrCity);
  const passingAlt = matrix.orderedStrategies.find(
    (s) => s.strategy !== strategy && s.buyBox.meetsBuyBox
  );
  if (passingAlt) {
    levers.push({
      id: 'strategySwitch',
      label: `Pivot Strategy to ${passingAlt.label}`,
      currentValueLabel: strategy,
      targetValueLabel: passingAlt.strategy,
      deltaLabel: `${passingAlt.buyBox.passedCount}/${passingAlt.buyBox.totalCount} Hurdles Met`,
      description: `${passingAlt.summary} Switching strategy aligns this asset with its strongest return profile.`,
      fixesAllHurdles: true,
      targetStrategy: passingAlt.strategy,
      hurdleDiff: {
        beforePassed: currentBuyBox.passedCount,
        afterPassed: passingAlt.buyBox.passedCount,
        totalHurdles: passingAlt.buyBox.totalCount,
        fixedLabels: [passingAlt.label],
        newlyBrokenLabels: [],
      },
    });
  }

  return {
    strategy,
    meetsBuyBox: currentBuyBox.meetsBuyBox,
    passedCount: currentBuyBox.passedCount,
    totalCount: currentBuyBox.totalCount,
    failedHurdles,
    levers,
    stressBufferBps: stressBps,
    effectiveRatePercent,
  };
}
