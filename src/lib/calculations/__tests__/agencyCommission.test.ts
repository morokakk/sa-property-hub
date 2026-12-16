import { describe, it, expect } from 'vitest';
import {
  SA_VAT_RATE,
  calculateAgencyCommission,
  sumCollectedRentForPeriod,
  buildCommissionInvoiceNumber,
} from '../agencyCommission';

describe('agencyCommission calculation engine', () => {
  it('calculates 8% commission + 15% VAT under agency_trust and deducts from owner disbursement', () => {
    expect(SA_VAT_RATE).toBe(0.15);

    const res = calculateAgencyCommission({
      collectedRentZAR: 20000,
      commissionPercent: 8,
      vatApplicable: true,
      collectionModel: 'agency_trust',
    });

    expect(res.commissionExclVatZAR).toBe(1600);
    expect(res.vatAmountZAR).toBe(240);
    expect(res.totalCommissionInclVatZAR).toBe(1840);
    expect(res.netDisbursementToOwnerZAR).toBe(18160);
    expect(res.settlementDirection).toBe('deducted_from_trust');
  });

  it('keeps netDisbursementToOwnerZAR equal to collected rent and sets invoice_owner under owner_direct', () => {
    const res = calculateAgencyCommission({
      collectedRentZAR: 15000,
      commissionPercent: 10,
      vatApplicable: false,
      collectionModel: 'owner_direct',
    });

    expect(res.commissionExclVatZAR).toBe(1500);
    expect(res.vatAmountZAR).toBe(0);
    expect(res.totalCommissionInclVatZAR).toBe(1500);
    expect(res.netDisbursementToOwnerZAR).toBe(15000);
    expect(res.settlementDirection).toBe('invoice_owner');
  });

  it('rounds ZAR figures cleanly to 2 decimal places on fractional rents and rates', () => {
    const res = calculateAgencyCommission({
      collectedRentZAR: 12345.67,
      commissionPercent: 8.5,
      vatApplicable: true,
      collectionModel: 'agency_trust',
    });

    // 12345.67 * 0.085 = 1049.38195 -> 1049.38
    // 1049.38 * 0.15 = 157.407 -> 157.41
    // total = 1206.79, net = 12345.67 - 1206.79 = 11138.88
    expect(res.commissionExclVatZAR).toBe(1049.38);
    expect(res.vatAmountZAR).toBe(157.41);
    expect(res.totalCommissionInclVatZAR).toBe(1206.79);
    expect(res.netDisbursementToOwnerZAR).toBe(11138.88);
  });

  it('guards against negative, NaN, and zero inputs cleanly', () => {
    const neg = calculateAgencyCommission({
      collectedRentZAR: -5000,
      commissionPercent: -8,
      vatApplicable: true,
      collectionModel: 'agency_trust',
    });
    expect(neg.collectedRentZAR).toBe(0);
    expect(neg.commissionExclVatZAR).toBe(0);
    expect(neg.vatAmountZAR).toBe(0);
    expect(neg.totalCommissionInclVatZAR).toBe(0);
    expect(neg.netDisbursementToOwnerZAR).toBe(0);

    const nanRes = calculateAgencyCommission({
      collectedRentZAR: Number.NaN,
      commissionPercent: Number.POSITIVE_INFINITY,
      vatApplicable: true,
      collectionModel: 'owner_direct',
    });
    expect(nanRes.collectedRentZAR).toBe(0);
    expect(nanRes.totalCommissionInclVatZAR).toBe(0);
  });

  it('sumCollectedRentForPeriod sums only positive payments matching the target YYYY-MM period', () => {
    const total = sumCollectedRentForPeriod(
      [
        { periodMonth: '2026-12', amountReceivedZAR: 10000 },
        { periodMonth: '2026-12', amountReceivedZAR: 5500.5 },
        { periodMonth: '2026-11', amountReceivedZAR: 15500 },
        { periodMonth: '2026-12', amountReceivedZAR: -200 },
        { periodMonth: '2026-12', amountReceivedZAR: 0 },
      ],
      '2026-12'
    );
    expect(total).toBe(15500.5);
    expect(sumCollectedRentForPeriod([], '2026-12')).toBe(0);
    expect(sumCollectedRentForPeriod(undefined, '2026-12')).toBe(0);
  });

  it('buildCommissionInvoiceNumber produces deterministic human-readable references', () => {
    expect(buildCommissionInvoiceNumber('rental-1797290168957', '2026-12')).toBe('INV-202612-8957');
    expect(buildCommissionInvoiceNumber('prop-a1', '2026-01')).toBe('INV-202601-OPA1');
    expect(buildCommissionInvoiceNumber('ab', '2026-05')).toBe('INV-202605-00AB');
    expect(buildCommissionInvoiceNumber('---', '2026-05')).toBe('INV-202605-PROP');
  });
});
