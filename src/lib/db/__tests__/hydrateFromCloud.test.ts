import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  unmapProfile,
  unmapRentals,
  unmapFlips,
  unmapFundingSources,
  unmapOpportunities,
  unmapTasks,
  unmapSuppliers,
  hydrateFromCloud,
} from '../hydrateFromCloud';
import { supabase } from '@/lib/supabaseClient';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { INITIAL_MUNICIPAL_DIRECTORY } from '@/lib/store/initialData';
import * as migrateModule from '../migrateToCloud';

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

describe('hydrateFromCloud Reverse Mappers', () => {
  it('correctly reverse-maps profiles row to InvestorProfile and scalar fields', () => {
    const profileRow = {
      id: 'usr-1',
      user_id: 'usr-1',
      entity_name: 'Apex Property Holdings (Pty) Ltd',
      trading_as: 'Apex Living',
      registration_or_id: '2024/000111/07',
      contact_number: '+27 82 123 4567',
      email: 'invest@apex.co.za',
      website: 'www.apex.co.za',
      physical_address: '15 West Street, Sandton',
      logo_base64: 'data:image/png;base64,mock',
      bio_summary: 'Boutique property fund',
      default_prime_rate_percent: 11.5,
      baseline_hurdle_yield_percent: 10.5,
      default_agent_commission_percent: 5.5,
      default_tax_entity_type: 'Company (27%)',
      liquid_capital_reserve_zar: 850000,
      rental_forecast_view: 'cashflow-only',
      ai_settings: { provider: 'anthropic', model: 'claude-sonnet-5' },
      analyzer_draft: { purchasePrice: 1200000 },
      created_at: '2026-01-01',
      updated_at: '2026-01-01',
    };

    const result = unmapProfile(profileRow as any);

    expect(result.profile?.entityName).toBe('Apex Property Holdings (Pty) Ltd');
    expect(result.profile?.tradingAs).toBe('Apex Living');
    expect(result.profile?.defaultPrimeRatePercent).toBe(11.5);
    expect(result.liquidCapitalReserve).toBe(850000);
    expect(result.rentalForecastView).toBe('cashflow-only');
    expect(result.aiSettings).toEqual({ provider: 'anthropic', model: 'claude-sonnet-5' });
    expect(result.analyzerDraft).toEqual({ purchasePrice: 1200000 });
  });

  it('correctly reverse-maps properties rows to RentalProperty domain models', () => {
    const propRows = [
      {
        id: 'rental-c1',
        user_id: 'usr-1',
        title: 'Morningside Executive Apartment',
        address: '12 Rivonia Road, Morningside',
        city: 'Johannesburg',
        property_type: 'Sectional Title Apartment',
        source: 'Private Treaty',
        agm_date: '2026-11-20',
        market_value_zar: 2100000,
        purchase_price_zar: 1850000,
        purchase_date: '2024-05-10',
        outstanding_bond_balance_zar: 1200000,
        bond_interest_rate_percent: 11.75,
        monthly_bond_payment_zar: 13000,
        bond_payment_effective_date: '2024-06-01',
        bond_revision_note: null,
        leases: [{ id: 'lease-1', tenantName: 'Jane Doe', monthlyRentZAR: 16000 }],
        applicants: [
          {
            id: 'app-c1',
            unitName: 'Main Unit',
            fullName: 'Sipho Lead',
            phone: '0821113333',
            monthlyBudgetZAR: 16000,
            status: 'Applied',
            createdAt: '2026-11-20T08:00:00Z',
          },
        ],
        management_type: 'Agency',
        agency_name: 'Rawson Sandton',
        agency_commission_percent: 8,
        agency_vat_applicable: true,
        agency_contact: '+27 11 000 0000',
        monthly_gross_rent_zar: 16000,
        monthly_levies_zar: 2200,
        monthly_rates_taxes_zar: 1300,
        monthly_agent_fee_zar: 1472,
        monthly_maintenance_reserve_zar: 750,
        annual_building_insurance_zar: 4500,
        unpaid_utility_arrears_zar: 0,
        maintenance_history: [],
        status: 'Occupied',
        coc_checklist: { electrical: { status: 'Certified / Valid' } },
        drive_vault: { masterFolderUrl: 'https://vault.com' },
        province: 'Gauteng',
        number_of_units: 6,
        floor_area_sqm: 420,
        meter_registry: [
          {
            id: 'm-1',
            meterType: 'electricity',
            meterNumber: 'EM-100',
            scope: 'unit-submeter',
            unitName: 'Unit 1',
          },
        ],
        notes: 'Great tenant',
        actual_sale_price_zar: null,
        net_cash_proceeds_zar: null,
        sold_date: null,
        exit_notes: null,
        converted_from_flip_id: null,
        is_brrrr_property: false,
        total_equity_extracted_zar: null,
        refinance_history: [],
        utility_statements: [],
        meter_readings: [],
        tax_entity_type_override: null,
        section_13sex_annual_shield_zar: null,
        utility_type: null,
        prepaid_vendor_name: null,
        monthly_prepaid_vending_fee_zar: null,
        ancillary_incomes: [],
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
    ];

    const result = unmapRentals(propRows as any);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('rental-c1');
    expect(result[0].title).toBe('Morningside Executive Apartment');
    expect(result[0].marketValueZAR).toBe(2100000);
    expect(result[0].monthlyGrossRentZAR).toBe(16000);
    expect(result[0].province).toBe('Gauteng');
    expect(result[0].numberOfUnits).toBe(6);
    expect(result[0].floorAreaSqm).toBe(420);
    expect(result[0].meterRegistry).toHaveLength(1);
    expect(result[0].meterRegistry?.[0].meterNumber).toBe('EM-100');
    expect(result[0].leases).toHaveLength(1);
    expect(result[0].leases[0].tenantName).toBe('Jane Doe');
    expect(result[0].applicants).toHaveLength(1);
    expect(result[0].applicants?.[0].fullName).toBe('Sipho Lead');
    expect(result[0].agencyVatApplicable).toBe(true);

    // Non-array applicants column normalizes safely to []
    const malformed = unmapRentals([{ ...propRows[0], applicants: { bad: true } } as any]);
    expect(malformed[0].applicants).toEqual([]);
  });

  it('correctly reverse-maps flips and de-normalizes child BOQ items into flip.boq', () => {
    const flipRows = [
      {
        id: 'flip-c1',
        user_id: 'usr-1',
        title: 'Parkhurst Fixer Upper',
        address: '22 6th Street, Parkhurst',
        city: 'Johannesburg',
        property_type: 'Freehold House',
        purchase_date: '2025-02-01',
        purchase_price_zar: 2200000,
        acquisition_costs_zar: 160000,
        baseline_renovation_budget_zar: 450000,
        strategy: 'Flip',
        source: 'Sheriff Auction',
        province: 'Gauteng',
        number_of_units: 3,
        floor_area_sqm: 350,
        estimated_duration_months: 6,
        target_exit_price_zar: 3400000,
        status: 'Active',
        linked_funding_ids: ['fund-1'],
        occupant_risk: {
          occupancyStatus: 'unlawful_occupant',
          evictionRequired: true,
          evictionJurisdiction: 'magistrates_court',
          estimatedEvictionDelayDays: 120,
          budgetedLegalEvictionCostZAR: 40000,
          monthlySiteSecurityZAR: 3000,
          totalEvictionCarryingCostZAR: 58000,
        },
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
    ];

    const boqRows = [
      {
        id: 'boq-c1',
        flip_id: 'flip-c1',
        user_id: 'usr-1',
        category: 'Plumbing & Bathrooms',
        item_description: 'Geyser and pipe reticulation',
        unit: 'item',
        quantity: 1,
        baseline_unit_cost_zar: 35000,
        baseline_total_zar: 35000,
        actual_cost_zar: 38000,
        variance_zar: 3000,
        supplier_or_contractor: 'Rapid Plumbers',
        status: 'Completed',
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
      {
        id: 'boq-c2',
        flip_id: 'flip-c1',
        user_id: 'usr-1',
        category: 'Electrical',
        item_description: 'Full house rewire & CoC',
        unit: 'lump sum',
        quantity: 1,
        baseline_unit_cost_zar: 45000,
        baseline_total_zar: 45000,
        actual_cost_zar: 45000,
        variance_zar: 0,
        supplier_or_contractor: 'Sparky Electric',
        status: 'In Progress',
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
    ];

    const result = unmapFlips(flipRows as any, boqRows as any);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('flip-c1');
    expect(result[0].title).toBe('Parkhurst Fixer Upper');
    expect(result[0].province).toBe('Gauteng');
    expect(result[0].numberOfUnits).toBe(3);
    expect(result[0].floorAreaSqm).toBe(350);
    expect(result[0].acquisitionCostsZAR).toBe(160000);
    expect(result[0].occupantRisk?.occupancyStatus).toBe('unlawful_occupant');
    expect(result[0].occupantRisk?.budgetedLegalEvictionCostZAR).toBe(40000);
    expect(result[0].boq).toHaveLength(2);
    expect(result[0].boq[0].id).toBe('boq-c1');
    expect(result[0].boq[0].actualCostZAR).toBe(38000);
    expect(result[0].boq[1].id).toBe('boq-c2');
    expect(result[0].boq[1].supplierOrContractor).toBe('Sparky Electric');
  });

  it('correctly reverse-maps opportunities and restores occupantRisk and extended underwriting fields from costs JSONB', () => {
    const oppRows = [
      {
        id: 'opp-c1',
        user_id: 'usr-1',
        title: 'Auction Foreclosure with Unlawful Occupants',
        address: '45 Oxford Rd',
        city: 'Johannesburg',
        province: 'Gauteng',
        property_type: 'Freehold House',
        purchase_price_zar: 1500000,
        strategy: 'Flip',
        costs: {
          purchasePrice: 1500000,
          transferDuty: 0,
          conveyancingFee: 28000,
          bondRegistrationFee: 22000,
          deedsOfficeFee: 1500,
          ficaSundries: 850,
          totalAcquisitionCost: 1552350,
          numberOfUnits: 6,
          floorAreaSqm: 410,
          isVatInclusiveDeveloperSale: true,
          tenantPlacementFeePercent: 8.33,
          annualSpvAdminAuditFeeZAR: 15000,
          refinanceLtvPercent: 75,
          monthlyMaintenanceReserveZAR: 900,
          monthlyPrepaidVendingFeeZAR: 300,
        },
        occupant_risk: {
          occupancyStatus: 'unlawful_occupant',
          evictionRequired: true,
          evictionJurisdiction: 'high_court',
          estimatedEvictionDelayDays: 240,
          budgetedLegalEvictionCostZAR: 85000,
          monthlySiteSecurityZAR: 4500,
          totalEvictionCarryingCostZAR: 135000,
        },
        status: 'Screening',
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
    ];

    const result = unmapOpportunities(oppRows as any);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('opp-c1');
    expect(result[0].occupantRisk?.occupancyStatus).toBe('unlawful_occupant');
    expect(result[0].occupantRisk?.evictionJurisdiction).toBe('high_court');
    expect(result[0].occupantRisk?.budgetedLegalEvictionCostZAR).toBe(85000);
    expect(result[0].numberOfUnits).toBe(6);
    expect(result[0].floorAreaSqm).toBe(410);
    expect(result[0].isVatInclusiveDeveloperSale).toBe(true);
    expect(result[0].tenantPlacementFeePercent).toBe(8.33);
    expect(result[0].annualSpvAdminAuditFeeZAR).toBe(15000);
    expect(result[0].refinanceLtvPercent).toBe(75);
    expect(result[0].monthlyMaintenanceReserveZAR).toBe(900);
    expect(result[0].monthlyPrepaidVendingFeeZAR).toBe(300);
    expect((result[0].costs as any).numberOfUnits).toBeUndefined();
    expect(result[0].costs.totalAcquisitionCost).toBe(1552350);
  });

  it('correctly reverse-maps funding sources with last_payment_reference', () => {
    const fundingRows = [
      {
        id: 'fund-c1',
        user_id: 'usr-1',
        lender_name: 'Johan Meyer',
        entity_or_contact: 'Meyer Trust',
        email_phone: 'johan@meyer.co.za',
        funding_type: 'Private Lender',
        capital_amount_zar: 1500000,
        disbursement_date: '2026-03-01',
        maturity_date: '2026-11-30',
        return_terms_type: 'Fixed Interest',
        return_rate_percent: 14,
        payment_schedule: 'Monthly Interest',
        total_repaid_zar: 105000,
        last_payment_reference: 'EFT-MEYER-20260901',
        status: 'Active',
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
    ];

    const result = unmapFundingSources(fundingRows as any);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('fund-c1');
    expect(result[0].lastPaymentReference).toBe('EFT-MEYER-20260901');
  });
});

describe('hydrateFromCloud Execution Engine', () => {
  const TEST_USER_ID = 'user-cloud-uuid-456';

  beforeEach(() => {
    vi.clearAllMocks();
    usePortfolioStore.getState().resetToDemoData();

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
  });

  it('fails cleanly with NO_AUTH if user is not authenticated', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: null },
      error: { message: 'Not authenticated' },
    });

    const result = await hydrateFromCloud();

    expect(result.success).toBe(false);
    expect(result.hydrated).toBe(false);
    expect(result.error).toBe('NO_AUTH');
  });

  it('returns success: true, hydrated: false if user has no cloud records', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'empty@example.com' } },
      error: null,
    });

    // Mock all select queries to return empty arrays
    (supabase.from as any).mockImplementation(() => ({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    }));

    const result = await hydrateFromCloud();

    expect(result.success).toBe(true);
    expect(result.hydrated).toBe(false);
  });

  it('hydrates cloud records, merges with local state, and sets localStorage sync flags', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
      error: null,
    });

    const cloudPropertyRow = {
      id: 'rental-from-cloud-101',
      title: 'Umhlanga Penthouse',
      address: '1 Lagoon Drive, Umhlanga',
      city: 'Durban',
      market_value_zar: 4200000,
      purchase_price_zar: 3800000,
      monthly_gross_rent_zar: 32000,
      status: 'Occupied',
      leases: [],
      maintenance_history: [],
    };

    const cloudProfileRow = {
      id: TEST_USER_ID,
      user_id: TEST_USER_ID,
      entity_name: 'Durban Capital Syndicate',
      liquid_capital_reserve_zar: 900000,
      rental_forecast_view: 'wealth-only',
    };

    (supabase.from as any).mockImplementation((table: string) => {
      let data: any[] = [];
      if (table === 'properties') data = [cloudPropertyRow];
      if (table === 'profiles') data = [cloudProfileRow];

      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data, error: null }),
        }),
      };
    });

    const result = await hydrateFromCloud();

    expect(result.success).toBe(true);
    expect(result.hydrated).toBe(true);

    // Verify Zustand store was updated with cloud data
    const storeState = usePortfolioStore.getState();
    expect(storeState.rentals.some((r) => r.id === 'rental-from-cloud-101')).toBe(true);
    // Stock demo rentals should have been discarded during merge
    expect(storeState.rentals.some((r) => r.id === 'rental-1')).toBe(false);
    expect(storeState.investorProfile.entityName).toBe('Durban Capital Syndicate');
    expect(storeState.liquidCapitalReserve).toBe(900000);

    // Verify localStorage completion flags
    expect(localStorage.setItem).toHaveBeenCalledWith('last_sync_user_id', TEST_USER_ID);
    expect(localStorage.setItem).toHaveBeenCalledWith('cloud_sync_completed', 'true');
    expect(localStorage.setItem).toHaveBeenCalledWith(
      'cloud_sync_timestamp',
      expect.any(String)
    );
  });

  it('discards stale local portfolio and prevents cross-user contamination when last_sync_user_id belongs to another user (DBSYNC-02)', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: 'new-user-456', email: 'user2@example.com' } },
      error: null,
    });

    // Simulate previous user was 'previous-user-123'
    (localStorage.getItem as any).mockImplementation((key: string) => {
      if (key === 'last_sync_user_id') return 'previous-user-123';
      return null;
    });

    const cloudRental = {
      id: 'rental-user2-cloud',
      user_id: 'new-user-456',
      title: 'User 2 Cloud Property',
      address: '99 Cloud Way',
      city: 'Cape Town',
      market_value_zar: 3000000,
      monthly_gross_rent_zar: 25000,
      status: 'Occupied',
      leases: [],
      maintenance_history: [],
    };

    (supabase.from as any).mockImplementation((table: string) => {
      let data: any[] = [];
      if (table === 'properties') data = [cloudRental];
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data, error: null }),
        }),
      };
    });

    const result = await hydrateFromCloud();

    expect(result.success).toBe(true);
    expect(result.hydrated).toBe(true);
    expect(result.hasNewLocalItems).toBe(false);
    expect(localStorage.setItem).toHaveBeenCalledWith('last_sync_user_id', 'new-user-456');
  });

  it('fails atomically with error and leaves store intact when a partial table fetch fails', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
      error: null,
    });

    (supabase.from as any).mockImplementation((table: string) => {
      if (table === 'boq_items') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: null,
              error: { message: '500 Internal Server Error in BOQ table' },
            }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      };
    });

    const result = await hydrateFromCloud();

    expect(result.success).toBe(false);
    expect(result.hydrated).toBe(false);
    expect(result.error).toContain('BOQ items fetch failed');
    // localStorage flag should NOT have been written
    expect(localStorage.setItem).not.toHaveBeenCalledWith('cloud_sync_completed', 'true');
  });

  it('deduplicates concurrent calls to hydrateFromCloud and returns the same promise', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
      error: null,
    });

    (supabase.from as any).mockImplementation(() => ({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    }));

    const [res1, res2] = await Promise.all([
      hydrateFromCloud(),
      hydrateFromCloud(),
    ]);

    expect(res1.success).toBe(true);
    expect(res2.success).toBe(true);
    expect(res1).toEqual(res2);
  });

  it('hydrates developments.comments_ledger safely and falls back to [] on null or object', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
      error: null,
    });

    const sampleComments = [
      {
        id: 'cloud-c-1',
        authorName: 'K. Naidoo',
        authorRole: 'Quantity Surveyor (QS)',
        sectionTag: 'BOQ & Cost Stack',
        message: 'Verify provisional piling sum.',
        status: 'Pending',
        createdAt: '2026-11-10T09:00:00.000Z',
      },
    ];

    (supabase.from as any).mockImplementation((table: string) => {
      if (table === 'developments') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'dev-cloud-ledger-1',
                  user_id: TEST_USER_ID,
                  title: 'Cloud Ledger Project',
                  address: '10 Oak Ave',
                  city: 'Randburg',
                  development_type: 'Sectional Title Walk-Up',
                  current_phase: 'Feasibility',
                  comments_ledger: sampleComments,
                },
                {
                  id: 'dev-cloud-ledger-2',
                  user_id: TEST_USER_ID,
                  title: 'Malformed Ledger Project',
                  address: '12 Oak Ave',
                  city: 'Sandton',
                  development_type: 'Sectional Title Walk-Up',
                  current_phase: 'Feasibility',
                  comments_ledger: { malformed: true },
                },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      };
    });

    const res = await hydrateFromCloud();
    expect(res.success).toBe(true);
    expect(res.hydrated).toBe(true);
    const hydratedDevs = usePortfolioStore.getState().developments;
    expect(hydratedDevs.find((d) => d.id === 'dev-cloud-ledger-1')?.commentsLedger).toEqual(
      sampleComments
    );
    expect(hydratedDevs.find((d) => d.id === 'dev-cloud-ledger-2')?.commentsLedger).toEqual([]);
  });

  it('fails atomically when developments fetch returns an error', async () => {
    (supabase.auth.getUser as any).mockResolvedValue({
      data: { user: { id: TEST_USER_ID, email: 'investor@example.com' } },
      error: null,
    });

    (supabase.from as any).mockImplementation((table: string) => {
      if (table === 'developments') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'Developments table read timeout' },
            }),
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      };
    });

    const res = await hydrateFromCloud();
    expect(res.success).toBe(false);
    expect(res.hydrated).toBe(false);
    expect(res.error).toContain('Developments fetch failed: Developments table read timeout');
  });

  it('unmapSuppliers preserves blank or null branch_location as empty string', () => {
    const unmapped = unmapSuppliers([
      {
        id: 'sup-blank-1',
        user_id: TEST_USER_ID,
        name: 'Mobile Handyman',
        category: 'Maintenance & Handyman',
        branch_location: '',
        contact_person: null,
        phone: '082 111 2222',
        email: null,
        account_number: null,
        discount_terms: null,
        has_coc: false,
        rating: 4,
        created_at: '2026-11-24T00:00:00Z',
        updated_at: '2026-11-24T00:00:00Z',
      },
      {
        id: 'sup-null-1',
        user_id: TEST_USER_ID,
        name: 'Null Branch Electrician',
        category: 'Specialist Contractor',
        branch_location: null as any,
        contact_person: 'Liam',
        phone: '082 990 1122',
        email: 'liam@test.co.za',
        account_number: 'EL-1',
        discount_terms: '5%',
        has_coc: true,
        rating: 5,
        created_at: '2026-11-24T00:00:00Z',
        updated_at: '2026-11-24T00:00:00Z',
      },
    ]);

    expect(unmapped[0].branchLocation).toBe('');
    expect(unmapped[1].branchLocation).toBe('');
    expect(unmapped[1].hasCoC).toBe(true);
    expect(unmapped[1].rating).toBe(5);
  });

  it('unmapProfile unmaps proposal_copy_overrides and defaults safely on null', () => {
    const mapped = unmapProfile({
      id: 'usr-1',
      user_id: 'usr-1',
      entity_name: 'Moremela Capital',
      proposal_copy_overrides: {
        'deal-1': {
          executiveSummary: 'Cloud summary',
          strategyIntro: { flip: 'Cloud flip intro' },
        },
      },
    } as any);

    expect(mapped.proposalOverridesByDealId).toEqual({
      'deal-1': {
        executiveSummary: 'Cloud summary',
        strategyIntro: { flip: 'Cloud flip intro' },
        updatedAt: expect.any(String),
      },
    });

    const nullMapped = unmapProfile({
      id: 'usr-1',
      user_id: 'usr-1',
      entity_name: 'Moremela Capital',
      proposal_copy_overrides: null,
    } as any);
    expect(nullMapped.proposalOverridesByDealId).toEqual({});
  });

  it('purges prior user local state when last_sync_user_id differs even when incoming cloud account has 0 records (DBSYNC-02)', async () => {
    // Arrange: prior user had a custom private rental and feedback log in localStorage
    const storageMap = new Map<string, string>([
      ['last_sync_user_id', 'user-prior-owner'],
      ['cloud_sync_completed', 'true'],
      ['cloud_sync_timestamp', '2026-12-01T10:00:00.000Z'],
      ['sa_prop_hub_feedback_log', '[{"id":"fb-private-1"}]'],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => storageMap.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => {
        storageMap.set(k, v);
      }),
      removeItem: vi.fn((k: string) => {
        storageMap.delete(k);
      }),
    });

    try {
      usePortfolioStore.setState({
        rentals: [
          {
            ...usePortfolioStore.getState().rentals[0],
            id: 'prior-user-private-rental',
            title: 'Prior User Private Sandton Penthouse',
          },
        ],
      });

      // Brand-new account with 0 cloud rows signs in without prior SIGNED_OUT
      useManagedRentalsStore.setState({
        managedRentals: [{ id: 'stale-mgr-prop' } as any],
        ownerActivity: [{ id: 'stale-alert' } as any],
        ownerCommissionInvoices: [{ id: 'stale-owner-inv' } as any],
        managerCommissionInvoices: [{ id: 'stale-mgr-inv' } as any],
      });

      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: 'user-brand-new-empty', email: 'newuser@example.com' } },
        error: null,
      });

      (supabase.from as any).mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }));

      const res = await hydrateFromCloud();

      expect(res.success).toBe(true);
      expect(res.hydrated).toBe(false);
      // Prior user's private rental must be purged from Zustand store
      expect(
        usePortfolioStore.getState().rentals.some((r) => r.id === 'prior-user-private-rental')
      ).toBe(false);
      // Managed portfolio store must also be cleared cleanly (P1-1)
      expect(useManagedRentalsStore.getState().managedRentals).toEqual([]);
      expect(useManagedRentalsStore.getState().ownerActivity).toEqual([]);
      expect(useManagedRentalsStore.getState().ownerCommissionInvoices).toEqual([]);
      expect(useManagedRentalsStore.getState().managerCommissionInvoices).toEqual([]);
      // Feedback log cleared and last_sync_user_id updated to the new user
      expect(storageMap.has('sa_prop_hub_feedback_log')).toBe(false);
      expect(storageMap.has('cloud_sync_completed')).toBe(false);
      expect(storageMap.get('last_sync_user_id')).toBe('user-brand-new-empty');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('clears useManagedRentalsStore on populated-cloud cross-user switch without prior SIGNED_OUT (P1-1)', async () => {
    const storageMap = new Map<string, string>([['last_sync_user_id', 'user-prior-owner']]);
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => storageMap.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => {
        storageMap.set(k, v);
      }),
      removeItem: vi.fn((k: string) => {
        storageMap.delete(k);
      }),
    });

    try {
      useManagedRentalsStore.setState({
        managedRentals: [{ id: 'prior-managed-prop' } as any],
        ownerActivity: [{ id: 'prior-owner-alert' } as any],
        ownerCommissionInvoices: [{ id: 'prior-owner-inv' } as any],
        managerCommissionInvoices: [{ id: 'prior-mgr-inv' } as any],
      });

      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: 'user-second-account', email: 'second@example.com' } },
        error: null,
      });

      (supabase.from as any).mockImplementation((table: string) => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            data:
              table === 'profiles'
                ? [{ id: 'user-second-account', user_id: 'user-second-account', entity_name: 'Second Co' }]
                : [],
            error: null,
          }),
        }),
      }));

      const res = await hydrateFromCloud();
      expect(res.success).toBe(true);
      expect(res.hydrated).toBe(true);
      expect(useManagedRentalsStore.getState().managedRentals).toEqual([]);
      expect(useManagedRentalsStore.getState().ownerActivity).toEqual([]);
      expect(useManagedRentalsStore.getState().ownerCommissionInvoices).toEqual([]);
      expect(useManagedRentalsStore.getState().managerCommissionInvoices).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('binds last_sync_user_id on empty cloud account so a subsequent direct account switch triggers contamination purge (P0-01)', async () => {
    const storageMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => storageMap.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => {
        storageMap.set(k, v);
      }),
      removeItem: vi.fn((k: string) => {
        storageMap.delete(k);
      }),
    });

    try {
      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: 'user-empty-first', email: 'empty1@example.com' } },
        error: null,
      });
      (supabase.from as any).mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }));

      const res = await hydrateFromCloud();
      expect(res.success).toBe(true);
      expect(res.hydrated).toBe(false);
      expect(storageMap.get('last_sync_user_id')).toBe('user-empty-first');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never honors shouldSkipApply when isCrossUserContamination is true (P0-01)', async () => {
    const storageMap = new Map<string, string>([['last_sync_user_id', 'user-a']]);
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => storageMap.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => {
        storageMap.set(k, v);
      }),
      removeItem: vi.fn((k: string) => {
        storageMap.delete(k);
      }),
    });

    try {
      usePortfolioStore.setState({
        rentals: [
          {
            ...usePortfolioStore.getState().rentals[0],
            id: 'user-a-private-rental',
            title: 'User A Private Asset',
          },
        ],
      });

      (supabase.auth.getUser as any).mockResolvedValue({
        data: { user: { id: 'user-b', email: 'userb@example.com' } },
        error: null,
      });
      (supabase.from as any).mockImplementation((table: string) => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            data:
              table === 'properties'
                ? [
                    {
                      id: 'user-b-cloud-rental',
                      user_id: 'user-b',
                      title: 'User B Cloud Asset',
                      address: '10 Cloud St',
                      city: 'Johannesburg',
                      market_value_zar: 1500000,
                      monthly_gross_rent_zar: 12000,
                      status: 'Occupied',
                      leases: [],
                      maintenance_history: [],
                    },
                  ]
                : [],
            error: null,
          }),
        }),
      }));

      const res = await hydrateFromCloud({ shouldSkipApply: () => true });
      expect(res.success).toBe(true);
      expect(res.hydrated).toBe(true);
      expect(res.crossUserPurged).toBe(true);
      expect(storageMap.get('last_sync_user_id')).toBe('user-b');
      expect(
        usePortfolioStore.getState().rentals.some((r) => r.id === 'user-a-private-rental')
      ).toBe(false);
      expect(
        usePortfolioStore.getState().rentals.some((r) => r.id === 'user-b-cloud-rental')
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('prefers rawCosts JSONB over Postgres column DEFAULTs for 6 OpportunityDeal underwriting fields (S3-01)', () => {
    const oppRow = {
      id: 'opp-defaults-clobber',
      user_id: TEST_USER_ID,
      title: '12-Unit Developer Block',
      address: '10 Main St',
      city: 'Johannesburg',
      province: 'Gauteng',
      // Simulated Postgres column DEFAULTs
      monthly_maintenance_reserve_zar: 0,
      monthly_prepaid_vending_fee_zar: 0,
      number_of_units: 1,
      floor_area_sqm: 0,
      is_vat_inclusive_developer_sale: false,
      tenant_placement_fee_percent: 0,
      costs: {
        monthlyMaintenanceReserveZAR: 1500,
        monthlyPrepaidVendingFeeZAR: 250,
        numberOfUnits: 12,
        floorAreaSqm: 720,
        isVatInclusiveDeveloperSale: true,
        tenantPlacementFeePercent: 8,
      },
      status: 'Screening',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    };

    const [restored] = unmapOpportunities([oppRow as any]);
    expect(restored.monthlyMaintenanceReserveZAR).toBe(1500);
    expect(restored.monthlyPrepaidVendingFeeZAR).toBe(250);
    expect(restored.numberOfUnits).toBe(12);
    expect(restored.floorAreaSqm).toBe(720);
    expect(restored.isVatInclusiveDeveloperSale).toBe(true);
    expect(restored.tenantPlacementFeePercent).toBe(8);

    // Explicit 0 and false in rawCosts must win over non-zero/true SQL columns
    const [restoredZeros] = unmapOpportunities([
      {
        ...oppRow,
        monthly_maintenance_reserve_zar: 999,
        monthly_prepaid_vending_fee_zar: 444,
        number_of_units: 6,
        floor_area_sqm: 300,
        is_vat_inclusive_developer_sale: true,
        tenant_placement_fee_percent: 9,
        costs: {
          monthlyMaintenanceReserveZAR: 0,
          monthlyPrepaidVendingFeeZAR: 0,
          numberOfUnits: 0,
          floorAreaSqm: 0,
          isVatInclusiveDeveloperSale: false,
          tenantPlacementFeePercent: 0,
        },
      } as any,
    ]);
    expect(restoredZeros.monthlyMaintenanceReserveZAR).toBe(0);
    expect(restoredZeros.monthlyPrepaidVendingFeeZAR).toBe(0);
    expect(restoredZeros.numberOfUnits).toBe(0);
    expect(restoredZeros.floorAreaSqm).toBe(0);
    expect(restoredZeros.isVatInclusiveDeveloperSale).toBe(false);
    expect(restoredZeros.tenantPlacementFeePercent).toBe(0);
  });

  it('preserves TaskItem recurrence over Postgres DEFAULT None, strips linkedEntity keys, and prevents zombie resurrection (S3-02)', () => {
    const [restored] = unmapTasks([
      {
        id: 'task-rec-1',
        user_id: TEST_USER_ID,
        title: 'Monthly levy audit',
        description: null,
        due_date: '2026-12-31',
        priority: 'High',
        status: 'Pending',
        recurrence: 'None',
        recurrence_end_date: null,
        recurrence_group_id: null,
        linked_entity: {
          type: 'rental',
          id: 'rental-1',
          name: 'Sandhurst Suite',
          recurrence: 'Monthly',
          recurrenceEndDate: '2027-12-31',
          recurrenceGroupId: 'grp-1',
        },
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      } as any,
    ]);

    expect(restored.recurrence).toBe('Monthly');
    expect(restored.recurrenceEndDate).toBe('2027-12-31');
    expect(restored.recurrenceGroupId).toBe('grp-1');
    expect((restored.linkedEntity as any).recurrence).toBeUndefined();
    expect((restored.linkedEntity as any).recurrenceEndDate).toBeUndefined();
    expect((restored.linkedEntity as any).recurrenceGroupId).toBeUndefined();

    // Disabling recurrence stays disabled after re-mapping and re-unmapping
    const [remapped] = migrateModule.mapTasks(
      [{ ...restored, recurrence: 'None' }],
      TEST_USER_ID
    );
    const [reunmapped] = unmapTasks([
      { ...remapped, recurrence: 'None', recurrence_end_date: null, recurrence_group_id: null } as any,
    ]);
    expect(reunmapped.recurrence).toBe('None');
    expect(reunmapped.recurrenceEndDate).toBeUndefined();
    expect(reunmapped.recurrenceGroupId).toBeUndefined();
  });

  it('unmaps municipal_directory from profiles row and falls back cleanly on null; resetToDemoData resets it (S3-03)', () => {
    const customDirectory = [
      ...INITIAL_MUNICIPAL_DIRECTORY,
      {
        id: 'muni-custom-cloud',
        municipality: 'Ekurhuleni Test',
        city: 'Kempton Park',
        province: 'Gauteng',
        department: 'Revenue',
        email: 'rev@ekurhuleni-test.gov.za',
        isCustom: true,
      },
    ];

    const populated = unmapProfile({
      id: TEST_USER_ID,
      user_id: TEST_USER_ID,
      entity_name: 'Cloud Co',
      municipal_directory: customDirectory,
    } as any);
    expect(populated.municipalDirectory).toEqual(customDirectory);

    const empty = unmapProfile({
      id: TEST_USER_ID,
      user_id: TEST_USER_ID,
      entity_name: 'Cloud Co',
      municipal_directory: null,
    } as any);
    expect(empty.municipalDirectory).toBeUndefined();

    usePortfolioStore.setState({ municipalDirectory: customDirectory as any });
    usePortfolioStore.getState().resetToDemoData();
    expect(usePortfolioStore.getState().municipalDirectory).toEqual(INITIAL_MUNICIPAL_DIRECTORY);
  });
});
