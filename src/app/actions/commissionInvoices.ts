'use server';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  BulkCreateCommissionInvoicesInput,
  BulkCreateCommissionInvoicesResult,
  CommissionInvoiceIssuerSnapshot,
  CommissionInvoiceItem,
  CommissionInvoiceMetadata,
  CreateCommissionInvoiceInput,
  MandateActivityStatus,
  MandateCollectionModel,
  UpdateCommissionInvoiceStatusInput,
} from '@/types/mandates';

/**
 * Property Manager Phase 3A — Commission Invoicing Server Actions.
 *
 * Uses strict user-JWT propagation (never SUPABASE_SERVICE_ROLE_KEY) so `auth.uid()`
 * resolves inside SECURITY DEFINER RPCs and RLS policies on `mandate_activity_and_notifications`.
 */

function getUserScopedSupabaseClient(accessToken: string): SupabaseClient | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey || !accessToken) return null;

  return createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken.trim()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function authenticate(accessToken?: string) {
  const token = typeof accessToken === 'string' ? accessToken.trim() : '';
  if (!token) {
    return { user: null, supabase: null, error: 'Authentication required.' as string };
  }
  const supabase = getUserScopedSupabaseClient(token);
  if (!supabase) {
    return { user: null, supabase: null, error: 'Cloud service is not configured.' as string };
  }
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    return { user: null, supabase: null, error: 'Invalid or expired session.' as string };
  }
  return { user: data.user, supabase, error: null };
}

function asObject(val: unknown): Record<string, any> | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, any>) : null;
}

function toFiniteNumber(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function friendlyCommissionError(message: string | undefined, code: string | undefined, fallback: string): string {
  const msg = (message || '').trim();
  if (code === '21000' || /ambiguous property_id/i.test(msg)) {
    return 'Multiple active mandates match this property. Please refresh and try again.';
  }
  if (code === '23505' || /already exists/i.test(msg)) {
    return msg || 'A commission invoice has already been issued for this billing month.';
  }
  if (code === '42501' || /unauthorized/i.test(msg)) {
    return 'You do not have permission to perform this commission invoice action.';
  }
  return msg || fallback;
}

function mapCommissionInvoiceRow(row: Record<string, any>): CommissionInvoiceItem {
  const rawPayload = asObject(row.payload ?? row.metadata) || {};
  const rawIssuer = asObject(rawPayload.issuerSnapshot);
  const issuerSnapshot: CommissionInvoiceIssuerSnapshot | null = rawIssuer
    ? {
        entityName: String(rawIssuer.entityName || 'Managing Agent'),
        tradingAs: (rawIssuer.tradingAs ?? null) as string | null,
        registrationOrId: (rawIssuer.registrationOrId ?? null) as string | null,
        contactNumber: (rawIssuer.contactNumber ?? null) as string | null,
        email: (rawIssuer.email ?? null) as string | null,
        physicalAddress: (rawIssuer.physicalAddress ?? null) as string | null,
        bankName: (rawIssuer.bankName ?? null) as string | null,
        accountHolder: (rawIssuer.accountHolder ?? null) as string | null,
        accountNumber: (rawIssuer.accountNumber ?? null) as string | null,
        accountType: (rawIssuer.accountType ?? null) as string | null,
        branchCode: (rawIssuer.branchCode ?? null) as string | null,
        swiftCode: (rawIssuer.swiftCode ?? null) as string | null,
        remittanceInstructions: (rawIssuer.remittanceInstructions ?? null) as string | null,
      }
    : null;

  const collectionModel: MandateCollectionModel =
    rawPayload.collectionModel === 'agency_trust' ? 'agency_trust' : 'owner_direct';

  const commissionBasis =
    rawPayload.commissionBasis === 'fixed_fee' || rawPayload.commissionBasis === 'contractual_rent'
      ? rawPayload.commissionBasis
      : rawPayload.commissionBasis === 'collected_rent'
        ? 'collected_rent'
        : undefined;

  const fixedMonthlyFeeZAR =
    rawPayload.fixedMonthlyFeeZAR === null || rawPayload.fixedMonthlyFeeZAR === undefined
      ? null
      : toFiniteNumber(rawPayload.fixedMonthlyFeeZAR);

  const commissionBaseZAR =
    rawPayload.commissionBaseZAR === null || rawPayload.commissionBaseZAR === undefined
      ? undefined
      : toFiniteNumber(rawPayload.commissionBaseZAR);

  const metadata: CommissionInvoiceMetadata = {
    invoiceNumber: String(rawPayload.invoiceNumber || ''),
    billingMonth: String(rawPayload.billingMonth || ''),
    propertyTitle: (rawPayload.propertyTitle ?? null) as string | null,
    propertyAddress: (rawPayload.propertyAddress ?? null) as string | null,
    ...(commissionBasis ? { commissionBasis } : {}),
    ...(fixedMonthlyFeeZAR !== null ? { fixedMonthlyFeeZAR } : {}),
    ...(commissionBaseZAR !== undefined ? { commissionBaseZAR } : {}),
    collectedRentZAR: toFiniteNumber(rawPayload.collectedRentZAR),
    commissionPercent: toFiniteNumber(rawPayload.commissionPercent),
    vatApplicable: Boolean(rawPayload.vatApplicable),
    collectionModel,
    commissionExclVatZAR: toFiniteNumber(rawPayload.commissionExclVatZAR),
    vatAmountZAR: toFiniteNumber(rawPayload.vatAmountZAR),
    totalCommissionInclVatZAR: toFiniteNumber(rawPayload.totalCommissionInclVatZAR),
    netDisbursementToOwnerZAR: toFiniteNumber(rawPayload.netDisbursementToOwnerZAR),
    settlementDirection:
      rawPayload.settlementDirection === 'deducted_from_trust'
        ? 'deducted_from_trust'
        : 'invoice_owner',
    managerEmail: (rawPayload.managerEmail ?? null) as string | null,
    notes: (rawPayload.notes ?? null) as string | null,
    paymentReference: (rawPayload.paymentReference ?? null) as string | null,
    acknowledgedAt: (rawPayload.acknowledgedAt ?? null) as string | null,
    settledAt: (rawPayload.settledAt ?? null) as string | null,
    issuerSnapshot,
  };

  return {
    id: String(row.id || ''),
    mandateId: String(row.mandate_id ?? row.mandateId ?? ''),
    ownerUserId: String(row.owner_user_id ?? row.ownerUserId ?? ''),
    propertyId: String(row.property_id ?? row.propertyId ?? ''),
    actorUserId: String(row.actor_user_id ?? row.actorUserId ?? ''),
    title: String(row.title || ''),
    body: (row.body ?? null) as string | null,
    status: (row.status || 'open') as MandateActivityStatus,
    metadata,
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
  };
}

import { MAX_BULK_COMMISSION_BATCH } from '@/lib/calculations/agencyCommission';

function isSkippableBulkCommissionError(message: string | undefined, code: string | undefined): boolean {
  const msg = (message || '').trim();
  if (code === '23505' || /already exists/i.test(msg)) return true;
  if (/no collected rent/i.test(msg)) return true;
  if (/no contractual rent/i.test(msg)) return true;
  if (/commission_percent must be greater than zero/i.test(msg)) return true;
  if (/fixed_monthly_fee_zar must be greater than zero/i.test(msg)) return true;
  return false;
}

export async function createCommissionInvoice(
  input: CreateCommissionInvoiceInput
): Promise<{ success: boolean; invoice?: CommissionInvoiceItem; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  const billingMonth = typeof input?.billingMonth === 'string' ? input.billingMonth.trim() : '';
  if (!propertyId) {
    return { success: false, error: 'Property ID is required.' };
  }
  if (!/^\d{4}-\d{2}$/.test(billingMonth)) {
    return { success: false, error: 'Billing month must be in YYYY-MM format.' };
  }

  const mandateId =
    typeof input?.mandateId === 'string' && input.mandateId.trim()
      ? input.mandateId.trim()
      : undefined;

  const { data, error } = await auth.supabase.rpc('manager_create_commission_invoice', {
    p_property_id: propertyId,
    p_billing_month: billingMonth,
    p_notes: typeof input.notes === 'string' && input.notes.trim() ? input.notes.trim() : null,
    ...(mandateId ? { p_mandate_id: mandateId } : {}),
  });

  if (error) {
    return {
      success: false,
      error: friendlyCommissionError(error.message, (error as any).code, 'Failed to create commission invoice.'),
    };
  }

  const row = asObject(data);
  if (!row) {
    return { success: false, error: 'Unexpected empty response from commission invoice RPC.' };
  }
  return { success: true, invoice: mapCommissionInvoiceRow(row) };
}

export async function listCommissionInvoices(input: {
  propertyId?: string;
  role: 'owner' | 'manager';
  accessToken?: string;
}): Promise<{ success: boolean; invoices: CommissionInvoiceItem[]; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, invoices: [], error: auth.error || 'Authentication required.' };
  }

  let query = auth.supabase
    .from('mandate_activity_and_notifications')
    .select('*')
    .eq('kind', 'commission_invoice')
    .eq(input.role === 'owner' ? 'owner_user_id' : 'actor_user_id', auth.user.id);

  const propId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  if (propId) {
    query = query.eq('property_id', propId);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(250);

  if (error) {
    return {
      success: false,
      invoices: [],
      error: error.message || 'Failed to load commission invoices.',
    };
  }

  const invoices = (data || []).map((row: Record<string, any>) => mapCommissionInvoiceRow(row));
  return { success: true, invoices };
}

export async function updateCommissionInvoiceStatus(
  input: UpdateCommissionInvoiceStatusInput
): Promise<{ success: boolean; invoice?: CommissionInvoiceItem; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const invoiceId = typeof input?.invoiceId === 'string' ? input.invoiceId.trim() : '';
  if (!invoiceId) {
    return { success: false, error: 'Invoice ID is required.' };
  }
  if (input.status !== 'acknowledged' && input.status !== 'resolved') {
    return { success: false, error: 'Status must be acknowledged or resolved.' };
  }

  const { data, error } = await auth.supabase.rpc('owner_update_commission_invoice_status', {
    p_invoice_id: invoiceId,
    p_new_status: input.status,
    p_payment_reference:
      typeof input.paymentReference === 'string' && input.paymentReference.trim()
        ? input.paymentReference.trim()
        : null,
  });

  if (error) {
    return {
      success: false,
      error: friendlyCommissionError(error.message, (error as any).code, 'Failed to update invoice status.'),
    };
  }

  const row = asObject(data);
  if (!row) {
    return { success: false, error: 'Unexpected empty response updating invoice status.' };
  }
  return { success: true, invoice: mapCommissionInvoiceRow(row) };
}

export async function bulkCreateCommissionInvoices(
  input: BulkCreateCommissionInvoicesInput
): Promise<BulkCreateCommissionInvoicesResult> {
  const billingMonth = typeof input?.billingMonth === 'string' ? input.billingMonth.trim() : '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth)) {
    return {
      success: false,
      createdInvoices: [],
      skippedPropertyIds: [],
      skippedMandateIds: [],
      failedItems: [],
      error: 'Billing month must be in YYYY-MM format.',
    };
  }

  const normalizedTargets: Array<{ propertyId: string; mandateId?: string }> = [];
  const seenKeys = new Set<string>();

  if (Array.isArray(input?.targets) && input.targets.length > 0) {
    for (const raw of input.targets) {
      const propertyId = typeof raw?.propertyId === 'string' ? raw.propertyId.trim() : '';
      if (!propertyId) continue;
      const mandateId =
        typeof raw?.mandateId === 'string' && raw.mandateId.trim()
          ? raw.mandateId.trim()
          : undefined;
      const dedupeKey = mandateId ? `mandate:${mandateId}` : `prop:${propertyId}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      normalizedTargets.push(mandateId ? { propertyId, mandateId } : { propertyId });
    }
  } else {
    const rawIds = Array.isArray(input?.propertyIds) ? input.propertyIds : [];
    for (const rawId of rawIds) {
      const propertyId = typeof rawId === 'string' ? rawId.trim() : '';
      if (!propertyId) continue;
      const dedupeKey = `prop:${propertyId}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      normalizedTargets.push({ propertyId });
    }
  }

  if (normalizedTargets.length === 0) {
    return {
      success: false,
      createdInvoices: [],
      skippedPropertyIds: [],
      skippedMandateIds: [],
      failedItems: [],
      error: 'Select at least one property to issue commission invoices.',
    };
  }

  if (normalizedTargets.length > MAX_BULK_COMMISSION_BATCH) {
    return {
      success: false,
      createdInvoices: [],
      skippedPropertyIds: [],
      skippedMandateIds: [],
      failedItems: [],
      error: `Bulk commission batch is limited to ${MAX_BULK_COMMISSION_BATCH} properties at a time.`,
    };
  }

  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return {
      success: false,
      createdInvoices: [],
      skippedPropertyIds: [],
      skippedMandateIds: [],
      failedItems: [],
      error: auth.error || 'Authentication required.',
    };
  }

  const notes = typeof input.notes === 'string' && input.notes.trim() ? input.notes.trim() : null;
  const createdInvoices: CommissionInvoiceItem[] = [];
  const skippedPropertyIds: string[] = [];
  const skippedMandateIds: string[] = [];
  const failedItems: Array<{ propertyId: string; mandateId?: string; error: string }> = [];

  for (const target of normalizedTargets) {
    const { propertyId, mandateId } = target;
    try {
      const { data, error } = await auth.supabase.rpc('manager_create_commission_invoice', {
        p_property_id: propertyId,
        p_billing_month: billingMonth,
        p_notes: notes,
        ...(mandateId ? { p_mandate_id: mandateId } : {}),
      });

      if (error) {
        const errCode = (error as { code?: string }).code;
        if (isSkippableBulkCommissionError(error.message, errCode)) {
          skippedPropertyIds.push(propertyId);
          if (mandateId) skippedMandateIds.push(mandateId);
        } else {
          failedItems.push({
            propertyId,
            ...(mandateId ? { mandateId } : {}),
            error: friendlyCommissionError(
              error.message,
              errCode,
              'Failed to create commission invoice.'
            ),
          });
        }
        continue;
      }

      const row = asObject(data);
      if (!row) {
        failedItems.push({
          propertyId,
          ...(mandateId ? { mandateId } : {}),
          error: 'Unexpected empty response from commission invoice RPC.',
        });
        continue;
      }

      createdInvoices.push(mapCommissionInvoiceRow(row));
    } catch (err: unknown) {
      failedItems.push({
        propertyId,
        ...(mandateId ? { mandateId } : {}),
        error: err instanceof Error ? err.message : 'Unexpected error issuing commission invoice.',
      });
    }
  }

  const success =
    createdInvoices.length > 0 || (failedItems.length === 0 && skippedPropertyIds.length > 0);

  return {
    success,
    createdInvoices,
    skippedPropertyIds,
    skippedMandateIds,
    failedItems,
    ...(success
      ? {}
      : {
          error:
            failedItems[0]?.error || 'No commission invoices could be issued for the selected batch.',
        }),
  };
}
