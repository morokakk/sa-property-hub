import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useAccountantWorkbenchStore } from '../useAccountantWorkbenchStore';
import { markSignedOut } from '@/hooks/useAutoCloudSync';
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
});
