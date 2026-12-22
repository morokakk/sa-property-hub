import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { RentalCardHeader } from '@/components/rentals/RentalCardHeader';
import { RentalFinancialsTab } from '@/components/rentals/RentalFinancialsTab';
import { deriveNoticeFormStateForLease } from '@/components/rentals/modals/TenantNoticeModal';
import { ExitSaleModal } from '@/components/rentals/modals/ExitSaleModal';
import { RefinanceModal } from '@/components/rentals/modals/RefinanceModal';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { calculateRentalTaxProvision } from '@/lib/calculations/rentals';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import type { RentalProperty } from '@/types';

describe('P2 #19 (preserve valid 0 values) & P2 #20 (inline noValidate validation)', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  describe('#19 valid 0 preservation across Rental module', () => {
    it('displays 0% agency commission instead of 8% in RentalCardHeader and RentalFinancialsTab', () => {
      const zeroCommProp: RentalProperty = {
        ...INITIAL_RENTALS[0],
        managementType: 'Agency',
        agencyName: 'Zero Fee Partner',
        agencyCommissionPercent: 0,
        agencyVatApplicable: false,
        monthlyAgentFeeZAR: 0,
      };

      const headerHtml = renderToStaticMarkup(
        <RentalCardHeader
          property={zeroCommProp}
          grossYieldPercent={8}
          netMonthlyCashflowZAR={1000}
          postTaxCashflowZAR={730}
          onOpenEdit={vi.fn()}
          onOpenExit={vi.fn()}
          onOpenAuditHistory={vi.fn()}
          onOpenMaintenance={vi.fn()}
          onOpenMeterModal={vi.fn()}
          onDeleteProperty={vi.fn()}
        />
      );
      expect(headerHtml).toContain('(0%)');
      expect(headerHtml).not.toContain('(8%');

      const cf = calculateRentalCashflow(zeroCommProp);
      const tax = calculateRentalTaxProvision(zeroCommProp, cf.netMonthlyCashflowZAR, 'Company (27%)');
      const tabHtml = renderToStaticMarkup(
        <RentalFinancialsTab
          property={zeroCommProp}
          calculatedCashflow={cf}
          taxCalculation={tax}
          defaultWaterfallExpanded={true}
          onUpdateProperty={vi.fn()}
          onOpenPmtCalculator={vi.fn()}
        />
      );
      expect(tabHtml).toContain('0%');
      expect(tabHtml).not.toContain('Agency Fee (8%');
    });

    it('preserves depositHeldZAR: 0 in deriveNoticeFormStateForLease even with replacement prefill', () => {
      const leaseZeroDep = {
        ...INITIAL_RENTALS[0].leases[0],
        depositHeldZAR: 0,
        monthlyRentZAR: 15_000,
      };
      const formState = deriveNoticeFormStateForLease(leaseZeroDep, {
        applicantId: 'app-1',
        tenantName: 'New Tenant',
        tenantPhone: '0821234567',
      });
      expect(formState.newDepositHeld).toBe(0);
    });

    it('preserves explicit grossRentZAR: 0 during reconcileImportedRentals', () => {
      const target = INITIAL_RENTALS[0];
      usePortfolioStore.setState({
        rentals: [
          {
            ...target,
            id: 'r-zero-rent-test',
            title: 'Zero Rent Target',
            address: '10 Zero Way',
            monthlyGrossRentZAR: 18_500,
            leases: [
              {
                ...target.leases[0],
                id: 'l-zero-rent',
                monthlyRentZAR: 18_500,
                status: 'Occupied',
              },
            ],
          },
        ],
      });

      usePortfolioStore.getState().reconcileImportedRentals([
        {
          propertyName: 'Zero Rent Target',
          address: '10 Zero Way',
          grossRentZAR: 0,
          netPayoutZAR: 0,
        },
      ]);

      const reconciled = usePortfolioStore.getState().rentals.find((r) => r.id === 'r-zero-rent-test')!;
      expect(reconciled.leases[0].monthlyRentZAR).toBe(0);
      expect(reconciled.monthlyGrossRentZAR).toBe(0);
    });

    it('renders explicit value="0" for R 0 net proceeds, cash-out, and bond balance and preserves 0% bond rate', () => {
      const zeroRateProp: RentalProperty = {
        ...INITIAL_RENTALS[0],
        bondInterestRatePercent: 0,
        outstandingBondBalanceZAR: 0,
        marketValueZAR: 1_500_000,
      };

      const exitHtml = renderToStaticMarkup(
        <ExitSaleModal
          isOpen={true}
          property={zeroRateProp}
          exitSalePrice={1_500_000}
          exitNetProceeds={0}
          exitSoldDate="2026-12-22"
          onClose={vi.fn()}
          onComplete={vi.fn()}
        />
      );
      expect(exitHtml).toContain('name="exitNetProceedsZAR"');
      expect(exitHtml).toMatch(/name="exitNetProceedsZAR"[^>]*value="0"/);

      const refiHtml = renderToStaticMarkup(
        <RefinanceModal
          isOpen={true}
          property={zeroRateProp}
          currentLiquidReserve={100_000}
          newValuation={1_500_000}
          newBondPayment={0}
          cashPulledOut={0}
          newBondBalance={0}
          refinanceDate="2026-12-22"
          onClose={vi.fn()}
          onSave={vi.fn()}
        />
      );
      expect(refiHtml).toMatch(/name="refinanceInterestRatePercent"[^>]*value="0"/);
      expect(refiHtml).toMatch(/name="refinanceNewBondPaymentZAR"[^>]*value="0"/);
      expect(refiHtml).toMatch(/name="refinanceCashPulledOutZAR"[^>]*value="0"/);
      expect(refiHtml).toMatch(/name="refinanceNewBondBalanceZAR"[^>]*value="0"/);
    });

    it('uses ?? instead of || for bondInterestRatePercent, agencyCommissionPercent, and initialAmount across patched files', () => {
      const checks: [string, string][] = [
        ['src/components/rentals/modals/SarbPmtModal.tsx', 'property.bondInterestRatePercent ?? 11.5'],
        ['src/components/rentals/RentalForecastSection.tsx', 'property.bondInterestRatePercent ?? 11.75'],
        ['src/components/rentals/modals/PaymentModal.tsx', 'initialAmount ??'],
        ['src/components/rentals/TenantStatement.tsx', 'selectedLease?.monthlyRentZAR ??'],
        ['src/components/rentals/modals/RentalFormModal.tsx', 'editingProperty.agencyCommissionPercent ?? 8.0'],
      ];
      for (const [relPath, expected] of checks) {
        const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
        expect(src, `${relPath} should contain "${expected}"`).toContain(expected);
      }
    });
  });

  describe('#20 inline role="alert" rose validation on all noValidate rental forms', () => {
    const noValidateForms = [
      {
        file: 'src/components/rentals/modals/RentalFormModal.tsx',
        message: 'Please enter a property name before saving.',
      },
      {
        file: 'src/components/rentals/modals/MaintenanceModal.tsx',
        message: 'Please enter an issue description before logging this work order.',
      },
      {
        file: 'src/components/rentals/modals/ExitSaleModal.tsx',
        message: 'Please enter a valid realized sale price greater than R 0.',
      },
      {
        file: 'src/components/rentals/modals/RefinanceModal.tsx',
        message: 'Please enter a valid new bank valuation greater than R 0.',
      },
      {
        file: 'src/components/rentals/modals/SarbPmtModal.tsx',
        message: 'Please enter an effective month (e.g. 2026-04 or Apr 2026).',
      },
      {
        file: 'src/components/rentals/MeterReadingsModal.tsx',
        message: 'Please select a reading date.',
      },
    ];

    it('surfaces accessible role="alert" rose banners and uses zero window.alert() calls', () => {
      for (const entry of noValidateForms) {
        const src = fs.readFileSync(path.resolve(process.cwd(), entry.file), 'utf8');
        expect(src, `${entry.file} should render role="alert"`).toContain('role="alert"');
        expect(src, `${entry.file} should style inline error in rose`).toContain('bg-rose-50');
        expect(src, `${entry.file} should include user-facing error copy`).toContain(entry.message);
        expect(src, `${entry.file} should not use alert()`).not.toMatch(/\b(?:window\.)?alert\(/);
      }
    });

    it('removes silent bare early returns on RentalFormModal, MaintenanceModal, and ExitSaleModal', () => {
      const rentalForm = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/rentals/modals/RentalFormModal.tsx'),
        'utf8'
      );
      const maint = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/rentals/modals/MaintenanceModal.tsx'),
        'utf8'
      );
      const exit = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/rentals/modals/ExitSaleModal.tsx'),
        'utf8'
      );
      expect(rentalForm).not.toContain('if (!title) return;');
      expect(maint).not.toContain('if (!issue.trim()) return;');
      expect(maint).not.toContain('new Date().toISOString().split');
      expect(exit).not.toContain('if (salePrice <= 0) return;');
    });
  });
});
