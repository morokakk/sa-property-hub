import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  calculatePropertyArrears,
  calculateTenantStatementTiers,
  getBaseRentForRental,
} from '@/lib/calculations/arrears';
import { calculatePortfolioActualsVsBudgetYtd } from '@/lib/calculations/rentals';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import { RentalProperty } from '@/types';

describe('Rentals Pass 1 — P0 Financial, Data-Loss & POPIA Fixes', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('Bug #1: paying opening arrears allocated forward to next month reduces totalArrearsZAR to R 0 instead of billing unearned future rent', () => {
    const rental: RentalProperty = {
      ...INITIAL_RENTALS[0],
      id: 'rental-future-alloc',
      arrearsOpeningBalanceZAR: 15_000,
      monthlyGrossRentZAR: 16_500,
      utilityStatements: [],
      arrearsWriteOffs: [],
      leases: [
        {
          ...INITIAL_RENTALS[0].leases[0],
          id: 'lease-fa-1',
          leaseStartDate: '2026-04-01',
          leaseEndDate: '2027-03-31',
          monthlyRentZAR: 16_500,
          status: 'Occupied',
          arrearsOpeningBalanceZAR: 15_000,
        },
      ],
      paymentRecords: [
        // April rent paid in full
        {
          id: 'pay-apr',
          propertyId: 'rental-future-alloc',
          leaseId: 'lease-fa-1',
          paymentDate: '2026-04-01',
          periodMonth: '2026-04',
          amountReceivedZAR: 16_500,
          paymentMethod: 'EFT',
          allocations: [{ periodMonth: '2026-04', amountZAR: 16_500 }],
          createdAt: '2026-04-01T08:00:00Z',
        },
        // Opening arrears payment allocated forward to 2026-05 by allocateOldestFirst
        {
          id: 'pay-arrears',
          propertyId: 'rental-future-alloc',
          leaseId: 'lease-fa-1',
          paymentDate: '2026-04-10',
          periodMonth: '2026-05',
          amountReceivedZAR: 15_000,
          paymentMethod: 'EFT',
          allocations: [{ periodMonth: '2026-05', amountZAR: 15_000 }],
          createdAt: '2026-04-10T08:00:00Z',
        },
      ],
    };

    const result = calculatePropertyArrears(rental, '2026-04-15');
    expect(result.totalArrearsZAR).toBe(0);
  });

  it('Bug #2: 100%-vacant property accrues R 0 current-month arrears and getBaseRentForRental includes Notice Given leases', () => {
    const vacantRental: RentalProperty = {
      ...INITIAL_RENTALS[0],
      id: 'rental-all-vacant',
      status: 'Vacant',
      monthlyGrossRentZAR: 16_500,
      utilityStatements: [],
      paymentRecords: [],
      arrearsWriteOffs: [],
      arrearsOpeningBalanceZAR: 0,
      leases: [
        {
          ...INITIAL_RENTALS[0].leases[0],
          id: 'lease-vac-1',
          status: 'Vacant',
          monthlyRentZAR: 16_500,
          arrearsOpeningBalanceZAR: 0,
        },
      ],
    };

    expect(getBaseRentForRental(vacantRental)).toBe(0);
    const arrears = calculatePropertyArrears(vacantRental, '2026-04-15');
    expect(arrears.totalArrearsZAR).toBe(0);

    const noticeRental: RentalProperty = {
      ...vacantRental,
      status: 'Notice Given',
      leases: [{ ...vacantRental.leases[0], status: 'Notice Given' }],
    };
    expect(getBaseRentForRental(noticeRental)).toBe(16_500);
  });

  it('Bug #3: finalizeTenantMoveOut (vacant) rotates id & statementToken, wipes PII, and zeroes rent & agency fee on 100%-vacant properties', () => {
    const prop: RentalProperty = {
      ...INITIAL_RENTALS[0],
      id: 'rental-moveout-popia',
      managementType: 'Agency',
      agencyName: 'Test Agency',
      agencyCommissionPercent: 8,
      agencyVatApplicable: true,
      monthlyGrossRentZAR: 18_000,
      monthlyAgentFeeZAR: 1_656,
      leases: [
        {
          ...INITIAL_RENTALS[0].leases[0],
          id: 'lease-orig-1',
          tenantName: 'Departing Tenant',
          tenantEmail: 'departing@example.co.za',
          tenantPhone: '082 111 2222',
          monthlyRentZAR: 18_000,
          depositHeldZAR: 18_000,
          status: 'Notice Given',
          statementToken: 'tok-orig-123',
          guarantorName: 'Private Guarantor',
          guarantorContact: '083 999 8888',
          deedOfSuretyshipRef: 'DOS-999',
          arrearsOpeningBalanceZAR: 4_500,
          unpaidUtilityArrearsZAR: 1_200,
        },
      ],
    };

    usePortfolioStore.getState().addRental(prop);
    usePortfolioStore.getState().finalizeTenantMoveOut('rental-moveout-popia', 'lease-orig-1', {
      action: 'vacant',
      vacationDate: '2026-11-30',
      departureReason: 'Lease expired / non-renewal',
    });

    const updated = usePortfolioStore.getState().rentals.find((r) => r.id === 'rental-moveout-popia')!;
    const vacantLease = updated.leases[0];

    expect(vacantLease.status).toBe('Vacant');
    expect(vacantLease.id).not.toBe('lease-orig-1');
    expect(vacantLease.statementToken).toBeTruthy();
    expect(vacantLease.statementToken).not.toBe('tok-orig-123');
    expect(vacantLease.tenantName).toBe('Vacant');
    expect(vacantLease.tenantEmail).toBeUndefined();
    expect(vacantLease.tenantPhone).toBeUndefined();
    expect(vacantLease.guarantorName).toBeUndefined();
    expect(vacantLease.guarantorContact).toBeUndefined();
    expect(vacantLease.deedOfSuretyshipRef).toBeUndefined();
    expect(vacantLease.arrearsOpeningBalanceZAR).toBeUndefined();
    expect(vacantLease.unpaidUtilityArrearsZAR).toBeUndefined();
    expect(updated.monthlyGrossRentZAR).toBe(0);
    expect(updated.monthlyAgentFeeZAR).toBe(0);

    // Archived record preserves original lease id & token
    expect(updated.archivedLeases?.[0]?.id).toBe('lease-orig-1');
    expect(updated.archivedLeases?.[0]?.statementToken).toBe('tok-orig-123');
  });

  it('Bug #5: calculateTenantStatementTiers in Consolidated mode aggregates opening balance and prior payments across ALL units', () => {
    const multiUnit: RentalProperty = {
      ...INITIAL_RENTALS[0],
      id: 'rental-multi-tiers',
      utilityStatements: [],
      arrearsWriteOffs: [],
      leases: [
        {
          ...INITIAL_RENTALS[0].leases[0],
          id: 'u1',
          unitName: 'Unit 1',
          leaseStartDate: '2026-03-01',
          leaseEndDate: '2027-02-28',
          monthlyRentZAR: 10_000,
          status: 'Occupied',
          arrearsOpeningBalanceZAR: 1_000,
        },
        {
          ...INITIAL_RENTALS[0].leases[0],
          id: 'u2',
          unitName: 'Unit 2',
          leaseStartDate: '2026-03-01',
          leaseEndDate: '2027-02-28',
          monthlyRentZAR: 8_000,
          status: 'Occupied',
          arrearsOpeningBalanceZAR: 500,
        },
      ],
      paymentRecords: [
        {
          id: 'p1',
          propertyId: 'rental-multi-tiers',
          leaseId: 'u1',
          paymentDate: '2026-03-02',
          periodMonth: '2026-03',
          amountReceivedZAR: 10_000,
          paymentMethod: 'EFT',
          createdAt: '2026-03-02T08:00:00Z',
        },
        {
          id: 'p2',
          propertyId: 'rental-multi-tiers',
          leaseId: 'u2',
          paymentDate: '2026-03-03',
          periodMonth: '2026-03',
          amountReceivedZAR: 8_000,
          paymentMethod: 'EFT',
          createdAt: '2026-03-03T08:00:00Z',
        },
      ],
    };

    const consolidatedTiers = calculateTenantStatementTiers(multiUnit, '2026-04');
    // Both units paid March rent in full; only opening balances (1000 + 500 = 1500) carry forward
    expect(consolidatedTiers.balanceBroughtForward).toBe(1_500);
  });

  it('Bug #8: calculatePortfolioActualsVsBudgetYtd blends rent and bond outflow per property without zeroing unlogged properties', () => {
    const dec2026 = new Date(2026, 11, 7); // 10 elapsed months in SA tax year 2026/27
    const propA: RentalProperty = {
      ...INITIAL_RENTALS[0],
      id: 'prop-a-logged',
      purchaseDate: '2025-01-01',
      monthlyGrossRentZAR: 10_000,
      monthlyBondPaymentZAR: 8_000,
      outstandingBondBalanceZAR: 600_000,
      bondInterestRatePercent: 12, // R6,000/mo interest, R2,000/mo capital
      leases: [{ ...INITIAL_RENTALS[0].leases[0], id: 'la-1', monthlyRentZAR: 10_000, status: 'Occupied' }],
      paymentRecords: [],
      transactions: [
        {
          id: 'tx-rent-a',
          propertyId: 'prop-a-logged',
          date: '2026-04-01',
          category: 'gross_rent',
          amountZAR: 10_000,
          description: 'April rent',
        },
        {
          id: 'tx-int-a',
          propertyId: 'prop-a-logged',
          date: '2026-04-01',
          category: 'bond_interest',
          amountZAR: 6_000,
          description: 'April interest',
        },
      ],
    };
    const propB: RentalProperty = {
      ...INITIAL_RENTALS[0],
      id: 'prop-b-unlogged',
      purchaseDate: '2025-01-01',
      monthlyGrossRentZAR: 12_000,
      monthlyBondPaymentZAR: 9_000,
      outstandingBondBalanceZAR: 700_000,
      bondInterestRatePercent: 12,
      leases: [{ ...INITIAL_RENTALS[0].leases[0], id: 'lb-1', monthlyRentZAR: 12_000, status: 'Occupied' }],
      paymentRecords: [],
      transactions: [],
      utilityStatements: [],
      arrearsOpeningBalanceZAR: 0,
    };

    const ytd = calculatePortfolioActualsVsBudgetYtd([propA, propB], dec2026);
    // Prop A logged R 10k rent; Prop B unlogged still contributes budgeted rent (minus arrears)
    expect(ytd.effectiveActualRent).toBeGreaterThanOrEqual(10_000);
    // Prop A logged R 6k interest + keeps R 20k budgeted capital (10 * 2k) = 26k; Prop B keeps full 90k bond = 116k
    const impliedBondOutflow =
      ytd.effectiveActualRent - ytd.effectiveActualOpex - ytd.effectiveActualNet;
    expect(impliedBondOutflow).toBe(116_000);
    // Prop A logged R 6k interest; Prop B keeps budgeted Sec 11(a) interest (10 * 7k = 70k) -> 76k
    expect(ytd.effectiveActualInterest).toBe(76_000);
  });

  it('Bugs #4, #6, #7: source contracts preserve multi-unit leases on PDF sync, sync PaymentModal allocations, and preserve new-rental fields', () => {
    const unifiedSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../components/rentals/UnifiedPdfVerificationModal.tsx'),
      'utf-8'
    );
    const stmtSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../components/rentals/StatementUploadModal.tsx'),
      'utf-8'
    );
    const paymentSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../components/rentals/modals/PaymentModal.tsx'),
      'utf-8'
    );
    const portfolioHookSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../hooks/rentals/useRentalPortfolio.ts'),
      'utf-8'
    );

    expect(unifiedSrc).toContain('target.leases.map((l, idx) =>');
    expect(stmtSrc).toContain('target.leases.map((l, idx) =>');
    expect(paymentSrc).toContain('isSameLeaseDepositEdit');
    expect(paymentSrc).toContain('Allocation breakdown');
    // Guard against React error #310: no hooks after early return in PaymentModal
    const earlyReturnIdx = paymentSrc.indexOf('if (!isOpen || !property) return null;');
    expect(earlyReturnIdx).toBeGreaterThan(-1);
    const afterEarlyReturn = paymentSrc.slice(earlyReturnIdx);
    expect(afterEarlyReturn).not.toMatch(/\buse(State|Effect|Memo|Callback|Ref)\s*[<(]/);
    expect(portfolioHookSrc).toContain('province: payload.province');
    expect(portfolioHookSrc).toContain('loanTermYears: payload.loanTermYears');
    expect(portfolioHookSrc).toContain('extraMonthlyPaymentZAR: payload.extraMonthlyPaymentZAR');
  });
});
