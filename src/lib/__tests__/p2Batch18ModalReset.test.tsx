import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RentalProperty, TenantPaymentRecord } from '@/types';
import {
  createApplicantQuickCaptureDefaults,
  createMaintenanceDraftDefaults,
  createMeterReadingFormDefaults,
  resolvePaymentModalDraft,
} from '@/lib/rentals/modalDraftDefaults';
import { ExitSaleModal } from '@/components/rentals/modals/ExitSaleModal';

const ROOT = process.cwd();

function readSrc(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

function makeRental(overrides: Partial<RentalProperty> = {}): RentalProperty {
  return {
    id: 'rental-default',
    title: 'Default Property',
    address: '1 Main Rd, Sandton',
    propertyType: 'Townhouse',
    status: 'Occupied',
    purchaseDate: '2024-01-15',
    purchasePriceZAR: 1500000,
    currentMarketValueZAR: 1800000,
    outstandingBondBalanceZAR: 950000,
    monthlyBondPaymentZAR: 10200,
    bondInterestRatePercent: 11.25,
    loanTermYears: 20,
    monthlyGrossRentZAR: 12000,
    monthlyLeviesZAR: 1200,
    monthlyRatesZAR: 850,
    monthlyInsuranceZAR: 400,
    monthlyAgentFeeZAR: 0,
    vacancyReservePercent: 5,
    maintenanceReservePercent: 5,
    leases: [],
    maintenanceHistory: [],
    paymentRecords: [],
    utilityStatements: [],
    meterReadings: [],
    ...overrides,
  } as RentalProperty;
}

describe('P2 #18 — modalDraftDefaults pure A -> B parity', () => {
  const propertyA = makeRental({
    id: 'prop-a',
    title: 'Property A',
    monthlyGrossRentZAR: 12000,
    leases: [
      {
        id: 'lease-a1',
        unitName: 'Unit A1',
        tenantName: 'Tenant A',
        monthlyRentZAR: 12000,
        depositHeldZAR: 12000,
        leaseStartDate: '2025-01-01',
        leaseEndDate: '2026-12-31',
        annualEscalationPercent: 7,
        status: 'Occupied',
      },
    ],
  });

  const propertyB = makeRental({
    id: 'prop-b',
    title: 'Property B',
    monthlyGrossRentZAR: 0,
    leases: [
      {
        id: 'lease-b1',
        unitName: 'Unit B1',
        tenantName: 'Tenant B',
        monthlyRentZAR: 0,
        depositHeldZAR: 0,
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-12-31',
        annualEscalationPercent: 0,
        status: 'Occupied',
      },
    ],
  });

  it('switches PaymentModal draft cleanly from A (R 12 000) to B (R 0) with zero bleed', () => {
    const draftA = resolvePaymentModalDraft({
      property: propertyA,
      editingPayment: null,
      todayIso: '2026-12-22',
      currentMonthKey: '2026-12',
    });
    expect(draftA.leaseId).toBe('lease-a1');
    expect(draftA.amountZAR).toBe(12000);
    expect(draftA.allocations).toEqual([{ periodMonth: '2026-12', amountZAR: 12000 }]);

    const draftB = resolvePaymentModalDraft({
      property: propertyB,
      editingPayment: null,
      initialAmount: undefined,
      todayIso: '2026-12-22',
      currentMonthKey: '2026-12',
    });
    expect(draftB.leaseId).toBe('lease-b1');
    expect(draftB.amountZAR).toBe(0);
    expect(draftB.reference).toBe('');
    expect(draftB.notes).toBe('');
    expect(draftB.paymentMethod).toBe('EFT');
    expect(draftB.paymentDate).toBe('2026-12-22');
    expect(draftB.allocations).toEqual([{ periodMonth: '2026-12', amountZAR: 0 }]);
    expect(draftB.showAllocationsEditor).toBe(false);
  });

  it('preserves explicit initialAmount: 0 instead of falling back to property rent', () => {
    const draft = resolvePaymentModalDraft({
      property: propertyA,
      editingPayment: null,
      initialAmount: 0,
      todayIso: '2026-12-22',
      currentMonthKey: '2026-12',
    });
    expect(draft.amountZAR).toBe(0);
    expect(draft.allocations).toEqual([{ periodMonth: '2026-12', amountZAR: 0 }]);
  });

  it('re-hydrates cleanly in edit mode without mutating source allocations', () => {
    const sourceAllocs = [
      { periodMonth: '2026-10', amountZAR: 5000 },
      { periodMonth: '2026-11', amountZAR: 7000 },
    ];
    const editingPayment: TenantPaymentRecord = {
      id: 'pay-1',
      propertyId: 'prop-a',
      leaseId: 'lease-a1',
      periodMonth: '2026-11',
      paymentDate: '2026-11-02',
      amountReceivedZAR: 12000,
      paymentMethod: 'Cash Deposit',
      reference: 'REF-123',
      notes: 'Split payment',
      createdAt: '2026-11-02T08:00:00Z',
      allocations: sourceAllocs,
    };

    const draft = resolvePaymentModalDraft({
      property: propertyA,
      editingPayment,
      todayIso: '2026-12-22',
      currentMonthKey: '2026-12',
    });
    expect(draft.leaseId).toBe('lease-a1');
    expect(draft.periodMonth).toBe('2026-11');
    expect(draft.paymentDate).toBe('2026-11-02');
    expect(draft.amountZAR).toBe(12000);
    expect(draft.paymentMethod).toBe('Cash Deposit');
    expect(draft.reference).toBe('REF-123');
    expect(draft.notes).toBe('Split payment');
    expect(draft.showAllocationsEditor).toBe(true);
    expect(draft.allocations).toEqual(sourceAllocs);
    draft.allocations[0].amountZAR = 99999;
    expect(sourceAllocs[0].amountZAR).toBe(5000);
  });

  it('returns fresh default objects for maintenance, meter reading, and applicant capture', () => {
    const m1 = createMaintenanceDraftDefaults();
    m1.issue = 'Burst pipe on A';
    m1.cost = 2500;
    const m2 = createMaintenanceDraftDefaults();
    expect(m2.issue).toBe('');
    expect(m2.cost).toBe(0);
    expect(m2.category).toBe('Plumbing');
    expect(m2.contractor).toBe('Rapid Response Plumbing');
    expect(m2.status).toBe('Open');
    expect(m2.isStatusManual).toBe(false);
    expect(m2.reportedByTenant).toBe(false);
    expect(m2.resolvingTicketId).toBeNull();
    expect(m2.resolvingAmount).toBe('');
    expect(m2.resolvingInvoiceRef).toBe('');

    const r1 = createMeterReadingFormDefaults('2026-12-22');
    r1.meterNumber = 'EL-9999';
    r1.readingValue = '54321';
    r1.isDisputed = true;
    const r2 = createMeterReadingFormDefaults('2026-12-22');
    expect(r2.activeTab).toBe('all');
    expect(r2.utilityType).toBe('electricity');
    expect(r2.readingDate).toBe('2026-12-22');
    expect(r2.disputeLodgedDate).toBe('2026-12-22');
    expect(r2.editResolutionDate).toBe('2026-12-22');
    expect(r2.readingValue).toBe('');
    expect(r2.meterNumber).toBe('');
    expect(r2.isDisputed).toBe(false);
    expect(r2.disputedStatementId).toBe('');

    const a1 = createApplicantQuickCaptureDefaults();
    a1.fullName = 'Jane Doe';
    a1.notes = 'Lead for A';
    const a2 = createApplicantQuickCaptureDefaults();
    expect(a2.fullName).toBe('');
    expect(a2.phone).toBe('');
    expect(a2.monthlyBudgetInput).toBe('');
    expect(a2.statedNetIncomeInput).toBe('');
    expect(a2.desiredMoveInDate).toBe('');
    expect(a2.source).toBe('Walk-In');
    expect(a2.notes).toBe('');
    expect(a2.showOptional).toBe(false);
  });
});

describe('P2 #18 — id-keyed modal reset source contracts', () => {
  it('PaymentModal depends strictly on primitive IDs and serialized allocationsKey (never bare objects)', () => {
    const src = readSrc('src/components/rentals/modals/PaymentModal.tsx');
    expect(src).toContain('resolvePaymentModalDraft(');
    expect(src).toContain('formatSastDateISO()');
    expect(src).toContain('const allocationsKey = initialAllocations ? JSON.stringify(initialAllocations) : \'\';');
    expect(src).toContain(
      '[isOpen, property?.id, editingPayment?.id, initialLeaseId, initialMonth, initialAmount, allocationsKey, propLeaseId]'
    );
    expect(src).not.toMatch(/\},\s*\[isOpen,\s*property,\s*editingPayment/);
  });

  it('MaintenanceModal resets local draft fields on [isOpen, property?.id]', () => {
    const src = readSrc('src/components/rentals/modals/MaintenanceModal.tsx');
    expect(src).toContain('createMaintenanceDraftDefaults()');
    expect(src).toContain('setLocalIssue(defaults.issue)');
    expect(src).toContain('setResolvingTicketId(defaults.resolvingTicketId)');
    expect(src).toContain('}, [isOpen, property?.id]);');
  });

  it('MeterReadingsModal resets form, dispute state, alerts, and sub-modals on [isOpen, propertyId]', () => {
    const src = readSrc('src/components/rentals/MeterReadingsModal.tsx');
    expect(src).toContain('createMeterReadingFormDefaults(formatSastDateISO())');
    expect(src).toContain('setIsDisputeLetterModalOpen(false)');
    expect(src).toContain('setDisputeLetterReading(null)');
    expect(src).toContain('setIsMeterRegistryOpen(false)');
    expect(src).toContain('setIsMuniDirectoryOpen(false)');
    expect(src).toContain('setEditingDisputeReading(null)');
    expect(src).toContain('}, [isOpen, propertyId]);');
  });

  it('RentalApplicantsModal resets quick-capture form, declineCompeting, and copiedApplicantId in its id-keyed effect', () => {
    const src = readSrc('src/components/rentals/modals/RentalApplicantsModal.tsx');
    expect(src).toContain('createApplicantQuickCaptureDefaults()');
    expect(src).toContain('setFullName(captureDefaults.fullName)');
    expect(src).toContain('setDeclineCompeting(true)');
    expect(src).toContain('setCopiedApplicantId(null)');
    expect(src).toContain('activeProperty?.id,');
  });

  it('TenantStatement clears transient banners/popovers and gates selected target reset on [isOpen, rental?.id]', () => {
    const src = readSrc('src/components/rentals/TenantStatement.tsx');
    expect(src).toContain('if (!isOpen || !rental) return;');
    expect(src).toContain('setStatusMessage(null)');
    expect(src).toContain('setIsShareDropdownOpen(false)');
    expect(src).toContain('setShowCloudPublishModal(false)');
    expect(src).toContain('setCopiedToast(false)');
    expect(src).toContain('setCopiedBankField(null)');
    expect(src).toContain('setDragActive(false)');
  });
});

describe('Block B — ExitSaleModal sticky action footer', () => {
  it('renders flex scroll shell with sticky footer containing Confirm Sale & Credit Reserve', () => {
    const property = makeRental({ id: 'prop-exit', title: 'Exit Unit', purchasePriceZAR: 1500000 });
    const html = renderToStaticMarkup(
      <ExitSaleModal
        isOpen={true}
        property={property}
        onClose={() => {}}
        onComplete={() => {}}
      />
    );

    expect(html).toContain('sm:max-h-[90vh]');
    expect(html).toContain('flex flex-col overflow-hidden');
    expect(html).toContain('flex-1 overflow-y-auto');
    expect(html).toContain('sticky bottom-0');
    expect(html).toContain('Confirm Sale &amp; Credit Reserve');
    const footerStart = html.indexOf('sticky bottom-0');
    const confirmIdx = html.indexOf('Confirm Sale &amp; Credit Reserve');
    expect(footerStart).toBeGreaterThan(-1);
    expect(confirmIdx).toBeGreaterThan(footerStart);
  });

  it('keeps role="alert" error banner directly above the sticky footer', () => {
    const src = readSrc('src/components/rentals/modals/ExitSaleModal.tsx');
    const alertIdx = src.indexOf('role="alert"');
    const footerIdx = src.indexOf('sticky bottom-0 z-20');
    expect(alertIdx).toBeGreaterThan(-1);
    expect(footerIdx).toBeGreaterThan(alertIdx);
    expect(src).toContain('shrink-0 mx-5 sm:mx-6 mb-2 p-2.5 rounded-lg bg-rose-50');
  });
});
