import React from 'react';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CommissionInvoiceItem, ManagedRentalProperty } from '@/types/mandates';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { ManagerCommissionLedgerDrawer } from '../ManagerCommissionLedgerDrawer';

function readSrc(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

function makeManagedRental(
  mandateId: string,
  propertyId: string,
  ownerUserId: string,
  ownerName: string
): ManagedRentalProperty {
  return {
    id: propertyId,
    title: 'Sandhurst Executive Suite',
    address: '1 Main Rd',
    city: 'Sandton',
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
    mandate: {
      id: mandateId,
      ownerUserId,
      propertyId,
      managerUserId: 'mgr-1',
      managerEmail: 'mgr@agency.co.za',
      accessLevel: 'full_agent',
      status: 'active',
      collectionModel: 'owner_direct',
      commissionBasis: 'collected_rent',
      commissionPercent: 8,
      fixedMonthlyFeeZAR: null,
      vatApplicable: true,
      startsAt: '2026-01-01',
      expiresAt: '2027-12-31',
      revokedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    statementIssuerProfile: {
      collectionModel: 'owner_direct',
      entityName: ownerName,
      attributionLabel: ownerName,
    },
  };
}

function makeInvoice(
  id: string,
  mandateId: string,
  ownerUserId: string,
  billingMonth: string,
  status: 'open' | 'acknowledged' | 'resolved',
  excl: number,
  vat: number,
  paymentReference: string | null = null
): CommissionInvoiceItem {
  return {
    id,
    mandateId,
    ownerUserId,
    propertyId: `prop-${id}`,
    actorUserId: 'mgr-1',
    title: `INV-${id}`,
    body: null,
    status,
    createdAt: `${billingMonth}-05T09:00:00Z`,
    metadata: {
      invoiceNumber: `INV-${id}`,
      billingMonth,
      propertyTitle: `Prop ${id}`,
      collectedRentZAR: 18500,
      commissionPercent: 8,
      vatApplicable: vat > 0,
      collectionModel: 'owner_direct',
      commissionExclVatZAR: excl,
      vatAmountZAR: vat,
      totalCommissionInclVatZAR: excl + vat,
      netDisbursementToOwnerZAR: 18500,
      settlementDirection: 'invoice_owner',
      paymentReference,
    },
  };
}

describe('ManagerCommissionLedgerDrawer', () => {
  const managedRentals = [
    makeManagedRental('m-active', 'prop-1', 'owner-active', 'Kgotso Family Trust'),
  ];
  const activeMandateIds = new Set(['m-active']);
  const invoices: CommissionInvoiceItem[] = [
    makeInvoice('inv-1', 'm-active', 'owner-active', '2026-12', 'resolved', 1480, 222, 'EFT-9901'),
    makeInvoice('inv-2', 'm-revoked', 'owner-revoked', '2026-11', 'acknowledged', 1000, 150),
    makeInvoice('inv-3', 'm-active', 'owner-active', '2026-03', 'open', 2000, 300),
  ];

  beforeEach(() => {
    useManagedRentalsStore.setState({
      managerCommissionInvoices: invoices,
      isLoadingInvoices: false,
    });
  });

  it('renders accessible slide-over dialog with summary strip, VAT subtitle, period selector, Mandate Ended pill, and View / Print actions', () => {
    const html = renderToStaticMarkup(
      <ManagerCommissionLedgerDrawer
        isOpen={true}
        onClose={vi.fn()}
        managedRentals={managedRentals}
        activeMandateIds={activeMandateIds}
        onViewInvoice={vi.fn()}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('z-50');
    expect(html).toContain('Commission Ledger');
    expect(html).toContain('Paid');
    expect(html).toContain('>Approved<');
    expect(html).toContain('>Awaiting<');
    expect(html).toContain('Pending EFT');
    expect(html).toContain('Total Excl. VAT:');
    expect(html).toContain('Output VAT (15%):');
    expect(html).toContain('Export CSV');
    expect(html).toContain('FY2027 (Mar 2026 – Feb 2027)');
    expect(html).toContain('Kgotso Family Trust');
    expect(html).toContain('Property Owner');
    expect(html).toContain('EFT-9901');

    // Mandate Ended renders ONLY on revoked invoice inv-2
    expect(html).toContain('data-testid="ledger-mandate-ended-inv-2"');
    expect(html).not.toContain('data-testid="ledger-mandate-ended-inv-1"');
    expect(html).not.toContain('data-testid="ledger-mandate-ended-inv-3"');

    // View / Print actions render for every shown invoice
    expect(html).toContain('data-testid="ledger-view-print-inv-1"');
    expect(html).toContain('data-testid="ledger-view-print-inv-2"');
    expect(html).toContain('data-testid="ledger-view-print-inv-3"');
  });

  it('filters rows and VAT totals while keeping period KPI cards visible', () => {
    const html = renderToStaticMarkup(
      <ManagerCommissionLedgerDrawer
        isOpen={true}
        onClose={vi.fn()}
        managedRentals={managedRentals}
        activeMandateIds={activeMandateIds}
        onViewInvoice={vi.fn()}
        initialStatusFilter="resolved"
        initialPeriodFilter="FY2027"
      />
    );

    expect(html).toContain('data-testid="ledger-invoice-row-inv-1"');
    expect(html).not.toContain('data-testid="ledger-invoice-row-inv-2"');
    expect(html).not.toContain('data-testid="ledger-invoice-row-inv-3"');
    expect(html).toContain('1 shown');
    // Period-scoped Approved and Awaiting KPIs still display their FY2027 counts
    expect(html).toContain('data-testid="ledger-summary-approved"');
    expect(html).toContain('data-testid="ledger-summary-awaiting"');
  });

  it('isolates Escape key while print preview is open and keeps /rentals revoked-mandate access intact', () => {
    const drawerSrc = readSrc('src/components/mandates/ManagerCommissionLedgerDrawer.tsx');
    expect(drawerSrc).toContain('if (!isOpen || isPrintModalOpen || typeof window === \'undefined\') return;');
    expect(drawerSrc).toContain('useModalBackdropDismiss(onClose, Boolean(isPrintModalOpen))');
    expect(drawerSrc).toContain('fetchManagerCommissionInvoices(token)');

    const printSrc = readSrc('src/components/mandates/CommissionInvoicePrintModal.tsx');
    expect(printSrc).toContain("if (e.key === 'Escape')");
    expect(printSrc).toContain("window.addEventListener('keydown', handleKeyDown)");

    const pageSrc = readSrc('src/app/rentals/page.tsx');
    expect(pageSrc).toContain('managerCommissionInvoices.length > 0');
    expect(pageSrc).toContain('data-testid="revoked-manager-ledger-card"');
    expect(pageSrc).toContain('isPrintModalOpen={printingInvoice !== null}');
    expect(pageSrc).toContain('onExportItr12={() => handleExportItr12()}');
  });

  it('renders ITR12 (.xlsx) button only when onExportItr12 callback is provided', () => {
    const withItr12 = renderToStaticMarkup(
      <ManagerCommissionLedgerDrawer
        isOpen={true}
        onClose={vi.fn()}
        managedRentals={managedRentals}
        activeMandateIds={activeMandateIds}
        onViewInvoice={vi.fn()}
        onExportItr12={vi.fn()}
      />
    );
    expect(withItr12).toContain('data-testid="ledger-export-itr12-btn"');
    expect(withItr12).toContain('ITR12 (.xlsx)');

    const withoutItr12 = renderToStaticMarkup(
      <ManagerCommissionLedgerDrawer
        isOpen={true}
        onClose={vi.fn()}
        managedRentals={managedRentals}
        activeMandateIds={activeMandateIds}
        onViewInvoice={vi.fn()}
      />
    );
    expect(withoutItr12).not.toContain('data-testid="ledger-export-itr12-btn"');
  });
});
