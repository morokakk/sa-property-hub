import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { buildRentalsCSV } from '@/lib/export/csvExport';
import { calculatePropertyArrears, parseDateParts } from '@/lib/calculations/arrears';
import { buildTenantEftReference } from '@/lib/calculations/paymentReference';
import { formatSastDateISO, parseSaDateToISO } from '@/lib/utils/saDate';
import { parseDateString } from '@/lib/import/excelImport';
import { formatTenantAccountStatementForWhatsApp } from '@/lib/whatsappFormatter';
import { generateStatementEmailHtml } from '@/lib/email/statementEmailTemplate';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import type { ExtractedRentalUnit, RentalProperty } from '@/types';

describe('P1 #17 Remainder & P1 #14 regressions', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('#1 buildRentalsCSV live arrears & multi-unit accuracy', () => {
    it('exports live calculatePropertyArrears total instead of stale unpaidUtilityArrearsZAR and aggregates occupied multi-unit leases', () => {
      const multiUnit: RentalProperty = {
        ...INITIAL_RENTALS[0],
        id: 'csv-multi-test',
        title: 'Rosebank Three-Unit Block',
        numberOfUnits: 2, // intentionally lower than leases.length to test Math.max
        monthlyGrossRentZAR: 99999, // intentionally stale
        unpaidUtilityArrearsZAR: 1234, // intentionally stale
        arrearsOpeningBalanceZAR: 6500,
        paymentRecords: [],
        utilityStatements: [],
        leases: [
          {
            id: 'l-vacant',
            unitName: 'Unit 1',
            tenantName: 'Former Tenant',
            tenantPhone: '0820000001',
            tenantEmail: 'former@example.co.za',
            leaseStartDate: '2025-01-01',
            leaseEndDate: '2025-12-31',
            monthlyRentZAR: 10000,
            depositHeldZAR: 0,
            annualEscalationPercent: 7,
            status: 'Vacant',
          },
          {
            id: 'l-occ-2',
            unitName: 'Unit 2',
            tenantName: 'Alice Nkosi',
            tenantPhone: '0821112222',
            tenantEmail: 'alice@example.co.za',
            leaseStartDate: '2026-03-01',
            leaseEndDate: '2027-08-31',
            monthlyRentZAR: 12000,
            depositHeldZAR: 12000,
            annualEscalationPercent: 7,
            status: 'Occupied',
          },
          {
            id: 'l-occ-3',
            unitName: 'Unit 3',
            tenantName: 'Bongani Dlamini',
            tenantPhone: '0823334444',
            tenantEmail: 'bongani@example.co.za',
            leaseStartDate: '2026-01-01',
            leaseEndDate: '2027-02-28',
            monthlyRentZAR: 15000,
            depositHeldZAR: 15000,
            annualEscalationPercent: 7,
            status: 'Occupied',
          },
        ],
      };

      const liveArrears = calculatePropertyArrears(multiUnit).effectiveArrearsZAR;
      expect(liveArrears).not.toBe(1234);

      const csv = buildRentalsCSV([multiUnit]);
      const wb = XLSX.read(csv, { type: 'string', raw: true });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], {
        defval: '',
      });

      expect(rows).toHaveLength(1);
      const row = rows[0];
      expect(Number(row['Units'])).toBe(3);
      expect(row['Occupied Units']).toBe('2 / 3');
      expect(Number(row['Monthly Gross Rent (ZAR)'])).toBe(27000);
      expect(Number(row['Deposit Held (ZAR)'])).toBe(27000);
      expect(Number(row['Unpaid Tenant Utility Arrears (ZAR)'])).toBe(liveArrears);
      expect(row['Tenant Name']).toBe('Alice Nkosi | Bongani Dlamini');
      expect(row['Tenant Phone']).toBe('0821112222 | 0823334444');
      expect(row['Tenant Email']).toBe('alice@example.co.za | bongani@example.co.za');
      expect(row['Lease Start Date']).toBe('2026-01-01');
      expect(row['Lease Expiry Date']).toBe('2027-02-28');
    });
  });

  describe('#2 SA DD/MM/YYYY parsing & SAST midnight drift', () => {
    it('parses valid DD/MM/YYYY and leap dates while rejecting impossible calendar dates', () => {
      expect(parseSaDateToISO('28/02/2026')).toBe('2026-02-28');
      expect(parseSaDateToISO('29/02/2028')).toBe('2028-02-29');
      expect(parseSaDateToISO('05-11-2026')).toBe('2026-11-05');
      expect(parseSaDateToISO('2026/03/15')).toBe('2026-03-15');
      expect(parseSaDateToISO('29/02/2025')).toBeNull();
      expect(parseSaDateToISO('31/04/2026')).toBeNull();

      expect(parseDateString('28/02/2026')).toBe('2026-02-28');
      expect(parseDateString('29/02/2028')).toBe('2028-02-29');

      expect(parseDateParts('29/02/2025')).toBeNull();
      expect(parseDateParts('31/04/2026')).toBeNull();
      expect(parseDateParts('29/02/2028')?.isoDate).toBe('2028-02-29');
    });

    it('formats dates in SAST (UTC+2) without drifting backward at local midnight', () => {
      // 2026-03-01T00:00:00+02:00 === 2026-02-28T22:00:00Z
      expect(formatSastDateISO(new Date('2026-02-28T22:00:00Z'))).toBe('2026-03-01');
      expect(parseDateString(new Date('2026-02-28T22:00:00Z'))).toBe('2026-03-01');
      // 2026-03-02T00:30:00+02:00 === 2026-03-01T22:30:00Z
      expect(formatSastDateISO(new Date('2026-03-01T22:30:00Z'))).toBe('2026-03-02');
    });
  });

  describe('#3 WhatsApp vs Email EFT reference parity', () => {
    it('uses buildTenantEftReference identically across WhatsApp, Email fallback, TenantStatement, and TenantStatementViewer', () => {
      const ref = buildTenantEftReference('Unit 1', 'Thabo Mokoena');
      expect(ref).toBe('UNIT1-MOKOENA');

      const rental: RentalProperty = {
        ...INITIAL_RENTALS[0],
        leases: [
          {
            ...INITIAL_RENTALS[0].leases[0],
            unitName: 'Unit 1',
            tenantName: 'Thabo Mokoena',
          },
        ],
      };

      const whatsapp = formatTenantAccountStatementForWhatsApp(rental, {
        leaseId: rental.leases[0].id,
        month: '2026-10',
      });
      expect(whatsapp).toContain(`• Payment Reference: *${ref}*`);

      const emailHtml = generateStatementEmailHtml({
        tenantName: 'Thabo Mokoena',
        propertyName: rental.title,
        unitName: 'Unit 1',
        billingPeriod: 'October 2026',
        totalAmountDueFormatted: 'R 18 500.00',
        statementUrl: 'https://moremelaproperties.co.za/statement/abc',
        filename: 'statement.pdf',
        bankingDetails: {
          bankName: 'FNB',
          accountHolder: 'L&M Investments',
          accountNumber: '62000111222',
          branchCode: '250655',
        },
      });
      expect(emailHtml).toContain(ref);

      const tenantStmtSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/rentals/TenantStatement.tsx'),
        'utf8'
      );
      const viewerSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/statements/TenantStatementViewer.tsx'),
        'utf8'
      );
      expect(tenantStmtSrc).toContain('buildTenantEftReference(selectedLease?.unitName, selectedLease?.tenantName)');
      expect(viewerSrc).toContain('buildTenantEftReference(lease.unitName, lease.tenantName)');
    });
  });

  describe('#4 reconcileImportedRentals edge cases (#14)', () => {
    it('prevents substring collisions between "Unit 1" and "Unit 10" on both properties and leases', () => {
      const base = INITIAL_RENTALS[0];
      usePortfolioStore.setState({
        rentals: [
          {
            ...base,
            id: 'r-unit-10',
            title: 'Sunset Mews Unit 10',
            address: '10 Sunset Road, Sandton',
            monthlyGrossRentZAR: 15000,
            leases: [
              {
                ...base.leases[0],
                id: 'l-10',
                unitName: 'Unit 10',
                tenantName: 'Tenant Ten',
                monthlyRentZAR: 15000,
                status: 'Occupied',
              },
            ],
          },
        ],
      });

      const incomingUnit1: ExtractedRentalUnit = {
        propertyName: 'Sunset Mews Unit 1',
        address: '1 Sunset Road, Sandton',
        grossRentZAR: 11000,
        tenantName: 'Tenant One',
      };

      const res = usePortfolioStore.getState().reconcileImportedRentals([incomingUnit1]);
      expect(res.updatedCount).toBe(0);
      expect(res.newCount).toBe(1);

      const rentals = usePortfolioStore.getState().rentals;
      expect(rentals).toHaveLength(2);
      expect(rentals.find((r) => r.id === 'r-unit-10')?.monthlyGrossRentZAR).toBe(15000);
      expect(rentals.find((r) => r.title === 'Sunset Mews Unit 1')?.monthlyGrossRentZAR).toBe(11000);
    });

    it('preserves multi-unit gross rent when reconciling a single unit without overwriting sibling leases', () => {
      const base = INITIAL_RENTALS[0];
      usePortfolioStore.setState({
        rentals: [
          {
            ...base,
            id: 'r-block',
            title: 'Sandton Block A',
            address: '20 Rivonia Road',
            numberOfUnits: 2,
            monthlyGrossRentZAR: 25000,
            leases: [
              {
                ...base.leases[0],
                id: 'l-u1',
                unitName: 'Unit 1',
                tenantName: 'Sipho',
                monthlyRentZAR: 10000,
                status: 'Occupied',
              },
              {
                ...base.leases[0],
                id: 'l-u10',
                unitName: 'Unit 10',
                tenantName: 'Thandi',
                monthlyRentZAR: 15000,
                status: 'Occupied',
              },
            ],
          },
        ],
      });

      const unit1Update: ExtractedRentalUnit = {
        propertyName: 'Sandton Block A',
        unitName: 'Unit 1',
        grossRentZAR: 12000,
        tenantName: 'Sipho Updated',
      };

      const res = usePortfolioStore.getState().reconcileImportedRentals([unit1Update]);
      expect(res.updatedCount).toBe(1);

      const block = usePortfolioStore.getState().rentals.find((r) => r.id === 'r-block')!;
      expect(block.leases).toHaveLength(2);
      expect(block.leases.find((l) => l.unitName === 'Unit 1')?.monthlyRentZAR).toBe(12000);
      expect(block.leases.find((l) => l.unitName === 'Unit 10')?.monthlyRentZAR).toBe(15000);
      expect(block.monthlyGrossRentZAR).toBe(27000);
    });

    it('preserves existing agencyVatApplicable (both false and true) when VAT flags are omitted on import', () => {
      const base = INITIAL_RENTALS[0];
      usePortfolioStore.setState({
        rentals: [
          {
            ...base,
            id: 'r-non-vat',
            title: 'Non-VAT Agency Flat',
            address: '1 Non-VAT Lane',
            agencyVatApplicable: false,
            agencyCommissionPercent: 8,
            monthlyAgentFeeZAR: 800,
            monthlyGrossRentZAR: 10000,
            leases: [{ ...base.leases[0], id: 'l-nv', monthlyRentZAR: 10000, status: 'Occupied' }],
          },
          {
            ...base,
            id: 'r-vat',
            title: 'VAT Agency Flat',
            address: '2 VAT Lane',
            agencyVatApplicable: true,
            agencyCommissionPercent: 8,
            monthlyAgentFeeZAR: 920,
            monthlyGrossRentZAR: 10000,
            leases: [{ ...base.leases[0], id: 'l-v', monthlyRentZAR: 10000, status: 'Occupied' }],
          },
        ],
      });

      usePortfolioStore.getState().reconcileImportedRentals([
        {
          propertyName: 'Non-VAT Agency Flat',
          grossRentZAR: 10000,
          agencyCommissionZAR: 800,
        },
        {
          propertyName: 'VAT Agency Flat',
          grossRentZAR: 10000,
          agencyCommissionZAR: 920,
        },
      ]);

      const nonVat = usePortfolioStore.getState().rentals.find((r) => r.id === 'r-non-vat')!;
      const vat = usePortfolioStore.getState().rentals.find((r) => r.id === 'r-vat')!;
      expect(nonVat.agencyVatApplicable).toBe(false);
      expect(nonVat.agencyCommissionPercent).toBe(8);
      expect(vat.agencyVatApplicable).toBe(true);
      expect(vat.agencyCommissionPercent).toBe(8);
    });

    it('mints unique lease IDs across rapid same-millisecond batch imports', () => {
      vi.spyOn(Date, 'now').mockReturnValue(1760000000000);
      usePortfolioStore.setState({
        rentals: [
          {
            ...INITIAL_RENTALS[0],
            id: 'r-empty-leases',
            title: 'Empty Leases Prop',
            address: '99 Empty Rd',
            leases: [],
          },
        ],
      });

      usePortfolioStore.getState().reconcileImportedRentals([
        { propertyName: 'Empty Leases Prop', unitName: 'Unit A', grossRentZAR: 8000 },
        { propertyName: 'Empty Leases Prop', unitName: 'Unit B', grossRentZAR: 8500 },
        { propertyName: 'Brand New Rapid 1', grossRentZAR: 9000 },
        { propertyName: 'Brand New Rapid 2', grossRentZAR: 9500 },
      ]);

      const allLeaseIds = usePortfolioStore
        .getState()
        .rentals.flatMap((r) => (r.leases || []).map((l) => l.id));
      expect(allLeaseIds.length).toBe(4);
      expect(new Set(allLeaseIds).size).toBe(4);
    });
  });
});
