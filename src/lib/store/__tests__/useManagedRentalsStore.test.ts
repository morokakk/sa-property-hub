import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useManagedRentalsStore } from '../useManagedRentalsStore';
import { markSignedOut } from '@/hooks/useAutoCloudSync';
import * as mandateActions from '@/app/actions/propertyMandates';
import type { ManagedRentalProperty, PropertyMandate } from '@/types/mandates';

vi.mock('@/app/actions/propertyMandates', () => ({
  fetchManagedProperties: vi.fn(),
  listIncomingMandates: vi.fn(),
  listOwnerMandates: vi.fn(),
}));

const sampleMandate: PropertyMandate = {
  id: 'mandate-1',
  ownerUserId: 'owner-1',
  propertyId: 'prop-1',
  managerUserId: 'mgr-1',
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
  revokedAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const sampleManagedProp: ManagedRentalProperty = {
  id: 'prop-1',
  title: 'Sandhurst Executive Suite',
  address: '10 Rivonia Rd',
  city: 'Johannesburg',
  propertyType: 'Sectional Title Apartment',
  leases: [],
  archivedLeases: [],
  applicants: [],
  monthlyGrossRentZAR: 18500,
  paymentRecords: [],
  arrearsWriteOffs: [],
  arrearsOpeningBalanceZAR: 0,
  unpaidUtilityArrearsZAR: 0,
  maintenanceHistory: [],
  status: 'Occupied',
  utilityStatements: [],
  meterReadings: [],
  meterRegistry: [],
  mandate: sampleMandate,
  statementIssuerProfile: {
    collectionModel: 'owner_direct',
    entityName: 'Owner Holdings',
    attributionLabel: 'Managed by Agency on behalf of Owner Holdings',
  },
};

describe('useManagedRentalsStore (Non-Persisted Cloud-Only Isolation)', () => {
  const localStorageMock = {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useManagedRentalsStore.getState().resetManagedPortfolio();
    vi.stubGlobal('localStorage', localStorageMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never touches localStorage during fetchManagedPortfolio, fetchOwnerMandates, or resetManagedPortfolio', async () => {
    vi.mocked(mandateActions.fetchManagedProperties).mockResolvedValueOnce({
      success: true,
      properties: [sampleManagedProp],
    });
    vi.mocked(mandateActions.listIncomingMandates).mockResolvedValueOnce({
      success: true,
      mandates: [sampleMandate],
    });
    vi.mocked(mandateActions.listOwnerMandates).mockResolvedValueOnce({
      success: true,
      mandates: [sampleMandate],
    });

    await useManagedRentalsStore.getState().fetchManagedPortfolio('tok-mgr');
    await useManagedRentalsStore.getState().fetchOwnerMandates('tok-owner');

    const loaded = useManagedRentalsStore.getState();
    expect(loaded.managedRentals).toHaveLength(1);
    expect(loaded.incomingMandates).toHaveLength(1);
    expect(loaded.ownerMandates).toHaveLength(1);
    expect(loaded.lastFetchedAt).not.toBeNull();
    expect(loaded.error).toBeNull();

    // Confirm zero localStorage reads/writes
    expect(localStorageMock.getItem).not.toHaveBeenCalled();
    expect(localStorageMock.setItem).not.toHaveBeenCalled();
    expect(localStorageMock.removeItem).not.toHaveBeenCalled();

    // Reset clears all state cleanly
    useManagedRentalsStore.getState().resetManagedPortfolio();
    const cleared = useManagedRentalsStore.getState();
    expect(cleared.managedRentals).toEqual([]);
    expect(cleared.incomingMandates).toEqual([]);
    expect(cleared.ownerMandates).toEqual([]);
    expect(cleared.lastFetchedAt).toBeNull();
    expect(cleared.error).toBeNull();
    expect(cleared.isLoading).toBe(false);
  });

  it('clears managed portfolio state immediately when markSignedOut() runs', () => {
    useManagedRentalsStore.setState({
      managedRentals: [sampleManagedProp],
      incomingMandates: [sampleMandate],
      ownerMandates: [sampleMandate],
      lastFetchedAt: '2026-12-15T10:00:00Z',
    });

    markSignedOut();

    const state = useManagedRentalsStore.getState();
    expect(state.managedRentals).toEqual([]);
    expect(state.incomingMandates).toEqual([]);
    expect(state.ownerMandates).toEqual([]);
    expect(state.lastFetchedAt).toBeNull();
  });

  it('commits incomingMandates even when fetchManagedProperties fails', async () => {
    const pendingMandate: PropertyMandate = {
      ...sampleMandate,
      id: 'mandate-pending-1',
      managerUserId: null,
      status: 'pending',
    };

    vi.mocked(mandateActions.fetchManagedProperties).mockResolvedValueOnce({
      success: false,
      properties: [],
      error: 'RPC error',
    });
    vi.mocked(mandateActions.listIncomingMandates).mockResolvedValueOnce({
      success: true,
      mandates: [pendingMandate],
    });

    await useManagedRentalsStore.getState().fetchManagedPortfolio('tok-mgr');

    const state = useManagedRentalsStore.getState();
    expect(state.incomingMandates).toEqual([pendingMandate]);
    expect(state.managedRentals).toEqual([]);
    expect(state.error).toBe('RPC error');
    expect(state.isLoading).toBe(false);
    expect(state.lastFetchedAt).not.toBeNull();
  });
});
