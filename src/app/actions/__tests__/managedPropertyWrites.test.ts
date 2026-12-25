import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  managerLogMaintenance,
  managerLogMeterReading,
  managerRecordPayment,
  managerUpsertApplicant,
  createOwnerEscalation,
  listOwnerMandateActivity,
  markMandateNotificationsRead,
  listManagerSentEscalations,
} from '../managedPropertyWrites';
import {
  ESCALATION_RATE_LIMIT_MAX,
  resetOwnerEscalationRateLimits,
} from '@/lib/mandates/escalationRateLimit';

const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockResendSend = vi.fn();
const mockCreateClientCalls: Array<{ url: string; key: string; options: any }> = [];

let mockFromResult: { data: any; error: any } = { data: [], error: null };
let mockFromCalls: Array<{ table: string; calls: Array<{ op: string; args: any[] }> }> = [];

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: (...args: any[]) => mockResendSend(...args),
    };
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (url: string, key: string, options: any) => {
    mockCreateClientCalls.push({ url, key, options });
    return {
      auth: { getUser: (...args: any[]) => mockGetUser(...args) },
      rpc: (...args: any[]) => mockRpc(...args),
      from: (table: string) => {
        const record = { table, calls: [] as Array<{ op: string; args: any[] }> };
        mockFromCalls.push(record);
        const builder: any = {
          then: (resolve: (v: any) => any, reject?: (e: any) => any) =>
            Promise.resolve(mockFromResult).then(resolve, reject),
        };
        for (const op of ['select', 'update', 'in', 'eq', 'order', 'limit']) {
          builder[op] = (...args: any[]) => {
            record.calls.push({ op, args });
            return builder;
          };
        }
        return builder;
      },
    };
  },
}));

const MANAGER = { id: 'manager-1', email: 'agent@agency.co.za' };
const OWNER = { id: 'owner-1', email: 'owner@example.co.za' };

describe('managedPropertyWrites server actions (Phase 2A)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateClientCalls.length = 0;
    mockFromCalls = [];
    mockFromResult = { data: [], error: null };
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
    };
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.RESEND_API_KEY;
    resetOwnerEscalationRateLimits();
    mockGetUser.mockResolvedValue({ data: { user: MANAGER }, error: null });
  });

  it('rejects every action without an access token or with an invalid session', async () => {
    expect((await managerLogMaintenance({ propertyId: 'p1', issueDescription: 'x' })).success).toBe(false);
    expect(
      (await managerLogMeterReading({ propertyId: 'p1', utilityType: 'water', readingValue: 1 })).success
    ).toBe(false);
    expect(
      (await managerRecordPayment({ propertyId: 'p1', leaseId: 'l1', amountReceivedZAR: 100 })).success
    ).toBe(false);
    expect(
      (
        await createOwnerEscalation({
          mandateId: 'm1',
          propertyId: 'p1',
          category: 'general',
          title: 't',
          message: 'm',
        })
      ).success
    ).toBe(false);
    expect((await listOwnerMandateActivity()).success).toBe(false);
    expect((await markMandateNotificationsRead(['n1'])).success).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();

    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'jwt expired' } });
    const expired = await managerLogMaintenance({
      propertyId: 'p1',
      issueDescription: 'x',
      accessToken: 'expired-token',
    });
    expect(expired.success).toBe(false);
    expect(expired.error).toContain('Invalid or expired session');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('propagates the caller JWT (never a service-role key) when creating the Supabase client', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret';
    mockRpc.mockResolvedValueOnce({ data: { id: 'maint-1' }, error: null });

    await managerLogMaintenance({
      propertyId: 'prop-1',
      issueDescription: 'Leaking tap',
      accessToken: 'user-jwt-abc',
    });

    expect(mockCreateClientCalls).toHaveLength(1);
    expect(mockCreateClientCalls[0].key).toBe('anon-key');
    expect(mockCreateClientCalls[0].options.global.headers.Authorization).toBe('Bearer user-jwt-abc');
    expect(mockGetUser).toHaveBeenCalledWith('user-jwt-abc');
  });

  it('managerLogMaintenance validates input, forwards to the RPC, and returns only the sanitized entry', async () => {
    const blank = await managerLogMaintenance({
      propertyId: 'prop-1',
      issueDescription: '   ',
      accessToken: 'tok',
    });
    expect(blank.success).toBe(false);

    const negative = await managerLogMaintenance({
      propertyId: 'prop-1',
      issueDescription: 'Gate motor',
      costZAR: -10,
      accessToken: 'tok',
    });
    expect(negative.success).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();

    const entry = {
      id: 'maint-1',
      issueDescription: 'Leaking tap',
      category: 'Plumbing',
      costZAR: 450,
      status: 'Open',
      loggedByRole: 'manager',
    };
    mockRpc.mockResolvedValueOnce({ data: entry, error: null });
    const ok = await managerLogMaintenance({
      propertyId: 'prop-1',
      issueDescription: ' Leaking tap ',
      category: 'Plumbing',
      costZAR: 450,
      accessToken: 'tok',
    });
    expect(ok.success).toBe(true);
    expect(ok.log).toEqual(entry);
    expect(mockRpc).toHaveBeenCalledWith(
      'manager_add_maintenance_log',
      expect.objectContaining({
        p_property_id: 'prop-1',
        p_log: expect.objectContaining({ issueDescription: 'Leaking tap', category: 'Plumbing', costZAR: 450 }),
      })
    );
  });

  it('managerLogMeterReading validates utility type and reading value, then calls manager_add_meter_reading', async () => {
    const badType = await managerLogMeterReading({
      propertyId: 'prop-1',
      utilityType: 'gas' as any,
      readingValue: 10,
      accessToken: 'tok',
    });
    expect(badType.success).toBe(false);

    const negative = await managerLogMeterReading({
      propertyId: 'prop-1',
      utilityType: 'water',
      readingValue: -3,
      accessToken: 'tok',
    });
    expect(negative.success).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({
      data: { id: 'meter-1', utilityType: 'electricity', readingValue: 1500, consumption: 100 },
      error: null,
    });
    const ok = await managerLogMeterReading({
      propertyId: 'prop-1',
      utilityType: 'electricity',
      readingValue: 1500,
      previousReadingValue: 1400,
      accessToken: 'tok',
    });
    expect(ok.success).toBe(true);
    expect(ok.reading?.consumption).toBe(100);
    expect(mockRpc).toHaveBeenCalledWith(
      'manager_add_meter_reading',
      expect.objectContaining({
        p_property_id: 'prop-1',
        p_reading: expect.objectContaining({ utilityType: 'electricity', readingValue: 1500, previousReadingValue: 1400 }),
      })
    );
  });

  it('managerRecordPayment rejects non-positive amounts locally and surfaces an ops_manager rejection as a friendly error', async () => {
    const zero = await managerRecordPayment({
      propertyId: 'prop-1',
      leaseId: 'lease-1',
      amountReceivedZAR: 0,
      accessToken: 'tok',
    });
    expect(zero.success).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();

    // ops_manager is rejected by the RPC guard (42501)
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Unauthorized: active mandate with required access level not found.' },
    });
    const rejected = await managerRecordPayment({
      propertyId: 'prop-1',
      leaseId: 'lease-1',
      amountReceivedZAR: 1000,
      accessToken: 'tok',
    });
    expect(rejected.success).toBe(false);
    expect(rejected.error).toContain('active mandate');

    mockRpc.mockResolvedValueOnce({
      data: { id: 'pay-1', leaseId: 'lease-1', amountReceivedZAR: 1000, loggedByRole: 'manager' },
      error: null,
    });
    const ok = await managerRecordPayment({
      propertyId: 'prop-1',
      leaseId: 'lease-1',
      amountReceivedZAR: 1000,
      periodMonth: '2026-12',
      paymentMethod: 'EFT',
      accessToken: 'tok',
    });
    expect(ok.success).toBe(true);
    expect(ok.payment?.loggedByRole).toBe('manager');
    expect(mockRpc).toHaveBeenLastCalledWith(
      'manager_record_tenant_payment',
      expect.objectContaining({
        p_property_id: 'prop-1',
        p_payment: expect.objectContaining({ leaseId: 'lease-1', amountReceivedZAR: 1000, periodMonth: '2026-12' }),
      })
    );
  });

  it('createOwnerEscalation validates input, emails the owner via Resend, and never returns the owner email', async () => {
    const baseInput = {
      mandateId: 'mandate-1',
      propertyId: 'prop-1',
      category: 'maintenance_approval' as const,
      title: 'Geyser quote',
      message: 'Quote received for R6 500. Please approve.',
      estimatedCostZAR: 6500,
      accessToken: 'tok',
    };

    expect((await createOwnerEscalation({ ...baseInput, category: 'bogus' as any })).success).toBe(false);
    expect((await createOwnerEscalation({ ...baseInput, title: '  ' })).success).toBe(false);
    expect((await createOwnerEscalation({ ...baseInput, estimatedCostZAR: -1 })).success).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();

    const rpcPayload = {
      notification: {
        id: 'notif-1',
        mandateId: 'mandate-1',
        ownerUserId: 'owner-1',
        propertyId: 'prop-1',
        actorUserId: 'manager-1',
        kind: 'owner_alert',
        category: 'maintenance_approval',
        title: 'Geyser quote',
        body: 'Quote received for R6 500. Please approve.',
        payload: { estimatedCostZAR: 6500, managerEmail: 'agent@agency.co.za' },
        status: 'open',
        createdAt: '2026-12-15T09:00:00Z',
      },
      ownerEmail: 'owner-private@example.co.za',
      ownerEntityName: 'L&M Property Investments',
      propertyTitle: 'Homp',
      managerEmail: 'agent@agency.co.za',
    };

    // No RESEND_API_KEY -> escalation still saved, email gracefully skipped
    mockRpc.mockResolvedValueOnce({ data: rpcPayload, error: null });
    const noKey = await createOwnerEscalation(baseInput);
    expect(noKey.success).toBe(true);
    expect(noKey.emailSent).toBe(false);
    expect(noKey.emailError).toBeTruthy();
    expect(noKey.notification?.kind).toBe('owner_alert');
    expect(noKey.notification?.estimatedCostZAR).toBe(6500);
    expect(mockResendSend).not.toHaveBeenCalled();

    // With RESEND_API_KEY -> email dispatched to the owner, owner email never leaks to the client
    process.env.RESEND_API_KEY = 're_test_123';
    mockRpc.mockResolvedValueOnce({ data: rpcPayload, error: null });
    mockResendSend.mockResolvedValueOnce({ data: { id: 'email-1' }, error: null });
    const withKey = await createOwnerEscalation({ ...baseInput, appOrigin: 'https://moremelaproperties.co.za' });
    expect(withKey.success).toBe(true);
    expect(withKey.emailSent).toBe(true);
    expect(JSON.stringify(withKey)).not.toContain('owner-private@example.co.za');
    expect(mockResendSend).toHaveBeenCalledTimes(1);
    const sendArgs = mockResendSend.mock.calls[0][0];
    expect(sendArgs.to).toEqual(['owner-private@example.co.za']);
    expect(sendArgs.html).toContain('https://moremelaproperties.co.za/rentals');

    // Resend failure is non-blocking
    mockRpc.mockResolvedValueOnce({ data: rpcPayload, error: null });
    mockResendSend.mockResolvedValueOnce({ data: null, error: { message: 'Domain not verified' } });
    const failedEmail = await createOwnerEscalation(baseInput);
    expect(failedEmail.success).toBe(true);
    expect(failedEmail.emailSent).toBe(false);
    expect(failedEmail.emailError).toContain('Domain not verified');

    // RPC authorization failure
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Unauthorized: mandateId does not match active mandate for this property.' },
    });
    const denied = await createOwnerEscalation(baseInput);
    expect(denied.success).toBe(false);
    expect(denied.emailSent).toBe(false);
  });

  it('rate-limits createOwnerEscalation per (userId, propertyId) after 5 calls in 15 minutes before RPC/Resend', async () => {
    process.env.RESEND_API_KEY = 're_test_123';
    const baseInput = {
      mandateId: 'mandate-1',
      propertyId: 'prop-rate-1',
      category: 'maintenance_approval' as const,
      title: 'Burst alert',
      message: 'Testing rate limiter',
      accessToken: 'tok',
    };

    const rpcPayload = {
      notification: {
        id: 'notif-rl',
        mandateId: 'mandate-1',
        ownerUserId: 'owner-1',
        propertyId: 'prop-rate-1',
        actorUserId: 'manager-1',
        kind: 'owner_alert',
        category: 'maintenance_approval',
        title: 'Burst alert',
        body: 'Testing rate limiter',
        payload: { managerEmail: 'agent@agency.co.za' },
        status: 'open',
        createdAt: '2026-12-21T21:00:00Z',
      },
      ownerEmail: 'owner@example.co.za',
      ownerEntityName: 'Owner Trust',
      propertyTitle: 'Test Prop',
      managerEmail: 'agent@agency.co.za',
    };

    mockRpc.mockResolvedValue({ data: rpcPayload, error: null });
    mockResendSend.mockResolvedValue({ data: { id: 'email-rl' }, error: null });

    for (let i = 0; i < ESCALATION_RATE_LIMIT_MAX; i++) {
      const res = await createOwnerEscalation(baseInput);
      expect(res.success).toBe(true);
    }

    // 6th call for the same (manager-1, prop-rate-1) must be blocked before RPC & Resend
    const blocked = await createOwnerEscalation(baseInput);
    expect(blocked.success).toBe(false);
    expect(blocked.emailSent).toBe(false);
    expect(blocked.error).toContain('Too many owner notifications');
    expect(mockRpc).toHaveBeenCalledTimes(ESCALATION_RATE_LIMIT_MAX);
    expect(mockResendSend).toHaveBeenCalledTimes(ESCALATION_RATE_LIMIT_MAX);

    // A different property for the same user still succeeds independently
    const otherPropRes = await createOwnerEscalation({ ...baseInput, propertyId: 'prop-rate-2' });
    expect(otherPropRes.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(ESCALATION_RATE_LIMIT_MAX + 1);
  });

  it('enforces persistent Postgres consume_rate_limit retryAfterSeconds when SUPABASE_SERVICE_ROLE_KEY is set', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret';
    process.env.RESEND_API_KEY = 're_test_123';

    mockRpc.mockImplementation(async (fnName: string) => {
      if (fnName === 'consume_rate_limit') {
        return {
          data: [{ allowed: false, remaining: 0, retry_after_seconds: 125 }],
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const blocked = await createOwnerEscalation({
      mandateId: 'mandate-1',
      propertyId: 'prop-pg-rl',
      category: 'maintenance_approval',
      title: 'Alert',
      message: 'Blocked by Postgres limiter',
      accessToken: 'tok',
    });

    expect(blocked.success).toBe(false);
    expect(blocked.emailSent).toBe(false);
    expect(blocked.error).toContain('Too many owner notifications');
    expect(blocked.error).toContain('3 minutes');
    expect(mockRpc).toHaveBeenCalledWith('consume_rate_limit', {
      p_bucket_key: 'escalation:manager-1:prop-pg-rl',
      p_max_requests: ESCALATION_RATE_LIMIT_MAX,
      p_window_seconds: 900,
    });
    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it('listOwnerMandateActivity is owner-scoped and counts unread owner alerts', async () => {
    mockGetUser.mockResolvedValue({ data: { user: OWNER }, error: null });
    mockFromResult = {
      data: [
        {
          id: 'n1',
          mandate_id: 'm1',
          property_id: 'p1',
          actor_user_id: 'manager-1',
          kind: 'owner_alert',
          category: 'arrears_escalation',
          title: 'Arrears',
          body: 'Tenant 2 months behind',
          payload: { managerEmail: 'agent@agency.co.za' },
          status: 'open',
          created_at: '2026-12-15T09:00:00Z',
        },
        {
          id: 'n2',
          mandate_id: 'm1',
          property_id: 'p1',
          actor_user_id: 'manager-1',
          kind: 'owner_alert',
          category: 'general',
          title: 'FYI',
          body: null,
          payload: {},
          status: 'acknowledged',
          created_at: '2026-12-14T09:00:00Z',
        },
        {
          id: 'n3',
          mandate_id: 'm1',
          property_id: 'p1',
          actor_user_id: 'manager-1',
          kind: 'audit',
          category: 'manager_payment_logged',
          title: 'Payment logged',
          body: null,
          payload: {},
          status: 'resolved',
          created_at: '2026-12-13T09:00:00Z',
        },
      ],
      error: null,
    };

    const res = await listOwnerMandateActivity('tok-owner');
    expect(res.success).toBe(true);
    expect(res.items).toHaveLength(3);
    expect(res.unreadAlertCount).toBe(1);
    expect(res.items[0].managerEmail).toBe('agent@agency.co.za');

    const feedQuery = mockFromCalls.find((c) => c.table === 'mandate_activity_and_notifications');
    expect(feedQuery?.calls).toContainEqual({ op: 'eq', args: ['owner_user_id', 'owner-1'] });
  });

  it('markMandateNotificationsRead only acknowledges the caller\'s own open owner alerts', async () => {
    mockGetUser.mockResolvedValue({ data: { user: OWNER }, error: null });

    const empty = await markMandateNotificationsRead([], 'tok-owner');
    expect(empty).toEqual({ success: true, updatedCount: 0 });
    expect(mockFromCalls).toHaveLength(0);

    mockFromResult = { data: [{ id: 'n1' }, { id: 'n2' }], error: null };
    const res = await markMandateNotificationsRead(['n1', 'n2', 'n1', ''], 'tok-owner');
    expect(res.success).toBe(true);
    expect(res.updatedCount).toBe(2);

    const q = mockFromCalls[0];
    expect(q.calls).toContainEqual({ op: 'update', args: [{ status: 'acknowledged' }] });
    expect(q.calls).toContainEqual({ op: 'in', args: ['id', ['n1', 'n2']] });
    expect(q.calls).toContainEqual({ op: 'eq', args: ['owner_user_id', 'owner-1'] });
    expect(q.calls).toContainEqual({ op: 'eq', args: ['kind', 'owner_alert'] });
    expect(q.calls).toContainEqual({ op: 'eq', args: ['status', 'open'] });
  });

  it('listManagerSentEscalations scopes strictly to property_id, kind=owner_alert, actor_user_id, and limit 10', async () => {
    mockGetUser.mockResolvedValue({ data: { user: MANAGER }, error: null });
    mockFromResult = {
      data: [
        {
          id: 'sent-1',
          mandate_id: 'm1',
          property_id: 'prop-1',
          actor_user_id: 'manager-1',
          kind: 'owner_alert',
          category: 'maintenance_approval',
          title: 'Geyser quote',
          body: 'Please approve',
          payload: { estimatedCostZAR: 6500 },
          status: 'acknowledged',
          created_at: '2026-12-15T10:00:00Z',
        },
      ],
      error: null,
    };

    const res = await listManagerSentEscalations({ propertyId: 'prop-1', accessToken: 'tok-mgr' });
    expect(res.success).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].status).toBe('acknowledged');
    expect(res.items[0].estimatedCostZAR).toBe(6500);

    const q = mockFromCalls[0];
    expect(q.table).toBe('mandate_activity_and_notifications');
    expect(q.calls).toContainEqual({ op: 'eq', args: ['property_id', 'prop-1'] });
    expect(q.calls).toContainEqual({ op: 'eq', args: ['kind', 'owner_alert'] });
    expect(q.calls).toContainEqual({ op: 'eq', args: ['actor_user_id', 'manager-1'] });
    expect(q.calls).toContainEqual({ op: 'limit', args: [10] });
  });

  it('rejects untrusted appOrigin in createOwnerEscalation email links (P0-3)', async () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL_URL;
    process.env.RESEND_API_KEY = 're_test_safe';
    mockRpc.mockResolvedValueOnce({
      data: {
        notification: {
          id: 'notif-safe',
          mandateId: 'mandate-1',
          ownerUserId: 'owner-1',
          propertyId: 'prop-1',
          actorUserId: 'manager-1',
          kind: 'owner_alert',
          category: 'general',
          title: 'Check roof',
          body: 'Tile slipped',
          payload: {},
          status: 'open',
          createdAt: '2026-12-19T00:00:00Z',
        },
        ownerEmail: 'owner@example.co.za',
        ownerEntityName: 'Owner',
        propertyTitle: 'Homp',
        managerEmail: 'agent@agency.co.za',
      },
      error: null,
    });
    mockResendSend.mockResolvedValueOnce({ data: { id: 'mail-safe' }, error: null });

    const res = await createOwnerEscalation({
      mandateId: 'mandate-1',
      propertyId: 'prop-1',
      category: 'general',
      title: 'Check roof',
      message: 'Tile slipped',
      appOrigin: 'https://evil-phishing.example',
      accessToken: 'tok-mgr',
    });

    expect(res.success).toBe(true);
    expect(res.emailSent).toBe(true);
    const html = mockResendSend.mock.calls[0][0].html;
    expect(html).toContain('https://moremelaproperties.co.za/rentals');
    expect(html).not.toContain('evil-phishing.example');
  });

  it('forwards mandateId as p_mandate_id across all manager write RPCs and scopes sent escalations (P0-2)', async () => {
    mockRpc.mockResolvedValueOnce({ data: { id: 'maint-1' }, error: null });
    await managerLogMaintenance({
      propertyId: 'rental-1',
      mandateId: 'mandate-owner-a',
      issueDescription: 'Fix tap',
      accessToken: 'tok-mgr',
    });
    expect(mockRpc).toHaveBeenLastCalledWith(
      'manager_add_maintenance_log',
      expect.objectContaining({ p_property_id: 'rental-1', p_mandate_id: 'mandate-owner-a' })
    );

    mockRpc.mockResolvedValueOnce({ data: { id: 'meter-1' }, error: null });
    await managerLogMeterReading({
      propertyId: 'rental-1',
      mandateId: 'mandate-owner-b',
      utilityType: 'water',
      readingValue: 42,
      accessToken: 'tok-mgr',
    });
    expect(mockRpc).toHaveBeenLastCalledWith(
      'manager_add_meter_reading',
      expect.objectContaining({ p_property_id: 'rental-1', p_mandate_id: 'mandate-owner-b' })
    );

    mockRpc.mockResolvedValueOnce({ data: { id: 'pay-1' }, error: null });
    await managerRecordPayment({
      propertyId: 'rental-1',
      mandateId: 'mandate-owner-a',
      leaseId: 'lease-a',
      amountReceivedZAR: 1000,
      accessToken: 'tok-mgr',
    });
    expect(mockRpc).toHaveBeenLastCalledWith(
      'manager_record_tenant_payment',
      expect.objectContaining({ p_property_id: 'rental-1', p_mandate_id: 'mandate-owner-a' })
    );

    mockRpc.mockResolvedValueOnce({
      data: { applicant: { id: 'appl-1', fullName: 'Lerato', phone: '082', unitName: 'Unit 1', monthlyBudgetZAR: 9000, status: 'Viewing' } },
      error: null,
    });
    await managerUpsertApplicant({
      propertyId: 'rental-1',
      mandateId: 'mandate-owner-b',
      applicant: { fullName: 'Lerato', phone: '082', unitName: 'Unit 1', monthlyBudgetZAR: 9000, status: 'Viewing' },
      accessToken: 'tok-mgr',
    });
    expect(mockRpc).toHaveBeenLastCalledWith(
      'manager_upsert_applicant',
      expect.objectContaining({ p_property_id: 'rental-1', p_mandate_id: 'mandate-owner-b' })
    );

    await listManagerSentEscalations({
      propertyId: 'rental-1',
      mandateId: 'mandate-owner-a',
      accessToken: 'tok-mgr',
    });
    const lastQuery = mockFromCalls[mockFromCalls.length - 1];
    expect(lastQuery.calls).toContainEqual({ op: 'eq', args: ['mandate_id', 'mandate-owner-a'] });

    // SQLSTATE 21000 ambiguity maps to friendly message
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: '21000', message: 'Ambiguous property_id: multiple active mandates match this property.' },
    });
    const ambiguous = await managerLogMaintenance({
      propertyId: 'rental-1',
      issueDescription: 'No mandateId',
      accessToken: 'tok-mgr',
    });
    expect(ambiguous.success).toBe(false);
    expect(ambiguous.error).toContain('Multiple active mandates');
  });
});
