import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  RentalApplicantsModal,
  evaluateBudgetMatch,
  countOpenUnitsWithinBudget,
} from '../modals/RentalApplicantsModal';
import { TenantVettingDrawer } from '../modals/TenantVettingDrawer';
import RentalCard from '../RentalCard';
import { RentalProperty, TenantVettingScorecard } from '@/types';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { calculateTenantVetting } from '@/lib/calculations/vettingEngine';

const makeScorecard = (
  monthlyRentZAR: number,
  overrides: Partial<{
    bureauCreditScore: number;
    verifiedNetMonthlyIncomeZAR: number;
    monthlyCpaDebtCommitmentsZAR: number;
    hasOpenJudgmentsOrDefaults: boolean;
    unpaidDebitOrderCount: number;
    popiaConsentRecorded: boolean;
  }> = {}
): TenantVettingScorecard => {
  const inputs = {
    assessmentDate: '2026-12-19',
    popiaConsentRecorded: overrides.popiaConsentRecorded ?? true,
    bureauCreditScore: overrides.bureauCreditScore ?? 750,
    verifiedNetMonthlyIncomeZAR: overrides.verifiedNetMonthlyIncomeZAR ?? 40_000,
    monthlyCpaDebtCommitmentsZAR: overrides.monthlyCpaDebtCommitmentsZAR ?? 2_000,
    hasOpenJudgmentsOrDefaults: overrides.hasOpenJudgmentsOrDefaults ?? false,
    unpaidDebitOrderCount: overrides.unpaidDebitOrderCount ?? 0,
  };
  return { ...inputs, ...calculateTenantVetting(monthlyRentZAR, inputs) };
};

const makeProperty = (overrides: Partial<RentalProperty> = {}): RentalProperty => ({
  id: 'prop-ui-1',
  title: 'Morningside Courtyard',
  address: '22 West Rd',
  city: 'Sandton',
  propertyType: 'Sectional Title Apartment',
  marketValueZAR: 1_800_000,
  purchasePriceZAR: 1_500_000,
  purchaseDate: '2024-01-01',
  outstandingBondBalanceZAR: 1_000_000,
  bondInterestRatePercent: 11.5,
  monthlyBondPaymentZAR: 10_500,
  monthlyGrossRentZAR: 15_000,
  monthlyLeviesZAR: 2_000,
  monthlyRatesTaxesZAR: 1_200,
  monthlyAgentFeeZAR: 0,
  monthlyMaintenanceReserveZAR: 600,
  status: 'Vacant',
  leases: [
    {
      id: 'lease-u1',
      unitName: 'Unit 1',
      tenantName: 'Vacant',
      leaseStartDate: '2025-01-01',
      leaseEndDate: '2025-12-31',
      monthlyRentZAR: 8_000,
      depositHeldZAR: 0,
      annualEscalationPercent: 7,
      status: 'Vacant',
    },
    {
      id: 'lease-u2',
      unitName: 'Unit 2',
      tenantName: 'Notice Tenant',
      leaseStartDate: '2025-01-01',
      leaseEndDate: '2026-12-31',
      monthlyRentZAR: 10_000,
      depositHeldZAR: 10_000,
      annualEscalationPercent: 7,
      status: 'Notice Given',
      vacationDate: '2026-11-30',
      noticeReason: 'Relocating',
    },
  ],
  applicants: [
    {
      id: 'app-ui-1',
      unitName: 'Unit 1',
      fullName: 'Thabo Mokoena',
      phone: '082 555 1234',
      monthlyBudgetZAR: 8_200,
      status: 'Viewing',
      source: 'Walk-In',
      createdAt: '2026-11-20T09:00:00Z',
    },
    {
      id: 'app-ui-2',
      unitName: 'Unit 2',
      fullName: 'Sarah Khumalo',
      phone: '083 444 9876',
      monthlyBudgetZAR: 9_800,
      status: 'Vetted',
      source: 'WhatsApp',
      recommendedDepositZAR: 10_000,
      createdAt: '2026-11-20T09:30:00Z',
    },
  ],
  maintenanceHistory: [],
  ...overrides,
});

const baseCardCallbacks = {
  forecastView: 'wealth-only' as const,
  onForecastViewChange: vi.fn(),
  onOpenEdit: vi.fn(),
  onOpenExit: vi.fn(),
  onOpenRefinance: vi.fn(),
  onOpenAuditHistory: vi.fn(),
  onOpenMaintenance: vi.fn(),
  onOpenMeterModal: vi.fn(),
  onOpenStatementModal: vi.fn(),
  onOpenPmtCalculator: vi.fn(),
  onOpenNoticeModal: vi.fn(),
  onOpenApplicantsModal: vi.fn(),
  onOpenLogPayment: vi.fn(),
  onOpenEditPayment: vi.fn(),
  onOpenWriteOff: vi.fn(),
  onUpdateOpeningBalance: vi.fn(),
  onDeletePayment: vi.fn(),
  onDeleteWriteOff: vi.fn(),
  onMarkMonthPaid: vi.fn(),
  onShowToast: vi.fn(),
  onDeleteProperty: vi.fn(),
  onUpdateProperty: vi.fn(),
};

describe('RentalApplicantsModal, TenantVettingDrawer & RentalCard Turnover UI', () => {
  beforeEach(() => {
    usePortfolioStore.setState({ rentals: [makeProperty()] });
  });

  it('evaluates budget match tiers and open-unit counts accurately', () => {
    expect(evaluateBudgetMatch(10_000, 10_000)).toEqual({
      tier: 'match',
      label: 'Matches Rent',
    });
    expect(evaluateBudgetMatch(9_200, 10_000)).toEqual({
      tier: 'close',
      label: 'Within 10%',
    });
    expect(evaluateBudgetMatch(8_500, 10_000)).toEqual({
      tier: 'below',
      label: 'Below Rent',
    });

    const leases = makeProperty().leases;
    expect(countOpenUnitsWithinBudget(7_500, leases)).toBe(0);
    expect(countOpenUnitsWithinBudget(8_500, leases)).toBe(1);
    expect(countOpenUnitsWithinBudget(10_500, leases)).toBe(2);
  });

  it('renders RentalApplicantsModal with quick capture, filter pills, and contextual promotion actions', () => {
    const prop = makeProperty();
    const html = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={prop}
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(html).toContain('Open-Day Applicants &amp; Waitlist (2)');
    expect(html).toContain('Open-Day Quick Capture');
    expect(html).toContain('All (2)');
    expect(html).toContain('Viewing (1)');
    expect(html).toContain('Vetted (1)');
    expect(html).toContain('Thabo Mokoena');
    expect(html).toContain('Matches Rent');
    expect(html).toContain('Request Docs');
    expect(html).toContain('Place Tenant');
    expect(html).toContain('Sarah Khumalo');
    expect(html).toContain('Send Approval');
    expect(html).toContain('Assign as Replacement');
  });

  it('supports TenantVettingDrawer with defaultExpanded and optional onApplyDeposit', () => {
    const htmlWithoutApply = renderToString(
      <TenantVettingDrawer
        monthlyRentZAR={10_000}
        onUpdateScorecard={vi.fn()}
        defaultExpanded={true}
      />
    );

    expect(htmlWithoutApply).toContain('Mandatory POPIA Consent');
    expect(htmlWithoutApply).not.toContain('Apply Recommended Deposit');

    const htmlWithApply = renderToString(
      <TenantVettingDrawer
        monthlyRentZAR={10_000}
        onUpdateScorecard={vi.fn()}
        onApplyDeposit={vi.fn()}
        defaultExpanded={true}
      />
    );
    expect(htmlWithApply).toContain('Apply Recommended Deposit');
  });

  it('renders contextual turnover & applicant banners on RentalCard across all 4 states without a 5th tab', () => {
    // 1. Notice Given
    const noticeHtml = renderToString(
      <RentalCard
        property={makeProperty({ status: 'Notice Given' })}
        {...baseCardCallbacks}
      />
    ).replace(/<!-- -->/g, '');
    expect(noticeHtml).toContain('Applicants (2)');
    expect(noticeHtml).toContain('Move-Out');

    // 2. Vacant / Partially Vacant (no notice) with 0 applicants -> + Log Lead
    const vacantHtml = renderToString(
      <RentalCard
        property={makeProperty({
          status: 'Partially Vacant',
          applicants: [],
          leases: [
            { ...makeProperty().leases[0], status: 'Vacant' },
            { ...makeProperty().leases[1], status: 'Occupied' },
          ],
        })}
        {...baseCardCallbacks}
      />
    ).replace(/<!-- -->/g, '');
    expect(vacantHtml).toContain('1 of 2 Units Vacant');
    expect(vacantHtml).toContain('Log Lead');
    expect(vacantHtml).not.toContain('+ Log Lead');

    // 3. Occupied with waitlist leads
    const waitlistHtml = renderToString(
      <RentalCard
        property={makeProperty({
          status: 'Occupied',
          leases: [
            { ...makeProperty().leases[0], status: 'Occupied', tenantName: 'A' },
            { ...makeProperty().leases[1], status: 'Occupied', tenantName: 'B' },
          ],
        })}
        {...baseCardCallbacks}
      />
    ).replace(/<!-- -->/g, '');
    expect(waitlistHtml).toContain('2 Waitlist Leads');

    // 4. Occupied with 0 leads -> completely hidden banner
    const cleanOccupiedHtml = renderToString(
      <RentalCard
        property={makeProperty({
          status: 'Occupied',
          applicants: [],
          leases: [
            { ...makeProperty().leases[0], status: 'Occupied', tenantName: 'A' },
            { ...makeProperty().leases[1], status: 'Occupied', tenantName: 'B' },
          ],
        })}
        {...baseCardCallbacks}
      />
    ).replace(/<!-- -->/g, '');
    expect(cleanOccupiedHtml).not.toContain('Waitlist Lead');
    expect(cleanOccupiedHtml).not.toContain('Log Lead');
    expect(cleanOccupiedHtml).not.toContain('Vacant Unit');
  });

  it('shows Amber Unvetted / Risk Pending banner and inline TenantVettingDrawer in Place Tenant flow', () => {
    const prop = makeProperty();
    usePortfolioStore.setState({ rentals: [prop] });

    const htmlClosed = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={prop}
        initialPlacingApplicantId="app-ui-1"
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(htmlClosed).toContain('data-testid="placement-vetting-status"');
    expect(htmlClosed).toContain('data-testid="placement-unvetted-banner"');
    expect(htmlClosed).toContain('Unvetted / Risk Pending');
    expect(htmlClosed).toContain('Run Pre-Lease Vetting');
    expect(htmlClosed).not.toContain('Mandatory POPIA Consent');

    const htmlExpanded = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={prop}
        initialPlacingApplicantId="app-ui-1"
        initialPlacingVettingOpen={true}
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(htmlExpanded).toContain('Hide Scorecard');
    expect(htmlExpanded).toContain('Mandatory POPIA Consent');
  });

  it('renders vetted Grade A/B/C/D badges, Apply Recommended Deposit CTA, and risk warnings in Place Tenant', () => {
    // Grade A with stale recommendedDepositZAR so Apply Recommended Deposit renders
    const gradeAProp = makeProperty({
      applicants: [
        {
          id: 'app-grade-a',
          unitName: 'Unit 1',
          fullName: 'Sipho Nkosi',
          phone: '082 111 2222',
          monthlyBudgetZAR: 9_000,
          status: 'Vetted',
          recommendedDepositZAR: 12_000, // differs from 1.0x * 8,000 = 8,000
          vettingScorecard: makeScorecard(8_000, {
            bureauCreditScore: 760,
            verifiedNetMonthlyIncomeZAR: 40_000,
            monthlyCpaDebtCommitmentsZAR: 2_000,
          }),
          createdAt: '2026-12-19T09:00:00Z',
        },
      ],
    });
    usePortfolioStore.setState({ rentals: [gradeAProp] });
    const gradeAHtml = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={gradeAProp}
        initialPlacingApplicantId="app-grade-a"
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(gradeAHtml).toContain('data-testid="placement-vetting-grade-pill"');
    expect(gradeAHtml).toContain('Grade A');
    expect(gradeAHtml).toContain('100/100');
    expect(gradeAHtml).toContain('Bureau 760');
    expect(gradeAHtml).toContain('1.0×');
    expect(gradeAHtml).toContain('View / Edit Scorecard');
    expect(gradeAHtml).toContain('data-testid="placement-apply-recommended-deposit-btn"');
    expect(gradeAHtml).toContain('Apply Recommended Deposit');
    expect(gradeAHtml).not.toContain('placement-grade-c-warning');
    expect(gradeAHtml).not.toContain('placement-grade-d-warning');

    // Grade B uses Slate (zero blue-)
    // Bureau 680 (20) + RTI 30.8% (18) + DTI 38.5% (20) + Clean (10) + 0 unpaid (10) = 78
    const gradeBScorecard = makeScorecard(8_000, {
      bureauCreditScore: 680,
      verifiedNetMonthlyIncomeZAR: 26_000,
      monthlyCpaDebtCommitmentsZAR: 2_000,
    });
    expect(gradeBScorecard.riskGrade).toBe('Grade B (Moderate Risk)');
    const gradeBProp = makeProperty({
      applicants: [
        {
          id: 'app-grade-b',
          unitName: 'Unit 1',
          fullName: 'Bongiwe Zulu',
          phone: '082 222 3333',
          monthlyBudgetZAR: 9_000,
          status: 'Vetted',
          vettingScorecard: gradeBScorecard,
          createdAt: '2026-12-19T09:00:00Z',
        },
      ],
    });
    usePortfolioStore.setState({ rentals: [gradeBProp] });
    const gradeBHtml = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={gradeBProp}
        initialPlacingApplicantId="app-grade-b"
        initialPlacingVettingOpen={true}
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');
    expect(gradeBHtml).toContain('Grade B');
    expect(gradeBHtml).toContain('bg-slate-100');
    expect(gradeBHtml).not.toContain('blue-');
    expect(gradeBHtml).not.toContain('indigo-');

    // Grade C warning
    const gradeCScorecard = makeScorecard(8_000, {
      bureauCreditScore: 610,
      verifiedNetMonthlyIncomeZAR: 26_000,
      monthlyCpaDebtCommitmentsZAR: 5_000,
      unpaidDebitOrderCount: 1,
    });
    expect(gradeCScorecard.riskGrade).toBe('Grade C (High Risk)');
    const gradeCProp = makeProperty({
      applicants: [
        {
          id: 'app-grade-c',
          unitName: 'Unit 1',
          fullName: 'Dumisani Ndlovu',
          phone: '082 333 4444',
          monthlyBudgetZAR: 8_500,
          status: 'Vetted',
          vettingScorecard: gradeCScorecard,
          createdAt: '2026-12-19T09:00:00Z',
        },
      ],
    });
    usePortfolioStore.setState({ rentals: [gradeCProp] });
    const gradeCHtml = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={gradeCProp}
        initialPlacingApplicantId="app-grade-c"
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');
    expect(gradeCHtml).toContain('data-testid="placement-grade-c-warning"');
    expect(gradeCHtml).toContain('Deed of Suretyship / guarantor recommended');

    // Grade D warning (no Apply Recommended Deposit CTA)
    const gradeDScorecard = makeScorecard(8_000, {
      bureauCreditScore: 480,
      verifiedNetMonthlyIncomeZAR: 30_000,
      hasOpenJudgmentsOrDefaults: true,
    });
    expect(gradeDScorecard.riskGrade).toBe('Grade D (Decline)');
    const gradeDProp = makeProperty({
      applicants: [
        {
          id: 'app-grade-d',
          unitName: 'Unit 1',
          fullName: 'Risk Lead',
          phone: '082 444 5555',
          monthlyBudgetZAR: 8_000,
          status: 'Vetted',
          vettingScorecard: gradeDScorecard,
          createdAt: '2026-12-19T09:00:00Z',
        },
      ],
    });
    usePortfolioStore.setState({ rentals: [gradeDProp] });
    const gradeDHtml = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={gradeDProp}
        initialPlacingApplicantId="app-grade-d"
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');
    expect(gradeDHtml).toContain('data-testid="placement-grade-d-warning"');
    expect(gradeDHtml).toContain('PIE Act underwriting');
    expect(gradeDHtml).not.toContain('data-testid="placement-apply-recommended-deposit-btn"');
  });

  it('keeps TenantVettingDrawer strictly on 4-tone palette (zero indigo- or blue-) across unvetted and Grade B states', () => {
    const unvettedHtml = renderToString(
      <TenantVettingDrawer
        monthlyRentZAR={10_000}
        onUpdateScorecard={vi.fn()}
        onApplyDeposit={vi.fn()}
        defaultExpanded={true}
      />
    );
    expect(unvettedHtml).not.toContain('indigo-');
    expect(unvettedHtml).not.toContain('blue-');
    expect(unvettedHtml).toContain('bg-emerald-600');

    const gradeBHtml = renderToString(
      <TenantVettingDrawer
        scorecard={makeScorecard(10_000, {
          bureauCreditScore: 680,
          verifiedNetMonthlyIncomeZAR: 32_000,
          monthlyCpaDebtCommitmentsZAR: 6_000,
        })}
        monthlyRentZAR={10_000}
        onUpdateScorecard={vi.fn()}
        onApplyDeposit={vi.fn()}
        defaultExpanded={true}
      />
    );
    expect(gradeBHtml).not.toContain('indigo-');
    expect(gradeBHtml).not.toContain('blue-');
  });

  it('preserves owner-only placement boundary in managed full_agent mode', () => {
    const prop = makeProperty();
    const managedHtml = renderToString(
      <RentalApplicantsModal
        isOpen={true}
        property={null}
        propertyOverride={prop}
        accessMode="full_agent"
        initialPlacingApplicantId="app-ui-1"
        onClose={vi.fn()}
        onHandOffToNoticeModal={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(managedHtml).not.toContain('Place Tenant');
    expect(managedHtml).not.toContain('data-testid="placement-vetting-status"');
  });
});
