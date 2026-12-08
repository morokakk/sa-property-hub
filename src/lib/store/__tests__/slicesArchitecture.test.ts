import { describe, it, expect, beforeEach } from 'vitest';
import {
  usePortfolioStore,
  computePortfolioSummary,
  usePortfolioSummary,
  computeEquityAlerts,
  syncLeaseExpiryTasks,
  syncAgmReminderTask,
  sanitizeCompletedGuideSteps,
  type RootStoreState,
  type PortfolioState,
} from '../usePortfolioStore';
import * as storeBarrel from '../index';
import {
  FlipProject,
  RentalProperty,
  OpportunityDeal,
  FundingSource,
  TaskItem,
} from '@/types';

describe('Refactoring Phase 3: Zustand Slice Pattern Migration Architectural Tests', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
    usePortfolioStore.getState().resetGuideProgress();
  });

  describe('1. Slice State Initialization & Assembly', () => {
    it('initializes all 10 domains with expected baseline state properties', () => {
      const state = usePortfolioStore.getState();

      // 1. RentalSlice
      expect(Array.isArray(state.rentals)).toBe(true);
      expect(state.rentals.length).toBeGreaterThan(0);

      // 2. FlipSlice
      expect(Array.isArray(state.flips)).toBe(true);
      expect(state.flips.length).toBeGreaterThan(0);

      // 3. OpportunitySlice
      expect(Array.isArray(state.opportunities)).toBe(true);
      expect(state.opportunities.length).toBeGreaterThan(0);

      // 4. FundingSlice
      expect(Array.isArray(state.funding)).toBe(true);
      expect(state.funding.length).toBeGreaterThan(0);

      // 5. UtilitiesSlice (operates on rental state)
      expect(typeof state.addUtilityStatement).toBe('function');
      expect(typeof state.addMeterReading).toBe('function');

      // 6. TenantAccountingSlice (operates on rental state)
      expect(typeof state.recordTenantPayment).toBe('function');
      expect(typeof state.recordArrearsWriteOff).toBe('function');

      // 7. TaskSlice
      expect(Array.isArray(state.tasks)).toBe(true);
      expect(state.tasks.length).toBeGreaterThan(0);

      // 8. DirectorySlice
      expect(Array.isArray(state.suppliers)).toBe(true);
      expect(state.suppliers.length).toBeGreaterThan(0);
      expect(Array.isArray(state.municipalDirectory)).toBe(true);
      expect(state.municipalDirectory.length).toBeGreaterThan(0);

      // 9. SettingsSlice
      expect(typeof state.liquidCapitalReserve).toBe('number');
      expect(state.liquidCapitalReserve).toBe(650_000);
      expect(state.investorProfile).toBeDefined();
      expect(state.analyzerDraft).toBeDefined();
      expect(state.aiSettings).toBeDefined();
      expect(state.rentalForecastView).toBe('wealth-only');
      expect(state.completedGuideSteps).toEqual([]);
      expect(Array.isArray(state.analyzerSectionOrder)).toBe(true);
      expect(state.analyzerSectionOrder).toHaveLength(10);
      expect(state.hiddenAnalyzerSections).toEqual([]);

      // 10. SystemSlice
      expect(typeof state.getSummary).toBe('function');
      expect(typeof state.hydrateFromCloudState).toBe('function');
      expect(typeof state.resetToDemoData).toBe('function');
      expect(typeof state.clearAllData).toBe('function');
      expect(typeof state.importPortfolioJSON).toBe('function');
    });

    it('verifies all 52 distinct store action signatures are mounted on the root facade', () => {
      const store = usePortfolioStore.getState();

      // RentalSlice (9 actions)
      expect(store.addRental).toBeTypeOf('function');
      expect(store.bulkAddRentals).toBeTypeOf('function');
      expect(store.reconcileImportedRentals).toBeTypeOf('function');
      expect(store.updateRental).toBeTypeOf('function');
      expect(store.deleteRental).toBeTypeOf('function');
      expect(store.addMaintenanceLog).toBeTypeOf('function');
      expect(store.markRentalAsSold).toBeTypeOf('function');
      expect(store.reopenRental).toBeTypeOf('function');
      expect(store.refinanceRental).toBeTypeOf('function');

      // FlipSlice (10 actions)
      expect(store.addFlip).toBeTypeOf('function');
      expect(store.bulkAddFlips).toBeTypeOf('function');
      expect(store.updateFlip).toBeTypeOf('function');
      expect(store.deleteFlip).toBeTypeOf('function');
      expect(store.addBOQItem).toBeTypeOf('function');
      expect(store.updateBOQItem).toBeTypeOf('function');
      expect(store.deleteBOQItem).toBeTypeOf('function');
      expect(store.markFlipAsCompleted).toBeTypeOf('function');
      expect(store.reopenFlip).toBeTypeOf('function');
      expect(store.convertFlipToRental).toBeTypeOf('function');

      // OpportunitySlice (10 actions)
      expect(store.addOpportunity).toBeTypeOf('function');
      expect(store.bulkAddOpportunities).toBeTypeOf('function');
      expect(store.updateOpportunity).toBeTypeOf('function');
      expect(store.deleteOpportunity).toBeTypeOf('function');
      expect(store.duplicateOpportunity).toBeTypeOf('function');
      expect(store.passOpportunity).toBeTypeOf('function');
      expect(store.reactivateOpportunity).toBeTypeOf('function');
      expect(store.advanceOpportunityStage).toBeTypeOf('function');
      expect(store.promoteOpportunityToFlip).toBeTypeOf('function');
      expect(store.promoteOpportunityToRental).toBeTypeOf('function');

      // FundingSlice (4 actions)
      expect(store.addFunding).toBeTypeOf('function');
      expect(store.updateFunding).toBeTypeOf('function');
      expect(store.deleteFunding).toBeTypeOf('function');
      expect(store.syncFundingWithDealDelay).toBeTypeOf('function');

      // UtilitiesSlice (9 actions)
      expect(store.addUtilityStatement).toBeTypeOf('function');
      expect(store.deleteUtilityStatement).toBeTypeOf('function');
      expect(store.setStatementTenantBillingMethod).toBeTypeOf('function');
      expect(store.addMeterReading).toBeTypeOf('function');
      expect(store.deleteMeterReading).toBeTypeOf('function');
      expect(store.updateMeterReadingDispute).toBeTypeOf('function');
      expect(store.addPropertyMeter).toBeTypeOf('function');
      expect(store.updatePropertyMeter).toBeTypeOf('function');
      expect(store.deletePropertyMeter).toBeTypeOf('function');

      // TenantAccountingSlice (8 actions)
      expect(store.recordTenantPayment).toBeTypeOf('function');
      expect(store.updateTenantPayment).toBeTypeOf('function');
      expect(store.deleteTenantPayment).toBeTypeOf('function');
      expect(store.recordArrearsWriteOff).toBeTypeOf('function');
      expect(store.deleteArrearsWriteOff).toBeTypeOf('function');
      expect(store.updateArrearsOpeningBalance).toBeTypeOf('function');
      expect(store.addTransaction).toBeTypeOf('function');
      expect(store.deleteTransaction).toBeTypeOf('function');

      // TaskSlice (4 actions)
      expect(store.addTask).toBeTypeOf('function');
      expect(store.toggleTaskStatus).toBeTypeOf('function');
      expect(store.updateTask).toBeTypeOf('function');
      expect(store.deleteTask).toBeTypeOf('function');

      // DirectorySlice (7 actions)
      expect(store.addSupplier).toBeTypeOf('function');
      expect(store.updateSupplier).toBeTypeOf('function');
      expect(store.deleteSupplier).toBeTypeOf('function');
      expect(store.addMunicipalContact).toBeTypeOf('function');
      expect(store.updateMunicipalContact).toBeTypeOf('function');
      expect(store.deleteMunicipalContact).toBeTypeOf('function');
      expect(store.resetMunicipalDirectory).toBeTypeOf('function');

      // SettingsSlice (10 actions)
      expect(store.updateLiquidReserve).toBeTypeOf('function');
      expect(store.updateInvestorProfile).toBeTypeOf('function');
      expect(store.updateAiSettings).toBeTypeOf('function');
      expect(store.updateAnalyzerDraft).toBeTypeOf('function');
      expect(store.setRentalForecastView).toBeTypeOf('function');
      expect(store.toggleGuideStep).toBeTypeOf('function');
      expect(store.resetGuideProgress).toBeTypeOf('function');
      expect(store.toggleAnalyzerSectionVisibility).toBeTypeOf('function');
      expect(store.moveAnalyzerSection).toBeTypeOf('function');
      expect(store.applyAnalyzerLayoutPreset).toBeTypeOf('function');

      // SystemSlice (5 actions)
      expect(store.getSummary).toBeTypeOf('function');
      expect(store.hydrateFromCloudState).toBeTypeOf('function');
      expect(store.resetToDemoData).toBeTypeOf('function');
      expect(store.clearAllData).toBeTypeOf('function');
      expect(store.importPortfolioJSON).toBeTypeOf('function');
    });
  });

  describe('2. Cross-Slice Interactions & Synchronizations', () => {
    it('executes full BRRRR refinance lifecycle modifying rentals, tasks, and liquid capital reserve', () => {
      const initialReserve = usePortfolioStore.getState().liquidCapitalReserve;
      const targetRental = usePortfolioStore.getState().rentals[0];

      usePortfolioStore.getState().refinanceRental({
        rentalId: targetRental.id,
        newBankValuationZAR: 2_500_000,
        newMonthlyBondPaymentZAR: 18_000,
        newBondBalanceZAR: 1_750_000,
        cashEquityPulledOutZAR: 350_000,
        notes: 'Equity harvest for next flip acquisition',
      });

      const updatedState = usePortfolioStore.getState();
      const updatedRental = updatedState.rentals.find((r) => r.id === targetRental.id);

      // Verify rental slice updated
      expect(updatedRental?.marketValueZAR).toBe(2_500_000);
      expect(updatedRental?.outstandingBondBalanceZAR).toBe(1_750_000);
      expect(updatedRental?.monthlyBondPaymentZAR).toBe(18_000);
      expect(updatedRental?.totalEquityExtractedZAR).toBe(350_000);
      expect(updatedRental?.refinanceHistory).toHaveLength(1);

      // Verify settings slice updated liquid capital reserve
      expect(updatedState.liquidCapitalReserve).toBe(initialReserve + 350_000);
    });

    it('executes markRentalAsSold and reopenRental with liquid reserve credit and debit', () => {
      const initialReserve = usePortfolioStore.getState().liquidCapitalReserve;
      const rental = usePortfolioStore.getState().rentals[0];

      // Mark as sold
      usePortfolioStore.getState().markRentalAsSold(rental.id, 1_800_000, 500_000, '2026-10-09', 'Exit to private buyer');
      let state = usePortfolioStore.getState();
      let updatedRental = state.rentals.find((r) => r.id === rental.id);

      expect(updatedRental?.status).toBe('Sold');
      expect(updatedRental?.actualSalePriceZAR).toBe(1_800_000);
      expect(updatedRental?.netCashProceedsZAR).toBe(500_000);
      expect(state.liquidCapitalReserve).toBe(initialReserve + 500_000);

      // Reopen rental
      usePortfolioStore.getState().reopenRental(rental.id);
      state = usePortfolioStore.getState();
      updatedRental = state.rentals.find((r) => r.id === rental.id);

      expect(updatedRental?.status).toBe('Occupied');
      expect(updatedRental?.actualSalePriceZAR).toBeUndefined();
      expect(updatedRental?.netCashProceedsZAR).toBeUndefined();
      expect(state.liquidCapitalReserve).toBe(initialReserve);
    });

    it('executes deal promotion from OpportunitySlice to FlipSlice and RentalSlice', () => {
      const opp = usePortfolioStore.getState().opportunities[0];
      const oppId = opp.id;

      // Promote to Flip
      usePortfolioStore.getState().promoteOpportunityToFlip(oppId);
      let state = usePortfolioStore.getState();
      let updatedOpp = state.opportunities.find((o) => o.id === oppId);

      expect(updatedOpp?.status).toBe('Promoted to Flip');
      const createdFlip = state.flips.find((f) => f.title.includes(opp.title));
      expect(createdFlip).toBeDefined();
      expect(createdFlip?.purchasePriceZAR).toBe(opp.purchasePrice);

      // Tasks slice should receive conveyancing task
      const conveyancingTask = state.tasks.find((t) => t.linkedEntity?.id === createdFlip?.id);
      expect(conveyancingTask).toBeDefined();
      expect(conveyancingTask?.priority).toBe('Urgent');

      // Promote another opportunity to Rental
      const secondOpp = state.opportunities[1];
      usePortfolioStore.getState().promoteOpportunityToRental(secondOpp.id);
      state = usePortfolioStore.getState();
      const updatedSecondOpp = state.opportunities.find((o) => o.id === secondOpp.id);

      expect(updatedSecondOpp?.status).toBe('Promoted to Rental');
      const createdRental = state.rentals.find((r) => r.title === secondOpp.title);
      expect(createdRental).toBeDefined();
      expect(createdRental?.marketValueZAR).toBe(secondOpp.openMarketValueZAR);
    });

    it('carries over multi-unit leases, SPV admin, placement fees, Section 13sex shield, and floor area / VAT notes during promotion', () => {
      usePortfolioStore.getState().addOpportunity({
        id: 'opp-multi-unit-test',
        title: 'Midrand 4-Unit Block',
        address: '100 Lever Rd',
        city: 'Midrand',
        province: 'Gauteng',
        source: 'iGrow Rentals',
        strategy: 'BRRRR',
        openMarketValueZAR: 2600000,
        purchasePrice: 2000000,
        numberOfUnits: 4,
        floorAreaSqm: 250,
        isVatInclusiveDeveloperSale: true,
        tenantPlacementFeePercent: 8.33,
        annualSpvAdminAuditFeeZAR: 12000,
        refinanceLtvPercent: 75,
        monthlyMaintenanceReserveZAR: 800,
        builtInEquityZAR: 600000,
        builtInEquityPercent: 23.08,
        estimatedRehabCost: 150000,
        monthlyRentalEstimate: 25000,
        monthlyLevies: 2400,
        monthlyRatesTaxes: 1600,
        annualInsurance: 6000,
        managementFeePercent: 8,
        vacancyRatePercent: 5,
        targetExitPrice: 2700000,
        holdingPeriodMonths: 6,
        loanToValuePercent: 80,
        bondLTV: 80,
        depositZAR: 400000,
        interestRatePercent: 11.75,
        loanTermYears: 20,
        section13sex: {
          isEligible: true,
          buildingDeductionBaseZAR: 1100000,
          annualAllowanceZAR: 55000,
          taxRatePercent: 27,
          annualTaxSavingsZAR: 14850,
          twentyYearCumulativeSavingsZAR: 297000,
        },
        costs: {
          purchasePrice: 2000000,
          transferDuty: 0,
          conveyancingFee: 32000,
          bondRegistrationFee: 28000,
          deedsOfficeFee: 1500,
          ficaSundries: 850,
          totalAcquisitionCost: 2062350,
        },
        grossYield: 15,
        capRate: 11,
        netRoi: 18,
        monthlyCashFlow: 3200,
        projectedFlipNetProfit: 300000,
        projectedFlipRoi: 14,
        status: 'Screening',
        createdAt: '2026-01-01T00:00:00Z',
      });

      usePortfolioStore.getState().promoteOpportunityToRental('opp-multi-unit-test');
      let state = usePortfolioStore.getState();
      const rental = state.rentals.find((r) => r.title === 'Midrand 4-Unit Block');
      expect(rental).toBeDefined();
      expect(rental?.leases).toHaveLength(4);
      expect(rental?.leases.map((l) => l.unitName)).toEqual(['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4']);
      expect(rental?.leases.reduce((s, l) => s + l.monthlyRentZAR, 0)).toBe(25000);
      expect(rental?.isBrrrrProperty).toBe(true);
      // Gross 5% annual allowance stored (rentals.ts applies entity tax rate once)
      expect(rental?.section13sexAnnualShieldZAR).toBe(55000);
      // 800 base maintenance + 12000/12 SPV admin = 1800
      expect(rental?.monthlyMaintenanceReserveZAR).toBe(1800);
      // 8% management + 8.33% placement = 16.33%
      expect(rental?.agencyCommissionPercent).toBeCloseTo(16.33, 2);
      expect(rental?.notes).toContain('4 Units');
      expect(rental?.notes).toContain('250 m²');
      expect(rental?.notes).toContain('VAT-Inclusive Developer Sale');

      // Also verify Flip promotion carries over strategy, source, municipalValuationZAR, and multi-unit/sqm/VAT notes
      usePortfolioStore.getState().promoteOpportunityToFlip('opp-multi-unit-test');
      state = usePortfolioStore.getState();
      const flip = state.flips.find((f) => f.title.includes('Midrand 4-Unit Block'));
      expect(flip).toBeDefined();
      expect(flip?.strategy).toBe('BRRRR');
      expect(flip?.source).toBe('iGrow Rentals');
      expect(flip?.municipalValuationZAR).toBe(2600000);
      expect(flip?.notes).toContain('4 Units');
      expect(flip?.notes).toContain('250 m²');
      expect(flip?.notes).toContain('VAT-Inclusive Developer Sale');
    });

    it('toggles analyzer section visibility, reorders sections safely, and applies presets', () => {
      const store = usePortfolioStore.getState();

      // Initial state
      expect(store.analyzerSectionOrder).toEqual([
        'capexRehabStack',
        'scorecard',
        'holdingExit',
        'vacancyAgent',
        'opexReserves',
        'auctionDistressed',
        'pieActRisk',
        'mortgageEngine',
        'longTermProjections',
        'stressTaxOverrides',
      ]);
      expect(store.hiddenAnalyzerSections).toEqual([]);

      // 1. Toggle visibility
      store.toggleAnalyzerSectionVisibility('scorecard');
      expect(usePortfolioStore.getState().hiddenAnalyzerSections).toEqual(['scorecard']);

      store.toggleAnalyzerSectionVisibility('scorecard');
      expect(usePortfolioStore.getState().hiddenAnalyzerSections).toEqual([]);

      // 2. Move section up / down
      // Boundary check: move first section up does nothing
      store.moveAnalyzerSection('capexRehabStack', 'up');
      expect(usePortfolioStore.getState().analyzerSectionOrder[0]).toBe('capexRehabStack');

      // Move capexRehabStack down
      store.moveAnalyzerSection('capexRehabStack', 'down');
      expect(usePortfolioStore.getState().analyzerSectionOrder[0]).toBe('scorecard');
      expect(usePortfolioStore.getState().analyzerSectionOrder[1]).toBe('capexRehabStack');

      // Boundary check: move last section down does nothing
      store.moveAnalyzerSection('stressTaxOverrides', 'down');
      expect(usePortfolioStore.getState().analyzerSectionOrder[9]).toBe('stressTaxOverrides');

      // 3. Apply 'napkin' preset with strategy awareness
      // Default / Rental strategy: keeps vacancyAgent & mortgageEngine visible
      store.applyAnalyzerLayoutPreset('napkin', 'Rental');
      const napkinRentalState = usePortfolioStore.getState();
      expect(napkinRentalState.hiddenAnalyzerSections).toContain('scorecard');
      expect(napkinRentalState.hiddenAnalyzerSections).toContain('holdingExit');
      expect(napkinRentalState.hiddenAnalyzerSections).toContain('opexReserves');
      expect(napkinRentalState.hiddenAnalyzerSections).toContain('auctionDistressed');
      expect(napkinRentalState.hiddenAnalyzerSections).toContain('pieActRisk');
      expect(napkinRentalState.hiddenAnalyzerSections).toContain('longTermProjections');
      expect(napkinRentalState.hiddenAnalyzerSections).toContain('stressTaxOverrides');
      expect(napkinRentalState.hiddenAnalyzerSections).not.toContain('vacancyAgent');
      expect(napkinRentalState.hiddenAnalyzerSections).not.toContain('mortgageEngine');

      // Development strategy: keeps capexRehabStack & mortgageEngine visible
      store.applyAnalyzerLayoutPreset('napkin', 'Development');
      const napkinDevState = usePortfolioStore.getState();
      expect(napkinDevState.hiddenAnalyzerSections).not.toContain('capexRehabStack');
      expect(napkinDevState.hiddenAnalyzerSections).not.toContain('mortgageEngine');
      expect(napkinDevState.hiddenAnalyzerSections).toContain('scorecard');
      expect(napkinDevState.hiddenAnalyzerSections).toContain('vacancyAgent');

      // 4. Apply 'full' preset (resets order and clears hidden)
      store.applyAnalyzerLayoutPreset('full');
      const fullState = usePortfolioStore.getState();
      expect(fullState.hiddenAnalyzerSections).toEqual([]);
      expect(fullState.analyzerSectionOrder[0]).toBe('capexRehabStack');
      expect(fullState.analyzerSectionOrder[1]).toBe('scorecard');
    });
  });

  describe('3. Backward-Compatible Re-Exports Parity', () => {
    it('verifies all expected functions and selectors are exported from usePortfolioStore.ts', () => {
      expect(computePortfolioSummary).toBeTypeOf('function');
      expect(usePortfolioSummary).toBeTypeOf('function');
      expect(computeEquityAlerts).toBeTypeOf('function');
      expect(syncLeaseExpiryTasks).toBeTypeOf('function');
      expect(syncAgmReminderTask).toBeTypeOf('function');
      expect(sanitizeCompletedGuideSteps).toBeTypeOf('function');
    });

    it('verifies index.ts barrel exposes both store facade and task sync utilities', () => {
      expect(storeBarrel.usePortfolioStore).toBeDefined();
      expect(storeBarrel.syncLeaseExpiryTasks).toBeDefined();
      expect(storeBarrel.syncAgmReminderTask).toBeDefined();
      expect(storeBarrel.computePortfolioSummary).toBeDefined();
    });
  });

  describe('4. Acyclic Leaf taskSync Utility Invariants', () => {
    it('creates lease expiry reminder and handles cancellation on expired dates', () => {
      const futureLeaseEndDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const leases = [
        {
          id: 'test-lease-99',
          tenantName: 'John Doe',
          unitName: 'Unit 1',
          monthlyRentZAR: 10000,
          depositHeldZAR: 20000,
          annualEscalationPercent: 7,
          status: 'Occupied' as const,
          leaseStartDate: '2025-01-01',
          leaseEndDate: futureLeaseEndDate,
        },
      ];

      const tasks = syncLeaseExpiryTasks([], 'rental-test-id', 'Test Property', leases);
      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('task-lease-expiry-test-lease-99');
      expect(tasks[0].status).toBe('Pending');

      // Now with expired lease
      const expiredLeases = [
        {
          ...leases[0],
          leaseEndDate: '2024-01-01',
        },
      ];
      const cleanedTasks = syncLeaseExpiryTasks(tasks, 'rental-test-id', 'Test Property', expiredLeases);
      expect(cleanedTasks).toHaveLength(0);
    });

    it('creates body corporate AGM reminder and removes when date cleared', () => {
      const tasks = syncAgmReminderTask([], 'flip', 'flip-test-1', 'Sandton Manor', '2026-11-15');
      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('task-agm-flip-test-1');
      expect(tasks[0].title).toContain('Attend Body Corporate AGM');

      // Clear AGM date
      const clearedTasks = syncAgmReminderTask(tasks, 'flip', 'flip-test-1', 'Sandton Manor', undefined);
      expect(clearedTasks).toHaveLength(0);
    });
  });

  describe('5. Analyzer Pass 1B-1 Promotion Integrity & Funding Link Migration', () => {
    it('promoteOpportunityToFlip preserves R0 rehab, distressed arrears/auction fees, bond exit terms, empty BOQ, and migrates funding links', () => {
      const opp = usePortfolioStore.getState().opportunities[0];
      const promoOpp = {
        ...opp,
        id: 'opp-flip-clean-1',
        title: 'Clean Sheriff Auction',
        estimatedRehabCost: 0,
        auctioneerCommissionZAR: 150_000,
        municipalArrearsZAR: 38_000,
        monthlyBondPaymentZAR: 11_000,
        monthlyLevies: 1_500,
        monthlyRatesTaxes: 1_200,
        propertyType: 'Freehold House' as const,
        annualInsurance: 6_000, // R 500/mo
        monthlyOtherHoldingCostZAR: 800,
        monthlyHoldingCostZAR: undefined,
        bondCancellationFeeZAR: 6_500,
        earlyTerminationNoticeGiven: false,
        earlyTerminationPenaltyZAR: 22_000,
      };

      usePortfolioStore.setState((s) => ({
        opportunities: [promoOpp, ...s.opportunities],
        funding: [
          {
            id: 'fund-migrate-flip',
            lenderName: 'Bridge Syndicate',
            entityOrContact: 'Desk',
            emailPhone: '',
            fundingType: 'Private Lender',
            capitalAmountZAR: 900_000,
            disbursementDate: '2026-11-01',
            maturityDate: '2027-05-01',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 14,
            paymentSchedule: 'Monthly Interest',
            linkedDealId: 'opp-flip-clean-1',
            linkedDealName: 'Clean Sheriff Auction',
            totalRepaidZAR: 0,
            status: 'Active',
          },
          ...s.funding,
        ],
      }));

      usePortfolioStore.getState().promoteOpportunityToFlip('opp-flip-clean-1');
      const state = usePortfolioStore.getState();
      const flip = state.flips.find((f) => f.title === 'Clean Sheriff Auction (Flip)')!;
      expect(flip).toBeDefined();
      expect(flip.baselineRenovationBudgetZAR).toBe(0);
      expect(flip.boq).toEqual([]);
      expect(flip.municipalClearance?.sec118ArrearsZAR).toBe(38_000);
      expect(flip.bondCancellationFeeZAR).toBe(6_500);
      expect(flip.earlyTerminationNoticeGiven).toBe(false);
      expect(flip.earlyTerminationPenaltyZAR).toBe(22_000);
      // Freehold levies = 0; Bond 11,000 + Rates 1,200 + Insurance 500 + Other 800 = 13,500
      expect(flip.monthlyHoldingCostZAR).toBe(13_500);
      expect(flip.linkedFundingIds).toContain('fund-migrate-flip');

      const migratedFunding = state.funding.find((f) => f.id === 'fund-migrate-flip')!;
      expect(migratedFunding.linkedDealId).toBe(flip.id);
      expect(migratedFunding.linkedDealName).toBe(flip.title);
    });

    it('promoteOpportunityToRental sets monthlyAgentFeeZAR=0 for Vacant leases and migrates linked funding', () => {
      const opp = usePortfolioStore.getState().opportunities[1];
      const promoRentalOpp = {
        ...opp,
        id: 'opp-rental-link-1',
        title: 'Rosebank Vacant Suite',
        monthlyRentalEstimate: 15_000,
        managementFeePercent: 8,
        tenantPlacementFeePercent: 0,
      };
      usePortfolioStore.setState((s) => ({
        opportunities: [promoRentalOpp, ...s.opportunities],
        funding: [
          {
            id: 'fund-migrate-rental',
            lenderName: 'Rental Mezz Lender',
            entityOrContact: 'Desk',
            emailPhone: '',
            fundingType: 'Private Lender',
            capitalAmountZAR: 300_000,
            disbursementDate: '2026-11-01',
            maturityDate: '2027-11-01',
            returnTermsType: 'Fixed Interest',
            returnRatePercent: 12,
            paymentSchedule: 'Monthly Interest',
            linkedDealId: 'opp-rental-link-1',
            linkedDealName: 'Rosebank Vacant Suite',
            totalRepaidZAR: 0,
            status: 'Active',
          },
          ...s.funding,
        ],
      }));

      usePortfolioStore.getState().promoteOpportunityToRental('opp-rental-link-1');
      const state = usePortfolioStore.getState();
      const rental = state.rentals.find((r) => r.title === 'Rosebank Vacant Suite')!;
      expect(rental).toBeDefined();
      expect(rental.monthlyAgentFeeZAR).toBe(0);

      const migratedFunding = state.funding.find((f) => f.id === 'fund-migrate-rental')!;
      expect(migratedFunding.linkedDealId).toBe(rental.id);
    });

    it('promoteOpportunityToDevelopment preserves unitCount=1, auction/eviction costs, driveVault, and sizes facility & basis from full TDC', () => {
      const opp = usePortfolioStore.getState().opportunities[0];
      const singleUnitDevOpp = {
        ...opp,
        id: 'opp-dev-single-1',
        title: 'Single Cluster Build',
        strategy: 'Development' as const,
        numberOfUnits: 1,
        floorAreaSqm: 120,
        purchasePrice: 900_000,
        hardCostPerSqmZAR: 10_000,
        seniorDebtLtcPercent: 65,
        auctioneerCommissionZAR: 50_000,
        costs: {
          ...opp.costs,
          purchasePrice: 900_000,
          totalAcquisitionCost: 960_000,
        },
        driveVault: { masterFolderUrl: 'https://drive.example/single-dev' },
      };

      usePortfolioStore.setState((s) => ({
        opportunities: [singleUnitDevOpp, ...s.opportunities],
      }));

      const devId = usePortfolioStore.getState().promoteOpportunityToDevelopment('opp-dev-single-1');
      const dev = usePortfolioStore.getState().developments.find((d) => d.id === devId)!;

      // unitCount=1 preserved instead of forced to 4
      expect(dev.units).toHaveLength(1);
      // Preserves auctioneerCommission (50k) + baseAcq (60k) + eviction legal (40k from opp[0]) = 150k
      expect(dev.acquisitionCostsZAR).toBe(150_000);
      expect(dev.driveVault?.masterFolderUrl).toBe('https://drive.example/single-dev');
      expect(dev.occupantRisk).toBeDefined();
      // Full TDC includes soft costs, contingency & carrying burn -> allocatedCostBasisZAR > land + hardBuild (900k + 1.2M = 2.1M)
      expect(dev.units[0].allocatedCostBasisZAR).toBeGreaterThan(2_100_000);
      expect(dev.developmentFacilityLimitZAR).toBe(Math.round(dev.units[0].allocatedCostBasisZAR * 0.65));
    });
  });
});
