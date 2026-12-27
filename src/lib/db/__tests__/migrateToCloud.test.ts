import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  mapProfile,
  mapRentals,
  mapFlips,
  extractAndMapBOQItems,
  mapFundingSources,
  mapOpportunities,
  mapTasks,
  mapSuppliers,
  migrateToCloud,
  mergeManagerAuthoredJsonbEntries,
  toDateOnly,
  PortfolioMigrationPayload,
  isStockDemoState,
} from '../migrateToCloud';
import { unmapFundingSources } from '../hydrateFromCloud';
import {
  getKnownHydratedManagerIds,
  isApplyingCloudSnapshot,
  resetKnownHydratedManagerIds,
  recordKnownHydratedManagerIds,
} from '../cloudSyncState';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_DEVELOPMENTS,
  INITIAL_OPPORTUNITIES,
  INITIAL_FUNDING,
  INITIAL_TASKS,
  INITIAL_SUPPLIERS,
  INITIAL_INVESTOR_PROFILE,
  INITIAL_MUNICIPAL_DIRECTORY,
} from '@/lib/store/initialData';
import { supabase } from '@/lib/supabaseClient';
import type {
  RentalProperty,
  FlipProject,
  OpportunityDeal,
  FundingSource,
  LocalSupplier,
  TaskItem,
  InvestorProfile,
  AnalyzerDraft,
  AiSettings,
} from '@/types';

// Mock supabase client
vi.mock('@/lib/supabaseClient', () => {
  return {
    supabase: {
      auth: {
        getUser: vi.fn(),
      },
      from: vi.fn(),
    },
  };
});

describe('migrateToCloud Payload Mappers', () => {
  const TEST_USER_ID = 'test-user-uuid-1234';
  const TEST_EMAIL = 'investor@test.co.za';

  describe('mapProfile', () => {
    it('maps investor profile and extra settings with user_id', () => {
      const profile: InvestorProfile = {
        entityName: 'Apex Properties (Pty) Ltd',
        tradingAs: 'Apex Capital',
        registrationOrId: '2022/123456/07',
        contactNumber: '+27 82 123 4567',
        email: 'apex@example.com',
        website: 'https://apex.co.za',
        physicalAddress: '12 Sandton Drive',
        bioSummary: 'Value-add property investors',
        defaultPrimeRatePercent: 11.75,
        baselineHurdleYieldPercent: 10.5,
        defaultAgentCommissionPercent: 5.5,
        defaultTaxEntityType: 'Company (27%)',
      };

      const aiSettings: AiSettings = {
        provider: 'anthropic',
        apiKey: 'sk-ant-123',
        model: 'claude-sonnet-5',
      };

      const analyzerDraft: AnalyzerDraft = {
        openMarketValue: 1500000,
        purchasePrice: 1200000,
        rehabCost: 80000,
        monthlyRent: 14000,
        monthlyLevies: 1200,
        monthlyRates: 900,
        targetExitPrice: 1800000,
        auctioneerCommission: 0,
        municipalArrears: 0,
        depositZAR: 0,
        loanToValue: 80,
      };

      const result = mapProfile(
        profile,
        {
          liquidCapitalReserve: 250000,
          rentalForecastView: 'cashflow-only',
          aiSettings,
          analyzerDraft,
        },
        TEST_USER_ID,
        TEST_EMAIL
      );

      expect(result.id).toBe(TEST_USER_ID);
      expect(result.user_id).toBe(TEST_USER_ID);
      expect(result.entity_name).toBe('Apex Properties (Pty) Ltd');
      expect(result.trading_as).toBe('Apex Capital');
      expect(result.liquid_capital_reserve_zar).toBe(250000);
      expect(result.bio_summary).toBe('Value-add property investors');
      expect(result.rental_forecast_view).toBe('cashflow-only');
      expect(result.ai_settings).toEqual({ ...aiSettings, apiKey: '' });
      expect(result.analyzer_draft).toEqual(analyzerDraft);
    });

    it('falls back gracefully when profile is undefined', () => {
      const result = mapProfile(undefined, {}, TEST_USER_ID, TEST_EMAIL);
      expect(result.id).toBe(TEST_USER_ID);
      expect(result.user_id).toBe(TEST_USER_ID);
      expect(result.entity_name).toBe('Portfolio Owner');
      expect(result.email).toBe(TEST_EMAIL);
      expect(result.liquid_capital_reserve_zar).toBe(0);
      expect(result.rental_forecast_view).toBe('wealth-only');
    });
  });

  describe('mapRentals', () => {
    it('maps rentals with user_id and converts timestamps to dates', () => {
      const rentals: RentalProperty[] = [
        {
          id: 'rental-1',
          title: 'Sandton Executive Suite',
          address: '44 Rivonia Rd',
          city: 'Sandton',
          province: 'Gauteng',
          numberOfUnits: 4,
          floorAreaSqm: 280,
          propertyType: 'Sectional Title Apartment',
          marketValueZAR: 1500000,
          purchasePriceZAR: 1200000,
          purchaseDate: '2024-05-01T00:00:00Z',
          outstandingBondBalanceZAR: 900000,
          bondInterestRatePercent: 11.5,
          monthlyBondPaymentZAR: 9500,
          monthlyGrossRentZAR: 15000,
          monthlyLeviesZAR: 2000,
          monthlyRatesTaxesZAR: 1200,
          monthlyAgentFeeZAR: 1200,
          monthlyMaintenanceReserveZAR: 500,
          status: 'Occupied',
          meterRegistry: [
            {
              id: 'meter-1',
              meterType: 'sub_meter',
              utilityType: 'water',
              meterNumber: 'WM-001',
              unitName: 'Unit 4',
              createdAt: '2026-01-01T00:00:00Z',
            },
          ],
          leases: [
            {
              id: 'lease-1',
              unitName: 'Unit 4',
              tenantName: 'John Doe',
              tenantEmail: 'john@example.com',
              leaseStartDate: '2024-06-01',
              leaseEndDate: '2025-05-31',
              monthlyRentZAR: 15000,
              depositHeldZAR: 15000,
              annualEscalationPercent: 6,
              status: 'Occupied',
            },
          ],
          applicants: [
            {
              id: 'app-1',
              unitName: 'Unit 4',
              fullName: 'Open Day Lead',
              phone: '0821234567',
              monthlyBudgetZAR: 15500,
              status: 'Viewing',
              createdAt: '2026-11-20T10:00:00Z',
            },
          ],
          maintenanceHistory: [],
        },
      ];

      const mapped = mapRentals(rentals, TEST_USER_ID);
      expect(mapped).toHaveLength(1);
      expect(mapped[0].id).toBe('rental-1');
      expect(mapped[0].user_id).toBe(TEST_USER_ID);
      expect(mapped[0].purchase_date).toBe('2024-05-01');
      expect(mapped[0].province).toBe('Gauteng');
      expect(mapped[0].number_of_units).toBe(4);
      expect(mapped[0].floor_area_sqm).toBe(280);
      expect(mapped[0].meter_registry).toEqual([
        {
          id: 'meter-1',
          meterType: 'sub_meter',
          utilityType: 'water',
          meterNumber: 'WM-001',
          unitName: 'Unit 4',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ]);
      expect(mapped[0].leases).toHaveLength(1);
      expect((mapped[0].leases as any)[0].tenantName).toBe('John Doe');
      expect(mapped[0].applicants).toHaveLength(1);
      expect((mapped[0].applicants as any)[0].fullName).toBe('Open Day Lead');
    });

    it('maps rental funding campaign fields correctly', () => {
      const rentalWithFunding: RentalProperty = {
        id: 'rental-sandhurst',
        title: 'Sandhurst Executive Suite',
        address: '35 Fredman Drive',
        city: 'Johannesburg',
        propertyType: 'Sectional Title Apartment',
        marketValueZAR: 2450000,
        purchasePriceZAR: 2100000,
        purchaseDate: '2024-05-01',
        outstandingBondBalanceZAR: 1280000,
        bondInterestRatePercent: 11.75,
        monthlyBondPaymentZAR: 13800,
        monthlyGrossRentZAR: 18500,
        monthlyLeviesZAR: 2400,
        monthlyRatesTaxesZAR: 1800,
        monthlyAgentFeeZAR: 0,
        monthlyMaintenanceReserveZAR: 1000,
        status: 'Occupied',
        leases: [],
        maintenanceHistory: [],
        fundingRequiredZAR: 1470000,
        capitalRaisedZAR: 1470000,
        primaryFunderName: 'sdfsd',
        primaryFunderContact: 'sdfsd contact',
        primaryFunderType: 'Private Lender',
        coFundersNotes: 'mmm (R 735,000)',
        promisedReturnType: 'Monthly Coupon',
        promisedReturnRatePercent: 13.5,
        promisedPayoutSchedule: 'Monthly Interest',
        securityOffered: '2nd Mortgage Bond registered over title deed',
      };

      const mapped = mapRentals([rentalWithFunding], TEST_USER_ID);
      expect(mapped).toHaveLength(1);
      expect(mapped[0].funding_required_zar).toBe(1470000);
      expect(mapped[0].capital_raised_zar).toBe(1470000);
      expect(mapped[0].primary_funder_name).toBe('sdfsd');
      expect(mapped[0].primary_funder_contact).toBe('sdfsd contact');
      expect(mapped[0].primary_funder_type).toBe('Private Lender');
      expect(mapped[0].co_funders_notes).toBe('mmm (R 735,000)');
      expect(mapped[0].promised_return_type).toBe('Monthly Coupon');
      expect(mapped[0].promised_return_rate_percent).toBe(13.5);
      expect(mapped[0].promised_payout_schedule).toBe('Monthly Interest');
      expect(mapped[0].security_offered).toBe('2nd Mortgage Bond registered over title deed');
    });

    it('returns empty array when rentals list is empty', () => {
      expect(mapRentals([], TEST_USER_ID)).toEqual([]);
    });
  });

  describe('mapFlips and extractAndMapBOQItems', () => {
    it('maps flips and extracts nested BOQ items with correct flip_id and user_id', () => {
      const flips: FlipProject[] = [
        {
          id: 'flip-101',
          title: 'Rosebank Fixer Upper',
          address: '10 Oxford Rd',
          city: 'Johannesburg',
          province: 'Gauteng',
          numberOfUnits: 2,
          floorAreaSqm: 320,
          purchaseDate: '2025-01-15',
          purchasePriceZAR: 1800000,
          acquisitionCostsZAR: 150000,
          baselineRenovationBudgetZAR: 350000,
          targetExitPriceZAR: 2800000,
          targetCompletionDate: '2025-07-31',
          currentPhase: 'Finishes & Tiling',
          status: 'Active',
          linkedFundingIds: ['fund-1'],
          occupantRisk: {
            occupancyStatus: 'unlawful_occupant',
            evictionRequired: true,
            evictionJurisdiction: 'magistrates_court',
            estimatedEvictionDelayDays: 120,
            budgetedLegalEvictionCostZAR: 40000,
            monthlySiteSecurityZAR: 3500,
            totalEvictionCarryingCostZAR: 65000,
          },
          boq: [
            {
              id: 'boq-item-1',
              category: 'Plumbing & Wet Works',
              itemDescription: 'En-suite shower refit',
              unit: 'lump sum',
              quantity: 1,
              baselineUnitCostZAR: 25000,
              baselineTotalZAR: 25000,
              actualCostZAR: 27000,
              varianceZAR: 2000,
              supplierOrContractor: 'Apex Plumbing',
              status: 'Completed',
            },
            {
              id: 'boq-item-2',
              category: 'Painting & Finishes',
              itemDescription: 'Interior Dulux repaint',
              unit: 'm2',
              quantity: 150,
              baselineUnitCostZAR: 80,
              baselineTotalZAR: 12000,
              actualCostZAR: 12000,
              varianceZAR: 0,
              supplierOrContractor: 'ProPainters',
              status: 'In Progress',
            },
          ],
        },
        {
          id: 'flip-102',
          title: 'Bryanston Cottage Modernization',
          address: '88 Bryanston Dr',
          city: 'Sandton',
          purchaseDate: '2025-02-01',
          purchasePriceZAR: 2200000,
          acquisitionCostsZAR: 180000,
          baselineRenovationBudgetZAR: 400000,
          targetExitPriceZAR: 3400000,
          targetCompletionDate: '2025-09-30',
          currentPhase: 'Acquisition & Conveyancing',
          status: 'Active',
          linkedFundingIds: [],
          boq: [],
        },
      ];

      const mappedFlips = mapFlips(flips, TEST_USER_ID);
      expect(mappedFlips).toHaveLength(2);
      expect(mappedFlips[0].id).toBe('flip-101');
      expect(mappedFlips[0].user_id).toBe(TEST_USER_ID);
      expect(mappedFlips[0].province).toBe('Gauteng');
      expect(mappedFlips[0].number_of_units).toBe(2);
      expect(mappedFlips[0].floor_area_sqm).toBe(320);
      expect(mappedFlips[0].occupant_risk).toEqual({
        occupancyStatus: 'unlawful_occupant',
        evictionRequired: true,
        evictionJurisdiction: 'magistrates_court',
        estimatedEvictionDelayDays: 120,
        budgetedLegalEvictionCostZAR: 40000,
        monthlySiteSecurityZAR: 3500,
        totalEvictionCarryingCostZAR: 65000,
      });
      expect(mappedFlips[1].occupant_risk).toBeNull();

      const mappedBOQ = extractAndMapBOQItems(flips, TEST_USER_ID);
      expect(mappedBOQ).toHaveLength(2);
      expect(mappedBOQ[0].id).toBe('boq-item-1');
      expect(mappedBOQ[0].flip_id).toBe('flip-101');
      expect(mappedBOQ[0].user_id).toBe(TEST_USER_ID);
      expect(mappedBOQ[0].actual_cost_zar).toBe(27000);
      expect(mappedBOQ[1].flip_id).toBe('flip-101');
    });
  });

  describe('mapFundingSources, mapOpportunities, mapTasks, mapSuppliers', () => {
    it('correctly attaches user_id to funding sources', () => {
      const funding: FundingSource[] = [
        {
          id: 'fund-1',
          lenderName: 'Oakhaven Capital',
          entityOrContact: 'Sarah Jenkins',
          emailPhone: 'sarah@oakhaven.co.za',
          fundingType: 'Private Lender',
          capitalAmountZAR: 1000000,
          disbursementDate: '2025-01-01',
          maturityDate: '2025-12-31',
          returnTermsType: 'Fixed Interest',
          returnRatePercent: 14.5,
          paymentSchedule: 'Monthly Interest',
          totalRepaidZAR: 0,
          status: 'Active',
        },
      ];

      const mapped = mapFundingSources(funding, TEST_USER_ID);
      expect(mapped).toHaveLength(1);
      expect(mapped[0].user_id).toBe(TEST_USER_ID);
      expect(mapped[0].capital_amount_zar).toBe(1000000);
    });

    it('correctly maps lastPaymentReference to last_payment_reference', () => {
      const funding: FundingSource[] = [
        {
          id: 'fund-1',
          lenderName: 'Johan Meyer',
          entityOrContact: 'Meyer Family Trust',
          emailPhone: 'johan@meyer.co.za',
          fundingType: 'Private Lender',
          capitalAmountZAR: 1500000,
          disbursementDate: '2026-03-01',
          maturityDate: '2026-11-30',
          returnTermsType: 'Fixed Interest',
          returnRatePercent: 14.0,
          paymentSchedule: 'Monthly Interest',
          totalRepaidZAR: 105000,
          lastPaymentReference: 'EFT-MEYER-20260901',
          status: 'Active',
        },
      ];

      const mapped = mapFundingSources(funding, TEST_USER_ID);
      expect(mapped[0].last_payment_reference).toBe('EFT-MEYER-20260901');
    });

    it('correctly maps opportunities with pipeline details', () => {
      const opps: OpportunityDeal[] = [
        {
          id: 'opp-1',
          title: 'Distressed Freehold in Fourways',
          address: '15 Sunset Ave',
          city: 'Sandton',
          province: 'Gauteng',
          source: 'Distressed Sale / Repo',
          openMarketValueZAR: 2400000,
          purchasePrice: 1700000,
          builtInEquityZAR: 700000,
          builtInEquityPercent: 29.17,
          estimatedRehabCost: 200000,
          monthlyRentalEstimate: 22000,
          monthlyLevies: 0,
          monthlyRatesTaxes: 1800,
          annualInsurance: 10000,
          managementFeePercent: 8,
          vacancyRatePercent: 5,
          targetExitPrice: 2500000,
          holdingPeriodMonths: 6,
          strategy: 'Flip',
          loanToValuePercent: 80,
          bondLTV: 80,
          depositZAR: 340000,
          interestRatePercent: 11.75,
          loanTermYears: 20,
          costs: {
            purchasePrice: 1700000,
            transferDuty: 45000,
            conveyancingFee: 32000,
            bondRegistrationFee: 28000,
            deedsOfficeFee: 1500,
            ficaSundries: 850,
            totalAcquisitionCost: 1807350,
          },
          grossYield: 15.5,
          capRate: 11.2,
          netRoi: 18.4,
          monthlyCashFlow: 4500,
          projectedFlipNetProfit: 450000,
          projectedFlipRoi: 24.8,
          occupantRisk: {
            occupancyStatus: 'unlawful_occupant',
            evictionRequired: true,
            evictionJurisdiction: 'high_court',
            estimatedEvictionDelayDays: 240,
            budgetedLegalEvictionCostZAR: 85000,
            monthlySiteSecurityZAR: 4500,
            totalEvictionCarryingCostZAR: 135000,
          },
          numberOfUnits: 4,
          floorAreaSqm: 320,
          isVatInclusiveDeveloperSale: true,
          tenantPlacementFeePercent: 8.33,
          annualSpvAdminAuditFeeZAR: 18000,
          refinanceLtvPercent: 75,
          monthlyMaintenanceReserveZAR: 1200,
          monthlyPrepaidVendingFeeZAR: 250,
          status: 'Screening',
          createdAt: '2025-03-01T10:00:00Z',
        },
      ];

      const mapped = mapOpportunities(opps, TEST_USER_ID);
      expect(mapped).toHaveLength(1);
      expect(mapped[0].user_id).toBe(TEST_USER_ID);
      expect(mapped[0].purchase_price_zar).toBe(1700000);
      expect(mapped[0].strategy).toBe('Flip');
      expect(mapped[0].occupant_risk).toEqual({
        occupancyStatus: 'unlawful_occupant',
        evictionRequired: true,
        evictionJurisdiction: 'high_court',
        estimatedEvictionDelayDays: 240,
        budgetedLegalEvictionCostZAR: 85000,
        monthlySiteSecurityZAR: 4500,
        totalEvictionCarryingCostZAR: 135000,
      });
      expect((mapped[0].costs as any).numberOfUnits).toBe(4);
      expect((mapped[0].costs as any).floorAreaSqm).toBe(320);
      expect((mapped[0].costs as any).isVatInclusiveDeveloperSale).toBe(true);
      expect((mapped[0].costs as any).tenantPlacementFeePercent).toBe(8.33);
      expect((mapped[0].costs as any).annualSpvAdminAuditFeeZAR).toBe(18000);
      expect((mapped[0].costs as any).refinanceLtvPercent).toBe(75);
      expect((mapped[0].costs as any).monthlyMaintenanceReserveZAR).toBe(1200);
      expect((mapped[0].costs as any).monthlyPrepaidVendingFeeZAR).toBe(250);
    });

    it('correctly maps tasks and suppliers', () => {
      const tasks: TaskItem[] = [
        {
          id: 'task-1',
          title: 'Lodge City Power meter dispute',
          dueDate: '2025-04-10',
          priority: 'Urgent',
          status: 'Pending',
          linkedEntity: { type: 'rental', id: 'rental-1', name: 'Sandton Suite' },
          createdAt: '2025-04-01T08:00:00Z',
        },
      ];

      const suppliers: LocalSupplier[] = [
        {
          id: 'sup-1',
          name: 'Builders Warehouse Rivonia',
          category: 'Hardware & Timber',
          branchLocation: 'Sandton',
          phone: '+27 11 555 1234',
          rating: 5,
        },
      ];

      const mappedTasks = mapTasks(tasks, TEST_USER_ID);
      expect(mappedTasks[0].user_id).toBe(TEST_USER_ID);
      expect(mappedTasks[0].due_date).toBe('2025-04-10');

      const mappedSuppliers = mapSuppliers(suppliers, TEST_USER_ID);
      expect(mappedSuppliers[0].user_id).toBe(TEST_USER_ID);
      expect(mappedSuppliers[0].name).toBe('Builders Warehouse Rivonia');
    });

    it('rounds integer fields and sanitizes supplier ratings between 1 and 5', () => {
      const suppliers: LocalSupplier[] = [
        {
          id: 'sup-float',
          name: 'Tile City',
          category: 'Tiles & Sanitary',
          branchLocation: 'Centurion',
          phone: '+27 12 000 1111',
          rating: 4.6 as any,
        },
      ];
      const mapped = mapSuppliers(suppliers, TEST_USER_ID);
      expect(mapped[0].rating).toBe(5);
    });

    it('preserves blank branchLocation as empty string instead of coercing to Johannesburg', () => {
      const suppliers: LocalSupplier[] = [
        {
          id: 'sup-blank-branch',
          name: 'Mobile Plumber',
          category: 'Maintenance & Handyman',
          branchLocation: '',
          phone: '082 111 2222',
          rating: 4,
        },
      ];
      const mapped = mapSuppliers(suppliers, TEST_USER_ID);
      expect(mapped[0].branch_location).toBe('');
    });
  });

  describe('toDateOnly Date Sanitization', () => {
    it('handles ISO timestamps, dates with times, slash formats, and invalid strings safely', () => {
      expect(toDateOnly('2026-03-20')).toBe('2026-03-20');
      expect(toDateOnly('2026-03-20T14:30:00.000Z')).toBe('2026-03-20');
      expect(toDateOnly('2026-03-20 15:45:00')).toBe('2026-03-20');
      expect(toDateOnly('2026/03/20')).toBe('2026-03-20');
      expect(toDateOnly(null)).toBeNull();
      expect(toDateOnly(undefined)).toBeNull();
      expect(toDateOnly('')).toBeNull();
      expect(toDateOnly('   ')).toBeNull();
      expect(toDateOnly('Pending')).toBeNull();
      expect(toDateOnly('Invalid Date')).toBeNull();
    });
  });

  describe('BOQ item deduplication and missing ID recovery', () => {
    it('deduplicates colliding BOQ item IDs across flips and assigns unique primary keys', () => {
      const flips: FlipProject[] = [
        {
          id: 'flip-A',
          title: 'Flip A',
          address: 'A Street',
          city: 'JHB',
          purchaseDate: '2025-01-01',
          purchasePriceZAR: 1000000,
          acquisitionCostsZAR: 50000,
          baselineRenovationBudgetZAR: 100000,
          targetExitPriceZAR: 1500000,
          targetCompletionDate: '2025-06-01',
          currentPhase: 'Strip & Demolition',
          boq: [
            {
              id: 'boq-item-duplicate',
              category: 'Plumbing & Wet Works',
              itemDescription: 'Item from Flip A',
              unit: 'unit',
              quantity: 1,
              baselineUnitCostZAR: 5000,
              baselineTotalZAR: 5000,
              actualCostZAR: 5000,
              varianceZAR: 0,
              supplierOrContractor: 'Plumber A',
              status: 'Completed',
            },
          ],
          linkedFundingIds: [],
          status: 'Active',
        },
        {
          id: 'flip-B',
          title: 'Flip B',
          address: 'B Street',
          city: 'PTA',
          purchaseDate: '2025-02-01',
          purchasePriceZAR: 1200000,
          acquisitionCostsZAR: 60000,
          baselineRenovationBudgetZAR: 150000,
          targetExitPriceZAR: 1800000,
          targetCompletionDate: '2025-08-01',
          currentPhase: 'Finishes & Tiling',
          boq: [
            {
              id: 'boq-item-duplicate', // Duplicate ID in flip B!
              category: 'Painting & Finishes',
              itemDescription: 'Item from Flip B',
              unit: 'unit',
              quantity: 2,
              baselineUnitCostZAR: 3000,
              baselineTotalZAR: 6000,
              actualCostZAR: 6000,
              varianceZAR: 0,
              supplierOrContractor: 'Painter B',
              status: 'In Progress',
            },
            {
              id: '', // Missing ID
              category: 'Kitchen & Cabinetry',
              itemDescription: 'Item without ID',
              unit: 'unit',
              quantity: 1,
              baselineUnitCostZAR: 10000,
              baselineTotalZAR: 10000,
              actualCostZAR: 10000,
              varianceZAR: 0,
              supplierOrContractor: 'Kitchen Express',
              status: 'Not Started',
            },
          ],
          linkedFundingIds: [],
          status: 'Active',
        },
      ];

      const boqItems = extractAndMapBOQItems(flips, TEST_USER_ID);
      expect(boqItems).toHaveLength(3);

      const ids = boqItems.map((b) => b.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(3); // All 3 have unique primary keys
      expect(boqItems[0].flip_id).toBe('flip-A');
      expect(boqItems[1].flip_id).toBe('flip-B');
      expect(boqItems[2].flip_id).toBe('flip-B');
    });

    it('skips flips that have no id to prevent foreign key constraint violations', () => {
      const flips: any[] = [
        {
          id: '',
          title: 'Orphan Flip',
          boq: [
            {
              id: 'orphan-boq',
              category: 'Plumbing & Wet Works',
              itemDescription: 'Orphaned item',
            },
          ],
        },
      ];
      const items = extractAndMapBOQItems(flips, TEST_USER_ID);
      expect(items).toEqual([]);
    });
  });
});

describe('migrateToCloud Execution Engine', () => {
  const TEST_USER_ID = 'user-auth-123';
  const mockUpsert = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    // Default localStorage mock in test environment
    const storage: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storage[key] || null),
      setItem: vi.fn((key: string, val: string) => {
        storage[key] = val;
      }),
      removeItem: vi.fn((key: string) => {
        delete storage[key];
      }),
      clear: vi.fn(() => {
        for (const k of Object.keys(storage)) delete storage[k];
      }),
    });

    mockUpsert.mockResolvedValue({ error: null });
    (supabase.from as any).mockReturnValue({
      upsert: mockUpsert,
    });
  });

  it('fails with NO_AUTH if user is not signed in', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: null },
      error: { message: 'Not authenticated' },
    });

    const result = await migrateToCloud();
    expect(result.success).toBe(false);
    expect(result.error).toBe('NO_AUTH');
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('fails with NO_DATA if localStorage and options are empty', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'test@example.com' } },
      error: null,
    });

    const result = await migrateToCloud();
    expect(result.success).toBe(false);
    expect(result.error).toBe('NO_DATA');
  });

  it('executes full batch upsert and sets localStorage completion flags on success', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
      error: null,
    });

    const samplePayload: PortfolioMigrationPayload = {
      investorProfile: {
        entityName: 'Cloud Property Holdings',
        registrationOrId: '2023/999999/07',
        contactNumber: '+27 83 000 0000',
        email: 'cloud@holdings.co.za',
        bioSummary: 'Test syndicate',
        defaultPrimeRatePercent: 11.75,
        baselineHurdleYieldPercent: 10,
        defaultAgentCommissionPercent: 5,
      },
      liquidCapitalReserve: 500000,
      rentals: [
        {
          id: 'rental-c1',
          title: 'Cloud Unit 1',
          address: '1 Cloud Way',
          city: 'Pretoria',
          propertyType: 'Sectional Title Apartment',
          marketValueZAR: 900000,
          purchasePriceZAR: 800000,
          purchaseDate: '2024-01-01',
          outstandingBondBalanceZAR: 600000,
          bondInterestRatePercent: 11.5,
          monthlyBondPaymentZAR: 6500,
          monthlyGrossRentZAR: 9000,
          monthlyLeviesZAR: 1200,
          monthlyRatesTaxesZAR: 800,
          monthlyAgentFeeZAR: 720,
          monthlyMaintenanceReserveZAR: 400,
          status: 'Occupied',
          leases: [],
          maintenanceHistory: [],
        },
      ],
      flips: [
        {
          id: 'flip-c1',
          title: 'Cloud Flip 1',
          address: '2 Cloud Way',
          city: 'Pretoria',
          purchaseDate: '2025-01-01',
          purchasePriceZAR: 1500000,
          acquisitionCostsZAR: 100000,
          baselineRenovationBudgetZAR: 200000,
          targetExitPriceZAR: 2200000,
          targetCompletionDate: '2025-06-30',
          currentPhase: 'Finishes & Tiling',
          status: 'Active',
          linkedFundingIds: [],
          boq: [
            {
              id: 'boq-c1',
              category: 'Kitchen & Cabinetry',
              itemDescription: 'Countertops',
              unit: 'linear m',
              quantity: 6,
              baselineUnitCostZAR: 1500,
              baselineTotalZAR: 9000,
              actualCostZAR: 9000,
              varianceZAR: 0,
              supplierOrContractor: 'Kitchen Express',
              status: 'Completed',
            },
          ],
        },
      ],
      funding: [],
      opportunities: [],
      tasks: [],
      suppliers: [],
    };

    const result = await migrateToCloud({ state: samplePayload });

    expect(result.success).toBe(true);
    expect(result.counts.profile).toBe(1);
    expect(result.counts.properties).toBe(1);
    expect(result.counts.flips).toBe(1);
    expect(result.counts.boqItems).toBe(1);

    // Verify Supabase upserts were called for profiles, properties, flips, boq_items
    expect(supabase.from).toHaveBeenCalledWith('profiles');
    expect(supabase.from).toHaveBeenCalledWith('properties');
    expect(supabase.from).toHaveBeenCalledWith('flips');
    expect(supabase.from).toHaveBeenCalledWith('boq_items');

    // Verify localStorage sync timestamp recorded
    expect(localStorage.setItem).toHaveBeenCalledWith('cloud_sync_completed', 'true');
    expect(localStorage.setItem).toHaveBeenCalledWith(
      'cloud_sync_timestamp',
      expect.any(String)
    );
  });

  it('fails cleanly and reports error if a table upsert throws an error', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
      error: null,
    });

    mockUpsert.mockResolvedValueOnce({ error: null }); // profiles ok
    mockUpsert.mockResolvedValueOnce({ error: { message: 'Database connection timeout' } }); // properties fail

    const payload: PortfolioMigrationPayload = {
      rentals: [
        {
          id: 'rental-err',
          title: 'Error Unit',
          address: 'Error St',
          city: 'JHB',
          propertyType: 'Freehold House',
          marketValueZAR: 1000000,
          purchasePriceZAR: 1000000,
          purchaseDate: '2024-01-01',
          outstandingBondBalanceZAR: 0,
          bondInterestRatePercent: 0,
          monthlyBondPaymentZAR: 0,
          monthlyGrossRentZAR: 10000,
          monthlyLeviesZAR: 0,
          monthlyRatesTaxesZAR: 1000,
          monthlyAgentFeeZAR: 800,
          monthlyMaintenanceReserveZAR: 500,
          status: 'Occupied',
          leases: [],
          maintenanceHistory: [],
        },
      ],
    };

    const result = await migrateToCloud({ state: payload });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Rentals sync failed: Database connection timeout');
    expect(localStorage.setItem).not.toHaveBeenCalledWith('cloud_sync_completed', 'true');
  });

  describe('Accidental Demo Upload Guard', () => {
    it('correctly identifies stock demo state', () => {
      expect(
        isStockDemoState({
          rentals: INITIAL_RENTALS,
          flips: INITIAL_FLIPS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(true);

      expect(
        isStockDemoState({
          rentals: [
            {
              id: 'rental-custom-xyz',
              title: 'Custom Investment',
              address: '1 Custom Rd',
              city: 'JHB',
              propertyType: 'Sectional Title Apartment',
              purchaseDate: '2024-01-01',
              marketValueZAR: 1000000,
              purchasePriceZAR: 900000,
              outstandingBondBalanceZAR: 0,
              bondInterestRatePercent: 0,
              monthlyBondPaymentZAR: 0,
              monthlyGrossRentZAR: 10000,
              monthlyLeviesZAR: 0,
              monthlyRatesTaxesZAR: 0,
              monthlyAgentFeeZAR: 0,
              monthlyMaintenanceReserveZAR: 0,
              status: 'Occupied',
              leases: [],
              maintenanceHistory: [],
            },
          ],
        })
      ).toBe(false);

      // User deletes a rental (e.g. holds only 3 of 4 units) -> should NOT be considered unmodified demo data
      expect(
        isStockDemoState({
          rentals: INITIAL_RENTALS.slice(0, 3),
          flips: INITIAL_FLIPS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(false);

      // User modifies rent of demo rental-1 without changing title -> should NOT be considered unmodified demo data
      expect(
        isStockDemoState({
          rentals: [
            {
              ...INITIAL_RENTALS[0],
              monthlyGrossRentZAR: 28_000,
            },
            ...INITIAL_RENTALS.slice(1),
          ],
          flips: INITIAL_FLIPS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(false);

      // User adds an open-day applicant to demo rental-1 -> should NOT be considered unmodified demo data
      expect(
        isStockDemoState({
          rentals: [
            {
              ...INITIAL_RENTALS[0],
              applicants: [
                {
                  id: 'app-demo-edit',
                  unitName: 'Main Unit',
                  fullName: 'Walk-in Lead',
                  phone: '0825551234',
                  monthlyBudgetZAR: 12000,
                  status: 'Viewing',
                  createdAt: '2026-11-20T10:00:00Z',
                },
              ],
            },
            ...INITIAL_RENTALS.slice(1),
          ],
          flips: INITIAL_FLIPS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(false);

      // User modifies exit price of demo flip-1 -> should NOT be considered unmodified demo data
      expect(
        isStockDemoState({
          rentals: INITIAL_RENTALS,
          flips: [
            {
              ...INITIAL_FLIPS[0],
              targetExitPriceZAR: 5_000_000,
            },
            ...INITIAL_FLIPS.slice(1),
          ],
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(false);

      // User assigns a portfolioGroup to a stock demo rental -> should NOT be considered unmodified demo data (P1-5)
      expect(
        isStockDemoState({
          rentals: [
            {
              ...INITIAL_RENTALS[0],
              portfolioGroup: 'Sandton Cluster',
            },
            ...INITIAL_RENTALS.slice(1),
          ],
          flips: INITIAL_FLIPS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(false);

      // Blank/whitespace-only portfolioGroup still counts as unmodified demo data
      expect(
        isStockDemoState({
          rentals: [
            {
              ...INITIAL_RENTALS[0],
              portfolioGroup: '   ',
            },
            ...INITIAL_RENTALS.slice(1),
          ],
          flips: INITIAL_FLIPS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(true);
    });

    it('blocks upload and returns CLOUD_PORTFOLIO_EXISTS if state is demo data and cloud records exist', async () => {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
        error: null,
      });

      const mockSelect = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ count: 2, error: null }),
      });

      (supabase.from as any).mockImplementation(() => ({
        select: mockSelect,
        upsert: mockUpsert,
      }));

      const demoPayload: PortfolioMigrationPayload = {
        rentals: INITIAL_RENTALS,
        flips: INITIAL_FLIPS,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      };

      const result = await migrateToCloud({ state: demoPayload });

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        'CLOUD_PORTFOLIO_EXISTS: Cannot overwrite cloud portfolio with default demo data.'
      );
      expect(mockUpsert).not.toHaveBeenCalled();
    });
  });

  describe('Deletion Reconciliation', () => {
    it('executes deletion reconciliation for items omitted from local payload', async () => {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
        error: null,
      });

      const mockIn = vi.fn().mockResolvedValue({ error: null });
      const mockDelete = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          in: mockIn,
        }),
      });

      const mockSelect = vi.fn().mockReturnValue({
        eq: vi.fn().mockImplementation(() =>
          Promise.resolve({
            data: [{ id: 'rental-custom-keep-1' }, { id: 'rental-stale-delete-2' }],
            error: null,
          })
        ),
      });

      (supabase.from as any).mockImplementation(() => ({
        upsert: mockUpsert,
        select: mockSelect,
        delete: mockDelete,
      }));

      const customPayload: PortfolioMigrationPayload = {
        rentals: [
          {
            id: 'rental-custom-keep-1',
            title: 'Kept Unit',
            address: '10 Kept Rd',
            city: 'JHB',
            propertyType: 'Sectional Title Apartment',
            purchaseDate: '2024-01-01',
            marketValueZAR: 1200000,
            purchasePriceZAR: 1000000,
            outstandingBondBalanceZAR: 0,
            bondInterestRatePercent: 0,
            monthlyBondPaymentZAR: 0,
            monthlyGrossRentZAR: 12000,
            monthlyLeviesZAR: 0,
            monthlyRatesTaxesZAR: 0,
            monthlyAgentFeeZAR: 0,
            monthlyMaintenanceReserveZAR: 0,
            status: 'Occupied',
            leases: [],
            maintenanceHistory: [],
          },
        ],
      };

      const result = await migrateToCloud({ state: customPayload });

      expect(result.success).toBe(true);
      expect(mockDelete).toHaveBeenCalled();
      expect(mockIn).toHaveBeenCalledWith('id', ['rental-stale-delete-2']);
      expect(localStorage.setItem).toHaveBeenCalledWith('last_sync_user_id', TEST_USER_ID);
    });

    it('guards against empty-array deletion wipe when cloud items exist', async () => {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
        error: null,
      });

      const mockDelete = vi.fn();
      const mockSelect = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({
          data: [{ id: 'cloud-prop-1' }, { id: 'cloud-prop-2' }],
          error: null,
        }),
      });

      (supabase.from as any).mockImplementation(() => ({
        upsert: mockUpsert,
        select: mockSelect,
        delete: mockDelete,
      }));

      const emptyPayload: PortfolioMigrationPayload = {
        rentals: [],
      };

      const result = await migrateToCloud({ state: emptyPayload });

      expect(result.success).toBe(true);
      expect(mockDelete).not.toHaveBeenCalled();
    });

    it('detects modified development commentsLedger in isStockDemoState and syncs comments_ledger during migration', async () => {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
        error: null,
      });

      const modifiedDev = {
        id: 'dev-1',
        title: 'Ferndale 6-Unit Cluster Subdivision',
        address: '42 Main Avenue, Ferndale',
        city: 'Randburg',
        developmentType: 'Subdivision & Cluster' as const,
        isVatRegisteredDeveloper: true,
        currentPhase: 'Feasibility' as const,
        preApprovalMonths: 6,
        constructionMonths: 10,
        sellDownMonths: 4,
        landPurchasePriceZAR: 1_850_000,
        acquisitionCostsZAR: 95_000,
        sec118ArrearsZAR: 0,
        softCosts: {
          townPlannerZAR: 65_000,
          architectZAR: 165_000,
          structuralCivilEngineerZAR: 110_000,
          quantitySurveyorZAR: 85_000,
          nhbrcEnrolmentFeeZAR: 42_000,
          councilBulkContributionsZAR: 180_000,
          planScrutinyAndSubdivisionFeesZAR: 28_000,
          marketingAndShowUnitZAR: 45_000,
        },
        totalBuildableAreaSqm: 540,
        budgetedHardCostPerSqmZAR: 9_800,
        contingencyPercent: 7.5,
        boqItems: [],
        monthlyPreApprovalHoldingBurnZAR: 14_500,
        monthlyConstructionHoldingBurnZAR: 26_000,
        developmentFacilityLimitZAR: 5_200_000,
        developmentFacilityDrawnZAR: 850_000,
        developmentFacilityRepaidZAR: 0,
        preSalesHurdlePercent: 60,
        approvals: {} as any,
        units: [],
        commentsLedger: [
          {
            id: 'custom-user-note-1',
            authorName: 'Custom User',
            authorRole: 'Lead Sponsor' as const,
            sectionTag: 'General' as const,
            message: 'Modified ledger comment marks project as customized',
            status: 'Pending' as const,
            createdAt: '2026-11-10T10:00:00.000Z',
          },
        ],
      };

      expect(
        isStockDemoState({
          rentals: INITIAL_RENTALS,
          flips: INITIAL_FLIPS,
          developments: [modifiedDev],
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(false);

      const res = await migrateToCloud({
        state: {
          developments: [modifiedDev],
        },
      });
      expect(res.success).toBe(true);
      expect(supabase.from).toHaveBeenCalledWith('developments');
    });

    it('passes onConflict user_id,id to upsert on composite-PK tables and propagates developments upsert errors', async () => {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
        error: null,
      });

      const localUpsert = vi.fn().mockResolvedValue({ error: null });
      (supabase.from as any).mockImplementation(() => ({
        upsert: localUpsert,
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ in: vi.fn().mockResolvedValue({ error: null }) }),
        }),
      }));

      const okRes = await migrateToCloud({
        state: {
          rentals: [INITIAL_RENTALS[0]],
          developments: [
            {
              id: 'dev-custom-conflict-1',
              title: 'Composite PK Dev',
              address: '1 Main Rd',
              city: 'Johannesburg',
              developmentType: 'Subdivision & Cluster',
              isVatRegisteredDeveloper: true,
              currentPhase: 'Feasibility',
              preApprovalMonths: 6,
              constructionMonths: 10,
              sellDownMonths: 4,
              landPurchasePriceZAR: 1_000_000,
              acquisitionCostsZAR: 50_000,
              sec118ArrearsZAR: 0,
              softCosts: {
                townPlannerZAR: 0,
                architectZAR: 0,
                structuralCivilEngineerZAR: 0,
                quantitySurveyorZAR: 0,
                nhbrcEnrolmentFeeZAR: 0,
                councilBulkContributionsZAR: 0,
                planScrutinyAndSubdivisionFeesZAR: 0,
                marketingAndShowUnitZAR: 0,
              },
              totalBuildableAreaSqm: 400,
              budgetedHardCostPerSqmZAR: 9500,
              contingencyPercent: 5,
              boqItems: [],
              monthlyPreApprovalHoldingBurnZAR: 10_000,
              monthlyConstructionHoldingBurnZAR: 20_000,
              developmentFacilityLimitZAR: 3_000_000,
              developmentFacilityDrawnZAR: 0,
              developmentFacilityRepaidZAR: 0,
              preSalesHurdlePercent: 50,
              approvals: {} as any,
              units: [],
            },
          ],
        },
      });

      expect(okRes.success).toBe(true);
      expect(localUpsert).toHaveBeenCalledWith(expect.any(Array), { onConflict: 'user_id,id' });

      // Developments error must fail migrateToCloud instead of being swallowed
      localUpsert
        .mockResolvedValueOnce({ error: null }) // profiles
        .mockResolvedValueOnce({ error: { message: 'Developments constraint violation' } }); // developments

      const errRes = await migrateToCloud({
        state: {
          developments: [
            {
              id: 'dev-err-1',
              title: 'Failing Dev',
              address: '2 Main Rd',
              city: 'Johannesburg',
              developmentType: 'Subdivision & Cluster',
              isVatRegisteredDeveloper: true,
              currentPhase: 'Feasibility',
              preApprovalMonths: 6,
              constructionMonths: 10,
              sellDownMonths: 4,
              landPurchasePriceZAR: 1_000_000,
              acquisitionCostsZAR: 50_000,
              sec118ArrearsZAR: 0,
              softCosts: {
                townPlannerZAR: 0,
                architectZAR: 0,
                structuralCivilEngineerZAR: 0,
                quantitySurveyorZAR: 0,
                nhbrcEnrolmentFeeZAR: 0,
                councilBulkContributionsZAR: 0,
                planScrutinyAndSubdivisionFeesZAR: 0,
                marketingAndShowUnitZAR: 0,
              },
              totalBuildableAreaSqm: 400,
              budgetedHardCostPerSqmZAR: 9500,
              contingencyPercent: 5,
              boqItems: [],
              monthlyPreApprovalHoldingBurnZAR: 10_000,
              monthlyConstructionHoldingBurnZAR: 20_000,
              developmentFacilityLimitZAR: 3_000_000,
              developmentFacilityDrawnZAR: 0,
              developmentFacilityRepaidZAR: 0,
              preSalesHurdlePercent: 50,
              approvals: {} as any,
              units: [],
            },
          ],
        },
      });

      expect(errRes.success).toBe(false);
      expect(errRes.error).toContain('Developments sync failed: Developments constraint violation');
    });

    it('maps proposalOverridesByDealId into profile and marks state as non-stock-demo', () => {
      const overrides = {
        'flip-custom-1': {
          executiveSummary: 'Custom pitch executive summary',
          updatedAt: '2026-11-30T10:00:00.000Z',
        },
      };

      const profileInsert = mapProfile(
        INITIAL_INVESTOR_PROFILE,
        { proposalOverridesByDealId: overrides },
        TEST_USER_ID,
        'investor@test.co.za'
      );
      expect(profileInsert.proposal_copy_overrides).toEqual(overrides);

      const defaultProfileInsert = mapProfile(INITIAL_INVESTOR_PROFILE, {}, TEST_USER_ID, 'investor@test.co.za');
      expect(defaultProfileInsert.proposal_copy_overrides).toEqual({});

      expect(
        isStockDemoState({
          rentals: INITIAL_RENTALS,
          flips: INITIAL_FLIPS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
          proposalOverridesByDealId: overrides,
        })
      ).toBe(false);
    });

    it('skips public.properties upsert and reconciliation when dirtySlices only includes non-rental slices, and syncs all tables when omitted', async () => {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: TEST_USER_ID, email: 'investor@test.co.za' } },
        error: null,
      });

      const upsertedTables: string[] = [];
      const reconciledTables: string[] = [];

      (supabase.from as any).mockImplementation((table: string) => ({
        upsert: vi.fn().mockImplementation(async () => {
          upsertedTables.push(table);
          return { error: null };
        }),
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockImplementation(async () => {
            reconciledTables.push(table);
            return { data: [], error: null };
          }),
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({ error: null }),
          }),
        }),
      }));

      const nonDemoPayload: PortfolioMigrationPayload = {
        investorProfile: { ...INITIAL_INVESTOR_PROFILE, entityName: 'Custom Holdings (Pty) Ltd' },
        rentals: [
          {
            ...INITIAL_RENTALS[0],
            id: 'custom-rental-1',
            title: 'Custom Rental Unit',
          },
        ],
        flips: [
          {
            ...INITIAL_FLIPS[0],
            id: 'custom-flip-1',
            title: 'Custom Flip Project',
          },
        ],
        opportunities: [
          {
            id: 'custom-opp-1',
            title: 'Custom Deal',
            address: '10 Main Rd',
            city: 'Johannesburg',
            propertyType: 'Freehold House',
            strategy: 'Flip',
            source: 'Private Treaty',
            openMarketValueZAR: 1_500_000,
            purchasePriceZAR: 1_100_000,
            rehabCostZAR: 150_000,
            monthlyRentZAR: 12_000,
            monthlyLeviesZAR: 0,
            monthlyRatesZAR: 1_200,
            targetExitPriceZAR: 1_700_000,
            status: 'Analyzing',
          } as any,
        ],
      };

      // 1. Partial sync: only flips & opportunities are dirty
      const partialRes = await migrateToCloud({
        state: nonDemoPayload,
        dirtySlices: new Set(['flips', 'opportunities']),
      });

      expect(partialRes.success).toBe(true);
      expect(upsertedTables).toContain('flips');
      expect(upsertedTables).toContain('opportunities');
      expect(upsertedTables).not.toContain('properties');
      expect(upsertedTables).not.toContain('profiles');
      expect(reconciledTables).not.toContain('properties');
      expect(partialRes.counts.properties).toBe(0);
      expect(partialRes.counts.flips).toBe(1);
      expect(partialRes.counts.opportunities).toBe(1);

      // 2. Full sync: dirtySlices omitted -> all tables including properties & profiles sync
      upsertedTables.length = 0;
      reconciledTables.length = 0;

      const fullRes = await migrateToCloud({
        state: nonDemoPayload,
      });

      expect(fullRes.success).toBe(true);
      expect(upsertedTables).toContain('profiles');
      expect(upsertedTables).toContain('properties');
      expect(upsertedTables).toContain('flips');
      expect(upsertedTables).toContain('opportunities');
      expect(reconciledTables).toContain('properties');
      expect(fullRes.counts.properties).toBe(1);
    });
  });

  describe('Manager JSONB Overwrite Guard without Zombie Deletes (P0-4)', () => {
    beforeEach(() => {
      resetKnownHydratedManagerIds();
    });

    it('preserves concurrent manager-authored entries while respecting intentional owner deletions', () => {
      const localRow = {
        id: 'rental-1',
        payment_records: [{ id: 'pay-owner', amountReceivedZAR: 10000 }],
        maintenance_history: [],
        meter_readings: [],
        applicants: [],
      };

      const cloudRow = {
        id: 'rental-1',
        payment_records: [
          { id: 'pay-owner', amountReceivedZAR: 10000 },
          { id: 'pay-mgr-new', amountReceivedZAR: 5000, loggedByRole: 'manager' },
          { id: 'pay-mgr-deleted', amountReceivedZAR: 2000, loggedByRole: 'manager' },
          { id: 'pay-owner-deleted', amountReceivedZAR: 1000 },
        ],
        maintenance_history: [
          { id: 'maint-mgr-new', issueDescription: 'Burst pipe', loggedByRole: 'manager' },
        ],
        meter_readings: [
          { id: 'meter-mgr-new', readingValue: 500, loggedByRole: 'manager' },
        ],
        applicants: [
          { id: 'appl-mgr-new', fullName: 'Naledi', loggedByManager: true },
          { id: 'appl-mgr-deleted', fullName: 'Old Lead', loggedByManager: true },
        ],
      };

      const knownHydrated = new Set(['pay-mgr-deleted', 'appl-mgr-deleted']);
      const result = mergeManagerAuthoredJsonbEntries(localRow, cloudRow, knownHydrated);

      expect(result.didMerge).toBe(true);
      expect(result.newlyMergedIds.sort()).toEqual([
        'appl-mgr-new',
        'maint-mgr-new',
        'meter-mgr-new',
        'pay-mgr-new',
      ]);

      // Preserved concurrent manager writes
      expect((result.mergedRow.payment_records as any[]).map((x) => x.id)).toEqual([
        'pay-owner',
        'pay-mgr-new',
      ]);
      expect((result.mergedRow.maintenance_history as any[]).map((x) => x.id)).toEqual([
        'maint-mgr-new',
      ]);
      expect((result.mergedRow.meter_readings as any[]).map((x) => x.id)).toEqual([
        'meter-mgr-new',
      ]);
      expect((result.mergedRow.applicants as any[]).map((x) => x.id)).toEqual(['appl-mgr-new']);

      // Intentional owner deletions (in knownHydratedManagerIds) & owner-authored missing rows stay deleted
      expect((result.mergedRow.payment_records as any[]).some((x) => x.id === 'pay-mgr-deleted')).toBe(false);
      expect((result.mergedRow.payment_records as any[]).some((x) => x.id === 'pay-owner-deleted')).toBe(false);
      expect((result.mergedRow.applicants as any[]).some((x) => x.id === 'appl-mgr-deleted')).toBe(false);

      // Purity: inputs not mutated
      expect(localRow.payment_records).toHaveLength(1);
      expect(knownHydrated.has('pay-mgr-new')).toBe(false);
    });

    it('fetches cloud JSONB before properties upsert, merges concurrent manager writes, and syncs them into usePortfolioStore without triggering push', async () => {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: TEST_USER_ID, email: 'owner@example.com' } },
        error: null,
      });

      const localRental: RentalProperty = {
        ...INITIAL_RENTALS[0],
        id: 'rental-sync-1',
        title: 'Owner Edited Title',
        paymentRecords: [
          {
            id: 'pay-owner-1',
            propertyId: 'rental-sync-1',
            periodMonth: '2026-12',
            paymentDate: '2026-12-01',
            amountReceivedZAR: 10000,
            paymentMethod: 'EFT',
            createdAt: '2026-12-01T00:00:00Z',
          },
        ],
        maintenanceHistory: [],
        meterReadings: [],
        applicants: [],
      };

      // Simulate one previously hydrated manager entry the owner intentionally deleted
      recordKnownHydratedManagerIds(['pay-mgr-old-deleted']);
      usePortfolioStore.setState({ rentals: [localRental] });

      let upsertedProps: any[] = [];
      let sawApplyingFlagDuringStoreUpdate = false;
      const unsub = usePortfolioStore.subscribe(() => {
        if (isApplyingCloudSnapshot.current) {
          sawApplyingFlagDuringStoreUpdate = true;
        }
      });

      (supabase.from as any).mockImplementation((table: string) => {
        if (table === 'properties') {
          return {
            select: vi.fn().mockImplementation((cols: string) => ({
              eq: vi.fn().mockReturnValue({
                in: vi.fn().mockResolvedValue({
                  data: cols.includes('payment_records')
                    ? [
                        {
                          id: 'rental-sync-1',
                          payment_records: [
                            { id: 'pay-mgr-concurrent', amountReceivedZAR: 5000, loggedByRole: 'manager' },
                            { id: 'pay-mgr-old-deleted', amountReceivedZAR: 3000, loggedByRole: 'manager' },
                          ],
                          maintenance_history: [
                            { id: 'maint-mgr-concurrent', issueDescription: 'Gate motor', loggedByRole: 'manager' },
                          ],
                          meter_readings: [],
                          applicants: [],
                        },
                      ]
                    : [],
                  error: null,
                }),
                then: (resolve: any) => Promise.resolve({ data: [{ id: 'rental-sync-1' }], error: null }).then(resolve),
              }),
            })),
            upsert: vi.fn().mockImplementation(async (rows: any[]) => {
              upsertedProps = rows;
              return { error: null };
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({ in: vi.fn().mockResolvedValue({ error: null }) }),
            }),
          };
        }
        return {
          upsert: vi.fn().mockResolvedValue({ error: null }),
          select: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }),
        };
      });

      try {
        const res = await migrateToCloud({
          state: { rentals: [localRental] },
          dirtySlices: new Set(['rentals']),
        });
        expect(res.success).toBe(true);
        expect(upsertedProps).toHaveLength(1);
        expect(upsertedProps[0].payment_records.map((p: any) => p.id)).toEqual([
          'pay-owner-1',
          'pay-mgr-concurrent',
        ]);
        expect(upsertedProps[0].maintenance_history.map((m: any) => m.id)).toEqual([
          'maint-mgr-concurrent',
        ]);

        // Store updated under isApplyingCloudSnapshot.current = true
        expect(sawApplyingFlagDuringStoreUpdate).toBe(true);
        const syncedRental = usePortfolioStore.getState().rentals.find((r) => r.id === 'rental-sync-1')!;
        expect(syncedRental.paymentRecords?.map((p) => p.id)).toEqual([
          'pay-owner-1',
          'pay-mgr-concurrent',
        ]);
        expect(syncedRental.maintenanceHistory.map((m) => m.id)).toEqual(['maint-mgr-concurrent']);
        expect(getKnownHydratedManagerIds().has('pay-mgr-concurrent')).toBe(true);
      } finally {
        unsub();
      }
    });
  });

  describe('Batch 1 DB Fixes (P1-04 statementToken & P1-06 drawnAmountZAR)', () => {
    it('mints statementTokens on cloud-mapped leases and archivedLeases without mutating initialData or breaking isStockDemoState (P1-04)', () => {
      const origTokenBefore = INITIAL_RENTALS[0].leases[0]?.statementToken;
      const mapped = mapRentals(INITIAL_RENTALS, TEST_USER_ID);
      expect(INITIAL_RENTALS[0].leases[0]?.statementToken).toBe(origTokenBefore);

      const firstMappedLeases = mapped[0].leases as Array<{ id: string; statementToken?: string }>;
      expect(firstMappedLeases.length).toBeGreaterThan(0);
      expect(firstMappedLeases[0].statementToken).toBeTruthy();

      const rentalWithArchived = INITIAL_RENTALS.find((r) => (r.archivedLeases || []).length > 0)!;
      const mappedWithArchived = mapped.find((m) => m.id === rentalWithArchived.id)!;
      const archivedLeases = mappedWithArchived.archived_leases as Array<{ statementToken?: string }>;
      expect(archivedLeases[0].statementToken).toBeTruthy();

      const tokenizedRentals = INITIAL_RENTALS.map((r) => ({
        ...r,
        leases: (r.leases || []).map((l) => ({ ...l, statementToken: `tok-${l.id}` })),
        archivedLeases: (r.archivedLeases || []).map((l) => ({ ...l, statementToken: `tok-${l.id}` })),
      }));
      expect(
        isStockDemoState({
          rentals: tokenizedRentals,
          flips: INITIAL_FLIPS,
          developments: INITIAL_DEVELOPMENTS,
          opportunities: INITIAL_OPPORTUNITIES,
          funding: INITIAL_FUNDING,
          tasks: INITIAL_TASKS,
          suppliers: INITIAL_SUPPLIERS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
        })
      ).toBe(true);
    });

    it('round-trips FundingSource.drawnAmountZAR across 0, positive partial drawdown, and undefined/null (P1-06)', () => {
      const base: FundingSource = {
        id: 'fund-drawn-1',
        lenderName: 'Test Bank',
        entityOrContact: 'Credit Desk',
        emailPhone: 'credit@bank.co.za',
        fundingType: 'Private Lender',
        capitalAmountZAR: 3_000_000,
        disbursementDate: '2026-01-10',
        maturityDate: '2027-01-10',
        returnTermsType: 'Fixed Interest',
        returnRatePercent: 12,
        paymentSchedule: 'Monthly Interest',
        totalRepaidZAR: 0,
        status: 'Active',
      };

      const mapped = mapFundingSources(
        [
          { ...base, id: 'f-zero', drawnAmountZAR: 0 },
          { ...base, id: 'f-part', drawnAmountZAR: 1_250_000 },
          { ...base, id: 'f-undef', drawnAmountZAR: undefined },
        ],
        TEST_USER_ID
      );

      expect(mapped[0].drawn_amount_zar).toBe(0);
      expect(mapped[1].drawn_amount_zar).toBe(1_250_000);
      expect(mapped[2].drawn_amount_zar).toBeNull();

      const unmapped = unmapFundingSources(mapped as any);
      expect(unmapped[0].drawnAmountZAR).toBe(0);
      expect(unmapped[1].drawnAmountZAR).toBe(1_250_000);
      expect(unmapped[2].drawnAmountZAR).toBeUndefined();
    });
  });

  describe('Batch A Mapper Parity (S3-01, S3-02, S3-03)', () => {
    it('packs OpportunityDeal 6 underwriting fields and strips stale linkedEntity recurrence keys on mapTasks (S3-01, S3-02)', () => {
      const opp: OpportunityDeal = {
        id: 'opp-s301',
        title: '12-Unit Block',
        address: '10 Main St',
        city: 'Johannesburg',
        province: 'Gauteng',
        source: 'Direct Owner',
        openMarketValueZAR: 8_000_000,
        purchasePrice: 6_000_000,
        builtInEquityZAR: 2_000_000,
        builtInEquityPercent: 25,
        estimatedRehabCost: 0,
        monthlyRentalEstimate: 90_000,
        monthlyLevies: 0,
        monthlyRatesTaxes: 4_000,
        monthlyMaintenanceReserveZAR: 1_500,
        monthlyPrepaidVendingFeeZAR: 250,
        numberOfUnits: 12,
        floorAreaSqm: 720,
        isVatInclusiveDeveloperSale: true,
        tenantPlacementFeePercent: 8,
        annualInsurance: 12_000,
        managementFeePercent: 8,
        vacancyRatePercent: 5,
        targetExitPrice: 8_000_000,
        exitCommissionPercent: 5.75,
        holdingPeriodMonths: 12,
        strategy: 'Rental',
        monthlyHoldingCostZAR: 0,
        monthlyBondPaymentZAR: 0,
        monthlyOtherHoldingCostZAR: 0,
        loanToValuePercent: 80,
        bondLTV: 80,
        depositZAR: 0,
        interestRatePercent: 11.75,
        loanTermYears: 20,
        annualCapitalGrowthPercent: 5,
        annualRentalEscalationPercent: 6,
        annualExpenseInflationPercent: 6,
        bondTermYears: 20,
        auctioneerCommissionZAR: 0,
        municipalArrearsZAR: 0,
        grossYield: 10,
        capRate: 8,
        netRoi: 12,
        monthlyCashFlow: 0,
        initialCapitalRequired: 0,
        projectedFlipNetProfit: 0,
        projectedFlipRoi: 0,
        fundingRequiredZAR: 0,
        capitalRaisedZAR: 0,
        promisedReturnRatePercent: 0,
        amenityScorecard: {} as any,
        costs: {} as any,
        ancillaryIncomes: [],
        status: 'Screening',
        createdAt: '2026-12-01T00:00:00Z',
      };
      const [mappedOpp] = mapOpportunities([opp], TEST_USER_ID);
      expect(mappedOpp.costs).toMatchObject({
        numberOfUnits: 12,
        floorAreaSqm: 720,
        isVatInclusiveDeveloperSale: true,
        monthlyMaintenanceReserveZAR: 1_500,
        monthlyPrepaidVendingFeeZAR: 250,
        tenantPlacementFeePercent: 8,
      });

      const disabledWithStaleLinked: TaskItem = {
        id: 'task-stale-rec',
        title: 'One-off inspection',
        dueDate: '2026-12-30',
        priority: 'Medium',
        status: 'Pending',
        recurrence: 'None',
        linkedEntity: {
          type: 'general',
          name: 'General',
          recurrence: 'Monthly',
          recurrenceEndDate: '2027-06-30',
          recurrenceGroupId: 'grp-stale',
        } as any,
        createdAt: '2026-12-01T00:00:00Z',
      };
      const [mappedTask] = mapTasks([disabledWithStaleLinked], TEST_USER_ID);
      expect((mappedTask.linked_entity as any).recurrence).toBeUndefined();
      expect((mappedTask.linked_entity as any).recurrenceEndDate).toBeUndefined();
      expect((mappedTask.linked_entity as any).recurrenceGroupId).toBeUndefined();
    });

    it('serializes municipalDirectory in mapProfile and marks customized directory as non-stock-demo (S3-03)', () => {
      const customDirectory = [
        ...INITIAL_MUNICIPAL_DIRECTORY,
        {
          id: 'muni-custom-1',
          municipality: 'City of Test',
          city: 'Johannesburg',
          province: 'Gauteng',
          department: 'Billing',
          email: 'billing@test.gov.za',
          isCustom: true,
        },
      ];

      const profileRow = mapProfile(
        INITIAL_INVESTOR_PROFILE,
        { municipalDirectory: customDirectory as any },
        TEST_USER_ID,
        'investor@test.co.za'
      );
      expect(profileRow.municipal_directory).toEqual(customDirectory);

      const defaultProfileRow = mapProfile(
        INITIAL_INVESTOR_PROFILE,
        {},
        TEST_USER_ID,
        'investor@test.co.za'
      );
      expect(defaultProfileRow.municipal_directory).toBeNull();

      expect(
        isStockDemoState({
          rentals: INITIAL_RENTALS,
          flips: INITIAL_FLIPS,
          developments: INITIAL_DEVELOPMENTS,
          opportunities: INITIAL_OPPORTUNITIES,
          funding: INITIAL_FUNDING,
          tasks: INITIAL_TASKS,
          suppliers: INITIAL_SUPPLIERS,
          investorProfile: INITIAL_INVESTOR_PROFILE,
          municipalDirectory: customDirectory as any,
        })
      ).toBe(false);
    });
  });
});
