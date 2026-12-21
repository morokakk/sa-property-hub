import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { LeaseInspectionDrawer } from '@/components/rentals/modals/LeaseInspectionDrawer';
import { RefinanceModal } from '@/components/rentals/modals/RefinanceModal';
import { markAllIngoingGood, DEFAULT_INSPECTION_CATEGORIES } from '@/lib/calculations/inspections';
import { calculateMonthlyBondRepayment } from '@/lib/calculations/propertyMetrics';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import type { LeaseInspectionRecord, RentalProperty } from '@/types';

describe('P1 #16 remainder modal regressions', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  describe('#1 LeaseInspectionDrawer synthetic ingoingDate & exit-data preservation', () => {
    it('renders Inspection Pending without synthesizing an ingoingDate when no record exists', () => {
      const html = renderToStaticMarkup(
        <LeaseInspectionDrawer
          inspectionRecord={undefined}
          depositHeldZAR={20000}
          propertyTitle="Sandhurst Suite"
          unitName="Unit 1"
          tenantName="Thabo Mokoena"
          onUpdateInspection={vi.fn()}
        />
      );

      expect(html).toContain('Inspection Pending');
      expect(html).not.toContain('Awaiting Tenant WhatsApp Sign-Off');
    });

    it('markAllIngoingGood sets all 8 ingoing conditions to Good while preserving all exit and note data', () => {
      const existing: LeaseInspectionRecord = {
        ingoingDate: '2026-01-10',
        ingoingTenantAgreed: true,
        ingoingTenantAgreedDate: '2026-01-11',
        ingoingPhotoVaultUrl: 'https://drive.example/ingoing',
        exitDate: '2026-12-20',
        exitTenantAgreed: true,
        exitTenantAgreedDate: '2026-12-21',
        exitPhotoVaultUrl: 'https://drive.example/exit',
        items: [
          {
            category: 'Walls, Paint & Ceilings',
            ingoingCondition: 'Defective',
            ingoingNotes: 'Small scuff near door',
            exitCondition: 'Defective',
            exitNotes: 'Hole in lounge drywall',
            repairDeductionZAR: 2500,
          },
          {
            category: 'Floors, Tiles & Skirting',
            ingoingCondition: 'Fair',
            ingoingNotes: 'Minor scratch in passage',
            exitCondition: 'Fair',
            exitNotes: 'Cracked tile in kitchen',
            repairDeductionZAR: 1200,
          },
        ],
      };

      const result = markAllIngoingGood(existing);
      expect(result.items).toHaveLength(DEFAULT_INSPECTION_CATEGORIES.length);
      expect(result.items.every((i) => i.ingoingCondition === 'Good')).toBe(true);

      // Record-level preservation
      expect(result.ingoingDate).toBe('2026-01-10');
      expect(result.ingoingTenantAgreed).toBe(true);
      expect(result.ingoingTenantAgreedDate).toBe('2026-01-11');
      expect(result.ingoingPhotoVaultUrl).toBe('https://drive.example/ingoing');
      expect(result.exitDate).toBe('2026-12-20');
      expect(result.exitTenantAgreed).toBe(true);
      expect(result.exitTenantAgreedDate).toBe('2026-12-21');
      expect(result.exitPhotoVaultUrl).toBe('https://drive.example/exit');

      // Item-level preservation
      const walls = result.items.find((i) => i.category === 'Walls, Paint & Ceilings')!;
      expect(walls.ingoingNotes).toBe('Small scuff near door');
      expect(walls.exitCondition).toBe('Defective');
      expect(walls.exitNotes).toBe('Hole in lounge drywall');
      expect(walls.repairDeductionZAR).toBe(2500);

      const floors = result.items.find((i) => i.category === 'Floors, Tiles & Skirting')!;
      expect(floors.ingoingNotes).toBe('Minor scratch in passage');
      expect(floors.exitCondition).toBe('Fair');
      expect(floors.exitNotes).toBe('Cracked tile in kitchen');
      expect(floors.repairDeductionZAR).toBe(1200);
    });

    it('uses formatSastDateISO and removes UTC toISOString fallbacks in LeaseInspectionDrawer.tsx', () => {
      const src = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/rentals/modals/LeaseInspectionDrawer.tsx'),
        'utf8'
      );
      expect(src).not.toContain('new Date().toISOString()');
      expect(src).toContain('formatSastDateISO()');
      expect(src).toContain('ingoingDate: undefined');
    });
  });

  describe('#2 ExitSaleModal & markRentalAsSold exit friction persistence', () => {
    it('persists edited exit friction fees onto the sold rental and credits liquidCapitalReserve', () => {
      const store = usePortfolioStore.getState();
      const target = store.rentals[0];
      const initialReserve = store.liquidCapitalReserve;

      store.markRentalAsSold(
        target.id,
        2_400_000,
        1_050_000,
        '2026-12-22',
        'Private sale with 90-day penalty',
        {
          exitCommissionPercent: 0,
          bondCancellationFeeZAR: 6800,
          earlyTerminationNoticeGiven: false,
          earlyTerminationPenaltyZAR: 31500,
        }
      );

      const after = usePortfolioStore.getState();
      const sold = after.rentals.find((r) => r.id === target.id)!;
      expect(sold.status).toBe('Sold');
      expect(sold.exitCommissionPercent).toBe(0);
      expect(sold.bondCancellationFeeZAR).toBe(6800);
      expect(sold.earlyTerminationNoticeGiven).toBe(false);
      expect(sold.earlyTerminationPenaltyZAR).toBe(31500);
      expect(sold.netCashProceedsZAR).toBe(1_050_000);
      expect(after.liquidCapitalReserve).toBe(initialReserve + 1_050_000);
    });

    it('keeps 5-argument markRentalAsSold calls backward compatible and forwards exitDetails from ExitSaleModal', () => {
      const store = usePortfolioStore.getState();
      const target = store.rentals[0];
      store.markRentalAsSold(target.id, 2_000_000, 500_000, '2026-12-22', 'Legacy caller');
      const sold = usePortfolioStore.getState().rentals.find((r) => r.id === target.id)!;
      expect(sold.status).toBe('Sold');
      expect(sold.netCashProceedsZAR).toBe(500_000);

      const exitModalSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/rentals/modals/ExitSaleModal.tsx'),
        'utf8'
      );
      expect(exitModalSrc).not.toContain('new Date().toISOString()');
      expect(exitModalSrc).toContain('exitCommissionPercent:');
      expect(exitModalSrc).toContain('bondCancellationFeeZAR:');
      expect(exitModalSrc).toContain('earlyTerminationNoticeGiven:');
      expect(exitModalSrc).toContain('earlyTerminationPenaltyZAR:');
    });
  });

  describe('#3 RefinanceModal & refinanceRental effective date, loan term & live PMT', () => {
    it('derives bondPaymentEffectiveDate from custom refinanceDate (ISO & SA DD/MM/YYYY) and persists loan term & rate', () => {
      const store = usePortfolioStore.getState();
      const r1 = store.rentals[0];
      const r2 = store.rentals[1];

      store.refinanceRental({
        rentalId: r1.id,
        newBankValuationZAR: 3_000_000,
        newMonthlyBondPaymentZAR: 19_125,
        cashEquityPulledOutZAR: 400_000,
        newBondBalanceZAR: 2_000_000,
        refinanceDate: '2027-03-15',
        newLoanTermYears: 25,
        newInterestRatePercent: 10.75,
      });

      store.refinanceRental({
        rentalId: r2.id,
        newBankValuationZAR: 2_200_000,
        newMonthlyBondPaymentZAR: 14_000,
        cashEquityPulledOutZAR: 250_000,
        newBondBalanceZAR: 1_500_000,
        refinanceDate: '15/06/2027',
        newLoanTermYears: 15,
        newInterestRatePercent: 11.25,
      });

      const updated1 = usePortfolioStore.getState().rentals.find((r) => r.id === r1.id)!;
      expect(updated1.bondPaymentEffectiveDate).toBe('2027-03');
      expect(updated1.refinanceHistory?.[0].refinanceDate).toBe('2027-03-15');
      expect(updated1.loanTermYears).toBe(25);
      expect(updated1.bondInterestRatePercent).toBe(10.75);

      const updated2 = usePortfolioStore.getState().rentals.find((r) => r.id === r2.id)!;
      expect(updated2.bondPaymentEffectiveDate).toBe('2027-06');
      expect(updated2.refinanceHistory?.[0].refinanceDate).toBe('2027-06-15');
      expect(updated2.loanTermYears).toBe(15);
      expect(updated2.bondInterestRatePercent).toBe(11.25);
    });

    it('renders editable rate & loan term defaulting to property.loanTermYears and recalculates PMT accurately', () => {
      const prop25yr: RentalProperty = {
        ...INITIAL_RENTALS[0],
        loanTermYears: 25,
        bondInterestRatePercent: 10.75,
        marketValueZAR: 2_000_000,
        outstandingBondBalanceZAR: 1_000_000,
      };

      const html = renderToStaticMarkup(
        <RefinanceModal
          isOpen={true}
          property={prop25yr}
          currentLiquidReserve={500_000}
          onClose={vi.fn()}
          onSave={vi.fn()}
        />
      );

      expect(html).toContain('name="refinanceInterestRatePercent"');
      expect(html).toContain('value="10.75"');
      expect(html).toContain('name="refinanceLoanTermYears"');
      expect(html).toContain('value="25"');

      // Verify PMT differs significantly between 25y and hardcoded 20y
      const pmt25 = calculateMonthlyBondRepayment(1_610_000, 10.75, 25);
      const pmt20 = calculateMonthlyBondRepayment(1_610_000, 10.75, 20);
      expect(pmt25).toBeLessThan(pmt20);

      const modalSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/rentals/modals/RefinanceModal.tsx'),
        'utf8'
      );
      expect(modalSrc).not.toContain('new Date().toISOString()');
      expect(modalSrc).toContain('property.loanTermYears ?? 20');
      expect(modalSrc).toContain('syncBondPayment(');
    });
  });
});
