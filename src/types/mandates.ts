import type {
  AncillaryIncome,
  ArchivedLease,
  ArrearsWriteOff,
  ComplianceCertificates,
  Lease,
  MaintenanceLog,
  MeterReading,
  PropertyMeter,
  PropertyType,
  RentalApplicant,
  TenantPaymentRecord,
  UtilityStatement,
  ZoningProfile,
} from '@/types';

export type MandateAccessLevel = 'ops_manager' | 'full_agent';
export type MandateStatus = 'pending' | 'active' | 'expired' | 'revoked';
export type MandateCollectionModel = 'owner_direct' | 'agency_trust';
export type MandateCommissionBasis = 'collected_rent' | 'contractual_rent' | 'fixed_fee';

export type MandateActivityKind = 'audit' | 'owner_alert' | 'commission_invoice';
export type MandateActivityStatus = 'open' | 'acknowledged' | 'resolved';

export interface PropertyMandate {
  id: string;
  ownerUserId: string;
  propertyId: string;
  managerUserId: string | null;
  managerEmail: string;
  accessLevel: MandateAccessLevel;
  status: MandateStatus;
  collectionModel: MandateCollectionModel;
  commissionBasis: MandateCommissionBasis;
  commissionPercent: number;
  fixedMonthlyFeeZAR: number | null;
  vatApplicable: boolean;
  startsAt: string; // YYYY-MM-DD
  expiresAt: string; // YYYY-MM-DD
  revokedAt: string | null;
  inviteToken?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePropertyMandateInput {
  propertyId: string;
  managerEmail: string;
  accessLevel: MandateAccessLevel;
  collectionModel?: MandateCollectionModel;
  commissionBasis?: MandateCommissionBasis;
  commissionPercent?: number;
  fixedMonthlyFeeZAR?: number | null;
  vatApplicable?: boolean;
  startsAt?: string;
  expiresAt: string;
  appOrigin?: string;
}

export interface PublicMandateInvitePreview {
  mandateId: string;
  status: MandateStatus;
  ownerEntityName: string;
  propertyTitle: string;
  propertyCity: string;
  accessLevel: MandateAccessLevel;
  collectionModel: MandateCollectionModel;
  commissionBasis: MandateCommissionBasis;
  commissionPercent: number;
  fixedMonthlyFeeZAR: number | null;
  vatApplicable: boolean;
  expiresAt: string; // YYYY-MM-DD
  maskedManagerEmail: string;
}

export interface UpdatePropertyMandateInput {
  revoke?: boolean;
  status?: MandateStatus;
  accessLevel?: MandateAccessLevel;
  collectionModel?: MandateCollectionModel;
  commissionBasis?: MandateCommissionBasis;
  commissionPercent?: number;
  fixedMonthlyFeeZAR?: number | null;
  vatApplicable?: boolean;
  expiresAt?: string;
}

export interface UpdatePropertyMandateAccessLevelInput {
  mandateId: string;
  accessLevel: MandateAccessLevel;
  accessToken?: string;
}

export interface MandateActivityNotification {
  id: string;
  mandateId: string;
  ownerUserId: string;
  propertyId: string;
  actorUserId: string;
  kind: MandateActivityKind;
  category: string;
  title: string;
  body: string | null;
  payload: Record<string, unknown>;
  status: MandateActivityStatus;
  createdAt: string;
}

/**
 * Resolved payee / letterhead identity for Tenant Statements, Emails, WhatsApp & Portal.
 * Computed server-side inside `get_managed_properties()` based on `mandate.collectionModel`.
 */
export interface StatementIssuerProfile {
  collectionModel: MandateCollectionModel;
  entityName: string;
  tradingAs?: string | null;
  contactNumber?: string | null;
  email?: string | null;
  website?: string | null;
  physicalAddress?: string | null;
  logoBase64?: string | null;
  bankName?: string | null;
  accountHolder?: string | null;
  accountNumber?: string | null;
  accountType?: string | null;
  branchCode?: string | null;
  swiftCode?: string | null;
  remittanceInstructions?: string | null;
  attributionLabel: string;
}

/** Redacted Cloud Drive Vault: strictly omits masterFolderUrl, otpDocumentUrl, and titleDeedUrl. */
export interface ManagedDriveVault {
  ratesBillUrl?: string;
}

/** Redacted UtilityStatement: strips rawText and municipalValuationZAR (and owner disbursement lines for ops_manager). */
export type ManagedUtilityStatement = Omit<UtilityStatement, 'rawText' | 'municipalValuationZAR'>;

/**
 * Strictly allow-listed operational projection of a delegated RentalProperty.
 * Intentionally does NOT extend `RentalProperty` so TypeScript enforces server-side
 * redaction of all 35+ owner-private wealth, bond, tax, BRRRR, exit, and funder fields.
 */
export interface ManagedRentalProperty {
  id: string;
  title: string;
  address: string;
  city: string;
  province?: string;
  propertyType: PropertyType | string;
  numberOfUnits?: number;
  floorAreaSqm?: number;
  agmDate?: string;
  leases: Lease[];
  archivedLeases: ArchivedLease[];
  applicants: RentalApplicant[];
  managementType?: 'Self-Managed' | 'Agency';
  agencyName?: string;
  agencyContact?: string;
  monthlyGrossRentZAR: number;
  paymentRecords: TenantPaymentRecord[];
  arrearsWriteOffs: ArrearsWriteOff[];
  arrearsOpeningBalanceZAR: number;
  unpaidUtilityArrearsZAR: number;
  maintenanceHistory: MaintenanceLog[];
  status: 'Occupied' | 'Vacant' | 'Notice Given' | 'Partially Vacant';
  cocChecklist?: ComplianceCertificates;
  zoningProfile?: ZoningProfile;
  utilityStatements: ManagedUtilityStatement[];
  meterReadings: MeterReading[];
  meterRegistry: PropertyMeter[];
  utilityType?: 'postpaid' | 'prepaid_submeter' | 'hybrid';
  prepaidVendorName?: string;
  driveVault?: ManagedDriveVault | null;
  updatedAt?: string;

  // Role-gated fields: populated ONLY when mandate.accessLevel === 'full_agent'
  monthlyLeviesZAR?: number;
  monthlyRatesTaxesZAR?: number;
  annualBuildingInsuranceZAR?: number;
  agencyCommissionPercent?: number;
  agencyVatApplicable?: boolean;
  monthlyAgentFeeZAR?: number;
  monthlyMaintenanceReserveZAR?: number;
  monthlyCommunalServicesZAR?: number;
  monthlyPrepaidVendingFeeZAR?: number;
  ancillaryIncomes?: AncillaryIncome[];

  // Delegation metadata & resolved statement issuer
  mandate: PropertyMandate;
  statementIssuerProfile: StatementIssuerProfile;
}
