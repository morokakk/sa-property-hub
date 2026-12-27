import { useMemo } from 'react';
import { DEFAULT_BOND_CANCELLATION_FEE_ZAR } from '@/lib/calculations/sarsTax';
import {
  RentalProperty,
  FlipProject,
  FundingSource,
  OpportunityDeal,
  InvestorProfile,
  PortfolioSummary,
  EquityExtractionAlert,
  DevelopmentProject,
} from '@/types';
import {
  calculateFlipFinancials,
  calculateArchivedFlipFinancials,
  calculateRingFencedWorkingCapital,
} from '@/lib/calculations/flips';
import {
  calculateRentalSec11aTax,
} from '@/lib/calculations/rentals';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import {
  computeFundingFacilityBalances,
  isActiveSeniorDevFacility,
} from '@/lib/calculations/fundingBalances';
import {
  isFundingLinkedToDevelopment,
  isUnallocatedLiquidityFacility,
} from '@/lib/calculations/entityLinks';
import { usePortfolioStore } from '../usePortfolioStore';

import { computeEquityAlerts } from './equityAlertsSelector';
export { computeEquityAlerts };

export interface PortfolioSummaryInput {
  rentals: RentalProperty[];
  flips: FlipProject[];
  funding: FundingSource[];
  developments?: DevelopmentProject[];
  liquidCapitalReserve: number;
  investorProfile?: InvestorProfile;
  opportunities?: OpportunityDeal[];
}

/**
 * Pure aggregation engine computing overall portfolio financial KPIs,
 * funding debt liabilities, ring-fenced working capital, and SARS provisional tax reserves.
 */
export function computePortfolioSummary(state: PortfolioSummaryInput): PortfolioSummary {
  const rentals = state?.rentals || [];
  const activeRentals = rentals.filter((r) => r && r.status !== 'Sold');
  const soldRentals = rentals.filter((r) => r && r.status === 'Sold');
  const flips = state?.flips || [];
  const activeFlips = flips.filter((f) => f && (f.status === 'Active' || f.status === 'Delayed'));
  const completedFlips = flips.filter((f) => f && f.status === 'Completed');
  const funding = state?.funding || [];

  const totalRentalValue = activeRentals.reduce(
    (sum, r) => sum + (r.marketValueZAR || 0),
    0
  );
  const totalBondLiabilities = activeRentals.reduce(
    (sum, r) => sum + (r.outstandingBondBalanceZAR || 0),
    0
  );
  const totalFlipValue = activeFlips.reduce((sum, f) => {
    const exitPrice = f.targetExitPriceZAR || 0;
    const totalUnits = Math.max(1, f.numberOfUnits || 1);
    const graduated = Math.max(0, f.graduatedUnitsCount || 0);
    if (graduated > 0 && totalUnits > 1) {
      const remainingShare = Math.max(0, (totalUnits - graduated) / totalUnits);
      return sum + Math.round(exitPrice * remainingShare);
    }
    return sum + exitPrice;
  }, 0);
  // Active drawn capital from newly secured general liquidity funding sources (e.g. general liquidity lines, unallocated facilities)
  // Excludes deal-linked facilities whose proceeds were utilized to acquire specific properties, and excludes seed facilities.
  const newlyDrawnCapital = funding
    .filter((f) => {
      if (!f || f.id === 'fund-1' || f.id === 'fund-2' || f.id === 'fund-standby' || f.id === 'fund-standby-1') {
        return false;
      }
      return (
        computeFundingFacilityBalances(f).isInterestBearingExternalDebt &&
        isUnallocatedLiquidityFacility(f)
      );
    })
    .reduce((sum, f) => sum + computeFundingFacilityBalances(f).outstandingBalanceZAR, 0);

  const developments = state?.developments || [];
  const activeDevelopments = developments.filter((d) => d && d.currentPhase !== 'Completed');

  // Unsold/Retained Development Asset Valuation:
  // Sum listPriceVatInclZAR strictly for units still owned by the developer
  // (unit.status !== 'Sold & Transferred' and !unit.graduatedRentalId) so sold units
  // or units already graduated into /rentals are never double-counted.
  const developmentsValueZAR = activeDevelopments.reduce((sum, d) => {
    const ownedUnits = (d.units || []).filter(
      (u) => u && u.status !== 'Sold & Transferred' && !u.graduatedRentalId
    );
    const unitVal = ownedUnits.reduce(
      (s, u) => s + (u.listPriceVatInclZAR || u.allocatedCostBasisZAR || 0),
      0
    );
    return sum + unitVal;
  }, 0);
  const totalDevelopmentValue = developmentsValueZAR;

  // Total drawn senior development debt liability across all developments
  const totalDevelopmentDebtLiability = developments.reduce(
    (sum, dev) =>
      sum + Math.max(0, (dev?.developmentFacilityDrawnZAR || 0) - (dev?.developmentFacilityRepaidZAR || 0)),
    0
  );

  // Precompute active graduated rental bond balances per originating development so
  // hybrid/partial graduations never double-count debt across developments, funding, and rentals.
  const activeGraduatedBondsByDev = new Map<string, number>();
  for (const r of activeRentals) {
    if (r.convertedFromDevelopmentId) {
      const prev = activeGraduatedBondsByDev.get(r.convertedFromDevelopmentId) || 0;
      activeGraduatedBondsByDev.set(
        r.convertedFromDevelopmentId,
        prev + Math.max(0, r.outstandingBondBalanceZAR || 0)
      );
    }
  }

  // Development loan liability not already represented by a linked active external senior FundingSource
  // in `funding` or already graduated onto a RentalProperty (including sold/paid-off graduated rentals).
  const unlinkedDevelopmentLiabilities = activeDevelopments.reduce((sum, d) => {
    const hasActiveExternalFacility = funding.some(
      (f) => isFundingLinkedToDevelopment(f, d) && isActiveSeniorDevFacility(f)
    );
    if (hasActiveExternalFacility) return sum;

    const units = d.units || [];
    const allUnitsSettledOrGraduated =
      units.length > 0 &&
      units.every((u) => u.status === 'Sold & Transferred' || Boolean(u.graduatedRentalId));
    const hasAnyGraduatedRental = rentals.some(
      (r) => r && r.convertedFromDevelopmentId === d.id
    );
    if (allUnitsSettledOrGraduated && hasAnyGraduatedRental) {
      return sum;
    }

    const devOutstanding = Math.max(
      0,
      (d.developmentFacilityDrawnZAR || 0) - (d.developmentFacilityRepaidZAR || 0)
    );
    const graduatedBonds = activeGraduatedBondsByDev.get(d.id) || 0;
    return sum + Math.max(0, devOutstanding - graduatedBonds);
  }, 0);
  const totalDevelopmentLiabilities = totalDevelopmentDebtLiability;

  const liquidCapitalReserve = (state?.liquidCapitalReserve || 0) + newlyDrawnCapital;
  const totalGrossAssetValue = totalRentalValue + totalFlipValue + developmentsValueZAR + liquidCapitalReserve;
  const developmentsAllocationPercent =
    totalGrossAssetValue > 0 ? (developmentsValueZAR / totalGrossAssetValue) * 100 : 0;

  // Standby & unallocated private funding facilities for next acquisitions (Standby facilities across the portfolio + undrawn tranches)
  const unallocatedFundingReserve = funding
    .filter(
      (f) =>
        isUnallocatedLiquidityFacility(f) &&
        f.fundingType !== 'Phased Own-Cash (Brick-by-Brick)' &&
        (f.status === 'Active' || f.status === 'Accruing' || f.status === 'Standby')
    )
    .reduce((sum, f) => {
      const balances = computeFundingFacilityBalances(f);
      if (f.status === 'Standby' || balances.hasTranches) {
        return sum + balances.undrawnZAR;
      }
      return sum;
    }, 0);

  // Private funding liability calculated strictly from drawn capital minus repayments (undrawn tranches, standby lines, settled facilities, Bank Bonds, and Phased Own-Cash carry R 0 external private debt).
  // For partially graduated developments, subtract each development's active graduated rental bonds at most once.
  const remainingDevBondOffset = new Map<string, number>(activeGraduatedBondsByDev);
  const totalPrivateFundingLiability = funding.reduce((sum, f) => {
    if (!f) return sum;
    const balances = computeFundingFacilityBalances(f);
    if (!balances.isInterestBearingExternalDebt) return sum;
    let netLiability = balances.outstandingBalanceZAR;
    if (netLiability <= 0) return sum;

    const linkedActiveDev = activeDevelopments.find((d) => isFundingLinkedToDevelopment(f, d));
    if (linkedActiveDev) {
      const remainingOffset = remainingDevBondOffset.get(linkedActiveDev.id) || 0;
      if (remainingOffset > 0) {
        const appliedOffset = Math.min(netLiability, remainingOffset);
        netLiability -= appliedOffset;
        remainingDevBondOffset.set(linkedActiveDev.id, remainingOffset - appliedOffset);
      }
    }

    return sum + netLiability;
  }, 0);

  const totalFundingLiabilities = totalPrivateFundingLiability + totalBondLiabilities + unlinkedDevelopmentLiabilities;
  const netEquity = totalGrossAssetValue - totalFundingLiabilities;

  // Monthly rental cash flow and property-by-property SARS Section 11(a) provisional tax reserve
  let annualRentalTaxReserve = 0;
  const monthlyNetRentalCashflow = activeRentals.reduce((sum, r) => {
    const cf = calculateRentalCashflow(r);

    // Pure Section 11(a) SARS property tax calculation
    const taxResult = calculateRentalSec11aTax({
      rental: r,
      totalGrossZAR: cf.totalGrossIncomeZAR,
      leviesZAR: cf.effectiveLeviesZAR,
      insuranceMonthlyZAR: cf.monthlyInsuranceZAR,
      agentFeeZAR: cf.agencyCommissionZAR,
      defaultTaxEntityType: state.investorProfile?.defaultTaxEntityType,
      marginalTaxRatePercent: state.investorProfile?.marginalTaxRatePercent ?? 31.0,
    });
    annualRentalTaxReserve += taxResult.annualTax;

    return sum + cf.netMonthlyCashflowZAR;
  }, 0);

  // 1. Ring-Fenced Project Working Capital:
  // Sum of active retention pools, committed pending contractor milestone draws, and advance council deposits
  const ringFencedWorkingCapital = calculateRingFencedWorkingCapital(activeFlips);

  // 2. Free Unallocated Cash (signed so any working-capital shortfall surfaces honestly before adding standby facilities):
  const freeUnallocatedCash = liquidCapitalReserve - ringFencedWorkingCapital;

  // Deployable War Chest: Total cash reserve + pre-approved standby lines (ready for immediate deal acquisition)
  const deployableWarChest = liquidCapitalReserve + unallocatedFundingReserve;

  // Net Deployable Purchasing Power = free cash (including any cash shortfall) + unallocated standby facilities (floored at 0)
  const totalAvailablePurchasingPower = Math.max(0, freeUnallocatedCash + unallocatedFundingReserve);

  // 3. Projected Flip Profits & SARS Provisional Tax Reserve:
  let totalGrossProjectedFlipProfits = 0;
  let totalSarsFlipTaxReserve = 0;
  const defaultBondCancellationFeeZAR = state?.investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR;

  activeFlips.forEach((f) => {
    const linkedFlipFunding = funding.filter(
      (fs) => fs && (fs.linkedDealId === f.id || (f.linkedFundingIds || []).includes(fs.id))
    );
    const fin = calculateFlipFinancials(f, defaultBondCancellationFeeZAR, linkedFlipFunding);
    totalGrossProjectedFlipProfits += fin.projectedNetProfitZAR;
    totalSarsFlipTaxReserve += fin.estimatedTaxProvisionZAR;
  });

  const totalSarsRentalTaxReserve = annualRentalTaxReserve;
  const totalSarsProvisionalTaxReserve = totalSarsFlipTaxReserve + totalSarsRentalTaxReserve;

  const totalNetProjectedFlipProfits = totalGrossProjectedFlipProfits - totalSarsFlipTaxReserve;
  const totalProjectedFlipProfits = totalGrossProjectedFlipProfits;

  // Realized profit on completed/sold flips (excludes BRRRR converted rentals)
  const totalRealizedFlipProfits = completedFlips.reduce((sum, f) => {
    if (f.exitStrategy === 'BRRRR') return sum;
    const linkedFlipFunding = funding.filter(
      (fs) => fs && (fs.linkedDealId === f.id || (f.linkedFundingIds || []).includes(fs.id))
    );
    const arch = calculateArchivedFlipFinancials(f, defaultBondCancellationFeeZAR, linkedFlipFunding);
    return sum + arch.realizedNetProfitZAR;
  }, 0);

  const equityAlerts = computeEquityAlerts(activeRentals);

  return {
    totalGrossAssetValue,
    totalRentalValue,
    totalFlipValue,
    liquidCapitalReserve,
    ringFencedWorkingCapital,
    freeUnallocatedCash,
    unallocatedFundingReserve,
    deployableWarChest,
    totalAvailablePurchasingPower,
    totalFundingLiabilities,
    totalPrivateFundingLiability,
    totalBondLiabilities,
    netEquity,
    monthlyNetRentalCashflow,
    totalProjectedFlipProfits,
    totalGrossProjectedFlipProfits,
    totalSarsFlipTaxReserve,
    totalSarsRentalTaxReserve,
    totalSarsProvisionalTaxReserve,
    totalNetProjectedFlipProfits,
    totalRealizedFlipProfits,
    activeRentalsCount: activeRentals.length,
    soldRentalsCount: soldRentals.length,
    activeFlipsCount: activeFlips.length,
    completedFlipsCount: completedFlips.length,
    pendingOpportunitiesCount: (state.opportunities || []).length,
    annualRentalTaxReserve,
    monthlyRentalTaxReserve: Math.round(annualRentalTaxReserve / 12),
    equityAlerts,
    totalDevelopmentValue,
    developmentsValueZAR,
    developmentsAllocationPercent,
    activeDevelopmentsCount: activeDevelopments.length,
    totalDevelopmentLiabilities,
    totalDevelopmentDebtLiability,
  };
}

/**
 * Reactive selector hook for reading memoized portfolio summary KPIs.
 */
export function usePortfolioSummary(): PortfolioSummary {
  const rentals = usePortfolioStore((s) => s.rentals);
  const flips = usePortfolioStore((s) => s.flips);
  const funding = usePortfolioStore((s) => s.funding);
  const developments = usePortfolioStore((s) => s.developments);
  const liquidCapitalReserve = usePortfolioStore((s) => s.liquidCapitalReserve);
  const investorProfile = usePortfolioStore((s) => s.investorProfile);
  const opportunities = usePortfolioStore((s) => s.opportunities);

  return useMemo(
    () =>
      computePortfolioSummary({
        rentals,
        flips,
        funding,
        developments,
        liquidCapitalReserve,
        investorProfile,
        opportunities,
      }),
    [rentals, flips, funding, developments, liquidCapitalReserve, investorProfile, opportunities]
  );
}
