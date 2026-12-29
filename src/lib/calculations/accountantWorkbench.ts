import type {
  BOQItem,
  DevelopmentProject,
  FlipProject,
  FundingSource,
  InvestorProfile,
  LinkedEntity,
  TenantPaymentRecord,
  PortfolioSummary,
  RentalProperty,
  TaskItem,
  Transaction,
} from '@/types';
import type { CommissionInvoiceItem } from '@/types/mandates';
import type {
  AccountantActivityItem,
  AccountantClientProfile,
  AccountantClientSnapshot,
  AccountantEntityType,
} from '@/types/accountant';
import {
  formatSastDateISO,
  getSaTaxYearInfo,
  getSaTaxYearKeyForBillingMonth,
} from '@/lib/utils/saDate';
import {
  calculateRentalCashflow,
} from '@/lib/calculations/propertyMetrics';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import {
  calculateRentalSec11aTax,
  calculateRentalTaxProvision,
} from '@/lib/calculations/rentals';
import {
  calculateArchivedFlipFinancials,
  calculateFlipFinancials,
  getEffectiveBoqItemCostZAR,
} from '@/lib/calculations/flips';
import {
  calculateDevelopmentFinancials,
  type DevelopmentFinancialSummary,
} from '@/lib/calculations/developments';
import {
  computeFundingFacilityBalances,
  type FundingFacilityBalances,
} from '@/lib/calculations/fundingBalances';
import { isFundingLinkedToFlip } from '@/lib/calculations/entityLinks';
import {
  matchesTaxEntityFilter,
  normalizeTaxEntityBucket,
  partitionFundingByTaxEntity,
  type CanonicalTaxEntityBucket,
  type TaxEntityFilterValue,
} from '@/lib/calculations/taxEntityNormalization';
import { computePortfolioSummary } from '@/lib/store/selectors/portfolioSummarySelector';

export interface SaTaxYearOption {
  key: string;
  endYear: number;
  label: string;
  asOfDate: Date;
  isCurrent: boolean;
}

export type AccountantExpiryPreset = 'ongoing' | '90d' | '1y';

export function buildSaTaxYearOptions(now: Date = new Date()): SaTaxYearOption[] {
  const currentInfo = getSaTaxYearInfo(now);
  const currentEndYear = currentInfo.endYear;
  const endYears = [currentEndYear, currentEndYear - 1, currentEndYear - 2];

  return endYears.map((endYear, index) => {
    const startYear = endYear - 1;
    const isLeap = (endYear % 4 === 0 && endYear % 100 !== 0) || endYear % 400 === 0;
    const febDay = isLeap ? 29 : 28;
    const isCurrent = index === 0;
    const asOfDate = isCurrent ? new Date(now.getTime()) : new Date(endYear, 1, febDay);

    return {
      key: `FY${endYear}`,
      endYear,
      label: `FY${endYear} (Mar ${startYear} – Feb ${endYear})`,
      asOfDate,
      isCurrent,
    };
  });
}

export function computeAccountantExpiryDate(
  preset: AccountantExpiryPreset,
  now: Date = new Date()
): string | null {
  if (preset === 'ongoing') return null;
  const days = preset === '90d' ? 90 : 365;
  const target = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  return formatSastDateISO(target);
}

export function adaptClientProfileToInvestorProfile(
  profile: AccountantClientProfile
): InvestorProfile {
  return {
    entityName: profile.entityName || 'Portfolio Owner',
    tradingAs: profile.tradingAs ?? undefined,
    registrationOrId: profile.registrationOrId || '',
    contactNumber: '',
    email: '',
    bioSummary: '',
    defaultPrimeRatePercent: profile.defaultPrimeRatePercent,
    baselineHurdleYieldPercent: 10,
    defaultAgentCommissionPercent: profile.defaultAgentCommissionPercent,
    defaultBondCancellationFeeZAR: profile.defaultBondCancellationFeeZAR,
    defaultTaxEntityType: profile.defaultTaxEntityType,
    marginalTaxRatePercent: profile.marginalTaxRatePercent,
    vatExemptAgent: profile.vatExemptAgent,
    defaultVatRegisteredDeveloper: profile.defaultVatRegisteredDeveloper,
  };
}

export interface AccountantBoqRow {
  item: BOQItem;
  baselineZAR: number;
  actualZAR: number;
  varianceZAR: number;
}

export interface AccountantRentalRow {
  rental: RentalProperty;
  entityBucket: CanonicalTaxEntityBucket;
  grossRentZAR: number;
  netMonthlyCashflowZAR: number;
  effectiveArrearsZAR: number;
  outstandingBondBalanceZAR: number;
  monthlyBondPaymentZAR: number;
  annualBondInterestZAR: number;
  sec13SexAnnualShieldZAR: number;
  annualTaxProvisionZAR: number;
  utilityStatementsCount: number;
  utilityTotalZAR: number;
  sortedTransactions: Transaction[];
  sortedPaymentRecords: TenantPaymentRecord[];
}

export interface AccountantRentalTotals {
  count: number;
  activeCount: number;
  soldCount: number;
  totalMonthlyRentZAR: number;
  totalArrearsZAR: number;
  totalBondBalanceZAR: number;
  totalMonthlyBondZAR: number;
  totalAnnualInterestZAR: number;
  totalSec13SexZAR: number;
  totalUtilityChargesZAR: number;
}

export interface AccountantFlipRow {
  flip: FlipProject;
  entityBucket: CanonicalTaxEntityBucket;
  isCompleted: boolean;
  purchasePriceZAR: number;
  acquisitionCostsZAR: number;
  sec118ArrearsZAR: number;
  holdingCostZAR: number;
  boqBaselineZAR: number;
  boqActualZAR: number;
  boqVarianceZAR: number;
  exitValueZAR: number;
  netProfitZAR: number;
  roiPercent: number;
  boqRows: AccountantBoqRow[];
}

export interface AccountantFlipTotals {
  count: number;
  totalPurchaseZAR: number;
  totalAcquisitionZAR: number;
  totalSec118ZAR: number;
  totalHoldingZAR: number;
  totalBoqBaselineZAR: number;
  totalBoqActualZAR: number;
  totalExitValueZAR: number;
  totalNetProfitZAR: number;
}

export interface AccountantDevelopmentUnitTotals {
  unitCount: number;
  totalSqm: number;
  totalCostBasisZAR: number;
  totalListPriceZAR: number;
  totalDepositsHeldZAR: number;
}

export interface AccountantDevelopmentBoqTotals {
  count: number;
  totalBaselineZAR: number;
  totalActualZAR: number;
  totalVarianceZAR: number;
}

export interface AccountantDevelopmentRow {
  development: DevelopmentProject;
  entityBucket: CanonicalTaxEntityBucket;
  summary: DevelopmentFinancialSummary;
  unitTotals: AccountantDevelopmentUnitTotals;
  boqRows: AccountantBoqRow[];
  boqTotals: AccountantDevelopmentBoqTotals;
}

export interface AccountantDevelopmentTotals {
  count: number;
  totalTdcZAR: number;
  totalGdvZAR: number;
  totalSeniorDrawnZAR: number;
  totalSeniorOutstandingZAR: number;
  totalNetProfitBeforeTaxZAR: number;
}

export interface AccountantFundingRow {
  facility: FundingSource;
  balances: FundingFacilityBalances;
  linkedLabel: string;
  limitZAR: number;
  interestPaidZAR: number;
}

export interface AccountantFundingTotals {
  count: number;
  totalLimitZAR: number;
  totalDrawnZAR: number;
  totalUndrawnZAR: number;
  totalOutstandingZAR: number;
  totalInterestPaidZAR: number;
}

export interface AccountantCommissionTotals {
  count: number;
  exclVatZAR: number;
  vatZAR: number;
  inclVatZAR: number;
}

export interface AccountantWorkbenchViewModel {
  adaptedProfile: InvestorProfile;
  summary: PortfolioSummary;
  filteredRentals: RentalProperty[];
  filteredFlips: FlipProject[];
  filteredDevelopments: DevelopmentProject[];
  matchedFunding: FundingSource[];
  unlinkedPortfolioFacilities: FundingSource[];
  allVisibleFunding: FundingSource[];
  rentalRows: AccountantRentalRow[];
  rentalTotals: AccountantRentalTotals;
  flipRows: AccountantFlipRow[];
  flipTotals: AccountantFlipTotals;
  developmentRows: AccountantDevelopmentRow[];
  developmentTotals: AccountantDevelopmentTotals;
  matchedFundingRows: AccountantFundingRow[];
  matchedFundingTotals: AccountantFundingTotals;
  unlinkedFundingRows: AccountantFundingRow[];
  unlinkedFundingTotals: AccountantFundingTotals;
  ownerInvoicesAll: CommissionInvoiceItem[];
  ownerInvoicesForFy: CommissionInvoiceItem[];
  managerInvoicesAll: CommissionInvoiceItem[];
  managerInvoicesForFy: CommissionInvoiceItem[];
  ownerTotalsAll: AccountantCommissionTotals;
  ownerTotalsForFy: AccountantCommissionTotals;
  managerTotalsAll: AccountantCommissionTotals;
  managerTotalsForFy: AccountantCommissionTotals;
  annualRentalTaxReserveTotalZAR: number;
}

function buildBoqRows(items: BOQItem[] | undefined): AccountantBoqRow[] {
  return (items || []).map((item) => {
    const qty = Number(item.quantity) || 0;
    const unitCost = Number(item.baselineUnitCostZAR) || 0;
    const baselineZAR =
      item.baselineTotalZAR !== undefined &&
      item.baselineTotalZAR !== null &&
      Number.isFinite(Number(item.baselineTotalZAR))
        ? Number(item.baselineTotalZAR)
        : Math.round(qty * unitCost);
    const actualZAR = getEffectiveBoqItemCostZAR(item);
    return {
      item,
      baselineZAR,
      actualZAR,
      varianceZAR: actualZAR - baselineZAR,
    };
  });
}

function summarizeFundingRows(rows: AccountantFundingRow[]): AccountantFundingTotals {
  return rows.reduce<AccountantFundingTotals>(
    (acc, row) => ({
      count: acc.count + 1,
      totalLimitZAR: acc.totalLimitZAR + row.limitZAR,
      totalDrawnZAR: acc.totalDrawnZAR + row.balances.drawnZAR,
      totalUndrawnZAR: acc.totalUndrawnZAR + row.balances.undrawnZAR,
      totalOutstandingZAR: acc.totalOutstandingZAR + row.balances.outstandingBalanceZAR,
      totalInterestPaidZAR: acc.totalInterestPaidZAR + row.interestPaidZAR,
    }),
    {
      count: 0,
      totalLimitZAR: 0,
      totalDrawnZAR: 0,
      totalUndrawnZAR: 0,
      totalOutstandingZAR: 0,
      totalInterestPaidZAR: 0,
    }
  );
}

function mapFundingRow(facility: FundingSource): AccountantFundingRow {
  const balances = computeFundingFacilityBalances(facility);
  return {
    facility,
    balances,
    linkedLabel: facility.linkedDealName || facility.linkedDealId || 'General Liquidity Pool',
    limitZAR: Number(facility.capitalAmountZAR) || 0,
    interestPaidZAR: Number(facility.totalInterestPaidZAR) || 0,
  };
}

function summarizeCommissions(
  invoices: ReadonlyArray<CommissionInvoiceItem>
): AccountantCommissionTotals {
  return invoices.reduce<AccountantCommissionTotals>(
    (acc, inv) => {
      const m = inv.metadata;
      return {
        count: acc.count + 1,
        exclVatZAR: Math.round((acc.exclVatZAR + (Number(m?.commissionExclVatZAR) || 0)) * 100) / 100,
        vatZAR: Math.round((acc.vatZAR + (Number(m?.vatAmountZAR) || 0)) * 100) / 100,
        inclVatZAR: Math.round((acc.inclVatZAR + (Number(m?.totalCommissionInclVatZAR) || 0)) * 100) / 100,
      };
    },
    { count: 0, exclVatZAR: 0, vatZAR: 0, inclVatZAR: 0 }
  );
}

function sortByDateDesc<T extends { date?: string; paymentDate?: string }>(items: ReadonlyArray<T>): T[] {
  return [...items].sort((a, b) => {
    const da = a.date || a.paymentDate || '';
    const db = b.date || b.paymentDate || '';
    return db.localeCompare(da);
  });
}

export function buildAccountantWorkbenchViewModel(
  snapshot: AccountantClientSnapshot,
  taxEntityFilter: TaxEntityFilterValue,
  selectedTaxYearKey: string
): AccountantWorkbenchViewModel {
  const defaultTaxEntity = snapshot.investorProfile.defaultTaxEntityType;
  const marginalRate = snapshot.investorProfile.marginalTaxRatePercent;
  const adaptedProfile = adaptClientProfileToInvestorProfile(snapshot.investorProfile);

  const filteredRentals = (snapshot.rentals || []).filter((r) =>
    matchesTaxEntityFilter(r.taxEntityTypeOverride, defaultTaxEntity, taxEntityFilter)
  );
  const filteredFlips = (snapshot.flips || []).filter((f) =>
    matchesTaxEntityFilter(f.taxEntityType, defaultTaxEntity, taxEntityFilter)
  );
  const filteredDevelopments = (snapshot.developments || []).filter((d) =>
    matchesTaxEntityFilter(d.taxEntityType, defaultTaxEntity, taxEntityFilter)
  );

  const { matched: matchedFunding, unlinkedPortfolioFacilities } = partitionFundingByTaxEntity(
    snapshot.funding || [],
    {
      rentals: snapshot.rentals,
      flips: snapshot.flips,
      developments: snapshot.developments,
      defaultTaxEntityType: defaultTaxEntity,
    },
    taxEntityFilter
  );

  // Guardrail #3: pass only entity-matched funding into computePortfolioSummary
  // so entity-specific debt KPIs remain accurate while unlinked lines are shown separately.
  const summary = computePortfolioSummary({
    rentals: filteredRentals,
    flips: filteredFlips,
    developments: filteredDevelopments,
    funding: matchedFunding,
    liquidCapitalReserve: snapshot.liquidCapitalReserve,
    investorProfile: adaptedProfile,
    opportunities: [],
  });

  // 1. Rentals & GL view-model
  const rentalRows: AccountantRentalRow[] = filteredRentals.map((rental) => {
    const cashflow = calculateRentalCashflow(rental);
    const arrears = calculatePropertyArrears(rental);
    const taxProvision = calculateRentalTaxProvision(
      rental,
      cashflow.netMonthlyCashflowZAR,
      defaultTaxEntity,
      marginalRate
    );
    const sec11a = calculateRentalSec11aTax({
      rental,
      totalGrossZAR: cashflow.totalGrossIncomeZAR,
      leviesZAR: cashflow.effectiveLeviesZAR,
      insuranceMonthlyZAR: cashflow.monthlyInsuranceZAR,
      agentFeeZAR: cashflow.agencyCommissionZAR,
      defaultTaxEntityType: defaultTaxEntity,
      marginalTaxRatePercent: marginalRate,
    });
    const utilityStatements = rental.utilityStatements || [];
    const utilityTotalZAR = utilityStatements.reduce(
      (acc, stmt) => acc + (Number(stmt.totalDueZAR) || 0),
      0
    );

    return {
      rental,
      entityBucket: normalizeTaxEntityBucket(rental.taxEntityTypeOverride, defaultTaxEntity),
      grossRentZAR: cashflow.totalGrossIncomeZAR,
      netMonthlyCashflowZAR: cashflow.netMonthlyCashflowZAR,
      effectiveArrearsZAR: arrears.effectiveArrearsZAR,
      outstandingBondBalanceZAR: Number(rental.outstandingBondBalanceZAR) || 0,
      monthlyBondPaymentZAR: Number(rental.monthlyBondPaymentZAR) || 0,
      annualBondInterestZAR: sec11a.annualBondInterestZAR,
      sec13SexAnnualShieldZAR: Number(rental.section13sexAnnualShieldZAR) || 0,
      annualTaxProvisionZAR: taxProvision.annualTaxZAR,
      utilityStatementsCount: utilityStatements.length,
      utilityTotalZAR,
      sortedTransactions: sortByDateDesc(rental.transactions || []),
      sortedPaymentRecords: sortByDateDesc(rental.paymentRecords || []),
    };
  });

  const rentalTotals = rentalRows.reduce<AccountantRentalTotals>(
    (acc, row) => {
      const isSold = row.rental.status === 'Sold';
      return {
        count: acc.count + 1,
        activeCount: acc.activeCount + (isSold ? 0 : 1),
        soldCount: acc.soldCount + (isSold ? 1 : 0),
        totalMonthlyRentZAR: acc.totalMonthlyRentZAR + (isSold ? 0 : row.grossRentZAR),
        totalArrearsZAR: acc.totalArrearsZAR + (isSold ? 0 : row.effectiveArrearsZAR),
        totalBondBalanceZAR: acc.totalBondBalanceZAR + (isSold ? 0 : row.outstandingBondBalanceZAR),
        totalMonthlyBondZAR: acc.totalMonthlyBondZAR + (isSold ? 0 : row.monthlyBondPaymentZAR),
        totalAnnualInterestZAR: acc.totalAnnualInterestZAR + (isSold ? 0 : row.annualBondInterestZAR),
        totalSec13SexZAR: acc.totalSec13SexZAR + (isSold ? 0 : row.sec13SexAnnualShieldZAR),
        totalUtilityChargesZAR: acc.totalUtilityChargesZAR + (isSold ? 0 : row.utilityTotalZAR),
      };
    },
    {
      count: 0,
      activeCount: 0,
      soldCount: 0,
      totalMonthlyRentZAR: 0,
      totalArrearsZAR: 0,
      totalBondBalanceZAR: 0,
      totalMonthlyBondZAR: 0,
      totalAnnualInterestZAR: 0,
      totalSec13SexZAR: 0,
      totalUtilityChargesZAR: 0,
    }
  );

  // 2. Flips & BOQs view-model
  const defaultBondCancelFee = snapshot.investorProfile.defaultBondCancellationFeeZAR;
  const flipRows: AccountantFlipRow[] = filteredFlips.map((flip) => {
    const linkedFunding = (snapshot.funding || []).filter((f) => isFundingLinkedToFlip(f, flip));
    const isCompleted = flip.status === 'Completed';
    const boqRows = buildBoqRows(flip.boq);
    const boqBaselineZAR = boqRows.reduce((s, r) => s + r.baselineZAR, 0);
    const boqActualZAR = boqRows.reduce((s, r) => s + r.actualZAR, 0);
    const boqVarianceZAR = boqActualZAR - boqBaselineZAR;

    if (isCompleted) {
      const archived = calculateArchivedFlipFinancials(flip, defaultBondCancelFee, linkedFunding);
      const holdingMonths = flip.estimatedDurationMonths ?? 6;
      const holdingCostZAR = holdingMonths * (flip.monthlyHoldingCostZAR ?? 0);
      return {
        flip,
        entityBucket: normalizeTaxEntityBucket(flip.taxEntityType, defaultTaxEntity),
        isCompleted: true,
        purchasePriceZAR: Number(flip.purchasePriceZAR) || 0,
        acquisitionCostsZAR: Number(flip.acquisitionCostsZAR) || 0,
        sec118ArrearsZAR: Number(flip.municipalClearance?.sec118ArrearsZAR) || 0,
        holdingCostZAR,
        boqBaselineZAR,
        boqActualZAR,
        boqVarianceZAR,
        exitValueZAR: archived.realizedSalePriceZAR,
        netProfitZAR: archived.realizedNetProfitZAR,
        roiPercent: archived.realizedRoiPercent,
        boqRows,
      };
    }

    const active = calculateFlipFinancials(flip, defaultBondCancelFee, linkedFunding);
    return {
      flip,
      entityBucket: normalizeTaxEntityBucket(flip.taxEntityType, defaultTaxEntity),
      isCompleted: false,
      purchasePriceZAR: Number(flip.purchasePriceZAR) || 0,
      acquisitionCostsZAR: Number(flip.acquisitionCostsZAR) || 0,
      sec118ArrearsZAR: active.sec118ArrearsZAR,
      holdingCostZAR: active.totalHoldingCostZAR,
      boqBaselineZAR: active.totalBOQBaselineZAR,
      boqActualZAR: active.totalBOQActualZAR,
      boqVarianceZAR: active.totalBOQVarianceZAR,
      exitValueZAR: Number(flip.targetExitPriceZAR) || 0,
      netProfitZAR: active.projectedNetProfitZAR,
      roiPercent: active.projectedRoiPercent,
      boqRows,
    };
  });

  const flipTotals = flipRows.reduce<AccountantFlipTotals>(
    (acc, row) => ({
      count: acc.count + 1,
      totalPurchaseZAR: acc.totalPurchaseZAR + row.purchasePriceZAR,
      totalAcquisitionZAR: acc.totalAcquisitionZAR + row.acquisitionCostsZAR,
      totalSec118ZAR: acc.totalSec118ZAR + row.sec118ArrearsZAR,
      totalHoldingZAR: acc.totalHoldingZAR + row.holdingCostZAR,
      totalBoqBaselineZAR: acc.totalBoqBaselineZAR + row.boqBaselineZAR,
      totalBoqActualZAR: acc.totalBoqActualZAR + row.boqActualZAR,
      totalExitValueZAR: acc.totalExitValueZAR + row.exitValueZAR,
      totalNetProfitZAR: acc.totalNetProfitZAR + row.netProfitZAR,
    }),
    {
      count: 0,
      totalPurchaseZAR: 0,
      totalAcquisitionZAR: 0,
      totalSec118ZAR: 0,
      totalHoldingZAR: 0,
      totalBoqBaselineZAR: 0,
      totalBoqActualZAR: 0,
      totalExitValueZAR: 0,
      totalNetProfitZAR: 0,
    }
  );

  // 3. Developments view-model
  const developmentRows: AccountantDevelopmentRow[] = filteredDevelopments.map((development) => {
    const devSummary = calculateDevelopmentFinancials(
      development,
      undefined,
      snapshot.investorProfile.entityName
    );
    const units = development.units || [];
    const unitTotals = units.reduce<AccountantDevelopmentUnitTotals>(
      (acc, u) => ({
        unitCount: acc.unitCount + 1,
        totalSqm: acc.totalSqm + (Number(u.floorAreaSqm) || 0),
        totalCostBasisZAR: acc.totalCostBasisZAR + (Number(u.allocatedCostBasisZAR) || 0),
        totalListPriceZAR: acc.totalListPriceZAR + (Number(u.listPriceVatInclZAR) || 0),
        totalDepositsHeldZAR: acc.totalDepositsHeldZAR + (Number(u.depositHeldZAR) || 0),
      }),
      {
        unitCount: 0,
        totalSqm: 0,
        totalCostBasisZAR: 0,
        totalListPriceZAR: 0,
        totalDepositsHeldZAR: 0,
      }
    );
    const boqRows = buildBoqRows(development.boqItems);
    const boqTotals = boqRows.reduce<AccountantDevelopmentBoqTotals>(
      (acc, row) => ({
        count: acc.count + 1,
        totalBaselineZAR: acc.totalBaselineZAR + row.baselineZAR,
        totalActualZAR: acc.totalActualZAR + row.actualZAR,
        totalVarianceZAR: acc.totalVarianceZAR + row.varianceZAR,
      }),
      { count: 0, totalBaselineZAR: 0, totalActualZAR: 0, totalVarianceZAR: 0 }
    );

    return {
      development,
      entityBucket: normalizeTaxEntityBucket(development.taxEntityType, defaultTaxEntity),
      summary: devSummary,
      unitTotals,
      boqRows,
      boqTotals,
    };
  });

  const developmentTotals = developmentRows.reduce<AccountantDevelopmentTotals>(
    (acc, row) => ({
      count: acc.count + 1,
      totalTdcZAR: acc.totalTdcZAR + row.summary.tdcZAR,
      totalGdvZAR: acc.totalGdvZAR + row.summary.gdvInclVatZAR,
      totalSeniorDrawnZAR: acc.totalSeniorDrawnZAR + (Number(row.development.developmentFacilityDrawnZAR) || 0),
      totalSeniorOutstandingZAR: acc.totalSeniorOutstandingZAR + row.summary.outstandingDevFacilityZAR,
      totalNetProfitBeforeTaxZAR: acc.totalNetProfitBeforeTaxZAR + row.summary.netProfitBeforeTaxZAR,
    }),
    {
      count: 0,
      totalTdcZAR: 0,
      totalGdvZAR: 0,
      totalSeniorDrawnZAR: 0,
      totalSeniorOutstandingZAR: 0,
      totalNetProfitBeforeTaxZAR: 0,
    }
  );

  // 4. Funding & Debt view-model
  const matchedFundingRows = matchedFunding.map(mapFundingRow);
  const unlinkedFundingRows = unlinkedPortfolioFacilities.map(mapFundingRow);
  const matchedFundingTotals = summarizeFundingRows(matchedFundingRows);
  const unlinkedFundingTotals = summarizeFundingRows(unlinkedFundingRows);
  const allVisibleFunding = [...matchedFunding, ...unlinkedPortfolioFacilities];

  // 5. Commissions view-model
  const rawOwnerInvoices = snapshot.ownerCommissionInvoices || [];
  const filteredRentalIds =
    taxEntityFilter === 'All Entities'
      ? null
      : new Set(filteredRentals.map((r) => r.id));
  const ownerInvoicesAll = filteredRentalIds
    ? rawOwnerInvoices.filter((inv) => filteredRentalIds.has(inv.propertyId))
    : rawOwnerInvoices;
  const ownerInvoicesForFy = ownerInvoicesAll.filter(
    (inv) => getSaTaxYearKeyForBillingMonth(inv.metadata?.billingMonth || '') === selectedTaxYearKey
  );
  const managerInvoicesAll = snapshot.managerCommissionInvoices || [];
  const managerInvoicesForFy = managerInvoicesAll.filter(
    (inv) => getSaTaxYearKeyForBillingMonth(inv.metadata?.billingMonth || '') === selectedTaxYearKey
  );

  const annualRentalTaxReserveTotalZAR = summary.annualRentalTaxReserve;

  return {
    adaptedProfile,
    summary,
    filteredRentals,
    filteredFlips,
    filteredDevelopments,
    matchedFunding,
    unlinkedPortfolioFacilities,
    allVisibleFunding,
    rentalRows,
    rentalTotals,
    flipRows,
    flipTotals,
    developmentRows,
    developmentTotals,
    matchedFundingRows,
    matchedFundingTotals,
    unlinkedFundingRows,
    unlinkedFundingTotals,
    ownerInvoicesAll,
    ownerInvoicesForFy,
    managerInvoicesAll,
    managerInvoicesForFy,
    ownerTotalsAll: summarizeCommissions(ownerInvoicesAll),
    ownerTotalsForFy: summarizeCommissions(ownerInvoicesForFy),
    managerTotalsAll: summarizeCommissions(managerInvoicesAll),
    managerTotalsForFy: summarizeCommissions(managerInvoicesForFy),
    annualRentalTaxReserveTotalZAR,
  };
}

export function downloadCsvWithBom(csvContent: string, filename: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// Phase 2: Query Feedback Loop, Audit Formatting & Task Conversion Helpers
// ============================================================================

export const ACCOUNTANT_QUERY_CATEGORIES = [
  'Missing Invoice / Supporting Slip',
  'VAT Classification Check',
  'Repairs vs. Capital Improvement',
  'Bond Interest / IT3(b) Mismatch',
  'Unreconciled Transaction',
  'General Tax Query',
] as const;

export type AccountantQueryCategory = (typeof ACCOUNTANT_QUERY_CATEGORIES)[number];

const QUERY_CATEGORY_PREFIX_RE = /^\[Category:\s*([^\]]+)\]\s*\n*/i;

export function formatAccountantQueryBody(category: string, details: string): string {
  const cleanDetails = (details || '').trim();
  const cleanCategory = (category || '').trim();
  if (!cleanCategory) return cleanDetails;
  return `[Category: ${cleanCategory}]\n\n${cleanDetails}`;
}

export function parseAccountantQueryBody(rawBody?: string | null): {
  category: string | null;
  details: string;
} {
  const text = typeof rawBody === 'string' ? rawBody.trim() : '';
  if (!text) return { category: null, details: '' };
  const match = text.match(QUERY_CATEGORY_PREFIX_RE);
  if (!match) return { category: null, details: text };
  return {
    category: match[1].trim() || null,
    details: text.slice(match[0].length).trim(),
  };
}

export function buildAccountantQueryTaskId(queryId: string): string {
  return `task-acct-query-${queryId}`;
}

export function mapAccountantQueryToTaskInput(
  query: AccountantActivityItem,
  now: Date = new Date()
): Omit<TaskItem, 'createdAt'> {
  const parsed = parseAccountantQueryBody(query.body);
  const entityType: LinkedEntity['type'] =
    query.entityType === 'rental' ||
    query.entityType === 'flip' ||
    query.entityType === 'development' ||
    query.entityType === 'funding'
      ? query.entityType
      : 'general';

  const descParts: string[] = [];
  if (parsed.category) descParts.push(`Category: ${parsed.category}`);
  if (query.taxYear) descParts.push(`Tax Year: ${query.taxYear}`);
  if (query.entityLabel) descParts.push(`Reference: ${query.entityLabel}`);
  if (parsed.details) descParts.push(parsed.details);

  const dueDate = formatSastDateISO(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000));

  return {
    id: buildAccountantQueryTaskId(query.id),
    title: `Accountant Query: ${query.title}`,
    description: descParts.join(' | '),
    dueDate,
    priority: 'High',
    status: 'Pending',
    linkedEntity: {
      type: entityType,
      ...(entityType !== 'general' && query.entityId ? { id: query.entityId } : {}),
      name: query.entityLabel || 'Accountant Query',
    },
  };
}

export function formatRateTwoDecimals(value: number | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) {
    return '0.00%';
  }
  return `${value.toFixed(2)}%`;
}

const EXPORT_TYPE_LABELS: Record<string, string> = {
  gl_journal_csv: 'Accountant GL Journal (.csv)',
  itr12_xlsx: 'SARS ITR12 Tax Schedule (.xlsx)',
  portfolio_xlsx: 'Master Portfolio Workbook (.xlsx)',
  rentals_csv: 'Rentals Register (.csv)',
  funding_csv: 'Funding & Debt Ledger (.csv)',
  manager_commissions_csv: 'Manager Commission Register (.csv)',
  flip_boq_csv: 'Flip BOQ (.csv)',
  development_xlsx: 'Development 5-Sheet Pack (.xlsx)',
};

export function formatExportTypeLabel(exportType: string): string {
  const key = (exportType || '').trim();
  return EXPORT_TYPE_LABELS[key] || key.replace(/_/g, ' ') || 'Export';
}

export function getAssetOptionsForEntityScope(
  snapshot: AccountantClientSnapshot,
  entityType: AccountantEntityType
): Array<{ id: string; label: string }> {
  if (entityType === 'rental') {
    return (snapshot.rentals || []).map((r) => ({ id: r.id, label: r.title }));
  }
  if (entityType === 'flip') {
    return (snapshot.flips || []).map((f) => ({ id: f.id, label: f.title }));
  }
  if (entityType === 'development') {
    return (snapshot.developments || []).map((d) => ({ id: d.id, label: d.title }));
  }
  if (entityType === 'funding') {
    return (snapshot.funding || []).map((f) => ({ id: f.id, label: f.lenderName }));
  }
  if (entityType === 'commission_invoice') {
    return [
      ...(snapshot.ownerCommissionInvoices || []),
      ...(snapshot.managerCommissionInvoices || []),
    ].map((inv) => ({ id: inv.id, label: inv.metadata?.invoiceNumber || inv.title }));
  }
  return [];
}

export function countOpenAccountantQueries(
  queries: ReadonlyArray<AccountantActivityItem>
): number {
  let count = 0;
  for (const item of queries || []) {
    if (item && item.kind === 'query' && item.status !== 'cleared') {
      count += 1;
    }
  }
  return count;
}
