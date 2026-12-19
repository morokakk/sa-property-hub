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

  it('scopes append/upsert helpers strictly by mandateId when two owners share the same propertyId (P0-2)', () => {
    const ownerAProp: ManagedRentalProperty = {
      ...sampleManagedProp,
      id: 'rental-1',
      title: 'Owner A Unit',
      mandate: { ...sampleMandate, id: 'mandate-a', ownerUserId: 'owner-a', propertyId: 'rental-1' },
      maintenanceHistory: [],
      meterReadings: [],
      paymentRecords: [],
      applicants: [],
    };
    const ownerBProp: ManagedRentalProperty = {
      ...sampleManagedProp,
      id: 'rental-1',
      title: 'Owner B Unit',
      mandate: { ...sampleMandate, id: 'mandate-b', ownerUserId: 'owner-b', propertyId: 'rental-1' },
      maintenanceHistory: [],
      meterReadings: [],
      paymentRecords: [],
      applicants: [],
    };

    useManagedRentalsStore.setState({ managedRentals: [ownerAProp, ownerBProp] });
    const store = useManagedRentalsStore.getState();

    store.appendManagedMaintenanceLog(
      'rental-1',
      {
        id: 'maint-a',
        dateLogged: '2026-12-19',
        category: 'Plumbing',
        issueDescription: 'Owner A leak',
        costZAR: 500,
        status: 'Open',
        contractorName: 'Plumber',
      },
      'mandate-a'
    );
    store.appendManagedMeterReading(
      'rental-1',
      {
        id: 'meter-b',
        date: '2026-12-19',
        utilityType: 'water',
        readingValue: 100,
        source: 'manual',
        createdAt: '2026-12-19T00:00:00Z',
      },
      'mandate-b'
    );
    store.appendManagedPaymentRecord(
      'rental-1',
      {
        id: 'pay-a',
        propertyId: 'rental-1',
        periodMonth: '2026-12',
        paymentDate: '2026-12-19',
        amountReceivedZAR: 15000,
        paymentMethod: 'EFT',
        createdAt: '2026-12-19T00:00:00Z',
      },
      'mandate-a'
    );
    store.upsertManagedApplicant(
      'rental-1',
      {
        id: 'appl-b',
        unitName: 'Unit 1',
        fullName: 'Owner B Applicant',
        phone: '082',
        monthlyBudgetZAR: 14000,
        status: 'Applied',
        source: 'Walk-In',
        createdAt: '2026-12-19T00:00:00Z',
      },
      'mandate-b'
    );

    const [afterA, afterB] = useManagedRentalsStore.getState().managedRentals;
    expect(afterA.maintenanceHistory.map((m) => m.id)).toEqual(['maint-a']);
    expect(afterB.maintenanceHistory).toEqual([]);

    expect(afterA.meterReadings).toEqual([]);
    expect(afterB.meterReadings.map((m) => m.id)).toEqual(['meter-b']);

    expect(afterA.paymentRecords.map((p) => p.id)).toEqual(['pay-a']);
    expect(afterB.paymentRecords).toEqual([]);

    expect(afterA.applicants).toEqual([]);
    expect(afterB.applicants.map((a) => a.id)).toEqual(['appl-b']);
  });
});
