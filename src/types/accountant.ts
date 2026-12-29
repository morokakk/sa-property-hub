import type {
  DevelopmentProject,
  FlipProject,
  FundingSource,
  InvestorProfile,
  RentalProperty,
} from '@/types';
import type { CommissionInvoiceItem } from '@/types/mandates';

export type AccountantEngagementStatus = 'pending' | 'active' | 'expired' | 'revoked';

export type AccountantActivityKind = 'query' | 'export_audit' | 'engagement_audit';

export type AccountantQueryStatus = 'needs_owner' | 'owner_replied' | 'cleared' | 'logged';

export type AccountantEntityType =
  | 'portfolio'
  | 'rental'
  | 'flip'
  | 'development'
  | 'funding'
  | 'commission_invoice'
  | 'tax';

export interface AccountantEngagement {
  id: string;
  ownerUserId: string;
  accountantUserId: string | null;
  accountantEmail: string;
  firmLabel: string | null;
  status: AccountantEngagementStatus;
  allowExports: boolean;
  expiresAt: string | null; // YYYY-MM-DD or null (ongoing until revoked)
  revokedAt: string | null;
  inviteToken?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IncomingAccountantEngagement extends AccountantEngagement {
  ownerEntityName: string;
  ownerTaxEntityType: string;
  openQueryCount: number;
  repliedQueryCount: number;
}

export interface PublicAccountantInvitePreview {
  engagementId: string;
  status: AccountantEngagementStatus;
  ownerEntityName: string;
  firmLabel: string | null;
  allowExports: boolean;
  expiresAt: string | null;
  maskedAccountantEmail: string;
}

export interface AccountantActivityItem {
  id: string;
  engagementId: string;
  ownerUserId: string;
  actorUserId: string;
  kind: AccountantActivityKind;
  entityType: AccountantEntityType | null;
  entityId: string | null;
  entityLabel: string | null;
  taxYear: string | null;
  title: string;
  body: string | null;
  ownerReply: string | null;
  ownerRepliedAt: string | null;
  clearedAt: string | null;
  status: AccountantQueryStatus;
  payload: Record<string, unknown>;
  createdAt: string;
}

/**
 * Redacted InvestorProfile slice exposed to an active Accountant.
 * Preserves `registrationOrId` (for ITR12/ITR14 header) and tax defaults.
 * Strictly strips BYOK/ai_settings, banking details, contact details, logo, bio, and analyzer drafts.
 */
export interface AccountantClientProfile {
  entityName: string;
  tradingAs?: string | null;
  registrationOrId: string;
  defaultTaxEntityType: NonNullable<InvestorProfile['defaultTaxEntityType']>;
  marginalTaxRatePercent: number;
  defaultPrimeRatePercent: number;
  defaultAgentCommissionPercent: number;
  vatExemptAgent: boolean;
  defaultVatRegisteredDeveloper: boolean;
  defaultBondCancellationFeeZAR?: number;
}

/**
 * Complete read-only, POPIA-minimized financial snapshot returned by
 * `public.get_accountant_client_portfolio(p_engagement_id)`.
 * Intentionally omits `opportunities`, `tasks`, `suppliers`, and all redacted PII/secrets.
 */
export interface AccountantClientSnapshot {
  engagement: AccountantEngagement;
  investorProfile: AccountantClientProfile;
  liquidCapitalReserve: number;
  rentals: RentalProperty[];
  flips: FlipProject[];
  developments: DevelopmentProject[];
  funding: FundingSource[];
  ownerCommissionInvoices: CommissionInvoiceItem[];
  managerCommissionInvoices: CommissionInvoiceItem[];
}

export interface CreateAccountantEngagementInput {
  accountantEmail: string;
  firmLabel?: string;
  allowExports?: boolean;
  expiresAt?: string | null;
  appOrigin?: string;
}

export interface UpdateAccountantEngagementInput {
  engagementId: string;
  allowExports?: boolean;
  firmLabel?: string | null;
  expiresAt?: string | null;
  revoke?: boolean;
}

export interface CreateAccountantQueryInput {
  engagementId: string;
  entityType: AccountantEntityType;
  entityId?: string | null;
  entityLabel?: string | null;
  taxYear?: string | null;
  title: string;
  body: string;
  notifyOwnerByEmail?: boolean;
  appOrigin?: string;
  accessToken?: string;
}

export interface LogAccountantExportInput {
  engagementId: string;
  exportType: string;
  taxYear?: string | null;
  entityFilter?: string | null;
  accessToken?: string;
}
