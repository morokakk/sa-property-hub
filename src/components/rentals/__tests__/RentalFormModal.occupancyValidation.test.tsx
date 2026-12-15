import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  RentalFormModal,
  isBlankOrPlaceholderTenantName,
  createDefaultVacantLease,
  applyTenantNameToLease,
  validateLeasesForSave,
  finalizeLeasesForSave,
  OCCUPIED_TENANT_REQUIRED_MSG,
} from '../modals/RentalFormModal';
import { reconcilePropertyStatus } from '@/lib/calculations/rentals';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import type { Lease, RentalProperty } from '@/types';

vi.mock('next/dynamic', () => ({
  default: () => () => null,
}));

function makeLegacyProperty(overrides: Partial<RentalProperty> = {}): RentalProperty {
  return {
    id: 'rental-legacy-1',
    title: 'Homp',
    address: '100 Seventh Street',
    city: 'Johannesburg',
    province: 'Gauteng',
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 1800000,
    purchasePriceZAR: 1650000,
    purchaseDate: '2026-01-01',
    outstandingBondBalanceZAR: 1100000,
    bondInterestRatePercent: 11.75,
    monthlyBondPaymentZAR: 11800,
    monthlyGrossRentZAR: 15000,
    monthlyLeviesZAR: 1850,
    monthlyRatesTaxesZAR: 1100,
    monthlyAgentFeeZAR: 0,
    monthlyMaintenanceReserveZAR: 500,
    status: 'Occupied',
    managementType: 'Self-Managed',
    leases: [
      {
        id: 'lease-legacy-1',
        unitName: 'Main Unit',
        tenantName: 'Tenant Unassigned',
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-01-01',
        monthlyRentZAR: 15000,
        depositHeldZAR: 0,
        annualEscalationPercent: 7,
        status: 'Occupied',
      },
    ],
    maintenanceHistory: [],
    ...overrides,
  };
}

describe('RentalFormModal — Occupancy & Blank Tenant Validation', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('defaults new rental units and + Add Unit rows to Vacant with R 0 deposit', () => {
    const mainUnit = createDefaultVacantLease('Main Unit', 15000);
    expect(mainUnit.status).toBe('Vacant');
    expect(mainUnit.tenantName).toBe('');
    expect(mainUnit.depositHeldZAR).toBe(0);
    expect(mainUnit.monthlyRentZAR).toBe(15000);

    const addedUnit = createDefaultVacantLease('Unit 2', 0);
    expect(addedUnit.status).toBe('Vacant');
    expect(addedUnit.tenantName).toBe('');
    expect(addedUnit.depositHeldZAR).toBe(0);

    // SSR check: controlled new-property modal with default vacant lease shows "All units vacant"
    const html = renderToStaticMarkup(
      <RentalFormModal
        isOpen={true}
        editingProperty={null}
        onClose={vi.fn()}
        onSave={vi.fn()}
        formLeases={[mainUnit]}
        monthlyGrossRent={0}
      />
    );
    expect(html).toContain('All units vacant');
    expect(html).toContain(`data-testid="rental-lease-card-${mainUnit.id}"`);
  });

  it('auto-flips Vacant to Occupied on typing a tenant name, respects manual Vacant lock, and leaves Occupied status intact when cleared', () => {
    const vacant = createDefaultVacantLease('Main Unit', 15000);

    // Typing a real name into an untouched Vacant unit flips it to Occupied
    const autoOccupied = applyTenantNameToLease(vacant, 'Sipho Dlamini', false);
    expect(autoOccupied.status).toBe('Occupied');
    expect(autoOccupied.tenantName).toBe('Sipho Dlamini');

    // Typing a name into a manually-locked Vacant unit keeps it Vacant
    const lockedVacant = applyTenantNameToLease(vacant, 'Nomsa Khumalo', true);
    expect(lockedVacant.status).toBe('Vacant');
    expect(lockedVacant.tenantName).toBe('Nomsa Khumalo');

    // Clearing tenantName on an Occupied unit keeps status as Occupied so save validation catches it
    const clearedOccupied = applyTenantNameToLease(autoOccupied, '', false);
    expect(clearedOccupied.status).toBe('Occupied');
    expect(clearedOccupied.tenantName).toBe('');
  });

  it('blocks save on Occupied or Notice Given units with blank or Tenant Unassigned names', () => {
    expect(isBlankOrPlaceholderTenantName('')).toBe(true);
    expect(isBlankOrPlaceholderTenantName('   ')).toBe(true);
    expect(isBlankOrPlaceholderTenantName('Tenant Unassigned')).toBe(true);
    expect(isBlankOrPlaceholderTenantName('  tenant unassigned  ')).toBe(true);
    expect(isBlankOrPlaceholderTenantName('Sipho Dlamini')).toBe(false);

    const legacy = makeLegacyProperty();
    const noticeBlank: Lease = {
      ...legacy.leases![0],
      id: 'lease-notice-1',
      status: 'Notice Given',
      tenantName: '   ',
    };

    const errors = validateLeasesForSave([legacy.leases![0], noticeBlank]);
    expect(errors['lease-legacy-1']).toBe(OCCUPIED_TENANT_REQUIRED_MSG);
    expect(errors['lease-notice-1']).toBe(OCCUPIED_TENANT_REQUIRED_MSG);
  });

  it('Switch to Vacant clears placeholder tenantName, passes validation, and reconciles property to Vacant with R 0 rent', () => {
    const legacy = makeLegacyProperty();
    const switchedToVacant: Lease = {
      ...legacy.leases![0],
      status: 'Vacant',
      tenantName: isBlankOrPlaceholderTenantName(legacy.leases![0].tenantName)
        ? ''
        : legacy.leases![0].tenantName,
    };

    expect(validateLeasesForSave([switchedToVacant])).toEqual({});

    const finalized = finalizeLeasesForSave([switchedToVacant]);
    expect(finalized[0].status).toBe('Vacant');
    expect(finalized[0].tenantName).toBe('');

    const reconciledStatus = reconcilePropertyStatus(finalized);
    expect(reconciledStatus).toBe('Vacant');

    const computedGrossRent = finalized
      .filter((l) => l.status !== 'Vacant')
      .reduce((sum, l) => sum + (l.monthlyRentZAR || 0), 0);
    expect(computedGrossRent).toBe(0);
  });
});
