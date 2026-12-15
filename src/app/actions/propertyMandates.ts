'use server';

import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import type {
  CreatePropertyMandateInput,
  ManagedRentalProperty,
  MandateAccessLevel,
  MandateCollectionModel,
  MandateCommissionBasis,
  PropertyMandate,
  StatementIssuerProfile,
  UpdatePropertyMandateAccessLevelInput,
  UpdatePropertyMandateInput,
} from '@/types/mandates';
import {
  getTodayIsoDate,
  mapMandateRow,
  projectManagedRentalProperty,
} from '@/lib/mandates/projectManagedRentalProperty';
import { generateMandateInviteEmailHtml } from '@/lib/email/mandateInviteEmailTemplate';

const VALID_ACCESS_LEVELS = new Set<MandateAccessLevel>(['ops_manager', 'full_agent']);
const VALID_COLLECTION_MODELS = new Set<MandateCollectionModel>(['owner_direct', 'agency_trust']);
const VALID_COMMISSION_BASES = new Set<MandateCommissionBasis>([
  'collected_rent',
  'contractual_rent',
  'fixed_fee',
]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const inviteEmailRateMap = new Map<string, number[]>();
const INVITE_EMAIL_MAX_PER_HOUR = 3;
const ONE_HOUR_MS = 60 * 60 * 1000;

function checkInviteEmailRateLimit(mandateId: string): boolean {
  if (process.env.NODE_ENV === 'test') {
    return true;
  }
  const now = Date.now();
  const recent = (inviteEmailRateMap.get(mandateId) || []).filter((ts) => now - ts < ONE_HOUR_MS);
  if (recent.length >= INVITE_EMAIL_MAX_PER_HOUR) {
    inviteEmailRateMap.set(mandateId, recent);
    return false;
  }
  recent.push(now);
  inviteEmailRateMap.set(mandateId, recent);
  return true;
}

function buildInviteUrl(inviteToken: string, appOrigin?: string): string {
  const rawOrigin =
    (typeof appOrigin === 'string' && /^https?:\/\//i.test(appOrigin.trim()) ? appOrigin.trim() : '') ||
    (process.env.NEXT_PUBLIC_SITE_URL || '').trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : '') ||
    'https://moremelaproperties.co.za';
  const base = rawOrigin.replace(/\/+$/, '');
  return `${base}/invite/${encodeURIComponent(inviteToken)}`;
}

async function dispatchMandateInviteEmail(params: {
  mandateId: string;
  toEmail: string;
  ownerEntityName: string;
  propertyTitle: string;
  propertyCity: string;
  accessLevel: MandateAccessLevel;
  collectionModel: MandateCollectionModel;
  expiresAt: string;
  inviteUrl: string;
}): Promise<{ emailSent: boolean; emailError?: string }> {
  if (!checkInviteEmailRateLimit(params.mandateId)) {
    return {
      emailSent: false,
      emailError: 'Rate limit reached: maximum 3 invite emails per hour for this mandate.',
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
    const html = generateMandateInviteEmailHtml({
      ownerEntityName: params.ownerEntityName,
      propertyTitle: params.propertyTitle,
      propertyCity: params.propertyCity,
      accessLevel: params.accessLevel,
      collectionModel: params.collectionModel,
      expiresAt: params.expiresAt,
      inviteUrl: params.inviteUrl,
    });

    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [params.toEmail],
      subject: `Property Management Mandate Invitation — ${params.propertyTitle}`,
      html,
    });

    if (error) {
      return {
        emailSent: false,
        emailError: error.message || 'Failed to send invite email.',
      };
    }

    return { emailSent: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected email dispatch error.';
    return { emailSent: false, emailError: message };
  }
}

function getServiceSupabaseClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceKey) {
    return null;
  }

  return createClient(supabaseUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getUserScopedSupabaseClient(accessToken: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return null;
  }

  return createClient(supabaseUrl, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken.trim()}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function verifyAuthenticatedUser(accessToken: string) {
  if (!accessToken || typeof accessToken !== 'string' || accessToken.trim().length === 0) {
    return { user: null, supabase: null, isServiceRole: false, error: 'Authentication required.' };
  }

  const serviceClient = getServiceSupabaseClient();
  const isServiceRole = Boolean(serviceClient);
  const supabase = serviceClient || getUserScopedSupabaseClient(accessToken);

  if (!supabase) {
    return { user: null, supabase: null, isServiceRole: false, error: 'Cloud service is not configured.' };
  }

  const { data, error } = await supabase.auth.getUser(accessToken.trim());
  if (error || !data?.user) {
    return { user: null, supabase: null, isServiceRole: false, error: 'Invalid or expired session.' };
  }

  return { user: data.user, supabase, isServiceRole, error: null };
}

async function logMandateAudit(
  supabase: ReturnType<typeof createClient<any>>,
  entry: {
    mandateId: string;
    ownerUserId: string;
    propertyId: string;
    actorUserId: string;
    category: string;
    title: string;
    body?: string;
    payload?: Record<string, unknown>;
  }
) {
  try {
    await supabase.from('mandate_activity_and_notifications').insert({
      mandate_id: entry.mandateId,
      owner_user_id: entry.ownerUserId,
      property_id: entry.propertyId,
      actor_user_id: entry.actorUserId,
      kind: 'audit',
      category: entry.category,
      title: entry.title,
      body: entry.body ?? null,
      payload: entry.payload ?? {},
      status: 'resolved',
    });
  } catch (err) {
    console.warn('logMandateAudit failed:', err);
  }
}

export async function createPropertyMandate(
  accessToken: string,
  input: CreatePropertyMandateInput
): Promise<{
  success: boolean;
  mandate?: PropertyMandate;
  inviteUrl?: string;
  emailSent?: boolean;
  emailError?: string;
  error?: string;
}> {
  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;

  const propertyId = typeof input?.propertyId === 'string' ? input.propertyId.trim() : '';
  if (!propertyId) {
    return { success: false, error: 'Property ID is required.' };
  }

  const normalizedEmail =
    typeof input?.managerEmail === 'string' ? input.managerEmail.trim().toLowerCase() : '';
  if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail)) {
    return { success: false, error: 'A valid manager email address is required.' };
  }

  const ownerEmail = (user.email || '').trim().toLowerCase();
  if (ownerEmail && normalizedEmail === ownerEmail) {
    return { success: false, error: 'You cannot delegate a property to your own account.' };
  }

  if (!VALID_ACCESS_LEVELS.has(input.accessLevel)) {
    return { success: false, error: 'Invalid access level.' };
  }

  const collectionModel: MandateCollectionModel = input.collectionModel ?? 'owner_direct';
  if (!VALID_COLLECTION_MODELS.has(collectionModel)) {
    return { success: false, error: 'Invalid collection model.' };
  }

  const commissionBasis: MandateCommissionBasis = input.commissionBasis ?? 'collected_rent';
  if (!VALID_COMMISSION_BASES.has(commissionBasis)) {
    return { success: false, error: 'Invalid commission basis.' };
  }

  const commissionPercent = input.commissionPercent ?? 8;
  if (typeof commissionPercent !== 'number' || Number.isNaN(commissionPercent) || commissionPercent < 0 || commissionPercent > 50) {
    return { success: false, error: 'Commission percentage must be between 0% and 50%.' };
  }

  const fixedMonthlyFeeZAR =
    input.fixedMonthlyFeeZAR === undefined || input.fixedMonthlyFeeZAR === null
      ? null
      : Number(input.fixedMonthlyFeeZAR);
  if (fixedMonthlyFeeZAR !== null && (Number.isNaN(fixedMonthlyFeeZAR) || fixedMonthlyFeeZAR < 0)) {
    return { success: false, error: 'Fixed monthly fee must be zero or positive.' };
  }

  const today = getTodayIsoDate();
  const expiresAt = typeof input.expiresAt === 'string' ? input.expiresAt.trim() : '';
  if (!ISO_DATE_RE.test(expiresAt) || expiresAt < today) {
    return { success: false, error: 'Mandate expiry date must be today or in the future (YYYY-MM-DD).' };
  }

  const startsAt =
    typeof input.startsAt === 'string' && ISO_DATE_RE.test(input.startsAt.trim())
      ? input.startsAt.trim()
      : today;

  // Verify caller owns (user.id, propertyId) in public.properties
  const { data: ownedProp, error: propErr } = await supabase
    .from('properties')
    .select('id, title, city')
    .eq('user_id', user.id)
    .eq('id', propertyId)
    .maybeSingle();

  if (propErr || !ownedProp) {
    return { success: false, error: 'Property not found in your cloud portfolio. Sync first before delegating.' };
  }

  const inviteToken = crypto.randomBytes(24).toString('hex');

  const { data: inserted, error: insertErr } = await supabase
    .from('property_mandates')
    .insert({
      owner_user_id: user.id,
      property_id: propertyId,
      manager_email: normalizedEmail,
      access_level: input.accessLevel,
      status: 'pending',
      collection_model: collectionModel,
      commission_basis: commissionBasis,
      commission_percent: commissionPercent,
      fixed_monthly_fee_zar: fixedMonthlyFeeZAR,
      vat_applicable: input.vatApplicable ?? true,
      starts_at: startsAt,
      expires_at: expiresAt,
      invite_token: inviteToken,
    })
    .select('*')
    .single();

  if (insertErr || !inserted) {
    return {
      success: false,
      error: insertErr?.message || 'Failed to create property mandate.',
    };
  }

  const mandate = mapMandateRow(inserted);
  await logMandateAudit(supabase, {
    mandateId: mandate.id,
    ownerUserId: user.id,
    propertyId,
    actorUserId: user.id,
    category: 'mandate_created',
    title: `Mandate invite created for ${normalizedEmail}`,
    payload: {
      accessLevel: mandate.accessLevel,
      collectionModel: mandate.collectionModel,
      expiresAt: mandate.expiresAt,
    },
  });

  // Best-effort owner entity name lookup for the invite email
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

  const inviteUrl = buildInviteUrl(inviteToken, input.appOrigin);
  const emailResult = await dispatchMandateInviteEmail({
    mandateId: mandate.id,
    toEmail: normalizedEmail,
    ownerEntityName,
    propertyTitle: String(ownedProp.title || 'Rental Property'),
    propertyCity: String(ownedProp.city || 'South Africa'),
    accessLevel: mandate.accessLevel,
    collectionModel: mandate.collectionModel,
    expiresAt: mandate.expiresAt,
    inviteUrl,
  });

  return {
    success: true,
    mandate,
    inviteUrl,
    emailSent: emailResult.emailSent,
    emailError: emailResult.emailError,
  };
}

export async function listOwnerMandates(
  accessToken: string,
  propertyId?: string
): Promise<{ success: boolean; mandates: PropertyMandate[]; error?: string }> {
  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, mandates: [], error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;

  let query = supabase
    .from('property_mandates')
    .select('*')
    .eq('owner_user_id', user.id)
    .order('created_at', { ascending: false });

  if (propertyId && propertyId.trim().length > 0) {
    query = query.eq('property_id', propertyId.trim());
  }

  const { data, error } = await query;
  if (error) {
    return { success: false, mandates: [], error: error.message || 'Failed to load owner mandates.' };
  }

  const today = getTodayIsoDate();
  const mandates = (data || []).map((row) => mapMandateRow(row, today));
  return { success: true, mandates };
}

export async function listIncomingMandates(
  accessToken: string
): Promise<{ success: boolean; mandates: PropertyMandate[]; error?: string }> {
  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, mandates: [], error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;
  const userEmail = (user.email || '').trim().toLowerCase();

  const [byUserRes, byEmailRes] = await Promise.all([
    supabase
      .from('property_mandates')
      .select('*')
      .eq('manager_user_id', user.id)
      .order('created_at', { ascending: false }),
    userEmail
      ? supabase
          .from('property_mandates')
          .select('*')
          .eq('status', 'pending')
          .eq('manager_email', userEmail)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (byUserRes.error) {
    return { success: false, mandates: [], error: byUserRes.error.message };
  }
  if (byEmailRes.error) {
    return { success: false, mandates: [], error: byEmailRes.error.message };
  }

  const today = getTodayIsoDate();
  const dedup = new Map<string, PropertyMandate>();
  for (const row of [...(byUserRes.data || []), ...(byEmailRes.data || [])]) {
    const mapped = mapMandateRow(row, today);
    if (!dedup.has(mapped.id)) {
      dedup.set(mapped.id, mapped);
    }
  }

  return { success: true, mandates: Array.from(dedup.values()) };
}

export async function respondToMandateInvite(
  accessToken: string,
  mandateId: string,
  decision: 'accept' | 'decline',
  inviteToken?: string
): Promise<{ success: boolean; mandate?: PropertyMandate; error?: string }> {
  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;

  const userEmail = (user.email || '').trim().toLowerCase();
  if (!userEmail) {
    return { success: false, error: 'Your account must have a verified email to respond to a mandate.' };
  }

  if (decision !== 'accept' && decision !== 'decline') {
    return { success: false, error: 'Invalid decision.' };
  }

  const today = getTodayIsoDate();

  // When running without SUPABASE_SERVICE_ROLE_KEY, invoke the SECURITY DEFINER RPC
  // under the authenticated manager's JWT so Postgres verifies auth.uid() & email atomically.
  if (!auth.isServiceRole) {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('respond_to_property_mandate', {
      p_mandate_id: mandateId,
      p_decision: decision,
      p_invite_token: inviteToken ?? null,
    });

    if (rpcErr || !rpcData || typeof rpcData !== 'object') {
      return {
        success: false,
        error: rpcErr?.message || 'Failed to update mandate invitation.',
      };
    }

    const payload = rpcData as { success?: boolean; mandate?: Record<string, any>; error?: string };
    if (!payload.success || !payload.mandate) {
      return {
        success: false,
        error: payload.error || 'Failed to update mandate invitation.',
      };
    }

    return {
      success: true,
      mandate: mapMandateRow(payload.mandate, today),
    };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('property_mandates')
    .select('*')
    .eq('id', mandateId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { success: false, error: 'Mandate invitation not found.' };
  }

  if (existing.status !== 'pending') {
    return { success: false, error: 'This mandate invitation is no longer pending.' };
  }

  if (String(existing.manager_email || '').trim().toLowerCase() !== userEmail) {
    return { success: false, error: 'This invitation was issued to a different email address.' };
  }

  if (inviteToken !== undefined && inviteToken !== null && inviteToken !== '' && existing.invite_token !== inviteToken) {
    return { success: false, error: 'Invalid invitation token.' };
  }

  if (decision === 'accept' && String(existing.expires_at || '') < today) {
    return { success: false, error: 'This mandate invitation has already expired.' };
  }

  const nowIso = new Date().toISOString();
  const patch =
    decision === 'accept'
      ? {
          manager_user_id: user.id,
          status: 'active',
          updated_at: nowIso,
        }
      : {
          status: 'revoked',
          revoked_at: nowIso,
          updated_at: nowIso,
        };

  const { data: updated, error: updateErr } = await supabase
    .from('property_mandates')
    .update(patch)
    .eq('id', mandateId)
    .eq('status', 'pending')
    .select('*')
    .single();

  if (updateErr || !updated) {
    return { success: false, error: updateErr?.message || 'Failed to update mandate invitation.' };
  }

  const mandate = mapMandateRow(updated, today);
  await logMandateAudit(supabase, {
    mandateId: mandate.id,
    ownerUserId: mandate.ownerUserId,
    propertyId: mandate.propertyId,
    actorUserId: user.id,
    category: decision === 'accept' ? 'mandate_accepted' : 'mandate_declined',
    title:
      decision === 'accept'
        ? `Mandate accepted by ${userEmail}`
        : `Mandate declined by ${userEmail}`,
  });

  return { success: true, mandate };
}

export async function updateOrRevokeMandate(
  accessToken: string,
  mandateId: string,
  updates: UpdatePropertyMandateInput
): Promise<{ success: boolean; mandate?: PropertyMandate; error?: string }> {
  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;

  const { data: existing, error: fetchErr } = await supabase
    .from('property_mandates')
    .select('*')
    .eq('id', mandateId)
    .eq('owner_user_id', user.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { success: false, error: 'Mandate not found or you do not own this property.' };
  }

  if (existing.status === 'revoked') {
    return {
      success: false,
      error: 'Revoked mandates cannot be modified or renewed. Create a new mandate invite instead.',
    };
  }

  const today = getTodayIsoDate();
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: nowIso };
  let auditCategory = 'mandate_updated';
  let auditTitle = 'Mandate terms updated';

  if (updates.revoke === true || updates.status === 'revoked') {
    patch.status = 'revoked';
    patch.revoked_at = nowIso;
    auditCategory = 'mandate_revoked';
    auditTitle = `Mandate revoked for ${existing.manager_email}`;
  } else {
    if (updates.expiresAt !== undefined) {
      const nextExpiry = updates.expiresAt.trim();
      if (!ISO_DATE_RE.test(nextExpiry) || nextExpiry < today) {
        return { success: false, error: 'New expiry date must be today or in the future (YYYY-MM-DD).' };
      }
      patch.expires_at = nextExpiry;
      // Renewing an active or expired mandate restores active status; pending stays pending
      if (existing.status === 'active' || existing.status === 'expired') {
        patch.status = 'active';
      }
      auditCategory = 'mandate_renewed';
      auditTitle = `Mandate renewed through ${nextExpiry}`;
    }

    if (updates.accessLevel !== undefined) {
      if (!VALID_ACCESS_LEVELS.has(updates.accessLevel)) {
        return { success: false, error: 'Invalid access level.' };
      }
      patch.access_level = updates.accessLevel;
    }

    if (updates.collectionModel !== undefined) {
      if (!VALID_COLLECTION_MODELS.has(updates.collectionModel)) {
        return { success: false, error: 'Invalid collection model.' };
      }
      patch.collection_model = updates.collectionModel;
    }

    if (updates.commissionBasis !== undefined) {
      if (!VALID_COMMISSION_BASES.has(updates.commissionBasis)) {
        return { success: false, error: 'Invalid commission basis.' };
      }
      patch.commission_basis = updates.commissionBasis;
    }

    if (updates.commissionPercent !== undefined) {
      if (
        typeof updates.commissionPercent !== 'number' ||
        Number.isNaN(updates.commissionPercent) ||
        updates.commissionPercent < 0 ||
        updates.commissionPercent > 50
      ) {
        return { success: false, error: 'Commission percentage must be between 0% and 50%.' };
      }
      patch.commission_percent = updates.commissionPercent;
    }

    if (updates.fixedMonthlyFeeZAR !== undefined) {
      if (
        updates.fixedMonthlyFeeZAR !== null &&
        (Number.isNaN(Number(updates.fixedMonthlyFeeZAR)) || Number(updates.fixedMonthlyFeeZAR) < 0)
      ) {
        return { success: false, error: 'Fixed monthly fee must be zero or positive.' };
      }
      patch.fixed_monthly_fee_zar = updates.fixedMonthlyFeeZAR;
    }

    if (updates.vatApplicable !== undefined) {
      patch.vat_applicable = Boolean(updates.vatApplicable);
    }
  }

  const { data: updated, error: updateErr } = await supabase
    .from('property_mandates')
    .update(patch)
    .eq('id', mandateId)
    .eq('owner_user_id', user.id)
    .select('*')
    .single();

  if (updateErr || !updated) {
    return { success: false, error: updateErr?.message || 'Failed to update mandate.' };
  }

  const mandate = mapMandateRow(updated, today);
  await logMandateAudit(supabase, {
    mandateId: mandate.id,
    ownerUserId: user.id,
    propertyId: mandate.propertyId,
    actorUserId: user.id,
    category: auditCategory,
    title: auditTitle,
    payload: patch,
  });

  return { success: true, mandate };
}

export async function fetchManagedProperties(
  accessToken: string
): Promise<{ success: boolean; properties: ManagedRentalProperty[]; error?: string }> {
  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user) {
    return { success: false, properties: [], error: auth.error || 'Authentication required.' };
  }

  const userSupabase = getUserScopedSupabaseClient(accessToken);
  if (!userSupabase) {
    return { success: false, properties: [], error: 'Cloud service is not configured.' };
  }

  const { data, error } = await userSupabase.rpc('get_managed_properties');
  if (error) {
    return {
      success: false,
      properties: [],
      error: error.message || 'Failed to load managed properties.',
    };
  }

  const rows = Array.isArray(data) ? data : [];
  const today = getTodayIsoDate();
  const properties: ManagedRentalProperty[] = rows.map((row: Record<string, any>) => {
    const mandate = mapMandateRow(row.mandate || {}, today);
    const issuer = (row.statementIssuerProfile || {}) as StatementIssuerProfile;
    return projectManagedRentalProperty(row, mandate, issuer);
  });

  return { success: true, properties };
}

export async function resendPropertyMandateInvite(
  accessToken: string,
  mandateId: string,
  appOrigin?: string
): Promise<{
  success: boolean;
  emailSent: boolean;
  inviteUrl?: string;
  error?: string;
}> {
  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user || !auth.supabase) {
    return { success: false, emailSent: false, error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;

  const { data: existing, error: fetchErr } = await supabase
    .from('property_mandates')
    .select('*')
    .eq('id', mandateId)
    .eq('owner_user_id', user.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { success: false, emailSent: false, error: 'Mandate not found or you do not own it.' };
  }

  const today = getTodayIsoDate();
  const mandate = mapMandateRow(existing, today);
  if (mandate.status !== 'pending') {
    return {
      success: false,
      emailSent: false,
      error: 'Only pending mandate invitations can be resent.',
    };
  }

  if (!mandate.inviteToken) {
    return {
      success: false,
      emailSent: false,
      error: 'Invite token is missing for this mandate.',
    };
  }

  const { data: ownedProp } = await supabase
    .from('properties')
    .select('id, title, city')
    .eq('user_id', user.id)
    .eq('id', mandate.propertyId)
    .maybeSingle();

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

  const inviteUrl = buildInviteUrl(mandate.inviteToken, appOrigin);
  const emailResult = await dispatchMandateInviteEmail({
    mandateId: mandate.id,
    toEmail: mandate.managerEmail,
    ownerEntityName,
    propertyTitle: String(ownedProp?.title || 'Rental Property'),
    propertyCity: String(ownedProp?.city || 'South Africa'),
    accessLevel: mandate.accessLevel,
    collectionModel: mandate.collectionModel,
    expiresAt: mandate.expiresAt,
    inviteUrl,
  });

  if (emailResult.emailSent) {
    await logMandateAudit(supabase, {
      mandateId: mandate.id,
      ownerUserId: user.id,
      propertyId: mandate.propertyId,
      actorUserId: user.id,
      category: 'mandate_invite_resent',
      title: `Mandate invite email resent to ${mandate.managerEmail}`,
      payload: { expiresAt: mandate.expiresAt },
    });
  }

  return {
    success: emailResult.emailSent,
    emailSent: emailResult.emailSent,
    inviteUrl,
    error: emailResult.emailError,
  };
}

export async function updatePropertyMandateAccessLevel(
  input: UpdatePropertyMandateAccessLevelInput
): Promise<{
  success: boolean;
  mandate?: PropertyMandate;
  unchanged?: boolean;
  error?: string;
}> {
  const auth = await verifyAuthenticatedUser(input?.accessToken || '');
  if (!auth.user || !auth.supabase) {
    return { success: false, error: auth.error || 'Authentication required.' };
  }
  const { user, supabase } = auth;

  const mandateId = typeof input?.mandateId === 'string' ? input.mandateId.trim() : '';
  if (!mandateId) {
    return { success: false, error: 'Mandate ID is required.' };
  }

  if (!VALID_ACCESS_LEVELS.has(input.accessLevel)) {
    return { success: false, error: 'Invalid access level.' };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('property_mandates')
    .select('*')
    .eq('id', mandateId)
    .eq('owner_user_id', user.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { success: false, error: 'Mandate not found or you do not own this property.' };
  }

  const today = getTodayIsoDate();
  const effectiveMandate = mapMandateRow(existing, today);

  if (effectiveMandate.status !== 'active' && effectiveMandate.status !== 'pending') {
    return {
      success: false,
      error: `Cannot change access level on a ${effectiveMandate.status} mandate.`,
    };
  }

  if (effectiveMandate.accessLevel === input.accessLevel) {
    return { success: true, mandate: effectiveMandate, unchanged: true };
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error: updateErr } = await supabase
    .from('property_mandates')
    .update({
      access_level: input.accessLevel,
      updated_at: nowIso,
    })
    .eq('id', mandateId)
    .eq('owner_user_id', user.id)
    .select('*')
    .single();

  if (updateErr || !updated) {
    return {
      success: false,
      error: updateErr?.message || 'Failed to update mandate access level.',
    };
  }

  const mandate = mapMandateRow(updated, today);
  const oldLabel =
    effectiveMandate.accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager';
  const newLabel =
    input.accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager';

  await logMandateAudit(supabase, {
    mandateId: mandate.id,
    ownerUserId: user.id,
    propertyId: mandate.propertyId,
    actorUserId: user.id,
    category: 'mandate_role_changed',
    title: `Access level changed from ${oldLabel} to ${newLabel} for ${mandate.managerEmail}`,
    payload: {
      previousAccessLevel: effectiveMandate.accessLevel,
      newAccessLevel: input.accessLevel,
    },
  });

  return { success: true, mandate };
}
