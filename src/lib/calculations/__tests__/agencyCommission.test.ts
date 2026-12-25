import { describe, it, expect } from 'vitest';
import {
  SA_VAT_RATE,
  MAX_BULK_COMMISSION_BATCH,
  calculateAgencyCommission,
  sumCollectedRentForPeriod,
  sumContractualRentForProperty,
  buildCommissionInvoiceNumber,
  resolveManagedOwnerLabel,
  buildBulkCommissionPreviewRows,
  summarizeBulkCommissionBatch,
  getSaTaxYearKeyForBillingMonth,
  summarizeManagerCommissionLedger,
  buildManagerCommissionRegisterCsv,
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

  it('disambiguates multi-owner shared propertyIds by mandateId in bulk preview & summary (P0-2)', () => {
    const sharedProp = (mandateId: string, ownerUserId: string, title: string, rent: number): ManagedRentalProperty => ({
      id: 'rental-1',
      title,
      address: '1 Shared Ave',
      city: 'Sandton',
      propertyType: 'Sectional Title Apartment',
      leases: [],
      archivedLeases: [],
      applicants: [],
      monthlyGrossRentZAR: rent,
      paymentRecords: [
        {
          id: `pay-${mandateId}`,
          propertyId: 'rental-1',
          periodMonth: '2026-12',
          paymentDate: '2026-12-02',
          amountReceivedZAR: rent,
          paymentMethod: 'EFT',
          createdAt: '2026-12-02T00:00:00Z',
        },
      ],
      arrearsWriteOffs: [],
      arrearsOpeningBalanceZAR: 0,
      unpaidUtilityArrearsZAR: 0,
      maintenanceHistory: [],
      status: 'Occupied',
      utilityStatements: [],
      meterReadings: [],
      meterRegistry: [],
      mandate: {
        id: mandateId,
        ownerUserId,
        propertyId: 'rental-1',
        managerUserId: 'mgr-1',
        managerEmail: 'mgr@agency.co.za',
        accessLevel: 'full_agent',
        status: 'active',
        collectionModel: 'owner_direct',
        commissionBasis: 'collected_rent',
        commissionPercent: 10,
        fixedMonthlyFeeZAR: null,
        vatApplicable: false,
        startsAt: '2026-01-01',
        expiresAt: '2027-12-31',
        revokedAt: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      statementIssuerProfile: {
        collectionModel: 'owner_direct',
        entityName: ownerUserId,
        attributionLabel: ownerUserId,
      },
    });

    const rows = buildBulkCommissionPreviewRows({
      managedRentals: [
        sharedProp('mandate-owner-a', 'owner-a', 'Owner A Unit 1', 10000),
        sharedProp('mandate-owner-b', 'owner-b', 'Owner B Unit 1', 20000),
      ],
      existingInvoices: [
        {
          id: 'inv-a',
          mandateId: 'mandate-owner-a',
          ownerUserId: 'owner-a',
          propertyId: 'rental-1',
          actorUserId: 'mgr-1',
          title: 'INV-A',
          body: null,
          status: 'open',
          createdAt: '2026-12-05T00:00:00Z',
          metadata: {
            invoiceNumber: 'INV-202612-A',
            billingMonth: '2026-12',
            collectedRentZAR: 10000,
            commissionPercent: 10,
            vatApplicable: false,
            collectionModel: 'owner_direct',
            commissionExclVatZAR: 1000,
            vatAmountZAR: 0,
            totalCommissionInclVatZAR: 1000,
            netDisbursementToOwnerZAR: 10000,
            settlementDirection: 'invoice_owner',
          },
        },
      ],
      billingMonth: '2026-12',
    });

    const rowA = rows.find((r) => r.mandateId === 'mandate-owner-a')!;
    const rowB = rows.find((r) => r.mandateId === 'mandate-owner-b')!;
    expect(rowA.eligibility).toBe('already_invoiced');
    expect(rowA.existingInvoiceNumber).toBe('INV-202612-A');
    expect(rowB.eligibility).toBe('eligible');

    const summary = summarizeBulkCommissionBatch(rows, ['mandate-owner-b']);
    expect(summary.selectedCount).toBe(1);
    expect(summary.eligibleCount).toBe(1);
    expect(summary.totalCollectedRentZAR).toBe(20000);
    expect(summary.totalCommissionInclVatZAR).toBe(2000);
  });

  it('calculates fixed_fee and contractual_rent commission accurately across VAT, non-VAT, owner_direct, and agency_trust (P0-5)', () => {
    // 1. fixed_fee + owner_direct + VAT with R 0 collected rent
    const fixedDirectVat = calculateAgencyCommission({
      commissionBasis: 'fixed_fee',
      fixedMonthlyFeeZAR: 1500,
      collectedRentZAR: 0,
      commissionPercent: 0,
      vatApplicable: true,
      collectionModel: 'owner_direct',
    });
    expect(fixedDirectVat.commissionBasis).toBe('fixed_fee');
    expect(fixedDirectVat.fixedMonthlyFeeZAR).toBe(1500);
    expect(fixedDirectVat.commissionBaseZAR).toBe(1500);
    expect(fixedDirectVat.commissionExclVatZAR).toBe(1500);
    expect(fixedDirectVat.vatAmountZAR).toBe(225);
    expect(fixedDirectVat.totalCommissionInclVatZAR).toBe(1725);
    expect(fixedDirectVat.netDisbursementToOwnerZAR).toBe(0);
    expect(fixedDirectVat.settlementDirection).toBe('invoice_owner');

    // 2. fixed_fee + agency_trust + non-VAT where partial rent < fixed fee clamps net disbursement to 0
    const fixedTrustClamped = calculateAgencyCommission({
      commissionBasis: 'fixed_fee',
      fixedMonthlyFeeZAR: 2000,
      collectedRentZAR: 1200,
      commissionPercent: 0,
      vatApplicable: false,
      collectionModel: 'agency_trust',
    });
    expect(fixedTrustClamped.commissionExclVatZAR).toBe(2000);
    expect(fixedTrustClamped.vatAmountZAR).toBe(0);
    expect(fixedTrustClamped.totalCommissionInclVatZAR).toBe(2000);
    expect(fixedTrustClamped.netDisbursementToOwnerZAR).toBe(0);
    expect(fixedTrustClamped.settlementDirection).toBe('deducted_from_trust');

    // 3. sumContractualRentForProperty excludes vacant leases and falls back to monthlyGrossRentZAR
    expect(
      sumContractualRentForProperty(
        [
          { monthlyRentZAR: 12000, status: 'Occupied' },
          { monthlyRentZAR: 8000, status: 'Notice Given' },
          { monthlyRentZAR: 9500, status: 'Vacant' },
        ],
        50000
      )
    ).toBe(20000);
    expect(
      sumContractualRentForProperty([{ monthlyRentZAR: 9500, status: 'Vacant' }], 14500)
    ).toBe(14500);

    // 4. contractual_rent + agency_trust + VAT with partial rent collected
    const contractualTrustVat = calculateAgencyCommission({
      commissionBasis: 'contractual_rent',
      contractualRentZAR: 20000,
      collectedRentZAR: 10000,
      commissionPercent: 8,
      vatApplicable: true,
      collectionModel: 'agency_trust',
    });
    expect(contractualTrustVat.commissionBaseZAR).toBe(20000);
    expect(contractualTrustVat.commissionExclVatZAR).toBe(1600);
    expect(contractualTrustVat.vatAmountZAR).toBe(240);
    expect(contractualTrustVat.totalCommissionInclVatZAR).toBe(1840);
    expect(contractualTrustVat.netDisbursementToOwnerZAR).toBe(8160);

    // 5. contractual_rent + owner_direct + non-VAT with R 0 collected rent
    const contractualDirectNoVat = calculateAgencyCommission({
      commissionBasis: 'contractual_rent',
      contractualRentZAR: 15000,
      collectedRentZAR: 0,
      commissionPercent: 10,
      vatApplicable: false,
      collectionModel: 'owner_direct',
    });
    expect(contractualDirectNoVat.commissionExclVatZAR).toBe(1500);
    expect(contractualDirectNoVat.vatAmountZAR).toBe(0);
    expect(contractualDirectNoVat.totalCommissionInclVatZAR).toBe(1500);
    expect(contractualDirectNoVat.netDisbursementToOwnerZAR).toBe(0);
  });

  it('buildBulkCommissionPreviewRows handles fixed_fee and contractual_rent eligibility with exact server parity (P0-5)', () => {
    const makeProp = (
      id: string,
      opts: {
        basis: 'collected_rent' | 'contractual_rent' | 'fixed_fee';
        model: 'owner_direct' | 'agency_trust';
        pct: number;
        fixedFee: number | null;
        vat: boolean;
        collected: number;
        leases?: Array<{ id: string; monthlyRentZAR: number; status: 'Occupied' | 'Vacant' }>;
        grossRent?: number;
      }
    ): ManagedRentalProperty => ({
      id,
      title: `Prop ${id}`,
      address: '1 Main Rd',
      city: 'Johannesburg',
      propertyType: 'Sectional Title Apartment',
      leases: (opts.leases || []).map((l) => ({
        id: l.id,
        unitName: l.id,
        tenantName: 'Tenant',
        leaseStartDate: '2026-01-01',
        leaseEndDate: '2027-01-01',
        monthlyRentZAR: l.monthlyRentZAR,
        depositHeldZAR: l.monthlyRentZAR,
        annualEscalationPercent: 7,
        status: l.status,
      })),
      archivedLeases: [],
      applicants: [],
      monthlyGrossRentZAR: opts.grossRent ?? 0,
      paymentRecords:
        opts.collected > 0
          ? [
              {
                id: `pay-${id}`,
                propertyId: id,
                periodMonth: '2026-12',
                paymentDate: '2026-12-01',
                amountReceivedZAR: opts.collected,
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
      mandate: {
        id: `m-${id}`,
        ownerUserId: 'owner-1',
        propertyId: id,
        managerUserId: 'mgr-1',
        managerEmail: 'mgr@agency.co.za',
        accessLevel: 'full_agent',
        status: 'active',
        collectionModel: opts.model,
        commissionBasis: opts.basis,
        commissionPercent: opts.pct,
        fixedMonthlyFeeZAR: opts.fixedFee,
        vatApplicable: opts.vat,
        startsAt: '2026-01-01',
        expiresAt: '2027-12-31',
        revokedAt: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      statementIssuerProfile: {
        collectionModel: opts.model,
        entityName: 'Owner 1',
        attributionLabel: 'Owner 1',
      },
    });

    const rows = buildBulkCommissionPreviewRows({
      managedRentals: [
        makeProp('fixed-direct-0rent', {
          basis: 'fixed_fee',
          model: 'owner_direct',
          pct: 0,
          fixedFee: 1500,
          vat: true,
          collected: 0,
        }),
        makeProp('fixed-trust-0rent', {
          basis: 'fixed_fee',
          model: 'agency_trust',
          pct: 0,
          fixedFee: 1500,
          vat: true,
          collected: 0,
        }),
        makeProp('fixed-zero-fee', {
          basis: 'fixed_fee',
          model: 'owner_direct',
          pct: 0,
          fixedFee: 0,
          vat: false,
          collected: 10000,
        }),
        makeProp('contractual-active', {
          basis: 'contractual_rent',
          model: 'owner_direct',
          pct: 10,
          fixedFee: null,
          vat: false,
          collected: 0,
          leases: [
            { id: 'l1', monthlyRentZAR: 18000, status: 'Occupied' },
            { id: 'l2', monthlyRentZAR: 9000, status: 'Vacant' },
          ],
        }),
      ],
      existingInvoices: [],
      billingMonth: '2026-12',
    });

    const byId = new Map(rows.map((r) => [r.propertyId, r]));
    expect(byId.get('fixed-direct-0rent')?.eligibility).toBe('eligible');
    expect(byId.get('fixed-direct-0rent')?.totalCommissionInclVatZAR).toBe(1725);
    expect(byId.get('fixed-trust-0rent')?.eligibility).toBe('zero_rent');
    expect(byId.get('fixed-zero-fee')?.eligibility).toBe('zero_commission');
    expect(byId.get('contractual-active')?.eligibility).toBe('eligible');
    expect(byId.get('contractual-active')?.commissionBaseZAR).toBe(18000);
    expect(byId.get('contractual-active')?.totalCommissionInclVatZAR).toBe(1800);
  });

  it('caps bundled utility recoveries to contractual lease rent so commission excludes pass-through utilities (P1-1)', () => {
    const leases = [{ id: 'lease-u1', monthlyRentZAR: 18500, status: 'Occupied' }];

    // Single payment: R 18,500 rent + R 1,493.05 utilities = R 19,993.05
    const rentOnly = sumCollectedRentForPeriod(
      [{ leaseId: 'lease-u1', periodMonth: '2026-12', amountReceivedZAR: 19993.05 }],
      '2026-12',
      { leases, monthlyGrossRentZAR: 18500 }
    );
    expect(rentOnly).toBe(18500);

    const calc = calculateAgencyCommission({
      collectedRentZAR: rentOnly,
      commissionPercent: 8,
      vatApplicable: true,
      collectionModel: 'agency_trust',
    });
    expect(calc.commissionExclVatZAR).toBe(1480);
    expect(calc.vatAmountZAR).toBe(222);
    expect(calc.totalCommissionInclVatZAR).toBe(1702);
    expect(calc.netDisbursementToOwnerZAR).toBe(16798);

    // Split partial payments in the same month cannot bypass the lease cap
    const splitSameMonth = sumCollectedRentForPeriod(
      [
        { leaseId: 'lease-u1', periodMonth: '2026-12', amountReceivedZAR: 10000 },
        { leaseId: 'lease-u1', periodMonth: '2026-12', amountReceivedZAR: 9993.05 },
      ],
      '2026-12',
      { leases, monthlyGrossRentZAR: 18500 }
    );
    expect(splitSameMonth).toBe(18500);
  });

  it('attributes split-month allocations to target months and skips utility-tagged allocations (P1-1)', () => {
    const leases = [{ id: 'lease-1', monthlyRentZAR: 18500, status: 'Occupied' }];
    const paymentRecords = [
      {
        leaseId: 'lease-1',
        periodMonth: '2026-12',
        amountReceivedZAR: 38200,
        allocations: [
          { month: '2026-11', amountZAR: 18500 },
          { periodMonth: '2026-12', amountZAR: 18500 },
          { periodMonth: '2026-12', amountZAR: 1200, category: 'utilities' },
          { periodMonth: '2026-12', amountZAR: 500, type: 'utilities' },
        ],
      },
    ];

    expect(
      sumCollectedRentForPeriod(paymentRecords, '2026-11', { leases, monthlyGrossRentZAR: 18500 })
    ).toBe(18500);
    expect(
      sumCollectedRentForPeriod(paymentRecords, '2026-12', { leases, monthlyGrossRentZAR: 18500 })
    ).toBe(18500);
    expect(
      sumCollectedRentForPeriod(paymentRecords, '2026-10', { leases, monthlyGrossRentZAR: 18500 })
    ).toBe(0);
  });

  it('caps multi-unit leases independently against each lease monthlyRentZAR with archivedLeases fallback (P1-1)', () => {
    const leases = [{ id: 'lease-a', monthlyRentZAR: 10000, status: 'Occupied' as const }];
    const archivedLeases = [{ id: 'lease-b', monthlyRentZAR: 8000 }];
    const paymentRecords = [
      { leaseId: 'lease-a', periodMonth: '2026-12', amountReceivedZAR: 6000 },
      { leaseId: 'lease-a', periodMonth: '2026-12', amountReceivedZAR: 5500 }, // exceeds 10k cap
      { leaseId: 'lease-b', periodMonth: '2026-12', amountReceivedZAR: 9200 }, // exceeds 8k archived cap
    ];

    expect(
      sumCollectedRentForPeriod(paymentRecords, '2026-12', {
        leases,
        archivedLeases,
        monthlyGrossRentZAR: 20000,
      })
    ).toBe(18000);

    // Unlinked payment falls back to property contractual rent
    expect(
      sumCollectedRentForPeriod(
        [{ periodMonth: '2026-12', amountReceivedZAR: 14500 }],
        '2026-12',
        { leases, monthlyGrossRentZAR: 20000 }
      )
    ).toBe(10000);

    // Bulk preview rows automatically apply utility-stripped lease caps
    const rows = buildBulkCommissionPreviewRows({
      managedRentals: [
        {
          id: 'p-multi-cap',
          title: 'Multi Cap Prop',
          address: '1 Main Rd',
          city: 'Johannesburg',
          propertyType: 'Multi-Unit',
          leases: [
            {
              id: 'lease-a',
              unitName: 'U1',
              tenantName: 'T1',
              leaseStartDate: '2026-01-01',
              leaseEndDate: '2027-01-01',
              monthlyRentZAR: 10000,
              depositHeldZAR: 10000,
              annualEscalationPercent: 7,
              status: 'Occupied',
            },
          ],
          archivedLeases: [
            {
              id: 'lease-b',
              unitName: 'U2',
              tenantName: 'T2',
              leaseStartDate: '2025-01-01',
              leaseEndDate: '2026-12-31',
              monthlyRentZAR: 8000,
              depositHeldZAR: 8000,
              annualEscalationPercent: 7,
              status: 'Occupied',
              archivedAt: '2026-12-31T00:00:00Z',
              archivedReason: 'lease_ended',
            } as any,
          ],
          applicants: [],
          monthlyGrossRentZAR: 20000,
          paymentRecords: paymentRecords.map((p, idx) => ({
            id: `pr-${idx}`,
            propertyId: 'p-multi-cap',
            leaseId: p.leaseId,
            periodMonth: p.periodMonth,
            paymentDate: '2026-12-01',
            amountReceivedZAR: p.amountReceivedZAR,
            paymentMethod: 'EFT',
            createdAt: '2026-12-01T00:00:00Z',
          })),
          arrearsWriteOffs: [],
          arrearsOpeningBalanceZAR: 0,
          unpaidUtilityArrearsZAR: 0,
          maintenanceHistory: [],
          status: 'Occupied',
          utilityStatements: [],
          meterReadings: [],
          meterRegistry: [],
          mandate: {
            id: 'm-multi-cap',
            ownerUserId: 'owner-1',
            propertyId: 'p-multi-cap',
            managerUserId: 'mgr-1',
            managerEmail: 'mgr@agency.co.za',
            accessLevel: 'full_agent',
            status: 'active',
            collectionModel: 'owner_direct',
            commissionBasis: 'collected_rent',
            commissionPercent: 10,
            fixedMonthlyFeeZAR: null,
            vatApplicable: false,
            startsAt: '2026-01-01',
            expiresAt: '2027-12-31',
            revokedAt: null,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          statementIssuerProfile: {
            collectionModel: 'owner_direct',
            entityName: 'Owner 1',
            attributionLabel: 'Owner 1',
          },
        },
      ],
      existingInvoices: [],
      billingMonth: '2026-12',
    });

    expect(rows[0]?.collectedRentZAR).toBe(18000);
    expect(rows[0]?.totalCommissionInclVatZAR).toBe(1800);
  });

  it('summarizeManagerCommissionLedger computes period-scoped status KPIs, VAT totals, tax years, and active mandate flags', () => {
    expect(getSaTaxYearKeyForBillingMonth('2026-02')).toBe('FY2026');
    expect(getSaTaxYearKeyForBillingMonth('2026-03')).toBe('FY2027');
    expect(getSaTaxYearKeyForBillingMonth('2027-02')).toBe('FY2027');
    expect(getSaTaxYearKeyForBillingMonth('2027-03')).toBe('FY2028');
    expect(getSaTaxYearKeyForBillingMonth('invalid')).toBeNull();

    const makeInv = (
      id: string,
      mandateId: string,
      billingMonth: string,
      status: 'open' | 'acknowledged' | 'resolved',
      excl: number,
      vat: number
    ): CommissionInvoiceItem => ({
      id,
      mandateId,
      ownerUserId: 'owner-1',
      propertyId: `prop-${id}`,
      actorUserId: 'mgr-1',
      title: `INV-${id}`,
      body: null,
      status,
      createdAt: `${billingMonth}-05T09:00:00Z`,
      metadata: {
        invoiceNumber: `INV-${id}`,
        billingMonth,
        propertyTitle: `Property ${id}`,
        collectedRentZAR: 10000,
        commissionPercent: 8,
        vatApplicable: vat > 0,
        collectionModel: 'owner_direct',
        commissionExclVatZAR: excl,
        vatAmountZAR: vat,
        totalCommissionInclVatZAR: excl + vat,
        netDisbursementToOwnerZAR: 10000,
        settlementDirection: 'invoice_owner',
        paymentReference: status === 'resolved' ? `EFT-${id}` : null,
      },
    });

    const invoices: CommissionInvoiceItem[] = [
      makeInv('1', 'm-active', '2026-12', 'resolved', 1480, 222), // FY2027, 1702
      makeInv('2', 'm-revoked', '2026-11', 'acknowledged', 1000, 150), // FY2027, 1150
      makeInv('3', 'm-active', '2026-03', 'open', 2000, 300), // FY2027, 2300
      makeInv('4', 'm-revoked', '2026-02', 'resolved', 1200, 180), // FY2026, 1380
    ];

    const activeMandateIds = new Set(['m-active']);

    // All periods, all statuses
    const allSummary = summarizeManagerCommissionLedger(invoices, { activeMandateIds });
    expect(allSummary.paidTotalZAR).toBe(3082); // 1702 + 1380
    expect(allSummary.paidCount).toBe(2);
    expect(allSummary.approvedTotalZAR).toBe(1150);
    expect(allSummary.approvedCount).toBe(1);
    expect(allSummary.awaitingTotalZAR).toBe(2300);
    expect(allSummary.awaitingCount).toBe(1);
    expect(allSummary.totalExclVatZAR).toBe(5680);
    expect(allSummary.totalVatZAR).toBe(852);
    expect(allSummary.totalBilledInclVatZAR).toBe(6532);
    expect(allSummary.invoiceCount).toBe(4);
    expect(allSummary.availableMonths).toEqual(['2026-12', '2026-11', '2026-03', '2026-02']);
    expect(allSummary.availableTaxYears).toEqual([
      { key: 'FY2027', label: 'FY2027 (Mar 2026 – Feb 2027)' },
      { key: 'FY2026', label: 'FY2026 (Mar 2025 – Feb 2026)' },
    ]);
    expect(allSummary.rows.map((r) => [r.invoice.id, r.isMandateActive])).toEqual([
      ['1', true],
      ['2', false],
      ['3', true],
      ['4', false],
    ]);

    // SA tax year FY2027 + statusFilter 'resolved': KPIs stay period-scoped, rows/VAT reflect both
    const fyPaid = summarizeManagerCommissionLedger(invoices, {
      periodFilter: 'FY2027',
      statusFilter: 'resolved',
      activeMandateIds,
    });
    expect(fyPaid.paidTotalZAR).toBe(1702);
    expect(fyPaid.approvedTotalZAR).toBe(1150);
    expect(fyPaid.awaitingTotalZAR).toBe(2300);
    expect(fyPaid.totalExclVatZAR).toBe(1480);
    expect(fyPaid.totalVatZAR).toBe(222);
    expect(fyPaid.invoiceCount).toBe(1);
    expect(fyPaid.rows[0]?.invoice.id).toBe('1');

    // Exact month filter
    const nov = summarizeManagerCommissionLedger(invoices, {
      periodFilter: '2026-11',
      activeMandateIds,
    });
    expect(nov.invoiceCount).toBe(1);
    expect(nov.approvedTotalZAR).toBe(1150);
    expect(nov.paidTotalZAR).toBe(0);
    expect(nov.rows[0]?.isMandateActive).toBe(false);
  });

  it('buildManagerCommissionRegisterCsv emits exact headers, owner fallbacks, and neutralizes formula injection', () => {
    const csv = buildManagerCommissionRegisterCsv(
      [
        {
          id: 'inv-1',
          mandateId: 'm-1',
          ownerUserId: 'owner-1',
          propertyId: 'prop-1',
          actorUserId: 'mgr-1',
          title: 'INV-202612-0001',
          body: null,
          status: 'resolved',
          createdAt: '2026-12-05T10:30:00Z',
          metadata: {
            invoiceNumber: 'INV-202612-0001',
            billingMonth: '2026-12',
            propertyTitle: '=SUM(A1:A2), "Unit 4"',
            commissionBasis: 'fixed_fee',
            collectedRentZAR: 18500,
            commissionPercent: 0,
            vatApplicable: true,
            collectionModel: 'owner_direct',
            commissionExclVatZAR: 1500,
            vatAmountZAR: 225,
            totalCommissionInclVatZAR: 1725,
            netDisbursementToOwnerZAR: 18500,
            settlementDirection: 'invoice_owner',
            paymentReference: '@evil-ref',
          },
        },
        {
          id: 'inv-2',
          mandateId: 'm-revoked',
          ownerUserId: 'owner-revoked',
          propertyId: 'prop-2',
          actorUserId: 'mgr-1',
          title: 'INV-202611-0002',
          body: null,
          status: 'acknowledged',
          createdAt: '2026-11-02T08:00:00Z',
          metadata: {
            invoiceNumber: 'INV-202611-0002',
            billingMonth: '2026-11',
            propertyTitle: '+cmd|calc',
            collectedRentZAR: 12000,
            commissionPercent: 8,
            vatApplicable: false,
            collectionModel: 'agency_trust',
            commissionExclVatZAR: 960,
            vatAmountZAR: 0,
            totalCommissionInclVatZAR: 960,
            netDisbursementToOwnerZAR: 11040,
            settlementDirection: 'deducted_from_trust',
            paymentReference: null,
          },
        },
      ],
      {
        ownerNameByMandateId: new Map([['m-1', 'L&M Property Investments']]),
      }
    );

    const lines = csv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      'Invoice No,Issue Date,Owner,Property,Billing Month,Basis,Collected Rent (ZAR),Commission Excl VAT (ZAR),VAT 15% (ZAR),Total Incl VAT (ZAR),Net Owner Payout (ZAR),Status,Payment Reference'
    );
    expect(lines[1]).toContain('INV-202612-0001,2026-12-05,L&M Property Investments');
    expect(lines[1]).toContain(`"'=SUM(A1:A2), ""Unit 4"""`);
    // owner_direct invoices output 0.00 Net Owner Payout (never inflating trust payout sums)
    expect(lines[1]).toContain('Fixed Monthly Fee,18500.00,1500.00,225.00,1725.00,0.00,Paid,\'@evil-ref');
    // agency_trust invoices keep their trust Net Owner Payout
    expect(lines[2]).toContain('INV-202611-0002,2026-11-02,Property Owner,\'+cmd|calc,2026-11,Collected Rent (%),12000.00,960.00,0.00,960.00,11040.00,Approved,');

    // Leading-whitespace-padded formula strings are neutralized while exact numeric strings stay clean
    const paddedCsv = buildManagerCommissionRegisterCsv([
      {
        id: 'inv-pad',
        mandateId: 'm-1',
        ownerUserId: 'owner-1',
        propertyId: 'prop-pad',
        actorUserId: 'mgr-1',
        title: 'INV-PAD',
        body: null,
        status: 'open',
        createdAt: '2026-12-06T09:00:00Z',
        metadata: {
          invoiceNumber: 'INV-PAD',
          billingMonth: '2026-12',
          propertyTitle: ' =SUM(A1)',
          collectedRentZAR: 10000,
          commissionPercent: 10,
          vatApplicable: false,
          collectionModel: 'owner_direct',
          commissionExclVatZAR: 1000,
          vatAmountZAR: 0,
          totalCommissionInclVatZAR: 1000,
          netDisbursementToOwnerZAR: 10000,
          settlementDirection: 'invoice_owner',
          paymentReference: ' -1+1',
        },
      },
    ]);
    const paddedRow = paddedCsv.split('\n')[1];
    expect(paddedRow).toContain(`' =SUM(A1)`);
    expect(paddedRow).toContain(`' -1+1`);
    expect(paddedRow).toContain(',0.00,Awaiting Approval,');
  });
});
