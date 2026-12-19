import type {
  CommissionInvoiceItem,
  ManagedRentalProperty,
  MandateCollectionModel,
  MandateCommissionBasis,
  PropertyMandate,
} from '@/types/mandates';

export const SA_VAT_RATE = 0.15;
export const MAX_BULK_COMMISSION_BATCH = 50;

export type CommissionSettlementDirection = 'deducted_from_trust' | 'invoice_owner';

export interface AgencyCommissionInput {
  collectedRentZAR: number;
  commissionPercent: number;
  vatApplicable: boolean;
  collectionModel: MandateCollectionModel;
  commissionBasis?: MandateCommissionBasis;
  contractualRentZAR?: number;
  fixedMonthlyFeeZAR?: number | null;
}

export interface AgencyCommissionResult {
  commissionBasis: MandateCommissionBasis;
  fixedMonthlyFeeZAR: number | null;
  commissionBaseZAR: number;
  collectedRentZAR: number;
  commissionPercent: number;
  vatApplicable: boolean;
  collectionModel: MandateCollectionModel;
  commissionExclVatZAR: number;
  vatAmountZAR: number;
  totalCommissionInclVatZAR: number;
  netDisbursementToOwnerZAR: number;
  settlementDirection: CommissionSettlementDirection;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clampNonNegative(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

function resolveCommissionBasis(basis?: MandateCommissionBasis | string | null): MandateCommissionBasis {
  if (basis === 'fixed_fee' || basis === 'contractual_rent') return basis;
  return 'collected_rent';
}

/**
 * Pure South African property management commission & VAT calculator (ZAR).
 * Uses standard 15% SA VAT (`SA_VAT_RATE = 0.15`) and 2-decimal ZAR rounding.
 * Matches server-side `public.manager_create_commission_invoice` across
 * `collected_rent`, `contractual_rent`, and `fixed_fee` mandates.
 */
export function calculateAgencyCommission(input: AgencyCommissionInput): AgencyCommissionResult {
  const commissionBasis = resolveCommissionBasis(input.commissionBasis);
  const collectedRentZAR = round2(clampNonNegative(input.collectedRentZAR));
  const commissionPercent = clampNonNegative(input.commissionPercent);
  const vatApplicable = Boolean(input.vatApplicable);
  const collectionModel: MandateCollectionModel =
    input.collectionModel === 'agency_trust' ? 'agency_trust' : 'owner_direct';

  let fixedMonthlyFeeZAR: number | null = null;
  let commissionBaseZAR = collectedRentZAR;
  let commissionExclVatZAR = 0;

  if (commissionBasis === 'fixed_fee') {
    fixedMonthlyFeeZAR = round2(clampNonNegative(Number(input.fixedMonthlyFeeZAR ?? 0)));
    commissionBaseZAR = fixedMonthlyFeeZAR;
    commissionExclVatZAR = fixedMonthlyFeeZAR;
  } else if (commissionBasis === 'contractual_rent') {
    commissionBaseZAR = round2(clampNonNegative(Number(input.contractualRentZAR ?? 0)));
    commissionExclVatZAR = round2(commissionBaseZAR * (commissionPercent / 100));
  } else {
    commissionBaseZAR = collectedRentZAR;
    commissionExclVatZAR = round2(collectedRentZAR * (commissionPercent / 100));
  }

  const vatAmountZAR = vatApplicable ? round2(commissionExclVatZAR * SA_VAT_RATE) : 0;
  const totalCommissionInclVatZAR = round2(commissionExclVatZAR + vatAmountZAR);
  const netDisbursementToOwnerZAR =
    collectionModel === 'agency_trust'
      ? round2(Math.max(0, collectedRentZAR - totalCommissionInclVatZAR))
      : collectedRentZAR;
  const settlementDirection: CommissionSettlementDirection =
    collectionModel === 'agency_trust' ? 'deducted_from_trust' : 'invoice_owner';

  return {
    commissionBasis,
    fixedMonthlyFeeZAR,
    commissionBaseZAR,
    collectedRentZAR,
    commissionPercent,
    vatApplicable,
    collectionModel,
    commissionExclVatZAR,
    vatAmountZAR,
    totalCommissionInclVatZAR,
    netDisbursementToOwnerZAR,
    settlementDirection,
  };
}

/**
 * Sums positive `monthlyRentZAR` across active (non-vacant) leases.
 * Falls back to `fallbackMonthlyGrossRentZAR` when no active lease sum is positive.
 * Matches server-side `public.manager_create_commission_invoice`.
 */
export function sumContractualRentForProperty(
  leases:
    | ReadonlyArray<{ monthlyRentZAR?: number | null; status?: string | null }>
    | null
    | undefined,
  fallbackMonthlyGrossRentZAR?: number | null
): number {
  let leaseTotal = 0;
  if (Array.isArray(leases)) {
    for (const lease of leases) {
      if (!lease) continue;
      if (String(lease.status || '').trim().toLowerCase() === 'vacant') continue;
      const rent = Number(lease.monthlyRentZAR);
      if (Number.isFinite(rent) && rent > 0) {
        leaseTotal += rent;
      }
    }
  }
  if (leaseTotal > 0) {
    return round2(leaseTotal);
  }
  return round2(clampNonNegative(Number(fallbackMonthlyGrossRentZAR ?? 0)));
}

/**
 * Sums positive `amountReceivedZAR` payment records whose `periodMonth` matches `billingMonth` (YYYY-MM).
 */
export function sumCollectedRentForPeriod(
  paymentRecords:
    | ReadonlyArray<{ periodMonth?: string | null; amountReceivedZAR?: number | null }>
    | null
    | undefined,
  billingMonth: string
): number {
  const target = typeof billingMonth === 'string' ? billingMonth.trim() : '';
  if (!target || !Array.isArray(paymentRecords) || paymentRecords.length === 0) return 0;

  let total = 0;
  for (const record of paymentRecords) {
    if (!record || record.periodMonth !== target) continue;
    const amt = Number(record.amountReceivedZAR);
    if (Number.isFinite(amt) && amt > 0) {
      total += amt;
    }
  }
  return round2(total);
}

/**
 * Builds a deterministic, human-readable commission invoice reference (e.g. `INV-202612-8957`).
 * Matches the server-side SQL formula in `public.manager_create_commission_invoice`.
 */
export function buildCommissionInvoiceNumber(propertyId: string, billingMonth: string): string {
  const ym = (billingMonth || '').replace(/[^0-9]/g, '').slice(0, 6) || '000000';
  const cleanedProp = (propertyId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = (cleanedProp.slice(-4) || 'PROP').padStart(4, '0');
  return `INV-${ym}-${suffix}`;
}

export type BulkCommissionRowEligibility =
  | 'eligible'
  | 'already_invoiced'
  | 'zero_rent'
  | 'zero_commission';

export interface BulkCommissionPreviewRow {
  propertyId: string;
  propertyTitle: string;
  propertyCity: string;
  ownerUserId: string;
  ownerLabel: string;
  mandateId: string;
  collectionModel: MandateCollectionModel;
  commissionBasis: MandateCommissionBasis;
  fixedMonthlyFeeZAR: number | null;
  commissionBaseZAR: number;
  commissionPercent: number;
  vatApplicable: boolean;
  collectedRentZAR: number;
  commissionExclVatZAR: number;
  vatAmountZAR: number;
  totalCommissionInclVatZAR: number;
  netDisbursementToOwnerZAR: number;
  settlementDirection: CommissionSettlementDirection;
  eligibility: BulkCommissionRowEligibility;
  existingInvoice: CommissionInvoiceItem | null;
  existingInvoiceNumber: string | null;
}

export interface BulkCommissionBatchSummary {
  selectedCount: number;
  eligibleCount: number;
  totalCollectedRentZAR: number;
  totalCommissionExclVatZAR: number;
  totalVatZAR: number;
  totalCommissionInclVatZAR: number;
  totalNetTrustDisbursementZAR: number;
  trustSelectedCount: number;
  ownerDirectSelectedCount: number;
}

/**
 * Extracts the human-readable property owner label from a managed property's
 * `statementIssuerProfile`, accounting for both `owner_direct` and `agency_trust` shapes.
 */
export function resolveManagedOwnerLabel(
  prop: Pick<ManagedRentalProperty, 'statementIssuerProfile'>
): string {
  const profile = prop.statementIssuerProfile;
  if (!profile) return 'Property Owner';
  if (profile.collectionModel === 'owner_direct') {
    return (profile.entityName || '').trim() || 'Property Owner';
  }
  const attr = (profile.attributionLabel || '').trim();
  const managingAgentMatch = attr.match(/\(Managing Agent for (.+)\)\s*$/i);
  if (managingAgentMatch && managingAgentMatch[1]?.trim()) {
    return managingAgentMatch[1].trim();
  }
  const onBehalfMatch = attr.match(/\bon behalf of (.+?)\s*$/i);
  if (onBehalfMatch && onBehalfMatch[1]?.trim()) {
    return onBehalfMatch[1].trim();
  }
  return (profile.entityName || '').trim() || 'Property Owner';
}

const ELIGIBILITY_SORT_ORDER: Record<BulkCommissionRowEligibility, number> = {
  eligible: 0,
  already_invoiced: 1,
  zero_rent: 2,
  zero_commission: 3,
};

/**
 * Builds deterministic preview rows for bulk commission invoicing across active `full_agent` mandates.
 */
export function buildBulkCommissionPreviewRows(input: {
  managedRentals: ReadonlyArray<ManagedRentalProperty>;
  incomingMandates?: ReadonlyArray<PropertyMandate>;
  existingInvoices: ReadonlyArray<CommissionInvoiceItem>;
  billingMonth: string;
}): BulkCommissionPreviewRow[] {
  const billingMonth = typeof input.billingMonth === 'string' ? input.billingMonth.trim() : '';
  const incomingById = new Map<string, PropertyMandate>();
  if (Array.isArray(input.incomingMandates)) {
    for (const m of input.incomingMandates) {
      if (m?.id) incomingById.set(m.id, m);
    }
  }

  const invoiceByMandateId = new Map<string, CommissionInvoiceItem>();
  const invoiceByPropId = new Map<string, CommissionInvoiceItem>();
  if (billingMonth && Array.isArray(input.existingInvoices)) {
    for (const inv of input.existingInvoices) {
      if (!inv || inv.metadata?.billingMonth !== billingMonth) continue;
      if (inv.mandateId) {
        if (!invoiceByMandateId.has(inv.mandateId)) {
          invoiceByMandateId.set(inv.mandateId, inv);
        }
      } else if (!invoiceByPropId.has(inv.propertyId)) {
        invoiceByPropId.set(inv.propertyId, inv);
      }
    }
  }

  const rows: BulkCommissionPreviewRow[] = [];
  for (const prop of input.managedRentals || []) {
    if (!prop?.mandate) continue;
    const mandate = incomingById.get(prop.mandate.id) || prop.mandate;
    if (mandate.accessLevel !== 'full_agent' || mandate.status !== 'active') continue;

    const commissionBasis = resolveCommissionBasis(mandate.commissionBasis);
    const collectedRentZAR = sumCollectedRentForPeriod(prop.paymentRecords, billingMonth);
    const contractualRentZAR = sumContractualRentForProperty(prop.leases, prop.monthlyGrossRentZAR);
    const calc = calculateAgencyCommission({
      collectedRentZAR,
      contractualRentZAR,
      commissionBasis,
      commissionPercent: mandate.commissionPercent || 0,
      fixedMonthlyFeeZAR: mandate.fixedMonthlyFeeZAR,
      vatApplicable: Boolean(mandate.vatApplicable),
      collectionModel: mandate.collectionModel,
    });

    const existingInvoice =
      invoiceByMandateId.get(mandate.id) || invoiceByPropId.get(prop.id) || null;
    let eligibility: BulkCommissionRowEligibility;
    if (existingInvoice) {
      eligibility = 'already_invoiced';
    } else if (commissionBasis === 'fixed_fee') {
      if ((mandate.fixedMonthlyFeeZAR || 0) <= 0) {
        eligibility = 'zero_commission';
      } else if (mandate.collectionModel === 'agency_trust' && collectedRentZAR <= 0) {
        eligibility = 'zero_rent';
      } else {
        eligibility = 'eligible';
      }
    } else if (commissionBasis === 'contractual_rent') {
      if ((mandate.commissionPercent || 0) <= 0) {
        eligibility = 'zero_commission';
      } else if (contractualRentZAR <= 0) {
        eligibility = 'zero_rent';
      } else {
        eligibility = 'eligible';
      }
    } else if (collectedRentZAR <= 0) {
      eligibility = 'zero_rent';
    } else if ((mandate.commissionPercent || 0) <= 0) {
      eligibility = 'zero_commission';
    } else {
      eligibility = 'eligible';
    }

    rows.push({
      propertyId: prop.id,
      propertyTitle: prop.title || 'Untitled Property',
      propertyCity: prop.city || '',
      ownerUserId: mandate.ownerUserId,
      ownerLabel: resolveManagedOwnerLabel(prop),
      mandateId: mandate.id,
      collectionModel: calc.collectionModel,
      commissionBasis: calc.commissionBasis,
      fixedMonthlyFeeZAR: calc.fixedMonthlyFeeZAR,
      commissionBaseZAR: calc.commissionBaseZAR,
      commissionPercent: calc.commissionPercent,
      vatApplicable: calc.vatApplicable,
      collectedRentZAR: calc.collectedRentZAR,
      commissionExclVatZAR: calc.commissionExclVatZAR,
      vatAmountZAR: calc.vatAmountZAR,
      totalCommissionInclVatZAR: calc.totalCommissionInclVatZAR,
      netDisbursementToOwnerZAR: calc.netDisbursementToOwnerZAR,
      settlementDirection: calc.settlementDirection,
      eligibility,
      existingInvoice,
      existingInvoiceNumber: existingInvoice?.metadata?.invoiceNumber || null,
    });
  }

  return rows.sort((a, b) => {
    const bucketDiff = ELIGIBILITY_SORT_ORDER[a.eligibility] - ELIGIBILITY_SORT_ORDER[b.eligibility];
    if (bucketDiff !== 0) return bucketDiff;
    return a.propertyTitle.localeCompare(b.propertyTitle);
  });
}

/**
 * Aggregates ZAR totals strictly across eligible rows whose `mandateId` (or legacy `propertyId`) is selected.
 */
export function summarizeBulkCommissionBatch(
  rows: ReadonlyArray<BulkCommissionPreviewRow>,
  selectedIds: ReadonlyArray<string>
): BulkCommissionBatchSummary {
  const selectedSet = new Set(selectedIds || []);
  let selectedCount = 0;
  let eligibleCount = 0;
  let totalCollectedRentZAR = 0;
  let totalCommissionExclVatZAR = 0;
  let totalVatZAR = 0;
  let totalCommissionInclVatZAR = 0;
  let totalNetTrustDisbursementZAR = 0;
  let trustSelectedCount = 0;
  let ownerDirectSelectedCount = 0;

  for (const row of rows || []) {
    if (row.eligibility !== 'eligible') continue;
    eligibleCount += 1;
    if (!selectedSet.has(row.mandateId) && !selectedSet.has(row.propertyId)) continue;

    selectedCount += 1;
    totalCollectedRentZAR += row.collectedRentZAR;
    totalCommissionExclVatZAR += row.commissionExclVatZAR;
    totalVatZAR += row.vatAmountZAR;
    totalCommissionInclVatZAR += row.totalCommissionInclVatZAR;
    if (row.settlementDirection === 'deducted_from_trust') {
      totalNetTrustDisbursementZAR += row.netDisbursementToOwnerZAR;
      trustSelectedCount += 1;
    } else {
      ownerDirectSelectedCount += 1;
    }
  }

  return {
    selectedCount,
    eligibleCount,
    totalCollectedRentZAR: round2(totalCollectedRentZAR),
    totalCommissionExclVatZAR: round2(totalCommissionExclVatZAR),
    totalVatZAR: round2(totalVatZAR),
    totalCommissionInclVatZAR: round2(totalCommissionInclVatZAR),
    totalNetTrustDisbursementZAR: round2(totalNetTrustDisbursementZAR),
    trustSelectedCount,
    ownerDirectSelectedCount,
  };
}
