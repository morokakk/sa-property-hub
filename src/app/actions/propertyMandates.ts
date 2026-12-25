'use server';

import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import type {
  BulkCreatePropertyMandatesInput,
  BulkCreatePropertyMandatesResult,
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
import {
  generateBulkMandateInviteEmailHtml,
  generateMandateInviteEmailHtml,
} from '@/lib/email/mandateInviteEmailTemplate';
import { resolveTrustedAppOrigin } from '@/lib/url/resolveTrustedAppOrigin';
import {
  checkPersistentRateLimit,
  type PersistentRateLimitResult,
} from '@/lib/security/persistentRateLimit';

const VALID_ACCESS_LEVELS = new Set<MandateAccessLevel>(['ops_manager', 'full_agent']);
const VALID_COLLECTION_MODELS = new Set<MandateCollectionModel>(['owner_direct', 'agency_trust']);
const VALID_COMMISSION_BASES = new Set<MandateCommissionBasis>([
  'collected_rent',
  'contractual_rent',
  'fixed_fee',
]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INVITE_EMAIL_MAX_PER_HOUR = 3;
const INVITE_EMAIL_WINDOW_SECONDS = 60 * 60;

async function checkInviteEmailRateLimit(key: string): Promise<PersistentRateLimitResult> {
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.ENABLE_MANDATE_RATE_LIMIT_IN_TEST !== 'true'
  ) {
    return {
      allowed: true,
      remaining: INVITE_EMAIL_MAX_PER_HOUR,
      retryAfterSeconds: 0,
      backend: 'memory',
    };
  }
  return checkPersistentRateLimit({
    bucketKey: `invite:${key}`,
    maxRequests: INVITE_EMAIL_MAX_PER_HOUR,
    windowSeconds: INVITE_EMAIL_WINDOW_SECONDS,
  });
}

function buildInviteUrl(inviteToken: string, appOrigin?: string): string {
  const base = resolveTrustedAppOrigin(appOrigin);
  return `${base}/invite/${encodeURIComponent(inviteToken)}`;
}

async function expirePastDueMandatesForProperties(
  supabase: SupabaseClient | null,
  ownerUserId: string,
  propertyIds: string[],
  today: string
): Promise<void> {
  if (!supabase || propertyIds.length === 0) return;
  try {
    await supabase
      .from('property_mandates')
      .update({ status: 'expired', updated_at: new Date().toISOString() })
      .eq('owner_user_id', ownerUserId)
      .in('property_id', propertyIds)
      .in('status', ['pending', 'active'])
      .lt('expires_at', today);
  } catch {
    // Non-blocking fallback; uniqueness constraint errors still surface cleanly
  }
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
  const rateLimit = await checkInviteEmailRateLimit(params.mandateId);
  if (!rateLimit.allowed) {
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

  // Flip past-due pending/active mandates to 'expired' so partial unique indexes allow re-delegation (P0-6)
  await expirePastDueMandatesForProperties(supabase, user.id, [propertyId], today);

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

export async function bulkCreatePropertyMandates(
  accessToken: string,
  input: BulkCreatePropertyMandatesInput
): Promise<BulkCreatePropertyMandatesResult> {
  const emptyFail = (
    error: string,
    extra?: Partial<BulkCreatePropertyMandatesResult>
  ): BulkCreatePropertyMandatesResult => ({
    success: false,
    createdMandates: [],
    skippedPropertyIds: [],
    skippedPropertyNames: [],
    failedCount: 0,
    error,
    ...extra,
  });

  const auth = await verifyAuthenticatedUser(accessToken);
  if (!auth.user || !auth.supabase) {
    return emptyFail(auth.error || 'Authentication required.');
  }
  const { user, supabase } = auth;

  const uniquePropertyIds = Array.from(
    new Set(
      (Array.isArray(input?.propertyIds) ? input.propertyIds : [])
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0)
    )
  );
  if (uniquePropertyIds.length === 0) {
    return emptyFail('Select at least one property to delegate.');
  }
  if (uniquePropertyIds.length > 50) {
    return emptyFail('Bulk delegation is limited to 50 properties per batch.');
  }

  const normalizedEmail =
    typeof input?.managerEmail === 'string' ? input.managerEmail.trim().toLowerCase() : '';
  if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail)) {
    return emptyFail('A valid manager email address is required.');
  }

  const ownerEmail = (user.email || '').trim().toLowerCase();
  if (ownerEmail && normalizedEmail === ownerEmail) {
    return emptyFail('You cannot delegate properties to your own account.');
  }

  if (!VALID_ACCESS_LEVELS.has(input.accessLevel)) {
    return emptyFail('Invalid access level.');
  }

  const collectionModel: MandateCollectionModel = input.collectionModel ?? 'owner_direct';
  if (!VALID_COLLECTION_MODELS.has(collectionModel)) {
    return emptyFail('Invalid collection model.');
  }

  const commissionBasis: MandateCommissionBasis = input.commissionBasis ?? 'collected_rent';
  if (!VALID_COMMISSION_BASES.has(commissionBasis)) {
    return emptyFail('Invalid commission basis.');
  }

  const commissionPercent = input.commissionPercent ?? 8;
  if (
    typeof commissionPercent !== 'number' ||
    Number.isNaN(commissionPercent) ||
    commissionPercent < 0 ||
    commissionPercent > 50
  ) {
    return emptyFail('Commission percentage must be between 0% and 50%.');
  }

  const fixedMonthlyFeeZAR =
    input.fixedMonthlyFeeZAR === undefined || input.fixedMonthlyFeeZAR === null
      ? null
      : Number(input.fixedMonthlyFeeZAR);
  if (fixedMonthlyFeeZAR !== null && (Number.isNaN(fixedMonthlyFeeZAR) || fixedMonthlyFeeZAR < 0)) {
    return emptyFail('Fixed monthly fee must be zero or positive.');
  }

  const today = getTodayIsoDate();
  const expiresAt = typeof input.expiresAt === 'string' ? input.expiresAt.trim() : '';
  if (!ISO_DATE_RE.test(expiresAt) || expiresAt < today) {
    return emptyFail('Mandate expiry date must be today or in the future (YYYY-MM-DD).');
  }

  const startsAt =
    typeof input.startsAt === 'string' && ISO_DATE_RE.test(input.startsAt.trim())
      ? input.startsAt.trim()
      : today;

  // Verify owned properties in cloud
  const { data: ownedRows, error: propErr } = await supabase
    .from('properties')
    .select('id, title, city')
    .eq('user_id', user.id)
    .in('id', uniquePropertyIds);

  if (propErr) {
    return emptyFail(propErr.message || 'Failed to verify properties in your cloud portfolio.');
  }

  const ownedById = new Map<string, { id: string; title: string; city: string }>();
  for (const row of ownedRows || []) {
    ownedById.set(String(row.id), {
      id: String(row.id),
      title: String(row.title || 'Rental Property'),
      city: String(row.city || 'South Africa'),
    });
  }

  if (ownedById.size === 0) {
    return emptyFail(
      'Selected properties were not found in your cloud portfolio. Sync first before delegating.',
      { needsCloudSync: true, failedCount: uniquePropertyIds.length, missingPropertyIds: uniquePropertyIds }
    );
  }

  // Track partially unsynced property IDs (Guardrail #3)
  const missingPropertyIds = uniquePropertyIds.filter((id) => !ownedById.has(id));
  const ownedIds = Array.from(ownedById.keys());

  // Flip past-due pending/active mandates to 'expired' before uniqueness checks (P0-6)
  await expirePastDueMandatesForProperties(supabase, user.id, ownedIds, today);

  // Pre-check BOTH partial unique indexes so duplicates never fail the batch with 23505
  const { data: existingMandates, error: existingErr } = await supabase
    .from('property_mandates')
    .select('property_id, manager_email, collection_model, status')
    .eq('owner_user_id', user.id)
    .in('property_id', ownedIds)
    .in('status', ['pending', 'active'])
    .gte('expires_at', today);

  if (existingErr) {
    return emptyFail(existingErr.message || 'Failed to check existing mandates.');
  }

  const alreadyHasManagerSet = new Set<string>();
  const alreadyHasAgencyTrustSet = new Set<string>();
  for (const m of existingMandates || []) {
    const pid = String(m.property_id);
    if (String(m.manager_email || '').trim().toLowerCase() === normalizedEmail) {
      alreadyHasManagerSet.add(pid);
    }
    if (m.collection_model === 'agency_trust') {
      alreadyHasAgencyTrustSet.add(pid);
    }
  }

  const eligibleProps: Array<{ id: string; title: string; city: string; inviteToken: string }> = [];
  const skippedPropertyIds: string[] = [];
  const skippedPropertyNames: string[] = [];

  for (const pid of ownedIds) {
    const prop = ownedById.get(pid)!;
    const dupManager = alreadyHasManagerSet.has(pid);
    const dupAgencyTrust = collectionModel === 'agency_trust' && alreadyHasAgencyTrustSet.has(pid);
    if (dupManager || dupAgencyTrust) {
      skippedPropertyIds.push(pid);
      skippedPropertyNames.push(prop.title);
      continue;
    }
    eligibleProps.push({
      ...prop,
      inviteToken: crypto.randomBytes(24).toString('hex'),
    });
  }

  let createdMandates: PropertyMandate[] = [];
  let failedCount = missingPropertyIds.length;
  const createdEmailItems: Array<{ title: string; city: string; inviteUrl: string }> = [];

  if (eligibleProps.length > 0) {
    const rowsToInsert = eligibleProps.map((p) => ({
      owner_user_id: user.id,
      property_id: p.id,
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
      invite_token: p.inviteToken,
    }));

    const { data: insertedRows, error: insertErr } = await supabase
      .from('property_mandates')
      .insert(rowsToInsert)
      .select('*');

    if (insertErr || !insertedRows) {
      return {
        success: false,
        createdMandates: [],
        skippedPropertyIds,
        skippedPropertyNames,
        missingPropertyIds,
        failedCount: failedCount + eligibleProps.length,
        error: insertErr?.message || 'Failed to create bulk property mandates.',
      };
    }

    createdMandates = insertedRows.map((row: Record<string, any>) => mapMandateRow(row));
    const propById = new Map(eligibleProps.map((p) => [p.id, p]));

    for (const mandate of createdMandates) {
      const prop = propById.get(mandate.propertyId);
      const token = mandate.inviteToken || prop?.inviteToken || '';
      if (token) {
        createdEmailItems.push({
          title: prop?.title || 'Rental Property',
          city: prop?.city || 'South Africa',
          inviteUrl: buildInviteUrl(token, input.appOrigin),
        });
      }
      await logMandateAudit(supabase, {
        mandateId: mandate.id,
        ownerUserId: user.id,
        propertyId: mandate.propertyId,
        actorUserId: user.id,
        category: 'mandate_created',
        title: `Bulk mandate invite created for ${normalizedEmail}`,
        payload: {
          accessLevel: mandate.accessLevel,
          collectionModel: mandate.collectionModel,
          expiresAt: mandate.expiresAt,
          bulkBatchSize: createdMandates.length,
        },
      });
    }
  }

  // Send ONE consolidated email listing all newly delegated properties
  let emailSent: boolean | undefined;
  let emailError: string | undefined;

  if (createdEmailItems.length > 0) {
    const rateKey = `bulk:${user.id}:${normalizedEmail}`;
    const rateLimit = await checkInviteEmailRateLimit(rateKey);
    if (!rateLimit.allowed) {
      emailSent = false;
      emailError = 'Rate limit reached: maximum 3 bulk invite emails per hour for this manager.';
    } else {
      const apiKey = process.env.RESEND_API_KEY?.trim();
      if (!apiKey) {
        emailSent = false;
        emailError = 'Email service is not configured on this server. Share the invite links manually.';
      } else {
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

        const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';
        try {
          const resend = new Resend(apiKey);
          const html = generateBulkMandateInviteEmailHtml({
            ownerEntityName,
            properties: createdEmailItems,
            accessLevel: input.accessLevel,
            collectionModel,
            expiresAt,
            primaryUrl: createdEmailItems[0].inviteUrl,
          });

          const { error: sendErr } = await resend.emails.send({
            from: fromEmail,
            to: [normalizedEmail],
            subject:
              createdEmailItems.length === 1
                ? `Property Management Mandate Invitation — ${createdEmailItems[0].title}`
                : `Property Management Mandate Invitations — ${createdEmailItems.length} Properties`,
            html,
          });

          if (sendErr) {
            emailSent = false;
            emailError = sendErr.message || 'Failed to send consolidated invite email.';
          } else {
            emailSent = true;
          }
        } catch (err: unknown) {
          emailSent = false;
          emailError = err instanceof Error ? err.message : 'Unexpected email dispatch error.';
        }
      }
    }
  }

  return {
    success: true,
    createdMandates,
    skippedPropertyIds,
    skippedPropertyNames,
    missingPropertyIds,
    failedCount,
    emailSent,
    emailError,
    needsCloudSync: missingPropertyIds.length > 0,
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
  const { user, supabase, isServiceRole } = auth;
  const userEmail = (user.email || '').trim().toLowerCase();
  const today = getTodayIsoDate();

  // Preferred path: POPIA-safe SECURITY DEFINER RPC joining only title & city.
  // Works with user JWT regardless of whether SUPABASE_SERVICE_ROLE_KEY is set.
  const userClient = getUserScopedSupabaseClient(accessToken);
  if (userClient && typeof (userClient as any).rpc === 'function') {
    const rpcRes = await (userClient as any).rpc('get_incoming_mandates_with_property');
    if (rpcRes && !rpcRes.error && Array.isArray(rpcRes.data)) {
      const dedup = new Map<string, PropertyMandate>();
      for (const row of rpcRes.data) {
        const mapped = mapMandateRow(row, today);
        if (!dedup.has(mapped.id)) {
          dedup.set(mapped.id, mapped);
        }
      }
      return { success: true, mandates: Array.from(dedup.values()) };
    }
  }

  // Fallback path (legacy environments / unit-test mocks without RPC stubbed)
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

  const dedup = new Map<string, PropertyMandate>();
  for (const row of [...(byUserRes.data || []), ...(byEmailRes.data || [])]) {
    const mapped = mapMandateRow(row, today);
    if (!dedup.has(mapped.id)) {
      dedup.set(mapped.id, mapped);
    }
  }

  const mandates = Array.from(dedup.values());

  // Best-effort service-role enrichment of POPIA-safe title/city when RPC is unavailable
  if (isServiceRole && mandates.length > 0) {
    const propIds = Array.from(new Set(mandates.map((m) => m.propertyId).filter(Boolean)));
    if (propIds.length > 0) {
      try {
        const propQuery: any = supabase
          .from('properties')
          .select('user_id, id, title, city');
        if (typeof propQuery?.in === 'function') {
          const { data: propRows } = await propQuery.in('id', propIds);
          const metaByKey = new Map<string, { title?: string; city?: string }>();
          for (const p of propRows || []) {
            metaByKey.set(`${String(p.user_id)}:${String(p.id)}`, {
              title: typeof p.title === 'string' && p.title.trim() ? p.title.trim() : undefined,
              city: typeof p.city === 'string' && p.city.trim() ? p.city.trim() : undefined,
            });
          }
          for (const m of mandates) {
            const meta = metaByKey.get(`${m.ownerUserId}:${m.propertyId}`);
            if (meta) {
              if (!m.propertyTitle && meta.title) m.propertyTitle = meta.title;
              if (!m.propertyCity && meta.city) m.propertyCity = meta.city;
            }
          }
        }
      } catch {
        // Non-blocking fallback
      }
    }
  }

  return { success: true, mandates };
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
