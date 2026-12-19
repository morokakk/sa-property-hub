import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BulkCommissionInvoiceModal } from '../BulkCommissionInvoiceModal';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import RentalPortfolioPage from '@/app/rentals/page';
import { MAX_BULK_COMMISSION_BATCH } from '@/lib/calculations/agencyCommission';
import type {
  CommissionInvoiceItem,
  ManagedRentalProperty,
  PropertyMandate,
} from '@/types/mandates';

const mockRpc = vi.fn();
const mockGetUser = vi.fn();
const mockCreateClient = vi.fn((..._args: unknown[]) => ({
  auth: { getUser: (...args: unknown[]) => mockGetUser(...args) },
  rpc: (...args: unknown[]) => mockRpc(...args),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'tok-bulk' } },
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

// Import the real server action (after mocking @supabase/supabase-js)
import { bulkCreateCommissionInvoices } from '@/app/actions/commissionInvoices';

function makeMandate(overrides: Partial<PropertyMandate> = {}): PropertyMandate {
  return {
    id: overrides.id || 'mandate-1',
    ownerUserId: overrides.ownerUserId || 'owner-a',
    propertyId: overrides.propertyId || 'prop-1',
    managerUserId: 'mgr-1',
    managerEmail: 'accounts@apexletting.co.za',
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
    ...overrides,
  };
}

function makeProp(
  id: string,
  title: string,
  ownerUserId: string,
  ownerLabel: string,
  opts: {
    collected?: number;
    commissionPercent?: number;
    vatApplicable?: boolean;
    collectionModel?: 'agency_trust' | 'owner_direct';
    accessLevel?: 'full_agent' | 'ops_manager';
    city?: string;
  } = {}
): ManagedRentalProperty {
  const collectionModel = opts.collectionModel || 'agency_trust';
  const collected = opts.collected ?? 20000;
  return {
    id,
    title,
    address: '10 Main Road',
    city: opts.city || 'Sandton',
    propertyType: 'Sectional Title Apartment',
    leases: [],
    archivedLeases: [],
    applicants: [],
    monthlyGrossRentZAR: collected,
    paymentRecords:
      collected > 0
        ? [
            {
              id: `pay-${id}`,
              propertyId: id,
              periodMonth: '2026-12',
              paymentDate: '2026-12-02',
              amountReceivedZAR: collected,
              paymentMethod: 'EFT',
              createdAt: '2026-12-02T00:00:00Z',
            },
          ]
        : [],
    arrearsWriteOffs: [],
    arrearsOpeningBalanceZAR: 0,
    unpaidUtilityArrearsZAR: 0,
    maintenanceHistory: [],
    status: 'Occupied',
    utilityStatements: [],
    meterReadings: [],
    meterRegistry: [],
    mandate: makeMandate({
      id: `m-${id}`,
      ownerUserId,
      propertyId: id,
      accessLevel: opts.accessLevel || 'full_agent',
      collectionModel,
      commissionPercent: opts.commissionPercent ?? 8,
      vatApplicable: opts.vatApplicable ?? true,
    }),
    statementIssuerProfile: {
      collectionModel,
      entityName: collectionModel === 'agency_trust' ? 'Apex Letting' : ownerLabel,
      attributionLabel:
        collectionModel === 'agency_trust'
          ? `Apex Letting (Managing Agent for ${ownerLabel})`
          : `Managed by Apex Letting on behalf of ${ownerLabel}`,
    },
  };
}

function makeInvoice(id: string, propertyId: string, invoiceNumber: string, billingMonth = '2026-12'): CommissionInvoiceItem {
  return {
    id,
    mandateId: `m-${propertyId}`,
    ownerUserId: 'owner-a',
    propertyId,
    actorUserId: 'mgr-1',
    title: `Commission Invoice ${invoiceNumber}`,
    body: null,
    status: 'open',
    createdAt: '2026-12-10T10:00:00Z',
    metadata: {
      invoiceNumber,
      billingMonth,
      collectedRentZAR: 20000,
      commissionPercent: 8,
      vatApplicable: true,
      collectionModel: 'agency_trust',
      commissionExclVatZAR: 1600,
      vatAmountZAR: 240,
      totalCommissionInclVatZAR: 1840,
      netDisbursementToOwnerZAR: 18160,
      settlementDirection: 'deducted_from_trust',
    },
  };
}

describe('Bulk Commission Invoicing (Store, Action, Modal & Toolbar Gating)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'mgr-1' } }, error: null });
    useManagedRentalsStore.getState().resetManagedPortfolio();
    useCloudSyncStore.setState({ isAuthenticated: true });
  });

  it('prependManagerCommissionInvoices prepends newest-first, deduplicates by id, and leaves usePortfolioStore untouched', () => {
    const ownerRentalsBefore = usePortfolioStore.getState().rentals;
    const inv1 = makeInvoice('inv-1', 'p-1', 'INV-202612-0001');
    const inv2 = makeInvoice('inv-2', 'p-2', 'INV-202612-0002');
    const inv1Updated = { ...inv1, status: 'acknowledged' as const };

    useManagedRentalsStore.getState().prependManagerCommissionInvoices([inv1]);
    useManagedRentalsStore.getState().prependManagerCommissionInvoices([inv2, inv1Updated]);

    const stored = useManagedRentalsStore.getState().managerCommissionInvoices;
    expect(stored).toHaveLength(2);
    expect(stored.map((i) => i.id)).toEqual(['inv-2', 'inv-1']);
    expect(stored[1].status).toBe('acknowledged');
    expect(usePortfolioStore.getState().rentals).toBe(ownerRentalsBefore);
  });

  it('bulkCreateCommissionInvoices enforces max 50 batch cap and classifies skips vs failures without aborting', async () => {
    // 1. Batch cap check (>50 unique IDs)
    const tooManyIds = Array.from({ length: MAX_BULK_COMMISSION_BATCH + 1 }, (_, i) => `prop-${i}`);
    const capRes = await bulkCreateCommissionInvoices({
      propertyIds: tooManyIds,
      billingMonth: '2026-12',
      accessToken: 'tok-valid',
    });
    expect(capRes.success).toBe(false);
    expect(capRes.error).toContain('50');
    expect(mockRpc).not.toHaveBeenCalled();

    // 2. Partial batch: success + duplicate skip (23505) + zero rent skip (22023) + zero comm skip (22023) + auth failure (42501)
    mockRpc.mockImplementation(async (_name: string, params: { p_property_id: string }) => {
      switch (params.p_property_id) {
        case 'p-ok':
          return {
            data: {
              id: 'inv-ok',
              mandate_id: 'm-ok',
              owner_user_id: 'owner-a',
              property_id: 'p-ok',
              actor_user_id: 'mgr-1',
              title: 'Commission Invoice INV-202612-P-OK',
              status: 'open',
              created_at: '2026-12-19T00:00:00Z',
              payload: {
                invoiceNumber: 'INV-202612-P-OK',
                billingMonth: '2026-12',
                collectedRentZAR: 20000,
                commissionPercent: 8,
                vatApplicable: true,
                collectionModel: 'agency_trust',
                commissionExclVatZAR: 1600,
                vatAmountZAR: 240,
                totalCommissionInclVatZAR: 1840,
                netDisbursementToOwnerZAR: 18160,
                settlementDirection: 'deducted_from_trust',
              },
            },
            error: null,
          };
        case 'p-dup':
          return {
            data: null,
            error: { code: '23505', message: 'Commission invoice already exists for 2026-12.' },
          };
        case 'p-zero-rent':
          return {
            data: null,
            error: { code: '22023', message: 'No collected rent recorded for 2026-12; cannot issue a R0 commission invoice.' },
          };
        case 'p-zero-comm':
          return {
            data: null,
            error: { code: '22023', message: 'Mandate commission_percent must be greater than zero to issue a commission invoice.' },
          };
        case 'p-fail':
          return {
            data: null,
            error: { code: '42501', message: 'Unauthorized mandate access.' },
          };
        default:
          return { data: null, error: { message: 'Unknown' } };
      }
    });

    const batchRes = await bulkCreateCommissionInvoices({
      propertyIds: ['p-ok', 'p-ok', 'p-dup', 'p-zero-rent', 'p-zero-comm', 'p-fail'],
      billingMonth: '2026-12',
      notes: 'December billing run',
      accessToken: 'tok-valid',
    });

    expect(mockRpc).toHaveBeenCalledTimes(5); // deduplicated p-ok
    expect(batchRes.success).toBe(true);
    expect(batchRes.createdInvoices).toHaveLength(1);
    expect(batchRes.createdInvoices[0].propertyId).toBe('p-ok');
    expect(batchRes.skippedPropertyIds).toEqual(['p-dup', 'p-zero-rent', 'p-zero-comm']);
    expect(batchRes.failedItems).toHaveLength(1);
    expect(batchRes.failedItems[0].propertyId).toBe('p-fail');
  });

  it('renders eligible, already invoiced with View button, zero rent, zero commission, and multi-owner groups cleanly', () => {
    const props = [
      makeProp('p-elig-1', 'Alpha Lofts', 'owner-1', 'Kgotso Holdings', { collected: 20000, commissionPercent: 8, vatApplicable: true }),
      makeProp('p-elig-2', 'Beta Villas', 'owner-2', 'Mokoena Trust', { collected: 15000, commissionPercent: 10, vatApplicable: false, collectionModel: 'owner_direct' }),
      makeProp('p-dup', 'Gamma Suite', 'owner-1', 'Kgotso Holdings', { collected: 18000 }),
      makeProp('p-zero-rent', 'Delta Flat', 'owner-2', 'Mokoena Trust', { collected: 0 }),
      makeProp('p-zero-comm', 'Epsilon Unit', 'owner-2', 'Mokoena Trust', { collected: 12000, commissionPercent: 0 }),
    ];

    useManagedRentalsStore.setState({
      managerCommissionInvoices: [makeInvoice('inv-gamma', 'p-dup', 'INV-202612-GMMA', '2026-12')],
    });

    const html = renderToStaticMarkup(
      <BulkCommissionInvoiceModal
        isOpen
        onClose={() => {}}
        managedRentals={props}
        onViewInvoice={() => {}}
        initialBillingMonth="2026-12"
      />
    );

    expect(html).toContain('data-testid="bulk-commission-modal"');
    expect(html).toContain('data-testid="bulk-commission-month-input"');
    expect(html).toContain('data-testid="bulk-commission-owner-group-owner-1"');
    expect(html).toContain('data-testid="bulk-commission-owner-group-owner-2"');
    expect(html).toContain('Owner: Kgotso Holdings');
    expect(html).toContain('Owner: Mokoena Trust');
    expect(html).toContain('Already invoiced (INV-202612-GMMA)');
    expect(html).toContain('data-testid="bulk-commission-view-p-dup"');
    expect(html).toContain('R 0 collected');
    expect(html).toContain('0% commission');
    expect(html).toContain('Issue 2 Commission Invoices');
    expect(html).toContain('2 of 5 ready');
    // 1840 + 1500 = 3340.00
    expect(html).toMatch(/3[\s\u00a0]340[.,]00/);
  });

  it('renders a flat list (no owner headers) when all properties belong to a single owner', () => {
    const props = [
      makeProp('p-1', 'Sandton One', 'owner-solo', 'Solo Family Trust', { collected: 10000, commissionPercent: 10, vatApplicable: false }),
      makeProp('p-2', 'Rosebank Two', 'owner-solo', 'Solo Family Trust', { collected: 20000, commissionPercent: 10, vatApplicable: false }),
    ];

    const html = renderToStaticMarkup(
      <BulkCommissionInvoiceModal
        isOpen
        onClose={() => {}}
        managedRentals={props}
        initialBillingMonth="2026-12"
      />
    );

    expect(html).not.toContain('data-testid="bulk-commission-owner-group-owner-solo"');
    expect(html).toContain('Issue 2 Commission Invoices');
    expect(html).toMatch(/3[\s\u00a0]000[.,]00/);
  });

  it('never renders Bulk Commission CTA in Owner scope and enforces >= 2 full_agent gating in /rentals', () => {
    const twoFullAgents = [
      makeProp('p-a', 'Prop A', 'owner-1', 'Owner 1'),
      makeProp('p-b', 'Prop B', 'owner-1', 'Owner 1'),
    ];
    useCloudSyncStore.setState({ isAuthenticated: true });
    useManagedRentalsStore.setState({ managedRentals: twoFullAgents });

    // Owner scope (default) never displays the managed Bulk Commission button
    const ownerHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(ownerHtml).not.toContain('data-testid="managed-bulk-commission-btn"');

    // Guard source contracts on /rentals/page.tsx and BulkCommissionInvoiceModal.tsx
    const rentalsPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/rentals/page.tsx'),
      'utf8'
    );
    expect(rentalsPageSrc).toContain('fullAgentManagedCount >= 2');
    expect(rentalsPageSrc).toContain('data-testid="managed-bulk-commission-btn"');
    expect(rentalsPageSrc).toContain('flex-col sm:flex-row');
    expect(rentalsPageSrc).toContain('<BulkCommissionInvoiceModal');
    expect(rentalsPageSrc).toContain('setIsBulkCommissionOpen(false)');

    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/mandates/BulkCommissionInvoiceModal.tsx'),
      'utf8'
    );
    expect(modalSrc).toContain('useModalBackdropDismiss(onClose, isSubmitting)');
    expect(modalSrc).toContain('setFailedItems([])');
    expect(modalSrc).toContain('MAX_BULK_COMMISSION_BATCH');
  });

  it('renders and distinguishes two owners sharing the same propertyId cleanly inside BulkCommissionInvoiceModal (P0-2)', () => {
    const ownerA = makeProp('rental-1', 'Sandton Unit (Owner A)', 'owner-a', 'Owner A Holdings', {
      collected: 10000,
      commissionPercent: 10,
      vatApplicable: false,
    });
    ownerA.mandate.id = 'mandate-a';

    const ownerB = makeProp('rental-1', 'Sandton Unit (Owner B)', 'owner-b', 'Owner B Trust', {
      collected: 20000,
      commissionPercent: 10,
      vatApplicable: false,
    });
    ownerB.mandate.id = 'mandate-b';

    const existingForA = makeInvoice('inv-a', 'rental-1', 'INV-202612-A', '2026-12');
    existingForA.mandateId = 'mandate-a';
    existingForA.ownerUserId = 'owner-a';

    useManagedRentalsStore.setState({
      managerCommissionInvoices: [existingForA],
    });

    const html = renderToStaticMarkup(
      <BulkCommissionInvoiceModal
        isOpen
        onClose={() => {}}
        managedRentals={[ownerA, ownerB]}
        initialBillingMonth="2026-12"
      />
    );

    expect(html).toContain('Owner: Owner A Holdings');
    expect(html).toContain('Owner: Owner B Trust');
    expect(html).toContain('Already invoiced (INV-202612-A)');
    expect(html).toContain('1 of 2 ready');
    expect(html).toContain('Issue 1 Commission Invoice');
    expect(html).toMatch(/2[\s\u00a0]000[.,]00/);
  });
});
