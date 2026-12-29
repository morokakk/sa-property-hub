import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useAccountantWorkbenchStore } from '../useAccountantWorkbenchStore';
import { usePortfolioStore } from '../usePortfolioStore';
import { markSignedOut, useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import { syncAccountantExpiryTasks } from '@/lib/store/utils/taskSync';
import * as accountantActions from '@/app/actions/accountantEngagements';
import type { AccountantClientSnapshot, IncomingAccountantEngagement } from '@/types/accountant';

vi.mock('@/app/actions/accountantEngagements', () => ({
  listIncomingAccountantEngagements: vi.fn(),
  listOwnerAccountantEngagements: vi.fn(),
  listAccountantActivity: vi.fn(),
  fetchAccountantClientPortfolio: vi.fn(),
}));

const sampleIncoming: IncomingAccountantEngagement = {
  id: 'eng-1',
  ownerUserId: 'owner-1',
  accountantUserId: 'acct-1',
  accountantEmail: 'cpa@firm.co.za',
  firmLabel: 'Tax Pros',
  status: 'active',
  allowExports: true,
  expiresAt: null,
  revokedAt: null,
  createdAt: '2026-12-29T00:00:00Z',
  updatedAt: '2026-12-29T00:00:00Z',
  ownerEntityName: 'Moremela Holdings',
  ownerTaxEntityType: 'Company (27%)',
  openQueryCount: 1,
  repliedQueryCount: 0,
};

const sampleSnapshot: AccountantClientSnapshot = {
  engagement: sampleIncoming,
  investorProfile: {
    entityName: 'Moremela Holdings',
    registrationOrId: '2026/838397/07',
    defaultTaxEntityType: 'Company (27%)',
    marginalTaxRatePercent: 31,
    defaultPrimeRatePercent: 10.75,
    defaultAgentCommissionPercent: 5,
    vatExemptAgent: false,
    defaultVatRegisteredDeveloper: true,
  },
  liquidCapitalReserve: 250_000,
  rentals: [],
  flips: [],
  developments: [],
  funding: [],
  ownerCommissionInvoices: [],
  managerCommissionInvoices: [],
};

describe('useAccountantWorkbenchStore (Non-Persisted Cloud-Only Isolation)', () => {
  const localStorageMock = {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAccountantWorkbenchStore.getState().resetAccountantWorkbench();
    vi.stubGlobal('localStorage', localStorageMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never touches localStorage during fetches, portfolio loads, or resets', async () => {
    vi.mocked(accountantActions.listIncomingAccountantEngagements).mockResolvedValueOnce({
      success: true,
      engagements: [sampleIncoming],
    });
    vi.mocked(accountantActions.listOwnerAccountantEngagements).mockResolvedValueOnce({
      success: true,
      engagements: [sampleIncoming],
    });
    vi.mocked(accountantActions.listAccountantActivity).mockResolvedValue({
      success: true,
      items: [
        {
          id: 'q-1',
          engagementId: 'eng-1',
          ownerUserId: 'owner-1',
          actorUserId: 'acct-1',
          kind: 'query',
          entityType: 'rental',
          entityId: 'r-1',
          entityLabel: 'Unit 1',
          taxYear: 'FY2026',
          title: 'Check rates',
          body: 'Missing statement',
          ownerReply: null,
          ownerRepliedAt: null,
          clearedAt: null,
          status: 'needs_owner',
          payload: {},
          createdAt: '2026-12-29T00:00:00Z',
        },
      ],
    });
    vi.mocked(accountantActions.fetchAccountantClientPortfolio).mockResolvedValueOnce({
      success: true,
      snapshot: sampleSnapshot,
    });

    await useAccountantWorkbenchStore.getState().fetchIncomingEngagements('tok-acct');
    await useAccountantWorkbenchStore.getState().fetchOwnerAccountantSummary('tok-owner');
    await useAccountantWorkbenchStore.getState().loadClientPortfolio('tok-acct', 'eng-1');

    const loaded = useAccountantWorkbenchStore.getState();
    expect(loaded.incomingEngagements).toHaveLength(1);
    expect(loaded.ownerEngagements).toHaveLength(1);
    expect(loaded.unreadQueryCount).toBe(1);
    expect(loaded.clientSnapshot?.investorProfile.entityName).toBe('Moremela Holdings');
    expect(loaded.clientQueries).toHaveLength(1);

    expect(localStorageMock.getItem).not.toHaveBeenCalled();
    expect(localStorageMock.setItem).not.toHaveBeenCalled();
    expect(localStorageMock.removeItem).not.toHaveBeenCalled();

    useAccountantWorkbenchStore.getState().resetAccountantWorkbench();
    const cleared = useAccountantWorkbenchStore.getState();
    expect(cleared.incomingEngagements).toEqual([]);
    expect(cleared.ownerEngagements).toEqual([]);
    expect(cleared.ownerActivity).toEqual([]);
    expect(cleared.unreadQueryCount).toBe(0);
    expect(cleared.activeEngagementId).toBeNull();
    expect(cleared.clientSnapshot).toBeNull();
    expect(cleared.clientQueries).toEqual([]);
  });

  it('clears accountant client books immediately when markSignedOut() runs', () => {
    useAccountantWorkbenchStore.setState({
      incomingEngagements: [sampleIncoming],
      ownerEngagements: [sampleIncoming],
      unreadQueryCount: 2,
      activeEngagementId: 'eng-1',
      clientSnapshot: sampleSnapshot,
      lastFetchedAt: '2026-12-29T10:00:00Z',
    });

    markSignedOut();

    const state = useAccountantWorkbenchStore.getState();
    expect(state.incomingEngagements).toEqual([]);
    expect(state.ownerEngagements).toEqual([]);
    expect(state.unreadQueryCount).toBe(0);
    expect(state.activeEngagementId).toBeNull();
    expect(state.clientSnapshot).toBeNull();
    expect(state.lastFetchedAt).toBeNull();
  });

  it('discards stale in-flight loadClientPortfolio & fetchOwnerAccountantSummary responses after resetAccountantWorkbench (P0-3)', async () => {
    let resolvePortfolio!: (val: { success: boolean; snapshot: AccountantClientSnapshot }) => void;
    let resolveOwnerEngs!: (val: { success: boolean; engagements: IncomingAccountantEngagement[] }) => void;

    vi.mocked(accountantActions.fetchAccountantClientPortfolio).mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePortfolio = resolve;
      }) as never
    );
    vi.mocked(accountantActions.listAccountantActivity).mockResolvedValue({
      success: true,
      items: [],
    });
    vi.mocked(accountantActions.listOwnerAccountantEngagements).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOwnerEngs = resolve;
      }) as never
    );

    const prevTasks = usePortfolioStore.getState().tasks;
    useCloudSyncStore.setState({ isAuthenticated: true });

    const pLoad = useAccountantWorkbenchStore.getState().loadClientPortfolio('tok-a', 'eng-a');
    const pOwner = useAccountantWorkbenchStore.getState().fetchOwnerAccountantSummary('tok-a');

    // User signs out / switches accounts while requests are still in flight
    useAccountantWorkbenchStore.getState().resetAccountantWorkbench();

    resolvePortfolio({ success: true, snapshot: sampleSnapshot });
    resolveOwnerEngs({
      success: true,
      engagements: [{ ...sampleIncoming, id: 'eng-exp-a', expiresAt: '2027-01-10' }],
    });
    await Promise.all([pLoad, pOwner]);

    const after = useAccountantWorkbenchStore.getState();
    expect(after.clientSnapshot).toBeNull();
    expect(after.activeEngagementId).toBeNull();
    expect(after.ownerEngagements).toEqual([]);
    expect(usePortfolioStore.getState().tasks).toBe(prevTasks);
  });

  it('cancels slower Client A response when rapidly switching to Client B and ignores stale refreshClientQueries (P1-2)', async () => {
    let resolveA!: (val: { success: boolean; snapshot: AccountantClientSnapshot }) => void;
    let resolveB!: (val: { success: boolean; snapshot: AccountantClientSnapshot }) => void;

    const snapA: AccountantClientSnapshot = {
      ...sampleSnapshot,
      engagement: { ...sampleIncoming, id: 'eng-a' },
      investorProfile: { ...sampleSnapshot.investorProfile, entityName: 'Client A Entities' },
    };
    const snapB: AccountantClientSnapshot = {
      ...sampleSnapshot,
      engagement: { ...sampleIncoming, id: 'eng-b' },
      investorProfile: { ...sampleSnapshot.investorProfile, entityName: 'Client B Holdings' },
    };

    vi.mocked(accountantActions.fetchAccountantClientPortfolio)
      .mockReturnValueOnce(new Promise((r) => { resolveA = r; }) as never)
      .mockReturnValueOnce(new Promise((r) => { resolveB = r; }) as never);
    vi.mocked(accountantActions.listAccountantActivity).mockResolvedValue({
      success: true,
      items: [],
    });

    const loadA = useAccountantWorkbenchStore.getState().loadClientPortfolio('tok', 'eng-a');
    const loadB = useAccountantWorkbenchStore.getState().loadClientPortfolio('tok', 'eng-b');

    resolveB({ success: true, snapshot: snapB });
    await loadB;
    resolveA({ success: true, snapshot: snapA });
    await loadA;

    expect(useAccountantWorkbenchStore.getState().activeEngagementId).toBe('eng-b');
    expect(useAccountantWorkbenchStore.getState().clientSnapshot?.investorProfile.entityName).toBe(
      'Client B Holdings'
    );

    // Stale refreshClientQueries for eng-a must not clobber eng-b's queries
    vi.mocked(accountantActions.listAccountantActivity).mockResolvedValueOnce({
      success: true,
      items: [
        {
          id: 'q-stale-a',
          engagementId: 'eng-a',
          ownerUserId: 'o-a',
          actorUserId: 'acct-1',
          kind: 'query',
          entityType: 'portfolio',
          entityId: null,
          entityLabel: null,
          taxYear: 'FY2027',
          title: 'Stale A Query',
          body: 'Should be discarded',
          ownerReply: null,
          ownerRepliedAt: null,
          clearedAt: null,
          status: 'needs_owner',
          payload: {},
          createdAt: '2026-12-29T00:00:00Z',
        },
      ],
    });
    await useAccountantWorkbenchStore.getState().refreshClientQueries('tok', 'eng-a');
    expect(useAccountantWorkbenchStore.getState().clientQueries).toEqual([]);
  });

  it('keeps syncAccountantExpiryTasks referentially stable and skips syncing when unauthenticated or in stock demo state (P1-3)', async () => {
    const expiringEng = { ...sampleIncoming, id: 'eng-exp-stable', expiresAt: '2027-01-10' };
    const first = syncAccountantExpiryTasks([], [expiringEng], '2026-12-29');
    expect(first).toHaveLength(1);
    const second = syncAccountantExpiryTasks(first, [expiringEng], '2026-12-29');
    expect(second).toBe(first);

    // Unauthenticated fetch must NOT mutate usePortfolioStore.tasks
    const initialTasks = usePortfolioStore.getState().tasks;
    useCloudSyncStore.setState({ isAuthenticated: false });
    vi.mocked(accountantActions.listOwnerAccountantEngagements).mockResolvedValueOnce({
      success: true,
      engagements: [expiringEng],
    });
    vi.mocked(accountantActions.listAccountantActivity).mockResolvedValueOnce({
      success: true,
      items: [],
    });
    await useAccountantWorkbenchStore.getState().fetchOwnerAccountantSummary('tok-owner');
    expect(usePortfolioStore.getState().tasks).toBe(initialTasks);

    // Authenticated user on stock demo data must NOT mutate usePortfolioStore.tasks
    usePortfolioStore.getState().resetToDemoData();
    const demoTasks = usePortfolioStore.getState().tasks;
    useCloudSyncStore.setState({ isAuthenticated: true });
    vi.mocked(accountantActions.listOwnerAccountantEngagements).mockResolvedValueOnce({
      success: true,
      engagements: [expiringEng],
    });
    vi.mocked(accountantActions.listAccountantActivity).mockResolvedValueOnce({
      success: true,
      items: [],
    });
    await useAccountantWorkbenchStore.getState().fetchOwnerAccountantSummary('tok-owner');
    expect(usePortfolioStore.getState().tasks).toBe(demoTasks);
  });
});
