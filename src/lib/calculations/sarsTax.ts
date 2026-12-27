import { AcquisitionCostBreakdown } from '@/types';

/**
 * Calculates official South African Revenue Service (SARS) Transfer Duty
 * Based on 2024 / 2025 / 2026 National Budget Progressive Brackets
 */
export function calculateSarsTransferDuty(propertyValue: number): number {
  if (propertyValue <= 1_210_000) {
    return 0;
  }
  if (propertyValue <= 1_663_800) {
    return (propertyValue - 1_210_000) * 0.03;
  }
  if (propertyValue <= 2_329_300) {
    return 13_614 + (propertyValue - 1_663_800) * 0.06;
  }
  if (propertyValue <= 2_994_800) {
    return 53_544 + (propertyValue - 2_329_300) * 0.08;
  }
  if (propertyValue <= 13_310_000) {
    return 106_784 + (propertyValue - 2_994_800) * 0.11;
  }
  return 1_241_456 + (propertyValue - 13_310_000) * 0.13;
}

/**
 * Deeds Office Registration Fee Guideline
 */
export function calculateDeedsOfficeFee(propertyValue: number): number {
  if (propertyValue <= 150_000) return 100;
  if (propertyValue <= 300_000) return 600;
  if (propertyValue <= 600_000) return 800;
  if (propertyValue <= 1_000_000) return 1_150;
  if (propertyValue <= 2_000_000) return 1_400;
  if (propertyValue <= 4_000_000) return 1_750;
  if (propertyValue <= 6_000_000) return 2_100;
  if (propertyValue <= 8_000_000) return 2_600;
  if (propertyValue <= 10_000_000) return 3_100;
  return 4_200;
}

export const SA_VAT_RATE = 0.15;
export const SA_VAT_MULTIPLIER = 1.15;
export const SA_VAT_FRACTION = SA_VAT_RATE / SA_VAT_MULTIPLIER; // Exact 15 / 115

export const SA_CORPORATE_TAX_RATE = 0.27;
export const SA_TOP_MARGINAL_TAX_RATE = 0.45;
export const SA_CORPORATE_TAX_RATE_PERCENT = 27;
export const SA_TOP_MARGINAL_TAX_RATE_PERCENT = 45;

export const SA_SECTION_13SEX_BUILDING_BASE_RATIO = 0.55;
export const SA_SECTION_13SEX_ANNUAL_RATE = 0.05;
export const SA_SECTION_13SEX_MIN_UNITS = 5;
export const SA_SECTION_13SEX_YEARS = 20;

export const DEFAULT_BOND_CANCELLATION_FEE_ZAR = 5_200;
export const DEFAULT_NCA_BOND_INITIATION_FEE_ZAR = 6_037;

/**
 * High Court Rule 68(5)(c)(xiv) & Magistrates' Court Annexure 2 Table C Item 2(d)(xvi)
 * statutory Sheriff commission tiers (ex VAT).
 * Intercepts are exact integer ZAR values to prevent IEEE-754 1-ULP drift (e.g. 100_000 * 0.035).
 */
export const RULE_68_SHERIFF_TARIFF = {
  TIER1_MAX_ZAR: 100_000,
  TIER2_MAX_ZAR: 400_000,
  TIER1_RATE: 0.06,
  TIER2_RATE: 0.035,
  TIER3_RATE: 0.015,
  MIN_BASE_EX_VAT_ZAR: 3_000,
  MAX_BASE_EX_VAT_ZAR: 40_000,
  FLOOR_THRESHOLD_ZAR: 50_000, // 3_000 / 0.06
  TIER2_INTERCEPT_EX_VAT_ZAR: 2_500, // 6_000 - 100_000 * 0.035
  TIER3_INTERCEPT_EX_VAT_ZAR: 10_500, // 16_500 - 400_000 * 0.015
  CAP_THRESHOLD_ZAR: 400_000 + (40_000 - 16_500) / 0.015, // 1,966,666.6666666667
} as const;

export interface LssaFeeBand {
  readonly from: number;
  readonly to: number;
  readonly base: number;
  readonly step: number;
  readonly perStep: number;
}

export interface LssaFeeGuideline {
  readonly effectiveFrom: string;
  readonly minFee: number;
  readonly bands: readonly LssaFeeBand[];
}

/**
 * LSSA Guideline of Fees – instructions received from 1 July 2026 (excl. VAT).
 * Derived from the official 2026 tariff schedule (CPI reference January 2026, 3.5%).
 * Both transfer and bond registration guidelines share this foundational sliding scale.
 */
export const LSSA_FEE_GUIDELINE_2026_07: LssaFeeGuideline = {
  effectiveFrom: '2026-07-01',
  minFee: 6_875, // value <= R100 000
  bands: [
    { from: 100_000, to: 500_000, base: 6_875, step: 50_000, perStep: 1_100 },
    { from: 500_000, to: 1_000_000, base: 15_675, step: 100_000, perStep: 2_120 },
    { from: 1_000_000, to: 5_000_000, base: 26_275, step: 200_000, perStep: 2_120 },
    { from: 5_000_000, to: Infinity, base: 68_675, step: 1_000_000, perStep: 5_340 },
  ],
} as const;

/**
 * Historical scale: LSSA Guideline of Fees – instructions received from 1 August 2025 (excl. VAT).
 * Both transfer and bond registration guidelines share this foundational sliding scale.
 */
export const LSSA_FEE_GUIDELINE_2025_08: LssaFeeGuideline = {
  effectiveFrom: '2025-08-01',
  minFee: 6_640, // value <= R100 000
  bands: [
    { from: 100_000, to: 500_000, base: 6_640, step: 50_000, perStep: 1_060 },
    { from: 500_000, to: 1_000_000, base: 15_120, step: 100_000, perStep: 2_050 },
    { from: 1_000_000, to: 5_000_000, base: 25_370, step: 200_000, perStep: 2_050 },
    { from: 5_000_000, to: Infinity, base: 66_370, step: 1_000_000, perStep: 5_160 },
  ],
} as const;

/**
 * Recommended professional legal fee (excl. VAT) on the LSSA sliding scale.
 */
export function calculateLssaProfessionalFee(
  value: number,
  scale: LssaFeeGuideline = LSSA_FEE_GUIDELINE_2026_07
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value <= 100_000) return scale.minFee;
  const band = scale.bands.find((b) => value > b.from && value <= b.to);
  if (!band) return scale.minFee;
  return band.base + Math.ceil((value - band.from) / band.step) * band.perStep;
}

/**
 * Conveyancing Legal Fees based on Legal Practice Council (LPC) / LSSA recommended tariff
 * (includes standard 15% SA VAT)
 */
export function calculateConveyancingFee(propertyValue: number): number {
  if (propertyValue <= 0) return 0;
  const base = calculateLssaProfessionalFee(propertyValue);
  return Math.round((base * 115) / 100);
}

/**
 * Bond Registration Legal Fees based on LPC / LSSA recommended tariff (attorney fee + 15% VAT)
 */
export function calculateBondRegistrationFee(bondAmount: number): number {
  if (bondAmount <= 0) return 0;
  const base = calculateLssaProfessionalFee(bondAmount);
  return Math.round((base * 115) / 100);
}

/**
 * Complete Acquisition Cost Breakdown
 */
export function computeAcquisitionCosts(
  purchasePrice: number,
  loanToValuePercent: number = 80,
  overrides?: {
    customTransferDuty?: number;
    customConveyancing?: number;
    customBondReg?: number;
    isVatInclusiveDeveloperSale?: boolean;
    bondAmountZAR?: number;
  }
): AcquisitionCostBreakdown {
  if (purchasePrice <= 0) {
    return {
      purchasePrice: 0,
      transferDuty: 0,
      conveyancingFee: 0,
      bondRegistrationFee: 0,
      deedsOfficeFee: 0,
      ficaSundries: 0,
      totalAcquisitionCost: 0,
      isTransferDutyOverridden: false,
      isConveyancingOverridden: false,
      isBondRegOverridden: false,
    };
  }

  const bondAmount =
    overrides?.bondAmountZAR !== undefined
      ? Math.max(0, overrides.bondAmountZAR)
      : Math.max(0, (purchasePrice * loanToValuePercent) / 100);
  
  const transferDuty =
    overrides?.customTransferDuty !== undefined && (!overrides?.isVatInclusiveDeveloperSale || overrides.customTransferDuty > 0)
      ? overrides.customTransferDuty
      : overrides?.isVatInclusiveDeveloperSale
      ? 0
      : calculateSarsTransferDuty(purchasePrice);

  const conveyancingFee = overrides?.customConveyancing !== undefined
    ? overrides.customConveyancing
    : calculateConveyancingFee(purchasePrice);

  const bondRegistrationFee = overrides?.customBondReg !== undefined
    ? overrides.customBondReg
    : calculateBondRegistrationFee(bondAmount);

  const deedsOfficeFee = calculateDeedsOfficeFee(purchasePrice);
  const ficaSundries = 2_250; // Standard attorney postages, FICA verification & petties

  const totalAcquisitionCost =
    purchasePrice +
    transferDuty +
    conveyancingFee +
    bondRegistrationFee +
    deedsOfficeFee +
    ficaSundries;

  return {
    purchasePrice,
    transferDuty,
    conveyancingFee,
    bondRegistrationFee,
    deedsOfficeFee,
    ficaSundries,
    totalAcquisitionCost,
    isTransferDutyOverridden: overrides?.customTransferDuty !== undefined,
    isConveyancingOverridden: overrides?.customConveyancing !== undefined,
    isBondRegOverridden: overrides?.customBondReg !== undefined,
  };
}

/**
 * Calculates SARS Section 13sex Tax Incentive
 * Section 13sex provides a 5% annual write-off of the building cost base (55% for developer units)
 * against taxable income over a 20-year period.
 */
export function calculateSection13sex(
  purchasePrice: number,
  taxRatePercent: number = SA_CORPORATE_TAX_RATE_PERCENT,
  isEligible: boolean = true
): import('@/types').Section13sexCalculation {
  if (!isEligible || purchasePrice <= 0) {
    return {
      isEligible: false,
      buildingDeductionBaseZAR: 0,
      annualAllowanceZAR: 0,
      taxRatePercent,
      annualTaxSavingsZAR: 0,
      twentyYearCumulativeSavingsZAR: 0,
    };
  }

  // 55% deemed building cost for an acquired developer unit
  const buildingDeductionBaseZAR = Math.round(purchasePrice * SA_SECTION_13SEX_BUILDING_BASE_RATIO);
  // 5% annual write-off
  const annualAllowanceZAR = Math.round(buildingDeductionBaseZAR * SA_SECTION_13SEX_ANNUAL_RATE);
  // Rand cash tax savings
  const annualTaxSavingsZAR = Math.round(annualAllowanceZAR * (taxRatePercent / 100));
  const twentyYearCumulativeSavingsZAR = annualTaxSavingsZAR * SA_SECTION_13SEX_YEARS;

  return {
    isEligible: true,
    buildingDeductionBaseZAR,
    annualAllowanceZAR,
    taxRatePercent,
    annualTaxSavingsZAR,
    twentyYearCumulativeSavingsZAR,
  };
}

export interface PortfolioUnitSummaryLike {
  status?: string;
  numberOfUnits?: number;
  leases?: ReadonlyArray<unknown>;
}

export type Section13sexUiTone = 'emerald' | 'slate' | 'amber';
export type Section13sexUiStateCode = 'threshold_met' | 'below_threshold' | 'manual_override';

export interface Section13sexUiState {
  dealUnitCount: number;
  portfolioUnitCount: number;
  totalTrackedUnits: number;
  meetsTrackedFiveUnitThreshold: boolean;
  state: Section13sexUiStateCode;
  badgeTone: Section13sexUiTone;
  badgeLabel: string;
  checkboxLabel: string;
  helperCopy: string;
}

/**
 * Counts active (non-sold) residential units across the user's rental portfolio
 * for SARS Section 13sex 5-unit entity aggregation.
 */
export function countActivePortfolioUnits(rentals: ReadonlyArray<PortfolioUnitSummaryLike>): number {
  if (!Array.isArray(rentals) || rentals.length === 0) return 0;
  return rentals.reduce((sum, rental) => {
    if (rental?.status === 'Sold') return sum;
    const explicitUnits = Number(rental?.numberOfUnits) || 0;
    const leaseCount = Array.isArray(rental?.leases) ? rental.leases.length : 0;
    return sum + Math.max(1, explicitUnits, leaseCount);
  }, 0);
}

/**
 * Derives the 3 explicit Section 13sex eligibility / manual override UI states
 * from the current deal units, active portfolio units, and manual checkbox state.
 */
export function evaluateSection13sexUiState(params: {
  dealUnits: number;
  portfolioUnits: number;
  isManuallyEligible: boolean;
}): Section13sexUiState {
  const dealUnitCount = Math.max(1, Math.round(Number(params.dealUnits) || 1));
  const portfolioUnitCount = Math.max(0, Math.round(Number(params.portfolioUnits) || 0));
  const totalTrackedUnits = dealUnitCount + portfolioUnitCount;
  const meetsTrackedFiveUnitThreshold = totalTrackedUnits >= 5;

  if (meetsTrackedFiveUnitThreshold) {
    return {
      dealUnitCount,
      portfolioUnitCount,
      totalTrackedUnits,
      meetsTrackedFiveUnitThreshold: true,
      state: 'threshold_met',
      badgeTone: 'emerald',
      badgeLabel:
        portfolioUnitCount === 0
          ? `✓ ≥5 Units (${dealUnitCount} on deal)`
          : `✓ ≥5 Units (${dealUnitCount} deal + ${portfolioUnitCount} portfolio)`,
      checkboxLabel: 'Section 13sex Eligible — Manual Confirmation (New / Off-Plan)',
      helperCopy:
        'Requires brand-new, unused residential units used 100% for letting, with all ≥5 SA units held in the same tax entity. SARS allows 5% p.a. on 55% of cost over 20 years (subject to recoupment on sale).',
    };
  }

  if (params.isManuallyEligible) {
    return {
      dealUnitCount,
      portfolioUnitCount,
      totalTrackedUnits,
      meetsTrackedFiveUnitThreshold: false,
      state: 'manual_override',
      badgeTone: 'amber',
      badgeLabel: `Manual Override Active (${totalTrackedUnits}/5 Tracked)`,
      checkboxLabel: 'Manual Override: Apply Section 13sex Tax Shield',
      helperCopy:
        'Manual override applied: modeling 55% / 5% p.a. (20-yr) tax shield. Ensure you hold ≥5 SA rental units in the same entity and this unit is brand-new & unused.',
    };
  }

  return {
    dealUnitCount,
    portfolioUnitCount,
    totalTrackedUnits,
    meetsTrackedFiveUnitThreshold: false,
    state: 'below_threshold',
    badgeTone: 'slate',
    badgeLabel: `${totalTrackedUnits}/5 Units Tracked (Deal + Portfolio)`,
    checkboxLabel: 'Manual Override: Apply Section 13sex Tax Shield',
    helperCopy: `Platform currently sees ${totalTrackedUnits} of 5 required SA units. Tick to override if you own ≥5 total residential units in the same tax entity (including off-platform) and this unit is brand-new & unused.`,
  };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export interface SheriffCommissionBreakdown {
  baseExVat: number;
  vat: number;
  total: number;
  isFloorApplied: boolean;
  isCapped: boolean;
}

/**
 * Statutory SA Sheriff Commission for Sales in Execution.
 * Implements High Court Rule 68(5)(c)(xiv) & Magistrates' Court Annexure 2 Table C Item 2(d)(xvi):
 * - 6% on the first R 100,000
 * - 3.5% on R 100,001 to R 400,000
 * - 1.5% on the balance above R 400,000
 * - Minimum base commission: R 3,000 ex VAT (R 3,450 incl. 15% VAT) for any price > 0
 * - Maximum cap: R 40,000 ex VAT (R 46,000 incl. 15% VAT; cap reached at R 1,966,666.67)
 */
export function calculateSheriffCommissionZAR(
  purchasePriceZAR: number,
  isVatRegistered = true
): SheriffCommissionBreakdown {
  if (!Number.isFinite(purchasePriceZAR) || purchasePriceZAR <= 0) {
    return {
      baseExVat: 0,
      vat: 0,
      total: 0,
      isFloorApplied: false,
      isCapped: false,
    };
  }

  const tier1 = Math.min(purchasePriceZAR, RULE_68_SHERIFF_TARIFF.TIER1_MAX_ZAR) * RULE_68_SHERIFF_TARIFF.TIER1_RATE;
  const tier2 =
    Math.max(0, Math.min(purchasePriceZAR, RULE_68_SHERIFF_TARIFF.TIER2_MAX_ZAR) - RULE_68_SHERIFF_TARIFF.TIER1_MAX_ZAR) *
    RULE_68_SHERIFF_TARIFF.TIER2_RATE;
  const tier3 = Math.max(0, purchasePriceZAR - RULE_68_SHERIFF_TARIFF.TIER2_MAX_ZAR) * RULE_68_SHERIFF_TARIFF.TIER3_RATE;
  const rawBase = tier1 + tier2 + tier3;

  const isFloorApplied = rawBase < RULE_68_SHERIFF_TARIFF.MIN_BASE_EX_VAT_ZAR;
  const isCapped = rawBase > RULE_68_SHERIFF_TARIFF.MAX_BASE_EX_VAT_ZAR;
  const baseExVat = round2(
    Math.min(RULE_68_SHERIFF_TARIFF.MAX_BASE_EX_VAT_ZAR, Math.max(RULE_68_SHERIFF_TARIFF.MIN_BASE_EX_VAT_ZAR, rawBase))
  );
  const vat = isVatRegistered ? round2(baseExVat * SA_VAT_RATE) : 0;
  const total = round2(baseExVat + vat);

  return {
    baseExVat,
    vat,
    total,
    isFloorApplied,
    isCapped,
  };
}

export interface PrivateAuctionCommissionBreakdown {
  baseExVat: number;
  vat: number;
  total: number;
}

/**
 * Private / High-Street Auction buyer's premium commission calculator.
 */
export function calculatePrivateAuctionCommissionZAR(
  purchasePriceZAR: number,
  commissionPercent = 10,
  includeVat = true
): PrivateAuctionCommissionBreakdown {
  if (!Number.isFinite(purchasePriceZAR) || purchasePriceZAR <= 0) {
    return {
      baseExVat: 0,
      vat: 0,
      total: 0,
    };
  }

  const safePct = Math.max(0, Number.isFinite(commissionPercent) ? commissionPercent : 0);
  const baseExVat = round2(purchasePriceZAR * (safePct / 100));
  const vat = includeVat ? round2(baseExVat * SA_VAT_RATE) : 0;
  const total = round2(baseExVat + vat);

  return {
    baseExVat,
    vat,
    total,
  };
}

/**
 * Conservative municipal arrears buffer based on a percentage (default 10%) of Open Market Value.
 */
export function calculateUnknownArrearsBufferZAR(
  openMarketValueZAR: number,
  percent = 10
): number {
  if (!Number.isFinite(openMarketValueZAR) || openMarketValueZAR <= 0) {
    return 0;
  }
  const safePct = Number.isFinite(percent) ? Math.max(0, percent) : 0;
  return Math.round(openMarketValueZAR * (safePct / 100));
}

export interface AuctionBidHeadroomResult {
  reserveToMarketPercent: number | null;
  headroomZAR: number;
  isNoReserve: boolean;
}

/**
 * Factual Reserve Price vs. Max Bid / Target Bid headroom calculation.
 * Intentionally omits subjective triage bands so Buy Box Match remains the single verdict.
 */
export function calculateAuctionBidHeadroom(params: {
  openMarketValueZAR: number;
  reservePriceZAR: number;
  maxBidZAR: number;
  isNoReserve?: boolean;
}): AuctionBidHeadroomResult {
  const safeMaxBid = Number.isFinite(params.maxBidZAR) ? params.maxBidZAR : 0;

  if (
    params.isNoReserve ||
    !Number.isFinite(params.reservePriceZAR) ||
    params.reservePriceZAR <= 0
  ) {
    return {
      reserveToMarketPercent: null,
      headroomZAR: Math.round(safeMaxBid),
      isNoReserve: true,
    };
  }

  const safeOmv =
    Number.isFinite(params.openMarketValueZAR) && params.openMarketValueZAR > 0
      ? params.openMarketValueZAR
      : 0;
  const reserveToMarketPercent =
    safeOmv > 0 ? Number(((params.reservePriceZAR / safeOmv) * 100).toFixed(1)) : null;
  const headroomZAR = Math.round(safeMaxBid - params.reservePriceZAR);

  return {
    reserveToMarketPercent,
    headroomZAR,
    isNoReserve: false,
  };
}
