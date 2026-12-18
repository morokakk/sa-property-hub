import { describe, it, expect } from 'vitest';
import {
  SA_VAT_RATE,
  MAX_BULK_COMMISSION_BATCH,
  calculateAgencyCommission,
  sumCollectedRentForPeriod,
  buildCommissionInvoiceNumber,
  resolveManagedOwnerLabel,
  buildBulkCommissionPreviewRows,
  summarizeBulkCommissionBatch,
} from '../agencyCommission';
import type { CommissionInvoiceItem, ManagedRentalProperty, PropertyMandate } from '@/types/mandates';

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

  it('resolveManagedOwnerLabel handles owner_direct and agency_trust attribution labels cleanly', () => {
    expect(
      resolveManagedOwnerLabel({
        statementIssuerProfile: {
          collectionModel: 'owner_direct',
          entityName: 'L&M Property Investments (Pty) Ltd',
          attributionLabel: 'Managed by Apex on behalf of L&M Property Investments (Pty) Ltd',
        },
      })
    ).toBe('L&M Property Investments (Pty) Ltd');

    expect(
      resolveManagedOwnerLabel({
        statementIssuerProfile: {
          collectionModel: 'agency_trust',
          entityName: 'Apex Letting',
          attributionLabel: 'Apex Letting (Managing Agent for Kgotso Family Trust)',
        },
      })
    ).toBe('Kgotso Family Trust');

    expect(
      resolveManagedOwnerLabel({
        statementIssuerProfile: {
          collectionModel: 'agency_trust',
          entityName: 'Apex Letting',
          attributionLabel: '',
        },
      })
    ).toBe('Apex Letting');
  });

  it('buildBulkCommissionPreviewRows excludes ops_manager and classifies eligible vs ineligible rows', () => {
    expect(MAX_BULK_COMMISSION_BATCH).toBe(50);

    const makeMandate = (
      id: string,
      propertyId: string,
      ownerUserId: string,
      accessLevel: 'full_agent' | 'ops_manager',
      commissionPercent: number,
      vatApplicable: boolean,
      collectionModel: 'agency_trust' | 'owner_direct'
    ): PropertyMandate => ({
      id,
      ownerUserId,
      propertyId,
      managerUserId: 'mgr-1',
      managerEmail: 'mgr@agency.co.za',
      accessLevel,
      status: 'active',
      collectionModel,
      commissionBasis: 'collected_rent',
      commissionPercent,
      fixedMonthlyFeeZAR: null,
      vatApplicable,
      startsAt: '2026-01-01',
      expiresAt: '2027-12-31',
      revokedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const baseProp = (
      id: string,
      title: string,
      ownerId: string,
      ownerName: string,
      collected: number,
      accessLevel: 'full_agent' | 'ops_manager',
      pct: number,
      vat: boolean,
      model: 'agency_trust' | 'owner_direct'
    ): ManagedRentalProperty => ({
      id,
      title,
      address: '1 Test St',
      city: 'Johannesburg',
      propertyType: 'Freehold House',
      leases: [],
      archivedLeases: [],
      applicants: [],
      monthlyGrossRentZAR: collected,
      paymentRecords:
        collected > 0
          ? [
              {
                id: `pay-${id}`,
                propertyId: id,
                periodMonth: '2026-12',
                paymentDate: '2026-12-01',
                amountReceivedZAR: collected,
                paymentMethod: 'EFT',
                createdAt: '2026-12-01T00:00:00Z',
              },
            ]
          : [],
      arrearsWriteOffs: [],
      arrearsOpeningBalanceZAR: 0,
      unpaidUtilityArrearsZAR: 0,
      maintenanceHistory: [],
      status: 'Occupied',
      utilityStatements: [],
      meterReadings: [],
      meterRegistry: [],
      mandate: makeMandate(`m-${id}`, id, ownerId, accessLevel, pct, vat, model),
      statementIssuerProfile: {
        collectionModel: model,
        entityName: model === 'agency_trust' ? 'Apex Letting' : ownerName,
        attributionLabel:
          model === 'agency_trust'
            ? `Apex Letting (Managing Agent for ${ownerName})`
            : `Managed by Apex Letting on behalf of ${ownerName}`,
      },
    });

    const managedRentals: ManagedRentalProperty[] = [
      baseProp('p-ops', 'Ops Excluded', 'owner-1', 'Owner 1', 15000, 'ops_manager', 8, true, 'agency_trust'),
      baseProp('p-zero-comm', 'Zero Comm', 'owner-1', 'Owner 1', 12000, 'full_agent', 0, false, 'owner_direct'),
      baseProp('p-zero-rent', 'Zero Rent', 'owner-1', 'Owner 1', 0, 'full_agent', 8, true, 'agency_trust'),
      baseProp('p-dup', 'Already Invoiced', 'owner-2', 'Owner 2', 18000, 'full_agent', 8, true, 'agency_trust'),
      baseProp('p-elig-2', 'Zeta House', 'owner-2', 'Owner 2', 15000, 'full_agent', 10, false, 'owner_direct'),
      baseProp('p-elig-1', 'Alpha Flat', 'owner-1', 'Owner 1', 20000, 'full_agent', 8, true, 'agency_trust'),
    ];

    const existingInvoices: CommissionInvoiceItem[] = [
      {
        id: 'inv-dup',
        mandateId: 'm-p-dup',
        ownerUserId: 'owner-2',
        propertyId: 'p-dup',
        actorUserId: 'mgr-1',
        title: 'Commission Invoice INV-202612-PDUP',
        body: null,
        status: 'open',
        createdAt: '2026-12-05T00:00:00Z',
        metadata: {
          invoiceNumber: 'INV-202612-PDUP',
          billingMonth: '2026-12',
          collectedRentZAR: 18000,
          commissionPercent: 8,
          vatApplicable: true,
          collectionModel: 'agency_trust',
          commissionExclVatZAR: 1440,
          vatAmountZAR: 216,
          totalCommissionInclVatZAR: 1656,
          netDisbursementToOwnerZAR: 16344,
          settlementDirection: 'deducted_from_trust',
        },
      },
    ];

    const rows = buildBulkCommissionPreviewRows({
      managedRentals,
      existingInvoices,
      billingMonth: '2026-12',
    });

    // ops_manager excluded
    expect(rows.map((r) => r.propertyId)).toEqual([
      'p-elig-1',
      'p-elig-2',
      'p-dup',
      'p-zero-rent',
      'p-zero-comm',
    ]);
    expect(rows[0].eligibility).toBe('eligible');
    expect(rows[1].eligibility).toBe('eligible');
    expect(rows[2].eligibility).toBe('already_invoiced');
    expect(rows[2].existingInvoiceNumber).toBe('INV-202612-PDUP');
    expect(rows[3].eligibility).toBe('zero_rent');
    expect(rows[4].eligibility).toBe('zero_commission');
    expect(rows[0].ownerLabel).toBe('Owner 1');
    expect(rows[1].ownerLabel).toBe('Owner 2');

    // summarizeBulkCommissionBatch ignores ineligible & deselected IDs cleanly
    const summary = summarizeBulkCommissionBatch(rows, [
      'p-elig-1',
      'p-elig-2',
      'p-dup',
      'p-zero-rent',
      'p-nonexistent',
    ]);
    expect(summary.eligibleCount).toBe(2);
    expect(summary.selectedCount).toBe(2);
    expect(summary.totalCollectedRentZAR).toBe(35000);
    expect(summary.totalCommissionExclVatZAR).toBe(3100); // 1600 + 1500
    expect(summary.totalVatZAR).toBe(240); // 240 + 0
    expect(summary.totalCommissionInclVatZAR).toBe(3340); // 1840 + 1500
    expect(summary.trustSelectedCount).toBe(1);
    expect(summary.ownerDirectSelectedCount).toBe(1);
    expect(summary.totalNetTrustDisbursementZAR).toBe(18160); // trust row only

    const partialSummary = summarizeBulkCommissionBatch(rows, ['p-elig-2']);
    expect(partialSummary.selectedCount).toBe(1);
    expect(partialSummary.totalCommissionInclVatZAR).toBe(1500);
    expect(partialSummary.totalNetTrustDisbursementZAR).toBe(0);
    expect(partialSummary.trustSelectedCount).toBe(0);
    expect(partialSummary.ownerDirectSelectedCount).toBe(1);
  });
});
