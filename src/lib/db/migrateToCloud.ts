import { supabase } from '@/lib/supabaseClient';
import type { Database } from '@/types/supabase';
import type {
  RentalProperty,
  FlipProject,
  DevelopmentProject,
  OpportunityDeal,
  FundingSource,
  LocalSupplier,
  TaskItem,
  InvestorProfile,
  AnalyzerDraft,
  AiSettings,
  ProposalCopyOverrides,
  MunicipalContact,
} from '@/types';
import {
  DEMO_RENTAL_IDS,
  DEMO_FLIP_IDS,
  DEMO_DEV_IDS,
  DEMO_OPP_IDS,
  DEMO_FUNDING_IDS,
  DEMO_TASK_IDS,
  DEMO_SUPPLIER_IDS,
} from './mergePortfolioState';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_DEVELOPMENTS,
  INITIAL_OPPORTUNITIES,
  INITIAL_FUNDING,
  INITIAL_TASKS,
  INITIAL_SUPPLIERS,
  INITIAL_INVESTOR_PROFILE,
  INITIAL_MUNICIPAL_DIRECTORY,
} from '@/lib/store/initialData';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import {
  getKnownHydratedManagerIds,
  isApplyingCloudSnapshot,
  isManagerAuthoredEntry,
  recordKnownHydratedManagerIds,
} from './cloudSyncState';

export type PropertyManagerJsonbRow = Partial<
  Pick<
    PropertyInsert,
    'id' | 'payment_records' | 'maintenance_history' | 'meter_readings' | 'applicants'
  >
>;

export interface MergeManagerJsonbResult<T extends PropertyManagerJsonbRow> {
  mergedRow: T;
  newlyMergedIds: string[];
  didMerge: boolean;
  mergedFields: {
    payment_records: unknown[];
    maintenance_history: unknown[];
    meter_readings: unknown[];
    applicants: unknown[];
  };
}

const MANAGER_JSONB_COLUMNS = [
  'payment_records',
  'maintenance_history',
  'meter_readings',
  'applicants',
] as const;

/**
 * Pure helper preserving concurrent manager-authored JSONB entries during owner auto-sync pushes
 * without resurrecting manager entries the owner intentionally deleted (P0-4).
 *
 * Cloud items are union-preserved iff:
 * 1. They are tagged `loggedByRole === 'manager'` or `loggedByManager === true`.
 * 2. They have a non-empty string `id` missing from `localRow`.
 * 3. Their `id` is NOT in `knownHydratedManagerIds` (i.e. they were not previously hydrated and then deleted by the owner).
 */
export function mergeManagerAuthoredJsonbEntries<T extends PropertyManagerJsonbRow>(
  localRow: T,
  cloudRow: PropertyManagerJsonbRow | null | undefined,
  knownHydratedManagerIds: ReadonlySet<string>
): MergeManagerJsonbResult<T> {
  const mergedFields: MergeManagerJsonbResult<T>['mergedFields'] = {
    payment_records: Array.isArray(localRow.payment_records) ? [...localRow.payment_records] : [],
    maintenance_history: Array.isArray(localRow.maintenance_history)
      ? [...localRow.maintenance_history]
      : [],
    meter_readings: Array.isArray(localRow.meter_readings) ? [...localRow.meter_readings] : [],
    applicants: Array.isArray(localRow.applicants) ? [...localRow.applicants] : [],
  };

  if (!cloudRow) {
    return {
      mergedRow: localRow,
      newlyMergedIds: [],
      didMerge: false,
      mergedFields,
    };
  }

  let didMerge = false;
  const newlyMergedIds: string[] = [];

  for (const col of MANAGER_JSONB_COLUMNS) {
    const cloudArr = Array.isArray(cloudRow[col]) ? (cloudRow[col] as unknown[]) : [];
    if (cloudArr.length === 0) continue;

    const localArr = mergedFields[col];
    const seenIds = new Set<string>();
    for (const item of localArr) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const id = (item as Record<string, unknown>).id;
        if (typeof id === 'string' && id.trim().length > 0) {
          seenIds.add(id.trim());
        }
      }
    }

    const toPreserve: unknown[] = [];
    for (const item of cloudArr) {
      if (!isManagerAuthoredEntry(item)) continue;
      const rawId = (item as Record<string, unknown>).id;
      if (typeof rawId !== 'string') continue;
      const id = rawId.trim();
      if (!id || seenIds.has(id) || knownHydratedManagerIds.has(id)) continue;
      seenIds.add(id);
      toPreserve.push(item);
      newlyMergedIds.push(id);
    }

    if (toPreserve.length > 0) {
      mergedFields[col] = [...localArr, ...toPreserve];
      didMerge = true;
    }
  }

  return {
    mergedRow: didMerge ? { ...localRow, ...mergedFields } : localRow,
    newlyMergedIds,
    didMerge,
    mergedFields,
  };
}

function appendMissingEntriesById<T>(localArr: T[] | undefined, mergedArr: unknown[]): T[] {
  const base = Array.isArray(localArr) ? localArr : [];
  const existingIds = new Set<string>();
  for (const item of base) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const id = (item as Record<string, unknown>).id;
      if (typeof id === 'string' && id.trim().length > 0) {
        existingIds.add(id.trim());
      }
    }
  }
  const missing: T[] = [];
  for (const item of mergedArr) {
    if (!isManagerAuthoredEntry(item)) continue;
    const rawId = (item as Record<string, unknown>).id;
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (!id || existingIds.has(id)) continue;
    existingIds.add(id);
    missing.push(item as T);
  }
  return missing.length > 0 ? [...base, ...missing] : base;
}

export function isStockDemoState(state?: PortfolioMigrationPayload | null): boolean {
  if (!state) return false;

  const rentals = state.rentals || [];
  const flips = state.flips || [];
  const developments = state.developments || [];
  const opps = state.opportunities || [];
  const funding = state.funding || [];
  const tasks = state.tasks || [];
  const suppliers = state.suppliers || [];

  if (
    rentals.length === 0 &&
    flips.length === 0 &&
    developments.length === 0 &&
    opps.length === 0 &&
    funding.length === 0 &&
    tasks.length === 0 &&
    suppliers.length === 0
  ) {
    return false;
  }

  // If any provided collection count differs from initial demo data, the user has removed or added items
  if (state.rentals !== undefined && rentals.length !== INITIAL_RENTALS.length) return false;
  if (state.flips !== undefined && flips.length !== INITIAL_FLIPS.length) return false;
  if (state.developments !== undefined && developments.length !== INITIAL_DEVELOPMENTS.length) return false;
  if (state.opportunities !== undefined && opps.length !== INITIAL_OPPORTUNITIES.length) return false;
  if (state.funding !== undefined && funding.length !== INITIAL_FUNDING.length) return false;
  if (state.tasks !== undefined && tasks.length !== INITIAL_TASKS.length) return false;
  if (state.suppliers !== undefined && suppliers.length !== INITIAL_SUPPLIERS.length) return false;

  const hasCustomRentals = rentals.some((r) => !DEMO_RENTAL_IDS.has(r.id));
  const hasCustomFlips = flips.some((f) => !DEMO_FLIP_IDS.has(f.id));
  const hasCustomDevelopments = developments.some((d) => !DEMO_DEV_IDS.has(d.id));
  const hasCustomOpps = opps.some((o) => !DEMO_OPP_IDS.has(o.id));
  const hasCustomFunding = funding.some((f) => !DEMO_FUNDING_IDS.has(f.id));
  const hasCustomTasks = tasks.some((t) => !DEMO_TASK_IDS.has(t.id));
  const hasCustomSuppliers = suppliers.some((s) => !DEMO_SUPPLIER_IDS.has(s.id));

  if (
    hasCustomRentals ||
    hasCustomFlips ||
    hasCustomDevelopments ||
    hasCustomOpps ||
    hasCustomFunding ||
    hasCustomTasks ||
    hasCustomSuppliers
  ) {
    return false;
  }

  if (
    state.investorProfile?.entityName &&
    state.investorProfile.entityName !== INITIAL_INVESTOR_PROFILE.entityName &&
    state.investorProfile.entityName !== 'Portfolio Owner'
  ) {
    return false;
  }

  if (Object.keys(state.proposalOverridesByDealId || {}).length > 0) {
    return false;
  }

  const stripStatementToken = <T extends { statementToken?: string }>(items?: T[]) =>
    (items || []).map(({ statementToken: _statementToken, ...rest }) => rest);

  const initialRentalsMap = new Map(INITIAL_RENTALS.map((r) => [r.id, r]));
  const isAnyRentalModified = rentals.some((r) => {
    const orig = initialRentalsMap.get(r.id);
    if (!orig) return true;
    return (
      r.title !== orig.title ||
      r.address !== orig.address ||
      r.marketValueZAR !== orig.marketValueZAR ||
      r.purchasePriceZAR !== orig.purchasePriceZAR ||
      r.monthlyGrossRentZAR !== orig.monthlyGrossRentZAR ||
      r.outstandingBondBalanceZAR !== orig.outstandingBondBalanceZAR ||
      (r.portfolioGroup?.replace(/\s+/g, ' ').trim() || '') !==
        (orig.portfolioGroup?.replace(/\s+/g, ' ').trim() || '') ||
      JSON.stringify(r.zoningProfile) !== JSON.stringify(orig.zoningProfile) ||
      JSON.stringify(r.applicants || []) !== JSON.stringify(orig.applicants || []) ||
      JSON.stringify(stripStatementToken(r.leases)) !==
        JSON.stringify(stripStatementToken(orig.leases)) ||
      JSON.stringify(stripStatementToken(r.archivedLeases)) !==
        JSON.stringify(stripStatementToken(orig.archivedLeases))
    );
  });
  if (isAnyRentalModified) return false;

  const initialFlipsMap = new Map(INITIAL_FLIPS.map((f) => [f.id, f]));
  const isAnyFlipModified = flips.some((f) => {
    const orig = initialFlipsMap.get(f.id);
    if (!orig) return true;
    return (
      f.title !== orig.title ||
      f.address !== orig.address ||
      f.purchasePriceZAR !== orig.purchasePriceZAR ||
      f.baselineRenovationBudgetZAR !== orig.baselineRenovationBudgetZAR ||
      f.targetExitPriceZAR !== orig.targetExitPriceZAR ||
      JSON.stringify(f.zoningProfile) !== JSON.stringify(orig.zoningProfile)
    );
  });
  if (isAnyFlipModified) return false;

  const initialDevsMap = new Map(INITIAL_DEVELOPMENTS.map((d) => [d.id, d]));
  const isAnyDevModified = developments.some((d) => {
    const orig = initialDevsMap.get(d.id);
    if (!orig) return true;
    return (
      d.title !== orig.title ||
      d.address !== orig.address ||
      d.landPurchasePriceZAR !== orig.landPurchasePriceZAR ||
      d.totalBuildableAreaSqm !== orig.totalBuildableAreaSqm ||
      d.budgetedHardCostPerSqmZAR !== orig.budgetedHardCostPerSqmZAR ||
      JSON.stringify(d.zoningProfile) !== JSON.stringify(orig.zoningProfile) ||
      JSON.stringify(d.commentsLedger || []) !== JSON.stringify(orig.commentsLedger || []) ||
      (d.shareToken || undefined) !== (orig.shareToken || undefined)
    );
  });
  if (isAnyDevModified) return false;

  const initialOppsMap = new Map(INITIAL_OPPORTUNITIES.map((o) => [o.id, o]));
  const isAnyOppModified = opps.some((o) => {
    const orig = initialOppsMap.get(o.id);
    if (!orig) return true;
    return (
      o.title !== orig.title ||
      o.purchasePrice !== orig.purchasePrice ||
      o.openMarketValueZAR !== orig.openMarketValueZAR ||
      JSON.stringify(o.zoningProfile) !== JSON.stringify(orig.zoningProfile)
    );
  });
  if (isAnyOppModified) return false;

  const initialTasksMap = new Map(INITIAL_TASKS.map((t) => [t.id, t]));
  const isAnyTaskModified = tasks.some((t) => {
    const orig = initialTasksMap.get(t.id);
    if (!orig) return true;
    return t.title !== orig.title || t.status !== orig.status;
  });
  if (isAnyTaskModified) return false;

  if (
    Array.isArray(state.municipalDirectory) &&
    JSON.stringify(state.municipalDirectory) !== JSON.stringify(INITIAL_MUNICIPAL_DIRECTORY)
  ) {
    return false;
  }

  return true;
}

export interface PortfolioMigrationPayload {
  rentals?: RentalProperty[];
  flips?: FlipProject[];
  developments?: DevelopmentProject[];
  funding?: FundingSource[];
  opportunities?: OpportunityDeal[];
  suppliers?: LocalSupplier[];
  tasks?: TaskItem[];
  municipalDirectory?: MunicipalContact[];
  liquidCapitalReserve?: number;
  investorProfile?: InvestorProfile;
  analyzerDraft?: AnalyzerDraft;
  aiSettings?: AiSettings;
  rentalForecastView?: 'wealth-only' | 'cashflow-only';
  proposalOverridesByDealId?: Record<string, ProposalCopyOverrides>;
}

export interface MigrationCounts {
  profile: number;
  properties: number;
  flips: number;
  developments: number;
  boqItems: number;
  fundingSources: number;
  opportunities: number;
  tasks: number;
  suppliers: number;
}

export interface MigrationResult {
  success: boolean;
  counts: MigrationCounts;
  error?: string;
}

type ProfileInsert = Database['public']['Tables']['profiles']['Insert'];
type PropertyInsert = Database['public']['Tables']['properties']['Insert'];
type FlipInsert = Database['public']['Tables']['flips']['Insert'];
type DevelopmentInsert = Database['public']['Tables']['developments']['Insert'];
type BOQItemInsert = Database['public']['Tables']['boq_items']['Insert'];
type FundingSourceInsert = Database['public']['Tables']['funding_sources']['Insert'];
type OpportunityInsert = Database['public']['Tables']['opportunities']['Insert'];
type TaskInsert = Database['public']['Tables']['tasks']['Insert'];
type SupplierInsert = Database['public']['Tables']['suppliers']['Insert'];

/**
 * Format string dates to PostgreSQL YYYY-MM-DD
 */
export function toDateOnly(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    const y = match[1];
    const m = match[2].padStart(2, '0');
    const d = match[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return null;
}

function toNumeric(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return fallback;
}

function toNullableNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function toNullableInteger(val: unknown): number | null {
  const n = toNullableNumeric(val);
  return n != null ? Math.round(n) : null;
}

function toInteger(val: unknown, fallback = 0): number {
  return Math.round(toNumeric(val, fallback));
}

export function mapProfile(
  investorProfile: InvestorProfile | undefined,
  extra: {
    liquidCapitalReserve?: number;
    rentalForecastView?: 'wealth-only' | 'cashflow-only';
    aiSettings?: AiSettings;
    analyzerDraft?: AnalyzerDraft;
    proposalOverridesByDealId?: Record<string, ProposalCopyOverrides>;
    municipalDirectory?: MunicipalContact[];
  },
  userId: string,
  userEmail?: string
): ProfileInsert {
  const profile = investorProfile || ({} as Partial<InvestorProfile>);
  return {
    id: userId,
    user_id: userId,
    entity_name: profile.entityName || 'Portfolio Owner',
    trading_as: profile.tradingAs || null,
    registration_or_id: profile.registrationOrId || null,
    contact_number: profile.contactNumber || null,
    email: profile.email || userEmail || null,
    website: profile.website || null,
    physical_address: profile.physicalAddress || null,
    logo_base64: profile.logoBase64 || null,
    bio_summary: profile.bioSummary || null,
    default_prime_rate_percent: toNumeric(profile.defaultPrimeRatePercent, 10.75),
    baseline_hurdle_yield_percent: toNumeric(profile.baselineHurdleYieldPercent, 10.0),
    default_agent_commission_percent: toNumeric(profile.defaultAgentCommissionPercent, 5.0),
    default_tax_entity_type: profile.defaultTaxEntityType || 'Company (27%)',
    min_net_yield_percent: toNumeric(profile.minNetYieldPercent, 8.0),
    min_monthly_cashflow_zar: toNumeric(profile.minMonthlyCashflowZAR, 1500),
    min_net_roi_percent: toNumeric(profile.minNetRoiPercent, 8.0),
    min_flip_roi_percent: toNumeric(profile.minFlipRoiPercent, 18.0),
    max_day1_cash_zar: toNumeric(profile.maxDay1CashZAR, 500000),
    min_dscr: toNumeric(profile.minDscr, 1.20),
    vat_exempt_agent: profile.vatExemptAgent ?? false,
    marginal_tax_rate_percent: toNumeric(profile.marginalTaxRatePercent, 31.0),
    custom_node_benchmarks: (profile.customNodeBenchmarks as any) || null,
    min_dev_poc_percent: toNumeric(profile.minDevPocPercent ?? profile.minDevelopmentPocPercent, 20.0),
    min_dev_yoc_percent: toNumeric(profile.minDevYocPercent, 12.0),
    default_pre_sales_hurdle_percent: toNumeric(profile.defaultPreSalesHurdlePercent, 40.0),
    default_hard_build_rate_per_sqm_zar: toNumeric(profile.defaultHardBuildRatePerSqmZAR, 9800),
    default_vat_registered_developer: profile.defaultVatRegisteredDeveloper ?? true,
    liquid_capital_reserve_zar: toNumeric(extra.liquidCapitalReserve, 0),
    rental_forecast_view: extra.rentalForecastView || 'wealth-only',
    ai_settings: extra.aiSettings
      ? { provider: extra.aiSettings.provider, model: extra.aiSettings.model, apiKey: '' }
      : null,
    analyzer_draft: (() => {
      const baseDraft = extra.analyzerDraft ? JSON.parse(JSON.stringify(extra.analyzerDraft)) : null;
      if (profile.defaultBondCancellationFeeZAR !== undefined) {
        return {
          ...(baseDraft || {}),
          _defaultBondCancellationFeeZAR: profile.defaultBondCancellationFeeZAR,
        };
      }
      return baseDraft;
    })() as any,
    proposal_copy_overrides: (extra.proposalOverridesByDealId || {}) as any,
    municipal_directory: Array.isArray(extra.municipalDirectory)
      ? (JSON.parse(JSON.stringify(extra.municipalDirectory)) as any)
      : null,
    bank_name: profile.bankName || null,
    account_holder: profile.accountHolder || null,
    account_number: profile.accountNumber || null,
    account_type: profile.accountType || 'Cheque / Current',
    branch_code: profile.branchCode || null,
    swift_code: profile.swiftCode || null,
    remittance_instructions: profile.remittanceInstructions || null,
    updated_at: new Date().toISOString(),
  };
}

function mintCloudStatementToken(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `st-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function ensureCloudLeaseTokens<T extends { statementToken?: string }>(
  leases: T[] | undefined
): T[] {
  if (!Array.isArray(leases)) return [];
  return leases.map((lease) => {
    const cloned = JSON.parse(JSON.stringify(lease)) as T;
    if (typeof cloned.statementToken !== 'string' || cloned.statementToken.trim().length === 0) {
      cloned.statementToken = mintCloudStatementToken();
    }
    return cloned;
  });
}

function normalizeNodeId(val?: string | null): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function mapRentals(rentals: RentalProperty[] = [], userId: string): PropertyInsert[] {
  return rentals.map((r, index) => ({
    id: r.id || `rental-${index + 1}-${Date.now()}`,
    user_id: userId,
    title: r.title || 'Untitled Rental',
    address: r.address || '',
    city: r.city || 'Johannesburg',
    province: r.province || null,
    investment_node_id: normalizeNodeId(r.investmentNodeId),
    portfolio_group: r.portfolioGroup?.replace(/\s+/g, ' ').trim() || null,
    property_type: r.propertyType || null,
    source: r.source || null,
    number_of_units: toNullableInteger(r.numberOfUnits) ?? 1,
    floor_area_sqm: toNullableNumeric(r.floorAreaSqm),
    agm_date: toDateOnly(r.agmDate),
    market_value_zar: toNumeric(r.marketValueZAR, 0),
    purchase_price_zar: toNumeric(r.purchasePriceZAR, 0),
    purchase_date: toDateOnly(r.purchaseDate),
    outstanding_bond_balance_zar: toNumeric(r.outstandingBondBalanceZAR, 0),
    bond_interest_rate_percent: toNumeric(r.bondInterestRatePercent, 0),
    loan_term_years: toNullableInteger(r.loanTermYears) ?? 20,
    monthly_bond_payment_zar: toNumeric(r.monthlyBondPaymentZAR, 0),
    extra_monthly_payment_zar: toNullableNumeric(r.extraMonthlyPaymentZAR),
    bond_payment_effective_date: r.bondPaymentEffectiveDate || null,
    bond_revision_note: r.bondRevisionNote || null,
    leases: ensureCloudLeaseTokens(r.leases) as any,
    archived_leases: ensureCloudLeaseTokens(r.archivedLeases) as any,
    applicants: (Array.isArray(r.applicants) ? JSON.parse(JSON.stringify(r.applicants)) : []) as any,
    management_type: r.managementType || null,
    agency_name: r.agencyName || null,
    agency_commission_percent: toNullableNumeric(r.agencyCommissionPercent),
    agency_vat_applicable: r.agencyVatApplicable ?? null,
    agency_contact: r.agencyContact || null,
    monthly_gross_rent_zar: toNumeric(r.monthlyGrossRentZAR, 0),
    monthly_levies_zar: toNumeric(r.monthlyLeviesZAR, 0),
    monthly_rates_taxes_zar: toNumeric(r.monthlyRatesTaxesZAR, 0),
    monthly_agent_fee_zar: toNumeric(r.monthlyAgentFeeZAR, 0),
    monthly_maintenance_reserve_zar: toNumeric(r.monthlyMaintenanceReserveZAR, 0),
    annual_building_insurance_zar: toNullableNumeric(r.annualBuildingInsuranceZAR),
    unpaid_utility_arrears_zar: toNullableNumeric(r.unpaidUtilityArrearsZAR),
    arrears_opening_balance_zar: toNullableNumeric(r.arrearsOpeningBalanceZAR),
    arrears_write_offs: (r.arrearsWriteOffs ? JSON.parse(JSON.stringify(r.arrearsWriteOffs)) : []) as any,
    payment_records: (r.paymentRecords ? JSON.parse(JSON.stringify(r.paymentRecords)) : []) as any,
    transactions: (r.transactions ? JSON.parse(JSON.stringify(r.transactions)) : []) as any,
    maintenance_history: (r.maintenanceHistory ? JSON.parse(JSON.stringify(r.maintenanceHistory)) : []) as any,
    status: r.status || 'Occupied',
    coc_checklist: (() => {
      const baseCoc = r.cocChecklist ? JSON.parse(JSON.stringify(r.cocChecklist)) : {};
      if (r.zoningProfile !== undefined) baseCoc._zoningProfile = r.zoningProfile;
      const exitMeta: Record<string, unknown> = {};
      if (r.bondCancellationFeeZAR !== undefined) exitMeta.bondCancellationFeeZAR = r.bondCancellationFeeZAR;
      if (r.earlyTerminationNoticeGiven !== undefined) exitMeta.earlyTerminationNoticeGiven = r.earlyTerminationNoticeGiven;
      if (r.earlyTerminationPenaltyZAR !== undefined) exitMeta.earlyTerminationPenaltyZAR = r.earlyTerminationPenaltyZAR;
      if (r.exitCommissionPercent !== undefined) exitMeta.exitCommissionPercent = r.exitCommissionPercent;
      if (r.convertedFromDevelopmentId !== undefined) exitMeta.convertedFromDevelopmentId = r.convertedFromDevelopmentId;
      if (r.section13SexEligible !== undefined) exitMeta.section13SexEligible = r.section13SexEligible;
      if (r.totalCapitalDeployedZAR !== undefined) exitMeta.totalCapitalDeployedZAR = r.totalCapitalDeployedZAR;
      if (Object.keys(exitMeta).length > 0) baseCoc._exitMeta = exitMeta;
      return baseCoc;
    })() as any,
    drive_vault: (r.driveVault ? JSON.parse(JSON.stringify(r.driveVault)) : {}) as any,
    notes: r.notes || null,
    actual_sale_price_zar: toNullableNumeric(r.actualSalePriceZAR),
    net_cash_proceeds_zar: toNullableNumeric(r.netCashProceedsZAR),
    sold_date: toDateOnly(r.soldDate),
    exit_notes: r.exitNotes || null,
    converted_from_flip_id: r.convertedFromFlipId || null,
    is_brrrr_property: r.isBrrrrProperty ?? null,
    total_equity_extracted_zar: toNullableNumeric(r.totalEquityExtractedZAR),
    refinance_history: (r.refinanceHistory ? JSON.parse(JSON.stringify(r.refinanceHistory)) : []) as any,
    utility_statements: (Array.isArray(r.utilityStatements)
      ? r.utilityStatements.map(({ rawText: _rawText, ...rest }) => JSON.parse(JSON.stringify(rest)))
      : []) as any,
    meter_readings: (r.meterReadings ? JSON.parse(JSON.stringify(r.meterReadings)) : []) as any,
    meter_registry: (r.meterRegistry ? JSON.parse(JSON.stringify(r.meterRegistry)) : []) as any,
    tax_entity_type_override: r.taxEntityTypeOverride || null,
    section_13sex_annual_shield_zar: toNullableNumeric(r.section13sexAnnualShieldZAR),
    utility_type: r.utilityType || null,
    prepaid_vendor_name: r.prepaidVendorName || null,
    monthly_prepaid_vending_fee_zar: toNullableNumeric(r.monthlyPrepaidVendingFeeZAR),
    monthly_communal_services_zar: toNullableNumeric(r.monthlyCommunalServicesZAR),
    ancillary_incomes: (r.ancillaryIncomes ? JSON.parse(JSON.stringify(r.ancillaryIncomes)) : []) as any,
    funding_required_zar: toNullableNumeric(r.fundingRequiredZAR),
    capital_raised_zar: toNullableNumeric(r.capitalRaisedZAR),
    primary_funder_name: r.primaryFunderName || null,
    primary_funder_contact: r.primaryFunderContact || null,
    primary_funder_type: r.primaryFunderType || null,
    co_funders_notes: r.coFundersNotes || null,
    promised_return_type: r.promisedReturnType || null,
    promised_return_rate_percent: toNullableNumeric(r.promisedReturnRatePercent),
    promised_payout_schedule: r.promisedPayoutSchedule || null,
    security_offered: r.securityOffered || null,
    updated_at: new Date().toISOString(),
  }));
}

export function mapFlips(flips: FlipProject[] = [], userId: string): FlipInsert[] {
  return flips.map((f, index) => ({
    id: f.id || `flip-${index + 1}-${Date.now()}`,
    user_id: userId,
    title: f.title || 'Untitled Flip',
    address: f.address || '',
    city: f.city || 'Johannesburg',
    province: f.province || null,
    investment_node_id: normalizeNodeId(f.investmentNodeId),
    property_type: f.propertyType || null,
    source: f.source || null,
    number_of_units: toNullableInteger(f.numberOfUnits) ?? 1,
    floor_area_sqm: toNullableNumeric(f.floorAreaSqm),
    agm_date: toDateOnly(f.agmDate),
    purchase_date: toDateOnly(f.purchaseDate),
    purchase_price_zar: toNumeric(f.purchasePriceZAR, 0),
    acquisition_costs_zar: toNumeric(f.acquisitionCostsZAR, 0),
    baseline_renovation_budget_zar: toNumeric(f.baselineRenovationBudgetZAR, 0),
    strategy: f.strategy || null,
    project_strategy: f.projectStrategy || 'flip_for_sale',
    estimated_duration_months: toNullableInteger(f.estimatedDurationMonths),
    monthly_holding_cost_zar: toNullableNumeric(f.monthlyHoldingCostZAR),
    monthly_bond_payment_zar: toNullableNumeric(f.monthlyBondPaymentZAR),
    monthly_levies_zar: toNullableNumeric(f.monthlyLeviesZAR),
    monthly_rates_taxes_zar: toNullableNumeric(f.monthlyRatesTaxesZAR),
    monthly_other_holding_cost_zar: toNullableNumeric(f.monthlyOtherHoldingCostZAR),
    municipal_valuation_zar: toNullableNumeric(f.municipalValuationZAR),
    bond_payment_effective_date: f.bondPaymentEffectiveDate || null,
    target_exit_price_zar: toNumeric(f.targetExitPriceZAR, 0),
    exit_commission_percent: toNullableNumeric(f.exitCommissionPercent),
    target_completion_date: toDateOnly(f.targetCompletionDate),
    current_phase: f.currentPhase || null,
    linked_funding_ids: f.linkedFundingIds || [],
    status: f.status || 'Active',
    notes: f.notes || null,
    coc_checklist: (() => {
      const baseCoc = f.cocChecklist ? JSON.parse(JSON.stringify(f.cocChecklist)) : {};
      if (f.zoningProfile !== undefined) baseCoc._zoningProfile = f.zoningProfile;
      if (f.graduatedUnitsCount !== undefined) baseCoc._graduatedUnitsCount = f.graduatedUnitsCount;
      if (f.linkedRentalPropertyId !== undefined) baseCoc._linkedRentalPropertyId = f.linkedRentalPropertyId;
      const exitMeta: Record<string, unknown> = {};
      if (f.bondCancellationFeeZAR !== undefined) exitMeta.bondCancellationFeeZAR = f.bondCancellationFeeZAR;
      if (f.earlyTerminationNoticeGiven !== undefined) exitMeta.earlyTerminationNoticeGiven = f.earlyTerminationNoticeGiven;
      if (f.earlyTerminationPenaltyZAR !== undefined) exitMeta.earlyTerminationPenaltyZAR = f.earlyTerminationPenaltyZAR;
      if (Object.keys(exitMeta).length > 0) baseCoc._exitMeta = exitMeta;
      if (Array.isArray(f.commentsLedger) && f.commentsLedger.length > 0) {
        baseCoc._commentsLedger = JSON.parse(JSON.stringify(f.commentsLedger));
      }
      return baseCoc;
    })() as any,
    drive_vault: (f.driveVault ? JSON.parse(JSON.stringify(f.driveVault)) : {}) as any,
    funding_required_zar: toNullableNumeric(f.fundingRequiredZAR),
    capital_raised_zar: toNullableNumeric(f.capitalRaisedZAR),
    primary_funder_name: f.primaryFunderName || null,
    primary_funder_contact: f.primaryFunderContact || null,
    primary_funder_type: f.primaryFunderType || null,
    co_funders_notes: f.coFundersNotes || null,
    promised_return_type: f.promisedReturnType || null,
    promised_return_rate_percent: toNullableNumeric(f.promisedReturnRatePercent),
    promised_payout_schedule: f.promisedPayoutSchedule || null,
    security_offered: f.securityOffered || null,
    actual_sale_price_zar: toNullableNumeric(f.actualSalePriceZAR),
    net_cash_proceeds_zar: toNullableNumeric(f.netCashProceedsZAR),
    sold_date: toDateOnly(f.soldDate),
    exit_notes: f.exitNotes || null,
    exit_strategy: f.exitStrategy || null,
    converted_to_rental_id: f.convertedToRentalId || null,
    tax_entity_type: f.taxEntityType || null,
    municipal_clearance: (f.municipalClearance ? JSON.parse(JSON.stringify(f.municipalClearance)) : {}) as any,
    draw_schedule: (f.drawSchedule ? JSON.parse(JSON.stringify(f.drawSchedule)) : {}) as any,
    occupant_risk: (f.occupantRisk ? JSON.parse(JSON.stringify(f.occupantRisk)) : null) as any,
    updated_at: new Date().toISOString(),
  }));
}

export function mapDevelopments(developments: DevelopmentProject[] = [], userId: string): DevelopmentInsert[] {
  return developments.map((d, index) => ({
    id: d.id || `dev-${index + 1}-${Date.now()}`,
    user_id: userId,
    title: d.title || 'Untitled Development',
    address: d.address || '',
    city: d.city || 'Johannesburg',
    province: d.province || null,
    investment_node_id: normalizeNodeId(d.investmentNodeId),
    development_type: d.developmentType || 'Subdivision & Cluster',
    is_vat_registered_developer: Boolean(d.isVatRegisteredDeveloper),
    tax_entity_type: d.taxEntityType || null,
    current_phase: d.currentPhase || 'Feasibility',
    pre_approval_months: toInteger(d.preApprovalMonths, 0),
    construction_months: toInteger(d.constructionMonths, 0),
    sell_down_months: toInteger(d.sellDownMonths, 0),
    land_purchase_price_zar: toNumeric(d.landPurchasePriceZAR, 0),
    is_deferred_land_payment_laa: Boolean(d.isDeferredLandPaymentLAA),
    acquisition_costs_zar: toNumeric(d.acquisitionCostsZAR, 0),
    sec118_arrears_zar: toNumeric(d.sec118ArrearsZAR, 0),
    soft_costs: (d.softCosts ? JSON.parse(JSON.stringify(d.softCosts)) : {}) as any,
    total_buildable_area_sqm: toNumeric(d.totalBuildableAreaSqm, 0),
    budgeted_hard_cost_per_sqm_zar: toNumeric(d.budgetedHardCostPerSqmZAR, 0),
    contingency_percent: toNumeric(d.contingencyPercent, 0),
    boq_items: (Array.isArray(d.boqItems) ? JSON.parse(JSON.stringify(d.boqItems)) : []) as any,
    monthly_pre_approval_holding_burn_zar: toNumeric(d.monthlyPreApprovalHoldingBurnZAR, 0),
    monthly_construction_holding_burn_zar: toNumeric(d.monthlyConstructionHoldingBurnZAR, 0),
    development_facility_limit_zar: toNumeric(d.developmentFacilityLimitZAR, 0),
    development_facility_drawn_zar: toNumeric(d.developmentFacilityDrawnZAR, 0),
    development_facility_repaid_zar: toNumeric(d.developmentFacilityRepaidZAR, 0),
    pre_sales_hurdle_percent: toNumeric(d.preSalesHurdlePercent, 0),
    senior_jv_partner_name: d.seniorJvPartnerName || null,
    linked_funding_source_id: d.linkedFundingSourceId || null,
    approvals: (() => {
      const baseApprovals = d.approvals ? JSON.parse(JSON.stringify(d.approvals)) : {};
      if (d.zoningProfile !== undefined) baseApprovals._zoningProfile = d.zoningProfile;
      return baseApprovals;
    })() as any,
    units: (Array.isArray(d.units) ? JSON.parse(JSON.stringify(d.units)) : []) as any,
    comments_ledger: (Array.isArray(d.commentsLedger)
      ? JSON.parse(JSON.stringify(d.commentsLedger))
      : []) as any,
    share_token: typeof d.shareToken === 'string' && d.shareToken.trim() ? d.shareToken.trim() : null,
    compliance: (d.compliance ? JSON.parse(JSON.stringify(d.compliance)) : null) as any,
    drive_vault: (d.driveVault ? JSON.parse(JSON.stringify(d.driveVault)) : null) as any,
    notes: d.notes || null,
    updated_at: new Date().toISOString(),
  }));
}

export function extractAndMapBOQItems(flips: FlipProject[] = [], userId: string): BOQItemInsert[] {
  const items: BOQItemInsert[] = [];
  const validFlipIds = new Set(flips.map((f) => f.id).filter(Boolean));
  const seenIds = new Set<string>();

  for (const flip of flips) {
    if (!flip.id || !validFlipIds.has(flip.id)) continue;
    if (Array.isArray(flip.boq)) {
      for (let i = 0; i < flip.boq.length; i++) {
        const item = flip.boq[i];
        if (!item) continue;
        let itemId = item.id?.trim();
        if (!itemId || seenIds.has(itemId)) {
          itemId = `${flip.id}-boq-${i + 1}-${Math.random().toString(36).slice(2, 7)}`;
        }
        seenIds.add(itemId);

        items.push({
          id: itemId,
          flip_id: flip.id,
          user_id: userId,
          category: item.category || 'Demolition & Prep',
          item_description: item.itemDescription || 'BOQ Line Item',
          unit: item.unit || 'units',
          quantity: toNumeric(item.quantity, 1),
          baseline_unit_cost_zar: toNumeric(item.baselineUnitCostZAR, 0),
          baseline_total_zar: toNumeric(item.baselineTotalZAR, 0),
          actual_cost_zar: toNumeric(item.actualCostZAR, 0),
          variance_zar: toNumeric(item.varianceZAR, 0),
          supplier_or_contractor: item.supplierOrContractor || 'Unassigned',
          status: item.status || 'Not Started',
          invoice_ref: item.invoiceRef || null,
          milestone_phase: item.milestonePhase || null,
          retention_percent: toNullableNumeric(item.retentionPercent),
          is_sponsored_or_barter: item.isSponsoredOrBarter ?? null,
          commercial_retail_value_zar: toNullableNumeric(item.commercialRetailValueZAR),
          actual_cash_outflow_zar: toNullableNumeric(item.actualCashOutflowZAR),
          updated_at: new Date().toISOString(),
        });
      }
    }
  }
  return items;
}

export function mapFundingSources(funding: FundingSource[] = [], userId: string): FundingSourceInsert[] {
  return funding.map((fs, index) => ({
    id: fs.id || `fund-${index + 1}-${Date.now()}`,
    user_id: userId,
    lender_name: fs.lenderName || 'Lender',
    entity_or_contact: fs.entityOrContact || '',
    email_phone: fs.emailPhone || '',
    funding_type: fs.fundingType || 'Private Lender',
    capital_amount_zar: toNumeric(fs.capitalAmountZAR, 0),
    disbursement_date: toDateOnly(fs.disbursementDate) || new Date().toISOString().split('T')[0],
    maturity_date: toDateOnly(fs.maturityDate) || new Date().toISOString().split('T')[0],
    return_terms_type: fs.returnTermsType || 'Fixed Interest',
    return_rate_percent: toNumeric(fs.returnRatePercent, 0),
    payment_schedule: fs.paymentSchedule || 'Monthly Interest',
    linked_deal_id: fs.linkedDealId || null,
    linked_deal_name: fs.linkedDealName || null,
    total_repaid_zar: toNumeric(fs.totalRepaidZAR, 0),
    total_interest_paid_zar: toNullableNumeric(fs.totalInterestPaidZAR),
    drawn_amount_zar: toNullableNumeric(fs.drawnAmountZAR),
    last_payment_reference: fs.lastPaymentReference || null,
    status: fs.status || 'Active',
    notes: fs.notes || null,
    tranches: (fs.tranches ? JSON.parse(JSON.stringify(fs.tranches)) : []) as any,
    delay_extension_days: toNullableInteger(fs.delayExtensionDays),
    original_maturity_date: toDateOnly(fs.originalMaturityDate),
    delay_notes: fs.delayNotes || null,
    contact_person: fs.contactPerson || fs.entityOrContact || null,
    security_offered: fs.securityOffered || null,
    updated_at: new Date().toISOString(),
  }));
}

export function mapOpportunities(opportunities: OpportunityDeal[] = [], userId: string): OpportunityInsert[] {
  return opportunities.map((opp, index) => ({
    id: opp.id || `opp-${index + 1}-${Date.now()}`,
    user_id: userId,
    title: opp.title || 'Untitled Opportunity',
    address: opp.address || '',
    city: opp.city || 'Johannesburg',
    province: opp.province || 'Gauteng',
    investment_node_id: normalizeNodeId(opp.investmentNodeId),
    property_type: opp.propertyType || null,
    agm_date: toDateOnly(opp.agmDate),
    source: opp.source || 'Direct Owner',
    open_market_value_zar: toNumeric(opp.openMarketValueZAR, 0),
    purchase_price_zar: toNumeric(opp.purchasePrice, 0),
    built_in_equity_zar: toNumeric(opp.builtInEquityZAR, 0),
    built_in_equity_percent: toNumeric(opp.builtInEquityPercent, 0),
    estimated_rehab_cost_zar: toNumeric(opp.estimatedRehabCost, 0),
    monthly_rental_estimate_zar: toNumeric(opp.monthlyRentalEstimate, 0),
    monthly_levies_zar: toNumeric(opp.monthlyLevies, 0),
    monthly_rates_taxes_zar: toNumeric(opp.monthlyRatesTaxes, 0),
    monthly_communal_services_zar: toNullableNumeric(opp.monthlyCommunalServicesZAR),
    annual_insurance_zar: toNumeric(opp.annualInsurance, 0),
    management_fee_percent: toNumeric(opp.managementFeePercent, 8.0),
    agency_vat_applicable: opp.agencyVatApplicable ?? true,
    vacancy_rate_percent: toNumeric(opp.vacancyRatePercent, 5.0),
    target_exit_price_zar: toNumeric(opp.targetExitPrice, 0),
    exit_commission_percent: toNumeric(opp.exitCommissionPercent, 5.75),
    vat_exempt_agent: opp.vatExemptAgent ?? false,
    holding_period_months: toInteger(opp.holdingPeriodMonths, 6),
    strategy: opp.strategy || 'Rental',
    interest_rate_margin: toNullableNumeric(opp.interestRateMargin),
    monthly_holding_cost_zar: toNumeric(opp.monthlyHoldingCostZAR, 0),
    monthly_bond_payment_zar: toNumeric(opp.monthlyBondPaymentZAR, 0),
    monthly_other_holding_cost_zar: toNumeric(opp.monthlyOtherHoldingCostZAR, 0),
    loan_to_value_percent: toNumeric(opp.loanToValuePercent, 80.0),
    bond_ltv: toNumeric(opp.bondLTV, 80.0),
    deposit_zar: toNumeric(opp.depositZAR, 0),
    interest_rate_percent: toNumeric(opp.interestRatePercent, 11.75),
    loan_term_years: toInteger(opp.loanTermYears, 20),
    extra_monthly_payment_zar: toNullableNumeric(opp.extraMonthlyPaymentZAR),
    annual_capital_growth_percent: toNumeric(opp.annualCapitalGrowthPercent, 5.0),
    annual_rental_escalation_percent: toNumeric(opp.annualRentalEscalationPercent, 6.0),
    annual_expense_inflation_percent: toNumeric(opp.annualExpenseInflationPercent, 6.0),
    bond_term_years: toInteger(opp.bondTermYears, 20),
    custom_transfer_duty_zar: toNullableNumeric(opp.customTransferDuty),
    custom_conveyancing_zar: toNullableNumeric(opp.customConveyancing),
    custom_bond_reg_zar: toNullableNumeric(opp.customBondReg),
    auctioneer_commission_zar: toNumeric(opp.auctioneerCommissionZAR, 0),
    municipal_arrears_zar: toNumeric(opp.municipalArrearsZAR, 0),
    auction_reserve_price_zar: toNullableNumeric(opp.auctionReservePriceZAR),
    is_no_reserve_auction: opp.isNoReserveAuction ?? false,
    sheriff_vat_registered: opp.sheriffVatRegistered ?? true,
    private_auction_commission_percent: toNullableNumeric(opp.privateAuctionCommissionPercent),
    use_unknown_arrears_buffer: opp.useUnknownArrearsBuffer ?? false,
    sheriff_office: opp.sheriffOffice || null,
    auction_date: toDateOnly(opp.auctionDate),
    auction_registration_fee_zar: toNullableNumeric(opp.auctionRegistrationFeeZAR),
    gross_yield: toNumeric(opp.grossYield, 0),
    cap_rate: toNumeric(opp.capRate, 0),
    net_roi: toNumeric(opp.netRoi, 0),
    monthly_cash_flow_zar: toNumeric(opp.monthlyCashFlow, 0),
    initial_capital_required_zar: toNumeric(opp.initialCapitalRequired, 0),
    projected_flip_net_profit_zar: toNumeric(opp.projectedFlipNetProfit, 0),
    projected_flip_roi: toNumeric(opp.projectedFlipRoi, 0),
    funding_required_zar: toNumeric(opp.fundingRequiredZAR, 0),
    capital_raised_zar: toNumeric(opp.capitalRaisedZAR, 0),
    primary_funder_name: opp.primaryFunderName || null,
    primary_funder_contact: opp.primaryFunderContact || null,
    primary_funder_type: opp.primaryFunderType || null,
    co_funders_notes: opp.coFundersNotes || null,
    promised_return_type: opp.promisedReturnType || null,
    promised_return_rate_percent: toNumeric(opp.promisedReturnRatePercent, 0),
    promised_payout_schedule: opp.promisedPayoutSchedule || null,
    security_offered: opp.securityOffered || null,
    amenity_scorecard: (opp.amenityScorecard ? JSON.parse(JSON.stringify(opp.amenityScorecard)) : {}) as any,
    costs: (() => {
      const baseCosts = opp.costs ? JSON.parse(JSON.stringify(opp.costs)) : {};
      if (opp.numberOfUnits !== undefined) baseCosts.numberOfUnits = opp.numberOfUnits;
      if (opp.floorAreaSqm !== undefined) baseCosts.floorAreaSqm = opp.floorAreaSqm;
      if (opp.isVatInclusiveDeveloperSale !== undefined) {
        baseCosts.isVatInclusiveDeveloperSale = opp.isVatInclusiveDeveloperSale;
      }
      if (opp.tenantPlacementFeePercent !== undefined) {
        baseCosts.tenantPlacementFeePercent = opp.tenantPlacementFeePercent;
      }
      if (opp.annualSpvAdminAuditFeeZAR !== undefined) {
        baseCosts.annualSpvAdminAuditFeeZAR = opp.annualSpvAdminAuditFeeZAR;
      }
      if (opp.refinanceLtvPercent !== undefined) {
        baseCosts.refinanceLtvPercent = opp.refinanceLtvPercent;
      }
      if (opp.monthlyMaintenanceReserveZAR !== undefined) {
        baseCosts.monthlyMaintenanceReserveZAR = opp.monthlyMaintenanceReserveZAR;
      }
      if (opp.monthlyPrepaidVendingFeeZAR !== undefined) {
        baseCosts.monthlyPrepaidVendingFeeZAR = opp.monthlyPrepaidVendingFeeZAR;
      }
      // Persist Development Strategy underwriting parameters in costs JSONB
      if (opp.developmentType !== undefined) baseCosts.developmentType = opp.developmentType;
      if (opp.isVatRegisteredDeveloper !== undefined) {
        baseCosts.isVatRegisteredDeveloper = opp.isVatRegisteredDeveloper;
      }
      if (opp.developmentExitMode !== undefined) {
        baseCosts.developmentExitMode = opp.developmentExitMode;
      }
      if (opp.unitsRetainedCount !== undefined) {
        baseCosts.unitsRetainedCount = opp.unitsRetainedCount;
      }
      if (opp.hardCostPerSqmZAR !== undefined) {
        baseCosts.hardCostPerSqmZAR = opp.hardCostPerSqmZAR;
      }
      if (opp.contingencyPercent !== undefined) {
        baseCosts.contingencyPercent = opp.contingencyPercent;
      }
      if (opp.softCostAllowancePercent !== undefined) {
        baseCosts.softCostAllowancePercent = opp.softCostAllowancePercent;
      }
      if (opp.useCustomSoftCosts !== undefined) {
        baseCosts.useCustomSoftCosts = opp.useCustomSoftCosts;
      }
      if (opp.softCosts !== undefined) {
        baseCosts.softCosts = opp.softCosts;
      }
      if (opp.preApprovalMonths !== undefined) {
        baseCosts.preApprovalMonths = opp.preApprovalMonths;
      }
      if (opp.constructionMonths !== undefined) {
        baseCosts.constructionMonths = opp.constructionMonths;
      }
      if (opp.monthlyPreApprovalBurnZAR !== undefined) {
        baseCosts.monthlyPreApprovalBurnZAR = opp.monthlyPreApprovalBurnZAR;
      }
      if (opp.monthlyConstructionBurnZAR !== undefined) {
        baseCosts.monthlyConstructionBurnZAR = opp.monthlyConstructionBurnZAR;
      }
      if (opp.seniorDebtLtcPercent !== undefined) {
        baseCosts.seniorDebtLtcPercent = opp.seniorDebtLtcPercent;
      }
      if (opp.sCurveUtilizationPercent !== undefined) {
        baseCosts.sCurveUtilizationPercent = opp.sCurveUtilizationPercent;
      }
      if (opp.preSalesHurdlePercent !== undefined) {
        baseCosts.preSalesHurdlePercent = opp.preSalesHurdlePercent;
      }
      if (opp.projectedDevTdcZAR !== undefined) {
        baseCosts.projectedDevTdcZAR = opp.projectedDevTdcZAR;
      }
      if (opp.projectedDevGdvZAR !== undefined) {
        baseCosts.projectedDevGdvZAR = opp.projectedDevGdvZAR;
      }
      if (opp.projectedDevNetProfitZAR !== undefined) {
        baseCosts.projectedDevNetProfitZAR = opp.projectedDevNetProfitZAR;
      }
      if (opp.projectedDevPocPercent !== undefined) {
        baseCosts.projectedDevPocPercent = opp.projectedDevPocPercent;
      }
      if (opp.zoningProfile !== undefined) {
        baseCosts.zoningProfile = opp.zoningProfile;
      }
      if (opp.bondCancellationFeeZAR !== undefined) {
        baseCosts.bondCancellationFeeZAR = opp.bondCancellationFeeZAR;
      }
      if (opp.earlyTerminationNoticeGiven !== undefined) {
        baseCosts.earlyTerminationNoticeGiven = opp.earlyTerminationNoticeGiven;
      }
      if (opp.earlyTerminationPenaltyZAR !== undefined) {
        baseCosts.earlyTerminationPenaltyZAR = opp.earlyTerminationPenaltyZAR;
      }
      if (Array.isArray(opp.commentsLedger) && opp.commentsLedger.length > 0) {
        baseCosts.commentsLedger = JSON.parse(JSON.stringify(opp.commentsLedger));
      }
      return baseCosts;
    })() as any,
    section_13sex: (opp.section13sex ? JSON.parse(JSON.stringify(opp.section13sex)) : {}) as any,
    drive_vault: (opp.driveVault ? JSON.parse(JSON.stringify(opp.driveVault)) : {}) as any,
    ancillary_incomes: (opp.ancillaryIncomes ? JSON.parse(JSON.stringify(opp.ancillaryIncomes)) : []) as any,
    occupant_risk: (opp.occupantRisk ? JSON.parse(JSON.stringify(opp.occupantRisk)) : null) as any,
    status: opp.status || 'Screening',
    pass_reason: opp.passReason || null,
    pass_notes: opp.passNotes || null,
    passed_at: opp.passedAt || null,
    notes: opp.notes || null,
    updated_at: new Date().toISOString(),
  }));
}

export function mapTasks(tasks: TaskItem[] = [], userId: string): TaskInsert[] {
  return tasks.map((t, index) => {
    const rawLinked = t.linkedEntity ? { ...t.linkedEntity } : { type: 'general', name: 'General' };
    const {
      recurrence: _staleRec,
      recurrenceEndDate: _staleEnd,
      recurrenceGroupId: _staleGroup,
      ...cleanLinked
    } = rawLinked as Record<string, unknown>;
    const linkedEntityData: Record<string, unknown> = { ...cleanLinked };
    if (t.recurrence && t.recurrence !== 'None') {
      linkedEntityData.recurrence = t.recurrence;
      if (t.recurrenceEndDate) linkedEntityData.recurrenceEndDate = t.recurrenceEndDate;
      if (t.recurrenceGroupId) linkedEntityData.recurrenceGroupId = t.recurrenceGroupId;
    }
    return {
      id: t.id || `task-${index + 1}-${Date.now()}`,
      user_id: userId,
      title: t.title || 'Untitled Task',
      description: t.description || null,
      due_date: toDateOnly(t.dueDate) || new Date().toISOString().split('T')[0],
      priority: t.priority || 'Medium',
      status: t.status || 'Pending',
      linked_entity: linkedEntityData as any,
      updated_at: new Date().toISOString(),
    };
  });
}

export function mapSuppliers(suppliers: LocalSupplier[] = [], userId: string): SupplierInsert[] {
  return suppliers.map((s, index) => ({
    id: s.id || `sup-${index + 1}-${Date.now()}`,
    user_id: userId,
    name: s.name || 'Supplier',
    category: s.category || 'General Building Merchant',
    branch_location: s.branchLocation ?? '',
    contact_person: s.contactPerson || null,
    phone: s.phone || '',
    email: s.email || null,
    account_number: s.accountNumber || null,
    discount_terms: s.discountTerms || null,
    has_coc: s.hasCoC ?? false,
    rating: s.rating != null ? Math.min(5, Math.max(1, Math.round(toNumeric(s.rating, 5)))) : 5,
    updated_at: new Date().toISOString(),
  }));
}

export type CloudCollectionTable =
  | 'properties'
  | 'flips'
  | 'developments'
  | 'boq_items'
  | 'funding_sources'
  | 'opportunities'
  | 'tasks'
  | 'suppliers';

export async function deleteCloudRecord(
  table: CloudCollectionTable,
  id: string
): Promise<{ success: boolean; error?: string }> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, error: 'NO_AUTH' };
  const { error } = await supabase
    .from(table)
    .delete()
    .eq('user_id', user.id)
    .eq('id', id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function migrateToCloud(options?: {
  state?: PortfolioMigrationPayload;
  explicitDeletes?: Partial<Record<CloudCollectionTable, string[]>>;
  /**
   * Optional slice-level dirty set (e.g. from useAutoCloudSync).
   * When provided and non-empty, only tables corresponding to dirty slices are
   * upserted and deletion-reconciled. When omitted, performs a full portfolio sync.
   */
  dirtySlices?: Set<string>;
}): Promise<MigrationResult> {
  const counts: MigrationCounts = {
    profile: 0,
    properties: 0,
    flips: 0,
    developments: 0,
    boqItems: 0,
    fundingSources: 0,
    opportunities: 0,
    tasks: 0,
    suppliers: 0,
  };

  // 1. Verify authenticated user
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      counts,
      error: 'NO_AUTH',
    };
  }

  const userId = user.id;

  // 2. Read local state payload
  let state = options?.state;
  if (!state && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem('sa_property_portfolio_hub_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        state = parsed.state || parsed;
      }
    } catch (e) {
      console.error('Failed to parse localStorage portfolio', e);
    }
  }

  if (!state) {
    return {
      success: false,
      counts,
      error: 'NO_DATA',
    };
  }

  // Guard against accidental demo data overwrite
  if (isStockDemoState(state)) {
    try {
      const propQuery = supabase.from('properties');
      if (typeof propQuery?.select === 'function') {
        const [pRes, fRes, dRes, oRes, fsRes, tRes, sRes] = await Promise.all([
          supabase.from('properties').select('id', { count: 'exact', head: true }).eq('user_id', userId),
          supabase.from('flips').select('id', { count: 'exact', head: true }).eq('user_id', userId),
          supabase.from('developments').select('id', { count: 'exact', head: true }).eq('user_id', userId),
          supabase.from('opportunities').select('id', { count: 'exact', head: true }).eq('user_id', userId),
          supabase.from('funding_sources').select('id', { count: 'exact', head: true }).eq('user_id', userId),
          supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('user_id', userId),
          supabase.from('suppliers').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        ]);
        const totalCloudRecords =
          (pRes.count || 0) +
          (fRes.count || 0) +
          (dRes?.count || 0) +
          (oRes.count || 0) +
          (fsRes.count || 0) +
          (tRes.count || 0) +
          (sRes.count || 0);

        if (totalCloudRecords > 0) {
          return {
            success: false,
            counts,
            error: 'CLOUD_PORTFOLIO_EXISTS: Cannot overwrite cloud portfolio with default demo data.',
          };
        }
      }
    } catch (checkErr) {
      console.warn('Could not verify existing cloud records count:', checkErr);
    }
  }

  try {
    const dirty = options?.dirtySlices;
    const isPartialSync = dirty instanceof Set && dirty.size > 0;
    const shouldSyncProfile =
      !isPartialSync ||
      dirty.has('investorProfile') ||
      dirty.has('liquidCapitalReserve') ||
      dirty.has('rentalForecastView') ||
      dirty.has('aiSettings') ||
      dirty.has('analyzerDraft') ||
      dirty.has('proposalOverridesByDealId') ||
      dirty.has('municipalDirectory');
    const shouldSyncRentals = !isPartialSync || dirty.has('rentals');
    const shouldSyncFunding = !isPartialSync || dirty.has('funding');
    const shouldSyncFlips = !isPartialSync || dirty.has('flips');
    const shouldSyncDevelopments = !isPartialSync || dirty.has('developments');
    const shouldSyncOpportunities = !isPartialSync || dirty.has('opportunities');
    const shouldSyncTasks = !isPartialSync || dirty.has('tasks');
    const shouldSyncSuppliers = !isPartialSync || dirty.has('suppliers');

    // 3. Map entities (only for slices included in this sync pass)
    const profileRow = shouldSyncProfile
      ? mapProfile(
          state.investorProfile,
          {
            liquidCapitalReserve: state.liquidCapitalReserve,
            rentalForecastView: state.rentalForecastView,
            aiSettings: state.aiSettings,
            analyzerDraft: state.analyzerDraft,
            proposalOverridesByDealId: state.proposalOverridesByDealId,
            municipalDirectory: state.municipalDirectory,
          },
          userId,
          user.email
        )
      : null;

    const propertyRows = shouldSyncRentals ? mapRentals(state.rentals, userId) : [];
    const flipRows = shouldSyncFlips ? mapFlips(state.flips, userId) : [];
    const developmentRows = shouldSyncDevelopments ? mapDevelopments(state.developments, userId) : [];
    const boqRows = shouldSyncFlips ? extractAndMapBOQItems(state.flips, userId) : [];
    const fundingRows = shouldSyncFunding ? mapFundingSources(state.funding, userId) : [];
    const opportunityRows = shouldSyncOpportunities ? mapOpportunities(state.opportunities, userId) : [];
    const taskRows = shouldSyncTasks ? mapTasks(state.tasks, userId) : [];
    const supplierRows = shouldSyncSuppliers ? mapSuppliers(state.suppliers, userId) : [];

    // 4. Batch upserts with strict dependency order
    // Step 4.1: Profile
    if (shouldSyncProfile && profileRow) {
      const { error: profileError } = await supabase.from('profiles').upsert(profileRow);
      if (profileError) throw new Error(`Profile sync failed: ${profileError.message}`);
      counts.profile = 1;
    }

    // Step 4.2: Properties (Rentals) — preserve concurrent manager-authored JSONB writes (P0-4)
    if (shouldSyncRentals && propertyRows.length > 0) {
      const propertyIds = propertyRows.map((p) => p.id);
      const cloudRowsById = new Map<string, PropertyManagerJsonbRow>();
      try {
        const propsTable = supabase.from('properties') as any;
        if (propsTable && typeof propsTable.select === 'function') {
          const selectBuilder = propsTable.select(
            'id, payment_records, maintenance_history, meter_readings, applicants'
          );
          const eqBuilder =
            selectBuilder && typeof selectBuilder.eq === 'function'
              ? selectBuilder.eq('user_id', userId)
              : null;
          if (eqBuilder && typeof eqBuilder.in === 'function') {
            const { data: existingPropRows, error: fetchErr } = await eqBuilder.in('id', propertyIds);
            if (!fetchErr && Array.isArray(existingPropRows)) {
              for (const cloudRow of existingPropRows) {
                if (cloudRow?.id) {
                  cloudRowsById.set(String(cloudRow.id), cloudRow as PropertyManagerJsonbRow);
                }
              }
            }
          }
        }
      } catch {
        // Non-blocking fallback for minimal mocks or transient read errors
      }

      const knownManagerIds = getKnownHydratedManagerIds();
      const mergedByPropId = new Map<string, MergeManagerJsonbResult<PropertyInsert>['mergedFields']>();
      const allNewlyMergedIds: string[] = [];

      const rowsToUpsert = propertyRows.map((row) => {
        const rowId = typeof row.id === 'string' ? row.id : '';
        const result = mergeManagerAuthoredJsonbEntries(
          row,
          rowId ? cloudRowsById.get(rowId) : undefined,
          knownManagerIds
        );
        if (result.didMerge && rowId) {
          mergedByPropId.set(rowId, result.mergedFields);
          allNewlyMergedIds.push(...result.newlyMergedIds);
        }
        return result.mergedRow;
      });

      const { error: propError } = await supabase
        .from('properties')
        .upsert(rowsToUpsert, { onConflict: 'user_id,id' });
      if (propError) throw new Error(`Rentals sync failed: ${propError.message}`);
      counts.properties = rowsToUpsert.length;

      // Reflect newly minted cloud statementTokens back into usePortfolioStore without triggering push
      const mintedLeaseTokens = new Map<string, Map<string, string>>();
      const mintedArchivedTokens = new Map<string, Map<string, string>>();
      const localRentalsById = new Map((state.rentals || []).map((r) => [r.id, r]));
      for (const row of rowsToUpsert) {
        const rowId = typeof row.id === 'string' ? row.id : '';
        const localRental = rowId ? localRentalsById.get(rowId) : undefined;
        if (!localRental) continue;

        const rowLeases = Array.isArray(row.leases) ? (row.leases as Array<{ id?: string; statementToken?: string }>) : [];
        const localLeasesById = new Map((localRental.leases || []).map((l) => [l.id, l]));
        for (const rl of rowLeases) {
          if (!rl?.id || typeof rl.statementToken !== 'string' || !rl.statementToken.trim()) continue;
          const prevToken = localLeasesById.get(rl.id)?.statementToken;
          if (!prevToken || !prevToken.trim()) {
            let map = mintedLeaseTokens.get(rowId);
            if (!map) {
              map = new Map<string, string>();
              mintedLeaseTokens.set(rowId, map);
            }
            map.set(rl.id, rl.statementToken);
          }
        }

        const rowArchived = Array.isArray(row.archived_leases)
          ? (row.archived_leases as Array<{ id?: string; statementToken?: string }>)
          : [];
        const localArchivedById = new Map((localRental.archivedLeases || []).map((l) => [l.id, l]));
        for (const rl of rowArchived) {
          if (!rl?.id || typeof rl.statementToken !== 'string' || !rl.statementToken.trim()) continue;
          const prevToken = localArchivedById.get(rl.id)?.statementToken;
          if (!prevToken || !prevToken.trim()) {
            let map = mintedArchivedTokens.get(rowId);
            if (!map) {
              map = new Map<string, string>();
              mintedArchivedTokens.set(rowId, map);
            }
            map.set(rl.id, rl.statementToken);
          }
        }
      }

      if (mergedByPropId.size > 0 || mintedLeaseTokens.size > 0 || mintedArchivedTokens.size > 0) {
        if (allNewlyMergedIds.length > 0) {
          recordKnownHydratedManagerIds(allNewlyMergedIds);
        }
        isApplyingCloudSnapshot.current = true;
        try {
          usePortfolioStore.setState((prev) => ({
            rentals: (prev.rentals || []).map((rental) => {
              const fields = mergedByPropId.get(rental.id);
              const leaseTokens = mintedLeaseTokens.get(rental.id);
              const archivedTokens = mintedArchivedTokens.get(rental.id);
              if (!fields && !leaseTokens && !archivedTokens) return rental;
              return {
                ...rental,
                ...(fields
                  ? {
                      paymentRecords: appendMissingEntriesById(
                        rental.paymentRecords,
                        fields.payment_records
                      ),
                      maintenanceHistory: appendMissingEntriesById(
                        rental.maintenanceHistory,
                        fields.maintenance_history
                      ),
                      meterReadings: appendMissingEntriesById(
                        rental.meterReadings,
                        fields.meter_readings
                      ),
                      applicants: appendMissingEntriesById(rental.applicants, fields.applicants),
                    }
                  : {}),
                ...(leaseTokens
                  ? {
                      leases: (rental.leases || []).map((lease) => {
                        const token = leaseTokens.get(lease.id);
                        return token && !lease.statementToken
                          ? { ...lease, statementToken: token }
                          : lease;
                      }),
                    }
                  : {}),
                ...(archivedTokens
                  ? {
                      archivedLeases: (rental.archivedLeases || []).map((lease) => {
                        const token = archivedTokens.get(lease.id);
                        return token && !lease.statementToken
                          ? { ...lease, statementToken: token }
                          : lease;
                      }),
                    }
                  : {}),
              };
            }),
          }));
        } finally {
          isApplyingCloudSnapshot.current = false;
        }
      }
    }

    // Step 4.3: Funding sources
    if (shouldSyncFunding && fundingRows.length > 0) {
      const { error: fundingError } = await supabase
        .from('funding_sources')
        .upsert(fundingRows, { onConflict: 'user_id,id' });
      if (fundingError) throw new Error(`Funding sync failed: ${fundingError.message}`);
      counts.fundingSources = fundingRows.length;
    }

    // Step 4.4: Flips (Must precede boq_items due to foreign key)
    if (shouldSyncFlips && flipRows.length > 0) {
      const { error: flipError } = await supabase
        .from('flips')
        .upsert(flipRows, { onConflict: 'user_id,id' });
      if (flipError) throw new Error(`Flips sync failed: ${flipError.message}`);
      counts.flips = flipRows.length;
    }

    // Step 4.5: BOQ Items
    if (shouldSyncFlips && boqRows.length > 0) {
      const { error: boqError } = await supabase
        .from('boq_items')
        .upsert(boqRows, { onConflict: 'user_id,id' });
      if (boqError) throw new Error(`BOQ items sync failed: ${boqError.message}`);
      counts.boqItems = boqRows.length;
    }

    // Step 4.5b: Developments
    if (shouldSyncDevelopments && developmentRows.length > 0) {
      const { error: devError } = await supabase
        .from('developments')
        .upsert(developmentRows, { onConflict: 'user_id,id' });
      if (devError) throw new Error(`Developments sync failed: ${devError.message}`);
      counts.developments = developmentRows.length;
    }

    // Step 4.6: Opportunities
    if (shouldSyncOpportunities && opportunityRows.length > 0) {
      const { error: oppError } = await supabase
        .from('opportunities')
        .upsert(opportunityRows, { onConflict: 'user_id,id' });
      if (oppError) throw new Error(`Opportunities sync failed: ${oppError.message}`);
      counts.opportunities = opportunityRows.length;
    }

    // Step 4.7: Tasks
    if (shouldSyncTasks && taskRows.length > 0) {
      const { error: taskError } = await supabase
        .from('tasks')
        .upsert(taskRows, { onConflict: 'user_id,id' });
      if (taskError) throw new Error(`Tasks sync failed: ${taskError.message}`);
      counts.tasks = taskRows.length;
    }

    // Step 4.8: Suppliers
    if (shouldSyncSuppliers && supplierRows.length > 0) {
      const { error: supplierError } = await supabase
        .from('suppliers')
        .upsert(supplierRows, { onConflict: 'user_id,id' });
      if (supplierError) throw new Error(`Suppliers sync failed: ${supplierError.message}`);
      counts.suppliers = supplierRows.length;
    }

    // Step 4.9: Deletion Reconciliation (DBSYNC-01, DBSYNC-05)
    // Reconcile deleted records in cloud that are no longer present in local payload
    const deleteRecordsNotInPayload = async (
      table: CloudCollectionTable,
      localIds: string[]
    ) => {
      try {
        const tbl = supabase.from(table);
        if (typeof tbl?.delete !== 'function') return;

        // Query existing cloud record IDs for this user
        const { data: cloudItems, error: selectErr } = await supabase
          .from(table)
          .select('id')
          .eq('user_id', userId);

        if (selectErr || !cloudItems) {
          console.warn(`Deletion reconciliation query error for ${table}:`, selectErr?.message);
          return;
        }

        const explicitIdsForTable = new Set(options?.explicitDeletes?.[table] || []);

        // Accidental account-wipe guard (DBSYNC-01):
        // If local payload is empty but cloud has items, only delete explicitly tombstoned IDs.
        let idsToDelete: string[];
        if (localIds.length === 0 && cloudItems.length > 0) {
          if (explicitIdsForTable.size === 0) {
            console.warn(
              `Deletion reconciliation skipped for ${table}: local payload is empty but ${cloudItems.length} cloud records exist.`
            );
            return;
          }
          idsToDelete = cloudItems
            .map((item: any) => item.id)
            .filter((id: string) => explicitIdsForTable.has(id));
        } else {
          const localIdSet = new Set(localIds);
          idsToDelete = cloudItems
            .map((item: any) => item.id)
            .filter((id: string) => !localIdSet.has(id));
        }

        if (idsToDelete.length === 0) return;

        // Positive set-difference chunked deletion (batches of 50 to eliminate URI length overflow)
        const CHUNK_SIZE = 50;
        for (let i = 0; i < idsToDelete.length; i += CHUNK_SIZE) {
          const chunk = idsToDelete.slice(i, i + CHUNK_SIZE);
          const res = await supabase
            .from(table)
            .delete()
            .eq('user_id', userId)
            .in('id', chunk);

          if (res?.error) {
            console.warn(`Deletion reconciliation error for ${table} chunk:`, res.error.message);
          }
        }
      } catch (delErr) {
        console.warn(`Deletion reconciliation warning for ${table}:`, delErr);
      }
    };

    if (shouldSyncFlips && Array.isArray(state.flips)) {
      // Reconcile BOQ items first (foreign key dependency on flips)
      const localBoqIds = boqRows.map((b) => b.id).filter(Boolean);
      await deleteRecordsNotInPayload('boq_items', localBoqIds as string[]);
      const localFlipIds = flipRows.map((f) => f.id).filter(Boolean);
      await deleteRecordsNotInPayload('flips', localFlipIds as string[]);
    }

    if (shouldSyncDevelopments && Array.isArray(state.developments)) {
      const localDevIds = developmentRows.map((d) => d.id).filter(Boolean);
      await deleteRecordsNotInPayload('developments', localDevIds as string[]);
    }

    if (shouldSyncRentals && Array.isArray(state.rentals)) {
      const localPropIds = propertyRows.map((p) => p.id).filter(Boolean);
      await deleteRecordsNotInPayload('properties', localPropIds as string[]);
    }

    if (shouldSyncFunding && Array.isArray(state.funding)) {
      const localFundIds = fundingRows.map((f) => f.id).filter(Boolean);
      await deleteRecordsNotInPayload('funding_sources', localFundIds as string[]);
    }

    if (shouldSyncOpportunities && Array.isArray(state.opportunities)) {
      const localOppIds = opportunityRows.map((o) => o.id).filter(Boolean);
      await deleteRecordsNotInPayload('opportunities', localOppIds as string[]);
    }

    if (shouldSyncTasks && Array.isArray(state.tasks)) {
      const localTaskIds = taskRows.map((t) => t.id).filter(Boolean);
      await deleteRecordsNotInPayload('tasks', localTaskIds as string[]);
    }

    if (shouldSyncSuppliers && Array.isArray(state.suppliers)) {
      const localSupIds = supplierRows.map((s) => s.id).filter(Boolean);
      await deleteRecordsNotInPayload('suppliers', localSupIds as string[]);
    }

    // 5. On complete success, record flags in localStorage
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('last_sync_user_id', userId);
        localStorage.setItem('cloud_sync_completed', 'true');
        localStorage.setItem('cloud_sync_timestamp', new Date().toISOString());
      } catch (e) {
        console.error('Failed to set localStorage sync flags', e);
      }
    }

    return {
      success: true,
      counts,
    };
  } catch (err: any) {
    console.error('migrateToCloud execution failed:', err);
    return {
      success: false,
      counts,
      error: err?.message || 'Unknown migration error',
    };
  }
}
