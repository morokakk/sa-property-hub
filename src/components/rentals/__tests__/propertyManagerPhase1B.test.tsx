import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RentalCard } from '../RentalCard';
import { RentalCardHeader } from '../RentalCardHeader';
import { RentalFinancialsTab } from '../RentalFinancialsTab';
import { RentalPaymentsTab } from '../RentalPaymentsTab';
import { ManagedRentalSummaryKpis } from '../ManagedRentalSummaryKpis';
import {
  DelegatePropertyModal,
  getInitialMandateCommissionDefaults,
  UPGRADE_ROLE_GUARDRAIL_COPY,
} from '../modals/DelegatePropertyModal';
import { RentalFormModal } from '../modals/RentalFormModal';
import { toManagedDisplayProperty } from '@/lib/mandates/toManagedDisplayProperty';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import type { ManagedRentalProperty, PropertyMandate } from '@/types/mandates';

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'tok-owner' } } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock('@/app/actions/propertyMandates', () => ({
  createPropertyMandate: vi.fn(),
  updateOrRevokeMandate: vi.fn(),
  fetchManagedProperties: vi.fn(),
  listIncomingMandates: vi.fn(),
  listOwnerMandates: vi.fn(),
}));

const sampleMandate: PropertyMandate = {
  id: 'mandate-1',
  ownerUserId: 'owner-1',
  propertyId: 'prop-managed-1',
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

const sampleManaged: ManagedRentalProperty = {
  id: 'prop-managed-1',
  title: 'Rosebank Loft 14',
  address: '14 Cradock Ave',
  city: 'Johannesburg',
  propertyType: 'Sectional Title Apartment',
  numberOfUnits: 2,
  floorAreaSqm: 92,
  leases: [
    {
      id: 'lease-m-1',
      unitName: 'Unit 1A',
      tenantName: 'Naledi Khumalo',
      tenantPhone: '+27 82 111 2222',
      tenantEmail: 'naledi@example.co.za',
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2027-01-01',
      monthlyRentZAR: 12000,
      depositHeldZAR: 12000,
      annualEscalationPercent: 7,
      status: 'Occupied',
    },
    {
      id: 'lease-m-2',
      unitName: 'Unit 1B',
      tenantName: 'Vacant',
      tenantPhone: '',
      tenantEmail: '',
      leaseStartDate: '',
      leaseEndDate: '',
      monthlyRentZAR: 0,
      depositHeldZAR: 0,
      annualEscalationPercent: 0,
      status: 'Vacant',
    },
  ],
  archivedLeases: [],
  applicants: [],
  managementType: 'Agency',
  agencyName: 'Metro Prop',
  monthlyGrossRentZAR: 12000,
  paymentRecords: [],
  arrearsWriteOffs: [],
  arrearsOpeningBalanceZAR: 0,
  unpaidUtilityArrearsZAR: 0,
  maintenanceHistory: [
    {
      id: 'maint-1',
      dateLogged: '2026-12-10',
      category: 'Plumbing',
      issueDescription: 'Dripping kitchen tap',
      costZAR: 0,
      status: 'Open',
      contractorName: 'Unassigned',
    },
  ],
  status: 'Partially Vacant',
  utilityStatements: [],
  meterReadings: [],
  meterRegistry: [],
  monthlyLeviesZAR: 2400,
  monthlyRatesTaxesZAR: 1200,
  monthlyAgentFeeZAR: 1104,
  monthlyMaintenanceReserveZAR: 500,
  mandate: sampleMandate,
  statementIssuerProfile: {
    collectionModel: 'owner_direct',
    entityName: 'Khumalo Holdings',
    attributionLabel: 'Managed by Metro Prop on behalf of Khumalo Holdings',
  },
};

const noop = () => {};

describe('Property Manager Phase 1B UI Gating & Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useManagedRentalsStore.getState().resetManagedPortfolio();
  });

  it('RentalCard & RentalCardHeader in ops_manager mode hide owner wealth/bond/tax/BRRRR/sell/delete controls and show operational strip', () => {
    const displayProp = toManagedDisplayProperty(sampleManaged);
    const html = renderToStaticMarkup(
      <RentalCard
        property={displayProp}
        accessMode="ops_manager"
        mandateMeta={{
          expiresAt: sampleMandate.expiresAt,
          ownerLabel: 'Khumalo Holdings',
        }}
        forecastView="cashflow-only"
        onForecastViewChange={noop}
        onOpenEdit={noop}
        onOpenExit={noop}
        onOpenRefinance={noop}
        onOpenAuditHistory={noop}
        onOpenMaintenance={noop}
        onOpenMeterModal={noop}
        onOpenStatementModal={noop}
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

    // Operational strip & read-only mandate footer present
    expect(html).toContain('Gross Rent Roll');
    expect(html).toContain('Occupancy: 1/2 units');
    expect(html).toContain('Open Maintenance');
    expect(html).toContain('Operational View • Managed Mandate');
    expect(html).toContain('Operations Manager');

    // Owner-private financial & lifecycle controls strictly absent
    expect(html).not.toContain('Market Value');
    expect(html).not.toContain('Gross Yield');
    expect(html).not.toContain('Net Cashflow');
    expect(html).not.toContain('Refinance Ready');
    expect(html).not.toContain('BRRRR Asset');
    expect(html).not.toContain('Monthly Cashflow &amp; Tax Breakdown');
    expect(html).not.toContain('Monthly Rent &amp; Operating Costs');
    expect(html).not.toContain('Delete Property');
    expect(html).not.toContain('Mark as Sold');
    expect(html).not.toContain('Edit Property');
  });

  it('RentalFinancialsTab in full_agent mode shows Rent & OpEx but strips Bond, SARS Tax, and Post-Tax Cash Flow', () => {
    const displayProp = toManagedDisplayProperty({
      ...sampleManaged,
      mandate: { ...sampleMandate, accessLevel: 'full_agent' },
    });

    const html = renderToStaticMarkup(
      <RentalFinancialsTab
        property={displayProp}
        accessMode="full_agent"
        defaultWaterfallExpanded
        calculatedCashflow={{
          agencyCommissionZAR: 1104,
          netMonthlyCashflowZAR: 6796,
          totalGrossIncomeZAR: 12000,
          ancillaryIncomeZAR: 0,
        }}
        taxCalculation={{
          taxRate: 0.27,
          taxRateLabel: '27%',
          sec13Shield: 0,
          annualTaxZAR: 0,
          monthlyTaxZAR: 0,
          taxSavingsZAR: 0,
          postTaxCashflow: 6796,
          yieldPostTax: 0,
        } as any}
        onUpdateProperty={noop}
        onOpenPmtCalculator={noop}
        onOpenNoticeModal={noop}
      />
    );

    expect(html).toContain('Monthly Rent &amp; Operating Costs');
    expect(html).toContain('Body Corporate Levies');
    expect(html).toContain('Municipal Rates &amp; Taxes');
    expect(html).toContain('Total Operating Expenses');
    expect(html).not.toContain('Bank Bond Payment');
    expect(html).not.toContain('Bond Calc');
    expect(html).not.toContain('Est. SARS Tax');
    expect(html).not.toContain('Net Post-Tax Cash Flow');
    expect(html).not.toContain('Notice/Exit');
  });

  it('RentalPaymentsTab in ops_manager mode hides Write Off, Log Payment, and Mark Month as Paid while allowing Statement Viewer', () => {
    const displayProp = toManagedDisplayProperty(sampleManaged);
    const html = renderToStaticMarkup(
      <RentalPaymentsTab
        property={displayProp}
        accessMode="ops_manager"
        onOpenLogPayment={noop}
        onOpenEditPayment={noop}
        onOpenWriteOff={noop}
        onOpenStatementModal={noop}
        onUpdateOpeningBalance={noop}
        onDeletePayment={noop}
        onDeleteWriteOff={noop}
        onMarkMonthPaid={noop}
        onShowToast={noop}
      />
    );

    expect(html).toContain('Billing &amp; Payment Ledger');
    expect(html).not.toContain('Log Payment');
    expect(html).not.toContain('Mark Month as Paid');
    expect(html).not.toContain('Write Off');
    expect(html).toContain('Statement Viewer');
    expect(html).toContain('Recording payments requires Full Managing Agent access.');
    expect(html).not.toContain('Add Payment');
  });

  it('ManagedRentalSummaryKpis renders operational metrics only with zero owner wealth/bond/tax labels', () => {
    const html = renderToStaticMarkup(<ManagedRentalSummaryKpis properties={[sampleManaged]} />);

    expect(html).toContain('Managed Units');
    expect(html).toContain('Gross Rent Roll');
    expect(html).toContain('Occupancy');
    expect(html).toContain('Total Arrears');
    expect(html).toContain('Open Maintenance');
    expect(html).toContain('50%');
    expect(html).toContain('1 of 2 units occupied');
    expect(html).not.toContain('Market Value');
    expect(html).not.toContain('Bond');
    expect(html).not.toContain('SARS');
  });

  it('DelegatePropertyModal renders active/pending mandates and invite form for owner property', () => {
    const ownerProp = INITIAL_RENTALS[0];
    useManagedRentalsStore.setState({
      ownerMandates: [
        {
          ...sampleMandate,
          id: 'm-active-1',
          propertyId: ownerProp.id,
          managerEmail: 'active.agent@agency.co.za',
          status: 'active',
        },
        {
          ...sampleMandate,
          id: 'm-pending-1',
          propertyId: ownerProp.id,
          managerEmail: 'pending.agent@agency.co.za',
          status: 'pending',
          inviteToken: 'tok-pending-share-1234567890',
        },
      ],
    });

    const html = renderToStaticMarkup(
      <DelegatePropertyModal isOpen property={ownerProp} onClose={noop} />
    );

    expect(html).toContain('Manage Access / Delegate');
    expect(html).toContain('active.agent@agency.co.za');
    expect(html).toContain('pending.agent@agency.co.za');
    expect(html).toContain('Revoke Access');
    expect(html).toContain('Cancel Invite');
    expect(html).toContain('Copy Link');
    expect(html).toContain('WhatsApp');
    expect(html).toContain('Resend Email');
    expect(html).toContain('Send Mandate Invite');
    expect(html).toContain('Operations Manager');
    expect(html).toContain('Full Managing Agent');
  });

  it('DelegatePropertyModal renders in-place role switcher, Amber upgrade guardrail, and pre-fills commission from Agency P&L settings', () => {
    const agencyProp = {
      ...INITIAL_RENTALS[0],
      managementType: 'Agency' as const,
      agencyCommissionPercent: 10,
      agencyVatApplicable: false,
    };

    const prefill = getInitialMandateCommissionDefaults(agencyProp);
    expect(prefill).toEqual({
      commissionPercent: 10,
      vatApplicable: false,
      prefilledFromProperty: true,
    });

    const selfManagedPrefill = getInitialMandateCommissionDefaults({
      ...INITIAL_RENTALS[0],
      managementType: 'Self-Managed',
    });
    expect(selfManagedPrefill).toEqual({
      commissionPercent: 8,
      vatApplicable: true,
      prefilledFromProperty: false,
    });

    useManagedRentalsStore.setState({
      ownerMandates: [
        {
          ...sampleMandate,
          id: 'm-ops-1',
          propertyId: agencyProp.id,
          accessLevel: 'ops_manager',
          status: 'active',
        },
        {
          ...sampleMandate,
          id: 'm-full-1',
          propertyId: agencyProp.id,
          accessLevel: 'full_agent',
          status: 'pending',
          inviteToken: 'tok-full-pending-12345678',
        },
      ],
    });

    const html = renderToStaticMarkup(
      <DelegatePropertyModal
        isOpen
        property={agencyProp}
        onClose={noop}
        initialConfirmUpgradeId="m-ops-1"
      />
    );

    expect(html).toContain('Upgrade to Full Agent');
    expect(html).toContain('Switch to Ops Manager');
    expect(html).toContain('data-testid="confirm-upgrade-banner-m-ops-1"');
    expect(html).toContain('Confirm Upgrade');
    expect(html).toContain(UPGRADE_ROLE_GUARDRAIL_COPY);
    expect(html).toContain('value="10"');
    expect(html).toContain('data-testid="delegate-commission-prefill-note"');
    expect(html).toContain('Pre-filled from your property');
  });

  it('RentalFormModal renders Managing Agency & Fee (P&L) heading and delegation helper caption', () => {
    const html = renderToStaticMarkup(
      <RentalFormModal isOpen editingProperty={INITIAL_RENTALS[0]} onClose={noop} onSave={noop} />
    );

    expect(html).toContain('Managing Agency &amp; Fee (P&amp;L)');
    expect(html).toContain('Manage Access / Delegate');
  });
});
