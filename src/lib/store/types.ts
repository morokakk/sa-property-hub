import { StateCreator } from 'zustand';
import {
  RentalProperty,
  Lease,
  LeaseInspectionRecord,
  RentalApplicant,
  ExtractedRentalUnit,
  RentalRefinanceParams,
  FlipProject,
  BOQItem,
  FlipToRentalConversionParams,
  OpportunityDeal,
  PassReason,
  FundingSource,
  UtilityStatement,
  MeterReading,
  PropertyMeter,
  TenantPaymentRecord,
  ArrearsWriteOff,
  Transaction,
  TaskItem,
  LocalSupplier,
  MunicipalContact,
  InvestorProfile,
  AnalyzerDraft,
  AiSettings,
  PortfolioSummary,
  AnalyzerSectionId,
  AnalyzerLayoutPreset,
  DevelopmentProject,
  DevelopmentUnit,
  DealStrategy,
  ProposalCopyOverrides,
  ProposalStrategyKey,
} from '@/types';
import type { PortfolioStateSnapshot } from '@/lib/db/mergePortfolioState';

// 1. Rental Slice
export interface RentalSliceState {
  rentals: RentalProperty[];
}
export interface RentalSliceActions {
  addRental: (rental: RentalProperty) => void;
  bulkAddRentals: (rentals: RentalProperty[]) => { addedCount: number; duplicateCount: number };
  reconcileImportedRentals: (units: ExtractedRentalUnit[]) => {
    updatedCount: number;
    newCount: number;
    addedCount: number;
    varianceCount: number;
  };
  updateRental: (id: string, updates: Partial<RentalProperty>) => void;
  setRentalsPortfolioGroup: (propertyIds: string[], groupName: string | undefined) => void;
  deleteRental: (id: string) => void;
  addMaintenanceLog: (rentalId: string, log: Omit<RentalProperty['maintenanceHistory'][0], 'id'>) => void;
  updateMaintenanceLog: (
    rentalId: string,
    logId: string,
    updates: Partial<Omit<RentalProperty['maintenanceHistory'][0], 'id'>>
  ) => void;
  deleteMaintenanceLog: (rentalId: string, logId: string) => void;
  markRentalAsSold: (
    rentalId: string,
    actualSalePrice: number,
    netCashProceeds: number,
    soldDate: string,
    exitNotes?: string,
    exitDetails?: {
      exitCommissionPercent?: number;
      bondCancellationFeeZAR?: number;
      earlyTerminationNoticeGiven?: boolean;
      earlyTerminationPenaltyZAR?: number;
    }
  ) => void;
  reopenRental: (rentalId: string) => void;
  refinanceRental: (params: RentalRefinanceParams) => void;
  markTenantNotice: (
    propertyId: string,
    leaseId: string,
    notice: {
      noticeGivenDate: string;
      vacationDate: string;
      noticeReason: string;
      noticeNotes?: string;
    }
  ) => void;
  cancelTenantNotice: (propertyId: string, leaseId: string) => void;
  finalizeTenantMoveOut: (
    propertyId: string,
    leaseId: string,
    params: {
      vacationDate: string;
      departureReason: string;
      forwardingNotes?: string;
      action: 'vacant' | 'replacement';
      replacementLease?: Partial<Lease>;
      inspectionRecord?: LeaseInspectionRecord;
      depositRefundedZAR?: number;
      placedApplicantId?: string;
      declineCompetingForUnit?: boolean;
    }
  ) => void;
  addRentalApplicant: (
    propertyId: string,
    applicant: Omit<RentalApplicant, 'id' | 'createdAt'>
  ) => void;
  updateRentalApplicant: (
    propertyId: string,
    applicantId: string,
    updates: Partial<Omit<RentalApplicant, 'id' | 'createdAt'>>
  ) => void;
  deleteRentalApplicant: (propertyId: string, applicantId: string) => void;
  onboardApplicantToVacantUnit: (
    propertyId: string,
    leaseId: string,
    applicantId: string,
    params: {
      monthlyRentZAR: number;
      depositHeldZAR: number;
      leaseStartDate: string;
      leaseEndDate: string;
      annualEscalationPercent?: number;
      tenantEmail?: string;
      declineCompetingForUnit?: boolean;
    }
  ) => void;
  syncRentalReminders: (propertyId: string) => number;
}
export type RentalSlice = RentalSliceState & RentalSliceActions;

// 2. Flip Slice
export interface FlipSliceState {
  flips: FlipProject[];
}
export interface FlipSliceActions {
  addFlip: (flip: FlipProject) => void;
  bulkAddFlips: (flips: FlipProject[]) => { addedCount: number; duplicateCount: number };
  updateFlip: (id: string, updates: Partial<FlipProject>) => void;
  deleteFlip: (id: string) => void;
  addBOQItem: (flipId: string, item: Omit<BOQItem, 'id'>) => void;
  updateBOQItem: (flipId: string, boqId: string, updates: Partial<BOQItem>) => void;
  deleteBOQItem: (flipId: string, boqId: string) => void;
  markFlipAsCompleted: (
    flipId: string,
    actualSalePrice: number,
    netCashProceeds: number,
    soldDate: string,
    exitNotes?: string,
    exitDetails?: {
      exitCommissionPercent?: number;
      bondCancellationFeeZAR?: number;
      earlyTerminationNoticeGiven?: boolean;
      earlyTerminationPenaltyZAR?: number;
    }
  ) => void;
  reopenFlip: (flipId: string) => void;
  convertFlipToRental: (params: FlipToRentalConversionParams) => RentalProperty;
  syncFlipReminders: (flipId: string) => number;
}
export type FlipSlice = FlipSliceState & FlipSliceActions;

// 3. Opportunity Slice
export interface OpportunitySliceState {
  opportunities: OpportunityDeal[];
}
export interface OpportunitySliceActions {
  addOpportunity: (opp: OpportunityDeal) => void;
  bulkAddOpportunities: (opps: OpportunityDeal[]) => { addedCount: number; duplicateCount: number };
  updateOpportunity: (id: string, updates: Partial<OpportunityDeal>) => void;
  deleteOpportunity: (id: string) => void;
  duplicateOpportunity: (oppId: string) => void;
  passOpportunity: (id: string, reason: PassReason, notes?: string) => void;
  reactivateOpportunity: (id: string) => void;
  advanceOpportunityStage: (id: string) => void;
  promoteOpportunityToFlip: (oppId: string) => void;
  promoteOpportunityToRental: (oppId: string) => void;
}
export type OpportunitySlice = OpportunitySliceState & OpportunitySliceActions;

// 4. Funding Slice
export interface FundingSliceState {
  funding: FundingSource[];
}
export interface FundingSliceActions {
  addFunding: (source: FundingSource) => void;
  updateFunding: (id: string, updates: Partial<FundingSource>) => void;
  deleteFunding: (id: string) => void;
  syncFundingWithDealDelay: (fundingId: string, delayDays: number, reason: string) => void;
  syncFundingReminders: (fundingId: string) => number;
}
export type FundingSlice = FundingSliceState & FundingSliceActions;

// 5. Utilities Slice
export interface UtilitiesSliceActions {
  addUtilityStatement: (propertyId: string, statement: UtilityStatement) => void;
  deleteUtilityStatement: (propertyId: string, statementId: string) => void;
  setStatementTenantBillingMethod: (propertyId: string, statementId: string, method: 'municipal_statement' | 'independent_actuals') => void;
  addMeterReading: (propertyId: string, reading: Omit<MeterReading, 'id' | 'createdAt'>) => void;
  deleteMeterReading: (propertyId: string, readingId: string) => void;
  updateMeterReadingDispute: (propertyId: string, readingId: string, disputeData: Partial<MeterReading>) => void;
  addPropertyMeter: (propertyId: string, meter: Omit<PropertyMeter, 'id' | 'createdAt'>) => void;
  updatePropertyMeter: (propertyId: string, meterId: string, updates: Partial<PropertyMeter>) => void;
  deletePropertyMeter: (propertyId: string, meterId: string) => void;
}
export type UtilitiesSlice = UtilitiesSliceActions;

// 6. Tenant Accounting Slice
export interface TenantAccountingSliceActions {
  recordTenantPayment: (
    propertyId: string,
    payment: Omit<TenantPaymentRecord, 'id' | 'createdAt' | 'propertyId'> & {
      id?: string;
      propertyId?: string;
    }
  ) => void;
  updateTenantPayment: (propertyId: string, paymentId: string, updates: Partial<TenantPaymentRecord>) => void;
  deleteTenantPayment: (propertyId: string, paymentId: string) => void;
  recordArrearsWriteOff: (
    propertyId: string,
    writeOff: Omit<ArrearsWriteOff, 'id' | 'createdAt'> & {
      id?: string;
    }
  ) => void;
  deleteArrearsWriteOff: (propertyId: string, writeOffId: string) => void;
  updateArrearsOpeningBalance: (propertyId: string, openingBalance: number, leaseId?: string) => void;
  addTransaction: (propertyId: string, transaction: Omit<Transaction, 'id'>) => void;
  deleteTransaction: (propertyId: string, transactionId: string) => void;
}
export type TenantAccountingSlice = TenantAccountingSliceActions;

// 7. Task Slice
export interface TaskSliceState {
  tasks: TaskItem[];
}
export interface TaskSliceActions {
  addTask: (task: Omit<TaskItem, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => void;
  toggleTaskStatus: (taskId: string) => void;
  updateTask: (taskId: string, updates: Partial<TaskItem>) => void;
  deleteTask: (taskId: string) => void;
}
export type TaskSlice = TaskSliceState & TaskSliceActions;

// 8. Directory Slice
export interface DirectorySliceState {
  suppliers: LocalSupplier[];
  municipalDirectory: MunicipalContact[];
}
export interface DirectorySliceActions {
  addSupplier: (supplier: LocalSupplier) => void;
  updateSupplier: (id: string, updates: Partial<LocalSupplier>) => void;
  deleteSupplier: (id: string) => void;
  addMunicipalContact: (contact: Omit<MunicipalContact, 'id'>) => void;
  updateMunicipalContact: (id: string, updates: Partial<MunicipalContact>) => void;
  deleteMunicipalContact: (id: string) => void;
  resetMunicipalDirectory: () => void;
}
export type DirectorySlice = DirectorySliceState & DirectorySliceActions;

// 9. Settings Slice
export interface SettingsSliceState {
  liquidCapitalReserve: number;
  investorProfile: InvestorProfile;
  analyzerDraft: AnalyzerDraft;
  aiSettings: AiSettings;
  rentalForecastView: 'wealth-only' | 'cashflow-only';
  completedGuideSteps: string[];
  analyzerSectionOrder: AnalyzerSectionId[];
  hiddenAnalyzerSections: AnalyzerSectionId[];
  proposalOverridesByDealId: Record<string, ProposalCopyOverrides>;
}
export interface SettingsSliceActions {
  updateLiquidReserve: (amount: number) => void;
  updateInvestorProfile: (profile: Partial<InvestorProfile>) => void;
  updateAiSettings: (settings: Partial<AiSettings>) => void;
  updateAnalyzerDraft: (patch: Partial<AnalyzerDraft>) => void;
  setRentalForecastView: (mode: 'wealth-only' | 'cashflow-only') => void;
  toggleGuideStep: (stepId: string) => void;
  resetGuideProgress: () => void;
  toggleAnalyzerSectionVisibility: (id: AnalyzerSectionId) => void;
  moveAnalyzerSection: (id: AnalyzerSectionId, direction: 'up' | 'down') => void;
  applyAnalyzerLayoutPreset: (preset: AnalyzerLayoutPreset, strategy?: DealStrategy) => void;
  setProposalCopyOverride: (dealId: string, patch: Partial<ProposalCopyOverrides>) => void;
  resetProposalCopyField: (
    dealId: string,
    field: keyof Omit<ProposalCopyOverrides, 'updatedAt'>,
    strategyKey?: ProposalStrategyKey
  ) => void;
  resetProposalCopyOverrides: (dealId: string) => void;
  restoreProposalCopyOverrides: (dealId: string, snapshot: ProposalCopyOverrides) => void;
}
export type SettingsSlice = SettingsSliceState & SettingsSliceActions;

// 10. System Slice
export interface SystemSliceActions {
  getSummary: () => PortfolioSummary;
  hydrateFromCloudState: (snapshot: PortfolioStateSnapshot) => void;
  resetToDemoData: () => void;
  clearAllData: () => void;
  clearDemoItemsOnly: () => number;
  importPortfolioJSON: (jsonString: string) => boolean;
}
export type SystemSlice = SystemSliceActions;

// 4b. Development Slice
export interface DevelopmentSliceState {
  developments: DevelopmentProject[];
}
export interface DevelopmentSliceActions {
  addDevelopment: (dev: DevelopmentProject) => void;
  updateDevelopment: (id: string, updates: Partial<DevelopmentProject>) => void;
  deleteDevelopment: (id: string) => void;
  sellDevelopmentUnit: (
    devId: string,
    unitId: string,
    buyerName?: string,
    salePriceZAR?: number,
    conveyancerRef?: string
  ) => void;
  updateDevelopmentUnit: (
    devId: string,
    unitId: string,
    updates: Partial<DevelopmentUnit>
  ) => void;
  graduateRetainedUnitsToRental: (devId: string) => RentalProperty;
  promoteOpportunityToDevelopment: (oppId: string) => string;
  addDevelopmentBOQItem: (
    devId: string,
    item: Omit<BOQItem, 'id' | 'varianceZAR'> & { varianceZAR?: number }
  ) => void;
  updateDevelopmentBOQItem: (devId: string, boqId: string, updates: Partial<BOQItem>) => void;
  deleteDevelopmentBOQItem: (devId: string, boqId: string) => void;
  syncDevelopmentReminders: (devId: string) => number;
}
export type DevelopmentSlice = DevelopmentSliceState & DevelopmentSliceActions;

// Root Store Combined Type
export type RootStoreState = RentalSlice &
  FlipSlice &
  OpportunitySlice &
  FundingSlice &
  DevelopmentSlice &
  UtilitiesSlice &
  TenantAccountingSlice &
  TaskSlice &
  DirectorySlice &
  SettingsSlice &
  SystemSlice;

// Backward-compatible alias
export type PortfolioState = RootStoreState;

// Slice creator helper type adhering to Zustand persist pattern
export type StoreSlice<TSlice> = StateCreator<
  RootStoreState,
  [['zustand/persist', unknown]],
  [],
  TSlice
>;
