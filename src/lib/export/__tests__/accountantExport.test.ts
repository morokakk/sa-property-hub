import { describe, it, expect, vi, afterEach } from 'vitest';
import type { FundingSource, RentalProperty } from '@/types';
import type { CommissionInvoiceItem } from '@/types/mandates';
import {
  ACCOUNTANT_JOURNAL_HEADERS,
  buildAccountantJournalCSV,
  buildAccountantJournalRows,
  buildFundingCSV,
  escapeCSV,
  exportAccountantJournalCSV,
} from '../csvExport';

// Local-time constructor: March, April, May 2026 are in scope (SA tax year 2026/27)
const AS_OF = new Date(2026, 4, 15);

function makeRental(overrides: Partial<RentalProperty> = {}): RentalProperty {
  return {
    id: 'r1',
    title: 'Clearwater 12',
    address: '12 Clearwater Rd',
    city: 'Johannesburg',
    propertyType: 'Sectional Title Apartment',
    marketValueZAR: 1_500_000,
    purchasePriceZAR: 1_200_000,
    purchaseDate: '2020-01-01',
    outstandingBondBalanceZAR: 800_000,
    bondInterestRatePercent: 11.5,
    monthlyBondPaymentZAR: 9000,
    leases: [],
    managementType: 'Agency',
    agencyCommissionPercent: 10,
    agencyVatApplicable: true,
    monthlyGrossRentZAR: 15000,
    monthlyLeviesZAR: 1800,
    monthlyRatesTaxesZAR: 900,
    monthlyAgentFeeZAR: 0,
    monthlyMaintenanceReserveZAR: 500,
    maintenanceHistory: [],
    status: 'Occupied',
    ...overrides,
  };
}

const freeholdNoBond = () =>
  makeRental({
    id: 'r2',
    title: 'Freehold 7',
    propertyType: 'Freehold House',
    managementType: 'Self-Managed',
    outstandingBondBalanceZAR: 0,
    monthlyBondPaymentZAR: 0,
    monthlyGrossRentZAR: 8000,
    monthlyLeviesZAR: 0,
    monthlyRatesTaxesZAR: 600,
    annualBuildingInsuranceZAR: 2400,
  });

/** Minimal RFC 4180 parser for assertions */
function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

describe('Accountant GL Journal export', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('Test 1: headers and row counts', () => {
    it('emits the standard column headers', () => {
      const parsed = parseCSV(buildAccountantJournalCSV([makeRental()], AS_OF));
      expect(parsed[0]).toEqual([...ACCOUNTANT_JOURNAL_HEADERS]);
      expect(parsed[0]).toEqual([
        'Date',
        'Tracking Category (Property)',
        'Account Name',
        'Description',
        'Reference',
        'Amount (ZAR)',
        'Tax Type',
      ]);
    });

    it('single property: 3 months x (rent, agent, levies, rates, bond interest, bond principal + contra) = 21 rows', () => {
      const parsed = parseCSV(buildAccountantJournalCSV([makeRental()], AS_OF));
      expect(parsed.length - 1).toBe(21);
      expect(parsed.slice(1).every((r) => r.length === 7)).toBe(true);
    });

    it('multi property: rows are the sum of each property (21 + 12 = 33)', () => {
      const rows = buildAccountantJournalRows([makeRental(), freeholdNoBond()], AS_OF);
      expect(rows.length).toBe(33);
      expect(new Set(rows.map((r) => r.property))).toEqual(new Set(['Clearwater 12', 'Freehold 7']));
    });

    it('every Reference nets to exactly 0.00 (balanced journal)', () => {
      const rows = buildAccountantJournalRows([makeRental(), freeholdNoBond()], AS_OF);
      const totals = new Map<string, number>();
      rows.forEach((r) => totals.set(r.reference, (totals.get(r.reference) || 0) + Math.round(r.amount * 100)));
      expect(totals.size).toBeGreaterThan(0);
      totals.forEach((cents) => expect(cents).toBe(0));
    });

    it('returns only the header for an empty portfolio', () => {
      expect(parseCSV(buildAccountantJournalCSV([], AS_OF)).length).toBe(1);
    });

    it('excludes the maintenance reserve (a provision, not an expense)', () => {
      const rows = buildAccountantJournalRows([makeRental()], AS_OF);
      expect(rows.some((r) => /maintenance/i.test(r.account))).toBe(false);
    });
  });

  describe('Test 2: SA VAT tag mappings', () => {
    const rows = buildAccountantJournalRows([makeRental()], AS_OF);
    const taxFor = (account: string) => Array.from(new Set(rows.filter((r) => r.account === account).map((r) => r.taxType)));

    it('residential rent is Exempt (s12(a) SA VAT Act)', () => {
      expect(taxFor('Rental Income')).toEqual(['Exempt']);
    });
    it('agency fees are Standard (15%)', () => {
      expect(taxFor('Agent Commission Expense')).toEqual(['Standard (15%)']);
    });
    it('levies Exempt and rates Zero-Rated / Exempt', () => {
      expect(taxFor('Levies Expense')).toEqual(['Exempt']);
      expect(taxFor('Rates & Taxes')).toEqual(['Zero-Rated / Exempt']);
    });

    it('splits the bond into interest vs principal using amortisation', () => {
      const interest = rows.filter((r) => r.account === 'Bond Interest Expense');
      const principal = rows.filter((r) => r.account === 'Bond Principal Reduction');
      expect(interest.length).toBe(3);
      expect(principal.length).toBe(3);
      // current (asOf) month: 800000 * 11.5% / 12 = 7666.67 interest, 1333.33 principal
      const may = (a: { date: string }) => a.date === '2026-05-31';
      expect(interest.find(may)!.amount).toBe(7666.67);
      expect(principal.find(may)!.amount).toBe(1333.33);
      // every month's split sums to the monthly repayment
      ['2026-03-31', '2026-04-30', '2026-05-31'].forEach((d) => {
        const sum = interest.find((r) => r.date === d)!.amount + principal.find((r) => r.date === d)!.amount;
        expect(Math.round(sum * 100)).toBe(900000);
      });
    });

    it('falls back to "Mortgage Bond Repayment" when balance/rate are missing', () => {
      const r = makeRental({ outstandingBondBalanceZAR: 0, bondInterestRatePercent: 0, monthlyBondPaymentZAR: 7000 });
      const out = buildAccountantJournalRows([r], AS_OF);
      const combined = out.filter((x) => x.account === 'Mortgage Bond Repayment');
      expect(combined.length).toBe(3);
      expect(combined.every((x) => x.amount === 7000)).toBe(true);
      expect(out.some((x) => x.account === 'Bond Interest Expense')).toBe(false);
    });

    it('maps statement utilities to Standard (15%)', () => {
      const r = makeRental({
        utilityStatements: [
          {
            id: 's1',
            statementDate: '2026-04-03',
            provider: 'City of Johannesburg',
            electricityZAR: 500,
            waterZAR: 300,
            refuseZAR: 100,
            sewerageZAR: 50,
            totalDueZAR: 950,
            parsedVia: 'manual',
            createdAt: '2026-04-03T00:00:00Z',
          },
        ],
      });
      const util = buildAccountantJournalRows([r], AS_OF).filter((x) => x.account === 'Utility Recoveries / Municipal Charges');
      expect(util).toHaveLength(1);
      expect(util[0].taxType).toBe('Standard (15%)');
      expect(util[0].amount).toBe(950);
    });
  });

  describe('Test 3: raw decimal number formatting', () => {
    const csv = buildAccountantJournalCSV([makeRental()], AS_OF);
    const body = parseCSV(csv).slice(1);

    it('amount column is a plain signed decimal with 2dp (no currency, spaces or separators)', () => {
      body.forEach((r) => expect(r[5]).toMatch(/^-?\d+\.\d{2}$/));
    });

    it('renders 15000.00 (credit) rather than "R 15,000"', () => {
      const rent = body.find((r) => r[2] === 'Rental Income')!;
      expect(rent[5]).toBe('-15000.00');
      expect(csv).not.toMatch(/R\s?\d/);
      expect(csv).not.toContain('15,000');
    });

    it('renders agent commission as 1725.00 (15000 x 10% x 1.15)', () => {
      expect(body.find((r) => r[2] === 'Agent Commission Expense')![5]).toBe('1725.00');
    });

    it('never emits negative zero', () => {
      expect(csv).not.toContain('-0.00');
    });
  });

  describe('hybrid actuals, scope and encoding', () => {
    it('an actual gross_rent transaction replaces that month budget line only', () => {
      const r = makeRental({
        transactions: [
          { id: 't1', propertyId: 'r1', date: '2026-04-05', category: 'gross_rent', amountZAR: 14000 },
        ],
      });
      const rent = buildAccountantJournalRows([r], AS_OF).filter((x) => x.account === 'Rental Income');
      expect(rent).toHaveLength(3);
      const april = rent.find((x) => x.date === '2026-04-05')!;
      expect(april.reference).toBe('ACT-CLEARWATER-12-2026-04-05');
      expect(april.amount).toBe(-14000);
      expect(rent.filter((x) => x.reference.startsWith('BUD-')).map((x) => x.date).sort()).toEqual(['2026-03-31', '2026-05-31']);
    });

    it('cash-basis payment records are used when no transactions exist', () => {
      const r = makeRental({
        paymentRecords: [
          {
            id: 'p1',
            propertyId: 'r1',
            periodMonth: '2026-03',
            paymentDate: '2026-03-02',
            amountReceivedZAR: 15000,
            paymentMethod: 'EFT',
            createdAt: '2026-03-02T00:00:00Z',
          },
        ],
      });
      const rent = buildAccountantJournalRows([r], AS_OF).filter((x) => x.account === 'Rental Income');
      expect(rent.find((x) => x.date === '2026-03-02')!.reference.startsWith('ACT-')).toBe(true);
      expect(rent).toHaveLength(3);
    });

    it('a Sold property only carries budget lines up to its sold month', () => {
      const r = makeRental({ status: 'Sold', soldDate: '2026-04-20' });
      const rows = buildAccountantJournalRows([r], AS_OF);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((x) => x.date <= '2026-04-30')).toBe(true);
    });

    it('does not generate budget lines for months before purchase', () => {
      const rows = buildAccountantJournalRows([makeRental({ purchaseDate: '2026-05-01' })], AS_OF);
      expect(rows.every((x) => x.date === '2026-05-31')).toBe(true);
    });

    it('uses the previous tax year before March', () => {
      const rows = buildAccountantJournalRows([makeRental()], new Date(2027, 0, 20));
      const dates = rows.map((x) => x.date).sort();
      expect(dates[0]).toBe('2026-03-31');
      expect(dates[dates.length - 1]).toBe('2027-01-31');
    });

    it('escapes commas and quotes per RFC 4180', () => {
      const csv = buildAccountantJournalCSV([makeRental({ title: 'Unit "A", Block 2' })], AS_OF);
      expect(csv).toContain('"Unit ""A"", Block 2"');
      expect(parseCSV(csv)[1][1]).toBe('Unit "A", Block 2');
      expect(csv).toContain('\r\n');
    });

    it('downloads with a UTF-8 BOM and the dated filename', async () => {
      let captured: Blob | undefined;
      const link = { href: '', download: '', click: vi.fn() };
      vi.stubGlobal('document', { createElement: vi.fn(() => link) });
      vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
        captured = b as Blob;
        return 'blob:mock';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

      const count = exportAccountantJournalCSV([makeRental()], AS_OF);

      expect(count).toBe(21);
      expect(link.click).toHaveBeenCalledTimes(1);
      expect(link.download).toBe('sa-property-accountant-journal-2026-05-15.csv');
      const bytes = new Uint8Array(await captured!.arrayBuffer());
      expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    });

    it('emits dedicated Bond Principal Reduction (No VAT) line for extraMonthlyPaymentZAR in split-bond and combined-bond modes and balances every Reference to 0.00', () => {
      // Case 1: Split-bond mode with extraMonthlyPaymentZAR
      const splitExtra = makeRental({ extraMonthlyPaymentZAR: 2500 });
      const splitRows = buildAccountantJournalRows([splitExtra], AS_OF);
      const extraLinesSplit = splitRows.filter((r) =>
        r.description.startsWith('Voluntary extra bond principal')
      );
      expect(extraLinesSplit).toHaveLength(3);
      extraLinesSplit.forEach((line) => {
        expect(line.account).toBe('Bond Principal Reduction');
        expect(line.taxType).toBe('No VAT');
        expect(line.amount).toBe(2500);
      });

      // Verify every Reference nets to exactly 0.00
      const splitTotals = new Map<string, number>();
      splitRows.forEach((r) =>
        splitTotals.set(r.reference, (splitTotals.get(r.reference) || 0) + Math.round(r.amount * 100))
      );
      splitTotals.forEach((cents) => expect(cents).toBe(0));

      // Verify rollback incorporates extraMonthlyPaymentZAR so March opening balance > rollback without extra
      const splitNoExtraRows = buildAccountantJournalRows([makeRental()], AS_OF);
      const marInterestWithExtra = splitRows.find(
        (r) => r.date === '2026-03-31' && r.account === 'Bond Interest Expense'
      )!.amount;
      const marInterestNoExtra = splitNoExtraRows.find(
        (r) => r.date === '2026-03-31' && r.account === 'Bond Interest Expense'
      )!.amount;
      expect(marInterestWithExtra).toBeGreaterThan(marInterestNoExtra);

      // Case 2: Combined-bond fallback mode (outstanding balance/rate missing) with extraMonthlyPaymentZAR
      const combinedExtra = makeRental({
        outstandingBondBalanceZAR: 0,
        bondInterestRatePercent: 0,
        monthlyBondPaymentZAR: 7000,
        extraMonthlyPaymentZAR: 1500,
      });
      const combinedRows = buildAccountantJournalRows([combinedExtra], AS_OF);
      const extraLinesCombined = combinedRows.filter((r) =>
        r.description.startsWith('Voluntary extra bond principal')
      );
      expect(extraLinesCombined).toHaveLength(3);
      extraLinesCombined.forEach((line) => {
        expect(line.account).toBe('Bond Principal Reduction');
        expect(line.taxType).toBe('No VAT');
        expect(line.amount).toBe(1500);
      });
      expect(combinedRows.filter((r) => r.account === 'Mortgage Bond Repayment')).toHaveLength(3);

      const combinedTotals = new Map<string, number>();
      combinedRows.forEach((r) =>
        combinedTotals.set(
          r.reference,
          (combinedTotals.get(r.reference) || 0) + Math.round(r.amount * 100)
        )
      );
      combinedTotals.forEach((cents) => expect(cents).toBe(0));
    });
  });

  describe('csvExport Formula Injection Guard & Funding Headers', () => {
    it('neutralizes formula prefixes on text values while preserving pure numeric values', () => {
      expect(escapeCSV('+27 82 333 4455')).toBe("'+27 82 333 4455");
      expect(escapeCSV('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
      expect(escapeCSV('-R 5000')).toBe("'-R 5000");
      expect(escapeCSV('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
      expect(escapeCSV('\tIndented')).toBe("'\tIndented");
      expect(escapeCSV('\nNewline')).toBe('"\'\nNewline"');
      expect(escapeCSV(-12345.67)).toBe('-12345.67');
      expect(escapeCSV('-12345.67')).toBe('-12345.67');
      expect(escapeCSV(42)).toBe('42');
    });

    it('exports Facility Notes header and neutralized phone numbers in buildFundingCSV', () => {
      const sampleSource: FundingSource = {
        id: 'fund-csv-test',
        lenderName: 'Oom Piet Bezuidenhout',
        entityOrContact: 'Personal Account',
        emailPhone: '+27 82 333 4455',
        fundingType: 'Ad-hoc Friends & Family',
        capitalAmountZAR: 450_000,
        disbursementDate: '2026-04-01',
        maturityDate: '2027-04-01',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 11.5,
        paymentSchedule: 'At Exit (Maturity)',
        totalRepaidZAR: 0,
        status: 'Standby',
        notes: '=HYPERLINK("https://evil.example","Click")',
      };

      const csv = buildFundingCSV([sampleSource]);
      const rows = parseCSV(csv);
      expect(rows[0][rows[0].length - 1]).toBe('Facility Notes');
      expect(rows[0]).not.toContain('Tranche Notes');
      expect(rows[1][3]).toBe("'+27 82 333 4455");
      expect(rows[1][rows[1].length - 1]).toBe('\'=HYPERLINK("https://evil.example","Click")');
    });
  });

  describe('delegated ownerCommissionInvoices precedence & VAT tagging', () => {
    function makeOwnerInvoice(
      overrides: Partial<CommissionInvoiceItem> & {
        id: string;
        propertyId: string;
        billingMonth: string;
        totalCommissionInclVatZAR: number;
        status: CommissionInvoiceItem['status'];
        vatApplicable?: boolean;
        invoiceNumber?: string;
        paymentReference?: string | null;
        acknowledgedAt?: string | null;
        settledAt?: string | null;
      }
    ): CommissionInvoiceItem {
      const {
        id,
        propertyId,
        billingMonth,
        totalCommissionInclVatZAR,
        status,
        vatApplicable = true,
        invoiceNumber = `INV-${billingMonth.replace('-', '')}-1001`,
        paymentReference = status === 'resolved' ? 'EFT-42' : null,
        acknowledgedAt = null,
        settledAt = null,
        ...rest
      } = overrides;
      const excl = vatApplicable
        ? Math.round((totalCommissionInclVatZAR / 1.15) * 100) / 100
        : totalCommissionInclVatZAR;
      const vat = Math.round((totalCommissionInclVatZAR - excl) * 100) / 100;
      return {
        id,
        mandateId: 'm1',
        ownerUserId: 'o1',
        propertyId,
        actorUserId: 'mgr1',
        title: invoiceNumber,
        body: null,
        status,
        createdAt: `${billingMonth}-20T10:00:00Z`,
        metadata: {
          invoiceNumber,
          billingMonth,
          collectedRentZAR: 15000,
          commissionPercent: 8,
          vatApplicable,
          collectionModel: 'owner_direct',
          commissionExclVatZAR: excl,
          vatAmountZAR: vat,
          totalCommissionInclVatZAR,
          netDisbursementToOwnerZAR: 15000,
          settlementDirection: 'invoice_owner',
          paymentReference,
          acknowledgedAt,
          settledAt,
        },
        ...rest,
      };
    }

    it('replaces budgeted Agent Commission Expense with ACT- lines (incl. Self-Managed), respects vatApplicable, ignores open invoices, and stays balanced', () => {
      const prop = makeRental({
        id: 'r-del',
        title: 'Delegated Flat',
        managementType: 'Self-Managed',
        agencyCommissionPercent: 0,
        monthlyAgentFeeZAR: 0,
      });

      const invoices: CommissionInvoiceItem[] = [
        makeOwnerInvoice({
          id: 'inv-mar',
          propertyId: 'r-del',
          billingMonth: '2026-03',
          totalCommissionInclVatZAR: 1380,
          status: 'resolved',
          vatApplicable: true,
          invoiceNumber: 'INV-202603-DEL1',
          settledAt: '2026-03-28T12:00:00Z',
          paymentReference: 'PAY-MAR',
        }),
        makeOwnerInvoice({
          id: 'inv-apr',
          propertyId: 'r-del',
          billingMonth: '2026-04',
          totalCommissionInclVatZAR: 1200,
          status: 'acknowledged',
          vatApplicable: false,
          invoiceNumber: 'INV-202604-DEL1',
          acknowledgedAt: '2026-04-27T12:00:00Z',
        }),
        makeOwnerInvoice({
          id: 'inv-may-open',
          propertyId: 'r-del',
          billingMonth: '2026-05',
          totalCommissionInclVatZAR: 1100,
          status: 'open',
          vatApplicable: true,
          invoiceNumber: 'INV-202605-OPEN',
        }),
      ];

      const rows = buildAccountantJournalRows([prop], AS_OF, { ownerCommissionInvoices: invoices });
      const commRows = rows.filter((r) => r.account === 'Agent Commission Expense');

      expect(commRows).toHaveLength(2);
      const mar = commRows.find((r) => r.date === '2026-03-28')!;
      expect(mar.reference).toBe('ACT-DELEGATED-FLAT-2026-03-28');
      expect(mar.amount).toBe(1380);
      expect(mar.taxType).toBe('Standard (15%)');
      expect(mar.description).toContain('[Inv INV-202603-DEL1]');
      expect(mar.description).toContain('(Ref PAY-MAR)');

      const apr = commRows.find((r) => r.date === '2026-04-27')!;
      expect(apr.reference).toBe('ACT-DELEGATED-FLAT-2026-04-27');
      expect(apr.amount).toBe(1200);
      expect(apr.taxType).toBe('No VAT');
      expect(apr.description).toContain('[Inv INV-202604-DEL1]');

      expect(rows.some((r) => r.description.includes('INV-202605-OPEN'))).toBe(false);

      // Every Reference nets to exactly 0.00
      const totals = new Map<string, number>();
      rows.forEach((r) => totals.set(r.reference, (totals.get(r.reference) || 0) + Math.round(r.amount * 100)));
      totals.forEach((cents) => expect(cents).toBe(0));
    });

    it('enforces precedence: manual agent_commission tx beats paid invoice, and paid invoice beats uploaded utilityStatement', () => {
      const prop = makeRental({
        id: 'r-prec',
        title: 'Precedence Unit',
        transactions: [
          {
            id: 'tx-mar',
            propertyId: 'r-prec',
            date: '2026-03-10',
            category: 'agent_commission',
            amountZAR: 990,
            description: 'Manual agency fee',
          },
        ],
        utilityStatements: [
          {
            id: 'stmt-apr',
            statementDate: '2026-04-18',
            provider: 'iGrow Rentals',
            electricityZAR: 0,
            waterZAR: 0,
            refuseZAR: 0,
            sewerageZAR: 0,
            totalDueZAR: 0,
            agencyCommissionZAR: 850,
            agencyCommissionVatZAR: 110,
            parsedVia: 'manual',
            createdAt: '2026-04-18T00:00:00Z',
          },
        ],
      });

      const invoices: CommissionInvoiceItem[] = [
        makeOwnerInvoice({
          id: 'inv-mar-loser',
          propertyId: 'r-prec',
          billingMonth: '2026-03',
          totalCommissionInclVatZAR: 1400,
          status: 'resolved',
          invoiceNumber: 'INV-MAR-LOSER',
        }),
        makeOwnerInvoice({
          id: 'inv-apr-winner',
          propertyId: 'r-prec',
          billingMonth: '2026-04',
          totalCommissionInclVatZAR: 1150,
          status: 'resolved',
          invoiceNumber: 'INV-APR-WINNER',
          settledAt: '2026-04-25T09:00:00Z',
        }),
      ];

      const rows = buildAccountantJournalRows([prop], AS_OF, { ownerCommissionInvoices: invoices });
      const commRows = rows.filter((r) => r.account === 'Agent Commission Expense');

      // Mar: manual tx (990), Apr: paid invoice (1150), May: budget (1725)
      expect(commRows).toHaveLength(3);
      expect(commRows.find((r) => r.date === '2026-03-10')?.amount).toBe(990);
      expect(commRows.find((r) => r.date === '2026-04-25')?.amount).toBe(1150);
      expect(commRows.find((r) => r.date === '2026-05-31')?.amount).toBe(1725);
      expect(rows.some((r) => r.description.includes('INV-MAR-LOSER'))).toBe(false);
      expect(rows.some((r) => r.description.includes('Agent commission – Apr 2026 (statement)'))).toBe(false);
    });

    it('produces identical rows when options are omitted vs empty ownerCommissionInvoices', () => {
      const prop = makeRental();
      const withoutOptions = buildAccountantJournalRows([prop], AS_OF);
      const withEmptyOptions = buildAccountantJournalRows([prop], AS_OF, { ownerCommissionInvoices: [] });
      expect(withEmptyOptions).toEqual(withoutOptions);
    });

    it('avoids double-counting 15% VAT on flagged and legacy iGrow VAT-inclusive statements while preserving excl-VAT statements', () => {
      const prop = makeRental({
        id: 'r-vat',
        title: 'iGrow VAT Parity Unit',
        utilityStatements: [
          {
            id: 'stmt-mar-flagged',
            statementDate: '2026-03-18',
            provider: 'iGrow Rentals',
            electricityZAR: 0,
            waterZAR: 0,
            refuseZAR: 0,
            sewerageZAR: 0,
            totalDueZAR: 0,
            agencyCommissionZAR: 850.54,
            agencyCommissionVatZAR: 110.94,
            isCommissionInclusiveOfVat: true,
            parsedVia: 'regex-fallback',
            createdAt: '2026-03-18T00:00:00Z',
          },
          {
            id: 'stmt-apr-legacy',
            statementDate: '2026-04-18',
            provider: 'iGrow Rentals',
            electricityZAR: 0,
            waterZAR: 0,
            refuseZAR: 0,
            sewerageZAR: 0,
            totalDueZAR: 0,
            agencyCommissionZAR: 850.54,
            agencyCommissionVatZAR: 110.94,
            parsedVia: 'regex-fallback',
            createdAt: '2026-04-18T00:00:00Z',
          },
          {
            id: 'stmt-may-excl',
            statementDate: '2026-05-18',
            provider: 'Manual Agency',
            electricityZAR: 0,
            waterZAR: 0,
            refuseZAR: 0,
            sewerageZAR: 0,
            totalDueZAR: 0,
            agencyCommissionZAR: 1480,
            agencyCommissionVatZAR: 222,
            parsedVia: 'manual',
            createdAt: '2026-05-18T00:00:00Z',
          },
        ],
      });

      const rows = buildAccountantJournalRows([prop], AS_OF);
      const commRows = rows.filter((r) => r.account === 'Agent Commission Expense');

      expect(commRows).toHaveLength(3);
      expect(commRows.find((r) => r.date === '2026-03-18')?.amount).toBe(850.54);
      expect(commRows.find((r) => r.date === '2026-04-18')?.amount).toBe(850.54);
      expect(commRows.find((r) => r.date === '2026-05-18')?.amount).toBe(1702);
    });

    it('emits No VAT tax type on budget agent commission when agencyVatApplicable is false', () => {
      const prop = makeRental({
        id: 'r-novat',
        title: 'Non-VAT Agency Unit',
        managementType: 'Agency',
        agencyCommissionPercent: 10,
        agencyVatApplicable: false,
      });

      const rows = buildAccountantJournalRows([prop], AS_OF);
      const commRows = rows.filter((r) => r.account === 'Agent Commission Expense');
      expect(commRows).toHaveLength(3);
      expect(commRows.every((r) => r.taxType === 'No VAT')).toBe(true);
      expect(commRows.every((r) => r.amount === 1500)).toBe(true);
    });

    it('rolls bond amortisation back from referenceToday for closed prior SA tax year and clamps when referenceToday <= asOf', () => {
      const prop = makeRental({
        id: 'r-rollback',
        title: 'Closed FY2026 Unit',
        outstandingBondBalanceZAR: 800_000,
        bondInterestRatePercent: 11.5,
        monthlyBondPaymentZAR: 9_000,
      });

      const asOfClosedFy2026 = new Date(2026, 1, 28); // Feb 2026 (FY2026)
      const refTodayDec2026 = new Date(2026, 11, 29); // Dec 2026 (+10 months later)

      const rolledRows = buildAccountantJournalRows([prop], asOfClosedFy2026, {
        referenceToday: refTodayDec2026,
      });
      const unrolledRows = buildAccountantJournalRows([prop], asOfClosedFy2026);

      const febRolledInt = rolledRows.find(
        (r) => r.account === 'Bond Interest Expense' && r.date === '2026-02-28'
      )!;
      const febUnrolledInt = unrolledRows.find(
        (r) => r.account === 'Bond Interest Expense' && r.date === '2026-02-28'
      )!;
      // Rolling back from Dec 2026 to Feb 2026 yields a higher historical bond balance & higher interest
      expect(febRolledInt.amount).toBeGreaterThan(febUnrolledInt.amount);

      // Clamp: passing an earlier referenceToday must NOT roll negatively (must match unrolled)
      const clampedRows = buildAccountantJournalRows([prop], asOfClosedFy2026, {
        referenceToday: new Date(2025, 11, 1),
      });
      const febClampedInt = clampedRows.find(
        (r) => r.account === 'Bond Interest Expense' && r.date === '2026-02-28'
      )!;
      expect(febClampedInt.amount).toBe(febUnrolledInt.amount);
    });
  });
});
