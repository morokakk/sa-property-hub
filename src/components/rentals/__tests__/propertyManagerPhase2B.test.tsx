import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RentalCard } from '../RentalCard';
import { RentalPaymentsTab } from '../RentalPaymentsTab';
import { MaintenanceModal } from '../modals/MaintenanceModal';
import MeterReadingsModal from '../MeterReadingsModal';
import { NotifyOwnerModal } from '@/components/mandates/NotifyOwnerModal';
import { OwnerMandateActivityDrawer } from '@/components/mandates/OwnerMandateActivityDrawer';
import { toManagedDisplayProperty } from '@/lib/mandates/toManagedDisplayProperty';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useCloudSyncStore } from '@/hooks/useAutoCloudSync';
import RentalPortfolioPage from '@/app/rentals/page';
import type { ManagedRentalProperty, MandateNotificationItem, PropertyMandate } from '@/types/mandates';

const mockCreateOwnerEscalation = vi.fn();
const mockManagerLogMaintenance = vi.fn();
const mockManagerLogMeterReading = vi.fn();
const mockManagerRecordPayment = vi.fn();
const mockListOwnerMandateActivity = vi.fn();
const mockMarkMandateNotificationsRead = vi.fn();

vi.mock('@/app/actions/managedPropertyWrites', () => ({
  createOwnerEscalation: (...args: any[]) => mockCreateOwnerEscalation(...args),
  managerLogMaintenance: (...args: any[]) => mockManagerLogMaintenance(...args),
  managerLogMeterReading: (...args: any[]) => mockManagerLogMeterReading(...args),
  managerRecordPayment: (...args: any[]) => mockManagerRecordPayment(...args),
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

vi.mock('@/app/actions/commissionInvoices', () => ({
  createCommissionInvoice: vi.fn(),
  listCommissionInvoices: vi.fn().mockResolvedValue({ success: true, invoices: [] }),
  updateCommissionInvoiceStatus: vi.fn(),
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'tok-phase2b' } },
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

const baseMandate: PropertyMandate = {
  id: 'mandate-2b-1',
  ownerUserId: 'owner-2b',
  propertyId: 'prop-managed-2b',
  managerUserId: 'mgr-2b',
  managerEmail: 'manager@agency.co.za',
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
  id: 'prop-managed-2b',
  title: 'Sandton Gate 402',
  address: '402 Rivonia Rd',
  city: 'Sandton',
  propertyType: 'Sectional Title Apartment',
  numberOfUnits: 1,
  floorAreaSqm: 84,
  leases: [
    {
      id: 'lease-2b-1',
      unitName: 'Unit 402',
      tenantName: 'Thabo Mokoena',
      tenantPhone: '+27 82 444 5555',
      tenantEmail: 'thabo@example.co.za',
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2027-01-01',
      monthlyRentZAR: 15000,
      depositHeldZAR: 15000,
      annualEscalationPercent: 7,
      status: 'Occupied',
    },
  ],
  archivedLeases: [],
  applicants: [],
  managementType: 'Agency',
  agencyName: 'Prime Prop',
  monthlyGrossRentZAR: 15000,
  paymentRecords: [
    {
      id: 'pay-mgr-1',
      propertyId: 'prop-managed-2b',
      leaseId: 'lease-2b-1',
      periodMonth: '2026-12',
      paymentDate: '2026-12-02',
      amountReceivedZAR: 10000,
      paymentMethod: 'EFT',
      reference: 'DEC-PARTIAL',
      createdAt: '2026-12-02T09:00:00Z',
      loggedByRole: 'manager',
      loggedByEmail: 'manager@agency.co.za',
    },
  ],
  arrearsWriteOffs: [],
  arrearsOpeningBalanceZAR: 0,
  unpaidUtilityArrearsZAR: 0,
  maintenanceHistory: [
    {
      id: 'maint-mgr-1',
      dateLogged: '2026-12-10',
      category: 'Plumbing',
      issueDescription: 'Replaced kitchen mixer valve',
      costZAR: 850,
      status: 'Open',
      contractorName: 'Jozi Plumbers',
      loggedByRole: 'manager',
      loggedByEmail: 'manager@agency.co.za',
    },
  ],
  status: 'Occupied',
  utilityStatements: [],
  meterReadings: [
    {
      id: 'meter-mgr-1',
      date: '2026-12-05',
      utilityType: 'electricity',
      readingValue: 4120,
      source: 'manual',
      createdAt: '2026-12-05T10:00:00Z',
      loggedByRole: 'manager',
      loggedByEmail: 'manager@agency.co.za',
    },
  ],
  meterRegistry: [],
  mandate: baseMandate,
  statementIssuerProfile: {
    collectionModel: 'owner_direct',
    entityName: 'Mokoena Property Holdings',
    attributionLabel: 'Managed by Prime Prop on behalf of Mokoena Property Holdings',
  },
};

const sampleEscalation: MandateNotificationItem = {
  id: 'alert-2b-1',
  mandateId: 'mandate-2b-1',
  propertyId: 'prop-managed-2b',
  actorUserId: 'mgr-2b',
  kind: 'owner_alert',
  category: 'maintenance_approval',
  title: 'Geyser replacement quote approval',
  body: '150L Kwikot geyser burst in ceiling. Quote attached via WhatsApp.',
  status: 'open',
  estimatedCostZAR: 11500,
  managerEmail: 'manager@agency.co.za',
  createdAt: '2026-12-15T10:30:00Z',
};

const sampleAuditItem: MandateNotificationItem = {
  id: 'audit-2b-1',
  mandateId: 'mandate-2b-1',
  propertyId: 'prop-managed-2b',
  actorUserId: 'mgr-2b',
  kind: 'audit',
  category: 'manager_meter_logged',
  title: 'Logged electricity meter reading (4120 kWh)',
  body: null,
  status: 'open',
  estimatedCostZAR: null,
  managerEmail: 'manager@agency.co.za',
  createdAt: '2026-12-14T08:15:00Z',
};

const noop = () => {};

describe('Property Manager Phase 2B — Scoped Writes, Escalations & Owner Activity Inbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useManagedRentalsStore.getState().resetManagedPortfolio();
    useCloudSyncStore.setState({ isAuthenticated: false });
    mockListOwnerMandateActivity.mockResolvedValue({
      success: true,
      items: [sampleEscalation, sampleAuditItem],
    });
    mockMarkMandateNotificationsRead.mockResolvedValue({
      success: true,
      updatedCount: 1,
    });
  });

  it('ops_manager renders maintenance, meter, Notify Owner & Statement Viewer while blocking payment recording', () => {
    const displayProp = toManagedDisplayProperty(sampleManagedProp);

    // 1. Payments tab blocks payment recording for ops_manager and renders Slate note + manager attribution badge
    const paymentsHtml = renderToStaticMarkup(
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
    expect(paymentsHtml).not.toContain(`data-testid="log-payment-btn-${displayProp.id}"`);
    expect(paymentsHtml).not.toContain(`data-testid="mark-month-paid-btn-${displayProp.id}"`);
    expect(paymentsHtml).not.toContain('Write Off');
    expect(paymentsHtml).toContain('data-testid="ops-manager-payment-note"');
    expect(paymentsHtml).toContain('Recording payments requires Full Managing Agent access.');
    expect(paymentsHtml).toContain('Statement Viewer');
    expect(paymentsHtml).toContain('data-testid="payment-manager-badge-pay-mgr-1"');
    expect(paymentsHtml).toContain('Logged by Manager');

    // 2. MaintenanceModal in ops_manager mode allows logging new ticket but hides Mark Resolved, Delete & Sync Cloud
    const maintHtml = renderToStaticMarkup(
      <MaintenanceModal
        isOpen
        property={displayProp}
        accessMode="ops_manager"
        onClose={noop}
      />
    );
    expect(maintHtml).toContain('Log Maintenance');
    expect(maintHtml).toContain('data-testid="maintenance-manager-badge-maint-mgr-1"');
    expect(maintHtml).not.toContain('Mark Resolved');
    expect(maintHtml).not.toContain('Delete work order');
    expect(maintHtml).not.toContain('Sync Cloud');

    // 3. MeterReadingsModal in ops_manager mode allows adding reading but hides Dispute toggle, Registry & Delete
    const meterHtml = renderToStaticMarkup(
      <MeterReadingsModal
        propertyId={displayProp.id}
        propertyOverride={displayProp}
        accessMode="ops_manager"
        isOpen
        onClose={noop}
      />
    );
    expect(meterHtml).toContain('Save Reading to Ledger');
    expect(meterHtml).toContain('data-testid="meter-manager-badge-meter-mgr-1"');
    expect(meterHtml).not.toContain('Flag as Municipal Reading Dispute');
    expect(meterHtml).not.toContain('Delete meter reading');

    // 4. NotifyOwnerModal renders segmented New Alert | Sent Alerts tabs and clean tab views
    const notifyNewTabHtml = renderToStaticMarkup(
      <NotifyOwnerModal isOpen property={sampleManagedProp} onClose={noop} onSuccess={noop} />
    );
    expect(notifyNewTabHtml).toContain('data-testid="notify-owner-modal"');
    expect(notifyNewTabHtml).toContain('data-testid="notify-owner-tab-new"');
    expect(notifyNewTabHtml).toContain('data-testid="notify-owner-tab-sent"');
    expect(notifyNewTabHtml).toContain('New Alert');
    expect(notifyNewTabHtml).toContain('Sent Alerts (0)');
    expect(notifyNewTabHtml).toContain('Maintenance Approval');
    expect(notifyNewTabHtml).toContain('Arrears Escalation');
    expect(notifyNewTabHtml).toContain('Lease Renewal');
    expect(notifyNewTabHtml).toContain('Municipal Dispute');
    expect(notifyNewTabHtml).toContain('Send to Owner');
    // Sent alerts list does not peek below the form on the New Alert tab
    expect(notifyNewTabHtml).not.toContain('data-testid="notify-owner-sent-alerts"');

    const notifySentEmptyHtml = renderToStaticMarkup(
      <NotifyOwnerModal
        isOpen
        property={sampleManagedProp}
        onClose={noop}
        onSuccess={noop}
        initialTab="sent"
      />
    );
    expect(notifySentEmptyHtml).toContain('data-testid="notify-owner-sent-alerts"');
    expect(notifySentEmptyHtml).toContain('No alerts sent for this property yet.');
    expect(notifySentEmptyHtml).not.toContain('Send to Owner');

    const notifySentListHtml = renderToStaticMarkup(
      <NotifyOwnerModal
        isOpen
        property={sampleManagedProp}
        onClose={noop}
        onSuccess={noop}
        initialTab="sent"
        initialSentAlerts={[
          sampleEscalation,
          { ...sampleEscalation, id: 'alert-2b-ack', title: 'Lease renewal proposal', status: 'acknowledged' },
        ]}
      />
    );
    expect(notifySentListHtml).toContain('Sent Alerts (2)');
    expect(notifySentListHtml).toContain('Awaiting Owner');
    expect(notifySentListHtml).toContain('Acknowledged');
    expect(notifySentListHtml).toContain('Lease renewal proposal');
    expect(notifySentListHtml).toContain('150L Kwikot geyser burst in ceiling');
  });

  it('full_agent enables payment recording while keeping write-offs/edit/delete owner-only and isolating store state', () => {
    const fullAgentProp: ManagedRentalProperty = {
      ...sampleManagedProp,
      mandate: { ...baseMandate, accessLevel: 'full_agent' },
    };
    useManagedRentalsStore.setState({ managedRentals: [fullAgentProp] });

    const displayProp = toManagedDisplayProperty(fullAgentProp);
    const paymentsHtml = renderToStaticMarkup(
      <RentalPaymentsTab
        property={displayProp}
        accessMode="full_agent"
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

    expect(paymentsHtml).toContain(`data-testid="log-payment-btn-${displayProp.id}"`);
    expect(paymentsHtml).not.toContain('data-testid="ops-manager-payment-note"');
    expect(paymentsHtml).not.toContain('Write Off');
    expect(paymentsHtml).not.toContain('Edit payment');
    expect(paymentsHtml).not.toContain('Delete payment');

    // Optimistic updaters mutate useManagedRentalsStore only, never touching usePortfolioStore
    const ownerRentalsBefore = usePortfolioStore.getState().rentals;

    useManagedRentalsStore.getState().appendManagedMaintenanceLog('prop-managed-2b', {
      id: 'maint-new-2b',
      dateLogged: '2026-12-15',
      category: 'Electrical',
      issueDescription: 'Replaced DB breaker',
      costZAR: 650,
      status: 'Open',
      contractorName: 'Spark Co',
      loggedByRole: 'manager',
    });
    useManagedRentalsStore.getState().appendManagedMeterReading('prop-managed-2b', {
      id: 'meter-new-2b',
      date: '2026-12-15',
      utilityType: 'water',
      readingValue: 322,
      source: 'manual',
      createdAt: '2026-12-15T12:00:00Z',
      loggedByRole: 'manager',
    });
    useManagedRentalsStore.getState().appendManagedPaymentRecord('prop-managed-2b', {
      id: 'pay-new-2b',
      propertyId: 'prop-managed-2b',
      leaseId: 'lease-2b-1',
      periodMonth: '2026-12',
      paymentDate: '2026-12-15',
      amountReceivedZAR: 5000,
      paymentMethod: 'EFT',
      createdAt: '2026-12-15T12:00:00Z',
      loggedByRole: 'manager',
    });

    const updated = useManagedRentalsStore.getState().managedRentals[0];
    expect(updated.maintenanceHistory.some((m) => m.id === 'maint-new-2b')).toBe(true);
    expect(updated.meterReadings.some((m) => m.id === 'meter-new-2b')).toBe(true);
    expect(updated.paymentRecords.some((p) => p.id === 'pay-new-2b')).toBe(true);
    expect(usePortfolioStore.getState().rentals).toBe(ownerRentalsBefore);
  });

  it('Owner activity store fetches activity, tracks unread escalations, acknowledges alerts, and renders drawer cleanly', async () => {
    await useManagedRentalsStore.getState().fetchOwnerActivity('tok-phase2b');

    expect(mockListOwnerMandateActivity).toHaveBeenCalledWith('tok-phase2b');
    expect(useManagedRentalsStore.getState().ownerActivity).toHaveLength(2);
    expect(useManagedRentalsStore.getState().unreadEscalationCount).toBe(1);

    // Drawer renders open escalation details, property title, estimated cost, and Acknowledge button
    const drawerHtml = renderToStaticMarkup(
      <OwnerMandateActivityDrawer
        isOpen
        onClose={noop}
        rentals={[toManagedDisplayProperty(sampleManagedProp)]}
      />
    );
    expect(drawerHtml).toContain('data-testid="owner-activity-drawer"');
    expect(drawerHtml).toContain('Sandton Gate 402');
    expect(drawerHtml).toContain('Geyser replacement quote approval');
    expect(drawerHtml).toContain('data-testid="acknowledge-alert-btn-alert-2b-1"');
    expect(drawerHtml).toContain('Mark All Read');

    // Acknowledge open alert via store action
    const ackRes = await useManagedRentalsStore
      .getState()
      .acknowledgeOwnerAlerts(['alert-2b-1'], 'tok-phase2b');
    expect(ackRes.success).toBe(true);
    expect(mockMarkMandateNotificationsRead).toHaveBeenCalledWith(['alert-2b-1'], 'tok-phase2b');
    expect(useManagedRentalsStore.getState().unreadEscalationCount).toBe(0);
    expect(
      useManagedRentalsStore.getState().ownerActivity.find((i) => i.id === 'alert-2b-1')?.status
    ).toBe('acknowledged');
  });

  it('Local-Only & non-delegated owners see zero Manager Activity toolbar clutter, while delegated owners see unread badge', () => {
    // 1. Local-Only (unauthenticated)
    useCloudSyncStore.setState({ isAuthenticated: false });
    const localHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(localHtml).not.toContain('data-testid="owner-manager-activity-btn"');

    // 2. Signed-in owner with 0 mandates and 0 activity
    useCloudSyncStore.setState({ isAuthenticated: true });
    useManagedRentalsStore.setState({
      ownerMandates: [],
      ownerActivity: [],
      unreadEscalationCount: 0,
    });
    const nonDelegatedHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(nonDelegatedHtml).not.toContain('data-testid="owner-manager-activity-btn"');

    // 3. Signed-in owner with active mandate + 1 open escalation
    useManagedRentalsStore.setState({
      ownerMandates: [baseMandate],
      ownerActivity: [sampleEscalation],
      unreadEscalationCount: 1,
    });
    const delegatedHtml = renderToStaticMarkup(<RentalPortfolioPage />);
    expect(delegatedHtml).toContain('data-testid="owner-manager-activity-btn"');
    expect(delegatedHtml).toContain('data-testid="owner-activity-unread-badge"');
  });

  it('Managed RentalCard renders interactive Maintenance, Meters, Statements, and Notify Owner buttons', () => {
    const displayProp = toManagedDisplayProperty(sampleManagedProp);
    const html = renderToStaticMarkup(
      <RentalCard
        property={displayProp}
        accessMode="ops_manager"
        mandateMeta={{ expiresAt: baseMandate.expiresAt, ownerLabel: 'Mokoena Property Holdings' }}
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

    expect(html).toContain(`data-testid="managed-maintenance-btn-${displayProp.id}"`);
    expect(html).toContain(`data-testid="managed-meters-btn-${displayProp.id}"`);
    expect(html).toContain(`data-testid="managed-statements-btn-${displayProp.id}"`);
    expect(html).toContain(`data-testid="notify-owner-btn-${displayProp.id}"`);
    expect(html).toContain('Notify Owner');
  });
});
