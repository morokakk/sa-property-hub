'use client';

import React, { useState, useEffect, Suspense, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import TopHeader from '@/components/navigation/TopHeader';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { formatZAR, formatPercent, formatDate } from '@/lib/formatters';
import { DEFAULT_BOND_CANCELLATION_FEE_ZAR } from '@/lib/calculations/sarsTax';
import {
  generateLongTermProjection,
  generateRentalLongTermProjection,
  calculateRentalCashflow,
  calculateMonthlyBondRepayment,
  calculateDealDscr,
  calculateRateShockScenarios,
  calculatePaydownImpact,
} from '@/lib/calculations/propertyMetrics';
import { calculateFlipFinancials } from '@/lib/calculations/flips';
import { formatProposalPitchForWhatsApp } from '@/lib/whatsappFormatter';
import LongTermProjectionChart from '@/components/analytics/LongTermProjectionChart';
import RateShockStrip from '@/components/analytics/RateShockStrip';
const AddFundingModal = dynamic(() => import('@/components/funding/AddFundingModal'), {
  ssr: false,
});
import { DealStrategy, DealSource, OccupantRiskProfile, ReturnTermType, FundingSource, ProposalCopyOverrides } from '@/types';
import { DevelopmentFeasibilitySection, mapDevelopmentToProposalDeal } from '@/components/proposal/DevelopmentFeasibilitySection';
import { EditableNarrativeBlock, EditableBulletListEditor } from '@/components/proposal/EditableProposalBlocks';
import {
  buildDefaultExecutiveSummaryText,
  buildDefaultStrategyIntroText,
  countProposalOverrides,
  diffCommittedProposalCopyOverrides,
  formatSynthesizedMitigantsToStrings,
  formatSynthesizedStrengthsToStrings,
  normalizeProposalDealSource,
  toProposalStrategyKey,
  type ProposalCopyTelemetryField,
} from '@/lib/proposalCopy';
import {
  Plus,
  Printer,
  FileCheck2,
  Coins,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Hammer,
  Calendar,
  Layers,
  ChevronDown,
  MapPin,
  GraduationCap,
  ShieldAlert,
  Stethoscope,
  ShoppingBag,
  Check,
  Save,
  Copy,
  Share2,
  Repeat,
  AlertTriangle,
  Users,
  Gavel,
  Scale,
  Building2,
  RefreshCw,
  FileText,
  Briefcase,
  Handshake,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import {
  calculateRentalHoldingCosts,
  calculate12MonthCollectionMetrics,
  maskTenantName,
} from '@/lib/calculations/proposalMetrics';
import {
  isEvictionActive,
  calculateEvictionCarryingCost,
  DAYS_PER_MONTH,
} from '@/lib/calculations/occupantRisk';
import {
  recommendOptimalFundingStructure,
  calculateCapitalStackSplit,
  calculateProposalStressScenarios,
  synthesizeStrengthsAndMitigants,
  compareFundingStructures,
  FundingPresetOption,
  FundingPositionMode,
  DrawdownMode,
  DevelopmentStructurerMetrics,
} from '@/lib/calculations/proposalIntelligence';
import { FacilityStructurerPanel } from '@/components/proposal/FacilityStructurerPanel';
import { findInvestmentNode } from '@/lib/constants/investmentNodes';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';

function getSafeLogoUri(uri?: string): string {
  if (!uri) return '';
  if (uri.startsWith('data:image/svg+xml;base64,')) {
    try {
      if (typeof window !== 'undefined') {
        const raw = atob(uri.slice('data:image/svg+xml;base64,'.length));
        const sanitized = raw.replace(/&(?!(amp|lt|gt|quot|apos);)/g, '&amp;');
        return `data:image/svg+xml;base64,${btoa(sanitized)}`;
      }
    } catch {
      return uri;
    }
  }
  return uri;
}

interface LinkedFundingResult {
  capitalRaisedZAR: number;
  fundingRequiredZAR: number;
  primaryFunderName?: string;
  primaryFunderContact?: string;
  primaryFunderType?: any;
  coFundersNotes?: string;
  promisedReturnType: ReturnTermType;
  promisedReturnRatePercent: number;
  promisedPayoutSchedule: string;
  securityOffered: string;
  linkedFundingList: FundingSource[];
}

function getLinkedFundingDetails(
  dealId: string,
  dealTitle: string,
  fundingList: FundingSource[],
  staticDeal: {
    linkedFundingIds?: string[];
    fundingRequiredZAR?: number;
    capitalRaisedZAR?: number;
    primaryFunderName?: string;
    primaryFunderContact?: string;
    primaryFunderType?: any;
    coFundersNotes?: string;
    promisedReturnType?: ReturnTermType;
    promisedReturnRatePercent?: number;
    promisedPayoutSchedule?: string;
    securityOffered?: string;
  },
  defaultFallbacks: {
    fundingRequiredDefault?: number;
    promisedReturnTypeDefault?: ReturnTermType;
    promisedReturnRateDefault?: number;
    promisedPayoutScheduleDefault?: string;
    securityOfferedDefault?: string;
  } = {}
): LinkedFundingResult {
  const linked = fundingList.filter(
    (f) =>
      f.status !== 'Standby' &&
      f.status !== 'Settled' &&
      (f.status as string) !== 'Repaid' &&
      (f.linkedDealId === dealId ||
        (staticDeal.linkedFundingIds || []).includes(f.id) ||
        (f.linkedDealName && f.linkedDealName.trim().toLowerCase() === dealTitle.trim().toLowerCase()))
  );

  const totalLedgerSecured = linked.reduce((sum, f) => sum + (f.capitalAmountZAR || 0), 0);
  const effectiveCapitalRaised = Math.max(staticDeal.capitalRaisedZAR || 0, totalLedgerSecured);

  const leadFunder = linked[0];
  const primaryFunderName = leadFunder?.lenderName || staticDeal.primaryFunderName;
  const primaryFunderContact =
    leadFunder?.contactPerson ||
    leadFunder?.entityOrContact ||
    leadFunder?.emailPhone ||
    staticDeal.primaryFunderContact;
  const primaryFunderType = leadFunder?.fundingType || staticDeal.primaryFunderType;

  let coFundersNotes = staticDeal.coFundersNotes;
  if (linked.length > 1) {
    const coFunderText = linked
      .slice(1)
      .map((f) => `${f.lenderName} (${formatZAR(f.capitalAmountZAR)})`)
      .join(', ');
    coFundersNotes = staticDeal.coFundersNotes
      ? `${staticDeal.coFundersNotes}, ${coFunderText}`
      : coFunderText;
  }

  const baseRequired = staticDeal.fundingRequiredZAR ?? defaultFallbacks.fundingRequiredDefault ?? 0;
  // Ensure target capital raise reflects at least the capital already secured
  const effectiveFundingRequired = Math.max(baseRequired, effectiveCapitalRaised);

  const promisedReturnType =
    staticDeal.promisedReturnType ??
    leadFunder?.returnTermsType ??
    defaultFallbacks.promisedReturnTypeDefault ??
    'Fixed Interest';

  const promisedReturnRatePercent =
    staticDeal.promisedReturnRatePercent ??
    leadFunder?.returnRatePercent ??
    defaultFallbacks.promisedReturnRateDefault ??
    (promisedReturnType === 'Equity Profit Split' ? 50 : 14);

  const promisedPayoutSchedule =
    staticDeal.promisedPayoutSchedule ??
    leadFunder?.paymentSchedule ??
    defaultFallbacks.promisedPayoutScheduleDefault ??
    (promisedReturnType === 'Monthly Coupon' || promisedReturnType === 'Fixed Interest'
      ? 'Monthly Interest'
      : 'At Exit (Maturity)');

  const securityOffered =
    staticDeal.securityOffered ??
    leadFunder?.securityOffered ??
    defaultFallbacks.securityOfferedDefault ??
    '2nd Mortgage Bond registered over title deed';

  return {
    capitalRaisedZAR: effectiveCapitalRaised,
    fundingRequiredZAR: effectiveFundingRequired,
    primaryFunderName,
    primaryFunderContact,
    primaryFunderType,
    coFundersNotes,
    promisedReturnType,
    promisedReturnRatePercent,
    promisedPayoutSchedule,
    securityOffered,
    linkedFundingList: linked,
  };
}

function ProposalGeneratorContent() {
  const searchParams = useSearchParams();
  const queryDealId = searchParams.get('dealId');

  const rentals = usePortfolioStore((state) => state.rentals);
  const flips = usePortfolioStore((state) => state.flips);
  const opportunities = usePortfolioStore((state) => state.opportunities);
  const funding = usePortfolioStore((state) => state.funding);
  const suppliers = usePortfolioStore((state) => state.suppliers);
  const investorProfile = usePortfolioStore((state) => state.investorProfile);
  const updateRental = usePortfolioStore((state) => state.updateRental);
  const updateFlip = usePortfolioStore((state) => state.updateFlip);
  const updateOpportunity = usePortfolioStore((state) => state.updateOpportunity);
  const developments = usePortfolioStore((state) => state.developments);
  const updateDevelopment = usePortfolioStore((state) => state.updateDevelopment);
  const proposalOverridesByDealId = usePortfolioStore((state) => state.proposalOverridesByDealId);
  const setProposalCopyOverride = usePortfolioStore((state) => state.setProposalCopyOverride);
  const resetProposalCopyField = usePortfolioStore((state) => state.resetProposalCopyField);
  const resetProposalCopyOverrides = usePortfolioStore((state) => state.resetProposalCopyOverrides);
  const restoreProposalCopyOverrides = usePortfolioStore((state) => state.restoreProposalCopyOverrides);

  const [showTenantNames, setShowTenantNames] = useState<boolean>(false);
  const [isEditCopyMode, setIsEditCopyMode] = useState<boolean>(false);
  const [hasEditedCopyInSession, setHasEditedCopyInSession] = useState<boolean>(false);
  const editCopyEntrySnapshotRef = useRef<ProposalCopyOverrides | undefined>(undefined);
  const [focusedDraft, setFocusedDraft] = useState<{ fieldKey: string; value: string } | null>(null);
  const [undoResetState, setUndoResetState] = useState<{
    dealId: string;
    snapshot: ProposalCopyOverrides;
  } | null>(null);

  useEffect(() => {
    if (!undoResetState) return;
    const timer = setTimeout(() => setUndoResetState(null), 5000);
    return () => clearTimeout(timer);
  }, [undoResetState]);

  // Combine Flips, Opportunities, and Active Rentals as pitch candidates
  const allDeals = useMemo(() => [
    ...flips.map((f) => {
      const linkedFlipFunding = funding.filter(
        (fs) => fs && (fs.linkedDealId === f.id || (f.linkedFundingIds || []).includes(fs.id))
      );
      const flipFin = calculateFlipFinancials(
        f,
        investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR,
        linkedFlipFunding
      );
      const fundingDetails = getLinkedFundingDetails(f.id, f.title, funding, {
        linkedFundingIds: f.linkedFundingIds,
        fundingRequiredZAR: f.fundingRequiredZAR,
        capitalRaisedZAR: f.capitalRaisedZAR,
        primaryFunderName: f.primaryFunderName,
        primaryFunderContact: f.primaryFunderContact,
        primaryFunderType: f.primaryFunderType,
        coFundersNotes: f.coFundersNotes,
        promisedReturnType: f.promisedReturnType,
        promisedReturnRatePercent: f.promisedReturnRatePercent,
        promisedPayoutSchedule: f.promisedPayoutSchedule,
        securityOffered: f.securityOffered,
      }, {
        fundingRequiredDefault: f.fundingRequiredZAR,
        promisedReturnTypeDefault: f.promisedReturnType || 'Fixed Interest',
        promisedReturnRateDefault: f.promisedReturnRatePercent || 14,
        promisedPayoutScheduleDefault: f.promisedPayoutSchedule || 'Monthly Interest',
        securityOfferedDefault: f.securityOffered || '2nd Mortgage Bond registered over title deed',
      });

      const linkedRental = rentals.find(
        (r) =>
          (f.convertedToRentalId && r.id === f.convertedToRentalId) ||
          (f.linkedRentalPropertyId && r.id === f.linkedRentalPropertyId) ||
          r.convertedFromFlipId === f.id
      );
      const linkedCollectionMetrics = linkedRental
        ? calculate12MonthCollectionMetrics(linkedRental)
        : null;

      return {
        id: f.id,
        type: 'flip' as const,
        title: f.title,
        address: f.address,
        city: f.city,
        openMarketValue: f.targetExitPriceZAR,
        purchasePrice: f.purchasePriceZAR,
        builtInEquity: Math.max(0, f.targetExitPriceZAR - f.purchasePriceZAR),
        builtInEquityPercent: f.targetExitPriceZAR > 0
          ? Number((((f.targetExitPriceZAR - f.purchasePriceZAR) / f.targetExitPriceZAR) * 100).toFixed(1))
          : 0,
        amenityScorecard: {
          schools: '0-5km' as const,
          policeStation: '0-5km' as const,
          medicalClinic: '0-5km' as const,
          shoppingMall: '0-5km' as const,
          compositeGrade: 'A-Grade (Prime Hub)' as const,
          compositeScore: 12,
        },
        acquisitionCosts: f.acquisitionCostsZAR,
        renovationBudget: flipFin.effectiveRenoCostZAR,
        strategy: f.strategy ?? 'Flip',
        source: f.source ?? 'Private Agent',
        auctioneerCommission: 0,
        municipalArrears: flipFin.totalMunicipalClearanceOutlayZAR,
        auctionReservePriceZAR: undefined,
        isNoReserveAuction: undefined,
        sheriffVatRegistered: undefined,
        privateAuctionCommissionPercent: undefined,
        useUnknownArrearsBuffer: undefined,
        sheriffOffice: undefined,
        auctionDate: undefined,
        auctionRegistrationFeeZAR: undefined,
        isSection13Eligible: false,
        holdingDurationMonths: f.estimatedDurationMonths ?? 6,
        exitCommissionPercent: flipFin.exitCommissionPercent,
        flipFinancials: flipFin,
        bondCancellationFeeZAR: f.bondCancellationFeeZAR,
        earlyTerminationNoticeGiven: f.earlyTerminationNoticeGiven,
        earlyTerminationPenaltyZAR: f.earlyTerminationPenaltyZAR,
        bondLTV: (f.monthlyBondPaymentZAR ?? 0) > 0 ? 80 : 0,
        monthlyBondHolding: f.monthlyBondPaymentZAR ?? 0,
        monthlyLeviesHolding: f.monthlyLeviesZAR ?? 0,
        monthlyRatesHolding: f.monthlyRatesTaxesZAR ?? 0,
        monthlyOtherHolding: f.monthlyOtherHoldingCostZAR ?? 0,
        monthlyHoldingCost: f.monthlyHoldingCostZAR ?? (
          (f.monthlyBondPaymentZAR ?? 0) +
          (f.monthlyLeviesZAR ?? 0) +
          (f.monthlyRatesTaxesZAR ?? 0) +
          (f.monthlyOtherHoldingCostZAR ?? 0)
        ),
        targetExitPrice: f.targetExitPriceZAR,
        completionDate: f.targetCompletionDate,
        boq: f.boq,
        notes: f.notes,
        fundingRequiredZAR: fundingDetails.fundingRequiredZAR,
        capitalRaisedZAR: fundingDetails.capitalRaisedZAR,
        primaryFunderName: fundingDetails.primaryFunderName,
        primaryFunderContact: fundingDetails.primaryFunderContact,
        primaryFunderType: fundingDetails.primaryFunderType,
        coFundersNotes: fundingDetails.coFundersNotes,
        promisedReturnType: fundingDetails.promisedReturnType,
        promisedReturnRatePercent: fundingDetails.promisedReturnRatePercent,
        promisedPayoutSchedule: fundingDetails.promisedPayoutSchedule,
        securityOffered: fundingDetails.securityOffered,
        monthlyRent: linkedRental?.monthlyGrossRentZAR || Math.round(f.purchasePriceZAR * 0.009),
        monthlyLevies: f.monthlyLeviesZAR || 0,
        monthlyRates: f.monthlyRatesTaxesZAR || 0,
        depositZAR: 0,
        loanToValue: 100,
        interestRatePercent: 11.75,
        loanTermYears: 20,
        annualCapitalGrowthPercent: 5.0,
        annualRentalEscalationPercent: 6.0,
        annualExpenseInflationPercent: 6.0,
        bondTermYears: 20,
        ancillaryIncomes: linkedRental?.ancillaryIncomes || [],
        tenantArrears: linkedCollectionMetrics?.tenantArrears ?? 0,
        overdueMonths: linkedCollectionMetrics?.overdueMonths ?? 0,
        collectionRate: linkedCollectionMetrics?.collectionRate ?? 100,
        totalCollected12m: linkedCollectionMetrics?.totalCollected12m ?? 0,
        totalBilled12m: linkedCollectionMetrics?.totalBilled12m ?? 0,
        paidInFullMonths: linkedCollectionMetrics?.paidInFullMonths ?? 0,
        totalTrackedMonths: linkedCollectionMetrics?.totalTrackedMonths ?? 0,
        arrearsWriteOffsTotal: linkedCollectionMetrics?.totalBadDebt ?? 0,
        isCollectionRisk: linkedCollectionMetrics?.isCollectionRisk ?? false,
        actualCollectedRentAvg: linkedCollectionMetrics?.actualCollectedRentAvg ?? 0,
        adjustedVacancyRate: linkedCollectionMetrics?.adjustedVacancyRate ?? 5,
        sixMonthCollectionRatePercent: linkedCollectionMetrics?.sixMonthCollectionRatePercent ?? 0,
        verifiedRefCount: linkedCollectionMetrics?.verifiedRefCount ?? 0,
        netPrepaidUtilityRecoveryZAR: linkedCollectionMetrics?.netPrepaidUtilityRecoveryZAR ?? 0,
        rawRental: linkedRental,
        occupantRisk: f.occupantRisk,
      };
    }),
    ...opportunities.map((o) => {
      const openMarket = o.openMarketValueZAR || Math.round(o.purchasePrice * 1.2);
      const builtIn = o.builtInEquityZAR ?? (openMarket - o.purchasePrice);
      const builtInPct = o.builtInEquityPercent ?? Number(((builtIn / openMarket) * 100).toFixed(1));
      const scorecard = o.amenityScorecard ?? {
        schools: '0-5km' as const,
        policeStation: '0-5km' as const,
        medicalClinic: '0-5km' as const,
        shoppingMall: '0-5km' as const,
        compositeGrade: 'A-Grade (Prime Hub)' as const,
        compositeScore: 12,
      };

      const fundingDetails = getLinkedFundingDetails(o.id, o.title, funding, {
        fundingRequiredZAR: o.fundingRequiredZAR,
        capitalRaisedZAR: o.capitalRaisedZAR,
        primaryFunderName: o.primaryFunderName,
        primaryFunderContact: o.primaryFunderContact,
        primaryFunderType: o.primaryFunderType,
        coFundersNotes: o.coFundersNotes,
        promisedReturnType: o.promisedReturnType,
        promisedReturnRatePercent: o.promisedReturnRatePercent,
        promisedPayoutSchedule: o.promisedPayoutSchedule,
        securityOffered: o.securityOffered,
      }, {
        fundingRequiredDefault: o.fundingRequiredZAR,
        promisedReturnTypeDefault: o.promisedReturnType || 'Fixed Interest',
        promisedReturnRateDefault: o.promisedReturnRatePercent || 14,
        promisedPayoutScheduleDefault: o.promisedPayoutSchedule || 'Monthly Interest',
        securityOfferedDefault: o.securityOffered || '2nd Mortgage Bond registered over title deed',
      });

      return {
        id: o.id,
        type: 'opportunity' as const,
        title: o.title,
        address: o.address,
        city: o.city,
        openMarketValue: openMarket,
        purchasePrice: o.purchasePrice,
        builtInEquity: builtIn,
        builtInEquityPercent: builtInPct,
        amenityScorecard: scorecard,
        acquisitionCosts: o.costs.totalAcquisitionCost - o.purchasePrice,
        renovationBudget: o.estimatedRehabCost,
        strategy: o.strategy ?? 'Rental',
        source: o.source,
        auctioneerCommission: o.auctioneerCommissionZAR ?? 0,
        municipalArrears: o.municipalArrearsZAR ?? 0,
        auctionReservePriceZAR: o.auctionReservePriceZAR,
        isNoReserveAuction: o.isNoReserveAuction,
        sheriffVatRegistered: o.sheriffVatRegistered,
        privateAuctionCommissionPercent: o.privateAuctionCommissionPercent,
        useUnknownArrearsBuffer: o.useUnknownArrearsBuffer,
        sheriffOffice: o.sheriffOffice,
        auctionDate: o.auctionDate,
        auctionRegistrationFeeZAR: o.auctionRegistrationFeeZAR,
        isSection13Eligible: o.section13sex?.isEligible ?? false,
        section13Allowance: o.section13sex?.annualAllowanceZAR ?? 0,
        holdingDurationMonths: o.holdingPeriodMonths ?? 6,
        exitCommissionPercent: o.exitCommissionPercent ?? 5.75,
        bondCancellationFeeZAR: o.bondCancellationFeeZAR,
        earlyTerminationNoticeGiven: o.earlyTerminationNoticeGiven,
        earlyTerminationPenaltyZAR: o.earlyTerminationPenaltyZAR,
        bondLTV: o.bondLTV,
        monthlyBondHolding: o.monthlyBondPaymentZAR ?? (o.bondLTV ? calculateMonthlyBondRepayment(o.purchasePrice * (o.bondLTV / 100), o.interestRatePercent ?? 11.75, o.loanTermYears ?? 20) : 0),
        monthlyLeviesHolding: o.monthlyLevies ?? 0,
        monthlyRatesHolding: o.monthlyRatesTaxes ?? 0,
        monthlyOtherHolding: o.monthlyOtherHoldingCostZAR ?? 1500,
        monthlyHoldingCost: o.monthlyHoldingCostZAR ?? (
          (o.monthlyLevies ?? 0) +
          (o.monthlyRatesTaxes ?? 0) +
          (o.monthlyBondPaymentZAR ?? (o.bondLTV ? calculateMonthlyBondRepayment(o.purchasePrice * (o.bondLTV / 100), o.interestRatePercent ?? 11.75, o.loanTermYears ?? 20) : 0)) +
          (o.monthlyOtherHoldingCostZAR ?? 1500)
        ),
        targetExitPrice: o.targetExitPrice,
        completionDate: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split('T')[0],
        boq: [],
        notes: o.notes || `Sourced via ${o.source}. Gross Yield: ${o.grossYield}%, Cap Rate: ${o.capRate}%`,
        fundingRequiredZAR: fundingDetails.fundingRequiredZAR,
        capitalRaisedZAR: fundingDetails.capitalRaisedZAR,
        primaryFunderName: fundingDetails.primaryFunderName,
        primaryFunderContact: fundingDetails.primaryFunderContact,
        primaryFunderType: fundingDetails.primaryFunderType,
        coFundersNotes: fundingDetails.coFundersNotes,
        promisedReturnType: fundingDetails.promisedReturnType,
        promisedReturnRatePercent: fundingDetails.promisedReturnRatePercent,
        promisedPayoutSchedule: fundingDetails.promisedPayoutSchedule,
        securityOffered: fundingDetails.securityOffered,
        monthlyRent: o.monthlyRentalEstimate,
        monthlyLevies: o.monthlyLevies,
        monthlyRates: o.monthlyRatesTaxes,
        annualInsurance: o.annualInsurance ?? 7_200,
        managementFeePercent: o.managementFeePercent ?? 8,
        agencyVatApplicable: o.agencyVatApplicable ?? true,
        vacancyRatePercent: o.vacancyRatePercent ?? 5,
        monthlyMaintenanceReserveZAR: o.monthlyMaintenanceReserveZAR,
        monthlyPrepaidVendingFeeZAR: o.monthlyPrepaidVendingFeeZAR,
        monthlyCommunalServicesZAR: o.monthlyCommunalServicesZAR,
        numberOfUnits: o.numberOfUnits,
        floorAreaSqm: o.floorAreaSqm,
        isVatInclusiveDeveloperSale: o.isVatInclusiveDeveloperSale,
        tenantPlacementFeePercent: o.tenantPlacementFeePercent,
        annualSpvAdminAuditFeeZAR: o.annualSpvAdminAuditFeeZAR,
        refinanceLtvPercent: o.refinanceLtvPercent,
        depositZAR: o.depositZAR,
        loanToValue: o.loanToValuePercent,
        interestRatePercent: o.interestRatePercent,
        loanTermYears: o.loanTermYears,
        annualCapitalGrowthPercent: o.annualCapitalGrowthPercent ?? 5.0,
        annualRentalEscalationPercent: o.annualRentalEscalationPercent ?? 6.0,
        annualExpenseInflationPercent: o.annualExpenseInflationPercent ?? 6.0,
        bondTermYears: o.bondTermYears ?? o.loanTermYears ?? 20,
        extraMonthlyPaymentZAR: o.extraMonthlyPaymentZAR,
        ancillaryIncomes: o.ancillaryIncomes || [],
        tenantArrears: 0,
        overdueMonths: 0,
        collectionRate: 100,
        totalCollected12m: 0,
        totalBilled12m: 0,
        paidInFullMonths: 0,
        totalTrackedMonths: 0,
        arrearsWriteOffsTotal: 0,
        isCollectionRisk: false,
        actualCollectedRentAvg: 0,
        adjustedVacancyRate: o.vacancyRatePercent ?? 5,
        sixMonthCollectionRatePercent: 0,
        verifiedRefCount: 0,
        netPrepaidUtilityRecoveryZAR: 0,
        rawRental: undefined,
        occupantRisk: o.occupantRisk,
      };
    }),
    ...rentals.map((r) => {
      const openMarket = r.marketValueZAR || r.purchasePriceZAR;
      const builtIn = Math.max(0, openMarket - (r.outstandingBondBalanceZAR || r.purchasePriceZAR));
      const builtInPct = openMarket > 0 ? Number(((builtIn / openMarket) * 100).toFixed(1)) : 0;
      const holdingCosts = calculateRentalHoldingCosts(r);
      const collectionMetrics = calculate12MonthCollectionMetrics(r);

      const fundingDetails = getLinkedFundingDetails(r.id, r.title, funding, {
        fundingRequiredZAR: r.fundingRequiredZAR,
        capitalRaisedZAR: r.capitalRaisedZAR,
        primaryFunderName: r.primaryFunderName,
        primaryFunderContact: r.primaryFunderContact,
        primaryFunderType: r.primaryFunderType,
        coFundersNotes: r.coFundersNotes,
        promisedReturnType: r.promisedReturnType,
        promisedReturnRatePercent: r.promisedReturnRatePercent,
        promisedPayoutSchedule: r.promisedPayoutSchedule,
        securityOffered: r.securityOffered,
      }, {
        fundingRequiredDefault: Math.round(openMarket * 0.3),
        promisedReturnTypeDefault: 'Monthly Coupon',
        promisedReturnRateDefault: 13.5,
        promisedPayoutScheduleDefault: 'Monthly Interest',
        securityOfferedDefault: '2nd Mortgage Bond registered over title deed',
      });

      return {
        id: r.id,
        type: 'rental' as const,
        title: r.title,
        address: r.address,
        city: r.city,
        openMarketValue: openMarket,
        purchasePrice: r.purchasePriceZAR,
        builtInEquity: builtIn,
        builtInEquityPercent: builtInPct,
        amenityScorecard: {
          schools: '0-5km' as const,
          policeStation: '0-5km' as const,
          medicalClinic: '0-5km' as const,
          shoppingMall: '0-5km' as const,
          compositeGrade: 'A-Grade (Prime Hub)' as const,
          compositeScore: 12,
        },
        acquisitionCosts: Math.round(r.purchasePriceZAR * 0.05),
        renovationBudget: 0,
        strategy: 'Rental' as DealStrategy,
        source: r.source ?? 'Private Agent',
        auctioneerCommission: 0,
        municipalArrears: 0,
        auctionReservePriceZAR: undefined,
        isNoReserveAuction: undefined,
        sheriffVatRegistered: undefined,
        privateAuctionCommissionPercent: undefined,
        useUnknownArrearsBuffer: undefined,
        sheriffOffice: undefined,
        auctionDate: undefined,
        auctionRegistrationFeeZAR: undefined,
        isSection13Eligible: Boolean(r.section13sexAnnualShieldZAR && r.section13sexAnnualShieldZAR > 0),
        section13Allowance: r.section13sexAnnualShieldZAR ?? 0,
        holdingDurationMonths: 12,
        monthlyBondHolding: holdingCosts.monthlyBond,
        monthlyLeviesHolding: holdingCosts.monthlyLevies,
        monthlyRatesHolding: holdingCosts.monthlyRates,
        monthlyOtherHolding: holdingCosts.monthlyOther,
        monthlyHoldingCost: holdingCosts.monthlyHoldingCost,
        targetExitPrice: openMarket,
        exitCommissionPercent: 5.75,
        bondCancellationFeeZAR: r.bondCancellationFeeZAR,
        earlyTerminationNoticeGiven: r.earlyTerminationNoticeGiven,
        earlyTerminationPenaltyZAR: r.earlyTerminationPenaltyZAR,
        bondLTV: (r.outstandingBondBalanceZAR || 0) > 0 && openMarket > 0 ? Math.round(((r.outstandingBondBalanceZAR || 0) / openMarket) * 100) : 0,
        completionDate: r.leases?.[0]?.leaseEndDate || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        boq: [],
        notes: r.notes || '',
        fundingRequiredZAR: fundingDetails.fundingRequiredZAR,
        capitalRaisedZAR: fundingDetails.capitalRaisedZAR,
        primaryFunderName: fundingDetails.primaryFunderName,
        primaryFunderContact: fundingDetails.primaryFunderContact,
        primaryFunderType: fundingDetails.primaryFunderType,
        coFundersNotes: fundingDetails.coFundersNotes,
        promisedReturnType: fundingDetails.promisedReturnType,
        promisedReturnRatePercent: fundingDetails.promisedReturnRatePercent,
        promisedPayoutSchedule: fundingDetails.promisedPayoutSchedule,
        securityOffered: fundingDetails.securityOffered,
        monthlyRent: holdingCosts.grossRentZAR,
        monthlyLevies: holdingCosts.monthlyLevies,
        monthlyRates: holdingCosts.monthlyRates,
        annualInsurance: r.propertyType === 'Freehold House' ? (r.annualBuildingInsuranceZAR ?? 0) : 0,
        managementFeePercent: r.agencyCommissionPercent ?? 8,
        agencyVatApplicable: r.agencyVatApplicable ?? true,
        vacancyRatePercent: 5,
        monthlyMaintenanceReserveZAR: r.monthlyMaintenanceReserveZAR,
        monthlyPrepaidVendingFeeZAR: r.monthlyPrepaidVendingFeeZAR,
        monthlyCommunalServicesZAR: r.monthlyCommunalServicesZAR,
        numberOfUnits: r.leases?.length && r.leases.length > 1 ? r.leases.length : undefined,
        floorAreaSqm: undefined,
        isVatInclusiveDeveloperSale: undefined,
        tenantPlacementFeePercent: undefined,
        annualSpvAdminAuditFeeZAR: undefined,
        refinanceLtvPercent: undefined,
        depositZAR: Math.max(0, openMarket - (r.outstandingBondBalanceZAR || 0)),
        loanToValue: openMarket > 0 ? Math.round(((r.outstandingBondBalanceZAR || 0) / openMarket) * 100) : 70,
        interestRatePercent: r.bondInterestRatePercent ?? 11.75,
        loanTermYears: 20,
        annualCapitalGrowthPercent: 5.0,
        annualRentalEscalationPercent: r.leases?.[0]?.annualEscalationPercent || 6.0,
        annualExpenseInflationPercent: 6.0,
        bondTermYears: 20,
        extraMonthlyPaymentZAR: r.extraMonthlyPaymentZAR,
        ancillaryIncomes: r.ancillaryIncomes || [],
        tenantArrears: collectionMetrics.tenantArrears,
        overdueMonths: collectionMetrics.overdueMonths,
        collectionRate: collectionMetrics.collectionRate,
        totalCollected12m: collectionMetrics.totalCollected12m,
        totalBilled12m: collectionMetrics.totalBilled12m,
        paidInFullMonths: collectionMetrics.paidInFullMonths,
        totalTrackedMonths: collectionMetrics.totalTrackedMonths,
        arrearsWriteOffsTotal: collectionMetrics.totalBadDebt,
        isCollectionRisk: collectionMetrics.isCollectionRisk,
        actualCollectedRentAvg: collectionMetrics.actualCollectedRentAvg,
        adjustedVacancyRate: collectionMetrics.adjustedVacancyRate,
        sixMonthCollectionRatePercent: collectionMetrics.sixMonthCollectionRatePercent,
        verifiedRefCount: collectionMetrics.verifiedRefCount,
        netPrepaidUtilityRecoveryZAR: collectionMetrics.netPrepaidUtilityRecoveryZAR,
        rawRental: r,
        occupantRisk: undefined,
      };
    }),
    ...developments.map((d) => mapDevelopmentToProposalDeal(d, funding)),
  ], [flips, opportunities, rentals, developments, funding, investorProfile]);

  const [selectedDealId, setSelectedDealId] = useState<string>(
    queryDealId || allDeals[0]?.id || ''
  );

  useEffect(() => {
    if (queryDealId) {
      setSelectedDealId(queryDealId);
    }
  }, [queryDealId]);

  const deal = allDeals.find((d) => d.id === selectedDealId) || allDeals[0];

  const [pitchStrategy, setPitchStrategy] = useState<DealStrategy>(
    deal?.type === 'development'
      ? 'Development'
      : deal?.strategy ?? ((deal as any)?.type === 'flip' ? 'Flip' : 'Rental')
  );

  useEffect(() => {
    setFocusedDraft(null);
    setHasEditedCopyInSession(false);
    editCopyEntrySnapshotRef.current = undefined;
  }, [selectedDealId]);

  useEffect(() => {
    setFocusedDraft(null);
  }, [pitchStrategy]);

  const activeOverrides = deal ? proposalOverridesByDealId[deal.id] : undefined;
  const defaultDealThesisQuote =
    deal?.notes ||
    (deal?.type === 'rental' && (deal as any).rawRental
      ? `Seasoned portfolio asset. Tenant: ${showTenantNames ? ((deal as any).rawRental.leases?.[0]?.tenantName || 'In-place') : 'In-Place (Masked)'}. Gross Rent: ${formatZAR((deal as any).rawRental.monthlyGrossRentZAR)}/mo. Bond balance: ${formatZAR((deal as any).rawRental.outstandingBondBalanceZAR || 0)}.`
      : '');
  const resolvedDealThesisQuote = activeOverrides?.dealThesisQuote ?? defaultDealThesisQuote;

  const isFlip = pitchStrategy === 'Flip';

  const projectionData = useMemo(() => {
    if (!deal || isFlip) return [];
    if (deal.type === 'rental' && (deal as any).rawRental) {
      return generateRentalLongTermProjection((deal as any).rawRental);
    }
    const d = deal as any;
    const vacancyRate = deal.type === 'rental' && (deal.collectionRate ?? 100) < 90
      ? Math.max(5, Math.round(100 - deal.collectionRate))
      : (d.vacancyRatePercent ?? 5);
    return generateLongTermProjection({
      purchasePrice: deal.purchasePrice,
      openMarketValueZAR: deal.openMarketValue,
      depositZAR: deal.depositZAR ?? 0,
      bondLTV: deal.loanToValue ?? 100,
      loanToValuePercent: deal.loanToValue ?? 100,
      interestRatePercent: deal.interestRatePercent ?? 11.75,
      loanTermYears: deal.bondTermYears ?? deal.loanTermYears ?? 20,
      bondTermYears: deal.bondTermYears ?? 20,
      annualCapitalGrowthPercent: deal.annualCapitalGrowthPercent ?? 5.0,
      annualRentalEscalationPercent: deal.annualRentalEscalationPercent ?? 6.0,
      annualExpenseInflationPercent: deal.annualExpenseInflationPercent ?? 6.0,
      monthlyRentalEstimate: deal.monthlyRent || Math.round(deal.purchasePrice * 0.009),
      monthlyLevies: deal.monthlyLevies || 0,
      monthlyRatesTaxes: deal.monthlyRates || 0,
      annualInsurance: d.annualInsurance ?? 7_200,
      managementFeePercent: d.managementFeePercent ?? 8,
      agencyVatApplicable: d.agencyVatApplicable ?? true,
      vacancyRatePercent: vacancyRate,
      monthlyMaintenanceReserveZAR: d.monthlyMaintenanceReserveZAR,
      monthlyPrepaidVendingFeeZAR: d.monthlyPrepaidVendingFeeZAR,
      monthlyCommunalServicesZAR: d.monthlyCommunalServicesZAR,
      tenantPlacementFeePercent: d.tenantPlacementFeePercent,
      annualSpvAdminAuditFeeZAR: d.annualSpvAdminAuditFeeZAR,
      extraMonthlyPaymentZAR: d.extraMonthlyPaymentZAR,
    });
  }, [deal, isFlip]);

  const proposalPaydownImpact = useMemo(() => {
    if (!deal || isFlip) return null;
    const d = deal as any;
    const extra = d.extraMonthlyPaymentZAR || 0;
    if (extra <= 0) return null;
    const bondDebt = deal.type === 'rental' && deal.rawRental?.outstandingBondBalanceZAR !== undefined
      ? deal.rawRental.outstandingBondBalanceZAR
      : Math.max(0, deal.purchasePrice - (deal.depositZAR ?? 0));
    if (bondDebt <= 0) return null;
    return calculatePaydownImpact({
      principal: bondDebt,
      annualRatePercent: deal.interestRatePercent ?? 11.75,
      termYears: deal.bondTermYears ?? deal.loanTermYears ?? 20,
      extraMonthlyPaymentZAR: extra,
      startPropertyValue: deal.openMarketValue || deal.purchasePrice,
      annualGrowthPercent: deal.annualCapitalGrowthPercent ?? 5.0,
      refinanceLtvPercent: 75,
    });
  }, [deal, isFlip]);

  const proposalRateShockScenarios = useMemo(() => {
    if (!deal || isFlip) return [];
    if (deal.type === 'rental' && (deal as any).rawRental) {
      const rawRental = (deal as any).rawRental;
      const debt = rawRental.outstandingBondBalanceZAR ?? 0;
      if (debt <= 0) return [];
      const cf = calculateRentalCashflow(rawRental);
      return calculateRateShockScenarios({
        monthlyNoi: cf.monthlyNOI,
        bondAmount: debt,
        baseRatePercent: rawRental.bondInterestRatePercent ?? 11.75,
        loanTermYears: rawRental.loanTermYears ?? 20,
        minDscr: investorProfile?.minDscr ?? 1.2,
      });
    }
    const d = deal as any;
    const dscrResult = calculateDealDscr({
      purchasePrice: deal.purchasePrice,
      propertyType: d.propertyType,
      monthlyRentalEstimate: deal.monthlyRent || Math.round(deal.purchasePrice * 0.009),
      monthlyLevies: deal.monthlyLevies || 0,
      monthlyRatesTaxes: deal.monthlyRates || 0,
      annualInsurance: d.annualInsurance ?? 7_200,
      managementFeePercent: d.managementFeePercent ?? 8,
      agencyVatApplicable: d.agencyVatApplicable ?? true,
      vacancyRatePercent: d.vacancyRatePercent ?? 5,
      depositZAR: deal.depositZAR,
      bondLTV: deal.loanToValue ?? 100,
      loanToValuePercent: deal.loanToValue ?? 100,
      interestRatePercent: deal.interestRatePercent ?? 11.75,
      loanTermYears: deal.bondTermYears ?? deal.loanTermYears ?? 20,
    }, investorProfile);

    const effLtv = deal.loanToValue ?? 100;
    const deposit =
      deal.depositZAR !== undefined
        ? deal.depositZAR
        : Math.max(0, Math.round(deal.purchasePrice * (1 - effLtv / 100)));
    const debt = Math.max(0, deal.purchasePrice - deposit);

    if (debt <= 0) return [];

    return calculateRateShockScenarios({
      monthlyNoi: dscrResult.monthlyNoi,
      bondAmount: debt,
      baseRatePercent: deal.interestRatePercent ?? 11.75,
      loanTermYears: deal.bondTermYears ?? deal.loanTermYears ?? 20,
      minDscr: investorProfile?.minDscr ?? 1.2,
    });
  }, [deal, isFlip, investorProfile]);

  // Proposed Investor Terms state
  const [fundingOfferType, setFundingOfferType] = useState<ReturnTermType>('Fixed Interest');
  const [offeredRate, setOfferedRate] = useState<number>(14);
  const [securityType, setSecurityType] = useState('2nd Mortgage Bond registered over title deed');
  const [capitalRequested, setCapitalRequested] = useState<number>(
    deal ? Math.round((deal.purchasePrice + deal.acquisitionCosts + deal.renovationBudget) * 0.7) : 1000000
  );
  const [fundingPosition, setFundingPosition] = useState<FundingPositionMode>(() => {
    const savedPos = deal ? proposalOverridesByDealId[deal.id]?.fundingPosition : undefined;
    if (savedPos) return savedPos;
    if (deal?.type === 'rental' && (deal.rawRental?.outstandingBondBalanceZAR || 0) > 0) {
      return 'second_charge';
    }
    if (deal?.type === 'development' && ((deal as any).rawDevelopment?.developmentFacilityDrawnZAR || 0) > 0) {
      return 'second_charge';
    }
    return 'first_charge';
  });
  const [drawdownMode, setDrawdownMode] = useState<DrawdownMode>(() => {
    const savedDrawdown = deal ? proposalOverridesByDealId[deal.id]?.drawdownMode : undefined;
    if (savedDrawdown) return savedDrawdown;
    return deal?.type === 'development' ? 'phased_scurve' : 'lump_sum';
  });
  const [facilityTermMonths, setFacilityTermMonths] = useState<number>(() => {
    const savedTerm = deal ? proposalOverridesByDealId[deal.id]?.facilityTermMonths : undefined;
    if (savedTerm !== undefined) return savedTerm;
    if (!deal) return 6;
    if (deal.type === 'development') {
      const rawDev = (deal as any).rawDevelopment;
      return Math.max(
        1,
        (rawDev?.preApprovalMonths || 0) + (rawDev?.constructionMonths || 0) ||
          deal.holdingDurationMonths ||
          12
      );
    }
    if (deal.type === 'rental') return 12;
    return deal.holdingDurationMonths || 6;
  });
  const [isSavedFeedback, setIsSavedFeedback] = useState(false);
  const [isAddFundingModalOpen, setIsAddFundingModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleReturnTermsChange = (newStructure: ReturnTermType) => {
    setFundingOfferType(newStructure);

    if (newStructure === 'Equity Profit Split') {
      if (offeredRate === 14 || offeredRate === 14.5) {
        setOfferedRate(50);
      }
    } else {
      if (offeredRate === 50) {
        setOfferedRate(14);
      }
    }
  };

  // Sync state when deal selection changes
  useEffect(() => {
    if (deal) {
      const initialStrategy: DealStrategy =
        deal.type === 'development'
          ? 'Development'
          : deal.strategy ?? ((deal as any).type === 'flip' ? 'Flip' : 'Rental');
      setPitchStrategy(initialStrategy);

      const isDealFlip = initialStrategy === 'Flip';
      const duration = deal.holdingDurationMonths || 6;
      const burn = deal.monthlyHoldingCost ?? (deal.monthlyBondHolding + deal.monthlyLeviesHolding + deal.monthlyRatesHolding + deal.monthlyOtherHolding);
      const isDealEviction = isEvictionActive(deal.occupantRisk);
      const dealEvictionCosts = calculateEvictionCarryingCost({
        risk: deal.occupantRisk,
        monthlyBondInterestZAR: deal.monthlyBondHolding,
        monthlyRatesZAR: deal.monthlyRatesHolding,
        monthlyLeviesZAR: deal.monthlyLeviesHolding,
      });
      const dealEvictionDelayBurn = isDealFlip && isDealEviction ? dealEvictionCosts.evictionDelayBurnZAR : 0;
      const dealLegalReserve = isDealEviction ? Math.max(0, deal.occupantRisk?.budgetedLegalEvictionCostZAR || 0) : 0;
      const reserve = isDealFlip ? (burn * duration) + dealEvictionDelayBurn : 0;
      const auctionFee = deal.auctioneerCommission || 0;
      const arrears = deal.municipalArrears || 0;
      const fullProjectOutlay = deal.purchasePrice + deal.acquisitionCosts + deal.renovationBudget + dealLegalReserve + reserve + auctionFee + arrears;

      const defaultCapital =
        deal.fundingRequiredZAR ??
        Math.round(fullProjectOutlay * 0.7);
      const defaultOfferType: ReturnTermType =
        (deal.promisedReturnType as ReturnTermType) ?? 'Fixed Interest';
      const defaultRate =
        deal.promisedReturnRatePercent ?? (defaultOfferType === 'Equity Profit Split' ? 50 : 14);
      const defaultSec = deal.securityOffered ?? '2nd Mortgage Bond registered over title deed';
      setCapitalRequested(defaultCapital);
      setFundingOfferType(defaultOfferType);
      setOfferedRate(defaultRate);
      setSecurityType(defaultSec);

      const savedStructurerOverrides = proposalOverridesByDealId[deal.id];

      const defaultPos: FundingPositionMode =
        (deal.type === 'rental' && (deal.rawRental?.outstandingBondBalanceZAR || 0) > 0) ||
        (deal.type === 'development' && ((deal as any).rawDevelopment?.developmentFacilityDrawnZAR || 0) > 0)
          ? 'second_charge'
          : 'first_charge';
      setFundingPosition(savedStructurerOverrides?.fundingPosition ?? defaultPos);

      const defaultDrawdown: DrawdownMode =
        deal.type === 'development' ? 'phased_scurve' : 'lump_sum';
      setDrawdownMode(savedStructurerOverrides?.drawdownMode ?? defaultDrawdown);

      if (savedStructurerOverrides?.facilityTermMonths !== undefined) {
        setFacilityTermMonths(savedStructurerOverrides.facilityTermMonths);
      } else if (deal.type === 'development') {
        const rawDev = (deal as any).rawDevelopment;
        setFacilityTermMonths(
          Math.max(
            1,
            (rawDev?.preApprovalMonths || 0) + (rawDev?.constructionMonths || 0) ||
              deal.holdingDurationMonths ||
              12
          )
        );
      } else if (deal.type === 'rental') {
        setFacilityTermMonths(12);
      } else {
        setFacilityTermMonths(deal.holdingDurationMonths || 6);
      }
    }
  }, [selectedDealId]);

  const handleSaveTermsToDeal = () => {
    if (!deal) return;
    if (deal.type === 'flip') {
      updateFlip(deal.id, {
        strategy: pitchStrategy,
        fundingRequiredZAR: capitalRequested,
        promisedReturnType: fundingOfferType,
        promisedReturnRatePercent: offeredRate,
        securityOffered: securityType,
      });
    } else if (deal.type === 'opportunity') {
      updateOpportunity(deal.id, {
        strategy: pitchStrategy,
        fundingRequiredZAR: capitalRequested,
        promisedReturnType: fundingOfferType,
        promisedReturnRatePercent: offeredRate,
        securityOffered: securityType,
      });
    } else if (deal.type === 'rental') {
      updateRental(deal.id, {
        fundingRequiredZAR: capitalRequested,
        promisedReturnType: fundingOfferType,
        promisedReturnRatePercent: offeredRate,
        securityOffered: securityType,
      });
    } else if (deal.type === 'development') {
      updateDevelopment(deal.id, {
        developmentFacilityLimitZAR: capitalRequested,
      });
    }
    setProposalCopyOverride(deal.id, {
      facilityTermMonths,
      fundingPosition,
      drawdownMode,
    });
    setIsSavedFeedback(true);
    setTimeout(() => setIsSavedFeedback(false), 3000);
  };

  const fundingInitialValues: Partial<FundingSource> = {
    linkedDealId: deal?.id,
    linkedDealName: deal?.title,
    capitalAmountZAR: Number(capitalRequested) || 0,
    returnTermsType: fundingOfferType,
    returnRatePercent: Number(offeredRate) || 0,
    securityOffered: securityType,
    lenderName: deal?.primaryFunderName || '',
    contactPerson: deal?.primaryFunderContact || '',
    status: 'Standby', // Preserves portfolio cash math until drawn
    paymentSchedule:
      fundingOfferType === 'Monthly Coupon' || fundingOfferType === 'Fixed Interest'
        ? 'Monthly Interest'
        : 'At Exit (Maturity)',
    notes: [
      securityType ? `Security: ${securityType}` : '',
      resolvedDealThesisQuote ? `Thesis: ${resolvedDealThesisQuote}` : '',
    ]
      .filter(Boolean)
      .join(' • '),
  };

  const handleFundingCreated = (createdFunding: FundingSource) => {
    if (!deal) return;
    const updates: any = {};
    if (!deal.primaryFunderName && createdFunding.lenderName) {
      updates.primaryFunderName = createdFunding.lenderName;
      updates.primaryFunderContact = createdFunding.contactPerson || createdFunding.entityOrContact || createdFunding.emailPhone || '';
    }
    if (createdFunding.status === 'Active') {
      const drawnAmount = createdFunding.tranches?.length
        ? createdFunding.tranches.filter((t) => t.isDisbursed).reduce((s, t) => s + t.amountZAR, 0)
        : createdFunding.capitalAmountZAR;
      updates.capitalRaisedZAR = (deal.capitalRaisedZAR || 0) + drawnAmount;
    }
    if (Object.keys(updates).length > 0) {
      if (deal.type === 'flip') {
        updateFlip(deal.id, updates);
      } else if (deal.type === 'opportunity') {
        updateOpportunity(deal.id, updates);
      } else if (deal.type === 'rental') {
        updateRental(deal.id, updates);
      } else if (deal.type === 'development') {
        updateDevelopment(deal.id, updates);
      }
    }
    setToastMessage('Facility successfully recorded in Funding & Capital Ledger');
  };

  // Financial calculations
  const isDevelopment = deal?.type === 'development';
  const activeDevelopment = isDevelopment ? (deal as any).rawDevelopment : undefined;
  const selectedDevNode = useMemo(() => {
    if (!activeDevelopment) return undefined;
    return findInvestmentNode(
      activeDevelopment.investmentNodeId ||
        `${activeDevelopment.address || ''} ${activeDevelopment.title || ''} ${activeDevelopment.city || ''}`
    );
  }, [activeDevelopment]);
  const devFin = isDevelopment ? (deal as any).developmentFinancials : undefined;
  const flipFin = deal?.type === 'flip' ? (deal as any).flipFinancials : undefined;
  const isManagedFlip = deal?.type === 'flip' && Boolean(flipFin);

  const holdingDuration =
    isDevelopment && activeDevelopment
      ? (activeDevelopment.preApprovalMonths || 0) + (activeDevelopment.constructionMonths || 0)
      : deal?.holdingDurationMonths || 6;
  const monthlyBond = deal?.monthlyBondHolding ?? 0;
  const monthlyLevies = deal?.monthlyLeviesHolding ?? 0;
  const monthlyRates = deal?.monthlyRatesHolding ?? 0;
  const monthlyOther = deal?.monthlyOtherHolding ?? 0;
  const monthlyBurnRate = deal?.monthlyHoldingCost ?? (monthlyBond + monthlyLevies + monthlyRates + monthlyOther);

  const occupantRisk = deal?.occupantRisk;
  const isEviction = isEvictionActive(occupantRisk);
  const evictionCosts = calculateEvictionCarryingCost({
    risk: occupantRisk,
    monthlyBondInterestZAR: monthlyBond,
    monthlyRatesZAR: monthlyRates,
    monthlyLeviesZAR: monthlyLevies,
  });
  const evictionDelayDays = isEviction ? (occupantRisk?.estimatedEvictionDelayDays || 0) : 0;
  const evictionDelayMonths = evictionDelayDays / DAYS_PER_MONTH;
  const evictionDelayBurn = isFlip && isEviction ? evictionCosts.evictionDelayBurnZAR : 0;
  const legalEvictionReserve = isEviction ? Math.max(0, occupantRisk?.budgetedLegalEvictionCostZAR || 0) : 0;
  const worksHoldingReserve = isManagedFlip
    ? flipFin.totalHoldingCostZAR
    : isFlip
      ? monthlyBurnRate * holdingDuration
      : 0;
  const flipSyndicateInterest = isManagedFlip ? flipFin.totalSyndicateInterestZAR : 0;
  const totalHoldingReserve =
    isDevelopment && devFin
      ? devFin.totalCarryingCostZAR
      : worksHoldingReserve + evictionDelayBurn;
  const totalHoldingDurationMonths =
    isDevelopment
      ? holdingDuration
      : isFlip && isEviction
      ? Math.round((holdingDuration + evictionDelayMonths) * 10) / 10
      : holdingDuration;

  const auctioneerCommission = deal?.auctioneerCommission ?? 0;
  const municipalArrears = deal?.municipalArrears ?? 0;
  const exitCommissionPercent = deal?.exitCommissionPercent ?? 5.75;
  const exitCommission = isManagedFlip
    ? flipFin.exitCommissionZAR
    : isFlip && (deal?.targetExitPrice || 0) > 0
      ? ((deal?.targetExitPrice || 0) * exitCommissionPercent) / 100
      : 0;

  const hasBond = (deal?.monthlyBondHolding ?? 0) > 0 || (deal?.bondLTV ?? 0) > 0;
  const defaultBondCancel = investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR;
  const bondCancellationFee = isManagedFlip
    ? flipFin.bondCancellationFeeZAR
    : isFlip && hasBond
      ? (deal?.bondCancellationFeeZAR !== undefined && deal?.bondCancellationFeeZAR !== null
          ? deal.bondCancellationFeeZAR
          : defaultBondCancel)
      : 0;
  const earlyPenalty = isManagedFlip
    ? flipFin.earlyPenaltyZAR
    : isFlip && hasBond && deal?.earlyTerminationNoticeGiven === false
      ? (deal?.earlyTerminationPenaltyZAR !== undefined && deal?.earlyTerminationPenaltyZAR !== null
          ? deal.earlyTerminationPenaltyZAR
          : Math.round(3 * (deal?.monthlyBondHolding || 0)))
      : 0;
  const exitLegalCost = isManagedFlip ? flipFin.totalExitLegalCostZAR : bondCancellationFee + earlyPenalty;

  const totalProjectCost =
    isDevelopment && devFin
      ? devFin.tdcZAR
      : isManagedFlip
        ? flipFin.totalAllInCostZAR + legalEvictionReserve + evictionDelayBurn
        : (deal?.purchasePrice || 0) +
          (deal?.acquisitionCosts || 0) +
          (deal?.renovationBudget || 0) +
          legalEvictionReserve +
          totalHoldingReserve +
          auctioneerCommission +
          municipalArrears +
          exitCommission +
          exitLegalCost;

  const projectedNetProfit =
    isDevelopment && devFin
      ? devFin.netProfitBeforeTaxZAR
      : (deal?.targetExitPrice || 0) - totalProjectCost;
  const netProjectROI =
    isDevelopment && devFin
      ? devFin.pocPercent
      : isManagedFlip && legalEvictionReserve === 0 && evictionDelayBurn === 0
        ? flipFin.projectedRoiPercent
        : totalProjectCost > 0
          ? (projectedNetProfit / totalProjectCost) * 100
          : 0;
  const loanToCost = totalProjectCost > 0 ? (capitalRequested / totalProjectCost) * 100 : 0;
  const netMonthlyCashflow =
    (deal?.monthlyRent || 0) +
    (deal?.ancillaryIncomes?.reduce((acc: number, curr: any) => acc + curr.monthlyRentZAR, 0) || 0) -
    monthlyBurnRate;

  const detectedSeniorDebtZAR = useMemo(() => {
    if (!deal) return 0;
    if (deal.type === 'rental') {
      return Math.max(0, deal.rawRental?.outstandingBondBalanceZAR || 0);
    }
    if (deal.type === 'development') {
      const drawn = activeDevelopment?.developmentFacilityDrawnZAR || 0;
      const limit = activeDevelopment?.developmentFacilityLimitZAR || 0;
      return Math.max(0, drawn > 0 ? drawn : limit);
    }
    if (deal.type === 'opportunity') {
      const ltv = deal.bondLTV ?? deal.loanToValue ?? 0;
      if (ltv <= 0) return 0;
      return Math.max(0, Math.round(deal.purchasePrice * (ltv / 100)));
    }
    return (deal.monthlyBondHolding || 0) > 0 ? Math.round(deal.purchasePrice * 0.8) : 0;
  }, [deal, activeDevelopment]);

  const effectiveSeniorDebtZAR = fundingPosition === 'second_charge' ? detectedSeniorDebtZAR : 0;
  const drawdownUtilizationFactor = drawdownMode === 'phased_scurve' ? 0.6 : 1.0;
  const effectiveMonthlyBurnRate =
    !isDevelopment && fundingPosition === 'first_charge' && monthlyBond > 0
      ? Math.max(0, monthlyBurnRate - monthlyBond)
      : monthlyBurnRate;
  const effectiveNetMonthlyCashflow =
    (deal?.monthlyRent || 0) +
    (deal?.ancillaryIncomes?.reduce((acc: number, curr: any) => acc + curr.monthlyRentZAR, 0) || 0) -
    effectiveMonthlyBurnRate;

  const devStructurerMetrics = useMemo<DevelopmentStructurerMetrics | undefined>(() => {
    if (!isDevelopment || !activeDevelopment || !devFin) return undefined;
    return {
      tdcZAR: devFin.tdcZAR,
      netRealizableGdvZAR: devFin.netRealizableGdvZAR,
      gdvInclVatZAR: devFin.gdvInclVatZAR,
      pocPercent: devFin.pocPercent,
      totalUnitsCount: devFin.totalUnitsCount,
      unitsRequiredForDebtWipeout: devFin.unitsRequiredForDebtWipeout,
      totalDevMonths: holdingDuration,
      developmentFacilityLimitZAR: activeDevelopment.developmentFacilityLimitZAR || 0,
      developmentFacilityDrawnZAR: activeDevelopment.developmentFacilityDrawnZAR || 0,
      isDeferredLandPaymentLAA: devFin.isDeferredLandPaymentLAA,
      day1EquityOutlayZAR: devFin.day1EquityOutlayZAR,
      overallBankable: devFin.bankReadiness?.overallBankable,
      isVatRegisteredDeveloper: Boolean(activeDevelopment.isVatRegisteredDeveloper),
      estimatedInputVatCreditZAR: devFin.estimatedInputVatCreditZAR ?? devFin.claimableInputVatZAR ?? 0,
    };
  }, [isDevelopment, activeDevelopment, devFin, holdingDuration]);

  // Intelligent Funding Recommendation, Capital Stack Split, Stress Scenarios & Narrative Synthesizer
  const fundingRecommendation = useMemo(() => {
    if (!deal) return null;
    return recommendOptimalFundingStructure({
      strategy: pitchStrategy,
      totalProjectCostZAR: totalProjectCost,
      targetExitPriceZAR: deal.targetExitPrice || 0,
      projectedNetProfitZAR: projectedNetProfit,
      holdingDurationMonths: facilityTermMonths || totalHoldingDurationMonths,
      monthlyRentZAR:
        (deal.monthlyRent || 0) +
        (deal.ancillaryIncomes?.reduce((acc: number, curr: any) => acc + curr.monthlyRentZAR, 0) || 0),
      monthlyBurnRateZAR: effectiveMonthlyBurnRate,
      seniorDebtZAR: effectiveSeniorDebtZAR,
      detectedSeniorDebtZAR,
      isEviction,
      dealSource: deal.source,
      devFin: devStructurerMetrics,
      investorProfile,
    });
  }, [
    deal,
    pitchStrategy,
    totalProjectCost,
    projectedNetProfit,
    facilityTermMonths,
    totalHoldingDurationMonths,
    effectiveMonthlyBurnRate,
    effectiveSeniorDebtZAR,
    detectedSeniorDebtZAR,
    isEviction,
    devStructurerMetrics,
    investorProfile,
  ]);

  const capitalStackSplit = useMemo(() => {
    if (!deal) return null;
    return calculateCapitalStackSplit({
      strategy: pitchStrategy,
      capitalRequestedZAR: capitalRequested,
      fundingOfferType,
      offeredRatePercent: offeredRate,
      totalProjectCostZAR: totalProjectCost,
      targetExitPriceZAR: deal.targetExitPrice || 0,
      projectedNetProfitZAR: projectedNetProfit,
      holdingDurationMonths: totalHoldingDurationMonths,
      facilityTermMonths,
      drawdownUtilizationFactor,
      hasCapitalizedDevTdc: isDevelopment && Boolean(devFin),
      refinanceLtvPercent: (deal as any).refinanceLtvPercent ?? 75,
      devMetrics: devStructurerMetrics,
      minDevPocPercent: investorProfile?.minDevPocPercent ?? investorProfile?.minDevelopmentPocPercent ?? 20,
      netMonthlyCashflowBeforeLenderZAR: effectiveNetMonthlyCashflow,
      seniorDebtZAR: effectiveSeniorDebtZAR,
    });
  }, [
    deal,
    pitchStrategy,
    capitalRequested,
    fundingOfferType,
    offeredRate,
    totalProjectCost,
    projectedNetProfit,
    totalHoldingDurationMonths,
    facilityTermMonths,
    drawdownUtilizationFactor,
    isDevelopment,
    devFin,
    devStructurerMetrics,
    investorProfile,
    effectiveNetMonthlyCashflow,
    effectiveSeniorDebtZAR,
  ]);

  const stressMatrix = useMemo(() => {
    if (!deal || !capitalStackSplit) return null;
    return calculateProposalStressScenarios({
      targetExitPriceZAR: deal.targetExitPrice || 0,
      totalProjectCostZAR: totalProjectCost,
      capitalRequestedZAR: capitalRequested,
      lenderReturnZAR: capitalStackSplit.lenderReturnZAR,
      exitCommissionPercent: isDevelopment ? 0 : exitCommissionPercent,
      exitLegalCostZAR: isDevelopment ? 0 : exitLegalCost,
      monthlyBurnRateZAR: effectiveMonthlyBurnRate,
      seniorDebtZAR: effectiveSeniorDebtZAR,
      fundingOfferType,
      offeredRatePercent: offeredRate,
      isDevelopment,
      isVatRegisteredDeveloper: Boolean(activeDevelopment?.isVatRegisteredDeveloper),
      estimatedInputVatCreditZAR: devFin?.estimatedInputVatCreditZAR ?? devFin?.claimableInputVatZAR ?? 0,
      vatExemptRetainedGdvZAR: devFin ? Math.max(0, devFin.gdvInclVatZAR - devFin.projectedSalesGdvZAR) : 0,
    });
  }, [
    deal,
    capitalStackSplit,
    totalProjectCost,
    capitalRequested,
    exitCommissionPercent,
    exitLegalCost,
    effectiveMonthlyBurnRate,
    effectiveSeniorDebtZAR,
    fundingOfferType,
    offeredRate,
    isDevelopment,
    activeDevelopment,
    devFin,
  ]);

  const comparedStructures = useMemo(() => {
    if (!deal || !fundingRecommendation) return [];
    return compareFundingStructures({
      recommendation: fundingRecommendation,
      strategy: pitchStrategy,
      totalProjectCostZAR: totalProjectCost,
      targetExitPriceZAR: deal.targetExitPrice || 0,
      projectedNetProfitZAR: projectedNetProfit,
      holdingDurationMonths: totalHoldingDurationMonths,
      facilityTermMonths,
      netMonthlyCashflowBeforeLenderZAR: effectiveNetMonthlyCashflow,
      seniorDebtZAR: effectiveSeniorDebtZAR,
      drawdownUtilizationFactor,
      hasCapitalizedDevTdc: isDevelopment && Boolean(devFin),
      refinanceLtvPercent: (deal as any).refinanceLtvPercent ?? 75,
      devMetrics: devStructurerMetrics,
      minDevPocPercent: investorProfile?.minDevPocPercent ?? investorProfile?.minDevelopmentPocPercent ?? 20,
      exitCommissionPercent: isDevelopment ? 0 : exitCommissionPercent,
      exitLegalCostZAR: isDevelopment ? 0 : exitLegalCost,
      monthlyBurnRateZAR: effectiveMonthlyBurnRate,
      isDevelopment,
      isVatRegisteredDeveloper: Boolean(activeDevelopment?.isVatRegisteredDeveloper),
      estimatedInputVatCreditZAR: devFin?.estimatedInputVatCreditZAR ?? devFin?.claimableInputVatZAR ?? 0,
      vatExemptRetainedGdvZAR: devFin ? Math.max(0, devFin.gdvInclVatZAR - devFin.projectedSalesGdvZAR) : 0,
    });
  }, [
    deal,
    fundingRecommendation,
    pitchStrategy,
    totalProjectCost,
    projectedNetProfit,
    totalHoldingDurationMonths,
    facilityTermMonths,
    effectiveNetMonthlyCashflow,
    effectiveSeniorDebtZAR,
    drawdownUtilizationFactor,
    isDevelopment,
    devFin,
    devStructurerMetrics,
    investorProfile,
    exitCommissionPercent,
    exitLegalCost,
    effectiveMonthlyBurnRate,
    activeDevelopment,
  ]);

  const strengthsAndMitigants = useMemo(() => {
    if (!deal || !capitalStackSplit || !stressMatrix) return null;
    return synthesizeStrengthsAndMitigants({
      deal: {
        type: deal.type as any,
        city: deal.city || '',
        province: (deal as any).province,
        source: deal.source,
        purchasePrice: deal.purchasePrice || 0,
        openMarketValue: deal.openMarketValue || 0,
        builtInEquity: deal.builtInEquity || 0,
        builtInEquityPercent: deal.builtInEquityPercent || 0,
        renovationBudget: deal.renovationBudget || 0,
        targetExitPrice: deal.targetExitPrice || 0,
        monthlyRent: deal.monthlyRent || 0,
        isSection13Eligible: deal.isSection13Eligible,
        section13Allowance: (deal as any).section13Allowance,
        isVatInclusiveDeveloperSale: (deal as any).isVatInclusiveDeveloperSale,
        auctioneerCommission,
        municipalArrears,
        collectionRate: deal.collectionRate,
        tenantArrears: deal.tenantArrears,
        occupantRisk: deal.occupantRisk,
        refinanceLtvPercent: (deal as any).refinanceLtvPercent ?? 75,
        rawDevelopment: (deal as any).rawDevelopment,
        developmentFinancials: devFin,
      },
      strategy: pitchStrategy,
      capitalStack: capitalStackSplit,
      stressMatrix,
      rateShockScenarios: proposalRateShockScenarios,
      investorProfile,
    });
  }, [
    deal,
    devFin,
    capitalStackSplit,
    stressMatrix,
    pitchStrategy,
    auctioneerCommission,
    municipalArrears,
    proposalRateShockScenarios,
    investorProfile,
  ]);

  const handleApplyFundingPreset = (preset: FundingPresetOption) => {
    setCapitalRequested(preset.capitalRequestedZAR);
    setFundingOfferType(preset.returnStructure);
    setOfferedRate(preset.offeredRatePercent);
    setSecurityType(preset.securityOffered);
    if (preset.drawdownUtilizationFactor !== undefined) {
      setDrawdownMode(preset.drawdownUtilizationFactor < 0.99 ? 'phased_scurve' : 'lump_sum');
    }
    if (preset.fundingPosition) {
      if (preset.fundingPosition === 'second_charge' && detectedSeniorDebtZAR > 0) {
        setFundingPosition('second_charge');
      } else if (preset.fundingPosition === 'first_charge') {
        setFundingPosition('first_charge');
      }
    }
  };

  const overrideCount = countProposalOverrides(activeOverrides);
  const activeStrategyKey = toProposalStrategyKey(pitchStrategy, isDevelopment);

  useEffect(() => {
    if (overrideCount === 0 && hasEditedCopyInSession) {
      setHasEditedCopyInSession(false);
    }
  }, [overrideCount, hasEditedCopyInSession]);

  const handleToggleEditCopyMode = () => {
    if (!isEditCopyMode) {
      editCopyEntrySnapshotRef.current = activeOverrides
        ? (JSON.parse(JSON.stringify(activeOverrides)) as ProposalCopyOverrides)
        : undefined;
      setIsEditCopyMode(true);
      setHasEditedCopyInSession(false);
      return;
    }
    const shouldConfirmSave = hasEditedCopyInSession;
    if (shouldConfirmSave && deal) {
      const signals = diffCommittedProposalCopyOverrides(
        editCopyEntrySnapshotRef.current,
        activeOverrides,
        activeStrategyKey,
        {
          executive_summary: defaultExecutiveSummaryText.trim().length,
          deal_thesis_quote: defaultDealThesisQuote.trim().length,
          sponsor_mandate: defaultSponsorMandateText.trim().length,
          strategy_intro: defaultStrategyIntroText.trim().length,
          custom_strengths: defaultStrengthStrings
            .map((s) => s.trim())
            .filter(Boolean)
            .join(' ').length,
          custom_mitigants: defaultMitigantStrings
            .map((s) => s.trim())
            .filter(Boolean)
            .join(' ').length,
          custom_conditions_note: 0,
        }
      );
      const dealSource = normalizeProposalDealSource(deal.source);
      for (const signal of signals) {
        trackPrivacySafeEvent('proposal_copy_overridden', {
          field: signal.field,
          strategy: activeStrategyKey,
          dealSource,
          lengthDelta: signal.lengthDelta,
        });
      }
    }
    editCopyEntrySnapshotRef.current = undefined;
    setFocusedDraft(null);
    setIsEditCopyMode(false);
    setHasEditedCopyInSession(false);
    if (shouldConfirmSave) {
      setToastMessage('Proposal copy saved');
    }
  };

  const defaultExecutiveSummaryText = useMemo(() => {
    if (!deal) return '';
    return buildDefaultExecutiveSummaryText({
      address: deal.address,
      city: deal.city,
      source: deal.source,
      type: deal.type,
    });
  }, [deal]);

  const defaultSponsorMandateText = investorProfile.bioSummary || '';

  const defaultStrategyIntroText = useMemo(() => {
    if (!deal) return '';
    return buildDefaultStrategyIntroText({
      strategyKey: activeStrategyKey,
      isEviction,
      totalHoldingDurationMonths,
      holdingDuration,
      totalHoldingReserve,
      evictionDelayDays,
      evictionDelayMonths,
      evictionDelayBurn,
      monthlySiteSecurityZAR: deal.occupantRisk?.monthlySiteSecurityZAR || 0,
      worksHoldingReserve,
      projectionYears: projectionData.length,
      devDetails:
        isDevelopment && activeDevelopment && devFin
          ? {
              totalCarryingCostZAR: devFin.totalCarryingCostZAR,
              preApprovalMonths: activeDevelopment.preApprovalMonths,
              monthlyPreApprovalHoldingBurnZAR: activeDevelopment.monthlyPreApprovalHoldingBurnZAR,
              totalPreApprovalCarryingCostZAR: devFin.totalPreApprovalCarryingCostZAR,
              constructionMonths: activeDevelopment.constructionMonths,
              monthlyConstructionHoldingBurnZAR: activeDevelopment.monthlyConstructionHoldingBurnZAR,
              totalConstructionCarryingCostZAR: devFin.totalConstructionCarryingCostZAR,
            }
          : undefined,
    });
  }, [
    deal,
    activeStrategyKey,
    isEviction,
    totalHoldingDurationMonths,
    holdingDuration,
    totalHoldingReserve,
    evictionDelayDays,
    evictionDelayMonths,
    evictionDelayBurn,
    worksHoldingReserve,
    projectionData.length,
    isDevelopment,
    activeDevelopment,
    devFin,
  ]);

  const defaultStrengthStrings = useMemo(() => {
    if (!strengthsAndMitigants) return [];
    return formatSynthesizedStrengthsToStrings(strengthsAndMitigants.strengths);
  }, [strengthsAndMitigants]);

  const defaultMitigantStrings = useMemo(() => {
    if (!strengthsAndMitigants) return [];
    return formatSynthesizedMitigantsToStrings(strengthsAndMitigants.riskMitigants);
  }, [strengthsAndMitigants]);

  const handleExplicitResetProposalCopyField = (
    field:
      | 'executiveSummary'
      | 'dealThesisQuote'
      | 'sponsorMandate'
      | 'strategyIntro'
      | 'customStrengths'
      | 'customMitigants'
      | 'customConditionsNote',
    telemetryField: ProposalCopyTelemetryField,
    options?: {
      strategyKey?: ReturnType<typeof toProposalStrategyKey>;
      clearFocusedDraft?: boolean;
    }
  ) => {
    if (!deal) return;
    resetProposalCopyField(deal.id, field, options?.strategyKey);
    if (options?.clearFocusedDraft) {
      setFocusedDraft(null);
    }
    trackPrivacySafeEvent('proposal_copy_reset', {
      scope: 'field',
      field: telemetryField,
      strategy: activeStrategyKey,
      dealSource: normalizeProposalDealSource(deal.source),
    });
  };

  const handleResetAllProposalCopy = () => {
    if (!deal || !activeOverrides) return;
    const resetCount = countProposalOverrides(activeOverrides);
    const snapshot = JSON.parse(JSON.stringify(activeOverrides)) as ProposalCopyOverrides;
    setUndoResetState({ dealId: deal.id, snapshot });
    resetProposalCopyOverrides(deal.id);
    editCopyEntrySnapshotRef.current = undefined;
    setFocusedDraft(null);
    setHasEditedCopyInSession(false);
    if (resetCount > 0) {
      trackPrivacySafeEvent('proposal_copy_reset', {
        scope: 'all',
        field: 'all',
        resetCount,
        strategy: activeStrategyKey,
        dealSource: normalizeProposalDealSource(deal.source),
      });
    }
  };

  const handleUndoResetAllProposalCopy = () => {
    if (!undoResetState) return;
    restoreProposalCopyOverrides(undoResetState.dealId, undoResetState.snapshot);
    setUndoResetState(null);
  };

  const getEditableTextValue = (
    fieldKey: string,
    overrideValue: string | undefined,
    defaultText: string
  ) => {
    if (focusedDraft && focusedDraft.fieldKey === fieldKey) {
      return focusedDraft.value;
    }
    return overrideValue ?? defaultText;
  };

  const handleRequiredFieldChange = (
    fieldKey: string,
    field: 'executiveSummary' | 'dealThesisQuote' | 'sponsorMandate' | 'strategyIntro',
    nextVal: string,
    defaultText: string
  ) => {
    if (!deal) return;
    setFocusedDraft({ fieldKey, value: nextVal });
    if (nextVal.trim() === defaultText.trim()) {
      resetProposalCopyField(
        deal.id,
        field,
        field === 'strategyIntro' ? activeStrategyKey : undefined
      );
      return;
    }
    if (nextVal.trim().length > 0) {
      if (field === 'strategyIntro') {
        setProposalCopyOverride(deal.id, {
          strategyIntro: { [activeStrategyKey]: nextVal },
        });
      } else {
        setProposalCopyOverride(deal.id, { [field]: nextVal });
      }
      if (isEditCopyMode) {
        setHasEditedCopyInSession(true);
      }
    }
  };

  const handleRequiredFieldBlur = (
    field: 'executiveSummary' | 'dealThesisQuote' | 'sponsorMandate' | 'strategyIntro',
    val: string,
    defaultText: string
  ) => {
    if (deal && (val.trim().length === 0 || val.trim() === defaultText.trim())) {
      resetProposalCopyField(
        deal.id,
        field,
        field === 'strategyIntro' ? activeStrategyKey : undefined
      );
    }
    setFocusedDraft(null);
  };

  const [copiedPitchWhatsApp, setCopiedPitchWhatsApp] = useState(false);

  const pitchWhatsAppText = useMemo(() => {
    if (!deal) return '';
    return formatProposalPitchForWhatsApp({
      deal: {
        ...deal,
        type: deal.type as any,
        auctioneerCommission,
        municipalArrears: deal.type === 'rental' ? 0 : municipalArrears,
        exitCommissionPercent,
        isSection13Eligible: deal.isSection13Eligible,
        collectionRate: deal.collectionRate,
        totalCollected12m: deal.totalCollected12m,
        totalBilled12m: deal.totalBilled12m,
        tenantArrears: deal.tenantArrears,
        overdueMonths: deal.overdueMonths,
      },
      strategy: pitchStrategy,
      capitalRequested,
      fundingOfferType,
      offeredRate,
      securityType,
      notes: resolvedDealThesisQuote,
      customConditionsNote: activeOverrides?.customConditionsNote,
      investorProfile,
    });
  }, [deal, pitchStrategy, capitalRequested, fundingOfferType, offeredRate, securityType, resolvedDealThesisQuote, activeOverrides?.customConditionsNote, investorProfile, auctioneerCommission, municipalArrears, exitCommissionPercent]);

  const trackProposalExported = (format: 'pdf' | 'whatsapp') => {
    if (!deal) return;
    const dealType: 'opportunity' | 'flip' | 'rental' | 'development' =
      deal.type === 'opportunity' ||
      deal.type === 'flip' ||
      deal.type === 'rental' ||
      deal.type === 'development'
        ? deal.type
        : 'opportunity';
    trackPrivacySafeEvent('proposal_exported', {
      format,
      dealType,
      hasTargetRaise: capitalRequested > 0,
    });
  };

  const handleCopyPitchWhatsApp = async () => {
    if (!pitchWhatsAppText) return;
    trackProposalExported('whatsapp');
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(pitchWhatsAppText);
      }
    } catch {
      // Ignore clipboard permission restrictions in headless/sandboxed browsers
    }
    setCopiedPitchWhatsApp(true);
    setTimeout(() => setCopiedPitchWhatsApp(false), 2500);
  };

  const handlePrint = () => {
    trackProposalExported('pdf');
    window.print();
  };

  return (
    <div className="flex-1 flex flex-col">
      <TopHeader
        title="Proposal Generator"
        subtitle="Professional 1-page investor PDF to pitch deals to private lenders and JV partners"
        actionButton={
          <div className="flex flex-wrap items-center gap-2">
            <label
              className="no-print inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Show tenant names (NDA Signed)"
            >
              <input
                type="checkbox"
                data-testid="toggle-tenant-names-header"
                checked={showTenantNames}
                onChange={(e) => setShowTenantNames(e.target.checked)}
                className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5 cursor-pointer shrink-0"
              />
              <span className="hidden sm:inline">Show tenant names (NDA Signed)</span>
              <span className="sm:hidden">NDA Names</span>
            </label>

            <button
              type="button"
              data-testid="toggle-edit-copy-mode"
              aria-pressed={isEditCopyMode}
              onClick={handleToggleEditCopyMode}
              className={`no-print print:hidden inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                !isEditCopyMode
                  ? 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                  : hasEditedCopyInSession
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                  : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
              }`}
              title={
                !isEditCopyMode
                  ? 'Edit proposal narrative copy inline'
                  : hasEditedCopyInSession
                  ? 'Save copy changes and return to preview'
                  : 'Exit inline copy editing'
              }
            >
              {!isEditCopyMode ? (
                <>
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>Edit Copy</span>
                </>
              ) : hasEditedCopyInSession ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Save Copy</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Done Editing</span>
                </>
              )}
            </button>

            <button
              onClick={handleCopyPitchWhatsApp}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Copy private lender pitch formatted for WhatsApp to clipboard"
            >
              {copiedPitchWhatsApp ? (
                <Check className="w-4 h-4 text-white shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-emerald-100 shrink-0" />
              )}
              <span>{copiedPitchWhatsApp ? 'Copied Pitch!' : 'WhatsApp Pitch'}</span>
            </button>

            <a
              href={`https://wa.me/?text=${encodeURIComponent(pitchWhatsAppText)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackProposalExported('whatsapp')}
              className="inline-flex items-center p-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
              title="Share pitch directly via WhatsApp Web/App"
            >
              <Share2 className="w-4 h-4 text-white shrink-0" />
            </a>

            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Print / Export PDF</span>
            </button>
          </div>
        }
      />

      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-5xl w-full mx-auto">
        {/* Deal Selector & Terms Customizer (Hidden on Print) */}
        <div id="proposal-deal-selector" className="scroll-mt-20 no-print bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900">Select Deal & Tailor Pitch Terms</h3>
              <p className="text-xs text-slate-500">
                Choose an opportunity, flip project, development scheme, or portfolio rental to render the investor pitch pack.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0">
              <label className="text-xs font-semibold text-slate-700 shrink-0">Active Pitch Deal:</label>
              <select
                value={selectedDealId}
                onChange={(e) => setSelectedDealId(e.target.value)}
                className="w-full sm:w-auto max-w-full min-w-0 text-xs font-bold px-3 py-2 border border-slate-300 rounded-lg bg-white shadow-xs text-slate-900 truncate"
              >
                {allDeals.map((d) => {
                  let badge = '';
                  if (d.type === 'rental') {
                    badge = '[STABILIZED RENTAL]';
                  } else if (d.type === 'development') {
                    badge = '[DEVELOPMENT FEASIBILITY]';
                  } else {
                    const stratTag = d.strategy?.toUpperCase() || (d.type === 'flip' ? 'FLIP' : 'RENTAL');
                    const srcTag = d.source ? ` • ${d.source}` : '';
                    badge = `[${stratTag}${srcTag}]`;
                  }
                  return (
                    <option key={d.id} value={d.id}>
                      {badge} {d.title} ({d.city})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Capital Facility Requested</label>
              <input
                type="number"
                name="capitalRequestedZAR"
                autoComplete="off"
                min="0"
                step="any"
                value={capitalRequested}
                onChange={(e) => setCapitalRequested(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Return Structure</label>
              <select
                name="fundingOfferType"
                value={fundingOfferType}
                onChange={(e) => handleReturnTermsChange(e.target.value as ReturnTermType)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Fixed Interest">Fixed Interest (% per annum)</option>
                <option value="Equity Profit Split">Equity Profit Split (% of Net Profit)</option>
                <option value="Monthly Coupon">Monthly Coupon</option>
                <option value="Bullet Repayment">Bullet Repayment</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {fundingOfferType === 'Equity Profit Split'
                  ? 'Offered Profit Share (% of Net Profit)'
                  : fundingOfferType === 'Bullet Repayment'
                  ? 'Bullet Return Rate (% p.a.)'
                  : fundingOfferType === 'Monthly Coupon'
                  ? 'Monthly Coupon Rate (% p.a.)'
                  : 'Annual Interest Rate (% p.a.)'}
              </label>
              <input
                type="number"
                name="offeredReturnRatePercent"
                autoComplete="off"
                min="0"
                step="any"
                value={offeredRate}
                placeholder={fundingOfferType === 'Equity Profit Split' ? '50' : '14'}
                onChange={(e) => setOfferedRate(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-emerald-700"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Security Offered</label>
              <input
                type="text"
                name="securityType"
                autoComplete="off"
                value={securityType}
                onChange={(e) => setSecurityType(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Intelligent Auto-Structurer & Lender vs. Sponsor Economics Strip */}
          {fundingRecommendation && capitalStackSplit && (
            <FacilityStructurerPanel
              pitchStrategy={pitchStrategy}
              isDevelopmentDeal={isDevelopment}
              devSummary={
                devFin
                  ? {
                      netProfitBeforeTaxZAR: devFin.netProfitBeforeTaxZAR,
                      pocPercent: devFin.pocPercent,
                    }
                  : undefined
              }
              fundingRecommendation={fundingRecommendation}
              capitalStackSplit={capitalStackSplit}
              stressMatrix={stressMatrix}
              comparedStructures={comparedStructures}
              capitalRequested={capitalRequested}
              fundingOfferType={fundingOfferType}
              offeredRate={offeredRate}
              fundingPosition={fundingPosition}
              detectedSeniorDebtZAR={detectedSeniorDebtZAR}
              effectiveSeniorDebtZAR={effectiveSeniorDebtZAR}
              facilityTermMonths={facilityTermMonths}
              drawdownMode={drawdownMode}
              onFundingPositionChange={setFundingPosition}
              onFacilityTermMonthsChange={setFacilityTermMonths}
              onDrawdownModeChange={setDrawdownMode}
              onApplyPreset={handleApplyFundingPreset}
            />
          )}

          {/* Strategy Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-2.5 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-slate-700 shrink-0">Pitch Strategy:</span>
              <div className="grid grid-cols-2 sm:flex p-0.5 bg-slate-100 rounded-lg border border-slate-200 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setPitchStrategy('Flip')}
                  className={`px-2 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    pitchStrategy === 'Flip'
                      ? 'bg-white text-emerald-800 shadow-xs border border-slate-200/60 font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Hammer className={`w-3.5 h-3.5 shrink-0 ${pitchStrategy === 'Flip' ? 'text-emerald-700' : 'text-slate-400'}`} />
                  <span className="truncate">Buy &amp; Flip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPitchStrategy('Rental')}
                  className={`px-2 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    pitchStrategy === 'Rental'
                      ? 'bg-white text-emerald-800 shadow-xs border border-slate-200/60 font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className={`w-3.5 h-3.5 shrink-0 ${pitchStrategy === 'Rental' ? 'text-emerald-700' : 'text-slate-400'}`} />
                  <span className="truncate">Buy &amp; Hold</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPitchStrategy('BRRRR')}
                  className={`px-2 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    pitchStrategy === 'BRRRR'
                      ? 'bg-white text-emerald-800 shadow-xs border border-slate-200/60 font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${pitchStrategy === 'BRRRR' ? 'text-emerald-700' : 'text-slate-400'}`} />
                  <span className="truncate">BRRRR</span>
                </button>
                <button
                  type="button"
                  disabled={!isDevelopment}
                  title={
                    !isDevelopment
                      ? 'Development strategy requires a Development project from /developments'
                      : 'Model multi-unit construction staging, VAT input credits & bank debt extinguishment'
                  }
                  onClick={() => {
                    if (isDevelopment) setPitchStrategy('Development');
                  }}
                  className={`px-2 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    !isDevelopment
                      ? 'text-slate-400 opacity-60 cursor-not-allowed'
                      : pitchStrategy === 'Development'
                      ? 'bg-white text-emerald-800 shadow-xs border border-slate-200/60 font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className={`w-3.5 h-3.5 shrink-0 ${pitchStrategy === 'Development' ? 'text-emerald-700' : 'text-slate-400'}`} />
                  <span className="truncate">Development</span>
                </button>
              </div>
            </div>
            <span className="text-[11px] text-slate-500">
              {pitchStrategy === 'Development'
                ? 'Models multi-unit construction staging, VAT input credits & bank debt extinguishment.'
                : pitchStrategy === 'Flip'
                ? `Models ${holdingDuration}-month carrying cost burn rate & liquid escrow reserve.`
                : 'Models 20/30-year compounding rental cash flow & bond amortization.'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between pt-3 border-t border-slate-100 gap-2.5">
            <div className="text-[11px] text-slate-500">
              {deal.primaryFunderName ? (
                <span>
                  Assigned Lead Funder: <strong className="text-slate-800">{deal.primaryFunderName}</strong>{' '}
                  <span className="text-slate-400">({deal.primaryFunderContact || 'Syndicate Lead'})</span>
                </span>
              ) : (
                <span>No lead funder locked in yet. Pitch terms will update the deal&apos;s funding campaign.</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setIsAddFundingModalOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Add to Capital Ledger</span>
              </button>

              <button
                type="button"
                onClick={handleSaveTermsToDeal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                {isSavedFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-200" />
                    <span>Saved to Deal!</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Terms to Deal</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Slim Customization / Edit Mode Banner (Hidden on Print) */}
        {deal && (isEditCopyMode || overrideCount >= 1) && (
          <div
            data-testid="proposal-customization-banner"
            className="no-print print:hidden flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-2 text-xs text-amber-950 shadow-2xs"
          >
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <Pencil className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              {overrideCount >= 1 ? (
                <>
                  <span>{overrideCount} section(s) customized</span>
                  <span className="text-amber-500">&middot;</span>
                  <button
                    type="button"
                    data-testid="reset-all-proposal-copy-btn"
                    onClick={handleResetAllProposalCopy}
                    className="inline-flex items-center gap-1 font-bold text-amber-900 underline decoration-amber-400 underline-offset-2 hover:text-amber-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Proposal to Default</span>
                  </button>
                </>
              ) : (
                <>
                  <span>Inline Edit Mode active</span>
                  <span className="text-amber-500">&middot;</span>
                  <span className="font-normal text-amber-800">
                    Financial figures remain locked to live deal underwriting.
                  </span>
                </>
              )}
            </div>
            {isEditCopyMode ? (
              <button
                type="button"
                data-testid="banner-save-or-done-copy-btn"
                onClick={handleToggleEditCopyMode}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                  hasEditedCopyInSession
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                    : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
                }`}
              >
                <Check className="w-3 h-3 shrink-0" />
                <span>{hasEditedCopyInSession ? 'Save Copy' : 'Done'}</span>
              </button>
            ) : (
              <span className="text-[11px] text-amber-800">
                Financial figures remain locked to live deal underwriting.
              </span>
            )}
          </div>
        )}

        {/* Printable Executive Pitch Proposal Tear-Sheet */}
        {deal && (
          <div
            id="proposal-document"
            data-sensitive="true"
            className="bg-white rounded-xl border border-slate-200 shadow-md p-4 sm:p-8 md:p-12 text-slate-900 space-y-8 print:border-none print:shadow-none print:p-0"
          >
            {/* Document Header */}
            <div className="flex flex-col sm:flex-row items-start justify-between border-b-2 border-slate-900 pb-6 gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                  <span className="text-[11px] uppercase tracking-widest font-black text-emerald-700">
                    Confidential Investment Memorandum
                  </span>
                  <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded">
                    South Africa (ZAR)
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded border flex items-center gap-1 bg-slate-100 text-slate-800 border-slate-200">
                    {isDevelopment && activeDevelopment ? (
                      <>
                        <Building2 className="w-3 h-3 text-slate-500" />
                        <span>Development Mandate • {activeDevelopment.developmentType}</span>
                      </>
                    ) : isFlip ? (
                      <>
                        <Hammer className="w-3 h-3 text-slate-500" />
                        <span>Buy &amp; Flip Mandate</span>
                      </>
                    ) : pitchStrategy === 'BRRRR' ? (
                      <>
                        <RefreshCw className="w-3 h-3 text-slate-500" />
                        <span>Hybrid BRRRR Strategy</span>
                      </>
                    ) : (
                      <>
                        <Building2 className="w-3 h-3 text-slate-500" />
                        <span>Buy &amp; Hold Rental</span>
                      </>
                    )}
                  </span>
                  {deal.source && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-300">
                      Channel: {deal.source}
                    </span>
                  )}
                </div>
                <h1 className="font-heading text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900">
                  {deal.title}
                </h1>
                <p className="text-xs text-slate-500 mt-1 font-medium">
                  {deal.address}, {deal.city}, South Africa
                </p>
                <div className="mt-2 text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-800">
                    Sponsor: {investorProfile.entityName}
                  </span>
                  {investorProfile.tradingAs && (
                    <span className="text-slate-500">
                      (T/A {investorProfile.tradingAs})
                    </span>
                  )}
                  <span>•</span>
                  <span className="font-mono text-slate-600">
                    Reg: {investorProfile.registrationOrId}
                  </span>
                </div>
              </div>

              <div className="text-left sm:text-right shrink-0">
                {investorProfile.logoBase64 && getSafeLogoUri(investorProfile.logoBase64) ? (
                  <div className="mb-2 sm:ml-auto max-h-12 max-w-[170px] flex items-center justify-end">
                    <img
                      src={getSafeLogoUri(investorProfile.logoBase64)}
                      alt={investorProfile.entityName}
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                      className="max-h-12 max-w-[170px] object-contain"
                    />
                  </div>
                ) : (
                  <div className="text-sm font-black text-slate-900 uppercase tracking-tight mb-1">
                    {investorProfile.tradingAs || investorProfile.entityName}
                  </div>
                )}
                <div className="text-[11px] font-semibold text-slate-700">
                  {investorProfile.contactNumber}
                </div>
                <div className="text-[11px] text-slate-500">
                  {investorProfile.email}
                </div>
                {investorProfile.website && (
                  <div className="text-[10px] text-slate-600">
                    {investorProfile.website}
                  </div>
                )}
                <div className="text-[10px] text-slate-400 mt-1">
                  Issued: {formatDate(new Date().toISOString())}
                </div>
              </div>
            </div>

            {/* Executive Key Highlights Grid */}
            {isDevelopment && activeDevelopment && devFin ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 min-h-[6.5rem] h-auto">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block whitespace-nowrap">LAND &amp; ACQUISITION</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                    {formatZAR(devFin.totalLandAndAcquisitionZAR)}
                  </span>
                  <span className="text-[9px] text-slate-500">
                    Land: {formatZAR(activeDevelopment.landPurchasePriceZAR, { compact: true })} + Legal/Arrears
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 min-h-[6.5rem] h-auto">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block whitespace-nowrap">SOFT &amp; BULK COSTS</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                    {formatZAR(devFin.totalSoftCostsZAR)}
                  </span>
                  <span className="text-[9px] text-slate-500">Pro Team + Sec 42 Bulk</span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 min-h-[6.5rem] h-auto">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block whitespace-nowrap">HARD BUILD WORKS</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                    {formatZAR(devFin.activeHardBuildCostZAR)}
                  </span>
                  <span className="text-[9px] text-slate-500">
                    {formatZAR(activeDevelopment.budgetedHardCostPerSqmZAR)}/m² • {activeDevelopment.totalBuildableAreaSqm} m²
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 min-h-[6.5rem] h-auto">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block whitespace-nowrap">TOTAL DEV COST (TDC)</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                    {formatZAR(devFin.tdcZAR)}
                  </span>
                  <span className="text-[9px] text-slate-500">
                    {formatZAR(devFin.tdcPerUnitZAR)} / unit
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-emerald-50/80 border border-emerald-200 min-h-[6.5rem] h-auto">
                  <span className="text-[10px] uppercase font-bold text-emerald-800 block whitespace-nowrap">COMPLETED GDV</span>
                  <span className="text-sm font-extrabold text-emerald-900 block mt-0.5 font-mono">
                    {formatZAR(devFin.gdvInclVatZAR)}
                  </span>
                  <span className="text-[9px] text-emerald-700 font-semibold">
                    {devFin.totalUnitsCount} Units • {activeDevelopment.isVatRegisteredDeveloper ? '15% VAT Incl.' : 'Direct / Non-VAT'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-emerald-900 text-white border border-emerald-950 min-h-[6.5rem] h-auto">
                  <span className="text-[10px] uppercase font-bold text-emerald-200 block whitespace-nowrap">PROFIT ON COST (POC)</span>
                  <span className="text-sm font-extrabold text-white block mt-0.5 font-mono">
                    {formatPercent(devFin.pocPercent)}
                  </span>
                  <span className="text-[9px] text-emerald-200">
                    {formatZAR(devFin.netProfitBeforeTaxZAR)} Pre-Tax Margin
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Purchase Price</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5">
                    {formatZAR(deal.purchasePrice)}
                  </span>
                  <span className="text-[9px] text-slate-500">Agreed contract</span>
                </div>

                <div className="p-3 rounded-lg bg-emerald-50/80 border border-emerald-300">
                  <span className="text-[10px] uppercase font-bold text-emerald-800 block">Built-in Equity</span>
                  <span className="text-sm font-extrabold text-emerald-900 block mt-0.5">
                    {formatZAR(deal.builtInEquity || 0)}
                  </span>
                  <span className="text-[9px] text-emerald-700 font-semibold">
                    {deal.builtInEquityPercent != null && deal.builtInEquityPercent > 0
                      ? `+${formatPercent(deal.builtInEquityPercent)} Below Valuation`
                      : 'Capital Upside'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Acquisition Costs</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5">
                    {formatZAR(deal.acquisitionCosts)}
                  </span>
                  <span className="text-[9px] text-slate-500">SARS duty & legal</span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">BOQ Renovation</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5">
                    {formatZAR(deal.renovationBudget)}
                  </span>
                  <span className="text-[9px] text-slate-500">Fixed quote basis</span>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Target Exit Price</span>
                  <span className="text-sm font-extrabold text-slate-900 block mt-0.5">
                    {formatZAR(deal.targetExitPrice)}
                  </span>
                  <span className="text-[9px] text-slate-500">Comparable CMA</span>
                </div>

                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] uppercase font-bold text-emerald-800 block">
                    {isFlip ? 'Projected Net Profit' : 'Net Monthly Cashflow'}
                  </span>
                  <span className={`text-sm font-extrabold block mt-0.5 ${!isFlip && netMonthlyCashflow < 0 ? 'text-rose-600' : 'text-emerald-900'}`}>
                    {isFlip ? formatZAR(projectedNetProfit) : `${formatZAR(netMonthlyCashflow)}/m`}
                  </span>
                  <span className="text-[9px] text-emerald-700 font-semibold">
                    {isFlip ? 'After all capex' : 'After all debt & opex'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-emerald-900 text-white border border-emerald-950">
                  <span className="text-[10px] uppercase font-bold text-emerald-200 block">
                    {isFlip ? 'Project ROI' : 'Contracted Gross Yield'}
                  </span>
                  <span className="text-sm font-extrabold text-white block mt-0.5">
                    {isFlip
                      ? formatPercent(netProjectROI)
                      : formatPercent(deal?.openMarketValue > 0 ? (((deal?.monthlyRent || 0) * 12) / deal.openMarketValue) * 100 : 0)}
                  </span>
                  <span className="text-[9px] text-emerald-200">
                    {isFlip ? 'On total capital' : 'Contracted baseline'}
                  </span>
                </div>
              </div>
            )}

            {/* Investment Opportunity & Business Case */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-1">
                <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900">
                  1. Executive Opportunity Summary & Sponsor Mandate
                </h2>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {deal.source === 'Sheriff Auction' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-300 inline-flex items-center">
                      <span>Sale in Execution • Statutory Rule 68 Tariff • 10% Deposit</span>
                    </span>
                  )}
                  {deal.source === 'High-Street Auction' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200/80 inline-flex items-center">
                      <span>10% Cash Deposit Fall-of-Hammer • 21-Day Bank Guarantee</span>
                    </span>
                  )}
                  {deal.source === 'Distressed Sale / Repo' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200/80 flex items-center gap-1.5">
                      <ShieldCheck className="w-3 h-3 text-rose-700 shrink-0" />
                      <span>Bank Repo Foreclosure • Section 118 Rates Clearance</span>
                    </span>
                  )}
                  {deal.source === 'iGrow Rentals' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200/80 flex items-center gap-1.5">
                      <Building2 className="w-3 h-3 text-emerald-700 shrink-0" />
                      <span>Turnkey Developer Stock • Section 13sex Eligible • R0 Transfer Duty</span>
                    </span>
                  )}
                  {deal.source === 'Direct Owner' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1.5">
                      <Handshake className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>Off-Market Sourcing • Zero Agent Commission</span>
                    </span>
                  )}
                  {deal.source === 'Private Agent' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1.5">
                      <FileText className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>Compliant OTP • Verified Deeds Office CMA Comps</span>
                    </span>
                  )}
                  {deal.type === 'rental' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1.5">
                      <Briefcase className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>Stabilized Portfolio Asset • In-Place Paying Tenancy</span>
                    </span>
                  )}
                  {(deal as any).numberOfUnits != null && (deal as any).numberOfUnits > 1 && (
                    <span
                      data-testid="proposal-badge-units"
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1"
                    >
                      <Users className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>
                        {(deal as any).numberOfUnits} Units • {formatZAR(Math.round(deal.purchasePrice / (deal as any).numberOfUnits))}/unit
                      </span>
                    </span>
                  )}
                  {(deal as any).floorAreaSqm != null && (deal as any).floorAreaSqm > 0 && (
                    <span
                      data-testid="proposal-badge-floor-area"
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 flex items-center gap-1"
                    >
                      <Layers className="w-3 h-3 text-slate-700 shrink-0" />
                      <span>
                        {(deal as any).floorAreaSqm} m² • {formatZAR(Math.round(deal.purchasePrice / (deal as any).floorAreaSqm))}/m²
                      </span>
                    </span>
                  )}
                  {(deal as any).isVatInclusiveDeveloperSale && deal.source !== 'iGrow Rentals' && (
                    <span
                      data-testid="proposal-badge-vat-inclusive"
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3 h-3 text-emerald-700 shrink-0" />
                      <span>VAT-Inclusive Developer Sale • R 0 Transfer Duty</span>
                    </span>
                  )}
                  {(deal as any).annualSpvAdminAuditFeeZAR != null && (deal as any).annualSpvAdminAuditFeeZAR > 0 && (
                    <span
                      data-testid="proposal-badge-spv-admin"
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1"
                    >
                      <Coins className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>
                        SPV Admin/Audit: {formatZAR((deal as any).annualSpvAdminAuditFeeZAR)}/yr ({formatZAR(Math.round((deal as any).annualSpvAdminAuditFeeZAR / 12))}/mo)
                      </span>
                    </span>
                  )}
                  {pitchStrategy === 'BRRRR' && (deal as any).refinanceLtvPercent != null && (
                    <span
                      data-testid="proposal-badge-refi-ltv"
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>{(deal as any).refinanceLtvPercent}% Refi LTV</span>
                    </span>
                  )}
                </div>
              </div>

              <EditableNarrativeBlock
                isEditMode={isEditCopyMode}
                isCustomized={typeof activeOverrides?.executiveSummary === 'string'}
                value={getEditableTextValue(
                  `exec-${deal.id}`,
                  activeOverrides?.executiveSummary,
                  defaultExecutiveSummaryText
                )}
                customText={activeOverrides?.executiveSummary}
                label="Executive Opportunity Summary"
                testId="executive-summary"
                onFocusDraft={() =>
                  setFocusedDraft({
                    fieldKey: `exec-${deal.id}`,
                    value: activeOverrides?.executiveSummary ?? defaultExecutiveSummaryText,
                  })
                }
                onChange={(val) =>
                  handleRequiredFieldChange(
                    `exec-${deal.id}`,
                    'executiveSummary',
                    val,
                    defaultExecutiveSummaryText
                  )
                }
                onBlurDraft={(val) =>
                  handleRequiredFieldBlur(
                    'executiveSummary',
                    val,
                    defaultExecutiveSummaryText
                  )
                }
                onReset={() =>
                  handleExplicitResetProposalCopyField('executiveSummary', 'executive_summary', {
                    clearFocusedDraft: true,
                  })
                }
                renderDefaultPreview={() => (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {deal.source === 'Sheriff Auction' ? (
                      <>The sponsor is acquiring <strong>{deal.address}, {deal.city}</strong> via High Court / Magistrates&apos; Court Sale in Execution at a substantial discount below verified CMA valuation. Unlike private high-street auctions, Sheriff&apos;s commission is capped by statutory Rule 68 tariff (maximum R 46,000 incl. VAT), preserving equity while bridge/private funding secures the mandatory 10% fall-of-hammer deposit and balance guarantees.</>
                    ) : deal.source === 'High-Street Auction' ? (
                      <>The sponsor has secured competitive bidding position for <strong>{deal.address}, {deal.city}</strong> on auction block at a significant discount below open market valuation. Private equity / bridge funding will secure the mandatory 10% fall-of-hammer cash deposit and 21-day balance guarantees, unlocking rapid capital uplift through targeted value-add renovations.</>
                    ) : deal.source === 'Distressed Sale / Repo' ? (
                      <>The sponsor has negotiated an urgent distressed acquisition for <strong>{deal.address}, {deal.city}</strong> under bank foreclosure / distressed liquidation terms. All municipal Section 118 clearance arrears have been factored into the project outlay, creating substantial built-in equity from day one.</>
                    ) : deal.source === 'iGrow Rentals' ? (
                      <>The sponsor is acquiring brand-new turnkey sectional title development stock at <strong>{deal.address}, {deal.city}</strong>. Sourced directly via iGrow, this asset incurs <strong>R0 SARS Transfer Duty</strong> (VAT inclusive in developer price), qualifies for accelerated <strong>Section 13sex tax write-offs</strong>, and benefits from professional managing agent placement.</>
                    ) : deal.source === 'Direct Owner' ? (
                      <>The sponsor has proprietary off-market access to <strong>{deal.address}, {deal.city}</strong> through direct seller negotiation. Eliminating traditional estate agency commission overhead allows for deep pricing discounts and clean transactional settlement terms.</>
                    ) : deal.type === 'rental' ? (
                      <>The sponsor is pitching the seasoned, cash-flowing stabilized rental asset located at <strong>{deal.address}, {deal.city}</strong>. The property maintains strong in-place tenancy, generating predictable monthly yields with established municipal and body corporate records.</>
                    ) : (
                      <>The sponsor has secured the high-value property located at <strong>{deal.address}, {deal.city}</strong> below market value via registered estate agent mandate. The asset presents an immediate opportunity to create substantial capital value through strategic modernization, leveraging verified trade suppliers (Builders Warehouse, Plumblink, Tile Africa) and experienced master contractors.</>
                    )}
                  </p>
                )}
              />

              {/* Qualitative Location & Amenity Scorecard */}
              {deal.amenityScorecard && (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900 uppercase tracking-wider">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      Location & Infrastructure Node Assessment
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      {deal.amenityScorecard.compositeGrade} ({deal.amenityScorecard.compositeScore}/12 Points)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-slate-400 shrink-0" />
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Schools</span>
                        <span className="font-bold text-slate-800 text-xs">{deal.amenityScorecard.schools}</span>
                      </div>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0" />
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Police (SAPS)</span>
                        <span className="font-bold text-slate-800 text-xs">{deal.amenityScorecard.policeStation}</span>
                      </div>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                      <Stethoscope className="w-4 h-4 text-slate-400 shrink-0" />
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Hospital / Clinic</span>
                        <span className="font-bold text-slate-800 text-xs">{deal.amenityScorecard.medicalClinic}</span>
                      </div>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-slate-400 shrink-0" />
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Shopping Mall</span>
                        <span className="font-bold text-slate-800 text-xs">{deal.amenityScorecard.shoppingMall}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {(isEditCopyMode || Boolean(resolvedDealThesisQuote.trim())) && (
                <div
                  data-testid="proposal-deal-thesis-section"
                  className={!resolvedDealThesisQuote.trim() ? 'no-print print:hidden' : ''}
                >
                  <EditableNarrativeBlock
                    isEditMode={isEditCopyMode}
                    isCustomized={
                      typeof activeOverrides?.dealThesisQuote === 'string' &&
                      activeOverrides.dealThesisQuote.trim().length > 0
                    }
                    value={getEditableTextValue(
                      `thesis-${deal.id}`,
                      activeOverrides?.dealThesisQuote,
                      defaultDealThesisQuote
                    )}
                    customText={activeOverrides?.dealThesisQuote}
                    label="Executive Deal Thesis / Highlight Quote"
                    placeholder="e.g., Restoring historic Victorian facade while introducing open-plan modern Scandinavian interior."
                    testId="deal-thesis-quote"
                    onFocusDraft={() =>
                      setFocusedDraft({
                        fieldKey: `thesis-${deal.id}`,
                        value: activeOverrides?.dealThesisQuote ?? defaultDealThesisQuote,
                      })
                    }
                    onChange={(val) =>
                      handleRequiredFieldChange(
                        `thesis-${deal.id}`,
                        'dealThesisQuote',
                        val,
                        defaultDealThesisQuote
                      )
                    }
                    onBlurDraft={(val) =>
                      handleRequiredFieldBlur(
                        'dealThesisQuote',
                        val,
                        defaultDealThesisQuote
                      )
                    }
                    onReset={() =>
                      handleExplicitResetProposalCopyField('dealThesisQuote', 'deal_thesis_quote', {
                        clearFocusedDraft: true,
                      })
                    }
                    renderDefaultPreview={() => (
                      <div className="p-3 rounded-lg bg-slate-50 border-l-4 border-emerald-600 text-xs text-slate-700 font-medium italic">
                        &ldquo;{defaultDealThesisQuote}&rdquo;
                      </div>
                    )}
                    renderCustomPreview={(text) => (
                      <div className="p-3 rounded-lg bg-slate-50 border-l-4 border-emerald-600 text-xs text-slate-700 font-medium italic whitespace-pre-line">
                        &ldquo;{text}&rdquo;
                      </div>
                    )}
                  />
                </div>
              )}
              {(isEditCopyMode ||
                typeof activeOverrides?.sponsorMandate === 'string' ||
                Boolean(investorProfile.bioSummary)) && (
                <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80 text-xs text-slate-700 leading-relaxed space-y-1">
                  <div className="font-bold text-emerald-950 uppercase text-[10px] tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                    Sponsor Background & Investment Mandate ({investorProfile.entityName})
                  </div>
                  <EditableNarrativeBlock
                    isEditMode={isEditCopyMode}
                    isCustomized={typeof activeOverrides?.sponsorMandate === 'string'}
                    value={getEditableTextValue(
                      `mandate-${deal.id}`,
                      activeOverrides?.sponsorMandate,
                      defaultSponsorMandateText
                    )}
                    customText={activeOverrides?.sponsorMandate}
                    placeholder="Summarize sponsor track record, execution mandate, and governance..."
                    testId="sponsor-mandate"
                    onFocusDraft={() =>
                      setFocusedDraft({
                        fieldKey: `mandate-${deal.id}`,
                        value: activeOverrides?.sponsorMandate ?? defaultSponsorMandateText,
                      })
                    }
                    onChange={(val) =>
                      handleRequiredFieldChange(
                        `mandate-${deal.id}`,
                        'sponsorMandate',
                        val,
                        defaultSponsorMandateText
                      )
                    }
                    onBlurDraft={(val) =>
                      handleRequiredFieldBlur(
                        'sponsorMandate',
                        val,
                        defaultSponsorMandateText
                      )
                    }
                    onReset={() =>
                      handleExplicitResetProposalCopyField('sponsorMandate', 'sponsor_mandate', {
                        clearFocusedDraft: true,
                      })
                    }
                    renderDefaultPreview={() => (
                      <p className="text-slate-600">{investorProfile.bioSummary}</p>
                    )}
                    renderCustomPreview={(text) => (
                      <p className="text-slate-600 whitespace-pre-line">{text}</p>
                    )}
                  />
                </div>
              )}

              {/* Section 1B: Key Underwriting Strengths vs. Risk Mitigants Matrix (Print-Safe) */}
              {strengthsAndMitigants && (
                <div
                  data-testid="proposal-strengths-mitigants-matrix"
                  className="print:break-inside-avoid rounded-xl border border-slate-300 bg-white p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2">
                    <div className="flex items-center gap-1.5 font-extrabold text-xs text-slate-900 uppercase tracking-wider">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      1B. Key Underwriting Strengths &amp; Sponsor Risk Mitigants
                    </div>
                    <span className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-800">
                      Rule-Based Underwriting Audit
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {/* Left Column: Key Underwriting Strengths */}
                    <div className="rounded-lg border border-slate-300 bg-slate-50/60 p-3 space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-900">
                          Key Deal Strengths ({Array.isArray(activeOverrides?.customStrengths)
                            ? activeOverrides.customStrengths.filter((s) => s.trim().length > 0).length
                            : strengthsAndMitigants.strengths.length})
                        </span>
                        <span className="px-1.5 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-[9px] font-bold text-emerald-900">
                          Upside &amp; Coverage
                        </span>
                      </div>
                      <EditableBulletListEditor
                        isEditMode={isEditCopyMode}
                        isCustomized={Array.isArray(activeOverrides?.customStrengths)}
                        items={activeOverrides?.customStrengths ?? defaultStrengthStrings}
                        iconType="strength"
                        testId="custom-strengths"
                        addButtonLabel="Add Strength"
                        onChangeItems={(nextItems) => {
                          setProposalCopyOverride(deal.id, { customStrengths: nextItems });
                          if (isEditCopyMode) {
                            setHasEditedCopyInSession(true);
                          }
                        }}
                        onReset={() =>
                          handleExplicitResetProposalCopyField('customStrengths', 'custom_strengths')
                        }
                        renderDefaultList={() => (
                          <ul className="space-y-2">
                            {strengthsAndMitigants.strengths.map((item) => (
                              <li key={item.id} className="space-y-0.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-bold text-slate-900 text-[11px] flex items-center gap-1">
                                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    {item.title}
                                  </span>
                                  {item.metricBadge && (
                                    <span className="shrink-0 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-bold font-mono text-emerald-900">
                                      {item.metricBadge}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 leading-snug pl-4">
                                  {item.detail}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      />
                    </div>

                    {/* Right Column: Identified Risks & Sponsor Mitigants */}
                    <div className="rounded-lg border border-slate-300 bg-slate-50/60 p-3 space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
                          Identified Risks &amp; Active Mitigants ({Array.isArray(activeOverrides?.customMitigants)
                            ? activeOverrides.customMitigants.filter((s) => s.trim().length > 0).length
                            : strengthsAndMitigants.riskMitigants.length})
                        </span>
                        <span className="px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-[9px] font-bold text-amber-900">
                          Downside Protection
                        </span>
                      </div>
                      <EditableBulletListEditor
                        isEditMode={isEditCopyMode}
                        isCustomized={Array.isArray(activeOverrides?.customMitigants)}
                        items={activeOverrides?.customMitigants ?? defaultMitigantStrings}
                        iconType="mitigant"
                        testId="custom-mitigants"
                        addButtonLabel="Add Risk Mitigant"
                        onChangeItems={(nextItems) => {
                          setProposalCopyOverride(deal.id, { customMitigants: nextItems });
                          if (isEditCopyMode) {
                            setHasEditedCopyInSession(true);
                          }
                        }}
                        onReset={() =>
                          handleExplicitResetProposalCopyField('customMitigants', 'custom_mitigants')
                        }
                        renderDefaultList={() => (
                          <ul className="space-y-2">
                            {strengthsAndMitigants.riskMitigants.map((item) => (
                              <li key={item.id} className="space-y-0.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-bold text-slate-900 text-[11px] flex items-center gap-1">
                                    <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                    {item.riskTitle}
                                  </span>
                                  {item.exposureBadge && (
                                    <span className="shrink-0 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-bold font-mono text-slate-900">
                                      {item.exposureBadge}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 leading-snug pl-4">
                                  {item.mitigationDetail}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Rent Roll & Collection Track Record (Portfolio Rentals & BRRRR-Converted Assets) */}
            {Boolean(deal.rawRental) && (
              <div data-testid="rent-roll-card" className="space-y-3.5 print:break-inside-avoid">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900">
                      Rent Roll &amp; Collection Track Record
                    </h2>
                    <span className="text-[10px] bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded border border-slate-200 inline-flex items-center gap-1">
                      <Briefcase className="w-3 h-3 text-slate-500" />
                      {deal.rawRental?.isBrrrrProperty || pitchStrategy === 'BRRRR' || deal.type === 'flip'
                        ? 'BRRRR Stabilized Track Record'
                        : 'Stabilized Portfolio Asset'}
                    </span>
                  </div>
                  <label className="no-print inline-flex items-center gap-2 cursor-pointer bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-1 rounded-md text-xs font-semibold text-slate-700 transition-colors">
                    <input
                      type="checkbox"
                      data-testid="toggle-tenant-names-rentroll"
                      checked={showTenantNames}
                      onChange={(e) => setShowTenantNames(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>Show tenant names (NDA Signed)</span>
                  </label>
                </div>

                {/* Diligence Banner if Collection Rate < 90% */}
                {deal.collectionRate < 90 && (
                  <div
                    data-testid="tenant-collection-risk-banner"
                    className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-3 shadow-xs"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="font-bold text-amber-900 block text-xs">
                        Tenant Collection Risk: Historical Under-Collection ({deal.collectionRate.toFixed(1)}%)
                      </span>
                      <p className="text-amber-800 leading-relaxed text-[11px]">
                        The tracked 12-month tenant collection rate is <strong>{deal.collectionRate.toFixed(1)}%</strong> ({formatZAR(deal.totalCollected12m)} collected of {formatZAR(deal.totalBilled12m)} billed) with an outstanding tenant arrears receivable of <strong>{formatZAR(deal.tenantArrears)}</strong> ({deal.overdueMonths} {deal.overdueMonths === 1 ? 'month' : 'months'} overdue). Underwriting and long-term projections have been adjusted to reflect actual historical credit performance.
                      </p>
                    </div>
                  </div>
                )}

                {/* 12-Month Metrics Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      12-Month Collection Rate
                    </span>
                    <span className={`text-sm font-extrabold block mt-0.5 font-mono ${deal.collectionRate < 90 ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {deal.collectionRate.toFixed(1)}%
                    </span>
                    <span className="text-[9px] text-slate-500 block">
                      {formatZAR(deal.totalCollected12m)} of {formatZAR(deal.totalBilled12m)} billed
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Payment Track Record
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                      {deal.paidInFullMonths} / {deal.totalTrackedMonths} Mos
                    </span>
                    <span className="text-[9px] text-slate-500 block">
                      Months paid in full
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Tenant Arrears Receivable
                    </span>
                    <span className={`text-sm font-extrabold block mt-0.5 font-mono ${deal.tenantArrears > 0 ? 'text-amber-800' : 'text-slate-900'}`}>
                      {formatZAR(deal.tenantArrears)}
                    </span>
                    <span className="text-[9px] text-slate-500 block">
                      {deal.overdueMonths > 0 ? `${deal.overdueMonths} ${deal.overdueMonths === 1 ? 'month' : 'months'} overdue` : 'Up to date'}
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Bad Debt Written Off
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                      {formatZAR(deal.arrearsWriteOffsTotal)}
                    </span>
                    <span className="text-[9px] text-slate-500 block">
                      Total historical write-offs
                    </span>
                  </div>
                </div>

                {/* 6-Month Verified Track Record & Utility Recovery Sub-Row */}
                <div
                  data-testid="verified-track-record-subrow"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-2.5 rounded-lg bg-slate-50/90 border border-slate-200 text-xs print:break-inside-avoid"
                >
                  <div className="flex items-center justify-between sm:block px-1">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      6-Month Collection Rate
                    </span>
                    <span
                      className={`text-sm font-extrabold font-mono ${
                        deal.sixMonthCollectionRatePercent >= 90
                          ? 'text-emerald-700'
                          : deal.sixMonthCollectionRatePercent > 0
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {deal.sixMonthCollectionRatePercent.toFixed(1)}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between sm:block px-1 sm:border-l sm:border-slate-200 sm:pl-3">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Verified Bank Refs (6 Mo)
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-sm font-extrabold text-slate-900 font-mono">
                        {deal.verifiedRefCount}
                      </span>
                      {deal.verifiedRefCount > 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <ShieldCheck className="w-2.5 h-2.5" /> Proof Logged
                        </span>
                      ) : (
                        <span className="text-[9px] text-slate-400">No refs logged</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:block px-1 sm:border-l sm:border-slate-200 sm:pl-3">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Net Utility Recovery (6 Mo)
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className={`text-sm font-extrabold font-mono ${
                          deal.netPrepaidUtilityRecoveryZAR > 0
                            ? 'text-emerald-700'
                            : deal.netPrepaidUtilityRecoveryZAR < 0
                            ? 'text-slate-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {formatZAR(deal.netPrepaidUtilityRecoveryZAR)}/mo
                      </span>
                      {deal.rawRental?.utilityType === 'prepaid_submeter' && (
                        <span className="text-[9px] text-slate-500">
                          ({deal.rawRental.prepaidVendorName || 'Prepaid'} fee)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Secondary Rent & Cashflow Summary */}
                <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-4 flex-wrap">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Contracted Gross Rent</span>
                      <strong className="text-slate-900 font-mono">{formatZAR(deal.monthlyRent)}/mo</strong>
                    </div>
                    <div className="border-l border-emerald-300 pl-4">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Actual Collected (Last 12 Mo Avg)</span>
                      <strong className="text-emerald-800 font-mono">{formatZAR(deal.actualCollectedRentAvg)}/mo</strong>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Net Monthly Cashflow</span>
                    <strong className={`font-mono text-sm ${netMonthlyCashflow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {formatZAR(netMonthlyCashflow)}/mo
                    </strong>
                  </div>
                </div>

                {/* Table of Active Leases */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-2.5">Unit</th>
                        <th className="p-2.5">Tenant Name (POPIA)</th>
                        <th className="p-2.5">Monthly Rent</th>
                        <th className="p-2.5">Escalation</th>
                        <th className="p-2.5">Lease Term</th>
                        <th className="p-2.5">Deposit Held</th>
                        <th className="p-2.5 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-800">
                      {deal.rawRental?.leases && deal.rawRental.leases.length > 0 ? (
                        deal.rawRental.leases.map((lease: any, idx: number) => {
                          const maskedName = maskTenantName(lease, idx, showTenantNames);
                          return (
                            <tr key={lease.id || idx} className="hover:bg-slate-50/50">
                              <td className="p-2.5 font-bold text-slate-900">
                                {lease.unitName || `Unit ${idx + 1}`}
                              </td>
                              <td className="p-2.5 font-medium">
                                <div className="flex items-center gap-1.5">
                                  <span>{maskedName}</span>
                                  {!showTenantNames && (
                                    <span className="text-[9px] bg-slate-100 text-slate-500 px-1.5 py-0.2 rounded font-normal">
                                      POPIA Masked
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-2.5 font-bold font-mono text-slate-900">
                                {formatZAR(lease.monthlyRentZAR)}/mo
                              </td>
                              <td className="p-2.5 font-medium">
                                {lease.annualEscalationPercent ? `${lease.annualEscalationPercent}% p.a.` : '—'}
                              </td>
                              <td className="p-2.5 text-slate-500">
                                {formatDate(lease.leaseStartDate)} → {formatDate(lease.leaseEndDate)}
                              </td>
                              <td className="p-2.5 font-mono">
                                {formatZAR(lease.depositHeldZAR)}
                              </td>
                              <td className="p-2.5 text-right">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  lease.status === 'Occupied'
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                                }`}>
                                  {lease.status || 'Occupied'}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={7} className="p-3 text-center text-slate-400 italic">
                            No active lease records attached to this property.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {deal.type === 'development' && (deal as any).rawDevelopment && (
              <DevelopmentFeasibilitySection
                development={(deal as any).rawDevelopment}
                financials={(deal as any).developmentFinancials}
              />
            )}

            {/* Capital Requirement & Use of Funds */}
            {!isDevelopment && (
              <div className="space-y-3">
                <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900 border-b border-slate-200 pb-1">
                  2. Capital Requirements & Use of Funds
                </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Tranche Description</th>
                      <th className="p-2.5">Allocation (ZAR)</th>
                      <th className="p-2.5">% of Total</th>
                      <th className="p-2.5">Disbursement Schedule</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-800">
                    <tr>
                      <td className="p-2.5 font-medium">
                        {deal.source === 'Sheriff Auction'
                          ? 'Court Sale in Execution Knockdown Bid'
                          : deal.source === 'High-Street Auction'
                          ? 'Knockdown Bid Price (Fall of the Hammer)'
                          : deal.source === 'iGrow Rentals'
                          ? 'Developer Unit Acquisition (VAT Inclusive)'
                          : deal.source === 'Distressed Sale / Repo'
                          ? 'Bank Distressed Settlement Price'
                          : deal.type === 'rental'
                          ? 'Stabilized Property Valuation / Asset Basis'
                          : 'Property Acquisition (Purchase Price)'}
                      </td>
                      <td className="p-2.5 font-bold">{formatZAR(deal.purchasePrice)}</td>
                      <td className="p-2.5">{formatPercent((deal.purchasePrice / totalProjectCost) * 100)}</td>
                      <td className="p-2.5 text-slate-500">
                        {deal.source === 'Sheriff Auction'
                          ? '10% Immediate Deposit + Sheriff Guarantee Period'
                          : deal.source === 'High-Street Auction'
                          ? '10% Immediate Deposit + 21-Day Guarantees'
                          : 'Deeds Office Lodgement'}
                      </td>
                    </tr>
                    {auctioneerCommission > 0 && (
                      <tr className="bg-amber-50/50">
                        <td className="p-2.5 font-medium text-amber-950 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {deal.source === 'Sheriff Auction'
                              ? `Sheriff's Commission (Statutory Rule 68${(deal as any).sheriffVatRegistered === false ? ' ex VAT' : ' + 15% VAT'})`
                              : "Auctioneer's Commission (Buyer's Premium + VAT)"}
                          </span>
                          <span className="text-[10px] bg-amber-100 text-amber-900 font-bold px-1.5 py-0.2 rounded border border-amber-200">
                            {deal.source === 'Sheriff Auction' ? 'Statutory Tariff' : 'Auction Surcharge'}
                          </span>
                        </td>
                        <td className="p-2.5 font-bold text-amber-900">{formatZAR(auctioneerCommission)}</td>
                        <td className="p-2.5 text-amber-900">{totalProjectCost > 0 ? formatPercent((auctioneerCommission / totalProjectCost) * 100) : '0%'}</td>
                        <td className="p-2.5 text-slate-500">
                          {deal.source === 'Sheriff Auction'
                            ? 'Payable to Sheriff of the Court on fall of hammer'
                            : 'Payable to auction house on fall of hammer'}
                        </td>
                      </tr>
                    )}
                    {deal.type !== 'rental' && municipalArrears > 0 && (
                      <tr className="bg-rose-50/50">
                        <td className="p-2.5 font-medium text-rose-950 flex items-center gap-1.5 flex-wrap">
                          <span>Municipal Section 118 Rates Clearance Arrears</span>
                          <span className="text-[10px] bg-rose-100 text-rose-900 font-bold px-1.5 py-0.2 rounded border border-rose-200">
                            Statutory Clearance
                          </span>
                        </td>
                        <td className="p-2.5 font-bold text-rose-900">{formatZAR(municipalArrears)}</td>
                        <td className="p-2.5 text-rose-900">{totalProjectCost > 0 ? formatPercent((municipalArrears / totalProjectCost) * 100) : '0%'}</td>
                        <td className="p-2.5 text-slate-500">City Council clearance certificate requirement</td>
                      </tr>
                    )}
                    {deal.type === 'rental' && (deal.tenantArrears || 0) > 0 && (
                      <tr className="bg-amber-50/60" data-testid="tenant-arrears-disclosure-row">
                        <td className="p-2.5 font-medium text-amber-950" colSpan={4}>
                          <div className="flex items-center gap-1.5 flex-wrap text-xs">
                            <span className="font-bold text-amber-900">Note:</span>
                            <span className="text-amber-900">
                              Tenant arrears receivable: <strong>{formatZAR(deal.tenantArrears)}</strong> ({deal.overdueMonths} {deal.overdueMonths === 1 ? 'month' : 'months'} overdue), excluded from project capital stack.
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                        <span>
                          {deal.source === 'iGrow Rentals' || (deal as any).isVatInclusiveDeveloperSale
                            ? 'Conveyancing Legal Fees & Registration'
                            : 'SARS Transfer Duty & Conveyancing Legal Fees'}
                        </span>
                        {(deal.source === 'iGrow Rentals' || (deal as any).isVatInclusiveDeveloperSale) && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-900 font-bold px-1.5 py-0.2 rounded border border-emerald-200">
                            R0 SARS Transfer Duty (VAT Incl.)
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 font-bold">{formatZAR(deal.acquisitionCosts)}</td>
                      <td className="p-2.5">{formatPercent((deal.acquisitionCosts / totalProjectCost) * 100)}</td>
                      <td className="p-2.5 text-slate-500">On Contract Signing (Conveyancers)</td>
                    </tr>
                    {isEviction && legalEvictionReserve > 0 && (
                      <tr className="bg-rose-50/60" data-testid="pie-act-legal-reserve-row">
                        <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                          <span className="text-rose-950 font-bold">PIE Act Legal Eviction Reserve</span>
                          <span className="text-[10px] bg-rose-100 text-rose-900 font-bold px-1.5 py-0.2 rounded border border-rose-300">
                            {deal.occupantRisk?.evictionJurisdiction === 'high_court' ? 'High Court (Opposed)' : "Magistrate's Court"}
                          </span>
                        </td>
                        <td className="p-2.5 font-bold text-rose-900">{formatZAR(legalEvictionReserve)}</td>
                        <td className="p-2.5 text-rose-900">{totalProjectCost > 0 ? formatPercent((legalEvictionReserve / totalProjectCost) * 100) : '0%'}</td>
                        <td className="p-2.5 text-slate-600 font-medium">Day-1 Litigation Retainer &amp; Sheriff Execution</td>
                      </tr>
                    )}
                    <tr>
                      <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                        <span>
                          {deal.renovationBudget === 0
                            ? 'Turnkey Delivery (Zero Renovation Capex Required)'
                            : 'Bill of Quantities (BOQ) Renovation & Materials'}
                        </span>
                        {deal.renovationBudget === 0 && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-900 font-bold px-1.5 py-0.2 rounded border border-emerald-200">
                            Turnkey Delivery
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 font-bold">{formatZAR(deal.renovationBudget)}</td>
                      <td className="p-2.5">{totalProjectCost > 0 ? formatPercent((deal.renovationBudget / totalProjectCost) * 100) : '0%'}</td>
                      <td className="p-2.5 text-slate-500">
                        {deal.renovationBudget === 0 ? 'Brand-new developer snag warranty' : 'Milestone Tranches (1st Fix / Finishes)'}
                      </td>
                    </tr>
                    {isFlip && (
                      <tr>
                        <td className="p-2.5 font-medium text-slate-800 flex items-center gap-1.5 flex-wrap">
                          <span>Holding Period Carrying Costs & Operational Burn Reserve</span>
                          <span className="text-[10px] bg-slate-100 text-slate-600 font-semibold px-1.5 py-0.2 rounded border border-slate-200">
                            {isEviction ? `${totalHoldingDurationMonths} Months (Compounded)` : `${holdingDuration} Months`}
                          </span>
                        </td>
                        <td className="p-2.5 font-bold text-slate-900">{formatZAR(totalHoldingReserve)}</td>
                        <td className="p-2.5 text-slate-700">{totalProjectCost > 0 ? formatPercent((totalHoldingReserve / totalProjectCost) * 100) : '0%'}</td>
                        <td className="p-2.5 text-slate-500 font-medium">
                          Escrow buffer ({formatZAR(monthlyBurnRate)}/mo{isEviction ? ` + R${Math.round(deal.occupantRisk?.monthlySiteSecurityZAR || 0).toLocaleString('en-ZA')}/mo sec` : ''})
                        </td>
                      </tr>
                    )}
                    {flipSyndicateInterest > 0 && (
                      <tr data-testid="flip-syndicate-interest-row">
                        <td className="p-2.5 font-medium text-slate-800 flex items-center gap-1.5 flex-wrap">
                          <span>Linked Syndicate Interest</span>
                          <span className="text-[10px] bg-slate-100 text-slate-600 font-semibold px-1.5 py-0.2 rounded border border-slate-200">
                            {holdingDuration} Months
                          </span>
                        </td>
                        <td className="p-2.5 font-bold text-slate-900">{formatZAR(flipSyndicateInterest)}</td>
                        <td className="p-2.5 text-slate-700">{totalProjectCost > 0 ? formatPercent((flipSyndicateInterest / totalProjectCost) * 100) : '0%'}</td>
                        <td className="p-2.5 text-slate-500">Drawn private funding facility interest during project term</td>
                      </tr>
                    )}
                    {isFlip && exitCommission > 0 && (
                      <tr data-testid="exit-commission-row">
                        <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                          <span>Exit Sales & Marketing Commission ({exitCommissionPercent}% VAT Incl.)</span>
                          <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-1.5 py-0.2 rounded border border-slate-200">
                            Disposal Cost
                          </span>
                        </td>
                        <td className="p-2.5 font-bold">{formatZAR(exitCommission)}</td>
                        <td className="p-2.5">{totalProjectCost > 0 ? formatPercent((exitCommission / totalProjectCost) * 100) : '0%'}</td>
                        <td className="p-2.5 text-slate-500">Settled from gross sales proceeds upon transfer</td>
                      </tr>
                    )}
                    {isFlip && exitLegalCost > 0 && (
                      <tr data-testid="exit-legal-cancellation-row">
                        <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                          <span>Bond Cancellation &amp; Exit Legal ({formatZAR(bondCancellationFee)}{earlyPenalty > 0 ? ` + ${formatZAR(earlyPenalty)} penalty` : ''})</span>
                          <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-1.5 py-0.2 rounded border border-slate-200">
                            Conveyancing
                          </span>
                        </td>
                        <td className="p-2.5 font-bold">{formatZAR(exitLegalCost)}</td>
                        <td className="p-2.5">{totalProjectCost > 0 ? formatPercent((exitLegalCost / totalProjectCost) * 100) : '0%'}</td>
                        <td className="p-2.5 text-slate-500">Bank cancellation conveyancer fee &amp; Deeds Office lodgement</td>
                      </tr>
                    )}
                    <tr className="bg-slate-50 font-bold">
                      <td className="p-2.5">Total Project Capital Outlay</td>
                      <td className="p-2.5 text-emerald-800">{formatZAR(totalProjectCost)}</td>
                      <td className="p-2.5">100.0%</td>
                      <td className="p-2.5 text-slate-700">
                        {isFlip ? `${totalHoldingDurationMonths}-Month ${isEviction ? 'Compounded' : 'Flip'} Horizon` : 'Full Project Horizon'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Deal Source Contextual Callouts */}
              {deal.source === 'Sheriff Auction' && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">Sheriff Auction (Sale in Execution) Terms &amp; Settlement Mechanics:</span>
                    <span>
                      {(deal as any).sheriffOffice ? `${(deal as any).sheriffOffice}. ` : ''}
                      {(deal as any).auctionDate ? `Auction Date: ${formatDate((deal as any).auctionDate)}. ` : ''}
                      {(deal as any).isNoReserveAuction
                        ? 'No Reserve Sale. '
                        : (deal as any).auctionReservePriceZAR > 0
                        ? `Court Reserve Price: ${formatZAR((deal as any).auctionReservePriceZAR)}. `
                        : ''}
                      Requires an immediate 10% cash deposit (R{Math.round(deal.purchasePrice * 0.1).toLocaleString('en-ZA')}) plus statutory Rule 68 Sheriff&apos;s commission ({formatZAR(auctioneerCommission)}) payable on the fall of the hammer. The 90% balance must be secured via bank or private facility guarantee within the Conditions of Sale guarantee period (typically 21 days).
                    </span>
                  </div>
                </div>
              )}

              {deal.source === 'High-Street Auction' && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">Auction Terms & Settlement Mechanics:</span>
                    <span>
                      High-Street auctions require an immediate 10% non-refundable cash deposit (R{Math.round(deal.purchasePrice * 0.1).toLocaleString('en-ZA')}) plus auctioneer commission payable on the fall of the hammer. The 90% balance must be secured via bank or private facility guarantee within 21 days.
                    </span>
                  </div>
                </div>
              )}

              {deal.source === 'iGrow Rentals' && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">SARS Section 13sex Tax Shield & Rental Guarantee:</span>
                    <span>
                      Purchased directly from a VAT-registered developer, this asset attracts zero SARS transfer duty. Under Section 13sex, corporate and individual investors can claim a 5% annual building deduction (R{Math.round(deal.purchasePrice * 0.55 * 0.05).toLocaleString('en-ZA')}/year over 20 years), with tenant vetting and lease administration managed via iGrow / WeconnectU.
                    </span>
                  </div>
                </div>
              )}

              {/* Campaign Progress Sub-Row */}
              <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Target Capital Raise
                  </span>
                  <span className="font-extrabold text-slate-900 text-sm">
                    {formatZAR(deal.fundingRequiredZAR ?? capitalRequested)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-emerald-800 block">
                    Capital Secured to Date
                  </span>
                  <span className="font-extrabold text-emerald-700 text-sm">
                    {formatZAR(deal.capitalRaisedZAR || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-amber-800 block">
                    Remaining Tranche Open
                  </span>
                  <span className="font-extrabold text-amber-700 text-sm">
                    {formatZAR(Math.max(0, (deal.fundingRequiredZAR ?? capitalRequested) - (deal.capitalRaisedZAR || 0)))}
                  </span>
                </div>
                {deal.primaryFunderName && (
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Lead Syndicate Funder
                    </span>
                    <span className="font-bold text-slate-800">
                      {deal.primaryFunderName}
                    </span>
                  </div>
                )}
              </div>
            </div>
            )}

            {/* Statutory Risk & Security Module (PIE Act Compliance) */}
            {isEviction && (
              <div
                data-testid="pie-act-safeguards-card"
                className="p-4 rounded-xl border border-rose-300 bg-rose-50/70 text-xs text-rose-950 space-y-3 shadow-xs print:break-inside-avoid"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 pb-2">
                  <div className="flex items-center gap-2 font-black text-rose-950 uppercase tracking-wider text-xs">
                    <Gavel className="w-4 h-4 text-rose-700 shrink-0" />
                    <span>Site Control &amp; Legal Safeguards (PIE Act Compliance)</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-200/80 text-rose-900 border border-rose-300">
                    {deal.occupantRisk?.evictionJurisdiction === 'high_court'
                      ? 'High Court • Opposed Proceeding (~240 Days)'
                      : "Magistrate's Court • Unopposed Proceeding (~120 Days)"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 bg-white/90 rounded-lg border border-rose-200">
                    <span className="text-[10px] uppercase font-bold text-rose-800 block">Court Jurisdiction</span>
                    <span className="text-sm font-extrabold text-slate-900 block mt-0.5">
                      {deal.occupantRisk?.evictionJurisdiction === 'high_court' ? 'High Court' : "Magistrate's Court"}
                    </span>
                    <span className="text-[10px] text-slate-600 block mt-0.5">
                      Est. Legal Delay: <strong>{deal.occupantRisk?.estimatedEvictionDelayDays || (deal.occupantRisk?.evictionJurisdiction === 'high_court' ? 240 : 120)} days</strong>
                    </span>
                  </div>

                  <div className="p-3 bg-white/90 rounded-lg border border-rose-200">
                    <span className="text-[10px] uppercase font-bold text-rose-800 block">Statutory Litigation Reserve</span>
                    <span className="text-sm font-extrabold text-rose-900 block mt-0.5 font-mono">
                      {formatZAR(legalEvictionReserve)}
                    </span>
                    <span className="text-[10px] text-slate-600 block mt-0.5">
                      Legal counsel, advocate fees &amp; sheriff execution
                    </span>
                  </div>

                  <div className="p-3 bg-white/90 rounded-lg border border-rose-200">
                    <span className="text-[10px] uppercase font-bold text-rose-800 block">Interim Site Security &amp; Patrols</span>
                    <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                      {formatZAR(deal.occupantRisk?.monthlySiteSecurityZAR || 0)}/mo
                    </span>
                    <span className="text-[10px] text-slate-600 block mt-0.5">
                      Armed response to block secondary occupation
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-start gap-2">
                    <Scale className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    <p className="leading-relaxed text-slate-800 text-[11px]">
                      <strong>Statutory Non-Self-Help Mandate:</strong> In strict compliance with <strong>Section 4(2) of the Prevention of Illegal Eviction from and Unlawful Occupation of Land Act 19 of 1998 (PIE Act)</strong>, eviction proceedings are handled exclusively by retained litigation attorneys. South African common law strictly prohibits self-help measures, including lock changing, intimidation, or utility disconnections.
                    </p>
                  </div>

                  <div className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <p className="leading-relaxed text-slate-800 text-[11px]">
                      <strong>Contractor Protection Gate:</strong> To safeguard funder equity and prevent site conflict, renovation capital drawdowns (Phases 1–4) remain strictly <strong>ring-fenced in escrow</strong> and will <strong>not disburse to contractors</strong> until the Sheriff of the Court lawfully executes the eviction warrant and issues an official Return of Service confirming vacant possession.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Ancillary Commercial Covenants */}
            {deal.ancillaryIncomes && deal.ancillaryIncomes.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900 border-b border-slate-200 pb-1">
                  Ancillary Commercial Covenants
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {deal.ancillaryIncomes.map((anc: any) => (
                    <div key={anc.id} className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 flex justify-between items-center text-xs">
                      <div>
                        <span className="font-bold text-slate-900 block">{anc.tenantName}</span>
                        <span className="text-[10px] text-slate-600">{anc.type.replace(/_/g, ' ').toUpperCase()} • Expires {anc.contractEndDate}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-emerald-800 block">{formatZAR(anc.monthlyRentZAR)}/mo</span>
                        <span className="text-[10px] text-emerald-700 font-semibold">{anc.annualEscalationPercent}% Esc {anc.vatApplicable ? '+VAT' : ''}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="text-right text-[11px] font-extrabold text-slate-900">
                  Combined Gross Income: {formatZAR((deal.monthlyRent || 0) + deal.ancillaryIncomes.reduce((acc: number, curr: any) => acc + curr.monthlyRentZAR, 0))}/mo
                </div>
              </div>
            )}

            {/* Proposed Lender / JV Partner Financing Terms */}
            <div className="space-y-3">
              <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900 border-b border-slate-200 pb-1">
                {isDevelopment ? '2.' : '3.'} Proposed Lender / Partner Return Structure
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Facility Principal:</span>
                    <strong className="text-slate-900 text-sm">{formatZAR(capitalRequested)}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Loan-to-Cost (LTC):</span>
                    <strong className="text-slate-900">{formatPercent(loanToCost)}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Proposed Return:</span>
                    <strong className="text-emerald-800 text-sm">
                      {offeredRate}%{' '}
                      {fundingOfferType === 'Equity Profit Split'
                        ? 'Net Profit Split'
                        : fundingOfferType === 'Monthly Coupon'
                        ? 'p.a. Monthly Coupon'
                        : fundingOfferType === 'Bullet Repayment'
                        ? 'p.a. Bullet Return (Accrued)'
                        : 'p.a. Fixed Interest'}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Payout Schedule:</span>
                    <strong className="text-slate-800">
                      {fundingOfferType === 'Monthly Coupon'
                        ? 'Monthly in advance'
                        : fundingOfferType === 'Bullet Repayment'
                        ? 'Lump sum at property transfer (0 monthly drag)'
                        : fundingOfferType === 'Fixed Interest'
                        ? 'Monthly in advance'
                        : 'At property transfer'}
                    </strong>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Security / Collateral:</span>
                    <strong className="text-slate-900 text-right">{securityType}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Target Maturity / Exit:</span>
                    <strong className="text-slate-900">{formatDate(deal.completionDate)}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Projected Lender Payout:</span>
                    <strong className="text-emerald-700 text-sm">
                      {capitalStackSplit
                        ? fundingOfferType === 'Equity Profit Split'
                          ? `${formatZAR(capitalStackSplit.lenderTotalPayoutZAR)} (${formatZAR(capitalStackSplit.lenderReturnZAR)} profit share)`
                          : fundingOfferType === 'Monthly Coupon'
                          ? `${formatZAR(capitalStackSplit.monthlyLenderServiceZAR)}/mo • Total ${formatZAR(capitalStackSplit.lenderTotalPayoutZAR)} (${capitalStackSplit.effectiveTermMonths} mo)`
                          : fundingOfferType === 'Bullet Repayment'
                          ? `${formatZAR(capitalStackSplit.lenderTotalPayoutZAR)} (accrued ${capitalStackSplit.effectiveTermMonths} mo${capitalStackSplit.drawdownUtilizationFactor < 1 ? ', S-curve' : ''})`
                          : `${formatZAR(capitalStackSplit.lenderTotalPayoutZAR)} (${capitalStackSplit.effectiveTermMonths} mo)`
                        : formatZAR(capitalRequested)}
                    </strong>
                  </div>
                </div>
              </div>

              {deal.primaryFunderName && (
                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-emerald-800 block">
                      Lead Funder Committed:
                    </span>
                    <strong className="text-slate-900">{deal.primaryFunderName}</strong>{' '}
                    <span className="text-slate-500">({deal.primaryFunderContact || 'Syndicate Lead'})</span>
                  </div>
                  {deal.coFundersNotes && (
                    <div className="text-[11px] text-slate-600">
                      Co-investors: {deal.coFundersNotes}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Strategy-Adaptive Section: Holding Period Carrying Costs (Flip/Development) OR Long-Term Projections (Rental/BRRRR) */}
            {isFlip || isDevelopment || pitchStrategy === 'Development' ? (
              <div className="space-y-4 print:break-inside-avoid">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-200 pb-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900">
                      {isDevelopment
                        ? `3. Two-Stage Holding & Carrying Burn Schedule (${totalHoldingDurationMonths}-Month Horizon)`
                        : `4. Holding Period Carrying Costs & Renovation Burn Rate (${isEviction ? `${totalHoldingDurationMonths}-Month Compounded Horizon` : `${holdingDuration}-Month Horizon`})`}
                    </h2>
                    <span className="text-[10px] bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded border border-slate-200">
                      {isDevelopment ? '2-Stage Development Burn Reserve' : 'Flip Liquidity Reserve'}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {isDevelopment && activeDevelopment
                      ? `Stage 1 Pre-Approval (${activeDevelopment.preApprovalMonths} mo) + Stage 2 Construction (${activeDevelopment.constructionMonths} mo) • Total Reserve: ${formatZAR(totalHoldingReserve)}`
                      : isEviction
                      ? `Compounded Horizon: Stage 1 Eviction (${evictionDelayMonths.toFixed(1)} mo) + Stage 2 Works (${holdingDuration} mo) • Total Reserve: ${formatZAR(totalHoldingReserve)}`
                      : `Monthly Burn: ${formatZAR(monthlyBurnRate)}/mo • ${holdingDuration} Months Holding`}
                  </span>
                </div>

                <EditableNarrativeBlock
                  isEditMode={isEditCopyMode}
                  isCustomized={typeof activeOverrides?.strategyIntro?.[activeStrategyKey] === 'string'}
                  value={getEditableTextValue(
                    `strategy-${deal.id}-${activeStrategyKey}`,
                    activeOverrides?.strategyIntro?.[activeStrategyKey],
                    defaultStrategyIntroText
                  )}
                  customText={activeOverrides?.strategyIntro?.[activeStrategyKey]}
                  label="Strategy Rationale Intro"
                  testId={`strategy-intro-${activeStrategyKey}`}
                  onFocusDraft={() =>
                    setFocusedDraft({
                      fieldKey: `strategy-${deal.id}-${activeStrategyKey}`,
                      value:
                        activeOverrides?.strategyIntro?.[activeStrategyKey] ??
                        defaultStrategyIntroText,
                    })
                  }
                  onChange={(val) =>
                    handleRequiredFieldChange(
                      `strategy-${deal.id}-${activeStrategyKey}`,
                      'strategyIntro',
                      val,
                      defaultStrategyIntroText
                    )
                  }
                  onBlurDraft={(val) =>
                    handleRequiredFieldBlur(
                      'strategyIntro',
                      val,
                      defaultStrategyIntroText
                    )
                  }
                  onReset={() =>
                    handleExplicitResetProposalCopyField('strategyIntro', 'strategy_intro', {
                      strategyKey: activeStrategyKey,
                      clearFocusedDraft: true,
                    })
                  }
                  renderDefaultPreview={() => (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {isDevelopment && activeDevelopment && devFin ? (
                        <>
                          During municipal rezoning, SPLUMA approvals, and wet works construction, the site generates zero revenue. To eliminate insolvency and completion risk, the project capitalizes a two-stage carrying cost escrow of <strong>{formatZAR(devFin.totalCarryingCostZAR)}</strong> across <strong>{totalHoldingDurationMonths} months</strong>: <strong>Stage 1 (Pre-Approval &amp; Rezoning: {activeDevelopment.preApprovalMonths} Months @ {formatZAR(activeDevelopment.monthlyPreApprovalHoldingBurnZAR)}/mo)</strong> carrying burn of <strong>{formatZAR(devFin.totalPreApprovalCarryingCostZAR)}</strong>, followed by <strong>Stage 2 (Wet Works Construction: {activeDevelopment.constructionMonths} Months @ {formatZAR(activeDevelopment.monthlyConstructionHoldingBurnZAR)}/mo)</strong> carrying burn of <strong>{formatZAR(devFin.totalConstructionCarryingCostZAR)}</strong>.
                        </>
                      ) : isEviction ? (
                        <>
                          During legal eviction and construction cycles, the property generates zero revenue. To eliminate insolvency and completion risk, the project capitalizes an itemized carrying cost escrow of <strong>{formatZAR(totalHoldingReserve)}</strong> spanning a compounded <strong>{totalHoldingDurationMonths}-month horizon</strong>: <strong>Stage 1 (Legal Eviction Delay: ~{evictionDelayDays} days / {evictionDelayMonths.toFixed(1)} mos)</strong> carrying burn of <strong>{formatZAR(evictionDelayBurn)}</strong> (including {formatZAR(deal.occupantRisk?.monthlySiteSecurityZAR || 0)}/mo armed site security), followed by <strong>Stage 2 (Renovation &amp; Fit-Out: {holdingDuration} mos)</strong> carrying burn of <strong>{formatZAR(worksHoldingReserve)}</strong>.
                        </>
                      ) : (
                        <>
                          During the active stripout, construction, and staging cycle, the property generates zero tenant revenue. To eliminate insolvency and completion risk, the project capitalizes an itemized carrying cost escrow of <strong>{formatZAR(totalHoldingReserve)}</strong> covering debt service, municipal rates, body corporate levies, and on-site builder risk insurance for the full {holdingDuration}-month flip horizon.
                        </>
                      )}
                    </p>
                  )}
                />

                {/* 4 Summary Highlight Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {isDevelopment ? 'Stage 1 & 2 Monthly Burn' : 'Monthly Operational Burn'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                      {isDevelopment && activeDevelopment
                        ? `${formatZAR(activeDevelopment.monthlyPreApprovalHoldingBurnZAR)} → ${formatZAR(activeDevelopment.monthlyConstructionHoldingBurnZAR)}/mo`
                        : `${formatZAR(monthlyBurnRate)}/mo`}
                    </span>
                    <span className="text-[9px] text-slate-400">
                      {isDevelopment
                        ? 'Pre-approval burn → Wet works burn'
                        : isEviction
                        ? `Works burn (excl. R${Math.round(deal.occupantRisk?.monthlySiteSecurityZAR || 0).toLocaleString('en-ZA')}/mo sec)`
                        : 'All standing carrying lines'}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Total Holding Reserve</span>
                    <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                      {formatZAR(totalHoldingReserve)}
                    </span>
                    <span className="text-[9px] text-slate-500 font-medium">
                      {isDevelopment || isEviction
                        ? `${totalHoldingDurationMonths}-month compounded buffer`
                        : `${holdingDuration}-month pre-funded buffer`}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {isDevelopment ? 'Development Horizon' : 'Flip Horizon'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 block mt-0.5">
                      {totalHoldingDurationMonths} Months
                    </span>
                    <span className="text-[9px] text-slate-400">
                      {isDevelopment && activeDevelopment
                        ? `Stage 1: ${activeDevelopment.preApprovalMonths}mo | Stage 2: ${activeDevelopment.constructionMonths}mo`
                        : isEviction
                        ? `Stage 1: ${evictionDelayMonths.toFixed(1)}mo | Stage 2: ${holdingDuration}mo`
                        : `Target exit: ${formatDate(deal.completionDate)}`}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300">
                    <span className="text-[10px] uppercase font-bold text-emerald-800 block">Lender Risk Protection</span>
                    <span className="text-sm font-extrabold text-emerald-900 block mt-0.5">
                      Ring-Fenced Escrow
                    </span>
                    <span className="text-[9px] text-emerald-700 font-semibold">Zero monthly out-of-pocket</span>
                  </div>
                </div>

                {/* Itemized Carrying Cost Breakdown Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-2.5">Carrying Cost Component</th>
                        <th className="p-2.5">Monthly Outlay (ZAR)</th>
                        <th className="p-2.5">
                          {isDevelopment || isEviction
                            ? `${totalHoldingDurationMonths}-Month Reserve (ZAR)`
                            : `${holdingDuration}-Month Reserve (ZAR)`}
                        </th>
                        <th className="p-2.5">% of Burn</th>
                        <th className="p-2.5">Obligation &amp; Statutory Mandate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-800">
                      {isDevelopment && activeDevelopment && devFin ? (
                        <>
                          <tr>
                            <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900">Stage 1: Pre-Approval &amp; Rezoning Carrying Burn</span>
                              <span className="text-[10px] bg-slate-100 text-slate-600 font-semibold px-1.5 py-0.2 rounded border border-slate-200">
                                {activeDevelopment.preApprovalMonths} Months @ {formatZAR(activeDevelopment.monthlyPreApprovalHoldingBurnZAR)}/mo
                              </span>
                            </td>
                            <td className="p-2.5 font-bold font-mono">{formatZAR(activeDevelopment.monthlyPreApprovalHoldingBurnZAR)}/mo</td>
                            <td className="p-2.5 font-bold font-mono text-slate-900">{formatZAR(devFin.totalPreApprovalCarryingCostZAR)}</td>
                            <td className="p-2.5">
                              {devFin.totalCarryingCostZAR > 0
                                ? formatPercent((devFin.totalPreApprovalCarryingCostZAR / devFin.totalCarryingCostZAR) * 100)
                                : '0%'}
                            </td>
                            <td className="p-2.5 text-slate-500">
                              Land holding rates, municipal charges &amp; security during SPLUMA / SDP paper rights phase
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900">Stage 2: Wet Works Construction Carrying Burn</span>
                              <span className="text-[10px] bg-slate-100 text-slate-600 font-semibold px-1.5 py-0.2 rounded border border-slate-200">
                                {activeDevelopment.constructionMonths} Months @ {formatZAR(activeDevelopment.monthlyConstructionHoldingBurnZAR)}/mo
                              </span>
                            </td>
                            <td className="p-2.5 font-bold font-mono">{formatZAR(activeDevelopment.monthlyConstructionHoldingBurnZAR)}/mo</td>
                            <td className="p-2.5 font-bold font-mono text-slate-900">{formatZAR(devFin.totalConstructionCarryingCostZAR)}</td>
                            <td className="p-2.5">
                              {devFin.totalCarryingCostZAR > 0
                                ? formatPercent((devFin.totalConstructionCarryingCostZAR / devFin.totalCarryingCostZAR) * 100)
                                : '0%'}
                            </td>
                            <td className="p-2.5 text-slate-500">
                              Capitalized construction facility interest, builder&apos;s risk insurance &amp; site security
                            </td>
                          </tr>
                          <tr className="bg-slate-50 font-bold">
                            <td className="p-2.5 text-slate-900">Total Carrying Cost Reserve (Escrow Tranche)</td>
                            <td className="p-2.5 text-slate-900 font-mono">{totalHoldingDurationMonths} Months (Stages 1 &amp; 2)</td>
                            <td className="p-2.5 text-slate-900 font-mono">{formatZAR(devFin.totalCarryingCostZAR)}</td>
                            <td className="p-2.5 text-slate-900">100.0%</td>
                            <td className="p-2.5 text-slate-600 font-medium">
                              Pre-funded and capitalized into Total Development Cost (TDC)
                            </td>
                          </tr>
                        </>
                      ) : (
                        <>
                          {isEviction && evictionDelayBurn > 0 && (
                            <tr className="bg-rose-50/50" data-testid="eviction-delay-burn-row">
                              <td className="p-2.5 font-medium flex items-center gap-1.5 flex-wrap">
                                <span className="text-rose-950 font-bold">Stage 1: Eviction Delay Interim Holding Burn</span>
                                <span className="text-[10px] bg-rose-100 text-rose-900 font-bold px-1.5 py-0.2 rounded border border-rose-300">
                                  ~{evictionDelayDays} Days ({evictionDelayMonths.toFixed(1)} Mos)
                                </span>
                              </td>
                              <td className="p-2.5 font-bold font-mono text-rose-900">
                                {formatZAR(evictionCosts?.monthlyFixedBurnZAR || 0)}/mo
                              </td>
                              <td className="p-2.5 font-bold font-mono text-rose-950">{formatZAR(evictionDelayBurn)}</td>
                              <td className="p-2.5 text-rose-900">{totalHoldingReserve > 0 ? formatPercent((evictionDelayBurn / totalHoldingReserve) * 100) : '0%'}</td>
                              <td className="p-2.5 text-slate-600 font-medium">Interim bond interest, municipal rates, levies &amp; armed security during litigation</td>
                            </tr>
                          )}
                          <tr>
                            <td className="p-2.5 font-medium">Interim Bond / Debt Facility Interest Service</td>
                            <td className="p-2.5 font-bold font-mono">{formatZAR(monthlyBond)}</td>
                            <td className="p-2.5 font-bold font-mono text-slate-900">{formatZAR(monthlyBond * holdingDuration)}</td>
                            <td className="p-2.5">{totalHoldingReserve > 0 ? formatPercent(((monthlyBond * holdingDuration) / totalHoldingReserve) * 100) : '0%'}</td>
                            <td className="p-2.5 text-slate-500">Senior mortgage or bridge facility interest during works</td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-medium">Body Corporate / HOA Levies</td>
                            <td className="p-2.5 font-bold font-mono">{formatZAR(monthlyLevies)}</td>
                            <td className="p-2.5 font-bold font-mono text-slate-900">{formatZAR(monthlyLevies * holdingDuration)}</td>
                            <td className="p-2.5">{totalHoldingReserve > 0 ? formatPercent(((monthlyLevies * holdingDuration) / totalHoldingReserve) * 100) : '0%'}</td>
                            <td className="p-2.5 text-slate-500">
                              {monthlyLevies === 0 ? 'Freehold standalone title (R0 levies)' : 'Sectional title scheme statutory levies'}
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-medium">Municipal Rates &amp; Taxes (City Council)</td>
                            <td className="p-2.5 font-bold font-mono">{formatZAR(monthlyRates)}</td>
                            <td className="p-2.5 font-bold font-mono text-slate-900">{formatZAR(monthlyRates * holdingDuration)}</td>
                            <td className="p-2.5">{totalHoldingReserve > 0 ? formatPercent(((monthlyRates * holdingDuration) / totalHoldingReserve) * 100) : '0%'}</td>
                            <td className="p-2.5 text-slate-500">Statutory municipal property rates &amp; refuse service</td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-medium">Site Operational Burn &amp; Builder&apos;s Risk Insurance</td>
                            <td className="p-2.5 font-bold font-mono">{formatZAR(monthlyOther)}</td>
                            <td className="p-2.5 font-bold font-mono text-slate-900">{formatZAR(monthlyOther * holdingDuration)}</td>
                            <td className="p-2.5">{totalHoldingReserve > 0 ? formatPercent(((monthlyOther * holdingDuration) / totalHoldingReserve) * 100) : '0%'}</td>
                            <td className="p-2.5 text-slate-500">Active perimeter security, contractor insurance, and utilities</td>
                          </tr>
                          <tr className="bg-slate-50 font-bold">
                            <td className="p-2.5 text-slate-900">Total Carrying Cost Reserve (Escrow Tranche)</td>
                            <td className="p-2.5 text-slate-900 font-mono">
                              {isEviction ? `${formatZAR(monthlyBurnRate)}/mo (Stage 2)` : `${formatZAR(monthlyBurnRate)}/mo`}
                            </td>
                            <td className="p-2.5 text-slate-900 font-mono">{formatZAR(totalHoldingReserve)}</td>
                            <td className="p-2.5 text-slate-900">100.0%</td>
                            <td className="p-2.5 text-slate-600 font-medium">
                              {isEviction ? 'Pre-funded and capitalized into Total Project Outlay (Stages 1 & 2)' : 'Pre-funded and capitalized into Total Project Outlay'}
                            </td>
                          </tr>
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : pitchStrategy === 'BRRRR' ? (
              <div className="space-y-4 print:break-inside-avoid">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-200 pb-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900">
                      {isDevelopment ? '3.' : '4.'} Hybrid BRRRR Strategy: 2-Phase Refinance & Capital Recycling Model
                    </h2>
                    <span className="text-[10px] bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded border border-slate-200 inline-flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 text-slate-500 shrink-0" />
                      BRRRR Lifecycle
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500">
                    Phase 1 Execution (0-6 Mo) → Phase 2 Bank Refinance (Mo 6-9)
                  </span>
                </div>

                <EditableNarrativeBlock
                  isEditMode={isEditCopyMode}
                  isCustomized={typeof activeOverrides?.strategyIntro?.[activeStrategyKey] === 'string'}
                  value={getEditableTextValue(
                    `strategy-${deal.id}-${activeStrategyKey}`,
                    activeOverrides?.strategyIntro?.[activeStrategyKey],
                    defaultStrategyIntroText
                  )}
                  customText={activeOverrides?.strategyIntro?.[activeStrategyKey]}
                  label="Strategy Rationale Intro"
                  testId={`strategy-intro-${activeStrategyKey}`}
                  onFocusDraft={() =>
                    setFocusedDraft({
                      fieldKey: `strategy-${deal.id}-${activeStrategyKey}`,
                      value:
                        activeOverrides?.strategyIntro?.[activeStrategyKey] ??
                        defaultStrategyIntroText,
                    })
                  }
                  onChange={(val) =>
                    handleRequiredFieldChange(
                      `strategy-${deal.id}-${activeStrategyKey}`,
                      'strategyIntro',
                      val,
                      defaultStrategyIntroText
                    )
                  }
                  onBlurDraft={(val) =>
                    handleRequiredFieldBlur(
                      'strategyIntro',
                      val,
                      defaultStrategyIntroText
                    )
                  }
                  onReset={() =>
                    handleExplicitResetProposalCopyField('strategyIntro', 'strategy_intro', {
                      strategyKey: activeStrategyKey,
                      clearFocusedDraft: true,
                    })
                  }
                  renderDefaultPreview={() => (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      The BRRRR (Buy, Rehab, Rent, Refinance, Repeat) strategy forces substantial capital appreciation through cosmetic and structural modernization. Upon tenant stabilization, a Tier-1 South African commercial bank issues a new long-term mortgage bond against the higher After-Repair Value (ARV). The cash proceeds from the bank bond are utilized to repay private investor capital in full, allowing the sponsor to retain the asset indefinitely with minimal to zero net equity trapped.
                    </p>
                  )}
                />

                {/* 4-Step Process Pipeline */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-400">1. Buy (Discounted)</div>
                    <div className="font-extrabold text-slate-900 text-xs mt-0.5">{formatZAR(deal.purchasePrice)}</div>
                    <div className="text-[9px] text-slate-500">Agreed contract price</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">2. Rehab (Value-Add)</div>
                    <div className="font-extrabold text-slate-900 text-xs mt-0.5">{formatZAR(deal.renovationBudget)}</div>
                    <div className="text-[9px] text-slate-500">Modernize to high-spec</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">3. Rent (Stabilize)</div>
                    <div className="font-extrabold text-slate-900 text-xs mt-0.5">{formatZAR(deal.monthlyRent || Math.round(deal.purchasePrice * 0.009))}/mo</div>
                    <div className="text-[9px] text-slate-500">Vetted tenant placed</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-300">
                    <div className="text-[10px] uppercase font-bold text-emerald-800">4. Refi & Return</div>
                    <div className="font-extrabold text-emerald-900 text-xs mt-0.5">
                      {formatZAR(Math.round((deal.targetExitPrice || Math.round(deal.purchasePrice * 1.35)) * (((deal as any).refinanceLtvPercent ?? 75) / 100)))}
                    </div>
                    <div className="text-[9px] text-emerald-700 font-semibold">Repay lender capital</div>
                  </div>
                </div>

                {/* Refinance Economics Metric Cards */}
                {(() => {
                  const postRehabArv = deal.targetExitPrice || Math.round(deal.purchasePrice * 1.35);
                  const refiLtvPercent = (deal as any).refinanceLtvPercent ?? 75;
                  const newBankMortgage = Math.round(postRehabArv * (refiLtvPercent / 100));
                  const totalCapitalInvested = totalProjectCost;
                  const capitalExtracted = Math.min(totalCapitalInvested, newBankMortgage);
                  const netEquityTrapped = Math.max(0, totalCapitalInvested - newBankMortgage);
                  const monthlyRefiBond = calculateMonthlyBondRepayment(newBankMortgage, deal.interestRatePercent ?? 11.75, deal.bondTermYears ?? deal.loanTermYears ?? 20);
                  const netRentalCashflowPostRefi = (deal.monthlyRent || Math.round(deal.purchasePrice * 0.009)) - (monthlyRefiBond + monthlyLevies + monthlyRates);

                  return (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] uppercase font-bold text-slate-500 block">Total Day-1 Outlay</span>
                          <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                            {formatZAR(totalCapitalInvested)}
                          </span>
                          <span className="text-[9px] text-slate-400">All acquisition + capex</span>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-[10px] uppercase font-bold text-slate-500 block">Post-Rehab Bank ARV</span>
                          <span className="text-sm font-extrabold text-slate-900 block mt-0.5 font-mono">
                            {formatZAR(postRehabArv)}
                          </span>
                          <span className="text-[9px] text-slate-500 font-medium">Re-appraised valuation</span>
                        </div>
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300">
                          <span className="text-[10px] uppercase font-bold text-emerald-800 block">Bank Refinance Facility</span>
                          <span className="text-sm font-extrabold text-emerald-900 block mt-0.5 font-mono">
                            {formatZAR(newBankMortgage)}
                          </span>
                          <span className="text-[9px] text-emerald-700 font-semibold">{refiLtvPercent}% LTV bond payout</span>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-900 text-white border border-slate-950">
                          <span className="text-[10px] uppercase font-bold text-slate-300 block">Net Capital Left in Deal</span>
                          <span className="text-sm font-extrabold text-emerald-400 block mt-0.5 font-mono">
                            {netEquityTrapped <= 0 ? 'R 0 (Infinite ROI)' : formatZAR(netEquityTrapped)}
                          </span>
                          <span className="text-[9px] text-slate-300">
                            {netEquityTrapped <= 0 ? '100% Capital Recycled' : `${formatPercent(((totalCapitalInvested - netEquityTrapped) / totalCapitalInvested) * 100)} Recycled`}
                          </span>
                        </div>
                      </div>

                      {/* 2-Phase Comparison Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
                          <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                            <tr>
                              <th className="p-2.5">BRRRR Milestone Tranche</th>
                              <th className="p-2.5">Amount (ZAR)</th>
                              <th className="p-2.5">Capital Source</th>
                              <th className="p-2.5">Investor Impact & Liquidity Milestone</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 text-slate-800">
                            <tr>
                              <td className="p-2.5 font-semibold">Phase 1: Total Initial Capital Deployed</td>
                              <td className="p-2.5 font-bold font-mono">{formatZAR(totalCapitalInvested)}</td>
                              <td className="p-2.5 text-slate-600">Private Lender Facility + Sponsor Equity</td>
                              <td className="p-2.5 text-slate-600">Fund acquisition, BOQ renovation, and carrying buffer</td>
                            </tr>
                            <tr>
                              <td className="p-2.5 font-semibold text-slate-900">Phase 2: Post-Rehab Bank Mortgage Refinance</td>
                              <td className="p-2.5 font-bold font-mono text-slate-900">{formatZAR(newBankMortgage)}</td>
                              <td className="p-2.5 text-slate-700 font-medium">Tier-1 Commercial Bank ({refiLtvPercent}% LTV)</td>
                              <td className="p-2.5 text-slate-600">Replaces short-term private bridge facility with 20-year term debt</td>
                            </tr>
                            <tr className="bg-emerald-50/70 font-bold">
                              <td className="p-2.5 text-emerald-950">Lender Principal Repayment Tranche</td>
                              <td className="p-2.5 text-emerald-950 font-mono">{formatZAR(capitalRequested)}</td>
                              <td className="p-2.5 text-emerald-900">Refinance Proceeds Drawdown</td>
                              <td className="p-2.5 text-emerald-900">
                                100% of Private Lender Principal + Return settled in full from bank refinance
                              </td>
                            </tr>
                            <tr className="bg-slate-50">
                              <td className="p-2.5 font-semibold">Post-Refinance Net Monthly Cash Flow</td>
                              <td className={`p-2.5 font-bold font-mono ${netRentalCashflowPostRefi >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                {formatZAR(netRentalCashflowPostRefi)}/mo
                              </td>
                              <td className="p-2.5 text-slate-600">Tenant Rental Income</td>
                              <td className="p-2.5 text-slate-600">
                                After R{monthlyRefiBond.toLocaleString('en-ZA')} new bond, levies (R{monthlyLevies.toLocaleString('en-ZA')}), and rates (R{monthlyRates.toLocaleString('en-ZA')})
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : (
              <div className="space-y-3 print:break-inside-avoid">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-200 pb-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900">
                      {isDevelopment ? '3.' : '4.'} Long-Term Wealth & Equity Projections ({projectionData.length}-Year Horizon)
                    </h2>
                    <span className="text-[10px] bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded border border-slate-200 inline-flex items-center gap-1">
                      <Building2 className="w-3 h-3 text-slate-500" />
                      Buy & Hold Rental
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500">
                    Assumptions: {deal.annualCapitalGrowthPercent ?? 5}% Capital • {deal.annualRentalEscalationPercent ?? 6}% Rent Escalation
                  </span>
                </div>
                <EditableNarrativeBlock
                  isEditMode={isEditCopyMode}
                  isCustomized={typeof activeOverrides?.strategyIntro?.[activeStrategyKey] === 'string'}
                  value={getEditableTextValue(
                    `strategy-${deal.id}-${activeStrategyKey}`,
                    activeOverrides?.strategyIntro?.[activeStrategyKey],
                    defaultStrategyIntroText
                  )}
                  customText={activeOverrides?.strategyIntro?.[activeStrategyKey]}
                  label="Strategy Rationale Intro"
                  testId={`strategy-intro-${activeStrategyKey}`}
                  onFocusDraft={() =>
                    setFocusedDraft({
                      fieldKey: `strategy-${deal.id}-${activeStrategyKey}`,
                      value:
                        activeOverrides?.strategyIntro?.[activeStrategyKey] ??
                        defaultStrategyIntroText,
                    })
                  }
                  onChange={(val) =>
                    handleRequiredFieldChange(
                      `strategy-${deal.id}-${activeStrategyKey}`,
                      'strategyIntro',
                      val,
                      defaultStrategyIntroText
                    )
                  }
                  onBlurDraft={(val) =>
                    handleRequiredFieldBlur(
                      'strategyIntro',
                      val,
                      defaultStrategyIntroText
                    )
                  }
                  onReset={() =>
                    handleExplicitResetProposalCopyField('strategyIntro', 'strategy_intro', {
                      strategyKey: activeStrategyKey,
                      clearFocusedDraft: true,
                    })
                  }
                  renderDefaultPreview={() => (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Projected asset valuation, net equity accumulation, and mortgage debt amortization schedule over a {projectionData.length}-year holding horizon. Compounding rental income covers operating expenses and amortizes the outstanding mortgage bond principal to zero.
                    </p>
                  )}
                />

                {/* Custom SVG Trend Chart */}
                <div className="print:border print:border-slate-300 rounded-xl overflow-hidden">
                  <LongTermProjectionChart data={projectionData} />
                </div>

                {proposalPaydownImpact && proposalPaydownImpact.monthsSaved > 0 && (
                  <div className="text-[11px] text-emerald-900 bg-emerald-50/80 border border-emerald-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <TrendingDown className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        <strong>Accelerated paydown:</strong> +{formatZAR((deal as any).extraMonthlyPaymentZAR)}/m &rarr; bond settled {proposalPaydownImpact.monthsSaved} months early, {formatZAR(proposalPaydownImpact.interestSaved)} interest saved ({Math.floor(proposalPaydownImpact.acceleratedMonths / 12)} yrs {proposalPaydownImpact.acceleratedMonths % 12} mos total).
                      </span>
                    </div>
                    {proposalPaydownImpact.refiReadyYearAccelerated !== null && (
                      <span className="shrink-0 text-[10px] font-bold text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
                        Refi Year {proposalPaydownImpact.refiReadyYearAccelerated}
                      </span>
                    )}
                  </div>
                )}

                {deal.type === 'rental' && deal.collectionRate < 90 && (
                  <div className="text-[11px] text-amber-900 bg-amber-50/90 border border-amber-200 rounded-lg p-2.5 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Vacancy &amp; Credit Loss set to {deal.adjustedVacancyRate}% reflecting actual historical tenant collection rate (normally 5%).
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Sensitivity / Scenario Analysis Table */}
            <div className="space-y-3 print:break-inside-avoid">
              <h2 className="text-sm uppercase tracking-wider font-extrabold text-slate-900 border-b border-slate-200 pb-1">
                {isDevelopment ? '4.' : '5.'} Sensitivity &amp; Scenario Analysis
              </h2>

              {/* Mathematical Break-Even Callout Strip (Print-Safe) */}
              {stressMatrix && (
                <div
                  data-testid="proposal-breakeven-strip"
                  className="print:break-inside-avoid grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs"
                >
                  <div className="p-2.5 rounded-lg bg-white border border-slate-300">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700 block">
                      Lender Principal Break-Even Exit
                    </span>
                    <div className="flex items-baseline justify-between gap-1 mt-0.5">
                      <span className="text-sm font-extrabold font-mono text-slate-900">
                        {formatZAR(stressMatrix.principalBreakEvenExitZAR)}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                          stressMatrix.principalSafetyMarginPercent >= 15
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                            : stressMatrix.principalSafetyMarginPercent > 0
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-rose-50 text-rose-900 border-rose-300'
                        }`}
                      >
                        {stressMatrix.principalSafetyMarginPercent > 0
                          ? `-${formatPercent(stressMatrix.principalSafetyMarginPercent)} Buffer`
                          : 'Zero Buffer'}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-600 block mt-0.5">
                      Gross sale price required to clear 100% of facility principal + exit friction
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-300">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700 block">
                      Full Payout Break-Even Exit
                    </span>
                    <div className="flex items-baseline justify-between gap-1 mt-0.5">
                      <span className="text-sm font-extrabold font-mono text-slate-900">
                        {formatZAR(stressMatrix.fullPayoutBreakEvenExitZAR)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-800">
                        Principal + Return
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-600 block mt-0.5">
                      Gross sale price required to settle principal plus full promised return
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-300">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700 block">
                      3-Month Delay Burn Impact
                    </span>
                    <div className="flex items-baseline justify-between gap-1 mt-0.5">
                      <span className="text-sm font-extrabold font-mono text-slate-900">
                        {formatZAR(stressMatrix.threeMonthDelayBurnZAR)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-800">
                        +90d Deeds / Transfer
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-600 block mt-0.5">
                      Incremental holding burn if transfer extends by 3 months (Net profit after delay: {formatZAR(stressMatrix.profitAfterThreeMonthDelayZAR)})
                    </span>
                  </div>
                </div>
              )}

              <div
                tabIndex={0}
                role="region"
                aria-label="Sensitivity and Scenario Analysis Table"
                className="overflow-x-auto focus:outline-2 focus:outline-emerald-600 rounded-lg"
              >
                <table className="w-full text-xs text-left border border-slate-300 rounded-lg overflow-hidden">
                  <thead className="bg-slate-100 text-slate-800 font-bold uppercase text-[10px] border-b border-slate-300">
                    <tr>
                      <th className="p-2.5">Scenario</th>
                      <th className="p-2.5">Exit Valuation (ZAR)</th>
                      <th className="p-2.5">Net Deal Profit</th>
                      <th className="p-2.5">Sponsor ROI</th>
                      <th className="p-2.5">Lender Security Cushion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-800">
                    {stressMatrix
                      ? stressMatrix.scenarios.map((row) => {
                          const rowBg =
                            row.id === 'base'
                              ? 'bg-emerald-50/40'
                              : row.id === 'optimistic'
                              ? 'bg-emerald-50/50'
                              : row.id === 'severe_downside'
                              ? 'bg-rose-50/50'
                              : 'bg-amber-50/30';
                          const labelTone =
                            row.id === 'base'
                              ? 'font-bold text-emerald-900'
                              : row.id === 'optimistic'
                              ? 'font-bold text-emerald-900'
                              : row.id === 'severe_downside'
                              ? 'font-bold text-rose-900'
                              : 'font-bold text-amber-900';
                          const badgeTone =
                            row.coverageStatus === 'full'
                              ? 'text-emerald-800 font-bold'
                              : row.coverageStatus === 'principal_only'
                              ? 'text-amber-800 font-bold'
                              : 'text-rose-800 font-bold';
                          return (
                            <tr key={row.id} className={rowBg}>
                              <td className={`p-2.5 ${labelTone}`}>{row.label}</td>
                              <td className="p-2.5 font-mono font-semibold">{formatZAR(row.exitValuationZAR)}</td>
                              <td
                                className={`p-2.5 font-mono font-semibold ${
                                  row.projectedNetProfitZAR >= 0 ? 'text-slate-900' : 'text-rose-800'
                                }`}
                              >
                                {formatZAR(row.projectedNetProfitZAR)}
                              </td>
                              <td className="p-2.5 font-mono font-semibold">{formatPercent(row.sponsorRoiPercent)}</td>
                              <td className={`p-2.5 ${badgeTone}`}>{row.securityBadgeLabel}</td>
                            </tr>
                          );
                        })
                      : null}
                  </tbody>
                </table>
              </div>

              {/* Interest Rate Stress Test Strip for Rental & BRRRR Proposals */}
              {!isFlip && !isDevelopment && pitchStrategy !== 'Development' && (
                <div className="pt-2 print:break-inside-avoid">
                  {proposalRateShockScenarios.length > 0 ? (
                    <RateShockStrip
                      scenarios={proposalRateShockScenarios}
                      minDscr={investorProfile?.minDscr ?? 1.2}
                      title="Debt Service Coverage Stress Test (Lender Risk Analysis)"
                      subtitle="Simulating +100 bps & +200 bps SARB Repo Rate Hikes against Net Operating Income"
                    />
                  ) : (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center justify-between print:border-slate-300">
                      <span className="font-semibold text-slate-700">100% Equity / Cash Acquisition:</span>
                      <span className="text-slate-500">No third-party mortgage debt required; zero interest-rate escalation vulnerability.</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Optional Custom Deal Conditions / Covenants Note */}
            {(isEditCopyMode ||
              (typeof activeOverrides?.customConditionsNote === 'string' &&
                activeOverrides.customConditionsNote.trim().length > 0)) && (
              <div
                data-testid="proposal-custom-conditions-section"
                className={`space-y-2 print:break-inside-avoid ${
                  !activeOverrides?.customConditionsNote?.trim() ? 'no-print print:hidden' : ''
                }`}
              >
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                    Special Conditions &amp; Investor Covenants
                  </div>
                  <EditableNarrativeBlock
                    isEditMode={isEditCopyMode}
                    isCustomized={
                      typeof activeOverrides?.customConditionsNote === 'string' &&
                      activeOverrides.customConditionsNote.trim().length > 0
                    }
                    value={activeOverrides?.customConditionsNote ?? ''}
                    customText={activeOverrides?.customConditionsNote}
                    label="Optional Deal Conditions / Covenants"
                    placeholder="Optional: Add bespoke conditions precedent, drawdown milestones, suretyships, or exclusivity timelines..."
                    testId="custom-conditions-note"
                    onChange={(val) => {
                      if (val.trim().length === 0) {
                        resetProposalCopyField(deal.id, 'customConditionsNote');
                      } else {
                        setProposalCopyOverride(deal.id, { customConditionsNote: val });
                        if (isEditCopyMode) {
                          setHasEditedCopyInSession(true);
                        }
                      }
                    }}
                    onReset={() =>
                      handleExplicitResetProposalCopyField(
                        'customConditionsNote',
                        'custom_conditions_note'
                      )
                    }
                    renderDefaultPreview={() => null}
                    renderCustomPreview={(text) => (
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {text}
                      </p>
                    )}
                  />
                </div>
              </div>
            )}

            {/* Sign-off / Confidentiality Notice */}
            <div className="pt-6 border-t-2 border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[10px] text-slate-500">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-700">
                  © {new Date().getFullYear()} {investorProfile.entityName} {investorProfile.registrationOrId ? `(Reg: ${investorProfile.registrationOrId})` : ''} • All calculations in ZAR.
                </p>
                <p>
                  {investorProfile.physicalAddress ? `${investorProfile.physicalAddress} • ` : ''}
                  Tel: {investorProfile.contactNumber} | Email: {investorProfile.email}
                </p>
                <p className="text-slate-400">
                  Private & Confidential. Prepared solely for invited private lenders and joint venture syndicate partners.
                </p>
              </div>
              <div className="flex items-center gap-6 self-end sm:self-auto shrink-0">
                <div className="border-t border-slate-400 w-36 pt-1 text-center font-semibold text-slate-700">
                  Investor Signature
                </div>
                <div className="border-t border-slate-400 w-44 pt-1 text-center font-semibold text-slate-700">
                  <div>For: {investorProfile.entityName}</div>
                  <div className="text-[9px] text-slate-400 font-normal">Authorized Signatory</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Add Funding Source Modal */}
        <AddFundingModal
          isOpen={isAddFundingModalOpen}
          onClose={() => setIsAddFundingModalOpen(false)}
          initialValues={fundingInitialValues}
          onSuccess={handleFundingCreated}
        />

        {/* Toast Notification */}
        {toastMessage && (
          <div className="no-print print:hidden fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold border border-slate-700 animate-in fade-in slide-in-from-bottom-2 duration-200">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* 5-Second Undo Toast after Full Proposal Reset */}
        {undoResetState && (
          <div
            data-testid="proposal-undo-reset-toast"
            className="no-print print:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-3 text-xs font-semibold border border-slate-700"
          >
            <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Proposal copy reset to default.</span>
            <button
              type="button"
              data-testid="undo-proposal-reset-btn"
              onClick={handleUndoResetAllProposalCopy}
              className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold transition-colors cursor-pointer"
            >
              Undo
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

export default function ProposalGeneratorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-12">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-[3px] border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-xs text-slate-500 font-medium">Loading Investment Proposal...</span>
          </div>
        </div>
      }
    >
      <ProposalGeneratorContent />
    </Suspense>
  );
}
