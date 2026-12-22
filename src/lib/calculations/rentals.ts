import { RentalProperty, Lease, ArchivedLease } from '@/types';
import { calculateMonthlyBondRepayment, calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { calculatePropertyArrears, getMonthKey, isLeaseActiveInMonth } from '@/lib/calculations/arrears';

export interface RentalTaxCalculationResult {
  entityType: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
  taxRate: number;
  taxRateLabel: string;
  annualCashflowZAR: number;
  sec13ShieldZAR: number;
  totalBadDebtZAR: number;
  taxableIncomeZAR: number;
  annualTaxZAR: number;
  monthlyTaxZAR: number;
  taxSavingsZAR: number;
  postTaxCashflowZAR: number;
  yieldPostTaxPercent: number;
  // Convenience aliases matching consumer variable names
  annualCashflow: number;
  sec13Shield: number;
  totalBadDebt: number;
  taxableIncome: number;
  postTaxCashflow: number;
  yieldPostTax: number;
}

/**
 * 1. Pure SARS Section 11(a) Income Tax Provision & Section 13sex Shield Calculator
 * Strictly deducts bond interest only (never capital repayments), allowable Section 11(a)
 * operating expenses (including communal services), bad-debt write-offs, and Section 13sex shields,
 * ensuring exact rand parity with portfolioSummarySelector's RENTAL TAX RESERVE.
 */
export function calculateRentalTaxProvision(
  property: RentalProperty,
  netMonthlyCashflowZAR?: number,
  defaultTaxEntityType?: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax',
  marginalTaxRatePercent?: number
): RentalTaxCalculationResult {
  const resolvedDefaultEntity: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax' =
    defaultTaxEntityType || 'Company (27%)';

  if (!property) {
    const rate =
      resolvedDefaultEntity === 'Individual (45%)'
        ? 0.45
        : resolvedDefaultEntity === 'Pre-Tax'
        ? 0
        : 0.27;
    const label =
      resolvedDefaultEntity === 'Individual (45%)'
        ? 'Individual 45%'
        : resolvedDefaultEntity === 'Pre-Tax'
        ? 'Pre-Tax 0%'
        : 'Company 27%';
    return {
      entityType: resolvedDefaultEntity,
      taxRate: rate,
      taxRateLabel: label,
      annualCashflowZAR: 0,
      sec13ShieldZAR: 0,
      totalBadDebtZAR: 0,
      taxableIncomeZAR: 0,
      annualTaxZAR: 0,
      monthlyTaxZAR: 0,
      taxSavingsZAR: 0,
      postTaxCashflowZAR: 0,
      yieldPostTaxPercent: 0,
      annualCashflow: 0,
      sec13Shield: 0,
      totalBadDebt: 0,
      taxableIncome: 0,
      postTaxCashflow: 0,
      yieldPostTax: 0,
    };
  }

  const cf = calculateRentalCashflow(property);
  const effectiveNetMonthly =
    netMonthlyCashflowZAR !== undefined ? netMonthlyCashflowZAR : cf.netMonthlyCashflowZAR;

  const sec11a = calculateRentalSec11aTax({
    rental: property,
    totalGrossZAR: cf.totalGrossIncomeZAR,
    leviesZAR: cf.effectiveLeviesZAR,
    insuranceMonthlyZAR: cf.monthlyInsuranceZAR,
    agentFeeZAR: cf.agencyCommissionZAR,
    defaultTaxEntityType:
      defaultTaxEntityType !== undefined
        ? defaultTaxEntityType
        : marginalTaxRatePercent !== undefined
        ? undefined
        : 'Company (27%)',
    marginalTaxRatePercent: marginalTaxRatePercent ?? 31.0,
  });

  const entityType = property.taxEntityTypeOverride || resolvedDefaultEntity;
  const taxRate = sec11a.taxRate;
  const taxRateLabel =
    entityType === 'Individual (45%)'
      ? 'Individual 45%'
      : entityType === 'Pre-Tax'
      ? 'Pre-Tax 0%'
      : !property.taxEntityTypeOverride &&
        defaultTaxEntityType === undefined &&
        marginalTaxRatePercent !== undefined
      ? `Marginal ${marginalTaxRatePercent}%`
      : 'Company 27%';

  const annualCashflowZAR = Math.max(0, effectiveNetMonthly * 12);
  const sec13ShieldZAR = property.section13sexAnnualShieldZAR || 0;
  const totalBadDebtZAR = (property.arrearsWriteOffs || []).reduce(
    (sum, w) => sum + (w.amountZAR || 0),
    0
  );
  const preShieldTaxableZAR = Math.max(0, sec11a.annualGrossRentZAR - sec11a.deductibleExpensesZAR);
  const taxableIncomeZAR = sec11a.taxableIncomeZAR;
  const annualTaxZAR = sec11a.annualTaxZAR;
  const monthlyTaxZAR = Math.round(annualTaxZAR / 12);
  const taxSavingsZAR =
    sec13ShieldZAR > 0
      ? Math.round(Math.min(preShieldTaxableZAR, sec13ShieldZAR) * taxRate)
      : 0;
  const postTaxCashflowZAR = effectiveNetMonthly - monthlyTaxZAR;
  const yieldPostTaxPercent =
    property.marketValueZAR > 0
      ? ((postTaxCashflowZAR * 12) / property.marketValueZAR) * 100
      : 0;

  return {
    entityType,
    taxRate,
    taxRateLabel,
    annualCashflowZAR,
    sec13ShieldZAR,
    totalBadDebtZAR,
    taxableIncomeZAR,
    annualTaxZAR,
    monthlyTaxZAR,
    taxSavingsZAR,
    postTaxCashflowZAR,
    yieldPostTaxPercent,
    // Aliases
    annualCashflow: annualCashflowZAR,
    sec13Shield: sec13ShieldZAR,
    totalBadDebt: totalBadDebtZAR,
    taxableIncome: taxableIncomeZAR,
    postTaxCashflow: postTaxCashflowZAR,
    yieldPostTax: yieldPostTaxPercent,
  };
}

/**
 * 2. Pure Gross Yield Calculator
 * Extracted from lines 1184–1187 of src/app/rentals/page.tsx.
 */
export function calculateGrossYield(totalGrossIncomeZAR: number, marketValueZAR: number): number {
  if (!marketValueZAR || marketValueZAR <= 0) return 0;
  return ((totalGrossIncomeZAR * 12) / marketValueZAR) * 100;
}

/**
 * 3. BRRRR Refinance Parameter Estimator
 * Extracted from lines 708–716 of src/app/rentals/page.tsx.
 * Reuses the canonical calculateMonthlyBondRepayment() from @/lib/calculations/propertyMetrics.
 */
export interface BrrrrRefinanceProposal {
  estimatedNewValuationZAR: number;
  targetBondBalanceZAR: number;
  cashEquityPulledOutZAR: number;
  newBondBalanceZAR: number;
  estimatedMonthlyBondRepaymentZAR: number;
  ltvPercent: number;
}

export function calculateBrrrrRefinanceProposal(
  currentValuationZAR: number,
  currentBondBalanceZAR: number,
  interestRatePercent: number = 11.5,
  loanYears: number = 20,
  targetLtvRatio: number = 0.70
): BrrrrRefinanceProposal {
  const estNewVal = Math.round(((currentValuationZAR || 0) * 1.15) / 50000) * 50000;
  const targetBond = Math.round((estNewVal * targetLtvRatio) / 10000) * 10000;
  const defaultCashOut = Math.max(0, targetBond - (currentBondBalanceZAR || 0));
  const newBond = (currentBondBalanceZAR || 0) + defaultCashOut;

  const estPmt = calculateMonthlyBondRepayment(newBond, interestRatePercent, loanYears);
  const ltvPercent = estNewVal > 0 ? (newBond / estNewVal) * 100 : 0;

  return {
    estimatedNewValuationZAR: estNewVal,
    targetBondBalanceZAR: targetBond,
    cashEquityPulledOutZAR: defaultCashOut,
    newBondBalanceZAR: newBond,
    estimatedMonthlyBondRepaymentZAR: estPmt,
    ltvPercent,
  };
}

/**
 * 4. Agency Commission & VAT Fee Calculator
 * Extracted from lines 897–899 and 1539–1546 of src/app/rentals/page.tsx.
 */
export interface AgencyFeeResult {
  monthlyAgentFeeZAR: number;
  effectiveCommissionPercent: number;
  vatApplied: boolean;
}

export function calculateAgencyCommission(
  grossRentZAR: number,
  commissionPercent: number,
  vatApplicable: boolean = true,
  agencyName?: string
): AgencyFeeResult {
  const isVatExemptVendor = agencyName?.trim().toLowerCase() === 'igrow rentals';
  const effectiveVat = !isVatExemptVendor && vatApplicable;
  const baseComm = (grossRentZAR || 0) * ((commissionPercent || 0) / 100);
  const monthlyAgentFeeZAR = Math.round(baseComm * (effectiveVat ? 1.15 : 1.0));
  const effectiveCommissionPercent = grossRentZAR > 0 ? Number(((monthlyAgentFeeZAR / grossRentZAR) * 100).toFixed(1)) : (commissionPercent || 0);

  return {
    monthlyAgentFeeZAR,
    effectiveCommissionPercent,
    vatApplied: effectiveVat,
  };
}

/**
 * 5. Disposal Realized Sale Metrics
 * Extracted from lines 2729–2733 of src/app/rentals/page.tsx.
 */
export interface DisposalOptions {
  exitCommissionPercent?: number; // e.g. 5.75% default or 0% override
  bondCancellationFeeZAR?: number; // e.g. 5200 ZAR
  earlyTerminationNoticeGiven?: boolean; // Defaults to true
  earlyPenaltyZAR?: number; // Custom bank penalty quote or auto-calculated
  bondInterestRatePercent?: number; // e.g. 11.5%
  hasActiveBond?: boolean;
  defaultBondCancellationFeeZAR?: number; // Defaults to 5200
}

export interface DisposalMetrics {
  grossCapitalGainZAR: number;
  capitalGainPercent: number;
  netCashProceedsZAR: number;
  rawNetProceedsZAR: number;
  shortfallToSettleZAR: number;
  exitCommissionZAR: number;
  bondCancellationFeeZAR: number;
  earlyPenaltyZAR: number;
  totalExitFrictionZAR: number;
}

export function calculateDisposalMetrics(
  actualSalePriceZAR: number,
  purchasePriceZAR: number,
  outstandingBondBalanceZAR: number = 0,
  options?: DisposalOptions
): DisposalMetrics {
  const sale = actualSalePriceZAR || 0;
  const purchase = purchasePriceZAR || 0;
  const bond = outstandingBondBalanceZAR || 0;
  const grossCapitalGainZAR = sale - purchase;
  const capitalGainPercent = purchase > 0 ? (grossCapitalGainZAR / purchase) * 100 : 0;

  const hasBond = options?.hasActiveBond !== undefined
    ? options.hasActiveBond
    : bond > 0;

  const defaultBondCancel = options?.defaultBondCancellationFeeZAR ?? 5200;
  // Point 2: Strict Zero-Override Guard
  const bondCancellationFeeZAR = !hasBond
    ? 0
    : (options?.bondCancellationFeeZAR !== undefined && options?.bondCancellationFeeZAR !== null
        ? options.bondCancellationFeeZAR
        : defaultBondCancel);

  const exitCommRate = options?.exitCommissionPercent ?? 0;
  const exitCommissionZAR = Math.round(sale * (exitCommRate / 100));

  let earlyPenaltyZAR = 0;
  if (hasBond && options?.earlyTerminationNoticeGiven === false) {
    if (options?.earlyPenaltyZAR !== undefined && options?.earlyPenaltyZAR !== null) {
      earlyPenaltyZAR = Math.max(0, options.earlyPenaltyZAR);
    } else {
      const rate = options?.bondInterestRatePercent ?? 11.5;
      earlyPenaltyZAR = Math.round(bond * (rate / 100) * (90 / 365));
    }
  }

  const totalExitFrictionZAR = exitCommissionZAR + bondCancellationFeeZAR + earlyPenaltyZAR;
  const rawNetProceedsZAR = sale - bond - totalExitFrictionZAR;
  const netCashProceedsZAR = Math.max(0, rawNetProceedsZAR);
  const shortfallToSettleZAR = Math.max(0, -rawNetProceedsZAR);

  return {
    grossCapitalGainZAR,
    capitalGainPercent,
    netCashProceedsZAR,
    rawNetProceedsZAR,
    shortfallToSettleZAR,
    exitCommissionZAR,
    bondCancellationFeeZAR,
    earlyPenaltyZAR,
    totalExitFrictionZAR,
  };
}

/**
 * 6. Aggregate Rental Portfolio KPIs
 * Extracted from lines 989–991 and 1056–1098 of src/app/rentals/page.tsx.
 */
export interface AggregateRentalPortfolioKPIs {
  totalRentalAssetValueZAR: number;
  totalGrossMonthlyRentZAR: number;
  totalAnnualGrossRentZAR: number;
  activeCount: number;
  soldCount: number;
}

export function calculateAggregateRentalKPIs(rentals: RentalProperty[] = []): AggregateRentalPortfolioKPIs {
  const list = rentals || [];
  const activeRentals = list.filter((r) => r && r.status !== 'Sold');
  const soldRentals = list.filter((r) => r && r.status === 'Sold');
  const totalRentalAssetValueZAR = activeRentals.reduce((sum, r) => sum + (r.marketValueZAR || r.purchasePriceZAR || 0), 0);
  const totalGrossMonthlyRentZAR = activeRentals.reduce(
    (sum, r) => sum + calculateRentalCashflow(r).grossRentZAR,
    0
  );

  return {
    totalRentalAssetValueZAR,
    totalGrossMonthlyRentZAR,
    totalAnnualGrossRentZAR: totalGrossMonthlyRentZAR * 12,
    activeCount: activeRentals.length,
    soldCount: soldRentals.length,
  };
}

/**
 * Derives the pre-VAT base agency commission percentage from an edited monthly fee (ZAR).
 * Backs out 15% VAT when `vatApplicable` is true to prevent VAT double-taxation.
 */
export function deriveBaseCommissionPercentFromFee(
  monthlyFeeZAR: number,
  grossRentZAR: number,
  vatApplicable: boolean,
  fallbackPercent: number = 8
): number {
  if (!grossRentZAR || grossRentZAR <= 0) return fallbackPercent;
  const exVatFee = vatApplicable ? monthlyFeeZAR / 1.15 : monthlyFeeZAR;
  return Number(((exVatFee / grossRentZAR) * 100).toFixed(2));
}

export interface ConsolidatedUnitRow {
  lease: Lease;
  isActive: boolean;
  isSubmetered: boolean;
  baseRentZAR: number;
  utilityShareZAR: number;
  totalInflowZAR: number;
}

export interface ConsolidatedStatementBreakdown {
  activeLeases: Lease[];
  activeUnitCount: number;
  rows: ConsolidatedUnitRow[];
  residentialRentZAR: number;
  ancillaryNetZAR: number;
  ancillaryVatZAR: number;
  consolidatedBaseRentZAR: number;
  consolidatedGrandTotalZAR: number;
}

/**
 * Computes consolidated multi-unit statement rows and totals so the "All Units"
 * master roll matches individual active leases (both 'Occupied' and 'Notice Given')
 * and reconciles utility rounding remainders to the exact cent/rand.
 */
export function calculateConsolidatedStatementBreakdown(
  rental: RentalProperty,
  currentTenantUtilitiesZAR: number
): ConsolidatedStatementBreakdown {
  const leases = rental.leases || [];
  const activeLeases = leases.filter((l) => l.status !== 'Vacant');
  const activeUnitCount = activeLeases.length;

  const isUnitSubmetered = (lease: Lease): boolean =>
    rental.utilityType === 'prepaid_submeter' ||
    (rental.utilityType === 'hybrid' &&
      !lease.unitName.toLowerCase().includes('main') &&
      activeUnitCount > 1);

  const eligibleIndexes: number[] = [];
  leases.forEach((lease, idx) => {
    if (lease.status !== 'Vacant' && !isUnitSubmetered(lease)) {
      eligibleIndexes.push(idx);
    }
  });

  const roundedUtilities = Math.max(0, Math.round(currentTenantUtilitiesZAR || 0));
  const utilityShares = new Array<number>(leases.length).fill(0);
  if (eligibleIndexes.length > 0 && roundedUtilities > 0) {
    const baseShare = Math.floor(roundedUtilities / eligibleIndexes.length);
    let remainder = roundedUtilities - baseShare * eligibleIndexes.length;
    for (const idx of eligibleIndexes) {
      const extra = remainder > 0 ? 1 : 0;
      utilityShares[idx] = baseShare + extra;
      remainder -= extra;
    }
  }

  const rows: ConsolidatedUnitRow[] = leases.map((lease, idx) => {
    const isActive = lease.status !== 'Vacant';
    const isSubmetered = isUnitSubmetered(lease);
    const baseRentZAR = isActive ? (lease.monthlyRentZAR || 0) : 0;
    const utilityShareZAR = utilityShares[idx];
    return {
      lease,
      isActive,
      isSubmetered,
      baseRentZAR,
      utilityShareZAR,
      totalInflowZAR: baseRentZAR + utilityShareZAR,
    };
  });

  const residentialRentZAR = rows.reduce((s, row) => s + row.baseRentZAR, 0);
  const ancillary = rental.ancillaryIncomes || [];
  const ancillaryNetZAR = ancillary.reduce((s, a) => s + (a.monthlyRentZAR || 0), 0);
  const ancillaryVatZAR = ancillary.reduce(
    (s, a) => s + (a.vatApplicable ? Math.round((a.monthlyRentZAR || 0) * 0.15) : 0),
    0
  );
  const consolidatedBaseRentZAR = residentialRentZAR + ancillaryNetZAR;

  return {
    activeLeases,
    activeUnitCount,
    rows,
    residentialRentZAR,
    ancillaryNetZAR,
    ancillaryVatZAR,
    consolidatedBaseRentZAR,
    consolidatedGrandTotalZAR: consolidatedBaseRentZAR + roundedUtilities,
  };
}

/**
 * 7. SARS Section 11(a) Property Annual Tax Provision Calculator
 * Computes taxable income and tax liability strictly deducting bond interest (capital repayment excluded),
 * rates, levies, agency fees, maintenance reserve, insurance, prepaid vending fees, and bad debt write-offs,
 * minus Section 13sex allowances.
 */
export interface RentalSec11aTaxParams {
  rental: RentalProperty;
  totalGrossZAR: number;
  leviesZAR: number;
  insuranceMonthlyZAR: number;
  agentFeeZAR: number;
  defaultTaxEntityType?: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
  marginalTaxRatePercent?: number;
}

export interface RentalSec11aTaxResult {
  annualGrossRentZAR: number;
  annualBondInterestZAR: number;
  deductibleExpensesZAR: number;
  taxableIncomeZAR: number;
  taxRate: number;
  annualTaxZAR: number;
  annualTax: number;
}

export function calculateRentalSec11aTax({
  rental,
  totalGrossZAR,
  leviesZAR,
  insuranceMonthlyZAR,
  agentFeeZAR,
  defaultTaxEntityType,
  marginalTaxRatePercent = 31.0,
}: RentalSec11aTaxParams): RentalSec11aTaxResult {
  const annualGrossRentZAR = totalGrossZAR * 12;
  const annualBondInterestZAR = (rental.outstandingBondBalanceZAR && rental.bondInterestRatePercent)
    ? Math.round(rental.outstandingBondBalanceZAR * (rental.bondInterestRatePercent / 100))
    : 0;
  const annualRates = (rental.monthlyRatesTaxesZAR || 0) * 12;
  const annualLevies = leviesZAR * 12;
  const annualAgentFee = agentFeeZAR * 12;
  const annualMaintenance = (rental.monthlyMaintenanceReserveZAR || 0) * 12;
  const annualInsurance = insuranceMonthlyZAR * 12;
  const annualPrepaidVending = (rental.monthlyPrepaidVendingFeeZAR || 0) * 12;
  const annualCommunalServices = (rental.monthlyCommunalServicesZAR || 0) * 12;
  const propBadDebt = (rental.arrearsWriteOffs || []).reduce((sum, w) => sum + (w.amountZAR || 0), 0);

  const deductibleExpensesZAR =
    annualRates +
    annualLevies +
    annualAgentFee +
    annualMaintenance +
    annualInsurance +
    annualPrepaidVending +
    annualCommunalServices +
    propBadDebt +
    annualBondInterestZAR;

  const propSec13Shield = rental.section13sexAnnualShieldZAR || 0;
  const taxableIncomeZAR = Math.max(0, annualGrossRentZAR - deductibleExpensesZAR - propSec13Shield);

  let taxRate = 0.31;
  if (rental.taxEntityTypeOverride === 'Individual (45%)') {
    taxRate = 0.45;
  } else if (rental.taxEntityTypeOverride === 'Company (27%)') {
    taxRate = 0.27;
  } else if (rental.taxEntityTypeOverride === 'Pre-Tax') {
    taxRate = 0;
  } else if (defaultTaxEntityType === 'Company (27%)') {
    taxRate = 0.27;
  } else if (defaultTaxEntityType === 'Individual (45%)') {
    taxRate = 0.45;
  } else if (defaultTaxEntityType === 'Pre-Tax') {
    taxRate = 0;
  } else {
    taxRate = marginalTaxRatePercent / 100;
  }

  const annualTaxZAR = Math.round(taxableIncomeZAR * taxRate);

  return {
    annualGrossRentZAR,
    annualBondInterestZAR,
    deductibleExpensesZAR,
    taxableIncomeZAR,
    taxRate,
    annualTaxZAR,
    annualTax: annualTaxZAR,
  };
}

/**
 * 6. Historical / Archived Lease Active Month Checker
 * Evaluates whether an archived tenant lease was active in a given billing month ('YYYY-MM').
 */
export function isArchivedLeaseActiveInMonth(lease: Partial<ArchivedLease>, monthKey: string): boolean {
  if (lease.leaseStartDate) {
    const startKey = getMonthKey(lease.leaseStartDate);
    if (monthKey < startKey) return false;
  }
  // Vacation date marks actual move-out cutoff; fallback to leaseEndDate
  const exitDateStr = lease.vacationDate || lease.leaseEndDate;
  if (exitDateStr) {
    const endKey = getMonthKey(exitDateStr);
    if (monthKey > endKey) return false;
  }
  return true;
}

/**
 * 7. Multi-Let Property Status Reconciliation Engine
 * Automatically sets aggregate property.status based on multi-unit occupancy states:
 * - 'Occupied': All units are occupied.
 * - 'Notice Given': At least one unit on notice, but none fully vacant.
 * - 'Partially Vacant': At least one unit vacant in a multi-unit property (with others occupied/notice).
 * - 'Vacant': All units vacant (or single unit vacant).
 */
export function reconcilePropertyStatus(leases?: Lease[]): RentalProperty['status'] {
  if (!leases || leases.length === 0) return 'Vacant';
  const total = leases.length;
  const vacantCount = leases.filter((l) => l.status === 'Vacant').length;
  const noticeCount = leases.filter((l) => l.status === 'Notice Given').length;

  if (vacantCount === total) return 'Vacant';
  if (vacantCount > 0) return total > 1 ? 'Partially Vacant' : 'Vacant';
  if (noticeCount > 0) return 'Notice Given';
  return 'Occupied';
}

/**
 * 8. Portfolio Time-Weighted Physical Occupancy Rate YTD Calculator
 * Calculates the percentage of active lettable unit-months tenanted vs. available
 * across elapsed months of the current South African tax year (starting 1 March).
 *
 * Guardrail (Feedback 1): De-duplicates unit-months across active and archived leases by
 * grouping on unit identifier and clamping each physical unit's tenanted count to at most 1 per month.
 */
export interface PortfolioOccupancyResult {
  totalUnitMonths: number;
  occupiedUnitMonths: number;
  vacantUnitMonths: number;
  occupancyRatePercent: number;
  underwritingTargetPercent: number;
  variancePercent: number;
  elapsedMonths: number;
}

export function calculatePortfolioOccupancyYtd(
  rentals: RentalProperty[],
  referenceDate: Date = new Date(),
  underwritingTargetPercent = 95.0
): PortfolioOccupancyResult {
  const activeRentals = (rentals || []).filter((r) => r && r.status !== 'Sold');
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth(); // 0 = Jan, 1 = Feb, 2 = Mar...

  // SA Tax Year starts 1 March
  const startYear = month >= 2 ? year : year - 1;
  const elapsedMonths = Math.min(12, Math.max(1, month >= 2 ? month - 2 + 1 : 10 + (month + 1)));

  // Generate elapsed tax year month keys in format 'YYYY-MM'
  const elapsedMonthKeys: string[] = [];
  for (let i = 0; i < elapsedMonths; i++) {
    const calendarMonth = (2 + i) % 12; // 2 = March (0-indexed)
    const calendarYear = 2 + i >= 12 ? startYear + 1 : startYear;
    elapsedMonthKeys.push(`${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}`);
  }

  let totalUnitMonths = 0;
  let occupiedUnitMonths = 0;

  activeRentals.forEach((rental) => {
    const purchaseMonth = rental.purchaseDate ? getMonthKey(rental.purchaseDate) : undefined;

    // Group active and archived leases by normalized unit identifier (unitName or unit index)
    const unitMap = new Map<string, { activeLeases: Lease[]; archivedLeases: ArchivedLease[] }>();

    if (rental.leases && rental.leases.length > 0) {
      rental.leases.forEach((l, idx) => {
        const key = (l.unitName || `Unit ${idx + 1}`).trim().toLowerCase();
        if (!unitMap.has(key)) {
          unitMap.set(key, { activeLeases: [], archivedLeases: [] });
        }
        unitMap.get(key)!.activeLeases.push(l);
      });
    }

    if (rental.archivedLeases && rental.archivedLeases.length > 0) {
      rental.archivedLeases.forEach((al, idx) => {
        const key = (al.unitName || `Unit ${idx + 1}`).trim().toLowerCase();
        if (!unitMap.has(key)) {
          unitMap.set(key, { activeLeases: [], archivedLeases: [] });
        }
        unitMap.get(key)!.archivedLeases.push(al);
      });
    }

    elapsedMonthKeys.forEach((monthKey) => {
      // If property was acquired after this month, it was not yet owned/available
      if (purchaseMonth && monthKey < purchaseMonth) {
        return;
      }

      if (unitMap.size > 0) {
        unitMap.forEach((unitData) => {
          totalUnitMonths += 1;
          // Clamped boolean: evaluated at most once per physical unit-month
          const isTenanted =
            unitData.activeLeases.some((l) => isLeaseActiveInMonth(l, monthKey)) ||
            unitData.archivedLeases.some((al) => isArchivedLeaseActiveInMonth(al, monthKey));

          if (isTenanted) {
            occupiedUnitMonths += 1;
          }
        });
      } else {
        totalUnitMonths += 1;
        if (
          rental.status === 'Occupied' ||
          rental.status === 'Notice Given' ||
          rental.status === 'Partially Vacant'
        ) {
          occupiedUnitMonths += 1;
        }
      }
    });
  });

  const vacantUnitMonths = Math.max(0, totalUnitMonths - occupiedUnitMonths);
  const occupancyRatePercent =
    totalUnitMonths > 0 ? (occupiedUnitMonths / totalUnitMonths) * 100 : 100;
  const variancePercent = occupancyRatePercent - underwritingTargetPercent;

  return {
    totalUnitMonths,
    occupiedUnitMonths,
    vacantUnitMonths,
    occupancyRatePercent,
    underwritingTargetPercent,
    variancePercent,
    elapsedMonths,
  };
}

/**
 * 9. South African Tax Year Period Helper (1 March – 28/29 February)
 */
export interface SaTaxYearInfo {
  startYear: number;
  endYear: number;
  startDateStr: string;
  endDateStr: string;
  elapsedMonths: number;
  elapsedMonthKeys: string[];
  label: string;
}

export function getSaTaxYearInfo(targetDate: Date = new Date()): SaTaxYearInfo {
  const year = targetDate.getFullYear();
  const month = targetDate.getMonth(); // 0 = Jan, 1 = Feb, 2 = Mar...

  const startYear = month >= 2 ? year : year - 1;
  const endYear = startYear + 1;
  const startDateStr = `${startYear}-03-01`;
  const isLeap = (endYear % 4 === 0 && endYear % 100 !== 0) || endYear % 400 === 0;
  const endDateStr = `${endYear}-02-${isLeap ? '29' : '28'}`;

  const rawElapsed = month >= 2 ? month - 2 + 1 : 10 + (month + 1);
  const elapsedMonths = Math.min(12, Math.max(1, rawElapsed));

  const elapsedMonthKeys: string[] = [];
  for (let i = 0; i < elapsedMonths; i++) {
    const calendarMonth = (2 + i) % 12;
    const calendarYear = 2 + i >= 12 ? startYear + 1 : startYear;
    elapsedMonthKeys.push(`${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}`);
  }

  const label = `SA Tax Year ${startYear}/${String(endYear).slice(2)} (1 Mar ${startYear} – ${isLeap ? '29' : '28'} Feb ${endYear})`;

  return {
    startYear,
    endYear,
    startDateStr,
    endDateStr,
    elapsedMonths,
    elapsedMonthKeys,
    label,
  };
}

/**
 * 10. Portfolio Actuals YTD vs. Budget Engine (SA Tax Year)
 * - Uses canonical calculateRentalCashflow(property) for budget rent, OpEx, and net cashflow.
 * - Pro-rates each property's budget strictly over elapsed tax-year months >= purchaseDate.
 * - Strips municipal utility recoveries from TenantPaymentRecord collected rent by capping
 *   each (lease, periodMonth) bucket at its billed base rent.
 * - Rolls resolved maintenanceHistory invoices inside the SA tax year into YTD actual OpEx
 *   and flags OpEx / Interest as estimated whenever no actual ledger or maintenance items exist.
 */
export interface PortfolioActualsVsBudgetYtdResult {
  activeRentals: RentalProperty[];
  taxYearInfo: SaTaxYearInfo;
  elapsedMonths: number;
  budgetedGrossRentYTD: number;
  budgetedOpexYTD: number;
  budgetedBondPaymentYTD: number;
  budgetedSec11aInterestYTD: number;
  budgetedNetCashflowYTD: number;
  effectiveActualRent: number;
  effectiveActualOpex: number;
  effectiveActualInterest: number;
  effectiveActualNet: number;
  resolvedMaintenanceYtdZAR: number;
  rentVarianceZAR: number;
  rentVariancePercent: number;
  opexVarianceZAR: number;
  opexVariancePercent: number;
  netVarianceZAR: number;
  totalCumulativeArrears: number;
  currentTaxYearArrears: number;
  hasTransactions: boolean;
  hasExpenseTransactions: boolean;
  hasInterestTransactions: boolean;
  hasLoggedPaymentRecords: boolean;
  isOpexEstimated: boolean;
  isInterestEstimated: boolean;
  occupancy: PortfolioOccupancyResult;
}

export function calculatePortfolioActualsVsBudgetYtd(
  rentals: RentalProperty[],
  referenceDate: Date = new Date()
): PortfolioActualsVsBudgetYtdResult {
  const active = (rentals || []).filter((r) => r && r.status !== 'Sold');
  const taxInfo = getSaTaxYearInfo(referenceDate);
  const months = taxInfo.elapsedMonths;
  const elapsedMonthKeys = taxInfo.elapsedMonthKeys;
  const taxYearStartMonth = `${taxInfo.startYear}-03`;
  const currentMonthKey = getMonthKey(referenceDate);

  let budgetedGrossRent = 0;
  let budgetedOpex = 0;
  let budgetedBond = 0;
  let budgetedSec11a = 0;

  let effectiveRentTotal = 0;
  let effectiveOpexTotal = 0;
  let effectiveInterestTotal = 0;
  let effectiveBondOutflowTotal = 0;
  let totalTransactions = 0;
  let hasRentTx = false;
  let hasExpenseTx = false;
  let hasInterestTx = false;
  let hasBondTx = false;

  let resolvedMaintenanceYtdZAR = 0;
  let loggedPaymentRecords = false;

  let taxYearArrears = 0;
  let totalCumulativeArrearsZAR = 0;

  active.forEach((r) => {
    const cf = calculateRentalCashflow(r);
    const purchaseMonth = r.purchaseDate ? getMonthKey(r.purchaseDate) : undefined;
    const ownedMonths = purchaseMonth
      ? elapsedMonthKeys.filter((mk) => mk >= purchaseMonth).length
      : months;

    const monthlyInterest =
      r.outstandingBondBalanceZAR && r.bondInterestRatePercent
        ? Math.round((r.outstandingBondBalanceZAR * (r.bondInterestRatePercent / 100)) / 12)
        : 0;

    const propBudgetedRent = cf.totalGrossIncomeZAR * ownedMonths;
    const propBudgetedOpex = cf.monthlyOperatingExpensesZAR * ownedMonths;
    const propBudgetedMaintenanceReserve = (r.monthlyMaintenanceReserveZAR || 0) * ownedMonths;
    const propBudgetedFixedOpex = propBudgetedOpex - propBudgetedMaintenanceReserve;
    const propBudgetedBond = (r.monthlyBondPaymentZAR || 0) * ownedMonths;
    const propBudgetedSec11a = monthlyInterest * ownedMonths;

    budgetedGrossRent += propBudgetedRent;
    budgetedOpex += propBudgetedOpex;
    budgetedBond += propBudgetedBond;
    budgetedSec11a += propBudgetedSec11a;

    // Audited ledger transactions inside SA tax year (tracked per property for accurate blending)
    let propActualGrossRentTx = 0;
    let propHasRentTx = false;
    let propActualOpexTx = 0;
    let propHasExpenseTx = false;
    let propHasMaintenanceTx = false;
    let propActualBondInterestTx = 0;
    let propHasInterestTx = false;
    let propActualBondCapitalTx = 0;
    let propHasCapitalTx = false;

    (r.transactions || []).forEach((tx) => {
      if (tx.date >= taxInfo.startDateStr && tx.date <= taxInfo.endDateStr) {
        totalTransactions += 1;
        const amt = tx.amountZAR || 0;
        if (tx.category === 'gross_rent') {
          propActualGrossRentTx += amt;
          propHasRentTx = true;
          hasRentTx = true;
        } else if (
          tx.category === 'rates_taxes' ||
          tx.category === 'levies' ||
          tx.category === 'agent_commission' ||
          tx.category === 'repairs_maintenance' ||
          tx.category === 'insurance' ||
          tx.category === 'other'
        ) {
          propActualOpexTx += amt;
          propHasExpenseTx = true;
          hasExpenseTx = true;
          if (tx.category === 'repairs_maintenance') {
            propHasMaintenanceTx = true;
          }
        } else if (tx.category === 'bond_interest') {
          propActualBondInterestTx += amt;
          propHasInterestTx = true;
          hasInterestTx = true;
          hasBondTx = true;
        } else if (tx.category === 'bond_capital') {
          propActualBondCapitalTx += amt;
          propHasCapitalTx = true;
          hasBondTx = true;
        }
      }
    });

    // Resolved maintenance invoices inside SA tax year
    let propResolvedMaintenanceYtd = 0;
    (r.maintenanceHistory || []).forEach((m) => {
      if (
        m.status === 'Resolved' &&
        (m.costZAR || 0) > 0 &&
        m.dateLogged >= taxInfo.startDateStr &&
        m.dateLogged <= taxInfo.endDateStr
      ) {
        propResolvedMaintenanceYtd += m.costZAR;
        resolvedMaintenanceYtdZAR += m.costZAR;
      }
    });

    // Per-property YTD OpEx accounting:
    // - If expense ledger tx exist, use them (+ resolved maintenance if repairs_maintenance wasn't logged in tx).
    // - If zero expense ledger tx exist but resolved maintenance invoices exist, REPLACE only the budgeted
    //   maintenance reserve slice with actual resolved maintenance while retaining budgeted fixed recurring costs.
    // - Otherwise fall back to full budgeted OpEx estimate.
    if (propHasExpenseTx) {
      effectiveOpexTotal +=
        propActualOpexTx + (propHasMaintenanceTx ? 0 : propResolvedMaintenanceYtd);
    } else if (propResolvedMaintenanceYtd > 0) {
      effectiveOpexTotal += propBudgetedFixedOpex + propResolvedMaintenanceYtd;
    } else {
      effectiveOpexTotal += propBudgetedOpex;
    }

    // Arrears & ledger lookup (used for both utility-stripped rent caps and tax-year arrears)
    const arrearsResult = calculatePropertyArrears(r, referenceDate);
    totalCumulativeArrearsZAR += Math.max(0, arrearsResult.totalArrearsZAR);

    const taxYearLedgerItems = (arrearsResult.ledger || []).filter(
      (item) => item.month >= taxYearStartMonth && item.month <= currentMonthKey
    );
    const propTaxYearArrears = taxYearLedgerItems.reduce(
      (sum, item) => sum + Math.max(0, item.netVariance),
      0
    );
    taxYearArrears += propTaxYearArrears;

    const consolidatedBaseRentByMonth = new Map<string, number>();
    (arrearsResult.ledger || []).forEach((item) => {
      consolidatedBaseRentByMonth.set(item.month, item.baseRent);
    });

    const leaseBaseRentById = new Map<string, number>();
    (r.leases || []).forEach((l) => {
      leaseBaseRentById.set(l.id, l.monthlyRentZAR || 0);
    });
    (r.archivedLeases || []).forEach((al) => {
      if (!leaseBaseRentById.has(al.id)) {
        leaseBaseRentById.set(al.id, al.monthlyRentZAR || 0);
      }
    });

    // Group tenant payments in the SA tax year by (leaseId | 'all', periodMonth) and cap each
    // bucket at billed base rent so municipal utility recoveries never inflate Collected Rent.
    const periodRentBuckets = new Map<string, { leaseId?: string; periodMonth: string; sumZAR: number }>();
    let propLoggedPaymentRecords = false;
    let propActualPaymentRecordsGrossRent = 0;

    (r.paymentRecords || []).forEach((p) => {
      if (p.paymentDate >= taxInfo.startDateStr && p.paymentDate <= taxInfo.endDateStr) {
        propLoggedPaymentRecords = true;
        loggedPaymentRecords = true;
        if (p.allocations && p.allocations.length > 0) {
          p.allocations.forEach((alloc) => {
            const allocMeta = alloc as { periodMonth: string; amountZAR: number; category?: string; type?: string };
            if (allocMeta.category === 'utilities' || allocMeta.type === 'utilities') {
              return;
            }
            const mKey = allocMeta.periodMonth || p.periodMonth || getMonthKey(p.paymentDate);
            const bucketKey = `${p.leaseId || 'all'}::${mKey}`;
            const existing = periodRentBuckets.get(bucketKey);
            if (existing) {
              existing.sumZAR += allocMeta.amountZAR || 0;
            } else {
              periodRentBuckets.set(bucketKey, {
                leaseId: p.leaseId,
                periodMonth: mKey,
                sumZAR: allocMeta.amountZAR || 0,
              });
            }
          });
        } else {
          const mKey = p.periodMonth || getMonthKey(p.paymentDate);
          const bucketKey = `${p.leaseId || 'all'}::${mKey}`;
          const existing = periodRentBuckets.get(bucketKey);
          if (existing) {
            existing.sumZAR += p.amountReceivedZAR || 0;
          } else {
            periodRentBuckets.set(bucketKey, {
              leaseId: p.leaseId,
              periodMonth: mKey,
              sumZAR: p.amountReceivedZAR || 0,
            });
          }
        }
      }
    });

    periodRentBuckets.forEach(({ leaseId, periodMonth, sumZAR }) => {
      let baseRentCap = 0;
      if (leaseId && leaseBaseRentById.has(leaseId)) {
        baseRentCap = leaseBaseRentById.get(leaseId) || 0;
      } else if (consolidatedBaseRentByMonth.has(periodMonth)) {
        baseRentCap = consolidatedBaseRentByMonth.get(periodMonth) || 0;
      }
      if (baseRentCap <= 0) {
        baseRentCap = cf.grossRentZAR > 0 ? cf.grossRentZAR : cf.totalGrossIncomeZAR;
      }
      const rentOnlyAmount = baseRentCap > 0 ? Math.min(sumZAR, baseRentCap) : sumZAR;
      propActualPaymentRecordsGrossRent += Math.round(rentOnlyAmount);
    });

    // Per-property YTD Rent, Sec 11(a) Interest & Bond Outflow blending
    if (propHasRentTx) {
      effectiveRentTotal += propActualGrossRentTx;
    } else if (propLoggedPaymentRecords) {
      effectiveRentTotal += propActualPaymentRecordsGrossRent;
    } else {
      effectiveRentTotal += Math.max(0, propBudgetedRent - propTaxYearArrears);
    }

    effectiveInterestTotal += propHasInterestTx ? propActualBondInterestTx : propBudgetedSec11a;

    if (propHasInterestTx && propHasCapitalTx) {
      effectiveBondOutflowTotal += propActualBondInterestTx + propActualBondCapitalTx;
    } else if (propHasInterestTx) {
      // Logging bond_interest alone preserves budgeted bond capital slice
      effectiveBondOutflowTotal +=
        propActualBondInterestTx + Math.max(0, propBudgetedBond - propBudgetedSec11a);
    } else if (propHasCapitalTx) {
      effectiveBondOutflowTotal += propBudgetedSec11a + propActualBondCapitalTx;
    } else {
      effectiveBondOutflowTotal += propBudgetedBond;
    }
  });

  const budgetedNetCashflow = budgetedGrossRent - budgetedOpex - budgetedBond;
  const hasTx = totalTransactions > 0;

  const effectiveRent = effectiveRentTotal;

  const isOpexEstimated = !hasExpenseTx && resolvedMaintenanceYtdZAR === 0;
  const effectiveOpex = effectiveOpexTotal;

  const isInterestEstimated = !hasInterestTx;
  const effectiveInterest = effectiveInterestTotal;

  const effectiveBondOutflow = effectiveBondOutflowTotal;
  const effectiveNet = effectiveRent - effectiveOpex - effectiveBondOutflow;

  const rentVariance = effectiveRent - budgetedGrossRent;
  const rentVariancePct = budgetedGrossRent > 0 ? (effectiveRent / budgetedGrossRent) * 100 : 100;

  const opexVariance = effectiveOpex - budgetedOpex;
  const opexVariancePct = budgetedOpex > 0 ? (effectiveOpex / budgetedOpex) * 100 : 100;

  const netVariance = effectiveNet - budgetedNetCashflow;
  const occ = calculatePortfolioOccupancyYtd(rentals, referenceDate);

  return {
    activeRentals: active,
    taxYearInfo: taxInfo,
    elapsedMonths: months,
    budgetedGrossRentYTD: budgetedGrossRent,
    budgetedOpexYTD: budgetedOpex,
    budgetedBondPaymentYTD: budgetedBond,
    budgetedSec11aInterestYTD: budgetedSec11a,
    budgetedNetCashflowYTD: budgetedNetCashflow,
    effectiveActualRent: effectiveRent,
    effectiveActualOpex: effectiveOpex,
    effectiveActualInterest: effectiveInterest,
    effectiveActualNet: effectiveNet,
    resolvedMaintenanceYtdZAR,
    rentVarianceZAR: rentVariance,
    rentVariancePercent: rentVariancePct,
    opexVarianceZAR: opexVariance,
    opexVariancePercent: opexVariancePct,
    netVarianceZAR: netVariance,
    totalCumulativeArrears: totalCumulativeArrearsZAR,
    currentTaxYearArrears: taxYearArrears,
    hasTransactions: hasTx,
    hasExpenseTransactions: hasExpenseTx,
    hasInterestTransactions: hasInterestTx,
    hasLoggedPaymentRecords: loggedPaymentRecords,
    isOpexEstimated,
    isInterestEstimated,
    occupancy: occ,
  };
}

