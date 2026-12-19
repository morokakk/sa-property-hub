import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RentalCard } from '../RentalCard';
import { CommissionInvoiceModal } from '@/components/mandates/CommissionInvoiceModal';
import {
  CommissionInvoicePrintModal,
  formatCommissionInvoiceWhatsApp,
} from '@/components/mandates/CommissionInvoicePrintModal';
import { OwnerMandateActivityDrawer } from '@/components/mandates/OwnerMandateActivityDrawer';
import { toManagedDisplayProperty } from '@/lib/mandates/toManagedDisplayProperty';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import RentalPortfolioPage from '@/app/rentals/page';
import type {
  CommissionInvoiceItem,
  ManagedRentalProperty,
  MandateNotificationItem,
  PropertyMandate,
} from '@/types/mandates';

const mockCreateCommissionInvoice = vi.fn();
const mockListCommissionInvoices = vi.fn();
const mockUpdateCommissionInvoiceStatus = vi.fn();
const mockListOwnerMandateActivity = vi.fn();
const mockMarkMandateNotificationsRead = vi.fn();

vi.mock('@/app/actions/commissionInvoices', () => ({
  createCommissionInvoice: (...args: any[]) => mockCreateCommissionInvoice(...args),
  listCommissionInvoices: (...args: any[]) => mockListCommissionInvoices(...args),
  updateCommissionInvoiceStatus: (...args: any[]) => mockUpdateCommissionInvoiceStatus(...args),
}));

vi.mock('@/app/actions/managedPropertyWrites', () => ({
  createOwnerEscalation: vi.fn(),
  managerLogMaintenance: vi.fn(),
  managerLogMeterReading: vi.fn(),
  managerRecordPayment: vi.fn(),
  listOwnerMandateActivity: (...args: any[]) => mockListOwnerMandateActivity(...args),
  markMandateNotificationsRead: (...args: any[]) => mockMarkMandateNotificationsRead(...args),
  listManagerSentEscalations: vi.fn().mockResolvedValue({ success: true, items: [] }),
}));

vi.mock('@/app/actions/propertyMandates', () => ({
  fetchManagedProperties: vi.fn().mockResolvedValue({ success: true, properties: [] }),
  listIncomingMandates: vi.fn().mockResolvedValue({ success: true, mandates: [] }),
  listOwnerMandates: vi.fn().mockResolvedValue({ success: true, mandates: [] }),
  respondToMandateInvite: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'tok-phase3b' } },
      }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/rentals',
  useSearchParams: () => new URLSearchParams(),
}));

const fullAgentMandate: PropertyMandate = {
  id: 'mandate-3b-full',
  ownerUserId: 'owner-3b',
  propertyId: 'prop-3b-8957',
  managerUserId: 'mgr-3b',
  managerEmail: 'accounts@apexletting.co.za',
  accessLevel: 'full_agent',
  status: 'active',
  collectionModel: 'agency_trust',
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

const sampleFullAgentProp: ManagedRentalProperty = {
  id: 'prop-3b-8957',
  title: 'Sandton Executive 8957',
  address: '10 Rivonia Rd, Sandton',
  city: 'Sandton',
  propertyType: 'Sectional Title Apartment',
  numberOfUnits: 1,
  floorAreaSqm: 96,
  leases: [
    {
      id: 'lease-3b-1',
      unitName: 'Unit 8957',
      tenantName: 'Naledi Khumalo',
      tenantPhone: '+27 82 555 0000',
      tenantEmail: 'naledi@example.co.za',
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2027-01-01',
      monthlyRentZAR: 20000,
      depositHeldZAR: 20000,
      annualEscalationPercent: 7,
      status: 'Occupied',
    },
  ],
  archivedLeases: [],
  applicants: [],
  managementType: 'Agency',
  agencyName: 'Apex Letting',
  monthlyGrossRentZAR: 20000,
  paymentRecords: [
    {
      id: 'pay-3b-1',
      propertyId: 'prop-3b-8957',
      leaseId: 'lease-3b-1',
      periodMonth: '2026-12',
      paymentDate: '2026-12-02',
      amountReceivedZAR: 20000,
      paymentMethod: 'EFT',
      reference: 'DEC-RENT',
      createdAt: '2026-12-02T09:00:00Z',
    },
  ],
  arrearsWriteOffs: [],
  arrearsOpeningBalanceZAR: 0,
  unpaidUtilityArrearsZAR: 0,
  maintenanceHistory: [],
  status: 'Occupied',
  utilityStatements: [],
  meterReadings: [],
  meterRegistry: [],
  mandate: fullAgentMandate,
  statementIssuerProfile: {
    collectionModel: 'agency_trust',
    entityName: 'Khumalo Holdings (Pty) Ltd',
    attributionLabel: 'Managed by Apex Letting on behalf of Khumalo Holdings',
  },
};

const sampleVatInvoice: CommissionInvoiceItem = {
  id: 'inv-3b-1',
  mandateId: 'mandate-3b-full',
  ownerUserId: 'owner-3b',
  propertyId: 'prop-3b-8957',
  actorUserId: 'mgr-3b',
  title: 'INV-202612-8957 — Commission Invoice (2026-12)',
  body: 'December trust deduction',
  status: 'open',
  metadata: {
    invoiceNumber: 'INV-202612-8957',
    billingMonth: '2026-12',
    propertyTitle: 'Sandton Executive 8957',
    propertyAddress: '10 Rivonia Rd, Sandton',
    collectedRentZAR: 20000,
    commissionPercent: 8,
    vatApplicable: true,
    collectionModel: 'agency_trust',
    commissionExclVatZAR: 1600,
    vatAmountZAR: 240,
    totalCommissionInclVatZAR: 1840,
    netDisbursementToOwnerZAR: 18160,
    settlementDirection: 'deducted_from_trust',
    managerEmail: 'accounts@apexletting.co.za',
    notes: 'December trust deduction',
    issuerSnapshot: {
      entityName: 'Apex Letting (Pty) Ltd',
      registrationOrId: 'VAT-4120998877',
      bankName: 'FNB',
      accountHolder: 'Apex Letting Trust',
      accountNumber: '62009988771',
      branchCode: '250655',
      email: 'accounts@apexletting.co.za',
    },
  },
  createdAt: '2026-12-16T09:00:00Z',
};

const sampleNonVatInvoice: CommissionInvoiceItem = {
  ...sampleVatInvoice,
  id: 'inv-3b-2',
  status: 'resolved',
  metadata: {
    ...sampleVatInvoice.metadata,
    invoiceNumber: 'INV-202611-8957',
    billingMonth: '2026-11',
    vatApplicable: false,
    collectionModel: 'owner_direct',
    vatAmountZAR: 0,
    totalCommissionInclVatZAR: 1600,
    netDisbursementToOwnerZAR: 20000,
    settlementDirection: 'invoice_owner',
    paymentReference: 'EFT-9912',
    settledAt: '2026-12-17T10:00:00Z',
    issuerSnapshot: {
      entityName: 'Solo Agent',
    },
  },
};

const noop = () => {};

describe('Property Manager Phase 3B — Commission Invoicing UI & Owner Approve/Pay Controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useManagedRentalsStore.getState().resetManagedPortfolio();
    useCloudSyncStore.setState({ isAuthenticated: false });
    mockListOwnerMandateActivity.mockResolvedValue({ success: true, items: [] });
    mockListCommissionInvoices.mockResolvedValue({ success: true, invoices: [] });
    mockMarkMandateNotificationsRead.mockResolvedValue({ success: true, updatedCount: 0 });
  });

  it('RentalCard shows Commission Invoice button strictly for full_agent and hides it for ops_manager', () => {
    const displayProp = toManagedDisplayProperty(sampleFullAgentProp);

    const fullHtml = renderToStaticMarkup(
      <RentalCard
        property={displayProp}
        accessMode="full_agent"
        mandateMeta={{ expiresAt: fullAgentMandate.expiresAt }}
        forecastView="cashflow-only"
        onForecastViewChange={noop}
        onOpenEdit={noop}
        onOpenExit={noop}
        onOpenRefinance={noop}
        onOpenAuditHistory={noop}
        onOpenMaintenance={noop}
        onOpenMeterModal={noop}
        onOpenStatementModal={noop}
        onOpenNotifyOwner={noop}
        onOpenCommissionInvoice={noop}
        onOpenPmtCalculator={noop}
        onOpenLogPayment={noop}
        onOpenEditPayment={noop}
        onOpenWriteOff={noop}
        onUpdateOpeningBalance={noop}
        onDeletePayment={noop}
        onDeleteWriteOff={noop}
        onMarkMonthPaid={noop}
        onShowToast={noop}
        onDeleteProperty={noop}
        onUpdateProperty={noop}
      />
    );
    expect(fullHtml).toContain('data-testid="managed-commission-invoice-btn"');
    expect(fullHtml).toContain('Commission Invoice');

    const opsHtml = renderToStaticMarkup(
      <RentalCard
        property={displayProp}
        accessMode="ops_manager"
        mandateMeta={{ expiresAt: fullAgentMandate.expiresAt }}
        forecastView="cashflow-only"
        onForecastViewChange={noop}
        onOpenEdit={noop}
        onOpenExit={noop}
        onOpenRefinance={noop}
        onOpenAuditHistory={noop}
        onOpenMaintenance={noop}
        onOpenMeterModal={noop}
        onOpenStatementModal={noop}
        onOpenNotifyOwner={noop}
        onOpenCommissionInvoice={noop}
        onOpenPmtCalculator={noop}
        onOpenLogPayment={noop}
        onOpenEditPayment={noop}
        onOpenWriteOff={noop}
        onUpdateOpeningBalance={noop}
        onDeletePayment={noop}
        onDeleteWriteOff={noop}
        onMarkMonthPaid={noop}
        onShowToast={noop}
        onDeleteProperty={noop}
        onUpdateProperty={noop}
      />
    );
    expect(opsHtml).not.toContain('data-testid="managed-commission-invoice-btn"');
  });

  it('CommissionInvoiceModal previews live ZAR + 15% VAT + net disbursement, guards duplicates & R0 months, and lists Issued Invoices', () => {
    // 1. Live preview for 2026-12 (R20,000 collected, 8%, VAT true, agency_trust)
    const previewHtml = renderToStaticMarkup(
      <CommissionInvoiceModal
        isOpen
        property={sampleFullAgentProp}
        onClose={noop}
        onViewInvoice={noop}
        initialBillingMonth="2026-12"
      />
    );
    expect(previewHtml).toContain('data-testid="commission-tab-generate"');
    expect(previewHtml).toContain('data-testid="commission-tab-issued"');
    expect(previewHtml).toContain('Deducted from Trust');
    expect(previewHtml).toContain('15% SA VAT');
    expect(previewHtml).toContain('Issue Tax Invoice');
    expect(previewHtml).toContain('1\u00a0840,00');
    expect(previewHtml).toContain('18\u00a0160,00');

    // 2. Duplicate-month guard shows View / Print Invoice button and disables submit
    useManagedRentalsStore.setState({ managerCommissionInvoices: [sampleVatInvoice] });
    const dupHtml = renderToStaticMarkup(
      <CommissionInvoiceModal
        isOpen
        property={sampleFullAgentProp}
        onClose={noop}
        onViewInvoice={noop}
        initialBillingMonth="2026-12"
      />
    );
    expect(dupHtml).toContain('data-testid="commission-guard-duplicate"');
    expect(dupHtml).toContain('Invoice INV-202612-8957 already issued for 2026-12.');
    expect(dupHtml).toContain('data-testid="commission-guard-view-existing-btn"');

    // 3. R0 collected rent guard for 2026-10
    const zeroRentHtml = renderToStaticMarkup(
      <CommissionInvoiceModal
        isOpen
        property={sampleFullAgentProp}
        onClose={noop}
        onViewInvoice={noop}
        initialBillingMonth="2026-10"
      />
    );
    expect(zeroRentHtml).toContain('data-testid="commission-guard-zero-rent"');
    expect(zeroRentHtml).toContain('No rent payments are logged');

    // 4. Issued Invoices tab renders Awaiting Approval, Approved, Paid status pills & conditional labels
    useManagedRentalsStore.setState({
      managerCommissionInvoices: [
        sampleVatInvoice,
        { ...sampleNonVatInvoice, id: 'inv-3b-ack', status: 'acknowledged', metadata: { ...sampleNonVatInvoice.metadata, invoiceNumber: 'INV-202610-8957', billingMonth: '2026-10' } },
        sampleNonVatInvoice,
      ],
    });
    const issuedHtml = renderToStaticMarkup(
      <CommissionInvoiceModal
        isOpen
        property={sampleFullAgentProp}
        onClose={noop}
        onViewInvoice={noop}
        initialTab="issued"
      />
    );
    expect(issuedHtml).toContain('Issued Invoices (3)');
    expect(issuedHtml).toContain('Awaiting Approval');
    expect(issuedHtml).toContain('Approved');
    expect(issuedHtml).toContain('Paid');
    expect(issuedHtml).toContain('Net Disbursement');
    expect(issuedHtml).toContain('Collected Rent');
    expect(issuedHtml).toContain('EFT-9912');
    expect(issuedHtml).toContain('View / Print');

    // 5. owner_direct live preview uses Collected Rent instead of Net Disbursement to Owner
    const ownerDirectProp: ManagedRentalProperty = {
      ...sampleFullAgentProp,
      mandate: { ...fullAgentMandate, collectionModel: 'owner_direct' },
    };
    const ownerDirectPreviewHtml = renderToStaticMarkup(
      <CommissionInvoiceModal
        isOpen
        property={ownerDirectProp}
        onClose={noop}
        onViewInvoice={noop}
        initialBillingMonth="2026-12"
      />
    );
    expect(ownerDirectPreviewHtml).toContain('Invoice Owner (EFT)');
    expect(ownerDirectPreviewHtml).not.toContain('Net Disbursement to Owner');
    expect(ownerDirectPreviewHtml).toContain('data-testid="commission-preview-net"');
  });

  it('CommissionInvoicePrintModal stacks at z-[60], displays clean Issued By heading, TAX INVOICE vs COMMISSION INVOICE, and omits empty bank fields', () => {
    const vatPrintHtml = renderToStaticMarkup(
      <CommissionInvoicePrintModal invoice={sampleVatInvoice} isOpen onClose={noop} />
    );
    expect(vatPrintHtml).toContain('z-[60]');
    expect(vatPrintHtml).toContain('Issued By');
    expect(vatPrintHtml).not.toContain('Immutable Snapshot');
    expect(vatPrintHtml).toContain('TAX INVOICE');
    expect(vatPrintHtml).toContain('INV-202612-8957');
    expect(vatPrintHtml).toContain('Apex Letting (Pty) Ltd');
    expect(vatPrintHtml).toContain('VAT-4120998877');
    expect(vatPrintHtml).toContain('62009988771');
    expect(vatPrintHtml).toContain('Deducted from Agency Trust Account');
    expect(vatPrintHtml).toContain('Print / Save PDF');
    expect(vatPrintHtml).toContain('Copy WhatsApp Summary');

    const nonVatPrintHtml = renderToStaticMarkup(
      <CommissionInvoicePrintModal invoice={sampleNonVatInvoice} isOpen onClose={noop} />
    );
    expect(nonVatPrintHtml).toContain('COMMISSION INVOICE');
    expect(nonVatPrintHtml).not.toContain('TAX INVOICE');
    expect(nonVatPrintHtml).toContain('Solo Agent');
    expect(nonVatPrintHtml).not.toContain('Agency Banking Details');
    expect(nonVatPrintHtml).toContain('Payable by Property Owner via EFT');
    expect(nonVatPrintHtml).toContain('EFT-9912');

    // WhatsApp summary includes Net Disbursement only for agency_trust, omits it for owner_direct
    const waTrustText = formatCommissionInvoiceWhatsApp(sampleVatInvoice);
    expect(waTrustText).toContain('*TAX INVOICE — INV-202612-8957*');
    expect(waTrustText).toContain('VAT (15%)');
    expect(waTrustText).toContain('Net Disbursement to Owner');
    expect(waTrustText).toContain('Apex Letting (Pty) Ltd');

    const waDirectText = formatCommissionInvoiceWhatsApp(sampleNonVatInvoice);
    expect(waDirectText).toContain('Collected Rent:');
    expect(waDirectText).not.toContain('Net Disbursement to Owner');
  });

  it('OwnerMandateActivityDrawer renders Commission Invoices tab, resolves invoice cards in All Activity, and isolates state from usePortfolioStore', async () => {
    const invoiceActivityRow: MandateNotificationItem = {
      id: sampleVatInvoice.id,
      mandateId: sampleVatInvoice.mandateId,
      propertyId: sampleVatInvoice.propertyId,
      actorUserId: sampleVatInvoice.actorUserId,
      kind: 'commission_invoice',
      category: 'commission_invoice',
      title: sampleVatInvoice.title,
      body: sampleVatInvoice.body,
      status: 'open',
      estimatedCostZAR: null,
      managerEmail: 'accounts@apexletting.co.za',
      createdAt: sampleVatInvoice.createdAt,
    };
    const openEscalationRow: MandateNotificationItem = {
      id: 'alert-3b-1',
      mandateId: sampleVatInvoice.mandateId,
      propertyId: sampleVatInvoice.propertyId,
      actorUserId: sampleVatInvoice.actorUserId,
      kind: 'owner_alert',
      category: 'general',
      title: 'Gate remote battery check',
      body: 'Checking access remotes this week.',
      status: 'open',
      estimatedCostZAR: null,
      managerEmail: 'accounts@apexletting.co.za',
      createdAt: '2026-12-16T08:00:00Z',
    };

    mockListOwnerMandateActivity.mockResolvedValueOnce({
      success: true,
      items: [invoiceActivityRow, openEscalationRow],
    });
    mockListCommissionInvoices.mockResolvedValueOnce({
      success: true,
      invoices: [sampleVatInvoice, sampleNonVatInvoice],
    });

    await useManagedRentalsStore.getState().fetchOwnerActivity('tok-owner');
    // Unread badge counts both open escalation AND open commission invoice (deduped by id)
    expect(useManagedRentalsStore.getState().unreadEscalationCount).toBe(2);

    // 1. Commission Invoices tab renders Approve, Mark Paid, View / Print, Net Disbursement (trust) & Collected Rent (owner_direct)
    const invoicesTabHtml = renderToStaticMarkup(
      <OwnerMandateActivityDrawer
        isOpen
        onClose={noop}
        rentals={[toManagedDisplayProperty(sampleFullAgentProp)]}
        initialTab="invoices"
        initialPayInvoiceId={sampleVatInvoice.id}
      />
    );
    expect(invoicesTabHtml).toContain('data-testid="owner-activity-tab-invoices"');
    expect(invoicesTabHtml).toContain('Commission Invoices (2)');
    expect(invoicesTabHtml).toContain('Net Disbursement');
    expect(invoicesTabHtml).toContain('Collected Rent');
    expect(invoicesTabHtml).toContain(`data-testid="approve-invoice-btn-${sampleVatInvoice.id}"`);
    expect(invoicesTabHtml).toContain(`data-testid="invoice-pay-ref-input-${sampleVatInvoice.id}"`);
    expect(invoicesTabHtml).toContain(`data-testid="confirm-paid-invoice-btn-${sampleVatInvoice.id}"`);
    // Mark All Read is hidden on Commission Invoices tab (financial safety)
    expect(invoicesTabHtml).not.toContain('data-testid="activity-mark-all-read-btn"');

    // 2. All Activity tab resolves kind=commission_invoice rows into full interactive invoice cards (Guardrail 3)
    const allTabHtml = renderToStaticMarkup(
      <OwnerMandateActivityDrawer
        isOpen
        onClose={noop}
        rentals={[toManagedDisplayProperty(sampleFullAgentProp)]}
        initialTab="all"
      />
    );
    expect(allTabHtml).toContain(`data-testid="owner-invoice-item-${sampleVatInvoice.id}"`);
    expect(allTabHtml).toContain(`data-testid="approve-invoice-btn-${sampleVatInvoice.id}"`);
    expect(allTabHtml).toContain('Gate remote battery check');

    // 3. Store transition: Mark All Read acknowledges escalation ONLY — invoice stays open
    mockMarkMandateNotificationsRead.mockResolvedValueOnce({ success: true, updatedCount: 1 });
    await useManagedRentalsStore.getState().acknowledgeOwnerAlerts(['alert-3b-1', sampleVatInvoice.id], 'tok-owner');
    expect(useManagedRentalsStore.getState().ownerCommissionInvoices[0].status).toBe('open');
    expect(useManagedRentalsStore.getState().unreadEscalationCount).toBe(1);

    // 4. Local approval and payment updates never touch usePortfolioStore
    const ownerRentalsBefore = usePortfolioStore.getState().rentals;
    const approvedInvoice: CommissionInvoiceItem = {
      ...sampleVatInvoice,
      status: 'acknowledged',
    };
    useManagedRentalsStore.getState().updateOwnerInvoiceStatusLocally(approvedInvoice);
    expect(useManagedRentalsStore.getState().ownerCommissionInvoices[0].status).toBe('acknowledged');
    expect(useManagedRentalsStore.getState().unreadEscalationCount).toBe(0);
    expect(usePortfolioStore.getState().rentals).toBe(ownerRentalsBefore);

    const paidInvoice: CommissionInvoiceItem = {
      ...sampleVatInvoice,
      status: 'resolved',
      metadata: {
        ...sampleVatInvoice.metadata,
        paymentReference: 'EFT-202612',
        settledAt: '2026-12-18T12:00:00Z',
      },
    };
    useManagedRentalsStore.getState().updateOwnerInvoiceStatusLocally(paidInvoice);
    expect(useManagedRentalsStore.getState().ownerCommissionInvoices[0].status).toBe('resolved');
    expect(useManagedRentalsStore.getState().ownerCommissionInvoices[0].metadata.paymentReference).toBe('EFT-202612');
    expect(usePortfolioStore.getState().rentals).toBe(ownerRentalsBefore);
  });

  it('keeps Local-Only / non-delegated owner toolbar free of clutter while showing Manager Activity when invoices exist', () => {
    useCloudSyncStore.setState({ isAuthenticated: false });
    const localHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(localHtml).not.toContain('data-testid="owner-manager-activity-btn"');

    useCloudSyncStore.setState({ isAuthenticated: true });
    useManagedRentalsStore.setState({
      ownerMandates: [],
      ownerActivity: [],
      ownerCommissionInvoices: [sampleVatInvoice],
      unreadEscalationCount: 1,
    });
    const invoiceOwnerHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(invoiceOwnerHtml).toContain('data-testid="owner-manager-activity-btn"');
    expect(invoiceOwnerHtml).toContain('data-testid="owner-activity-unread-badge"');
  });

  it('renders accurate line-item labels for fixed_fee and contractual_rent commission invoices (P0-5)', () => {
    const fixedFeeProp: ManagedRentalProperty = {
      ...sampleFullAgentProp,
      paymentRecords: [],
      mandate: {
        ...fullAgentMandate,
        collectionModel: 'owner_direct',
        commissionBasis: 'fixed_fee',
        commissionPercent: 0,
        fixedMonthlyFeeZAR: 1500,
        vatApplicable: true,
      },
    };
    const fixedModalHtml = renderToStaticMarkup(
      <CommissionInvoiceModal
        isOpen
        property={fixedFeeProp}
        onClose={noop}
        onViewInvoice={noop}
        initialBillingMonth="2026-12"
      />
    );
    expect(fixedModalHtml).toContain('Fixed Monthly Management Fee');
    expect(fixedModalHtml).not.toContain('data-testid="commission-guard-zero-rate"');
    expect(fixedModalHtml).not.toContain('data-testid="commission-guard-zero-rent"');
    expect(fixedModalHtml).toContain('1\u00a0725,00');

    const fixedInvoice: CommissionInvoiceItem = {
      ...sampleVatInvoice,
      metadata: {
        ...sampleVatInvoice.metadata,
        commissionBasis: 'fixed_fee',
        fixedMonthlyFeeZAR: 1500,
        commissionBaseZAR: 1500,
        collectedRentZAR: 0,
        commissionPercent: 0,
        commissionExclVatZAR: 1500,
        vatAmountZAR: 225,
        totalCommissionInclVatZAR: 1725,
        netDisbursementToOwnerZAR: 0,
        settlementDirection: 'invoice_owner',
      },
    };
    const fixedPrintHtml = renderToStaticMarkup(
      <CommissionInvoicePrintModal invoice={fixedInvoice} isOpen onClose={noop} />
    );
    expect(fixedPrintHtml).toContain('Agency Management Commission (Fixed Monthly Fee)');
    expect(formatCommissionInvoiceWhatsApp(fixedInvoice)).toContain(
      'Management Commission (Fixed Monthly Fee)'
    );

    const contractualInvoice: CommissionInvoiceItem = {
      ...sampleVatInvoice,
      metadata: {
        ...sampleVatInvoice.metadata,
        commissionBasis: 'contractual_rent',
        commissionBaseZAR: 20000,
        collectedRentZAR: 10000,
        commissionPercent: 8,
        commissionExclVatZAR: 1600,
        vatAmountZAR: 240,
        totalCommissionInclVatZAR: 1840,
        netDisbursementToOwnerZAR: 8160,
        settlementDirection: 'deducted_from_trust',
      },
    };
    const contractualPrintHtml = renderToStaticMarkup(
      <CommissionInvoicePrintModal invoice={contractualInvoice} isOpen onClose={noop} />
    );
    expect(contractualPrintHtml).toContain('Contractual Rent for December 2026');
    expect(contractualPrintHtml).toContain('Agency Management Commission (8% of Contractual Rent)');
    expect(formatCommissionInvoiceWhatsApp(contractualInvoice)).toContain('Contractual Rent:');
  });
});
