import type {
  AncillaryIncome,
  ArchivedLease,
  ArrearsWriteOff,
  ComplianceCertificates,
  Lease,
  MaintenanceLog,
  MeterReading,
  PropertyMeter,
  RentalApplicant,
  TenantPaymentRecord,
  ZoningProfile,
} from '@/types';
import type {
  ManagedDriveVault,
  ManagedRentalProperty,
  ManagedUtilityStatement,
  MandateAccessLevel,
  MandateCollectionModel,
  MandateCommissionBasis,
  MandateStatus,
  PropertyMandate,
  StatementIssuerProfile,
} from '@/types/mandates';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Dynamically maps past-due `'active'` mandates to `'expired'` on read so the UI
 * and renewal flows never treat an elapsed mandate as active without needing a cron job.
 */
export function resolveEffectiveMandateStatus(
  status: MandateStatus,
  expiresAt: string,
  todayIso: string = getTodayIsoDate()
): MandateStatus {
  if (status === 'active' && typeof expiresAt === 'string' && ISO_DATE_RE.test(expiresAt) && expiresAt < todayIso) {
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

/** Maps a database `property_mandates` row (snake_case or camelCase) into a domain `PropertyMandate`. */
export function mapMandateRow(
  row: Record<string, any>,
  todayIso: string = getTodayIsoDate()
): PropertyMandate {
  const rawStatus = (row.status || 'pending') as MandateStatus;
  const expiresAt = String(row.expires_at ?? row.expiresAt ?? '');
  const effectiveStatus = resolveEffectiveMandateStatus(rawStatus, expiresAt, todayIso);

  const fixedFeeRaw = row.fixed_monthly_fee_zar ?? row.fixedMonthlyFeeZAR;
  const fixedMonthlyFeeZAR =
    fixedFeeRaw === null || fixedFeeRaw === undefined || fixedFeeRaw === ''
      ? null
      : asNumber(fixedFeeRaw, 0);

  return {
    id: String(row.id || ''),
    ownerUserId: String(row.owner_user_id ?? row.ownerUserId ?? ''),
    propertyId: String(row.property_id ?? row.propertyId ?? ''),
    managerUserId: (row.manager_user_id ?? row.managerUserId ?? null) as string | null,
    managerEmail: String(row.manager_email ?? row.managerEmail ?? '').trim().toLowerCase(),
    accessLevel: (row.access_level ?? row.accessLevel ?? 'ops_manager') as MandateAccessLevel,
    status: effectiveStatus,
    collectionModel: (row.collection_model ?? row.collectionModel ?? 'owner_direct') as MandateCollectionModel,
    commissionBasis: (row.commission_basis ?? row.commissionBasis ?? 'collected_rent') as MandateCommissionBasis,
    commissionPercent: asNumber(row.commission_percent ?? row.commissionPercent, 8),
    fixedMonthlyFeeZAR,
    vatApplicable: Boolean(row.vat_applicable ?? row.vatApplicable ?? true),
    startsAt: String(row.starts_at ?? row.startsAt ?? ''),
    expiresAt,
    revokedAt: (row.revoked_at ?? row.revokedAt ?? null) as string | null,
    inviteToken: (row.invite_token ?? row.inviteToken ?? null) as string | null,
    propertyTitle: asOptionalString(row.property_title ?? row.propertyTitle),
    propertyCity: asOptionalString(row.property_city ?? row.propertyCity),
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? ''),
  };
}

function sanitizeUtilityStatements(
  rawStatements: unknown,
  accessLevel: MandateAccessLevel
): ManagedUtilityStatement[] {
  const list = asArray<Record<string, any>>(rawStatements);
  return list.map((stmt) => {
    const {
      rawText: _rawText,
      municipalValuationZAR: _municipalValuationZAR,
      ...base
    } = stmt || {};

    if (accessLevel === 'full_agent') {
      return base as ManagedUtilityStatement;
    }

    // ops_manager: also strip landlord rates & owner disbursement/commission lines
    const {
      propertyRatesZAR: _rates,
      bodyCorporateLeviesZAR: _levies,
      agencyCommissionZAR: _comm,
      agencyCommissionVatZAR: _commVat,
      netDisbursementZAR: _netDisb,
      ...opsOnly
    } = base;
    return opsOnly as ManagedUtilityStatement;
  });
}

function sanitizeDriveVault(rawVault: unknown): ManagedDriveVault | null {
  if (!rawVault || typeof rawVault !== 'object') return null;
  const vault = rawVault as Record<string, unknown>;
  const ratesBillUrl = asOptionalString(vault.ratesBillUrl);
  return ratesBillUrl ? { ratesBillUrl } : null;
}

function sanitizeIssuerProfile(
  rawIssuer: Partial<StatementIssuerProfile> | Record<string, any> | null | undefined,
  collectionModel: MandateCollectionModel
): StatementIssuerProfile {
  const src = (rawIssuer || {}) as Record<string, any>;
  return {
    collectionModel: (src.collectionModel || collectionModel) as MandateCollectionModel,
    entityName: String(src.entityName || (collectionModel === 'agency_trust' ? 'Managing Agent' : 'Property Owner')),
    tradingAs: (src.tradingAs ?? null) as string | null,
    contactNumber: (src.contactNumber ?? null) as string | null,
    email: (src.email ?? null) as string | null,
    website: (src.website ?? null) as string | null,
    physicalAddress: (src.physicalAddress ?? null) as string | null,
    logoBase64: (src.logoBase64 ?? null) as string | null,
    bankName: (src.bankName ?? null) as string | null,
    accountHolder: (src.accountHolder ?? null) as string | null,
    accountNumber: (src.accountNumber ?? null) as string | null,
    accountType: (src.accountType ?? null) as string | null,
    branchCode: (src.branchCode ?? null) as string | null,
    swiftCode: (src.swiftCode ?? null) as string | null,
    remittanceInstructions: (src.remittanceInstructions ?? null) as string | null,
    attributionLabel: String(src.attributionLabel || ''),
  };
}

/**
 * Defense-in-depth runtime allow-list sanitizer for delegated rental properties.
 * Explicitly constructs a `ManagedRentalProperty` from allow-listed operational fields,
 * guaranteeing that all 35+ owner-private wealth, bond, tax, BRRRR, exit, funder,
 * `transactions`, `notes`, and private `driveVault` fields can never leak to a manager.
 */
export function projectManagedRentalProperty(
  rawRow: Record<string, any>,
  mandate: PropertyMandate,
  statementIssuerProfile: StatementIssuerProfile
): ManagedRentalProperty {
  const statusRaw = String(rawRow.status || 'Occupied');
  const status: ManagedRentalProperty['status'] =
    statusRaw === 'Vacant' || statusRaw === 'Notice Given' || statusRaw === 'Partially Vacant'
      ? statusRaw
      : 'Occupied';

  const projected: ManagedRentalProperty = {
    id: String(rawRow.id || ''),
    title: String(rawRow.title || ''),
    address: String(rawRow.address || ''),
    city: String(rawRow.city || ''),
    province: asOptionalString(rawRow.province),
    propertyType: String(rawRow.propertyType ?? rawRow.property_type ?? 'Sectional Title Apartment'),
    numberOfUnits: asOptionalNumber(rawRow.numberOfUnits ?? rawRow.number_of_units),
    floorAreaSqm: asOptionalNumber(rawRow.floorAreaSqm ?? rawRow.floor_area_sqm),
    agmDate: asOptionalString(rawRow.agmDate ?? rawRow.agm_date),
    leases: asArray<Lease>(rawRow.leases),
    archivedLeases: asArray<ArchivedLease>(rawRow.archivedLeases ?? rawRow.archived_leases),
    applicants: asArray<RentalApplicant>(rawRow.applicants),
    managementType: (rawRow.managementType ?? rawRow.management_type) as
      | 'Self-Managed'
      | 'Agency'
      | undefined,
    agencyName: asOptionalString(rawRow.agencyName ?? rawRow.agency_name),
    agencyContact: asOptionalString(rawRow.agencyContact ?? rawRow.agency_contact),
    monthlyGrossRentZAR: asNumber(rawRow.monthlyGrossRentZAR ?? rawRow.monthly_gross_rent_zar, 0),
    paymentRecords: asArray<TenantPaymentRecord>(rawRow.paymentRecords ?? rawRow.payment_records),
    arrearsWriteOffs: asArray<ArrearsWriteOff>(rawRow.arrearsWriteOffs ?? rawRow.arrears_write_offs),
    arrearsOpeningBalanceZAR: asNumber(
      rawRow.arrearsOpeningBalanceZAR ?? rawRow.arrears_opening_balance_zar,
      0
    ),
    unpaidUtilityArrearsZAR: asNumber(
      rawRow.unpaidUtilityArrearsZAR ?? rawRow.unpaid_utility_arrears_zar,
      0
    ),
    maintenanceHistory: asArray<MaintenanceLog>(
      rawRow.maintenanceHistory ?? rawRow.maintenance_history
    ),
    status,
    cocChecklist: (rawRow.cocChecklist ?? rawRow.coc_checklist ?? undefined) as
      | ComplianceCertificates
      | undefined,
    zoningProfile: (rawRow.zoningProfile ?? rawRow.zoning_profile ?? undefined) as
      | ZoningProfile
      | undefined,
    utilityStatements: sanitizeUtilityStatements(
      rawRow.utilityStatements ?? rawRow.utility_statements,
      mandate.accessLevel
    ),
    meterReadings: asArray<MeterReading>(rawRow.meterReadings ?? rawRow.meter_readings),
    meterRegistry: asArray<PropertyMeter>(rawRow.meterRegistry ?? rawRow.meter_registry),
    utilityType: (rawRow.utilityType ?? rawRow.utility_type ?? undefined) as
      | 'postpaid'
      | 'prepaid_submeter'
      | 'hybrid'
      | undefined,
    prepaidVendorName: asOptionalString(rawRow.prepaidVendorName ?? rawRow.prepaid_vendor_name),
    driveVault: sanitizeDriveVault(rawRow.driveVault ?? rawRow.drive_vault),
    updatedAt: asOptionalString(rawRow.updatedAt ?? rawRow.updated_at),
    mandate,
    statementIssuerProfile: sanitizeIssuerProfile(statementIssuerProfile, mandate.collectionModel),
  };

  if (mandate.accessLevel === 'full_agent') {
    projected.monthlyLeviesZAR = asOptionalNumber(
      rawRow.monthlyLeviesZAR ?? rawRow.monthly_levies_zar
    );
    projected.monthlyRatesTaxesZAR = asOptionalNumber(
      rawRow.monthlyRatesTaxesZAR ?? rawRow.monthly_rates_taxes_zar
    );
    projected.annualBuildingInsuranceZAR = asOptionalNumber(
      rawRow.annualBuildingInsuranceZAR ?? rawRow.annual_building_insurance_zar
    );
    projected.agencyCommissionPercent = asOptionalNumber(
      rawRow.agencyCommissionPercent ?? rawRow.agency_commission_percent
    );
    const vatFlag = rawRow.agencyVatApplicable ?? rawRow.agency_vat_applicable;
    if (typeof vatFlag === 'boolean') {
      projected.agencyVatApplicable = vatFlag;
    }
    projected.monthlyAgentFeeZAR = asOptionalNumber(
      rawRow.monthlyAgentFeeZAR ?? rawRow.monthly_agent_fee_zar
    );
    projected.monthlyMaintenanceReserveZAR = asOptionalNumber(
      rawRow.monthlyMaintenanceReserveZAR ?? rawRow.monthly_maintenance_reserve_zar
    );
    projected.monthlyCommunalServicesZAR = asOptionalNumber(
      rawRow.monthlyCommunalServicesZAR ?? rawRow.monthly_communal_services_zar
    );
    projected.monthlyPrepaidVendingFeeZAR = asOptionalNumber(
      rawRow.monthlyPrepaidVendingFeeZAR ?? rawRow.monthly_prepaid_vending_fee_zar
    );
    projected.ancillaryIncomes = asArray<AncillaryIncome>(
      rawRow.ancillaryIncomes ?? rawRow.ancillary_incomes
    );
  }

  return projected;
}
