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
  BOQItem,
  InvestorProfile,
  CustomNodeBenchmarkOverride,
  AnalyzerDraft,
  AiSettings,
  ProposalCopyOverrides,
  MunicipalContact,
} from '@/types';
import { sanitizeProposalOverridesMap } from '@/lib/proposalCopy';
import {
  mergePortfolioState,
  PortfolioStateSnapshot,
} from './mergePortfolioState';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import { migrateToCloud } from './migrateToCloud';
import { migrateNegativeArrearsToRental } from '@/lib/calculations/arrears';
import {
  isApplyingCloudSnapshot,
  recordHydratedManagerEntriesFromRentals,
  resetKnownHydratedManagerIds,
} from './cloudSyncState';

export { isApplyingCloudSnapshot };

export interface HydrationResult {
  success: boolean;
  hydrated: boolean;
  hasNewLocalItems?: boolean;
  crossUserPurged?: boolean;
  error?: string;
}

function parseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        Object.keys(parsed).length === 0 &&
        fallback === undefined
      ) {
        return fallback;
      }
      return parsed;
    } catch {
      return fallback;
    }
  }
  if (typeof val === 'object') {
    if (val !== null && Object.keys(val).length === 0 && fallback === undefined) {
      return fallback;
    }
    return val as T;
  }
  return fallback;
}

function toNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function toNullableNum(val: unknown): number | undefined {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function unmapProfile(row?: Database['public']['Tables']['profiles']['Row'] | null): {
  profile?: InvestorProfile;
  liquidCapitalReserve?: number;
  rentalForecastView?: 'wealth-only' | 'cashflow-only';
  aiSettings?: AiSettings;
  analyzerDraft?: AnalyzerDraft;
  proposalOverridesByDealId?: Record<string, ProposalCopyOverrides>;
  municipalDirectory?: MunicipalContact[];
} {
  if (!row) return {};
  const rawAnalyzerDraft = parseJson<Record<string, any> | undefined>(row.analyzer_draft, undefined);
  let defaultBondCancellationFeeZAR: number | undefined;
  let cleanAnalyzerDraft: AnalyzerDraft | undefined;
  if (rawAnalyzerDraft && typeof rawAnalyzerDraft === 'object') {
    const { _defaultBondCancellationFeeZAR, ...restDraft } = rawAnalyzerDraft;
    defaultBondCancellationFeeZAR = toNullableNum(_defaultBondCancellationFeeZAR);
    cleanAnalyzerDraft = Object.keys(restDraft).length > 0 ? (restDraft as AnalyzerDraft) : undefined;
  }
  const profile: InvestorProfile = {
    entityName: row.entity_name || 'Portfolio Owner',
    tradingAs: row.trading_as || undefined,
    registrationOrId: row.registration_or_id || '',
    contactNumber: row.contact_number || '',
    email: row.email || '',
    website: row.website || undefined,
    physicalAddress: row.physical_address || undefined,
    logoBase64: row.logo_base64 || undefined,
    bioSummary: row.bio_summary || '',
    defaultPrimeRatePercent: toNum(row.default_prime_rate_percent, 10.75),
    defaultBondCancellationFeeZAR,
    baselineHurdleYieldPercent: toNum(row.baseline_hurdle_yield_percent, 10.0),
    defaultAgentCommissionPercent: toNum(row.default_agent_commission_percent, 5.0),
    defaultTaxEntityType: (row.default_tax_entity_type as any) || 'Company (27%)',
    minNetYieldPercent: toNum(row.min_net_yield_percent, 8.0),
    minMonthlyCashflowZAR: toNum(row.min_monthly_cashflow_zar, 1500),
    minNetRoiPercent: toNum(row.min_net_roi_percent, 8.0),
    minFlipRoiPercent: toNum(row.min_flip_roi_percent, 18.0),
    minDevPocPercent: toNum(row.min_dev_poc_percent, 20.0),
    minDevelopmentPocPercent: toNum(row.min_dev_poc_percent, 20.0),
    minDevYocPercent: toNum(row.min_dev_yoc_percent, 12.0),
    defaultPreSalesHurdlePercent: toNum(row.default_pre_sales_hurdle_percent, 40.0),
    defaultHardBuildRatePerSqmZAR: toNum(row.default_hard_build_rate_per_sqm_zar, 9800),
    defaultVatRegisteredDeveloper: row.default_vat_registered_developer ?? true,
    maxDay1CashZAR: toNum(row.max_day1_cash_zar, 500000),
    minDscr: toNum(row.min_dscr, 1.20),
    vatExemptAgent: Boolean(row.vat_exempt_agent ?? false),
    marginalTaxRatePercent: toNum(row.marginal_tax_rate_percent, 31.0),
    customNodeBenchmarks: parseJson<Record<string, CustomNodeBenchmarkOverride> | undefined>(row.custom_node_benchmarks, undefined),
    bankName: row.bank_name || undefined,
    accountHolder: row.account_holder || undefined,
    accountNumber: row.account_number || undefined,
    accountType: (row.account_type as any) || undefined,
    branchCode: row.branch_code || undefined,
    swiftCode: row.swift_code || undefined,
    remittanceInstructions: row.remittance_instructions || undefined,
  };

  const rawMunicipalDir = parseJson<unknown>(row.municipal_directory, undefined);
  const municipalDirectory =
    Array.isArray(rawMunicipalDir) && rawMunicipalDir.length > 0
      ? (rawMunicipalDir as MunicipalContact[])
      : undefined;

  return {
    profile,
    liquidCapitalReserve: toNum(row.liquid_capital_reserve_zar, 650_000),
    rentalForecastView: (row.rental_forecast_view as any) || 'wealth-only',
    aiSettings: parseJson<AiSettings | undefined>(row.ai_settings, undefined),
    analyzerDraft: cleanAnalyzerDraft,
    proposalOverridesByDealId: sanitizeProposalOverridesMap(
      parseJson((row as any).proposal_copy_overrides, {})
    ),
    municipalDirectory,
  };
}

function normalizeNodeId(val?: string | null): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function unmapRentals(rows: Database['public']['Tables']['properties']['Row'][] = []): RentalProperty[] {
  return rows.map((r) => {
    const rawCoc = r.coc_checklist ? (parseJson(r.coc_checklist, undefined) as any) : undefined;
    const { _zoningProfile: rentalZoning, _exitMeta: rentalExitMeta, ...cleanCoc } = rawCoc || {};
    return migrateNegativeArrearsToRental({
    id: r.id,
    title: r.title,
    address: r.address,
    city: r.city,
    province: (r.province as any) || undefined,
    investmentNodeId: normalizeNodeId(r.investment_node_id),
    portfolioGroup: r.portfolio_group?.replace(/\s+/g, ' ').trim() || undefined,
    propertyType: (r.property_type as any) || 'Sectional Title Apartment',
    source: (r.source as any) || undefined,
    numberOfUnits: toNullableNum(r.number_of_units) ?? 1,
    floorAreaSqm: toNullableNum(r.floor_area_sqm) ?? undefined,
    agmDate: r.agm_date || undefined,
    marketValueZAR: toNum(r.market_value_zar, 0),
    purchasePriceZAR: toNum(r.purchase_price_zar, 0),
    purchaseDate: r.purchase_date || new Date().toISOString().split('T')[0],
    outstandingBondBalanceZAR: toNum(r.outstanding_bond_balance_zar, 0),
    bondInterestRatePercent: toNum(r.bond_interest_rate_percent, 0),
    loanTermYears: toNullableNum(r.loan_term_years) ?? 20,
    monthlyBondPaymentZAR: toNum(r.monthly_bond_payment_zar, 0),
    bondPaymentEffectiveDate: r.bond_payment_effective_date || undefined,
    bondRevisionNote: r.bond_revision_note || undefined,
    extraMonthlyPaymentZAR: toNullableNum(r.extra_monthly_payment_zar) ?? undefined,
    leases: parseJson(r.leases, []),
    archivedLeases: parseJson(r.archived_leases, []),
    applicants: (() => {
      const parsed = parseJson(r.applicants, [] as any[]);
      return Array.isArray(parsed) ? parsed : [];
    })(),
    managementType: (r.management_type as any) || undefined,
    agencyName: r.agency_name || undefined,
    agencyCommissionPercent: toNullableNum(r.agency_commission_percent),
    agencyVatApplicable: r.agency_vat_applicable ?? undefined,
    agencyContact: r.agency_contact || undefined,
    monthlyGrossRentZAR: toNum(r.monthly_gross_rent_zar, 0),
    monthlyLeviesZAR: toNum(r.monthly_levies_zar, 0),
    monthlyRatesTaxesZAR: toNum(r.monthly_rates_taxes_zar, 0),
    monthlyAgentFeeZAR: toNum(r.monthly_agent_fee_zar, 0),
    monthlyMaintenanceReserveZAR: toNum(r.monthly_maintenance_reserve_zar, 0),
    annualBuildingInsuranceZAR: toNullableNum(r.annual_building_insurance_zar),
    unpaidUtilityArrearsZAR: toNullableNum(r.unpaid_utility_arrears_zar),
    arrearsWriteOffs: r.arrears_write_offs
      ? parseJson(r.arrears_write_offs, [])
      : [],
    paymentRecords: r.payment_records
      ? parseJson(r.payment_records, [])
      : (Array.isArray(r.leases) && (r.leases[0] as any)?.paymentRecords) || [],
    arrearsOpeningBalanceZAR:
      toNullableNum(r.arrears_opening_balance_zar) ??
      (Array.isArray(r.leases) && (r.leases[0] as any)?.arrearsOpeningBalanceZAR) ??
      undefined,
    maintenanceHistory: parseJson(r.maintenance_history, []),
    status: (r.status as any) || 'Occupied',
    cocChecklist: Object.keys(cleanCoc).length > 0 ? cleanCoc : undefined,
    driveVault: r.drive_vault ? (parseJson(r.drive_vault, undefined) as any) : undefined,
    zoningProfile: rentalZoning || undefined,
    notes: r.notes || undefined,
    actualSalePriceZAR: toNullableNum(r.actual_sale_price_zar),
    netCashProceedsZAR: toNullableNum(r.net_cash_proceeds_zar),
    soldDate: r.sold_date || undefined,
    exitNotes: r.exit_notes || undefined,
    bondCancellationFeeZAR: toNullableNum(rentalExitMeta?.bondCancellationFeeZAR),
    earlyTerminationNoticeGiven:
      rentalExitMeta?.earlyTerminationNoticeGiven !== undefined
        ? Boolean(rentalExitMeta.earlyTerminationNoticeGiven)
        : undefined,
    earlyTerminationPenaltyZAR: toNullableNum(rentalExitMeta?.earlyTerminationPenaltyZAR),
    exitCommissionPercent: toNullableNum(rentalExitMeta?.exitCommissionPercent),
    convertedFromDevelopmentId: rentalExitMeta?.convertedFromDevelopmentId || undefined,
    section13SexEligible:
      rentalExitMeta?.section13SexEligible !== undefined
        ? Boolean(rentalExitMeta.section13SexEligible)
        : undefined,
    totalCapitalDeployedZAR: toNullableNum(rentalExitMeta?.totalCapitalDeployedZAR),
    transactions: r.transactions ? parseJson(r.transactions, []) : undefined,
    convertedFromFlipId: r.converted_from_flip_id || undefined,
    isBrrrrProperty: r.is_brrrr_property ?? undefined,
    totalEquityExtractedZAR: toNullableNum(r.total_equity_extracted_zar),
    refinanceHistory: parseJson(r.refinance_history, []),
    utilityStatements: parseJson(r.utility_statements, []),
    meterReadings: parseJson(r.meter_readings, []),
    meterRegistry: parseJson(r.meter_registry, []),
    taxEntityTypeOverride: (r.tax_entity_type_override as any) || undefined,
    section13sexAnnualShieldZAR: toNullableNum(r.section_13sex_annual_shield_zar),
    utilityType: (r.utility_type as any) || undefined,
    prepaidVendorName: r.prepaid_vendor_name || undefined,
    monthlyPrepaidVendingFeeZAR: toNullableNum(r.monthly_prepaid_vending_fee_zar),
    monthlyCommunalServicesZAR: toNullableNum(r.monthly_communal_services_zar) ?? undefined,
    ancillaryIncomes: parseJson(r.ancillary_incomes, []),
    fundingRequiredZAR: toNullableNum(r.funding_required_zar),
    capitalRaisedZAR: toNullableNum(r.capital_raised_zar),
    primaryFunderName: r.primary_funder_name || undefined,
    primaryFunderContact: r.primary_funder_contact || undefined,
    primaryFunderType: (r.primary_funder_type as any) || undefined,
    coFundersNotes: r.co_funders_notes || undefined,
    promisedReturnType: (r.promised_return_type as any) || undefined,
    promisedReturnRatePercent: toNullableNum(r.promised_return_rate_percent),
    promisedPayoutSchedule: (r.promised_payout_schedule as any) || undefined,
    securityOffered: r.security_offered || undefined,
  });
});
}

export function unmapFlips(
  flipRows: Database['public']['Tables']['flips']['Row'][] = [],
  boqRows: Database['public']['Tables']['boq_items']['Row'][] = []
): FlipProject[] {
  const boqByFlipId = new Map<string, BOQItem[]>();
  for (const b of boqRows) {
    const boqItem: BOQItem = {
      id: b.id,
      category: (b.category as any) || 'Demolition & Prep',
      itemDescription: b.item_description,
      unit: b.unit,
      quantity: toNum(b.quantity, 1),
      baselineUnitCostZAR: toNum(b.baseline_unit_cost_zar, 0),
      baselineTotalZAR: toNum(b.baseline_total_zar, 0),
      actualCostZAR: toNum(b.actual_cost_zar, 0),
      varianceZAR: toNum(b.variance_zar, 0),
      supplierOrContractor: b.supplier_or_contractor,
      status: (b.status as any) || 'Not Started',
      invoiceRef: b.invoice_ref || undefined,
      milestonePhase: (b.milestone_phase as any) || undefined,
      retentionPercent: toNullableNum(b.retention_percent),
      isSponsoredOrBarter: b.is_sponsored_or_barter ?? undefined,
      commercialRetailValueZAR: toNullableNum(b.commercial_retail_value_zar),
      actualCashOutflowZAR: toNullableNum(b.actual_cash_outflow_zar),
    };
    if (!boqByFlipId.has(b.flip_id)) {
      boqByFlipId.set(b.flip_id, []);
    }
    boqByFlipId.get(b.flip_id)!.push(boqItem);
  }

  return flipRows.map((f) => {
    const rawCoc = f.coc_checklist ? (parseJson(f.coc_checklist, undefined) as any) : undefined;
    const {
      _zoningProfile: flipZoning,
      _graduatedUnitsCount: flipGraduatedUnitsCount,
      _linkedRentalPropertyId: flipLinkedRentalPropertyId,
      _exitMeta: flipExitMeta,
      _commentsLedger: flipCommentsLedger,
      ...cleanCoc
    } = rawCoc || {};
    return {
    id: f.id,
    title: f.title,
    address: f.address,
    city: f.city,
    province: (f.province as any) || undefined,
    investmentNodeId: normalizeNodeId(f.investment_node_id),
    propertyType: (f.property_type as any) || undefined,
    agmDate: f.agm_date || undefined,
    purchaseDate: f.purchase_date || new Date().toISOString().split('T')[0],
    purchasePriceZAR: toNum(f.purchase_price_zar, 0),
    acquisitionCostsZAR: toNum(f.acquisition_costs_zar, 0),
    baselineRenovationBudgetZAR: toNum(f.baseline_renovation_budget_zar, 0),
    strategy: (f.strategy as any) || undefined,
    projectStrategy: (f.project_strategy as any) || 'flip_for_sale',
    source: (f.source as any) || undefined,
    numberOfUnits: toNullableNum(f.number_of_units) ?? 1,
    floorAreaSqm: toNullableNum(f.floor_area_sqm) ?? undefined,
    estimatedDurationMonths: toNullableNum(f.estimated_duration_months),
    monthlyHoldingCostZAR: toNullableNum(f.monthly_holding_cost_zar),
    monthlyBondPaymentZAR: toNullableNum(f.monthly_bond_payment_zar),
    monthlyLeviesZAR: toNullableNum(f.monthly_levies_zar),
    monthlyRatesTaxesZAR: toNullableNum(f.monthly_rates_taxes_zar),
    monthlyOtherHoldingCostZAR: toNullableNum(f.monthly_other_holding_cost_zar),
    municipalValuationZAR: toNullableNum(f.municipal_valuation_zar),
    bondPaymentEffectiveDate: f.bond_payment_effective_date || undefined,
    targetExitPriceZAR: toNum(f.target_exit_price_zar, 0),
    exitCommissionPercent: toNullableNum(f.exit_commission_percent),
    targetCompletionDate: f.target_completion_date || new Date().toISOString().split('T')[0],
    currentPhase: (f.current_phase as any) || 'Acquisition & Conveyancing',
    linkedFundingIds: f.linked_funding_ids || [],
    status: (f.status as any) || 'Active',
    notes: f.notes || undefined,
    cocChecklist: Object.keys(cleanCoc).length > 0 ? cleanCoc : undefined,
    driveVault: f.drive_vault ? (parseJson(f.drive_vault, undefined) as any) : undefined,
    zoningProfile: flipZoning || undefined,
    fundingRequiredZAR: toNullableNum(f.funding_required_zar),
    capitalRaisedZAR: toNullableNum(f.capital_raised_zar),
    primaryFunderName: f.primary_funder_name || undefined,
    primaryFunderContact: f.primary_funder_contact || undefined,
    primaryFunderType: (f.primary_funder_type as any) || undefined,
    coFundersNotes: f.co_funders_notes || undefined,
    promisedReturnType: (f.promised_return_type as any) || undefined,
    promisedReturnRatePercent: toNullableNum(f.promised_return_rate_percent),
    promisedPayoutSchedule: (f.promised_payout_schedule as any) || undefined,
    securityOffered: f.security_offered || undefined,
    actualSalePriceZAR: toNullableNum(f.actual_sale_price_zar),
    netCashProceedsZAR: toNullableNum(f.net_cash_proceeds_zar),
    soldDate: f.sold_date || undefined,
    exitNotes: f.exit_notes || undefined,
    bondCancellationFeeZAR: toNullableNum(flipExitMeta?.bondCancellationFeeZAR),
    earlyTerminationNoticeGiven:
      flipExitMeta?.earlyTerminationNoticeGiven !== undefined
        ? Boolean(flipExitMeta.earlyTerminationNoticeGiven)
        : undefined,
    earlyTerminationPenaltyZAR: toNullableNum(flipExitMeta?.earlyTerminationPenaltyZAR),
    commentsLedger: Array.isArray(flipCommentsLedger) ? flipCommentsLedger : undefined,
    exitStrategy: (f.exit_strategy as any) || undefined,
    convertedToRentalId: f.converted_to_rental_id || undefined,
    graduatedUnitsCount: flipGraduatedUnitsCount !== undefined ? Number(flipGraduatedUnitsCount) : undefined,
    linkedRentalPropertyId: flipLinkedRentalPropertyId || undefined,
    taxEntityType: (f.tax_entity_type as any) || undefined,
    municipalClearance: f.municipal_clearance ? (parseJson(f.municipal_clearance, undefined) as any) : undefined,
    drawSchedule: f.draw_schedule ? (parseJson(f.draw_schedule, undefined) as any) : undefined,
    occupantRisk: f.occupant_risk ? (parseJson(f.occupant_risk, undefined) as any) : undefined,
    boq: boqByFlipId.get(f.id) || [],
  };
});
}

export function unmapDevelopments(
  rows: Database['public']['Tables']['developments']['Row'][] = []
): DevelopmentProject[] {
  return rows.map((d) => {
    const rawApprovals = d.approvals ? (parseJson(d.approvals, undefined) as any) : undefined;
    const { _zoningProfile: devZoning, ...cleanApprovals } = rawApprovals || {};
    const fallbackApprovals = {
      splumaRezoningSubdivision: { status: 'Not Started' },
      sgDiagramApproval: { status: 'Not Started' },
      municipalBuildingPlans: { status: 'Not Started' },
      nhbrcEnrolment: { status: 'Not Started' },
      sectionalTitleRegister: { status: 'Not Started' },
      occupancyCertificate: { status: 'Not Started' },
    };
    return {
    id: d.id,
    title: d.title,
    address: d.address,
    city: d.city,
    province: (d.province as any) || undefined,
    investmentNodeId: normalizeNodeId(d.investment_node_id),
    developmentType: (d.development_type as any) || 'Subdivision & Cluster',
    isVatRegisteredDeveloper: Boolean(d.is_vat_registered_developer),
    taxEntityType: (d.tax_entity_type as any) || undefined,
    currentPhase: (d.current_phase as any) || 'Feasibility',
    preApprovalMonths: toNum(d.pre_approval_months, 0),
    constructionMonths: toNum(d.construction_months, 0),
    sellDownMonths: toNum(d.sell_down_months, 0),
    landPurchasePriceZAR: toNum(d.land_purchase_price_zar, 0),
    isDeferredLandPaymentLAA: Boolean(d.is_deferred_land_payment_laa ?? false),
    acquisitionCostsZAR: toNum(d.acquisition_costs_zar, 0),
    sec118ArrearsZAR: toNum(d.sec118_arrears_zar, 0),
    softCosts: parseJson(d.soft_costs, {
      townPlannerZAR: 0,
      architectZAR: 0,
      structuralCivilEngineerZAR: 0,
      quantitySurveyorZAR: 0,
      nhbrcEnrolmentFeeZAR: 0,
      councilBulkContributionsZAR: 0,
      planScrutinyAndSubdivisionFeesZAR: 0,
      marketingAndShowUnitZAR: 0,
    }),
    totalBuildableAreaSqm: toNum(d.total_buildable_area_sqm, 0),
    budgetedHardCostPerSqmZAR: toNum(d.budgeted_hard_cost_per_sqm_zar, 0),
    contingencyPercent: toNum(d.contingency_percent, 0),
    boqItems: parseJson(d.boq_items, []),
    monthlyPreApprovalHoldingBurnZAR: toNum(d.monthly_pre_approval_holding_burn_zar, 0),
    monthlyConstructionHoldingBurnZAR: toNum(d.monthly_construction_holding_burn_zar, 0),
    developmentFacilityLimitZAR: toNum(d.development_facility_limit_zar, 0),
    developmentFacilityDrawnZAR: toNum(d.development_facility_drawn_zar, 0),
    developmentFacilityRepaidZAR: toNum(d.development_facility_repaid_zar, 0),
    preSalesHurdlePercent: toNum(d.pre_sales_hurdle_percent, 0),
    seniorJvPartnerName: d.senior_jv_partner_name || undefined,
    linkedFundingSourceId: d.linked_funding_source_id || undefined,
    approvals: Object.keys(cleanApprovals).length > 0 ? cleanApprovals : fallbackApprovals,
    units: parseJson(d.units, []),
    commentsLedger: (() => {
      const parsed = parseJson(d.comments_ledger, [] as any[]);
      return Array.isArray(parsed)
        ? parsed.filter(
            (c) =>
              Boolean(c) &&
              typeof c === 'object' &&
              !Array.isArray(c) &&
              typeof c.id === 'string' &&
              typeof c.message === 'string'
          )
        : [];
    })(),
    compliance: d.compliance ? (parseJson(d.compliance, undefined) as any) : undefined,
    driveVault: d.drive_vault ? (parseJson(d.drive_vault, undefined) as any) : undefined,
    zoningProfile: devZoning || undefined,
    shareToken: typeof d.share_token === 'string' && d.share_token.trim()
      ? d.share_token.trim()
      : undefined,
    notes: d.notes || undefined,
    createdAt: d.created_at || undefined,
  };
  });
}

export function unmapFundingSources(
  rows: Database['public']['Tables']['funding_sources']['Row'][] = []
): FundingSource[] {
  return rows.map((fs) => ({
    id: fs.id,
    lenderName: fs.lender_name,
    entityOrContact: fs.entity_or_contact,
    emailPhone: fs.email_phone,
    fundingType: (fs.funding_type as any) || 'Private Lender',
    capitalAmountZAR: toNum(fs.capital_amount_zar, 0),
    disbursementDate: fs.disbursement_date,
    maturityDate: fs.maturity_date,
    returnTermsType: (fs.return_terms_type as any) || 'Fixed Interest',
    returnRatePercent: toNum(fs.return_rate_percent, 0),
    paymentSchedule: (fs.payment_schedule as any) || 'Monthly Interest',
    linkedDealId: fs.linked_deal_id || undefined,
    linkedDealName: fs.linked_deal_name || undefined,
    totalRepaidZAR: toNum(fs.total_repaid_zar, 0),
    totalInterestPaidZAR: toNullableNum(fs.total_interest_paid_zar),
    drawnAmountZAR: toNullableNum(fs.drawn_amount_zar),
    lastPaymentReference: fs.last_payment_reference || undefined,
    status: (fs.status as any) || 'Active',
    notes: fs.notes || undefined,
    tranches: parseJson(fs.tranches, []),
    delayExtensionDays: toNullableNum(fs.delay_extension_days),
    originalMaturityDate: fs.original_maturity_date || undefined,
    delayNotes: fs.delay_notes || undefined,
    contactPerson: fs.contact_person || fs.entity_or_contact || undefined,
    securityOffered: fs.security_offered || undefined,
  }));
}

export function unmapOpportunities(
  rows: Database['public']['Tables']['opportunities']['Row'][] = []
): OpportunityDeal[] {
  return rows.map((opp) => {
    const rawCosts = opp.costs ? (parseJson(opp.costs, undefined) as any) : undefined;
    let cleanCosts: OpportunityDeal['costs'] | undefined = undefined;
    let extractedZoning: any = undefined;
    if (rawCosts && typeof rawCosts === 'object') {
      const {
        numberOfUnits: _u,
        floorAreaSqm: _f,
        isVatInclusiveDeveloperSale: _v,
        tenantPlacementFeePercent: _t,
        annualSpvAdminAuditFeeZAR: _a,
        refinanceLtvPercent: _r,
        monthlyMaintenanceReserveZAR: _m,
        monthlyPrepaidVendingFeeZAR: _p,
        developmentType: _dt,
        isVatRegisteredDeveloper: _dv,
        developmentExitMode: _dem,
        unitsRetainedCount: _urc,
        hardCostPerSqmZAR: _hc,
        contingencyPercent: _cp,
        softCostAllowancePercent: _sca,
        useCustomSoftCosts: _ucsc,
        softCosts: _sc,
        preApprovalMonths: _pam,
        constructionMonths: _cm,
        monthlyPreApprovalBurnZAR: _mpab,
        monthlyConstructionBurnZAR: _mcb,
        seniorDebtLtcPercent: _sdl,
        sCurveUtilizationPercent: _scu,
        preSalesHurdlePercent: _psh,
        projectedDevTdcZAR: _pdt,
        projectedDevGdvZAR: _pdg,
        projectedDevNetProfitZAR: _pdnp,
        projectedDevPocPercent: _pdp,
        zoningProfile: _zp,
        _zoningProfile: _zp2,
        bondCancellationFeeZAR: _bcf,
        earlyTerminationNoticeGiven: _etng,
        earlyTerminationPenaltyZAR: _etp,
        commentsLedger: _cl,
        ...restCosts
      } = rawCosts;
      extractedZoning = _zp || _zp2 || (rawCosts as any).zoningProfile || (rawCosts as any)._zoningProfile;
      cleanCosts = Object.keys(restCosts).length > 0 ? (restCosts as any) : undefined;
    }

    return {
      id: opp.id,
      title: opp.title,
      address: opp.address,
      city: opp.city,
      province: (opp.province as any) || 'Gauteng',
      investmentNodeId: normalizeNodeId(opp.investment_node_id),
      propertyType: (opp.property_type as any) || undefined,
      agmDate: opp.agm_date || undefined,
      source: (opp.source as any) || 'Direct Owner',
      openMarketValueZAR: toNum(opp.open_market_value_zar, 0),
      purchasePrice: toNum(opp.purchase_price_zar, 0),
      builtInEquityZAR: toNum(opp.built_in_equity_zar, 0),
      builtInEquityPercent: toNum(opp.built_in_equity_percent, 0),
      estimatedRehabCost: toNum(opp.estimated_rehab_cost_zar, 0),
      monthlyRentalEstimate: toNum(opp.monthly_rental_estimate_zar, 0),
      monthlyLevies: toNum(opp.monthly_levies_zar, 0),
      monthlyRatesTaxes: toNum(opp.monthly_rates_taxes_zar, 0),
      monthlyCommunalServicesZAR: toNullableNum(opp.monthly_communal_services_zar) ?? undefined,
      monthlyMaintenanceReserveZAR:
        toNullableNum(rawCosts?.monthlyMaintenanceReserveZAR) ??
        toNullableNum(opp.monthly_maintenance_reserve_zar),
      monthlyPrepaidVendingFeeZAR:
        toNullableNum(rawCosts?.monthlyPrepaidVendingFeeZAR) ??
        toNullableNum(opp.monthly_prepaid_vending_fee_zar),
      numberOfUnits:
        toNullableNum(rawCosts?.numberOfUnits) ??
        toNullableNum(opp.number_of_units),
      floorAreaSqm:
        toNullableNum(rawCosts?.floorAreaSqm) ??
        toNullableNum(opp.floor_area_sqm),
      isVatInclusiveDeveloperSale:
        rawCosts?.isVatInclusiveDeveloperSale !== undefined &&
        rawCosts?.isVatInclusiveDeveloperSale !== null
          ? Boolean(rawCosts.isVatInclusiveDeveloperSale)
          : opp.is_vat_inclusive_developer_sale !== undefined &&
            opp.is_vat_inclusive_developer_sale !== null
          ? Boolean(opp.is_vat_inclusive_developer_sale)
          : undefined,
      tenantPlacementFeePercent:
        toNullableNum(rawCosts?.tenantPlacementFeePercent) ??
        toNullableNum(opp.tenant_placement_fee_percent),
      annualSpvAdminAuditFeeZAR: toNullableNum(rawCosts?.annualSpvAdminAuditFeeZAR),
      refinanceLtvPercent: toNullableNum(rawCosts?.refinanceLtvPercent),
      developmentType: rawCosts?.developmentType || undefined,
      isVatRegisteredDeveloper:
        rawCosts?.isVatRegisteredDeveloper !== undefined
          ? Boolean(rawCosts.isVatRegisteredDeveloper)
          : undefined,
      developmentExitMode: rawCosts?.developmentExitMode || undefined,
      unitsRetainedCount: toNullableNum(rawCosts?.unitsRetainedCount),
      hardCostPerSqmZAR: toNullableNum(rawCosts?.hardCostPerSqmZAR),
      contingencyPercent: toNullableNum(rawCosts?.contingencyPercent),
      softCostAllowancePercent: toNullableNum(rawCosts?.softCostAllowancePercent),
      useCustomSoftCosts:
        rawCosts?.useCustomSoftCosts !== undefined
          ? Boolean(rawCosts.useCustomSoftCosts)
          : undefined,
      softCosts: rawCosts?.softCosts || undefined,
      preApprovalMonths: toNullableNum(rawCosts?.preApprovalMonths),
      constructionMonths: toNullableNum(rawCosts?.constructionMonths),
      monthlyPreApprovalBurnZAR: toNullableNum(rawCosts?.monthlyPreApprovalBurnZAR),
      monthlyConstructionBurnZAR: toNullableNum(rawCosts?.monthlyConstructionBurnZAR),
      seniorDebtLtcPercent: toNullableNum(rawCosts?.seniorDebtLtcPercent),
      sCurveUtilizationPercent: toNullableNum(rawCosts?.sCurveUtilizationPercent),
      preSalesHurdlePercent: toNullableNum(rawCosts?.preSalesHurdlePercent),
      projectedDevTdcZAR: toNullableNum(rawCosts?.projectedDevTdcZAR),
      projectedDevGdvZAR: toNullableNum(rawCosts?.projectedDevGdvZAR),
      projectedDevNetProfitZAR: toNullableNum(rawCosts?.projectedDevNetProfitZAR),
      projectedDevPocPercent: toNullableNum(rawCosts?.projectedDevPocPercent),
      zoningProfile: extractedZoning || undefined,
      bondCancellationFeeZAR: toNullableNum(rawCosts?.bondCancellationFeeZAR),
      earlyTerminationNoticeGiven:
        rawCosts?.earlyTerminationNoticeGiven !== undefined
          ? Boolean(rawCosts.earlyTerminationNoticeGiven)
          : undefined,
      earlyTerminationPenaltyZAR: toNullableNum(rawCosts?.earlyTerminationPenaltyZAR),
      commentsLedger: Array.isArray(rawCosts?.commentsLedger) ? rawCosts.commentsLedger : undefined,
      annualInsurance: toNum(opp.annual_insurance_zar, 0),
      managementFeePercent: toNum(opp.management_fee_percent, 8.0),
      agencyVatApplicable: opp.agency_vat_applicable ?? true,
      vacancyRatePercent: toNum(opp.vacancy_rate_percent, 5.0),
      targetExitPrice: toNum(opp.target_exit_price_zar, 0),
      exitCommissionPercent: toNum(opp.exit_commission_percent, 5.75),
      vatExemptAgent: Boolean((opp as any).vat_exempt_agent ?? false),
      holdingPeriodMonths: toNum(opp.holding_period_months, 6),
      strategy: (opp.strategy as any) || 'Rental',
      interestRateMargin: toNullableNum((opp as any).interest_rate_margin) ?? undefined,
      monthlyHoldingCostZAR: toNum(opp.monthly_holding_cost_zar, 0),
      monthlyBondPaymentZAR: toNum(opp.monthly_bond_payment_zar, 0),
      monthlyOtherHoldingCostZAR: toNum(opp.monthly_other_holding_cost_zar, 0),
      loanToValuePercent: toNum(opp.loan_to_value_percent, 80.0),
      bondLTV: toNum(opp.bond_ltv, 80.0),
      depositZAR: toNum(opp.deposit_zar, 0),
      interestRatePercent: toNum(opp.interest_rate_percent, 11.75),
      loanTermYears: toNum(opp.loan_term_years, 20),
      extraMonthlyPaymentZAR: toNullableNum((opp as any).extra_monthly_payment_zar) ?? undefined,
      annualCapitalGrowthPercent: toNum(opp.annual_capital_growth_percent, 5.0),
      annualRentalEscalationPercent: toNum(opp.annual_rental_escalation_percent, 6.0),
      annualExpenseInflationPercent: toNum(opp.annual_expense_inflation_percent, 6.0),
      bondTermYears: toNum(opp.bond_term_years, 20),
      customTransferDuty: toNullableNum(opp.custom_transfer_duty_zar),
      customConveyancing: toNullableNum(opp.custom_conveyancing_zar),
      customBondReg: toNullableNum(opp.custom_bond_reg_zar),
      auctioneerCommissionZAR: toNum(opp.auctioneer_commission_zar, 0),
      municipalArrearsZAR: toNum(opp.municipal_arrears_zar, 0),
      auctionReservePriceZAR: toNullableNum(opp.auction_reserve_price_zar),
      isNoReserveAuction:
        opp.is_no_reserve_auction !== null && opp.is_no_reserve_auction !== undefined
          ? Boolean(opp.is_no_reserve_auction)
          : undefined,
      sheriffVatRegistered:
        opp.sheriff_vat_registered !== null && opp.sheriff_vat_registered !== undefined
          ? Boolean(opp.sheriff_vat_registered)
          : undefined,
      privateAuctionCommissionPercent: toNullableNum(opp.private_auction_commission_percent),
      useUnknownArrearsBuffer:
        opp.use_unknown_arrears_buffer !== null && opp.use_unknown_arrears_buffer !== undefined
          ? Boolean(opp.use_unknown_arrears_buffer)
          : undefined,
      sheriffOffice: opp.sheriff_office || undefined,
      auctionDate: opp.auction_date || undefined,
      auctionRegistrationFeeZAR: toNullableNum(opp.auction_registration_fee_zar),
      grossYield: toNum(opp.gross_yield, 0),
      capRate: toNum(opp.cap_rate, 0),
      netRoi: toNum(opp.net_roi, 0),
      monthlyCashFlow: toNum(opp.monthly_cash_flow_zar, 0),
      initialCapitalRequired: toNum(opp.initial_capital_required_zar, 0),
      projectedFlipNetProfit: toNum(opp.projected_flip_net_profit_zar, 0),
      projectedFlipRoi: toNum(opp.projected_flip_roi, 0),
      fundingRequiredZAR: toNum(opp.funding_required_zar, 0),
      capitalRaisedZAR: toNum(opp.capital_raised_zar, 0),
      primaryFunderName: opp.primary_funder_name || undefined,
      primaryFunderContact: opp.primary_funder_contact || undefined,
      primaryFunderType: (opp.primary_funder_type as any) || undefined,
      coFundersNotes: opp.co_funders_notes || undefined,
      promisedReturnType: (opp.promised_return_type as any) || undefined,
      promisedReturnRatePercent: toNum(opp.promised_return_rate_percent, 0),
      promisedPayoutSchedule: (opp.promised_payout_schedule as any) || undefined,
      securityOffered: opp.security_offered || undefined,
      amenityScorecard: opp.amenity_scorecard ? (parseJson(opp.amenity_scorecard, undefined) as any) : undefined,
      costs: cleanCosts as any,
      section13sex: opp.section_13sex ? (parseJson(opp.section_13sex, undefined) as any) : undefined,
      driveVault: opp.drive_vault ? (parseJson(opp.drive_vault, undefined) as any) : undefined,
      ancillaryIncomes: parseJson(opp.ancillary_incomes, []),
      occupantRisk: opp.occupant_risk ? (parseJson(opp.occupant_risk, undefined) as any) : undefined,
      status: (opp.status as any) || 'Screening',
      passReason: (opp.pass_reason as any) || undefined,
      passNotes: opp.pass_notes || undefined,
      passedAt: opp.passed_at || undefined,
      notes: opp.notes || undefined,
      createdAt: opp.created_at || new Date().toISOString(),
    };
  });
}

export function unmapTasks(
  rows: Database['public']['Tables']['tasks']['Row'][] = []
): TaskItem[] {
  return rows.map((t) => {
    const rawLinked = parseJson(t.linked_entity, { type: 'general', name: 'General' } as any);
    const {
      recurrence: packedRec,
      recurrenceEndDate: packedEnd,
      recurrenceGroupId: packedGroup,
      ...cleanLinked
    } = (rawLinked && typeof rawLinked === 'object'
      ? rawLinked
      : { type: 'general', name: 'General' }) as Record<string, any>;
    const activePackedRec = packedRec && packedRec !== 'None' ? packedRec : undefined;
    const activeColRec = t.recurrence && t.recurrence !== 'None' ? t.recurrence : undefined;
    const recurrence = (
      activePackedRec ||
      activeColRec ||
      (t.recurrence === 'None' ? 'None' : undefined)
    ) as TaskItem['recurrence'];
    const isRecurring = Boolean(recurrence && recurrence !== 'None');
    const recurrenceEndDate = isRecurring
      ? (packedEnd || t.recurrence_end_date || undefined)
      : undefined;
    const recurrenceGroupId = isRecurring
      ? (packedGroup || t.recurrence_group_id || undefined)
      : undefined;

    return {
      id: t.id,
      title: t.title,
      description: t.description || undefined,
      dueDate: t.due_date,
      priority: (t.priority as any) || 'Medium',
      status: (t.status as any) || 'Pending',
      linkedEntity: cleanLinked as TaskItem['linkedEntity'],
      recurrence,
      recurrenceEndDate,
      recurrenceGroupId,
      createdAt: t.created_at || new Date().toISOString(),
    };
  });
}

export function unmapSuppliers(
  rows: Database['public']['Tables']['suppliers']['Row'][] = []
): LocalSupplier[] {
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    category: (s.category as any) || 'General Building Merchant',
    branchLocation: s.branch_location || '',
    contactPerson: s.contact_person || undefined,
    phone: s.phone,
    email: s.email || undefined,
    accountNumber: s.account_number || undefined,
    discountTerms: s.discount_terms || undefined,
    hasCoC: s.has_coc ?? false,
    rating: toNum(s.rating, 5),
  }));
}

let activeHydrationPromise: Promise<HydrationResult> | null = null;

export async function hydrateFromCloud(options?: {
  shouldSkipApply?: () => boolean;
  forceFresh?: boolean;
}): Promise<HydrationResult> {
  if (activeHydrationPromise) {
    if (!options?.forceFresh) {
      return activeHydrationPromise;
    }
    try {
      await activeHydrationPromise;
    } catch {
      // Proceed to fresh hydration for the switched account
    }
  }

  activeHydrationPromise = (async () => {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, hydrated: false, error: 'NO_AUTH' };
    }

    const userId = user.id;

    try {
      // 1. Fetch data from tables for this user in parallel
      const [
        profilesRes,
        propertiesRes,
        flipsRes,
        devsRes,
        boqRes,
        fundingRes,
        oppsRes,
        tasksRes,
        suppliersRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('user_id', userId),
        supabase.from('properties').select('*').eq('user_id', userId),
        supabase.from('flips').select('*').eq('user_id', userId),
        supabase.from('developments').select('*').eq('user_id', userId),
        supabase.from('boq_items').select('*').eq('user_id', userId),
        supabase.from('funding_sources').select('*').eq('user_id', userId),
        supabase.from('opportunities').select('*').eq('user_id', userId),
        supabase.from('tasks').select('*').eq('user_id', userId),
        supabase.from('suppliers').select('*').eq('user_id', userId),
      ]);

      if (profilesRes.error) throw new Error(`Profiles fetch failed: ${profilesRes.error.message}`);
      if (propertiesRes.error) throw new Error(`Properties fetch failed: ${propertiesRes.error.message}`);
      if (flipsRes.error) throw new Error(`Flips fetch failed: ${flipsRes.error.message}`);
      if (boqRes.error) throw new Error(`BOQ items fetch failed: ${boqRes.error.message}`);
      if (fundingRes.error) throw new Error(`Funding fetch failed: ${fundingRes.error.message}`);
      if (oppsRes.error) throw new Error(`Opportunities fetch failed: ${oppsRes.error.message}`);
      if (tasksRes.error) throw new Error(`Tasks fetch failed: ${tasksRes.error.message}`);
      if (suppliersRes.error) throw new Error(`Suppliers fetch failed: ${suppliersRes.error.message}`);

      if (devsRes.error) {
        throw new Error(`Developments fetch failed: ${devsRes.error.message}`);
      }

      const profileRow = profilesRes.data?.[0];
      const propertyRows = propertiesRes.data || [];
      const flipRows = flipsRes.data || [];
      const devRows = devsRes.data || [];
      const boqRows = boqRes.data || [];
      const fundingRows = fundingRes.data || [];
      const oppRows = oppsRes.data || [];
      const taskRows = tasksRes.data || [];
      const supplierRows = suppliersRes.data || [];

      const hasRecords =
        Boolean(profileRow) ||
        propertyRows.length > 0 ||
        flipRows.length > 0 ||
        devRows.length > 0 ||
        fundingRows.length > 0 ||
        oppRows.length > 0 ||
        taskRows.length > 0 ||
        supplierRows.length > 0;

      // Cross-User State Contamination Guard (DBSYNC-02):
      // Evaluate BEFORE the `!hasRecords` early exit so an empty cloud account signing in
      // after a prior user's expired session never inherits the previous user's local state.
      let lastSyncUserId: string | null = null;
      if (typeof localStorage !== 'undefined') {
        try {
          lastSyncUserId = localStorage.getItem('last_sync_user_id');
        } catch (e) {
          console.warn('Failed to read last_sync_user_id', e);
        }
      }

      const isCrossUserContamination = Boolean(lastSyncUserId && lastSyncUserId !== user.id);

      if (!hasRecords) {
        if (isCrossUserContamination) {
          console.warn(
            `hydrateFromCloud: Session switch detected (previous sync: ${lastSyncUserId}, current: ${user.id}) with empty cloud portfolio. Purging prior user's local state.`
          );
          resetKnownHydratedManagerIds();
          useManagedRentalsStore.getState().resetManagedPortfolio();
        useAccountantWorkbenchStore.getState().resetAccountantWorkbench();
          isApplyingCloudSnapshot.current = true;
          try {
            usePortfolioStore.getState().resetToDemoData();
          } finally {
            isApplyingCloudSnapshot.current = false;
          }
          if (typeof localStorage !== 'undefined') {
            try {
              localStorage.setItem('last_sync_user_id', user.id);
              localStorage.removeItem('cloud_sync_completed');
              localStorage.removeItem('cloud_sync_timestamp');
              localStorage.removeItem('sa_prop_hub_feedback_log');
            } catch (e) {
              console.warn('Failed to update localStorage sync keys during cross-user purge', e);
            }
          }
        } else if (typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem('last_sync_user_id', user.id);
          } catch (e) {
            console.warn('Failed to persist last_sync_user_id for empty cloud account', e);
          }
        }
        return { success: true, hydrated: false, crossUserPurged: isCrossUserContamination };
      }

      // 2. Unmap DB records to domain models
      const {
        profile,
        liquidCapitalReserve,
        rentalForecastView,
        aiSettings,
        analyzerDraft,
        proposalOverridesByDealId,
        municipalDirectory,
      } = unmapProfile(profileRow);

      const cloudSnapshot: PortfolioStateSnapshot = {
        rentals: unmapRentals(propertyRows),
        flips: unmapFlips(flipRows, boqRows),
        developments: unmapDevelopments(devRows),
        funding: unmapFundingSources(fundingRows),
        opportunities: unmapOpportunities(oppRows),
        tasks: unmapTasks(taskRows),
        suppliers: unmapSuppliers(supplierRows),
        investorProfile: profile,
        liquidCapitalReserve,
        rentalForecastView,
        aiSettings,
        analyzerDraft,
        proposalOverridesByDealId,
        municipalDirectory,
      };

      // 3. Cross-User State Contamination Guard (DBSYNC-02)
      // Apply contamination decision computed above before merging local state
      const localState = usePortfolioStore.getState();

      let mergedState: PortfolioStateSnapshot;
      let hasNewLocalItems = false;

      if (isCrossUserContamination) {
        console.warn(
          `hydrateFromCloud: Session switch detected (previous sync: ${lastSyncUserId}, current: ${user.id}). Discarding stale local state to prevent cross-account contamination.`
        );
        resetKnownHydratedManagerIds();
        useManagedRentalsStore.getState().resetManagedPortfolio();
        useAccountantWorkbenchStore.getState().resetAccountantWorkbench();
        mergedState = cloudSnapshot;
        hasNewLocalItems = false;
      } else {
        const mergeResult = mergePortfolioState(cloudSnapshot, localState);
        mergedState = mergeResult.mergedState;
        hasNewLocalItems = mergeResult.hasNewLocalItems;
      }

      // 4. Update Zustand store atomically (unless user edited local state while fetch was in flight;
      //    never skip applying User B's isolated snapshot on cross-user account switch)
      if (!isCrossUserContamination && options?.shouldSkipApply?.()) {
        return {
          success: true,
          hydrated: false,
          hasNewLocalItems: true,
        };
      }
      isApplyingCloudSnapshot.current = true;
      try {
        usePortfolioStore.getState().hydrateFromCloudState(mergedState);
        resetKnownHydratedManagerIds();
        recordHydratedManagerEntriesFromRentals(cloudSnapshot.rentals);
      } finally {
        isApplyingCloudSnapshot.current = false;
      }

      // 5. If new local items were preserved, auto-upload to Supabase
      if (hasNewLocalItems) {
        try {
          const uploadRes = await migrateToCloud({ state: mergedState });
          if (!uploadRes.success) {
            console.warn('Auto-upload of newly merged local items returned error:', uploadRes.error);
          }
        } catch (uploadErr) {
          console.error('Failed to auto-upload newly merged local items to cloud:', uploadErr);
        }
      }

      // 6. Set localStorage sync indicators
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('last_sync_user_id', user.id);
          localStorage.setItem('cloud_sync_completed', 'true');
          localStorage.setItem('cloud_sync_timestamp', new Date().toISOString());
        } catch (e) {
          console.error('Failed to set localStorage sync keys', e);
        }
      }

      return {
        success: true,
        hydrated: true,
        hasNewLocalItems,
        crossUserPurged: isCrossUserContamination,
      };
    } catch (err: any) {
      console.error('hydrateFromCloud failed:', err);
      return {
        success: false,
        hydrated: false,
        error: err?.message || 'Hydration failed',
      };
    }
  })();

  try {
    return await activeHydrationPromise;
  } finally {
    activeHydrationPromise = null;
  }
}
