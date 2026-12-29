import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClient } from '@supabase/supabase-js';
import RaiseAccountantQueryModal from '@/components/accountant/RaiseAccountantQueryModal';
import QueriesTab from '@/components/accountant/tabs/QueriesTab';
import OwnerAccountantQueriesDrawer from '@/components/accountant/OwnerAccountantQueriesDrawer';
import OverviewTaxProfileTab from '@/components/accountant/tabs/OverviewTaxProfileTab';
import CommissionInvoicePrintModal from '@/components/mandates/CommissionInvoicePrintModal';
import TopHeader from '@/components/navigation/TopHeader';
import UpcomingDeadlines from '@/components/dashboard/UpcomingDeadlines';
import {
  ACCOUNTANT_QUERY_CATEGORIES,
  buildAccountantQueryTaskId,
  buildAccountantWorkbenchViewModel,
  formatAccountantQueryBody,
  formatRateTwoDecimals,
  mapAccountantQueryToTaskInput,
  parseAccountantQueryBody,
} from '@/lib/calculations/accountantWorkbench';
import {
  isAutoSyncedTaskId,
  syncAccountantExpiryTasks,
} from '@/lib/store/utils/taskSync';
import type {
  AccountantActivityItem,
  AccountantClientSnapshot,
  AccountantEngagement,
} from '@/types/accountant';
import type { CommissionInvoiceItem } from '@/types/mandates';
import type { TaskItem } from '@/types';

const mockSyncState = vi.hoisted(() => ({
  status: 'local_only' as 'local_only' | 'syncing' | 'synced' | 'error',
  lastSyncedAt: null as string | null,
  error: null as string | null,
  isAuthenticated: false,
}));

const mockAccountantState = vi.hoisted(() => ({
  incomingEngagements: [] as any[],
  ownerEngagements: [] as AccountantEngagement[],
  ownerActivity: [] as AccountantActivityItem[],
  unreadQueryCount: 0,
  activeEngagementId: null as string | null,
  clientSnapshot: null as AccountantClientSnapshot | null,
  clientQueries: [] as AccountantActivityItem[],
  isLoading: false,
  isLoadingClient: false,
  error: null as string | null,
  lastFetchedAt: null as string | null,
  fetchIncomingEngagements: vi.fn(async () => {}),
  fetchOwnerAccountantSummary: vi.fn(async () => {}),
  loadClientPortfolio: vi.fn(async () => {}),
  refreshClientQueries: vi.fn(async () => {}),
  resetAccountantWorkbench: vi.fn(),
}));

const mockPortfolioState = vi.hoisted(() => ({
  rentals: [] as any[],
  flips: [] as any[],
  developments: [] as any[],
  opportunities: [] as any[],
  funding: [] as any[],
  tasks: [] as TaskItem[],
  suppliers: [] as any[],
  investorProfile: {} as any,
  proposalOverridesByDealId: {} as Record<string, any>,
  addTask: vi.fn(),
  resetToDemoData: vi.fn(),
  clearAllData: vi.fn(),
  importPortfolioJSON: vi.fn(),
}));

const mockManagedState = vi.hoisted(() => ({
  ownerMandates: [] as any[],
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    const MockDynamic = () => null;
    return MockDynamic;
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(),
}));

const resendSendMock = vi.fn().mockResolvedValue({ data: { id: 're_p2' }, error: null });
vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = { send: resendSendMock };
  },
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok-p2' } } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock('@/hooks/useAutoCloudSync', () => ({
  useCloudSyncStore: Object.assign(
    (selector: (s: typeof mockSyncState) => unknown) => selector(mockSyncState),
    { getState: () => mockSyncState }
  ),
  retrySync: vi.fn(),
}));

vi.mock('@/lib/store/useAccountantWorkbenchStore', () => ({
  useAccountantWorkbenchStore: Object.assign(
    (selector: (s: typeof mockAccountantState) => unknown) => selector(mockAccountantState),
    { getState: () => mockAccountantState }
  ),
}));

vi.mock('@/lib/store/useManagedRentalsStore', () => ({
  useManagedRentalsStore: Object.assign(
    (selector: (s: typeof mockManagedState) => unknown) => selector(mockManagedState),
    { getState: () => mockManagedState }
  ),
}));

vi.mock('@/lib/store/usePortfolioStore', () => ({
  usePortfolioStore: Object.assign(
    (selector: (s: typeof mockPortfolioState) => unknown) => selector(mockPortfolioState),
    { getState: () => mockPortfolioState }
  ),
  usePortfolioSummary: () => ({
    netEquity: 1000000,
    totalGrossAssetValue: 2000000,
    totalFundingLiabilities: 1000000,
    monthlyNetRentalCashflow: 5000,
    annualRentalTaxReserve: 12000,
    liquidCapitalReserve: 100000,
  }),
}));

const sampleEngagement: AccountantEngagement = {
  id: 'eng-p2-1',
  ownerUserId: 'owner-1',
  accountantUserId: 'acct-1',
  accountantEmail: 'cpa@practice.co.za',
  firmLabel: 'Pretorius Tax',
  status: 'active',
  allowExports: true,
  expiresAt: null,
  revokedAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const sampleSnapshot: AccountantClientSnapshot = {
  engagement: sampleEngagement,
  investorProfile: {
    entityName: 'Moremela Holdings (Pty) Ltd',
    registrationOrId: '2026/123456/07',
    defaultTaxEntityType: 'Company (27%)',
    marginalTaxRatePercent: 31,
    defaultPrimeRatePercent: 10.75,
    defaultAgentCommissionPercent: 5,
    vatExemptAgent: false,
    defaultVatRegisteredDeveloper: true,
  },
  liquidCapitalReserve: 100000,
  rentals: [],
  flips: [],
  developments: [],
  funding: [],
  ownerCommissionInvoices: [],
  managerCommissionInvoices: [],
};

const sampleQueryNeedsOwner: AccountantActivityItem = {
  id: 'q-open-1',
  engagementId: 'eng-p2-1',
  ownerUserId: 'owner-1',
  actorUserId: 'acct-1',
  kind: 'query',
  entityType: 'commission_invoice',
  entityId: 'inv-1',
  entityLabel: 'INV-202612-001',
  taxYear: 'FY2027',
  title: 'Missing VAT tax invoice slip',
  body: formatAccountantQueryBody('VAT Classification Check', 'Please confirm supplier VAT number.'),
  ownerReply: null,
  ownerRepliedAt: null,
  clearedAt: null,
  status: 'needs_owner',
  payload: {},
  createdAt: '2026-12-28T10:00:00Z',
};

const sampleQueryReplied: AccountantActivityItem = {
  ...sampleQueryNeedsOwner,
  id: 'q-rep-1',
  entityType: 'rental',
  entityId: 'rent-1',
  entityLabel: 'Sandton Suite',
  status: 'owner_replied',
  ownerReply: 'Invoice uploaded to shared folder.',
  ownerRepliedAt: '2026-12-29T08:00:00Z',
};

const sampleQueryCleared: AccountantActivityItem = {
  ...sampleQueryReplied,
  id: 'q-clr-1',
  status: 'cleared',
  clearedAt: '2026-12-29T12:00:00Z',
};

const sampleExportAudit: AccountantActivityItem = {
  id: 'exp-1',
  engagementId: 'eng-p2-1',
  ownerUserId: 'owner-1',
  actorUserId: 'acct-1',
  kind: 'export_audit',
  entityType: 'portfolio',
  entityId: null,
  entityLabel: null,
  taxYear: 'FY2027',
  title: 'Accountant exported itr12_xlsx',
  body: null,
  ownerReply: null,
  ownerRepliedAt: null,
  clearedAt: null,
  status: 'logged',
  payload: { exportType: 'itr12_xlsx', entityFilter: 'Company (27%)' },
  createdAt: '2026-12-29T11:00:00Z',
};

const sampleCommissionInvoice: CommissionInvoiceItem = {
  id: 'inv-print-1',
  mandateId: 'm-1',
  ownerUserId: 'owner-1',
  propertyId: 'prop-1',
  actorUserId: 'mgr-1',
  title: 'Commission Invoice INV-202612-0001',
  body: null,
  status: 'acknowledged',
  createdAt: '2026-12-15T10:00:00Z',
  metadata: {
    invoiceNumber: 'INV-202612-0001',
    billingMonth: '2026-12',
    propertyTitle: 'Sandhurst Suite',
    collectionModel: 'owner_direct',
    collectedRentZAR: 15000,
    commissionPercent: 8,
    commissionExclVatZAR: 1200,
    vatApplicable: true,
    vatAmountZAR: 180,
    totalCommissionInclVatZAR: 1380,
    netDisbursementToOwnerZAR: 0,
    settlementDirection: 'invoice_owner',
  },
};

describe('Phase 2 — Dedicated Accountant Workbench', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncState.isAuthenticated = false;
    mockAccountantState.ownerEngagements = [];
    mockAccountantState.ownerActivity = [];
    mockAccountantState.unreadQueryCount = 0;
    mockAccountantState.clientQueries = [];
    mockPortfolioState.tasks = [];
    mockManagedState.ownerMandates = [];
  });

  describe('Pure Phase 2 helpers & task mapping', () => {
    it('encodes and parses query category cleanly and maps LinkedEntity[' + "'type'" + '] strictly (Guardrail #1)', () => {
      const formatted = formatAccountantQueryBody('VAT Classification Check', 'Check input VAT.');
      expect(parseAccountantQueryBody(formatted)).toEqual({
        category: 'VAT Classification Check',
        details: 'Check input VAT.',
      });

      const generalTask = mapAccountantQueryToTaskInput(sampleQueryNeedsOwner);
      expect(generalTask.id).toBe(buildAccountantQueryTaskId('q-open-1'));
      expect(generalTask.linkedEntity.type).toBe('general');
      expect(generalTask.linkedEntity.id).toBeUndefined();

      const rentalTask = mapAccountantQueryToTaskInput(sampleQueryReplied);
      expect(rentalTask.linkedEntity.type).toBe('rental');
      expect(rentalTask.linkedEntity.id).toBe('rent-1');

      expect(isAutoSyncedTaskId('task-acct-query-q-open-1')).toBe(false);
      expect(isAutoSyncedTaskId('task-accountant-expiry-eng-1')).toBe(true);
    });

    it('formats prime rate to 2 decimal places', () => {
      expect(formatRateTwoDecimals(10.75)).toBe('10.75%');
      expect(formatRateTwoDecimals(11)).toBe('11.00%');
      expect(formatRateTwoDecimals(null)).toBe('0.00%');
    });
  });

  describe('RaiseAccountantQueryModal & email opt-out', () => {
    it('renders data-sensitive modal with all 6 categories and email checkbox checked by default', () => {
      const html = renderToStaticMarkup(
        <RaiseAccountantQueryModal
          isOpen={true}
          onClose={vi.fn()}
          engagementId="eng-p2-1"
          accessToken="tok-p2"
          snapshot={sampleSnapshot}
          defaultTaxYear="FY2027"
          onQueryCreated={vi.fn()}
        />
      );
      expect(html).toContain('data-sensitive="true"');
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      for (const category of ACCOUNTANT_QUERY_CATEGORIES) {
        expect(html).toContain(category);
      }
      expect(html).toMatch(/data-testid="raise-query-email-checkbox"[^>]*checked=""/);
    });

    it('skips Resend email dispatch when notifyOwnerByEmail is false', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
      process.env.RESEND_API_KEY = 're_test_key';

      const mockSb = {
        auth: {
          getUser: vi.fn(async () => ({
            data: { user: { id: 'acct-1', email: 'cpa@practice.co.za' } },
            error: null,
          })),
        },
        rpc: vi.fn(async () => ({
          data: {
            query: {
              id: 'q-no-email',
              engagement_id: 'eng-p2-1',
              owner_user_id: 'owner-1',
              actor_user_id: 'acct-1',
              kind: 'query',
              entity_type: 'tax',
              title: 'Check provisional tax',
              body: 'Details',
              status: 'needs_owner',
              payload: {},
              created_at: '2026-12-29T10:00:00Z',
            },
            ownerEmail: 'owner@secret.co.za',
            ownerEntityName: 'Moremela Holdings',
          },
          error: null,
        })),
      };
      vi.mocked(createClient).mockReturnValue(mockSb as never);

      const { createAccountantQuery } = await import('@/app/actions/accountantEngagements');
      const res = await createAccountantQuery({
        engagementId: 'eng-p2-1',
        entityType: 'tax',
        title: 'Check provisional tax',
        body: 'Details',
        notifyOwnerByEmail: false,
        accessToken: 'tok-p2',
      });

      expect(res.success).toBe(true);
      expect(res.emailSent).toBe(false);
      expect(resendSendMock).not.toHaveBeenCalled();
      expect(JSON.stringify(res)).not.toContain('owner@secret.co.za');
    });
  });

  describe('QueriesTab & OwnerAccountantQueriesDrawer', () => {
    it('renders Needs Owner, Owner Replied, Cleared statuses and Mark Cleared buttons in QueriesTab', () => {
      const html = renderToStaticMarkup(
        <QueriesTab
          queries={[sampleQueryNeedsOwner, sampleQueryReplied, sampleQueryCleared]}
          accessToken="tok-p2"
          engagementId="eng-p2-1"
          onOpenRaiseModal={vi.fn()}
          onNotice={vi.fn()}
          onRefreshQueries={vi.fn(async () => {})}
        />
      );
      expect(html).toContain('Needs Owner');
      expect(html).toContain('Owner Replied');
      expect(html).toContain('Cleared');
      expect(html).toContain('Invoice uploaded to shared folder.');
      expect(html).toContain('data-testid="mark-cleared-btn-q-open-1"');
      expect(html).toContain('data-testid="mark-cleared-btn-q-rep-1"');
      expect(html).not.toContain('data-testid="mark-cleared-btn-q-clr-1"');
    });

    it('renders OwnerAccountantQueriesDrawer open queries, deduplicated /tasks button, and Export Audit Log', () => {
      mockAccountantState.ownerEngagements = [sampleEngagement];
      mockAccountantState.ownerActivity = [sampleQueryNeedsOwner, sampleQueryReplied, sampleExportAudit];
      mockAccountantState.unreadQueryCount = 1;
      mockPortfolioState.tasks = [
        {
          ...mapAccountantQueryToTaskInput(sampleQueryReplied),
          createdAt: '2026-12-29T09:00:00Z',
        },
      ];

      const openHtml = renderToStaticMarkup(
        <OwnerAccountantQueriesDrawer isOpen={true} onClose={vi.fn()} initialTab="open" />
      );
      expect(openHtml).toContain('data-sensitive="true"');
      expect(openHtml).toContain('Missing VAT tax invoice slip');
      expect(openHtml).toContain('Add to /tasks');
      expect(openHtml).toContain('Added to /tasks');

      const exportsHtml = renderToStaticMarkup(
        <OwnerAccountantQueriesDrawer isOpen={true} onClose={vi.fn()} initialTab="exports" />
      );
      expect(exportsHtml).toContain('data-testid="export-audit-row-exp-1"');
      expect(exportsHtml).toContain('SARS ITR12 Tax Schedule (.xlsx)');
      expect(exportsHtml).toContain('Company (27%)');
    });
  });

  describe('TopHeader conditional Accountant Queries trigger', () => {
    it('hides trigger when unauthenticated or when 0 engagements and 0 unread queries exist', () => {
      const unauthHtml = renderToStaticMarkup(<TopHeader title="Dashboard" />);
      expect(unauthHtml).not.toContain('top-header-accountant-queries-btn');

      mockSyncState.isAuthenticated = true;
      mockAccountantState.ownerEngagements = [];
      mockAccountantState.unreadQueryCount = 0;
      const zeroHtml = renderToStaticMarkup(<TopHeader title="Dashboard" />);
      expect(zeroHtml).not.toContain('top-header-accountant-queries-btn');
    });

    it('shows trigger and amber unread badge when owner has engagement or unread queries', () => {
      mockSyncState.isAuthenticated = true;
      mockAccountantState.ownerEngagements = [sampleEngagement];
      mockAccountantState.unreadQueryCount = 2;

      const html = renderToStaticMarkup(<TopHeader title="Dashboard" />);
      expect(html).toContain('data-testid="top-header-accountant-queries-btn"');
      expect(html).toContain('data-testid="top-header-accountant-unread-badge"');
      expect(html).toContain('>2<');
    });
  });

  describe('Optional expiry deadlines (taskSync & UpcomingDeadlines)', () => {
    it('ignores ongoing/revoked/pending engagements and creates + prunes 30-day expiry tasks', () => {
      const today = '2026-12-29';
      const ongoing: AccountantEngagement = { ...sampleEngagement, id: 'eng-ongoing', expiresAt: null };
      const expiringSoon: AccountantEngagement = { ...sampleEngagement, id: 'eng-soon', expiresAt: '2027-01-10' };
      const pendingDated: AccountantEngagement = { ...sampleEngagement, id: 'eng-pend', status: 'pending', expiresAt: '2027-01-05' };

      const synced = syncAccountantExpiryTasks([], [ongoing, expiringSoon, pendingDated], today);
      expect(synced.map((t) => t.id)).toEqual(['task-accountant-expiry-eng-soon']);
      expect(synced[0].linkedEntity.type).toBe('general');

      // Moving expiringSoon to Ongoing prunes its pending alert
      const pruned = syncAccountantExpiryTasks(
        synced,
        [{ ...expiringSoon, expiresAt: null }],
        today
      );
      expect(pruned).toHaveLength(0);
    });

    it('surfaces dated expiring accountant engagements in UpcomingDeadlines and ignores ongoing ones', () => {
      const tomorrow = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      mockAccountantState.ownerEngagements = [
        { ...sampleEngagement, id: 'eng-ong', expiresAt: null, firmLabel: 'Ongoing CPA' },
        { ...sampleEngagement, id: 'eng-exp', expiresAt: tomorrow, firmLabel: 'Tax Season CPA' },
      ];

      const html = renderToStaticMarkup(<UpcomingDeadlines />);
      expect(html).toContain('Tax Season CPA');
      expect(html).toContain('Accountant Expiring');
      expect(html).not.toContain('Ongoing CPA');
    });
  });

  describe('Phase 1B Visual Polish', () => {
    it('renders Default SA Prime Rate to 2 decimal places (10.75%) in OverviewTaxProfileTab', () => {
      const vm = buildAccountantWorkbenchViewModel(sampleSnapshot, 'All Entities', 'FY2027');
      const html = renderToStaticMarkup(
        <OverviewTaxProfileTab
          profile={sampleSnapshot.investorProfile}
          viewModel={vm}
          taxEntityFilter="All Entities"
        />
      );
      expect(html).toContain('10.75%');
      expect(html).not.toContain('10.8%');
    });

    it('hides Copy WhatsApp Summary and adjusts EFT copy when isAccountantReadOnly is true', () => {
      const defaultHtml = renderToStaticMarkup(
        <CommissionInvoicePrintModal
          invoice={sampleCommissionInvoice}
          isOpen={true}
          onClose={vi.fn()}
        />
      );
      expect(defaultHtml).toContain('data-testid="commission-print-copy-btn"');
      expect(defaultHtml).toContain('Payable by Property Owner via EFT to Agency Account below.');

      const acctHtml = renderToStaticMarkup(
        <CommissionInvoicePrintModal
          invoice={sampleCommissionInvoice}
          isOpen={true}
          isAccountantReadOnly={true}
          onClose={vi.fn()}
        />
      );
      expect(acctHtml).not.toContain('data-testid="commission-print-copy-btn"');
      expect(acctHtml).toContain('agency banking details redacted in accountant view');
    });
  });
});
