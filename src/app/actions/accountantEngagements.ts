'use server';

import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import type {
  AccountantActivityItem,
  AccountantClientSnapshot,
  AccountantEngagement,
  AccountantEntityType,
  CreateAccountantEngagementInput,
  CreateAccountantQueryInput,
  IncomingAccountantEngagement,
  LogAccountantExportInput,
  UpdateAccountantEngagementInput,
} from '@/types/accountant';
import {
  getTodayIsoDate,
  mapAccountantActivityRow,
  mapAccountantEngagementRow,
  mapIncomingAccountantEngagementRow,
  projectAccountantClientSnapshot,
} from '@/lib/accountant/projectAccountantClientSnapshot';
import {
  generateAccountantInviteEmailHtml,
  generateAccountantQueryEmailHtml,
} from '@/lib/email/accountantInviteEmailTemplate';
import { resolveTrustedAppOrigin } from '@/lib/url/resolveTrustedAppOrigin';
import {
  checkPersistentRateLimit,
  type PersistentRateLimitResult,
} from '@/lib/security/persistentRateLimit';

/**
 * Dedicated Accountant Workbench — Phase 1A Server Actions.
 *
 * Strictly uses user-JWT propagation (ZERO SUPABASE_SERVICE_ROLE_KEY dependency)
 * so `auth.uid()` resolves inside SECURITY DEFINER RPCs and RLS policies.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ENTITY_TYPES = new Set<AccountantEntityType>([
  'portfolio',
  'rental',
  'flip',
  'development',
  'funding',
  'commission_invoice',
  'tax',
]);

const INVITE_EMAIL_MAX_PER_HOUR = 3;
const INVITE_OWNER_EMAIL_MAX_PER_HOUR = 10;
const INVITE_EMAIL_WINDOW_SECONDS = 60 * 60;
const QUERY_EMAIL_MAX_PER_15M = 5;
const QUERY_EMAIL_WINDOW_SECONDS = 15 * 60;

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

function buildAccountantInviteUrl(inviteToken: string, appOrigin?: string): string {
  const base = resolveTrustedAppOrigin(appOrigin);
  return `${base}/invite/accountant/${encodeURIComponent(inviteToken)}`;
}

async function checkOwnerInviteRateLimit(ownerUserId: string): Promise<PersistentRateLimitResult> {
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.ENABLE_ACCOUNTANT_RATE_LIMIT_IN_TEST !== 'true'
  ) {
    return {
      allowed: true,
      remaining: INVITE_OWNER_EMAIL_MAX_PER_HOUR,
      retryAfterSeconds: 0,
      backend: 'memory',
    };
  }
  return checkPersistentRateLimit({
    bucketKey: `acct_invite_owner:${ownerUserId}`,
    maxRequests: INVITE_OWNER_EMAIL_MAX_PER_HOUR,
    windowSeconds: INVITE_EMAIL_WINDOW_SECONDS,
  });
}

async function checkInviteRateLimit(engagementId: string): Promise<PersistentRateLimitResult> {
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.ENABLE_ACCOUNTANT_RATE_LIMIT_IN_TEST !== 'true'
  ) {
    return {
      allowed: true,
      remaining: INVITE_EMAIL_MAX_PER_HOUR,
      retryAfterSeconds: 0,
      backend: 'memory',
    };
  }
  return checkPersistentRateLimit({
    bucketKey: `acct_invite:${engagementId}`,
    maxRequests: INVITE_EMAIL_MAX_PER_HOUR,
    windowSeconds: INVITE_EMAIL_WINDOW_SECONDS,
  });
}

async function checkQueryRateLimit(
  userId: string,
  engagementId: string
): Promise<PersistentRateLimitResult> {
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.ENABLE_ACCOUNTANT_RATE_LIMIT_IN_TEST !== 'true'
  ) {
    return {
      allowed: true,
      remaining: QUERY_EMAIL_MAX_PER_15M,
      retryAfterSeconds: 0,
      backend: 'memory',
    };
  }
  return checkPersistentRateLimit({
    bucketKey: `acct_query:${userId}:${engagementId}`,
    maxRequests: QUERY_EMAIL_MAX_PER_15M,
    windowSeconds: QUERY_EMAIL_WINDOW_SECONDS,
  });
}

async function logOwnerAudit(
  supabase: SupabaseClient,
  engagementId: string,
  title: string,
  body?: string,
  payload?: Record<string, unknown>
): Promise<void> {
  try {
    await supabase.rpc('owner_log_accountant_engagement_audit', {
      p_engagement_id: engagementId,
      p_title: title,
      p_body: body ?? null,
      p_payload: payload ?? {},
    });
  } catch {
    // Non-blocking audit log failure must not break engagement updates
  }
}

async function dispatchAccountantInviteEmail(params: {
  ownerUserId: string;
  engagementId: string;
  toEmail: string;
  ownerEntityName: string;
  firmLabel?: string | null;
  allowExports: boolean;
  expiresAt?: string | null;
  inviteUrl: string;
}): Promise<{ emailSent: boolean; emailError?: string }> {
  const ownerRateLimit = await checkOwnerInviteRateLimit(params.ownerUserId);
  if (!ownerRateLimit.allowed) {
    return {
      emailSent: false,
      emailError: 'Rate limit reached: maximum 10 invite emails per hour across your account.',
    };
  }

  const rateLimit = await checkInviteRateLimit(params.engagementId);
  if (!rateLimit.allowed) {
    return {
      emailSent: false,
      emailError: 'Rate limit reached: maximum 3 invite emails per hour for this engagement.',
    };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      emailSent: false,
      emailError: 'Email service is not configured on this server. Share the invite link manually.',
    };
  }

  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';

  try {
    const resend = new Resend(apiKey);
    const html = generateAccountantInviteEmailHtml({
      ownerEntityName: params.ownerEntityName,
      firmLabel: params.firmLabel,
      allowExports: params.allowExports,
      expiresAt: params.expiresAt,
      inviteUrl: params.inviteUrl,
    });

    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [params.toEmail],
      subject: `Accountant Workbench Invitation — ${params.ownerEntityName}`,
      html,
    });

    if (error) {
      return { emailSent: false, emailError: error.message || 'Failed to send invite email.' };
    }
    return { emailSent: true };
  } catch (err: unknown) {
    return {
      emailSent: false,
      emailError: err instanceof Error ? err.message : 'Unexpected email dispatch error.',
    };
  }
}

async function resolveAccountantQueryEmailTarget(
  queryId: string
): Promise<{ ownerEmail: string; ownerName: string } | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey || !queryId) return null;

  try {
    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    const { data, error } = await adminClient.rpc('_resolve_accountant_query_email_target', {
      p_query_id: queryId,
    });
    if (error) return null;
    const obj = asObject(data);
    if (!obj) return null;
    const ownerEmail = typeof obj.ownerEmail === 'string' ? obj.ownerEmail.trim() : '';
    if (!ownerEmail) return null;
    const ownerName =
      typeof obj.ownerName === 'string' && obj.ownerName.trim().length > 0
        ? obj.ownerName.trim()
        : 'Property Owner';
    return { ownerEmail, ownerName };
  } catch {
    return null;
  }
}

function friendlyAccountantError(message: string | undefined, code: string | undefined, fallback: string): string {
  const msg = (message || '').trim();
  if (code === '23505' || /unique|already exists/i.test(msg)) {
    return 'An active or pending invitation already exists for this accountant email.';
  }
  if (code === 'P0001' || /rate limit exceeded/i.test(msg)) {
    return msg || 'Rate limit exceeded. Please wait before trying again.';
  }
  if (code === '42501' || /unauthorized/i.test(msg)) {
    return msg || 'You do not have permission to perform this accountant action.';
  }
  return msg || fallback;
}

export async function createAccountantEngagement(
  accessToken: string,
  input: CreateAccountantEngagementInput
): Promise<{
  success: boolean;
  engagement?: AccountantEngagement;
  inviteUrl?: string;
  emailSent?: boolean;
  emailError?: string;
  error?: string;
}> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;

  const normalizedEmail =
    typeof input?.accountantEmail === 'string' ? input.accountantEmail.trim().toLowerCase() : '';
  if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail)) {
    return { success: false, error: 'A valid accountant email address is required.' };
  }

  const ownerEmail = (user.email || '').trim().toLowerCase();
  if (ownerEmail && normalizedEmail === ownerEmail) {
    return { success: false, error: 'You cannot invite yourself as your own accountant.' };
  }

  const today = getTodayIsoDate();
  const expiresAt =
    typeof input?.expiresAt === 'string' && input.expiresAt.trim().length > 0
      ? input.expiresAt.trim()
      : null;
  if (expiresAt !== null && (!ISO_DATE_RE.test(expiresAt) || expiresAt < today)) {
    return { success: false, error: 'Expiry date must be today or in the future (YYYY-MM-DD).' };
  }

  const firmLabel =
    typeof input?.firmLabel === 'string' && input.firmLabel.trim().length > 0
      ? input.firmLabel.trim().slice(0, 120)
      : null;
  const allowExports = input?.allowExports !== undefined ? Boolean(input.allowExports) : true;

  // Expire any past-due pending/active rows so the partial unique index allows re-inviting
  try {
    await supabase
      .from('accountant_engagements')
      .update({ status: 'expired', updated_at: new Date().toISOString() })
      .eq('owner_user_id', user.id)
      .in('status', ['pending', 'active'])
      .not('expires_at', 'is', null)
      .lt('expires_at', today);
  } catch {
    // Non-blocking
  }

  const inviteToken = crypto.randomBytes(24).toString('hex');

  const { data: inserted, error: insertErr } = await supabase
    .from('accountant_engagements')
    .insert({
      owner_user_id: user.id,
      accountant_email: normalizedEmail,
      firm_label: firmLabel,
      status: 'pending',
      allow_exports: allowExports,
      expires_at: expiresAt,
      invite_token: inviteToken,
    })
    .select('*')
    .single();

  if (insertErr || !inserted) {
    return {
      success: false,
      error: friendlyAccountantError(
        insertErr?.message,
        (insertErr as { code?: string } | null)?.code,
        'Failed to create accountant engagement.'
      ),
    };
  }

  const engagement = mapAccountantEngagementRow(inserted);
  await logOwnerAudit(
    supabase,
    engagement.id,
    `Accountant invite created for ${normalizedEmail}`,
    undefined,
    { allowExports: engagement.allowExports, expiresAt: engagement.expiresAt, firmLabel: engagement.firmLabel }
  );

  let ownerEntityName = 'Property Owner';
  try {
    const { data: ownerProfile } = await supabase
      .from('profiles')
      .select('entity_name')
      .eq('user_id', user.id)
      .maybeSingle();
    if (ownerProfile?.entity_name && String(ownerProfile.entity_name).trim().length > 0) {
      ownerEntityName = String(ownerProfile.entity_name).trim();
    }
  } catch {
    // Non-blocking fallback
  }

  const inviteUrl = buildAccountantInviteUrl(inviteToken, input.appOrigin);
  const emailResult = await dispatchAccountantInviteEmail({
    ownerUserId: user.id,
    engagementId: engagement.id,
    toEmail: normalizedEmail,
    ownerEntityName,
    firmLabel: engagement.firmLabel,
    allowExports: engagement.allowExports,
    expiresAt: engagement.expiresAt,
    inviteUrl,
  });

  return {
    success: true,
    engagement,
    inviteUrl,
    emailSent: emailResult.emailSent,
    emailError: emailResult.emailError,
  };
}

export async function listOwnerAccountantEngagements(
  accessToken: string
): Promise<{ success: boolean; engagements: AccountantEngagement[]; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, engagements: [], error: auth.error || 'Authentication required.' };
  }

  const { data, error } = await auth.supabase
    .from('accountant_engagements')
    .select('*')
    .eq('owner_user_id', auth.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return {
      success: false,
      engagements: [],
      error: error.message || 'Failed to load accountant engagements.',
    };
  }

  const today = getTodayIsoDate();
  return {
    success: true,
    engagements: (data || []).map((row) => mapAccountantEngagementRow(row, today)),
  };
}

export async function updateOrRevokeAccountantEngagement(
  accessToken: string,
  input: UpdateAccountantEngagementInput
): Promise<{ success: boolean; engagement?: AccountantEngagement; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const engagementId = typeof input?.engagementId === 'string' ? input.engagementId.trim() : '';
  if (!engagementId) {
    return { success: false, error: 'Engagement ID is required.' };
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let auditTitle = 'Accountant engagement updated';

  if (input.revoke) {
    patch.status = 'revoked';
    patch.revoked_at = new Date().toISOString();
    auditTitle = 'Accountant engagement revoked';
  } else {
    if (input.allowExports !== undefined) {
      patch.allow_exports = Boolean(input.allowExports);
      auditTitle = input.allowExports ? 'Accountant exports enabled' : 'Accountant exports disabled';
    }
    if (input.firmLabel !== undefined) {
      patch.firm_label = input.firmLabel ? String(input.firmLabel).trim().slice(0, 120) : null;
    }
    if (input.expiresAt !== undefined) {
      if (input.expiresAt === null || input.expiresAt === '') {
        patch.expires_at = null;
      } else {
        const exp = String(input.expiresAt).trim();
        if (!ISO_DATE_RE.test(exp) || exp < getTodayIsoDate()) {
          return { success: false, error: 'Expiry date must be today or in the future (YYYY-MM-DD).' };
        }
        patch.expires_at = exp;
      }
    }
  }

  const { data, error } = await auth.supabase
    .from('accountant_engagements')
    .update(patch)
    .eq('id', engagementId)
    .eq('owner_user_id', auth.user.id)
    .select('*')
    .single();

  if (error || !data) {
    return {
      success: false,
      error: friendlyAccountantError(
        error?.message,
        (error as { code?: string } | null)?.code,
        'Failed to update accountant engagement.'
      ),
    };
  }

  const engagement = mapAccountantEngagementRow(data);
  await logOwnerAudit(auth.supabase, engagement.id, auditTitle, undefined, {
    allowExports: engagement.allowExports,
    expiresAt: engagement.expiresAt,
    status: engagement.status,
  });

  return { success: true, engagement };
}

export async function resendAccountantInviteEmail(
  accessToken: string,
  engagementId: string,
  appOrigin?: string
): Promise<{ success: boolean; emailSent?: boolean; emailError?: string; inviteUrl?: string; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const cleanId = typeof engagementId === 'string' ? engagementId.trim() : '';
  if (!cleanId) return { success: false, error: 'Engagement ID is required.' };

  const { data: row, error } = await auth.supabase
    .from('accountant_engagements')
    .select('*')
    .eq('id', cleanId)
    .eq('owner_user_id', auth.user.id)
    .maybeSingle();

  if (error || !row) {
    return { success: false, error: 'Accountant engagement not found.' };
  }

  const engagement = mapAccountantEngagementRow(row);
  if (engagement.status !== 'pending') {
    return { success: false, error: 'Only pending invitations can be resent.' };
  }
  if (!engagement.inviteToken) {
    return { success: false, error: 'This invitation does not have an active token.' };
  }

  let ownerEntityName = 'Property Owner';
  try {
    const { data: ownerProfile } = await auth.supabase
      .from('profiles')
      .select('entity_name')
      .eq('user_id', auth.user.id)
      .maybeSingle();
    if (ownerProfile?.entity_name && String(ownerProfile.entity_name).trim().length > 0) {
      ownerEntityName = String(ownerProfile.entity_name).trim();
    }
  } catch {
    // Non-blocking fallback
  }

  const inviteUrl = buildAccountantInviteUrl(engagement.inviteToken, appOrigin);
  const emailResult = await dispatchAccountantInviteEmail({
    ownerUserId: auth.user.id,
    engagementId: engagement.id,
    toEmail: engagement.accountantEmail,
    ownerEntityName,
    firmLabel: engagement.firmLabel,
    allowExports: engagement.allowExports,
    expiresAt: engagement.expiresAt,
    inviteUrl,
  });

  return {
    success: true,
    inviteUrl,
    emailSent: emailResult.emailSent,
    emailError: emailResult.emailError,
  };
}

export async function listIncomingAccountantEngagements(
  accessToken: string
): Promise<{ success: boolean; engagements: IncomingAccountantEngagement[]; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, engagements: [], error: auth.error || 'Authentication required.' };
  }

  const { data, error } = await auth.supabase.rpc('list_incoming_accountant_engagements');
  if (error) {
    return {
      success: false,
      engagements: [],
      error: error.message || 'Failed to load incoming accountant engagements.',
    };
  }

  const today = getTodayIsoDate();
  const rows = Array.isArray(data) ? data : [];
  return {
    success: true,
    engagements: rows.map((row) =>
      mapIncomingAccountantEngagementRow(row as Record<string, any>, today)
    ),
  };
}

export async function respondToAccountantEngagement(
  accessToken: string,
  engagementId: string,
  decision: 'accept' | 'decline',
  inviteToken?: string
): Promise<{ success: boolean; engagement?: AccountantEngagement; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  if (decision !== 'accept' && decision !== 'decline') {
    return { success: false, error: 'Invalid decision.' };
  }

  const { data, error } = await auth.supabase.rpc('respond_to_accountant_engagement', {
    p_engagement_id: engagementId,
    p_decision: decision,
    p_invite_token: inviteToken?.trim() || null,
  });

  if (error) {
    return {
      success: false,
      error: friendlyAccountantError(
        error.message,
        (error as { code?: string }).code,
        'Failed to respond to accountant invitation.'
      ),
    };
  }

  const payload = asObject(data);
  if (!payload || payload.success !== true) {
    return {
      success: false,
      error: typeof payload?.error === 'string' ? payload.error : 'Unable to respond to invitation.',
    };
  }

  const engRow = asObject(payload.engagement);
  return {
    success: true,
    engagement: engRow ? mapAccountantEngagementRow(engRow) : undefined,
  };
}

export async function fetchAccountantClientPortfolio(
  accessToken: string,
  engagementId: string
): Promise<{ success: boolean; snapshot?: AccountantClientSnapshot; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const cleanId = typeof engagementId === 'string' ? engagementId.trim() : '';
  if (!cleanId) return { success: false, error: 'Engagement ID is required.' };

  const { data, error } = await auth.supabase.rpc('get_accountant_client_portfolio', {
    p_engagement_id: cleanId,
  });

  if (error) {
    return {
      success: false,
      error: friendlyAccountantError(
        error.message,
        (error as { code?: string }).code,
        'Failed to load client financial snapshot.'
      ),
    };
  }

  const raw = asObject(data);
  if (!raw) {
    return { success: false, error: 'Empty response returned from client portfolio RPC.' };
  }

  return {
    success: true,
    snapshot: projectAccountantClientSnapshot(raw),
  };
}

export async function createAccountantQuery(
  input: CreateAccountantQueryInput
): Promise<{
  success: boolean;
  query?: AccountantActivityItem;
  emailSent: boolean;
  emailError?: string;
  error?: string;
}> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, emailSent: false, error: auth.error || 'Authentication required.' };
  }

  const engagementId = typeof input?.engagementId === 'string' ? input.engagementId.trim() : '';
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!engagementId) {
    return { success: false, emailSent: false, error: 'Engagement ID is required.' };
  }
  if (!VALID_ENTITY_TYPES.has(input.entityType)) {
    return { success: false, emailSent: false, error: 'Invalid query entity type.' };
  }
  if (!title || !body) {
    return { success: false, emailSent: false, error: 'Please enter a query title and details.' };
  }

  const rateLimit = await checkQueryRateLimit(auth.user.id, engagementId);
  if (!rateLimit.allowed) {
    const waitMinutes = Math.max(1, Math.ceil(rateLimit.retryAfterSeconds / 60));
    return {
      success: false,
      emailSent: false,
      error: `Too many queries submitted. Please wait up to ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} before sending another.`,
    };
  }

  const { data, error } = await auth.supabase.rpc('accountant_create_query', {
    p_engagement_id: engagementId,
    p_entity_type: input.entityType,
    p_entity_id: input.entityId?.trim() || null,
    p_entity_label: input.entityLabel?.trim() || null,
    p_tax_year: input.taxYear?.trim() || null,
    p_title: title,
    p_body: body,
  });

  if (error) {
    return {
      success: false,
      emailSent: false,
      error: friendlyAccountantError(
        error.message,
        (error as { code?: string }).code,
        'Failed to raise accountant query.'
      ),
    };
  }

  const result = asObject(data) || {};
  const queryRow = asObject(result.query);
  const query = queryRow ? mapAccountantActivityRow(queryRow) : undefined;

  // Owner email is NEVER returned by `accountant_create_query` or returned to the client.
  // Resolve it strictly server-side via service-role RPC inside the optional Resend branch.
  const shouldEmail = input.notifyOwnerByEmail !== false;
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

  let emailSent = false;
  let emailError: string | undefined;

  if (!shouldEmail) {
    return { success: true, query, emailSent: false };
  }

  if (!apiKey) {
    emailError = 'Email service is not configured; query logged in-app.';
  } else if (!query?.id || !hasServiceRole) {
    emailError = 'Email notification target lookup is unavailable on this server; query logged in-app.';
  } else {
    const target = await resolveAccountantQueryEmailTarget(query.id);
    if (!target?.ownerEmail) {
      emailError = 'Owner email is unavailable; query logged in-app.';
    } else {
      try {
        const resend = new Resend(apiKey);
        const html = generateAccountantQueryEmailHtml({
          ownerEntityName: target.ownerName || String(result.ownerEntityName || 'Property Owner'),
          accountantEmail: String(result.accountantEmail || auth.user.email || ''),
          firmLabel: typeof query?.payload?.firmLabel === 'string' ? query.payload.firmLabel : null,
          entityLabel: query?.entityLabel,
          taxYear: query?.taxYear,
          title,
          body,
          settingsUrl: `${resolveTrustedAppOrigin(input.appOrigin)}/settings`,
        });
        const { error: sendError } = await resend.emails.send({
          from: process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev',
          to: [target.ownerEmail],
          subject: `Accountant Query — ${title}`,
          html,
        });
        if (sendError) {
          emailError = sendError.message || 'Failed to send query alert email.';
        } else {
          emailSent = true;
        }
      } catch (err: unknown) {
        emailError = err instanceof Error ? err.message : 'Unexpected email dispatch error.';
      }
    }
  }

  return { success: true, query, emailSent, emailError };
}

export async function replyToAccountantQuery(
  accessToken: string,
  queryId: string,
  reply: string
): Promise<{ success: boolean; query?: AccountantActivityItem; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const cleanId = typeof queryId === 'string' ? queryId.trim() : '';
  const cleanReply = typeof reply === 'string' ? reply.trim() : '';
  if (!cleanId || !cleanReply) {
    return { success: false, error: 'Query ID and reply text are required.' };
  }

  const { data, error } = await auth.supabase.rpc('owner_reply_accountant_query', {
    p_query_id: cleanId,
    p_reply: cleanReply,
  });

  if (error) {
    return {
      success: false,
      error: friendlyAccountantError(
        error.message,
        (error as { code?: string }).code,
        'Failed to reply to accountant query.'
      ),
    };
  }

  const row = asObject(data);
  return { success: true, query: row ? mapAccountantActivityRow(row) : undefined };
}

export async function clearAccountantQuery(
  accessToken: string,
  queryId: string
): Promise<{ success: boolean; query?: AccountantActivityItem; error?: string }> {
  const auth = await authenticate(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const cleanId = typeof queryId === 'string' ? queryId.trim() : '';
  if (!cleanId) return { success: false, error: 'Query ID is required.' };

  const { data, error } = await auth.supabase.rpc('accountant_clear_query', {
    p_query_id: cleanId,
  });

  if (error) {
    return {
      success: false,
      error: friendlyAccountantError(
        error.message,
        (error as { code?: string }).code,
        'Failed to clear accountant query.'
      ),
    };
  }

  const row = asObject(data);
  return { success: true, query: row ? mapAccountantActivityRow(row) : undefined };
}

export async function listAccountantActivity(input: {
  role: 'owner' | 'accountant';
  engagementId?: string;
  accessToken?: string;
}): Promise<{ success: boolean; items: AccountantActivityItem[]; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, items: [], error: auth.error || 'Authentication required.' };
  }

  let query = auth.supabase.from('accountant_queries_and_activity').select('*');
  if (input.role === 'owner') {
    query = query.eq('owner_user_id', auth.user.id);
  }
  const cleanEngId = typeof input.engagementId === 'string' ? input.engagementId.trim() : '';
  if (cleanEngId) {
    query = query.eq('engagement_id', cleanEngId);
  }

  const { data, error } = await query.order('created_at', { ascending: false }).limit(200);
  if (error) {
    return {
      success: false,
      items: [],
      error: error.message || 'Failed to load accountant activity.',
    };
  }

  return {
    success: true,
    items: (data || []).map((row) => mapAccountantActivityRow(row as Record<string, any>)),
  };
}

export async function logAccountantExportEvent(
  input: LogAccountantExportInput
): Promise<{ success: boolean; event?: AccountantActivityItem; error?: string }> {
  const auth = await authenticate(input?.accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }

  const engagementId = typeof input?.engagementId === 'string' ? input.engagementId.trim() : '';
  const exportType = typeof input?.exportType === 'string' ? input.exportType.trim() : '';
  if (!engagementId || !exportType) {
    return { success: false, error: 'Engagement ID and export type are required.' };
  }

  if (/(json_backup|full_json|tenant_statement)/i.test(exportType)) {
    return { success: false, error: 'Export type is not permitted for accountant engagements.' };
  }

  const { data, error } = await auth.supabase.rpc('accountant_log_export_event', {
    p_engagement_id: engagementId,
    p_export_type: exportType,
    p_tax_year: input.taxYear?.trim() || null,
    p_entity_filter: input.entityFilter?.trim() || null,
  });

  if (error) {
    return {
      success: false,
      error: friendlyAccountantError(
        error.message,
        (error as { code?: string }).code,
        'Exports are not permitted for this engagement.'
      ),
    };
  }

  const row = asObject(data);
  return { success: true, event: row ? mapAccountantActivityRow(row) : undefined };
}
