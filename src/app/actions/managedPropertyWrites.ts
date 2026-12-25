'use server';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import type {
  RentalApplicant,
  RentalApplicantStatus,
} from '@/types';
import type {
  CreateOwnerEscalationInput,
  ManagerEscalationCategory,
  ManagerMaintenanceInput,
  ManagerMeterReadingInput,
  ManagerPaymentInput,
  MandateNotificationItem,
} from '@/types/mandates';
import { generateOwnerEscalationEmailHtml } from '@/lib/email/ownerEscalationEmailTemplate';
import { resolveTrustedAppOrigin } from '@/lib/url/resolveTrustedAppOrigin';
import { checkOwnerEscalationRateLimit } from '@/lib/mandates/escalationRateLimit';

/**
 * Scoped Property Manager write actions (Phase 2A).
 *
 * Every manager mutation goes through a narrow SECURITY DEFINER Postgres RPC that re-verifies
 * `auth.uid()` against an active, non-expired `property_mandates` row. These actions therefore
 * ALWAYS use the caller's own JWT (never SUPABASE_SERVICE_ROLE_KEY) so `auth.uid()` resolves,
 * and they only ever return the sanitized entry the RPC produced — never owner financials.
 */

const VALID_ESCALATION_CATEGORIES = new Set<ManagerEscalationCategory>([
  'maintenance_approval',
  'arrears_escalation',
  'lease_renewal',
  'municipal_dispute',
  'general',
]);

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

function friendlyRpcError(message: string | undefined, fallback: string, code?: string): string {
  const msg = (message || '').trim();
  if (!msg) return fallback;
  if (code === '21000' || /ambiguous property_id/i.test(msg)) {
    return 'Multiple active mandates match this property. Please refresh and try again.';
  }
  if (/unauthorized/i.test(msg)) {
    return 'You do not have an active mandate with permission to perform this action on this property.';
  }
  return msg;
}

function asObject(val: unknown): Record<string, any> | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, any>) : null;
}

function buildDashboardUrl(appOrigin?: string): string {
  return `${resolveTrustedAppOrigin(appOrigin)}/rentals`;
}

function mapNotificationRow(row: Record<string, any>): MandateNotificationItem {
  const payload = asObject(row.payload) || {};
  const estimated = Number(payload.estimatedCostZAR);
  return {
    id: String(row.id || ''),
    mandateId: String(row.mandate_id ?? row.mandateId ?? ''),
    propertyId: String(row.property_id ?? row.propertyId ?? ''),
    actorUserId: String(row.actor_user_id ?? row.actorUserId ?? ''),
    kind: (row.kind || 'audit') as MandateNotificationItem['kind'],
    category: String(row.category || ''),
    title: String(row.title || ''),
    body: (row.body ?? null) as string | null,
    status: (row.status || 'open') as MandateNotificationItem['status'],
    estimatedCostZAR: Number.isFinite(estimated) && estimated > 0 ? estimated : null,
    managerEmail: typeof payload.managerEmail === 'string' ? payload.managerEmail : null,
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
  };
}

export async function managerLogMaintenance(
  input: ManagerMaintenanceInput
): Promise<{ success: boolean; log?: Record<string, any>; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) return { success: false, error: auth.error || 'Authentication required.' };

  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  if (!propertyId) return { success: false, error: 'Property ID is required.' };
  const description = typeof input?.issueDescription === 'string' ? input.issueDescription.trim() : '';
  if (!description) return { success: false, error: 'Please describe the maintenance issue.' };
  if (input.costZAR !== undefined && (!Number.isFinite(Number(input.costZAR)) || Number(input.costZAR) < 0)) {
    return { success: false, error: 'Cost must be zero or a positive amount.' };
  }

  const mandateId =
    typeof input?.mandateId === 'string' && input.mandateId.trim()
      ? input.mandateId.trim()
      : undefined;

  const { data, error } = await auth.supabase.rpc('manager_add_maintenance_log', {
    p_property_id: propertyId,
    p_log: {
      issueDescription: description,
      category: input.category,
      contractorName: input.contractorName,
      costZAR: input.costZAR ?? 0,
      status: input.status,
      invoiceRef: input.invoiceRef,
      dateLogged: input.dateLogged,
    },
    ...(mandateId ? { p_mandate_id: mandateId } : {}),
  });

  if (error) {
    return {
      success: false,
      error: friendlyRpcError(error.message, 'Failed to log maintenance.', (error as { code?: string }).code),
    };
  }
  return { success: true, log: asObject(data) || undefined };
}

export async function managerLogMeterReading(
  input: ManagerMeterReadingInput
): Promise<{ success: boolean; reading?: Record<string, any>; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) return { success: false, error: auth.error || 'Authentication required.' };

  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  if (!propertyId) return { success: false, error: 'Property ID is required.' };
  if (input.utilityType !== 'electricity' && input.utilityType !== 'water') {
    return { success: false, error: 'Utility type must be electricity or water.' };
  }
  if (!Number.isFinite(Number(input.readingValue)) || Number(input.readingValue) < 0) {
    return { success: false, error: 'Meter reading must be zero or a positive number.' };
  }

  const mandateId =
    typeof input?.mandateId === 'string' && input.mandateId.trim()
      ? input.mandateId.trim()
      : undefined;

  const { data, error } = await auth.supabase.rpc('manager_add_meter_reading', {
    p_property_id: propertyId,
    p_reading: {
      utilityType: input.utilityType,
      readingValue: Number(input.readingValue),
      date: input.date,
      previousReadingValue: input.previousReadingValue,
      consumption: input.consumption,
      meterNumber: input.meterNumber,
      readingType: input.readingType,
      photoUrl: input.photoUrl,
      notes: input.notes,
    },
    ...(mandateId ? { p_mandate_id: mandateId } : {}),
  });

  if (error) {
    return {
      success: false,
      error: friendlyRpcError(error.message, 'Failed to log meter reading.', (error as { code?: string }).code),
    };
  }
  return { success: true, reading: asObject(data) || undefined };
}

export async function managerRecordPayment(
  input: ManagerPaymentInput
): Promise<{ success: boolean; payment?: Record<string, any>; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) return { success: false, error: auth.error || 'Authentication required.' };

  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  const leaseId = typeof input?.leaseId === 'string' ? input.leaseId.trim() : '';
  if (!propertyId) return { success: false, error: 'Property ID is required.' };
  if (!leaseId) return { success: false, error: 'Lease ID is required.' };
  if (!Number.isFinite(Number(input.amountReceivedZAR)) || Number(input.amountReceivedZAR) <= 0) {
    return { success: false, error: 'Payment amount must be greater than zero.' };
  }

  const mandateId =
    typeof input?.mandateId === 'string' && input.mandateId.trim()
      ? input.mandateId.trim()
      : undefined;

  const { data, error } = await auth.supabase.rpc('manager_record_tenant_payment', {
    p_property_id: propertyId,
    p_payment: {
      leaseId,
      amountReceivedZAR: Number(input.amountReceivedZAR),
      periodMonth: input.periodMonth,
      paymentDate: input.paymentDate,
      paymentMethod: input.paymentMethod,
      reference: input.reference,
      notes: input.notes,
      allocations: input.allocations,
    },
    ...(mandateId ? { p_mandate_id: mandateId } : {}),
  });

  if (error) {
    return {
      success: false,
      error: friendlyRpcError(error.message, 'Failed to record tenant payment.', (error as { code?: string }).code),
    };
  }
  return { success: true, payment: asObject(data) || undefined };
}

export async function createOwnerEscalation(
  input: CreateOwnerEscalationInput
): Promise<{
  success: boolean;
  notification?: MandateNotificationItem;
  emailSent: boolean;
  emailError?: string;
  error?: string;
}> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, emailSent: false, error: auth.error || 'Authentication required.' };
  }

  const mandateId = typeof input?.mandateId === 'string' ? input.mandateId.trim() : '';
  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const message = typeof input?.message === 'string' ? input.message.trim() : '';

  if (!mandateId || !propertyId) {
    return { success: false, emailSent: false, error: 'Mandate and property are required.' };
  }
  if (!VALID_ESCALATION_CATEGORIES.has(input.category)) {
    return { success: false, emailSent: false, error: 'Invalid escalation category.' };
  }
  if (!title || !message) {
    return { success: false, emailSent: false, error: 'Please add a subject and message for the owner.' };
  }
  const cost =
    input.estimatedCostZAR === undefined || input.estimatedCostZAR === null
      ? null
      : Number(input.estimatedCostZAR);
  if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
    return { success: false, emailSent: false, error: 'Estimated cost must be zero or a positive amount.' };
  }

  const rateLimit = await checkOwnerEscalationRateLimit(auth.user.id, propertyId);
  if (!rateLimit.allowed) {
    const waitMinutes = Math.max(1, Math.ceil(rateLimit.retryAfterSeconds / 60));
    return {
      success: false,
      emailSent: false,
      error: `Too many owner notifications sent for this property. Please wait up to ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} before sending another.`,
    };
  }

  const { data, error } = await auth.supabase.rpc('manager_create_owner_escalation', {
    p_mandate_id: mandateId,
    p_property_id: propertyId,
    p_category: input.category,
    p_title: title,
    p_message: message,
    p_estimated_cost_zar: cost,
  });

  if (error) {
    return {
      success: false,
      emailSent: false,
      error: friendlyRpcError(error.message, 'Failed to notify the owner.'),
    };
  }

  const result = asObject(data) || {};
  const notificationRow = asObject(result.notification);
  const notification = notificationRow ? mapNotificationRow(notificationRow) : undefined;

  // Owner email is used ONLY server-side for the optional Resend alert and is never returned to the client.
  const ownerEmail = typeof result.ownerEmail === 'string' ? result.ownerEmail.trim() : '';
  const apiKey = process.env.RESEND_API_KEY?.trim();

  let emailSent = false;
  let emailError: string | undefined;

  if (!ownerEmail) {
    emailError = 'Owner email is not available; the alert was saved in the owner activity feed.';
  } else if (!apiKey) {
    emailError = 'Email service is not configured; the alert was saved in the owner activity feed.';
  } else {
    try {
      const resend = new Resend(apiKey);
      const html = generateOwnerEscalationEmailHtml({
        ownerEntityName: String(result.ownerEntityName || 'Property Owner'),
        propertyTitle: String(result.propertyTitle || 'Rental Property'),
        managerEmail: String(result.managerEmail || ''),
        category: input.category,
        title,
        message,
        estimatedCostZAR: cost,
        dashboardUrl: buildDashboardUrl(input.appOrigin),
      });
      const { error: sendError } = await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev',
        to: [ownerEmail],
        subject: `Property manager alert — ${String(result.propertyTitle || 'Rental Property')}: ${title}`,
        html,
      });
      if (sendError) {
        emailError = sendError.message || 'Failed to send owner alert email.';
      } else {
        emailSent = true;
      }
    } catch (err: unknown) {
      emailError = err instanceof Error ? err.message : 'Unexpected email dispatch error.';
    }
  }

  return { success: true, notification, emailSent, emailError };
}

export async function listOwnerMandateActivity(
  accessToken?: string
): Promise<{
  success: boolean;
  items: MandateNotificationItem[];
  unreadAlertCount: number;
  error?: string;
}> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, items: [], unreadAlertCount: 0, error: auth.error || 'Authentication required.' };
  }

  const { data, error } = await auth.supabase
    .from('mandate_activity_and_notifications')
    .select('*')
    .eq('owner_user_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return { success: false, items: [], unreadAlertCount: 0, error: error.message || 'Failed to load activity.' };
  }

  const items = (data || []).map((row: Record<string, any>) => mapNotificationRow(row));
  const unreadAlertCount = items.filter((i) => i.kind === 'owner_alert' && i.status === 'open').length;
  return { success: true, items, unreadAlertCount };
}

export async function markMandateNotificationsRead(
  notificationIds: string[],
  accessToken?: string
): Promise<{ success: boolean; updatedCount: number; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, updatedCount: 0, error: auth.error || 'Authentication required.' };
  }

  const ids = Array.isArray(notificationIds)
    ? Array.from(new Set(notificationIds.filter((id) => typeof id === 'string' && id.trim().length > 0)))
    : [];
  if (ids.length === 0) return { success: true, updatedCount: 0 };

  const { data, error } = await auth.supabase
    .from('mandate_activity_and_notifications')
    .update({ status: 'acknowledged' })
    .in('id', ids)
    .eq('owner_user_id', auth.user.id)
    .eq('kind', 'owner_alert')
    .eq('status', 'open')
    .select('id');

  if (error) {
    return { success: false, updatedCount: 0, error: error.message || 'Failed to mark notifications as read.' };
  }
  return { success: true, updatedCount: (data || []).length };
}

export async function listManagerSentEscalations(input: {
  propertyId: string;
  mandateId?: string;
  accessToken?: string;
}): Promise<{
  success: boolean;
  items: MandateNotificationItem[];
  error?: string;
}> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, items: [], error: auth.error || 'Authentication required.' };
  }

  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  if (!propertyId) {
    return { success: false, items: [], error: 'Property ID is required.' };
  }

  const mandateId =
    typeof input?.mandateId === 'string' && input.mandateId.trim()
      ? input.mandateId.trim()
      : undefined;

  let query = auth.supabase
    .from('mandate_activity_and_notifications')
    .select('*')
    .eq('property_id', propertyId)
    .eq('kind', 'owner_alert')
    .eq('actor_user_id', auth.user.id);

  if (mandateId) {
    query = query.eq('mandate_id', mandateId);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    return {
      success: false,
      items: [],
      error: error.message || 'Failed to load sent alerts.',
    };
  }

  const items = (data || []).map((row: Record<string, any>) => mapNotificationRow(row));
  return { success: true, items };
}

const VALID_MANAGER_APPLICANT_STATUSES = new Set<RentalApplicantStatus>([
  'Viewing',
  'Applied',
  'Vetted',
  'Declined',
]);

export async function managerUpsertApplicant(input: {
  propertyId: string;
  mandateId?: string;
  applicant: Partial<RentalApplicant> & {
    fullName: string;
    phone: string;
    unitName: string;
    monthlyBudgetZAR: number;
    status?: RentalApplicantStatus;
  };
  notifyOwner?: boolean;
  accessToken?: string;
}): Promise<{
  success: boolean;
  applicant?: RentalApplicant;
  notificationId?: string;
  error?: string;
}> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  if (!propertyId) {
    return { success: false, error: 'Property ID is required.' };
  }

  const appl = input?.applicant;
  if (!appl || typeof appl !== 'object') {
    return { success: false, error: 'Applicant payload is required.' };
  }

  const fullName = typeof appl.fullName === 'string' ? appl.fullName.trim() : '';
  const phone = typeof appl.phone === 'string' ? appl.phone.trim() : '';
  const unitName = typeof appl.unitName === 'string' ? appl.unitName.trim() : '';
  const monthlyBudgetZAR = Number(appl.monthlyBudgetZAR);
  const status = (appl.status || 'Viewing') as RentalApplicantStatus;

  if (!fullName || !phone || !unitName) {
    return { success: false, error: 'Applicant full name, phone, and unit are required.' };
  }
  if (!Number.isFinite(monthlyBudgetZAR) || monthlyBudgetZAR < 0) {
    return { success: false, error: 'Monthly budget must be a valid non-negative number.' };
  }
  if (!VALID_MANAGER_APPLICANT_STATUSES.has(status)) {
    return {
      success: false,
      error: 'Managers may only set applicant status to Viewing, Applied, Vetted, or Declined.',
    };
  }

  const sanitizedApplicant: Record<string, unknown> = {
    fullName,
    phone,
    unitName,
    monthlyBudgetZAR: Math.round(monthlyBudgetZAR),
    status,
  };

  if (typeof appl.id === 'string' && appl.id.trim().length > 0) {
    sanitizedApplicant.id = appl.id.trim();
  }
  if (typeof appl.source === 'string' && appl.source.trim().length > 0) {
    sanitizedApplicant.source = appl.source.trim();
  }
  if (typeof appl.desiredMoveInDate === 'string' && appl.desiredMoveInDate.trim().length > 0) {
    sanitizedApplicant.desiredMoveInDate = appl.desiredMoveInDate.trim();
  }
  if (
    appl.statedNetIncomeZAR !== undefined &&
    appl.statedNetIncomeZAR !== null &&
    Number.isFinite(Number(appl.statedNetIncomeZAR)) &&
    Number(appl.statedNetIncomeZAR) >= 0
  ) {
    sanitizedApplicant.statedNetIncomeZAR = Math.round(Number(appl.statedNetIncomeZAR));
  }
  if (typeof appl.notes === 'string' && appl.notes.trim().length > 0) {
    sanitizedApplicant.notes = appl.notes.trim();
  }
  if (appl.vettingScorecard && typeof appl.vettingScorecard === 'object' && !Array.isArray(appl.vettingScorecard)) {
    sanitizedApplicant.vettingScorecard = appl.vettingScorecard;
  }
  if (
    appl.recommendedDepositZAR !== undefined &&
    appl.recommendedDepositZAR !== null &&
    Number.isFinite(Number(appl.recommendedDepositZAR)) &&
    Number(appl.recommendedDepositZAR) >= 0
  ) {
    sanitizedApplicant.recommendedDepositZAR = Math.round(Number(appl.recommendedDepositZAR));
  }

  const mandateId =
    typeof input?.mandateId === 'string' && input.mandateId.trim()
      ? input.mandateId.trim()
      : undefined;

  const { data, error } = await auth.supabase.rpc('manager_upsert_applicant', {
    p_property_id: propertyId,
    p_applicant: sanitizedApplicant as any,
    p_notify_owner: Boolean(input.notifyOwner),
    ...(mandateId ? { p_mandate_id: mandateId } : {}),
  });

  if (error) {
    return {
      success: false,
      error: friendlyRpcError(error.message, 'Failed to save applicant.', (error as { code?: string }).code),
    };
  }

  const obj = asObject(data);
  const saved = asObject(obj?.applicant);
  if (!saved) {
    return { success: false, error: 'Invalid response received while saving applicant.' };
  }

  return {
    success: true,
    applicant: saved as unknown as RentalApplicant,
    notificationId: typeof obj?.notificationId === 'string' ? obj.notificationId : undefined,
  };
}
