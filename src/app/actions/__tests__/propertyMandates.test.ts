import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createPropertyMandate,
  bulkCreatePropertyMandates,
  listOwnerMandates,
  listIncomingMandates,
  respondToMandateInvite,
  updateOrRevokeMandate,
  fetchManagedProperties,
  resendPropertyMandateInvite,
  updatePropertyMandateAccessLevel,
} from '../propertyMandates';
import {
  projectManagedRentalProperty,
  resolveEffectiveMandateStatus,
} from '@/lib/mandates/projectManagedRentalProperty';
import type { PropertyMandate, StatementIssuerProfile } from '@/types/mandates';

const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockResendSend = vi.fn();
const mockCreateClientCalls: Array<{ url: string; key: string; options: any }> = [];

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: (...args: any[]) => mockResendSend(...args),
    };
  },
}));

let mockPropertiesTable: Array<{ id: string; user_id: string; title: string }> = [];
let mockMandatesTable: Array<Record<string, any>> = [];
let mockAuditInserts: Array<Record<string, any>> = [];

function createMockQueryBuilder(table: string) {
  const filters: Array<{ op: 'eq' | 'in' | 'lt' | 'gte'; col: string; val: unknown }> = [];
  let pendingInsert: Record<string, any> | Array<Record<string, any>> | null = null;
  let pendingUpdate: Record<string, any> | null = null;
  let singleMode: 'single' | 'maybeSingle' | null = null;

  const matchesFilters = (row: Record<string, any>) =>
    filters.every((f) => {
      const cell = row[f.col];
      if (f.op === 'eq') return cell === f.val;
      if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(cell);
      if (f.op === 'lt') return String(cell ?? '') < String(f.val ?? '');
      if (f.op === 'gte') return String(cell ?? '') >= String(f.val ?? '');
      return true;
    });

  const execute = () => {
    if (table === 'mandate_activity_and_notifications' && pendingInsert) {
      mockAuditInserts.push(pendingInsert as Record<string, any>);
      return Promise.resolve({ data: pendingInsert, error: null });
    }

    if (table === 'properties') {
      const rows = mockPropertiesTable.filter((row) => matchesFilters(row));
      if (singleMode === 'maybeSingle') {
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      }
      return Promise.resolve({ data: rows, error: null });
    }

    if (table === 'property_mandates') {
      if (pendingInsert) {
        if (Array.isArray(pendingInsert)) {
          const createdRows = pendingInsert.map((item) => {
            const created = {
              id: `mandate-${mockMandatesTable.length + 1}`,
              created_at: '2026-12-15T08:00:00Z',
              updated_at: '2026-12-15T08:00:00Z',
              revoked_at: null,
              manager_user_id: null,
              ...item,
            };
            mockMandatesTable.push(created);
            return created;
          });
          return Promise.resolve({ data: createdRows, error: null });
        }
        const created = {
          id: `mandate-${mockMandatesTable.length + 1}`,
          created_at: '2026-12-15T08:00:00Z',
          updated_at: '2026-12-15T08:00:00Z',
          revoked_at: null,
          manager_user_id: null,
          ...pendingInsert,
        };
        mockMandatesTable.push(created);
        return Promise.resolve({ data: created, error: null });
      }

      if (pendingUpdate) {
        const updatedRows: Array<Record<string, any>> = [];
        for (let i = 0; i < mockMandatesTable.length; i += 1) {
          if (matchesFilters(mockMandatesTable[i])) {
            mockMandatesTable[i] = {
              ...mockMandatesTable[i],
              ...pendingUpdate,
            };
            updatedRows.push(mockMandatesTable[i]);
          }
        }
        if (singleMode === 'single') {
          if (updatedRows.length === 0) {
            return Promise.resolve({ data: null, error: { message: 'Not found' } });
          }
          return Promise.resolve({ data: updatedRows[0], error: null });
        }
        if (singleMode === 'maybeSingle') {
          return Promise.resolve({ data: updatedRows[0] ?? null, error: null });
        }
        return Promise.resolve({ data: updatedRows, error: null });
      }

      const rows = mockMandatesTable.filter((row) => matchesFilters(row));
      if (singleMode === 'maybeSingle') {
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      }
      if (singleMode === 'single') {
        return Promise.resolve({
          data: rows[0] ?? null,
          error: rows[0] ? null : { message: 'Not found' },
        });
      }
      return Promise.resolve({ data: rows, error: null });
    }

    return Promise.resolve({ data: [], error: null });
  };

  const builder: any = {
    select() {
      return builder;
    },
    insert(payload: Record<string, any> | Array<Record<string, any>>) {
      pendingInsert = payload;
      return builder;
    },
    update(payload: Record<string, any>) {
      pendingUpdate = payload;
      return builder;
    },
    eq(col: string, val: unknown) {
      filters.push({ op: 'eq', col, val });
      return builder;
    },
    in(col: string, val: unknown[]) {
      filters.push({ op: 'in', col, val });
      return builder;
    },
    lt(col: string, val: unknown) {
      filters.push({ op: 'lt', col, val });
      return builder;
    },
    gte(col: string, val: unknown) {
      filters.push({ op: 'gte', col, val });
      return builder;
    },
    order() {
      return builder;
    },
    single() {
      singleMode = 'single';
      return execute();
    },
    maybeSingle() {
      singleMode = 'maybeSingle';
      return execute();
    },
    then(resolve: (value: any) => void) {
      return execute().then(resolve);
    },
  };

  return builder;
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn((url: string, key: string, options: any) => {
    mockCreateClientCalls.push({ url, key, options });
    return {
      auth: { getUser: mockGetUser },
      from: vi.fn((table: string) => createMockQueryBuilder(table)),
      rpc: mockRpc,
    };
  }),
}));

import { resetInMemoryRateLimits } from '@/lib/security/persistentRateLimit';

describe('propertyMandates Server Actions & Redaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimits();
    delete process.env.ENABLE_MANDATE_RATE_LIMIT_IN_TEST;
    mockCreateClientCalls.length = 0;
    mockAuditInserts = [];
    mockPropertiesTable = [
      { id: 'prop-1', user_id: 'owner-1', title: 'Sandhurst Executive Suite' },
    ];
    mockMandatesTable = [];
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  });

  it('rejects unauthenticated callers, non-owners, and self-delegation on createPropertyMandate', async () => {
    // 1. Missing token
    const noAuth = await createPropertyMandate('', {
      propertyId: 'prop-1',
      managerEmail: 'agent@agency.co.za',
      accessLevel: 'ops_manager',
      expiresAt: '2027-12-31',
    });
    expect(noAuth.success).toBe(false);
    expect(noAuth.error).toContain('Authentication required');

    // 2. Self-delegation
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });
    const selfDelegate = await createPropertyMandate('tok-owner-1', {
      propertyId: 'prop-1',
      managerEmail: '  OWNER@Example.co.za ',
      accessLevel: 'ops_manager',
      expiresAt: '2027-12-31',
    });
    expect(selfDelegate.success).toBe(false);
    expect(selfDelegate.error).toContain('cannot delegate a property to your own account');

    // 3. Non-owner attempting to delegate owner-1's property
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'intruder-99', email: 'intruder@example.co.za' } },
      error: null,
    });
    const nonOwner = await createPropertyMandate('tok-intruder', {
      propertyId: 'prop-1',
      managerEmail: 'agent@agency.co.za',
      accessLevel: 'full_agent',
      expiresAt: '2027-12-31',
    });
    expect(nonOwner.success).toBe(false);
    expect(nonOwner.error).toContain('Property not found in your cloud portfolio');
  });

  it('creates a pending mandate with normalized email, random invite_token, and audit log', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });

    const res = await createPropertyMandate('tok-owner-1', {
      propertyId: 'prop-1',
      managerEmail: '  Agent.One@Agency.CO.ZA  ',
      accessLevel: 'full_agent',
      collectionModel: 'agency_trust',
      commissionPercent: 8.5,
      expiresAt: '2027-12-31',
    });

    expect(res.success).toBe(true);
    expect(res.mandate?.managerEmail).toBe('agent.one@agency.co.za');
    expect(res.mandate?.status).toBe('pending');
    expect(res.mandate?.inviteToken).toBeTruthy();
    expect(mockAuditInserts).toHaveLength(1);
    expect(mockAuditInserts[0].category).toBe('mandate_created');
  });

  it('enforces email match on respondToMandateInvite and binds manager_user_id on accept', async () => {
    mockMandatesTable.push({
      id: 'mandate-invite-1',
      owner_user_id: 'owner-1',
      property_id: 'prop-1',
      manager_user_id: null,
      manager_email: 'agent@agency.co.za',
      access_level: 'ops_manager',
      status: 'pending',
      collection_model: 'owner_direct',
      commission_basis: 'collected_rent',
      commission_percent: 8,
      fixed_monthly_fee_zar: null,
      vat_applicable: true,
      starts_at: '2026-12-15',
      expires_at: '2027-12-31',
      revoked_at: null,
      invite_token: 'secret-tok-123',
      created_at: '2026-12-15T08:00:00Z',
      updated_at: '2026-12-15T08:00:00Z',
    });

    // Wrong email rejected
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'wrong-user', email: 'someone-else@agency.co.za' } },
      error: null,
    });
    const wrongEmail = await respondToMandateInvite('tok-wrong', 'mandate-invite-1', 'accept');
    expect(wrongEmail.success).toBe(false);
    expect(wrongEmail.error).toContain('different email address');

    // Wrong inviteToken rejected when supplied
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'manager-1', email: 'Agent@Agency.co.za' } },
      error: null,
    });
    const wrongToken = await respondToMandateInvite(
      'tok-mgr',
      'mandate-invite-1',
      'accept',
      'bad-token'
    );
    expect(wrongToken.success).toBe(false);
    expect(wrongToken.error).toContain('Invalid invitation token');

    // Matching email + valid token binds manager_user_id and activates mandate
    const accepted = await respondToMandateInvite(
      'tok-mgr',
      'mandate-invite-1',
      'accept',
      'secret-tok-123'
    );
    expect(accepted.success).toBe(true);
    expect(accepted.mandate?.status).toBe('active');
    expect(accepted.mandate?.managerUserId).toBe('manager-1');
    expect(mockAuditInserts.some((a) => a.category === 'mandate_accepted')).toBe(true);
  });

  it('enforces owner-only updateOrRevokeMandate, renews expired mandates, and treats revoked as terminal', async () => {
    mockMandatesTable.push({
      id: 'mandate-exp-1',
      owner_user_id: 'owner-1',
      property_id: 'prop-1',
      manager_user_id: 'manager-1',
      manager_email: 'agent@agency.co.za',
      access_level: 'ops_manager',
      status: 'active',
      collection_model: 'owner_direct',
      commission_basis: 'collected_rent',
      commission_percent: 8,
      fixed_monthly_fee_zar: null,
      vat_applicable: true,
      starts_at: '2025-01-01',
      expires_at: '2025-12-31', // Past due -> dynamically 'expired'
      revoked_at: null,
      invite_token: 'tok-exp',
      created_at: '2025-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:00:00Z',
    });

    // Dynamic expired projection on listOwnerMandates & listIncomingMandates
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });
    const listedOwner = await listOwnerMandates('tok-owner-1', 'prop-1');
    expect(listedOwner.success).toBe(true);
    expect(listedOwner.mandates[0].status).toBe('expired');
    expect(resolveEffectiveMandateStatus('active', '2025-12-31', '2026-12-15')).toBe('expired');

    // Non-owner cannot revoke/update
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'manager-1', email: 'agent@agency.co.za' } },
      error: null,
    });
    const managerList = await listIncomingMandates('tok-mgr');
    expect(managerList.mandates[0].status).toBe('expired');

    const nonOwnerRevoke = await updateOrRevokeMandate('tok-mgr', 'mandate-exp-1', {
      revoke: true,
    });
    expect(nonOwnerRevoke.success).toBe(false);

    // Owner renews expired mandate in-place
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });
    const renewed = await updateOrRevokeMandate('tok-owner-1', 'mandate-exp-1', {
      expiresAt: '2028-06-30',
    });
    expect(renewed.success).toBe(true);
    expect(renewed.mandate?.status).toBe('active');
    expect(renewed.mandate?.expiresAt).toBe('2028-06-30');

    // Owner revokes mandate -> terminal
    const revoked = await updateOrRevokeMandate('tok-owner-1', 'mandate-exp-1', {
      revoke: true,
    });
    expect(revoked.success).toBe(true);
    expect(revoked.mandate?.status).toBe('revoked');

    const renewAfterRevoke = await updateOrRevokeMandate('tok-owner-1', 'mandate-exp-1', {
      expiresAt: '2029-01-01',
    });
    expect(renewAfterRevoke.success).toBe(false);
    expect(renewAfterRevoke.error).toContain('Revoked mandates cannot be modified or renewed');
  });

  it('fetchManagedProperties calls get_managed_properties RPC with user-JWT Authorization header', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'manager-1', email: 'agent@agency.co.za' } },
      error: null,
    });
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          id: 'prop-1',
          title: 'Sandhurst Executive Suite',
          address: '10 Rivonia Rd',
          city: 'Johannesburg',
          propertyType: 'Sectional Title Apartment',
          monthlyGrossRentZAR: 18500,
          // Simulate an accidental leak from DB to verify defense-in-depth sanitizer
          marketValueZAR: 3500000,
          purchasePriceZAR: 2900000,
          mandate: {
            id: 'm-1',
            ownerUserId: 'owner-1',
            propertyId: 'prop-1',
            managerUserId: 'manager-1',
            managerEmail: 'agent@agency.co.za',
            accessLevel: 'ops_manager',
            status: 'active',
            collectionModel: 'owner_direct',
            commissionBasis: 'collected_rent',
            commissionPercent: 8,
            fixedMonthlyFeeZAR: null,
            vatApplicable: true,
            startsAt: '2026-12-01',
            expiresAt: '2027-12-31',
          },
          statementIssuerProfile: {
            collectionModel: 'owner_direct',
            entityName: 'Owner Holdings',
            attributionLabel: 'Managed by Agency on behalf of Owner Holdings',
          },
        },
      ],
      error: null,
    });

    const res = await fetchManagedProperties('jwt-manager-token-xyz');
    expect(res.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith('get_managed_properties');
    expect(
      mockCreateClientCalls.some(
        (c) => c.options?.global?.headers?.Authorization === 'Bearer jwt-manager-token-xyz'
      )
    ).toBe(true);
    expect(res.properties).toHaveLength(1);
    expect((res.properties[0] as any).marketValueZAR).toBeUndefined();
    expect((res.properties[0] as any).purchasePriceZAR).toBeUndefined();
  });

  it('projectManagedRentalProperty strips all owner-private fields and enforces ops_manager vs full_agent gating', () => {
    const baseRaw: Record<string, any> = {
      id: 'prop-1',
      title: 'Sandhurst Executive Suite',
      address: '10 Rivonia Rd',
      city: 'Johannesburg',
      propertyType: 'Sectional Title Apartment',
      monthlyGrossRentZAR: 18500,
      leases: [
        {
          id: 'lease-1',
          unitName: 'Unit 1',
          tenantName: 'Thabo Mokoena',
          vettingScorecard: { creditScore: 710, verifiedNetIncomeZAR: 65000 },
        },
      ],
      applicants: [{ id: 'app-1', fullName: 'Lerato Sithole' }],
      // Owner-private fields that MUST ALWAYS be stripped
      marketValueZAR: 3500000,
      purchasePriceZAR: 2900000,
      outstandingBondBalanceZAR: 1950000,
      monthlyBondPaymentZAR: 21500,
      bondInterestRatePercent: 11.25,
      taxEntityTypeOverride: 'Company (27%)',
      notes: 'Private owner strategy notes: refinance at 70% LTV',
      transactions: [{ id: 'tx-1', category: 'bond_interest', amountZAR: 18000 }],
      refinanceHistory: [{ id: 'refi-1', cashEquityPulledOutZAR: 400000 }],
      fundingRequiredZAR: 500000,
      primaryFunderName: 'Private Angel Investor',
      driveVault: {
        masterFolderUrl: 'https://drive.google.com/master-secret',
        otpDocumentUrl: 'https://drive.google.com/otp-secret',
        titleDeedUrl: 'https://drive.google.com/deed-secret',
        ratesBillUrl: 'https://drive.google.com/rates-ok',
      },
      utilityStatements: [
        {
          id: 'stmt-1',
          statementDate: '2026-11-01',
          provider: 'City of Johannesburg',
          electricityZAR: 1200,
          waterZAR: 450,
          refuseZAR: 250,
          sewerageZAR: 300,
          propertyRatesZAR: 1850,
          bodyCorporateLeviesZAR: 2900,
          agencyCommissionZAR: 1480,
          agencyCommissionVatZAR: 222,
          netDisbursementZAR: 12048,
          municipalValuationZAR: 3200000,
          rawText: 'RAW OCR TEXT WITH OWNER ACCOUNT NUMBER',
          totalDueZAR: 4050,
          parsedVia: 'regex-fallback',
          createdAt: '2026-11-02',
        },
      ],
      // full_agent-only fields
      monthlyLeviesZAR: 2900,
      monthlyRatesTaxesZAR: 1850,
      annualBuildingInsuranceZAR: 6000,
      agencyCommissionPercent: 8,
      agencyVatApplicable: true,
      monthlyAgentFeeZAR: 1702,
      monthlyMaintenanceReserveZAR: 800,
      monthlyCommunalServicesZAR: 500,
      monthlyPrepaidVendingFeeZAR: 150,
      ancillaryIncomes: [{ id: 'anc-1', tenantName: 'Vodacom', monthlyRentZAR: 5000 }],
    };

    const issuer: StatementIssuerProfile = {
      collectionModel: 'owner_direct',
      entityName: 'Owner Holdings',
      attributionLabel: 'Managed by Ops on behalf of Owner Holdings',
    };

    const opsMandate: PropertyMandate = {
      id: 'm-ops',
      ownerUserId: 'owner-1',
      propertyId: 'prop-1',
      managerUserId: 'mgr-1',
      managerEmail: 'ops@agency.co.za',
      accessLevel: 'ops_manager',
      status: 'active',
      collectionModel: 'owner_direct',
      commissionBasis: 'collected_rent',
      commissionPercent: 8,
      fixedMonthlyFeeZAR: null,
      vatApplicable: true,
      startsAt: '2026-12-01',
      expiresAt: '2027-12-31',
      revokedAt: null,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    };

    const opsProjected = projectManagedRentalProperty(baseRaw, opsMandate, issuer) as Record<
      string,
      any
    >;

    // Owner-private fields stripped
    for (const forbidden of [
      'marketValueZAR',
      'purchasePriceZAR',
      'outstandingBondBalanceZAR',
      'monthlyBondPaymentZAR',
      'bondInterestRatePercent',
      'taxEntityTypeOverride',
      'notes',
      'transactions',
      'refinanceHistory',
      'fundingRequiredZAR',
      'primaryFunderName',
    ]) {
      expect(opsProjected[forbidden]).toBeUndefined();
    }

    // Drive vault retains ONLY ratesBillUrl
    expect(opsProjected.driveVault).toEqual({ ratesBillUrl: 'https://drive.google.com/rates-ok' });

    // Operational leases (including vettingScorecard) & applicants preserved for ops_manager
    expect(opsProjected.leases[0].vettingScorecard).toEqual({
      creditScore: 710,
      verifiedNetIncomeZAR: 65000,
    });
    expect(opsProjected.applicants).toHaveLength(1);

    // ops_manager strips full_agent-only fields & statement owner-disbursement/rates lines
    expect(opsProjected.monthlyLeviesZAR).toBeUndefined();
    expect(opsProjected.monthlyRatesTaxesZAR).toBeUndefined();
    expect(opsProjected.monthlyAgentFeeZAR).toBeUndefined();
    expect(opsProjected.ancillaryIncomes).toBeUndefined();
    expect(opsProjected.utilityStatements[0].rawText).toBeUndefined();
    expect(opsProjected.utilityStatements[0].municipalValuationZAR).toBeUndefined();
    expect(opsProjected.utilityStatements[0].propertyRatesZAR).toBeUndefined();
    expect(opsProjected.utilityStatements[0].bodyCorporateLeviesZAR).toBeUndefined();
    expect(opsProjected.utilityStatements[0].agencyCommissionZAR).toBeUndefined();
    expect(opsProjected.utilityStatements[0].netDisbursementZAR).toBeUndefined();
    expect(opsProjected.utilityStatements[0].electricityZAR).toBe(1200);

    // full_agent receives role-gated operational disbursement fields, still strips owner wealth/rawText
    const fullProjected = projectManagedRentalProperty(
      baseRaw,
      { ...opsMandate, accessLevel: 'full_agent' },
      issuer
    ) as Record<string, any>;

    expect(fullProjected.marketValueZAR).toBeUndefined();
    expect(fullProjected.outstandingBondBalanceZAR).toBeUndefined();
    expect(fullProjected.monthlyLeviesZAR).toBe(2900);
    expect(fullProjected.monthlyRatesTaxesZAR).toBe(1850);
    expect(fullProjected.monthlyAgentFeeZAR).toBe(1702);
    expect(fullProjected.ancillaryIncomes).toHaveLength(1);
    expect(fullProjected.utilityStatements[0].rawText).toBeUndefined();
    expect(fullProjected.utilityStatements[0].municipalValuationZAR).toBeUndefined();
    expect(fullProjected.utilityStatements[0].propertyRatesZAR).toBe(1850);
  });

  it('uses user-JWT Authorization header on createPropertyMandate and respond_to_property_mandate RPC when SUPABASE_SERVICE_ROLE_KEY is unset', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });

    const createRes = await createPropertyMandate('user-jwt-owner-abc', {
      propertyId: 'prop-1',
      managerEmail: 'agent@agency.co.za',
      accessLevel: 'ops_manager',
      expiresAt: '2027-12-31',
    });

    expect(createRes.success).toBe(true);
    expect(
      mockCreateClientCalls.some(
        (c) =>
          c.key === 'anon-test-key' &&
          c.options?.global?.headers?.Authorization === 'Bearer user-jwt-owner-abc'
      )
    ).toBe(true);

    // Manager accept path calls SECURITY DEFINER RPC under manager JWT
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'manager-1', email: 'agent@agency.co.za' } },
      error: null,
    });
    mockRpc.mockResolvedValueOnce({
      data: {
        success: true,
        mandate: {
          id: 'mandate-rpc-1',
          owner_user_id: 'owner-1',
          property_id: 'prop-1',
          manager_user_id: 'manager-1',
          manager_email: 'agent@agency.co.za',
          access_level: 'ops_manager',
          status: 'active',
          collection_model: 'owner_direct',
          commission_basis: 'collected_rent',
          commission_percent: 8,
          fixed_monthly_fee_zar: null,
          vat_applicable: true,
          starts_at: '2026-12-15',
          expires_at: '2027-12-31',
          revoked_at: null,
          created_at: '2026-12-15T08:00:00Z',
          updated_at: '2026-12-15T08:00:00Z',
        },
      },
      error: null,
    });

    const respondRes = await respondToMandateInvite('user-jwt-mgr-xyz', 'mandate-rpc-1', 'accept');
    expect(respondRes.success).toBe(true);
    expect(respondRes.mandate?.status).toBe('active');
    expect(respondRes.mandate?.managerUserId).toBe('manager-1');
    expect(mockRpc).toHaveBeenCalledWith('respond_to_property_mandate', {
      p_mandate_id: 'mandate-rpc-1',
      p_decision: 'accept',
      p_invite_token: null,
    });
  });

  it('dispatches Resend invite email on createPropertyMandate and degrades gracefully when RESEND_API_KEY is missing', async () => {
    const prevKey = process.env.RESEND_API_KEY;
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });

    // 1. Missing RESEND_API_KEY -> mandate still saves with emailSent: false
    delete process.env.RESEND_API_KEY;
    const noKeyRes = await createPropertyMandate('tok-owner-1', {
      propertyId: 'prop-1',
      managerEmail: 'nokey@agency.co.za',
      accessLevel: 'ops_manager',
      expiresAt: '2027-12-31',
      appOrigin: 'https://moremelaproperties.co.za',
    });
    expect(noKeyRes.success).toBe(true);
    expect(noKeyRes.emailSent).toBe(false);
    expect(noKeyRes.inviteUrl).toContain('https://moremelaproperties.co.za/invite/');

    // 2. Configured RESEND_API_KEY -> Resend sends email and returns emailSent: true
    process.env.RESEND_API_KEY = 're_test_key_123';
    mockResendSend.mockResolvedValueOnce({ data: { id: 'email-1' }, error: null });
    const sentRes = await createPropertyMandate('tok-owner-1', {
      propertyId: 'prop-1',
      managerEmail: 'withkey@agency.co.za',
      accessLevel: 'full_agent',
      expiresAt: '2027-12-31',
      appOrigin: 'https://moremelaproperties.co.za',
    });
    expect(sentRes.success).toBe(true);
    expect(sentRes.emailSent).toBe(true);
    expect(mockResendSend).toHaveBeenCalledTimes(1);

    // 3. resendPropertyMandateInvite enforces owner-only & pending-only
    mockMandatesTable.push({
      id: 'mandate-resend-1',
      owner_user_id: 'owner-1',
      property_id: 'prop-1',
      manager_user_id: null,
      manager_email: 'withkey@agency.co.za',
      access_level: 'full_agent',
      status: 'pending',
      collection_model: 'owner_direct',
      commission_basis: 'collected_rent',
      commission_percent: 8,
      fixed_monthly_fee_zar: null,
      vat_applicable: true,
      starts_at: '2026-12-15',
      expires_at: '2027-12-31',
      revoked_at: null,
      invite_token: 'tok-resend-1234567890abcdef',
      created_at: '2026-12-15T08:00:00Z',
      updated_at: '2026-12-15T08:00:00Z',
    });

    mockResendSend.mockResolvedValueOnce({ data: { id: 'email-2' }, error: null });
    const resendOk = await resendPropertyMandateInvite(
      'tok-owner-1',
      'mandate-resend-1',
      'https://moremelaproperties.co.za'
    );
    expect(resendOk.success).toBe(true);
    expect(resendOk.emailSent).toBe(true);
    expect(mockAuditInserts.some((a) => a.category === 'mandate_invite_resent')).toBe(true);

    // Non-owner cannot resend
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'other-user', email: 'other@example.co.za' } },
      error: null,
    });
    const resendBlocked = await resendPropertyMandateInvite('tok-other', 'mandate-resend-1');
    expect(resendBlocked.success).toBe(false);
    expect(resendBlocked.emailSent).toBe(false);

    if (prevKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = prevKey;
    }
  });

  it('updatePropertyMandateAccessLevel upgrades & downgrades active/pending mandates, logs mandate_role_changed, and rejects non-owners or terminal mandates', async () => {
    mockMandatesTable.push(
      {
        id: 'mandate-role-active',
        owner_user_id: 'owner-1',
        property_id: 'prop-1',
        manager_user_id: 'manager-1',
        manager_email: 'agent@agency.co.za',
        access_level: 'ops_manager',
        status: 'active',
        collection_model: 'owner_direct',
        commission_basis: 'collected_rent',
        commission_percent: 8,
        fixed_monthly_fee_zar: null,
        vat_applicable: true,
        starts_at: '2026-12-01',
        expires_at: '2027-12-31',
        revoked_at: null,
        invite_token: 'tok-role-active',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 'mandate-role-revoked',
        owner_user_id: 'owner-1',
        property_id: 'prop-1',
        manager_user_id: 'manager-1',
        manager_email: 'revoked@agency.co.za',
        access_level: 'ops_manager',
        status: 'revoked',
        collection_model: 'owner_direct',
        commission_basis: 'collected_rent',
        commission_percent: 8,
        fixed_monthly_fee_zar: null,
        vat_applicable: true,
        starts_at: '2026-12-01',
        expires_at: '2027-12-31',
        revoked_at: '2026-12-10T00:00:00Z',
        invite_token: 'tok-role-revoked',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-10T00:00:00Z',
      },
      {
        id: 'mandate-role-expired',
        owner_user_id: 'owner-1',
        property_id: 'prop-1',
        manager_user_id: 'manager-1',
        manager_email: 'expired@agency.co.za',
        access_level: 'ops_manager',
        status: 'active',
        collection_model: 'owner_direct',
        commission_basis: 'collected_rent',
        commission_percent: 8,
        fixed_monthly_fee_zar: null,
        vat_applicable: true,
        starts_at: '2024-01-01',
        expires_at: '2025-01-01',
        revoked_at: null,
        invite_token: 'tok-role-expired',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      }
    );

    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });

    // 1. Upgrade ops_manager -> full_agent
    const upgraded = await updatePropertyMandateAccessLevel({
      mandateId: 'mandate-role-active',
      accessLevel: 'full_agent',
      accessToken: 'tok-owner-1',
    });
    expect(upgraded.success).toBe(true);
    expect(upgraded.mandate?.accessLevel).toBe('full_agent');
    expect(upgraded.mandate?.collectionModel).toBe('owner_direct');
    expect(upgraded.mandate?.expiresAt).toBe('2027-12-31');
    expect(
      mockAuditInserts.some(
        (a) =>
          a.category === 'mandate_role_changed' &&
          a.payload?.previousAccessLevel === 'ops_manager' &&
          a.payload?.newAccessLevel === 'full_agent'
      )
    ).toBe(true);

    // 2. No-op when requesting the same access level
    const auditCountBefore = mockAuditInserts.length;
    const unchanged = await updatePropertyMandateAccessLevel({
      mandateId: 'mandate-role-active',
      accessLevel: 'full_agent',
      accessToken: 'tok-owner-1',
    });
    expect(unchanged.success).toBe(true);
    expect(unchanged.unchanged).toBe(true);
    expect(mockAuditInserts.length).toBe(auditCountBefore);

    // 3. Downgrade full_agent -> ops_manager
    const downgraded = await updatePropertyMandateAccessLevel({
      mandateId: 'mandate-role-active',
      accessLevel: 'ops_manager',
      accessToken: 'tok-owner-1',
    });
    expect(downgraded.success).toBe(true);
    expect(downgraded.mandate?.accessLevel).toBe('ops_manager');

    // 4. Reject revoked and expired mandates
    const revokedRes = await updatePropertyMandateAccessLevel({
      mandateId: 'mandate-role-revoked',
      accessLevel: 'full_agent',
      accessToken: 'tok-owner-1',
    });
    expect(revokedRes.success).toBe(false);
    expect(revokedRes.error).toContain('revoked');

    const expiredRes = await updatePropertyMandateAccessLevel({
      mandateId: 'mandate-role-expired',
      accessLevel: 'full_agent',
      accessToken: 'tok-owner-1',
    });
    expect(expiredRes.success).toBe(false);
    expect(expiredRes.error).toContain('expired');

    // 5. Reject non-owner
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'manager-1', email: 'agent@agency.co.za' } },
      error: null,
    });
    const nonOwnerRes = await updatePropertyMandateAccessLevel({
      mandateId: 'mandate-role-active',
      accessLevel: 'full_agent',
      accessToken: 'tok-mgr-1',
    });
    expect(nonOwnerRes.success).toBe(false);
  });

  it('rejects untrusted appOrigin values across invite and resend flows (P0-3)', async () => {
    const prevKey = process.env.RESEND_API_KEY;
    const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    const prevVercelUrl = process.env.VERCEL_URL;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL_URL;
    process.env.RESEND_API_KEY = 're_test_key_phish';

    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });
    mockResendSend.mockResolvedValue({ data: { id: 'email-safe' }, error: null });

    const created = await createPropertyMandate('tok-owner-1', {
      propertyId: 'prop-1',
      managerEmail: 'safe@agency.co.za',
      accessLevel: 'full_agent',
      expiresAt: '2027-12-31',
      appOrigin: 'https://evil-phishing.example',
    });

    expect(created.success).toBe(true);
    expect(created.inviteUrl).toMatch(/^https:\/\/moremelaproperties\.co\.za\/invite\//);
    expect(created.inviteUrl).not.toContain('evil-phishing.example');
    expect(mockResendSend.mock.calls[0][0].html).toContain('https://moremelaproperties.co.za/invite/');
    expect(mockResendSend.mock.calls[0][0].html).not.toContain('evil-phishing.example');

    const resent = await resendPropertyMandateInvite(
      'tok-owner-1',
      created.mandate!.id,
      'https://moremelaproperties.co.za.evil.com'
    );
    expect(resent.success).toBe(true);
    expect(mockResendSend.mock.calls[1][0].html).toContain('https://moremelaproperties.co.za/invite/');
    expect(mockResendSend.mock.calls[1][0].html).not.toContain('evil.com');

    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
    if (prevVercelUrl === undefined) delete process.env.VERCEL_URL;
    else process.env.VERCEL_URL = prevVercelUrl;
  });

  it('auto-expires past-due agency_trust mandates before uniqueness checks in create & bulkCreate (P0-6)', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });

    // Seed an active agency_trust mandate whose expires_at is in the past
    mockMandatesTable.push({
      id: 'mandate-expired-trust',
      owner_user_id: 'owner-1',
      property_id: 'prop-1',
      manager_user_id: 'old-agent-1',
      manager_email: 'old@agency.co.za',
      access_level: 'full_agent',
      status: 'active',
      collection_model: 'agency_trust',
      commission_basis: 'collected_rent',
      commission_percent: 8,
      fixed_monthly_fee_zar: null,
      vat_applicable: true,
      starts_at: '2024-01-01',
      expires_at: '2025-01-01',
      revoked_at: null,
      invite_token: 'tok-old-trust',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    });

    // 1. Single createPropertyMandate expires past-due row before inserting new agency_trust mandate
    const singleRes = await createPropertyMandate('tok-owner-1', {
      propertyId: 'prop-1',
      managerEmail: 'new@agency.co.za',
      accessLevel: 'full_agent',
      collectionModel: 'agency_trust',
      commissionPercent: 8,
      expiresAt: '2028-01-01',
    });
    expect(singleRes.success).toBe(true);
    expect(mockMandatesTable.find((m) => m.id === 'mandate-expired-trust')?.status).toBe('expired');
    expect(singleRes.mandate?.managerEmail).toBe('new@agency.co.za');

    // 2. Bulk createPropertyMandates also auto-expires past-due rows & never skips eligible properties
    mockMandatesTable = [
      {
        id: 'mandate-expired-trust-bulk',
        owner_user_id: 'owner-1',
        property_id: 'prop-1',
        manager_user_id: 'old-agent-2',
        manager_email: 'old2@agency.co.za',
        access_level: 'full_agent',
        status: 'pending',
        collection_model: 'agency_trust',
        commission_basis: 'collected_rent',
        commission_percent: 8,
        fixed_monthly_fee_zar: null,
        vat_applicable: true,
        starts_at: '2024-01-01',
        expires_at: '2025-06-01',
        revoked_at: null,
        invite_token: 'tok-old-bulk',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      },
    ];
    const bulkRes = await bulkCreatePropertyMandates('tok-owner-1', {
      propertyIds: ['prop-1'],
      managerEmail: 'replacement@agency.co.za',
      accessLevel: 'full_agent',
      collectionModel: 'agency_trust',
      commissionPercent: 8,
      expiresAt: '2028-01-01',
    });
    expect(bulkRes.success).toBe(true);
    expect(bulkRes.createdMandates).toHaveLength(1);
    expect(bulkRes.skippedPropertyIds).toEqual([]);
    expect(mockMandatesTable.find((m) => m.id === 'mandate-expired-trust-bulk')?.status).toBe('expired');
  });

  it('enforces persistent consume_rate_limit on mandate invite email dispatch when enabled', async () => {
    process.env.ENABLE_MANDATE_RATE_LIMIT_IN_TEST = 'true';
    process.env.RESEND_API_KEY = 're_test_key';
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'owner@example.co.za' } },
      error: null,
    });
    mockRpc.mockImplementation(async (fnName: string) => {
      if (fnName === 'consume_rate_limit') {
        return {
          data: [{ allowed: false, remaining: 0, retry_after_seconds: 1200 }],
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const res = await createPropertyMandate('tok-owner-1', {
      propertyId: 'prop-1',
      managerEmail: 'agent@agency.co.za',
      accessLevel: 'ops_manager',
      expiresAt: '2028-01-01',
    });

    expect(res.success).toBe(true);
    expect(res.emailSent).toBe(false);
    expect(res.emailError).toContain('Rate limit reached');
    expect(mockRpc).toHaveBeenCalledWith('consume_rate_limit', {
      p_bucket_key: expect.stringMatching(/^invite:/),
      p_max_requests: 3,
      p_window_seconds: 3600,
    });
  });
});
