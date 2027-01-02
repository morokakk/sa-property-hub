/**
 * Maximum Allowable Offer (MAO) Solver Engine
 *
 * Provides inverse-yield & target-ROI calculations for:
 * 1. Flip Projects: Solves for Max Allowable Bid given Target Exit Price, Desired ROI%, BOQ Rehab, Holding Reserves, and Acquisition Friction.
 * 2. Rental Acquisitions: Solves for Max Purchase Price given Target Net Yield (Cap Rate) and Stress-Tested NOI (with Vacancy & Management deductions).
 * 3. PIE Act Risk Adjustments: Closed-form deduction for legal litigation reserves, interim rates/levies/security carrying burn, and debt carrying costs during eviction delays.
 */

import { DealSource, OccupantRiskProfile } from '@/types';
import { isEvictionActive } from './occupantRisk';
import {
  DEFAULT_BOND_CANCELLATION_FEE_ZAR,
  RULE_68_SHERIFF_TARIFF,
  SA_VAT_MULTIPLIER,
  calculateSheriffCommissionZAR,
  calculatePrivateAuctionCommissionZAR,
} from './sarsTax';

export const DAYS_PER_MONTH = 30.416;

interface AuctionCommissionSegment {
  minExclusive: number;
  maxInclusive: number;
  a: number;
  b: number;
}

function getAuctionCommissionSegments(params: {
  source?: DealSource;
  sheriffVatRegistered?: boolean;
  privateAuctionCommissionPercent?: number;
  manualAuctionCommissionZAR?: number;
}): AuctionCommissionSegment[] {
  if (params.manualAuctionCommissionZAR !== undefined) {
    return [
      {
        minExclusive: 0,
        maxInclusive: Infinity,
        a: Math.max(0, params.manualAuctionCommissionZAR),
        b: 0,
      },
    ];
  }

  if (params.source === 'Sheriff Auction') {
    const v = params.sheriffVatRegistered !== false ? SA_VAT_MULTIPLIER : 1;
    return [
      { minExclusive: 0, maxInclusive: RULE_68_SHERIFF_TARIFF.FLOOR_THRESHOLD_ZAR, a: RULE_68_SHERIFF_TARIFF.MIN_BASE_EX_VAT_ZAR * v, b: 0 },
      { minExclusive: RULE_68_SHERIFF_TARIFF.FLOOR_THRESHOLD_ZAR, maxInclusive: RULE_68_SHERIFF_TARIFF.TIER1_MAX_ZAR, a: 0, b: RULE_68_SHERIFF_TARIFF.TIER1_RATE * v },
      { minExclusive: RULE_68_SHERIFF_TARIFF.TIER1_MAX_ZAR, maxInclusive: RULE_68_SHERIFF_TARIFF.TIER2_MAX_ZAR, a: RULE_68_SHERIFF_TARIFF.TIER2_INTERCEPT_EX_VAT_ZAR * v, b: RULE_68_SHERIFF_TARIFF.TIER2_RATE * v },
      { minExclusive: RULE_68_SHERIFF_TARIFF.TIER2_MAX_ZAR, maxInclusive: RULE_68_SHERIFF_TARIFF.CAP_THRESHOLD_ZAR, a: RULE_68_SHERIFF_TARIFF.TIER3_INTERCEPT_EX_VAT_ZAR * v, b: RULE_68_SHERIFF_TARIFF.TIER3_RATE * v },
      { minExclusive: RULE_68_SHERIFF_TARIFF.CAP_THRESHOLD_ZAR, maxInclusive: Infinity, a: RULE_68_SHERIFF_TARIFF.MAX_BASE_EX_VAT_ZAR * v, b: 0 },
    ];
  }

  if (params.source === 'High-Street Auction') {
    const pct = Math.max(0, params.privateAuctionCommissionPercent ?? 10) / 100;
    return [
      {
        minExclusive: 0,
        maxInclusive: Infinity,
        a: 0,
        b: pct * SA_VAT_MULTIPLIER,
      },
    ];
  }

  return [{ minExclusive: 0, maxInclusive: Infinity, a: 0, b: 0 }];
}

function solvePiecewiseBid(
  segments: AuctionCommissionSegment[],
  solveForSegment: (a: number, b: number) => number
): number {
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    const candidate = solveForSegment(seg.a, seg.b);
    if (
      Number.isFinite(candidate) &&
      candidate > 0 &&
      candidate >= seg.minExclusive - 1e-6 &&
      candidate <= seg.maxInclusive + 1e-6
    ) {
      return Math.max(0, Math.round(candidate));
    }
  }
  return 0;
}

function evaluateAuctionCommissionAtBid(
  bidZAR: number,
  params: {
    source?: DealSource;
    sheriffVatRegistered?: boolean;
    privateAuctionCommissionPercent?: number;
    manualAuctionCommissionZAR?: number;
  }
): number {
  if (bidZAR <= 0) return 0;
  if (params.manualAuctionCommissionZAR !== undefined) {
    return Math.max(0, params.manualAuctionCommissionZAR);
  }
  if (params.source === 'Sheriff Auction') {
    return calculateSheriffCommissionZAR(bidZAR, params.sheriffVatRegistered !== false).total;
  }
  if (params.source === 'High-Street Auction') {
    return calculatePrivateAuctionCommissionZAR(
      bidZAR,
      params.privateAuctionCommissionPercent ?? 10,
      true
    ).total;
  }
  return 0;
}

export interface FlipMaoParams {
  targetExitPrice: number;
  desiredRoiPercent: number; // e.g. 15 for 15%
  rehabCost: number;
  holdingCost?: number; // total holding reserve, or derived from monthlyHoldingCost * holdingPeriodMonths
  monthlyHoldingCost?: number;
  holdingPeriodMonths?: number;
  estimatedAcquisitionCostRate?: number; // e.g. 0.05 (5% duty + legal friction approximation)
  exitCommissionPercent?: number; // Optional exit sales commission (e.g. 5.75 for 5.75%)
  municipalClearanceZAR?: number; // Section 118 municipal arrears and council clearance
  bondCancellationFeeZAR?: number; // Conveyancer fee to cancel active bond
  defaultBondCancellationFeeZAR?: number; // e.g. 5200 ZAR
  earlyTerminationNoticeGiven?: boolean; // Defaults to true; if false, 90-day bank penalty applies
  earlyPenaltyZAR?: number; // Custom fixed penalty quote from bank
  // PIE Act Eviction Risk Adjustments
  occupantRisk?: OccupantRiskProfile;
  monthlyRates?: number;
  monthlyLevies?: number;
  evictionLegalCostZAR?: number;
  evictionDelayDays?: number;
  evictionMonthlyFixedBurnZAR?: number; // municipal rates + levies + monthly site security
  bondLtvPercent?: number;
  interestRatePercent?: number;
  bondInterestRatePercent?: number;
  roiBasis?: 'totalCost' | 'cashInvested';
  includeHoldingBondInterest?: boolean;
  // Auction Commission Scaling
  source?: DealSource;
  sheriffVatRegistered?: boolean;
  privateAuctionCommissionPercent?: number;
  manualAuctionCommissionZAR?: number;
}

export interface FlipMaoResult {
  maxAllowableBid: number;
  totalAllowableOutlay: number;
  nonPurchaseCosts: number;
  projectedProfitAtMao: number;
  occupantRiskReductionZAR: number;
  evictionCostAtMaoZAR: number;
  riskFreeMaxBid: number;
  auctionCommissionAtMaoZAR?: number;
}

export interface RentalMaoParams {
  monthlyRent: number;
  vacancyRatePercent: number; // e.g. 6.0%
  managementFeePercent: number; // e.g. 8.0%
  agencyVatApplicable?: boolean; // Whether 15% VAT is added on agency commission (defaults to true)
  monthlyLevies: number;
  monthlyRates: number;
  annualInsurance: number;
  monthlyMaintenanceReserve?: number;
  monthlyPrepaidVendingFee?: number;
  monthlyCommunalServicesZAR?: number;
  tenantPlacementFeePercent?: number;
  annualSpvAdminAuditFeeZAR?: number;
  rehabCost?: number;
  estimatedAcquisitionCostRate?: number;
  targetNetYieldPercent: number; // Target Cap Rate, e.g. 8.5%
  // PIE Act Eviction Risk Adjustments
  occupantRisk?: OccupantRiskProfile;
  evictionLegalCostZAR?: number;
  evictionDelayDays?: number;
  evictionMonthlyFixedBurnZAR?: number;
  bondLtvPercent?: number;
  interestRatePercent?: number;
  bondInterestRatePercent?: number;
  roiBasis?: 'totalCost' | 'cashInvested';
  includeHoldingBondInterest?: boolean;
  // Auction Commission & Section 118 Clearance Parity
  source?: DealSource;
  sheriffVatRegistered?: boolean;
  privateAuctionCommissionPercent?: number;
  manualAuctionCommissionZAR?: number;
  municipalClearanceZAR?: number;
}

export interface RentalMaoResult {
  maxAllowablePrice: number;
  grossAnnualRent: number;
  vacancyLossAnnual: number;
  effectiveGrossRentAnnual: number;
  managementFeeAnnual: number;
  placementFeeAnnual?: number;
  spvAdminFeeAnnual?: number;
  annualOperatingExpenses: number;
  stressTestedNoi: number;
  totalAllowableCost?: number;
  occupantRiskReductionZAR: number;
  evictionCostAtMaoZAR: number;
  riskFreeMaxPrice: number;
  auctionCommissionAtMaoZAR?: number;
}

/**
 * Solve Flip Maximum Allowable Bid
 * MAO = (Target Exit Price / (1 + Desired ROI%)) - BOQ Capex - Holding Reserve - Exit Commission - Section 118 - Acquisition Friction
 * With PIE Act Eviction Risk:
 * Closed-form solve: MAO = (Allowable - FixedEvictionCost) / (1 + acqRate + k)
 * where FixedEvictionCost = legalCost + (rates + levies + security) * (delayDays / 30.416)
 * and k = (LTV / 100) * (interestRate / 100 / 12) * (delayDays / 30.416)
 */
export function calculateFlipMao(params: FlipMaoParams): FlipMaoResult {
  const {
    targetExitPrice,
    desiredRoiPercent,
    rehabCost,
    holdingCost,
    monthlyHoldingCost,
    holdingPeriodMonths,
    estimatedAcquisitionCostRate = 0.05,
    exitCommissionPercent,
    municipalClearanceZAR = 0,
    evictionLegalCostZAR = 0,
    evictionDelayDays = 0,
    evictionMonthlyFixedBurnZAR = 0,
    bondLtvPercent = 0,
    interestRatePercent = 0,
  } = params;

  const holdingMonths = typeof holdingPeriodMonths === 'number' && holdingPeriodMonths > 0
    ? holdingPeriodMonths
    : 6;

  const resolvedHoldingCost = typeof holdingCost === 'number'
    ? holdingCost
    : (typeof monthlyHoldingCost === 'number' ? monthlyHoldingCost * holdingMonths : 0);

  if (
    targetExitPrice <= 0 ||
    desiredRoiPercent < -90 ||
    rehabCost < 0 ||
    resolvedHoldingCost < 0
  ) {
    return {
      maxAllowableBid: 0,
      totalAllowableOutlay: 0,
      nonPurchaseCosts: 0,
      projectedProfitAtMao: 0,
      occupantRiskReductionZAR: 0,
      evictionCostAtMaoZAR: 0,
      riskFreeMaxBid: 0,
      auctionCommissionAtMaoZAR: 0,
    };
  }

  // Total allowable capital outlay to hit desired ROI (rounded to integer ZAR)
  const roiDecimal = desiredRoiPercent / 100;
  const totalAllowableOutlay = Math.round(targetExitPrice / (1 + roiDecimal));
  const exitCommission = typeof exitCommissionPercent === 'number' && exitCommissionPercent > 0
    ? Math.round(targetExitPrice * (exitCommissionPercent / 100))
    : 0;
  const municipalClearance = Math.max(0, municipalClearanceZAR || 0);

  // Active bond indicator & Bond Cancellation Legal Fee
  const ltv = Math.max(0, bondLtvPercent);
  const rate = Math.max(0, interestRatePercent || (params.bondInterestRatePercent ?? 0));
  const hasBond = ltv > 0;
  const defaultBondCancel = params.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR;
  const bondCancellation = !hasBond
    ? 0
    : (params.bondCancellationFeeZAR ?? defaultBondCancel);

  // 90-Day Early Settlement Penalty (Point 2 & 3: Strict Zero Guard & Closed-Form Factor)
  const isPenaltyActive = hasBond && params.earlyTerminationNoticeGiven === false;
  const hasFixedPenalty = isPenaltyActive && params.earlyPenaltyZAR !== undefined && params.earlyPenaltyZAR !== null;
  const fixedPenalty = hasFixedPenalty ? Math.max(0, params.earlyPenaltyZAR!) : 0;

  const nonPurchaseCosts = rehabCost + resolvedHoldingCost + exitCommission + municipalClearance + bondCancellation + fixedPenalty;
  const allowableForAcquisition = totalAllowableOutlay - nonPurchaseCosts;

  // Baseline risk-free acquisition friction
  const acqRate = Math.max(0, estimatedAcquisitionCostRate);

  // PIE Act Risk Adjustments
  const riskActive = params.occupantRisk ? isEvictionActive(params.occupantRisk) : false;
  const legal = riskActive
    ? params.occupantRisk!.budgetedLegalEvictionCostZAR
    : Math.max(0, evictionLegalCostZAR);
  const delayDays = riskActive
    ? params.occupantRisk!.estimatedEvictionDelayDays
    : Math.max(0, evictionDelayDays);
  const fixedBurn = riskActive
    ? Math.max(0, params.occupantRisk!.monthlySiteSecurityZAR || 0) +
      Math.max(0, params.monthlyRates || 0) +
      Math.max(0, params.monthlyLevies || 0) +
      (params.monthlyRates === undefined && params.monthlyLevies === undefined
        ? Math.max(0, evictionMonthlyFixedBurnZAR)
        : 0)
    : Math.max(0, evictionMonthlyFixedBurnZAR);

  const evictionMonths = delayDays > 0 ? delayDays / DAYS_PER_MONTH : 0;
  const fixedEvictionCost = legal + fixedBurn * evictionMonths;
  const kEviction = (ltv / 100) * (rate / 100 / 12) * evictionMonths;
  const kHoldBond = params.includeHoldingBondInterest
    ? (ltv / 100) * (rate / 100 / 12) * holdingMonths
    : 0;
  const kPenalty = (isPenaltyActive && !hasFixedPenalty)
    ? (ltv / 100) * (rate / 100) * (90 / 365)
    : 0;

  const commissionSegments = getAuctionCommissionSegments(params);

  if (params.roiBasis === 'cashInvested') {
    const fixedCashRiskFree = rehabCost + resolvedHoldingCost + municipalClearance;
    const fixedCostRiskFree = fixedCashRiskFree + exitCommission + bondCancellation + fixedPenalty;
    const cCashRiskFree = (1 - ltv / 100) + acqRate + kHoldBond;
    const cCostRiskFree = 1 + acqRate + kHoldBond + kPenalty;
    const riskFreeMaxBid = solvePiecewiseBid(commissionSegments, (a, b) => {
      const denomRF = cCostRiskFree + b + roiDecimal * (cCashRiskFree + b);
      const numRF = targetExitPrice - (fixedCostRiskFree + a) - roiDecimal * (fixedCashRiskFree + a);
      return denomRF > 0 ? numRF / denomRF : 0;
    });

    const fixedCash = fixedCashRiskFree + fixedEvictionCost;
    const fixedCost = fixedCostRiskFree + fixedEvictionCost;
    const cCash = cCashRiskFree + kEviction;
    const cCost = cCostRiskFree + kEviction;
    const finalMaxBid = solvePiecewiseBid(commissionSegments, (a, b) => {
      const denom = cCost + b + roiDecimal * (cCash + b);
      const num = targetExitPrice - (fixedCost + a) - roiDecimal * (fixedCash + a);
      return denom > 0 ? num / denom : 0;
    });

    const auctionCommissionAtMaoZAR = evaluateAuctionCommissionAtBid(finalMaxBid, params);
    const hasEvictionFactor = legal > 0 || delayDays > 0 || kEviction > 0;
    const occupantRiskReductionZAR = hasEvictionFactor ? Math.max(0, riskFreeMaxBid - finalMaxBid) : 0;
    const evictionCostAtMaoZAR = hasEvictionFactor
      ? Math.round(fixedEvictionCost + finalMaxBid * kEviction)
      : 0;
    const cashInvestedAtMao = fixedCash + auctionCommissionAtMaoZAR + finalMaxBid * cCash;
    const totalCostsAtMao = fixedCost + auctionCommissionAtMaoZAR + finalMaxBid * cCost;
    const projectedProfitAtMao =
      finalMaxBid > 0
        ? Math.round(targetExitPrice - totalCostsAtMao)
        : Math.round(targetExitPrice - totalAllowableOutlay);
    const effectiveTotalOutlay =
      finalMaxBid > 0
        ? Math.round(targetExitPrice - roiDecimal * cashInvestedAtMao)
        : totalAllowableOutlay;

    return {
      maxAllowableBid: finalMaxBid,
      totalAllowableOutlay: effectiveTotalOutlay,
      nonPurchaseCosts: Math.round(nonPurchaseCosts + finalMaxBid * kHoldBond + auctionCommissionAtMaoZAR),
      projectedProfitAtMao,
      occupantRiskReductionZAR,
      evictionCostAtMaoZAR,
      riskFreeMaxBid,
      auctionCommissionAtMaoZAR: Math.round(auctionCommissionAtMaoZAR * 100) / 100,
    };
  }

  const riskFreeMaxBid = solvePiecewiseBid(commissionSegments, (a, b) => {
    const netRF = allowableForAcquisition - a;
    return netRF > 0 ? netRF / (1 + acqRate + kHoldBond + b) : 0;
  });

  let finalMaxBid = Math.max(0, riskFreeMaxBid);
  let occupantRiskReductionZAR = 0;
  let evictionCostAtMaoZAR = 0;

  const totalK = kHoldBond + kEviction + kPenalty;

  if (legal > 0 || delayDays > 0 || totalK > 0) {
    const netAllowable = allowableForAcquisition - fixedEvictionCost;

    finalMaxBid = solvePiecewiseBid(commissionSegments, (a, b) => {
      const rem = netAllowable - a;
      return rem > 0 ? rem / (1 + acqRate + totalK + b) : 0;
    });

    occupantRiskReductionZAR = legal > 0 || delayDays > 0 || kEviction > 0
      ? Math.max(0, riskFreeMaxBid - finalMaxBid)
      : 0;
    const bondInterestAtMao = finalMaxBid * kEviction;
    evictionCostAtMaoZAR = legal > 0 || delayDays > 0
      ? Math.round(fixedEvictionCost + bondInterestAtMao)
      : 0;
  }

  const auctionCommissionAtMaoZAR = evaluateAuctionCommissionAtBid(finalMaxBid, params);
  const projectedProfitAtMao = targetExitPrice - totalAllowableOutlay;

  return {
    maxAllowableBid: finalMaxBid,
    totalAllowableOutlay,
    nonPurchaseCosts: Math.round(nonPurchaseCosts + auctionCommissionAtMaoZAR),
    projectedProfitAtMao,
    occupantRiskReductionZAR,
    evictionCostAtMaoZAR,
    riskFreeMaxBid,
    auctionCommissionAtMaoZAR: Math.round(auctionCommissionAtMaoZAR * 100) / 100,
  };
}

/**
 * Solve Rental Maximum Purchase Price
 * MAO = Stress-Tested NOI / Target Net Yield%
 * where Stress-Tested NOI = (Gross Rent * (1 - Vacancy%)) - OpEx (Levies + Rates + Insurance + Management + Placement + SPV Admin + Maintenance + Vending)
 * With PIE Act Eviction Risk:
 * Deducts legal reserve and interim eviction carrying burn from the allowable acquisition ceiling.
 */
export function calculateRentalMao(params: RentalMaoParams): RentalMaoResult {
  const {
    monthlyRent,
    vacancyRatePercent,
    managementFeePercent,
    agencyVatApplicable,
    monthlyLevies,
    monthlyRates,
    annualInsurance,
    monthlyMaintenanceReserve = 0,
    monthlyPrepaidVendingFee = 0,
    monthlyCommunalServicesZAR = 0,
    tenantPlacementFeePercent = 0,
    annualSpvAdminAuditFeeZAR = 0,
    rehabCost = 0,
    estimatedAcquisitionCostRate = 0,
    targetNetYieldPercent,
    evictionLegalCostZAR = 0,
    evictionDelayDays = 0,
    evictionMonthlyFixedBurnZAR = 0,
    bondLtvPercent = 0,
    interestRatePercent = 0,
  } = params;

  const grossAnnualRent = Math.max(0, monthlyRent * 12);
  const vacancyLossAnnual = Math.round(grossAnnualRent * (Math.max(0, vacancyRatePercent) / 100));
  const effectiveGrossRentAnnual = grossAnnualRent - vacancyLossAnnual;

  const vatMultiplier = agencyVatApplicable !== false ? SA_VAT_MULTIPLIER : 1.0;
  const managementFeeAnnual = Math.round(grossAnnualRent * (Math.max(0, managementFeePercent) / 100) * vatMultiplier);
  const placementFeeAnnual = Math.round(grossAnnualRent * (Math.max(0, tenantPlacementFeePercent) / 100) * vatMultiplier);
  const spvAdminFeeAnnual = Math.round(Math.max(0, annualSpvAdminAuditFeeZAR));
  const statutoryAndLeviesAnnual = (Math.max(0, monthlyLevies) + Math.max(0, monthlyRates)) * 12;
  const annualInsuranceClean = Math.max(0, annualInsurance);
  const maintenanceAnnual = Math.max(0, monthlyMaintenanceReserve) * 12;
  const vendingAnnual = Math.max(0, monthlyPrepaidVendingFee) * 12;
  const communalAnnual = Math.max(0, monthlyCommunalServicesZAR) * 12;

  const annualOperatingExpenses =
    statutoryAndLeviesAnnual +
    annualInsuranceClean +
    managementFeeAnnual +
    placementFeeAnnual +
    spvAdminFeeAnnual +
    maintenanceAnnual +
    vendingAnnual +
    communalAnnual;

  const stressTestedNoi = effectiveGrossRentAnnual - annualOperatingExpenses;

  if (targetNetYieldPercent <= 0 || stressTestedNoi <= 0) {
    return {
      maxAllowablePrice: 0,
      grossAnnualRent,
      vacancyLossAnnual,
      effectiveGrossRentAnnual,
      managementFeeAnnual,
      placementFeeAnnual,
      spvAdminFeeAnnual,
      annualOperatingExpenses,
      stressTestedNoi: Math.round(stressTestedNoi),
      totalAllowableCost: 0,
      occupantRiskReductionZAR: 0,
      evictionCostAtMaoZAR: 0,
      riskFreeMaxPrice: 0,
      auctionCommissionAtMaoZAR: 0,
    };
  }

  // All-in cost matches Buy Box capRate definition:
  // capRate = (stressTestedNoi / totalAllInCost) * 100 = targetNetYieldPercent
  const totalAllowableCost = Math.round(stressTestedNoi / (targetNetYieldPercent / 100));
  const municipalClearance = Math.max(0, params.municipalClearanceZAR || 0);
  const allowableAcquisition = totalAllowableCost - Math.max(0, rehabCost) - municipalClearance;
  const acqRate = Math.max(0, estimatedAcquisitionCostRate);
  const commissionSegments = getAuctionCommissionSegments(params);
  const riskFreeMaxPrice = solvePiecewiseBid(commissionSegments, (a, b) => {
    const rem = allowableAcquisition - a;
    return rem > 0 ? rem / (1 + acqRate + b) : 0;
  });

  // PIE Act Risk Adjustments
  const riskActive = params.occupantRisk ? isEvictionActive(params.occupantRisk) : false;
  const legal = riskActive
    ? params.occupantRisk!.budgetedLegalEvictionCostZAR
    : Math.max(0, evictionLegalCostZAR);
  const delayDays = riskActive
    ? params.occupantRisk!.estimatedEvictionDelayDays
    : Math.max(0, evictionDelayDays);
  const fixedBurn = riskActive
    ? Math.max(0, params.occupantRisk!.monthlySiteSecurityZAR || 0) +
      Math.max(0, monthlyRates || 0) +
      Math.max(0, monthlyLevies || 0)
    : Math.max(0, evictionMonthlyFixedBurnZAR);
  const ltv = Math.max(0, bondLtvPercent);
  const rate = Math.max(0, interestRatePercent || (params.bondInterestRatePercent ?? 0));

  let finalMaxPrice = Math.max(0, riskFreeMaxPrice);
  let occupantRiskReductionZAR = 0;
  let evictionCostAtMaoZAR = 0;

  if (legal > 0 || delayDays > 0) {
    const evictionMonths = delayDays / DAYS_PER_MONTH;
    const fixedEvictionCost = legal + fixedBurn * evictionMonths;
    const k = (ltv / 100) * (rate / 100 / 12) * evictionMonths;
    const netAllowable = allowableAcquisition - fixedEvictionCost;

    finalMaxPrice = solvePiecewiseBid(commissionSegments, (a, b) => {
      const rem = netAllowable - a;
      return rem > 0 ? rem / (1 + acqRate + k + b) : 0;
    });

    occupantRiskReductionZAR = Math.max(0, riskFreeMaxPrice - finalMaxPrice);
    const bondInterestAtMao = finalMaxPrice * k;
    evictionCostAtMaoZAR = Math.round(fixedEvictionCost + bondInterestAtMao);
  }

  const auctionCommissionAtMaoZAR = evaluateAuctionCommissionAtBid(finalMaxPrice, params);

  return {
    maxAllowablePrice: finalMaxPrice,
    grossAnnualRent,
    vacancyLossAnnual,
    effectiveGrossRentAnnual,
    managementFeeAnnual,
    placementFeeAnnual,
    spvAdminFeeAnnual,
    annualOperatingExpenses,
    stressTestedNoi: Math.round(stressTestedNoi),
    totalAllowableCost,
    occupantRiskReductionZAR,
    evictionCostAtMaoZAR,
    riskFreeMaxPrice,
    auctionCommissionAtMaoZAR: Math.round(auctionCommissionAtMaoZAR * 100) / 100,
  };
}

export const QUICK_GROSS_YIELD_PRESETS = [12, 15, 18, 20, 25] as const;

export function getDefaultQuickGrossYieldPercent(isDistressedSource: boolean): number {
  return isDistressedSource ? 20 : 12;
}

export interface GrossYieldAnchorParams {
  monthlyGrossRentZAR: number;
  targetGrossYieldPercent: number;
  stressTestedMaoZAR?: number | null;
}

export interface GrossYieldAnchorResult {
  annualGrossRentZAR: number;
  grossAnchorBidZAR: number;
  frictionGapZAR: number | null;
  frictionGapAbsZAR: number | null;
  isOverStressTestedMao: boolean;
}

/**
 * Curbside Quick Gross Yield Anchor Bid
 * grossAnchorBid = (monthlyGrossRent * 12) / (targetGrossYieldPercent / 100)
 * Pure screening helper — excludes transfer duty, auction fees, Sec 118 arrears, and CapEx.
 */
export function calculateGrossYieldAnchorBid(
  params: GrossYieldAnchorParams
): GrossYieldAnchorResult {
  const { monthlyGrossRentZAR, targetGrossYieldPercent, stressTestedMaoZAR } = params;

  if (
    !Number.isFinite(monthlyGrossRentZAR) ||
    !Number.isFinite(targetGrossYieldPercent) ||
    monthlyGrossRentZAR <= 0 ||
    targetGrossYieldPercent <= 0
  ) {
    return {
      annualGrossRentZAR: 0,
      grossAnchorBidZAR: 0,
      frictionGapZAR: null,
      frictionGapAbsZAR: null,
      isOverStressTestedMao: false,
    };
  }

  const annualGrossRentZAR = Math.round(monthlyGrossRentZAR * 12);
  const grossAnchorBidZAR = Math.round(annualGrossRentZAR / (targetGrossYieldPercent / 100));

  if (!Number.isFinite(annualGrossRentZAR) || !Number.isFinite(grossAnchorBidZAR)) {
    return {
      annualGrossRentZAR: 0,
      grossAnchorBidZAR: 0,
      frictionGapZAR: null,
      frictionGapAbsZAR: null,
      isOverStressTestedMao: false,
    };
  }

  const hasStressTestedMao =
    typeof stressTestedMaoZAR === 'number' &&
    Number.isFinite(stressTestedMaoZAR) &&
    stressTestedMaoZAR > 0;
  const frictionGapZAR = hasStressTestedMao
    ? Math.round(grossAnchorBidZAR - stressTestedMaoZAR)
    : null;
  const frictionGapAbsZAR = frictionGapZAR !== null ? Math.abs(frictionGapZAR) : null;
  const isOverStressTestedMao = frictionGapZAR !== null && frictionGapZAR > 0;

  return {
    annualGrossRentZAR,
    grossAnchorBidZAR,
    frictionGapZAR,
    frictionGapAbsZAR,
    isOverStressTestedMao,
  };
}
