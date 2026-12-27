import { describe, it, expect } from 'vitest';
import { getEffectiveBoqItemCostZAR } from '@/lib/calculations/flips';
import { formatFlipForWhatsApp } from '@/lib/whatsappFormatter';
import { INITIAL_FLIPS } from '@/lib/store/initialData';

describe('Sponsored R 0 BOQ item cost guards (P1-11)', () => {
  it('computes R 0 cash outflow for sponsored/barter BOQ item in getEffectiveBoqItemCostZAR and WhatsApp Flip Snapshot', () => {
    const sponsoredItem = {
      id: 'boq-sponsor-1',
      category: 'Kitchen & Cabinetry' as const,
      itemDescription: 'Sponsored kitchen cabinetry',
      unit: 'lump sum',
      quantity: 1,
      baselineUnitCostZAR: 100_000,
      baselineTotalZAR: 100_000,
      actualCostZAR: 0,
      varianceZAR: -100_000,
      supplierOrContractor: 'Partner Cabinetry',
      status: 'Completed' as const,
      isSponsoredOrBarter: true,
      actualCashOutflowZAR: 0,
    };

    expect(getEffectiveBoqItemCostZAR(sponsoredItem)).toBe(0);

    const flipWithOnlySponsored = {
      ...INITIAL_FLIPS[0],
      purchasePriceZAR: 1_000_000,
      acquisitionCostsZAR: 0,
      baselineRenovationBudgetZAR: 100_000,
      monthlyHoldingCostZAR: 0,
      monthlyBondPaymentZAR: 0,
      monthlyLeviesZAR: 0,
      monthlyRatesTaxesZAR: 0,
      monthlyOtherHoldingCostZAR: 0,
      targetExitPriceZAR: 1_500_000,
      exitCommissionPercent: 0,
      municipalClearance: undefined,
      boq: [sponsoredItem],
    };

    const whatsappText = formatFlipForWhatsApp(flipWithOnlySponsored);
    // Total Project Cost must be R 1 000 000 (not R 1 100 000 with phantom sponsored spend)
    expect(whatsappText).toMatch(/R\s*1[\s\u00A0]000[\s\u00A0]000/);
    expect(whatsappText).not.toMatch(/R\s*1[\s\u00A0]100[\s\u00A0]000/);
  });
});
