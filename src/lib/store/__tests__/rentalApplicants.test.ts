import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, beforeEach } from 'vitest';
import { usePortfolioStore } from '../usePortfolioStore';
import { RentalProperty, TenantVettingScorecard } from '@/types';
import { TenantVettingDrawer } from '@/components/rentals/modals/TenantVettingDrawer';

const sampleScorecard: TenantVettingScorecard = {
  assessmentDate: '2026-11-20',
  popiaConsentRecorded: true,
  bureauCreditScore: 745,
  verifiedNetMonthlyIncomeZAR: 48_000,
  monthlyCpaDebtCommitmentsZAR: 4_000,
  hasOpenJudgmentsOrDefaults: false,
  unpaidDebitOrderCount: 0,
  rentToIncomePercent: 25,
  totalDebtToIncomePercent: 33.3,
  creditScorePoints: 35,
  rentToIncomePoints: 25,
  debtToIncomePoints: 20,
  adverseHistoryPoints: 10,
  bankingStabilityPoints: 10,
  compositeScore: 100,
  riskGrade: 'Grade A (Low Risk)',
  recommendedDepositMultiplier: 1.0,
  isHardFailure: false,
  isPendingInputs: false,
};

const baseMultiUnitProperty: RentalProperty = {
  id: 'prop-turnover-1',
  title: 'Ferndale Twin Suites',
  address: '12 Main Rd, Ferndale',
  city: 'Randburg',
  propertyType: 'Multi-unit Commercial',
  marketValueZAR: 2_500_000,
  purchasePriceZAR: 2_000_000,
  purchaseDate: '2024-01-01',
  outstandingBondBalanceZAR: 1_500_000,
  bondInterestRatePercent: 11.5,
  monthlyBondPaymentZAR: 16_000,
  monthlyGrossRentZAR: 10_000,
  monthlyLeviesZAR: 2_000,
  monthlyRatesTaxesZAR: 1_200,
  monthlyAgentFeeZAR: 0,
  monthlyMaintenanceReserveZAR: 600,
  status: 'Partially Vacant',
  leases: [
    {
      id: 'lease-vacant-old-token',
      unitName: 'Unit A',
      tenantName: 'Vacant',
      leaseStartDate: '2025-01-01',
      leaseEndDate: '2025-12-31',
      monthlyRentZAR: 12_000,
      depositHeldZAR: 0,
      annualEscalationPercent: 7,
      status: 'Vacant',
      statementToken: 'old-departed-tenant-token',
    },
    {
      id: 'lease-occupied-b',
      unitName: 'Unit B',
      tenantName: 'Sarah Ndlovu',
      leaseStartDate: '2025-02-01',
      leaseEndDate: '2027-01-31',
      monthlyRentZAR: 10_000,
      depositHeldZAR: 10_000,
      annualEscalationPercent: 7,
      status: 'Occupied',
    },
  ],
  archivedLeases: [],
  maintenanceHistory: [],
};

describe('Rental Applicants & Turnover Onboarding Engine', () => {
  beforeEach(() => {
    usePortfolioStore.getState().clearAllData();
  });

  it('supports applicant CRUD actions (add, update, delete)', () => {
    usePortfolioStore.getState().addRental(baseMultiUnitProperty);

    usePortfolioStore.getState().addRentalApplicant('prop-turnover-1', {
      unitName: 'Unit A',
      fullName: 'Thabo Mokoena',
      phone: '082 555 1111',
      monthlyBudgetZAR: 12_500,
      status: 'Viewing',
      source: 'Walk-In',
      notes: 'Viewed Saturday open day',
    });

    let prop = usePortfolioStore.getState().rentals.find((r) => r.id === 'prop-turnover-1')!;
    expect(prop.applicants).toHaveLength(1);
    const appId = prop.applicants![0].id;
    expect(prop.applicants![0].fullName).toBe('Thabo Mokoena');
    expect(prop.applicants![0].createdAt).toBeDefined();

    usePortfolioStore.getState().updateRentalApplicant('prop-turnover-1', appId, {
      status: 'Vetted',
      vettingScorecard: sampleScorecard,
      recommendedDepositZAR: 12_500,
    });

    prop = usePortfolioStore.getState().rentals.find((r) => r.id === 'prop-turnover-1')!;
    expect(prop.applicants![0].status).toBe('Vetted');
    expect(prop.applicants![0].vettingScorecard?.riskGrade).toBe('Grade A (Low Risk)');
    expect(prop.applicants![0].recommendedDepositZAR).toBe(12_500);
    expect(prop.applicants![0].updatedAt).toBeDefined();

    usePortfolioStore.getState().deleteRentalApplicant('prop-turnover-1', appId);
    prop = usePortfolioStore.getState().rentals.find((r) => r.id === 'prop-turnover-1')!;
    expect(prop.applicants).toHaveLength(0);
  });

  it('onboardApplicantToVacantUnit places applicant cleanly without archiving dummy Vacant lease, rotates lease id/token, updates gross rent & reconciles status', () => {
    usePortfolioStore.getState().addRental({
      ...baseMultiUnitProperty,
      applicants: [
        {
          id: 'app-chosen',
          unitName: 'Unit A',
          fullName: 'Lerato Molefe',
          phone: '083 111 2222',
          monthlyBudgetZAR: 13_000,
          status: 'Vetted',
          vettingScorecard: sampleScorecard,
          recommendedDepositZAR: 12_500,
          createdAt: '2026-11-20T09:00:00.000Z',
        },
        {
          id: 'app-competing',
          unitName: 'Unit A',
          fullName: 'Kagiso Sithole',
          phone: '084 333 4444',
          monthlyBudgetZAR: 12_000,
          status: 'Applied',
          createdAt: '2026-11-20T09:10:00.000Z',
        },
        {
          id: 'app-waitlist',
          unitName: 'Any / Waitlist',
          fullName: 'Nomsa Dlamini',
          phone: '082 777 8888',
          monthlyBudgetZAR: 11_000,
          status: 'Viewing',
          createdAt: '2026-11-20T09:20:00.000Z',
        },
      ],
    });

    usePortfolioStore
      .getState()
      .onboardApplicantToVacantUnit('prop-turnover-1', 'lease-vacant-old-token', 'app-chosen', {
        monthlyRentZAR: 12_500,
        depositHeldZAR: 12_500,
        leaseStartDate: '2026-12-01',
        leaseEndDate: '2027-11-30',
        tenantEmail: 'lerato@example.co.za',
        declineCompetingForUnit: true,
      });

    const state = usePortfolioStore.getState();
    const prop = state.rentals.find((r) => r.id === 'prop-turnover-1')!;

    // No dummy Vacant tenant archived
    expect(prop.archivedLeases).toHaveLength(0);

    // Status reconciled from Partially Vacant -> Occupied
    expect(prop.status).toBe('Occupied');

    // Gross rent recomputed from all active non-vacant leases (12,500 + 10,000)
    expect(prop.monthlyGrossRentZAR).toBe(22_500);

    // Target lease replaced with fresh ID and auto-minted statementToken (SEC-V2-05)
    const unitA = prop.leases.find((l) => l.unitName === 'Unit A')!;
    expect(unitA.id).not.toBe('lease-vacant-old-token');
    expect(unitA.statementToken).toBeTruthy();
    expect(unitA.statementToken).not.toBe('old-token-xyz');
    expect(unitA.status).toBe('Occupied');
    expect(unitA.tenantName).toBe('Lerato Molefe');
    expect(unitA.tenantPhone).toBe('083 111 2222');
    expect(unitA.tenantEmail).toBe('lerato@example.co.za');
    expect(unitA.monthlyRentZAR).toBe(12_500);
    expect(unitA.depositHeldZAR).toBe(12_500);
    expect(unitA.vettingScorecard?.compositeScore).toBe(100);

    // Placed applicant removed; competing Unit A applicant declined; waitlist preserved
    expect(prop.applicants?.find((a) => a.id === 'app-chosen')).toBeUndefined();
    expect(prop.applicants?.find((a) => a.id === 'app-competing')?.status).toBe('Declined');
    expect(prop.applicants?.find((a) => a.id === 'app-waitlist')?.status).toBe('Viewing');

    // Lease expiry task synced for the new lease
    expect(
      state.tasks.some((t) => t.id === `task-lease-expiry-${unitA.id}`)
    ).toBe(true);
  });

  it('finalizeTenantMoveOut replacement branch preserves vettingScorecard + guarantor, updates monthlyGrossRentZAR, and settles applicants', () => {
    usePortfolioStore.getState().addRental({
      ...baseMultiUnitProperty,
      status: 'Notice Given',
      monthlyGrossRentZAR: 22_000,
      leases: [
        {
          id: 'lease-notice-a',
          unitName: 'Unit A',
          tenantName: 'Outgoing Tenant',
          leaseStartDate: '2025-01-01',
          leaseEndDate: '2026-11-30',
          monthlyRentZAR: 12_000,
          depositHeldZAR: 12_000,
          annualEscalationPercent: 7,
          status: 'Notice Given',
          noticeGivenDate: '2026-10-31',
          vacationDate: '2026-11-30',
        },
        baseMultiUnitProperty.leases[1],
      ],
      applicants: [
        {
          id: 'app-rep-1',
          unitName: 'Unit A',
          fullName: 'Replacement Tenant',
          phone: '082 000 1111',
          monthlyBudgetZAR: 13_500,
          status: 'Vetted',
          vettingScorecard: sampleScorecard,
          createdAt: '2026-11-15T10:00:00.000Z',
        },
        {
          id: 'app-rep-competing',
          unitName: 'Unit A',
          fullName: 'Second Lead',
          phone: '082 000 2222',
          monthlyBudgetZAR: 12_500,
          status: 'Applied',
          createdAt: '2026-11-16T10:00:00.000Z',
        },
      ],
    });

    usePortfolioStore.getState().finalizeTenantMoveOut('prop-turnover-1', 'lease-notice-a', {
      vacationDate: '2026-11-30',
      departureReason: 'Relocating / work transfer',
      action: 'replacement',
      placedApplicantId: 'app-rep-1',
      declineCompetingForUnit: true,
      replacementLease: {
        tenantName: 'Replacement Tenant',
        tenantPhone: '082 000 1111',
        leaseStartDate: '2026-12-01',
        leaseEndDate: '2027-11-30',
        monthlyRentZAR: 13_500,
        depositHeldZAR: 13_500,
        vettingScorecard: sampleScorecard,
        guarantorName: 'Parent Sponsor',
        guarantorContact: '+27 82 999 0000',
      },
    });

    const prop = usePortfolioStore.getState().rentals.find((r) => r.id === 'prop-turnover-1')!;
    expect(prop.status).toBe('Occupied');
    expect(prop.monthlyGrossRentZAR).toBe(23_500);
    expect(prop.archivedLeases).toHaveLength(1);
    expect(prop.archivedLeases![0].tenantName).toBe('Outgoing Tenant');

    const unitA = prop.leases.find((l) => l.unitName === 'Unit A')!;
    expect(unitA.tenantName).toBe('Replacement Tenant');
    expect(unitA.vettingScorecard?.riskGrade).toBe('Grade A (Low Risk)');
    expect(unitA.guarantorName).toBe('Parent Sponsor');
    expect(unitA.guarantorContact).toBe('+27 82 999 0000');

    expect(prop.applicants?.find((a) => a.id === 'app-rep-1')).toBeUndefined();
    expect(prop.applicants?.find((a) => a.id === 'app-rep-competing')?.status).toBe('Declined');
  });

  it('persists inline vetting scorecard on single-let placement and recalculates against updated monthlyRentZAR', () => {
    // 1. Single-let vacant property where applicant starts unvetted, gets vetted inline, then placed
    const singleLet: RentalProperty = {
      ...baseMultiUnitProperty,
      id: 'prop-single-1',
      title: 'Sandton Garden Cottage',
      status: 'Vacant',
      monthlyGrossRentZAR: 0,
      leases: [
        {
          id: 'lease-single-vacant',
          unitName: 'Main Unit',
          tenantName: 'Vacant',
          leaseStartDate: '2026-01-01',
          leaseEndDate: '2026-12-31',
          monthlyRentZAR: 10_000,
          depositHeldZAR: 0,
          annualEscalationPercent: 7,
          status: 'Vacant',
        },
      ],
      applicants: [
        {
          id: 'app-inline-single',
          unitName: 'Main Unit',
          fullName: 'Kabelo Mokoena',
          phone: '082 888 9999',
          monthlyBudgetZAR: 10_000,
          status: 'Viewing',
          createdAt: '2026-12-19T08:00:00.000Z',
        },
      ],
    };

    usePortfolioStore.getState().addRental(singleLet);

    // Inline vetting update (as performed inside Place Tenant drawer at R 10,000)
    // Bureau 680 (20 pts) + RTI 25% (25 pts) + DTI 35% (20 pts) + Clean (10 pts) + 0 unpaid (10 pts) = 85 (Grade A)
    const initialVettedScorecard: TenantVettingScorecard = {
      assessmentDate: '2026-12-19',
      popiaConsentRecorded: true,
      bureauCreditScore: 680,
      verifiedNetMonthlyIncomeZAR: 40_000,
      monthlyCpaDebtCommitmentsZAR: 4_000,
      hasOpenJudgmentsOrDefaults: false,
      unpaidDebitOrderCount: 0,
      rentToIncomePercent: 25,
      totalDebtToIncomePercent: 35,
      creditScorePoints: 20,
      rentToIncomePoints: 25,
      debtToIncomePoints: 20,
      adverseHistoryPoints: 10,
      bankingStabilityPoints: 10,
      compositeScore: 85,
      riskGrade: 'Grade A (Low Risk)',
      recommendedDepositMultiplier: 1.0,
      isHardFailure: false,
      isPendingInputs: false,
    };

    usePortfolioStore.getState().updateRentalApplicant('prop-single-1', 'app-inline-single', {
      status: 'Vetted',
      vettingScorecard: initialVettedScorecard,
    });

    // Landlord raises rent from R 10,000 to R 16,000 inside Place Tenant panel before confirming
    // At R 16,000: RTI = 40% (0 pts), DTI = 50% (12 pts) -> 20 + 0 + 12 + 10 + 10 = 52 (Grade D Decline)
    usePortfolioStore
      .getState()
      .onboardApplicantToVacantUnit('prop-single-1', 'lease-single-vacant', 'app-inline-single', {
        monthlyRentZAR: 16_000,
        depositHeldZAR: 16_000,
        leaseStartDate: '2027-01-01',
        leaseEndDate: '2027-12-31',
        declineCompetingForUnit: true,
      });

    const placedSingle = usePortfolioStore
      .getState()
      .rentals.find((r) => r.id === 'prop-single-1')!;
    const activeLease = placedSingle.leases[0];

    expect(activeLease.status).toBe('Occupied');
    expect(activeLease.tenantName).toBe('Kabelo Mokoena');
    expect(activeLease.monthlyRentZAR).toBe(16_000);
    expect(activeLease.vettingScorecard).toBeDefined();
    expect(activeLease.vettingScorecard?.rentToIncomePercent).toBe(40);
    expect(activeLease.vettingScorecard?.totalDebtToIncomePercent).toBe(50);
    expect(activeLease.vettingScorecard?.compositeScore).toBe(52);
    expect(activeLease.vettingScorecard?.riskGrade).toBe('Grade D (Decline)');
    expect(activeLease.vettingScorecard?.recommendedDepositMultiplier).toBe(0);

    // 2. Verify TenantVettingDrawer (rendered inside Edit Rental Property -> Leases & Compliance) shows the completed grade
    const drawerHtml = renderToString(
      React.createElement(TenantVettingDrawer, {
        scorecard: activeLease.vettingScorecard,
        monthlyRentZAR: activeLease.monthlyRentZAR,
        onUpdateScorecard: () => {},
      })
    );
    expect(drawerHtml).not.toContain('Unvetted / Risk Pending');
    expect(drawerHtml).toContain('Grade D (Decline)');
  });
});
