import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { mapRentals } from '@/lib/db/migrateToCloud';
import { unmapRentals } from '@/lib/db/hydrateFromCloud';
import { bulkCreatePropertyMandates, listIncomingMandates } from '@/app/actions/propertyMandates';
import { DelegatePropertyModal } from '../modals/DelegatePropertyModal';
import { ManagedRentalSummaryKpis } from '../ManagedRentalSummaryKpis';
import RentalPortfolioPage from '@/app/rentals/page';
import type { RentalProperty } from '@/types';
import type { ManagedRentalProperty, PropertyMandate } from '@/types/mandates';

const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockResendSend = vi.fn();
const mockPropertiesRows = vi.fn();
const mockExistingMandatesRows = vi.fn();
const mockInsertedMandatesRows = vi.fn();

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: (...args: any[]) => mockResendSend(...args),
    };
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: (...args: any[]) => mockGetUser(...args),
    },
    rpc: (...args: any[]) => mockRpc(...args),
    from: (table: string) => {
      if (table === 'properties') {
        const builder: any = {
          select: () => builder,
          eq: () => builder,
          in: () => Promise.resolve(mockPropertiesRows()),
        };
        return builder;
      }
      if (table === 'property_mandates') {
        let mode: 'select' | 'insert' | 'update' = 'select';
        let insertedPayload: any[] = [];
        const builder: any = {
          select: () => {
            if (mode === 'insert') {
              return Promise.resolve(mockInsertedMandatesRows(insertedPayload));
            }
            return builder;
          },
          eq: () => builder,
          in: () => builder,
          lt: () => builder,
          gte: () => builder,
          update: () => {
            mode = 'update';
            return builder;
          },
          insert: (rows: any[]) => {
            mode = 'insert';
            insertedPayload = rows;
            return builder;
          },
          then: (resolve: (v: any) => any) => {
            if (mode === 'update') {
              return Promise.resolve({ data: [], error: null }).then(resolve);
            }
            return Promise.resolve(mockExistingMandatesRows()).then(resolve);
          },
        };
        return builder;
      }
      if (table === 'profiles') {
        const builder: any = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: () => Promise.resolve({ data: { entity_name: 'Owner Trust (Pty) Ltd' }, error: null }),
        };
        return builder;
      }
      // mandate_activity_and_notifications
      return {
        insert: () => Promise.resolve({ error: null }),
      };
    },
  }),
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'tok-phase4' } },
      }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/rentals',
  useSearchParams: () => new URLSearchParams(),
}));

function makeRental(id: string, title: string, portfolioGroup?: string): RentalProperty {
  return {
    id,
    title,
    address: `${id} Street`,
    city: 'Sandton',
    province: 'Gauteng',
    portfolioGroup,
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 1500000,
    purchasePriceZAR: 1200000,
    purchaseDate: '2025-01-01',
    outstandingBondBalanceZAR: 0,
    bondInterestRatePercent: 11.25,
    monthlyBondPaymentZAR: 0,
    leases: [
      {
        id: `lease-${id}`,
        unitName: 'Unit 1',
        tenantName: 'Tenant',
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-12-31',
        monthlyRentZAR: 12000,
        depositHeldZAR: 12000,
        annualEscalationPercent: 7,
        status: 'Occupied',
      },
    ],
    monthlyGrossRentZAR: 12000,
    monthlyLeviesZAR: 1500,
    monthlyRatesTaxesZAR: 600,
    monthlyAgentFeeZAR: 0,
    monthlyMaintenanceReserveZAR: 500,
    maintenanceHistory: [],
    status: 'Occupied',
  };
}

describe('Property Manager Phase 4 — Portfolio Groups & Bulk Delegation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.RESEND_FROM_EMAIL = 'invites@moremelaproperties.co.za';

    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-p4', email: 'owner@example.co.za' } },
      error: null,
    });
    mockResendSend.mockResolvedValue({ data: { id: 'mail-bulk-1' }, error: null });
    useManagedRentalsStore.getState().resetManagedPortfolio();
    useCloudSyncStore.setState({ isAuthenticated: true });
  });

  it('atomically updates portfolioGroup in store and round-trips through cloud mappers', () => {
    const r1 = makeRental('p-1', 'Sandton 1');
    const r2 = makeRental('p-2', 'Sandton 2');
    const r3 = makeRental('p-3', 'Cape Town 1');
    usePortfolioStore.setState({ rentals: [r1, r2, r3] });

    usePortfolioStore.getState().setRentalsPortfolioGroup(['p-1', 'p-2'], '  Sandton   Cluster  ');
    const afterAssign = usePortfolioStore.getState().rentals;
    expect(afterAssign.find((r) => r.id === 'p-1')?.portfolioGroup).toBe('Sandton Cluster');
    expect(afterAssign.find((r) => r.id === 'p-2')?.portfolioGroup).toBe('Sandton Cluster');
    expect(afterAssign.find((r) => r.id === 'p-3')?.portfolioGroup).toBeUndefined();

    // Round-trip through migrateToCloud / hydrateFromCloud mappers
    const mapped = mapRentals(afterAssign, 'owner-p4');
    expect(mapped.find((r) => r.id === 'p-1')?.portfolio_group).toBe('Sandton Cluster');
    expect(mapped.find((r) => r.id === 'p-3')?.portfolio_group).toBeNull();

    const unmapped = unmapRentals(mapped as any);
    expect(unmapped.find((r) => r.id === 'p-1')?.portfolioGroup).toBe('Sandton Cluster');
    expect(unmapped.find((r) => r.id === 'p-3')?.portfolioGroup).toBeUndefined();

    // Atomic clear
    usePortfolioStore.getState().setRentalsPortfolioGroup(['p-1'], '   ');
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'p-1')?.portfolioGroup).toBeUndefined();
    expect(usePortfolioStore.getState().rentals.find((r) => r.id === 'p-2')?.portfolioGroup).toBe('Sandton Cluster');
  });

  it('bulkCreatePropertyMandates skips duplicate manager + agency_trust conflicts, tracks unsynced properties, and sends ONE consolidated email', async () => {
    mockPropertiesRows.mockReturnValue({
      data: [
        { id: 'p-1', title: 'Sandton 1', city: 'Sandton' },
        { id: 'p-2', title: 'Sandton 2', city: 'Sandton' },
        { id: 'p-3', title: 'Sandton 3', city: 'Sandton' },
      ],
      error: null,
    });
    // p-2 already delegated to agent@agency.co.za; p-3 already has an agency_trust collector
    mockExistingMandatesRows.mockReturnValue({
      data: [
        { property_id: 'p-2', manager_email: 'agent@agency.co.za', collection_model: 'owner_direct', status: 'active' },
        { property_id: 'p-3', manager_email: 'other@agency.co.za', collection_model: 'agency_trust', status: 'pending' },
      ],
      error: null,
    });
    mockInsertedMandatesRows.mockImplementation((rows: any[]) => ({
      data: rows.map((r, i) => ({
        id: `mandate-bulk-${i + 1}`,
        owner_user_id: r.owner_user_id,
        property_id: r.property_id,
        manager_user_id: null,
        manager_email: r.manager_email,
        access_level: r.access_level,
        status: r.status,
        collection_model: r.collection_model,
        commission_basis: r.commission_basis,
        commission_percent: r.commission_percent,
        fixed_monthly_fee_zar: r.fixed_monthly_fee_zar,
        vat_applicable: r.vat_applicable,
        starts_at: r.starts_at,
        expires_at: r.expires_at,
        revoked_at: null,
        invite_token: r.invite_token,
        created_at: '2026-12-18T10:00:00Z',
        updated_at: '2026-12-18T10:00:00Z',
      })),
      error: null,
    }));

    const res = await bulkCreatePropertyMandates('tok-phase4', {
      propertyIds: ['p-1', 'p-2', 'p-3', 'p-unsynced', 'p-1'],
      managerEmail: 'agent@agency.co.za',
      accessLevel: 'full_agent',
      collectionModel: 'agency_trust',
      commissionPercent: 8,
      vatApplicable: true,
      expiresAt: '2027-12-31',
    });

    expect(res.success).toBe(true);
    expect(res.createdMandates).toHaveLength(1);
    expect(res.createdMandates[0].propertyId).toBe('p-1');
    expect(res.skippedPropertyIds).toEqual(['p-2', 'p-3']);
    expect(res.skippedPropertyNames).toEqual(['Sandton 2', 'Sandton 3']);
    expect(res.missingPropertyIds).toEqual(['p-unsynced']);
    expect(res.failedCount).toBe(1);
    expect(res.needsCloudSync).toBe(true);
    expect(res.emailSent).toBe(true);
    // Strictly ONE consolidated email dispatched
    expect(mockResendSend).toHaveBeenCalledTimes(1);
    expect(mockResendSend.mock.calls[0][0].to).toEqual(['agent@agency.co.za']);
    expect(mockResendSend.mock.calls[0][0].html).toContain('Sandton 1');
  });

  it('DelegatePropertyModal renders single-property collapsed picker by default and expanded bulk checklist + group chips in multi-select mode', () => {
    const r1 = makeRental('p-1', 'Sandton 1', 'Sandton Cluster');
    const r2 = makeRental('p-2', 'Sandton 2', 'Sandton Cluster');
    const r3 = makeRental('p-3', 'Rosebank 1', 'Rosebank');
    const pool = [r1, r2, r3];

    const singleHtml = renderToStaticMarkup(
      <DelegatePropertyModal
        isOpen={true}
        property={r1}
        allOwnerRentals={pool}
        onClose={() => {}}
      />
    );
    expect(singleHtml).toContain('Properties Included (1 selected)');
    expect(singleHtml).toContain('Add more properties');
    expect(singleHtml).toContain('Send Mandate Invite');
    expect(singleHtml).not.toContain('delegate-quick-group-Sandton Cluster');

    const bulkHtml = renderToStaticMarkup(
      <DelegatePropertyModal
        isOpen={true}
        property={r1}
        initialPropertyIds={['p-1', 'p-2']}
        allOwnerRentals={pool}
        bulkHeaderLabel="Sandton Cluster"
        onClose={() => {}}
      />
    );
    expect(bulkHtml).toContain('Properties Included (2 selected)');
    expect(bulkHtml).toContain('data-testid="delegate-quick-group-Sandton Cluster"');
    expect(bulkHtml).toContain('data-testid="delegate-quick-group-Rosebank"');
    expect(bulkHtml).toContain('Send Bulk Invite (2 Properties)');
    expect(bulkHtml).not.toContain('Current &amp; Past Mandates');
  });

  it('RentalPortfolioPage keeps flat layout with 0 groups and shows collapsible folders + Delegate Group when groups exist', () => {
    usePortfolioStore.setState({
      rentals: [makeRental('p-1', 'Flat A'), makeRental('p-2', 'Flat B')],
    });
    const flatHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(flatHtml).not.toContain('data-testid="portfolio-group-filter-bar"');
    expect(flatHtml).not.toContain('Delegate Group');
    expect(flatHtml).toContain('data-testid="rentals-select-mode-btn"');

    usePortfolioStore.setState({
      rentals: [
        makeRental('p-1', 'Flat A', 'Sandton Cluster'),
        makeRental('p-2', 'Flat B', 'Sandton Cluster'),
        makeRental('p-3', 'Flat C'),
      ],
    });
    const groupedHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(groupedHtml).toContain('data-testid="portfolio-group-filter-bar"');
    expect(groupedHtml).toContain('Sandton Cluster (2)');
    expect(groupedHtml).toContain('Ungrouped (1)');
    expect(groupedHtml).toContain('data-testid="delegate-group-btn-Sandton Cluster"');
    expect(groupedHtml).toContain('Delegate Group');
  });

  it('DelegatePropertyModal shows per-row delegation pills, 1-click reuse prompt (up to 3 managers), and live non-overwrite conflict notes', () => {
    const p1 = makeRental('p-1', 'Sandton 1', 'Sandton Cluster');
    const p2 = makeRental('p-2', 'Sandton 2', 'Sandton Cluster');
    const p3 = makeRental('p-3', 'Sandton 3', 'Sandton Cluster');
    const p4 = makeRental('p-4', 'Sandton 4', 'Sandton Cluster');
    const p5 = makeRental('p-5', 'Sandton 5', 'Sandton Cluster');

    const baseMandate = (overrides: Partial<PropertyMandate>): PropertyMandate => ({
      id: 'm-1',
      ownerUserId: 'owner-p4',
      propertyId: 'p-1',
      managerUserId: 'mgr-1',
      managerEmail: 'morokakk@outlook.com',
      accessLevel: 'full_agent',
      status: 'active',
      collectionModel: 'agency_trust',
      commissionBasis: 'collected_rent',
      commissionPercent: 8,
      fixedMonthlyFeeZAR: null,
      vatApplicable: true,
      startsAt: '2026-12-01',
      expiresAt: '2027-12-31',
      revokedAt: null,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      ...overrides,
    });

    useManagedRentalsStore.setState({
      ownerMandates: [
        baseMandate({ id: 'm-1', propertyId: 'p-1', managerEmail: 'mgr1@agency.co.za', status: 'active', accessLevel: 'full_agent', collectionModel: 'agency_trust' }),
        baseMandate({ id: 'm-2', propertyId: 'p-2', managerEmail: 'mgr2@agency.co.za', status: 'pending', accessLevel: 'ops_manager', collectionModel: 'owner_direct' }),
        baseMandate({ id: 'm-3', propertyId: 'p-3', managerEmail: 'mgr3@agency.co.za', status: 'active', accessLevel: 'ops_manager', collectionModel: 'owner_direct' }),
        baseMandate({ id: 'm-4', propertyId: 'p-4', managerEmail: 'mgr4@agency.co.za', status: 'active', accessLevel: 'ops_manager', collectionModel: 'owner_direct' }),
      ],
    });

    // Mixed selection: 4 delegated + 1 undelegated -> badges + up to 3 reuse buttons
    const mixedHtml = renderToStaticMarkup(
      <DelegatePropertyModal
        isOpen={true}
        property={p1}
        initialPropertyIds={['p-1', 'p-2', 'p-3', 'p-4', 'p-5']}
        allOwnerRentals={[p1, p2, p3, p4, p5]}
        initialManagerEmail="mgr1@agency.co.za"
        onClose={() => {}}
      />
    );
    expect(mixedHtml).toContain('data-testid="delegate-row-mandate-badge-p-1"');
    expect(mixedHtml).toContain('Active: mgr1@agency.co.za • Full Agent');
    expect(mixedHtml).toContain('Pending: mgr2@agency.co.za • Ops');
    expect(mixedHtml).toContain('data-testid="match-existing-manager-card"');
    expect(mixedHtml).toContain('data-testid="reuse-existing-manager-btn"');
    expect(mixedHtml).toContain('data-testid="reuse-existing-manager-btn-1"');
    expect(mixedHtml).toContain('data-testid="reuse-existing-manager-btn-2"');
    expect(mixedHtml).not.toContain('data-testid="reuse-existing-manager-btn-3"');
    expect(mixedHtml).toContain('data-testid="delegate-conflict-summary"');
    expect(mixedHtml).toContain('Sandton 1');
    expect(mixedHtml).toContain('Send Bulk Invite (4 Remaining)');

    // All selected already delegated to same email -> disabled submit + clear message
    const allSameEmailHtml = renderToStaticMarkup(
      <DelegatePropertyModal
        isOpen={true}
        property={p1}
        initialPropertyIds={['p-1']}
        allOwnerRentals={[p1, p2]}
        initialManagerEmail="mgr1@agency.co.za"
        onClose={() => {}}
      />
    );
    expect(allSameEmailHtml).toContain('data-testid="delegate-all-conflicted-notice"');
    expect(allSameEmailHtml).toContain('All selected properties are already delegated to this manager.');
    expect(allSameEmailHtml).toMatch(/data-testid="delegate-submit-btn"[^>]*disabled=""/);

    // Agency Trust conflict with a different collector -> blocked with explicit notice
    const agencyTrustConflictHtml = renderToStaticMarkup(
      <DelegatePropertyModal
        isOpen={true}
        property={p1}
        initialPropertyIds={['p-1']}
        allOwnerRentals={[p1, p2]}
        initialManagerEmail="brandnew@agency.co.za"
        initialCollectionModel="agency_trust"
        onClose={() => {}}
      />
    );
    expect(agencyTrustConflictHtml).toContain('data-testid="delegate-all-conflicted-notice"');
    expect(agencyTrustConflictHtml).toContain(
      'All selected properties already have an active or pending Agency Trust collector.'
    );
  });

  it('listIncomingMandates maps POPIA-safe propertyTitle and propertyCity from RPC', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          id: 'mandate-inc-1',
          owner_user_id: 'owner-1',
          property_id: 'p-1',
          manager_user_id: null,
          manager_email: 'agent@agency.co.za',
          access_level: 'full_agent',
          status: 'pending',
          collection_model: 'agency_trust',
          commission_basis: 'collected_rent',
          commission_percent: 8,
          fixed_monthly_fee_zar: null,
          vat_applicable: true,
          starts_at: '2026-12-18',
          expires_at: '2027-12-31',
          revoked_at: null,
          invite_token: 'tok-inc-1',
          created_at: '2026-12-18T10:00:00Z',
          updated_at: '2026-12-18T10:00:00Z',
          property_title: 'Sandton View 401',
          property_city: 'Sandton',
        },
      ],
      error: null,
    });

    const res = await listIncomingMandates('tok-phase4');
    expect(mockRpc).toHaveBeenCalledWith('get_incoming_mandates_with_property');
    expect(res.success).toBe(true);
    expect(res.mandates[0].propertyTitle).toBe('Sandton View 401');
    expect(res.mandates[0].propertyCity).toBe('Sandton');
  });

  it('ManagedRentalSummaryKpis never nets a -R 15,000 prepayment against +R 15,000 arrears (P1-3)', () => {
    const baseMandate = (id: string, propId: string): PropertyMandate => ({
      id,
      ownerUserId: 'owner-1',
      propertyId: propId,
      managerUserId: 'mgr-1',
      managerEmail: 'mgr@agency.co.za',
      accessLevel: 'full_agent',
      status: 'active',
      collectionModel: 'agency_trust',
      commissionBasis: 'collected_rent',
      commissionPercent: 8,
      fixedMonthlyFeeZAR: null,
      vatApplicable: true,
      startsAt: '2026-01-01',
      expiresAt: '2027-12-31',
      revokedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const baseManaged = (id: string, openingBalance: number): ManagedRentalProperty => ({
      id,
      title: `Managed ${id}`,
      address: '1 Main Rd',
      city: 'Sandton',
      propertyType: 'Sectional Title Apartment',
      leases: [],
      archivedLeases: [],
      applicants: [],
      monthlyGrossRentZAR: 0,
      paymentRecords: [],
      arrearsWriteOffs: [],
      arrearsOpeningBalanceZAR: openingBalance,
      unpaidUtilityArrearsZAR: 0,
      maintenanceHistory: [],
      status: 'Occupied',
      utilityStatements: [],
      meterReadings: [],
      meterRegistry: [],
      mandate: baseMandate(`m-${id}`, id),
      statementIssuerProfile: {
        collectionModel: 'agency_trust',
        entityName: 'Owner 1',
        attributionLabel: 'Owner 1',
      },
    });

    const html = renderToStaticMarkup(
      <ManagedRentalSummaryKpis
        properties={[baseManaged('p-credit', -15000), baseManaged('p-arrears', 15000)]}
      />
    );

    expect(html).toContain('Outstanding tenant balances');
    expect(html).not.toContain('All managed units up to date');
    expect(html).toMatch(/15[\s\u00a0,]000/);
  });
});
