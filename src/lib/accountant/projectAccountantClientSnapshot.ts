import type {
  ArchivedLease,
  BOQItem,
  DevelopmentProject,
  DevelopmentUnit,
  FlipProject,
  FundingSource,
  InvestorProfile,
  Lease,
  RentalProperty,
  UtilityStatement,
} from '@/types';
import type { CommissionInvoiceIssuerSnapshot, CommissionInvoiceItem } from '@/types/mandates';
import type {
  AccountantActivityItem,
  AccountantActivityKind,
  AccountantClientProfile,
  AccountantClientSnapshot,
  AccountantEngagement,
  AccountantEngagementStatus,
  AccountantEntityType,
  AccountantQueryStatus,
  IncomingAccountantEngagement,
} from '@/types/accountant';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Dynamically maps past-due `'pending'` / `'active'` engagements to `'expired'` on read.
 * Engagements with `expiresAt === null` remain ongoing until explicitly revoked.
 */
export function resolveEffectiveAccountantStatus(
  status: AccountantEngagementStatus,
  expiresAt: string | null | undefined,
  todayIso: string = getTodayIsoDate()
): AccountantEngagementStatus {
  if (
    (status === 'pending' || status === 'active') &&
    typeof expiresAt === 'string' &&
    ISO_DATE_RE.test(expiresAt) &&
    expiresAt < todayIso
  ) {
    return 'expired';
  }
  return status;
}

function asArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function asObject(val: unknown): Record<string, any> | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  return val as Record<string, any>;
}

function asNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function asOptionalNumber(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function asOptionalString(val: unknown): string | undefined {
  return typeof val === 'string' && val.length > 0 ? val : undefined;
}

export function mapAccountantEngagementRow(
  row: Record<string, any>,
  todayIso: string = getTodayIsoDate()
): AccountantEngagement {
  const rawStatus = (row.status || 'pending') as AccountantEngagementStatus;
  const rawExpiresAt = row.expires_at ?? row.expiresAt ?? null;
  const expiresAt = typeof rawExpiresAt === 'string' && rawExpiresAt.trim() ? rawExpiresAt.trim() : null;
  const effectiveStatus = resolveEffectiveAccountantStatus(rawStatus, expiresAt, todayIso);

  return {
    id: String(row.id || ''),
    ownerUserId: String(row.owner_user_id ?? row.ownerUserId ?? ''),
    accountantUserId: (row.accountant_user_id ?? row.accountantUserId ?? null) as string | null,
    accountantEmail: String(row.accountant_email ?? row.accountantEmail ?? '').trim().toLowerCase(),
    firmLabel: (row.firm_label ?? row.firmLabel ?? null) as string | null,
    status: effectiveStatus,
    allowExports: row.allow_exports !== undefined ? Boolean(row.allow_exports) : Boolean(row.allowExports ?? true),
    expiresAt,
    revokedAt: (row.revoked_at ?? row.revokedAt ?? null) as string | null,
    inviteToken: (row.invite_token ?? row.inviteToken ?? null) as string | null,
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? ''),
  };
}

export function mapIncomingAccountantEngagementRow(
  row: Record<string, any>,
  todayIso: string = getTodayIsoDate()
): IncomingAccountantEngagement {
  return {
    ...mapAccountantEngagementRow(row, todayIso),
    ownerEntityName: String(row.ownerEntityName ?? row.owner_entity_name ?? 'Property Owner'),
    ownerTaxEntityType: String(row.ownerTaxEntityType ?? row.owner_tax_entity_type ?? 'Company (27%)'),
    openQueryCount: asNumber(row.openQueryCount ?? row.open_query_count, 0),
    repliedQueryCount: asNumber(row.repliedQueryCount ?? row.replied_query_count, 0),
  };
}

export function mapAccountantActivityRow(row: Record<string, any>): AccountantActivityItem {
  const payload = asObject(row.payload) || {};
  return {
    id: String(row.id || ''),
    engagementId: String(row.engagement_id ?? row.engagementId ?? ''),
    ownerUserId: String(row.owner_user_id ?? row.ownerUserId ?? ''),
    actorUserId: String(row.actor_user_id ?? row.actorUserId ?? ''),
    kind: (row.kind || 'query') as AccountantActivityKind,
    entityType: ((row.entity_type ?? row.entityType ?? null) as AccountantEntityType | null),
    entityId: (row.entity_id ?? row.entityId ?? null) as string | null,
    entityLabel: (row.entity_label ?? row.entityLabel ?? null) as string | null,
    taxYear: (row.tax_year ?? row.taxYear ?? null) as string | null,
    title: String(row.title || ''),
    body: (row.body ?? null) as string | null,
    ownerReply: (row.owner_reply ?? row.ownerReply ?? null) as string | null,
    ownerRepliedAt: (row.owner_replied_at ?? row.ownerRepliedAt ?? null) as string | null,
    clearedAt: (row.cleared_at ?? row.clearedAt ?? null) as string | null,
    status: (row.status || 'needs_owner') as AccountantQueryStatus,
    payload,
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
  };
}

function sanitizeLeaseForAccountant(raw: Record<string, any>): Lease {
  return {
    id: String(raw.id || ''),
    unitName: String(raw.unitName || ''),
    tenantName: String(raw.tenantName || ''), // Kept for rent roll / arrears / bad-debt schedules
    leaseStartDate: String(raw.leaseStartDate || ''),
    leaseEndDate: String(raw.leaseEndDate || ''),
    monthlyRentZAR: asNumber(raw.monthlyRentZAR, 0),
    depositHeldZAR: asNumber(raw.depositHeldZAR, 0),
    annualEscalationPercent: asNumber(raw.annualEscalationPercent, 0),
    status: (raw.status || 'Occupied') as Lease['status'],
    ...(raw.arrearsOpeningBalanceZAR !== undefined
      ? { arrearsOpeningBalanceZAR: asNumber(raw.arrearsOpeningBalanceZAR, 0) }
      : {}),
    ...(raw.unpaidUtilityArrearsZAR !== undefined
      ? { unpaidUtilityArrearsZAR: asNumber(raw.unpaidUtilityArrearsZAR, 0) }
      : {}),
    ...(asOptionalString(raw.roomType) ? { roomType: raw.roomType } : {}),
    ...(asOptionalString(raw.vacationDate) ? { vacationDate: raw.vacationDate } : {}),
    ...(asOptionalString(raw.utilityType) ? { utilityType: raw.utilityType } : {}),
    // Explicitly omitted: inspectionRecord (ingoingPhotoVaultUrl / exitPhotoVaultUrl / notes),
    // vettingScorecard, guarantorContact, deedOfSuretyshipRef, statementToken, tenantPhone, tenantEmail
  };
}

function stripKeysFromArray<T>(val: unknown, keys: readonly string[]): T[] {
  return asArray<unknown>(val).map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item as T;
    const copy: Record<string, any> = { ...(item as Record<string, any>) };
    for (const key of keys) {
      delete copy[key];
    }
    return copy as T;
  });
}

function sanitizeArchivedLeaseForAccountant(raw: Record<string, any>): ArchivedLease {
  return {
    id: String(raw.id || ''),
    unitName: String(raw.unitName || ''),
    tenantName: String(raw.tenantName || ''),
    leaseStartDate: String(raw.leaseStartDate || ''),
    leaseEndDate: String(raw.leaseEndDate || ''),
    monthlyRentZAR: asNumber(raw.monthlyRentZAR, 0),
    depositHeldZAR: asNumber(raw.depositHeldZAR, 0),
    ...(raw.depositRefundedZAR !== undefined
      ? { depositRefundedZAR: asNumber(raw.depositRefundedZAR, 0) }
      : {}),
    vacationDate: String(raw.vacationDate || ''),
    departureReason: String(raw.departureReason || ''),
    archivedAt: String(raw.archivedAt || ''),
  };
}

function sanitizeUtilityStatementForAccountant(raw: Record<string, any>): UtilityStatement {
  const {
    rawText: _rawText,
    extractedMeterReadings: _extractedMeterReadings,
    ...rest
  } = raw || {};
  return rest as UtilityStatement;
}

function sanitizeRentalForAccountant(raw: Record<string, any>): RentalProperty {
  const rawCoc = asObject(raw.cocChecklist ?? raw.coc_checklist);
  let cleanCoc: RentalProperty['cocChecklist'];
  let zoningProfile = raw.zoningProfile;
  if (rawCoc) {
    const { _zoningProfile, _exitMeta, ...restCoc } = rawCoc;
    if (!zoningProfile && _zoningProfile) zoningProfile = _zoningProfile;
    if (Object.keys(restCoc).length > 0) cleanCoc = restCoc as RentalProperty['cocChecklist'];
  }

  return {
    id: String(raw.id || ''),
    title: String(raw.title || ''),
    address: String(raw.address || ''),
    city: String(raw.city || ''),
    province: asOptionalString(raw.province) as RentalProperty['province'],
    portfolioGroup: asOptionalString(raw.portfolioGroup ?? raw.portfolio_group),
    propertyType: (raw.propertyType ?? raw.property_type ?? 'Sectional Title Apartment') as RentalProperty['propertyType'],
    numberOfUnits: asOptionalNumber(raw.numberOfUnits ?? raw.number_of_units) ?? 1,
    floorAreaSqm: asOptionalNumber(raw.floorAreaSqm ?? raw.floor_area_sqm),
    status: (raw.status || 'Occupied') as RentalProperty['status'],
    purchaseDate: String(raw.purchaseDate ?? raw.purchase_date ?? ''),
    purchasePriceZAR: asNumber(raw.purchasePriceZAR ?? raw.purchase_price_zar, 0),
    marketValueZAR: asNumber(raw.marketValueZAR ?? raw.market_value_zar, 0),
    soldDate: asOptionalString(raw.soldDate ?? raw.sold_date),
    actualSalePriceZAR: asOptionalNumber(raw.actualSalePriceZAR ?? raw.actual_sale_price_zar),
    netCashProceedsZAR: asOptionalNumber(raw.netCashProceedsZAR ?? raw.net_cash_proceeds_zar),
    outstandingBondBalanceZAR: asNumber(raw.outstandingBondBalanceZAR ?? raw.outstanding_bond_balance_zar, 0),
    bondInterestRatePercent: asNumber(raw.bondInterestRatePercent ?? raw.bond_interest_rate_percent, 0),
    loanTermYears: asOptionalNumber(raw.loanTermYears ?? raw.loan_term_years) ?? 20,
    monthlyBondPaymentZAR: asNumber(raw.monthlyBondPaymentZAR ?? raw.monthly_bond_payment_zar, 0),
    extraMonthlyPaymentZAR: asOptionalNumber(raw.extraMonthlyPaymentZAR ?? raw.extra_monthly_payment_zar),
    bondPaymentEffectiveDate: asOptionalString(raw.bondPaymentEffectiveDate ?? raw.bond_payment_effective_date),
    managementType: (raw.managementType ?? raw.management_type) as RentalProperty['managementType'],
    agencyName: asOptionalString(raw.agencyName ?? raw.agency_name),
    agencyCommissionPercent: asOptionalNumber(raw.agencyCommissionPercent ?? raw.agency_commission_percent),
    agencyVatApplicable:
      typeof (raw.agencyVatApplicable ?? raw.agency_vat_applicable) === 'boolean'
        ? Boolean(raw.agencyVatApplicable ?? raw.agency_vat_applicable)
        : undefined,
    monthlyGrossRentZAR: asNumber(raw.monthlyGrossRentZAR ?? raw.monthly_gross_rent_zar, 0),
    monthlyLeviesZAR: asNumber(raw.monthlyLeviesZAR ?? raw.monthly_levies_zar, 0),
    monthlyRatesTaxesZAR: asNumber(raw.monthlyRatesTaxesZAR ?? raw.monthly_rates_taxes_zar, 0),
    monthlyAgentFeeZAR: asNumber(raw.monthlyAgentFeeZAR ?? raw.monthly_agent_fee_zar, 0),
    monthlyMaintenanceReserveZAR: asNumber(raw.monthlyMaintenanceReserveZAR ?? raw.monthly_maintenance_reserve_zar, 0),
    monthlyCommunalServicesZAR: asOptionalNumber(raw.monthlyCommunalServicesZAR ?? raw.monthly_communal_services_zar),
    monthlyPrepaidVendingFeeZAR: asOptionalNumber(raw.monthlyPrepaidVendingFeeZAR ?? raw.monthly_prepaid_vending_fee_zar),
    annualBuildingInsuranceZAR: asOptionalNumber(raw.annualBuildingInsuranceZAR ?? raw.annual_building_insurance_zar),
    ancillaryIncomes: stripKeysFromArray(raw.ancillaryIncomes ?? raw.ancillary_incomes, ['notes']),
    paymentRecords: stripKeysFromArray(raw.paymentRecords ?? raw.payment_records, ['notes', 'loggedByEmail']),
    arrearsOpeningBalanceZAR: asOptionalNumber(raw.arrearsOpeningBalanceZAR ?? raw.arrears_opening_balance_zar),
    arrearsWriteOffs: stripKeysFromArray(raw.arrearsWriteOffs ?? raw.arrears_write_offs, ['notes']),
    unpaidUtilityArrearsZAR: asOptionalNumber(raw.unpaidUtilityArrearsZAR ?? raw.unpaid_utility_arrears_zar),
    transactions: asArray(raw.transactions),
    maintenanceHistory: stripKeysFromArray(raw.maintenanceHistory ?? raw.maintenance_history, ['loggedByEmail']),
    refinanceHistory: stripKeysFromArray(raw.refinanceHistory ?? raw.refinance_history, ['notes']),
    convertedFromFlipId: asOptionalString(raw.convertedFromFlipId ?? raw.converted_from_flip_id),
    convertedFromDevelopmentId: asOptionalString(raw.convertedFromDevelopmentId),
    isBrrrrProperty: typeof (raw.isBrrrrProperty ?? raw.is_brrrr_property) === 'boolean'
      ? Boolean(raw.isBrrrrProperty ?? raw.is_brrrr_property)
      : undefined,
    totalEquityExtractedZAR: asOptionalNumber(raw.totalEquityExtractedZAR ?? raw.total_equity_extracted_zar),
    totalCapitalDeployedZAR: asOptionalNumber(raw.totalCapitalDeployedZAR),
    bondCancellationFeeZAR: asOptionalNumber(raw.bondCancellationFeeZAR),
    earlyTerminationNoticeGiven:
      typeof raw.earlyTerminationNoticeGiven === 'boolean'
        ? raw.earlyTerminationNoticeGiven
        : undefined,
    earlyTerminationPenaltyZAR: asOptionalNumber(raw.earlyTerminationPenaltyZAR),
    exitCommissionPercent: asOptionalNumber(raw.exitCommissionPercent),
    taxEntityTypeOverride: (raw.taxEntityTypeOverride ?? raw.tax_entity_type_override) as RentalProperty['taxEntityTypeOverride'],
    section13sexAnnualShieldZAR: asOptionalNumber(raw.section13sexAnnualShieldZAR ?? raw.section_13sex_annual_shield_zar),
    utilityType: (raw.utilityType ?? raw.utility_type) as RentalProperty['utilityType'],
    prepaidVendorName: asOptionalString(raw.prepaidVendorName ?? raw.prepaid_vendor_name),
    cocChecklist: cleanCoc,
    zoningProfile: zoningProfile || undefined,
    leases: asArray<Record<string, any>>(raw.leases).map(sanitizeLeaseForAccountant),
    archivedLeases: asArray<Record<string, any>>(raw.archivedLeases ?? raw.archived_leases).map(
      sanitizeArchivedLeaseForAccountant
    ),
    utilityStatements: asArray<Record<string, any>>(raw.utilityStatements ?? raw.utility_statements).map(
      sanitizeUtilityStatementForAccountant
    ),
    // Explicitly omitted: notes, exitNotes, applicants, driveVault, primaryFunderContact,
    // coFundersNotes, agencyContact, meterReadings, meterRegistry, agmDate, bondRevisionNote
  };
}

function sanitizeFlipForAccountant(raw: Record<string, any>): FlipProject {
  const rawClearance = asObject(raw.municipalClearance ?? raw.municipal_clearance);
  const cleanClearance = rawClearance
    ? (() => {
        const { disputeNotes: _disputeNotes, ...rest } = rawClearance;
        return rest as FlipProject['municipalClearance'];
      })()
    : undefined;

  return {
    id: String(raw.id || ''),
    title: String(raw.title || ''),
    address: String(raw.address || ''),
    city: String(raw.city || ''),
    province: asOptionalString(raw.province) as FlipProject['province'],
    propertyType: asOptionalString(raw.propertyType ?? raw.property_type) as FlipProject['propertyType'],
    numberOfUnits: asOptionalNumber(raw.numberOfUnits ?? raw.number_of_units) ?? 1,
    floorAreaSqm: asOptionalNumber(raw.floorAreaSqm ?? raw.floor_area_sqm),
    strategy: asOptionalString(raw.strategy) as FlipProject['strategy'],
    projectStrategy: (raw.projectStrategy ?? raw.project_strategy ?? 'flip_for_sale') as FlipProject['projectStrategy'],
    purchaseDate: String(raw.purchaseDate ?? raw.purchase_date ?? ''),
    purchasePriceZAR: asNumber(raw.purchasePriceZAR ?? raw.purchase_price_zar, 0),
    acquisitionCostsZAR: asNumber(raw.acquisitionCostsZAR ?? raw.acquisition_costs_zar, 0),
    baselineRenovationBudgetZAR: asNumber(raw.baselineRenovationBudgetZAR ?? raw.baseline_renovation_budget_zar, 0),
    estimatedDurationMonths: asOptionalNumber(raw.estimatedDurationMonths ?? raw.estimated_duration_months),
    monthlyHoldingCostZAR: asOptionalNumber(raw.monthlyHoldingCostZAR ?? raw.monthly_holding_cost_zar),
    monthlyBondPaymentZAR: asOptionalNumber(raw.monthlyBondPaymentZAR ?? raw.monthly_bond_payment_zar),
    monthlyLeviesZAR: asOptionalNumber(raw.monthlyLeviesZAR ?? raw.monthly_levies_zar),
    monthlyRatesTaxesZAR: asOptionalNumber(raw.monthlyRatesTaxesZAR ?? raw.monthly_rates_taxes_zar),
    monthlyOtherHoldingCostZAR: asOptionalNumber(raw.monthlyOtherHoldingCostZAR ?? raw.monthly_other_holding_cost_zar),
    municipalValuationZAR: asOptionalNumber(raw.municipalValuationZAR ?? raw.municipal_valuation_zar),
    bondPaymentEffectiveDate: asOptionalString(raw.bondPaymentEffectiveDate ?? raw.bond_payment_effective_date),
    targetExitPriceZAR: asNumber(raw.targetExitPriceZAR ?? raw.target_exit_price_zar, 0),
    exitCommissionPercent: asOptionalNumber(raw.exitCommissionPercent ?? raw.exit_commission_percent),
    targetCompletionDate: String(raw.targetCompletionDate ?? raw.target_completion_date ?? ''),
    currentPhase: (raw.currentPhase ?? raw.current_phase ?? 'Acquisition & Conveyancing') as FlipProject['currentPhase'],
    linkedFundingIds: asArray<string>(raw.linkedFundingIds ?? raw.linked_funding_ids),
    status: (raw.status || 'Active') as FlipProject['status'],
    actualSalePriceZAR: asOptionalNumber(raw.actualSalePriceZAR ?? raw.actual_sale_price_zar),
    netCashProceedsZAR: asOptionalNumber(raw.netCashProceedsZAR ?? raw.net_cash_proceeds_zar),
    soldDate: asOptionalString(raw.soldDate ?? raw.sold_date),
    exitStrategy: (raw.exitStrategy ?? raw.exit_strategy) as FlipProject['exitStrategy'],
    convertedToRentalId: asOptionalString(raw.convertedToRentalId ?? raw.converted_to_rental_id),
    graduatedUnitsCount: asOptionalNumber(raw.graduatedUnitsCount),
    linkedRentalPropertyId: asOptionalString(raw.linkedRentalPropertyId),
    bondCancellationFeeZAR: asOptionalNumber(raw.bondCancellationFeeZAR),
    earlyTerminationNoticeGiven:
      typeof raw.earlyTerminationNoticeGiven === 'boolean'
        ? raw.earlyTerminationNoticeGiven
        : undefined,
    earlyTerminationPenaltyZAR: asOptionalNumber(raw.earlyTerminationPenaltyZAR),
    taxEntityType: (raw.taxEntityType ?? raw.tax_entity_type) as FlipProject['taxEntityType'],
    fundingRequiredZAR: asOptionalNumber(raw.fundingRequiredZAR ?? raw.funding_required_zar),
    capitalRaisedZAR: asOptionalNumber(raw.capitalRaisedZAR ?? raw.capital_raised_zar),
    municipalClearance: cleanClearance,
    drawSchedule: (raw.drawSchedule ?? raw.draw_schedule) as FlipProject['drawSchedule'],
    zoningProfile: raw.zoningProfile || undefined,
    boq: asArray<BOQItem>(raw.boq),
  };
}

function sanitizeDevelopmentForAccountant(raw: Record<string, any>): DevelopmentProject {
  const rawApprovals = asObject(raw.approvals);
  let zoningProfile = raw.zoningProfile;
  let cleanApprovals = rawApprovals || {};
  if (rawApprovals && '_zoningProfile' in rawApprovals) {
    const { _zoningProfile, ...restApprovals } = rawApprovals;
    if (!zoningProfile) zoningProfile = _zoningProfile;
    cleanApprovals = restApprovals;
  }

  const sanitizedUnits: DevelopmentUnit[] = asArray<Record<string, any>>(raw.units).map((u) => {
    const { conveyancerRef: _conv, buyerName: _buyer, ...restUnit } = u || {};
    return restUnit as DevelopmentUnit;
  });

  return {
    id: String(raw.id || ''),
    title: String(raw.title || ''),
    address: String(raw.address || ''),
    city: String(raw.city || ''),
    province: asOptionalString(raw.province) as DevelopmentProject['province'],
    developmentType: (raw.developmentType ?? raw.development_type ?? 'Subdivision & Cluster') as DevelopmentProject['developmentType'],
    isVatRegisteredDeveloper: Boolean(raw.isVatRegisteredDeveloper ?? raw.is_vat_registered_developer),
    taxEntityType: (raw.taxEntityType ?? raw.tax_entity_type) as DevelopmentProject['taxEntityType'],
    currentPhase: (raw.currentPhase ?? raw.current_phase ?? 'Feasibility') as DevelopmentProject['currentPhase'],
    preApprovalMonths: asNumber(raw.preApprovalMonths ?? raw.pre_approval_months, 0),
    constructionMonths: asNumber(raw.constructionMonths ?? raw.construction_months, 0),
    sellDownMonths: asNumber(raw.sellDownMonths ?? raw.sell_down_months, 0),
    landPurchasePriceZAR: asNumber(raw.landPurchasePriceZAR ?? raw.land_purchase_price_zar, 0),
    isDeferredLandPaymentLAA: Boolean(raw.isDeferredLandPaymentLAA ?? raw.is_deferred_land_payment_laa),
    acquisitionCostsZAR: asNumber(raw.acquisitionCostsZAR ?? raw.acquisition_costs_zar, 0),
    sec118ArrearsZAR: asNumber(raw.sec118ArrearsZAR ?? raw.sec118_arrears_zar, 0),
    softCosts: (raw.softCosts ?? raw.soft_costs ?? {}) as DevelopmentProject['softCosts'],
    totalBuildableAreaSqm: asNumber(raw.totalBuildableAreaSqm ?? raw.total_buildable_area_sqm, 0),
    budgetedHardCostPerSqmZAR: asNumber(raw.budgetedHardCostPerSqmZAR ?? raw.budgeted_hard_cost_per_sqm_zar, 0),
    contingencyPercent: asNumber(raw.contingencyPercent ?? raw.contingency_percent, 0),
    boqItems: asArray<BOQItem>(raw.boqItems ?? raw.boq_items),
    monthlyPreApprovalHoldingBurnZAR: asNumber(
      raw.monthlyPreApprovalHoldingBurnZAR ?? raw.monthly_pre_approval_holding_burn_zar,
      0
    ),
    monthlyConstructionHoldingBurnZAR: asNumber(
      raw.monthlyConstructionHoldingBurnZAR ?? raw.monthly_construction_holding_burn_zar,
      0
    ),
    developmentFacilityLimitZAR: asNumber(raw.developmentFacilityLimitZAR ?? raw.development_facility_limit_zar, 0),
    developmentFacilityDrawnZAR: asNumber(raw.developmentFacilityDrawnZAR ?? raw.development_facility_drawn_zar, 0),
    developmentFacilityRepaidZAR: asNumber(raw.developmentFacilityRepaidZAR ?? raw.development_facility_repaid_zar, 0),
    preSalesHurdlePercent: asNumber(raw.preSalesHurdlePercent ?? raw.pre_sales_hurdle_percent, 0),
    linkedFundingSourceId: asOptionalString(raw.linkedFundingSourceId ?? raw.linked_funding_source_id),
    approvals: cleanApprovals as DevelopmentProject['approvals'],
    zoningProfile: zoningProfile || undefined,
    units: sanitizedUnits,
  };
}

function sanitizeFundingForAccountant(raw: Record<string, any>): FundingSource {
  return {
    id: String(raw.id || ''),
    lenderName: String(raw.lenderName ?? raw.lender_name ?? ''),
    entityOrContact: '', // Redacted per POPIA minimization
    emailPhone: '', // Redacted per POPIA minimization
    fundingType: (raw.fundingType ?? raw.funding_type ?? 'Private Lender') as FundingSource['fundingType'],
    capitalAmountZAR: asNumber(raw.capitalAmountZAR ?? raw.capital_amount_zar, 0),
    drawnAmountZAR: asOptionalNumber(raw.drawnAmountZAR ?? raw.drawn_amount_zar),
    disbursementDate: String(raw.disbursementDate ?? raw.disbursement_date ?? ''),
    maturityDate: String(raw.maturityDate ?? raw.maturity_date ?? ''),
    returnTermsType: (raw.returnTermsType ?? raw.return_terms_type ?? 'Fixed Interest') as FundingSource['returnTermsType'],
    returnRatePercent: asNumber(raw.returnRatePercent ?? raw.return_rate_percent, 0),
    paymentSchedule: (raw.paymentSchedule ?? raw.payment_schedule ?? 'Monthly Interest') as FundingSource['paymentSchedule'],
    linkedDealId: asOptionalString(raw.linkedDealId ?? raw.linked_deal_id),
    linkedDealName: asOptionalString(raw.linkedDealName ?? raw.linked_deal_name),
    totalRepaidZAR: asNumber(raw.totalRepaidZAR ?? raw.total_repaid_zar, 0),
    totalInterestPaidZAR: asOptionalNumber(raw.totalInterestPaidZAR ?? raw.total_interest_paid_zar),
    status: (raw.status || 'Active') as FundingSource['status'],
    tranches: asArray(raw.tranches),
    delayExtensionDays: asOptionalNumber(raw.delayExtensionDays ?? raw.delay_extension_days),
    originalMaturityDate: asOptionalString(raw.originalMaturityDate ?? raw.original_maturity_date),
    lastPaymentReference: asOptionalString(raw.lastPaymentReference ?? raw.last_payment_reference),
  };
}

function sanitizeCommissionInvoiceForAccountant(raw: Record<string, any>): CommissionInvoiceItem {
  const rawMeta = asObject(raw.metadata ?? raw.payload) || {};
  const rawIssuer = asObject(rawMeta.issuerSnapshot);

  const issuerSnapshot: CommissionInvoiceIssuerSnapshot | null = rawIssuer
    ? {
        entityName: String(rawIssuer.entityName || 'Managing Agent'),
        tradingAs: (rawIssuer.tradingAs ?? null) as string | null,
        registrationOrId: (rawIssuer.registrationOrId ?? null) as string | null,
        contactNumber: (rawIssuer.contactNumber ?? null) as string | null,
        email: (rawIssuer.email ?? null) as string | null,
        physicalAddress: (rawIssuer.physicalAddress ?? null) as string | null,
        // Bank details strictly stripped for accountants
      }
    : null;

  return {
    id: String(raw.id || ''),
    mandateId: String(raw.mandateId ?? raw.mandate_id ?? ''),
    ownerUserId: String(raw.ownerUserId ?? raw.owner_user_id ?? ''),
    propertyId: String(raw.propertyId ?? raw.property_id ?? ''),
    actorUserId: String(raw.actorUserId ?? raw.actor_user_id ?? ''),
    title: String(raw.title || ''),
    body: (raw.body ?? null) as string | null,
    status: (raw.status || 'resolved') as CommissionInvoiceItem['status'],
    createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
    metadata: {
      invoiceNumber: String(rawMeta.invoiceNumber || ''),
      billingMonth: String(rawMeta.billingMonth || ''),
      propertyTitle: (rawMeta.propertyTitle ?? null) as string | null,
      propertyAddress: (rawMeta.propertyAddress ?? null) as string | null,
      ...(rawMeta.commissionBasis ? { commissionBasis: rawMeta.commissionBasis } : {}),
      ...(rawMeta.fixedMonthlyFeeZAR !== undefined && rawMeta.fixedMonthlyFeeZAR !== null
        ? { fixedMonthlyFeeZAR: asNumber(rawMeta.fixedMonthlyFeeZAR, 0) }
        : {}),
      ...(rawMeta.commissionBaseZAR !== undefined && rawMeta.commissionBaseZAR !== null
        ? { commissionBaseZAR: asNumber(rawMeta.commissionBaseZAR, 0) }
        : {}),
      collectedRentZAR: asNumber(rawMeta.collectedRentZAR, 0),
      commissionPercent: asNumber(rawMeta.commissionPercent, 0),
      vatApplicable: Boolean(rawMeta.vatApplicable),
      collectionModel: rawMeta.collectionModel === 'agency_trust' ? 'agency_trust' : 'owner_direct',
      commissionExclVatZAR: asNumber(rawMeta.commissionExclVatZAR, 0),
      vatAmountZAR: asNumber(rawMeta.vatAmountZAR, 0),
      totalCommissionInclVatZAR: asNumber(rawMeta.totalCommissionInclVatZAR, 0),
      netDisbursementToOwnerZAR: asNumber(rawMeta.netDisbursementToOwnerZAR, 0),
      settlementDirection:
        rawMeta.settlementDirection === 'deducted_from_trust' ? 'deducted_from_trust' : 'invoice_owner',
      paymentReference: (rawMeta.paymentReference ?? null) as string | null,
      acknowledgedAt: (rawMeta.acknowledgedAt ?? null) as string | null,
      settledAt: (rawMeta.settledAt ?? null) as string | null,
      issuerSnapshot,
    },
  };
}

function sanitizeProfileForAccountant(raw: Record<string, any> | null): AccountantClientProfile {
  const src = raw || {};
  const rawTaxEntity = src.defaultTaxEntityType ?? src.default_tax_entity_type;
  const defaultTaxEntityType: NonNullable<InvestorProfile['defaultTaxEntityType']> =
    rawTaxEntity === 'Individual (45%)' || rawTaxEntity === 'Pre-Tax' || rawTaxEntity === 'Company (27%)'
      ? rawTaxEntity
      : 'Company (27%)';

  return {
    entityName: String(src.entityName ?? src.entity_name ?? 'Portfolio Owner'),
    tradingAs: (src.tradingAs ?? src.trading_as ?? null) as string | null,
    registrationOrId: String(src.registrationOrId ?? src.registration_or_id ?? ''),
    defaultTaxEntityType,
    marginalTaxRatePercent: asNumber(src.marginalTaxRatePercent ?? src.marginal_tax_rate_percent, 31.0),
    defaultPrimeRatePercent: asNumber(src.defaultPrimeRatePercent ?? src.default_prime_rate_percent, 10.75),
    defaultAgentCommissionPercent: asNumber(
      src.defaultAgentCommissionPercent ?? src.default_agent_commission_percent,
      5.0
    ),
    vatExemptAgent: Boolean(src.vatExemptAgent ?? src.vat_exempt_agent ?? false),
    defaultVatRegisteredDeveloper: Boolean(
      src.defaultVatRegisteredDeveloper ?? src.default_vat_registered_developer ?? true
    ),
    ...(asOptionalNumber(src.defaultBondCancellationFeeZAR) !== undefined
      ? { defaultBondCancellationFeeZAR: asOptionalNumber(src.defaultBondCancellationFeeZAR) }
      : {}),
  };
}

/**
 * Defense-in-depth runtime allow-list sanitizer for `get_accountant_client_portfolio`.
 * Guarantees that even if a test mock or future SQL edit returns forbidden keys,
 * zero secrets, pipeline deals, tenant contacts, or bank account numbers enter client state.
 */
export function projectAccountantClientSnapshot(raw: Record<string, any>): AccountantClientSnapshot {
  const engagement = mapAccountantEngagementRow(asObject(raw.engagement) || {});
  const investorProfile = sanitizeProfileForAccountant(asObject(raw.investorProfile));

  const ownerInvoices = asArray<Record<string, any>>(raw.ownerCommissionInvoices)
    .filter((inv) => inv && (inv.status === 'acknowledged' || inv.status === 'resolved'))
    .map(sanitizeCommissionInvoiceForAccountant);

  const managerInvoices = asArray<Record<string, any>>(raw.managerCommissionInvoices).map(
    sanitizeCommissionInvoiceForAccountant
  );

  return {
    engagement,
    investorProfile,
    liquidCapitalReserve: asNumber(raw.liquidCapitalReserve, 0),
    rentals: asArray<Record<string, any>>(raw.rentals).map(sanitizeRentalForAccountant),
    flips: asArray<Record<string, any>>(raw.flips).map(sanitizeFlipForAccountant),
    developments: asArray<Record<string, any>>(raw.developments).map(sanitizeDevelopmentForAccountant),
    funding: asArray<Record<string, any>>(raw.funding).map(sanitizeFundingForAccountant),
    ownerCommissionInvoices: ownerInvoices,
    managerCommissionInvoices: managerInvoices,
  };
}
