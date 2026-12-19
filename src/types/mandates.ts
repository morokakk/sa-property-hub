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
  propertyTitle?: string;
  propertyCity?: string;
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

export interface BulkCreatePropertyMandatesInput {
  propertyIds: string[];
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

export interface BulkCreatePropertyMandatesResult {
  success: boolean;
  createdMandates: PropertyMandate[];
  skippedPropertyIds: string[];
  skippedPropertyNames: string[];
  missingPropertyIds?: string[];
  failedCount: number;
  emailSent?: boolean;
  emailError?: string;
  needsCloudSync?: boolean;
  error?: string;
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

export type ManagerEscalationCategory =
  | 'maintenance_approval'
  | 'arrears_escalation'
  | 'lease_renewal'
  | 'municipal_dispute'
  | 'general';

export interface StatementIssuerBankDetails {
  bankName?: string | null;
  accountHolder?: string | null;
  accountNumber?: string | null;
  accountType?: string | null;
  branchCode?: string | null;
  swiftCode?: string | null;
  remittanceInstructions?: string | null;
}

/**
 * Resolved by `get_public_tenant_statement()` for the public `/statement/[lease_id]` portal.
 * `agency_trust` => Managing Agency is the payee (owner banking details are never exposed).
 * `owner_direct` => Owner is the payee (legacy behaviour).
 */
export interface StatementIssuerInfo {
  mode: MandateCollectionModel;
  issuerName: string;
  issuerTradingAs?: string | null;
  issuerEmail?: string | null;
  issuerPhone?: string | null;
  issuerAddress?: string | null;
  issuerWebsite?: string | null;
  issuerLogoBase64?: string | null;
  issuerBankDetails?: StatementIssuerBankDetails;
  onBehalfOfOwnerName?: string | null;
}

/** Owner-facing activity / escalation feed item (`mandate_activity_and_notifications`). */
export interface MandateNotificationItem {
  id: string;
  mandateId: string;
  propertyId: string;
  actorUserId: string;
  kind: MandateActivityKind;
  category: ManagerEscalationCategory | string;
  title: string;
  body: string | null;
  status: MandateActivityStatus;
  estimatedCostZAR?: number | null;
  managerEmail?: string | null;
  createdAt: string;
}

export interface ManagerMaintenanceInput {
  propertyId: string;
  mandateId?: string;
  issueDescription: string;
  category?: 'Plumbing' | 'Electrical' | 'Appliance' | 'Structural' | 'General Wear';
  contractorName?: string;
  costZAR?: number;
  status?: 'Open' | 'In Progress' | 'Resolved';
  invoiceRef?: string;
  dateLogged?: string;
  accessToken?: string;
}

export interface ManagerMeterReadingInput {
  propertyId: string;
  mandateId?: string;
  utilityType: 'electricity' | 'water';
  readingValue: number;
  date?: string;
  previousReadingValue?: number;
  consumption?: number;
  meterNumber?: string;
  readingType?: 'Actual' | 'Estimated';
  photoUrl?: string;
  notes?: string;
  accessToken?: string;
}

export interface ManagerPaymentInput {
  propertyId: string;
  mandateId?: string;
  leaseId: string;
  amountReceivedZAR: number;
  periodMonth?: string;
  paymentDate?: string;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
  allocations?: Array<{ periodMonth: string; amountZAR: number }>;
  accessToken?: string;
}

export interface CreateOwnerEscalationInput {
  mandateId: string;
  propertyId: string;
  category: ManagerEscalationCategory;
  title: string;
  message: string;
  estimatedCostZAR?: number;
  appOrigin?: string;
  accessToken?: string;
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

export interface CommissionInvoiceIssuerSnapshot {
  entityName: string;
  tradingAs?: string | null;
  registrationOrId?: string | null;
  contactNumber?: string | null;
  email?: string | null;
  physicalAddress?: string | null;
  bankName?: string | null;
  accountHolder?: string | null;
  accountNumber?: string | null;
  accountType?: string | null;
  branchCode?: string | null;
  swiftCode?: string | null;
  remittanceInstructions?: string | null;
}

export interface CommissionInvoiceMetadata {
  invoiceNumber: string;
  billingMonth: string; // YYYY-MM
  propertyTitle?: string | null;
  propertyAddress?: string | null;
  commissionBasis?: MandateCommissionBasis;
  fixedMonthlyFeeZAR?: number | null;
  commissionBaseZAR?: number;
  collectedRentZAR: number;
  commissionPercent: number;
  vatApplicable: boolean;
  collectionModel: MandateCollectionModel;
  commissionExclVatZAR: number;
  vatAmountZAR: number;
  totalCommissionInclVatZAR: number;
  netDisbursementToOwnerZAR: number;
  settlementDirection: 'deducted_from_trust' | 'invoice_owner';
  managerEmail?: string | null;
  notes?: string | null;
  paymentReference?: string | null;
  acknowledgedAt?: string | null;
  settledAt?: string | null;
  issuerSnapshot?: CommissionInvoiceIssuerSnapshot | null;
}

export interface CommissionInvoiceItem {
  id: string;
  mandateId: string;
  ownerUserId: string;
  propertyId: string;
  actorUserId: string;
  title: string;
  body: string | null;
  status: MandateActivityStatus; // 'open' | 'acknowledged' | 'resolved'
  metadata: CommissionInvoiceMetadata;
  createdAt: string;
}

export interface CreateCommissionInvoiceInput {
  propertyId: string;
  mandateId?: string;
  billingMonth: string; // YYYY-MM
  notes?: string;
  accessToken?: string;
}

export interface UpdateCommissionInvoiceStatusInput {
  invoiceId: string;
  status: 'acknowledged' | 'resolved';
  paymentReference?: string;
  accessToken?: string;
}

export interface BulkCommissionInvoiceTarget {
  propertyId: string;
  mandateId?: string;
}

export interface BulkCreateCommissionInvoicesInput {
  propertyIds?: string[];
  targets?: BulkCommissionInvoiceTarget[];
  billingMonth: string; // YYYY-MM
  notes?: string;
  accessToken?: string;
}

export interface BulkCreateCommissionInvoicesResult {
  success: boolean;
  createdInvoices: CommissionInvoiceItem[];
  skippedPropertyIds: string[];
  skippedMandateIds?: string[];
  failedItems: Array<{ propertyId: string; mandateId?: string; error: string }>;
  error?: string;
}
