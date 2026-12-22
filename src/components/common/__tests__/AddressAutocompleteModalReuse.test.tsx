import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommonAddressAutocompleteInput, {
  fetchMapsConfiguredStatus,
  resetMapsStatusCacheForTests,
} from '../AddressAutocompleteInput';
import AnalyzerAddressAutocompleteInput, {
  resetMapsStatusCacheForTests as analyzerResetCache,
} from '@/components/analyzer/AddressAutocompleteInput';
import { resolvePlaceSelectionForForm } from '@/lib/calculations/mapsHelpers';
import { RentalFormModal } from '@/components/rentals/modals/RentalFormModal';
import { FlipProjectModal } from '@/components/flips/modals/FlipProjectModal';
import { DevelopmentProjectModal } from '@/components/developments/DevelopmentProjectModal';
import type { DevelopmentProject, FlipProject, RentalProperty } from '@/types';

vi.mock('next/dynamic', () => ({
  default: () => () => null,
}));

describe('AddressAutocompleteInput — Hoisted Re-Export & Session Status Cache', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetMapsStatusCacheForTests();
  });

  afterEach(() => {
    resetMapsStatusCacheForTests();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('keeps analyzer re-export strictly identical to common component', () => {
    expect(AnalyzerAddressAutocompleteInput).toBe(CommonAddressAutocompleteInput);
    expect(analyzerResetCache).toBe(resetMapsStatusCacheForTests);
  });

  it('deduplicates concurrent /api/maps/status probes and caches only HTTP 200 responses', async () => {
    // 1. Transient network error should return false without poisoning cache
    const failingFetch = vi.fn().mockRejectedValueOnce(new Error('network down'));
    globalThis.fetch = failingFetch as unknown as typeof fetch;

    const firstAttempt = await fetchMapsConfiguredStatus();
    expect(firstAttempt).toBe(false);
    expect(failingFetch).toHaveBeenCalledTimes(1);

    // 2. Non-200 HTTP response should return false without poisoning cache
    const serverErrorFetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 });
    globalThis.fetch = serverErrorFetch as unknown as typeof fetch;

    const secondAttempt = await fetchMapsConfiguredStatus();
    expect(secondAttempt).toBe(false);
    expect(serverErrorFetch).toHaveBeenCalledTimes(1);

    // 3. Concurrent calls share a single in-flight fetch and cache the HTTP 200 result
    const okFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ configured: true }),
    });
    globalThis.fetch = okFetch as unknown as typeof fetch;

    const [c1, c2, c3] = await Promise.all([
      fetchMapsConfiguredStatus(),
      fetchMapsConfiguredStatus(),
      fetchMapsConfiguredStatus(),
    ]);
    expect(c1).toBe(true);
    expect(c2).toBe(true);
    expect(c3).toBe(true);
    expect(okFetch).toHaveBeenCalledTimes(1);

    // 4. Subsequent call hits the session cache without calling fetch again
    const cached = await fetchMapsConfiguredStatus();
    expect(cached).toBe(true);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('uses z-30 dropdown stacking, Escape stopPropagation, and Google Maps attribution', () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, '../AddressAutocompleteInput.tsx'),
      'utf-8'
    );
    expect(source).toContain('z-30');
    expect(source).not.toContain('role="listbox"\n          className="absolute left-0 right-0 top-full mt-1 z-50');
    expect(source).toContain('event.stopPropagation()');
    expect(source).toContain('translate="no"');
    expect(source).toContain('Google Maps');
  });
});

describe('resolvePlaceSelectionForForm — Matched & Out-of-Corridor Semantics', () => {
  it('resolves matched curated SA corridor to canonical node name, province, and node ID', () => {
    const result = resolvePlaceSelectionForForm(
      {
        formattedAddress: '14 Somerset Rd, Green Point, Cape Town, 8005',
        matchedNodeId: 'atlantic_seaboard',
        province: 'Western Cape',
      },
      '14 Somerset',
      'Gauteng'
    );

    expect(result).toEqual({
      address: '14 Somerset Rd, Green Point, Cape Town, 8005',
      city: 'Atlantic Seaboard (Sea Point & Green Point)',
      province: 'Western Cape',
      investmentNodeId: 'atlantic_seaboard',
      feedback: {
        status: 'matched',
        nodeName: 'Atlantic Seaboard (Sea Point & Green Point)',
      },
    });
  });

  it('clears city to empty string and updates province when out-of-corridor', () => {
    const result = resolvePlaceSelectionForForm(
      {
        formattedAddress: '10 Nel St, Mbombela, 1200',
        matchedNodeId: null,
        province: 'Mpumalanga',
      },
      '10 Nel',
      'Gauteng'
    );

    expect(result).toEqual({
      address: '10 Nel St, Mbombela, 1200',
      city: '',
      province: 'Mpumalanga',
      investmentNodeId: undefined,
      feedback: { status: 'outside' },
    });
  });

  it('preserves fallback province when out-of-corridor result omits province', () => {
    const result = resolvePlaceSelectionForForm(
      {
        formattedAddress: '5 Main Rd, Kimberley, 8301',
        matchedNodeId: null,
      },
      '5 Main Rd',
      'Northern Cape'
    );

    expect(result.city).toBe('');
    expect(result.province).toBe('Northern Cape');
    expect(result.investmentNodeId).toBeUndefined();
    expect(result.feedback).toEqual({ status: 'outside' });
  });
});

describe('Modal Reuse — SSR Safety, Zero Nearby Search, and Reset Contracts', () => {
  const outOfCorridorRental: RentalProperty = {
    id: 'rent-mbombela-1',
    title: 'Mbombela Duplex',
    address: '10 Nel St, Mbombela, 1200',
    city: '',
    province: 'Mpumalanga',
    propertyType: 'Townhouse / Cluster',
    marketValueZAR: 1500000,
    purchasePriceZAR: 1350000,
    purchaseDate: '2026-06-01',
    outstandingBondBalanceZAR: 1000000,
    bondInterestRatePercent: 11.25,
    monthlyBondPaymentZAR: 10500,
    monthlyGrossRentZAR: 13500,
    monthlyLeviesZAR: 1200,
    monthlyRatesTaxesZAR: 900,
    monthlyAgentFeeZAR: 0,
    monthlyMaintenanceReserveZAR: 500,
    status: 'Vacant',
    managementType: 'Self-Managed',
    leases: [],
    maintenanceHistory: [],
  };

  const outOfCorridorFlip: FlipProject = {
    id: 'flip-kimberley-1',
    title: 'Kimberley Turnaround',
    address: '5 Du Toitspan Rd, Kimberley, 8301',
    city: '',
    province: 'Northern Cape',
    propertyType: 'Freehold House',
    purchaseDate: '2026-05-01',
    purchasePriceZAR: 950000,
    acquisitionCostsZAR: 45000,
    baselineRenovationBudgetZAR: 250000,
    estimatedDurationMonths: 5,
    monthlyHoldingCostZAR: 8500,
    targetExitPriceZAR: 1550000,
    exitCommissionPercent: 5.75,
    targetCompletionDate: '2026-11-01',
    currentPhase: 'Acquisition & Conveyancing',
    status: 'Active',
    boq: [],
    linkedFundingIds: [],
  };

  const outOfCorridorDev: DevelopmentProject = {
    id: 'dev-knysna-1',
    title: 'Knysna Infill',
    address: '1 Main Rd, Knysna, 6571',
    city: '',
    province: 'Western Cape',
    developmentType: 'Subdivision & Cluster',
    currentPhase: 'Feasibility',
    createdAt: '2026-05-01',
    isVatRegisteredDeveloper: true,
    taxEntityType: 'Company (27%)',
    preApprovalMonths: 6,
    constructionMonths: 10,
    sellDownMonths: 4,
    landPurchasePriceZAR: 1200000,
    acquisitionCostsZAR: 60000,
    sec118ArrearsZAR: 0,
    totalBuildableAreaSqm: 400,
    budgetedHardCostPerSqmZAR: 9800,
    contingencyPercent: 7.5,
    monthlyPreApprovalHoldingBurnZAR: 8000,
    monthlyConstructionHoldingBurnZAR: 14000,
    developmentFacilityLimitZAR: 3500000,
    developmentFacilityDrawnZAR: 0,
    developmentFacilityRepaidZAR: 0,
    preSalesHurdlePercent: 40,
    isDeferredLandPaymentLAA: false,
    softCosts: {
      townPlannerZAR: 45000,
      architectZAR: 85000,
      structuralCivilEngineerZAR: 55000,
      quantitySurveyorZAR: 35000,
      nhbrcEnrolmentFeeZAR: 40000,
      councilBulkContributionsZAR: 120000,
      planScrutinyAndSubdivisionFeesZAR: 25000,
      marketingAndShowUnitZAR: 30000,
    },
    approvals: {
      splumaRezoningSubdivision: { status: 'Not Started' },
      sgDiagramApproval: { status: 'Not Started' },
      municipalBuildingPlans: { status: 'Not Started' },
      nhbrcEnrolment: { status: 'Not Started' },
      sectionalTitleRegister: { status: 'Not Started' },
      occupancyCertificate: { status: 'Not Started' },
    },
    boqItems: [],
    units: [],
    commentsLedger: [],
  };

  it('renders RentalFormModal, FlipProjectModal, and DevelopmentProjectModal cleanly in Create and Edit modes', () => {
    resetMapsStatusCacheForTests();

    const rentalCreate = renderToStaticMarkup(
      <RentalFormModal isOpen={true} editingProperty={null} onClose={() => {}} onSave={() => {}} />
    );
    expect(rentalCreate).toContain('name="propertyAddress"');

    const rentalEdit = renderToStaticMarkup(
      <RentalFormModal
        isOpen={true}
        editingProperty={outOfCorridorRental}
        address={outOfCorridorRental.address}
        city={outOfCorridorRental.city}
        province={outOfCorridorRental.province}
        onClose={() => {}}
        onSave={() => {}}
      />
    );
    expect(rentalEdit).toContain('name="propertyAddress"');
    expect(rentalEdit).toContain('10 Nel St, Mbombela, 1200');
    expect(rentalEdit).toContain('Select corridor (optional)...');

    const flipCreate = renderToStaticMarkup(
      <FlipProjectModal isOpen={true} editingFlip={null} onClose={() => {}} onSave={() => {}} />
    );
    expect(flipCreate).toContain('name="propertyAddress"');

    const flipEdit = renderToStaticMarkup(
      <FlipProjectModal
        isOpen={true}
        editingFlip={outOfCorridorFlip}
        flipAddress={outOfCorridorFlip.address}
        flipCity={outOfCorridorFlip.city}
        flipProvince={outOfCorridorFlip.province}
        onClose={() => {}}
        onSave={() => {}}
      />
    );
    expect(flipEdit).toContain('name="propertyAddress"');
    expect(flipEdit).toContain('5 Du Toitspan Rd, Kimberley, 8301');
    expect(flipEdit).toContain('Select corridor (optional)...');

    const devCreate = renderToStaticMarkup(
      <DevelopmentProjectModal
        isOpen={true}
        editingDevelopment={null}
        onClose={() => {}}
        onSave={() => {}}
      />
    );
    expect(devCreate).toContain('name="developmentAddress"');
    expect(devCreate).toMatch(/<input[^>]*required=""[^>]*name="developmentAddress"|<input[^>]*name="developmentAddress"[^>]*required=""/);

    const devEdit = renderToStaticMarkup(
      <DevelopmentProjectModal
        isOpen={true}
        editingDevelopment={outOfCorridorDev}
        onClose={() => {}}
        onSave={() => {}}
      />
    );
    expect(devEdit).toContain('name="developmentAddress"');
    expect(devEdit).toMatch(/<input[^>]*required=""[^>]*name="developmentAddress"|<input[^>]*name="developmentAddress"[^>]*required=""/);
    expect(devEdit).toContain('Edit Knysna Infill');
  });

  it('guarantees zero Nearby Search calls, feedback resets, and nullish city preservation across all 3 modals', () => {
    const modalFiles = [
      path.resolve(__dirname, '../../rentals/modals/RentalFormModal.tsx'),
      path.resolve(__dirname, '../../flips/modals/FlipProjectModal.tsx'),
      path.resolve(__dirname, '../../developments/DevelopmentProjectModal.tsx'),
    ];

    for (const filePath of modalFiles) {
      const source = fs.readFileSync(filePath, 'utf-8');
      expect(source).not.toContain('/api/maps/amenities');
      expect(source).not.toContain('Auto-Score Location');
      expect(source).toContain('setAddressMatchFeedback(null)');
      expect(source).toContain('onManualEdit={() => setAddressMatchFeedback(null)}');
      expect(source).toContain('resolvePlaceSelectionForForm');
    }

    const rentalSrc = fs.readFileSync(modalFiles[0], 'utf-8');
    expect(rentalSrc).toContain("editingProperty.city ?? 'Johannesburg CBD & Maboneng'");

    const flipSrc = fs.readFileSync(modalFiles[1], 'utf-8');
    expect(flipSrc).toContain("editingFlip.city ?? 'Cape Town CBD & Foreshore'");

    const devSrc = fs.readFileSync(modalFiles[2], 'utf-8');
    expect(devSrc).toContain("editingDevelopment.city ?? 'Johannesburg'");
  });
});
