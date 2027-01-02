'use client';

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import TopHeader from '@/components/navigation/TopHeader';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import {
  DEFAULT_BOND_CANCELLATION_FEE_ZAR,
  computeAcquisitionCosts,
  calculateSection13sex,
  countActivePortfolioUnits,
  evaluateSection13sexUiState,
  calculateSheriffCommissionZAR,
  calculatePrivateAuctionCommissionZAR,
  calculateUnknownArrearsBufferZAR,
  calculateAuctionBidHeadroom,
} from '@/lib/calculations/sarsTax';
import {
  calculateDealMetrics,
  calculateDealDscr,
  computeBuiltInEquity,
  computeOpportunityDealLiveMetrics,
  computeAmenityScore,
  generateLongTermProjection,
  calculateMonthlyBondRepayment,
  evaluateDealCriteria,
  calculateEffectiveExitCommission,
  calculateRateShockScenarios,
  calculateDevelopmentRateShockScenarios,
  calculatePaydownImpact,
  buildDefaultSoftCostsFromAllowance,
} from '@/lib/calculations/propertyMetrics';
import {
  calculateFlipMao,
  calculateRentalMao,
  calculateGrossYieldAnchorBid,
  QUICK_GROSS_YIELD_PRESETS,
  getDefaultQuickGrossYieldPercent,
} from '@/lib/calculations/maoSolver';
import {
  resolveStrategySwitchValues,
  StrategySwitchValues,
} from '@/lib/analyzer/strategySwitchState';
import { formatOpportunityForWhatsApp } from '@/lib/whatsappFormatter';
import { formatZAR, formatPercent } from '@/lib/formatters';
import {
  OpportunityDeal,
  DealSource,
  AmenityDistance,
  AmenityScorecard,
  PropertyTitleType,
  DealStrategy,
  DevelopmentType,
  DevelopmentExitMode,
  DevelopmentSoftCosts,
  PassReason,
  OccupantRiskProfile,
  Province,
  AnalyzerDraft,
  AnalyzerSectionId,
  ZoningProfile,
  MunicipalZoningCode,
} from '@/types';
import {
  calculateZoningEnvelope,
  ZONING_PRESETS,
  formatZoningTransitionLabel,
} from '@/lib/calculations/zoning';
import { PropertyTypeBadge, AgmDateChip } from '@/components/common/PropertyTypeBadge';
import LongTermProjectionChart from '@/components/analytics/LongTermProjectionChart';
import { OccupancyRiskCard } from '@/components/analyzer/OccupancyRiskCard';
import { getOccupantRiskDefaults, isEvictionActive } from '@/lib/calculations/occupantRisk';
import InvestmentNodeSelect, { InvestmentNodeBanner } from '@/components/common/InvestmentNodeSelect';
import {
  ALL_INVESTMENT_NODES,
  EffectiveNodeBenchmarks,
  findInvestmentNode,
  getNodeComplianceProfile,
  INVESTMENT_REGION_GROUPS,
  resolveStrictInvestmentNodeId,
} from '@/lib/constants/investmentNodes';
import { formatCoordinateKey } from '@/lib/calculations/mapsHelpers';
import AddressAutocompleteInput, {
  AddressMatchFeedback,
  SelectedPlaceResult,
} from '@/components/analyzer/AddressAutocompleteInput';
import {
  evaluateThreeStrategyMatrix,
  solveDealRepairLevers,
  DealRepairLever,
} from '@/lib/calculations/dealIntelligence';
import DealIntelligencePanel from '@/components/analyzer/DealIntelligencePanel';
import {
  Calculator,
  Plus,
  Hammer,
  FileText,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  Info,
  Scale,
  Copy,
  Check,
  Share2,
  ShieldCheck,
  GraduationCap,
  ShieldAlert,
  Stethoscope,
  ShoppingBag,
  MapPin,
  Loader2,
  TrendingUp,
  TrendingDown,
  Pencil,
  FileSpreadsheet,
  ArrowRight,
  XCircle,
  RotateCcw,
  Target,
  X,
  Layers,
  Sliders,
  ArrowRightLeft,
  Building2,
  Home,
  Warehouse,
  Briefcase,
  Calendar,
  RefreshCw,
  HardHat,
  Search,
  LayoutGrid,
  List,
  Gavel,
  Landmark,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';
import { exportOpportunitiesCSV } from '@/lib/export/csvExport';
import ImportDropdown from '@/components/common/ImportDropdown';
import AnalyzerModeSwitcher from '@/components/analyzer/AnalyzerModeSwitcher';
import AnalyzerStickyRibbon from '@/components/analyzer/AnalyzerStickyRibbon';
import AnalyzerResultsGrid from '@/components/analyzer/AnalyzerResultsGrid';
import RateShockStrip from '@/components/analytics/RateShockStrip';
import PipelineDealCard from '@/components/analyzer/PipelineDealCard';
import AnalyzerLayoutCustomizer, { isStrategyNapkinPreset } from '@/components/analyzer/AnalyzerLayoutCustomizer';
import { ZoningEnvelopeSubPanel } from '@/components/analyzer/ZoningEnvelopeSubPanel';
import BatchDealScoutModal from '@/components/analyzer/BatchDealScoutModal';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';

const MUNICIPAL_ZONING_CODES: MunicipalZoningCode[] = [
  'Residential 1',
  'Residential 2',
  'Residential 3',
  'Residential 4',
  'Business 1',
  'Business 2',
  'Mixed Use',
  'Industrial 1',
  'Special',
  'Agricultural',
  'Unzoned / Township Scheme',
];

const REGION_SHORT_LABELS: Record<string, string> = {
  gauteng_jhb: 'JHB & Rand',
  gauteng_tshwane: 'Tshwane / PTA',
  western_cape: 'Western Cape',
  kzn: 'KZN',
  coastal_emerging: 'Coastal & Emerging',
};

export default function OpportunityAnalyzerPage() {
  const opportunities = usePortfolioStore((state) => state.opportunities);
  const rentals = usePortfolioStore((state) => state.rentals);
  const addOpportunity = usePortfolioStore((state) => state.addOpportunity);
  const bulkAddOpportunities = usePortfolioStore((state) => state.bulkAddOpportunities);
  const updateOpportunity = usePortfolioStore((state) => state.updateOpportunity);
  const deleteOpportunity = usePortfolioStore((state) => state.deleteOpportunity);
  const duplicateOpportunity = usePortfolioStore((state) => state.duplicateOpportunity);
  const passOpportunity = usePortfolioStore((state) => state.passOpportunity);
  const reactivateOpportunity = usePortfolioStore((state) => state.reactivateOpportunity);
  const advanceOpportunityStage = usePortfolioStore((state) => state.advanceOpportunityStage);
  const promoteOpportunityToFlip = usePortfolioStore((state) => state.promoteOpportunityToFlip);
  const promoteOpportunityToRental = usePortfolioStore((state) => state.promoteOpportunityToRental);
  const promoteOpportunityToDevelopment = usePortfolioStore((state) => state.promoteOpportunityToDevelopment);
  const router = useRouter();
  const investorProfile = usePortfolioStore((state) => state.investorProfile);
  const liquidCapitalReserve = usePortfolioStore((state) => state.liquidCapitalReserve);
  const analyzerDraft = usePortfolioStore((state) => state.analyzerDraft);
  const analyzerSectionOrder = usePortfolioStore((state) => state.analyzerSectionOrder);
  const hiddenAnalyzerSections = usePortfolioStore((state) => state.hiddenAnalyzerSections);
  const toggleAnalyzerSectionVisibility = usePortfolioStore((state) => state.toggleAnalyzerSectionVisibility);
  const moveAnalyzerSection = usePortfolioStore((state) => state.moveAnalyzerSection);
  const applyAnalyzerLayoutPreset = usePortfolioStore((state) => state.applyAnalyzerLayoutPreset);
  const draftDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pendingDraftUpdatesRef = useRef<Record<string, unknown>>({});
  const isEditingDealRef = useRef<boolean>(false);

  const debouncedUpdateAnalyzerDraft = useCallback((patch: Record<string, unknown>) => {
    if (isEditingDealRef.current) return;
    pendingDraftUpdatesRef.current = { ...pendingDraftUpdatesRef.current, ...patch };
    if (draftDebounceTimerRef.current) {
      clearTimeout(draftDebounceTimerRef.current);
    }
    draftDebounceTimerRef.current = setTimeout(() => {
      if (isEditingDealRef.current) {
        pendingDraftUpdatesRef.current = {};
        return;
      }
      usePortfolioStore.getState().updateAnalyzerDraft(pendingDraftUpdatesRef.current as any);
      pendingDraftUpdatesRef.current = {};
    }, 500);
  }, []);

  useEffect(() => {
    return () => {
      if (draftDebounceTimerRef.current) {
        clearTimeout(draftDebounceTimerRef.current);
        if (!isEditingDealRef.current && Object.keys(pendingDraftUpdatesRef.current).length > 0) {
          usePortfolioStore.getState().updateAnalyzerDraft(pendingDraftUpdatesRef.current as any);
        }
      }
    };
  }, []);

  const updateAnalyzerDraft = debouncedUpdateAnalyzerDraft;

  // Form State for Deal Sourcing Calculator
  const [title, setTitle] = useState(analyzerDraft?.title ?? '');
  const [address, setAddress] = useState(analyzerDraft?.address ?? '');
  const [city, setCity] = useState(analyzerDraft?.city ?? 'Johannesburg');
  const [province, setProvince] = useState<Province>(analyzerDraft?.province ?? 'Gauteng');
  const [investmentNodeId, setInvestmentNodeId] = useState<string | undefined>(
    analyzerDraft?.investmentNodeId ??
      resolveStrictInvestmentNodeId(analyzerDraft?.city, analyzerDraft?.province)
  );
  const [source, setSource] = useState<DealSource>(analyzerDraft?.source ?? 'Private Agent');
  const [feeResetToast, setFeeResetToast] = useState<string | null>(null);
  const [propertyType, setPropertyType] = useState<PropertyTitleType>(analyzerDraft?.propertyType ?? 'Sectional Title Apartment');
  const [agmDate, setAgmDate] = useState<string>(analyzerDraft?.agmDate ?? '');

  // Valuation vs. Purchase Price
  const [openMarketValue, setOpenMarketValue] = useState<number>(analyzerDraft?.openMarketValue ?? 1_450_000);
  const [purchasePrice, setPurchasePrice] = useState<number>(analyzerDraft?.purchasePrice ?? 1_250_000);
  const [rehabCost, setRehabCost] = useState<number>(analyzerDraft?.rehabCost ?? 30_000);
  const [monthlyRent, setMonthlyRent] = useState<number>(analyzerDraft?.monthlyRent ?? 17_500);
  const [monthlyLevies, setMonthlyLevies] = useState<number>(analyzerDraft?.monthlyLevies ?? 1_400);
  const [annualInsurance, setAnnualInsurance] = useState<number>(analyzerDraft?.annualInsurance ?? (propertyType === 'Freehold House' ? 7_200 : 0));
  const [monthlyRates, setMonthlyRates] = useState<number>(analyzerDraft?.monthlyRates ?? 800);
  const [targetExitPrice, setTargetExitPrice] = useState<number>(analyzerDraft?.targetExitPrice ?? 1_650_000);

  // Vacancy Buffer & Credit Loss + Property Management State
  const [vacancyRate, setVacancyRate] = useState<number>(analyzerDraft?.vacancyRatePercent ?? 6.0);
  const [managementFee, setManagementFee] = useState<number>(analyzerDraft?.managementFeePercent ?? 8.0);
  const [agencyVatApplicable, setAgencyVatApplicable] = useState<boolean>(analyzerDraft?.agencyVatApplicable ?? true);
  const [monthlyMaintenanceReserve, setMonthlyMaintenanceReserve] = useState<number>(analyzerDraft?.monthlyMaintenanceReserveZAR ?? 800);
  const [monthlyPrepaidVendingFee, setMonthlyPrepaidVendingFee] = useState<number>(analyzerDraft?.monthlyPrepaidVendingFeeZAR ?? 150);
  const [monthlyCommunalServices, setMonthlyCommunalServices] = useState<number>(analyzerDraft?.monthlyCommunalServicesZAR ?? 0);

  // Multi-Unit, Syndication & BRRRR Underwriting State
  const [numberOfUnits, setNumberOfUnits] = useState<number>(analyzerDraft?.numberOfUnits ?? 1);
  const [floorAreaSqm, setFloorAreaSqm] = useState<number>(analyzerDraft?.floorAreaSqm ?? 0);
  const [isVatInclusiveDeveloperSale, setIsVatInclusiveDeveloperSale] = useState<boolean>(
    analyzerDraft?.isVatInclusiveDeveloperSale ?? (analyzerDraft?.source === 'iGrow Rentals')
  );
  const [tenantPlacementFeePercent, setTenantPlacementFeePercent] = useState<number>(analyzerDraft?.tenantPlacementFeePercent ?? 0);
  const [annualSpvAdminAuditFeeZAR, setAnnualSpvAdminAuditFeeZAR] = useState<number>(analyzerDraft?.annualSpvAdminAuditFeeZAR ?? 0);
  const [refinanceLtvPercent, setRefinanceLtvPercent] = useState<number>(analyzerDraft?.refinanceLtvPercent ?? 75);
  const [isFiveYearExitOverridden, setIsFiveYearExitOverridden] = useState<boolean>(false);

  // Exit VAT & Holding Sensitivity State
  const [holdingPeriodMonths, setHoldingPeriodMonths] = useState<number>(analyzerDraft?.holdingPeriodMonths ?? 6);
  const [vatExemptAgent, setVatExemptAgent] = useState<boolean>(analyzerDraft?.vatExemptAgent ?? investorProfile?.vatExemptAgent ?? false);
  const [bondCancellationFee, setBondCancellationFee] = useState<number | undefined>(analyzerDraft?.bondCancellationFeeZAR);
  const [earlyTerminationNoticeGiven, setEarlyTerminationNoticeGiven] = useState<boolean>(analyzerDraft?.earlyTerminationNoticeGiven ?? true);
  const [earlyTerminationPenalty, setEarlyTerminationPenalty] = useState<number | undefined>(analyzerDraft?.earlyTerminationPenaltyZAR);

  // MAO Quick Solver State
  const [showMaoSolver, setShowMaoSolver] = useState(false);
  const maoSheetDrag = useBottomSheetDragToDismiss({
    onClose: () => setShowMaoSolver(false),
  });
  const [maoSolverMode, setMaoSolverMode] = useState<'Flip' | 'Rental' | 'QuickAnchor'>(
    analyzerDraft?.strategy === 'Flip' ? 'Flip' : 'Rental'
  );
  const [quickAnchorRentInput, setQuickAnchorRentInput] = useState<string>(
    (analyzerDraft?.monthlyRent ?? 17_500) > 0 ? String(analyzerDraft?.monthlyRent ?? 17_500) : ''
  );
  const [quickAnchorYieldInput, setQuickAnchorYieldInput] = useState<string>(
    String(getDefaultQuickGrossYieldPercent(false))
  );
  const [maoTargetExitPrice, setMaoTargetExitPrice] = useState<number>(analyzerDraft?.targetExitPrice ?? 2_450_000);
  const [maoDesiredRoi, setMaoDesiredRoi] = useState<number>(15);
  const [maoTargetYield, setMaoTargetYield] = useState<number>(8.0);
  const maoSolverRef = useRef<HTMLDivElement>(null);

  // Top Mode Switcher & Workspace Tabs
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'calculator' | 'pipeline'>('calculator');
  const [isStackedView, setIsStackedView] = useState(false);

  // Form reference for live ribbon Save CTA
  const formRef = useRef<HTMLFormElement>(null);

  // Strategy-Aware Progressive Disclosure Accordion States
  const [isScorecardOpen, setIsScorecardOpen] = useState(false);
  const [isHoldingOpen, setIsHoldingOpen] = useState(
    analyzerDraft?.strategy === 'Flip' || analyzerDraft?.strategy === 'BRRRR'
  );
  const [isOpExReservesOpen, setIsOpExReservesOpen] = useState(
    (analyzerDraft?.monthlyMaintenanceReserveZAR !== undefined && analyzerDraft?.monthlyMaintenanceReserveZAR !== 800) ||
    (analyzerDraft?.monthlyPrepaidVendingFeeZAR !== undefined && analyzerDraft?.monthlyPrepaidVendingFeeZAR !== 150) ||
    (analyzerDraft?.monthlyCommunalServicesZAR !== undefined && analyzerDraft?.monthlyCommunalServicesZAR > 0) ||
    (analyzerDraft?.tenantPlacementFeePercent !== undefined && analyzerDraft?.tenantPlacementFeePercent > 0) ||
    (analyzerDraft?.annualSpvAdminAuditFeeZAR !== undefined && analyzerDraft?.annualSpvAdminAuditFeeZAR > 0)
  );
  const [isStressAndTaxOpen, setIsStressAndTaxOpen] = useState(
    analyzerDraft?.interestRateMargin !== undefined && analyzerDraft?.interestRateMargin !== 0
  );

  // Deal Triage & Filter State
  const [pipelineFilter, setPipelineFilter] = useState<'active' | 'passed'>('active');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [pipelineViewMode, setPipelineViewMode] = useState<'cards' | 'ledger'>('cards');
  const [pipelineSearchQuery, setPipelineSearchQuery] = useState('');
  const [showPromoted, setShowPromoted] = useState(false);
  const [passingDealId, setPassingDealId] = useState<string | null>(null);
  const [passReason, setPassReason] = useState<PassReason>('Yield Too Low');
  const [passNotes, setPassNotes] = useState('');

  // Deal Comparison State
  const [selectedDealIds, setSelectedDealIds] = useState<string[]>([]);
  const [showComparisonModal, setShowComparisonModal] = useState(false);
  const [showBatchScoutModal, setShowBatchScoutModal] = useState(false);

  // Auction Outlays & Distressed Arrears State
  const [auctioneerCommission, setAuctioneerCommission] = useState<number>(analyzerDraft?.auctioneerCommission ?? 0);
  const [municipalArrears, setMunicipalArrears] = useState<number>(analyzerDraft?.municipalArrears ?? 0);
  const [auctionReservePrice, setAuctionReservePrice] = useState<number | undefined>(analyzerDraft?.auctionReservePriceZAR);
  const [isNoReserveAuction, setIsNoReserveAuction] = useState<boolean>(analyzerDraft?.isNoReserveAuction ?? false);
  const [sheriffVatRegistered, setSheriffVatRegistered] = useState<boolean>(analyzerDraft?.sheriffVatRegistered ?? true);
  const [privateAuctionCommissionPercent, setPrivateAuctionCommissionPercent] = useState<number>(analyzerDraft?.privateAuctionCommissionPercent ?? 10);
  const [useUnknownArrearsBuffer, setUseUnknownArrearsBuffer] = useState<boolean>(analyzerDraft?.useUnknownArrearsBuffer ?? false);
  const [sheriffOffice, setSheriffOffice] = useState<string>(analyzerDraft?.sheriffOffice ?? '');
  const [auctionDate, setAuctionDate] = useState<string>(analyzerDraft?.auctionDate ?? '');
  const [auctionRegistrationFee, setAuctionRegistrationFee] = useState<number | undefined>(analyzerDraft?.auctionRegistrationFeeZAR);
  const [notes, setNotes] = useState<string>(analyzerDraft?.notes ?? '');
  const [isAuctionCommissionManual, setIsAuctionCommissionManual] = useState<boolean>(false);

  // Occupant & Eviction Risk State (PIE Act)
  const [occupantRisk, setOccupantRisk] = useState<OccupantRiskProfile>(
    analyzerDraft?.occupantRisk ?? getOccupantRiskDefaults('vacant')
  );

  // Amenity Distance State
  const [schoolsDistance, setSchoolsDistance] = useState<AmenityDistance>('0-5km');
  const [policeDistance, setPoliceDistance] = useState<AmenityDistance>('0-5km');
  const [clinicDistance, setClinicDistance] = useState<AmenityDistance>('0-5km');
  const [mallDistance, setMallDistance] = useState<AmenityDistance>('0-5km');

  // Transient Google Places (New) state (never persisted to Zustand/Supabase)
  const [mapsConfigured, setMapsConfigured] = useState<boolean>(false);
  const [selectedLocation, setSelectedLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [addressMatchFeedback, setAddressMatchFeedback] = useState<AddressMatchFeedback>(null);
  const [scoredCoordKey, setScoredCoordKey] = useState<string | null>(null);
  const [isAutoScoringLocation, setIsAutoScoringLocation] = useState<boolean>(false);
  const [autoScoreCooldownUntil, setAutoScoreCooldownUntil] = useState<number>(0);
  const [autoScoreError, setAutoScoreError] = useState<string | null>(null);

  const currentCoordKey = useMemo(
    () => (selectedLocation ? formatCoordinateKey(selectedLocation.lat, selectedLocation.lng) : null),
    [selectedLocation]
  );
  const isCurrentLocationScored = Boolean(currentCoordKey && scoredCoordKey === currentCoordKey);

  const clearTransientMapsState = useCallback(() => {
    setSelectedLocation(null);
    setAddressMatchFeedback(null);
    setScoredCoordKey(null);
    setAutoScoreError(null);
  }, []);

  const handlePlaceSelected = useCallback(
    (result: SelectedPlaceResult) => {
      const nextAddress = result.formattedAddress || address;
      setAddress(nextAddress);
      setSelectedLocation(result.location);
      setAutoScoreError(null);

      const nextCoordKey = formatCoordinateKey(result.location.lat, result.location.lng);
      if (nextCoordKey !== scoredCoordKey) {
        setScoredCoordKey(null);
      }

      if (result.matchedNodeId) {
        const matchedNode = ALL_INVESTMENT_NODES.find((node) => node.id === result.matchedNodeId);
        if (matchedNode) {
          setCity(matchedNode.name);
          setProvince(matchedNode.province);
          setInvestmentNodeId(matchedNode.id);
          setAddressMatchFeedback({ status: 'matched', nodeName: matchedNode.name });
          updateAnalyzerDraft({
            address: nextAddress,
            city: matchedNode.name,
            province: matchedNode.province,
            investmentNodeId: matchedNode.id,
          });
          return;
        }
      }

      const nextProvince = result.province ?? province;
      setCity('');
      setProvince(nextProvince);
      setInvestmentNodeId(undefined);
      setAddressMatchFeedback({ status: 'outside' });
      updateAnalyzerDraft({
        address: nextAddress,
        city: '',
        province: nextProvince,
        investmentNodeId: undefined,
      });
    },
    [address, province, scoredCoordKey, updateAnalyzerDraft]
  );

  const handleAutoScoreLocation = useCallback(async () => {
    if (!selectedLocation || !currentCoordKey) return;
    if (isAutoScoringLocation || isCurrentLocationScored) return;
    if (Date.now() < autoScoreCooldownUntil) return;

    setIsAutoScoringLocation(true);
    setAutoScoreError(null);

    try {
      const response = await fetch('/api/maps/amenities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: selectedLocation.lat,
          lng: selectedLocation.lng,
        }),
      });

      if (!response.ok) {
        setAutoScoreError(
          response.status === 429
            ? 'Rate limit reached. Please wait a minute before scoring again.'
            : 'Could not auto-score amenities right now. You can set distances manually.'
        );
        return;
      }

      const data = (await response.json()) as {
        scorecard?: {
          schools: AmenityDistance;
          policeStation: AmenityDistance;
          medicalClinic: AmenityDistance;
          shoppingMall: AmenityDistance;
        };
      };

      if (data.scorecard) {
        setSchoolsDistance(data.scorecard.schools);
        setPoliceDistance(data.scorecard.policeStation);
        setClinicDistance(data.scorecard.medicalClinic);
        setMallDistance(data.scorecard.shoppingMall);
        setScoredCoordKey(currentCoordKey);
        setIsScorecardOpen(true);
      }
    } catch {
      setAutoScoreError('Could not auto-score amenities right now. You can set distances manually.');
    } finally {
      setAutoScoreCooldownUntil(Date.now() + 3000);
      setIsAutoScoringLocation(false);
    }
  }, [
    selectedLocation,
    currentCoordKey,
    isAutoScoringLocation,
    isCurrentLocationScored,
    autoScoreCooldownUntil,
  ]);

  // Financing & Bidirectional Deposit / LTV (Defaults to 80% LTV / 20% Deposit)
  const defaultPrimeRate = investorProfile?.defaultPrimeRatePercent ?? 10.75;
  const [loanToValue, setLoanToValue] = useState<number>(analyzerDraft?.loanToValue ?? 80);
  const [depositZAR, setDepositZAR] = useState<number>(analyzerDraft?.depositZAR ?? 250_000);
  const [interestRateMargin, setInterestRateMargin] = useState<number>(analyzerDraft?.interestRateMargin ?? 0.0);
  const [interestRate, setInterestRate] = useState<number>(
    Number((defaultPrimeRate + (analyzerDraft?.interestRateMargin ?? 0.0)).toFixed(2))
  );
  const [loanTermYears, setLoanTermYears] = useState<number>(analyzerDraft?.bondTermYears ?? 20);

  // Strategy Selection
  const [strategy, setStrategy] = useState<DealStrategy>(analyzerDraft?.strategy ?? 'Rental');

  const isNapkinMode = useMemo(
    () => isStrategyNapkinPreset(hiddenAnalyzerSections, strategy),
    [hiddenAnalyzerSections, strategy]
  );

  // Development Feasibility Underwriting State
  const [developmentType, setDevelopmentType] = useState<DevelopmentType>(
    analyzerDraft?.developmentType ?? 'Subdivision & Cluster'
  );
  const [isVatRegisteredDeveloper, setIsVatRegisteredDeveloper] = useState<boolean>(
    analyzerDraft?.isVatRegisteredDeveloper ?? investorProfile?.defaultVatRegisteredDeveloper ?? true
  );
  const [developmentExitMode, setDevelopmentExitMode] = useState<DevelopmentExitMode>(
    analyzerDraft?.developmentExitMode ?? 'Build-to-Sell'
  );
  const [unitsRetainedCount, setUnitsRetainedCount] = useState<number>(
    analyzerDraft?.unitsRetainedCount ?? 2
  );
  const [hardCostPerSqmZAR, setHardCostPerSqmZAR] = useState<number>(
    analyzerDraft?.hardCostPerSqmZAR ?? investorProfile?.defaultHardBuildRatePerSqmZAR ?? 9_800
  );
  const [contingencyPercent, setContingencyPercent] = useState<number>(
    analyzerDraft?.contingencyPercent ?? 7.5
  );
  const [softCostAllowancePercent, setSoftCostAllowancePercent] = useState<number>(
    analyzerDraft?.softCostAllowancePercent ?? 15.0
  );
  const [useCustomSoftCosts, setUseCustomSoftCosts] = useState<boolean>(
    analyzerDraft?.useCustomSoftCosts ?? false
  );
  const [softCosts, setSoftCosts] = useState<DevelopmentSoftCosts>(
    analyzerDraft?.softCosts ??
      buildDefaultSoftCostsFromAllowance(
        390 * (analyzerDraft?.hardCostPerSqmZAR ?? investorProfile?.defaultHardBuildRatePerSqmZAR ?? 9_800),
        15.0
      )
  );
  const [isSoftCostsDrawerOpen, setIsSoftCostsDrawerOpen] = useState<boolean>(
    Boolean(analyzerDraft?.useCustomSoftCosts)
  );
  const [preApprovalMonths, setPreApprovalMonths] = useState<number>(
    analyzerDraft?.preApprovalMonths ?? 4
  );
  const [constructionMonths, setConstructionMonths] = useState<number>(
    analyzerDraft?.constructionMonths ?? 8
  );
  const [monthlyPreApprovalBurnZAR, setMonthlyPreApprovalBurnZAR] = useState<number>(
    analyzerDraft?.monthlyPreApprovalBurnZAR ?? 3_500
  );
  const [monthlyConstructionBurnZAR, setMonthlyConstructionBurnZAR] = useState<number>(
    analyzerDraft?.monthlyConstructionBurnZAR ?? 12_500
  );
  const [seniorDebtLtcPercent, setSeniorDebtLtcPercent] = useState<number>(
    analyzerDraft?.seniorDebtLtcPercent ?? 65
  );
  const [sCurveUtilizationPercent, setSCurveUtilizationPercent] = useState<number>(
    analyzerDraft?.sCurveUtilizationPercent ?? 60
  );
  const [preSalesHurdlePercent, setPreSalesHurdlePercent] = useState<number>(
    analyzerDraft?.preSalesHurdlePercent ?? investorProfile?.defaultPreSalesHurdlePercent ?? 40
  );

  // Municipal Zoning Rights & Town Planning Bulk Envelope
  const [zoningProfile, setZoningProfile] = useState<ZoningProfile | undefined>(
    analyzerDraft?.zoningProfile
  );
  const [isZoningPanelOpen, setIsZoningPanelOpen] = useState<boolean>(
    Boolean(analyzerDraft?.zoningProfile)
  );

  const zoningEnvelopeResult = useMemo(() => {
    if (!zoningProfile) return null;
    const plannedBulk = floorAreaSqm || (strategy === 'Development' ? 320 : 150);
    const plannedUnits = numberOfUnits || 1;
    return calculateZoningEnvelope(zoningProfile, plannedBulk, plannedUnits);
  }, [zoningProfile, floorAreaSqm, strategy, numberOfUnits]);

  const handleUpdateZoning = (updates: Partial<ZoningProfile>) => {
    const current: ZoningProfile = zoningProfile || {
      currentZoning: 'Residential 1',
      erfSizeSqm: 1000,
      farRatio: 0.5,
      coveragePercent: 50,
      maxHeightStoreys: 2,
      maxDensityDuPerHa: 10,
      requiresRezoning: false,
      consentUses: {
        secondDwellingPermitted: true,
        studentCommuneConsent: false,
        backyardMicroUnitsPermitted: false,
        homeEnterprisePermitted: true,
      },
    };
    const updated: ZoningProfile = {
      ...current,
      ...updates,
      consentUses: {
        ...current.consentUses,
        ...(updates.consentUses || {}),
      },
    };
    setZoningProfile(updated);
    updateAnalyzerDraft({ zoningProfile: updated });
  };

  const handleApplyZoningPreset = (presetId: string) => {
    const preset = ZONING_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const currentErf = zoningProfile?.erfSizeSqm || preset.profile.defaultErfSizeSqm;
    const updated: ZoningProfile = {
      ...preset.profile,
      erfSizeSqm: currentErf,
    };
    setZoningProfile(updated);
    updateAnalyzerDraft({ zoningProfile: updated });
  };

  // Long-Term Projections & Escalation Assumptions
  const [annualCapitalGrowth, setAnnualCapitalGrowth] = useState<number>(analyzerDraft?.annualCapitalGrowthPercent ?? 5.0);
  const [annualRentalEscalation, setAnnualRentalEscalation] = useState<number>(analyzerDraft?.annualRentalEscalationPercent ?? 6.0);
  const [annualExpenseInflation, setAnnualExpenseInflation] = useState<number>(analyzerDraft?.annualExpenseInflationPercent ?? 6.0);
  const [bondTermYears, setBondTermYears] = useState<number>(analyzerDraft?.bondTermYears ?? 20);
  const [extraMonthlyPayment, setExtraMonthlyPayment] = useState<number>(analyzerDraft?.extraMonthlyPaymentZAR ?? 0);
  const [showAdvancedAssumptions, setShowAdvancedAssumptions] = useState<boolean>(false);

  const prevDraftMarginRef = useRef<number | undefined>(analyzerDraft?.interestRateMargin);
  const prevDraftPrimeRateRef = useRef<number>(investorProfile?.defaultPrimeRatePercent ?? 10.75);
  const prevDraftPurchasePriceRef = useRef<number>(analyzerDraft?.purchasePrice ?? 0);
  const prevDraftOpenMarketRef = useRef<number>(analyzerDraft?.openMarketValue ?? 0);
  const prevDraftMonthlyRentRef = useRef<number>(analyzerDraft?.monthlyRent ?? 0);
  const prevDraftRehabCostRef = useRef<number>(analyzerDraft?.rehabCost ?? 0);
  const prevSyncedDraftRef = useRef<AnalyzerDraft | undefined>(analyzerDraft);

  // Synchronize scratchpad calculator inputs when store draft changes (e.g. Clear Demo Data or Reset Demo)
  useEffect(() => {
    if (analyzerDraft && !isEditingDealRef.current) {
      const draftReferenceChanged = prevSyncedDraftRef.current !== analyzerDraft;
      prevSyncedDraftRef.current = analyzerDraft;
      if (draftReferenceChanged) {
        setTitle(analyzerDraft.title ?? '');
        setAddress(analyzerDraft.address ?? '');
        setCity(analyzerDraft.city ?? 'Johannesburg');
        setProvince((analyzerDraft.province as Province) ?? 'Gauteng');
        setInvestmentNodeId(
          analyzerDraft.investmentNodeId ??
            resolveStrictInvestmentNodeId(analyzerDraft.city, analyzerDraft.province as Province)
        );
        setPropertyType(analyzerDraft.propertyType ?? 'Sectional Title Apartment');
        setAgmDate(analyzerDraft.agmDate ?? '');
        setNotes(analyzerDraft.notes ?? '');
      }
      if (analyzerDraft.strategy) setStrategy(analyzerDraft.strategy);
      if (analyzerDraft.source) setSource(analyzerDraft.source);
      setOpenMarketValue(analyzerDraft.openMarketValue ?? 0);
      setPurchasePrice(analyzerDraft.purchasePrice ?? 0);
      setRehabCost(analyzerDraft.rehabCost ?? 0);
      setMonthlyRent(analyzerDraft.monthlyRent ?? 0);
      setMonthlyLevies(analyzerDraft.monthlyLevies ?? 0);
      if (analyzerDraft.annualInsurance !== undefined) {
        setAnnualInsurance(analyzerDraft.annualInsurance);
      }
      setMonthlyRates(analyzerDraft.monthlyRates ?? 0);
      setTargetExitPrice(analyzerDraft.targetExitPrice ?? 0);
      setAuctioneerCommission(analyzerDraft.auctioneerCommission ?? 0);
      setMunicipalArrears(analyzerDraft.municipalArrears ?? 0);
      setAuctionReservePrice(analyzerDraft.auctionReservePriceZAR);
      setIsNoReserveAuction(analyzerDraft.isNoReserveAuction ?? false);
      setSheriffVatRegistered(analyzerDraft.sheriffVatRegistered ?? true);
      setPrivateAuctionCommissionPercent(analyzerDraft.privateAuctionCommissionPercent ?? 10);
      setUseUnknownArrearsBuffer(analyzerDraft.useUnknownArrearsBuffer ?? false);
      setSheriffOffice(analyzerDraft.sheriffOffice ?? '');
      setAuctionDate(analyzerDraft.auctionDate ?? '');
      setAuctionRegistrationFee(analyzerDraft.auctionRegistrationFeeZAR);
      setDepositZAR(analyzerDraft.depositZAR ?? 0);
      setLoanToValue(analyzerDraft.loanToValue ?? 0);
      if (analyzerDraft.annualCapitalGrowthPercent !== undefined) setAnnualCapitalGrowth(analyzerDraft.annualCapitalGrowthPercent);
      if (analyzerDraft.annualRentalEscalationPercent !== undefined) setAnnualRentalEscalation(analyzerDraft.annualRentalEscalationPercent);
      if (analyzerDraft.annualExpenseInflationPercent !== undefined) setAnnualExpenseInflation(analyzerDraft.annualExpenseInflationPercent);
      if (analyzerDraft.bondTermYears !== undefined) {
        setBondTermYears(analyzerDraft.bondTermYears);
        setLoanTermYears(analyzerDraft.bondTermYears);
      }
      if (analyzerDraft.extraMonthlyPaymentZAR !== undefined) {
        setExtraMonthlyPayment(analyzerDraft.extraMonthlyPaymentZAR);
      }
      if (analyzerDraft.vacancyRatePercent !== undefined) setVacancyRate(analyzerDraft.vacancyRatePercent);
      if (analyzerDraft.managementFeePercent !== undefined) setManagementFee(analyzerDraft.managementFeePercent);
      if (analyzerDraft.agencyVatApplicable !== undefined) setAgencyVatApplicable(analyzerDraft.agencyVatApplicable);
      if (analyzerDraft.monthlyMaintenanceReserveZAR !== undefined) setMonthlyMaintenanceReserve(analyzerDraft.monthlyMaintenanceReserveZAR);
      if (analyzerDraft.monthlyPrepaidVendingFeeZAR !== undefined) setMonthlyPrepaidVendingFee(analyzerDraft.monthlyPrepaidVendingFeeZAR);
      if (analyzerDraft.monthlyCommunalServicesZAR !== undefined) setMonthlyCommunalServices(analyzerDraft.monthlyCommunalServicesZAR);
      if (analyzerDraft.numberOfUnits !== undefined) setNumberOfUnits(analyzerDraft.numberOfUnits);
      if (analyzerDraft.floorAreaSqm !== undefined) setFloorAreaSqm(analyzerDraft.floorAreaSqm);
      if (analyzerDraft.isVatInclusiveDeveloperSale !== undefined) {
        setIsVatInclusiveDeveloperSale(analyzerDraft.isVatInclusiveDeveloperSale);
      }
      if (analyzerDraft.tenantPlacementFeePercent !== undefined) setTenantPlacementFeePercent(analyzerDraft.tenantPlacementFeePercent);
      if (analyzerDraft.annualSpvAdminAuditFeeZAR !== undefined) setAnnualSpvAdminAuditFeeZAR(analyzerDraft.annualSpvAdminAuditFeeZAR);
      if (analyzerDraft.refinanceLtvPercent !== undefined) setRefinanceLtvPercent(analyzerDraft.refinanceLtvPercent);
      if (analyzerDraft.interestRateMargin !== undefined) {
        const nextPrimeRate = investorProfile?.defaultPrimeRatePercent ?? 10.75;
        const marginChanged = prevDraftMarginRef.current !== analyzerDraft.interestRateMargin;
        const primeChanged = prevDraftPrimeRateRef.current !== nextPrimeRate;
        const isExternalReset =
          ((analyzerDraft.purchasePrice ?? 0) !== prevDraftPurchasePriceRef.current &&
            (analyzerDraft.purchasePrice ?? 0) !== purchasePrice) ||
          ((analyzerDraft.openMarketValue ?? 0) !== prevDraftOpenMarketRef.current &&
            (analyzerDraft.openMarketValue ?? 0) !== openMarketValue) ||
          ((analyzerDraft.monthlyRent ?? 0) !== prevDraftMonthlyRentRef.current &&
            (analyzerDraft.monthlyRent ?? 0) !== monthlyRent) ||
          ((analyzerDraft.rehabCost ?? 0) !== prevDraftRehabCostRef.current &&
            (analyzerDraft.rehabCost ?? 0) !== rehabCost);

        setInterestRateMargin(analyzerDraft.interestRateMargin);
        if (marginChanged || primeChanged || isExternalReset) {
          setInterestRate(Number((nextPrimeRate + analyzerDraft.interestRateMargin).toFixed(2)));
        }
        prevDraftMarginRef.current = analyzerDraft.interestRateMargin;
        prevDraftPrimeRateRef.current = nextPrimeRate;
      }
      prevDraftPurchasePriceRef.current = analyzerDraft.purchasePrice ?? 0;
      prevDraftOpenMarketRef.current = analyzerDraft.openMarketValue ?? 0;
      prevDraftMonthlyRentRef.current = analyzerDraft.monthlyRent ?? 0;
      prevDraftRehabCostRef.current = analyzerDraft.rehabCost ?? 0;
      if (analyzerDraft.vatExemptAgent !== undefined) {
        setVatExemptAgent(analyzerDraft.vatExemptAgent);
      } else if (investorProfile?.vatExemptAgent !== undefined) {
        setVatExemptAgent(investorProfile.vatExemptAgent);
      }
      if (analyzerDraft.holdingPeriodMonths !== undefined) setHoldingPeriodMonths(analyzerDraft.holdingPeriodMonths);
      if (analyzerDraft.occupantRisk) {
        setOccupantRisk(analyzerDraft.occupantRisk);
      } else {
        setOccupantRisk(getOccupantRiskDefaults('vacant'));
      }
      if (analyzerDraft.developmentType !== undefined) setDevelopmentType(analyzerDraft.developmentType);
      if (analyzerDraft.isVatRegisteredDeveloper !== undefined) {
        setIsVatRegisteredDeveloper(analyzerDraft.isVatRegisteredDeveloper);
      } else if (investorProfile?.defaultVatRegisteredDeveloper !== undefined) {
        setIsVatRegisteredDeveloper(investorProfile.defaultVatRegisteredDeveloper);
      }
      if (analyzerDraft.developmentExitMode !== undefined) setDevelopmentExitMode(analyzerDraft.developmentExitMode);
      if (analyzerDraft.unitsRetainedCount !== undefined) setUnitsRetainedCount(analyzerDraft.unitsRetainedCount);
      if (analyzerDraft.hardCostPerSqmZAR !== undefined) {
        setHardCostPerSqmZAR(analyzerDraft.hardCostPerSqmZAR);
      } else if (investorProfile?.defaultHardBuildRatePerSqmZAR !== undefined) {
        setHardCostPerSqmZAR(investorProfile.defaultHardBuildRatePerSqmZAR);
      }
      if (analyzerDraft.contingencyPercent !== undefined) setContingencyPercent(analyzerDraft.contingencyPercent);
      if (analyzerDraft.softCostAllowancePercent !== undefined) setSoftCostAllowancePercent(analyzerDraft.softCostAllowancePercent);
      if (analyzerDraft.useCustomSoftCosts !== undefined) setUseCustomSoftCosts(analyzerDraft.useCustomSoftCosts);
      if (analyzerDraft.softCosts !== undefined) setSoftCosts(analyzerDraft.softCosts);
      if (analyzerDraft.preApprovalMonths !== undefined) setPreApprovalMonths(analyzerDraft.preApprovalMonths);
      if (analyzerDraft.constructionMonths !== undefined) setConstructionMonths(analyzerDraft.constructionMonths);
      if (analyzerDraft.monthlyPreApprovalBurnZAR !== undefined) setMonthlyPreApprovalBurnZAR(analyzerDraft.monthlyPreApprovalBurnZAR);
      if (analyzerDraft.monthlyConstructionBurnZAR !== undefined) setMonthlyConstructionBurnZAR(analyzerDraft.monthlyConstructionBurnZAR);
      if (analyzerDraft.seniorDebtLtcPercent !== undefined) setSeniorDebtLtcPercent(analyzerDraft.seniorDebtLtcPercent);
      if (analyzerDraft.sCurveUtilizationPercent !== undefined) setSCurveUtilizationPercent(analyzerDraft.sCurveUtilizationPercent);
      if (analyzerDraft.preSalesHurdlePercent !== undefined) setPreSalesHurdlePercent(analyzerDraft.preSalesHurdlePercent);
      if (analyzerDraft.zoningProfile !== undefined) setZoningProfile(analyzerDraft.zoningProfile);
    }
  }, [
    analyzerDraft,
    investorProfile?.defaultPrimeRatePercent,
    investorProfile?.vatExemptAgent,
    investorProfile?.defaultVatRegisteredDeveloper,
    investorProfile?.defaultHardBuildRatePerSqmZAR,
  ]);

  // Sync MAO solver mode when deal strategy changes
  useEffect(() => {
    if (strategy === 'Flip') {
      setMaoSolverMode('Flip');
    } else {
      setMaoSolverMode('Rental');
    }
  }, [strategy]);

  // Sync exit price if user modifies targetExitPrice
  useEffect(() => {
    if (targetExitPrice > 0) {
      setMaoTargetExitPrice(targetExitPrice);
    }
  }, [targetExitPrice]);

  // Click outside listener for MAO popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (maoSolverRef.current && !maoSolverRef.current.contains(e.target as Node)) {
        setShowMaoSolver(false);
      }
    };
    if (showMaoSolver) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMaoSolver]);

  // Auto-dismiss fee reset toast after 3 seconds
  useEffect(() => {
    if (!feeResetToast) return;
    const timer = setTimeout(() => {
      setFeeResetToast(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [feeResetToast]);

  // Deep link hash listener for Get Started Guide and external links
  useEffect(() => {
    const syncWorkspaceTabWithHash = () => {
      if (typeof window === 'undefined') return;
      const hash = window.location.hash;
      if (hash === '#analyzer-pipeline') {
        setActiveWorkspaceTab('pipeline');
      } else if (hash === '#analyzer-calculator' || hash === '#analyzer-results' || hash === '#analyzer-sensitivity') {
        setActiveWorkspaceTab('calculator');
      }
    };
    syncWorkspaceTabWithHash();
    window.addEventListener('hashchange', syncWorkspaceTabWithHash);
    return () => window.removeEventListener('hashchange', syncWorkspaceTabWithHash);
  }, []);

  const isSheriffAuction = source === 'Sheriff Auction';
  const isPrivateAuction = source === 'High-Street Auction';
  const isAnyAuction = isSheriffAuction || isPrivateAuction;
  const isDistressedSource = isAnyAuction || source === 'Distressed Sale / Repo';

  const handleSourceChange = (newSource: DealSource) => {
    const isNewSheriff = newSource === 'Sheriff Auction';
    const isNewPrivateAuction = newSource === 'High-Street Auction';
    const isNewDistressed = isNewSheriff || isNewPrivateAuction || newSource === 'Distressed Sale / Repo';
    const isIGrowDeveloper = newSource === 'iGrow Rentals';
    const isLeavingIGrowDeveloper = source === 'iGrow Rentals' && !isIGrowDeveloper;

    setSource(newSource);
    if (isIGrowDeveloper) {
      setIsVatInclusiveDeveloperSale(true);
      setOverrideTax(false);
      setCustomTransferDuty(0);
    } else if (isLeavingIGrowDeveloper) {
      setIsVatInclusiveDeveloperSale(false);
    }

    const vatSalePatch = isIGrowDeveloper
      ? { isVatInclusiveDeveloperSale: true }
      : isLeavingIGrowDeveloper
      ? { isVatInclusiveDeveloperSale: false }
      : {};

    if (!isNewDistressed) {
      const hadFees =
        (auctioneerCommission || 0) > 0 ||
        (municipalArrears || 0) > 0;
      const hadAnyDistressedData =
        hadFees ||
        (auctionReservePrice || 0) > 0 ||
        useUnknownArrearsBuffer ||
        isNoReserveAuction ||
        (auctionRegistrationFee || 0) > 0 ||
        Boolean(sheriffOffice) ||
        Boolean(auctionDate);
      setAuctioneerCommission(0);
      setMunicipalArrears(0);
      setUseUnknownArrearsBuffer(false);
      setAuctionReservePrice(undefined);
      setIsNoReserveAuction(false);
      setAuctionRegistrationFee(undefined);
      setSheriffOffice('');
      setAuctionDate('');
      setNotes('');
      setIsAuctionCommissionManual(false);
      updateAnalyzerDraft({
        source: newSource,
        auctioneerCommission: 0,
        municipalArrears: 0,
        useUnknownArrearsBuffer: false,
        auctionReservePriceZAR: undefined,
        isNoReserveAuction: false,
        auctionRegistrationFeeZAR: undefined,
        sheriffOffice: undefined,
        auctionDate: undefined,
        notes: undefined,
        ...vatSalePatch,
      });
      if (hadAnyDistressedData && hadFees) {
        setFeeResetToast(
          'Switched to standard retail channel. Auction commission and municipal arrears reset to R0.'
        );
      }
      return;
    }

    if (isNewSheriff) {
      const nextVat = sheriffVatRegistered ?? true;
      const nextFee = calculateSheriffCommissionZAR(purchasePrice, nextVat).total;
      setIsAuctionCommissionManual(false);
      setAuctioneerCommission(nextFee);
      updateAnalyzerDraft({
        source: newSource,
        auctioneerCommission: nextFee,
        sheriffVatRegistered: nextVat,
        ...vatSalePatch,
      });
      return;
    }

    if (isNewPrivateAuction) {
      const nextPct = privateAuctionCommissionPercent ?? 10;
      const nextFee = calculatePrivateAuctionCommissionZAR(purchasePrice, nextPct, true).total;
      setIsAuctionCommissionManual(false);
      setAuctioneerCommission(nextFee);
      updateAnalyzerDraft({
        source: newSource,
        auctioneerCommission: nextFee,
        privateAuctionCommissionPercent: nextPct,
        ...vatSalePatch,
      });
      return;
    }

    // Distressed Sale / Repo: zero commission & clear auction-only reserve/registration fields, keep municipal arrears editable
    setAuctioneerCommission(0);
    setIsAuctionCommissionManual(false);
    setAuctionReservePrice(undefined);
    setIsNoReserveAuction(false);
    setAuctionRegistrationFee(undefined);
    setSheriffOffice('');
    setAuctionDate('');
    updateAnalyzerDraft({
      source: newSource,
      auctioneerCommission: 0,
      auctionReservePriceZAR: undefined,
      isNoReserveAuction: false,
      auctionRegistrationFeeZAR: undefined,
      sheriffOffice: undefined,
      auctionDate: undefined,
      ...vatSalePatch,
    });
  };

  const nonDevSnapshotRef = useRef<StrategySwitchValues | null>(null);
  const devSnapshotRef = useRef<StrategySwitchValues | null>(null);
  const clearStrategySnapshots = useCallback(() => {
    nonDevSnapshotRef.current = null;
    devSnapshotRef.current = null;
  }, []);

  const handleStrategyChange = (newStrategy: DealStrategy) => {
    if (newStrategy === strategy) return;
    setStrategy(newStrategy);
    if (isNapkinMode) {
      applyAnalyzerLayoutPreset('napkin', newStrategy);
    }
    if (newStrategy === 'Flip' || newStrategy === 'BRRRR' || newStrategy === 'Development') {
      setIsHoldingOpen(true);
    } else {
      setIsHoldingOpen(false);
    }

    const resolution = resolveStrategySwitchValues(
      strategy,
      newStrategy,
      {
        numberOfUnits,
        floorAreaSqm,
        monthlyRent,
        targetExitPrice,
      },
      purchasePrice,
      {
        nonDevSnapshot: nonDevSnapshotRef.current,
        devSnapshot: devSnapshotRef.current,
      }
    );

    nonDevSnapshotRef.current = resolution.nextSnapshots.nonDevSnapshot;
    devSnapshotRef.current = resolution.nextSnapshots.devSnapshot;

    if (resolution.changed) {
      setNumberOfUnits(resolution.nextValues.numberOfUnits);
      setFloorAreaSqm(resolution.nextValues.floorAreaSqm);
      setTargetExitPrice(resolution.nextValues.targetExitPrice);
      setMonthlyRent(resolution.nextValues.monthlyRent);
      updateAnalyzerDraft({
        strategy: newStrategy,
        numberOfUnits: resolution.nextValues.numberOfUnits,
        floorAreaSqm: resolution.nextValues.floorAreaSqm,
        targetExitPrice: resolution.nextValues.targetExitPrice,
        monthlyRent: resolution.nextValues.monthlyRent,
      });
      return;
    }
    updateAnalyzerDraft({ strategy: newStrategy });
  };

  const handleCapitalGrowthChange = (val: number) => {
    const safeVal = isNaN(val) ? 0 : val;
    setAnnualCapitalGrowth(safeVal);
    updateAnalyzerDraft({ annualCapitalGrowthPercent: safeVal });
  };

  const handleRentalEscalationChange = (val: number) => {
    const safeVal = isNaN(val) ? 0 : val;
    setAnnualRentalEscalation(safeVal);
    updateAnalyzerDraft({ annualRentalEscalationPercent: safeVal });
  };

  const handleExpenseInflationChange = (val: number) => {
    const safeVal = isNaN(val) ? 0 : val;
    setAnnualExpenseInflation(safeVal);
    updateAnalyzerDraft({ annualExpenseInflationPercent: safeVal });
  };

  const handleBondTermChange = (val: number) => {
    const safeVal = Math.max(1, isNaN(val) ? 20 : val);
    setBondTermYears(safeVal);
    setLoanTermYears(safeVal);
    updateAnalyzerDraft({ bondTermYears: safeVal });
  };

  const handleExtraMonthlyPaymentChange = (val: number) => {
    const safeVal = Math.max(0, isNaN(val) ? 0 : val);
    setExtraMonthlyPayment(safeVal);
    updateAnalyzerDraft({ extraMonthlyPaymentZAR: safeVal > 0 ? safeVal : undefined });
  };

  // Bidirectional Handlers for Deposit, LTV, and Purchase Price
  const handlePurchasePriceChange = (val: number) => {
    const safePrice = Math.max(0, isNaN(val) ? 0 : val);
    setPurchasePrice(safePrice);
    // Preserve current LTV % and recalculate Deposit ZAR
    const updatedDeposit = Math.max(0, Math.round(safePrice * (1 - loanToValue / 100)));
    setDepositZAR(updatedDeposit);
    const commissionPatch: { auctioneerCommission?: number } = {};
    if (!isAuctionCommissionManual) {
      if (source === 'Sheriff Auction') {
        const fee = calculateSheriffCommissionZAR(safePrice, sheriffVatRegistered).total;
        setAuctioneerCommission(fee);
        commissionPatch.auctioneerCommission = fee;
      } else if (source === 'High-Street Auction') {
        const fee = calculatePrivateAuctionCommissionZAR(
          safePrice,
          privateAuctionCommissionPercent ?? 10,
          true
        ).total;
        setAuctioneerCommission(fee);
        commissionPatch.auctioneerCommission = fee;
      }
    }
    updateAnalyzerDraft({ purchasePrice: safePrice, depositZAR: updatedDeposit, ...commissionPatch });
  };

  const handleDepositChange = (val: number) => {
    const rawDeposit = Math.max(0, isNaN(val) ? 0 : val);
    const safeDeposit = purchasePrice > 0 ? Math.min(rawDeposit, purchasePrice) : rawDeposit;
    setDepositZAR(safeDeposit);
    // Recalculate LTV: ((purchasePrice - deposit) / purchasePrice) * 100
    if (purchasePrice > 0) {
      const calculatedLTV = Math.max(0, Math.min(100, Math.round(((purchasePrice - safeDeposit) / purchasePrice) * 100)));
      setLoanToValue(calculatedLTV);
      updateAnalyzerDraft({ depositZAR: safeDeposit, loanToValue: calculatedLTV });
    } else {
      setLoanToValue(0);
      updateAnalyzerDraft({ depositZAR: safeDeposit, loanToValue: 0 });
    }
  };

  const handleLTVChange = (val: number) => {
    const safeLTV = Math.max(0, Math.min(100, isNaN(val) ? 0 : val));
    setLoanToValue(safeLTV);
    // Recalculate Deposit: purchasePrice * (1 - LTV / 100)
    const calculatedDeposit = Math.max(0, Math.round(purchasePrice * (1 - safeLTV / 100)));
    setDepositZAR(calculatedDeposit);
    updateAnalyzerDraft({ loanToValue: safeLTV, depositZAR: calculatedDeposit });
  };

  // Manual Overrides
  const [overrideTax, setOverrideTax] = useState(false);
  const [customTransferDuty, setCustomTransferDuty] = useState<number>(0);
  const [overrideLegal, setOverrideLegal] = useState(false);
  const [customConveyancing, setCustomConveyancing] = useState<number>(0);

  // Section 13sex Tax Incentive State
  const [isSection13Eligible, setIsSection13Eligible] = useState(false);
  const [section13TaxRate, setSection13TaxRate] = useState<number>(27);

  const portfolioUnitCount = useMemo(() => countActivePortfolioUnits(rentals), [rentals]);
  const section13UiState = useMemo(
    () =>
      evaluateSection13sexUiState({
        dealUnits: numberOfUnits,
        portfolioUnits: portfolioUnitCount,
        isManuallyEligible: isSection13Eligible,
      }),
    [numberOfUnits, portfolioUnitCount, isSection13Eligible]
  );

  // WhatsApp Copy Toast State
  const [copiedDealId, setCopiedDealId] = useState<string | null>(null);
  const [copiedCalc, setCopiedCalc] = useState(false);

  // Status Filter
  const [selectedDeal, setSelectedDeal] = useState<OpportunityDeal | null>(null);

  // Real-time Built-in Equity calculation
  const calculatedBuiltInEquity = useMemo(() => {
    return computeBuiltInEquity(openMarketValue, purchasePrice);
  }, [openMarketValue, purchasePrice]);

  // Real-time Amenity Scorecard calculation
  const calculatedAmenityScorecard = useMemo(() => {
    return computeAmenityScore({
      schools: schoolsDistance,
      policeStation: policeDistance,
      medicalClinic: clinicDistance,
      shoppingMall: mallDistance,
    });
  }, [schoolsDistance, policeDistance, clinicDistance, mallDistance]);

  // Real-time calculation
  const calculatedCosts = useMemo(() => {
    return computeAcquisitionCosts(purchasePrice, loanToValue, {
      customTransferDuty: overrideTax ? customTransferDuty : (isVatInclusiveDeveloperSale ? 0 : undefined),
      customConveyancing: overrideLegal ? customConveyancing : undefined,
      isVatInclusiveDeveloperSale,
      bondAmountZAR: Math.max(0, purchasePrice - depositZAR),
    });
  }, [purchasePrice, loanToValue, depositZAR, overrideTax, customTransferDuty, overrideLegal, customConveyancing, isVatInclusiveDeveloperSale]);

  const defaultAgentCommission = investorProfile?.defaultAgentCommissionPercent ?? 5.0;
  const effectiveExitCommissionPercent = useMemo(() => {
    return calculateEffectiveExitCommission(defaultAgentCommission, vatExemptAgent);
  }, [defaultAgentCommission, vatExemptAgent]);

  const isSection13StrategyAllowed =
    strategy !== 'Flip' && !(strategy === 'Development' && developmentExitMode === 'Build-to-Sell');

  useEffect(() => {
    if (!isSection13StrategyAllowed && isSection13Eligible) {
      setIsSection13Eligible(false);
    }
  }, [isSection13StrategyAllowed, isSection13Eligible]);

  const calculatedMetrics = useMemo(() => {
    return calculateDealMetrics({
      strategy,
      purchasePrice,
      openMarketValueZAR: openMarketValue,
      numberOfUnits,
      floorAreaSqm,
      isVatInclusiveDeveloperSale,
      customTransferDutyZAR: overrideTax ? customTransferDuty : undefined,
      tenantPlacementFeePercent,
      annualSpvAdminAuditFeeZAR,
      refinanceLtvPercent,
      estimatedRehabCost: rehabCost,
      monthlyRentalEstimate: monthlyRent,
      monthlyLevies: propertyType === 'Freehold House' ? 0 : monthlyLevies,
      monthlyRatesTaxes: monthlyRates,
      annualInsurance: propertyType === 'Freehold House' ? annualInsurance : 0,
      managementFeePercent: managementFee,
      agencyVatApplicable,
      vacancyRatePercent: vacancyRate,
      targetExitPrice,
      explicitFiveYearExitPriceZAR: strategy === 'Rental' && isFiveYearExitOverridden && targetExitPrice > 0 ? targetExitPrice : undefined,
      holdingPeriodMonths,
      loanToValuePercent: loanToValue,
      depositZAR,
      bondLTV: loanToValue,
      interestRatePercent: interestRate,
      interestRateMargin,
      vatExemptAgent,
      defaultAgentCommissionPercent: defaultAgentCommission,
      loanTermYears,
      annualCapitalGrowthPercent: annualCapitalGrowth,
      annualRentalEscalationPercent: annualRentalEscalation,
      annualExpenseInflationPercent: annualExpenseInflation,
      extraMonthlyPaymentZAR: extraMonthlyPayment,
      costs: calculatedCosts,
      recomputeBondRegFromDeposit: true,
      auctioneerCommissionZAR: auctioneerCommission,
      municipalArrearsZAR: municipalArrears,
      exitCommissionPercent: effectiveExitCommissionPercent,
      bondCancellationFeeZAR: bondCancellationFee,
      defaultBondCancellationFeeZAR: investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR,
      earlyTerminationNoticeGiven,
      earlyTerminationPenaltyZAR: earlyTerminationPenalty,
      monthlyMaintenanceReserveZAR: monthlyMaintenanceReserve,
      monthlyPrepaidVendingFeeZAR: monthlyPrepaidVendingFee,
      monthlyCommunalServicesZAR: monthlyCommunalServices,
      occupantRisk,
      developmentType,
      isVatRegisteredDeveloper,
      developmentExitMode,
      unitsRetainedCount,
      hardCostPerSqmZAR,
      contingencyPercent,
      softCostAllowancePercent,
      useCustomSoftCosts,
      softCosts,
      preApprovalMonths,
      constructionMonths,
      monthlyPreApprovalBurnZAR,
      monthlyConstructionBurnZAR,
      seniorDebtLtcPercent,
      sCurveUtilizationPercent,
      preSalesHurdlePercent,
    });
  }, [
    purchasePrice,
    openMarketValue,
    numberOfUnits,
    floorAreaSqm,
    isVatInclusiveDeveloperSale,
    overrideTax,
    customTransferDuty,
    tenantPlacementFeePercent,
    annualSpvAdminAuditFeeZAR,
    refinanceLtvPercent,
    rehabCost,
    monthlyRent,
    monthlyLevies,
    monthlyRates,
    annualInsurance,
    managementFee,
    agencyVatApplicable,
    monthlyMaintenanceReserve,
    monthlyPrepaidVendingFee,
    monthlyCommunalServices,
    vacancyRate,
    propertyType,
    targetExitPrice,
    strategy,
    isFiveYearExitOverridden,
    holdingPeriodMonths,
    loanToValue,
    depositZAR,
    interestRate,
    interestRateMargin,
    vatExemptAgent,
    defaultAgentCommission,
    effectiveExitCommissionPercent,
    loanTermYears,
    annualCapitalGrowth,
    annualRentalEscalation,
    annualExpenseInflation,
    calculatedCosts,
    auctioneerCommission,
    municipalArrears,
    extraMonthlyPayment,
    occupantRisk,
    bondCancellationFee,
    earlyTerminationNoticeGiven,
    earlyTerminationPenalty,
    investorProfile?.defaultBondCancellationFeeZAR,
    developmentType,
    isVatRegisteredDeveloper,
    developmentExitMode,
    unitsRetainedCount,
    hardCostPerSqmZAR,
    contingencyPercent,
    softCostAllowancePercent,
    useCustomSoftCosts,
    softCosts,
    preApprovalMonths,
    constructionMonths,
    monthlyPreApprovalBurnZAR,
    monthlyConstructionBurnZAR,
    seniorDebtLtcPercent,
    sCurveUtilizationPercent,
    preSalesHurdlePercent,
  ]);

  // Day-1 Capital Required vs Liquid Capital Reserve comparison
  const activeCapitalRequired =
    strategy === 'Development'
      ? calculatedMetrics.devEquityRequiredZAR
      : calculatedMetrics.initialCapitalRequired;
  const reserveDelta = liquidCapitalReserve - activeCapitalRequired;
  const isReserveSufficient = reserveDelta >= 0;

  // Rate-Shock Sensitivity Scenarios (Rental & BRRRR: use post-refi loan in BRRRR mode)
  const effectiveRateShockBond =
    strategy === 'BRRRR' ? calculatedMetrics.brrrrRefinanceLoanZAR : calculatedMetrics.bondAmount;
  const rateShockScenarios = useMemo(() => {
    if (strategy === 'Flip' || strategy === 'Development' || effectiveRateShockBond <= 0) return [];
    return calculateRateShockScenarios({
      monthlyNoi: calculatedMetrics.monthlyNOI,
      bondAmount: effectiveRateShockBond,
      baseRatePercent: interestRate,
      loanTermYears: bondTermYears,
      minDscr: investorProfile?.minDscr ?? 1.2,
    });
  }, [strategy, calculatedMetrics.monthlyNOI, effectiveRateShockBond, interestRate, bondTermYears, investorProfile?.minDscr]);

  // Development Senior Facility SARB Rate-Shock & +2 Month Delay Scenarios
  // Use Development BTR NOI inputs directly (never hidden single-property levies/rates/insurance)
  const developmentRateShockScenarios = useMemo(() => {
    if (strategy !== 'Development' || calculatedMetrics.devSeniorFacilityLimitZAR <= 0) return [];
    const devBtrGrossRent =
      calculatedMetrics.devRetainedMonthlyRentZAR > 0
        ? calculatedMetrics.devRetainedMonthlyRentZAR
        : monthlyRent;
    const devBtrVacancyLoss = (devBtrGrossRent * Math.max(0, vacancyRate)) / 100;
    const devBtrVatMult = agencyVatApplicable ? 1.15 : 1.0;
    const devBtrMgmtFee =
      (devBtrGrossRent * Math.max(0, managementFee)) / 100 * devBtrVatMult;
    const devBtrPlacementFee =
      (devBtrGrossRent * Math.max(0, tenantPlacementFeePercent || 0)) / 100 * devBtrVatMult;
    const devBtrSpvAdmin = Math.max(0, annualSpvAdminAuditFeeZAR || 0) / 12;
    const devBtrMonthlyNoi = Math.round(
      devBtrGrossRent - devBtrVacancyLoss - devBtrMgmtFee - devBtrPlacementFee - devBtrSpvAdmin
    );
    return calculateDevelopmentRateShockScenarios({
      seniorDebtZAR: calculatedMetrics.devSeniorFacilityLimitZAR,
      sCurveUtilizationPercent,
      baseRatePercent: interestRate,
      preApprovalMonths,
      constructionMonths,
      monthlyPreApprovalBurnZAR,
      monthlyConstructionBurnZAR,
      baseNonCarryingTdcZAR:
        calculatedMetrics.devTdcZAR - calculatedMetrics.devTotalCarryingCostZAR,
      netRealizableGdvPlusInputVatZAR:
        calculatedMetrics.devNetRealizableGdvZAR + calculatedMetrics.devClaimableInputVatZAR,
      exitMode: developmentExitMode,
      monthlyNoi: devBtrMonthlyNoi,
      loanTermYears: bondTermYears,
      minDscr: investorProfile?.minDscr ?? 1.2,
    });
  }, [
    strategy,
    calculatedMetrics.devSeniorFacilityLimitZAR,
    calculatedMetrics.devTdcZAR,
    calculatedMetrics.devTotalCarryingCostZAR,
    calculatedMetrics.devNetRealizableGdvZAR,
    calculatedMetrics.devClaimableInputVatZAR,
    calculatedMetrics.devRetainedMonthlyRentZAR,
    monthlyRent,
    vacancyRate,
    managementFee,
    agencyVatApplicable,
    tenantPlacementFeePercent,
    annualSpvAdminAuditFeeZAR,
    sCurveUtilizationPercent,
    interestRate,
    preApprovalMonths,
    constructionMonths,
    monthlyPreApprovalBurnZAR,
    monthlyConstructionBurnZAR,
    developmentExitMode,
    bondTermYears,
    investorProfile?.minDscr,
  ]);

  // Section 13sex Tax Incentive Engine
  const calculatedSection13 = useMemo(() => {
    return calculateSection13sex(purchasePrice, section13TaxRate, isSection13Eligible);
  }, [purchasePrice, section13TaxRate, isSection13Eligible]);

  // Long-Term Wealth & Cashflow Projections Engine (BRRRR uses post-refi loan & ARV)
  const calculatedProjections = useMemo(() => {
    const isBrrrrMode = strategy === 'BRRRR';
    const brrrrArv =
      targetExitPrice > 0
        ? targetExitPrice
        : openMarketValue > 0
        ? openMarketValue
        : purchasePrice;
    const brrrrLoan = calculatedMetrics.brrrrRefinanceLoanZAR;
    const projectionPrincipalBase = isBrrrrMode ? Math.max(brrrrArv, brrrrLoan) : purchasePrice;
    const projectionDeposit = isBrrrrMode
      ? Math.max(0, projectionPrincipalBase - brrrrLoan)
      : depositZAR;

    return generateLongTermProjection({
      purchasePrice: projectionPrincipalBase,
      openMarketValueZAR: isBrrrrMode ? brrrrArv : openMarketValue,
      depositZAR: projectionDeposit,
      bondLTV: isBrrrrMode ? undefined : loanToValue,
      loanToValuePercent: isBrrrrMode ? undefined : loanToValue,
      interestRatePercent: interestRate,
      loanTermYears: bondTermYears,
      bondTermYears,
      annualCapitalGrowthPercent: annualCapitalGrowth,
      annualRentalEscalationPercent: annualRentalEscalation,
      annualExpenseInflationPercent: annualExpenseInflation,
      monthlyRentalEstimate: monthlyRent,
      monthlyLevies: propertyType === 'Freehold House' ? 0 : monthlyLevies,
      monthlyRatesTaxes: monthlyRates,
      annualInsurance: propertyType === 'Freehold House' ? annualInsurance : 0,
      managementFeePercent: managementFee,
      agencyVatApplicable,
      vacancyRatePercent: vacancyRate,
      monthlyCommunalServicesZAR: monthlyCommunalServices,
      monthlyMaintenanceReserveZAR: monthlyMaintenanceReserve,
      monthlyPrepaidVendingFeeZAR: monthlyPrepaidVendingFee,
      tenantPlacementFeePercent,
      annualSpvAdminAuditFeeZAR,
      extraMonthlyPaymentZAR: extraMonthlyPayment,
    });
  }, [
    strategy,
    targetExitPrice,
    calculatedMetrics.brrrrRefinanceLoanZAR,
    purchasePrice,
    openMarketValue,
    depositZAR,
    loanToValue,
    interestRate,
    bondTermYears,
    extraMonthlyPayment,
    annualCapitalGrowth,
    annualRentalEscalation,
    annualExpenseInflation,
    monthlyRent,
    monthlyLevies,
    monthlyRates,
    annualInsurance,
    managementFee,
    agencyVatApplicable,
    monthlyCommunalServices,
    monthlyMaintenanceReserve,
    monthlyPrepaidVendingFee,
    tenantPlacementFeePercent,
    annualSpvAdminAuditFeeZAR,
    vacancyRate,
    propertyType,
  ]);

  // Comparative Paydown & BRRRR Refinance Acceleration Impact
  const paydownImpact = useMemo(() => {
    const effectivePaydownPrincipal =
      strategy === 'BRRRR' ? calculatedMetrics.brrrrRefinanceLoanZAR : calculatedMetrics.bondAmount;
    if (strategy === 'Flip' || extraMonthlyPayment <= 0 || effectivePaydownPrincipal <= 0) return null;
    const effectiveStartVal =
      strategy === 'BRRRR'
        ? (targetExitPrice > 0 ? targetExitPrice : (openMarketValue > 0 ? openMarketValue : purchasePrice))
        : (openMarketValue > 0 ? openMarketValue : purchasePrice);
    return calculatePaydownImpact({
      principal: effectivePaydownPrincipal,
      annualRatePercent: interestRate,
      termYears: bondTermYears,
      extraMonthlyPaymentZAR: extraMonthlyPayment,
      startPropertyValue: effectiveStartVal,
      annualGrowthPercent: annualCapitalGrowth,
      refinanceLtvPercent,
    });
  }, [
    strategy,
    targetExitPrice,
    calculatedMetrics.brrrrRefinanceLoanZAR,
    extraMonthlyPayment,
    calculatedMetrics.bondAmount,
    interestRate,
    bondTermYears,
    openMarketValue,
    purchasePrice,
    annualCapitalGrowth,
    refinanceLtvPercent,
  ]);

  // Holding reserve estimation for Flip MAO solver (non-bond expenses; holding bond interest is solved closed-form on bid)
  const flipHoldingReserve = useMemo(() => {
    const leviesClean = propertyType === 'Freehold House' ? 0 : monthlyLevies;
    const insuranceClean = propertyType === 'Freehold House' ? Math.round(annualInsurance / 12) : 0;
    const holdingMonths = holdingPeriodMonths > 0 ? holdingPeriodMonths : 6;
    return (leviesClean + monthlyRates + insuranceClean) * holdingMonths;
  }, [propertyType, monthlyLevies, monthlyRates, annualInsurance, holdingPeriodMonths]);

  const computedFlipMao = useMemo(() => {
    return calculateFlipMao({
      targetExitPrice: maoTargetExitPrice,
      desiredRoiPercent: maoDesiredRoi,
      rehabCost,
      holdingCost: flipHoldingReserve,
      holdingPeriodMonths,
      estimatedAcquisitionCostRate: 0.05,
      exitCommissionPercent: effectiveExitCommissionPercent,
      municipalClearanceZAR: municipalArrears,
      bondCancellationFeeZAR: bondCancellationFee,
      defaultBondCancellationFeeZAR: investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR,
      earlyTerminationNoticeGiven,
      earlyPenaltyZAR: earlyTerminationPenalty,
      occupantRisk,
      monthlyRates,
      monthlyLevies: propertyType === 'Freehold House' ? 0 : monthlyLevies,
      bondLtvPercent: loanToValue,
      interestRatePercent: interestRate,
      bondInterestRatePercent: interestRate,
      roiBasis: 'cashInvested',
      includeHoldingBondInterest: true,
      source,
      sheriffVatRegistered,
      privateAuctionCommissionPercent,
      manualAuctionCommissionZAR: isAuctionCommissionManual ? auctioneerCommission : undefined,
    });
  }, [
    maoTargetExitPrice,
    maoDesiredRoi,
    rehabCost,
    flipHoldingReserve,
    holdingPeriodMonths,
    effectiveExitCommissionPercent,
    municipalArrears,
    bondCancellationFee,
    earlyTerminationNoticeGiven,
    earlyTerminationPenalty,
    investorProfile?.defaultBondCancellationFeeZAR,
    occupantRisk,
    propertyType,
    monthlyLevies,
    monthlyRates,
    loanToValue,
    interestRate,
    source,
    sheriffVatRegistered,
    privateAuctionCommissionPercent,
    isAuctionCommissionManual,
    auctioneerCommission,
  ]);

  const computedRentalMao = useMemo(() => {
    return calculateRentalMao({
      monthlyRent,
      vacancyRatePercent: vacancyRate,
      managementFeePercent: managementFee,
      agencyVatApplicable,
      monthlyLevies: propertyType === 'Freehold House' ? 0 : monthlyLevies,
      monthlyRates,
      annualInsurance: propertyType === 'Freehold House' ? annualInsurance : 0,
      monthlyMaintenanceReserve,
      monthlyPrepaidVendingFee,
      monthlyCommunalServicesZAR: monthlyCommunalServices,
      tenantPlacementFeePercent,
      annualSpvAdminAuditFeeZAR,
      rehabCost,
      estimatedAcquisitionCostRate: 0.05,
      targetNetYieldPercent: maoTargetYield,
      occupantRisk,
      bondLtvPercent: loanToValue,
      bondInterestRatePercent: interestRate,
      source,
      sheriffVatRegistered,
      privateAuctionCommissionPercent,
      manualAuctionCommissionZAR: isAuctionCommissionManual ? auctioneerCommission : undefined,
      municipalClearanceZAR: municipalArrears,
    });
  }, [
    monthlyRent,
    vacancyRate,
    managementFee,
    agencyVatApplicable,
    propertyType,
    monthlyLevies,
    monthlyRates,
    annualInsurance,
    monthlyMaintenanceReserve,
    monthlyPrepaidVendingFee,
    monthlyCommunalServices,
    tenantPlacementFeePercent,
    annualSpvAdminAuditFeeZAR,
    rehabCost,
    maoTargetYield,
    occupantRisk,
    loanToValue,
    interestRate,
    source,
    sheriffVatRegistered,
    privateAuctionCommissionPercent,
    isAuctionCommissionManual,
    auctioneerCommission,
    municipalArrears,
  ]);

  const sheriffCommissionBreakdown = useMemo(
    () => calculateSheriffCommissionZAR(purchasePrice, sheriffVatRegistered),
    [purchasePrice, sheriffVatRegistered]
  );

  const totalAuctionOutlaysZAR = useMemo(
    () => (auctioneerCommission || 0) + (municipalArrears || 0),
    [auctioneerCommission, municipalArrears]
  );

  const activeMaoBid =
    strategy === 'Flip'
      ? computedFlipMao.maxAllowableBid
      : strategy === 'Rental' || strategy === 'BRRRR'
      ? computedRentalMao.maxAllowablePrice
      : 0;

  const parsedQuickAnchorRent =
    quickAnchorRentInput.trim() === '' ? 0 : Number(quickAnchorRentInput);
  const parsedQuickAnchorYield =
    quickAnchorYieldInput.trim() === '' ? 0 : Number(quickAnchorYieldInput);

  const computedQuickGrossAnchor = useMemo(() => {
    return calculateGrossYieldAnchorBid({
      monthlyGrossRentZAR: parsedQuickAnchorRent,
      targetGrossYieldPercent: parsedQuickAnchorYield,
      stressTestedMaoZAR: activeMaoBid > 0 ? activeMaoBid : null,
    });
  }, [parsedQuickAnchorRent, parsedQuickAnchorYield, activeMaoBid]);

  const effectiveReservePriceZAR = isNoReserveAuction ? 0 : auctionReservePrice ?? 0;

  const targetBidHeadroom = useMemo(
    () =>
      calculateAuctionBidHeadroom({
        openMarketValueZAR: openMarketValue,
        reservePriceZAR: effectiveReservePriceZAR,
        maxBidZAR: purchasePrice,
        isNoReserve: isNoReserveAuction,
      }),
    [openMarketValue, effectiveReservePriceZAR, purchasePrice, isNoReserveAuction]
  );

  const maoBidHeadroom = useMemo(
    () =>
      activeMaoBid > 0
        ? calculateAuctionBidHeadroom({
            openMarketValueZAR: openMarketValue,
            reservePriceZAR: effectiveReservePriceZAR,
            maxBidZAR: activeMaoBid,
            isNoReserve: isNoReserveAuction,
          })
        : null,
    [openMarketValue, effectiveReservePriceZAR, activeMaoBid, isNoReserveAuction]
  );

  const handleToggleMaoSolver = () => {
    if (!showMaoSolver) {
      setQuickAnchorRentInput(monthlyRent > 0 ? String(monthlyRent) : '');
      setQuickAnchorYieldInput(String(getDefaultQuickGrossYieldPercent(isDistressedSource)));
      setShowMaoSolver(true);
    } else {
      setShowMaoSolver(false);
    }
  };

  const handleApplyMaoBid = (bidAmount: number) => {
    if (bidAmount <= 0) return;
    trackPrivacySafeEvent('mao_solver_applied', { strategy: maoSolverMode });
    handlePurchasePriceChange(bidAmount);
    setShowMaoSolver(false);
  };

  const handleApplyQuickAnchorBid = () => {
    const { grossAnchorBidZAR } = computedQuickGrossAnchor;
    if (grossAnchorBidZAR <= 0) return;
    trackPrivacySafeEvent('mao_solver_applied', { strategy: 'QuickAnchor' });
    handlePurchasePriceChange(grossAnchorBidZAR);
    if (Number.isFinite(parsedQuickAnchorRent) && parsedQuickAnchorRent > 0) {
      setMonthlyRent(parsedQuickAnchorRent);
      updateAnalyzerDraft({ monthlyRent: parsedQuickAnchorRent });
    }
    setShowMaoSolver(false);
  };

  // Deterministic 3-Strategy Verdict & Deal-Repair Prescription Engine
  const dealMetricsParams = useMemo(() => ({
    strategy,
    purchasePrice,
    openMarketValueZAR: openMarketValue,
    numberOfUnits,
    floorAreaSqm,
    isVatInclusiveDeveloperSale,
    customTransferDutyZAR: overrideTax ? customTransferDuty : undefined,
    tenantPlacementFeePercent,
    annualSpvAdminAuditFeeZAR,
    refinanceLtvPercent,
    estimatedRehabCost: rehabCost,
    monthlyRentalEstimate: monthlyRent,
    monthlyLevies: propertyType === 'Freehold House' ? 0 : monthlyLevies,
    monthlyRatesTaxes: monthlyRates,
    annualInsurance: propertyType === 'Freehold House' ? annualInsurance : 0,
    managementFeePercent: managementFee,
    agencyVatApplicable,
    vacancyRatePercent: vacancyRate,
    targetExitPrice,
    explicitFiveYearExitPriceZAR: strategy === 'Rental' && isFiveYearExitOverridden && targetExitPrice > 0 ? targetExitPrice : undefined,
    holdingPeriodMonths,
    loanToValuePercent: loanToValue,
    depositZAR,
    bondLTV: loanToValue,
    interestRatePercent: interestRate,
    interestRateMargin,
    vatExemptAgent,
    defaultAgentCommissionPercent: defaultAgentCommission,
    loanTermYears,
    annualCapitalGrowthPercent: annualCapitalGrowth,
    annualRentalEscalationPercent: annualRentalEscalation,
    annualExpenseInflationPercent: annualExpenseInflation,
    extraMonthlyPaymentZAR: extraMonthlyPayment,
    costs: calculatedCosts,
    recomputeBondRegFromDeposit: true,
    auctioneerCommissionZAR: auctioneerCommission,
    municipalArrearsZAR: municipalArrears,
    exitCommissionPercent: effectiveExitCommissionPercent,
    bondCancellationFeeZAR: bondCancellationFee,
    defaultBondCancellationFeeZAR: investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR,
    earlyTerminationNoticeGiven,
    earlyTerminationPenaltyZAR: earlyTerminationPenalty,
    monthlyMaintenanceReserveZAR: monthlyMaintenanceReserve,
    monthlyPrepaidVendingFeeZAR: monthlyPrepaidVendingFee,
    monthlyCommunalServicesZAR: monthlyCommunalServices,
    occupantRisk,
    developmentType,
    isVatRegisteredDeveloper,
    developmentExitMode,
    unitsRetainedCount,
    hardCostPerSqmZAR,
    contingencyPercent,
    softCostAllowancePercent,
    useCustomSoftCosts,
    softCosts,
    preApprovalMonths,
    constructionMonths,
    monthlyPreApprovalBurnZAR,
    monthlyConstructionBurnZAR,
    seniorDebtLtcPercent,
    sCurveUtilizationPercent,
    preSalesHurdlePercent,
  }), [
    strategy,
    purchasePrice,
    openMarketValue,
    numberOfUnits,
    floorAreaSqm,
    isVatInclusiveDeveloperSale,
    overrideTax,
    customTransferDuty,
    tenantPlacementFeePercent,
    annualSpvAdminAuditFeeZAR,
    refinanceLtvPercent,
    rehabCost,
    monthlyRent,
    propertyType,
    monthlyLevies,
    monthlyRates,
    annualInsurance,
    managementFee,
    agencyVatApplicable,
    vacancyRate,
    targetExitPrice,
    isFiveYearExitOverridden,
    holdingPeriodMonths,
    loanToValue,
    depositZAR,
    interestRate,
    interestRateMargin,
    vatExemptAgent,
    defaultAgentCommission,
    loanTermYears,
    annualCapitalGrowth,
    annualRentalEscalation,
    annualExpenseInflation,
    extraMonthlyPayment,
    calculatedCosts,
    auctioneerCommission,
    municipalArrears,
    effectiveExitCommissionPercent,
    bondCancellationFee,
    investorProfile?.defaultBondCancellationFeeZAR,
    earlyTerminationNoticeGiven,
    earlyTerminationPenalty,
    monthlyMaintenanceReserve,
    monthlyPrepaidVendingFee,
    monthlyCommunalServices,
    occupantRisk,
    developmentType,
    isVatRegisteredDeveloper,
    developmentExitMode,
    unitsRetainedCount,
    hardCostPerSqmZAR,
    contingencyPercent,
    softCostAllowancePercent,
    useCustomSoftCosts,
    softCosts,
    preApprovalMonths,
    constructionMonths,
    monthlyPreApprovalBurnZAR,
    monthlyConstructionBurnZAR,
    seniorDebtLtcPercent,
    sCurveUtilizationPercent,
    preSalesHurdlePercent,
  ]);

  const profileWithWarChest = useMemo(
    () => ({
      ...investorProfile,
      liquidCapitalReserveZAR: liquidCapitalReserve,
    }),
    [investorProfile, liquidCapitalReserve]
  );

  const [stressRepairEnabled, setStressRepairEnabled] = useState(false);
  const [lastRepairSnapshot, setLastRepairSnapshot] = useState<{
    label: string;
    purchasePrice: number;
    depositZAR: number;
    loanToValue: number;
    monthlyRent: number;
    targetExitPrice: number;
    rehabCost: number;
    hardCostPerSqmZAR: number;
    seniorDebtLtcPercent: number;
    loanTermYears: number;
    bondTermYears: number;
    numberOfUnits: number;
    floorAreaSqm: number;
    strategy: DealStrategy;
  } | null>(null);

  const strategyMatrix = useMemo(
    () => evaluateThreeStrategyMatrix(dealMetricsParams, profileWithWarChest, city),
    [dealMetricsParams, profileWithWarChest, city]
  );

  const repairPrescription = useMemo(
    () =>
      solveDealRepairLevers(dealMetricsParams, profileWithWarChest, strategy, city, {
        precomputedMatrix: strategyMatrix,
        stressBufferBps: stressRepairEnabled ? 100 : 0,
      }),
    [dealMetricsParams, profileWithWarChest, strategy, city, strategyMatrix, stressRepairEnabled]
  );

  const handleApplyNodeBenchmarks = useCallback((benchmarks: EffectiveNodeBenchmarks) => {
    const valBasis = openMarketValue > 0 ? openMarketValue : purchasePrice;
    const estRates = valBasis > 0
      ? Math.max(100, Math.round((valBasis * (benchmarks.typicalMonthlyRatesPercentOfVal / 100)) / 50) * 50)
      : monthlyRates;
    setVacancyRate(benchmarks.typicalVacancyPercent);
    setAnnualCapitalGrowth(benchmarks.typicalCapitalGrowthPercent);
    setMonthlyRates(estRates);
    updateAnalyzerDraft({
      vacancyRatePercent: benchmarks.typicalVacancyPercent,
      annualCapitalGrowthPercent: benchmarks.typicalCapitalGrowthPercent,
      monthlyRates: estRates,
    });
    trackPrivacySafeEvent('node_defaults_applied', {
      nodeId: benchmarks.nodeId,
      isOverridden: benchmarks.isOverridden,
      strategy,
    });
    setFeeResetToast(
      `Applied ${city} benchmarks: ${benchmarks.typicalVacancyPercent}% Vacancy, ${benchmarks.typicalCapitalGrowthPercent}% Capital Growth, and R${estRates.toLocaleString('en-ZA')}/mo Rates.`
    );
  }, [openMarketValue, purchasePrice, monthlyRates, city, strategy, updateAnalyzerDraft]);

  const handleApplyRepairLever = (lever: DealRepairLever) => {
    setLastRepairSnapshot({
      label: lever.label,
      purchasePrice,
      depositZAR,
      loanToValue,
      monthlyRent,
      targetExitPrice,
      rehabCost,
      hardCostPerSqmZAR,
      seniorDebtLtcPercent,
      loanTermYears,
      bondTermYears,
      numberOfUnits,
      floorAreaSqm,
      strategy,
    });

    if (lever.id === 'price' && lever.targetPriceZAR !== undefined) {
      handlePurchasePriceChange(lever.targetPriceZAR);
      setFeeResetToast(
        `Applied ${strategy === 'Development' ? 'Max Land Bid' : 'Max Bid'}: ${formatZAR(lever.targetPriceZAR)}`
      );
    } else if (lever.id === 'rent' && lever.targetMonthlyRentZAR !== undefined) {
      setMonthlyRent(lever.targetMonthlyRentZAR);
      updateAnalyzerDraft({ monthlyRent: lever.targetMonthlyRentZAR });
      setFeeResetToast(`Applied Target Monthly Rent: ${formatZAR(lever.targetMonthlyRentZAR)}/mo`);
    } else if (lever.id === 'ltv') {
      if (lever.targetSeniorDebtLtcPercent !== undefined) {
        setSeniorDebtLtcPercent(lever.targetSeniorDebtLtcPercent);
        updateAnalyzerDraft({ seniorDebtLtcPercent: lever.targetSeniorDebtLtcPercent });
        setFeeResetToast(
          `Applied Senior Development Facility: ${lever.targetSeniorDebtLtcPercent}% LTC (TUHF/DFI)`
        );
      } else if (lever.targetLtvPercent !== undefined) {
        handleLTVChange(lever.targetLtvPercent);
        setFeeResetToast(`Applied Optimal Financing: ${lever.targetLtvPercent}% LTV`);
      }
    } else if (lever.id === 'exitPrice' && lever.targetExitPriceZAR !== undefined) {
      setTargetExitPrice(lever.targetExitPriceZAR);
      updateAnalyzerDraft({ targetExitPrice: lever.targetExitPriceZAR });
      setFeeResetToast(`Applied Target Sale Price: ${formatZAR(lever.targetExitPriceZAR)}`);
    } else if (lever.id === 'bondTerm' && lever.targetBondTermYears !== undefined) {
      handleBondTermChange(lever.targetBondTermYears);
      setFeeResetToast(`Extended Bond Term to ${lever.targetBondTermYears} years (R 0 extra cash)`);
    } else if (lever.id === 'capex') {
      if (lever.targetHardCostPerSqmZAR !== undefined) {
        setHardCostPerSqmZAR(lever.targetHardCostPerSqmZAR);
        updateAnalyzerDraft({ hardCostPerSqmZAR: lever.targetHardCostPerSqmZAR });
        setFeeResetToast(
          `Applied Value-Engineered Build Rate: ${formatZAR(lever.targetHardCostPerSqmZAR)}/m²`
        );
      } else if (lever.targetCapexZAR !== undefined) {
        setRehabCost(lever.targetCapexZAR);
        updateAnalyzerDraft({ rehabCost: lever.targetCapexZAR });
        setFeeResetToast(`Applied Capex Budget Cap: ${formatZAR(lever.targetCapexZAR)}`);
      }
    } else if (lever.id === 'strategySwitch' && lever.targetStrategy) {
      handleStrategyChange(lever.targetStrategy);
      setFeeResetToast(`Switched Strategy to ${lever.targetStrategy}`);
    }
  };

  const handleUndoLastRepair = () => {
    if (!lastRepairSnapshot) return;
    const snap = lastRepairSnapshot;
    setPurchasePrice(snap.purchasePrice);
    setDepositZAR(snap.depositZAR);
    setLoanToValue(snap.loanToValue);
    setMonthlyRent(snap.monthlyRent);
    setTargetExitPrice(snap.targetExitPrice);
    setRehabCost(snap.rehabCost);
    setHardCostPerSqmZAR(snap.hardCostPerSqmZAR);
    setSeniorDebtLtcPercent(snap.seniorDebtLtcPercent);
    setLoanTermYears(snap.loanTermYears);
    setBondTermYears(snap.bondTermYears);
    setNumberOfUnits(snap.numberOfUnits);
    setFloorAreaSqm(snap.floorAreaSqm);
    setStrategy(snap.strategy);
    updateAnalyzerDraft({
      purchasePrice: snap.purchasePrice,
      depositZAR: snap.depositZAR,
      loanToValue: snap.loanToValue,
      monthlyRent: snap.monthlyRent,
      targetExitPrice: snap.targetExitPrice,
      rehabCost: snap.rehabCost,
      hardCostPerSqmZAR: snap.hardCostPerSqmZAR,
      seniorDebtLtcPercent: snap.seniorDebtLtcPercent,
      bondTermYears: snap.bondTermYears,
      numberOfUnits: snap.numberOfUnits,
      floorAreaSqm: snap.floorAreaSqm,
      strategy: snap.strategy,
    });
    setLastRepairSnapshot(null);
    setFeeResetToast(`Reverted: ${snap.label}`);
  };

  const activeOverrides = useMemo<Partial<Record<AnalyzerSectionId, { active: boolean; label?: string }>>>(() => {
    return {
      capexRehabStack: {
        active:
          strategy === 'Development'
            ? useCustomSoftCosts || contingencyPercent !== 7.5 || hardCostPerSqmZAR !== (analyzerDraft?.hardCostPerSqmZAR ?? 10_500)
            : rehabCost > 0,
        label:
          strategy === 'Development'
            ? useCustomSoftCosts
              ? 'Custom 8-item soft costs'
              : contingencyPercent !== 7.5
              ? `${contingencyPercent}% contingency`
              : undefined
            : rehabCost > 0
            ? `Capex: ${formatZAR(rehabCost)}`
            : undefined,
      },
      scorecard: {
        active: false,
      },
      holdingExit: {
        active: holdingPeriodMonths !== 6 || vatExemptAgent !== (investorProfile?.vatExemptAgent ?? false),
        label: holdingPeriodMonths !== 6 ? `${holdingPeriodMonths} mos holding` : (vatExemptAgent ? 'VAT-exempt agent' : undefined),
      },
      vacancyAgent: {
        active: vacancyRate !== 6.0 || managementFee !== 8.0 || !agencyVatApplicable,
        label: vacancyRate !== 6.0 ? `${vacancyRate}% vacancy` : (managementFee !== 8.0 ? `${managementFee}% agent fee` : 'VAT-exempt agency'),
      },
      opexReserves: {
        active: strategy !== 'Flip' && (
          monthlyMaintenanceReserve !== 800 ||
          monthlyPrepaidVendingFee !== 150 ||
          monthlyCommunalServices > 0 ||
          tenantPlacementFeePercent > 0 ||
          annualSpvAdminAuditFeeZAR > 0
        ),
        label: 'Non-default OpEx reserves',
      },
      auctionDistressed: {
        active: (auctioneerCommission || 0) > 0 || (municipalArrears || 0) > 0 || isAnyAuction,
        label:
          auctioneerCommission > 0
            ? `${isSheriffAuction ? 'Sheriff fee' : 'Auction fee'}: ${formatZAR(auctioneerCommission)}`
            : municipalArrears > 0
            ? `Municipal arrears: ${formatZAR(municipalArrears)}`
            : isSheriffAuction
            ? 'Sheriff Auction'
            : 'Auction channel',
      },
      pieActRisk: {
        active: occupantRisk.occupancyStatus === 'unlawful_occupant' || (calculatedMetrics.totalOccupantCostZAR ?? 0) > 0,
        label: occupantRisk.occupancyStatus === 'unlawful_occupant' ? `Unlawful occupants (${formatZAR(calculatedMetrics.totalOccupantCostZAR ?? 0)})` : undefined,
      },
      mortgageEngine: {
        active: interestRateMargin !== 0,
        label: interestRateMargin !== 0 ? `Rate margin: ${interestRateMargin > 0 ? '+' : ''}${interestRateMargin}%` : undefined,
      },
      longTermProjections: {
        active: extraMonthlyPayment > 0 || annualCapitalGrowth !== 5.0 || annualRentalEscalation !== 6.0 || annualExpenseInflation !== 6.0,
        label: extraMonthlyPayment > 0 ? `+${formatZAR(extraMonthlyPayment)}/mo extra bond` : 'Non-default growth/escalation',
      },
      stressTaxOverrides: {
        active: overrideTax || overrideLegal || isSection13Eligible,
        label: isSection13Eligible ? 'Sec 13sex active' : (overrideTax ? 'Custom transfer duty' : 'Custom legal fee'),
      },
    };
  }, [
    holdingPeriodMonths,
    vatExemptAgent,
    investorProfile?.vatExemptAgent,
    vacancyRate,
    managementFee,
    agencyVatApplicable,
    strategy,
    monthlyMaintenanceReserve,
    monthlyPrepaidVendingFee,
    monthlyCommunalServices,
    tenantPlacementFeePercent,
    annualSpvAdminAuditFeeZAR,
    auctioneerCommission,
    municipalArrears,
    isAnyAuction,
    isSheriffAuction,
    occupantRisk.occupancyStatus,
    calculatedMetrics.totalOccupantCostZAR,
    interestRateMargin,
    extraMonthlyPayment,
    annualCapitalGrowth,
    annualRentalEscalation,
    annualExpenseInflation,
    overrideTax,
    overrideLegal,
    isSection13Eligible,
  ]);

  const handleCopyCurrentCalcWhatsApp = () => {
    const isScheme = propertyType === 'Sectional Title Apartment' || propertyType === 'Townhouse / Cluster';
    const finalAgmDate = isScheme && agmDate ? agmDate : undefined;
    const finalLevies = propertyType === 'Freehold House' ? 0 : monthlyLevies;
    const finalInsurance = propertyType === 'Freehold House' ? annualInsurance : 0;
    const monthlyInsurance = Math.round(finalInsurance / 12);

    const monthlyHolding = (finalLevies || 0) + (monthlyRates || 0) + monthlyInsurance + (calculatedMetrics.monthlyBondPayment || 0) + 1500;

    const tempDeal: OpportunityDeal = {
      id: 'current-calc',
      title: title || (city ? `${city} Investment Opportunity` : `${province} Investment Opportunity`),
      address: address || (city ? `${city} Metro Corridor` : `${province} Property`),
      city,
      province,
      source,
      propertyType,
      strategy,
      agmDate: finalAgmDate,
      openMarketValueZAR: openMarketValue,
      purchasePrice,
      builtInEquityZAR: calculatedBuiltInEquity.builtInEquityZAR,
      builtInEquityPercent: calculatedBuiltInEquity.builtInEquityPercent,
      amenityScorecard: calculatedAmenityScorecard,
      estimatedRehabCost: rehabCost,
      monthlyRentalEstimate: monthlyRent,
      monthlyLevies: finalLevies,
      monthlyRatesTaxes: monthlyRates,
      annualInsurance: finalInsurance,
      monthlyCommunalServicesZAR: monthlyCommunalServices,
      numberOfUnits,
      floorAreaSqm,
      isVatInclusiveDeveloperSale,
      tenantPlacementFeePercent,
      annualSpvAdminAuditFeeZAR,
      refinanceLtvPercent,
      managementFeePercent: managementFee,
      agencyVatApplicable,
      vacancyRatePercent: vacancyRate,
      targetExitPrice,
      exitCommissionPercent: effectiveExitCommissionPercent,
      vatExemptAgent,
      holdingPeriodMonths,
      monthlyBondPaymentZAR: calculatedMetrics.monthlyBondPayment,
      monthlyOtherHoldingCostZAR: occupantRisk?.monthlySiteSecurityZAR ?? 0,
      monthlyHoldingCostZAR: calculatedMetrics.monthlyHoldingBurnZAR,
      bondCancellationFeeZAR: bondCancellationFee,
      earlyTerminationNoticeGiven,
      earlyTerminationPenaltyZAR: earlyTerminationPenalty,
      developmentType,
      isVatRegisteredDeveloper,
      developmentExitMode,
      unitsRetainedCount,
      hardCostPerSqmZAR,
      contingencyPercent,
      softCostAllowancePercent,
      useCustomSoftCosts,
      softCosts,
      preApprovalMonths,
      constructionMonths,
      monthlyPreApprovalBurnZAR,
      monthlyConstructionBurnZAR,
      seniorDebtLtcPercent,
      sCurveUtilizationPercent,
      preSalesHurdlePercent,
      projectedDevTdcZAR: calculatedMetrics.devTdcZAR,
      projectedDevGdvZAR: calculatedMetrics.devGdvInclVatZAR,
      projectedDevNetProfitZAR: calculatedMetrics.devNetProfitBeforeTaxZAR,
      projectedDevPocPercent: calculatedMetrics.devPocPercent,
      loanToValuePercent: loanToValue,
      bondLTV: loanToValue,
      depositZAR,
      interestRatePercent: interestRate,
      loanTermYears: bondTermYears,
      bondTermYears,
      annualCapitalGrowthPercent: annualCapitalGrowth,
      annualRentalEscalationPercent: annualRentalEscalation,
      annualExpenseInflationPercent: annualExpenseInflation,
      extraMonthlyPaymentZAR: extraMonthlyPayment,
      costs: calculatedCosts,
      auctioneerCommissionZAR: auctioneerCommission,
      municipalArrearsZAR: municipalArrears,
      auctionReservePriceZAR: isAnyAuction && !isNoReserveAuction ? auctionReservePrice : undefined,
      isNoReserveAuction: isAnyAuction ? isNoReserveAuction : undefined,
      sheriffVatRegistered: isSheriffAuction ? sheriffVatRegistered : undefined,
      privateAuctionCommissionPercent: isPrivateAuction ? privateAuctionCommissionPercent : undefined,
      useUnknownArrearsBuffer: isDistressedSource ? useUnknownArrearsBuffer : undefined,
      sheriffOffice: isAnyAuction && sheriffOffice.trim() ? sheriffOffice.trim() : undefined,
      auctionDate: isAnyAuction && auctionDate ? auctionDate : undefined,
      auctionRegistrationFeeZAR: isAnyAuction ? auctionRegistrationFee : undefined,
      grossYield: calculatedMetrics.grossYield,
      capRate: calculatedMetrics.capRate,
      netRoi: calculatedMetrics.netRoi,
      monthlyCashFlow: calculatedMetrics.monthlyCashFlow,
      initialCapitalRequired: calculatedMetrics.initialCapitalRequired,
      projectedFlipNetProfit: calculatedMetrics.projectedFlipNetProfit,
      projectedFlipRoi: calculatedMetrics.projectedFlipRoi,
      status: 'Screening',
      section13sex: isSection13Eligible ? calculatedSection13 : undefined,
      occupantRisk: {
        ...occupantRisk,
        totalEvictionCarryingCostZAR: calculatedMetrics.totalOccupantCostZAR ?? 0,
      },
      createdAt: new Date().toISOString().split('T')[0],
    };

    const text = formatOpportunityForWhatsApp(tempDeal, investorProfile);
    navigator.clipboard.writeText(text);
    setCopiedCalc(true);
    setTimeout(() => setCopiedCalc(false), 2500);
  };

  const handleCopyOpportunityWhatsApp = (deal: OpportunityDeal) => {
    const text = formatOpportunityForWhatsApp(deal, investorProfile);
    navigator.clipboard.writeText(text);
    setCopiedDealId(deal.id);
    setTimeout(() => setCopiedDealId(null), 2500);
  };

  // Active Deal Editing State
  const [editingDealId, setEditingDealId] = useState<string | null>(null);
  const preEditInterestRateRef = useRef<number | null>(null);
  isEditingDealRef.current = editingDealId !== null;

  const restoreFormFromDraft = () => {
    clearStrategySnapshots();
    const draft = usePortfolioStore.getState().analyzerDraft ?? analyzerDraft;
    const nextPropType = draft?.propertyType ?? 'Sectional Title Apartment';
    const nextMargin = draft?.interestRateMargin ?? 0.0;
    const nextPrime = investorProfile?.defaultPrimeRatePercent ?? 10.75;
    const nextDefaultBondCancel = investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR;

    setTitle(draft?.title ?? '');
    setAddress(draft?.address ?? '');
    setCity(draft?.city ?? 'Johannesburg');
    setProvince((draft?.province as Province) ?? 'Gauteng');
    setInvestmentNodeId(
      draft?.investmentNodeId ??
        resolveStrictInvestmentNodeId(draft?.city, draft?.province as Province)
    );
    clearTransientMapsState();
    setSource(draft?.source ?? 'Private Agent');
    setPropertyType(nextPropType);
    setAgmDate(draft?.agmDate ?? '');
    setOpenMarketValue(draft?.openMarketValue ?? 1_450_000);
    setPurchasePrice(draft?.purchasePrice ?? 1_250_000);
    setRehabCost(draft?.rehabCost ?? 30_000);
    setMonthlyRent(draft?.monthlyRent ?? 17_500);
    setMonthlyLevies(nextPropType === 'Freehold House' ? 0 : (draft?.monthlyLevies ?? 1_400));
    setAnnualInsurance(
      draft?.annualInsurance !== undefined
        ? draft.annualInsurance
        : nextPropType === 'Freehold House'
        ? 7_200
        : 0
    );
    setMonthlyRates(draft?.monthlyRates ?? 800);
    setTargetExitPrice(draft?.targetExitPrice ?? 1_650_000);
    setStrategy(draft?.strategy ?? 'Rental');
    setAuctioneerCommission(draft?.auctioneerCommission ?? 0);
    setMunicipalArrears(draft?.municipalArrears ?? 0);
    setAuctionReservePrice(draft?.auctionReservePriceZAR);
    setIsNoReserveAuction(draft?.isNoReserveAuction ?? false);
    setSheriffVatRegistered(draft?.sheriffVatRegistered ?? true);
    setPrivateAuctionCommissionPercent(draft?.privateAuctionCommissionPercent ?? 10);
    setUseUnknownArrearsBuffer(draft?.useUnknownArrearsBuffer ?? false);
    setSheriffOffice(draft?.sheriffOffice ?? '');
    setAuctionDate(draft?.auctionDate ?? '');
    setAuctionRegistrationFee(draft?.auctionRegistrationFeeZAR);
    setNotes(draft?.notes ?? '');
    setIsAuctionCommissionManual(false);
    setLoanToValue(draft?.loanToValue ?? 80);
    setDepositZAR(draft?.depositZAR ?? 250_000);
    setInterestRateMargin(nextMargin);
    setInterestRate(Number((nextPrime + nextMargin).toFixed(2)));
    setHoldingPeriodMonths(draft?.holdingPeriodMonths ?? 6);
    setVatExemptAgent(draft?.vatExemptAgent ?? investorProfile?.vatExemptAgent ?? false);
    setBondCancellationFee(
      draft?.bondCancellationFeeZAR !== undefined && draft?.bondCancellationFeeZAR !== null
        ? draft.bondCancellationFeeZAR
        : nextDefaultBondCancel
    );
    setEarlyTerminationNoticeGiven(draft?.earlyTerminationNoticeGiven ?? true);
    setEarlyTerminationPenalty(draft?.earlyTerminationPenaltyZAR);
    setMonthlyMaintenanceReserve(draft?.monthlyMaintenanceReserveZAR ?? 800);
    setMonthlyPrepaidVendingFee(draft?.monthlyPrepaidVendingFeeZAR ?? 150);
    setMonthlyCommunalServices(draft?.monthlyCommunalServicesZAR ?? 0);
    setNumberOfUnits(draft?.numberOfUnits ?? 1);
    setFloorAreaSqm(draft?.floorAreaSqm ?? 0);
    setIsVatInclusiveDeveloperSale(
      draft?.isVatInclusiveDeveloperSale ?? (draft?.source === 'iGrow Rentals')
    );
    setTenantPlacementFeePercent(draft?.tenantPlacementFeePercent ?? 0);
    setAnnualSpvAdminAuditFeeZAR(draft?.annualSpvAdminAuditFeeZAR ?? 0);
    setRefinanceLtvPercent(draft?.refinanceLtvPercent ?? 75);
    setIsFiveYearExitOverridden(false);
    setOverrideTax(false);
    setCustomTransferDuty(0);
    setOverrideLegal(false);
    setCustomConveyancing(0);
    setAnnualCapitalGrowth(draft?.annualCapitalGrowthPercent ?? 5.0);
    setAnnualRentalEscalation(draft?.annualRentalEscalationPercent ?? 6.0);
    setAnnualExpenseInflation(draft?.annualExpenseInflationPercent ?? 6.0);
    setExtraMonthlyPayment(draft?.extraMonthlyPaymentZAR ?? 0);
    setBondTermYears(draft?.bondTermYears ?? 20);
    setLoanTermYears(draft?.bondTermYears ?? 20);
    setVacancyRate(draft?.vacancyRatePercent ?? 6.0);
    setManagementFee(draft?.managementFeePercent ?? 8.0);
    setAgencyVatApplicable(draft?.agencyVatApplicable ?? true);
    setOccupantRisk(draft?.occupantRisk ?? getOccupantRiskDefaults('vacant'));
    setDevelopmentType(draft?.developmentType ?? 'Subdivision & Cluster');
    setIsVatRegisteredDeveloper(
      draft?.isVatRegisteredDeveloper ?? investorProfile?.defaultVatRegisteredDeveloper ?? true
    );
    setDevelopmentExitMode(draft?.developmentExitMode ?? 'Build-to-Sell');
    setUnitsRetainedCount(draft?.unitsRetainedCount ?? 2);
    setHardCostPerSqmZAR(
      draft?.hardCostPerSqmZAR ?? investorProfile?.defaultHardBuildRatePerSqmZAR ?? 9_800
    );
    setContingencyPercent(draft?.contingencyPercent ?? 7.5);
    setSoftCostAllowancePercent(draft?.softCostAllowancePercent ?? 15.0);
    setUseCustomSoftCosts(draft?.useCustomSoftCosts ?? false);
    if (draft?.softCosts) setSoftCosts(draft.softCosts);
    setPreApprovalMonths(draft?.preApprovalMonths ?? 4);
    setConstructionMonths(draft?.constructionMonths ?? 8);
    setMonthlyPreApprovalBurnZAR(draft?.monthlyPreApprovalBurnZAR ?? 3_500);
    setMonthlyConstructionBurnZAR(draft?.monthlyConstructionBurnZAR ?? 12_500);
    setSeniorDebtLtcPercent(draft?.seniorDebtLtcPercent ?? 65);
    setSCurveUtilizationPercent(draft?.sCurveUtilizationPercent ?? 60);
    setPreSalesHurdlePercent(
      draft?.preSalesHurdlePercent ?? investorProfile?.defaultPreSalesHurdlePercent ?? 40
    );
    setZoningProfile(draft?.zoningProfile);
    setIsSection13Eligible(false);
    setLastRepairSnapshot(null);
  };

  const handleImportBatchDeals = (deals: OpportunityDeal[]) => {
    if (deals.length === 0) return;
    const stats = bulkAddOpportunities(deals);
    setShowBatchScoutModal(false);
    setActiveWorkspaceTab('pipeline');
    const dupNote =
      stats.duplicateCount > 0
        ? ` (${stats.duplicateCount} matching existing title/address)`
        : '';
    setFeeResetToast(`Imported ${stats.addedCount} deal(s) to Deal Pipeline${dupNote}.`);
  };

  const handleAnalyzeBatchDeal = (draftPatch: Partial<AnalyzerDraft>, dealTitle: string) => {
    clearStrategySnapshots();
    if (draftDebounceTimerRef.current) {
      clearTimeout(draftDebounceTimerRef.current);
      draftDebounceTimerRef.current = null;
      pendingDraftUpdatesRef.current = {};
    }
    preEditInterestRateRef.current = null;
    isEditingDealRef.current = false;
    setEditingDealId(null);
    usePortfolioStore.getState().updateAnalyzerDraft(draftPatch);
    if (draftPatch.title !== undefined) setTitle(draftPatch.title);
    if (draftPatch.address !== undefined) setAddress(draftPatch.address);
    if (draftPatch.city !== undefined) setCity(draftPatch.city);
    if (draftPatch.province !== undefined) setProvince(draftPatch.province);
    if (draftPatch.investmentNodeId !== undefined || draftPatch.city !== undefined || draftPatch.province !== undefined) {
      setInvestmentNodeId(
        draftPatch.investmentNodeId ??
          resolveStrictInvestmentNodeId(draftPatch.city ?? city, draftPatch.province ?? province)
      );
    }
    clearTransientMapsState();
    if (draftPatch.source !== undefined) setSource(draftPatch.source);
    if (draftPatch.propertyType !== undefined) setPropertyType(draftPatch.propertyType);
    if (draftPatch.strategy !== undefined) setStrategy(draftPatch.strategy);
    if (draftPatch.openMarketValue !== undefined) setOpenMarketValue(draftPatch.openMarketValue);
    if (draftPatch.purchasePrice !== undefined) setPurchasePrice(draftPatch.purchasePrice);
    if (draftPatch.targetExitPrice !== undefined) setTargetExitPrice(draftPatch.targetExitPrice);
    if (draftPatch.rehabCost !== undefined) setRehabCost(draftPatch.rehabCost);
    if (draftPatch.monthlyRent !== undefined) setMonthlyRent(draftPatch.monthlyRent);
    if (draftPatch.monthlyLevies !== undefined) setMonthlyLevies(draftPatch.monthlyLevies);
    if (draftPatch.monthlyRates !== undefined) setMonthlyRates(draftPatch.monthlyRates);
    if (draftPatch.annualInsurance !== undefined) setAnnualInsurance(draftPatch.annualInsurance);
    if (draftPatch.vacancyRatePercent !== undefined) setVacancyRate(draftPatch.vacancyRatePercent);
    if (draftPatch.loanToValue !== undefined) setLoanToValue(draftPatch.loanToValue);
    if (draftPatch.depositZAR !== undefined) setDepositZAR(draftPatch.depositZAR);
    if (draftPatch.isVatInclusiveDeveloperSale !== undefined) {
      setIsVatInclusiveDeveloperSale(draftPatch.isVatInclusiveDeveloperSale);
    }
    setNumberOfUnits(draftPatch.numberOfUnits ?? 1);
    setFloorAreaSqm(draftPatch.floorAreaSqm ?? 0);
    setHoldingPeriodMonths(draftPatch.holdingPeriodMonths ?? 6);
    setManagementFee(draftPatch.managementFeePercent ?? 8.0);
    setAgencyVatApplicable(draftPatch.agencyVatApplicable ?? true);
    setMonthlyMaintenanceReserve(draftPatch.monthlyMaintenanceReserveZAR ?? 800);
    setMonthlyPrepaidVendingFee(draftPatch.monthlyPrepaidVendingFeeZAR ?? 150);
    setMonthlyCommunalServices(draftPatch.monthlyCommunalServicesZAR ?? 0);
    setTenantPlacementFeePercent(draftPatch.tenantPlacementFeePercent ?? 0);
    setAnnualSpvAdminAuditFeeZAR(draftPatch.annualSpvAdminAuditFeeZAR ?? 0);
    setRefinanceLtvPercent(draftPatch.refinanceLtvPercent ?? 75);
    setExtraMonthlyPayment(draftPatch.extraMonthlyPaymentZAR ?? 0);
    setEarlyTerminationNoticeGiven(draftPatch.earlyTerminationNoticeGiven ?? true);
    setEarlyTerminationPenalty(draftPatch.earlyTerminationPenaltyZAR);
    setBondCancellationFee(draftPatch.bondCancellationFeeZAR);
    setOverrideTax(false);
    setCustomTransferDuty(0);
    setOverrideLegal(false);
    setCustomConveyancing(0);
    setIsSection13Eligible(false);
    setIsFiveYearExitOverridden(false);
    setAgmDate('');
    setOccupantRisk(getOccupantRiskDefaults('vacant'));
    setZoningProfile(undefined);
    setNotes(draftPatch.notes ?? '');
    setAuctioneerCommission(draftPatch.auctioneerCommission ?? 0);
    setMunicipalArrears(draftPatch.municipalArrears ?? 0);
    setUseUnknownArrearsBuffer(draftPatch.useUnknownArrearsBuffer ?? false);
    setAuctionReservePrice(draftPatch.auctionReservePriceZAR);
    setIsNoReserveAuction(draftPatch.isNoReserveAuction ?? false);
    setSheriffVatRegistered(draftPatch.sheriffVatRegistered ?? true);
    setPrivateAuctionCommissionPercent(draftPatch.privateAuctionCommissionPercent ?? 10);
    setSheriffOffice(draftPatch.sheriffOffice ?? '');
    setAuctionDate(draftPatch.auctionDate ?? '');
    setAuctionRegistrationFee(draftPatch.auctionRegistrationFeeZAR);
    setIsAuctionCommissionManual(false);
    setShowBatchScoutModal(false);
    setActiveWorkspaceTab('calculator');
    if (draftPatch.strategy === 'Flip' || draftPatch.strategy === 'BRRRR') {
      setIsHoldingOpen(true);
    } else {
      setIsHoldingOpen(false);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setFeeResetToast(`Loaded "${dealTitle}" into Deal Calculator (not yet saved to Pipeline).`);
  };

  const handleEditDeal = (deal: OpportunityDeal) => {
    clearStrategySnapshots();
    if (draftDebounceTimerRef.current) {
      clearTimeout(draftDebounceTimerRef.current);
      draftDebounceTimerRef.current = null;
      if (Object.keys(pendingDraftUpdatesRef.current).length > 0) {
        usePortfolioStore.getState().updateAnalyzerDraft(pendingDraftUpdatesRef.current as any);
        pendingDraftUpdatesRef.current = {};
      }
    }
    if (!editingDealId) {
      preEditInterestRateRef.current = interestRate;
    }
    isEditingDealRef.current = true;
    setEditingDealId(deal.id);
    setTitle(deal.title);
    setAddress(deal.address || '');
    setCity(deal.city);
    setProvince(deal.province as any);
    setInvestmentNodeId(
      deal.investmentNodeId ?? resolveStrictInvestmentNodeId(deal.city, deal.province)
    );
    clearTransientMapsState();
    setSource(deal.source);
    setPropertyType(deal.propertyType || 'Sectional Title Apartment');
    setAgmDate(deal.agmDate || '');
    setOpenMarketValue(deal.openMarketValueZAR ?? Math.round(deal.purchasePrice * 1.2));
    setPurchasePrice(deal.purchasePrice);
    setRehabCost(deal.estimatedRehabCost || 0);
    setMonthlyRent(deal.monthlyRentalEstimate);
    setMonthlyLevies(deal.propertyType === 'Freehold House' ? 0 : deal.monthlyLevies);
    setAnnualInsurance(deal.propertyType === 'Freehold House' ? (deal.annualInsurance ?? 7_200) : 0);
    setMonthlyRates(deal.monthlyRatesTaxes);
    setTargetExitPrice(deal.targetExitPrice || 0);
    setAuctioneerCommission(deal.auctioneerCommissionZAR || 0);
    setMunicipalArrears(deal.municipalArrearsZAR || 0);
    const loadedSheriffVat = deal.sheriffVatRegistered ?? true;
    const loadedPrivatePct = deal.privateAuctionCommissionPercent ?? 10;
    setAuctionReservePrice(deal.auctionReservePriceZAR);
    setIsNoReserveAuction(deal.isNoReserveAuction ?? false);
    setSheriffVatRegistered(loadedSheriffVat);
    setPrivateAuctionCommissionPercent(loadedPrivatePct);
    setUseUnknownArrearsBuffer(deal.useUnknownArrearsBuffer ?? false);
    setSheriffOffice(deal.sheriffOffice ?? '');
    setAuctionDate(deal.auctionDate ?? '');
    setAuctionRegistrationFee(deal.auctionRegistrationFeeZAR);
    setNotes(deal.notes ?? '');
    if (deal.source === 'Sheriff Auction') {
      const expected = calculateSheriffCommissionZAR(deal.purchasePrice, loadedSheriffVat).total;
      const actual = deal.auctioneerCommissionZAR ?? 0;
      setIsAuctionCommissionManual(actual > 0 && Math.abs(actual - expected) > 1);
    } else if (deal.source === 'High-Street Auction') {
      const expected = calculatePrivateAuctionCommissionZAR(deal.purchasePrice, loadedPrivatePct, true).total;
      const actual = deal.auctioneerCommissionZAR ?? 0;
      setIsAuctionCommissionManual(actual > 0 && Math.abs(actual - expected) > 1);
    } else {
      setIsAuctionCommissionManual(false);
    }
    setStrategy(deal.strategy ?? 'Rental');
    setVacancyRate(deal.vacancyRatePercent ?? 5.0);
    setManagementFee(deal.managementFeePercent ?? 8.0);
    setAgencyVatApplicable(deal.agencyVatApplicable !== false);
    setHoldingPeriodMonths(deal.holdingPeriodMonths ?? 6);
    setInterestRateMargin(deal.interestRateMargin ?? 0.0);
    setVatExemptAgent(deal.vatExemptAgent ?? (investorProfile?.vatExemptAgent ?? false));
    setBondCancellationFee(
      deal.bondCancellationFeeZAR !== undefined && deal.bondCancellationFeeZAR !== null
        ? deal.bondCancellationFeeZAR
        : undefined
    );
    setEarlyTerminationNoticeGiven(deal.earlyTerminationNoticeGiven ?? true);
    setEarlyTerminationPenalty(deal.earlyTerminationPenaltyZAR);
    setMonthlyMaintenanceReserve(deal.monthlyMaintenanceReserveZAR ?? 0);
    setMonthlyPrepaidVendingFee(deal.monthlyPrepaidVendingFeeZAR ?? 0);
    setMonthlyCommunalServices(deal.monthlyCommunalServicesZAR ?? 0);
    setNumberOfUnits(deal.numberOfUnits ?? 1);
    setFloorAreaSqm(deal.floorAreaSqm ?? 0);
    const isDevSale = deal.isVatInclusiveDeveloperSale ?? (deal.source === 'iGrow Rentals');
    setIsVatInclusiveDeveloperSale(isDevSale);
    setTenantPlacementFeePercent(deal.tenantPlacementFeePercent ?? 0);
    setAnnualSpvAdminAuditFeeZAR(deal.annualSpvAdminAuditFeeZAR ?? 0);
    setRefinanceLtvPercent(deal.refinanceLtvPercent ?? 75);
    setIsFiveYearExitOverridden(false);
    const hasCustomDuty = deal.customTransferDuty !== undefined && (!isDevSale || deal.customTransferDuty > 0);
    setOverrideTax(hasCustomDuty);
    setCustomTransferDuty(hasCustomDuty ? (deal.customTransferDuty ?? 0) : 0);
    const hasCustomLegal = deal.customConveyancing !== undefined;
    setOverrideLegal(hasCustomLegal);
    setCustomConveyancing(hasCustomLegal ? (deal.customConveyancing ?? 0) : 0);
    const effectiveLtv = deal.bondLTV !== undefined ? deal.bondLTV : (deal.loanToValuePercent ?? 100);
    setLoanToValue(effectiveLtv);
    const effectiveDep = deal.depositZAR !== undefined ? deal.depositZAR : Math.max(0, Math.round(deal.purchasePrice * (1 - effectiveLtv / 100)));
    setDepositZAR(effectiveDep);
    setInterestRate(deal.interestRatePercent);
    setLoanTermYears(deal.bondTermYears ?? deal.loanTermYears);
    setBondTermYears(deal.bondTermYears ?? deal.loanTermYears ?? 20);
    setAnnualCapitalGrowth(deal.annualCapitalGrowthPercent ?? 5.0);
    setAnnualRentalEscalation(deal.annualRentalEscalationPercent ?? 6.0);
    setAnnualExpenseInflation(deal.annualExpenseInflationPercent ?? 6.0);
    setExtraMonthlyPayment(deal.extraMonthlyPaymentZAR ?? 0);
    setIsSection13Eligible(!!deal.section13sex);
    setSection13TaxRate(deal.section13sex?.taxRatePercent || 27);
    if (deal.amenityScorecard) {
      setSchoolsDistance(deal.amenityScorecard.schools);
      setPoliceDistance(deal.amenityScorecard.policeStation);
      setClinicDistance(deal.amenityScorecard.medicalClinic);
      setMallDistance(deal.amenityScorecard.shoppingMall);
    }
    setOccupantRisk(deal.occupantRisk ?? getOccupantRiskDefaults('vacant'));
    setDevelopmentType(deal.developmentType ?? 'Subdivision & Cluster');
    setIsVatRegisteredDeveloper(deal.isVatRegisteredDeveloper ?? true);
    setDevelopmentExitMode(deal.developmentExitMode ?? 'Build-to-Sell');
    setUnitsRetainedCount(deal.unitsRetainedCount ?? 2);
    setHardCostPerSqmZAR(deal.hardCostPerSqmZAR ?? 9_800);
    setContingencyPercent(deal.contingencyPercent ?? 7.5);
    setSoftCostAllowancePercent(deal.softCostAllowancePercent ?? 15.0);
    setUseCustomSoftCosts(Boolean(deal.useCustomSoftCosts));
    setSoftCosts(
      deal.softCosts ??
        buildDefaultSoftCostsFromAllowance(
          (deal.floorAreaSqm || 390) * (deal.hardCostPerSqmZAR ?? 9_800),
          deal.softCostAllowancePercent ?? 15.0
        )
    );
    setPreApprovalMonths(deal.preApprovalMonths ?? 4);
    setConstructionMonths(deal.constructionMonths ?? (deal.holdingPeriodMonths || 8));
    setMonthlyPreApprovalBurnZAR(deal.monthlyPreApprovalBurnZAR ?? 3_500);
    setMonthlyConstructionBurnZAR(deal.monthlyConstructionBurnZAR ?? 12_500);
    setSeniorDebtLtcPercent(deal.seniorDebtLtcPercent ?? 65);
    setSCurveUtilizationPercent(deal.sCurveUtilizationPercent ?? 60);
    setPreSalesHurdlePercent(deal.preSalesHurdlePercent ?? investorProfile?.defaultPreSalesHurdlePercent ?? 40);
    setZoningProfile(deal.zoningProfile ? structuredClone(deal.zoningProfile) : undefined);
    setLastRepairSnapshot(null);
    setActiveWorkspaceTab('calculator');
    if (deal.strategy === 'Flip' || deal.strategy === 'BRRRR' || deal.strategy === 'Development') {
      setIsHoldingOpen(true);
    } else {
      setIsHoldingOpen(false);
    }
    if (deal.interestRateMargin || deal.section13sex || hasCustomDuty || hasCustomLegal) {
      setIsStressAndTaxOpen(true);
    }
    if (
      (deal.monthlyMaintenanceReserveZAR !== undefined && deal.monthlyMaintenanceReserveZAR !== 800) ||
      (deal.tenantPlacementFeePercent && deal.tenantPlacementFeePercent > 0) ||
      (deal.annualSpvAdminAuditFeeZAR && deal.annualSpvAdminAuditFeeZAR > 0)
    ) {
      setIsOpExReservesOpen(true);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    const restoredRate = preEditInterestRateRef.current;
    preEditInterestRateRef.current = null;
    isEditingDealRef.current = false;
    setEditingDealId(null);
    restoreFormFromDraft();
    if (restoredRate !== null && Number.isFinite(restoredRate)) {
      setInterestRate(restoredRate);
    }
  };

  const handleSaveOpportunity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) {
      setFeeResetToast('Please enter a property or deal name.');
      return;
    }

    const finalLevies = propertyType === 'Freehold House' ? 0 : monthlyLevies;
    const finalInsurance = propertyType === 'Freehold House' ? annualInsurance : 0;
    const monthlyInsurance = Math.round(finalInsurance / 12);
    const isScheme = propertyType === 'Sectional Title Apartment' || propertyType === 'Townhouse / Cluster';
    const finalAgmDate = isScheme && agmDate ? agmDate : undefined;

    if (editingDealId) {
      updateOpportunity(editingDealId, {
        title,
        address: address || (city ? `${city} Asset` : `${province} Asset`),
        city,
        province,
        investmentNodeId: investmentNodeId ?? resolveStrictInvestmentNodeId(city, province),
        source,
        propertyType,
        strategy,
        agmDate: finalAgmDate,
        openMarketValueZAR: openMarketValue,
        purchasePrice,
        builtInEquityZAR: calculatedBuiltInEquity.builtInEquityZAR,
        builtInEquityPercent: calculatedBuiltInEquity.builtInEquityPercent,
        amenityScorecard: calculatedAmenityScorecard,
        estimatedRehabCost: rehabCost,
        monthlyRentalEstimate: monthlyRent,
        monthlyLevies: finalLevies,
        annualInsurance: finalInsurance,
        monthlyRatesTaxes: monthlyRates,
        vacancyRatePercent: vacancyRate,
        managementFeePercent: managementFee,
        agencyVatApplicable,
        numberOfUnits,
        floorAreaSqm,
        isVatInclusiveDeveloperSale,
        tenantPlacementFeePercent,
        annualSpvAdminAuditFeeZAR,
        refinanceLtvPercent,
        targetExitPrice,
        holdingPeriodMonths,
        exitCommissionPercent: effectiveExitCommissionPercent,
        vatExemptAgent,
        bondCancellationFeeZAR: bondCancellationFee,
        earlyTerminationNoticeGiven,
        earlyTerminationPenaltyZAR: earlyTerminationPenalty,
        interestRateMargin,
        monthlyBondPaymentZAR: calculatedMetrics.monthlyBondPayment,
        monthlyOtherHoldingCostZAR: (monthlyMaintenanceReserve || 0) + (monthlyPrepaidVendingFee || 0) + (monthlyCommunalServices || 0),
        monthlyMaintenanceReserveZAR: monthlyMaintenanceReserve,
        monthlyPrepaidVendingFeeZAR: monthlyPrepaidVendingFee,
        monthlyCommunalServicesZAR: monthlyCommunalServices || undefined,
        monthlyHoldingCostZAR: (finalLevies || 0) + (monthlyRates || 0) + monthlyInsurance + (calculatedMetrics.monthlyBondPayment || 0) + (monthlyMaintenanceReserve || 0) + (monthlyPrepaidVendingFee || 0) + (monthlyCommunalServices || 0),
        auctioneerCommissionZAR: auctioneerCommission,
        municipalArrearsZAR: municipalArrears,
        auctionReservePriceZAR: isAnyAuction && !isNoReserveAuction ? auctionReservePrice : undefined,
        isNoReserveAuction: isAnyAuction ? isNoReserveAuction : undefined,
        sheriffVatRegistered: isSheriffAuction ? sheriffVatRegistered : undefined,
        privateAuctionCommissionPercent: isPrivateAuction ? privateAuctionCommissionPercent : undefined,
        useUnknownArrearsBuffer: isDistressedSource ? useUnknownArrearsBuffer : undefined,
        sheriffOffice: isAnyAuction && sheriffOffice.trim() ? sheriffOffice.trim() : undefined,
        auctionDate: isAnyAuction && auctionDate ? auctionDate : undefined,
        auctionRegistrationFeeZAR: isAnyAuction ? auctionRegistrationFee : undefined,
        notes: notes.trim() ? notes.trim() : undefined,
        loanToValuePercent: loanToValue,
        bondLTV: loanToValue,
        depositZAR,
        interestRatePercent: interestRate,
        loanTermYears: bondTermYears,
        bondTermYears,
        annualCapitalGrowthPercent: annualCapitalGrowth,
        annualRentalEscalationPercent: annualRentalEscalation,
        annualExpenseInflationPercent: annualExpenseInflation,
        extraMonthlyPaymentZAR: extraMonthlyPayment > 0 ? extraMonthlyPayment : undefined,
        customTransferDuty: overrideTax ? customTransferDuty : (isVatInclusiveDeveloperSale ? 0 : undefined),
        customConveyancing: overrideLegal ? customConveyancing : undefined,
        costs: calculatedCosts,
        section13sex: isSection13Eligible ? calculatedSection13 : undefined,
        occupantRisk: {
          ...occupantRisk,
          totalEvictionCarryingCostZAR: calculatedMetrics.totalOccupantCostZAR ?? 0,
        },
        grossYield: calculatedMetrics.grossYield,
        capRate: calculatedMetrics.capRate,
        netRoi: calculatedMetrics.netRoi,
        monthlyCashFlow: calculatedMetrics.monthlyCashFlow,
        initialCapitalRequired:
          strategy === 'Development'
            ? calculatedMetrics.devEquityRequiredZAR
            : calculatedMetrics.initialCapitalRequired,
        projectedFlipNetProfit:
          strategy === 'Development'
            ? calculatedMetrics.devNetProfitBeforeTaxZAR
            : calculatedMetrics.projectedFlipNetProfit,
        projectedFlipRoi:
          strategy === 'Development'
            ? calculatedMetrics.devPocPercent
            : calculatedMetrics.projectedFlipRoi,
        developmentType: strategy === 'Development' ? developmentType : undefined,
        isVatRegisteredDeveloper: strategy === 'Development' ? isVatRegisteredDeveloper : undefined,
        developmentExitMode: strategy === 'Development' ? developmentExitMode : undefined,
        unitsRetainedCount: strategy === 'Development' ? unitsRetainedCount : undefined,
        hardCostPerSqmZAR: strategy === 'Development' ? hardCostPerSqmZAR : undefined,
        contingencyPercent: strategy === 'Development' ? contingencyPercent : undefined,
        softCostAllowancePercent: strategy === 'Development' ? softCostAllowancePercent : undefined,
        useCustomSoftCosts: strategy === 'Development' ? useCustomSoftCosts : undefined,
        softCosts: strategy === 'Development' ? calculatedMetrics.devSoftCostsBreakdown : undefined,
        preApprovalMonths: strategy === 'Development' ? preApprovalMonths : undefined,
        constructionMonths: strategy === 'Development' ? constructionMonths : undefined,
        monthlyPreApprovalBurnZAR: strategy === 'Development' ? monthlyPreApprovalBurnZAR : undefined,
        monthlyConstructionBurnZAR: strategy === 'Development' ? monthlyConstructionBurnZAR : undefined,
        seniorDebtLtcPercent: strategy === 'Development' ? seniorDebtLtcPercent : undefined,
        sCurveUtilizationPercent: strategy === 'Development' ? sCurveUtilizationPercent : undefined,
        preSalesHurdlePercent: strategy === 'Development' ? preSalesHurdlePercent : undefined,
        projectedDevTdcZAR: strategy === 'Development' ? calculatedMetrics.devTdcZAR : undefined,
        projectedDevGdvZAR: strategy === 'Development' ? calculatedMetrics.devGdvInclVatZAR : undefined,
        projectedDevNetProfitZAR: strategy === 'Development' ? calculatedMetrics.devNetProfitBeforeTaxZAR : undefined,
        projectedDevPocPercent: strategy === 'Development' ? calculatedMetrics.devPocPercent : undefined,
        zoningProfile: zoningProfile ? structuredClone(zoningProfile) : undefined,
      });
      trackPrivacySafeEvent('deal_saved_to_pipeline', {
        strategy,
        meetsBuyBox: Boolean(repairPrescription.meetsBuyBox),
      });
      setFeeResetToast(`Deal "${title}" updated with new metrics!`);
      preEditInterestRateRef.current = null;
      isEditingDealRef.current = false;
      setEditingDealId(null);
      restoreFormFromDraft();
      return;
    }

    const newDeal: OpportunityDeal = {
      id: `opp-${Date.now()}`,
      title,
      address: address || (city ? `${city} Asset` : `${province} Asset`),
      city,
      province,
      investmentNodeId: investmentNodeId ?? resolveStrictInvestmentNodeId(city, province),
      source,
      propertyType,
      strategy,
      agmDate: finalAgmDate,
      openMarketValueZAR: openMarketValue,
      purchasePrice,
      builtInEquityZAR: calculatedBuiltInEquity.builtInEquityZAR,
      builtInEquityPercent: calculatedBuiltInEquity.builtInEquityPercent,
      amenityScorecard: calculatedAmenityScorecard,
      estimatedRehabCost: rehabCost,
      monthlyRentalEstimate: monthlyRent,
      monthlyLevies: finalLevies,
      monthlyRatesTaxes: monthlyRates,
      annualInsurance: finalInsurance,
      managementFeePercent: managementFee,
      agencyVatApplicable,
      vacancyRatePercent: vacancyRate,
      numberOfUnits,
      floorAreaSqm,
      isVatInclusiveDeveloperSale,
      tenantPlacementFeePercent,
      annualSpvAdminAuditFeeZAR,
      refinanceLtvPercent,
      targetExitPrice,
      exitCommissionPercent: effectiveExitCommissionPercent,
      vatExemptAgent,
      bondCancellationFeeZAR: bondCancellationFee,
      earlyTerminationNoticeGiven,
      earlyTerminationPenaltyZAR: earlyTerminationPenalty,
      interestRateMargin,
      holdingPeriodMonths,
      monthlyBondPaymentZAR: calculatedMetrics.monthlyBondPayment,
      monthlyOtherHoldingCostZAR: (monthlyMaintenanceReserve || 0) + (monthlyPrepaidVendingFee || 0) + (monthlyCommunalServices || 0),
      monthlyMaintenanceReserveZAR: monthlyMaintenanceReserve,
      monthlyPrepaidVendingFeeZAR: monthlyPrepaidVendingFee,
      monthlyCommunalServicesZAR: monthlyCommunalServices || undefined,
      monthlyHoldingCostZAR: (finalLevies || 0) + (monthlyRates || 0) + monthlyInsurance + (calculatedMetrics.monthlyBondPayment || 0) + (monthlyMaintenanceReserve || 0) + (monthlyPrepaidVendingFee || 0) + (monthlyCommunalServices || 0),
      auctioneerCommissionZAR: auctioneerCommission,
      municipalArrearsZAR: municipalArrears,
      auctionReservePriceZAR: isAnyAuction && !isNoReserveAuction ? auctionReservePrice : undefined,
      isNoReserveAuction: isAnyAuction ? isNoReserveAuction : undefined,
      sheriffVatRegistered: isSheriffAuction ? sheriffVatRegistered : undefined,
      privateAuctionCommissionPercent: isPrivateAuction ? privateAuctionCommissionPercent : undefined,
      useUnknownArrearsBuffer: isDistressedSource ? useUnknownArrearsBuffer : undefined,
      sheriffOffice: isAnyAuction && sheriffOffice.trim() ? sheriffOffice.trim() : undefined,
      auctionDate: isAnyAuction && auctionDate ? auctionDate : undefined,
      auctionRegistrationFeeZAR: isAnyAuction ? auctionRegistrationFee : undefined,
      notes: notes.trim() ? notes.trim() : undefined,
      loanToValuePercent: loanToValue,
      bondLTV: loanToValue,
      depositZAR,
      interestRatePercent: interestRate,
      loanTermYears: bondTermYears,
      bondTermYears,
      annualCapitalGrowthPercent: annualCapitalGrowth,
      annualRentalEscalationPercent: annualRentalEscalation,
      annualExpenseInflationPercent: annualExpenseInflation,
      extraMonthlyPaymentZAR: extraMonthlyPayment > 0 ? extraMonthlyPayment : undefined,
      customTransferDuty: overrideTax ? customTransferDuty : (isVatInclusiveDeveloperSale ? 0 : undefined),
      customConveyancing: overrideLegal ? customConveyancing : undefined,
      costs: calculatedCosts,
      section13sex: isSection13Eligible ? calculatedSection13 : undefined,
      occupantRisk: {
        ...occupantRisk,
        totalEvictionCarryingCostZAR: calculatedMetrics.totalOccupantCostZAR ?? 0,
      },
      grossYield: calculatedMetrics.grossYield,
      capRate: calculatedMetrics.capRate,
      netRoi: calculatedMetrics.netRoi,
      monthlyCashFlow: calculatedMetrics.monthlyCashFlow,
      initialCapitalRequired:
        strategy === 'Development'
          ? calculatedMetrics.devEquityRequiredZAR
          : calculatedMetrics.initialCapitalRequired,
      projectedFlipNetProfit:
        strategy === 'Development'
          ? calculatedMetrics.devNetProfitBeforeTaxZAR
          : calculatedMetrics.projectedFlipNetProfit,
      projectedFlipRoi:
        strategy === 'Development'
          ? calculatedMetrics.devPocPercent
          : calculatedMetrics.projectedFlipRoi,
      developmentType: strategy === 'Development' ? developmentType : undefined,
      isVatRegisteredDeveloper: strategy === 'Development' ? isVatRegisteredDeveloper : undefined,
      developmentExitMode: strategy === 'Development' ? developmentExitMode : undefined,
      unitsRetainedCount: strategy === 'Development' ? unitsRetainedCount : undefined,
      hardCostPerSqmZAR: strategy === 'Development' ? hardCostPerSqmZAR : undefined,
      contingencyPercent: strategy === 'Development' ? contingencyPercent : undefined,
      softCostAllowancePercent: strategy === 'Development' ? softCostAllowancePercent : undefined,
      useCustomSoftCosts: strategy === 'Development' ? useCustomSoftCosts : undefined,
      softCosts: strategy === 'Development' ? calculatedMetrics.devSoftCostsBreakdown : undefined,
      preApprovalMonths: strategy === 'Development' ? preApprovalMonths : undefined,
      constructionMonths: strategy === 'Development' ? constructionMonths : undefined,
      monthlyPreApprovalBurnZAR: strategy === 'Development' ? monthlyPreApprovalBurnZAR : undefined,
      monthlyConstructionBurnZAR: strategy === 'Development' ? monthlyConstructionBurnZAR : undefined,
      seniorDebtLtcPercent: strategy === 'Development' ? seniorDebtLtcPercent : undefined,
      sCurveUtilizationPercent: strategy === 'Development' ? sCurveUtilizationPercent : undefined,
      preSalesHurdlePercent: strategy === 'Development' ? preSalesHurdlePercent : undefined,
      projectedDevTdcZAR: strategy === 'Development' ? calculatedMetrics.devTdcZAR : undefined,
      projectedDevGdvZAR: strategy === 'Development' ? calculatedMetrics.devGdvInclVatZAR : undefined,
      projectedDevNetProfitZAR: strategy === 'Development' ? calculatedMetrics.devNetProfitBeforeTaxZAR : undefined,
      projectedDevPocPercent: strategy === 'Development' ? calculatedMetrics.devPocPercent : undefined,
      zoningProfile: zoningProfile ? structuredClone(zoningProfile) : undefined,
      status: 'Screening',
      createdAt: new Date().toISOString().split('T')[0],
    };

    addOpportunity(newDeal);
    trackPrivacySafeEvent('deal_saved_to_pipeline', {
      strategy,
      meetsBuyBox: Boolean(repairPrescription.meetsBuyBox),
    });
    setExtraMonthlyPayment(0);
    setTitle('');
    setAddress('');
    setCity(analyzerDraft?.city ?? 'Johannesburg');
    setProvince(analyzerDraft?.province ?? 'Gauteng');
    setInvestmentNodeId(
      analyzerDraft?.investmentNodeId ??
        resolveStrictInvestmentNodeId(analyzerDraft?.city, analyzerDraft?.province)
    );
    clearTransientMapsState();
    setPropertyType(analyzerDraft?.propertyType ?? 'Sectional Title Apartment');
    setAgmDate(analyzerDraft?.agmDate ?? '');
    setAnnualInsurance(0);
    setAuctioneerCommission(0);
    setMunicipalArrears(0);
    setAuctionReservePrice(undefined);
    setIsNoReserveAuction(false);
    setSheriffVatRegistered(true);
    setPrivateAuctionCommissionPercent(10);
    setUseUnknownArrearsBuffer(false);
    setSheriffOffice('');
    setAuctionDate('');
    setAuctionRegistrationFee(undefined);
    setNotes('');
    setIsAuctionCommissionManual(false);
    setLoanToValue(analyzerDraft?.loanToValue ?? 80);
    setDepositZAR(analyzerDraft?.depositZAR ?? 250_000);
    setVatExemptAgent(investorProfile?.vatExemptAgent ?? false);
    setMonthlyMaintenanceReserve(analyzerDraft?.monthlyMaintenanceReserveZAR ?? 800);
    setMonthlyPrepaidVendingFee(analyzerDraft?.monthlyPrepaidVendingFeeZAR ?? 150);
    setMonthlyCommunalServices(analyzerDraft?.monthlyCommunalServicesZAR ?? 0);
    setNumberOfUnits(analyzerDraft?.numberOfUnits ?? 1);
    setFloorAreaSqm(analyzerDraft?.floorAreaSqm ?? 0);
    setIsVatInclusiveDeveloperSale(analyzerDraft?.isVatInclusiveDeveloperSale ?? false);
    setTenantPlacementFeePercent(analyzerDraft?.tenantPlacementFeePercent ?? 0);
    setAnnualSpvAdminAuditFeeZAR(analyzerDraft?.annualSpvAdminAuditFeeZAR ?? 0);
    setRefinanceLtvPercent(analyzerDraft?.refinanceLtvPercent ?? 75);
    setIsFiveYearExitOverridden(false);
    setOverrideTax(false);
    setCustomTransferDuty(0);
    setOverrideLegal(false);
    setCustomConveyancing(0);
    setVacancyRate(analyzerDraft?.vacancyRatePercent ?? 6.0);
    setManagementFee(analyzerDraft?.managementFeePercent ?? 8.0);
    setAgencyVatApplicable(analyzerDraft?.agencyVatApplicable ?? true);
    setOccupantRisk(getOccupantRiskDefaults('vacant'));
    clearStrategySnapshots();
    setFeeResetToast(`Deal "${title}" added to Deal Pipeline!`);
  };

  // Pipeline Triage computed filter sets
  const activeDeals = useMemo(
    () => opportunities.filter((d) => d.status === 'Screening' || d.status === 'Offer Submitted' || d.status === 'Due Diligence'),
    [opportunities]
  );
  const passedDeals = useMemo(() => opportunities.filter((d) => d.status === 'Passed'), [opportunities]);
  const promotedDeals = useMemo(
    () => opportunities.filter((d) => d.status === 'Promoted to Flip' || d.status === 'Promoted to Rental' || d.status === 'Promoted to Development'),
    [opportunities]
  );
  const displayedOpportunities = useMemo(() => {
    const base = pipelineFilter === 'passed' ? passedDeals : (showPromoted ? [...activeDeals, ...promotedDeals] : activeDeals);
    const regionFiltered =
      regionFilter === 'all'
        ? base
        : base.filter((deal) => {
            const node = findInvestmentNode(deal.city);
            if (node) return node.regionGroupId === regionFilter;
            if (regionFilter === 'gauteng_jhb' || regionFilter === 'gauteng_tshwane') return deal.province === 'Gauteng';
            if (regionFilter === 'western_cape') return deal.province === 'Western Cape';
            if (regionFilter === 'kzn') return deal.province === 'KwaZulu-Natal';
            if (regionFilter === 'coastal_emerging') return ['Eastern Cape', 'Free State', 'Limpopo'].includes(deal.province);
            return false;
          });

    const q = pipelineSearchQuery.trim().toLowerCase();
    if (!q) return regionFiltered;

    return regionFiltered.filter((deal) =>
      [
        deal.title,
        deal.address,
        deal.city,
        deal.province,
        deal.source,
        deal.strategy,
        deal.status,
        deal.propertyType,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [pipelineFilter, activeDeals, passedDeals, promotedDeals, showPromoted, regionFilter, pipelineSearchQuery]);

  const renderModularSection = (sectionId: AnalyzerSectionId) => {
    switch (sectionId) {
      case 'capexRehabStack':
        if (strategy === 'Development') {
          return (
            <div key="capexRehabStack" data-section-id="capexRehabStack" className="p-4 sm:p-5 rounded-xl bg-white border border-slate-200 space-y-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-slate-100 text-slate-600 rounded-lg">
                    <HardHat className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Build Budget, Timeline &amp; Exit Plan
                    </h4>
                    <span className="text-[10px] text-slate-500">
                      Hard build rate/m², SPLUMA Sec 42 bulk &amp; pro fees, 2-stage timeline burn, and unit exit allocation
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 tabular-nums">
                    Hard Build: {formatZAR(calculatedMetrics.devHardBuildCostZAR)}
                  </span>
                  <span className="font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 tabular-nums">
                    Soft &amp; Bulk: {formatZAR(calculatedMetrics.devSoftCostsZAR)}
                  </span>
                  <span
                    className="font-bold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-300 tabular-nums"
                    title="Total Development Cost (TDC)"
                  >
                    Total Build Cost: {formatZAR(calculatedMetrics.devTdcZAR)}
                  </span>
                </div>
              </div>

              {/* Row 1: Hard Cost/m², Contingency %, Soft & Bulk %, Est. Monthly Rent */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Hard Construction Cost per m² */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Hard Build Rate (ZAR / m²) *
                    </label>
                    <span className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded tabular-nums">
                      {formatZAR(calculatedMetrics.devHardBuildCostZAR)}
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                    <input
                      type="number"
                      name="hardCostPerSqmZAR"
                      autoComplete="off"
                      min="0"
                      step="100"
                      value={hardCostPerSqmZAR}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setHardCostPerSqmZAR(val);
                        updateAnalyzerDraft({ hardCostPerSqmZAR: val });
                      }}
                      className="w-full text-xs pl-7 pr-10 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500 font-semibold text-slate-900 bg-white"
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] text-slate-400 font-bold">/m²</span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">
                    SA benchmark: R 8 500–R 12 500/m² ({floorAreaSqm || 320} m² bulk).
                  </p>
                </div>

                {/* 2. Construction Contingency (%) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Build Contingency (%)
                    </label>
                    <span className="text-[10px] font-bold text-slate-700 bg-white border border-slate-200 px-1.5 py-0.5 rounded tabular-nums">
                      +{formatZAR(calculatedMetrics.devContingencyZAR)}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      name="contingencyPercent"
                      autoComplete="off"
                      min="0"
                      max="25"
                      step="0.5"
                      value={contingencyPercent}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setContingencyPercent(val);
                        updateAnalyzerDraft({ contingencyPercent: val });
                      }}
                      className="w-full text-xs px-3 pr-7 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500 font-semibold text-slate-900 bg-white"
                    />
                    <span className="absolute right-3 top-2 text-xs text-slate-400 font-bold">%</span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Buffer for geotechnical / BOQ overruns (Default: 7.5%).
                  </p>
                </div>

                {/* 3. Soft Costs & SPLUMA Sec 42 Bulk Allowance (%) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Soft &amp; SPLUMA Bulk (%)
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsSoftCostsDrawerOpen(!isSoftCostsDrawerOpen)}
                      className="text-[10px] font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                    >
                      {isSoftCostsDrawerOpen ? 'Hide 8-Item Breakdown' : '8-Item Override ▾'}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      name="softCostAllowancePercent"
                      autoComplete="off"
                      min="0"
                      max="40"
                      step="0.5"
                      disabled={useCustomSoftCosts}
                      value={softCostAllowancePercent}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setSoftCostAllowancePercent(val);
                        const updatedBreakdown = buildDefaultSoftCostsFromAllowance(
                          calculatedMetrics.devHardBuildCostZAR,
                          val
                        );
                        setSoftCosts(updatedBreakdown);
                        updateAnalyzerDraft({
                          softCostAllowancePercent: val,
                          softCosts: updatedBreakdown,
                        });
                      }}
                      className="w-full text-xs px-3 pr-7 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-indigo-500 font-semibold text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                    />
                    <span className="absolute right-3 top-2 text-xs text-slate-400 font-bold">%</span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">
                    {useCustomSoftCosts
                      ? `Custom 8-item sum: ${formatZAR(calculatedMetrics.devSoftCostsZAR)}`
                      : `${softCostAllowancePercent}% of Hard Build = ${formatZAR(calculatedMetrics.devSoftCostsZAR)}`}
                  </p>
                </div>

                {/* 4. Est. Completed Scheme Gross Monthly Rent */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Est. Scheme Gross Rent (ZAR/mo)
                    </label>
                    <span className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded tabular-nums">
                      YoC: {formatPercent(calculatedMetrics.devYieldOnCostPercent)}
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                    <input
                      type="number"
                      name="monthlyRentZAR"
                      autoComplete="off"
                      min="0"
                      step="500"
                      value={monthlyRent}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setMonthlyRent(val);
                        updateAnalyzerDraft({ monthlyRent: val });
                      }}
                      className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Avg {formatZAR(Math.round(monthlyRent / Math.max(1, numberOfUnits)))}/mo per unit ({numberOfUnits} units).
                  </p>
                </div>
              </div>

              {/* Expandable 8-Item Soft Costs & SPLUMA Sec 42 Bulk Override Drawer */}
              {isSoftCostsDrawerOpen && (
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-3 animate-in fade-in duration-150">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={useCustomSoftCosts}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setUseCustomSoftCosts(checked);
                            if (!checked) {
                              const resetSoft = buildDefaultSoftCostsFromAllowance(
                                calculatedMetrics.devHardBuildCostZAR,
                                softCostAllowancePercent
                              );
                              setSoftCosts(resetSoft);
                              updateAnalyzerDraft({
                                useCustomSoftCosts: false,
                                softCosts: resetSoft,
                              });
                            } else {
                              setSoftCosts(calculatedMetrics.devSoftCostsBreakdown);
                              updateAnalyzerDraft({
                                useCustomSoftCosts: true,
                                softCosts: calculatedMetrics.devSoftCostsBreakdown,
                              });
                            }
                          }}
                          className="w-3.5 h-3.5 rounded text-slate-700 focus:ring-slate-500 cursor-pointer"
                        />
                        <span>Override with Itemized 8-Line Professional Team &amp; SPLUMA Sec 42 Schedule</span>
                      </label>
                    </div>
                    <span className="text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 tabular-nums">
                      Total Soft &amp; Bulk: {formatZAR(calculatedMetrics.devSoftCostsZAR)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {(
                      [
                        { key: 'townPlannerZAR' as const, label: 'Town Planner (SPLUMA)' },
                        { key: 'architectZAR' as const, label: 'Architect & SDP Plans' },
                        { key: 'structuralCivilEngineerZAR' as const, label: 'Structural & Civil Eng.' },
                        { key: 'quantitySurveyorZAR' as const, label: 'Quantity Surveyor (QS)' },
                        { key: 'nhbrcEnrolmentFeeZAR' as const, label: 'NHBRC Enrolment Fee' },
                        { key: 'councilBulkContributionsZAR' as const, label: 'SPLUMA Sec 42 Bulk Cont.' },
                        { key: 'planScrutinyAndSubdivisionFeesZAR' as const, label: 'Council Plan & Subdiv. Fees' },
                        { key: 'marketingAndShowUnitZAR' as const, label: 'Marketing & Show Unit' },
                      ] as const
                    ).map((item) => {
                      const activeBreakdown = useCustomSoftCosts
                        ? softCosts
                        : calculatedMetrics.devSoftCostsBreakdown;
                      return (
                        <div key={item.key}>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                            {item.label}
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">R</span>
                            <input
                              type="number"
                              min="0"
                              step="1000"
                              value={activeBreakdown[item.key]}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                const nextSoft: DevelopmentSoftCosts = {
                                  ...activeBreakdown,
                                  [item.key]: val,
                                };
                                setUseCustomSoftCosts(true);
                                setSoftCosts(nextSoft);
                                updateAnalyzerDraft({
                                  useCustomSoftCosts: true,
                                  softCosts: nextSoft,
                                });
                              }}
                              className="w-full text-xs pl-7 pr-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-900 bg-white"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sub-Panel: Municipal Zoning Rights & Town Planning Bulk Envelope */}
              <ZoningEnvelopeSubPanel
                zoningProfile={zoningProfile}
                onUpdateZoning={handleUpdateZoning}
                onApplyPreset={handleApplyZoningPreset}
                plannedBuildableSqm={floorAreaSqm || 320}
                plannedUnits={numberOfUnits || 4}
                preApprovalMonths={preApprovalMonths}
                onSetPreApprovalMonths={(months) => {
                  setPreApprovalMonths(months);
                  updateAnalyzerDraft({ preApprovalMonths: months });
                }}
                isCollapsible={true}
                defaultOpen={false}
              />

              {/* Row 2: 2-Stage Development Timeline & Holding Burn */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Stage 1: Pre-Approval (Mos)
                    </label>
                    <span className="text-[10px] text-slate-500">SPLUMA / Plans</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max="36"
                    value={preApprovalMonths}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setPreApprovalMonths(val);
                      updateAnalyzerDraft({ preApprovalMonths: val });
                    }}
                    className="w-full text-xs px-3 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-900 bg-white"
                  />
                  {strategy === 'Development' &&
                    zoningProfile &&
                    zoningEnvelopeResult?.isSplumaRezoningTriggered &&
                    preApprovalMonths < 6 && (
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-amber-800 bg-amber-50/90 border border-amber-200 rounded px-2 py-1">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                          Rezoning typically requires 6&ndash;12m
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPreApprovalMonths(6);
                            updateAnalyzerDraft({ preApprovalMonths: 6 });
                          }}
                          className="ml-2 font-bold text-amber-900 hover:underline cursor-pointer"
                        >
                          [Set to 6m]
                        </button>
                      </div>
                    )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Stage 1 Burn (ZAR / mo)
                    </label>
                    <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
                      {formatZAR(calculatedMetrics.devPreApprovalCarryingZAR)} total
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">R</span>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={monthlyPreApprovalBurnZAR}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setMonthlyPreApprovalBurnZAR(val);
                        updateAnalyzerDraft({ monthlyPreApprovalBurnZAR: val });
                      }}
                      className="w-full text-xs pl-7 pr-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-900 bg-white"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Stage 2: Construction (Mos)
                    </label>
                    <span className="text-[10px] text-slate-500">Civil &amp; Top-Structure</span>
                  </div>
                  <input
                    type="number"
                    min="1"
                    max="48"
                    value={constructionMonths}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setConstructionMonths(val);
                      setHoldingPeriodMonths(val);
                      updateAnalyzerDraft({ constructionMonths: val, holdingPeriodMonths: val });
                    }}
                    className="w-full text-xs px-3 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-900 bg-white"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Stage 2 Burn (ZAR / mo)
                    </label>
                    <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
                      +{formatZAR(calculatedMetrics.devMonthlySCurveInterestZAR)}/mo S-Curve Int.
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">R</span>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={monthlyConstructionBurnZAR}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setMonthlyConstructionBurnZAR(val);
                        updateAnalyzerDraft({ monthlyConstructionBurnZAR: val });
                      }}
                      className="w-full text-xs pl-7 pr-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-900 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: 3-Mode Development Exit Selector */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                      Exit Plan &amp; Debt Payoff
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Pre-populates unit inventory statuses (`Available` vs `Retained for Rental`) when promoted to `/developments`
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        { id: 'Build-to-Sell' as const, label: '100% Build-to-Sell' },
                        { id: 'Split-Exit Hybrid' as const, label: 'Split-Exit (Sell + Hold)' },
                        { id: 'Build-to-Rent Hold' as const, label: '100% Build-to-Rent (BTR)' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          setDevelopmentExitMode(mode.id);
                          const nextRetained =
                            mode.id === 'Build-to-Rent Hold'
                              ? numberOfUnits
                              : mode.id === 'Build-to-Sell'
                              ? 0
                              : Math.min(numberOfUnits, Math.max(1, Math.floor(numberOfUnits / 2)));
                          setUnitsRetainedCount(nextRetained);
                          updateAnalyzerDraft({
                            developmentExitMode: mode.id,
                            unitsRetainedCount: nextRetained,
                          });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          developmentExitMode === mode.id
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {developmentExitMode === 'Split-Exit Hybrid' && (
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                    <div className="md:col-span-7 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          Units Sold vs. Retained for Rental Portfolio
                        </span>
                        <span className="font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          Sell {calculatedMetrics.devUnitsForSaleCount} Units &bull; Retain {calculatedMetrics.devUnitsRetainedCount} Units
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max={Math.max(1, numberOfUnits - 1)}
                        step="1"
                        value={Math.min(Math.max(1, unitsRetainedCount), Math.max(1, numberOfUnits - 1))}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setUnitsRetainedCount(val);
                          updateAnalyzerDraft({ unitsRetainedCount: val });
                        }}
                        className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="md:col-span-5 grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Residual Debt on Held Units</span>
                        <span className={`font-bold font-mono ${calculatedMetrics.devRemainingDebtOnRetainedZAR === 0 ? 'text-emerald-700' : 'text-amber-800'}`}>
                          {calculatedMetrics.devRemainingDebtOnRetainedZAR === 0
                            ? 'R 0 (100% Debt-Free!)'
                            : formatZAR(calculatedMetrics.devRemainingDebtOnRetainedZAR)}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Retained Rental Income</span>
                        <span className="font-bold text-emerald-700 font-mono">
                          {formatZAR(calculatedMetrics.devRetainedMonthlyRentZAR)}/mo
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200" title="Senior Debt Wipeout Breakeven">
                    <span className="text-[10px] text-slate-500 block">Debt Payoff Breakeven</span>
                    <span className="font-bold text-slate-900">
                      {calculatedMetrics.devUnitsRequiredForDebtWipeout} of {numberOfUnits} Units Sold
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200" title="Total Development Cost (TDC) per unit">
                    <span className="text-[10px] text-slate-500 block">Build Cost / Unit</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatZAR(calculatedMetrics.devTdcPerUnitZAR)}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500 block">Target List Price / Unit</span>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      {formatZAR(calculatedMetrics.devAvgUnitPriceZAR)}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500 block">SARS Sec 13sex Shield</span>
                    <span className="font-bold text-emerald-800 tabular-nums">
                      {calculatedMetrics.devIsSection13SexEligible
                        ? `+${formatZAR(calculatedMetrics.devSection13SexAnnualShieldZAR)}/yr`
                        : 'Requires ≥5 Retained'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        }
        return (
          <div key="capexRehabStack" data-section-id="capexRehabStack" className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3.5 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-emerald-100 text-emerald-800 rounded-lg">
                  <Hammer className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Renovation Budget &amp; Target Sale Price
                  </h4>
                  <span className="text-[10px] text-slate-500">
                    Renovation capex budget, multi-unit allocation &amp; flip or post-rehab ARV exit price
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-slate-800 bg-white px-2.5 py-0.5 rounded border border-slate-200 tabular-nums">
                  Rehab Capex: {formatZAR(rehabCost)}
                </span>
                <span className="font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 tabular-nums">
                  Target Exit: {formatZAR(targetExitPrice)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Renovation / Capex (ZAR)</label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                  <input
                    type="number"
                    name="rehabCostZAR"
                    autoComplete="off"
                    min="0"
                    step="any"
                    value={rehabCost}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setRehabCost(val);
                      updateAnalyzerDraft({ rehabCost: val });
                    }}
                    className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                  />
                </div>
                {numberOfUnits > 1 && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-700">
                    <span className="bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded tabular-nums">
                      Build / Unit: {formatZAR(calculatedMetrics.rehabCostPerUnit)}
                    </span>
                    <span className="bg-slate-100 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded tabular-nums">
                      All-In / Unit: {formatZAR(calculatedMetrics.allInCostPerUnit)}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    {strategy === 'Rental'
                      ? 'Est. 5-Year Exit Value (Optional)'
                      : strategy === 'BRRRR'
                      ? 'Post-Rehab ARV Valuation (ZAR)'
                      : 'Target Flip Exit Price'}
                  </label>
                  {strategy === 'Rental' && isFiveYearExitOverridden && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsFiveYearExitOverridden(false);
                        setTargetExitPrice(0);
                        updateAnalyzerDraft({ targetExitPrice: 0 });
                      }}
                      className="text-[9px] font-bold text-slate-600 hover:underline cursor-pointer"
                    >
                      Auto 5Y
                    </button>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                  <input
                    type="number"
                    name="targetExitPriceZAR"
                    autoComplete="off"
                    min="0"
                    step="any"
                    value={strategy === 'Rental' && !isFiveYearExitOverridden ? '' : targetExitPrice}
                    placeholder={
                      strategy === 'Rental'
                        ? `${Math.round((openMarketValue > 0 ? openMarketValue : purchasePrice) * Math.pow(1 + (annualCapitalGrowth || 0) / 100, 5)).toLocaleString()} (Auto 5Y)`
                        : '0'
                    }
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (strategy === 'Rental' && raw === '') {
                        setIsFiveYearExitOverridden(false);
                        setTargetExitPrice(0);
                        updateAnalyzerDraft({ targetExitPrice: 0 });
                        return;
                      }
                      const val = Number(raw);
                      if (strategy === 'Rental') {
                        setIsFiveYearExitOverridden(val > 0);
                      }
                      setTargetExitPrice(val);
                      updateAnalyzerDraft({ targetExitPrice: val });
                    }}
                    className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                  />
                </div>
              </div>
            </div>
          </div>
        );

      case 'scorecard':
        return (
          <div key="scorecard" data-section-id="scorecard" className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden shadow-2xs">
            <div className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-100/60 transition-colors">
              <button
                type="button"
                onClick={() => setIsScorecardOpen(!isScorecardOpen)}
                className="flex flex-1 flex-col sm:flex-row sm:items-center justify-between gap-2 text-left cursor-pointer min-w-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Location & Amenity Scorecard
                    </h3>
                    <span className="text-[10px] text-slate-500">Qualitative Macro-Accessibility & Node Proximity</span>
                  </div>
                </div>

                {/* Live Composite Grade Badge & Expand Chevron */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-slate-500 font-medium">Composite Grade:</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold shadow-2xs ${
                      calculatedAmenityScorecard.compositeGrade === 'A-Grade (Prime Hub)'
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : calculatedAmenityScorecard.compositeGrade === 'B-Grade (Accessible)'
                        ? 'bg-slate-100 text-slate-700 border border-slate-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-300'
                    }`}
                  >
                    {calculatedAmenityScorecard.compositeGrade} ({calculatedAmenityScorecard.compositeScore}/12 Pts)
                  </span>
                  <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isScorecardOpen ? 'rotate-180' : ''}`} />
                </div>
              </button>

              {mapsConfigured && selectedLocation !== null && (
                <button
                  type="button"
                  data-testid="auto-score-location-btn"
                  disabled={isAutoScoringLocation || isCurrentLocationScored}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleAutoScoreLocation();
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors shrink-0 whitespace-nowrap ${
                    isCurrentLocationScored
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                      : isAutoScoringLocation
                      ? 'bg-slate-100 text-slate-500 border-slate-200 cursor-wait'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800 cursor-pointer shadow-2xs'
                  }`}
                >
                  {isAutoScoringLocation ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : isCurrentLocationScored ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  )}
                  <span>
                    {isAutoScoringLocation
                      ? 'Scoring...'
                      : isCurrentLocationScored
                      ? 'Location Scored'
                      : 'Auto-Score Location'}
                  </span>
                </button>
              )}
            </div>

            {autoScoreError && (
              <div className="px-4 pb-3">
                <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  {autoScoreError}
                </p>
              </div>
            )}

            {isScorecardOpen && (
              <div className="p-4 pt-0 border-t border-slate-200/70">
                {/* 4 Amenity Distance Pill Groups */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3">
                  {/* 1. Schools */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <GraduationCap className="w-4 h-4 text-slate-500" />
                      <span>Schools & Education</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 pt-1">
                      {(['0-5km', '6-10km', '10+km'] as AmenityDistance[]).map((dist) => (
                        <button
                          key={dist}
                          type="button"
                          onClick={() => setSchoolsDistance(dist)}
                          className={`py-1 text-[11px] font-semibold rounded-md transition-all ${
                            schoolsDistance === dist
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {dist}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. Police Station */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <ShieldAlert className="w-4 h-4 text-rose-600" />
                      <span>Police Station (SAPS)</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 pt-1">
                      {(['0-5km', '6-10km', '10+km'] as AmenityDistance[]).map((dist) => (
                        <button
                          key={dist}
                          type="button"
                          onClick={() => setPoliceDistance(dist)}
                          className={`py-1 text-[11px] font-semibold rounded-md transition-all ${
                            policeDistance === dist
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {dist}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Hospital / Medical Clinic */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <Stethoscope className="w-4 h-4 text-slate-500" />
                      <span>Hospital / Medical Clinic</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 pt-1">
                      {(['0-5km', '6-10km', '10+km'] as AmenityDistance[]).map((dist) => (
                        <button
                          key={dist}
                          type="button"
                          onClick={() => setClinicDistance(dist)}
                          className={`py-1 text-[11px] font-semibold rounded-md transition-all ${
                            clinicDistance === dist
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {dist}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4. Major Shopping Mall */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <ShoppingBag className="w-4 h-4 text-amber-600" />
                      <span>Major Shopping Mall</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 pt-1">
                      {(['0-5km', '6-10km', '10+km'] as AmenityDistance[]).map((dist) => (
                        <button
                          key={dist}
                          type="button"
                          onClick={() => setMallDistance(dist)}
                          className={`py-1 text-[11px] font-semibold rounded-md transition-all ${
                            mallDistance === dist
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {dist}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      case 'holdingExit':
        if (strategy === 'Development') return null;
        return (
          <div key="holdingExit" data-section-id="holdingExit" id="analyzer-sensitivity" className="scroll-mt-20 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden shadow-2xs">
            {strategy === 'Rental' ? (
              <div>
                <button
                  type="button"
                  onClick={() => setIsHoldingOpen(!isHoldingOpen)}
                  className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-100/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-slate-500 shrink-0" />
                    <div>
                      <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                        Holding Period & Exit VAT Sensitivity
                      </span>
                      <span className="text-[10px] text-slate-500">Fine-tune holding duration & sales commission</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200">
                      {holdingPeriodMonths} Mos &bull; Exit Comm: {formatPercent(effectiveExitCommissionPercent)}
                    </span>
                    <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isHoldingOpen ? 'rotate-180' : ''}`} />
                  </div>
                </button>

                {isHoldingOpen && (
                  <div className="p-4 pt-0 border-t border-slate-200/70 space-y-3 pt-3">
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-semibold text-slate-700">Holding Period Duration</span>
                        <span className="font-mono font-bold text-slate-900">{holdingPeriodMonths} Months</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="12"
                        step="1"
                        value={holdingPeriodMonths}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setHoldingPeriodMonths(val);
                          updateAnalyzerDraft({ holdingPeriodMonths: val });
                        }}
                        className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                      />
                      <div className="flex justify-between text-[9px] text-slate-400 font-medium px-0.5 mt-0.5">
                        <span>1 Mo (Quick Flip)</span>
                        <span>3 Mo</span>
                        <span>6 Mo (Standard)</span>
                        <span>9 Mo</span>
                        <span>12 Mo (Long Reno)</span>
                      </div>
                      <div
                        role="group"
                        aria-label="Holding Period Presets"
                        className="grid grid-cols-4 gap-1.5 mt-2"
                      >
                        {[3, 6, 9, 12].map((m) => {
                          const isActive = holdingPeriodMonths === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              data-testid={`analyzer-holding-${m}m`}
                              aria-pressed={isActive}
                              onClick={() => {
                                setHoldingPeriodMonths(m);
                                updateAnalyzerDraft({ holdingPeriodMonths: m });
                              }}
                              className={`py-1 px-1.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {m}m
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={vatExemptAgent}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setVatExemptAgent(checked);
                            updateAnalyzerDraft({ vatExemptAgent: checked });
                          }}
                          className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>VAT-Exempt Real Estate Agent (Off-market / Private Seller, skips 15% VAT)</span>
                      </label>
                      <span className="text-[10px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {vatExemptAgent ? `${defaultAgentCommission.toFixed(1)}% (Exempt)` : `${calculateEffectiveExitCommission(defaultAgentCommission, false).toFixed(2)}% (Standard ${defaultAgentCommission.toFixed(1)}% + 15% VAT)`}
                      </span>
                    </div>

                    {/* Active Bond Exit Friction: Bond Cancellation & 90-Day Notice */}
                    {loanToValue > 0 && (
                      <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-slate-800 block">
                              Bond Cancellation Attorney Fee
                            </span>
                            <span className="text-[10px] text-slate-400">
                              LSSA base tariff, Deeds Office levy, bank instruction fee &amp; 15% VAT
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-slate-400 font-bold">R</span>
                            <input
                              type="number"
                              min="0"
                              value={bondCancellationFee !== undefined ? bondCancellationFee : (investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR)}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setBondCancellationFee(val);
                                updateAnalyzerDraft({ bondCancellationFeeZAR: val });
                              }}
                              className="w-24 text-xs px-2 py-1 border border-slate-300 rounded font-semibold text-right bg-white"
                            />
                          </div>
                        </div>

                        <div className="pt-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={!earlyTerminationNoticeGiven}
                              onChange={(e) => {
                                const noNotice = e.target.checked;
                                setEarlyTerminationNoticeGiven(!noNotice);
                                updateAnalyzerDraft({ earlyTerminationNoticeGiven: !noNotice });
                              }}
                              className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
                            />
                            <span>No 90-Day Bond Cancellation Notice Given (Apply Bank Early Penalty)</span>
                          </label>
                          {!earlyTerminationNoticeGiven && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-slate-500 font-medium">Penalty:</span>
                              <span className="text-xs text-slate-400 font-bold">R</span>
                              <input
                                type="number"
                                min="0"
                                placeholder={String(calculatedMetrics.earlyPenaltyZAR ?? 0)}
                                value={earlyTerminationPenalty !== undefined ? earlyTerminationPenalty : ''}
                                onChange={(e) => {
                                  const val = e.target.value !== '' ? Number(e.target.value) : undefined;
                                  setEarlyTerminationPenalty(val);
                                  updateAnalyzerDraft({ earlyTerminationPenaltyZAR: val });
                                }}
                                className="w-28 text-xs px-2 py-1 border border-slate-300 rounded font-bold text-rose-700 text-right bg-white"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-slate-500" />
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Holding Period & Exit VAT Sensitivity
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 self-start sm:self-auto">
                    {holdingPeriodMonths} Months Holding &bull; Exit Comm: {formatPercent(effectiveExitCommissionPercent)}
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="font-semibold text-slate-700">Holding Period Duration</span>
                    <span className="font-mono font-bold text-slate-900">{holdingPeriodMonths} Months</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="12"
                    step="1"
                    value={holdingPeriodMonths}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setHoldingPeriodMonths(val);
                      updateAnalyzerDraft({ holdingPeriodMonths: val });
                    }}
                    className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[9px] text-slate-400 font-medium px-0.5 mt-0.5">
                    <span>1 Mo (Quick Flip)</span>
                    <span>3 Mo</span>
                    <span>6 Mo (Standard)</span>
                    <span>9 Mo</span>
                    <span>12 Mo (Long Reno)</span>
                  </div>
                  <div
                    role="group"
                    aria-label="Holding Period Presets"
                    className="grid grid-cols-4 gap-1.5 mt-2"
                  >
                    {[3, 6, 9, 12].map((m) => {
                      const isActive = holdingPeriodMonths === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          data-testid={`analyzer-holding-${m}m`}
                          aria-pressed={isActive}
                          onClick={() => {
                            setHoldingPeriodMonths(m);
                            updateAnalyzerDraft({ holdingPeriodMonths: m });
                          }}
                          className={`py-1 px-1.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {m}m
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={vatExemptAgent}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setVatExemptAgent(checked);
                        updateAnalyzerDraft({ vatExemptAgent: checked });
                      }}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>VAT-Exempt Real Estate Agent (Off-market / Private Seller, skips 15% VAT)</span>
                  </label>
                  <span className="text-[10px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {vatExemptAgent ? `${defaultAgentCommission.toFixed(1)}% (Exempt)` : `${calculateEffectiveExitCommission(defaultAgentCommission, false).toFixed(2)}% (Standard ${defaultAgentCommission.toFixed(1)}% + 15% VAT)`}
                  </span>
                </div>

                {/* Active Bond Exit Friction: Bond Cancellation & 90-Day Notice */}
                {loanToValue > 0 && (
                  <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-slate-800 block">
                          Bond Cancellation Attorney Fee
                        </span>
                        <span className="text-[10px] text-slate-400">
                          LSSA base tariff, Deeds Office levy, bank instruction fee &amp; 15% VAT
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 font-bold">R</span>
                        <input
                          type="number"
                          min="0"
                          value={bondCancellationFee !== undefined ? bondCancellationFee : (investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR)}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setBondCancellationFee(val);
                            updateAnalyzerDraft({ bondCancellationFeeZAR: val });
                          }}
                          className="w-24 text-xs px-2 py-1 border border-slate-300 rounded font-semibold text-right bg-white"
                        />
                      </div>
                    </div>

                    <div className="pt-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={!earlyTerminationNoticeGiven}
                          onChange={(e) => {
                            const noNotice = e.target.checked;
                            setEarlyTerminationNoticeGiven(!noNotice);
                            updateAnalyzerDraft({ earlyTerminationNoticeGiven: !noNotice });
                          }}
                          className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
                        />
                        <span>No 90-Day Bond Cancellation Notice Given (Apply Bank Early Penalty)</span>
                      </label>
                      {!earlyTerminationNoticeGiven && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 font-medium">Penalty:</span>
                          <span className="text-xs text-slate-400 font-bold">R</span>
                          <input
                            type="number"
                            min="0"
                            placeholder={String(calculatedMetrics.earlyPenaltyZAR ?? 0)}
                            value={earlyTerminationPenalty !== undefined ? earlyTerminationPenalty : ''}
                            onChange={(e) => {
                              const val = e.target.value !== '' ? Number(e.target.value) : undefined;
                              setEarlyTerminationPenalty(val);
                              updateAnalyzerDraft({ earlyTerminationPenaltyZAR: val });
                            }}
                            className="w-28 text-xs px-2 py-1 border border-slate-300 rounded font-bold text-rose-700 text-right bg-white"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );

      case 'vacancyAgent':
        if (strategy === 'Flip' || (strategy === 'Development' && developmentExitMode === 'Build-to-Sell')) return null;
        return (
          <div key="vacancyAgent" data-section-id="vacancyAgent" className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 shadow-2xs">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Vacancy & Credit Loss Buffer (%)
                </label>
                <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded">
                  -{formatZAR(Math.round(monthlyRent * (vacancyRate / 100)))}/mo
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  name="vacancyRatePercent"
                  autoComplete="off"
                  min="0"
                  max="30"
                  step="any"
                  value={vacancyRate}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVacancyRate(val);
                    updateAnalyzerDraft({ vacancyRatePercent: val });
                  }}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                />
                <span className="absolute right-3 top-2 text-xs text-slate-400 font-bold">%</span>
              </div>
              {/* Vacancy Sensitivity Range Slider 0-15% */}
              <div className="pt-2">
                <div className="flex items-center justify-between text-[10px] text-slate-500 mb-0.5">
                  <span className="font-semibold flex items-center gap-1 text-slate-700">
                    <Sliders className="w-3 h-3 text-slate-500" />
                    Vacancy Sensitivity (0–15%)
                  </span>
                  <span className="font-bold text-slate-800">{vacancyRate}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="15"
                  step="0.5"
                  value={vacancyRate}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVacancyRate(val);
                    updateAnalyzerDraft({ vacancyRatePercent: val });
                  }}
                  className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                />
                <div className="flex justify-between text-[9px] text-slate-400 font-medium px-0.5 mt-0.5">
                  <span>0% (Full Occ.)</span>
                  <span>5% (SA Avg)</span>
                  <span>10% (Suburban)</span>
                  <span>15% (Stress)</span>
                </div>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Deducts from gross rent before computing NOI, Cap Rate, and Cash-on-Cash yields. Default: 6.0%.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Managing Agent Fee (%)
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer text-[10px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-1.5 py-0.5 rounded transition-colors select-none">
                    <input
                      type="checkbox"
                      checked={agencyVatApplicable}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAgencyVatApplicable(checked);
                        updateAnalyzerDraft({ agencyVatApplicable: checked });
                      }}
                      className="rounded border-slate-300 text-slate-700 focus:ring-slate-500 w-3 h-3 cursor-pointer"
                    />
                    <span>+ 15% VAT</span>
                  </label>
                </div>
                <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded">
                  {agencyVatApplicable ? (
                    <>
                      {managementFee}% + VAT = {(managementFee * 1.15).toFixed(1)}% &bull; -{formatZAR(Math.round(monthlyRent * (managementFee / 100) * 1.15))}/mo
                    </>
                  ) : (
                    <>
                      {managementFee.toFixed(1)}% (VAT Incl.) &bull; -{formatZAR(Math.round(monthlyRent * (managementFee / 100)))}/mo
                    </>
                  )}
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  name="managementFeePercent"
                  autoComplete="off"
                  min="0"
                  max="20"
                  step="any"
                  value={managementFee}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setManagementFee(val);
                    updateAnalyzerDraft({ managementFeePercent: val });
                  }}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                />
                <span className="absolute right-3 top-2 text-xs text-slate-400 font-bold">%</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Professional rental agent tenant placement & collection fee (iGrow / WeconnectU baseline: 8.0%{agencyVatApplicable ? ' + 15% VAT = 9.2%' : ''}).
              </p>
            </div>
          </div>
        );

      case 'opexReserves':
        if (strategy === 'Flip' || (strategy === 'Development' && developmentExitMode === 'Build-to-Sell')) return null;
        return (
          <div key="opexReserves" data-section-id="opexReserves" className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setIsOpExReservesOpen(!isOpExReservesOpen)}
              className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-100/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                    Extra Monthly Costs &amp; Reserves
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Maintenance, Prepaid Vending, Communal Services, Placement &amp; SPV Audit Fees
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-700 bg-white px-2.5 py-0.5 rounded border border-slate-200">
                  Total Reserves: <strong className="text-slate-900">-{formatZAR(monthlyMaintenanceReserve + monthlyPrepaidVendingFee + (monthlyCommunalServices || 0) + (calculatedMetrics.monthlyPlacementFeeZAR || 0) + (calculatedMetrics.monthlySpvAdminZAR || 0))}/mo</strong>
                </span>
                <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpExReservesOpen ? 'rotate-180' : ''}`} />
              </div>
            </button>

            {isOpExReservesOpen && (
              <div className="p-4 pt-0 border-t border-slate-200/70">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Monthly Maintenance Reserve (ZAR)
                      </label>
                      <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded">
                        -{formatZAR(monthlyMaintenanceReserve)}/mo
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="monthlyMaintenanceReserveZAR"
                        autoComplete="off"
                        min="0"
                        step="50"
                        value={monthlyMaintenanceReserve}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setMonthlyMaintenanceReserve(val);
                          updateAnalyzerDraft({ monthlyMaintenanceReserveZAR: val });
                        }}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Provisioning for general repairs, wear-and-tear, and appliance servicing. Default: R 800.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Prepaid Meter Vending Fee (ZAR)
                      </label>
                      <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded">
                        -{formatZAR(monthlyPrepaidVendingFee)}/mo
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="monthlyPrepaidVendingFeeZAR"
                        autoComplete="off"
                        min="0"
                        step="10"
                        value={monthlyPrepaidVendingFee}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setMonthlyPrepaidVendingFee(val);
                          updateAnalyzerDraft({ monthlyPrepaidVendingFeeZAR: val });
                        }}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      CitiQ / Recharger monthly fixed admin fee for prepaid electricity/water recovery. Default: R 150.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Communal / Serviced OpEx (ZAR)
                      </label>
                      <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded">
                        -{formatZAR(monthlyCommunalServices)}/mo
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="monthlyCommunalServicesZAR"
                        autoComplete="off"
                        min="0"
                        step="50"
                        value={monthlyCommunalServices || ''}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setMonthlyCommunalServices(val);
                          updateAnalyzerDraft({ monthlyCommunalServicesZAR: val });
                        }}
                        placeholder="0"
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Consolidated communal amenities (uncapped Wi-Fi, communal cleaning, security, garden care). Default: R 0.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Tenant Placement Fee (% Rent)
                      </label>
                      <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded">
                        -{formatZAR(calculatedMetrics.monthlyPlacementFeeZAR)}/mo
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        name="tenantPlacementFeePercent"
                        autoComplete="off"
                        min="0"
                        max="20"
                        step="0.5"
                        value={tenantPlacementFeePercent || ''}
                        placeholder="0"
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setTenantPlacementFeePercent(val);
                          updateAnalyzerDraft({ tenantPlacementFeePercent: val });
                        }}
                        className="w-full text-xs px-3 pr-7 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                      <span className="absolute right-3 top-2 text-xs text-slate-400 font-bold">%</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Amortized leasing / procurement commission{agencyVatApplicable ? ' (+15% VAT applied)' : ''}. Default: 0%.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Annual SPV Audit / Admin (ZAR/yr)
                      </label>
                      <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded">
                        -{formatZAR(calculatedMetrics.monthlySpvAdminZAR)}/mo
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="annualSpvAdminAuditFeeZAR"
                        autoComplete="off"
                        min="0"
                        step="1000"
                        value={annualSpvAdminAuditFeeZAR || ''}
                        placeholder="0"
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setAnnualSpvAdminAuditFeeZAR(val);
                          updateAnalyzerDraft({ annualSpvAdminAuditFeeZAR: val });
                        }}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      For syndications, body corporate audits, or Pty Ltd accounting — divided by 12 p.m.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      case 'auctionDistressed':
        if (!isDistressedSource) return null;
        return (
          <div key="auctionDistressed" data-section-id="auctionDistressed" className="p-4 sm:p-5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Gavel className="w-4 h-4 text-slate-500 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    {isSheriffAuction
                      ? 'Sheriff Auction (Sale in Execution) & Arrears'
                      : isPrivateAuction
                      ? 'Private Auction & Distressed Costs'
                      : 'Distressed Sale / Repo Costs'}
                  </h4>
                  <span className="text-[10px] text-slate-500">
                    {isSheriffAuction
                      ? 'Statutory High Court Rule 68 commission, Section 118 arrears & reserve headroom'
                      : isPrivateAuction
                      ? "Buyer's premium commission, Section 118 municipal clearance debt & reserve headroom"
                      : 'Optional admin fee & Section 118 municipal clearance debt'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600">Total Distressed Outlays:</span>
                <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 tabular-nums">
                  {formatZAR(totalAuctionOutlaysZAR)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* 1. Channel-Aware Commission Block */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                  <label className="text-[11px] font-semibold text-slate-700">
                    {isSheriffAuction
                      ? 'Sheriff Commission (Rule 68 Statutory Tariff)'
                      : isPrivateAuction
                      ? "Buyer's Commission (% + 15% VAT)"
                      : "Optional Buyer's / Admin Fee (ZAR)"}
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isSheriffAuction && (
                      <span
                        data-testid="sheriff-tariff-pill"
                        className="text-[10px] font-bold px-2 py-0.5 rounded border bg-slate-100 text-slate-700 border-slate-200"
                      >
                        {sheriffCommissionBreakdown.isCapped
                          ? sheriffVatRegistered
                            ? 'Capped at R 46,000 incl. VAT'
                            : 'Capped at R 40,000 ex VAT'
                          : sheriffCommissionBreakdown.isFloorApplied
                          ? sheriffVatRegistered
                            ? 'Min R 3,450 incl. VAT'
                            : 'Min R 3,000 ex VAT'
                          : '6% / 3.5% / 1.5% Scale'}
                      </span>
                    )}
                    {isPrivateAuction && (
                      <div className="flex items-center gap-1">
                        {[5, 7.5, 10].map((pct) => {
                          const isSelected = !isAuctionCommissionManual && privateAuctionCommissionPercent === pct;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                const fee = calculatePrivateAuctionCommissionZAR(purchasePrice, pct, true).total;
                                setPrivateAuctionCommissionPercent(pct);
                                setIsAuctionCommissionManual(false);
                                setAuctioneerCommission(fee);
                                updateAnalyzerDraft({
                                  privateAuctionCommissionPercent: pct,
                                  auctioneerCommission: fee,
                                });
                              }}
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                              title={`Calculate ${pct}% + 15% VAT buyer's premium`}
                            >
                              {pct}%
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {isAnyAuction && isAuctionCommissionManual && (
                      <button
                        type="button"
                        data-testid="commission-auto-reset"
                        onClick={() => {
                          setIsAuctionCommissionManual(false);
                          const fee = isSheriffAuction
                            ? calculateSheriffCommissionZAR(purchasePrice, sheriffVatRegistered).total
                            : calculatePrivateAuctionCommissionZAR(
                                purchasePrice,
                                privateAuctionCommissionPercent ?? 10,
                                true
                              ).total;
                          setAuctioneerCommission(fee);
                          updateAnalyzerDraft({ auctioneerCommission: fee });
                        }}
                        className="inline-flex items-center gap-1 text-[10px] text-emerald-800 hover:text-emerald-950 font-bold bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300 transition-colors cursor-pointer"
                        title="Reset to automatic formula calculation"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Auto</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                  <input
                    type="number"
                    name="auctioneerCommissionZAR"
                    autoComplete="off"
                    min="0"
                    step="any"
                    value={auctioneerCommission || ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setAuctioneerCommission(val);
                      if (isAnyAuction) {
                        setIsAuctionCommissionManual(true);
                      }
                      updateAnalyzerDraft({ auctioneerCommission: val });
                    }}
                    placeholder="0"
                    className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-400 font-semibold text-slate-900 bg-white"
                  />
                </div>
                {isSheriffAuction ? (
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[10px] font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={sheriffVatRegistered}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSheriffVatRegistered(checked);
                          if (!isAuctionCommissionManual) {
                            const fee = calculateSheriffCommissionZAR(purchasePrice, checked).total;
                            setAuctioneerCommission(fee);
                            updateAnalyzerDraft({ sheriffVatRegistered: checked, auctioneerCommission: fee });
                          } else {
                            updateAnalyzerDraft({ sheriffVatRegistered: checked });
                          }
                        }}
                        className="rounded border-slate-300 text-slate-700 focus:ring-slate-400 w-3 h-3 cursor-pointer"
                      />
                      <span>VAT-Registered Sheriff (+15% VAT)</span>
                    </label>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {isAuctionCommissionManual ? 'Custom override active' : `Base ex VAT: ${formatZAR(sheriffCommissionBreakdown.baseExVat)}`}
                    </span>
                  </div>
                ) : isPrivateAuction ? (
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    {isAuctionCommissionManual
                      ? 'Custom override active — click Auto to snap back to percentage formula.'
                      : `Mandatory buyer's premium (${privateAuctionCommissionPercent}% + 15% VAT) payable on fall of hammer.`}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Bank-assisted / PIP repos generally have R 0 buyer&apos;s premium.
                  </span>
                )}
              </div>

              {/* 2. Section 118 Municipal Arrears + Unknown Arrears Buffer */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                  <label className="text-[11px] font-semibold text-slate-700">
                    Municipal Arrears (Section 118)
                  </label>
                  <button
                    type="button"
                    data-testid="unknown-arrears-buffer-toggle"
                    aria-pressed={useUnknownArrearsBuffer}
                    onClick={() => {
                      const next = !useUnknownArrearsBuffer;
                      setUseUnknownArrearsBuffer(next);
                      if (next) {
                        const buffered = calculateUnknownArrearsBufferZAR(openMarketValue, 10);
                        setMunicipalArrears(buffered);
                        updateAnalyzerDraft({
                          useUnknownArrearsBuffer: true,
                          municipalArrears: buffered,
                        });
                      } else {
                        updateAnalyzerDraft({ useUnknownArrearsBuffer: false });
                      }
                    }}
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                      useUnknownArrearsBuffer
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    <ShieldAlert className="w-2.5 h-2.5" />
                    <span>Unknown Arrears Buffer (10% of OMV)</span>
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                  <input
                    type="number"
                    name="municipalArrearsZAR"
                    autoComplete="off"
                    min="0"
                    step="any"
                    value={municipalArrears || ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setMunicipalArrears(val);
                      if (useUnknownArrearsBuffer) {
                        setUseUnknownArrearsBuffer(false);
                      }
                      updateAnalyzerDraft({ municipalArrears: val, useUnknownArrearsBuffer: false });
                    }}
                    placeholder="0"
                    className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-400 font-semibold text-slate-900 bg-white"
                  />
                </div>
                <span className="text-[10px] text-slate-500 mt-1 block">
                  {useUnknownArrearsBuffer
                    ? 'Conservative 10% OMV estimate until council clearance figures arrive'
                    : 'Historical city council rates/water debt settlement required for transfer clearance.'}
                </span>
              </div>
            </div>

            {/* 3. Auction Reserve & Headroom Block (Shown ONLY for Sheriff & Private Auctions) */}
            {isAnyAuction && (
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="flex items-center gap-1.5">
                  <Landmark className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <h5 className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                    Auction Reserve, Liquidity &amp; Bid Headroom
                  </h5>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* Court / Auction Reserve Price */}
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Court / Auction Reserve Price (ZAR)
                      </label>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="auctionReservePriceZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        disabled={isNoReserveAuction}
                        value={isNoReserveAuction ? '' : auctionReservePrice ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const val = raw === '' ? undefined : Number(raw);
                          setAuctionReservePrice(val);
                          updateAnalyzerDraft({ auctionReservePriceZAR: val });
                        }}
                        placeholder={isNoReserveAuction ? 'No reserve' : '0'}
                        className={`w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-400 font-semibold text-slate-900 ${
                          isNoReserveAuction ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'bg-white'
                        }`}
                      />
                    </div>
                    <label className="mt-1.5 inline-flex items-center gap-1.5 cursor-pointer select-none text-[10px] font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={isNoReserveAuction}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIsNoReserveAuction(checked);
                          if (checked) {
                            setAuctionReservePrice(undefined);
                            updateAnalyzerDraft({ isNoReserveAuction: true, auctionReservePriceZAR: undefined });
                          } else {
                            updateAnalyzerDraft({ isNoReserveAuction: false });
                          }
                        }}
                        className="rounded border-slate-300 text-slate-700 focus:ring-slate-400 w-3 h-3 cursor-pointer"
                      />
                      <span>No Reserve Sale</span>
                    </label>
                  </div>

                  {/* Refundable Registration Fee */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Refundable Registration Fee (ZAR)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="auctionRegistrationFeeZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={auctionRegistrationFee ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const val = raw === '' ? undefined : Number(raw);
                          setAuctionRegistrationFee(val);
                          updateAnalyzerDraft({ auctionRegistrationFeeZAR: val });
                        }}
                        placeholder="0"
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-400 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Liquidity note only — refundable or applied to 10% deposit; excluded from Total Acquisition Cost.
                    </span>
                  </div>

                  {/* Auction Date */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Auction Date
                    </label>
                    <div className="relative">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                      <input
                        type="date"
                        name="auctionDate"
                        value={auctionDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAuctionDate(val);
                          updateAnalyzerDraft({ auctionDate: val || undefined });
                        }}
                        className="w-full text-xs pl-8 pr-2.5 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-400 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  {/* Sheriff District / Auction House */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Sheriff District / Auction House
                    </label>
                    <input
                      type="text"
                      name="sheriffOffice"
                      value={sheriffOffice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSheriffOffice(val);
                        updateAnalyzerDraft({ sheriffOffice: val || undefined });
                      }}
                      placeholder={isSheriffAuction ? 'e.g. Sheriff Johannesburg North' : 'e.g. High Street Auctions'}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-400 font-medium text-slate-900 bg-white"
                    />
                  </div>
                </div>

                {/* Live Reserve vs. Bid Headroom Strip (Factual Only — No Triage Badges) */}
                <div
                  data-testid="auction-reserve-headroom-strip"
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    {isNoReserveAuction ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                        NO RESERVE
                      </span>
                    ) : effectiveReservePriceZAR <= 0 ? (
                      <span className="text-[11px] text-slate-500">
                        Enter Court Reserve to calculate Bid Headroom
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                        Reserve / OMV:{' '}
                        <strong className="ml-1 text-slate-900">
                          {targetBidHeadroom.reserveToMarketPercent !== null
                            ? `${formatPercent(targetBidHeadroom.reserveToMarketPercent)} of OMV`
                            : 'N/A'}
                        </strong>
                      </span>
                    )}
                  </div>

                  {(isNoReserveAuction || effectiveReservePriceZAR > 0) && (
                    <div className="flex flex-wrap items-center gap-3 tabular-nums">
                      <span className="text-[11px] font-semibold text-slate-700">
                        {isNoReserveAuction ? 'Target Bid Ceiling:' : 'Bid Headroom (Target Bid - Reserve):'}{' '}
                        <strong
                          className={
                            isNoReserveAuction
                              ? 'text-slate-900'
                              : targetBidHeadroom.headroomZAR >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }
                        >
                          {formatZAR(targetBidHeadroom.headroomZAR)}
                        </strong>
                      </span>

                      {maoBidHeadroom !== null && !isNoReserveAuction && effectiveReservePriceZAR > 0 && (
                        <span className="text-[11px] font-semibold text-slate-600 pl-3 border-l border-slate-200">
                          MAO Headroom:{' '}
                          <strong
                            className={
                              maoBidHeadroom.headroomZAR >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }
                          >
                            {formatZAR(maoBidHeadroom.headroomZAR)}
                          </strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Deal / Gazette Notes (Auto-populated from /auctions handoff) */}
                {(isAnyAuction || Boolean(notes)) && (
                  <div className="pt-2 border-t border-slate-100">
                    <label
                      htmlFor="auction-gazette-notes"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Deal / Gazette Notes
                    </label>
                    <textarea
                      id="auction-gazette-notes"
                      name="notes"
                      rows={4}
                      value={notes}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNotes(val);
                        updateAnalyzerDraft({ notes: val || undefined });
                      }}
                      placeholder="Gazette no., case reference, deed description, venue, guarantee period, and attorney contact..."
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-400 font-medium text-slate-900 bg-white resize-y"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        );

      case 'pieActRisk':
        return (
          <div key="pieActRisk" data-section-id="pieActRisk">
            <OccupancyRiskCard
              value={occupantRisk}
              onChange={(updated) => {
                setOccupantRisk(updated);
                updateAnalyzerDraft({ occupantRisk: updated });
              }}
              maoReductionZAR={
                strategy === 'Flip'
                  ? computedFlipMao.occupantRiskReductionZAR
                  : computedRentalMao.occupantRiskReductionZAR
              }
              evictionDelayBurnZAR={calculatedMetrics.evictionDelayBurnZAR ?? 0}
              totalOccupantCostZAR={calculatedMetrics.totalOccupantCostZAR ?? 0}
              maoMode={strategy === 'Flip' ? 'Flip' : 'Rental'}
            />
          </div>
        );

      case 'mortgageEngine':
        if (strategy === 'Development') {
          return (
            <div key="mortgageEngine" data-section-id="mortgageEngine" className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-slate-100 rounded-lg text-slate-600 border border-slate-200">
                    <HardHat className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Development Loan &amp; Drawdown
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Loan-to-Cost (LTC %) senior construction facility, S-Curve progressive interest &amp; pre-sales bank hurdle
                    </p>
                  </div>
                </div>

                {/* Live Senior Facility & Equity Required Badges */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <span className="text-[11px] text-slate-500 font-medium">Senior Facility ({seniorDebtLtcPercent}% LTC):</span>
                    <span className="text-xs font-black text-slate-900 font-mono">
                      {formatZAR(calculatedMetrics.devSeniorFacilityLimitZAR)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <span className="text-[11px] text-slate-500 font-medium">Developer Equity Req:</span>
                    <span className="text-xs font-black text-slate-900 font-mono">
                      {formatZAR(calculatedMetrics.devEquityRequiredZAR)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
                {/* Column 1: Senior Debt LTC (%) Slider & Presets */}
                <div className="lg:col-span-5 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800">
                      Senior Debt Loan-to-Cost (LTC %)
                    </label>
                    <span className="text-xs font-extrabold text-slate-900 font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                      {seniorDebtLtcPercent}% LTC
                    </span>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="85"
                    step="5"
                    value={seniorDebtLtcPercent}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setSeniorDebtLtcPercent(val);
                      updateAnalyzerDraft({ seniorDebtLtcPercent: val });
                    }}
                    className="w-full accent-slate-700 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium px-0.5">
                    <span>0% (All Equity)</span>
                    <span>50%</span>
                    <span>65% (Bank Std)</span>
                    <span>75% (TUHF/DFI)</span>
                    <span>85%</span>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    {[
                      { ltc: 75, label: '75% (TUHF/DFI)' },
                      { ltc: 65, label: '65% (Bank Std)' },
                      { ltc: 50, label: '50% (Low Gear)' },
                      { ltc: 0, label: '0% (All Cash)' },
                    ].map((preset) => (
                      <button
                        key={preset.ltc}
                        type="button"
                        onClick={() => {
                          setSeniorDebtLtcPercent(preset.ltc);
                          updateAnalyzerDraft({ seniorDebtLtcPercent: preset.ltc });
                        }}
                        className={`flex-1 text-[10px] py-1 px-1.5 rounded-md font-semibold border transition-all cursor-pointer ${
                          seniorDebtLtcPercent === preset.ltc
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Column 2: S-Curve Utilization Factor & Pre-Sales Bank Hurdle */}
                <div className="lg:col-span-4 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label className="font-bold text-slate-800">
                        Avg S-Curve Drawdown Factor (%)
                      </label>
                      <span className="font-mono font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {sCurveUtilizationPercent}% Drawn Avg
                      </span>
                    </div>
                    <input
                      type="range"
                      min="30"
                      max="100"
                      step="5"
                      value={sCurveUtilizationPercent}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSCurveUtilizationPercent(val);
                        updateAnalyzerDraft({ sCurveUtilizationPercent: val });
                      }}
                      className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                    />
                    <span className="text-[10px] text-slate-500 block mt-0.5">
                      Progressive QS certification drawdown (Standard S-Curve: 55%–65%).
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-200">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label className="font-bold text-slate-800" title="Bank Pre-Sales Hurdle (% of GDV)">
                        Bank Pre-Sales Target (% of Sale Value)
                      </label>
                      <span className="font-mono font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {preSalesHurdlePercent}% Pre-Sold
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={preSalesHurdlePercent}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPreSalesHurdlePercent(val);
                        updateAnalyzerDraft({ preSalesHurdlePercent: val });
                      }}
                      className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                    />
                    <span className="text-[10px] text-slate-500 block mt-0.5">
                      Required OTPs/guarantees before first construction draw: <strong>{formatZAR(Math.round(calculatedMetrics.devGdvInclVatZAR * (preSalesHurdlePercent / 100)))}</strong>
                    </span>
                  </div>
                </div>

                {/* Column 3: Interest Rate & S-Curve Monthly Finance Cost */}
                <div className="lg:col-span-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 flex flex-col justify-between space-y-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Facility Interest Rate (% p.a.)
                    </label>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="interestRatePercent"
                        autoComplete="off"
                        min="0"
                        step="0.25"
                        value={interestRate}
                        onChange={(e) => setInterestRate(Number(e.target.value))}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold bg-white"
                      />
                      <span className="ml-1.5 text-xs text-slate-500 font-bold">%</span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1">
                    <span className="text-[10px] text-slate-500 block">
                      Avg Monthly S-Curve Interest:
                    </span>
                    <span className="text-xs font-black text-slate-900 font-mono block">
                      {seniorDebtLtcPercent > 0
                        ? `${formatZAR(calculatedMetrics.devMonthlySCurveInterestZAR)}/mo`
                        : 'R 0 (All-Equity Build)'}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      Total {preApprovalMonths + constructionMonths}-Mo Carrying: {formatZAR(calculatedMetrics.devTotalCarryingCostZAR)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        }
        return (
          <div key="mortgageEngine" data-section-id="mortgageEngine" className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-emerald-50 rounded-lg text-emerald-700">
                  <Scale className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Bond Financing &amp; Cash Deposit
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Bidirectional LTV & down-payment sync with live principal calculation
                  </p>
                </div>
              </div>

              {/* Live Financed Principal Readout Badge */}
              <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
                <span className="text-[11px] text-slate-500 font-medium">Financed Bond:</span>
                <span className="text-xs font-black text-slate-900 font-mono">
                  {formatZAR(calculatedMetrics.bondAmount)}
                </span>
                <span className="text-[10px] text-slate-400 font-semibold">
                  ({loanToValue}% LTV)
                </span>
              </div>
            </div>

            {/* Main Inputs: Side-by-Side Deposit ZAR and LTV Slider */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
              {/* Column 1: Deposit (ZAR) */}
              <div className="lg:col-span-4 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Cash Deposit (ZAR)
                  </label>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    {purchasePrice > 0 ? ((depositZAR / purchasePrice) * 100).toFixed(1) : 0}% Equity
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-slate-400 font-bold">R</span>
                  <input
                    type="number"
                    name="depositZAR"
                    autoComplete="off"
                    min="0"
                    max={purchasePrice}
                    step="any"
                    value={depositZAR}
                    onChange={(e) => handleDepositChange(Number(e.target.value))}
                    className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-bold text-slate-900 bg-white"
                    placeholder="0"
                  />
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  Paid directly to conveyancing attorney upon transfer.
                </p>
              </div>

              {/* Column 2: Bond LTV (%) Slider + Presets */}
              <div className="lg:col-span-5 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Bond Loan-to-Value (LTV)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-slate-900 font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                      {loanToValue}%
                    </span>
                  </div>
                </div>

                {/* LTV Range Slider */}
                <div className="pt-1">
                  <input
                    type="range"
                    name="loanToValuePercent"
                    autoComplete="off"
                    min="0"
                    max="100"
                    step="1"
                    value={loanToValue}
                    onChange={(e) => handleLTVChange(Number(e.target.value))}
                    className="w-full accent-slate-700 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium px-0.5">
                    <span>0% (All Cash)</span>
                    <span>50%</span>
                    <span>80%</span>
                    <span>90%</span>
                    <span>100% (Zero Down)</span>
                  </div>
                </div>

                {/* Quick Preset Buttons */}
                <div className="flex items-center gap-1.5 pt-1">
                  {[
                    { ltv: 100, label: '100% (0% Dep)' },
                    { ltv: 90, label: '90% (10% Dep)' },
                    { ltv: 80, label: '80% (20% Dep)' },
                    { ltv: 0, label: '0% (All Cash)' },
                  ].map((preset) => (
                    <button
                      key={preset.ltv}
                      type="button"
                      onClick={() => handleLTVChange(preset.ltv)}
                      className={`flex-1 text-[10px] py-1 px-1.5 rounded-md font-semibold border transition-all ${
                        loanToValue === preset.ltv
                          ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Column 3: Interest Rate & Loan Term & Monthly Bond Repayment */}
              <div className="lg:col-span-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 flex flex-col justify-between space-y-2">
                {/* Facility Archetype Presets (Retail 20y vs DFI / uMaStandi 15y vs Commercial 10y) */}
                <div>
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Facility Preset
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      {
                        label: 'Retail 20y',
                        title: 'Retail Home Loan: 20-Yr Term, 90% LTV (10% Dep), Prime + 0%',
                        term: 20,
                        ltv: 90,
                        margin: 0,
                      },
                      {
                        label: 'DFI 15y',
                        title: 'DFI / uMaStandi / TUHF Multi-Let Facility: 15-Yr Term, 80% LTV (20% Dep), Prime + 2.5%',
                        term: 15,
                        ltv: 80,
                        margin: 2.5,
                      },
                      {
                        label: 'Comm 10y',
                        title: 'Commercial Bank Facility: 10-Yr Term, 75% LTV (25% Dep), Prime + 2.0%',
                        term: 10,
                        ltv: 75,
                        margin: 2.0,
                      },
                    ].map((fp) => {
                      const isActive = loanTermYears === fp.term && loanToValue === fp.ltv;
                      return (
                        <button
                          key={fp.label}
                          type="button"
                          title={fp.title}
                          onClick={() => {
                            const prime = investorProfile?.defaultPrimeRatePercent ?? 10.75;
                            const nextRate = Number((prime + fp.margin).toFixed(2));
                            handleLTVChange(fp.ltv);
                            setLoanTermYears(fp.term);
                            handleBondTermChange(fp.term);
                            setInterestRateMargin(fp.margin);
                            setInterestRate(nextRate);
                            updateAnalyzerDraft({ interestRateMargin: fp.margin });
                          }}
                          className={`text-[10px] py-1 px-1 rounded-md font-bold border transition-all cursor-pointer ${
                            isActive
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {fp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Interest Rate</label>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="interestRatePercent"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={interestRate}
                        onChange={(e) => setInterestRate(Number(e.target.value))}
                        className="w-full text-xs px-2 py-1.5 border border-slate-300 rounded-lg font-semibold bg-white"
                      />
                      <span className="ml-1 text-xs text-slate-500 font-bold">%</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Loan Term</label>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="loanTermYears"
                        autoComplete="off"
                        min="5"
                        max="30"
                        value={loanTermYears}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setLoanTermYears(val);
                          handleBondTermChange(val);
                        }}
                        className="w-full text-xs px-2 py-1.5 border border-slate-300 rounded-lg font-semibold bg-white"
                      />
                      <span className="ml-1 text-xs text-slate-500 font-bold">yr</span>
                    </div>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Loan Term Presets"
                  className="grid grid-cols-4 gap-1.5"
                >
                  {[10, 15, 20, 30].map((yr) => {
                    const isActive = loanTermYears === yr;
                    return (
                      <button
                        key={yr}
                        type="button"
                        data-testid={`analyzer-loan-term-${yr}y`}
                        aria-pressed={isActive}
                        onClick={() => handleBondTermChange(yr)}
                        className={`text-[10px] py-1 px-1.5 rounded-md font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {yr}y
                      </button>
                    );
                  })}
                </div>

                {/* Prime Spread (±200 bps) Sensitivity Slider */}
                <div className="pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between text-[10px] mb-1">
                    <span className="font-bold text-slate-700 flex items-center gap-1">
                      <Sliders className="w-3 h-3 text-emerald-600" />
                      Prime Spread (±200 bps)
                    </span>
                    <span className="font-mono font-bold text-slate-800 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                      {interestRateMargin >= 0 ? `+${interestRateMargin.toFixed(2)}%` : `${interestRateMargin.toFixed(2)}%`} ({((interestRateMargin) * 100).toFixed(0)} bps)
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-2"
                    max="4"
                    step="0.25"
                    value={interestRateMargin}
                    onChange={(e) => {
                      const margin = Number(e.target.value);
                      setInterestRateMargin(margin);
                      const prime = investorProfile?.defaultPrimeRatePercent ?? 10.75;
                      setInterestRate(Number((prime + margin).toFixed(2)));
                      updateAnalyzerDraft({ interestRateMargin: margin });
                    }}
                    className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[9px] text-slate-400 font-mono mt-0.5">
                    <span>-200 bps</span>
                    <span>Prime ({(investorProfile?.defaultPrimeRatePercent ?? 10.75).toFixed(2)}%)</span>
                    <span>+400 bps (DFI)</span>
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <span className="text-[10px] text-slate-500 block">Monthly Bond Repayment:</span>
                  <span className="text-xs font-black text-slate-900 font-mono">
                    {loanToValue > 0 ? `${formatZAR(calculatedMetrics.monthlyBondPayment)}/mo` : 'R 0 (Cash Deal)'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        );

      case 'longTermProjections':
        if (strategy === 'Flip' || (strategy === 'Development' && developmentExitMode === 'Build-to-Sell')) return null;
        return (
          <div key="longTermProjections" data-section-id="longTermProjections" className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => {
                const nextState = !showAdvancedAssumptions;
                setShowAdvancedAssumptions(nextState);
                trackPrivacySafeEvent('analyzer_mode_switched', {
                  mode: nextState ? 'deep_dive' : 'napkin',
                });
              }}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-slate-100 text-slate-600 rounded-lg">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Advanced Assumptions & Long-Term Wealth Projections
                    </h4>
                    <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full border border-slate-200">
                      {bondTermYears}-Year Model
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Model 20/30-year capital appreciation, rent escalation, inflation, and bond amortization
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500 hidden sm:inline">
                  {showAdvancedAssumptions ? 'Hide Projections' : 'Expand Projections & Graph'}
                </span>
                <div className="p-1 rounded-md text-slate-400">
                  {showAdvancedAssumptions ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </div>
            </button>

            {showAdvancedAssumptions && (
              <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50/50 space-y-5">
                {/* Assumptions Inputs Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {/* Annual Capital Growth */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        Annual Capital Growth
                      </label>
                      <span className="text-[10px] text-slate-400 font-medium">SA Avg: 5.0%</span>
                    </div>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="annualCapitalGrowthPercent"
                        autoComplete="off"
                        step="any"
                        min="0"
                        max="25"
                        value={annualCapitalGrowth}
                        onChange={(e) => handleCapitalGrowthChange(Number(e.target.value))}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-emerald-700 bg-white"
                      />
                      <span className="ml-1.5 text-xs text-slate-500 font-bold">% p.a.</span>
                    </div>
                    <p className="text-[10px] text-slate-400">Annual property valuation appreciation</p>
                  </div>

                  {/* Annual Rental Escalation */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        Rental Escalation
                      </label>
                      <span className="text-[10px] text-slate-400 font-medium">SA Avg: 6.0%</span>
                    </div>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="annualRentalEscalationPercent"
                        autoComplete="off"
                        step="any"
                        min="0"
                        max="25"
                        value={annualRentalEscalation}
                        onChange={(e) => handleRentalEscalationChange(Number(e.target.value))}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-indigo-700 bg-white"
                      />
                      <span className="ml-1.5 text-xs text-slate-500 font-bold">% p.a.</span>
                    </div>
                    <p className="text-[10px] text-slate-400">Compounding yearly tenant lease increase</p>
                  </div>

                  {/* Annual Expense Inflation */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        Expense Inflation
                      </label>
                      <span className="text-[10px] text-slate-400 font-medium">SA Avg: 6.0%</span>
                    </div>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="annualExpenseInflationPercent"
                        autoComplete="off"
                        step="any"
                        min="0"
                        max="25"
                        value={annualExpenseInflation}
                        onChange={(e) => handleExpenseInflationChange(Number(e.target.value))}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-amber-700 bg-white"
                      />
                      <span className="ml-1.5 text-xs text-slate-500 font-bold">% p.a.</span>
                    </div>
                    <p className="text-[10px] text-slate-400">Municipal rates & levy inflation</p>
                  </div>

                  {/* Bond / Projection Term */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        Projection Horizon
                      </label>
                      <div className="flex items-center gap-1">
                        {[10, 15, 20, 30].map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => handleBondTermChange(yr)}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-bold transition-colors ${
                              bondTermYears === yr
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {yr}y
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="bondTermYears"
                        autoComplete="off"
                        min="5"
                        max="35"
                        value={bondTermYears}
                        onChange={(e) => handleBondTermChange(Number(e.target.value))}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                      />
                      <span className="ml-1.5 text-xs text-slate-500 font-bold">Years</span>
                    </div>
                    <p className="text-[10px] text-slate-400">Term for amortization & wealth buildup</p>
                  </div>

                  {/* Extra Monthly Bond Payment (Voluntary Capital Injection) */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        Extra Monthly Bond
                      </label>
                      <span className="text-[10px] text-indigo-600 font-semibold">Accelerate Paydown</span>
                    </div>
                    <div className="flex items-center">
                      <span className="mr-1.5 text-xs text-slate-500 font-bold">R</span>
                      <input
                        type="number"
                        name="extraMonthlyPaymentZAR"
                        autoComplete="off"
                        step="500"
                        min="0"
                        placeholder="0"
                        value={extraMonthlyPayment || ''}
                        onChange={(e) => handleExtraMonthlyPaymentChange(Number(e.target.value) || 0)}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-indigo-700 bg-white"
                      />
                    </div>
                    <p className="text-[10px] text-slate-400">Voluntary capital: reduces principal only (Sec 11(a))</p>
                  </div>
                </div>

                {/* Reset to SA Averages Button */}
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      handleCapitalGrowthChange(5.0);
                      handleRentalEscalationChange(6.0);
                      handleExpenseInflationChange(6.0);
                      handleBondTermChange(20);
                      handleExtraMonthlyPaymentChange(0);
                    }}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline transition-colors cursor-pointer"
                  >
                    Reset to South African Benchmark Averages (5% Growth / 6% Escalation / 20 Yrs)
                  </button>
                </div>

                {/* Accelerated Paydown Impact Summary Banner */}
                {paydownImpact && paydownImpact.monthsSaved > 0 && (
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <TrendingDown className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Accelerated Paydown Impact (+{formatZAR(extraMonthlyPayment)}/mo)</span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Bond settled in{' '}
                        <strong className="font-semibold text-slate-900">
                          {Math.floor(paydownImpact.acceleratedMonths / 12)} yrs {paydownImpact.acceleratedMonths % 12} mos
                        </strong>{' '}
                        (saves <strong className="font-semibold text-slate-900">{paydownImpact.monthsSaved} months</strong> &amp;{' '}
                        <strong className="font-semibold text-slate-900">{formatZAR(paydownImpact.interestSaved)}</strong> in total bank interest).
                      </p>
                    </div>
                    {paydownImpact.refiReadyYearAccelerated !== null && (
                      <div className="shrink-0 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 text-right">
                        <span className="block text-[10px] uppercase font-bold text-slate-400">BRRRR Refi-Ready (≤{refinanceLtvPercent}% LTV)</span>
                        <span className="font-bold text-slate-900">
                          Year {paydownImpact.refiReadyYearAccelerated}{' '}
                          <span className="text-[10px] text-slate-500 font-normal">
                            {paydownImpact.refiReadyYearScheduled !== null && paydownImpact.refiReadyYearScheduled !== paydownImpact.refiReadyYearAccelerated
                              ? `(vs Year ${paydownImpact.refiReadyYearScheduled})`
                              : ''}
                          </span>
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Embedded Custom SVG Multi-line Projection Chart */}
                <div className="pt-2">
                  <LongTermProjectionChart data={calculatedProjections} />
                </div>
              </div>
            )}
          </div>
        );

      case 'stressTaxOverrides': {
        const sec13BadgeClasses =
          section13UiState.badgeTone === 'emerald'
            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
            : section13UiState.badgeTone === 'amber'
            ? 'bg-amber-100 text-amber-900 border-amber-300'
            : 'bg-slate-100 text-slate-700 border-slate-300';

        return (
          <div key="stressTaxOverrides" data-section-id="stressTaxOverrides" className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setIsStressAndTaxOpen(!isStressAndTaxOpen)}
              className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-100/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                    Tax &amp; Legal Fee Overrides
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Conveyancing, SARS Transfer Duty Overrides & Section 13sex Tax Shield
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  data-testid="sec13-drawer-badge"
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sec13BadgeClasses}`}
                >
                  {section13UiState.badgeLabel}
                </span>
                <span className="text-[11px] font-semibold text-slate-700 bg-white px-2.5 py-0.5 rounded border border-slate-200">
                  {overrideTax || overrideLegal ? 'Custom Overrides Active' : `Auto SARS: ${formatZAR(calculatedCosts.transferDuty)}`}
                  {isSection13Eligible ? ` • Sec 13sex (+${formatZAR(calculatedSection13.annualTaxSavingsZAR)}/yr)` : ''}
                </span>
                <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isStressAndTaxOpen ? 'rotate-180' : ''}`} />
              </div>
            </button>

            {isStressAndTaxOpen && (
              <div className="p-4 pt-0 border-t border-slate-200/70">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3">
                  {/* SARS Tax & Legal Overrides */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-white">
                    <h4 className="text-xs font-bold text-slate-800 mb-3 flex items-center justify-between">
                      <span>SARS Tax & Legal Overrides</span>
                      <span className="text-[11px] text-emerald-600 font-semibold">Automated Formulas Active</span>
                    </h4>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 mb-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={overrideTax}
                            onChange={(e) => setOverrideTax(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>Override Transfer Duty</span>
                        </label>
                        {overrideTax ? (
                          <input
                            type="number"
                            name="customTransferDutyZAR"
                            autoComplete="off"
                            placeholder="R Amount"
                            value={customTransferDuty}
                            onChange={(e) => setCustomTransferDuty(Number(e.target.value))}
                            className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg"
                          />
                        ) : (
                          <div className="text-slate-500 text-xs py-1.5 font-medium">
                            Auto SARS: <span className="font-semibold text-slate-800">{formatZAR(calculatedCosts.transferDuty)}</span>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 mb-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={overrideLegal}
                            onChange={(e) => setOverrideLegal(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>Override Conveyancing</span>
                        </label>
                        {overrideLegal ? (
                          <input
                            type="number"
                            name="customConveyancingZAR"
                            autoComplete="off"
                            placeholder="R Amount"
                            value={customConveyancing}
                            onChange={(e) => setCustomConveyancing(Number(e.target.value))}
                            className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg"
                          />
                        ) : (
                          <div className="text-slate-500 text-xs py-1.5 font-medium" title="Recommended fee incl. 15% VAT (LSSA July 2026 guideline; negotiable)">
                            LSSA guideline (July 2026): <span className="font-semibold text-slate-800">{formatZAR(calculatedCosts.conveyancingFee)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 13sex SARS Estimator Engine */}
                  <div
                    className={`p-4 rounded-xl border ${
                      section13UiState.state === 'manual_override'
                        ? 'border-amber-200 bg-amber-50/40'
                        : 'border-emerald-200 bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck
                          className={`w-4 h-4 shrink-0 ${
                            section13UiState.state === 'manual_override' ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        />
                        <h4 className="text-xs font-bold text-slate-900">SARS Section 13sex Tax Shield</h4>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          data-testid="sec13-card-badge"
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sec13BadgeClasses}`}
                        >
                          {section13UiState.badgeLabel}
                        </span>
                        <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                          55% Base • 20 Yrs
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      {isSection13StrategyAllowed ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                              <input
                                type="checkbox"
                                data-testid="sec13-checkbox"
                                checked={isSection13Eligible}
                                onChange={(e) => setIsSection13Eligible(e.target.checked)}
                                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              />
                              <span className="text-[11px]">{section13UiState.checkboxLabel}</span>
                            </label>

                            {isSection13Eligible && (
                              <select
                                value={section13TaxRate}
                                onChange={(e) => setSection13TaxRate(Number(e.target.value))}
                                className="text-[11px] font-semibold py-1 px-2 border border-emerald-300 rounded-md bg-white text-emerald-900 shrink-0"
                              >
                                <option value={27}>27% (Company)</option>
                                <option value={31}>31% (Mid Individual)</option>
                                <option value={45}>45% (Top Marginal)</option>
                              </select>
                            )}
                          </div>

                          {isSection13Eligible && (
                            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200/60">
                              <div className="bg-white p-2 rounded-lg border border-emerald-100 shadow-2xs">
                                <span className="text-[10px] text-slate-500 block">55% Building Base</span>
                                <span className="font-bold text-slate-800 text-xs">
                                  {formatZAR(calculatedSection13.buildingDeductionBaseZAR)}
                                </span>
                              </div>
                              <div className="bg-white p-2 rounded-lg border border-emerald-100 shadow-2xs">
                                <span className="text-[10px] text-slate-500 block">Annual Write-off (5%)</span>
                                <span className="font-bold text-emerald-700 text-xs">
                                  {formatZAR(calculatedSection13.annualAllowanceZAR)}/yr
                                </span>
                              </div>
                              <div className="bg-emerald-100/70 p-2 rounded-lg border border-emerald-200 col-span-2 flex items-center justify-between">
                                <div>
                                  <span className="text-[10px] text-emerald-900 font-medium block">
                                    Annual Tax Shield Cash Savings
                                  </span>
                                  <span className="text-sm font-extrabold text-emerald-800">
                                    +{formatZAR(calculatedSection13.annualTaxSavingsZAR)}/year
                                  </span>
                                </div>
                                <div className="text-right">
                                  <span className="text-[9px] text-slate-500 block">20-Yr Cumulative</span>
                                  <span className="text-xs font-bold text-slate-800">
                                    {formatZAR(calculatedSection13.twentyYearCumulativeSavingsZAR)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-[11px] text-slate-500 bg-white/80 border border-slate-200 rounded-lg px-2.5 py-2">
                          Section 13sex applies strictly to residential units held for letting — disabled for{' '}
                          {strategy === 'Flip' ? 'Buy & Flip' : '100% Build-to-Sell'} trading stock.
                        </p>
                      )}

                      <p
                        data-testid="sec13-helper-copy"
                        className={
                          section13UiState.state === 'manual_override'
                            ? 'text-[11px] text-amber-900 bg-amber-100/60 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-snug'
                            : 'text-[11px] text-slate-600 leading-snug'
                        }
                      >
                        {section13UiState.helperCopy}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <TopHeader
        title="Opportunity Analyzer"
        subtitle="Deal-sourcing calculator with official progressive SARS transfer duty brackets and yield engines"
      />

      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto pb-32">
        {/* Top Mode Switcher */}
        <AnalyzerModeSwitcher
          activeTab={activeWorkspaceTab}
          onTabChange={setActiveWorkspaceTab}
          activeDealsCount={activeDeals.length}
          passedDealsCount={passedDeals.length}
          isStacked={isStackedView}
          onToggleStacked={() => setIsStackedView(!isStackedView)}
        />

        {/* Sticky Live Underwriting Ribbon */}
        {(activeWorkspaceTab === 'calculator' || isStackedView) && (
          <AnalyzerStickyRibbon
            strategy={strategy}
            dayOneCapitalRequired={
              strategy === 'Development'
                ? calculatedMetrics.devEquityRequiredZAR
                : calculatedMetrics.initialCapitalRequired
            }
            builtInEquity={calculatedBuiltInEquity.builtInEquityZAR}
            builtInEquityPercent={calculatedBuiltInEquity.builtInEquityPercent}
            grossYield={calculatedMetrics.grossYield}
            netCapRate={calculatedMetrics.capRate}
            monthlyNetCashFlow={calculatedMetrics.monthlyCashFlow}
            netRoi={calculatedMetrics.netRoi}
            dscr={calculatedMetrics.dscr}
            fiveYearIrrPercent={calculatedMetrics.fiveYearIrrPercent}
            projectedFlipProfit={calculatedMetrics.projectedFlipNetProfit}
            projectedFlipROI={calculatedMetrics.projectedFlipRoi}
            annualizedFlipROI={calculatedMetrics.annualizedFlipRoi}
            monthlyHoldingBurnZAR={calculatedMetrics.monthlyHoldingBurnZAR}
            brrrrPostRefiCashflowZAR={calculatedMetrics.brrrrPostRefiCashflowZAR}
            brrrrEquityExtractedZAR={calculatedMetrics.brrrrEquityExtractedZAR}
            brrrrCashLeftInDealZAR={calculatedMetrics.brrrrCashLeftInDealZAR}
            devTdcZAR={calculatedMetrics.devTdcZAR}
            devGdvInclVatZAR={calculatedMetrics.devGdvInclVatZAR}
            devNetProfitBeforeTaxZAR={calculatedMetrics.devNetProfitBeforeTaxZAR}
            devPocPercent={calculatedMetrics.devPocPercent}
            minDevPocHurdle={investorProfile?.minDevPocPercent ?? investorProfile?.minDevelopmentPocPercent ?? 20}
            devUnitsRequiredForDebtWipeout={calculatedMetrics.devUnitsRequiredForDebtWipeout}
            devIsSection13SexEligible={calculatedMetrics.devIsSection13SexEligible}
            devLandAndAcquisitionZAR={calculatedMetrics.devLandAndAcquisitionZAR}
            devHardBuildCostZAR={calculatedMetrics.devHardBuildCostZAR}
            devContingencyZAR={calculatedMetrics.devContingencyZAR}
            devSoftCostsZAR={calculatedMetrics.devSoftCostsZAR}
            devTotalCarryingCostZAR={calculatedMetrics.devTotalCarryingCostZAR}
            devSeniorFacilityLimitZAR={calculatedMetrics.devSeniorFacilityLimitZAR}
            isEditing={Boolean(editingDealId)}
            onSaveDeal={() => formRef.current?.requestSubmit()}
            onScrollToResults={() => {
              document.getElementById('analyzer-results')?.scrollIntoView({ behavior: 'smooth' });
            }}
            cashDeposit={calculatedMetrics.cashDeposit}
            transferDuty={calculatedMetrics.transferDutyZAR}
            legalFees={
              calculatedCosts.conveyancingFee +
              calculatedCosts.bondRegistrationFee +
              calculatedCosts.deedsOfficeFee +
              calculatedCosts.ficaSundries
            }
            rehabCost={rehabCost}
            auctioneerCommission={auctioneerCommission}
            municipalArrears={municipalArrears}
            source={source}
            evictionLegalCostZAR={calculatedMetrics.evictionLegalCostZAR}
          />
        )}

        {/* Deal Calculator Card */}
        {(activeWorkspaceTab === 'calculator' || isStackedView) && (
          <div id="analyzer-calculator" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-100 flex-wrap gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-emerald-50 rounded-lg text-emerald-700 shrink-0">
                <Calculator className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">South African Acquisition & Yield Calculator</h2>
                <p className="text-xs text-slate-500">
                  Evaluates deals from iGrow, Sheriff Auctions, Distressed Repos, or Private Agents.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {/* Solve Max Bid Popover Button */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={handleToggleMaoSolver}
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold px-3 py-1.5 rounded-lg shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Solve Maximum Allowable Offer based on Target ROI% or Cap Rate"
                >
                  <Target className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Solve Max Bid</span>
                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${showMaoSolver ? 'rotate-180' : ''}`} />
                </button>

                {showMaoSolver && (
                  <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
                    <div className="fixed inset-0" onClick={() => setShowMaoSolver(false)} />
                    <div
                      ref={maoSolverRef}
                      style={maoSheetDrag.sheetStyle}
                      className="relative bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[88svh] sm:max-h-[90vh] overflow-y-auto z-10 animate-in slide-in-from-bottom duration-200 sm:duration-150 sm:zoom-in-95 text-slate-900"
                    >
                      {/* Mobile Drag Indicator */}
                      <BottomSheetHandle className="-mt-2.5 mb-1.5" {...maoSheetDrag.dragHandleProps} />

                      <div
                        {...maoSheetDrag.dragHandleProps}
                        className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100 touch-none sm:touch-auto select-none sm:select-auto"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 bg-violet-100 text-violet-700 rounded-xl">
                            <Target className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">MAO Quick Solver</h4>
                            <p className="text-[11px] text-slate-500">Maximum Allowable Offer Calculator</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowMaoSolver(false)}
                          className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 text-sm cursor-pointer min-h-[32px] min-w-[32px] flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Mode Toggle Tabs (Defaults to current strategy) */}
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 mb-4 text-[11px] sm:text-xs">
                        <button
                          type="button"
                          onClick={() => setMaoSolverMode('Flip')}
                          className={`py-1.5 px-1.5 sm:px-2.5 font-semibold rounded-md transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                            maoSolverMode === 'Flip'
                              ? 'bg-white text-slate-900 shadow-2xs font-bold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Hammer className="hidden sm:block w-3.5 h-3.5 shrink-0" />
                          <span>Flip Exit ROI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMaoSolverMode('Rental')}
                          className={`py-1.5 px-1.5 sm:px-2.5 font-semibold rounded-md transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                            maoSolverMode === 'Rental'
                              ? 'bg-white text-slate-900 shadow-2xs font-bold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Building2 className="hidden sm:block w-3.5 h-3.5 shrink-0" />
                          <span>Rental Net Yield</span>
                        </button>
                        <button
                          type="button"
                          data-testid="mao-tab-quick-anchor"
                          onClick={() => setMaoSolverMode('QuickAnchor')}
                          className={`py-1.5 px-1.5 sm:px-2.5 font-semibold rounded-md transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                            maoSolverMode === 'QuickAnchor'
                              ? 'bg-white text-slate-900 shadow-2xs font-bold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <TrendingUp className="hidden sm:block w-3.5 h-3.5 shrink-0" />
                          <span>Quick Anchor</span>
                        </button>
                      </div>

                      {maoSolverMode === 'Flip' ? (
                        <div className="space-y-4">
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Solves the maximum bid that satisfies your target ROI after factoring in BOQ rehab, 6-month holding costs, and 5% acquisition friction.
                          </p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Target Exit Price (ZAR)</label>
                              <input
                                type="number"
                                name="maoTargetExitPriceZAR"
                                autoComplete="off"
                                min="0"
                                step="any"
                                value={maoTargetExitPrice}
                                onChange={(e) => setMaoTargetExitPrice(Number(e.target.value))}
                                className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-violet-500 focus:border-violet-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Desired ROI (%)</label>
                              <input
                                type="number"
                                name="maoDesiredRoiPercent"
                                autoComplete="off"
                                min="0"
                                step="any"
                                value={maoDesiredRoi}
                                onChange={(e) => setMaoDesiredRoi(Number(e.target.value))}
                                className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-violet-500 focus:border-violet-500"
                              />
                            </div>
                          </div>

                          <div className="bg-violet-50/80 border border-violet-200 rounded-xl p-3.5 space-y-2 text-xs text-violet-950">
                            <div className="flex justify-between text-xs text-slate-600">
                              <span>Allowable Total Capital:</span>
                              <span className="font-semibold text-slate-800">{formatZAR(computedFlipMao.totalAllowableOutlay)}</span>
                            </div>
                            <div className="flex justify-between text-xs text-slate-600">
                              <span>Less BOQ, Holding & Exit Friction:</span>
                              <span className="text-rose-600 font-semibold">-{formatZAR(computedFlipMao.nonPurchaseCosts)}</span>
                            </div>
                            {(computedFlipMao.occupantRiskReductionZAR ?? 0) > 0 && (
                              <div className="flex justify-between text-xs text-rose-700 bg-rose-50/80 px-2 py-1 rounded border border-rose-200">
                                <span>PIE Act Eviction Risk Reduction:</span>
                                <span className="font-bold">-{formatZAR(computedFlipMao.occupantRiskReductionZAR ?? 0)}</span>
                              </div>
                            )}
                            <div className="border-t border-violet-200 pt-2 flex justify-between items-center">
                              <span className="font-bold text-violet-900">Max Allowable Bid (MAO):</span>
                              <span className="text-base font-black text-violet-800">{formatZAR(computedFlipMao.maxAllowableBid)}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleApplyMaoBid(computedFlipMao.maxAllowableBid)}
                            disabled={computedFlipMao.maxAllowableBid <= 0}
                            className="w-full bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold py-2.5 rounded-xl transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                          >
                            <Target className="w-4 h-4" />
                            <span>Set as Target Bid ({formatZAR(computedFlipMao.maxAllowableBid)})</span>
                          </button>
                        </div>
                      ) : maoSolverMode === 'Rental' ? (
                        <div className="space-y-4">
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Solves the maximum purchase price based on your target net yield (Cap Rate) and stress-tested NOI (with {vacancyRate}% vacancy &amp; {managementFee}%{agencyVatApplicable ? ' + 15% VAT' : ''} agent fee).
                          </p>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-semibold text-slate-600">Target Net Yield / Cap Rate (%)</label>
                              <span className="text-[10px] text-slate-400">SA prime corridor: 8.0%–11.0%</span>
                            </div>
                            <input
                              type="number"
                              name="maoTargetYieldPercent"
                              autoComplete="off"
                              min="0"
                              step="any"
                              value={maoTargetYield}
                              onChange={(e) => setMaoTargetYield(Number(e.target.value))}
                              className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                            />
                          </div>

                          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3.5 space-y-2 text-xs text-emerald-950">
                            <div className="flex justify-between text-xs text-slate-600">
                              <span>Stress-Tested Annual NOI:</span>
                              <span className="font-semibold text-emerald-800">{formatZAR(computedRentalMao.stressTestedNoi)}/yr</span>
                            </div>
                            <div className="flex justify-between text-xs text-slate-500">
                              <span>Vacancy Buffer ({vacancyRate}%):</span>
                              <span>-{formatZAR(computedRentalMao.vacancyLossAnnual)}/yr</span>
                            </div>
                            <div className="flex justify-between text-xs text-slate-500">
                              <span>Agent Fee ({managementFee}%{agencyVatApplicable ? '+VAT' : ''}):</span>
                              <span>-{formatZAR(computedRentalMao.managementFeeAnnual)}/yr</span>
                            </div>
                            {(computedRentalMao.occupantRiskReductionZAR ?? 0) > 0 && (
                              <div className="flex justify-between text-xs text-rose-700 bg-rose-50/80 px-2 py-1 rounded border border-rose-200">
                                <span>PIE Act Eviction Risk Reduction:</span>
                                <span className="font-bold">-{formatZAR(computedRentalMao.occupantRiskReductionZAR ?? 0)}</span>
                              </div>
                            )}
                            <div className="border-t border-emerald-200 pt-2 flex justify-between items-center">
                              <span className="font-bold text-emerald-950">Max Purchase Price:</span>
                              <span className="text-base font-black text-emerald-800">{formatZAR(computedRentalMao.maxAllowablePrice)}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleApplyMaoBid(computedRentalMao.maxAllowablePrice)}
                            disabled={computedRentalMao.maxAllowablePrice <= 0}
                            className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold py-2.5 rounded-xl transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                          >
                            <Target className="w-4 h-4" />
                            <span>Set as Target Bid ({formatZAR(computedRentalMao.maxAllowablePrice)})</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Get a quick negotiation ceiling from monthly rent and target gross yield, then apply it to stress-test full SA costs.
                          </p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Monthly Gross Rent (ZAR)
                              </label>
                              <div className="relative">
                                <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                                <input
                                  type="number"
                                  name="maoQuickAnchorMonthlyRentZAR"
                                  data-testid="quick-anchor-rent-input"
                                  autoComplete="off"
                                  min="0"
                                  step="any"
                                  placeholder="e.g. 16000"
                                  value={quickAnchorRentInput}
                                  onChange={(e) => setQuickAnchorRentInput(e.target.value)}
                                  className="w-full text-xs font-semibold pl-7 pr-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Target Gross Yield (%)
                              </label>
                              <input
                                type="number"
                                name="maoQuickAnchorTargetYieldPercent"
                                data-testid="quick-anchor-yield-input"
                                autoComplete="off"
                                min="0"
                                step="any"
                                placeholder={isDistressedSource ? '20' : '12'}
                                value={quickAnchorYieldInput}
                                onChange={(e) => setQuickAnchorYieldInput(e.target.value)}
                                className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {QUICK_GROSS_YIELD_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                data-testid={`quick-anchor-yield-chip-${preset}`}
                                onClick={() => setQuickAnchorYieldInput(String(preset))}
                                className={`tabular-nums whitespace-nowrap text-[11px] font-semibold px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                                  parsedQuickAnchorYield === preset
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                {preset}%
                              </button>
                            ))}
                          </div>

                          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3.5 space-y-2 text-xs text-emerald-950">
                            <div className="flex justify-between items-center gap-2 text-xs text-slate-600">
                              <span>Annual Gross Rent:</span>
                              <span
                                data-testid="quick-anchor-annual-rent"
                                className="font-semibold text-slate-900 tabular-nums whitespace-nowrap"
                              >
                                {formatZAR(computedQuickGrossAnchor.annualGrossRentZAR)}
                              </span>
                            </div>

                            <div className="border-t border-emerald-200 pt-2 flex justify-between items-center gap-2">
                              <span className="font-bold text-emerald-950">Max Gross Anchor:</span>
                              <span
                                data-testid="quick-anchor-bid-output"
                                className="text-base font-black text-emerald-800 tabular-nums whitespace-nowrap"
                              >
                                {formatZAR(computedQuickGrossAnchor.grossAnchorBidZAR)}
                              </span>
                            </div>

                            {computedQuickGrossAnchor.frictionGapZAR !== null &&
                              computedQuickGrossAnchor.grossAnchorBidZAR > 0 && (
                                <div className="border-t border-emerald-200/80 pt-2 space-y-1.5">
                                  <div className="flex justify-between items-center gap-2 text-xs text-slate-600">
                                    <span>Stress-Tested MAO:</span>
                                    <span className="font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                                      {formatZAR(activeMaoBid)}
                                    </span>
                                  </div>
                                  <div className="flex justify-end">
                                    {computedQuickGrossAnchor.isOverStressTestedMao ? (
                                      <span
                                        data-testid="quick-anchor-gap-badge"
                                        className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums whitespace-nowrap"
                                      >
                                        +{formatZAR(computedQuickGrossAnchor.frictionGapZAR)} above net MAO
                                      </span>
                                    ) : computedQuickGrossAnchor.frictionGapZAR === 0 ? (
                                      <span
                                        data-testid="quick-anchor-gap-badge"
                                        className="bg-emerald-100/80 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums whitespace-nowrap"
                                      >
                                        At net MAO
                                      </span>
                                    ) : (
                                      <span
                                        data-testid="quick-anchor-gap-badge"
                                        className="bg-emerald-100/80 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums whitespace-nowrap"
                                      >
                                        -{formatZAR(computedQuickGrossAnchor.frictionGapAbsZAR)} below net MAO
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                          </div>

                          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2 text-[11px] text-amber-900 leading-relaxed">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span>
                              Quick negotiation screen only: excludes transfer duty, auction fees, Sec 118 arrears, and renovation costs.
                            </span>
                          </div>

                          <button
                            type="button"
                            data-testid="quick-anchor-apply-btn"
                            onClick={handleApplyQuickAnchorBid}
                            disabled={computedQuickGrossAnchor.grossAnchorBidZAR <= 0}
                            className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold py-2.5 rounded-xl transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                          >
                            <Target className="w-4 h-4 shrink-0" />
                            <span className="tabular-nums whitespace-nowrap">
                              Set as Target Bid ({formatZAR(computedQuickGrossAnchor.grossAnchorBidZAR)})
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 1-Tap Quick Napkin Toggle Pill */}
              <button
                type="button"
                data-testid="quick-napkin-header-pill"
                aria-pressed={isNapkinMode}
                onClick={() => {
                  const nextPreset = isNapkinMode ? 'full' : 'napkin';
                  applyAnalyzerLayoutPreset(nextPreset, strategy);
                  trackPrivacySafeEvent('analyzer_mode_switched', {
                    mode: nextPreset === 'napkin' ? 'napkin' : 'deep_dive',
                  });
                }}
                title={
                  isNapkinMode
                    ? 'Quick Napkin Mode Active — Click to restore Full Institutional layout'
                    : 'Switch to Quick Napkin Mode (60-second high-level screen)'
                }
                className={`text-xs px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap shrink-0 ${
                  isNapkinMode
                    ? 'bg-amber-50 text-amber-900 border-amber-300 ring-1 ring-amber-300/60 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium'
                }`}
              >
                <span>Quick Napkin</span>
              </button>

              {/* Customize Layout Popover Button */}
              <AnalyzerLayoutCustomizer
                sectionOrder={analyzerSectionOrder}
                hiddenSections={hiddenAnalyzerSections}
                onToggleVisibility={toggleAnalyzerSectionVisibility}
                onMoveSection={moveAnalyzerSection}
                onApplyPreset={(preset) => {
                  applyAnalyzerLayoutPreset(preset, strategy);
                  trackPrivacySafeEvent('analyzer_mode_switched', {
                    mode: preset === 'napkin' ? 'napkin' : 'deep_dive',
                  });
                }}
                activeOverrides={activeOverrides}
                isDistressedSource={isDistressedSource}
                strategy={strategy}
                developmentExitMode={strategy === 'Development' ? developmentExitMode : undefined}
              />

              <span className="text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-full flex items-center gap-1 whitespace-nowrap shrink-0">
                <Scale className="w-3.5 h-3.5 text-slate-500 shrink-0" /> SARS 2024–2026 Brackets
              </span>
            </div>
          </div>

          {editingDealId && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950 text-xs shadow-2xs animate-fadeIn">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Editing active pipeline deal: <strong>&ldquo;{title || 'Selected Deal'}&rdquo;</strong>. Modify any prices, quotes, yields, or amenities below.
                </span>
              </div>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="text-xs font-semibold px-3 py-1 bg-white hover:bg-amber-100 border border-amber-300 text-amber-800 rounded-lg shrink-0 self-start sm:self-auto transition-colors"
              >
                Cancel Edit
              </button>
            </div>
          )}

          <form ref={formRef} onSubmit={handleSaveOpportunity} noValidate className="space-y-6">
            {/* General Property Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Deal / Property Name *</label>
                <input
                  type="text"
                  name="opportunityTitle"
                  autoComplete="off"
                  required
                  placeholder="e.g. Green Point 2-Bed Repo"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Street Address</label>
                <AddressAutocompleteInput
                  name="propertyAddress"
                  placeholder="e.g. 14 Somerset Road"
                  value={address}
                  onChange={setAddress}
                  onPlaceSelected={handlePlaceSelected}
                  onManualEdit={clearTransientMapsState}
                  onConfiguredChange={setMapsConfigured}
                  matchFeedback={addressMatchFeedback}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div>
                <InvestmentNodeSelect
                  value={city}
                  province={province}
                  onChange={(newCity, newProvince) => {
                    const nextNodeId = resolveStrictInvestmentNodeId(newCity, newProvince);
                    setCity(newCity);
                    setProvince(newProvince);
                    setInvestmentNodeId(nextNodeId);
                    updateAnalyzerDraft({
                      city: newCity,
                      province: newProvince,
                      investmentNodeId: nextNodeId,
                    });
                  }}
                  showProfileBanner={false}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Deal Sourcing Channel</label>
                <select
                  value={source}
                  onChange={(e) => handleSourceChange(e.target.value as DealSource)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                >
                  <option value="Sheriff Auction">Sheriff Auction (Sale in Execution)</option>
                  <option value="High-Street Auction">Private / High-Street Auction</option>
                  <option value="Distressed Sale / Repo">Distressed Sale / Bank Repo</option>
                  <option value="iGrow Rentals">iGrow Rentals (Off-Plan/Sectional)</option>
                  <option value="Private Agent">Private Agent / MLS</option>
                  <option value="Direct Owner">Direct Owner</option>
                </select>
              </div>
            </div>

            {/* Selected Investment Node Profile & Regional Compliance Strip */}
            {!isNapkinMode && (
              <InvestmentNodeBanner
                city={city}
                province={province}
                liveInputs={{
                  strategy,
                  purchasePrice,
                  openMarketValue,
                  grossYield:
                    strategy === 'Development'
                      ? calculatedMetrics.devYieldOnCostPercent
                      : calculatedMetrics.grossYield,
                  vacancyRatePercent: vacancyRate,
                  annualCapitalGrowthPercent: annualCapitalGrowth,
                  monthlyRatesZAR: monthlyRates,
                  purchasePricePerSqm:
                    strategy === 'Development'
                      ? calculatedMetrics.devTdcPerSqmZAR
                      : calculatedMetrics.purchasePricePerSqm,
                }}
                onApplyNodeBenchmarks={handleApplyNodeBenchmarks}
              />
            )}

            {/* Investment Strategy & Property Title Type 2-Column Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Investment Strategy: Buy & Hold Rental vs Buy & Flip vs Hybrid BRRRR */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Investment Strategy & Exit Horizon
                    </label>
                  </div>
                  <span className="text-[10px] text-slate-500">Tailors carrying burn rate vs 20/30-yr projection models</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'Rental' as const, label: 'Buy & Hold Rental', icon: Building2, desc: 'Long-term cash flow & equity compounding' },
                      { id: 'Flip' as const, label: 'Buy & Flip', icon: Hammer, desc: 'Short-term renovation & capital liquidation' },
                      { id: 'BRRRR' as const, label: 'Hybrid BRRRR', icon: RefreshCw, desc: 'Rehab, refinance & compound hold' },
                      { id: 'Development' as const, label: 'Development', icon: HardHat, desc: 'Subdivision, cluster, infill & bulk conversion' },
                    ] as const
                  ).map((st) => {
                    const StrategyIcon = st.icon;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleStrategyChange(st.id)}
                        className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all text-left border cursor-pointer ${
                          strategy === st.id
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs font-bold'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="font-bold flex items-center gap-1.5">
                          <StrategyIcon className="w-3.5 h-3.5" />
                          <span>{st.label}</span>
                        </div>
                        <div className={`text-[10px] truncate mt-0.5 ${strategy === st.id ? 'text-slate-300' : 'text-slate-500'}`}>
                          {st.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Property Title Type & Governance OR Development Scheme & Tax Structure */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                {strategy === 'Development' ? (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        <HardHat className="w-4 h-4 text-slate-500" />
                        <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          Development Scheme &amp; Tax Structure
                        </label>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isVatRegisteredDeveloper}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsVatRegisteredDeveloper(checked);
                            updateAnalyzerDraft({ isVatRegisteredDeveloper: checked });
                          }}
                          className="w-3 h-3 rounded text-slate-700 focus:ring-slate-500 cursor-pointer"
                        />
                        <span>VAT-Registered Developer (15% Output VAT)</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'Subdivision & Cluster' as const, label: 'Subdivision Cluster', icon: Home },
                          { id: 'Sectional Title Apartments' as const, label: 'Sectional Title', icon: Building2 },
                          { id: 'Township Micro-Units (Infill)' as const, label: 'Township Infill', icon: Building2 },
                          { id: 'Commercial-to-Residential Conversion' as const, label: 'Comm-to-Resi', icon: Warehouse },
                        ] as const
                      ).map((dt) => {
                        const DevIcon = dt.icon;
                        return (
                          <button
                            key={dt.id}
                            type="button"
                            onClick={() => {
                              setDevelopmentType(dt.id);
                              updateAnalyzerDraft({ developmentType: dt.id });
                            }}
                            className={`px-2.5 py-2 rounded-lg text-xs font-semibold transition-all text-center border flex items-center justify-center gap-1.5 cursor-pointer ${
                              developmentType === dt.id
                                ? 'bg-slate-900 text-white border-slate-900 shadow-2xs font-bold'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <DevIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="whitespace-nowrap">{dt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-emerald-600" />
                        <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          Property Title Type &amp; Governance
                        </label>
                      </div>
                      <span className="text-[10px] text-slate-500">STSMA Schemes vs Freehold Standalone</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'Sectional Title Apartment', label: 'Sectional Title', icon: Building2 },
                          { id: 'Freehold House', label: 'Freehold House', icon: Home },
                          { id: 'Townhouse / Cluster', label: 'Townhouse / Cluster', icon: Warehouse },
                          { id: 'Multi-unit Commercial', label: 'Commercial', icon: Briefcase },
                        ] as const
                      ).map((pt) => {
                        const TypeIcon = pt.icon;
                        return (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() => {
                              setPropertyType(pt.id);
                              if (pt.id === 'Freehold House') {
                                setMonthlyLevies(0);
                                const newIns = annualInsurance > 0 ? annualInsurance : 7_200;
                                setAnnualInsurance(newIns);
                                updateAnalyzerDraft({ monthlyLevies: 0, annualInsurance: newIns });
                              } else {
                                setAnnualInsurance(0);
                                updateAnalyzerDraft({ annualInsurance: 0 });
                              }
                            }}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all text-center border flex items-center justify-center gap-1.5 cursor-pointer ${
                              propertyType === pt.id
                                ? 'bg-slate-900 text-white border-slate-900 shadow-2xs font-bold'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <TypeIcon className="w-3.5 h-3.5" />
                            <span>{pt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Unit Count & Total Floor Area (m²) Inputs for Multi-Unit / Bulk SPVs */}
                <div className="pt-2 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1 gap-1.5 flex-wrap">
                      <label className="text-[11px] font-semibold text-slate-700">
                        {strategy === 'Development' ? 'Planned Units (Qty) *' : 'Units (Qty)'}
                      </label>
                      {section13UiState.dealUnitCount >= 5 ? (
                        <span
                          data-testid="units-sec13-hint"
                          className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded"
                        >
                          ≥5 Units (Sec 13sex)
                        </span>
                      ) : section13UiState.meetsTrackedFiveUnitThreshold ? (
                        <span
                          data-testid="units-sec13-hint"
                          className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded"
                        >
                          ≥5 Units incl. Portfolio ({section13UiState.totalTrackedUnits} total)
                        </span>
                      ) : null}
                    </div>
                    <input
                      type="number"
                      name="numberOfUnits"
                      autoComplete="off"
                      min="1"
                      step="1"
                      value={numberOfUnits}
                      onChange={(e) => {
                        const val = Math.max(1, Math.round(Number(e.target.value) || 1));
                        setNumberOfUnits(val);
                        if (strategy === 'Development' && floorAreaSqm / val < 24) {
                          const nextArea = val * 65;
                          setFloorAreaSqm(nextArea);
                          updateAnalyzerDraft({ numberOfUnits: val, floorAreaSqm: nextArea });
                        } else {
                          updateAnalyzerDraft({ numberOfUnits: val });
                        }
                      }}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900"
                    />
                    <div
                      role="group"
                      aria-label="Unit Count Presets"
                      className="grid grid-cols-5 gap-1 mt-1.5"
                    >
                      {[1, 2, 4, 5, 8].map((qty) => {
                        const isActive = numberOfUnits === qty;
                        const isSec13Threshold = qty === 5;
                        return (
                          <button
                            key={qty}
                            type="button"
                            data-testid={`analyzer-units-${qty}`}
                            aria-pressed={isActive}
                            title={
                              isSec13Threshold
                                ? '5 Units — SARS Section 13sex Tax Shield threshold'
                                : `${qty} ${qty === 1 ? 'Unit' : 'Units'}`
                            }
                            onClick={() => {
                              setNumberOfUnits(qty);
                              if (strategy === 'Development' && floorAreaSqm / qty < 24) {
                                const nextArea = qty * 65;
                                setFloorAreaSqm(nextArea);
                                updateAnalyzerDraft({ numberOfUnits: qty, floorAreaSqm: nextArea });
                              } else {
                                updateAnalyzerDraft({ numberOfUnits: qty });
                              }
                            }}
                            className={`text-[10px] py-1 px-1 rounded-md font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                              isActive
                                ? isSec13Threshold
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                  : 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                                : isSec13Threshold
                                ? 'bg-emerald-100/80 text-emerald-900 border-emerald-400 hover:bg-emerald-200/80'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {isSec13Threshold ? '5 · 13s' : qty}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-700">
                        {strategy === 'Development' ? 'Total Buildable Bulk (m²) *' : 'Total Size (m²)'}
                      </label>
                      <span className="text-[10px] text-slate-400">
                        {strategy === 'Development' && numberOfUnits > 0 && floorAreaSqm > 0
                          ? `Avg ${Math.round(floorAreaSqm / numberOfUnits)} m²/unit`
                          : 'Optional (e.g. 420)'}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        name="floorAreaSqm"
                        autoComplete="off"
                        min="0"
                        step="any"
                        placeholder="0"
                        value={floorAreaSqm || ''}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setFloorAreaSqm(val);
                          updateAnalyzerDraft({ floorAreaSqm: val });
                        }}
                        className="w-full text-xs px-3 pr-8 py-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900"
                      />
                      <span className="absolute right-2.5 top-2 text-[11px] text-slate-400 font-bold">m²</span>
                    </div>
                    {strategy === 'Development' && numberOfUnits > 0 && floorAreaSqm / numberOfUnits < 24 && (
                      <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 flex-wrap">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                          <span>
                            Avg {Math.round(floorAreaSqm / numberOfUnits)} m²/unit is below SA 24 m² micro-unit minimum —{' '}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextArea = numberOfUnits * 65;
                              setFloorAreaSqm(nextArea);
                              updateAnalyzerDraft({ floorAreaSqm: nextArea });
                            }}
                            className="font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer"
                          >
                            [Set to {numberOfUnits * 65} m² (65 m²/unit)]
                          </button>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {strategy !== 'Development' &&
                  (propertyType === 'Sectional Title Apartment' || propertyType === 'Townhouse / Cluster') && (
                    <div className="pt-2 border-t border-slate-200/80">
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          <span>Scheduled Body Corporate AGM Date</span>
                        </label>
                        <span className="text-[10px] text-slate-500 font-medium">
                          Auto-schedules reminder task 14 days prior to AGM
                        </span>
                      </div>
                      <input
                        type="date"
                        name="agmDate"
                        autoComplete="off"
                        value={agmDate}
                        onChange={(e) => setAgmDate(e.target.value)}
                        className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                  )}
              </div>
            </div>

            {/* Valuation vs. Purchase Price & Built-in Equity OR Land Acquisition vs. Completed Scheme GDV */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    {strategy === 'Development'
                      ? 'Land Price vs. Target Sale Value'
                      : 'Market Value vs. Offer Price'}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500">
                  {strategy === 'Development'
                    ? 'Raw Land / Erf Bid vs. Completed Scheme Gross Development Value'
                    : 'Lightstone CMA / Bank Valuation Baseline'}
                </span>
              </div>

              {strategy === 'Development' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* 1. Raw Land / Site Acquisition Price (ZAR) */}
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1 flex-wrap">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Raw Land / Site Acquisition Price (ZAR) *
                      </label>
                      <label
                        className={`inline-flex items-center gap-1 cursor-pointer text-[10px] font-semibold px-1.5 py-0.5 rounded border transition-colors select-none ${
                          isVatInclusiveDeveloperSale
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                        }`}
                        title="VAT-registered seller — SARS Transfer Duty is R 0"
                      >
                        <input
                          type="checkbox"
                          checked={isVatInclusiveDeveloperSale}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsVatInclusiveDeveloperSale(checked);
                            updateAnalyzerDraft({ isVatInclusiveDeveloperSale: checked });
                          }}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-3 h-3 cursor-pointer"
                        />
                        <span>VAT-Incl. Land (R0 Duty)</span>
                      </label>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="purchasePriceZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={purchasePrice}
                        onChange={(e) => handlePurchasePriceChange(Number(e.target.value))}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Land + Legal/Duty: <strong>{formatZAR(calculatedMetrics.devLandAndAcquisitionZAR)}</strong> ({formatZAR(Math.round(purchasePrice / Math.max(1, numberOfUnits)))} / unit stand cost)
                    </span>
                  </div>

                  {/* 2. Completed Scheme GDV (Incl. VAT) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        className="text-[11px] font-semibold text-slate-700"
                        title="Completed Scheme Gross Development Value (GDV)"
                      >
                        Target Sale Value (ZAR, {isVatRegisteredDeveloper ? '15% VAT Incl.' : 'Exempt'}) *
                      </label>
                      <span className="text-[10px] text-amber-700 font-semibold">
                        Avg {formatZAR(calculatedMetrics.devAvgUnitPriceZAR)}/unit
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="targetExitPriceZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={targetExitPrice}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setTargetExitPrice(val);
                          setOpenMarketValue(val);
                          if (useUnknownArrearsBuffer) {
                            const buffered = calculateUnknownArrearsBufferZAR(val, 10);
                            setMunicipalArrears(buffered);
                            updateAnalyzerDraft({ targetExitPrice: val, openMarketValue: val, municipalArrears: buffered });
                          } else {
                            updateAnalyzerDraft({ targetExitPrice: val, openMarketValue: val });
                          }
                        }}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    <span
                      className="text-[10px] text-slate-500 mt-1 block"
                      title="Net Realizable Gross Development Value (GDV)"
                    >
                      Net Sale Value (after VAT &amp; comm): <strong>{formatZAR(calculatedMetrics.devNetRealizableGdvZAR)}</strong>
                    </span>
                  </div>

                  {/* 3. Gross Development Spread & POC % Callout */}
                  <div
                    className={`p-3 rounded-xl border flex flex-col justify-between transition-colors ${
                      calculatedMetrics.devPocPercent >= (investorProfile?.minDevelopmentPocPercent ?? 20)
                        ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950 shadow-2xs'
                        : calculatedMetrics.devNetProfitBeforeTaxZAR > 0
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : 'bg-rose-50 border-rose-300 text-rose-950'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="text-[10px] font-extrabold uppercase tracking-wider"
                        title="Development Spread (GDV vs. TDC)"
                      >
                        Project Margin (Sale Value vs. Build Cost)
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          calculatedMetrics.devPocPercent >= (investorProfile?.minDevelopmentPocPercent ?? 20)
                            ? 'bg-emerald-200/80 text-emerald-900'
                            : calculatedMetrics.devNetProfitBeforeTaxZAR > 0
                            ? 'bg-amber-200/80 text-amber-900'
                            : 'bg-rose-200 text-rose-900'
                        }`}
                      >
                        {calculatedMetrics.devPocPercent >= 0 ? '+' : ''}
                        {formatPercent(calculatedMetrics.devPocPercent)} POC (Hurdle {investorProfile?.minDevelopmentPocPercent ?? 20}%)
                      </span>
                    </div>
                    <div className="text-lg font-black mt-1 tabular-nums">
                      {formatZAR(calculatedMetrics.devNetProfitBeforeTaxZAR)}{' '}
                      <span className="text-xs font-bold opacity-80">Pre-Tax Profit</span>
                    </div>
                    <div className="text-[10px] font-semibold opacity-90 flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span title="Total Development Cost (TDC)">Build Cost: {formatZAR(calculatedMetrics.devTdcZAR)}</span>
                      <span>&bull;</span>
                      <span title="Total Development Cost (TDC) per m²">{formatZAR(calculatedMetrics.devTdcPerSqmZAR)}/m² Build</span>
                      <span>&bull;</span>
                      <span>Margin: {formatPercent(calculatedMetrics.devMarginPercent)}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Open Market Value (ZAR) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-700">Open Market Value (ZAR) *</label>
                      <span className="text-[10px] text-slate-400">Professional Valuation</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="openMarketValueZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={openMarketValue}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setOpenMarketValue(val);
                          if (useUnknownArrearsBuffer) {
                            const buffered = calculateUnknownArrearsBufferZAR(val, 10);
                            setMunicipalArrears(buffered);
                            updateAnalyzerDraft({ openMarketValue: val, municipalArrears: buffered });
                          } else {
                            updateAnalyzerDraft({ openMarketValue: val });
                          }
                        }}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  {/* Target Purchase Price / Max Bid (ZAR) */}
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1 flex-wrap">
                      <label className="text-[11px] font-semibold text-slate-700">Target Purchase Price / Max Bid (ZAR) *</label>
                      <label
                        className={`inline-flex items-center gap-1 cursor-pointer text-[10px] font-semibold px-1.5 py-0.5 rounded border transition-colors select-none ${
                          isVatInclusiveDeveloperSale
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                        }`}
                        title="VAT-registered developer / off-plan sale — SARS Transfer Duty is R 0"
                      >
                        <input
                          type="checkbox"
                          checked={isVatInclusiveDeveloperSale}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsVatInclusiveDeveloperSale(checked);
                            updateAnalyzerDraft({ isVatInclusiveDeveloperSale: checked });
                          }}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-3 h-3 cursor-pointer"
                        />
                        <span>Developer / VAT-Incl. (R0 Transfer Duty)</span>
                      </label>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="purchasePriceZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={purchasePrice}
                        onChange={(e) => handlePurchasePriceChange(Number(e.target.value))}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  {/* Calculated Built-in Equity Highlight Callout */}
                  <div
                    className={`p-3 rounded-xl border flex flex-col justify-between transition-colors ${
                      calculatedBuiltInEquity.builtInEquityZAR > 0
                        ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950 shadow-2xs'
                        : calculatedBuiltInEquity.builtInEquityZAR === 0
                        ? 'bg-slate-100 border-slate-300 text-slate-800'
                        : 'bg-rose-50 border-rose-300 text-rose-950'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider">
                        Built-in Equity (Capital Upside)
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                          calculatedBuiltInEquity.builtInEquityZAR > 0
                            ? 'bg-emerald-200/80 text-emerald-900'
                            : 'bg-rose-200 text-rose-900'
                        }`}
                      >
                        {calculatedBuiltInEquity.builtInEquityPercent >= 0 ? '+' : ''}
                        {formatPercent(calculatedBuiltInEquity.builtInEquityPercent)} Below Valuation
                      </span>
                    </div>
                    <div className="text-lg font-black mt-1">
                      {formatZAR(calculatedBuiltInEquity.builtInEquityZAR)}
                    </div>
                    {(floorAreaSqm > 0 || numberOfUnits > 1) ? (
                      <div className="text-[10px] font-semibold opacity-90 flex flex-wrap items-center gap-1.5 mt-0.5">
                        {floorAreaSqm > 0 && (
                          <span>
                            Bid: {formatZAR(calculatedMetrics.purchasePricePerSqm)}/m² vs Val: {formatZAR(calculatedMetrics.valuationPerSqm)}/m²
                          </span>
                        )}
                        {floorAreaSqm > 0 && numberOfUnits > 1 && <span>&bull;</span>}
                        {numberOfUnits > 1 && (
                          <span>
                            Avg {formatZAR(calculatedMetrics.averagePricePerUnit)} / unit ({numberOfUnits} units)
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[10px] opacity-80 block">
                        {calculatedBuiltInEquity.builtInEquityZAR > 0
                          ? 'Immediate equity cushion upon transfer'
                          : 'Target bid equals or exceeds market valuation'}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Pinned Baseline Operational Cash Flow (Gross Rent, Levies & Municipal Rates) */}
            {strategy !== 'Development' && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Monthly Rent &amp; Running Costs
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-medium">
                    Primary recurring revenue &amp; municipality carrying baselines
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Est. Gross Monthly Rent</label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="monthlyRentZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={monthlyRent}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setMonthlyRent(val);
                          updateAnalyzerDraft({ monthlyRent: val });
                        }}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                    {numberOfUnits > 1 && monthlyRent > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-700">
                        <span className="bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded tabular-nums">
                          Rent / Unit: {formatZAR(Math.round(monthlyRent / numberOfUnits))}/mo
                        </span>
                      </div>
                    )}
                  </div>

                  {propertyType === 'Freehold House' ? (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[11px] font-semibold text-slate-700">Annual Building Insurance (ZAR)</label>
                        <span className="text-[9px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-1 rounded">
                          R{Math.round((annualInsurance || 0) / 12).toLocaleString()}/mo
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                        <input
                          type="number"
                          name="annualInsuranceZAR"
                          autoComplete="off"
                          min="0"
                          step="any"
                          value={annualInsurance}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setAnnualInsurance(val);
                            updateAnalyzerDraft({ annualInsurance: val });
                          }}
                          className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">Monthly Levies (BC)</label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                        <input
                          type="number"
                          name="monthlyLeviesZAR"
                          autoComplete="off"
                          min="0"
                          step="any"
                          value={monthlyLevies}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setMonthlyLevies(val);
                            updateAnalyzerDraft({ monthlyLevies: val });
                          }}
                          className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Rates &amp; Taxes (City)</label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs text-slate-400 font-bold">R</span>
                      <input
                        type="number"
                        name="monthlyRatesZAR"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={monthlyRates}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setMonthlyRates(val);
                          updateAnalyzerDraft({ monthlyRates: val });
                        }}
                        className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-semibold text-slate-900 bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Optional Zoning & Rights Envelope for Freehold/Commercial/Infill deals */}
            {strategy !== 'Development' && propertyType !== 'Sectional Title Apartment' && (
              <ZoningEnvelopeSubPanel
                zoningProfile={zoningProfile}
                onUpdateZoning={handleUpdateZoning}
                onApplyPreset={handleApplyZoningPreset}
                plannedBuildableSqm={floorAreaSqm || 150}
                plannedUnits={numberOfUnits || 1}
                preApprovalMonths={holdingPeriodMonths || 6}
                onSetPreApprovalMonths={(months) => {
                  setHoldingPeriodMonths(months);
                  updateAnalyzerDraft({ holdingPeriodMonths: months });
                }}
                isCollapsible={true}
                defaultOpen={
                  strategy === 'Flip'
                    ? Boolean((numberOfUnits || 1) > 1 || zoningProfile?.requiresRezoning)
                    : Boolean(zoningProfile)
                }
              />
            )}

            {/* Hybrid BRRRR Post-Rehab Refinance Modeling Panel */}
            {strategy === 'BRRRR' && (
              <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-slate-500 shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Hybrid BRRRR Post-Rehab Refinance Engine
                      </h4>
                      <span className="text-[10px] text-slate-500">
                        Model bank refinance proceeds on stabilized ARV, trapped capital &amp; post-refi cashflow
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-slate-800 bg-white px-2.5 py-0.5 rounded border border-slate-200 font-mono">
                      Refinance Loan: {formatZAR(calculatedMetrics.brrrrRefinanceLoanZAR)}
                    </span>
                    <span className="font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 font-mono">
                      Cash Left in Deal: {formatZAR(calculatedMetrics.brrrrCashLeftInDealZAR)}
                    </span>
                    <span className={`font-bold px-2.5 py-0.5 rounded border font-mono ${
                      calculatedMetrics.brrrrPostRefiCashflowZAR >= 0
                        ? 'text-emerald-900 bg-emerald-100/80 border-emerald-300'
                        : 'text-rose-900 bg-rose-100/80 border-rose-300'
                    }`}>
                      Post-Refi Cashflow: {formatZAR(calculatedMetrics.brrrrPostRefiCashflowZAR)}/mo
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-7 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-bold text-slate-800">
                        Post-Rehab Refinance LTV (%)
                      </label>
                      <span className="font-mono font-extrabold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {refinanceLtvPercent}% of ARV
                      </span>
                    </div>
                    <input
                      type="range"
                      min="50"
                      max="90"
                      step="5"
                      value={refinanceLtvPercent}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setRefinanceLtvPercent(val);
                        updateAnalyzerDraft({ refinanceLtvPercent: val });
                      }}
                      className="w-full accent-slate-700 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
                    />
                    <div className="flex justify-between text-[9px] text-slate-500 font-medium px-0.5">
                      <span>50% (Conservative)</span>
                      <span>70% (Standard Bank Refi)</span>
                      <span>75% (Target)</span>
                      <span>80%</span>
                      <span>90% (Aggressive)</span>
                    </div>
                  </div>

                  <div className="md:col-span-5 grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Equity Recycled</span>
                      <span className="font-black text-emerald-700 font-mono">
                        {formatZAR(calculatedMetrics.brrrrEquityExtractedZAR)}
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Post-Refi Bond ({interestRate}%)</span>
                      <span className="font-black text-slate-900 font-mono">
                        {formatZAR(calculatedMetrics.brrrrPostRefiBondPaymentZAR)}/mo
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Dynamic Modular Underwriting Sections (Hide, Show & Reorder) */}
            {analyzerSectionOrder
              .filter(
                (id) =>
                  !hiddenAnalyzerSections.includes(id) ||
                  (id === 'auctionDistressed' && isDistressedSource)
              )
              .map((sectionId) => renderModularSection(sectionId))}

            {/* Real-time Calculation Result Bar */}
            <div id="analyzer-results" className="scroll-mt-28 p-4 sm:p-5 rounded-xl bg-slate-900 text-white border border-slate-800 shadow-xs space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-800">
                <div className="text-xs uppercase font-semibold text-emerald-400 tracking-wider flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-emerald-400" />
                  Deal Summary &amp; Returns
                </div>
                <div className="flex items-center gap-2">
                  {isSection13Eligible && (
                    <span className="text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-md inline-flex items-center tabular-nums">
                      Sec 13sex Active: +{formatZAR(calculatedSection13.annualTaxSavingsZAR)}/yr Shield
                    </span>
                  )}
                </div>
              </div>

              {/* Prominent Day-1 Initial Capital Required Hero Banner */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center bg-slate-800/70 p-3.5 rounded-xl border border-slate-700/80">
                <div className="lg:col-span-5 flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-md border flex items-center justify-center shrink-0 ${
                    isReserveSufficient
                      ? 'bg-slate-800 border-slate-700 text-emerald-400'
                      : 'bg-slate-800 border-slate-700 text-rose-400'
                  }`}>
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        {strategy === 'Development'
                          ? 'Developer Equity Contribution Required'
                          : 'Initial Capital Required (Day 1)'}
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border tabular-nums ${
                        isReserveSufficient
                          ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/60'
                          : 'bg-rose-950/80 text-rose-300 border-rose-800/60'
                      }`}>
                        {isReserveSufficient
                          ? `Reserve Surplus: +${formatZAR(reserveDelta)}`
                          : `Reserve Shortfall: -${formatZAR(Math.abs(reserveDelta))}`}
                      </span>
                    </div>
                    <div className="text-2xl font-bold text-white tabular-nums tracking-tight mt-0.5">
                      {formatZAR(
                        strategy === 'Development'
                          ? calculatedMetrics.devEquityRequiredZAR
                          : calculatedMetrics.initialCapitalRequired
                      )}
                    </div>
                  </div>
                </div>

                {strategy === 'Development' ? (
                  <div className="lg:col-span-7 flex flex-wrap items-center gap-2 text-[11px] text-slate-300 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
                    <span className="font-semibold text-slate-400">Development Capital Stack:</span>
                    <span
                      className="bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-white tabular-nums"
                      title="Total Development Cost (TDC)"
                    >
                      Total Build Cost: <strong className="text-white font-semibold">{formatZAR(calculatedMetrics.devTdcZAR)}</strong>
                    </span>
                    <span className="text-slate-500">-</span>
                    <span className="bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-white tabular-nums">
                      Senior Debt ({seniorDebtLtcPercent}% LTC): <strong className="text-emerald-400 font-semibold">{formatZAR(calculatedMetrics.devSeniorFacilityLimitZAR)}</strong>
                    </span>
                    <span className="text-slate-500">=</span>
                    <span className="bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-white tabular-nums">
                      Equity Req: <strong className="text-white font-semibold">{formatZAR(calculatedMetrics.devEquityRequiredZAR)}</strong>
                    </span>
                    <span className="text-slate-400 text-[10px] block w-full mt-1 border-t border-slate-800 pt-1">
                      Land &amp; Legal: <strong className="text-white tabular-nums">{formatZAR(calculatedMetrics.devLandAndAcquisitionZAR)}</strong> &bull; Hard Build: <strong className="text-white tabular-nums">{formatZAR(calculatedMetrics.devHardBuildCostZAR)}</strong> &bull; Soft &amp; Bulk: <strong className="text-white tabular-nums">{formatZAR(calculatedMetrics.devSoftCostsZAR)}</strong>
                    </span>
                  </div>
                ) : (
                <div className="lg:col-span-7 flex flex-wrap items-center gap-2 text-[11px] text-slate-300 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
                  <span className="font-semibold text-slate-400">Day-1 Outlay Breakdown:</span>
                  <span className="bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-white tabular-nums">
                    Deposit: <strong className="text-emerald-400 font-semibold">{formatZAR(calculatedMetrics.cashDeposit)}</strong>
                  </span>
                  <span className="text-slate-500">+</span>
                  <span className="bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-white tabular-nums">
                    SARS Duty: <strong className="text-slate-200 font-semibold">{formatZAR(calculatedMetrics.transferDutyZAR)}</strong>
                  </span>
                  <span className="text-slate-500">+</span>
                  <span className="bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-white tabular-nums">
                    Legal &amp; Bond Fees: <strong className="text-slate-200 font-semibold">{formatZAR(calculatedCosts.conveyancingFee + calculatedCosts.bondRegistrationFee + calculatedCosts.deedsOfficeFee + calculatedCosts.ficaSundries)}</strong>
                  </span>
                  <span className="text-slate-500">+</span>
                  <span className="bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-white tabular-nums">
                    Rehab/Capex: <strong className="text-amber-400 font-semibold">{formatZAR(rehabCost)}</strong>
                  </span>
                  {auctioneerCommission > 0 && (
                    <>
                      <span className="text-slate-500">+</span>
                      <span className="bg-slate-800 px-2 py-0.5 rounded border border-amber-600/40 text-amber-200 tabular-nums">
                        {isSheriffAuction ? 'Sheriff Fee:' : 'Auction Fee:'}{' '}
                        <strong className="text-amber-300 font-semibold">{formatZAR(auctioneerCommission)}</strong>
                      </span>
                    </>
                  )}
                  {municipalArrears > 0 && (
                    <>
                      <span className="text-slate-500">+</span>
                      <span className="bg-slate-800 px-2 py-0.5 rounded border border-rose-600/40 text-rose-200 tabular-nums">
                        Rates Arrears: <strong className="text-rose-300 font-semibold">{formatZAR(municipalArrears)}</strong>
                      </span>
                    </>
                  )}
                  {(calculatedMetrics.evictionLegalCostZAR ?? 0) > 0 && (
                    <>
                      <span className="text-slate-500">+</span>
                      <span className="bg-slate-800 px-2 py-0.5 rounded border border-rose-600/40 text-rose-200 tabular-nums">
                        PIE Act Eviction: <strong className="text-rose-300 font-semibold">{formatZAR(calculatedMetrics.evictionLegalCostZAR ?? 0)}</strong>
                      </span>
                    </>
                  )}
                  <span className="text-slate-400 text-[10px] block w-full mt-1 border-t border-slate-800 pt-1">
                    Liquid Capital Reserve: <strong className="text-white tabular-nums">{formatZAR(liquidCapitalReserve)}</strong>
                    {isReserveSufficient
                      ? ' • Capital buffer intact for emergency reserves.'
                      : ' • Outlay exceeds current liquid reserve; external syndicate/funder needed.'}
                  </span>
                </div>
                )}
              </div>

              {/* Standard Performance & Returns Metric Badges */}
              <AnalyzerResultsGrid
                strategy={strategy}
                builtInEquityZAR={calculatedBuiltInEquity.builtInEquityZAR}
                builtInEquityPercent={calculatedBuiltInEquity.builtInEquityPercent}
                totalAcquisitionCost={calculatedCosts.totalAcquisitionCost - calculatedCosts.transferDuty + calculatedMetrics.transferDutyZAR + rehabCost + (auctioneerCommission || 0) + (municipalArrears || 0)}
                grossYield={calculatedMetrics.grossYield}
                capRate={calculatedMetrics.capRate}
                monthlyCashFlow={calculatedMetrics.monthlyCashFlow}
                projectedFlipNetProfit={calculatedMetrics.projectedFlipNetProfit}
                projectedFlipRoi={calculatedMetrics.projectedFlipRoi}
                bondTermYears={bondTermYears}
                netEquityFinal={calculatedProjections[calculatedProjections.length - 1]?.netEquity || 0}
                isSection13Eligible={
                  strategy === 'Development'
                    ? developmentExitMode !== 'Build-to-Sell' && Boolean(calculatedMetrics.devIsSection13SexEligible)
                    : strategy === 'Flip'
                    ? false
                    : isSection13Eligible
                }
                section13AnnualSavings={
                  strategy === 'Development'
                    ? developmentExitMode !== 'Build-to-Sell' && calculatedMetrics.devIsSection13SexEligible
                      ? calculatedMetrics.devSection13SexAnnualShieldZAR
                      : 0
                    : strategy === 'Flip'
                    ? 0
                    : calculatedSection13.annualTaxSavingsZAR
                }
                section13TwentyYearSavings={
                  strategy === 'Development'
                    ? developmentExitMode !== 'Build-to-Sell' && calculatedMetrics.devIsSection13SexEligible
                      ? calculatedMetrics.devSection13SexAnnualShieldZAR * 20
                      : 0
                    : strategy === 'Flip'
                    ? 0
                    : calculatedSection13.twentyYearCumulativeSavingsZAR
                }
                netRoi={calculatedMetrics.netRoi}
                minNetRoiHurdle={investorProfile?.minNetRoiPercent ?? 8}
                dscr={calculatedMetrics.dscr}
                minDscrHurdle={investorProfile?.minDscr ?? 1.2}
                fiveYearIrrPercent={calculatedMetrics.fiveYearIrrPercent}
                purchasePricePerSqm={calculatedMetrics.purchasePricePerSqm}
                valuationPerSqm={calculatedMetrics.valuationPerSqm}
                numberOfUnits={numberOfUnits}
                averagePricePerUnit={calculatedMetrics.averagePricePerUnit}
                rehabCostPerUnit={calculatedMetrics.rehabCostPerUnit}
                allInCostPerUnit={calculatedMetrics.allInCostPerUnit}
                annualizedFlipRoi={calculatedMetrics.annualizedFlipRoi}
                monthlyHoldingBurnZAR={calculatedMetrics.monthlyHoldingBurnZAR}
                holdingPeriodMonths={holdingPeriodMonths}
                brrrrPostRefiCashflowZAR={calculatedMetrics.brrrrPostRefiCashflowZAR}
                brrrrEquityExtractedZAR={calculatedMetrics.brrrrEquityExtractedZAR}
                brrrrCashLeftInDealZAR={calculatedMetrics.brrrrCashLeftInDealZAR}
                brrrrRefinanceLoanZAR={calculatedMetrics.brrrrRefinanceLoanZAR}
                devTdcZAR={calculatedMetrics.devTdcZAR}
                devTdcPerSqmZAR={calculatedMetrics.devTdcPerSqmZAR}
                devTdcPerUnitZAR={calculatedMetrics.devTdcPerUnitZAR}
                devGdvInclVatZAR={calculatedMetrics.devGdvInclVatZAR}
                devAvgUnitPriceZAR={calculatedMetrics.devAvgUnitPriceZAR}
                devNetProfitBeforeTaxZAR={calculatedMetrics.devNetProfitBeforeTaxZAR}
                devPocPercent={calculatedMetrics.devPocPercent}
                devMarginPercent={calculatedMetrics.devMarginPercent}
                devYieldOnCostPercent={calculatedMetrics.devYieldOnCostPercent}
                devSoftCostsZAR={calculatedMetrics.devSoftCostsZAR}
                devHardBuildCostZAR={calculatedMetrics.devHardBuildCostZAR}
                devTotalCarryingCostZAR={calculatedMetrics.devTotalCarryingCostZAR}
                devContingencyZAR={calculatedMetrics.devContingencyZAR}
                devSeniorFacilityLimitZAR={calculatedMetrics.devSeniorFacilityLimitZAR}
                devUnitsRequiredForDebtWipeout={calculatedMetrics.devUnitsRequiredForDebtWipeout}
                devUnitsRetainedCount={calculatedMetrics.devUnitsRetainedCount}
                devIsSection13SexEligible={calculatedMetrics.devIsSection13SexEligible}
                devSection13SexAnnualShieldZAR={calculatedMetrics.devSection13SexAnnualShieldZAR}
                minDevPocHurdle={investorProfile?.minDevPocPercent ?? investorProfile?.minDevelopmentPocPercent ?? 20}
                minDevYocHurdle={investorProfile?.minDevYocPercent ?? investorProfile?.minNetYieldPercent ?? 12}
              />

              {/* Deterministic 3-Strategy Verdict & Actionable Deal-Repair Levers */}
              <DealIntelligencePanel
                activeStrategy={strategy}
                strategyMatrix={strategyMatrix}
                repairPrescription={repairPrescription}
                onSelectStrategy={handleStrategyChange}
                onApplyRepairLever={handleApplyRepairLever}
                stressBufferBps={stressRepairEnabled ? 100 : 0}
                onToggleStressBuffer={() => setStressRepairEnabled((prev) => !prev)}
                canUndoLastRepair={Boolean(lastRepairSnapshot)}
                lastRepairLabel={lastRepairSnapshot?.label ?? null}
                onUndoLastRepair={handleUndoLastRepair}
              />

              {/* Interest Rate Stress-Test Strip (Rental, BRRRR & Development) */}
              {strategy !== 'Flip' && (
                <div className="mt-4">
                  {strategy === 'Development' ? (
                    calculatedMetrics.devSeniorFacilityLimitZAR > 0 && developmentRateShockScenarios.length > 0 ? (
                      <RateShockStrip
                        scenarios={[]}
                        developmentScenarios={developmentRateShockScenarios}
                        seniorDebtZAR={calculatedMetrics.devSeniorFacilityLimitZAR}
                        minDscr={investorProfile?.minDscr ?? 1.2}
                      />
                    ) : (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center justify-between">
                        <span className="font-semibold text-slate-700">100% Equity Development:</span>
                        <span className="text-slate-500">Zero senior development debt eliminates S-Curve construction interest-rate risk.</span>
                      </div>
                    )
                  ) : (calculatedMetrics.bondAmount > 0 || (strategy === 'BRRRR' && (calculatedMetrics.brrrrRefinanceLoanZAR ?? 0) > 0)) && rateShockScenarios.length > 0 ? (
                    <RateShockStrip
                      scenarios={rateShockScenarios}
                      minDscr={investorProfile?.minDscr ?? 1.2}
                    />
                  ) : (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center justify-between">
                      <span className="font-semibold text-slate-700">All-Cash Acquisition:</span>
                      <span className="text-slate-500">100% equity funding eliminates monthly mortgage bond interest-rate risk.</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Submit Action & WhatsApp Copy Bar */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleCopyCurrentCalcWhatsApp}
                className="bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold px-4 py-2.5 rounded-lg shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Format calculated deal metrics into clean WhatsApp pitch text and copy to clipboard"
              >
                {copiedCalc ? <Check className="w-4 h-4 text-emerald-600" /> : <Share2 className="w-4 h-4 text-slate-700" />}
                <span>{copiedCalc ? 'Copied WhatsApp Deal Summary!' : 'Copy WhatsApp Summary'}</span>
              </button>

              <button
                type="submit"
                className={`${
                  editingDealId
                    ? 'bg-amber-600 hover:bg-amber-700 focus:ring-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500'
                } text-white text-xs font-semibold px-5 py-2.5 rounded-lg shadow-xs border-t border-white/15 flex items-center gap-1.5 transition-colors cursor-pointer`}
              >
                {editingDealId ? (
                  <>
                    <Check className="w-4 h-4" /> Update Deal in Pipeline
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 shrink-0" /> Save Deal to Sourcing Pipeline
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Opportunity Pipeline List */}
      {(activeWorkspaceTab === 'pipeline' || isStackedView) && (
        <div id="analyzer-pipeline" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Deal Sourcing Pipeline</h3>
              <p className="text-xs text-slate-500">
                Triage candidates, solve max allowable bids, promote to live Flips or Rentals, or archive passed deals.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="batch-deal-scout-trigger"
                onClick={() => setShowBatchScoutModal(true)}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3 py-2 rounded-lg shadow-2xs transition-colors cursor-pointer"
                title="Upload any .xlsx or .csv batch across all 6 sourcing channels and triage against your Buy Box"
              >
                <Layers className="w-3.5 h-3.5 text-slate-600" />
                <span>Batch Deal Scout</span>
              </button>
              <ImportDropdown type="pipeline" />
              {opportunities.length > 0 && (
                <button
                  onClick={() => exportOpportunitiesCSV(opportunities)}
                  title="Download deal sourcing pipeline as CSV"
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Export Pipeline (CSV)</span>
                </button>
              )}
              <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">
                {activeDeals.length} Active / {passedDeals.length} Passed
              </span>
            </div>
          </div>

          {/* Pipeline Triage Filter Pills, Search & View Mode */}
          <div className="space-y-3 mb-4 pb-3 border-b border-slate-100">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPipelineFilter('active')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                    pipelineFilter === 'active'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Active Deals ({activeDeals.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPipelineFilter('passed')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                    pipelineFilter === 'passed'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Passed Deals ({passedDeals.length})
                </button>
                {pipelineFilter === 'active' && promotedDeals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPromoted(!showPromoted)}
                    className="text-xs text-slate-500 hover:text-slate-800 font-medium underline cursor-pointer"
                  >
                    {showPromoted ? 'Hide' : 'Show'} {promotedDeals.length} promoted deals
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:justify-end flex-1">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    data-testid="pipeline-search-input"
                    aria-label="Search pipeline deals"
                    value={pipelineSearchQuery}
                    onChange={(e) => setPipelineSearchQuery(e.target.value)}
                    placeholder="Search deals by suburb, street, or channel..."
                    className="w-full text-xs pl-8 pr-8 py-1.5 border border-slate-300 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-emerald-600 focus:border-emerald-600 shadow-2xs"
                  />
                  {pipelineSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPipelineSearchQuery('')}
                      aria-label="Clear pipeline search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div
                  role="group"
                  aria-label="Pipeline view mode"
                  className="bg-slate-100 p-1 rounded-xl inline-flex items-center shrink-0 self-start sm:self-auto"
                >
                  <button
                    type="button"
                    data-testid="pipeline-view-cards"
                    aria-pressed={pipelineViewMode === 'cards'}
                    onClick={() => setPipelineViewMode('cards')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      pipelineViewMode === 'cards'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Cards</span>
                  </button>
                  <button
                    type="button"
                    data-testid="pipeline-view-ledger"
                    aria-pressed={pipelineViewMode === 'ledger'}
                    onClick={() => setPipelineViewMode('ledger')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      pipelineViewMode === 'ledger'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Ledger</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 1-Tap Scrollable Region Chips */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 font-semibold whitespace-nowrap shrink-0">Region:</span>
              <div
                role="group"
                aria-label="Filter deals by region"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 max-w-full"
              >
                <button
                  type="button"
                  data-testid="pipeline-region-all"
                  aria-pressed={regionFilter === 'all'}
                  onClick={() => setRegionFilter('all')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    regionFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  All
                </button>
                {INVESTMENT_REGION_GROUPS.map((g) => {
                  const isActive = regionFilter === g.id;
                  const shortLabel = REGION_SHORT_LABELS[g.id] || g.title.replace(/^\d+\.\s*/, '');
                  return (
                    <button
                      key={g.id}
                      type="button"
                      data-testid={`pipeline-region-${g.id}`}
                      aria-pressed={isActive}
                      title={g.title}
                      onClick={() => setRegionFilter(g.id)}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {displayedOpportunities.length === 0 ? (
              pipelineSearchQuery.trim() || regionFilter !== 'all' ? (
                <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 space-y-2">
                  <h4 className="text-sm font-bold text-slate-800">
                    No deals match your current search/region filter.
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setPipelineSearchQuery('');
                      setRegionFilter('all');
                    }}
                    className="text-xs font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60">
                  <Calculator className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <h4 className="text-sm font-bold text-slate-800">
                    {pipelineFilter === 'passed' ? 'No passed deals in archive' : 'No active deals in sourcing pipeline'}
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                    {pipelineFilter === 'passed'
                      ? 'Deals that fail due diligence or exceed your MAO can be passed with rejection reasons and archived here for forensic record.'
                      : 'Use the South African deal analyzer form above to model purchase price, bond leverage, transfer duty, and projected returns, then save candidates to your pipeline.'}
                  </p>
                </div>
              )
            ) : (() => {
              const preparedPipelineDeals = displayedOpportunities.map((deal) => {
                const openMarket = deal.openMarketValueZAR || Math.round(deal.purchasePrice * 1.2);
                const builtInEquity = deal.builtInEquityZAR ?? (openMarket - deal.purchasePrice);
                const builtInPercent = deal.builtInEquityPercent ?? Number(((builtInEquity / openMarket) * 100).toFixed(1));
                const scorecard = deal.amenityScorecard ?? {
                  schools: '0-5km' as const,
                  policeStation: '0-5km' as const,
                  medicalClinic: '0-5km' as const,
                  shoppingMall: '0-5km' as const,
                  compositeGrade: 'A-Grade (Prime Hub)' as const,
                  compositeScore: 12,
                };
                const dscrInfo = calculateDealDscr(deal, investorProfile?.defaultPrimeRatePercent);
                const bondPayment = dscrInfo.monthlyBondPayment;
                const holdingLevies = deal.propertyType === 'Freehold House' ? 0 : (deal.monthlyLevies ?? 0);
                const holdingRates = deal.monthlyRatesTaxes ?? 0;
                const holdingInsurance = deal.propertyType === 'Freehold House' ? Math.round((deal.annualInsurance ?? 0) / 12) : 0;
                const holdingOther = deal.monthlyOtherHoldingCostZAR ?? 1500;
                const holdingCost = deal.monthlyHoldingCostZAR ?? (bondPayment + holdingLevies + holdingRates + holdingInsurance + holdingOther);
                const dayOneCash =
                  deal.initialCapitalRequired ??
                  ((deal.depositZAR ?? Math.round(deal.purchasePrice * (1 - (deal.bondLTV ?? deal.loanToValuePercent) / 100))) +
                    (deal.costs.totalAcquisitionCost - deal.purchasePrice) +
                    deal.estimatedRehabCost +
                    (deal.auctioneerCommissionZAR || 0) +
                    (deal.municipalArrearsZAR || 0));

                const displayDeal: OpportunityDeal = {
                  ...deal,
                  strategy: deal.strategy ?? 'Rental',
                  holdingPeriodMonths: deal.holdingPeriodMonths ?? 6,
                  monthlyBondPaymentZAR: bondPayment,
                  monthlyHoldingCostZAR: holdingCost,
                  monthlyOtherHoldingCostZAR: holdingOther,
                  openMarketValueZAR: openMarket,
                  builtInEquityZAR: builtInEquity,
                  builtInEquityPercent: builtInPercent,
                  amenityScorecard: scorecard,
                };

                return { deal, displayDeal, builtInEquity, builtInPercent, dayOneCash };
              });

              if (pipelineViewMode === 'ledger') {
                return (
                  <div
                    data-testid="pipeline-compact-ledger"
                    className="bg-white rounded-xl border border-slate-200 overflow-hidden"
                  >
                    <table className="w-full table-fixed sm:table-auto text-left text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3 sm:px-4 w-[54%] sm:w-auto">Deal &amp; Node</th>
                          <th className="py-2.5 px-3 text-right hidden sm:table-cell">Purchase Bid</th>
                          <th className="py-2.5 px-3 text-right hidden md:table-cell">Day-1 Cash</th>
                          <th className="py-2.5 px-3 sm:px-4 text-right w-[46%] sm:w-auto">Built-in Equity</th>
                          <th className="py-2.5 px-3 sm:px-4 text-right hidden sm:table-cell">Yield / ROI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preparedPipelineDeals.map(({ deal, displayDeal, builtInEquity, builtInPercent, dayOneCash }) => {
                          const isSelected = selectedDealIds.includes(deal.id);
                          const isFlipOrDev = deal.strategy === 'Flip' || deal.strategy === 'Development';
                          const secondaryRate = isFlipOrDev
                            ? formatPercent(deal.projectedDevPocPercent ?? deal.projectedFlipRoi)
                            : formatPercent(deal.grossYield);
                          const secondaryLabel =
                            deal.strategy === 'Development'
                              ? 'POC'
                              : deal.strategy === 'Flip'
                              ? 'ROI'
                              : 'Gross';

                          return (
                            <tr
                              key={deal.id}
                              data-testid={`pipeline-ledger-row-${deal.id}`}
                              className="hover:bg-slate-50/80 transition-colors"
                            >
                              <td className="py-2.5 px-3 sm:px-4 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => handleEditDeal(displayDeal)}
                                  className="font-bold text-slate-900 hover:text-emerald-700 truncate block max-w-full text-left cursor-pointer"
                                >
                                  {deal.title}
                                </button>
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  <span className="text-[10px] text-slate-500 truncate max-w-[110px] sm:max-w-none">
                                    {deal.city}
                                  </span>
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                                    {deal.strategy === 'Development' ? 'Dev' : deal.strategy ?? 'Rental'}
                                  </span>
                                  <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-slate-50 text-slate-600 border border-slate-200 whitespace-nowrap hidden sm:inline">
                                    {deal.status}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-semibold text-slate-800 tabular-nums hidden sm:table-cell whitespace-nowrap">
                                {formatZAR(deal.purchasePrice, { compact: true })}
                              </td>
                              <td className="py-2.5 px-3 text-right font-semibold text-emerald-800 tabular-nums hidden md:table-cell whitespace-nowrap">
                                {formatZAR(dayOneCash, { compact: true })}
                              </td>
                              <td className="py-2.5 px-3 sm:px-4 text-right tabular-nums whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1.5">
                                  <div>
                                    <div
                                      className={`font-extrabold ${
                                        builtInEquity > 0 ? 'text-emerald-700' : 'text-slate-700'
                                      }`}
                                    >
                                      {formatZAR(builtInEquity, { compact: true })}
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-semibold">
                                      {builtInPercent >= 0 ? '+' : ''}{formatPercent(builtInPercent)}
                                    </div>
                                  </div>
                                  <div className="flex sm:hidden items-center gap-1 shrink-0">
                                    <input
                                      type="checkbox"
                                      aria-label={`Compare ${deal.title}`}
                                      checked={isSelected}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setSelectedDealIds((prev) => [...prev, deal.id]);
                                        } else {
                                          setSelectedDealIds((prev) => prev.filter((id) => id !== deal.id));
                                        }
                                      }}
                                      className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleEditDeal(displayDeal)}
                                      aria-label={`Edit ${deal.title}`}
                                      title="Edit in Calculator"
                                      className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200 bg-white cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 sm:px-4 text-right tabular-nums hidden sm:table-cell whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <span className="font-bold text-slate-800">
                                    {secondaryRate} <span className="text-[10px] text-slate-500 font-medium">{secondaryLabel}</span>
                                  </span>
                                  <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      aria-label={`Compare ${deal.title}`}
                                      checked={isSelected}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setSelectedDealIds((prev) => [...prev, deal.id]);
                                        } else {
                                          setSelectedDealIds((prev) => prev.filter((id) => id !== deal.id));
                                        }
                                      }}
                                      className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => handleEditDeal(displayDeal)}
                                    aria-label={`Edit ${deal.title}`}
                                    title="Edit in Calculator"
                                    className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200 bg-white cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              }

              return preparedPipelineDeals.map(({ deal, displayDeal }) => (
                <PipelineDealCard
                  key={deal.id}
                  deal={deal}
                  displayDeal={displayDeal}
                  selected={selectedDealIds.includes(deal.id)}
                  onToggleSelect={(selected) => {
                    if (selected) {
                      setSelectedDealIds((prev) => [...prev, deal.id]);
                    } else {
                      setSelectedDealIds((prev) => prev.filter((id) => id !== deal.id));
                    }
                  }}
                  onEdit={handleEditDeal}
                  onDuplicate={duplicateOpportunity}
                  onDelete={deleteOpportunity}
                  onAdvanceStage={advanceOpportunityStage}
                  onPass={(dealId, reason, notes) => passOpportunity(dealId, reason, notes)}
                  onReactivate={reactivateOpportunity}
                  onPromoteToFlip={(dealId) => {
                    promoteOpportunityToFlip(dealId);
                  }}
                  onPromoteToRental={(dealId) => {
                    promoteOpportunityToRental(dealId);
                  }}
                  onPromoteToDevelopment={(dealId) => {
                    promoteOpportunityToDevelopment(dealId);
                    router.push('/developments');
                  }}
                  investorProfile={investorProfile}
                  copiedDealId={copiedDealId}
                  onCopyWhatsApp={handleCopyOpportunityWhatsApp}
                />
              ));
            })()}
          </div>
        </div>
      )}

        {/* Side-by-Side Deal Comparison Floating Bar */}
        {selectedDealIds.length > 0 && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-200">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-semibold">
                {selectedDealIds.length} deal{selectedDealIds.length > 1 ? 's' : ''} selected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedDealIds.length < 2}
                onClick={() => setShowComparisonModal(true)}
                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Compare Side-by-Side {selectedDealIds.length < 2 ? '(Select 2+)' : ''}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedDealIds([])}
                className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded cursor-pointer transition-colors"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Side-by-Side Deal Comparison Modal */}
        {showComparisonModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="fixed inset-0" onClick={() => setShowComparisonModal(false)} />
            <div className="relative bg-white rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto z-10 animate-in slide-in-from-bottom-2 duration-200">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Side-by-Side Deal Comparison</h3>
                    <p className="text-xs text-slate-500">
                      Cross-compare purchase price, Day-1 capital, yields, DSCR, and strategy Buy Box hurdles.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowComparisonModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Responsive Side-by-Side Comparison Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="p-3 font-bold text-slate-700 w-48 min-w-[180px]">Metric / Parameter</th>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => (
                          <th key={deal.id} className="p-3 font-bold text-slate-900 min-w-[200px] border-l border-slate-200">
                            <div className="space-y-1">
                              <div className="font-extrabold text-sm text-slate-900 truncate" title={deal.title}>
                                {deal.title}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                  {deal.strategy ?? 'Rental'}
                                </span>
                                <span className="text-[10px] text-slate-500">{deal.city}</span>
                              </div>
                            </div>
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {/* 1. Target Purchase Price */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">Target Purchase Bid</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => (
                          <td key={deal.id} className="p-3 font-black text-slate-900 border-l border-slate-100 font-mono">
                            {formatZAR(deal.purchasePrice)}
                          </td>
                        ))}
                    </tr>

                    {/* 2. Open Market Value & Built-in Equity */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">Open Market Value</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => (
                          <td key={deal.id} className="p-3 text-slate-700 border-l border-slate-100">
                            {formatZAR(deal.openMarketValueZAR || deal.purchasePrice * 1.2)}
                            <span className="block text-[10px] text-emerald-700 font-semibold">
                              Built-in: {formatZAR(deal.builtInEquityZAR ?? ((deal.openMarketValueZAR || deal.purchasePrice * 1.2) - deal.purchasePrice))}
                            </span>
                          </td>
                        ))}
                    </tr>

                    {/* 3. Day-1 Capital Required */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">Day-1 Capital Required</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => {
                          const effLtv = deal.bondLTV ?? deal.loanToValuePercent ?? 100;
                          const dep = deal.depositZAR !== undefined ? deal.depositZAR : Math.max(0, Math.round(deal.purchasePrice * (1 - effLtv / 100)));
                          const day1 = deal.initialCapitalRequired ?? (
                            dep +
                            ((deal.costs?.totalAcquisitionCost || deal.purchasePrice) - deal.purchasePrice) +
                            (deal.estimatedRehabCost || 0) +
                            (deal.auctioneerCommissionZAR || 0) +
                            (deal.municipalArrearsZAR || 0)
                          );
                          return (
                            <td key={deal.id} className="p-3 font-bold text-emerald-800 border-l border-slate-100 font-mono">
                              {formatZAR(day1)}
                            </td>
                          );
                        })}
                    </tr>

                    {/* 4. Monthly Net Cashflow */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">Monthly Net Cash Flow</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => (
                          <td key={deal.id} className={`p-3 font-bold border-l border-slate-100 font-mono ${deal.monthlyCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {formatZAR(deal.monthlyCashFlow)}/mo
                          </td>
                        ))}
                    </tr>

                    {/* 5. Gross Yield / Cap Rate */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">Gross Yield / Cap Rate</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => (
                          <td key={deal.id} className="p-3 text-slate-800 border-l border-slate-100">
                            <span className="font-semibold text-emerald-700">{formatPercent(deal.grossYield)}</span>
                            {' / '}
                            <span className="font-semibold text-emerald-700">{formatPercent(deal.capRate)}</span>
                          </td>
                        ))}
                    </tr>

                    {/* 6. Cash-on-Cash ROI */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">Cash-on-Cash Net ROI</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => (
                          <td key={deal.id} className={`p-3 font-black border-l border-slate-100 ${deal.netRoi >= (investorProfile?.minNetRoiPercent ?? 8) ? 'text-emerald-700' : 'text-slate-800'}`}>
                            {formatPercent(deal.netRoi)}
                          </td>
                        ))}
                    </tr>

                    {/* 7. Debt Service Coverage Ratio (DSCR) */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">DSCR (Coverage Ratio)</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => {
                          const dscrInfo = calculateDealDscr(deal, investorProfile?.defaultPrimeRatePercent);
                          const dscr = dscrInfo.dscr;
                          const meetsHurdle = dscrInfo.rawDscr === null || dscrInfo.rawDscr >= (investorProfile?.minDscr ?? 1.20) - 1e-4;
                          return (
                            <td key={deal.id} className="p-3 border-l border-slate-100">
                              <span className={`font-bold px-2 py-0.5 rounded text-xs ${meetsHurdle ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                                {dscr === null || dscr >= 99 ? 'N/A (Cash)' : `${dscr.toFixed(2)}x`}
                              </span>
                            </td>
                          );
                        })}
                    </tr>

                    {/* 8. Buy Box Match Status */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">Buy Box Match Status</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => {
                          const dscrInfo = calculateDealDscr(deal, investorProfile?.defaultPrimeRatePercent);
                          const liveDealMetrics = computeOpportunityDealLiveMetrics(deal, investorProfile);
                          const profileWithReserve = {
                            ...(investorProfile || {}),
                            liquidCapitalReserveZAR: liquidCapitalReserve,
                          };

                          const evalResult = evaluateDealCriteria(
                            {
                              ...liveDealMetrics,
                              capRate: deal.capRate ?? liveDealMetrics.capRate,
                              grossYield: deal.grossYield ?? liveDealMetrics.grossYield,
                              netRoi: deal.netRoi ?? liveDealMetrics.netRoi,
                              monthlyCashFlow: deal.monthlyCashFlow ?? liveDealMetrics.monthlyCashFlow,
                              initialCapitalRequired:
                                deal.initialCapitalRequired ?? liveDealMetrics.initialCapitalRequired,
                              projectedFlipRoi: deal.projectedFlipRoi ?? liveDealMetrics.projectedFlipRoi,
                              projectedFlipNetProfit:
                                deal.projectedFlipNetProfit ?? liveDealMetrics.projectedFlipNetProfit,
                              devPocPercent: deal.projectedDevPocPercent ?? liveDealMetrics.devPocPercent,
                              devEquityRequiredZAR:
                                deal.strategy === 'Development'
                                  ? liveDealMetrics.devEquityRequiredZAR
                                  : deal.initialCapitalRequired ?? liveDealMetrics.initialCapitalRequired,
                              dscr: dscrInfo.rawDscr ?? liveDealMetrics.dscr,
                              monthlyBondPayment:
                                dscrInfo.monthlyBondPayment || liveDealMetrics.monthlyBondPayment,
                            },
                            profileWithReserve,
                            deal.strategy ?? 'Rental'
                          );

                          return (
                            <td key={deal.id} className="p-3 border-l border-slate-100">
                              <span className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded text-xs ${
                                evalResult.meetsBuyBox ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                              }`}>
                                <Target className="w-3 h-3" />
                                {evalResult.meetsBuyBox ? 'PASSED' : 'MISSED'} ({evalResult.passedCount}/{evalResult.totalCount})
                              </span>
                            </td>
                          );
                        })}
                    </tr>

                    {/* 9. Section 13sex Tax Shield */}
                    <tr className="hover:bg-slate-50/50">
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50/30">SARS Sec 13sex Shield</td>
                      {opportunities
                        .filter((d) => selectedDealIds.includes(d.id))
                        .map((deal) => (
                          <td key={deal.id} className="p-3 text-slate-700 border-l border-slate-100 text-[11px]">
                            {deal.section13sex?.isEligible ? (
                              <span className="font-bold text-emerald-700 tabular-nums">
                                +{formatZAR(deal.section13sex.annualTaxSavingsZAR)}/yr
                              </span>
                            ) : (
                              <span className="text-slate-400">Not eligible</span>
                            )}
                          </td>
                        ))}
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Tip: Use sensitivity sliders to test stress scenarios across prime interest spread, vacancies, and holding burn.
                </span>
                <button
                  type="button"
                  onClick={() => setShowComparisonModal(false)}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer transition-colors"
                >
                  Close Comparison
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Universal Ephemeral Batch Deal Scout Modal */}
        <BatchDealScoutModal
          isOpen={showBatchScoutModal}
          onClose={() => setShowBatchScoutModal(false)}
          investorProfile={investorProfile}
          liquidCapitalReserve={liquidCapitalReserve}
          existingOpportunities={opportunities}
          initialStrategy={strategy}
          onImportSelected={handleImportBatchDeals}
          onAnalyzeDeal={handleAnalyzeBatchDeal}
        />

        {/* Fee Reset Toast Notification */}
        {feeResetToast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg shadow-xl border border-slate-700 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200"
          >
            <Scale className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{feeResetToast}</span>
            {lastRepairSnapshot && (
              <button
                type="button"
                onClick={handleUndoLastRepair}
                className="ml-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold border border-amber-500/40 cursor-pointer"
              >
                Undo
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
