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

export interface SumCollectedRentOptions {
  leases?: ReadonlyArray<{ id?: string | null; monthlyRentZAR?: number | null; status?: string | null }> | null;
  archivedLeases?: ReadonlyArray<{ id?: string | null; monthlyRentZAR?: number | null }> | null;
  monthlyGrossRentZAR?: number | null;
}

export interface CommissionPaymentAllocationInput {
  periodMonth?: string | null;
  month?: string | null;
  amountZAR?: number | null;
  category?: string | null;
  type?: string | null;
}

export interface CommissionPaymentRecordInput {
  leaseId?: string | null;
  periodMonth?: string | null;
  amountReceivedZAR?: number | null;
  allocations?: ReadonlyArray<CommissionPaymentAllocationInput> | null;
}

/**
 * Sums rent-only collected payments for `billingMonth` (YYYY-MM).
 *
 * Parity rule with server-side `public.manager_create_commission_invoice`:
 * 1. When a payment record has a non-empty `allocations` array, attribute each non-utility
 *    allocation's `amountZAR` to its target `periodMonth` (or legacy `month`, falling back to
 *    parent `periodMonth`). Fall back to top-level `periodMonth` + `amountReceivedZAR` only
 *    when `allocations` is absent or empty.
 * 2. When `options` is provided, group attributed amounts per `leaseId` (or `'__unassigned__'`)
 *    and cap each bucket at that lease's contractual `monthlyRentZAR` (`leases` -> `archivedLeases`
 *    -> property contractual rent fallback) so bundled municipal utility recoveries never inflate
 *    commissionable rent.
 */
export function sumCollectedRentForPeriod(
  paymentRecords: ReadonlyArray<CommissionPaymentRecordInput> | null | undefined,
  billingMonth: string,
  options?: SumCollectedRentOptions
): number {
  const target = typeof billingMonth === 'string' ? billingMonth.trim() : '';
  if (!target || !Array.isArray(paymentRecords) || paymentRecords.length === 0) return 0;

  const buckets = new Map<string, number>();
  const addToBucket = (bucketKey: string, rawAmount: unknown) => {
    const amt = Number(rawAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + amt);
  };

  for (const record of paymentRecords) {
    if (!record) continue;
    const bucketKey = (record.leaseId || '').trim() || '__unassigned__';
    const allocs = record.allocations;

    if (Array.isArray(allocs) && allocs.length > 0) {
      for (const alloc of allocs) {
        if (!alloc) continue;
        const category = String(alloc.category || '').trim().toLowerCase();
        const type = String(alloc.type || '').trim().toLowerCase();
        if (category === 'utilities' || type === 'utilities') continue;
        const allocMonth = String(alloc.periodMonth || alloc.month || record.periodMonth || '').trim();
        if (allocMonth !== target) continue;
        addToBucket(bucketKey, alloc.amountZAR);
      }
    } else {
      const recordMonth = String(record.periodMonth || '').trim();
      if (recordMonth !== target) continue;
      addToBucket(bucketKey, record.amountReceivedZAR);
    }
  }

  let total = 0;
  if (!options) {
    for (const bucketSum of buckets.values()) {
      total += bucketSum;
    }
    return round2(total);
  }

  const leaseCapById = new Map<string, number>();
  if (Array.isArray(options.leases)) {
    for (const lease of options.leases) {
      const leaseId = String(lease?.id || '').trim();
      const rent = Number(lease?.monthlyRentZAR);
      if (leaseId && Number.isFinite(rent) && rent > 0 && !leaseCapById.has(leaseId)) {
        leaseCapById.set(leaseId, rent);
      }
    }
  }
  if (Array.isArray(options.archivedLeases)) {
    for (const archived of options.archivedLeases) {
      const leaseId = String(archived?.id || '').trim();
      const rent = Number(archived?.monthlyRentZAR);
      if (leaseId && Number.isFinite(rent) && rent > 0 && !leaseCapById.has(leaseId)) {
        leaseCapById.set(leaseId, rent);
      }
    }
  }

  const propertyFallbackCap = sumContractualRentForProperty(
    options.leases,
    options.monthlyGrossRentZAR
  );

  for (const [bucketKey, bucketSum] of buckets.entries()) {
    const leaseCap = bucketKey !== '__unassigned__' ? (leaseCapById.get(bucketKey) ?? 0) : 0;
    const effectiveCap = leaseCap > 0 ? leaseCap : propertyFallbackCap;
    total += effectiveCap > 0 ? Math.min(bucketSum, effectiveCap) : bucketSum;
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
    const collectedRentZAR = sumCollectedRentForPeriod(prop.paymentRecords, billingMonth, {
      leases: prop.leases,
      archivedLeases: prop.archivedLeases,
      monthlyGrossRentZAR: prop.monthlyGrossRentZAR,
    });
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

export type ManagerCommissionStatusFilter = 'all' | 'open' | 'acknowledged' | 'resolved';

export interface ManagerCommissionTaxYearOption {
  key: string;
  label: string;
}

export interface ManagerCommissionLedgerRow {
  invoice: CommissionInvoiceItem;
  isMandateActive: boolean;
}

export interface ManagerCommissionLedgerSummary {
  paidTotalZAR: number;
  approvedTotalZAR: number;
  awaitingTotalZAR: number;
  paidCount: number;
  approvedCount: number;
  awaitingCount: number;
  totalExclVatZAR: number;
  totalVatZAR: number;
  totalBilledInclVatZAR: number;
  invoiceCount: number;
  availableMonths: string[];
  availableTaxYears: ManagerCommissionTaxYearOption[];
  rows: ManagerCommissionLedgerRow[];
}

export interface ManagerCommissionRegisterCsvOptions {
  ownerNameByMandateId?: ReadonlyMap<string, string>;
  ownerNameByUserId?: ReadonlyMap<string, string>;
}

/**
 * Maps a `YYYY-MM` billing month to its South African tax year key.
 * SA tax year runs 1 March – 28/29 February (e.g. `2026-03`..`2027-02` -> `FY2027`).
 */
export function getSaTaxYearKeyForBillingMonth(billingMonth: string): string | null {
  const trimmed = (billingMonth || '').trim();
  const match = trimmed.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const fyYear = month >= 3 ? year + 1 : year;
  return `FY${fyYear}`;
}

function matchesCommissionPeriod(billingMonth: string, periodFilter: string): boolean {
  const filter = (periodFilter || '').trim();
  if (!filter || filter.toLowerCase() === 'all') return true;
  if (/^FY\d{4}$/i.test(filter)) {
    return getSaTaxYearKeyForBillingMonth(billingMonth) === filter.toUpperCase();
  }
  return (billingMonth || '').trim() === filter;
}

/**
 * Pure, cent-accurate rollup for the Manager Commission Ledger drawer.
 * - Top status KPI cards (`paidTotalZAR`, `approvedTotalZAR`, `awaitingTotalZAR`) aggregate
 *   across the selected `periodFilter` so clicking a status pill never zeroes out sibling KPIs.
 * - `totalExclVatZAR`, `totalVatZAR`, `totalBilledInclVatZAR`, and `rows` reflect both
 *   `periodFilter` and `statusFilter`.
 */
export function summarizeManagerCommissionLedger(
  invoices: ReadonlyArray<CommissionInvoiceItem>,
  options?: {
    statusFilter?: ManagerCommissionStatusFilter;
    periodFilter?: string;
    activeMandateIds?: ReadonlySet<string>;
  }
): ManagerCommissionLedgerSummary {
  const list = Array.isArray(invoices) ? invoices.filter(Boolean) : [];
  const statusFilter: ManagerCommissionStatusFilter = options?.statusFilter ?? 'all';
  const periodFilter = (options?.periodFilter || 'all').trim();
  const activeMandateIds = options?.activeMandateIds;

  const monthSet = new Set<string>();
  const fyYearSet = new Set<number>();

  for (const inv of list) {
    const bm = (inv.metadata?.billingMonth || '').trim();
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(bm)) {
      monthSet.add(bm);
      const fyKey = getSaTaxYearKeyForBillingMonth(bm);
      if (fyKey) {
        fyYearSet.add(Number(fyKey.slice(2)));
      }
    }
  }

  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  const availableTaxYears: ManagerCommissionTaxYearOption[] = Array.from(fyYearSet)
    .sort((a, b) => b - a)
    .map((fyYear) => ({
      key: `FY${fyYear}`,
      label: `FY${fyYear} (Mar ${fyYear - 1} – Feb ${fyYear})`,
    }));

  const periodScoped = list.filter((inv) =>
    matchesCommissionPeriod(inv.metadata?.billingMonth || '', periodFilter)
  );

  let paidTotalZAR = 0;
  let approvedTotalZAR = 0;
  let awaitingTotalZAR = 0;
  let paidCount = 0;
  let approvedCount = 0;
  let awaitingCount = 0;

  for (const inv of periodScoped) {
    const incl = Number(inv.metadata?.totalCommissionInclVatZAR) || 0;
    if (inv.status === 'resolved') {
      paidTotalZAR += incl;
      paidCount += 1;
    } else if (inv.status === 'acknowledged') {
      approvedTotalZAR += incl;
      approvedCount += 1;
    } else {
      awaitingTotalZAR += incl;
      awaitingCount += 1;
    }
  }

  const filtered = (
    statusFilter === 'all'
      ? periodScoped
      : periodScoped.filter((inv) => inv.status === statusFilter)
  ).slice();

  filtered.sort((a, b) => {
    const monthCmp = (b.metadata?.billingMonth || '').localeCompare(a.metadata?.billingMonth || '');
    if (monthCmp !== 0) return monthCmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  let totalExclVatZAR = 0;
  let totalVatZAR = 0;
  let totalBilledInclVatZAR = 0;

  const rows: ManagerCommissionLedgerRow[] = filtered.map((invoice) => {
    totalExclVatZAR += Number(invoice.metadata?.commissionExclVatZAR) || 0;
    totalVatZAR += Number(invoice.metadata?.vatAmountZAR) || 0;
    totalBilledInclVatZAR += Number(invoice.metadata?.totalCommissionInclVatZAR) || 0;
    return {
      invoice,
      isMandateActive: activeMandateIds ? activeMandateIds.has(invoice.mandateId) : true,
    };
  });

  return {
    paidTotalZAR: round2(paidTotalZAR),
    approvedTotalZAR: round2(approvedTotalZAR),
    awaitingTotalZAR: round2(awaitingTotalZAR),
    paidCount,
    approvedCount,
    awaitingCount,
    totalExclVatZAR: round2(totalExclVatZAR),
    totalVatZAR: round2(totalVatZAR),
    totalBilledInclVatZAR: round2(totalBilledInclVatZAR),
    invoiceCount: rows.length,
    availableMonths,
    availableTaxYears,
    rows,
  };
}

function escapeCommissionCsvCell(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  if (typeof val === 'number') return String(val);
  const str = String(val);
  const isPureNumericString = /^-?\d+(\.\d+)?$/.test(str);
  const safe = !isPureNumericString && /^\s*[=+\-@\t\r\n]/.test(str) ? `'${str}` : str;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Pure, CSV-injection-safe builder for a Property Manager's SARS VAT201 / accountant
 * commission register. Avoids importing `@/lib/export/csvExport` to prevent circular deps.
 */
export function buildManagerCommissionRegisterCsv(
  invoices: ReadonlyArray<CommissionInvoiceItem>,
  options?: ManagerCommissionRegisterCsvOptions
): string {
  const headers = [
    'Invoice No',
    'Issue Date',
    'Owner',
    'Property',
    'Billing Month',
    'Basis',
    'Collected Rent (ZAR)',
    'Commission Excl VAT (ZAR)',
    'VAT 15% (ZAR)',
    'Total Incl VAT (ZAR)',
    'Net Owner Payout (ZAR)',
    'Status',
    'Payment Reference',
  ];

  const lines: string[] = [headers.map((h) => escapeCommissionCsvCell(h)).join(',')];

  for (const inv of invoices || []) {
    if (!inv) continue;
    const m = inv.metadata || ({} as CommissionInvoiceItem['metadata']);
    const issueDate = inv.createdAt && /^\d{4}-\d{2}-\d{2}/.test(inv.createdAt)
      ? inv.createdAt.slice(0, 10)
      : '';
    const owner =
      options?.ownerNameByMandateId?.get(inv.mandateId) ||
      options?.ownerNameByUserId?.get(inv.ownerUserId) ||
      'Property Owner';
    const property = m.propertyTitle || inv.propertyId || '';
    const basis =
      m.commissionBasis === 'fixed_fee'
        ? 'Fixed Monthly Fee'
        : m.commissionBasis === 'contractual_rent'
          ? 'Contractual Rent (%)'
          : 'Collected Rent (%)';
    const status =
      inv.status === 'resolved'
        ? 'Paid'
        : inv.status === 'acknowledged'
          ? 'Approved'
          : 'Awaiting Approval';
    const netOwnerPayout =
      m.settlementDirection === 'deducted_from_trust'
        ? round2(Number(m.netDisbursementToOwnerZAR) || 0).toFixed(2)
        : '0.00';

    const row = [
      m.invoiceNumber || inv.title || '',
      issueDate,
      owner,
      property,
      m.billingMonth || '',
      basis,
      round2(Number(m.collectedRentZAR) || 0).toFixed(2),
      round2(Number(m.commissionExclVatZAR) || 0).toFixed(2),
      round2(Number(m.vatAmountZAR) || 0).toFixed(2),
      round2(Number(m.totalCommissionInclVatZAR) || 0).toFixed(2),
      netOwnerPayout,
      status,
      m.paymentReference || '',
    ];

    lines.push(row.map((cell) => escapeCommissionCsvCell(cell)).join(','));
  }

  return lines.join('\n');
}
