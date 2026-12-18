import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RentalApplicantsModal } from '../modals/RentalApplicantsModal';
import { RentalCard } from '../RentalCard';
import { OwnerMandateActivityDrawer } from '@/components/mandates/OwnerMandateActivityDrawer';
import { managerUpsertApplicant } from '@/app/actions/managedPropertyWrites';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { toManagedDisplayProperty } from '@/lib/mandates/toManagedDisplayProperty';
import type { RentalApplicant, RentalProperty } from '@/types';
import type { ManagedRentalProperty, MandateNotificationItem, PropertyMandate } from '@/types/mandates';

const mockGetUser = vi.fn();
const mockRpc = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: (...args: any[]) => mockGetUser(...args) },
    rpc: (...args: any[]) => mockRpc(...args),
  }),
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'tok-appl-test' } },
      }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

const baseMandate: PropertyMandate = {
  id: 'mandate-appl-1',
  ownerUserId: 'owner-appl-1',
  propertyId: 'rental-managed-appl-1',
  managerUserId: 'mgr-appl-1',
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

function makeApplicant(overrides: Partial<RentalApplicant> = {}): RentalApplicant {
  return {
    id: 'appl-1',
    unitName: 'Unit 1',
    fullName: 'Sipho Mokoena',
    phone: '082 123 4567',
    monthlyBudgetZAR: 12500,
    status: 'Applied',
    source: 'Walk-In',
    loggedByManager: true,
    loggedByManagerName: 'Kgomotso Properties',
    createdAt: '2026-12-18T10:00:00.000Z',
    ...overrides,
  };
}

function makeManagedProp(overrides: Partial<ManagedRentalProperty> = {}): ManagedRentalProperty {
  return {
    id: 'rental-managed-appl-1',
    title: 'Sandton Corner Flat',
    address: '10 Rivonia Road',
    city: 'Sandton',
    province: 'Gauteng',
    propertyType: 'Sectional Title Apartment',
    status: 'Vacant',
    monthlyGrossRentZAR: 12500,
    leases: [
      {
        id: 'lease-1',
        unitName: 'Unit 1',
        tenantName: '',
        tenantPhone: '',
        leaseStartDate: '',
        leaseEndDate: '',
        monthlyRentZAR: 12500,
        depositHeldZAR: 0,
        annualEscalationPercent: 7,
        status: 'Vacant',
      },
    ],
    archivedLeases: [],
    paymentRecords: [],
    arrearsWriteOffs: [],
    arrearsOpeningBalanceZAR: 0,
    unpaidUtilityArrearsZAR: 0,
    maintenanceHistory: [],
    meterReadings: [],
    meterRegistry: [],
    utilityStatements: [],
    applicants: [makeApplicant()],
    driveVault: {},
    mandate: baseMandate,
    statementIssuerProfile: {
      collectionModel: 'owner_direct',
      entityName: 'Owner Holdings (Pty) Ltd',
      attributionLabel: 'Owner Holdings (Pty) Ltd',
    },
    ...overrides,
  };
}

const noop = () => {};

describe('Owner-Approved Manager Applicant Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'mgr-appl-1', email: 'manager@agency.co.za' } },
      error: null,
    });
    useManagedRentalsStore.getState().resetManagedPortfolio();
  });

  describe('managerUpsertApplicant server action', () => {
    it('rejects unauthenticated requests', async () => {
      const res = await managerUpsertApplicant({
        propertyId: 'rental-managed-appl-1',
        applicant: {
          fullName: 'Sipho',
          phone: '0821234567',
          unitName: 'Unit 1',
          monthlyBudgetZAR: 12000,
          status: 'Viewing',
        },
        accessToken: '',
      });
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/Authentication required/i);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('rejects invalid Placed status before hitting RPC', async () => {
      const res = await managerUpsertApplicant({
        propertyId: 'rental-managed-appl-1',
        applicant: {
          fullName: 'Sipho',
          phone: '0821234567',
          unitName: 'Unit 1',
          monthlyBudgetZAR: 12000,
          status: 'Placed' as any,
        },
        accessToken: 'valid-jwt',
      });
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/Viewing, Applied, Vetted, or Declined/i);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('delegates to manager_upsert_applicant RPC with p_property_id, p_applicant, p_notify_owner', async () => {
      const saved = makeApplicant({ submittedForOwnerApprovalAt: '2026-12-18T12:00:00.000Z' });
      mockRpc.mockResolvedValueOnce({
        data: { applicant: saved, notificationId: 'notif-1' },
        error: null,
      });

      const res = await managerUpsertApplicant({
        propertyId: 'rental-managed-appl-1',
        applicant: {
          id: 'appl-1',
          fullName: 'Sipho Mokoena',
          phone: '082 123 4567',
          unitName: 'Unit 1',
          monthlyBudgetZAR: 12500,
          status: 'Applied',
        },
        notifyOwner: true,
        accessToken: 'valid-jwt',
      });

      expect(mockRpc).toHaveBeenCalledWith('manager_upsert_applicant', {
        p_property_id: 'rental-managed-appl-1',
        p_applicant: expect.objectContaining({
          id: 'appl-1',
          fullName: 'Sipho Mokoena',
          monthlyBudgetZAR: 12500,
          status: 'Applied',
        }),
        p_notify_owner: true,
      });
      expect(res.success).toBe(true);
      expect(res.applicant?.id).toBe('appl-1');
      expect(res.notificationId).toBe('notif-1');
    });

    it('maps unauthorized and already-placed RPC errors cleanly', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Unauthorized: active mandate not found' },
      });
      const unauth = await managerUpsertApplicant({
        propertyId: 'rental-managed-appl-1',
        applicant: {
          fullName: 'Sipho',
          phone: '0821234567',
          unitName: 'Unit 1',
          monthlyBudgetZAR: 12000,
          status: 'Viewing',
        },
        accessToken: 'valid-jwt',
      });
      expect(unauth.success).toBe(false);
      expect(unauth.error).toMatch(/active mandate/i);

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Cannot modify an applicant who has already been placed' },
      });
      const placed = await managerUpsertApplicant({
        propertyId: 'rental-managed-appl-1',
        applicant: {
          id: 'appl-placed',
          fullName: 'Sipho',
          phone: '0821234567',
          unitName: 'Unit 1',
          monthlyBudgetZAR: 12000,
          status: 'Declined',
        },
        accessToken: 'valid-jwt',
      });
      expect(placed.success).toBe(false);
      expect(placed.error).toMatch(/already been placed/i);
    });
  });

  describe('useManagedRentalsStore.upsertManagedApplicant', () => {
    it('prepends and updates applicants in managedRentals without touching usePortfolioStore', () => {
      const ownerRentalsBefore = usePortfolioStore.getState().rentals;
      const managedProp = makeManagedProp({ applicants: [] });
      useManagedRentalsStore.setState({ managedRentals: [managedProp] });

      const first = makeApplicant({ id: 'appl-new-1', status: 'Viewing' });
      useManagedRentalsStore.getState().upsertManagedApplicant(managedProp.id, first);
      expect(useManagedRentalsStore.getState().managedRentals[0].applicants).toHaveLength(1);
      expect(useManagedRentalsStore.getState().managedRentals[0].applicants?.[0].status).toBe('Viewing');

      const updated = makeApplicant({
        id: 'appl-new-1',
        status: 'Vetted',
        submittedForOwnerApprovalAt: '2026-12-18T14:00:00.000Z',
      });
      useManagedRentalsStore.getState().upsertManagedApplicant(managedProp.id, updated);
      expect(useManagedRentalsStore.getState().managedRentals[0].applicants).toHaveLength(1);
      expect(useManagedRentalsStore.getState().managedRentals[0].applicants?.[0].status).toBe('Vetted');
      expect(
        useManagedRentalsStore.getState().managedRentals[0].applicants?.[0].submittedForOwnerApprovalAt
      ).toBe('2026-12-18T14:00:00.000Z');

      // Zero leakage into owner store
      expect(usePortfolioStore.getState().rentals).toBe(ownerRentalsBefore);
    });
  });

  describe('RentalApplicantsModal role gating & attribution badges', () => {
    it.each(['ops_manager', 'full_agent'] as const)(
      'renders managed mode safely for %s and hides owner-only controls',
      (role) => {
        const displayProp = toManagedDisplayProperty(
          makeManagedProp({
            mandate: { ...baseMandate, accessLevel: role },
            applicants: [
              makeApplicant({ id: 'appl-unsubmitted', status: 'Vetted' }),
              makeApplicant({
                id: 'appl-submitted',
                fullName: 'Naledi Khumalo',
                status: 'Vetted',
                submittedForOwnerApprovalAt: '2026-12-18T13:00:00.000Z',
              }),
            ],
          })
        );

        const html = renderToStaticMarkup(
          <RentalApplicantsModal
            isOpen={true}
            property={null}
            propertyOverride={displayProp}
            accessMode={role}
            onManagedUpsertApplicant={async () => ({ success: true })}
            onClose={noop}
            onHandOffToNoticeModal={noop}
          />
        );

        expect(html).toContain('data-testid="managed-applicants-owner-only-notice"');
        expect(html).toContain('Final tenant placement &amp; lease execution is owner-only.');
        expect(html).toContain('data-testid="applicant-logged-by-manager-badge"');
        // Unsubmitted Vetted lead gets Submit button; already-submitted lead gets Sent to Owner pill ONLY
        expect(html.match(/data-testid="submit-applicant-owner-approval-btn"/g)?.length).toBe(1);
        expect(html.match(/data-testid="applicant-sent-to-owner-pill"/g)?.length).toBe(1);
        expect(html).toContain('Sent to Owner');

        // Strictly hidden owner-only controls
        expect(html).not.toContain('Place Tenant');
        expect(html).not.toContain('Assign as Replacement');
        expect(html).not.toContain('Send Approval');
        expect(html).not.toContain('Delete applicant');
      }
    );

    it('renders owner view with Logged by Manager and Manager Recommended badges alongside placement/delete', () => {
      const ownerProp = toManagedDisplayProperty(
        makeManagedProp({
          applicants: [
            makeApplicant({
              id: 'appl-rec',
              status: 'Vetted',
              submittedForOwnerApprovalAt: '2026-12-18T13:00:00.000Z',
            }),
          ],
        })
      ) as RentalProperty;

      const html = renderToStaticMarkup(
        <RentalApplicantsModal
          isOpen={true}
          property={ownerProp}
          accessMode="owner"
          onClose={noop}
          onHandOffToNoticeModal={noop}
        />
      );

      expect(html).not.toContain('data-testid="managed-applicants-owner-only-notice"');
      expect(html).toContain('data-testid="applicant-logged-by-manager-badge"');
      expect(html).toContain('data-testid="owner-manager-recommended-badge"');
      expect(html).toContain('Manager Recommended');
      expect(html).toContain('Place Tenant');
      expect(html).toContain('Delete applicant');
      expect(html).toContain('Send Approval');
    });
  });

  describe('Managed RentalCard & OwnerMandateActivityDrawer', () => {
    it('exposes managed-applicants-btn and turnover Applicants CTA without Move-Out on managed cards', () => {
      const managedNoticeProp = toManagedDisplayProperty(
        makeManagedProp({
          status: 'Occupied',
          leases: [
            {
              id: 'lease-notice-1',
              unitName: 'Unit 1',
              tenantName: 'Current Tenant',
              tenantPhone: '0820000000',
              leaseStartDate: '2026-01-01',
              leaseEndDate: '2026-12-31',
              monthlyRentZAR: 12500,
              depositHeldZAR: 12500,
              annualEscalationPercent: 7,
              status: 'Notice Given',
              vacationDate: '2026-12-31',
            },
          ],
        })
      );

      const html = renderToStaticMarkup(
        <RentalCard
          property={managedNoticeProp}
          accessMode="ops_manager"
          mandateMeta={{
            expiresAt: '2027-12-31',
            ownerLabel: 'Owner Holdings (Pty) Ltd',
            collectionModel: 'owner_direct',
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
          onOpenApplicantsModal={noop}
          onOpenNoticeModal={noop}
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

      expect(html).toContain(`data-testid="managed-applicants-btn-${managedNoticeProp.id}"`);
      expect(html).toContain('Applicants (1)');
      expect(html).not.toContain('>Move-Out<');
    });

    it('renders Applicant Approval badge inside OwnerMandateActivityDrawer', () => {
      const escalationItem: MandateNotificationItem = {
        id: 'notif-appl-1',
        mandateId: 'mandate-appl-1',
        propertyId: 'rental-managed-appl-1',
        actorUserId: 'mgr-appl-1',
        kind: 'owner_alert',
        category: 'applicant_approval',
        title: 'Applicant Ready for Owner Approval — Sipho Mokoena',
        body: 'Unit: Unit 1 • Budget: R 12,500/mo • Status: Vetted',
        status: 'open',
        createdAt: '2026-12-18T14:00:00Z',
      };

      useManagedRentalsStore.setState({
        ownerActivity: [escalationItem],
        unreadEscalationCount: 1,
      });

      const html = renderToStaticMarkup(
        <OwnerMandateActivityDrawer
          isOpen={true}
          onClose={noop}
          rentals={[toManagedDisplayProperty(makeManagedProp())]}
        />
      );

      expect(html).toContain('Applicant Approval');
      expect(html).toContain('Applicant Ready for Owner Approval');
    });
  });
});
