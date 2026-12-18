import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { mapRentals } from '@/lib/db/migrateToCloud';
import { unmapRentals } from '@/lib/db/hydrateFromCloud';
import { bulkCreatePropertyMandates } from '@/app/actions/propertyMandates';
import { DelegatePropertyModal } from '../modals/DelegatePropertyModal';
import RentalPortfolioPage from '@/app/rentals/page';
import type { RentalProperty } from '@/types';

const mockGetUser = vi.fn();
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
        let mode: 'select' | 'insert' = 'select';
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
          insert: (rows: any[]) => {
            mode = 'insert';
            insertedPayload = rows;
            return builder;
          },
          then: (resolve: (v: any) => any) => Promise.resolve(mockExistingMandatesRows()).then(resolve),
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
});
