import { DealSource, DealStrategy, InvestorProfile, OccupantRiskProfile, ReturnTermType } from '@/types';
import { findInvestmentNode, evaluateNodeBenchmarks, getEffectiveNodeBenchmarks } from '@/lib/constants/investmentNodes';
import { isEvictionActive } from './occupantRisk';
import { RateShockScenario } from './propertyMetrics';
import { calculateBondRegistrationFee, DEFAULT_NCA_BOND_INITIATION_FEE_ZAR } from './sarsTax';
import { formatZAR } from '@/lib/formatters';

export type CanonicalProposalReturnType = Extract<
  ReturnTermType,
  'Fixed Interest' | 'Monthly Coupon' | 'Bullet Repayment' | 'Equity Profit Split'
>;

export type FundingPositionMode = 'first_charge' | 'second_charge';
export type DrawdownMode = 'lump_sum' | 'phased_scurve';

export interface DevelopmentStructurerMetrics {
  tdcZAR: number;
  netRealizableGdvZAR: number;
  gdvInclVatZAR: number;
  pocPercent: number;
  totalUnitsCount: number;
  unitsRequiredForDebtWipeout: number;
  totalDevMonths: number;
  developmentFacilityLimitZAR: number;
  developmentFacilityDrawnZAR: number;
  isDeferredLandPaymentLAA?: boolean;
  day1EquityOutlayZAR?: number;
  overallBankable?: boolean;
  isVatRegisteredDeveloper?: boolean;
  estimatedInputVatCreditZAR?: number;
}

export interface FundingPresetOption {
  id:
    | 'recommended'
    | 'bullet_bridge'
    | 'monthly_coupon'
    | 'jv_split'
    | 'dev_senior_scurve'
    | 'dev_mezz_gap'
    | 'dev_equity_jv';
  badge: string;
  label: string;
  capitalRequestedZAR: number;
  returnStructure: CanonicalProposalReturnType;
  offeredRatePercent: number;
  securityOffered: string;
  rationale: string;
  drawdownUtilizationFactor?: number;
  fundingPosition?: FundingPositionMode;
  effectiveSeniorDebtZAR?: number;
  riskSpreadAppliedPercent?: number;
}

export interface OptimalFundingRecommendation {
  recommended: FundingPresetOption;
  presets: FundingPresetOption[];
}

export interface CapitalStackSplitResult {
  lenderPrincipalZAR: number;
  lenderReturnZAR: number;
  lenderTotalPayoutZAR: number;
  monthlyLenderServiceZAR: number;
  sponsorCoInvestmentZAR: number;
  sponsorNetProfitFlipZAR: number;
  sponsorNetMonthlyCashflowZAR: number;
  loanToCostPercent: number;
  loanToExitValuePercent: number;
  lenderCoverageRatio: number;
  healthBand: 'healthy' | 'watch' | 'deficit';
  warnings: string[];
  effectiveTermMonths: number;
  drawdownUtilizationFactor: number;
  brrrrRefinanceLoanZAR?: number;
  brrrrRefinanceShortfallZAR?: number;
}

export interface ProposalStressRow {
  id: 'severe_downside' | 'conservative' | 'base' | 'optimistic';
  label: string;
  deltaPercent: number;
  exitValuationZAR: number;
  netProceedsBeforeLenderZAR: number;
  projectedNetProfitZAR: number;
  sponsorNetTakeHomeZAR: number;
  sponsorRoiPercent: number;
  lenderPrincipalCoveredPercent: number;
  coverageStatus: 'full' | 'principal_only' | 'shortfall';
  securityBadgeLabel: string;
}

export interface ProposalStressMatrixResult {
  principalBreakEvenExitZAR: number;
  principalSafetyMarginPercent: number;
  fullPayoutBreakEvenExitZAR: number;
  fullPayoutSafetyMarginPercent: number;
  threeMonthDelayBurnZAR: number;
  profitAfterThreeMonthDelayZAR: number;
  scenarios: ProposalStressRow[];
}

export interface SynthesizedStrengthItem {
  id: string;
  title: string;
  metricBadge: string;
  detail: string;
}

export interface SynthesizedRiskMitigantItem {
  id: string;
  riskTitle: string;
  severity: 'low' | 'medium' | 'high';
  exposureBadge: string;
  mitigationDetail: string;
}

export interface StrengthsAndMitigantsResult {
  strengths: SynthesizedStrengthItem[];
  riskMitigants: SynthesizedRiskMitigantItem[];
}

function formatCompactZAR(amount: number): string {
  return formatZAR(Number.isFinite(amount) ? Math.round(amount) || 0 : 0);
}

function roundTo10k(amount: number, minAmount: number = 100_000): number {
  return Math.max(minAmount, Math.round(amount / 10_000) * 10_000);
}

function getMortgageSecurityLabel(seniorDebtZAR: number, suffix?: string): string {
  const rank = seniorDebtZAR > 0 ? '2nd Mortgage Bond' : '1st Mortgage Bond';
  if (!suffix) {
    return `${rank} registered over title deed`;
  }
  return `${rank} + ${suffix}`;
}

function computeRiskAdjustedRate(
  baseSpreadPercent: number,
  ctx: {
    primeRatePercent: number;
    seniorDebtZAR: number;
    combinedLtvPercent: number;
    isEviction: boolean;
    dealSource?: DealSource;
  }
): { ratePercent: number; riskSpreadAppliedPercent: number } {
  let riskAddOn = 0;
  if (ctx.seniorDebtZAR > 0) riskAddOn += 1.0;
  if (ctx.combinedLtvPercent > 65) riskAddOn += 0.75;
  if (ctx.isEviction) riskAddOn += 1.0;
  if (ctx.dealSource === 'High-Street Auction' || ctx.dealSource === 'Sheriff Auction') {
    riskAddOn += 0.5;
  }
  const rawRate = ctx.primeRatePercent + baseSpreadPercent + riskAddOn;
  const cappedRate = Math.min(22.0, Math.max(0, rawRate));
  return {
    ratePercent: Math.round(cappedRate * 100) / 100,
    riskSpreadAppliedPercent: Math.round(riskAddOn * 100) / 100,
  };
}

/**
 * Recommends optimal funding structure and 3 quick presets based on strategy, cashflow,
 * senior debt position, risk profile, and development feasibility.
 * Enforces Guardrail #3: Strictly outputs canonical ReturnTermType values:
 * 'Fixed Interest' | 'Monthly Coupon' | 'Bullet Repayment' | 'Equity Profit Split'.
 */
export function recommendOptimalFundingStructure(params: {
  strategy: DealStrategy;
  totalProjectCostZAR: number;
  targetExitPriceZAR: number;
  projectedNetProfitZAR: number;
  holdingDurationMonths: number;
  monthlyRentZAR: number;
  monthlyBurnRateZAR: number;
  seniorDebtZAR?: number;
  detectedSeniorDebtZAR?: number;
  isEviction?: boolean;
  dealSource?: DealSource;
  devFin?: DevelopmentStructurerMetrics;
  investorProfile?: Partial<InvestorProfile>;
}): OptimalFundingRecommendation {
  const {
    strategy,
    totalProjectCostZAR,
    targetExitPriceZAR,
    projectedNetProfitZAR,
    holdingDurationMonths,
    monthlyRentZAR,
    monthlyBurnRateZAR,
    seniorDebtZAR = 0,
    detectedSeniorDebtZAR = 0,
    isEviction = false,
    dealSource,
    devFin,
    investorProfile,
  } = params;

  const primeRatePercent = investorProfile?.defaultPrimeRatePercent ?? 10.75;
  const minDscr = Math.max(1, investorProfile?.minDscr ?? 1.2);
  const minDevPoc = investorProfile?.minDevPocPercent ?? investorProfile?.minDevelopmentPocPercent ?? 20.0;

  const safeCost = Math.max(1, totalProjectCostZAR);
  const safeExit = Math.max(safeCost, targetExitPriceZAR);
  const netMonthlyBeforeLender = monthlyRentZAR - monthlyBurnRateZAR;

  // Dedicated Development Strategy Branch
  if (strategy === 'Development') {
    const effectiveTdc = devFin && devFin.tdcZAR > 0 ? devFin.tdcZAR : safeCost;
    const effectiveExit = devFin && devFin.gdvInclVatZAR > 0 ? devFin.gdvInclVatZAR : safeExit;
    const effectivePoc =
      devFin?.pocPercent ?? (effectiveTdc > 0 ? (projectedNetProfitZAR / effectiveTdc) * 100 : 0);
    const effectiveDevMonths =
      devFin && devFin.totalDevMonths > 0 ? devFin.totalDevMonths : Math.max(1, holdingDurationMonths);
    const isBankable = devFin?.overallBankable ?? true;

    // 1. Senior S-Curve Facility (~65% TDC capped at 70% GDV, 1st-Charge, 60% phased utilization)
    const seniorDevCap = Math.min(effectiveTdc * 0.65, effectiveExit * 0.7);
    const seniorDevCapital = roundTo10k(seniorDevCap);
    const seniorDevLtv = effectiveExit > 0 ? (seniorDevCapital / effectiveExit) * 100 : 0;
    const seniorDevRate = computeRiskAdjustedRate(2.0, {
      primeRatePercent,
      seniorDebtZAR: 0,
      combinedLtvPercent: seniorDevLtv,
      isEviction,
      dealSource,
    });

    const devSeniorPreset: FundingPresetOption = {
      id: 'dev_senior_scurve',
      badge: '60% S-Curve Draw',
      label: 'Senior S-Curve Facility',
      capitalRequestedZAR: seniorDevCapital,
      returnStructure: 'Bullet Repayment',
      offeredRatePercent: seniorDevRate.ratePercent,
      securityOffered: '1st Mortgage Bond registered over Land & Works',
      drawdownUtilizationFactor: 0.6,
      fundingPosition: 'first_charge',
      effectiveSeniorDebtZAR: 0,
      riskSpreadAppliedPercent: seniorDevRate.riskSpreadAppliedPercent,
      rationale: `Senior construction facility (${formatCompactZAR(seniorDevCapital)}, ~65% TDC) at ${seniorDevRate.ratePercent}% p.a. with 60% S-curve phased drawdowns over ${effectiveDevMonths} mos.`,
    };

    // 2. Mezzanine Gap Facility (bridges remaining TDC above senior debt, ~15–20% TDC, 2nd-Charge)
    const seniorRef =
      seniorDebtZAR > 0
        ? seniorDebtZAR
        : detectedSeniorDebtZAR > 0
        ? detectedSeniorDebtZAR
        : devFin?.developmentFacilityDrawnZAR || devFin?.developmentFacilityLimitZAR || seniorDevCapital;
    const remainingTdcGap = Math.max(0, effectiveTdc - seniorRef);
    const targetMezz = remainingTdcGap > 0 ? Math.min(remainingTdcGap, effectiveTdc * 0.2) : effectiveTdc * 0.15;
    const mezzCapital = roundTo10k(targetMezz);
    const mezzCombinedLtv = effectiveExit > 0 ? ((mezzCapital + seniorRef) / effectiveExit) * 100 : 0;
    const mezzRate = computeRiskAdjustedRate(5.25, {
      primeRatePercent,
      seniorDebtZAR: seniorRef,
      combinedLtvPercent: mezzCombinedLtv,
      isEviction,
      dealSource,
    });
    const mezzActiveSenior =
      seniorDebtZAR > 0 ? seniorDebtZAR : detectedSeniorDebtZAR > 0 ? detectedSeniorDebtZAR : 0;

    const devMezzPreset: FundingPresetOption = {
      id: 'dev_mezz_gap',
      badge: '2nd-Charge Mezz',
      label: 'Mezzanine Gap Facility',
      capitalRequestedZAR: mezzCapital,
      returnStructure: 'Bullet Repayment',
      offeredRatePercent: mezzRate.ratePercent,
      securityOffered: '2nd Mortgage Bond + SPV Share Cession',
      drawdownUtilizationFactor: 1.0,
      fundingPosition: mezzActiveSenior > 0 ? 'second_charge' : 'first_charge',
      effectiveSeniorDebtZAR: mezzActiveSenior,
      riskSpreadAppliedPercent: mezzRate.riskSpreadAppliedPercent,
      rationale: `Bridges ${formatCompactZAR(mezzCapital)} TDC equity gap above senior debt at ${mezzRate.ratePercent}% p.a. (Prime + 5.25% + 2nd-charge risk spread).`,
    };

    // 3. Co-Development Equity JV (sized to day1EquityOutlayZAR on LAA deals, else ~30% TDC)
    const isLaaEquity = Boolean(devFin?.isDeferredLandPaymentLAA && (devFin.day1EquityOutlayZAR ?? 0) > 0);
    const equityTarget = isLaaEquity ? devFin!.day1EquityOutlayZAR! : effectiveTdc * 0.3;
    const devEquityCapital = roundTo10k(equityTarget);
    const devEquitySharePct = effectivePoc < minDevPoc ? 50 : 45;
    const devEquityPreset: FundingPresetOption = {
      id: 'dev_equity_jv',
      badge: isLaaEquity ? 'LAA Equity JV' : 'Co-Dev Equity',
      label: 'Co-Development Equity JV',
      capitalRequestedZAR: devEquityCapital,
      returnStructure: 'Equity Profit Split',
      offeredRatePercent: devEquitySharePct,
      securityOffered: 'SPV Shareholding + 1st Capital Distribution Waterfall',
      drawdownUtilizationFactor: 1.0,
      fundingPosition: seniorDebtZAR > 0 ? 'second_charge' : 'first_charge',
      effectiveSeniorDebtZAR: seniorDebtZAR,
      riskSpreadAppliedPercent: 0,
      rationale: `${isLaaEquity ? 'LAA-aligned Day-1 equity' : 'Sponsor equity'} co-investment of ${formatCompactZAR(devEquityCapital)} for ${devEquitySharePct}% net development profit share (${formatCompactZAR(Math.max(0, Math.round(projectedNetProfitZAR * (devEquitySharePct / 100))))} est. return).`,
    };

    let devRecommended: FundingPresetOption;
    if (effectivePoc < minDevPoc || !isBankable) {
      devRecommended = {
        ...devEquityPreset,
        id: 'recommended',
        rationale: `${
          effectivePoc < minDevPoc
            ? `POC (${effectivePoc.toFixed(1)}%) sits below ${minDevPoc.toFixed(0)}% bank hurdle`
            : 'Pre-bankability approvals/pre-sales still pending'
        } — ${devEquityPreset.rationale}`,
      };
    } else if (seniorDebtZAR > 0) {
      devRecommended = { ...devMezzPreset, id: 'recommended' };
    } else {
      devRecommended = { ...devSeniorPreset, id: 'recommended' };
    }

    return {
      recommended: devRecommended,
      presets: [devSeniorPreset, devMezzPreset, devEquityPreset],
    };
  }

  // Cap safe facility so (Facility + Senior Debt) <= 70% of Exit ARV and <= 75% of Total Cost
  const maxSafeByArv = Math.max(0, Math.round(safeExit * 0.7 - seniorDebtZAR));
  const maxSafeByCost = Math.round(safeCost * 0.75);
  const optimalCapital = roundTo10k(
    Math.min(maxSafeByArv > 0 ? maxSafeByArv : maxSafeByCost, maxSafeByCost)
  );
  const optimalCombinedLtv = safeExit > 0 ? ((optimalCapital + seniorDebtZAR) / safeExit) * 100 : 0;
  const activePosition: FundingPositionMode = seniorDebtZAR > 0 ? 'second_charge' : 'first_charge';

  // Preset 1: Zero-Drag Bullet Bridge (Ideal for Flips & BRRRR Phase 1)
  const bulletRate = computeRiskAdjustedRate(3.75, {
    primeRatePercent,
    seniorDebtZAR,
    combinedLtvPercent: optimalCombinedLtv,
    isEviction,
    dealSource,
  });
  const bulletPreset: FundingPresetOption = {
    id: 'bullet_bridge',
    badge: 'Zero Monthly Drag',
    label: 'Accrued Bullet Bridge',
    capitalRequestedZAR: optimalCapital,
    returnStructure: 'Bullet Repayment',
    offeredRatePercent: bulletRate.ratePercent,
    securityOffered: getMortgageSecurityLabel(seniorDebtZAR),
    drawdownUtilizationFactor: 1.0,
    fundingPosition: activePosition,
    effectiveSeniorDebtZAR: seniorDebtZAR,
    riskSpreadAppliedPercent: bulletRate.riskSpreadAppliedPercent,
    rationale: `Accrues ${bulletRate.ratePercent}% p.a. to exit maturity (${holdingDurationMonths} mos), eliminating monthly debt-service drain during construction${isEviction ? ' and legal eviction' : ''}.`,
  };

  // Preset 2: Sustainable Monthly Coupon / Fixed Interest (Ideal for cash-flowing Rentals)
  // Size principal so monthly coupon <= min(75%, 1 / minDscr) of net cashflow (floored to R10k)
  const sustainableServiceRatio = Math.min(0.75, 1 / minDscr);
  const couponRate = computeRiskAdjustedRate(2.25, {
    primeRatePercent,
    seniorDebtZAR,
    combinedLtvPercent: optimalCombinedLtv,
    isEviction,
    dealSource,
  });
  const fixedRate = computeRiskAdjustedRate(1.75, {
    primeRatePercent,
    seniorDebtZAR,
    combinedLtvPercent: optimalCombinedLtv,
    isEviction,
    dealSource,
  });
  const maxCouponCashflowCap =
    netMonthlyBeforeLender > 0
      ? Math.floor(
          ((netMonthlyBeforeLender * sustainableServiceRatio * 12) /
            Math.max(0.01, couponRate.ratePercent / 100)) /
            10_000
        ) * 10_000
      : 0;
  const maxFixedCashflowCap =
    netMonthlyBeforeLender > 0
      ? Math.floor(
          ((netMonthlyBeforeLender * sustainableServiceRatio * 12) /
            Math.max(0.01, fixedRate.ratePercent / 100)) /
            10_000
        ) * 10_000
      : 0;

  const isRentalCouponServiceable = strategy === 'Rental' && maxCouponCashflowCap >= 100_000;
  const couponCapital =
    strategy === 'Rental'
      ? isRentalCouponServiceable
        ? Math.min(optimalCapital, maxCouponCashflowCap)
        : Math.min(optimalCapital, 100_000)
      : optimalCapital;
  const couponPreset: FundingPresetOption = {
    id: 'monthly_coupon',
    badge: 'Income Yield',
    label: 'Monthly Coupon Facility',
    capitalRequestedZAR: couponCapital,
    returnStructure: 'Monthly Coupon',
    offeredRatePercent: couponRate.ratePercent,
    securityOffered: getMortgageSecurityLabel(seniorDebtZAR, 'Cession of Gross Rental Income'),
    drawdownUtilizationFactor: 1.0,
    fundingPosition: activePosition,
    effectiveSeniorDebtZAR: seniorDebtZAR,
    riskSpreadAppliedPercent: couponRate.riskSpreadAppliedPercent,
    rationale:
      strategy === 'Rental'
        ? isRentalCouponServiceable
          ? `Sized at ${formatCompactZAR(couponCapital)} (${couponRate.ratePercent}% p.a.) so in-place net rental cashflow services the monthly coupon within ${(sustainableServiceRatio * 100).toFixed(0)}% coverage cap.`
          : `In-place net rental cashflow (${formatCompactZAR(netMonthlyBeforeLender)}/mo) is below sustainable monthly coupon servicing at ${couponRate.ratePercent}% p.a.; requires sponsor top-up or escrow reserve.`
        : `Provides predictable ${couponRate.ratePercent}% p.a. monthly interest income backed by mortgage security and escrow reserve.`,
  };

  // Preset 3: Aligned JV Equity Profit Split (Ideal for tighter margin or high-upside Flips)
  const jvCapital = roundTo10k(safeCost * 0.8);
  const jvPreset: FundingPresetOption = {
    id: 'jv_split',
    badge: 'Zero Debt Risk',
    label: 'JV Equity Profit Split',
    capitalRequestedZAR: jvCapital,
    returnStructure: 'Equity Profit Split',
    offeredRatePercent: 50,
    securityOffered: 'SPV Shareholding + 1st Capital Distribution Waterfall',
    drawdownUtilizationFactor: 1.0,
    fundingPosition: activePosition,
    effectiveSeniorDebtZAR: seniorDebtZAR,
    riskSpreadAppliedPercent: 0,
    rationale: `Eliminates fixed interest risk: funder provides ${formatCompactZAR(jvCapital)} (80% LTC) for a 50/50 split of net profit (${formatCompactZAR(Math.max(0, Math.round(projectedNetProfitZAR * 0.5)))} est. share).`,
  };

  let recommended: FundingPresetOption;
  if (strategy === 'Flip') {
    const profitMarginPct = (projectedNetProfitZAR / safeCost) * 100;
    recommended = profitMarginPct >= 20 ? { ...bulletPreset, id: 'recommended' } : { ...jvPreset, id: 'recommended' };
  } else if (strategy === 'BRRRR') {
    recommended = {
      ...bulletPreset,
      id: 'recommended',
      securityOffered:
        seniorDebtZAR > 0
          ? '2nd Bridge Bond settled via Tier-1 Bank Refinance Guarantee'
          : '1st Bridge Bond settled via Tier-1 Bank Refinance Guarantee',
      rationale: `Zero monthly cash drag during Phase 1 rehab; 100% principal + accrued return (${bulletRate.ratePercent}% p.a.) settled from Phase 2 bank refinance proceeds.`,
    };
  } else {
    const couponMonthlyCostOnOptimal = (optimalCapital * (couponRate.ratePercent / 100)) / 12;
    if (netMonthlyBeforeLender > 0 && netMonthlyBeforeLender * sustainableServiceRatio >= couponMonthlyCostOnOptimal) {
      recommended = { ...couponPreset, id: 'recommended' };
    } else if (maxFixedCashflowCap >= 100_000) {
      const fixedCapital = Math.min(optimalCapital, maxFixedCashflowCap);
      recommended = {
        id: 'recommended',
        badge: 'Fixed Facility',
        label: 'Fixed Interest Facility',
        capitalRequestedZAR: fixedCapital,
        returnStructure: 'Fixed Interest',
        offeredRatePercent: fixedRate.ratePercent,
        securityOffered: getMortgageSecurityLabel(seniorDebtZAR),
        drawdownUtilizationFactor: 1.0,
        fundingPosition: activePosition,
        effectiveSeniorDebtZAR: seniorDebtZAR,
        riskSpreadAppliedPercent: fixedRate.riskSpreadAppliedPercent,
        rationale: `Balanced ${formatCompactZAR(fixedCapital)} facility at ${fixedRate.ratePercent}% p.a. Fixed Interest matched to long-term rental cashflow (${(sustainableServiceRatio * 100).toFixed(0)}% cashflow cap).`,
      };
    } else {
      recommended = {
        ...bulletPreset,
        id: 'recommended',
        rationale: `In-place net rental cashflow (${formatCompactZAR(netMonthlyBeforeLender)}/mo) cannot sustainably service monthly interest; accrued ${bulletRate.ratePercent}% p.a. bullet terms eliminate monthly cashflow drag.`,
      };
    }
  }

  return {
    recommended,
    presets: [bulletPreset, couponPreset, jvPreset],
  };
}

/**
 * Computes live capital-stack economics between the Private Lender / JV Partner and the Sponsor.
 */
export function calculateCapitalStackSplit(params: {
  strategy: DealStrategy;
  capitalRequestedZAR: number;
  fundingOfferType: ReturnTermType;
  offeredRatePercent: number;
  totalProjectCostZAR: number;
  targetExitPriceZAR: number;
  projectedNetProfitZAR: number;
  holdingDurationMonths: number;
  netMonthlyCashflowBeforeLenderZAR: number;
  seniorDebtZAR?: number;
  facilityTermMonths?: number;
  drawdownUtilizationFactor?: number;
  hasCapitalizedDevTdc?: boolean;
  refinanceLtvPercent?: number;
  refinanceCostsZAR?: number;
  devMetrics?: Pick<DevelopmentStructurerMetrics, 'pocPercent' | 'totalUnitsCount' | 'unitsRequiredForDebtWipeout'>;
  minDevPocPercent?: number;
}): CapitalStackSplitResult {
  const {
    strategy,
    capitalRequestedZAR,
    fundingOfferType,
    offeredRatePercent,
    totalProjectCostZAR,
    targetExitPriceZAR,
    projectedNetProfitZAR,
    holdingDurationMonths,
    netMonthlyCashflowBeforeLenderZAR,
    seniorDebtZAR = 0,
    facilityTermMonths,
    drawdownUtilizationFactor = 1.0,
    hasCapitalizedDevTdc,
    refinanceLtvPercent = 75,
    refinanceCostsZAR,
    devMetrics,
    minDevPocPercent = 20,
  } = params;

  const principal = Math.max(0, capitalRequestedZAR || 0);
  const rate = Math.max(0, offeredRatePercent || 0);
  const effectiveTermMonths = Math.max(1, facilityTermMonths ?? holdingDurationMonths ?? 6);
  const durationYears = effectiveTermMonths / 12;
  const util = Math.min(1, Math.max(0.1, drawdownUtilizationFactor || 1.0));

  let lenderReturnZAR = 0;
  let monthlyLenderServiceZAR = 0;

  if (fundingOfferType === 'Equity Profit Split') {
    lenderReturnZAR = Math.max(0, Math.round(projectedNetProfitZAR * (rate / 100)));
    monthlyLenderServiceZAR = 0;
  } else if (fundingOfferType === 'Monthly Coupon') {
    monthlyLenderServiceZAR = Math.round((principal * util * (rate / 100)) / 12);
    lenderReturnZAR = monthlyLenderServiceZAR * effectiveTermMonths;
  } else if (fundingOfferType === 'Bullet Repayment') {
    monthlyLenderServiceZAR = 0;
    lenderReturnZAR = Math.round(principal * util * (rate / 100) * durationYears);
  } else if (fundingOfferType === 'Zero Interest') {
    monthlyLenderServiceZAR = 0;
    lenderReturnZAR = 0;
  } else {
    // 'Fixed Interest'
    monthlyLenderServiceZAR = Math.round((principal * util * (rate / 100)) / 12);
    lenderReturnZAR = Math.round(principal * util * (rate / 100) * durationYears);
  }

  const lenderTotalPayoutZAR = principal + lenderReturnZAR;
  const sponsorCoInvestmentZAR = Math.max(0, Math.round(totalProjectCostZAR - principal - seniorDebtZAR));
  // Only skip deducting lender interest when Development TDC actually capitalizes finance costs
  const devTdcCapitalized = hasCapitalizedDevTdc ?? strategy === 'Development';
  const sponsorNetProfitFlipZAR =
    strategy === 'Development' && devTdcCapitalized && fundingOfferType !== 'Equity Profit Split'
      ? projectedNetProfitZAR
      : Math.round(projectedNetProfitZAR - lenderReturnZAR);
  const sponsorNetMonthlyCashflowZAR = Math.round(netMonthlyCashflowBeforeLenderZAR - monthlyLenderServiceZAR);

  const loanToCostPercent =
    totalProjectCostZAR > 0 ? Number(((principal / totalProjectCostZAR) * 100).toFixed(1)) : 0;
  const loanToExitValuePercent =
    targetExitPriceZAR > 0
      ? Number((((principal + seniorDebtZAR) / targetExitPriceZAR) * 100).toFixed(1))
      : 0;

  // Coverage Ratio
  let lenderCoverageRatio = 1.0;
  if (strategy === 'Rental' && monthlyLenderServiceZAR > 0) {
    lenderCoverageRatio = Number((netMonthlyCashflowBeforeLenderZAR / monthlyLenderServiceZAR).toFixed(2));
  } else if (lenderTotalPayoutZAR > 0) {
    const netAvailableForLender = principal + projectedNetProfitZAR;
    lenderCoverageRatio = Number((netAvailableForLender / lenderTotalPayoutZAR).toFixed(2));
  }

  const warnings: string[] = [];
  if (strategy === 'Flip' && sponsorNetProfitFlipZAR <= 0) {
    warnings.push(
      `Lender return (${formatCompactZAR(lenderReturnZAR)}) exceeds projected flip profit (${formatCompactZAR(projectedNetProfitZAR)}), leaving the sponsor with ${formatCompactZAR(sponsorNetProfitFlipZAR)}.`
    );
  }
  if (strategy === 'Rental' && monthlyLenderServiceZAR > 0 && sponsorNetMonthlyCashflowZAR < 0) {
    warnings.push(
      `Monthly lender coupon (${formatCompactZAR(monthlyLenderServiceZAR)}/m) exceeds property net cashflow (${formatCompactZAR(netMonthlyCashflowBeforeLenderZAR)}/m), creating a ${formatCompactZAR(sponsorNetMonthlyCashflowZAR)}/m sponsor deficit.`
    );
  }

  // BRRRR Refinance Take-Out Check
  let brrrrRefinanceLoanZAR: number | undefined;
  let brrrrRefinanceShortfallZAR: number | undefined;
  if (strategy === 'BRRRR' && targetExitPriceZAR > 0) {
    const effectiveRefiLtv = Math.min(100, Math.max(10, refinanceLtvPercent || 75));
    brrrrRefinanceLoanZAR = Math.round(targetExitPriceZAR * (effectiveRefiLtv / 100));
    const defaultRefiCosts = calculateBondRegistrationFee(brrrrRefinanceLoanZAR) + DEFAULT_NCA_BOND_INITIATION_FEE_ZAR; // LPC bond reg + R6,037 NCA bank initiation fee
    const effectiveRefiCosts = refinanceCostsZAR ?? defaultRefiCosts;
    const totalTakeoutRequirement = lenderTotalPayoutZAR + seniorDebtZAR + effectiveRefiCosts;
    brrrrRefinanceShortfallZAR = Math.max(0, Math.round(totalTakeoutRequirement - brrrrRefinanceLoanZAR));
    if (brrrrRefinanceShortfallZAR > 0) {
      warnings.push(
        `BRRRR refinance at ${effectiveRefiLtv}% LTV (${formatCompactZAR(brrrrRefinanceLoanZAR)}) falls short of lender payout + senior debt + ${formatCompactZAR(effectiveRefiCosts)} bond costs (${formatCompactZAR(totalTakeoutRequirement)}), requiring ${formatCompactZAR(brrrrRefinanceShortfallZAR)} cash-to-refinance.`
      );
    }
  }

  // Development Guardrails
  const isDevPocDeficit = Boolean(
    strategy === 'Development' && devMetrics && devMetrics.pocPercent < minDevPocPercent
  );
  if (isDevPocDeficit && devMetrics) {
    warnings.push(
      `Development Profit on Cost (${devMetrics.pocPercent.toFixed(1)}%) sits below the ${minDevPocPercent.toFixed(1)}% institutional hurdle.`
    );
  }

  const devWipeoutPct =
    strategy === 'Development' && devMetrics && devMetrics.totalUnitsCount > 0
      ? (devMetrics.unitsRequiredForDebtWipeout / devMetrics.totalUnitsCount) * 100
      : 0;
  if (strategy === 'Development' && devMetrics && devWipeoutPct > 65) {
    warnings.push(
      `Pre-sales debt wipeout requires ${devMetrics.unitsRequiredForDebtWipeout} of ${devMetrics.totalUnitsCount} units (${devWipeoutPct.toFixed(0)}%), exceeding the 65% risk ceiling.`
    );
  }

  if (strategy === 'Development' && loanToExitValuePercent > 75) {
    warnings.push(
      `Combined development debt-to-GDV (${loanToExitValuePercent}% Exit LTV) exceeds the 75% institutional development ceiling.`
    );
  } else if (loanToExitValuePercent > 80) {
    warnings.push(
      `Combined debt-to-exit-value (${loanToExitValuePercent}% LTV) exceeds typical 75–80% institutional collateral ceiling.`
    );
  }

  let healthBand: CapitalStackSplitResult['healthBand'] = 'healthy';
  const hasDeficit =
    (strategy === 'Flip' && sponsorNetProfitFlipZAR < 0) ||
    (strategy === 'Rental' && monthlyLenderServiceZAR > 0 && sponsorNetMonthlyCashflowZAR < 0) ||
    (strategy === 'BRRRR' && (brrrrRefinanceShortfallZAR ?? 0) > 0) ||
    isDevPocDeficit ||
    (strategy === 'Development' && !devTdcCapitalized && sponsorNetProfitFlipZAR < 0);

  if (hasDeficit) {
    healthBand = 'deficit';
  } else if (warnings.length > 0 || loanToCostPercent > 85) {
    healthBand = 'watch';
  }

  return {
    lenderPrincipalZAR: principal,
    lenderReturnZAR,
    lenderTotalPayoutZAR,
    monthlyLenderServiceZAR,
    sponsorCoInvestmentZAR,
    sponsorNetProfitFlipZAR,
    sponsorNetMonthlyCashflowZAR,
    loanToCostPercent,
    loanToExitValuePercent,
    lenderCoverageRatio,
    healthBand,
    warnings,
    effectiveTermMonths,
    drawdownUtilizationFactor: util,
    brrrrRefinanceLoanZAR,
    brrrrRefinanceShortfallZAR,
  };
}

/**
 * Computes exact Lender Principal Break-Even Exit Price, Full Payout Break-Even Exit Price,
 * and 4 dynamic stress scenarios.
 * Enforces Guardrail #3:
 * Principal Break-Even Exit = (Capital Requested + Senior Debt + Exit Legal Fees) / (1 - Exit Commission Rate)
 */
export function calculateProposalStressScenarios(params: {
  targetExitPriceZAR: number;
  totalProjectCostZAR: number;
  capitalRequestedZAR: number;
  lenderReturnZAR: number;
  exitCommissionPercent: number;
  exitLegalCostZAR: number;
  monthlyBurnRateZAR: number;
  seniorDebtZAR?: number;
  fundingOfferType?: ReturnTermType;
  offeredRatePercent?: number;
  isDevelopment?: boolean;
  isVatRegisteredDeveloper?: boolean;
  estimatedInputVatCreditZAR?: number;
  /** GDV (incl. VAT) of units retained for rental: VAT-exempt supply, so no output VAT is stripped on it */
  vatExemptRetainedGdvZAR?: number;
}): ProposalStressMatrixResult {
  const {
    targetExitPriceZAR,
    totalProjectCostZAR,
    capitalRequestedZAR,
    lenderReturnZAR,
    exitCommissionPercent,
    exitLegalCostZAR,
    monthlyBurnRateZAR,
    seniorDebtZAR = 0,
    fundingOfferType = 'Fixed Interest',
    offeredRatePercent = 14,
    isDevelopment = false,
    isVatRegisteredDeveloper = false,
    estimatedInputVatCreditZAR = 0,
    vatExemptRetainedGdvZAR = 0,
  } = params;

  const safeExitCommissionPercent = isDevelopment ? 0 : (exitCommissionPercent || 0);
  const commRate = Math.min(0.5, Math.max(0, safeExitCommissionPercent / 100));
  const netRetentionRate = Math.max(0.1, 1 - commRate);
  const safeExitLegal = isDevelopment ? 0 : Math.max(0, exitLegalCostZAR || 0);
  const safeSeniorDebt = Math.max(0, seniorDebtZAR || 0);
  const safePrincipal = Math.max(0, capitalRequestedZAR || 0);
  const safeLenderReturn = isDevelopment ? 0 : Math.max(0, lenderReturnZAR || 0);

  // Guardrail #3 exact formula:
  // Principal Break-Even Exit = (Capital Requested + Senior Debt (if any) + Exit Legal Fees) / (1 - Exit Commission Rate)
  const principalBreakEvenExitZAR = Math.ceil(
    (safePrincipal + safeSeniorDebt + safeExitLegal) / netRetentionRate
  );

  const fullPayoutBreakEvenExitZAR = Math.ceil(
    (safePrincipal + safeLenderReturn + safeSeniorDebt + safeExitLegal) / netRetentionRate
  );

  const principalSafetyMarginPercent =
    targetExitPriceZAR > 0
      ? Number((((targetExitPriceZAR - principalBreakEvenExitZAR) / targetExitPriceZAR) * 100).toFixed(1))
      : 0;

  const fullPayoutSafetyMarginPercent =
    targetExitPriceZAR > 0
      ? Number((((targetExitPriceZAR - fullPayoutBreakEvenExitZAR) / targetExitPriceZAR) * 100).toFixed(1))
      : 0;

  // Base cost before exit commission & exit legal (so when we vary exit price, commission scales with exit price)
  const baseExitCommissionAtTarget = targetExitPriceZAR * commRate;
  const nonDisposalProjectCost = Math.max(
    0,
    totalProjectCostZAR - baseExitCommissionAtTarget - safeExitLegal
  );

  const scenarioDefs: Array<{
    id: ProposalStressRow['id'];
    label: string;
    deltaPercent: number;
  }> = [
    { id: 'severe_downside', label: 'Severe Stress (-15%)', deltaPercent: -15 },
    { id: 'conservative', label: 'Conservative (-10%)', deltaPercent: -10 },
    { id: 'base', label: 'Base Case (Target)', deltaPercent: 0 },
    { id: 'optimistic', label: 'Optimistic (+10%)', deltaPercent: 10 },
  ];

  const scenarios: ProposalStressRow[] = scenarioDefs.map((def) => {
    const exitValuationZAR = Math.round(targetExitPriceZAR * (1 + def.deltaPercent / 100));
    let projectedNetProfitZAR: number;
    let scenarioTotalCost: number;

    if (isDevelopment) {
      scenarioTotalCost = totalProjectCostZAR;
      // Output VAT is stripped only on for-sale GDV; retained rental units are VAT-exempt (parity with calculateDevelopmentFinancials)
      const scenarioRetainedGdv = Math.min(
        exitValuationZAR,
        Math.round(Math.max(0, vatExemptRetainedGdvZAR || 0) * (1 + def.deltaPercent / 100))
      );
      const scenarioNetRealizableGdv = isVatRegisteredDeveloper
        ? Math.round(
            (exitValuationZAR - scenarioRetainedGdv) / 1.15 +
              scenarioRetainedGdv +
              (estimatedInputVatCreditZAR || 0)
          )
        : exitValuationZAR;
      projectedNetProfitZAR = Math.round(scenarioNetRealizableGdv - scenarioTotalCost);
    } else {
      const scenarioExitCommission = exitValuationZAR * commRate;
      scenarioTotalCost = nonDisposalProjectCost + scenarioExitCommission + safeExitLegal;
      projectedNetProfitZAR = Math.round(exitValuationZAR - scenarioTotalCost);
    }

    // Net proceeds available to repay lender after disposal costs and senior debt
    const netProceedsBeforeLenderZAR = Math.round(
      exitValuationZAR * netRetentionRate - safeExitLegal - safeSeniorDebt
    );

    // Dynamic lender return in scenario (if Equity Profit Split, scales with scenario profit)
    const scenarioLenderReturn =
      fundingOfferType === 'Equity Profit Split'
        ? Math.max(0, Math.round(projectedNetProfitZAR * (offeredRatePercent / 100)))
        : isDevelopment
        ? 0
        : safeLenderReturn;

    const sponsorNetTakeHomeZAR = Math.round(projectedNetProfitZAR - scenarioLenderReturn);
    const sponsorRoiPercent =
      scenarioTotalCost > 0
        ? Number(((projectedNetProfitZAR / scenarioTotalCost) * 100).toFixed(1))
        : 0;

    const lenderPrincipalCoveredPercent =
      safePrincipal > 0
        ? Math.min(100, Math.max(0, Number(((netProceedsBeforeLenderZAR / safePrincipal) * 100).toFixed(1))))
        : 100;

    let coverageStatus: ProposalStressRow['coverageStatus'] = 'full';
    let securityBadgeLabel = '100% Principal + Return Covered';

    if (netProceedsBeforeLenderZAR >= safePrincipal + scenarioLenderReturn) {
      coverageStatus = 'full';
      securityBadgeLabel = '100% Principal + Return Covered';
    } else if (netProceedsBeforeLenderZAR >= safePrincipal) {
      coverageStatus = 'principal_only';
      securityBadgeLabel = '100% Principal Covered • Partial Return';
    } else {
      coverageStatus = 'shortfall';
      const shortfallZAR = safePrincipal - Math.max(0, netProceedsBeforeLenderZAR);
      securityBadgeLabel = `Principal Exposed (-${formatCompactZAR(shortfallZAR)})`;
    }

    return {
      id: def.id,
      label: def.label,
      deltaPercent: def.deltaPercent,
      exitValuationZAR,
      netProceedsBeforeLenderZAR,
      projectedNetProfitZAR,
      sponsorNetTakeHomeZAR,
      sponsorRoiPercent,
      lenderPrincipalCoveredPercent,
      coverageStatus,
      securityBadgeLabel,
    };
  });

  const threeMonthDelayBurnZAR = Math.round(monthlyBurnRateZAR * 3);
  const baseProfit = scenarios.find((s) => s.id === 'base')?.projectedNetProfitZAR ?? 0;
  const profitAfterThreeMonthDelayZAR = Math.round(baseProfit - threeMonthDelayBurnZAR);

  return {
    principalBreakEvenExitZAR,
    principalSafetyMarginPercent,
    fullPayoutBreakEvenExitZAR,
    fullPayoutSafetyMarginPercent,
    threeMonthDelayBurnZAR,
    profitAfterThreeMonthDelayZAR,
    scenarios,
  };
}

/**
 * Deterministic rule-based synthesizer for Tear-Sheet Section 1B:
 * Pairs Verified Underwriting Strengths with Identified Risks & Concrete Sponsor Mitigants.
 */
export function synthesizeStrengthsAndMitigants(params: {
  deal: {
    type: 'flip' | 'opportunity' | 'rental' | 'development';
    city: string;
    province?: string;
    source?: DealSource;
    purchasePrice: number;
    openMarketValue: number;
    builtInEquity: number;
    builtInEquityPercent: number;
    renovationBudget: number;
    targetExitPrice: number;
    monthlyRent: number;
    isSection13Eligible?: boolean;
    section13Allowance?: number;
    isVatInclusiveDeveloperSale?: boolean;
    auctioneerCommission?: number;
    municipalArrears?: number;
    collectionRate?: number;
    tenantArrears?: number;
    occupantRisk?: OccupantRiskProfile;
    refinanceLtvPercent?: number;
    rawDevelopment?: any;
    developmentFinancials?: {
      tdcZAR: number;
      tdcPerSqmZAR: number;
      gdvInclVatZAR: number;
      totalUnitsCount: number;
      pocPercent: number;
      netProfitBeforeTaxZAR: number;
      isDeferredLandPaymentLAA?: boolean;
      seniorJvPartnerName?: string;
      bankReadiness?: {
        paperRights: { met: boolean; statusLabel: string; details: string };
        qsAndGeotech: { met: boolean; statusLabel: string; details: string };
        preSalesGate: { met: boolean; statusLabel: string; details: string };
        deliveryTrackRecord: { met: boolean; statusLabel: string; partnerOrEntity: string; isJvPartnerBacked?: boolean };
        overallBankable: boolean;
      };
    };
  };
  strategy: DealStrategy;
  capitalStack: CapitalStackSplitResult;
  stressMatrix: ProposalStressMatrixResult;
  rateShockScenarios?: RateShockScenario[];
  investorProfile?: Partial<InvestorProfile>;
}): StrengthsAndMitigantsResult {
  const { deal, strategy, capitalStack, stressMatrix, rateShockScenarios = [], investorProfile } = params;
  const strengths: SynthesizedStrengthItem[] = [];
  const riskMitigants: SynthesizedRiskMitigantItem[] = [];

  const rawDev = deal.rawDevelopment;
  const devNodeQuery = rawDev
    ? rawDev.investmentNodeId || `${rawDev.address || ''} ${rawDev.title || ''} ${rawDev.city || ''}`
    : undefined;
  const node = findInvestmentNode(devNodeQuery || deal.city);

  // ============================================================================
  // 1. SYNTHESIZE UNDERWRITING STRENGTHS
  // ============================================================================

  // Strength A: Development Bulk & Value Creation OR Built-in Equity / Below-Market Acquisition
  if (deal.type === 'development' && deal.developmentFinancials) {
    const devFin = deal.developmentFinancials;
    const grossSpreadZAR = Math.max(0, devFin.gdvInclVatZAR - devFin.tdcZAR);
    strengths.push({
      id: 'development-bulk-value-creation',
      title: 'Development Bulk & Value Creation',
      metricBadge: `+${devFin.pocPercent.toFixed(1)}% Pre-Tax POC (${formatCompactZAR(grossSpreadZAR)})`,
      detail: `Total Development Cost of ${formatCompactZAR(devFin.tdcZAR)} (${formatCompactZAR(devFin.tdcPerSqmZAR)}/m²) against a completed ${devFin.totalUnitsCount}-unit GDV of ${formatCompactZAR(devFin.gdvInclVatZAR)}, creating ${formatCompactZAR(grossSpreadZAR)} in gross development spread (+${devFin.pocPercent.toFixed(1)}% Pre-Tax POC)`,
    });

    // Dynamic Bankability Strength: Shovel-Ready Paper Rights
    const rawDev = deal.rawDevelopment;
    const isPaperRightsMet =
      devFin.bankReadiness?.paperRights.met ??
      ((rawDev?.approvals?.splumaRezoningSubdivision?.status === 'Approved' || rawDev?.approvals?.splumaRezoningSubdivision?.status === 'N/A') &&
       (rawDev?.approvals?.municipalBuildingPlans?.status === 'Approved' || rawDev?.approvals?.municipalBuildingPlans?.status === 'N/A'));

    if (isPaperRightsMet) {
      strengths.push({
        id: 'shovel-ready-paper-rights',
        title: 'Shovel-Ready Scheme: Zero 36-Month Rezoning Holding Drag',
        metricBadge: 'Proclaimed Rights',
        detail: 'Municipal SPLUMA planning rights and building plans are fully approved. Zero town planning holding drag; site is shovel-ready for immediate construction.',
      });
    }

    // Dynamic Bankability Strength: LAA / Land JV Structure
    const isLAA = devFin.isDeferredLandPaymentLAA ?? rawDev?.isDeferredLandPaymentLAA ?? false;
    if (isLAA) {
      strengths.push({
        id: 'laa-land-jv-structure',
        title: 'LAA / Land JV Structure: Zero Day-1 Land Outlay',
        metricBadge: 'Zero Day-1 Land',
        detail: 'Land is secured via a Land Availability Agreement (LAA / Land JV) with zero Day-1 equity outlay; land cost is settled from unit transfer proceeds at exit.',
      });
    }
  } else if (deal.builtInEquity > 0) {
    strengths.push({
      id: 'built-in-equity',
      title: 'Day-1 Equity Cushion Below Valuation',
      metricBadge: `+${deal.builtInEquityPercent.toFixed(1)}% Discount (${formatCompactZAR(deal.builtInEquity)})`,
      detail: `Contracted at ${formatCompactZAR(deal.purchasePrice)} against an open market valuation of ${formatCompactZAR(deal.openMarketValue)}, establishing immediate collateral protection.`,
    });
  }

  // Strength B: Lender Break-Even Exit Cushion
  if (stressMatrix.principalSafetyMarginPercent >= 15) {
    strengths.push({
      id: 'lender-breakeven-buffer',
      title: 'Deep Lender Principal Break-Even Shield',
      metricBadge: `${stressMatrix.principalSafetyMarginPercent.toFixed(1)}% Downside Buffer`,
      detail: `Exit valuation can drop to ${formatCompactZAR(stressMatrix.principalBreakEvenExitZAR)} (after sales commission & bond cancellation fees) and still recover 100% of facility principal.`,
    });
  }

  // Strength C: Node & Strategy Alignment
  if (node) {
    const isStrategyAligned = node.recommendedStrategies.includes(strategy);
    const grossYield = deal.openMarketValue > 0 ? ((deal.monthlyRent * 12) / deal.openMarketValue) * 100 : 0;
    const nodeAudit = evaluateNodeBenchmarks(node, { strategy, grossYield }, investorProfile?.customNodeBenchmarks);
    const effective = nodeAudit?.effectiveBenchmarks ?? getEffectiveNodeBenchmarks(node, investorProfile?.customNodeBenchmarks) ?? {
      ...node.benchmarks,
      centsInRandAnnual: Number((node.benchmarks.typicalMonthlyRatesPercentOfVal * 12).toFixed(4)),
      provenance: 'indicative_unverified' as const,
      isOverridden: false,
    };
    strengths.push({
      id: 'node-fundamentals',
      title: `${node.name} Corridor Fundamentals`,
      metricBadge: isStrategyAligned ? `Verified ${strategy} Node` : `${effective.grossYieldRangePercent[0]}–${effective.grossYieldRangePercent[1]}% Node Yield`,
      detail: `${node.primaryInvestmentProfile} Typical node vacancy stands at ${effective.typicalVacancyPercent}% with ${effective.typicalCapitalGrowthPercent}% p.a. historical capital growth${effective.isOverridden ? ` (Custom Verified${effective.source ? ` · ${effective.source}` : ''})` : ''}.`,
    });
  }

  // Strength D: VAT-Inclusive / Section 13sex Tax Shield
  if (deal.isVatInclusiveDeveloperSale || deal.source === 'iGrow Rentals' || deal.isSection13Eligible) {
    strengths.push({
      id: 'tax-efficiency',
      title: 'SARS Transfer Duty & Section 13sex Efficiency',
      metricBadge: deal.isSection13Eligible ? 'Sec 13sex Active' : 'R 0 Transfer Duty',
      detail: `Acquisition eliminates frictional SARS Transfer Duty via VAT-registered developer pricing${deal.isSection13Eligible ? ' and unlocks 5% annual Section 13sex building write-offs' : ''}.`,
    });
  }

  // Strength E: Rate-Shock Resilience or Seasoned Rental Track Record
  const shock200 = rateShockScenarios.find((s) => s.shockBps === 200);
  if (strategy !== 'Flip' && shock200 && shock200.band === 'pass') {
    strengths.push({
      id: 'rate-shock-resilience',
      title: '+200 bps SARB Rate-Shock Resilience',
      metricBadge: `${shock200.dscr?.toFixed(2)}x DSCR at ${shock200.ratePercent}%`,
      detail: `Net Operating Income maintains positive debt coverage above the ${investorProfile?.minDscr ?? 1.2}x hurdle even under a +200 bps prime interest rate hike.`,
    });
  } else if (deal.type === 'rental' && (deal.collectionRate ?? 100) >= 95) {
    strengths.push({
      id: 'proven-collections',
      title: 'Verified 12-Month Tenant Collection Track Record',
      metricBadge: `${deal.collectionRate}% Collection Rate`,
      detail: `Seasoned in-place tenancy with verified historical ledger collections and active security deposit held in trust.`,
    });
  } else if (strategy === 'BRRRR') {
    const refiLtv = deal.refinanceLtvPercent ?? 75;
    const refiLoan = Math.round(deal.targetExitPrice * (refiLtv / 100));
    strengths.push({
      id: 'brrrr-takeout',
      title: 'Clear Bank Refinance Take-Out Exit',
      metricBadge: `${formatCompactZAR(refiLoan)} at ${refiLtv}% LTV`,
      detail: `Post-rehab ARV of ${formatCompactZAR(deal.targetExitPrice)} supports a ${refiLtv}% LTV commercial bank mortgage to settle bridge capital in full.`,
    });
  }

  // Ensure at least 3 strengths
  if (strengths.length < 3) {
    strengths.push({
      id: 'structured-collateral',
      title: 'Ring-Fenced Collateral & Milestone Governance',
      metricBadge: `${capitalStack.loanToCostPercent}% LTC`,
      detail: `Facility is secured via ${params.capitalStack.loanToExitValuePercent}% Exit LTV with milestone-gated contractor drawdowns.`,
    });
  }

  // ============================================================================
  // 2. SYNTHESIZE IDENTIFIED RISKS & CONCRETE SPONSOR MITIGANTS
  // ============================================================================

  // Risk 0: Senior JV Co-Developer Track Record (Development Strategy)
  const devJvPartner =
    deal.developmentFinancials?.seniorJvPartnerName ||
    deal.rawDevelopment?.seniorJvPartnerName;

  if (deal.type === 'development' && devJvPartner) {
    riskMitigants.push({
      id: 'senior-jv-co-developer',
      riskTitle: 'Developer Delivery & Construction Completion Risk',
      severity: 'low',
      exposureBadge: 'Senior JV Co-Dev',
      mitigationDetail: `Delivery risk mitigated via senior co-developer partnership with ${devJvPartner}, strengthening main contractor bonding, QS sign-offs, and bank covenants.`,
    });
  }

  // Risk A: PIE Act Unlawful Occupation
  if (isEvictionActive(deal.occupantRisk)) {
    const delayDays = deal.occupantRisk?.estimatedEvictionDelayDays || 120;
    const legalRes = deal.occupantRisk?.budgetedLegalEvictionCostZAR || 40000;
    riskMitigants.push({
      id: 'pie-act-eviction',
      riskTitle: 'PIE Act Unlawful Occupation & Vacant Possession Delay',
      severity: 'high',
      exposureBadge: `~${delayDays} Days • ${formatCompactZAR(legalRes)} Legal Reserve`,
      mitigationDetail: `Upfront litigation reserve (${formatCompactZAR(legalRes)}) and interim holding burn are pre-funded in the capital stack; renovation tranches remain locked in escrow until Sheriff Return of Service confirms vacant possession.`,
    });
  }

  // Risk B: Sheriff / High-Street Auction / Distressed Arrears
  if (deal.source === 'Sheriff Auction' || deal.source === 'High-Street Auction' || (deal.municipalArrears || 0) > 0) {
    const commissionLabel =
      deal.source === 'Sheriff Auction' ? 'statutory Sheriff commission' : "buyer's premium";
    riskMitigants.push({
      id: 'auction-municipal-clearance',
      riskTitle: 'Auction Guarantee Window & Section 118 Municipal Arrears',
      severity: (deal.municipalArrears || 0) > 50000 ? 'high' : 'medium',
      exposureBadge:
        (deal.municipalArrears || 0) > 0
          ? `${formatCompactZAR(deal.municipalArrears || 0)} Sec 118 Arrears`
          : '21-Day Guarantee Mandate',
      mitigationDetail: `All Section 118 municipal clearance arrears (${formatCompactZAR(deal.municipalArrears || 0)}) and ${commissionLabel} (${formatCompactZAR(deal.auctioneerCommission || 0)}) are ring-fenced in Day-1 acquisition outlays settled directly via conveyancing trust account.`,
    });
  }

  // Risk C: Renovation Cost Overrun & Holding Delay
  if (deal.renovationBudget > 0 || strategy === 'Flip' || strategy === 'BRRRR') {
    riskMitigants.push({
      id: 'capex-holding-overrun',
      riskTitle: 'Construction Scope Overrun & Deeds Office Transfer Delay',
      severity: deal.renovationBudget > deal.purchasePrice * 0.2 ? 'medium' : 'low',
      exposureBadge: `3-Mo Delay Buffer: ${formatCompactZAR(stressMatrix.threeMonthDelayBurnZAR)}`,
      mitigationDetail: `BOQ materials are procured directly from national trade accounts while labor is paid strictly on certified milestone completion. Even with a 3-month transfer delay (-${formatCompactZAR(stressMatrix.threeMonthDelayBurnZAR)}), project profit remains ${formatCompactZAR(stressMatrix.profitAfterThreeMonthDelayZAR)}.`,
    });
  }

  // Risk D: Tenant Collection / Interest Rate Escalation Risk
  if (deal.type === 'rental' && ((deal.collectionRate ?? 100) < 90 || (deal.tenantArrears ?? 0) > 0)) {
    riskMitigants.push({
      id: 'tenant-collection-arrears',
      riskTitle: 'In-Place Tenant Arrears & Credit Loss Exposure',
      severity: 'medium',
      exposureBadge: `${deal.collectionRate ?? 100}% Collection • ${formatCompactZAR(deal.tenantArrears ?? 0)} Arrears`,
      mitigationDetail: `Underwriting models an elevated vacancy/credit-loss buffer matched to actual 12-month collection history, and pre-paid utility sub-metering prevents municipal utility accumulation.`,
    });
  } else if (strategy !== 'Flip') {
    riskMitigants.push({
      id: 'macro-rate-escalation',
      riskTitle: 'SARB Interest Rate Cycle & Municipal Tariff Inflation',
      severity: shock200 && shock200.band === 'fail' ? 'medium' : 'low',
      exposureBadge: '+100 / +200 bps Stress Tested',
      mitigationDetail: `Annual 6% contractual lease escalations and prepaid utility sub-metering insulate net operating income against municipal tariff hikes and interest-rate tightening.`,
    });
  }

  return {
    strengths: strengths.slice(0, 4),
    riskMitigants: riskMitigants.slice(0, 4),
  };
}

export interface ComparedFundingStructureRow {
  option: FundingPresetOption;
  isRecommended: boolean;
  split: CapitalStackSplitResult;
  stress: ProposalStressMatrixResult;
}

/**
 * Evaluates and deduplicates the recommended structure alongside all strategy presets
 * so UI tables can compare Lender Payout, Sponsor Margin/Cashflow, Exit LTV, and Break-Even Cushion side-by-side.
 */
export function compareFundingStructures(params: {
  recommendation: OptimalFundingRecommendation;
  strategy: DealStrategy;
  totalProjectCostZAR: number;
  targetExitPriceZAR: number;
  projectedNetProfitZAR: number;
  holdingDurationMonths: number;
  facilityTermMonths?: number;
  netMonthlyCashflowBeforeLenderZAR: number;
  seniorDebtZAR?: number;
  drawdownUtilizationFactor?: number;
  hasCapitalizedDevTdc?: boolean;
  refinanceLtvPercent?: number;
  refinanceCostsZAR?: number;
  devMetrics?: Pick<DevelopmentStructurerMetrics, 'pocPercent' | 'totalUnitsCount' | 'unitsRequiredForDebtWipeout'>;
  minDevPocPercent?: number;
  exitCommissionPercent: number;
  exitLegalCostZAR: number;
  monthlyBurnRateZAR: number;
  isDevelopment?: boolean;
  isVatRegisteredDeveloper?: boolean;
  estimatedInputVatCreditZAR?: number;
  vatExemptRetainedGdvZAR?: number;
}): ComparedFundingStructureRow[] {
  const {
    recommendation,
    strategy,
    totalProjectCostZAR,
    targetExitPriceZAR,
    projectedNetProfitZAR,
    holdingDurationMonths,
    facilityTermMonths,
    netMonthlyCashflowBeforeLenderZAR,
    seniorDebtZAR = 0,
    drawdownUtilizationFactor = 1.0,
    hasCapitalizedDevTdc,
    refinanceLtvPercent = 75,
    refinanceCostsZAR,
    devMetrics,
    minDevPocPercent = 20,
    exitCommissionPercent,
    exitLegalCostZAR,
    monthlyBurnRateZAR,
    isDevelopment = false,
    isVatRegisteredDeveloper = false,
    estimatedInputVatCreditZAR = 0,
    vatExemptRetainedGdvZAR = 0,
  } = params;

  const rec = recommendation.recommended;
  const makeKey = (opt: FundingPresetOption) =>
    `${opt.returnStructure}|${Math.round(opt.capitalRequestedZAR / 1000)}|${opt.offeredRatePercent}|${opt.drawdownUtilizationFactor ?? 1.0}`;

  const recKey = makeKey(rec);
  const seen = new Set<string>();
  const uniqueOptions: FundingPresetOption[] = [];

  for (const candidate of [rec, ...recommendation.presets]) {
    const k = makeKey(candidate);
    if (!seen.has(k)) {
      seen.add(k);
      uniqueOptions.push(candidate);
    }
  }

  return uniqueOptions.map((option) => {
    const optionSeniorDebt = option.effectiveSeniorDebtZAR ?? seniorDebtZAR;
    const optionUtil = option.drawdownUtilizationFactor ?? drawdownUtilizationFactor;
    const split = calculateCapitalStackSplit({
      strategy,
      capitalRequestedZAR: option.capitalRequestedZAR,
      fundingOfferType: option.returnStructure,
      offeredRatePercent: option.offeredRatePercent,
      totalProjectCostZAR,
      targetExitPriceZAR,
      projectedNetProfitZAR,
      holdingDurationMonths,
      netMonthlyCashflowBeforeLenderZAR,
      seniorDebtZAR: optionSeniorDebt,
      facilityTermMonths,
      drawdownUtilizationFactor: optionUtil,
      hasCapitalizedDevTdc,
      refinanceLtvPercent,
      refinanceCostsZAR,
      devMetrics,
      minDevPocPercent,
    });

    const stress = calculateProposalStressScenarios({
      targetExitPriceZAR,
      totalProjectCostZAR,
      capitalRequestedZAR: option.capitalRequestedZAR,
      lenderReturnZAR: split.lenderReturnZAR,
      exitCommissionPercent: isDevelopment ? 0 : exitCommissionPercent,
      exitLegalCostZAR: isDevelopment ? 0 : exitLegalCostZAR,
      monthlyBurnRateZAR,
      seniorDebtZAR: optionSeniorDebt,
      fundingOfferType: option.returnStructure,
      offeredRatePercent: option.offeredRatePercent,
      isDevelopment,
      isVatRegisteredDeveloper,
      estimatedInputVatCreditZAR,
      vatExemptRetainedGdvZAR,
    });

    return {
      option,
      isRecommended: makeKey(option) === recKey,
      split,
      stress,
    };
  });
}
