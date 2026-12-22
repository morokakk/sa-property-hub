import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateAggregateRentalKPIs,
  calculateRentalTaxProvision,
  deriveBaseCommissionPercentFromFee,
  calculateConsolidatedStatementBreakdown,
} from '@/lib/calculations/rentals';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { computeViewportDropdownPosition } from '@/hooks/useViewportDropdownPosition';
import { RentalFinancialsTab } from '@/components/rentals/RentalFinancialsTab';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import type { RentalProperty } from '@/types';

describe('P1 #15 & 4 XS P2 polish regressions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('#1 calculateAggregateRentalKPIs & calculateRentalTaxProvision', () => {
    it('sums canonical calculateRentalCashflow(r).grossRentZAR instead of stale monthlyGrossRentZAR', () => {
      const vacantStale: RentalProperty = {
        ...INITIAL_RENTALS[0],
        id: 'kpi-vac-stale',
        status: 'Vacant',
        monthlyGrossRentZAR: 25_000, // intentionally stale
        leases: [
          {
            ...INITIAL_RENTALS[0].leases[0],
            monthlyRentZAR: 25_000,
            status: 'Vacant',
          },
        ],
      };
      const multiNotice: RentalProperty = {
        ...INITIAL_RENTALS[0],
        id: 'kpi-multi-notice',
        status: 'Notice Given',
        monthlyGrossRentZAR: 10_000, // intentionally stale
        leases: [
          { ...INITIAL_RENTALS[0].leases[0], id: 'l1', monthlyRentZAR: 12_000, status: 'Occupied' },
          { ...INITIAL_RENTALS[0].leases[0], id: 'l2', monthlyRentZAR: 14_000, status: 'Notice Given' },
        ],
      };

      const kpis = calculateAggregateRentalKPIs([vacantStale, multiNotice]);
      expect(kpis.totalGrossMonthlyRentZAR).toBe(26_000);
      expect(kpis.totalAnnualGrossRentZAR).toBe(26_000 * 12);
    });

    it('emits dynamic taxRateLabel matching effective tax rate (Marginal / Individual / Pre-Tax)', () => {
      const prop: RentalProperty = {
        ...INITIAL_RENTALS[0],
        taxEntityTypeOverride: undefined,
      };
      const marginal = calculateRentalTaxProvision(prop, undefined, undefined, 31);
      expect(marginal.taxRate).toBe(0.31);
      expect(marginal.taxRateLabel).toBe('Marginal 31%');

      const individual = calculateRentalTaxProvision(prop, undefined, 'Individual (45%)');
      expect(individual.taxRate).toBe(0.45);
      expect(individual.taxRateLabel).toBe('Individual 45%');

      const preTax = calculateRentalTaxProvision(prop, undefined, 'Pre-Tax');
      expect(preTax.taxRate).toBe(0);
      expect(preTax.taxRateLabel).toBe('Pre-Tax 0%');
    });
  });

  describe('#2 RentalFinancialsTab Notice Given & agency fee VAT helper', () => {
    it('backs out 15% VAT in deriveBaseCommissionPercentFromFee without double-taxation', () => {
      // R 10 000 rent, 8% base + 15% VAT = R 920 -> ex-VAT fee = 800 -> 8%
      expect(deriveBaseCommissionPercentFromFee(920, 10_000, true, 8)).toBe(8);
      // Non-VAT R 800 / R 10 000 = 8%
      expect(deriveBaseCommissionPercentFromFee(800, 10_000, false, 8)).toBe(8);
      // Zero rent falls back gracefully
      expect(deriveBaseCommissionPercentFromFee(800, 0, true, 9.5)).toBe(9.5);
    });

    it('includes Notice Given leases in RentalFinancialsTab multi-unit occupied count and active rent', () => {
      const multiNotice: RentalProperty = {
        ...INITIAL_RENTALS[0],
        id: 'rft-notice',
        leases: [
          { ...INITIAL_RENTALS[0].leases[0], id: 'l1', unitName: 'Unit A', tenantName: 'Alice', monthlyRentZAR: 10_000, status: 'Occupied' },
          { ...INITIAL_RENTALS[0].leases[0], id: 'l2', unitName: 'Unit B', tenantName: 'Ben', monthlyRentZAR: 12_000, status: 'Notice Given' },
          { ...INITIAL_RENTALS[0].leases[0], id: 'l3', unitName: 'Unit C', tenantName: 'Vacant', monthlyRentZAR: 9_000, status: 'Vacant' },
        ],
      };
      const cf = calculateRentalCashflow(multiNotice);
      const tax = calculateRentalTaxProvision(multiNotice, cf.netMonthlyCashflowZAR, 'Company (27%)');

      const html = renderToStaticMarkup(
        <RentalFinancialsTab
          property={multiNotice}
          calculatedCashflow={cf}
          taxCalculation={tax}
          onUpdateProperty={vi.fn()}
          onOpenPmtCalculator={vi.fn()}
        />
      );

      expect(html).toContain('3 Units • 2 Occupied');
      expect(html).toMatch(/R\s?22\s?000/);
    });
  });

  describe('#3 Consolidated multi-unit TenantStatement breakdown parity', () => {
    it('includes Notice Given units and reconciles odd utility rounding remainders exactly', () => {
      const multi: RentalProperty = {
        ...INITIAL_RENTALS[0],
        utilityType: 'postpaid',
        ancillaryIncomes: [
          {
            id: 'anc-1',
            tenantName: 'Vodacom',
            type: 'cell_tower',
            monthlyRentZAR: 5000,
            vatApplicable: true,
            annualEscalationPercent: 6,
            contractStartDate: '2024-01-01',
            contractEndDate: '2029-01-01',
          },
        ],
        leases: [
          { ...INITIAL_RENTALS[0].leases[0], id: 'u1', unitName: 'Unit 1', monthlyRentZAR: 10000, status: 'Occupied' },
          { ...INITIAL_RENTALS[0].leases[0], id: 'u2', unitName: 'Unit 2', monthlyRentZAR: 11000, status: 'Notice Given' },
          { ...INITIAL_RENTALS[0].leases[0], id: 'u3', unitName: 'Unit 3', monthlyRentZAR: 12000, status: 'Occupied' },
          { ...INITIAL_RENTALS[0].leases[0], id: 'u4', unitName: 'Unit 4', monthlyRentZAR: 9000, status: 'Vacant' },
        ],
      };

      const breakdown = calculateConsolidatedStatementBreakdown(multi, 1000);
      expect(breakdown.activeUnitCount).toBe(3);
      expect(breakdown.residentialRentZAR).toBe(33000);
      expect(breakdown.ancillaryNetZAR).toBe(5000);
      expect(breakdown.ancillaryVatZAR).toBe(750);
      expect(breakdown.consolidatedBaseRentZAR).toBe(38000);
      expect(breakdown.consolidatedGrandTotalZAR).toBe(39000);
      const summedUtilities = breakdown.rows.reduce((s, r) => s + r.utilityShareZAR, 0);
      expect(summedUtilities).toBe(1000);
      expect(breakdown.rows.find((r) => r.lease.id === 'u4')?.utilityShareZAR).toBe(0);
    });
  });

  describe('#5 Overflow menu leftInset avoids sidebar clipping at 1280×800', () => {
    it('flips wrapped leftmost card ... button to left-0 when right-aligned menu would tuck under 256px sidebar', () => {
      vi.stubGlobal('window', { innerWidth: 1280 });
      const fakeAnchor = {
        getBoundingClientRect: () => ({ left: 280, right: 312, top: 600, bottom: 632 }),
      } as unknown as HTMLElement;

      const pos = computeViewportDropdownPosition(fakeAnchor, {
        width: 176,
        padding: 16,
        leftInset: 256,
      });
      expect(pos.alignClass).toBe('left-0');
    });
  });

  describe('#4, #6, #7a, #7c structural checks', () => {
    it('uses emerald/slate refinance banner with auto-clear effect on /rentals', () => {
      const rentalsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/rentals/page.tsx'), 'utf8');
      expect(rentalsSrc).not.toContain('bg-purple-50');
      expect(rentalsSrc).not.toContain('bg-purple-700');
      expect(rentalsSrc).toContain('rentalId: p.rentalId');
      expect(rentalsSrc).toContain('modals.clearRefinanceBanner()');
    });

    it('replaces native confirm() with ConfirmActionModal and removes hardcoded Net Equity flash', () => {
      const topHeaderSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/navigation/TopHeader.tsx'),
        'utf8'
      );
      const sidebarSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/navigation/Sidebar.tsx'),
        'utf8'
      );
      expect(topHeaderSrc).not.toMatch(/\bconfirm\(/);
      expect(sidebarSrc).not.toMatch(/\bconfirm\(/);
      expect(topHeaderSrc).toContain('<ConfirmActionModal');
      expect(sidebarSrc).toContain('<ConfirmActionModal');
      expect(topHeaderSrc).not.toContain('R 10 735 000');
    });

    it('restores pre-edit interestRate on Cancel Edit in /analyzer', () => {
      const analyzerSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/app/analyzer/page.tsx'),
        'utf8'
      );
      expect(analyzerSrc).toContain('preEditInterestRateRef');
      expect(analyzerSrc).toContain('setInterestRate(restoredRate)');
    });
  });
});
