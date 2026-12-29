import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Sidebar from '@/components/navigation/Sidebar';
import AccountantWorkbenchClient from '@/components/accountant/AccountantWorkbenchClient';
import AccountantExportsMenu from '@/components/accountant/AccountantExportsMenu';
import OwnerAccountantAccessCard from '@/components/accountant/OwnerAccountantAccessCard';
import FundingDebtTab from '@/components/accountant/tabs/FundingDebtTab';
import OverviewTaxProfileTab from '@/components/accountant/tabs/OverviewTaxProfileTab';
import RentalsGlTab from '@/components/accountant/tabs/RentalsGlTab';
import { partitionFundingByTaxEntity } from '@/lib/calculations/taxEntityNormalization';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import {
  buildAccountantWorkbenchViewModel,
  buildSaTaxYearOptions,
  computeAccountantExpiryDate,
} from '@/lib/calculations/accountantWorkbench';
import { resolveEffectiveAccountantStatus } from '@/lib/accountant/projectAccountantClientSnapshot';
import type {
  AccountantActivityItem,
  AccountantClientSnapshot,
  AccountantEngagement,
  IncomingAccountantEngagement,
} from '@/types/accountant';

const mockSyncState = vi.hoisted(() => ({
  status: 'local_only' as 'local_only' | 'syncing' | 'synced' | 'error',
  lastSyncedAt: null as string | null,
  error: null as string | null,
  isAuthenticated: false,
}));

const mockAccountantState = vi.hoisted(() => ({
  incomingEngagements: [] as IncomingAccountantEngagement[],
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
  resetAccountantWorkbench: vi.fn(() => {
    mockAccountantState.incomingEngagements = [];
    mockAccountantState.ownerEngagements = [];
    mockAccountantState.ownerActivity = [];
    mockAccountantState.unreadQueryCount = 0;
    mockAccountantState.activeEngagementId = null;
    mockAccountantState.clientSnapshot = null;
    mockAccountantState.clientQueries = [];
    mockAccountantState.isLoading = false;
    mockAccountantState.isLoadingClient = false;
    mockAccountantState.error = null;
    mockAccountantState.lastFetchedAt = null;
  }),
}));

vi.mock('@/hooks/useAutoCloudSync', () => ({
  useCloudSyncStore: Object.assign(
    (selector: (s: typeof mockSyncState) => unknown) => selector(mockSyncState),
    {
      getState: () => mockSyncState,
      setState: (patch: Partial<typeof mockSyncState>) => Object.assign(mockSyncState, patch),
    }
  ),
  retrySync: vi.fn(),
}));

vi.mock('@/lib/store/useAccountantWorkbenchStore', () => ({
  useAccountantWorkbenchStore: Object.assign(
    (selector: (s: typeof mockAccountantState) => unknown) => selector(mockAccountantState),
    {
      getState: () => mockAccountantState,
      setState: (patch: Partial<typeof mockAccountantState>) =>
        Object.assign(mockAccountantState, patch),
    }
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/accountant',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    const MockDynamic = () => null;
    return MockDynamic;
  },
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { access_token: 'jwt-test-token', user: { id: 'user-1', email: 'cpa@firm.co.za' } } },
      })),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
    },
  },
}));

vi.mock('@/app/actions/accountantEngagements', () => ({
  createAccountantEngagement: vi.fn(async () => ({ success: true, emailSent: true })),
  listOwnerAccountantEngagements: vi.fn(async () => ({ success: true, engagements: [] })),
  updateOrRevokeAccountantEngagement: vi.fn(async () => ({ success: true })),
  resendAccountantInviteEmail: vi.fn(async () => ({ success: true, emailSent: true })),
  listIncomingAccountantEngagements: vi.fn(async () => ({ success: true, engagements: [] })),
  respondToAccountantEngagement: vi.fn(async () => ({ success: true })),
  fetchAccountantClientPortfolio: vi.fn(async () => ({ success: false, error: 'Not mocked' })),
  listAccountantActivity: vi.fn(async () => ({ success: true, items: [] })),
  logAccountantExportEvent: vi.fn(async () => ({ success: true })),
}));

function buildEngagement(overrides: Partial<IncomingAccountantEngagement> = {}): IncomingAccountantEngagement {
  return {
    id: 'eng-active',
    ownerUserId: 'owner-1',
    accountantUserId: 'acct-1',
    accountantEmail: 'cpa@firm.co.za',
    firmLabel: 'Tax Pros',
    status: 'active',
    allowExports: true,
    expiresAt: null,
    revokedAt: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ownerEntityName: 'Moremela Holdings (Pty) Ltd',
    ownerTaxEntityType: 'Company (27%)',
    openQueryCount: 0,
    repliedQueryCount: 0,
    ...overrides,
  };
}

function buildSnapshot(overrides: Partial<AccountantClientSnapshot> = {}): AccountantClientSnapshot {
  const engagement = overrides.engagement || buildEngagement();
  return {
    engagement,
    investorProfile: {
      entityName: 'Moremela Holdings (Pty) Ltd',
      tradingAs: 'Moremela Properties',
      registrationOrId: '2022/123456/07',
      defaultTaxEntityType: 'Company (27%)',
      marginalTaxRatePercent: 31,
      defaultPrimeRatePercent: 10.75,
      defaultAgentCommissionPercent: 5,
      vatExemptAgent: false,
      defaultVatRegisteredDeveloper: true,
    },
    liquidCapitalReserve: 250000,
    rentals: [
      {
        id: 'rent-co',
        title: 'Sandton Corporate Suite',
        address: '10 Rivonia Rd',
        city: 'Sandton',
        propertyType: 'Sectional Title',
        marketValueZAR: 2000000,
        purchasePriceZAR: 1500000,
        purchaseDate: '2023-05-01',
        outstandingBondBalanceZAR: 1000000,
        bondInterestRatePercent: 11,
        monthlyBondPaymentZAR: 10300,
        taxEntityTypeOverride: 'Company (27%)',
        leases: [],
        monthlyGrossRentZAR: 18000,
        monthlyLeviesZAR: 2000,
        monthlyRatesTaxesZAR: 1000,
        monthlyAgentFeeZAR: 900,
        monthlyMaintenanceReserveZAR: 500,
        maintenanceHistory: [],
        status: 'Occupied',
        transactions: [],
      } as never,
      {
        id: 'rent-ind',
        title: 'Randburg Personal Flat',
        address: '22 Oak Ave',
        city: 'Randburg',
        propertyType: 'Sectional Title',
        marketValueZAR: 1000000,
        purchasePriceZAR: 800000,
        purchaseDate: '2024-03-01',
        outstandingBondBalanceZAR: 500000,
        bondInterestRatePercent: 11,
        monthlyBondPaymentZAR: 5150,
        taxEntityTypeOverride: 'Individual (45%)',
        leases: [],
        monthlyGrossRentZAR: 9500,
        monthlyLeviesZAR: 1200,
        monthlyRatesTaxesZAR: 600,
        monthlyAgentFeeZAR: 0,
        monthlyMaintenanceReserveZAR: 300,
        maintenanceHistory: [],
        status: 'Occupied',
        transactions: [],
      } as never,
    ],
    flips: [],
    developments: [],
    funding: [
      {
        id: 'fund-co',
        lenderName: 'Company Mezz Lender',
        fundingType: 'Private Lender',
        capitalAmountZAR: 400000,
        drawnAmountZAR: 300000,
        totalRepaidZAR: 0,
        totalInterestPaidZAR: 18000,
        linkedDealId: 'rent-co',
        linkedDealName: 'Sandton Corporate Suite',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 12,
        status: 'Active',
      } as never,
      {
        id: 'fund-unlinked',
        lenderName: 'General Working Capital Line',
        fundingType: 'Private Lender',
        capitalAmountZAR: 600000,
        drawnAmountZAR: 250000,
        totalRepaidZAR: 0,
        totalInterestPaidZAR: 10000,
        linkedDealId: '',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 11,
        status: 'Active',
      } as never,
    ],
    ownerCommissionInvoices: [],
    managerCommissionInvoices: [],
    ...overrides,
  };
}

describe('Phase 1B — Dedicated Accountant Workbench', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncState.status = 'local_only';
    mockSyncState.lastSyncedAt = null;
    mockSyncState.error = null;
    mockSyncState.isAuthenticated = false;
    mockAccountantState.resetAccountantWorkbench();
  });

  describe('Pure helpers (accountantWorkbench.ts)', () => {
    it('builds current + prior 2 closed SA tax years with Feb 28/29 asOfDate', () => {
      const options = buildSaTaxYearOptions(new Date(2026, 11, 29));
      expect(options.map((o) => o.key)).toEqual(['FY2027', 'FY2026', 'FY2025']);
      expect(options[0].isCurrent).toBe(true);
      expect(options[1].isCurrent).toBe(false);
      expect(options[1].asOfDate.getFullYear()).toBe(2026);
      expect(options[1].asOfDate.getMonth()).toBe(1);
      expect(options[1].asOfDate.getDate()).toBe(28);
      expect(options[2].asOfDate.getFullYear()).toBe(2025);
      expect(options[2].asOfDate.getDate()).toBe(28);

      const leapOpts = buildSaTaxYearOptions(new Date(2025, 3, 15));
      expect(leapOpts[2].key).toBe('FY2024');
      expect(leapOpts[2].asOfDate.getDate()).toBe(29);
    });

    it('computes expiry preset dates cleanly', () => {
      const now = new Date('2026-12-29T10:00:00Z');
      expect(computeAccountantExpiryDate('ongoing', now)).toBeNull();
      expect(computeAccountantExpiryDate('90d', now)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(computeAccountantExpiryDate('1y', now)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('excludes unlinked funding facilities from entity-specific debt KPIs (Guardrail #3)', () => {
      const snapshot = buildSnapshot();
      const allVm = buildAccountantWorkbenchViewModel(snapshot, 'All Entities', 'FY2027');
      const coVm = buildAccountantWorkbenchViewModel(snapshot, 'Company (27%)', 'FY2027');

      // All Entities includes both private facilities (300k + 250k = 550k)
      expect(allVm.summary.totalPrivateFundingLiability).toBe(550000);
      expect(allVm.unlinkedFundingRows).toHaveLength(0);

      // Company (27%) includes only fund-co (300k) in debt KPI; fund-unlinked stays separated
      expect(coVm.summary.totalPrivateFundingLiability).toBe(300000);
      expect(coVm.matchedFundingRows.map((r) => r.facility.id)).toEqual(['fund-co']);
      expect(coVm.unlinkedFundingRows.map((r) => r.facility.id)).toEqual(['fund-unlinked']);
    });
  });

  describe('Sidebar conditional Client Books link', () => {
    it('hides Client Books when unauthenticated or when 0 incoming engagements exist', () => {
      const unauthHtml = renderToStaticMarkup(<Sidebar />);
      expect(unauthHtml).not.toContain('Client Books');
      expect(unauthHtml).not.toContain('href="/accountant"');

      useCloudSyncStore.setState({ isAuthenticated: true });
      useAccountantWorkbenchStore.setState({ incomingEngagements: [] });
      const zeroHtml = renderToStaticMarkup(<Sidebar />);
      expect(zeroHtml).not.toContain('Client Books');
      expect(zeroHtml).not.toContain('href="/accountant"');
    });

    it('shows Client Books when authenticated with >= 1 incoming engagement and filters expired pending badges', () => {
      useCloudSyncStore.setState({ isAuthenticated: true });
      useAccountantWorkbenchStore.setState({
        incomingEngagements: [
          buildEngagement({ id: 'eng-p1', status: 'pending', expiresAt: '2099-01-01' }),
          buildEngagement({ id: 'eng-expired', status: 'pending', expiresAt: '2020-01-01' }),
        ],
      });

      const html = renderToStaticMarkup(<Sidebar />);
      expect(html).toContain('Client Books');
      expect(html).toContain('href="/accountant"');

      const pendingCount = useAccountantWorkbenchStore
        .getState()
        .incomingEngagements.filter(
          (e) => resolveEffectiveAccountantStatus(e.status, e.expiresAt) === 'pending'
        ).length;
      expect(pendingCount).toBe(1);
    });
  });

  describe('/accountant Workbench isolation, gating, POPIA & read-only guarantees', () => {
    it('wraps root in data-sensitive="true" and shows access guard when unauthenticated', () => {
      const html = renderToStaticMarkup(<AccountantWorkbenchClient />);
      expect(html).toContain('data-sensitive="true"');
      expect(html).toContain('data-testid="accountant-access-guard"');
      expect(html).not.toContain('data-testid="accountant-client-switcher"');
    });

    it('renders active client snapshot read-only with Tax Entity Filter and zero JSON/edit controls', () => {
      const eng = buildEngagement();
      const snapshot = buildSnapshot({ engagement: eng });
      useCloudSyncStore.setState({ isAuthenticated: true });
      useAccountantWorkbenchStore.setState({
        incomingEngagements: [eng],
        activeEngagementId: eng.id,
        clientSnapshot: snapshot,
        isLoading: false,
        isLoadingClient: false,
      });

      const html = renderToStaticMarkup(<AccountantWorkbenchClient />);
      expect(html).toContain('data-sensitive="true"');
      expect(html).toContain("Viewing Moremela Holdings (Pty) Ltd&#x27;s Financial Books (Read-Only)");
      expect(html).toContain('data-testid="accountant-client-switcher"');
      expect(html).toContain('data-testid="accountant-tax-year-select"');
      expect(html).toContain('data-testid="accountant-tax-entity-filter"');
      expect(html).toContain('Overview &amp; Tax Profile');
      expect(html).toContain('Rentals &amp; GL');
      expect(html).toContain('Flips &amp; BOQs');
      expect(html).toContain('Developments');
      expect(html).toContain('Funding &amp; Debt');
      expect(html).toContain('Commissions');

      // Strictly read-only: zero JSON backup or destructive edit controls
      expect(html).not.toMatch(/JSON Backup/i);
      expect(html).not.toMatch(/Delete Property/i);
      expect(html).not.toMatch(/Add Asset/i);
      expect(html).not.toMatch(/Send Statement/i);
    });

    it('excludes expired engagements from client switcher (Guardrail #2)', () => {
      const expired = buildEngagement({ id: 'eng-exp', status: 'active', expiresAt: '2020-01-01' });
      useCloudSyncStore.setState({ isAuthenticated: true });
      useAccountantWorkbenchStore.setState({
        incomingEngagements: [expired],
        isLoading: false,
      });

      const html = renderToStaticMarkup(<AccountantWorkbenchClient />);
      expect(html).toContain('data-testid="accountant-access-guard"');
      expect(html).not.toContain('data-testid="accountant-client-switcher"');
    });

    it('renders Portfolio / Unlinked Facilities separately under Tax Entity Filter', () => {
      const snapshot = buildSnapshot();
      const coVm = buildAccountantWorkbenchViewModel(snapshot, 'Company (27%)', 'FY2027');

      const fundingHtml = renderToStaticMarkup(
        <FundingDebtTab
          matchedRows={coVm.matchedFundingRows}
          matchedTotals={coVm.matchedFundingTotals}
          unlinkedRows={coVm.unlinkedFundingRows}
          unlinkedTotals={coVm.unlinkedFundingTotals}
          taxEntityFilter="Company (27%)"
        />
      );
      expect(fundingHtml).toContain('Company Mezz Lender');
      expect(fundingHtml).toContain('data-testid="unlinked-portfolio-facilities-section"');
      expect(fundingHtml).toContain('Portfolio / Unlinked Facilities');
      expect(fundingHtml).toContain('General Working Capital Line');

      const overviewHtml = renderToStaticMarkup(
        <OverviewTaxProfileTab
          profile={snapshot.investorProfile}
          viewModel={coVm}
          taxEntityFilter="Company (27%)"
        />
      );
      expect(overviewHtml).toContain('Entity Debt Note:');
      expect(overviewHtml).toContain('1 unlinked portfolio');
    });

    it('renders disabled exports badge when allowExports === false', () => {
      const eng = buildEngagement({ allowExports: false });
      const snapshot = buildSnapshot({ engagement: eng });
      const vm = buildAccountantWorkbenchViewModel(snapshot, 'All Entities', 'FY2027');
      const taxYear = buildSaTaxYearOptions()[0];

      const html = renderToStaticMarkup(
        <AccountantExportsMenu
          engagement={eng}
          accessToken="jwt-test"
          selectedTaxYear={taxYear}
          taxEntityFilter="All Entities"
          viewModel={vm}
          snapshot={snapshot}
          onNotice={vi.fn()}
        />
      );
      expect(html).toContain('data-testid="accountant-exports-disabled"');
      expect(html).toContain('disabled=""');
      expect(html).toContain('Exports disabled by owner — review mode');
    });

    it('verifies AccountantExportsMenu audits via logAccountantExportEvent before download and keeps xlsx dynamic', () => {
      const source = fs.readFileSync(
        path.resolve(__dirname, '../AccountantExportsMenu.tsx'),
        'utf-8'
      );
      expect(source).toContain('logAccountantExportEvent');
      expect(source).toContain("await import('@/lib/export/excelExport')");
      expect(source).toContain('includePipeline: false');
      expect(source).toContain('referenceToday: new Date()');
      expect(source).not.toMatch(/downloadPortfolioBackupJSON|portfolioJsonBackup/);
      expect(source).not.toMatch(/import\s+\*\s+as\s+XLSX/);
      expect(source).toMatch(/if\s*\(!auditRes\.success\)\s*\{[\s\S]*return;/);
    });
  });

  describe('OwnerAccountantAccessCard & /settings /invite integration', () => {
    it('renders effective Expired status with disabled export toggle and no Revoke button', () => {
      useAccountantWorkbenchStore.setState({
        lastFetchedAt: '2026-12-29T00:00:00Z',
        ownerEngagements: [
          {
            id: 'eng-1',
            ownerUserId: 'owner-1',
            accountantUserId: 'acct-1',
            accountantEmail: 'active@firm.co.za',
            firmLabel: 'Active Firm',
            status: 'active',
            allowExports: true,
            expiresAt: null,
            revokedAt: null,
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
          },
          {
            id: 'eng-2',
            ownerUserId: 'owner-1',
            accountantUserId: 'acct-2',
            accountantEmail: 'expired@firm.co.za',
            firmLabel: 'Old Firm',
            status: 'active',
            allowExports: true,
            expiresAt: '2020-01-01',
            revokedAt: null,
            createdAt: '2019-01-01T00:00:00Z',
            updatedAt: '2019-01-01T00:00:00Z',
          },
        ],
      });

      const html = renderToStaticMarkup(<OwnerAccountantAccessCard />);
      expect(html).not.toContain('<form');
      expect(html).toContain('data-sensitive="true"');
      expect(html).toContain('active@firm.co.za');
      expect(html).toContain('expired@firm.co.za');
      expect(html).toContain('Active');
      expect(html).toContain('Expired');
      expect(html).toContain('Revoke Access');

      // Ensure expired row checkbox is disabled and has no Revoke button
      const expiredRowMatch = html.match(
        /data-testid="accountant-engagement-row-eng-2"[\s\S]*?<\/tr>/
      );
      expect(expiredRowMatch).not.toBeNull();
      const expiredRowHtml = expiredRowMatch?.[0] || '';
      expect(expiredRowHtml).toContain('Expired');
      expect(expiredRowHtml).toContain('disabled=""');
      expect(expiredRowHtml).not.toContain('Revoke Access');
    });

    it('mounts OwnerAccountantAccessCard strictly when authenticated in /settings Tab 2 and uses ConfirmActionModal', () => {
      const settingsSource = fs.readFileSync(
        path.resolve(__dirname, '../../../app/settings/page.tsx'),
        'utf-8'
      );
      expect(settingsSource).toContain('{currentUser && <OwnerAccountantAccessCard />}');

      const cardSource = fs.readFileSync(
        path.resolve(__dirname, '../OwnerAccountantAccessCard.tsx'),
        'utf-8'
      );
      expect(cardSource).toContain('ConfirmActionModal');
      expect(cardSource).not.toMatch(/window\.confirm|window\.alert/);
      expect(cardSource).toContain('resolveEffectiveAccountantStatus');
    });

    it('verifies /invite/accountant/[token] uses noindex, anon key only, and zero service role key', () => {
      const invitePageSource = fs.readFileSync(
        path.resolve(__dirname, '../../../app/invite/accountant/[token]/page.tsx'),
        'utf-8'
      );
      expect(invitePageSource).toContain("export const dynamic = 'force-dynamic'");
      expect(invitePageSource).toContain('index: false');
      expect(invitePageSource).toContain('follow: false');
      expect(invitePageSource).toContain('get_public_accountant_invite_preview');
      expect(invitePageSource).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY');
      expect(invitePageSource).not.toContain('SUPABASE_SERVICE_ROLE_KEY');

      const workbenchSource = fs.readFileSync(
        path.resolve(__dirname, '../AccountantWorkbenchClient.tsx'),
        'utf-8'
      );
      expect(workbenchSource).not.toContain('usePortfolioStore');
      expect(workbenchSource).toContain('dynamic(');
      expect(workbenchSource).toContain('ssr: false');
    });

    it('excludes Sold rentals from Active Totals and renders muted dashes in RentalsGlTab (P0-4)', () => {
      const snap = buildSnapshot({
        rentals: [
          ...buildSnapshot().rentals,
          {
            id: 'rent-sold',
            title: 'Sold Prior Flat',
            address: '99 Gone St',
            city: 'Cape Town',
            propertyType: 'Sectional Title Apartment',
            marketValueZAR: 1500000,
            purchasePriceZAR: 1200000,
            purchaseDate: '2020-01-01',
            soldDate: '2025-10-01',
            outstandingBondBalanceZAR: 900000,
            bondInterestRatePercent: 11,
            monthlyBondPaymentZAR: 9500,
            taxEntityTypeOverride: 'Company (27%)',
            leases: [],
            monthlyGrossRentZAR: 14000,
            monthlyLeviesZAR: 1500,
            monthlyRatesTaxesZAR: 800,
            monthlyAgentFeeZAR: 0,
            monthlyMaintenanceReserveZAR: 300,
            section13sexAnnualShieldZAR: 50000,
            utilityStatements: [
              { id: 'us-sold', statementDate: '2025-09-01', totalDueZAR: 4200, provider: 'CoCT' },
            ],
            maintenanceHistory: [],
            status: 'Sold',
            transactions: [],
          } as never,
        ],
      });

      const vm = buildAccountantWorkbenchViewModel(snap, 'All Entities', 'FY2027');
      expect(vm.rentalTotals.count).toBe(3);
      expect(vm.rentalTotals.activeCount).toBe(2);
      expect(vm.rentalTotals.soldCount).toBe(1);
      // Sold utility statement (4,200) & rent (14,000) & bond (900,000) must NOT be in Active Totals
      expect(vm.rentalTotals.totalMonthlyRentZAR).toBe(27500);
      expect(vm.rentalTotals.totalBondBalanceZAR).toBe(1500000);
      expect(vm.rentalTotals.totalSec13SexZAR).toBe(0);
      expect(vm.rentalTotals.totalUtilityChargesZAR).toBe(0);

      const html = renderToStaticMarkup(
        <RentalsGlTab rows={vm.rentalRows} totals={vm.rentalTotals} />
      );
      expect(html).toContain('Active Totals (2)');
      expect(html).toContain('Sold Prior Flat');
      expect(html).toContain('4');
      expect(html).toContain('—');
    });

    it('matches flip funding via linkedDealId, uses ?? 6 holding months for completed flips, and filters owner invoices by tax entity (P0-5, P0-6, P1-4)', () => {
      const snap = buildSnapshot({
        flips: [
          {
            id: 'flip-1',
            title: 'Parkhurst Completed Flip',
            address: '5 4th Ave',
            city: 'Johannesburg',
            status: 'Completed',
            taxEntityType: 'Company (27%)',
            purchaseDate: '2025-03-01',
            purchasePriceZAR: 1000000,
            acquisitionCostsZAR: 50000,
            baselineRenovationBudgetZAR: 200000,
            monthlyHoldingCostZAR: 10000,
            // estimatedDurationMonths intentionally omitted -> must default to 6 (R 60,000)
            targetExitPriceZAR: 1600000,
            actualSalePriceZAR: 1600000,
            targetCompletionDate: '2025-09-01',
            currentPhase: 'Sold',
            linkedFundingIds: [],
            boq: [],
          } as never,
          {
            id: 'flip-2',
            title: 'Melville Reverse Linked Flip',
            address: '8 Main Rd',
            city: 'Johannesburg',
            status: 'Active',
            taxEntityType: 'Individual (45%)',
            purchaseDate: '2026-03-01',
            purchasePriceZAR: 800000,
            acquisitionCostsZAR: 40000,
            baselineRenovationBudgetZAR: 100000,
            estimatedDurationMonths: 6,
            targetExitPriceZAR: 1300000,
            targetCompletionDate: '2026-09-01',
            currentPhase: 'Renovation',
            linkedFundingIds: ['fund-reverse-flip'],
            boq: [],
          } as never,
        ],
        developments: [
          {
            id: 'dev-1',
            title: 'Trust Dev',
            taxEntityType: 'Trust',
            linkedFundingSourceId: 'fund-reverse-dev',
            units: [],
            boqItems: [],
          } as never,
        ],
        funding: [
          {
            id: 'fund-linked-deal',
            lenderName: 'Primary Deal-Side Lender',
            fundingType: 'Private Lender',
            capitalAmountZAR: 500000,
            drawnAmountZAR: 500000,
            totalRepaidZAR: 0,
            totalInterestPaidZAR: 30000,
            linkedDealId: 'flip-1',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 12,
            status: 'Active',
          } as never,
          {
            id: 'fund-reverse-flip',
            lenderName: 'Reverse Flip Lender',
            fundingType: 'Private Lender',
            capitalAmountZAR: 300000,
            drawnAmountZAR: 300000,
            totalRepaidZAR: 0,
            linkedDealId: '',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 10,
            status: 'Active',
          } as never,
          {
            id: 'fund-reverse-dev',
            lenderName: 'Reverse Dev Lender',
            fundingType: 'Private Lender',
            capitalAmountZAR: 900000,
            drawnAmountZAR: 400000,
            totalRepaidZAR: 0,
            linkedDealId: '',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 11,
            status: 'Active',
          } as never,
        ],
        ownerCommissionInvoices: [
          {
            id: 'inv-co',
            propertyId: 'rent-co',
            status: 'resolved',
            metadata: { billingMonth: '2026-04', commissionExclVatZAR: 1000, vatAmountZAR: 150, totalCommissionInclVatZAR: 1150 },
          } as never,
          {
            id: 'inv-ind',
            propertyId: 'rent-ind',
            status: 'resolved',
            metadata: { billingMonth: '2026-04', commissionExclVatZAR: 500, vatAmountZAR: 75, totalCommissionInclVatZAR: 575 },
          } as never,
        ],
      });

      const coVm = buildAccountantWorkbenchViewModel(snap, 'Company (27%)', 'FY2027');
      const flip1Row = coVm.flipRows.find((r) => r.flip.id === 'flip-1')!;
      expect(flip1Row.holdingCostZAR).toBe(60000); // 6 months * 10,000
      expect(coVm.ownerInvoicesAll.map((i) => i.id)).toEqual(['inv-co']);

      const indPartition = partitionFundingByTaxEntity(
        snap.funding,
        {
          rentals: snap.rentals,
          flips: snap.flips,
          developments: snap.developments,
          defaultTaxEntityType: snap.investorProfile.defaultTaxEntityType,
        },
        'Individual'
      );
      expect(indPartition.matched.map((f) => f.id)).toEqual(['fund-reverse-flip']);
      expect(indPartition.unlinkedPortfolioFacilities).toEqual([]);

      const trustPartition = partitionFundingByTaxEntity(
        snap.funding,
        {
          rentals: snap.rentals,
          flips: snap.flips,
          developments: snap.developments,
          defaultTaxEntityType: snap.investorProfile.defaultTaxEntityType,
        },
        'Trust'
      );
      expect(trustPartition.matched.map((f) => f.id)).toEqual(['fund-reverse-dev']);
      expect(trustPartition.unlinkedPortfolioFacilities).toEqual([]);

      // Entity-filtered total liabilities must include both rent-ind bond (500,000) and reverse-linked flip debt (300,000)
      const indVm = buildAccountantWorkbenchViewModel(snap, 'Individual', 'FY2027');
      expect(indVm.matchedFunding.map((f) => f.id)).toEqual(['fund-reverse-flip']);
      expect(indVm.summary.totalFundingLiabilities).toBe(800000);
    });

    it('hides Client Books nav link when only revoked or expired engagements exist (P1-7)', () => {
      mockSyncState.isAuthenticated = true;
      mockAccountantState.incomingEngagements = [
        buildEngagement({ id: 'eng-revoked', status: 'revoked' }),
        buildEngagement({ id: 'eng-expired', status: 'active', expiresAt: '2020-01-01' }),
      ];

      const inactiveHtml = renderToStaticMarkup(<Sidebar />);
      expect(inactiveHtml).not.toContain('Client Books');

      mockAccountantState.incomingEngagements = [
        buildEngagement({ id: 'eng-pending', status: 'pending', expiresAt: null }),
      ];
      const pendingHtml = renderToStaticMarkup(<Sidebar />);
      expect(pendingHtml).toContain('Client Books');
    });
  });
});
