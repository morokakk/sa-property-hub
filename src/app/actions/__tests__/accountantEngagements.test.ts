import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { projectAccountantClientSnapshot } from '@/lib/accountant/projectAccountantClientSnapshot';
import { resetInMemoryRateLimits } from '@/lib/security/persistentRateLimit';
import {
  createAccountantEngagement,
  createAccountantQuery,
  fetchAccountantClientPortfolio,
  logAccountantExportEvent,
  respondToAccountantEngagement,
} from '../accountantEngagements';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(),
}));

const resendSendMock = vi.fn().mockResolvedValue({ data: { id: 're_test_1' }, error: null });
vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = { send: resendSendMock };
  },
}));

function buildMockSupabase(overrides: {
  user?: { id: string; email?: string } | null;
  authError?: { message: string } | null;
  rpcHandler?: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  fromHandler?: (table: string) => Record<string, unknown>;
}) {
  const rpc = vi.fn(
    overrides.rpcHandler ?? (async () => ({ data: null, error: null }))
  );
  const from = vi.fn(
    overrides.fromHandler ??
      (() => ({
        update: () => ({
          eq: () => ({
            in: () => ({
              not: () => ({
                lt: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: async () => ({
              data: {
                id: 'eng-1',
                owner_user_id: 'owner-1',
                accountant_user_id: null,
                accountant_email: 'cpa@firm.co.za',
                firm_label: 'Tax Pros',
                status: 'pending',
                allow_exports: true,
                expires_at: null,
                revoked_at: null,
                created_at: '2026-12-29T00:00:00Z',
                updated_at: '2026-12-29T00:00:00Z',
              },
              error: null,
            }),
          }),
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { entity_name: 'Moremela Holdings' }, error: null }),
          }),
        }),
      }))
  );

  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: overrides.user ?? null },
        error: overrides.authError ?? null,
      })),
    },
    rpc,
    from,
  };
}

describe('Accountant Engagements Server Actions & Runtime Redaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-test';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.RESEND_API_KEY;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated calls cleanly without invoking Supabase', async () => {
    const res = await fetchAccountantClientPortfolio('', 'eng-1');
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/authentication required/i);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects self-invite when accountant email matches owner email', async () => {
    const mockSb = buildMockSupabase({ user: { id: 'owner-1', email: 'owner@example.co.za' } });
    vi.mocked(createClient).mockReturnValue(mockSb as never);

    const res = await createAccountantEngagement('jwt-owner', {
      accountantEmail: 'OWNER@example.co.za',
      allowExports: true,
    });

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/yourself/i);
    expect(mockSb.from).not.toHaveBeenCalled();
  });

  it('uses strictly user-JWT headers (never service_role) on createAccountantEngagement', async () => {
    const mockSb = buildMockSupabase({ user: { id: 'owner-1', email: 'owner@example.co.za' } });
    vi.mocked(createClient).mockReturnValue(mockSb as never);

    const res = await createAccountantEngagement('jwt-owner-123', {
      accountantEmail: 'cpa@firm.co.za',
      firmLabel: 'Tax Pros',
      allowExports: true,
      expiresAt: null,
    });

    expect(res.success).toBe(true);
    expect(res.engagement?.accountantEmail).toBe('cpa@firm.co.za');
    expect(res.inviteUrl).toContain('/invite/accountant/');
    expect(createClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'anon-key-test',
      expect.objectContaining({
        global: { headers: { Authorization: 'Bearer jwt-owner-123' } },
      })
    );
    expect(mockSb.rpc).toHaveBeenCalledWith(
      'owner_log_accountant_engagement_audit',
      expect.objectContaining({ p_engagement_id: 'eng-1' })
    );
  });

  it('accepts email-matched invitation via respond_to_accountant_engagement RPC', async () => {
    const mockSb = buildMockSupabase({
      user: { id: 'acct-1', email: 'cpa@firm.co.za' },
      rpcHandler: async (fn, args) => {
        expect(fn).toBe('respond_to_accountant_engagement');
        expect(args).toEqual({
          p_engagement_id: 'eng-1',
          p_decision: 'accept',
          p_invite_token: 'tok-abc',
        });
        return {
          data: {
            success: true,
            engagement: {
              id: 'eng-1',
              owner_user_id: 'owner-1',
              accountant_user_id: 'acct-1',
              accountant_email: 'cpa@firm.co.za',
              status: 'active',
              allow_exports: true,
              expires_at: null,
            },
          },
          error: null,
        };
      },
    });
    vi.mocked(createClient).mockReturnValue(mockSb as never);

    const res = await respondToAccountantEngagement('jwt-acct', 'eng-1', 'accept', 'tok-abc');
    expect(res.success).toBe(true);
    expect(res.engagement?.status).toBe('active');
    expect(res.engagement?.accountantUserId).toBe('acct-1');
  });

  it('resolves ownerEmail strictly via service-role RPC and never returns it from createAccountantQuery', async () => {
    process.env.RESEND_API_KEY = 're_mock_key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';

    const userSb = buildMockSupabase({
      user: { id: 'acct-1', email: 'cpa@firm.co.za' },
      rpcHandler: async (fn) => {
        expect(fn).toBe('accountant_create_query');
        return {
          data: {
            query: {
              id: 'q-1',
              engagement_id: 'eng-1',
              owner_user_id: 'owner-1',
              actor_user_id: 'acct-1',
              kind: 'query',
              entity_type: 'rental',
              entity_id: 'rental-1',
              entity_label: 'Sandhurst Suite',
              tax_year: 'FY2026',
              title: 'Verify municipal rates invoice',
              body: 'March statement missing',
              status: 'needs_owner',
              payload: { accountantEmail: 'cpa@firm.co.za' },
              created_at: '2026-12-29T10:00:00Z',
            },
            ownerEntityName: 'Moremela Holdings',
            accountantEmail: 'cpa@firm.co.za',
          },
          error: null,
        };
      },
    });

    const adminRpc = vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      if (fn === 'consume_rate_limit') {
        return { data: [{ allowed: true, remaining: 4, retry_after_seconds: 0 }], error: null };
      }
      expect(fn).toBe('_resolve_accountant_query_email_target');
      expect(args).toEqual({ p_query_id: 'q-1' });
      return {
        data: { ownerEmail: 'secret-owner@example.co.za', ownerName: 'Moremela Holdings' },
        error: null,
      };
    });
    const adminSb = { rpc: adminRpc };

    vi.mocked(createClient).mockImplementation((_url, key) =>
      (key === 'service-role-test-key' ? adminSb : userSb) as never
    );

    const res = await createAccountantQuery({
      engagementId: 'eng-1',
      entityType: 'rental',
      entityId: 'rental-1',
      entityLabel: 'Sandhurst Suite',
      taxYear: 'FY2026',
      title: 'Verify municipal rates invoice',
      body: 'March statement missing',
      accessToken: 'jwt-acct',
    });

    expect(res.success).toBe(true);
    expect(res.emailSent).toBe(true);
    expect(adminRpc).toHaveBeenCalledWith('_resolve_accountant_query_email_target', { p_query_id: 'q-1' });
    expect(resendSendMock).toHaveBeenCalledTimes(1);
    expect(resendSendMock.mock.calls[0][0].to).toEqual(['secret-owner@example.co.za']);
    expect(JSON.stringify(res)).not.toContain('secret-owner@example.co.za');
  });

  it('logs query in-app cleanly when SUPABASE_SERVICE_ROLE_KEY is absent', async () => {
    process.env.RESEND_API_KEY = 're_mock_key';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const userSb = buildMockSupabase({
      user: { id: 'acct-1', email: 'cpa@firm.co.za' },
      rpcHandler: async () => ({
        data: {
          query: {
            id: 'q-no-sr',
            engagement_id: 'eng-1',
            owner_user_id: 'owner-1',
            actor_user_id: 'acct-1',
            kind: 'query',
            entity_type: 'rental',
            title: 'Check invoice',
            body: 'Missing slip',
            status: 'needs_owner',
            payload: {},
            created_at: '2026-12-29T10:00:00Z',
          },
          ownerEntityName: 'Moremela Holdings',
          accountantEmail: 'cpa@firm.co.za',
        },
        error: null,
      }),
    });
    vi.mocked(createClient).mockReturnValue(userSb as never);

    const res = await createAccountantQuery({
      engagementId: 'eng-1',
      entityType: 'rental',
      title: 'Check invoice',
      body: 'Missing slip',
      accessToken: 'jwt-acct',
    });

    expect(res.success).toBe(true);
    expect(res.emailSent).toBe(false);
    expect(res.emailError).toMatch(/unavailable/i);
    expect(resendSendMock).not.toHaveBeenCalled();
  });

  it('enforces per-owner 10/hour invite email cap across distinct engagements while still returning inviteUrl', async () => {
    process.env.RESEND_API_KEY = 're_mock_key';
    process.env.ENABLE_ACCOUNTANT_RATE_LIMIT_IN_TEST = 'true';
    resetInMemoryRateLimits();

    let counter = 0;
    const mockSb = buildMockSupabase({
      user: { id: 'owner-spam-1', email: 'owner@example.co.za' },
      fromHandler: () => ({
        update: () => ({
          eq: () => ({
            in: () => ({
              not: () => ({
                lt: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: async () => {
              counter += 1;
              return {
                data: {
                  id: `eng-owner-cap-${counter}`,
                  owner_user_id: 'owner-spam-1',
                  accountant_user_id: null,
                  accountant_email: `cpa${counter}@firm.co.za`,
                  firm_label: `Firm ${counter}`,
                  status: 'pending',
                  allow_exports: true,
                  expires_at: null,
                  revoked_at: null,
                  created_at: '2026-12-29T00:00:00Z',
                  updated_at: '2026-12-29T00:00:00Z',
                },
                error: null,
              };
            },
          }),
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { entity_name: 'Moremela Holdings' }, error: null }),
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockReturnValue(mockSb as never);

    try {
      for (let i = 1; i <= 10; i++) {
        const okRes = await createAccountantEngagement('jwt-owner', {
          accountantEmail: `cpa${i}@firm.co.za`,
          allowExports: true,
        });
        expect(okRes.success).toBe(true);
        expect(okRes.emailSent).toBe(true);
      }

      const cappedRes = await createAccountantEngagement('jwt-owner', {
        accountantEmail: 'cpa11@firm.co.za',
        allowExports: true,
      });
      expect(cappedRes.success).toBe(true);
      expect(cappedRes.inviteUrl).toContain('/invite/accountant/');
      expect(cappedRes.emailSent).toBe(false);
      expect(cappedRes.emailError).toMatch(/10 invite emails per hour/i);
      expect(resendSendMock).toHaveBeenCalledTimes(10);
    } finally {
      delete process.env.ENABLE_ACCOUNTANT_RATE_LIMIT_IN_TEST;
      resetInMemoryRateLimits();
    }
  });

  it('blocks disallowed export types and propagates server-side allow_exports = false denial', async () => {
    const mockSb = buildMockSupabase({
      user: { id: 'acct-1', email: 'cpa@firm.co.za' },
      rpcHandler: async () => ({
        data: null,
        error: { message: 'Exports are disabled for this engagement.', code: '42501' },
      }),
    });
    vi.mocked(createClient).mockReturnValue(mockSb as never);

    const jsonAttempt = await logAccountantExportEvent({
      engagementId: 'eng-1',
      exportType: 'full_json_backup',
      accessToken: 'jwt-acct',
    });
    expect(jsonAttempt.success).toBe(false);
    expect(mockSb.rpc).not.toHaveBeenCalled();

    const deniedAttempt = await logAccountantExportEvent({
      engagementId: 'eng-1',
      exportType: 'itr12_xlsx',
      taxYear: 'FY2026',
      accessToken: 'jwt-acct',
    });
    expect(deniedAttempt.success).toBe(false);
    expect(deniedAttempt.error).toMatch(/exports are disabled/i);
  });

  it('projectAccountantClientSnapshot enforces POPIA allow-list redaction while preserving tenantName and registrationOrId', () => {
    const rawHostilePayload = {
      engagement: { id: 'eng-1', owner_user_id: 'o-1', accountant_email: 'cpa@firm.co.za', status: 'active', allow_exports: true },
      opportunities: [{ id: 'opp-secret', title: 'Unbought Deal' }],
      investorProfile: {
        entityName: 'Moremela (Pty) Ltd',
        registrationOrId: '2026/838397/07',
        defaultTaxEntityType: 'Company (27%)',
        aiSettings: { apiKey: 'sk-ant-secret' },
        accountNumber: '62000011122',
        bankName: 'FNB',
        analyzerDraft: { secret: true },
      },
      liquidCapitalReserve: 500_000,
      rentals: [
        {
          id: 'r-1',
          title: 'Sandhurst Suite',
          notes: 'Private owner note',
          driveVault: { otpDocumentUrl: 'https://drive.example/otp' },
          applicants: [{ id: 'app-1', fullName: 'Prospective Tenant' }],
          primaryFunderContact: '082-000-0000',
          coFundersNotes: 'Private JV terms',
          leases: [
            {
              id: 'l-1',
              unitName: 'Unit 1',
              tenantName: 'Thabo Mokoena',
              tenantPhone: '082-123-4567',
              tenantEmail: 'thabo@example.co.za',
              statementToken: 'tok-secret-uuid',
              vettingScorecard: { compositeScore: 84 },
              guarantorContact: '083-999-8888',
              deedOfSuretyshipRef: 'DOS-123',
              inspectionRecord: {
                ingoingPhotoVaultUrl: 'https://vault.example/ingoing',
                exitPhotoVaultUrl: 'https://vault.example/exit',
                notes: 'PRIVATE INSPECTION NOTE',
              },
              monthlyRentZAR: 15_000,
              depositHeldZAR: 15_000,
              annualEscalationPercent: 6,
              leaseStartDate: '2025-03-01',
              leaseEndDate: '2027-02-28',
              status: 'Occupied',
            },
          ],
          ancillaryIncomes: [{ id: 'anc-1', monthlyRentZAR: 1000, notes: 'PRIVATE ANCILLARY NOTE' }],
          paymentRecords: [
            {
              id: 'pay-1',
              paymentDate: '2026-03-05',
              amountReceivedZAR: 15000,
              notes: 'PRIVATE PAYMENT NOTE',
              loggedByEmail: 'mgr-pay@example.co.za',
            },
          ],
          arrearsWriteOffs: [{ id: 'wo-1', amountZAR: 500, notes: 'PRIVATE WRITEOFF NOTE' }],
          maintenanceHistory: [
            {
              id: 'm-1',
              description: 'Plumber',
              costZAR: 900,
              loggedByEmail: 'mgr-maint@example.co.za',
            },
          ],
          refinanceHistory: [{ id: 'ref-1', notes: 'PRIVATE REFINANCE NOTE' }],
          archivedLeases: [
            {
              id: 'al-1',
              unitName: 'Unit 1',
              tenantName: 'Former Tenant',
              tenantPhone: '081-111-2222',
              tenantEmail: 'old@example.co.za',
              statementToken: 'old-tok',
              leaseStartDate: '2023-03-01',
              leaseEndDate: '2025-02-28',
              vacationDate: '2025-02-28',
              monthlyRentZAR: 12_000,
              depositHeldZAR: 12_000,
              departureReason: 'Relocating',
              archivedAt: '2025-02-28T00:00:00Z',
            },
          ],
          utilityStatements: [
            {
              id: 'us-1',
              statementDate: '2026-03-01',
              provider: 'CoJ',
              electricityZAR: 500,
              waterZAR: 200,
              refuseZAR: 100,
              sewerageZAR: 100,
              totalDueZAR: 900,
              rawText: 'RAW OCR PRIVATE TEXT',
            },
          ],
        },
      ],
      flips: [
        {
          id: 'f-1',
          title: 'Parkhurst Flip',
          notes: 'Flip secret note',
          driveVault: { titleDeedUrl: 'https://drive.example/deed' },
          coFundersNotes: 'Silent partner terms',
          municipalClearance: { sec118ArrearsZAR: 10_000, rccStatus: 'Disputed', disputeNotes: 'Internal legal strategy' },
          boq: [],
        },
      ],
      developments: [
        {
          id: 'd-1',
          title: 'Ferndale Cluster',
          notes: 'Dev secret note',
          shareToken: 'deal-room-secret',
          commentsLedger: [{ id: 'c-1', message: 'Internal QS dispute' }],
          units: [
            {
              id: 'u-1',
              unitNumber: 'Unit A',
              listPriceVatInclZAR: 1_200_000,
              buyerName: 'Private Buyer Name',
              conveyancerRef: 'CONV-999',
              status: 'Reserved (OTP Signed)',
            },
          ],
        },
      ],
      funding: [
        {
          id: 'fs-1',
          lenderName: 'Private Fund A',
          entityOrContact: 'John Secret',
          emailPhone: 'john@private.co.za',
          notes: 'Personal loan note',
          capitalAmountZAR: 1_000_000,
        },
      ],
      ownerCommissionInvoices: [
        {
          id: 'inv-open',
          status: 'open',
          metadata: { invoiceNumber: 'INV-OPEN', totalCommissionInclVatZAR: 500 },
        },
        {
          id: 'inv-paid',
          status: 'resolved',
          metadata: {
            invoiceNumber: 'INV-PAID',
            totalCommissionInclVatZAR: 1150,
            issuerSnapshot: {
              entityName: 'Apex Prop Mgmt',
              registrationOrId: '2020/111111/07',
              accountNumber: '62000099988',
              bankName: 'Standard Bank',
            },
          },
        },
      ],
      managerCommissionInvoices: [],
    };

    const snapshot = projectAccountantClientSnapshot(rawHostilePayload);
    const serialized = JSON.stringify(snapshot);

    // Preserved allow-listed fields
    expect(snapshot.investorProfile.registrationOrId).toBe('2026/838397/07');
    expect(snapshot.rentals[0].leases[0].tenantName).toBe('Thabo Mokoena');
    expect(snapshot.ownerCommissionInvoices).toHaveLength(1);
    expect(snapshot.ownerCommissionInvoices[0].id).toBe('inv-paid');
    expect(snapshot.ownerCommissionInvoices[0].metadata.issuerSnapshot?.entityName).toBe('Apex Prop Mgmt');

    // Strictly redacted forbidden values & keys
    expect((snapshot as unknown as Record<string, unknown>).opportunities).toBeUndefined();
    const forbiddenSubstrings = [
      'Unbought Deal',
      'sk-ant-secret',
      '62000011122',
      '62000099988',
      'Private owner note',
      'drive.example',
      'Prospective Tenant',
      'Private JV terms',
      '082-123-4567',
      'thabo@example.co.za',
      'tok-secret-uuid',
      'vettingScorecard',
      '083-999-8888',
      'DOS-123',
      '081-111-2222',
      'old@example.co.za',
      'old-tok',
      'RAW OCR PRIVATE TEXT',
      'Flip secret note',
      'Silent partner terms',
      'Internal legal strategy',
      'Dev secret note',
      'deal-room-secret',
      'Internal QS dispute',
      'Private Buyer Name',
      'CONV-999',
      'John Secret',
      'john@private.co.za',
      'Personal loan note',
      'INV-OPEN',
      'inspectionRecord',
      'vault.example/ingoing',
      'vault.example/exit',
      'PRIVATE INSPECTION NOTE',
      'PRIVATE ANCILLARY NOTE',
      'PRIVATE PAYMENT NOTE',
      'mgr-pay@example.co.za',
      'PRIVATE WRITEOFF NOTE',
      'mgr-maint@example.co.za',
      'PRIVATE REFINANCE NOTE',
    ];
    for (const secret of forbiddenSubstrings) {
      expect(serialized).not.toContain(secret);
    }
  });
});
