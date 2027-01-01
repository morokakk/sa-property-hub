'use client';

import React, { useState, useEffect } from 'react';
import { FlipProject, PropertyTitleType, CloudDriveVault, Province, ZoningProfile, ConsentUseFlags } from '@/types';
import { formatZAR } from '@/lib/formatters';
import { parseRentalPdfStatement } from '@/lib/utilities/pdfParser';
import {
  Pencil,
  Hammer,
  FileText,
  CheckCircle2,
  Landmark,
  Scale,
  X,
  ChevronDown,
  ChevronRight,
  Calendar,
  Cloud,
} from 'lucide-react';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import InvestmentNodeSelect, { InvestmentNodeBanner } from '@/components/common/InvestmentNodeSelect';
import AddressAutocompleteInput, {
  AddressMatchFeedback,
  SelectedPlaceResult,
} from '@/components/common/AddressAutocompleteInput';
import { resolvePlaceSelectionForForm } from '@/lib/calculations/mapsHelpers';
import { getNodeComplianceProfile, resolveStrictInvestmentNodeId } from '@/lib/constants/investmentNodes';
import { parseOptionalPositiveSqm } from '@/components/rentals/modals/RentalFormModal';
import AiApiKeyGuardrailBanner from '@/components/ai/AiApiKeyGuardrailBanner';
import { ZONING_PRESETS, formatZoningTransitionLabel } from '@/lib/calculations/zoning';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';

export interface FlipProjectModalProps {
  isOpen: boolean;
  editingFlip?: FlipProject | null;
  onClose: () => void;
  onSave?: (payload: Partial<FlipProject>, isNew: boolean) => void;
  // Controlled props for Phase 4A backward compatibility with page.tsx
  editingFlipId?: string | null;
  setEditingFlipId?: (id: string | null) => void;
  flipTitle?: string;
  setFlipTitle?: (v: string) => void;
  flipAddress?: string;
  setFlipAddress?: (v: string) => void;
  flipCity?: string;
  setFlipCity?: (v: string) => void;
  flipProvince?: Province;
  setFlipProvince?: (v: Province) => void;
  flipPropertyType?: PropertyTitleType;
  setFlipPropertyType?: (v: PropertyTitleType) => void;
  flipAgmDate?: string;
  setFlipAgmDate?: (v: string) => void;
  flipPurchasePrice?: number;
  setFlipPurchasePrice?: (v: number) => void;
  flipAcquisitionCosts?: number;
  setFlipAcquisitionCosts?: (v: number) => void;
  flipRenovationBudget?: number;
  setFlipRenovationBudget?: (v: number) => void;
  flipEstimatedDuration?: number;
  setFlipEstimatedDuration?: (v: number) => void;
  flipBondPayment?: number;
  setFlipBondPayment?: (v: number) => void;
  flipLevies?: number;
  setFlipLevies?: (v: number) => void;
  flipRates?: number;
  setFlipRates?: (v: number) => void;
  flipOtherHoldingCost?: number;
  setFlipOtherHoldingCost?: (v: number) => void;
  flipTargetExit?: number;
  setFlipTargetExit?: (v: number) => void;
  flipExitCommissionPercent?: number;
  setFlipExitCommissionPercent?: (v: number) => void;
  flipCompletionDate?: string;
  setFlipCompletionDate?: (v: string) => void;
  flipTaxEntityType?: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
  setFlipTaxEntityType?: (v: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax') => void;
  flipSec118Arrears?: number;
  setFlipSec118Arrears?: (v: number) => void;
  flipAdvanceDeposit?: number;
  setFlipAdvanceDeposit?: (v: number) => void;
  flipRccStatus?: NonNullable<FlipProject['municipalClearance']>['rccStatus'];
  setFlipRccStatus?: (v: NonNullable<FlipProject['municipalClearance']>['rccStatus']) => void;
  flipRccAppDate?: string;
  setFlipRccAppDate?: (v: string) => void;
  flipDisputeNotes?: string;
  setFlipDisputeNotes?: (v: string) => void;
  flipMasterFolderUrl?: string;
  setFlipMasterFolderUrl?: (v: string) => void;
  flipOtpUrl?: string;
  setFlipOtpUrl?: (v: string) => void;
  flipRatesBillUrl?: string;
  setFlipRatesBillUrl?: (v: string) => void;
  flipTitleDeedUrl?: string;
  setFlipTitleDeedUrl?: (v: string) => void;
  pdfParseNotice?: string | null;
  setPdfParseNotice?: (v: string | null) => void;
  extractedValuationZAR?: number | null;
  setExtractedValuationZAR?: (v: number | null) => void;
  isParsingPdf?: boolean;
  onPdfSelected?: (files: File[]) => void;
  onSubmit?: (e: React.FormEvent) => void;
}

export const FlipProjectModal: React.FC<FlipProjectModalProps> = ({
  isOpen,
  editingFlip,
  onClose,
  onSave,
  editingFlipId: propEditingFlipId,
  setEditingFlipId: propSetEditingFlipId,
  flipTitle: propFlipTitle,
  setFlipTitle: propSetFlipTitle,
  flipAddress: propFlipAddress,
  setFlipAddress: propSetFlipAddress,
  flipCity: propFlipCity,
  setFlipCity: propSetFlipCity,
  flipProvince: propFlipProvince,
  setFlipProvince: propSetFlipProvince,
  flipPropertyType: propFlipPropertyType,
  setFlipPropertyType: propSetFlipPropertyType,
  flipAgmDate: propFlipAgmDate,
  setFlipAgmDate: propSetFlipAgmDate,
  flipPurchasePrice: propFlipPurchasePrice,
  setFlipPurchasePrice: propSetFlipPurchasePrice,
  flipAcquisitionCosts: propFlipAcquisitionCosts,
  setFlipAcquisitionCosts: propSetFlipAcquisitionCosts,
  flipRenovationBudget: propFlipRenovationBudget,
  setFlipRenovationBudget: propSetFlipRenovationBudget,
  flipEstimatedDuration: propFlipEstimatedDuration,
  setFlipEstimatedDuration: propSetFlipEstimatedDuration,
  flipBondPayment: propFlipBondPayment,
  setFlipBondPayment: propSetFlipBondPayment,
  flipLevies: propFlipLevies,
  setFlipLevies: propSetFlipLevies,
  flipRates: propFlipRates,
  setFlipRates: propSetFlipRates,
  flipOtherHoldingCost: propFlipOtherHoldingCost,
  setFlipOtherHoldingCost: propSetFlipOtherHoldingCost,
  flipTargetExit: propFlipTargetExit,
  setFlipTargetExit: propSetFlipTargetExit,
  flipExitCommissionPercent: propFlipExitCommissionPercent,
  setFlipExitCommissionPercent: propSetFlipExitCommissionPercent,
  flipCompletionDate: propFlipCompletionDate,
  setFlipCompletionDate: propSetFlipCompletionDate,
  flipTaxEntityType: propFlipTaxEntityType,
  setFlipTaxEntityType: propSetFlipTaxEntityType,
  flipSec118Arrears: propFlipSec118Arrears,
  setFlipSec118Arrears: propSetFlipSec118Arrears,
  flipAdvanceDeposit: propFlipAdvanceDeposit,
  setFlipAdvanceDeposit: propSetFlipAdvanceDeposit,
  flipRccStatus: propFlipRccStatus,
  setFlipRccStatus: propSetFlipRccStatus,
  flipRccAppDate: propFlipRccAppDate,
  setFlipRccAppDate: propSetFlipRccAppDate,
  flipDisputeNotes: propFlipDisputeNotes,
  setFlipDisputeNotes: propSetFlipDisputeNotes,
  flipMasterFolderUrl: propFlipMasterFolderUrl,
  setFlipMasterFolderUrl: propSetFlipMasterFolderUrl,
  flipOtpUrl: propFlipOtpUrl,
  setFlipOtpUrl: propSetFlipOtpUrl,
  flipRatesBillUrl: propFlipRatesBillUrl,
  setFlipRatesBillUrl: propSetFlipRatesBillUrl,
  flipTitleDeedUrl: propFlipTitleDeedUrl,
  setFlipTitleDeedUrl: propSetFlipTitleDeedUrl,
  pdfParseNotice: propPdfParseNotice,
  setPdfParseNotice: propSetPdfParseNotice,
  extractedValuationZAR: propExtractedValuationZAR,
  setExtractedValuationZAR: propSetExtractedValuationZAR,
  isParsingPdf: propIsParsingPdf,
  onPdfSelected: propOnPdfSelected,
  onSubmit: propOnSubmit,
}) => {
  const investorProfile = usePortfolioStore((s) => s.investorProfile);
  const aiSettings = usePortfolioStore((s) => s.aiSettings);
  const addFlipStore = usePortfolioStore((s) => s.addFlip);
  const updateFlipStore = usePortfolioStore((s) => s.updateFlip);

  // Local state fallbacks
  const [localTitle, setLocalTitle] = useState('');
  const [localAddress, setLocalAddress] = useState('');
  const [localCity, setLocalCity] = useState('Cape Town CBD & Foreshore');
  const [localProvince, setLocalProvince] = useState<Province>('Western Cape');
  const [localInvestmentNodeId, setLocalInvestmentNodeId] = useState<string | undefined>(() =>
    editingFlip
      ? editingFlip.investmentNodeId ?? resolveStrictInvestmentNodeId(editingFlip.city, editingFlip.province)
      : resolveStrictInvestmentNodeId('Cape Town CBD & Foreshore', 'Western Cape')
  );
  const [localFloorAreaSqm, setLocalFloorAreaSqm] = useState<string>(() =>
    editingFlip?.floorAreaSqm != null && editingFlip.floorAreaSqm > 0
      ? String(editingFlip.floorAreaSqm)
      : ''
  );
  const [localPropertyType, setLocalPropertyType] = useState<PropertyTitleType>(editingFlip?.propertyType || 'Freehold House');
  const [localAgmDate, setLocalAgmDate] = useState(editingFlip?.agmDate || '');
  const [localPurchasePrice, setLocalPurchasePrice] = useState<number>(editingFlip?.purchasePriceZAR ?? 2500000);
  const [localAcquisitionCosts, setLocalAcquisitionCosts] = useState<number>(editingFlip?.acquisitionCostsZAR ?? 185000);
  const [localRenovationBudget, setLocalRenovationBudget] = useState<number>(editingFlip?.baselineRenovationBudgetZAR ?? 450000);
  const [localEstimatedDuration, setLocalEstimatedDuration] = useState<number>(editingFlip?.estimatedDurationMonths ?? 6);
  const [localBondPayment, setLocalBondPayment] = useState<number>(editingFlip?.monthlyBondPaymentZAR ?? 9500);
  const [localLevies, setLocalLevies] = useState<number>(editingFlip?.monthlyLeviesZAR ?? 0);
  const [localRates, setLocalRates] = useState<number>(editingFlip?.monthlyRatesTaxesZAR ?? 3500);
  const [localOtherHoldingCost, setLocalOtherHoldingCost] = useState<number>(editingFlip?.monthlyOtherHoldingCostZAR ?? 2000);
  const [localTargetExit, setLocalTargetExit] = useState<number>(editingFlip?.targetExitPriceZAR ?? 3800000);
  const [localExitCommissionPercent, setLocalExitCommissionPercent] = useState<number>(editingFlip?.exitCommissionPercent ?? 5.75);
  const [localCompletionDate, setLocalCompletionDate] = useState(editingFlip?.targetCompletionDate || '');
  const [localTaxEntityType, setLocalTaxEntityType] = useState<'Company (27%)' | 'Individual (45%)' | 'Pre-Tax'>(editingFlip?.taxEntityType || 'Company (27%)');
  const [localSec118Arrears, setLocalSec118Arrears] = useState<number>(editingFlip?.municipalClearance?.sec118ArrearsZAR ?? 0);
  const [localAdvanceDeposit, setLocalAdvanceDeposit] = useState<number>(editingFlip?.municipalClearance?.advanceCouncilDepositZAR ?? 0);
  const [localRccStatus, setLocalRccStatus] = useState<NonNullable<FlipProject['municipalClearance']>['rccStatus']>(editingFlip?.municipalClearance?.rccStatus || 'Pending Application');
  const [localRccAppDate, setLocalRccAppDate] = useState(editingFlip?.municipalClearance?.rccApplicationDate || '');
  const [localDisputeNotes, setLocalDisputeNotes] = useState(editingFlip?.municipalClearance?.disputeNotes || '');
  const [localMasterFolderUrl, setLocalMasterFolderUrl] = useState(editingFlip?.driveVault?.masterFolderUrl || '');
  const [localOtpUrl, setLocalOtpUrl] = useState(editingFlip?.driveVault?.otpDocumentUrl || '');
  const [localRatesBillUrl, setLocalRatesBillUrl] = useState(editingFlip?.driveVault?.ratesBillUrl || '');
  const [localTitleDeedUrl, setLocalTitleDeedUrl] = useState(editingFlip?.driveVault?.titleDeedUrl || '');
  const [localPdfParseNotice, setLocalPdfParseNotice] = useState<string | null>(null);
  const [localExtractedValuation, setLocalExtractedValuation] = useState<number | null>(null);
  const [localIsParsingPdf, setLocalIsParsingPdf] = useState(false);
  const [cachedUploadFiles, setCachedUploadFiles] = useState<File[]>([]);
  const [localProjectStrategy, setLocalProjectStrategy] = useState<'flip_for_sale' | 'build_to_rent'>(editingFlip?.projectStrategy || 'flip_for_sale');
  const [localNumberOfUnits, setLocalNumberOfUnits] = useState<number>(editingFlip?.numberOfUnits || 1);
  const [localZoningProfile, setLocalZoningProfile] = useState<ZoningProfile | undefined>(editingFlip?.zoningProfile);
  const [isZoningDrawerOpen, setIsZoningDrawerOpen] = useState<boolean>(Boolean(editingFlip?.zoningProfile));
  const [addressMatchFeedback, setAddressMatchFeedback] = useState<AddressMatchFeedback>(null);

  useEffect(() => {
    setAddressMatchFeedback(null);
  }, [isOpen, editingFlip?.id]);

  useEffect(() => {
    if (editingFlip && isOpen && propFlipTitle === undefined) {
      setLocalTitle(editingFlip.title);
      setLocalAddress(editingFlip.address);
      setLocalCity(editingFlip.city ?? 'Cape Town CBD & Foreshore');
      setLocalProvince(editingFlip.province || 'Western Cape');
      setLocalInvestmentNodeId(
        editingFlip.investmentNodeId ??
          resolveStrictInvestmentNodeId(editingFlip.city, editingFlip.province)
      );
      setLocalFloorAreaSqm(
        editingFlip.floorAreaSqm != null && editingFlip.floorAreaSqm > 0
          ? String(editingFlip.floorAreaSqm)
          : ''
      );
      setLocalPurchasePrice(editingFlip.purchasePriceZAR);
      setLocalAcquisitionCosts(editingFlip.acquisitionCostsZAR);
      setLocalRenovationBudget(editingFlip.baselineRenovationBudgetZAR);
      setLocalEstimatedDuration(editingFlip.estimatedDurationMonths ?? 6);

      const existingHolding = editingFlip.monthlyHoldingCostZAR ?? 15000;
      const bond = editingFlip.monthlyBondPaymentZAR !== undefined ? editingFlip.monthlyBondPaymentZAR : Math.round(existingHolding * 0.6);
      const levies = editingFlip.propertyType === 'Freehold House' ? 0 : (editingFlip.monthlyLeviesZAR !== undefined ? editingFlip.monthlyLeviesZAR : Math.round(existingHolding * 0.15));
      const rates = editingFlip.monthlyRatesTaxesZAR !== undefined ? editingFlip.monthlyRatesTaxesZAR : Math.round(existingHolding * 0.15);
      const other = editingFlip.monthlyOtherHoldingCostZAR !== undefined ? editingFlip.monthlyOtherHoldingCostZAR : Math.max(0, existingHolding - (bond + levies + rates));

      setLocalBondPayment(bond);
      setLocalLevies(levies);
      setLocalRates(rates);
      setLocalOtherHoldingCost(other);
      setLocalTargetExit(editingFlip.targetExitPriceZAR);
      setLocalExitCommissionPercent(editingFlip.exitCommissionPercent ?? 5.75);
      setLocalCompletionDate(editingFlip.targetCompletionDate);
      setLocalTaxEntityType(editingFlip.taxEntityType || investorProfile?.defaultTaxEntityType || 'Company (27%)');
      setLocalSec118Arrears(editingFlip.municipalClearance?.sec118ArrearsZAR || 0);
      setLocalAdvanceDeposit(editingFlip.municipalClearance?.advanceCouncilDepositZAR || 0);
      setLocalRccStatus(editingFlip.municipalClearance?.rccStatus || 'Pending Application');
      setLocalRccAppDate(editingFlip.municipalClearance?.rccApplicationDate || '');
      setLocalDisputeNotes(editingFlip.municipalClearance?.disputeNotes || '');
      setLocalPropertyType(editingFlip.propertyType || 'Freehold House');
      setLocalAgmDate(editingFlip.agmDate || '');
      setLocalProjectStrategy(editingFlip.projectStrategy || 'flip_for_sale');
      setLocalNumberOfUnits(editingFlip.numberOfUnits || 1);
      setLocalZoningProfile(editingFlip.zoningProfile);
      setIsZoningDrawerOpen(Boolean(editingFlip.zoningProfile));
      setLocalMasterFolderUrl(editingFlip.driveVault?.masterFolderUrl || '');
      setLocalOtpUrl(editingFlip.driveVault?.otpDocumentUrl || '');
      setLocalRatesBillUrl(editingFlip.driveVault?.ratesBillUrl || '');
      setLocalTitleDeedUrl(editingFlip.driveVault?.titleDeedUrl || '');
      setLocalPdfParseNotice(null);
      setLocalExtractedValuation(null);
    } else if (!editingFlip && isOpen && propFlipTitle === undefined) {
      setLocalTitle('');
      setLocalAddress('');
      setLocalCity('Cape Town CBD & Foreshore');
      setLocalProvince('Western Cape');
      setLocalInvestmentNodeId(resolveStrictInvestmentNodeId('Cape Town CBD & Foreshore', 'Western Cape'));
      setLocalFloorAreaSqm('');
      setLocalPurchasePrice(2500000);
      setLocalAcquisitionCosts(185000);
      setLocalRenovationBudget(450000);
      setLocalEstimatedDuration(6);
      setLocalBondPayment(9500);
      setLocalLevies(0);
      setLocalRates(3500);
      setLocalOtherHoldingCost(2000);
      setLocalTargetExit(3800000);
      setLocalExitCommissionPercent(5.75);
      setLocalCompletionDate(new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
      setLocalTaxEntityType(investorProfile?.defaultTaxEntityType || 'Company (27%)');
      setLocalSec118Arrears(0);
      setLocalAdvanceDeposit(0);
      setLocalRccStatus('Pending Application');
      setLocalRccAppDate(new Date().toISOString().split('T')[0]);
      setLocalDisputeNotes('');
      setLocalPropertyType('Freehold House');
      setLocalAgmDate('');
      setLocalProjectStrategy('flip_for_sale');
      setLocalNumberOfUnits(1);
      setLocalZoningProfile(undefined);
      setIsZoningDrawerOpen(false);
      setLocalMasterFolderUrl('');
      setLocalOtpUrl('');
      setLocalRatesBillUrl('');
      setLocalTitleDeedUrl('');
      setLocalPdfParseNotice(null);
      setLocalExtractedValuation(null);
    }
  }, [editingFlip, isOpen, propFlipTitle, investorProfile]);

  const handleApplyZoningPreset = (presetId: string) => {
    const preset = ZONING_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setLocalZoningProfile({
      currentZoning: preset.profile.currentZoning,
      targetZoning: preset.profile.targetZoning,
      erfSizeSqm: localZoningProfile?.erfSizeSqm || preset.profile.defaultErfSizeSqm || 1000,
      farRatio: preset.profile.farRatio,
      coveragePercent: preset.profile.coveragePercent,
      maxHeightStoreys: preset.profile.maxHeightStoreys,
      maxDensityDuPerHa: preset.profile.maxDensityDuPerHa,
      requiresRezoning: preset.profile.requiresRezoning,
      consentUses: { ...preset.profile.consentUses },
    });
  };

  const handleToggleConsentUse = (key: keyof ConsentUseFlags) => {
    const base: ZoningProfile = localZoningProfile || {
      currentZoning: 'Residential 1',
      erfSizeSqm: 1000,
      farRatio: 0.5,
      coveragePercent: 50,
      maxHeightStoreys: 2,
      requiresRezoning: false,
      consentUses: {
        secondDwellingPermitted: false,
        studentCommuneConsent: false,
        backyardMicroUnitsPermitted: false,
        homeEnterprisePermitted: false,
      },
    };

    setLocalZoningProfile({
      ...base,
      consentUses: {
        ...base.consentUses,
        [key]: !base.consentUses?.[key],
      },
    });
  };

  const isZoningPresetActive = (presetId: string) => {
    if (!localZoningProfile) return false;
    const preset = ZONING_PRESETS.find((p) => p.id === presetId);
    if (!preset) return false;
    return (
      localZoningProfile.currentZoning === preset.profile.currentZoning &&
      Math.abs(localZoningProfile.farRatio - preset.profile.farRatio) < 0.001
    );
  };

  const flipTitle = propFlipTitle !== undefined ? propFlipTitle : localTitle;
  const setFlipTitle = propSetFlipTitle || setLocalTitle;
  const flipAddress = propFlipAddress !== undefined ? propFlipAddress : localAddress;
  const setFlipAddress = propSetFlipAddress || setLocalAddress;
  const flipCity = propFlipCity !== undefined ? propFlipCity : localCity;
  const setFlipCity = propSetFlipCity || setLocalCity;
  const flipProvince = propFlipProvince !== undefined ? propFlipProvince : localProvince;
  const setFlipProvince = propSetFlipProvince || setLocalProvince;
  const prevFlipProvinceRef = React.useRef<Province>(flipProvince);
  useEffect(() => {
    if (prevFlipProvinceRef.current !== flipProvince) {
      prevFlipProvinceRef.current = flipProvince;
      setLocalInvestmentNodeId(resolveStrictInvestmentNodeId(flipCity, flipProvince));
    }
  }, [flipCity, flipProvince]);
  const flipPropertyType = propFlipPropertyType !== undefined ? propFlipPropertyType : localPropertyType;
  const setFlipPropertyType = propSetFlipPropertyType || setLocalPropertyType;
  const flipAgmDate = propFlipAgmDate !== undefined ? propFlipAgmDate : localAgmDate;
  const setFlipAgmDate = propSetFlipAgmDate || setLocalAgmDate;
  const flipPurchasePrice = propFlipPurchasePrice !== undefined ? propFlipPurchasePrice : localPurchasePrice;
  const setFlipPurchasePrice = propSetFlipPurchasePrice || setLocalPurchasePrice;
  const flipAcquisitionCosts = propFlipAcquisitionCosts !== undefined ? propFlipAcquisitionCosts : localAcquisitionCosts;
  const setFlipAcquisitionCosts = propSetFlipAcquisitionCosts || setLocalAcquisitionCosts;
  const flipRenovationBudget = propFlipRenovationBudget !== undefined ? propFlipRenovationBudget : localRenovationBudget;
  const setFlipRenovationBudget = propSetFlipRenovationBudget || setLocalRenovationBudget;
  const flipEstimatedDuration = propFlipEstimatedDuration !== undefined ? propFlipEstimatedDuration : localEstimatedDuration;
  const setFlipEstimatedDuration = propSetFlipEstimatedDuration || setLocalEstimatedDuration;
  const flipBondPayment = propFlipBondPayment !== undefined ? propFlipBondPayment : localBondPayment;
  const setFlipBondPayment = propSetFlipBondPayment || setLocalBondPayment;
  const flipLevies = propFlipLevies !== undefined ? propFlipLevies : localLevies;
  const setFlipLevies = propSetFlipLevies || setLocalLevies;
  const flipRates = propFlipRates !== undefined ? propFlipRates : localRates;
  const setFlipRates = propSetFlipRates || setLocalRates;
  const flipOtherHoldingCost = propFlipOtherHoldingCost !== undefined ? propFlipOtherHoldingCost : localOtherHoldingCost;
  const setFlipOtherHoldingCost = propSetFlipOtherHoldingCost || setLocalOtherHoldingCost;
  const flipTargetExit = propFlipTargetExit !== undefined ? propFlipTargetExit : localTargetExit;
  const setFlipTargetExit = propSetFlipTargetExit || setLocalTargetExit;
  const flipExitCommissionPercent = propFlipExitCommissionPercent !== undefined ? propFlipExitCommissionPercent : localExitCommissionPercent;
  const setFlipExitCommissionPercent = propSetFlipExitCommissionPercent || setLocalExitCommissionPercent;
  const flipCompletionDate = propFlipCompletionDate !== undefined ? propFlipCompletionDate : localCompletionDate;
  const setFlipCompletionDate = propSetFlipCompletionDate || setLocalCompletionDate;
  const flipTaxEntityType = propFlipTaxEntityType !== undefined ? propFlipTaxEntityType : localTaxEntityType;
  const setFlipTaxEntityType = propSetFlipTaxEntityType || setLocalTaxEntityType;
  const flipSec118Arrears = propFlipSec118Arrears !== undefined ? propFlipSec118Arrears : localSec118Arrears;
  const setFlipSec118Arrears = propSetFlipSec118Arrears || setLocalSec118Arrears;
  const flipAdvanceDeposit = propFlipAdvanceDeposit !== undefined ? propFlipAdvanceDeposit : localAdvanceDeposit;
  const setFlipAdvanceDeposit = propSetFlipAdvanceDeposit || setLocalAdvanceDeposit;
  const flipRccStatus = propFlipRccStatus !== undefined ? propFlipRccStatus : localRccStatus;
  const setFlipRccStatus = propSetFlipRccStatus || setLocalRccStatus;
  const flipRccAppDate = propFlipRccAppDate !== undefined ? propFlipRccAppDate : localRccAppDate;
  const setFlipRccAppDate = propSetFlipRccAppDate || setLocalRccAppDate;
  const flipDisputeNotes = propFlipDisputeNotes !== undefined ? propFlipDisputeNotes : localDisputeNotes;
  const setFlipDisputeNotes = propSetFlipDisputeNotes || setLocalDisputeNotes;
  const flipMasterFolderUrl = propFlipMasterFolderUrl !== undefined ? propFlipMasterFolderUrl : localMasterFolderUrl;
  const setFlipMasterFolderUrl = propSetFlipMasterFolderUrl || setLocalMasterFolderUrl;
  const flipOtpUrl = propFlipOtpUrl !== undefined ? propFlipOtpUrl : localOtpUrl;
  const setFlipOtpUrl = propSetFlipOtpUrl || setLocalOtpUrl;
  const flipRatesBillUrl = propFlipRatesBillUrl !== undefined ? propFlipRatesBillUrl : localRatesBillUrl;
  const setFlipRatesBillUrl = propSetFlipRatesBillUrl || setLocalRatesBillUrl;
  const flipTitleDeedUrl = propFlipTitleDeedUrl !== undefined ? propFlipTitleDeedUrl : localTitleDeedUrl;
  const setFlipTitleDeedUrl = propSetFlipTitleDeedUrl || setLocalTitleDeedUrl;
  const pdfParseNotice = propPdfParseNotice !== undefined ? propPdfParseNotice : localPdfParseNotice;
  const setPdfParseNotice = propSetPdfParseNotice || setLocalPdfParseNotice;
  const extractedValuationZAR = propExtractedValuationZAR !== undefined ? propExtractedValuationZAR : localExtractedValuation;
  const setExtractedValuationZAR = propSetExtractedValuationZAR || setLocalExtractedValuation;
  const isParsingPdf = propIsParsingPdf !== undefined ? propIsParsingPdf : localIsParsingPdf;

  const isEditing = Boolean(propEditingFlipId !== undefined ? propEditingFlipId : editingFlip);

  const handleClose = () => {
    if (propSetEditingFlipId) propSetEditingFlipId(null);
    setPdfParseNotice(null);
    setExtractedValuationZAR(null);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({
    onClose: handleClose,
  });

  if (!isOpen) return null;

  const handlePdfUpload = async (files: File[], overrideAiSettings?: typeof aiSettings) => {
    if (!files || files.length === 0) return;
    setCachedUploadFiles(files);
    if (propOnPdfSelected) {
      propOnPdfSelected(files);
      return;
    }

    setLocalIsParsingPdf(true);
    setPdfParseNotice(null);

    const activeSettings = overrideAiSettings || aiSettings;

    try {
      let combinedRates = 0;
      let combinedLevies = 0;
      let combinedUtilities = 0;
      let detectedTitle = '';
      let detectedAddress = '';
      let detectedCity = '';
      let detectedPropType: PropertyTitleType | undefined = undefined;
      let detectedValuation = 0;

      for (const file of files) {
        const parsed = await parseRentalPdfStatement(file, activeSettings);
        if (!parsed.success) continue;

        if (parsed.docType === 'municipal_utility' && parsed.utilityStatement) {
          const u = parsed.utilityStatement;
          if (u.propertyName && !detectedTitle) detectedTitle = u.propertyName;
          if (u.propertyAddress && !detectedAddress) detectedAddress = u.propertyAddress;
          if (u.propertyRatesZAR && u.propertyRatesZAR > 0) {
            combinedRates = Math.max(combinedRates, u.propertyRatesZAR);
          }
          if (u.municipalValuationZAR && u.municipalValuationZAR > 0) {
            detectedValuation = Math.max(detectedValuation, u.municipalValuationZAR);
          }
          const standingUtils = (u.electricityZAR || 0) + (u.waterZAR || 0);
          if (standingUtils > 0) {
            combinedUtilities += standingUtils;
          }
          const addr = (u.propertyAddress || '').toLowerCase();
          const pName = (u.propertyName || '').toLowerCase();
          const isScheme =
            addr.includes('unit') ||
            addr.includes('ss ') ||
            addr.includes('flat') ||
            addr.includes('apartment') ||
            pName.includes('unit') ||
            pName.includes('ss ');
          if (!isScheme && (addr.includes('stand') || pName.includes('stand') || addr.length > 5)) {
            detectedPropType = 'Freehold House';
          }
        } else if (parsed.docType === 'agent_payout' && parsed.agentUnit) {
          const a = parsed.agentUnit;
          if (a.propertyName && !detectedTitle) detectedTitle = a.propertyName;
          if (a.propertyAddress && !detectedAddress) detectedAddress = a.propertyAddress;
          if (a.leviesZAR && a.leviesZAR > 0) {
            combinedLevies = Math.max(combinedLevies, a.leviesZAR);
          }
          if (a.municipalRatesZAR && a.municipalRatesZAR > 0) {
            combinedRates = Math.max(combinedRates, a.municipalRatesZAR);
          }
          detectedPropType = 'Sectional Title Apartment';
        }
      }

      if (detectedAddress) {
        const parts = detectedAddress.split(',').map((p) => p.trim());
        if (parts.length >= 3) {
          detectedCity = parts[2] || parts[1];
        } else if (parts.length === 2) {
          detectedCity = parts[1];
        }
      }
      if (!detectedCity && detectedAddress.toLowerCase().includes('johannesburg')) {
        detectedCity = 'Johannesburg';
      }

      if (detectedTitle) setFlipTitle(detectedTitle);
      if (detectedAddress) {
        setAddressMatchFeedback(null);
        setFlipAddress(detectedAddress);
      }
      if (detectedCity) {
        setAddressMatchFeedback(null);
        setFlipCity(detectedCity);
        setLocalInvestmentNodeId(resolveStrictInvestmentNodeId(detectedCity, flipProvince));
      }
      if (detectedPropType) setFlipPropertyType(detectedPropType);
      if (combinedRates > 0) setFlipRates(Math.round(combinedRates));
      if (combinedLevies > 0) setFlipLevies(Math.round(combinedLevies));
      if (combinedUtilities > 0) setFlipOtherHoldingCost(Math.round(combinedUtilities));
      if (detectedValuation > 0) setExtractedValuationZAR(detectedValuation);

      const noticeParts = [];
      if (detectedTitle) noticeParts.push(`"${detectedTitle}"`);
      if (combinedRates > 0) noticeParts.push(`Rates: R${combinedRates.toLocaleString()}/m`);
      if (combinedLevies > 0) noticeParts.push(`Levies: R${combinedLevies.toLocaleString()}/m`);
      if (combinedUtilities > 0) noticeParts.push(`Standing Utilities: R${combinedUtilities.toLocaleString()}/m`);
      if (detectedValuation > 0) noticeParts.push(`Municipal Valuation: R${detectedValuation.toLocaleString()}`);

      setPdfParseNotice(`✓ Extracted from ${files.length} statement(s): ${noticeParts.join(' • ')}`);
    } catch (err) {
      console.error('Failed to parse statement for flip:', err);
    } finally {
      setLocalIsParsingPdf(false);
    }
  };

  const handleKeySaved = async (savedKey: string) => {
    if (cachedUploadFiles && cachedUploadFiles.length > 0) {
      const updatedSettings = {
        ...(aiSettings || { provider: 'anthropic' as const, model: 'claude-sonnet-5' }),
        apiKey: savedKey,
      };
      await handlePdfUpload(cachedUploadFiles, updatedSettings);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (propOnSubmit) {
      propOnSubmit(e);
      return;
    }

    if (!flipTitle.trim()) return;

    const isScheme = flipPropertyType === 'Sectional Title Apartment' || flipPropertyType === 'Townhouse / Cluster';
    const finalLevies = flipPropertyType === 'Freehold House' ? 0 : Number(flipLevies);
    const totalMonthlyHolding = Number(flipBondPayment) + finalLevies + Number(flipRates) + Number(flipOtherHoldingCost);
    const updatedDriveVault: CloudDriveVault = {
      masterFolderUrl: flipMasterFolderUrl.trim() || undefined,
      otpDocumentUrl: flipOtpUrl.trim() || undefined,
      ratesBillUrl: flipRatesBillUrl.trim() || undefined,
      titleDeedUrl: flipTitleDeedUrl.trim() || undefined,
    };

    const municipalClearanceData = {
      sec118ArrearsZAR: Number(flipSec118Arrears) || 0,
      advanceCouncilDepositZAR: Number(flipAdvanceDeposit) || 0,
      rccStatus: flipRccStatus,
      rccApplicationDate: flipRccAppDate.trim() || undefined,
      disputeNotes: flipDisputeNotes.trim() || undefined,
    };

    const payload: Partial<FlipProject> = {
      title: flipTitle,
      address: flipAddress || (flipCity ? `${flipCity} Project` : `${flipProvince} Project`),
      city: flipCity,
      province: flipProvince,
      investmentNodeId: localInvestmentNodeId,
      floorAreaSqm: parseOptionalPositiveSqm(localFloorAreaSqm),
      cocChecklist: editingFlip?.cocChecklist || getNodeComplianceProfile(flipCity, flipProvince).defaultCertificates,
      propertyType: flipPropertyType,
      projectStrategy: localProjectStrategy,
      numberOfUnits: Math.max(1, Number(localNumberOfUnits) || 1),
      agmDate: isScheme && flipAgmDate ? flipAgmDate : undefined,
      purchasePriceZAR: Number(flipPurchasePrice),
      acquisitionCostsZAR: Number(flipAcquisitionCosts),
      baselineRenovationBudgetZAR: Number(flipRenovationBudget),
      estimatedDurationMonths: Number(flipEstimatedDuration),
      monthlyHoldingCostZAR: totalMonthlyHolding,
      monthlyBondPaymentZAR: Number(flipBondPayment),
      monthlyLeviesZAR: finalLevies,
      monthlyRatesTaxesZAR: Number(flipRates),
      monthlyOtherHoldingCostZAR: Number(flipOtherHoldingCost),
      targetExitPriceZAR: Number(flipTargetExit),
      exitCommissionPercent: Number(flipExitCommissionPercent),
      targetCompletionDate: flipCompletionDate,
      taxEntityType: flipTaxEntityType,
      municipalClearance: municipalClearanceData,
      driveVault: updatedDriveVault,
      municipalValuationZAR: extractedValuationZAR || undefined,
      zoningProfile: flipPropertyType === 'Sectional Title Apartment' ? undefined : localZoningProfile,
    };

    if (onSave) {
      onSave(payload, !isEditing);
    } else {
      if (isEditing && editingFlip) {
        updateFlipStore(editingFlip.id, payload);
      } else {
        const createdFlip: FlipProject = {
          id: `flip-${Date.now()}`,
          title: flipTitle,
          address: flipAddress || (flipCity ? `${flipCity} Project` : `${flipProvince} Project`),
          city: flipCity,
          province: flipProvince,
          investmentNodeId: localInvestmentNodeId,
          floorAreaSqm: parseOptionalPositiveSqm(localFloorAreaSqm),
          cocChecklist: getNodeComplianceProfile(flipCity, flipProvince).defaultCertificates,
          propertyType: flipPropertyType,
          projectStrategy: localProjectStrategy,
          numberOfUnits: Math.max(1, Number(localNumberOfUnits) || 1),
          agmDate: isScheme && flipAgmDate ? flipAgmDate : undefined,
          purchaseDate: new Date().toISOString().split('T')[0],
          purchasePriceZAR: Number(flipPurchasePrice),
          acquisitionCostsZAR: Number(flipAcquisitionCosts),
          baselineRenovationBudgetZAR: Number(flipRenovationBudget),
          estimatedDurationMonths: Number(flipEstimatedDuration),
          monthlyHoldingCostZAR: totalMonthlyHolding,
          monthlyBondPaymentZAR: Number(flipBondPayment),
          monthlyLeviesZAR: finalLevies,
          monthlyRatesTaxesZAR: Number(flipRates),
          monthlyOtherHoldingCostZAR: Number(flipOtherHoldingCost),
          municipalValuationZAR: extractedValuationZAR || undefined,
          targetExitPriceZAR: Number(flipTargetExit),
          exitCommissionPercent: Number(flipExitCommissionPercent),
          targetCompletionDate: flipCompletionDate,
          taxEntityType: flipTaxEntityType,
          municipalClearance: municipalClearanceData,
          drawSchedule: {
            depositPaid: false,
            firstFixApproved: false,
            finishesApproved: false,
            retentionReleased: false,
          },
          currentPhase: 'Acquisition & Conveyancing',
          linkedFundingIds: [],
          fundingRequiredZAR: Math.round((Number(flipPurchasePrice) + Number(flipAcquisitionCosts) + Number(flipRenovationBudget)) * 0.7),
          capitalRaisedZAR: 0,
          promisedReturnType: 'Fixed Interest',
          promisedReturnRatePercent: 14.0,
          promisedPayoutSchedule: 'Monthly Interest',
          securityOffered: '2nd Mortgage Bond registered over title deed',
          status: 'Active',
          zoningProfile: flipPropertyType === 'Sectional Title Apartment' ? undefined : localZoningProfile,
          driveVault: updatedDriveVault,
          boq: [],
        };
        addFlipStore(createdFlip);
      }
    }

    handleClose();
  };

  return (
    <div
      onClick={handleClose}
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
        className="bg-white rounded-t-3xl sm:rounded-xl max-w-lg w-full p-5 sm:p-6 shadow-xl border border-slate-200 max-h-[88svh] sm:max-h-[90vh] overflow-y-auto cursor-default"
      >
        <BottomSheetHandle className="-mt-2.5 mb-1.5" {...dragHandleProps} />
        <div
          {...dragHandleProps}
          className="flex items-center justify-between mb-3 touch-none sm:touch-auto select-none sm:select-auto"
        >
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            {isEditing ? (
              <>
                <Pencil className="w-5 h-5 text-indigo-600" />
                <span>Edit Buy-and-Flip Parameters</span>
              </>
            ) : (
              <>
                <Hammer className="w-5 h-5 text-indigo-600" />
                <span>Scaffold New Buy-and-Flip Project</span>
              </>
            )}
          </h3>
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Missing AI Key Guardrail Banner */}
        {!aiSettings?.apiKey && (
          <AiApiKeyGuardrailBanner onKeySaved={handleKeySaved} className="mb-3" />
        )}

        {/* Quick Auto-fill from PDF statement button / dropzone */}
        <div className="relative mb-3">
          <input
            type="file"
            id="flip-pdf-upload-modal"
            accept=".pdf"
            multiple
            className="hidden"
            disabled={isParsingPdf}
            onChange={(e) => {
              const files = Array.from(e.target.files || []).slice(0, 3);
              if (files.length > 0) handlePdfUpload(files);
            }}
          />
          <label
            htmlFor="flip-pdf-upload-modal"
            className="flex items-center justify-between p-3 bg-purple-50/70 hover:bg-purple-100/70 border border-dashed border-purple-300 rounded-xl cursor-pointer transition-all group"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-purple-950 block group-hover:text-purple-700">
                  Auto-fill from Municipal or Levy Statement (PDF)
                </span>
                <span className="text-[10px] text-purple-600">
                  Upload CoJ, Eskom, or Body Corporate bill to extract address, carrying costs & valuation
                </span>
              </div>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-white text-purple-700 px-2 py-1 rounded border border-purple-200 shrink-0">
              {isParsingPdf ? 'Parsing...' : 'Upload PDF'}
            </span>
          </label>
        </div>

        {pdfParseNotice && (
          <div className="mb-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="font-medium">{pdfParseNotice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs">
          {/* Project Strategy Toggle (Flip for Sale vs Build-to-Rent Multi-Let) */}
          <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <span className="block font-bold text-slate-800 text-[11px] uppercase tracking-wider">
                Project Strategy
              </span>
              <span className="text-[10px] text-slate-500">
                {localProjectStrategy === 'build_to_rent'
                  ? 'R 0 sale commission & R 0 flip tax • Evaluates Post-Build Equity & Cost/Unit'
                  : 'Standard resale flip • Includes agent commission & SARS flip tax reserve'}
              </span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setLocalProjectStrategy('flip_for_sale')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  localProjectStrategy === 'flip_for_sale'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Flip for Sale
              </button>
              <button
                type="button"
                onClick={() => setLocalProjectStrategy('build_to_rent')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  localProjectStrategy === 'build_to_rent'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Build-to-Rent
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Project Name *</label>
              <input
                type="text"
                name="projectName"
                autoComplete="off"
                required
                placeholder="e.g. Tembisa 8-Unit Multi-Let Build"
                value={flipTitle}
                onChange={(e) => setFlipTitle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Units / Rooms</label>
              <input
                type="number"
                name="numberOfUnits"
                min="1"
                step="1"
                value={localNumberOfUnits}
                onChange={(e) => setLocalNumberOfUnits(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-indigo-700"
                title="Number of residential units or rooms (scaffolds leases on rental graduation)"
              />
            </div>
            <div>
              <label htmlFor="flip-floor-area-input" className="block font-semibold text-slate-700 mb-1">
                Floor Area (m²)
              </label>
              <input
                id="flip-floor-area-input"
                data-testid="flip-floor-area-input"
                type="number"
                name="floorAreaSqm"
                min="1"
                step="any"
                autoComplete="off"
                placeholder="e.g. 240"
                value={localFloorAreaSqm}
                onChange={(e) => setLocalFloorAreaSqm(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900"
                title="Optional total floor area in square metres (m²)"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Street Address</label>
              <AddressAutocompleteInput
                name="propertyAddress"
                placeholder="e.g. 18 Victoria Road"
                value={flipAddress}
                onChange={setFlipAddress}
                onPlaceSelected={(result: SelectedPlaceResult) => {
                  const resolved = resolvePlaceSelectionForForm(result, flipAddress, flipProvince);
                  setFlipAddress(resolved.address);
                  setFlipCity(resolved.city);
                  setFlipProvince(resolved.province);
                  prevFlipProvinceRef.current = resolved.province;
                  setLocalInvestmentNodeId(resolved.investmentNodeId);
                  setAddressMatchFeedback(resolved.feedback);
                }}
                onManualEdit={() => setAddressMatchFeedback(null)}
                matchFeedback={addressMatchFeedback}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <InvestmentNodeSelect
                label="City / Region"
                name="propertyCity"
                value={flipCity}
                province={flipProvince}
                onChange={(newCity, newProvince) => {
                  setFlipCity(newCity);
                  setFlipProvince(newProvince);
                  prevFlipProvinceRef.current = newProvince;
                  setLocalInvestmentNodeId(resolveStrictInvestmentNodeId(newCity, newProvince));
                }}
                showProfileBanner={false}
                selectClassName="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-medium text-slate-800"
              />
            </div>
          </div>

          {/* Selected Investment Node Profile & Regional Compliance Strip */}
          <InvestmentNodeBanner city={flipCity} province={flipProvince} />

          {/* Property Title Type & Body Corporate AGM Section */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block font-bold text-slate-800 text-[11px] uppercase tracking-wider">
                  Property Title Type
                </label>
                <span className="text-[10px] text-slate-500">STSMA & Governance Classification</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'Freehold House', label: 'Freehold House' },
                    { id: 'Townhouse / Cluster', label: 'Townhouse / Cluster' },
                    { id: 'Sectional Title Apartment', label: 'Sectional Title' },
                    { id: 'Multi-unit Commercial', label: 'Commercial' },
                  ] as const
                ).map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setFlipPropertyType(pt.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all text-center border cursor-pointer ${
                      flipPropertyType === pt.id
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs font-bold'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {pt.label}
                  </button>
                ))}
              </div>
            </div>

            {(flipPropertyType === 'Sectional Title Apartment' || flipPropertyType === 'Townhouse / Cluster') && (
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-1">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 text-xs">
                    <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Scheduled Body Corporate AGM Date</span>
                  </label>
                  <span className="text-[10px] text-indigo-600 font-medium">
                    Auto-schedules reminder task 14 days prior
                  </span>
                </div>
                <input
                  type="date"
                  value={flipAgmDate}
                  onChange={(e) => setFlipAgmDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                />
              </div>
            )}
          </div>

          {/* Progressive Disclosure: Municipal Zoning & Multi-Let Consent Rights (Optional) */}
          {flipPropertyType !== 'Sectional Title Apartment' &&
            (localProjectStrategy === 'build_to_rent' || Number(localNumberOfUnits) > 1) && (
              <div className="p-3 bg-amber-50/60 rounded-lg border border-amber-200/90 space-y-2.5">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setIsZoningDrawerOpen(!isZoningDrawerOpen)}
                    className="flex items-center gap-1.5 text-left text-[11px] font-bold text-amber-950 uppercase tracking-wider hover:text-amber-800 transition-colors cursor-pointer select-none"
                  >
                    <Landmark className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Municipal Zoning &amp; Multi-Let Consent Rights (Optional)</span>
                    {isZoningDrawerOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    )}
                  </button>
                  {localZoningProfile && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded border border-amber-300">
                        {formatZoningTransitionLabel(localZoningProfile)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLocalZoningProfile(undefined)}
                        className="text-[10px] text-slate-500 hover:text-rose-600 underline cursor-pointer"
                        title="Clear zoning configuration"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                {isZoningDrawerOpen && (
                  <div className="pt-2 border-t border-amber-200/70 space-y-3 text-xs animate-in fade-in duration-150">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          South African Town Planning Presets
                        </label>
                        <span className="text-[10px] text-slate-500">
                          Click to populate statutory density &amp; coverage parameters
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'res-1', label: 'Res 1 (FAR 0.5)' },
                            { id: 'res-3', label: 'Res 3 (40 du/ha)' },
                            { id: 'res-4', label: 'Res 4 (80 du/ha)' },
                            { id: 'township-infill', label: 'Township Infill' },
                          ] as const
                        ).map((preset) => {
                          const active = isZoningPresetActive(preset.id);
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleApplyZoningPreset(preset.id)}
                              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all text-center border cursor-pointer ${
                                active
                                  ? 'bg-amber-600 text-white border-amber-600 shadow-2xs font-bold'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                        Permissible Multi-Let Consent Uses (Council Approved)
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className="inline-flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 hover:border-amber-300 cursor-pointer select-none text-xs">
                          <input
                            type="checkbox"
                            checked={Boolean(localZoningProfile?.consentUses?.secondDwellingPermitted)}
                            onChange={() => handleToggleConsentUse('secondDwellingPermitted')}
                            className="w-3.5 h-3.5 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                          />
                          <span className="font-medium text-slate-800">2nd Dwelling / Cottage</span>
                        </label>
                        <label className="inline-flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 hover:border-amber-300 cursor-pointer select-none text-xs">
                          <input
                            type="checkbox"
                            checked={Boolean(localZoningProfile?.consentUses?.backyardMicroUnitsPermitted)}
                            onChange={() => handleToggleConsentUse('backyardMicroUnitsPermitted')}
                            className="w-3.5 h-3.5 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                          />
                          <span className="font-medium text-slate-800">Backyard Micro-Units</span>
                        </label>
                        <label className="inline-flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 hover:border-amber-300 cursor-pointer select-none text-xs">
                          <input
                            type="checkbox"
                            checked={Boolean(localZoningProfile?.consentUses?.studentCommuneConsent)}
                            onChange={() => handleToggleConsentUse('studentCommuneConsent')}
                            className="w-3.5 h-3.5 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                          />
                          <span className="font-medium text-slate-800">Student Commune</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Purchase Price (ZAR)</label>
              <input
                type="number"
                name="purchasePriceZAR"
                autoComplete="off"
                min="0"
                step="any"
                value={flipPurchasePrice}
                onChange={(e) => setFlipPurchasePrice(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Acquisition Costs (Duty + Fees)</label>
              <input
                type="number"
                name="acquisitionCostsZAR"
                autoComplete="off"
                min="0"
                step="any"
                value={flipAcquisitionCosts}
                onChange={(e) => setFlipAcquisitionCosts(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Baseline Reno Budget (ZAR)</label>
              <input
                type="number"
                name="renovationBudgetZAR"
                autoComplete="off"
                min="0"
                step="any"
                value={flipRenovationBudget}
                onChange={(e) => setFlipRenovationBudget(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Target Exit Price (ZAR)</label>
              <input
                type="number"
                name="targetExitPriceZAR"
                autoComplete="off"
                min="0"
                step="any"
                value={flipTargetExit}
                onChange={(e) => setFlipTargetExit(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-emerald-700"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Exit Commission (%)</label>
              <input
                type="number"
                name="exitCommissionPercent"
                autoComplete="off"
                min="0"
                max="100"
                step="0.05"
                value={flipExitCommissionPercent}
                onChange={(e) => setFlipExitCommissionPercent(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold text-slate-900"
                placeholder="5.75"
              />
            </div>
          </div>

          {/* Municipal Valuation Benchmark Chip (if extracted) */}
          {extractedValuationZAR && extractedValuationZAR > 0 ? (
            <div className="flex items-center justify-between p-2.5 bg-purple-50 rounded-lg border border-purple-200">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-semibold text-purple-900 inline-flex items-center gap-1.5">
                  <Landmark className="w-3.5 h-3.5 text-purple-700" />
                  <span>Municipal Valuation: <strong>{formatZAR(extractedValuationZAR)}</strong></span>
                </span>
                <span className="text-[10px] text-purple-700 bg-purple-100 px-1.5 py-0.5 rounded border border-purple-200 font-medium">
                  CoJ Benchmark
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFlipTargetExit(extractedValuationZAR)}
                className="text-[11px] font-bold text-purple-700 bg-white hover:bg-purple-100 px-2 py-1 rounded border border-purple-300 shadow-2xs transition-colors cursor-pointer shrink-0"
              >
                Use as Target Exit (ARV) →
              </button>
            </div>
          ) : null}

          {/* Holding Period Carrying Costs Inputs (Itemized) */}
          <div className="p-3 bg-amber-50/60 rounded-lg border border-amber-200/90 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-amber-900 uppercase tracking-wider">
                Holding Period Carrying Costs (Itemized)
              </span>
              <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                Total: {formatZAR(flipEstimatedDuration * (Number(flipBondPayment) + (flipPropertyType === 'Freehold House' ? 0 : Number(flipLevies)) + Number(flipRates) + Number(flipOtherHoldingCost)))}
              </span>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1 text-xs">Estimated Duration (Months)</label>
              <input
                type="number"
                name="durationMonths"
                autoComplete="off"
                min="1"
                max="36"
                value={flipEstimatedDuration}
                onChange={(e) => setFlipEstimatedDuration(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]">Interim Bond (ZAR/m)</label>
                <input
                  type="number"
                  name="interimBondPaymentZAR"
                  autoComplete="off"
                  min="0"
                  step="any"
                  value={flipBondPayment}
                  onChange={(e) => setFlipBondPayment(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700 text-[11px]">
                    {flipPropertyType === 'Freehold House' ? 'Levies (N/A)' : 'Levies (ZAR/m)'}
                  </label>
                  {flipPropertyType === 'Freehold House' && (
                    <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 px-1 rounded">R0</span>
                  )}
                </div>
                <input
                  type="number"
                  name="holdingLeviesZAR"
                  autoComplete="off"
                  min="0"
                  step="any"
                  disabled={flipPropertyType === 'Freehold House'}
                  value={flipPropertyType === 'Freehold House' ? 0 : flipLevies}
                  onChange={(e) => setFlipLevies(Number(e.target.value))}
                  className={`w-full px-2.5 py-1.5 border rounded-lg text-xs font-medium ${
                    flipPropertyType === 'Freehold House'
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : 'bg-white border-slate-300'
                  }`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]">Rates & Taxes (ZAR/m)</label>
                <input
                  type="number"
                  name="holdingRatesZAR"
                  autoComplete="off"
                  min="0"
                  step="any"
                  value={flipRates}
                  onChange={(e) => setFlipRates(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]">Other Costs (ZAR/m)</label>
                <input
                  type="number"
                  name="holdingOtherCostsZAR"
                  autoComplete="off"
                  min="0"
                  step="any"
                  value={flipOtherHoldingCost}
                  onChange={(e) => setFlipOtherHoldingCost(Number(e.target.value))}
                  placeholder="Security, ins."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs"
                />
              </div>
            </div>

            <div className="p-2 bg-amber-100/70 rounded-lg flex items-center justify-between text-xs text-amber-950 font-semibold">
              <span>Total Monthly Carrying Burn:</span>
              <span className="font-bold text-sm text-amber-800">
                {formatZAR(Number(flipBondPayment) + (flipPropertyType === 'Freehold House' ? 0 : Number(flipLevies)) + Number(flipRates) + Number(flipOtherHoldingCost))}/mo
              </span>
            </div>
          </div>

          {/* Entity Tax Structure (Requirement 5) */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-[11px] text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-indigo-600" />
                <span>Tax Entity & Tax Rate</span>
              </label>
              <span className="text-[10px] text-slate-500">Corporate vs Individual</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tax Entity Type</label>
                <select
                  value={flipTaxEntityType}
                  onChange={(e) => setFlipTaxEntityType(e.target.value as 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax')}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs text-slate-800 cursor-pointer"
                >
                  <option value="Company (27%)">Company / PTY Ltd (27% Corporate Tax)</option>
                  <option value="Individual (45%)">Individual / Sole Prop (45% Marginal Tax)</option>
                  <option value="Pre-Tax">Pre-Tax / Gross Model (0%)</option>
                </select>
              </div>
              <div className="flex items-center p-2 bg-indigo-50/60 rounded-lg border border-indigo-100 text-[11px] text-indigo-900 leading-snug">
                <span>
                  {flipTaxEntityType === 'Company (27%)' && 'Applies SARS 27% corporate income tax rate to net trading flip upside.'}
                  {flipTaxEntityType === 'Individual (45%)' && 'Applies top marginal individual tax rate of 45% for high-bracket investors.'}
                  {flipTaxEntityType === 'Pre-Tax' && 'Excludes provisional tax provision; models pre-tax gross operational return.'}
                </span>
              </div>
            </div>
          </div>

          {/* Section 118 Rates Clearance & Municipal Arrears (Requirement 3) */}
          <div className="p-3 bg-amber-50/60 rounded-lg border border-amber-200/90 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-amber-700" />
                <span title="Municipal Systems Act Section 118(1) Rates Clearance Certificate (RCC)">Municipal Rates Clearance & Arrears</span>
              </span>
              <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                Municipal Systems Act
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]" title="Municipal Systems Act Sec 118(1) 2-year historic arrears">Municipal Arrears (ZAR)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={flipSec118Arrears}
                  onChange={(e) => setFlipSec118Arrears(Number(e.target.value))}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs"
                />
                <span className="text-[9px] text-slate-500">2-yr historic municipal debt</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]">Advance Council Deposit (ZAR)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={flipAdvanceDeposit}
                  onChange={(e) => setFlipAdvanceDeposit(Number(e.target.value))}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs"
                />
                <span className="text-[9px] text-slate-500">4-6 mos forward deposit</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]">RCC Clearance Status</label>
                <select
                  value={flipRccStatus}
                  onChange={(e) => setFlipRccStatus(e.target.value as NonNullable<FlipProject['municipalClearance']>['rccStatus'])}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs text-slate-800 cursor-pointer"
                >
                  <option value="Pending Application">Pending Application</option>
                  <option value="Figures Issued">Figures Issued</option>
                  <option value="Paid & Awaiting Certificate">Paid & Awaiting Certificate</option>
                  <option value="Disputed">Disputed (CoJ Billing Query)</option>
                  <option value="Certificate Issued">Certificate Issued (Clear for Transfer)</option>
                </select>
                <span className="text-[9px] text-slate-500">Council certificate phase</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-[11px]">RCC Application Date</label>
                <input
                  type="date"
                  value={flipRccAppDate}
                  onChange={(e) => setFlipRccAppDate(e.target.value)}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-xs"
                />
                <span className="text-[9px] text-slate-500">Lodge date with council</span>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                Municipal Billing Query / Dispute Notes
              </label>
              <input
                type="text"
                placeholder="e.g. City of Joburg estimated meter dispute logged (Ref #...)"
                value={flipDisputeNotes}
                onChange={(e) => setFlipDisputeNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
              />
            </div>
          </div>

          {/* Cloud & Web Document Vault Section */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Cloud &amp; Web Document Vault</span>
              </span>
              <span className="text-[10px] text-slate-500">OneDrive • GDrive • Dropbox</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Deal Folder URL</label>
                <input
                  type="url"
                  placeholder="https://1drv.ms/... or drive.google.com/..."
                  value={flipMasterFolderUrl}
                  onChange={(e) => setFlipMasterFolderUrl(e.target.value)}
                  className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Signed OTP PDF URL</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={flipOtpUrl}
                  onChange={(e) => setFlipOtpUrl(e.target.value)}
                  className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rates & Levies Statement</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={flipRatesBillUrl}
                  onChange={(e) => setFlipRatesBillUrl(e.target.value)}
                  className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Title Deed / SG Diagram</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={flipTitleDeedUrl}
                  onChange={(e) => setFlipTitleDeedUrl(e.target.value)}
                  className="w-full px-2 py-1 text-[11px] border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Target Completion Date</label>
            <input
              type="date"
              value={flipCompletionDate}
              onChange={(e) => setFlipCompletionDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 ${
                isEditing ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-emerald-600 hover:bg-emerald-700'
              } text-white rounded-lg font-semibold cursor-pointer flex items-center gap-1.5`}
            >
              {isEditing && <CheckCircle2 className="w-4 h-4" />}
              <span>{isEditing ? 'Update Flip Project' : 'Create Flip'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
