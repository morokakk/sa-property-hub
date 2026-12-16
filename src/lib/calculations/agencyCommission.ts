import type { MandateCollectionModel } from '@/types/mandates';

export const SA_VAT_RATE = 0.15;

export type CommissionSettlementDirection = 'deducted_from_trust' | 'invoice_owner';

export interface AgencyCommissionInput {
  collectedRentZAR: number;
  commissionPercent: number;
  vatApplicable: boolean;
  collectionModel: MandateCollectionModel;
}

export interface AgencyCommissionResult {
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

/**
 * Pure South African property management commission & VAT calculator (ZAR).
 * Uses standard 15% SA VAT (`SA_VAT_RATE = 0.15`) and 2-decimal ZAR rounding.
 */
export function calculateAgencyCommission(input: AgencyCommissionInput): AgencyCommissionResult {
  const collectedRentZAR = round2(clampNonNegative(input.collectedRentZAR));
  const commissionPercent = clampNonNegative(input.commissionPercent);
  const vatApplicable = Boolean(input.vatApplicable);
  const collectionModel: MandateCollectionModel =
    input.collectionModel === 'agency_trust' ? 'agency_trust' : 'owner_direct';

  const commissionExclVatZAR = round2(collectedRentZAR * (commissionPercent / 100));
  const vatAmountZAR = vatApplicable ? round2(commissionExclVatZAR * SA_VAT_RATE) : 0;
  const totalCommissionInclVatZAR = round2(commissionExclVatZAR + vatAmountZAR);
  const netDisbursementToOwnerZAR =
    collectionModel === 'agency_trust'
      ? round2(Math.max(0, collectedRentZAR - totalCommissionInclVatZAR))
      : collectedRentZAR;
  const settlementDirection: CommissionSettlementDirection =
    collectionModel === 'agency_trust' ? 'deducted_from_trust' : 'invoice_owner';

  return {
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
