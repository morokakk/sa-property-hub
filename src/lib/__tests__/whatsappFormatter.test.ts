import { describe, it, expect } from 'vitest';
import {
  formatOpportunityForWhatsApp,
  formatFlipForWhatsApp,
  formatProposalPitchForWhatsApp,
  formatPaymentStatement,
  formatPieActWhatsAppBlock,
  formatTenantAccountStatementForWhatsApp,
  formatTenantPaymentReceiptForWhatsApp,
  formatCommercialInvoiceForWhatsApp,
  formatConsolidatedOverviewForWhatsApp,
  getStatementDueDate,
  formatContractorDispatchForWhatsApp,
  formatTenantMaintenanceRequestForWhatsApp,
  formatApplicantDocsRequestForWhatsApp,
  formatApplicantApprovalForWhatsApp,
  formatApplicantDeclineForWhatsApp,
} from '../whatsappFormatter';
import { formatZAR, formatDate } from '../formatters';
import { OpportunityDeal, FlipProject, InvestorProfile, OccupantRiskProfile, RentalProperty, AncillaryIncome, UtilityStatement } from '@/types';

describe('whatsappFormatter - Strategy Adaptive Formatting', () => {
  const mockInvestorProfile: InvestorProfile = {
    entityName: 'Apex Capital Properties',
    tradingAs: 'Apex Prop',
    registrationOrId: '2023/123456/07',
    contactNumber: '+27 82 123 4567',
    email: 'deals@apexcapital.co.za',
    website: 'https://apexcapital.co.za',
    physicalAddress: 'Sandton, Johannesburg',
    bioSummary: 'Private real estate investment firm',
    defaultPrimeRatePercent: 11.75,
    baselineHurdleYieldPercent: 10.0,
    defaultAgentCommissionPercent: 5.0,
  };

  const baseFlipDeal: OpportunityDeal = {
    id: 'opp-flip-1',
    title: 'Berea High-Yield Fix & Flip',
    address: '45 Lily Avenue, Berea',
    city: 'Johannesburg',
    province: 'Gauteng',
    propertyType: 'Sectional Title Apartment',
    source: 'Distressed Sale / Repo',
    status: 'Screening',
    strategy: 'Flip',
    openMarketValueZAR: 1_200_000,
    purchasePrice: 650_000,
    builtInEquityZAR: 550_000,
    builtInEquityPercent: 45.8,
    estimatedRehabCost: 180_000,
    monthlyRentalEstimate: 8_500,
    monthlyLevies: 1_800,
    monthlyRatesTaxes: 900,
    annualInsurance: 7_200,
    managementFeePercent: 8,
    vacancyRatePercent: 5,
    targetExitPrice: 1_150_000,
    holdingPeriodMonths: 6,
    monthlyBondPaymentZAR: 5_200,
    monthlyOtherHoldingCostZAR: 1_500,
    monthlyHoldingCostZAR: 9_400, // 5200 + 1800 + 900 + 1500
    loanToValuePercent: 80,
    bondLTV: 80,
    depositZAR: 130_000,
    interestRatePercent: 11.75,
    loanTermYears: 20,
    bondTermYears: 20,
    costs: {
      purchasePrice: 650_000,
      transferDuty: 0,
      conveyancingFee: 22_000,
      bondRegistrationFee: 18_000,
      deedsOfficeFee: 2_500,
      ficaSundries: 1_500,
      totalAcquisitionCost: 694_000,
    },
    grossYield: 15.7,
    capRate: 12.0,
    netRoi: 18.5,
    monthlyCashFlow: 0,
    initialCapitalRequired: 384_000,
    projectedFlipNetProfit: 276_000,
    projectedFlipRoi: 29.5,
    createdAt: '2026-09-20',
  };

  const baseRentalDeal: OpportunityDeal = {
    id: 'opp-rental-1',
    title: 'Ferndale Cash-Flow Duplex',
    address: '12 Dover Street, Ferndale',
    city: 'Randburg',
    province: 'Gauteng',
    propertyType: 'Townhouse / Cluster',
    source: 'Private Agent',
    status: 'Screening',
    strategy: 'Rental',
    openMarketValueZAR: 1_400_000,
    purchasePrice: 1_100_000,
    builtInEquityZAR: 300_000,
    builtInEquityPercent: 21.4,
    estimatedRehabCost: 50_000,
    monthlyRentalEstimate: 14_000,
    monthlyLevies: 1_500,
    monthlyRatesTaxes: 1_100,
    annualInsurance: 7_200,
    managementFeePercent: 8,
    vacancyRatePercent: 5,
    targetExitPrice: 1_500_000,
    holdingPeriodMonths: 6,
    loanToValuePercent: 90,
    bondLTV: 90,
    depositZAR: 110_000,
    interestRatePercent: 11.75,
    loanTermYears: 20,
    bondTermYears: 20,
    annualCapitalGrowthPercent: 5.0,
    annualRentalEscalationPercent: 6.0,
    annualExpenseInflationPercent: 6.0,
    costs: {
      purchasePrice: 1_100_000,
      transferDuty: 0,
      conveyancingFee: 28_000,
      bondRegistrationFee: 24_000,
      deedsOfficeFee: 2_500,
      ficaSundries: 1_500,
      totalAcquisitionCost: 1_156_000,
    },
    grossYield: 14.5,
    capRate: 11.2,
    netRoi: 14.8,
    monthlyCashFlow: 1_850,
    initialCapitalRequired: 216_000,
    projectedFlipNetProfit: 0,
    projectedFlipRoi: 0,
    createdAt: '2026-09-20',
  };

  it('formats Buy-and-Flip opportunity with holding period reserve and true net profit', () => {
    const output = formatOpportunityForWhatsApp(baseFlipDeal, mockInvestorProfile);

    // Verify Strategy Header
    expect(output).toContain('BUY-AND-FLIP OPPORTUNITY');
    expect(output).toContain('Strategy: Buy & Flip');

    // Verify Holding Cost Escrow & Breakdown
    expect(output).toContain('Holding Period Reserve:');
    expect(output).toContain('6 mos @');
    expect(output).toContain('↳ Bond:');
    expect(output).toContain('Levies:');
    expect(output).toContain('Rates:');
    expect(output).toContain('Security:');

    // Verify Exit & Net Profit
    expect(output).toContain('Projected Net Flip Profit:');
    expect(output).toContain('(After capex & carrying escrow)');
    expect(output).toContain('Net Project ROI:');

    // Should NOT contain long-term rental compounding or 20-year bond paydown
    expect(output).not.toContain('LONG-TERM WEALTH COMPOUNDING');
    expect(output).not.toContain('10-Yr Net Equity');
    expect(output).not.toContain('Debt-Free');

    // Verify Investor Profile
    expect(output).toContain('Apex Capital Properties');
    expect(output).toContain('+27 82 123 4567');
  });

  it('formats Buy-and-Hold Rental opportunity with yields and 10/20-year wealth compounding', () => {
    const output = formatOpportunityForWhatsApp(baseRentalDeal, mockInvestorProfile);

    // Verify Strategy Header
    expect(output).toContain('BUY-AND-HOLD RENTAL OPPORTUNITY');
    expect(output).toContain('Strategy: Buy & Hold Rental');

    // Verify Yields and Cash Flow
    expect(output).toContain('CASH FLOW & YIELD PERFORMANCE');
    expect(output).toContain('Gross Yield:');
    expect(output).toContain('Cap Rate:');
    expect(output).toContain('Net Cash Flow:');

    // Verify Long Term Wealth Compounding
    expect(output).toContain('LONG-TERM WEALTH COMPOUNDING');
    expect(output).toContain('10-Yr Net Equity:');
    expect(output).toContain('20-Yr Net Equity (Debt-Free):');
    expect(output).toContain('Escalation: 5% Capital • 6% Rent Escalation');

    // Should NOT contain flip carrying escrow
    expect(output).not.toContain('Holding Period Reserve:');
    expect(output).not.toContain('Projected Net Flip Profit');
  });

  it('formats FlipProject summary with holding reserve deducted from profit', () => {
    const flipProject: FlipProject = {
      id: 'flip-123',
      title: 'Kensington House Modernization',
      address: '77 Roberts Ave',
      city: 'Johannesburg',
      purchaseDate: '2026-05-01',
      purchasePriceZAR: 900_000,
      acquisitionCostsZAR: 45_000,
      baselineRenovationBudgetZAR: 250_000,
      targetExitPriceZAR: 1_650_000,
      targetCompletionDate: '2026-11-30',
      currentPhase: 'Finishes & Tiling',
      linkedFundingIds: [],
      estimatedDurationMonths: 6,
      monthlyHoldingCostZAR: 12_000,
      monthlyBondPaymentZAR: 7_500,
      monthlyLeviesZAR: 0,
      monthlyRatesTaxesZAR: 1_500,
      monthlyOtherHoldingCostZAR: 3_000,
      status: 'Active',
      strategy: 'Flip',
      boq: [
        {
          id: 'b1',
          itemDescription: 'Kitchen & Cabinetry',
          category: 'Kitchen & Cabinetry',
          quantity: 1,
          unit: 'lump sum',
          baselineUnitCostZAR: 80_000,
          baselineTotalZAR: 80_000,
          actualCostZAR: 80_000,
          varianceZAR: 0,
          supplierOrContractor: 'Top Joinery',
          status: 'Completed',
        },
      ],
      capitalRaisedZAR: 800_000,
      fundingRequiredZAR: 1_200_000,
      primaryFunderName: 'Standard Private Capital',
      promisedReturnRatePercent: 15,
      promisedReturnType: 'Fixed Interest',
      securityOffered: '1st Mortgage Bond',
    };

    const output = formatFlipForWhatsApp(flipProject, mockInvestorProfile);

    expect(output).toContain('BUY-AND-FLIP DEAL SNAPSHOT');
    expect(output).toContain('Holding Period Reserve:');
    expect(output).toContain('6 mos @');
    expect(output).toContain('↳ Bond:');
    expect(output).toContain('Projected Net Profit:');
    expect(output).toContain('(After capex & holding reserve)');
    expect(output).toContain('Lead Funder: *Standard Private Capital*');
    expect(output).toContain('Promised Return: *15%*');
  });

  it('formats Proposal Generator private lender pitch memorandum', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-pitch-1',
        title: 'Morningside Executive Apartment Flip',
        address: '12 Rivonia Road',
        city: 'Sandton',
        purchasePrice: 1_200_000,
        acquisitionCosts: 65_000,
        renovationBudget: 220_000,
        targetExitPrice: 1_850_000,
        completionDate: '2026-12-15',
        strategy: 'Flip',
        holdingDurationMonths: 6,
        monthlyHoldingCost: 11_500,
        monthlyBondHolding: 7_000,
        monthlyLeviesHolding: 2_000,
        monthlyRatesHolding: 1_500,
        monthlyOtherHolding: 1_000,
      },
      strategy: 'Flip',
      capitalRequested: 1_000_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 14.5,
      securityType: '2nd Mortgage Bond registered over title deed',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('CONFIDENTIAL INVESTMENT MEMORANDUM');
    expect(output).toContain('Morningside Executive Apartment Flip');
    expect(output).toContain('Strategy Mandate: *Buy & Flip*');
    expect(output).toContain('Holding Cost Escrow:');
    expect(output).toContain('Total Project Outlay:');
    expect(output).toContain('Facility Principal:');
    expect(output).toContain('Proposed Return: *14.5%* (p.a. Fixed Interest)');
    expect(output).toContain('Coupon Payout: Monthly in advance');
    expect(output).toContain('Sponsor: Apex Capital Properties');
  });

  it('formats Proposal Generator pitch with custom Value-Add Thesis note', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-pitch-2',
        title: 'Kloof Street Heritage Redesign',
        address: '74 Kloof Street',
        city: 'Cape Town',
        purchasePrice: 3_800_000,
        acquisitionCosts: 315_000,
        renovationBudget: 750_000,
        targetExitPrice: 5_650_000,
        strategy: 'Flip',
        holdingDurationMonths: 6,
        notes: 'Restoring historic Victorian facade while introducing open-plan modern Scandinavian interior.',
      },
      strategy: 'Flip',
      capitalRequested: 1_800_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 14.0,
      securityType: '1st registered second-mortgage bond',
      notes: 'Restoring historic Victorian facade while introducing open-plan modern Scandinavian interior.',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('• Value-Add Thesis: "Restoring historic Victorian facade while introducing open-plan modern Scandinavian interior."');
  });

  it('formats Proposal Generator pitch with High-Street Auction sourcing and distressed arrears', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-auction-1',
        title: 'Parkhurst Distressed Sheriff Auction',
        address: '42 4th Avenue, Parkhurst',
        city: 'Johannesburg',
        purchasePrice: 1_750_000,
        acquisitionCosts: 95_000,
        renovationBudget: 450_000,
        targetExitPrice: 2_850_000,
        strategy: 'Flip',
        source: 'High-Street Auction',
        auctioneerCommission: 201_250,
        municipalArrears: 45_000,
        holdingDurationMonths: 6,
        monthlyHoldingCost: 15_000,
      },
      strategy: 'Flip',
      capitalRequested: 1_500_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 15.0,
      securityType: '2nd Mortgage Bond registered over title deed',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('Sourcing Channel: High-Street Auction (10% Cash Guarantee Secured)');
    expect(output).toContain("Auctioneer Fee (Buyer's Premium + VAT):");
    expect(output).toContain('Municipal Clearance Arrears:');
  });

  it('formats Proposal Generator pitch and opportunity card with Sheriff Auction statutory Rule 68 commission', () => {
    const pitch = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-sheriff-1',
        title: 'Parkhurst Distressed Sheriff Auction',
        address: '42 4th Avenue, Parkhurst',
        city: 'Johannesburg',
        purchasePrice: 1_750_000,
        acquisitionCosts: 95_000,
        renovationBudget: 450_000,
        targetExitPrice: 2_850_000,
        strategy: 'Flip',
        source: 'Sheriff Auction',
        auctioneerCommission: 42_262.5,
        municipalArrears: 45_000,
        holdingDurationMonths: 6,
        monthlyHoldingCost: 15_000,
      },
      strategy: 'Flip',
      capitalRequested: 1_500_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 15.0,
      securityType: '2nd Mortgage Bond registered over title deed',
      investorProfile: mockInvestorProfile,
    });

    expect(pitch).toContain('Sourcing Channel: Sheriff Auction (Sale in Execution • Statutory Rule 68 Tariff • 10% Deposit)');
    expect(pitch).toContain('Sheriff Commission (Rule 68 Statutory):');
    expect(pitch).toContain('Municipal Clearance Arrears:');

    const oppMsg = formatOpportunityForWhatsApp(
      {
        ...baseFlipDeal,
        source: 'Sheriff Auction',
        strategy: 'Flip',
        auctioneerCommissionZAR: 42_262.5,
        municipalArrearsZAR: 45_000,
        auctionReservePriceZAR: 1_200_000,
        sheriffOffice: 'Sheriff Johannesburg North',
      },
      mockInvestorProfile
    );
    expect(oppMsg).toContain('Sheriff Auction (Sale in Execution) - Sheriff Johannesburg North');
    expect(oppMsg).toContain('Sheriff Commission (Rule 68 Statutory):');
    expect(oppMsg).toContain('Municipal Section 118 Arrears:');
    expect(oppMsg).toContain('Auction Reserve Price:');
  });

  it('formats Proposal Generator pitch for iGrow Turnkey Rental with Section 13sex', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-igrow-1',
        title: 'Greencreek Riverwalk Developer Unit',
        address: 'Greencreek Estate',
        city: 'Pretoria',
        purchasePrice: 899_000,
        acquisitionCosts: 35_000,
        renovationBudget: 0,
        targetExitPrice: 1_150_000,
        strategy: 'Rental',
        source: 'iGrow Rentals',
        isSection13Eligible: true,
      },
      strategy: 'Rental',
      capitalRequested: 600_000,
      fundingOfferType: 'Profit Share',
      offeredRate: 20.0,
      securityType: 'JV Syndicate Profit Participation',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('Sourcing Channel: iGrow Rentals (Turnkey • Section 13sex Tax Shield • R0 Transfer Duty)');
    expect(output).toContain('SARS Transfer Duty: *R 0* (VAT Inclusive Developer Stock)');
    expect(output).toContain('SARS Tax Shield: *Section 13sex Eligible*');
  });

  it('formats Proposal Generator pitch for BRRRR strategy with refinance exit terms', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-brrrr-1',
        title: 'Berea Value-Add BRRRR Conversion',
        address: '88 Tudhope Avenue',
        city: 'Johannesburg',
        purchasePrice: 650_000,
        acquisitionCosts: 45_000,
        renovationBudget: 250_000,
        targetExitPrice: 1_350_000,
        strategy: 'BRRRR',
        source: 'Distressed Sale / Repo',
        arvZAR: 1_350_000,
        refinanceLtvPercent: 75,
      },
      strategy: 'BRRRR',
      capitalRequested: 700_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 14.0,
      securityType: '1st Mortgage Bridge Bond',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('Strategy Mandate: *Hybrid BRRRR*');
    expect(output).toContain('Sourcing Channel: Distressed Bank Repo');
    expect(output).toContain('Post-Rehab ARV Valuation:');
    expect(output).toContain('Lender Capital Exit: Phase 2 Bank Refinance @ Month 6');
  });

  it('formats Proposal Generator pitch for rental deal suppressing municipal arrears and adding collection track record', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-rental-1',
        type: 'rental',
        title: 'Sandhurst Executive Suite',
        address: '35 Fredman Drive',
        city: 'Sandton',
        purchasePrice: 2_100_000,
        acquisitionCosts: 105_000,
        renovationBudget: 0,
        targetExitPrice: 2_450_000,
        strategy: 'Rental',
        source: 'Private Agent',
        municipalArrears: 111_000, // Should be suppressed for rental
        collectionRate: 85.2,
        totalCollected12m: 170_000,
        totalBilled12m: 200_000,
        tenantArrears: 30_000,
      },
      strategy: 'Rental',
      capitalRequested: 1_000_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 13.5,
      securityType: '2nd Mortgage Bond registered over title deed',
      investorProfile: mockInvestorProfile,
    });

    // Suppress municipal clearance arrears line
    expect(output).not.toContain('Municipal Clearance Arrears:');

    // Output 12-month collection metrics
    expect(output).toContain(`• 12-Mo Collection Rate: 85.2% (${formatZAR(170_000)} of ${formatZAR(200_000)})`);
    expect(output).toContain(`• Tenant Arrears Receivable: ${formatZAR(30_000)} (Excluded from project outlay)`);
    expect(output).toContain('Diligence Note: Tenant Collection Risk flagged (<90% collection).');

    // Must not leak tenant personal details
    expect(output).not.toContain('Dr. Thabo Mokoena');
    expect(output).not.toContain('+27 82 456 7890');
  });

  it('formats Proposal Generator pitch for healthy rental without diligence alert', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-rental-healthy',
        type: 'rental',
        title: 'Rosebank Luxury Lofts',
        address: '15 Oxford Road',
        city: 'Johannesburg',
        purchasePrice: 1_800_000,
        acquisitionCosts: 90_000,
        renovationBudget: 0,
        targetExitPrice: 2_100_000,
        strategy: 'Rental',
        source: 'Private Agent',
        collectionRate: 100,
        totalCollected12m: 180_000,
        totalBilled12m: 180_000,
        tenantArrears: 0,
      },
      strategy: 'Rental',
      capitalRequested: 900_000,
      fundingOfferType: 'Fixed Interest',
      offeredRate: 13.5,
      securityType: '2nd Mortgage Bond',
      investorProfile: mockInvestorProfile,
    });

    expect(output).not.toContain('Municipal Clearance Arrears:');
    expect(output).toContain(`• 12-Mo Collection Rate: 100% (${formatZAR(180_000)} of ${formatZAR(180_000)})`);
    expect(output).not.toContain('Tenant Arrears Receivable:');
    expect(output).not.toContain('Tenant Collection Risk flagged');
  });

  it('formats Proposal Generator pitch with Monthly Coupon return structure', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-coupon-1',
        title: 'Kloof Street Heritage Redesign',
        address: '74 Kloof Street',
        city: 'Cape Town',
        purchasePrice: 3_800_000,
        acquisitionCosts: 315_000,
        renovationBudget: 750_000,
        targetExitPrice: 5_650_000,
        strategy: 'Flip',
        holdingDurationMonths: 6,
      },
      strategy: 'Flip',
      capitalRequested: 1_300_000,
      fundingOfferType: 'Monthly Coupon',
      offeredRate: 14.0,
      securityType: '1st registered second-mortgage bond',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('• Proposed Return: *14%* (p.a. Monthly Coupon)');
    expect(output).toContain('• Coupon Payout: Monthly in advance');
    expect(output).toContain(`Projected Total Payout: *${formatZAR(1_391_002)}* (${formatZAR(15_167)}/mo over 6 months)`);
  });

  it('formats Proposal Generator pitch with Bullet Repayment return structure', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-bullet-1',
        title: 'Waterkloof Diplomatic Fixer',
        address: '112 Crown Avenue',
        city: 'Pretoria',
        purchasePrice: 2_100_000,
        acquisitionCosts: 185_000,
        renovationBudget: 450_000,
        targetExitPrice: 3_350_000,
        strategy: 'Flip',
        holdingDurationMonths: 7,
      },
      strategy: 'Flip',
      capitalRequested: 1_000_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRate: 16.0,
      securityType: '2nd Mortgage Bond',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('• Proposed Return: *16%* (p.a. Bullet Return - Accrued)');
    expect(output).toContain('• Coupon Payout: Lump sum at property transfer (0 monthly drag)');
    expect(output).toContain(`Projected Total Payout: *${formatZAR(1_093_333)}* (${formatZAR(93_333)} accrued return on exit)`);
  });

  it('formats Proposal Generator pitch with Equity Profit Split return structure', () => {
    const output = formatProposalPitchForWhatsApp({
      deal: {
        id: 'deal-equity-1',
        title: 'Waterkloof Diplomatic Fixer',
        address: '112 Crown Avenue',
        city: 'Pretoria',
        purchasePrice: 2_100_000,
        acquisitionCosts: 185_000,
        renovationBudget: 450_000,
        targetExitPrice: 3_350_000,
        strategy: 'Flip',
        holdingDurationMonths: 7,
      },
      strategy: 'Flip',
      capitalRequested: 800_000,
      fundingOfferType: 'Equity Profit Split',
      offeredRate: 25.0,
      securityType: 'JV Syndicate Profit Participation',
      investorProfile: mockInvestorProfile,
    });

    expect(output).toContain('• Proposed Return: *25%* (Net Profit Split)');
    expect(output).toContain('• Coupon Payout: At property transfer');
    expect(output).toContain('profit share on exit');
  });

  describe('PIE Act Statutory Eviction Risk & Contractor Gating Disclosures', () => {
    const unlawfulRiskMagistrate: OccupantRiskProfile = {
      occupancyStatus: 'unlawful_occupant',
      evictionRequired: true,
      evictionJurisdiction: 'magistrates_court',
      estimatedEvictionDelayDays: 120,
      budgetedLegalEvictionCostZAR: 40_000,
      monthlySiteSecurityZAR: 6_500,
      totalEvictionCarryingCostZAR: 65_000,
    };

    const unlawfulRiskHighCourt: OccupantRiskProfile = {
      occupancyStatus: 'unlawful_occupant',
      evictionRequired: true,
      evictionJurisdiction: 'high_court',
      estimatedEvictionDelayDays: 240,
      budgetedLegalEvictionCostZAR: 85_000,
      monthlySiteSecurityZAR: 8_500,
      totalEvictionCarryingCostZAR: 155_000,
    };

    const vacantRisk: OccupantRiskProfile = {
      occupancyStatus: 'vacant',
      evictionRequired: false,
      evictionJurisdiction: 'none',
      estimatedEvictionDelayDays: 0,
      budgetedLegalEvictionCostZAR: 0,
      monthlySiteSecurityZAR: 0,
      totalEvictionCarryingCostZAR: 0,
    };

    it('formatPieActWhatsAppBlock returns empty string for vacant or tenanted deals', () => {
      expect(formatPieActWhatsAppBlock(undefined)).toBe('');
      expect(formatPieActWhatsAppBlock(null)).toBe('');
      expect(formatPieActWhatsAppBlock(vacantRisk)).toBe('');
      expect(formatPieActWhatsAppBlock({
        ...vacantRisk,
        occupancyStatus: 'tenanted_verified',
      })).toBe('');
    });

    it('formatPieActWhatsAppBlock renders formatted statutory risk block for Magistrate Court', () => {
      const output = formatPieActWhatsAppBlock(unlawfulRiskMagistrate);

      expect(output).toContain('*SITE POSSESSION & STATUTORY RISK (PIE ACT)*');
      expect(output).toContain('• Occupancy Status: *Unlawful Occupants Present*');
      expect(output).toContain("• Legal Jurisdiction: *Magistrate's Court (Unopposed Proceedings)*");
      expect(output).toContain('• Estimated Eviction Delay: *~120 Days*');
      expect(output).toContain(`• Budgeted Legal Eviction Reserve: *${formatZAR(40_000)}*`);
      expect(output).toContain(`• Monthly Armed Site Security: *${formatZAR(6_500)}/m*`);
      expect(output).toContain('• Contractor Protection Gate: *Active*');
      expect(output).toContain('Sheriff of the Court executes eviction order & issues return of service');
      expect(output).toContain('Section 4(2) of Act 19 of 1998');
    });

    it('formatPieActWhatsAppBlock renders formatted statutory risk block for High Court', () => {
      const output = formatPieActWhatsAppBlock(unlawfulRiskHighCourt);

      expect(output).toContain('*SITE POSSESSION & STATUTORY RISK (PIE ACT)*');
      expect(output).toContain('• Legal Jurisdiction: *High Court (Opposed / Complex Proceedings)*');
      expect(output).toContain('• Estimated Eviction Delay: *~240 Days*');
      expect(output).toContain(`• Budgeted Legal Eviction Reserve: *${formatZAR(85_000)}*`);
      expect(output).toContain(`• Monthly Armed Site Security: *${formatZAR(8_500)}/m*`);
    });

    it('formatOpportunityForWhatsApp injects eviction risk and capitalizes reserves when unlawful occupants exist', () => {
      const oppWithEviction: OpportunityDeal = {
        ...baseFlipDeal,
        occupantRisk: unlawfulRiskMagistrate,
      };

      const output = formatOpportunityForWhatsApp(oppWithEviction, mockInvestorProfile);

      expect(output).toContain('SITE POSSESSION & STATUTORY RISK (PIE ACT)');
      expect(output).toContain('Contractor Protection Gate: *Active*');
      expect(output).toContain(`• PIE Act Legal Eviction Reserve: *${formatZAR(40_000)}*`);
      expect(output).toContain('6m works + ~120d legal');
      expect(output).toContain('Total Project Outlay:');
    });

    it('formatOpportunityForWhatsApp completely omits PIE Act block when vacant', () => {
      const output = formatOpportunityForWhatsApp(baseFlipDeal, mockInvestorProfile);
      expect(output).not.toContain('SITE POSSESSION & STATUTORY RISK');
      expect(output).not.toContain('Contractor Protection Gate');
    });

    it('formatFlipForWhatsApp injects eviction risk block and adjusts holding reserve', () => {
      const flipWithEviction: FlipProject = {
        id: 'flip-evict-1',
        title: 'Berea Foreclosure Flip',
        address: '14 Lily Ave, Berea',
        city: 'Johannesburg',
        purchaseDate: '2026-06-01',
        purchasePriceZAR: 700_000,
        acquisitionCostsZAR: 40_000,
        baselineRenovationBudgetZAR: 200_000,
        targetExitPriceZAR: 1_400_000,
        targetCompletionDate: '2026-12-31',
        currentPhase: 'Acquisition & Conveyancing',
        linkedFundingIds: [],
        estimatedDurationMonths: 6,
        monthlyHoldingCostZAR: 10_000,
        monthlyBondPaymentZAR: 6_000,
        monthlyLeviesZAR: 1_500,
        monthlyRatesTaxesZAR: 1_000,
        monthlyOtherHoldingCostZAR: 1_500,
        status: 'Active',
        strategy: 'Flip',
        boq: [],
        occupantRisk: unlawfulRiskHighCourt,
      };

      const output = formatFlipForWhatsApp(flipWithEviction, mockInvestorProfile);

      expect(output).toContain('SITE POSSESSION & STATUTORY RISK (PIE ACT)');
      expect(output).toContain('High Court (Opposed / Complex Proceedings)');
      expect(output).toContain(formatZAR(85_000));
      expect(output).toContain('Contractor Protection Gate: *Active*');
    });

    it('formatProposalPitchForWhatsApp injects eviction risk block and updates total outlay and profit', () => {
      const output = formatProposalPitchForWhatsApp({
        deal: {
          id: 'deal-pitch-evict-1',
          title: 'Auction Foreclosure with Unlawful Occupants',
          address: '55 End Street',
          city: 'Johannesburg',
          purchasePrice: 800_000,
          acquisitionCosts: 50_000,
          renovationBudget: 200_000,
          targetExitPrice: 1_600_000,
          completionDate: '2026-12-15',
          strategy: 'Flip',
          holdingDurationMonths: 6,
          monthlyHoldingCost: 10_000,
          monthlyBondHolding: 6_000,
          monthlyLeviesHolding: 1_500,
          monthlyRatesHolding: 1_000,
          monthlyOtherHolding: 1_500,
          occupantRisk: unlawfulRiskMagistrate,
        },
        strategy: 'Flip',
        capitalRequested: 900_000,
        fundingOfferType: 'Fixed Interest',
        offeredRate: 14.5,
        securityType: '2nd Mortgage Bond registered over title deed',
        investorProfile: mockInvestorProfile,
      });

      expect(output).toContain('SITE POSSESSION & STATUTORY RISK (PIE ACT)');
      expect(output).toContain("Magistrate's Court (Unopposed Proceedings)");
      expect(output).toContain(`• Budgeted Legal Eviction Reserve: *${formatZAR(40_000)}*`);
      expect(output).toContain('• Contractor Protection Gate: *Active*');
      expect(output).toContain('Total Project Outlay:');
    });

    it('formatProposalPitchForWhatsApp cleanly omits eviction block when deal is vacant', () => {
      const output = formatProposalPitchForWhatsApp({
        deal: {
          id: 'deal-pitch-vacant',
          title: 'Clean Vacant Apartment',
          address: '10 Oxford Road',
          city: 'Rosebank',
          purchasePrice: 1_000_000,
          acquisitionCosts: 50_000,
          renovationBudget: 150_000,
          targetExitPrice: 1_500_000,
          strategy: 'Flip',
          occupantRisk: vacantRisk,
        },
        strategy: 'Flip',
        capitalRequested: 800_000,
        fundingOfferType: 'Fixed Interest',
        offeredRate: 14.0,
        securityType: '1st Mortgage Bond',
        investorProfile: mockInvestorProfile,
      });

      expect(output).not.toContain('SITE POSSESSION & STATUTORY RISK');
      expect(output).not.toContain('Contractor Protection Gate');
    });
  });

  describe('formatPaymentStatement - WhatsApp Payment Receipts', () => {
    it('formats investment payment notification with entity and linked asset', () => {
      const receipt = formatPaymentStatement({
        funderName: 'Johan Meyer',
        funderEntity: 'Meyer Family Trust',
        linkedAsset: 'Berea High-Yield Fix & Flip',
        paymentType: 'Monthly Coupon / Interest',
        returnTerms: '14% p.a. Fixed Interest',
        amount: 7_000,
        date: '2026-09-24',
      });

      expect(receipt).toContain('*INVESTMENT PAYMENT NOTIFICATION*');
      expect(receipt).not.toContain('🧾');
      expect(receipt).toContain('• Investor: Johan Meyer (Meyer Family Trust)');
      expect(receipt).toContain('• Linked Asset: Berea High-Yield Fix & Flip');
      expect(receipt).toContain('• Payment Type: Monthly Coupon / Interest (14% p.a. Fixed Interest)');
      expect(receipt).toContain(`• Amount Disbursed: ${formatZAR(7_000)}`);
      expect(receipt).toContain(`• Date: ${formatDate('2026-09-24')}`);
      expect(receipt).toContain('Thank you for partnering with us. Your capital remains actively deployed and performing.');
    });

    it('cleanly omits parentheses when funderEntity is empty or undefined', () => {
      const receipt = formatPaymentStatement({
        funderName: 'Sarah Jenkins',
        funderEntity: '',
        linkedAsset: 'Parkhurst Distressed Sheriff Auction',
        paymentType: 'Principal Repayment',
        returnTerms: '15% p.a. Fixed Interest',
        amount: 250_000,
        date: '2026-10-15',
      });

      expect(receipt).toContain('• Investor: Sarah Jenkins\n');
      expect(receipt).not.toContain('Sarah Jenkins ()');
      expect(receipt).toContain(`• Amount Disbursed: ${formatZAR(250_000)}`);
      expect(receipt).toContain(`• Date: ${formatDate('2026-10-15')}`);
    });

    it('falls back to General Portfolio Liquidity when linkedAsset is empty or undefined', () => {
      const receipt = formatPaymentStatement({
        funderName: 'David Khumalo',
        funderEntity: 'Khumalo Holdings (Pty) Ltd',
        paymentType: 'Full Settlement',
        returnTerms: '12% p.a. Fixed Interest',
        amount: 500_000,
        date: '2026-11-01',
      });

      expect(receipt).toContain('• Linked Asset: General Portfolio Liquidity');
      expect(receipt).toContain('• Payment Type: Full Settlement (12% p.a. Fixed Interest)');
      expect(receipt).toContain(`• Amount Disbursed: ${formatZAR(500_000)}`);
      expect(receipt).toContain(`• Date: ${formatDate('2026-11-01')}`);
    });

    it('formats profit share distribution payment correctly', () => {
      const receipt = formatPaymentStatement({
        funderName: 'Standard Private Capital',
        funderEntity: 'SPC Syndicate Fund',
        linkedAsset: 'Kensington House Modernization',
        paymentType: 'Profit Share Distribution',
        returnTerms: '30% Net Profit Split',
        amount: 82_800,
        date: '2026-12-05',
      });

      expect(receipt).toContain('• Payment Type: Profit Share Distribution (30% Net Profit Split)');
      expect(receipt).toContain(`• Amount Disbursed: ${formatZAR(82_800)}`);
      expect(receipt).toContain(`• Date: ${formatDate('2026-12-05')}`);
    });

    it('includes • Reference: FNB-EFT-MEYER-OCT26 when paymentReference is provided', () => {
      const receipt = formatPaymentStatement({
        funderName: 'Johan Meyer',
        funderEntity: 'Meyer Family Trust',
        linkedAsset: 'Berea High-Yield Fix & Flip',
        paymentType: 'Monthly Coupon / Interest',
        returnTerms: '14% p.a. Fixed Interest',
        amount: 7_000,
        date: '2026-10-16',
        paymentReference: 'FNB-EFT-MEYER-OCT26',
      });

      expect(receipt).toContain('• Reference: FNB-EFT-MEYER-OCT26');
      expect(receipt).toContain(`• Date: ${formatDate('2026-10-16')}\n• Reference: FNB-EFT-MEYER-OCT26\n\nThank you for partnering with us.`);
    });

    it('cleanly omits the Reference bullet when paymentReference is undefined or whitespace-only', () => {
      const receiptUndefined = formatPaymentStatement({
        funderName: 'Johan Meyer',
        linkedAsset: 'Berea High-Yield Fix & Flip',
        paymentType: 'Monthly Coupon / Interest',
        returnTerms: '14% p.a. Fixed Interest',
        amount: 7_000,
        date: '2026-10-16',
      });

      const receiptWhitespace = formatPaymentStatement({
        funderName: 'Johan Meyer',
        linkedAsset: 'Berea High-Yield Fix & Flip',
        paymentType: 'Monthly Coupon / Interest',
        returnTerms: '14% p.a. Fixed Interest',
        amount: 7_000,
        date: '2026-10-16',
        paymentReference: '   ',
      });

      expect(receiptUndefined).not.toContain('Reference:');
      expect(receiptUndefined).not.toContain('• Reference:');
      expect(receiptWhitespace).not.toContain('Reference:');
      expect(receiptWhitespace).not.toContain('• Reference:');
      expect(receiptUndefined).toContain(`• Date: ${formatDate('2026-10-16')}\n\nThank you for partnering with us.`);
      expect(receiptWhitespace).toContain(`• Date: ${formatDate('2026-10-16')}\n\nThank you for partnering with us.`);
    });
  });

  describe('Zero Emojis Verification for Institutional Business Clients', () => {
    // Regex matching all emoji unicode blocks
    const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F1E6}-\u{1F1FF}]/u;

    it('contains zero emojis in formatOpportunityForWhatsApp (Flip)', () => {
      const output = formatOpportunityForWhatsApp(baseFlipDeal, mockInvestorProfile);
      expect(output).not.toMatch(emojiRegex);
    });

    it('contains zero emojis in formatOpportunityForWhatsApp (Rental with Section 13sex & Amenity Scorecard)', () => {
      const rentalWithExtras: OpportunityDeal = {
        ...baseRentalDeal,
        amenityScorecard: {
          schools: '0-5km',
          policeStation: '0-5km',
          medicalClinic: '0-5km',
          shoppingMall: '6-10km',
          compositeGrade: 'A-Grade (Prime Hub)',
          compositeScore: 11,
        },
        section13sex: {
          isEligible: true,
          buildingDeductionBaseZAR: 550_000,
          annualAllowanceZAR: 27_500,
          taxRatePercent: 27,
          annualTaxSavingsZAR: 7_425,
          twentyYearCumulativeSavingsZAR: 148_500,
        },
      };
      const output = formatOpportunityForWhatsApp(rentalWithExtras, mockInvestorProfile);
      expect(output).not.toMatch(emojiRegex);
    });

    it('contains zero emojis in formatFlipForWhatsApp', () => {
      const flipMock: FlipProject = {
        id: 'flip-test',
        title: 'Executive Flip Project',
        address: '15 West Road South',
        city: 'Morningside',
        purchaseDate: '2026-05-01',
        purchasePriceZAR: 1_200_000,
        acquisitionCostsZAR: 60_000,
        baselineRenovationBudgetZAR: 300_000,
        targetExitPriceZAR: 2_000_000,
        targetCompletionDate: '2026-12-31',
        currentPhase: 'Finishes & Tiling',
        linkedFundingIds: [],
        estimatedDurationMonths: 6,
        monthlyHoldingCostZAR: 10_000,
        status: 'Active',
        strategy: 'Flip',
        boq: [],
      };
      const output = formatFlipForWhatsApp(flipMock, mockInvestorProfile);
      expect(output).not.toMatch(emojiRegex);
    });

    it('contains zero emojis in formatProposalPitchForWhatsApp', () => {
      const output = formatProposalPitchForWhatsApp({
        deal: {
          id: 'deal-1',
          title: 'Corporate Deal',
          address: '100 Grayston Dr',
          city: 'Sandton',
          purchasePrice: 2_000_000,
          acquisitionCosts: 100_000,
          renovationBudget: 300_000,
          targetExitPrice: 3_000_000,
          strategy: 'BRRRR',
          source: 'Distressed Sale / Repo',
        },
        strategy: 'BRRRR',
        capitalRequested: 1_000_000,
        fundingOfferType: 'Fixed Interest',
        offeredRate: 15,
        securityType: '1st Mortgage Bond',
        investorProfile: mockInvestorProfile,
      });
      expect(output).not.toMatch(emojiRegex);
    });

    it('contains zero emojis in formatPaymentStatement', () => {
      const output = formatPaymentStatement({
        funderName: 'Johan Meyer',
        funderEntity: 'Meyer Trust',
        linkedAsset: 'Sandton Corporate Property',
        paymentType: 'Coupon Payout',
        returnTerms: '14% p.a.',
        amount: 50_000,
        date: '2026-09-25',
      });
      expect(output).not.toMatch(emojiRegex);
    });

    const sampleRental: RentalProperty = {
      id: 'rental-test-1',
      title: 'Sunnyridge Apartments',
      address: '124 Main Road',
      city: 'Randburg',
      propertyType: 'Sectional Title Apartment',
      marketValueZAR: 1_200_000,
      purchasePriceZAR: 1_000_000,
      purchaseDate: '2025-01-01',
      outstandingBondBalanceZAR: 800_000,
      bondInterestRatePercent: 11.5,
      monthlyBondPaymentZAR: 8_500,
      monthlyGrossRentZAR: 8_500,
      monthlyLeviesZAR: 1_200,
      monthlyRatesTaxesZAR: 600,
      monthlyAgentFeeZAR: 0,
      monthlyMaintenanceReserveZAR: 400,
      maintenanceHistory: [],
      status: 'Occupied',
      leases: [
        {
          id: 'l-test-1',
          tenantName: 'Thabo Mokoena',
          unitName: 'Unit 1',
          monthlyRentZAR: 8_500,
          depositHeldZAR: 8_500,
          leaseStartDate: '2025-01-01',
          leaseEndDate: '2026-12-31',
          annualEscalationPercent: 7,
          status: 'Occupied',
          tenantPhone: '+27 82 555 1234',
          tenantEmail: 'thabo@example.com',
        },
      ],
      paymentRecords: [
        {
          id: 'pay-1',
          propertyId: 'rental-test-1',
          leaseId: 'l-test-1',
          paymentDate: '2026-04-02',
          periodMonth: '2026-04',
          amountReceivedZAR: 8_500,
          paymentMethod: 'EFT',
          reference: 'FNB-998811',
          allocations: [{ periodMonth: '2026-04', amountZAR: 8_500 }],
          createdAt: '2026-04-02T10:00:00Z',
        },
      ],
      utilityStatements: [
        {
          id: 'util-1',
          statementDate: '2026-04-05',
          billingPeriod: 'April 2026',
          provider: 'City Power',
          electricityZAR: 850,
          waterZAR: 320,
          refuseZAR: 240,
          sewerageZAR: 310,
          totalDueZAR: 1_720,
          parsedVia: 'manual',
          createdAt: '2026-04-05T10:00:00Z',
          extractedMeterReadings: [
            {
              date: '2026-04-05',
              utilityType: 'electricity',
              readingValue: 12650,
              previousReadingValue: 12450,
              consumption: 200,
              readingType: 'Actual',
              source: 'manual',
            },
            {
              date: '2026-04-05',
              utilityType: 'water',
              readingValue: 425,
              previousReadingValue: 410,
              consumption: 15,
              source: 'manual',
            },
          ],
        },
      ],
    };

    const profileWithBanking: InvestorProfile = {
      ...mockInvestorProfile,
      bankName: 'First National Bank (FNB)',
      accountHolder: 'Apex Capital Properties (Pty) Ltd',
      accountNumber: '62000000000',
      branchCode: '250655',
      accountType: 'Cheque / Current',
      swiftCode: 'FIRNZAJJ',
      remittanceInstructions: 'Please email POP with unit reference.',
    };

    it('contains zero emojis in formatTenantAccountStatementForWhatsApp', () => {
      const output = formatTenantAccountStatementForWhatsApp(sampleRental, {
        month: '2026-04',
        investorProfile: profileWithBanking,
      });
      expect(output).not.toMatch(emojiRegex);
    });

    it('contains zero emojis in formatTenantPaymentReceiptForWhatsApp', () => {
      const output = formatTenantPaymentReceiptForWhatsApp(
        sampleRental,
        sampleRental.paymentRecords![0],
        profileWithBanking
      );
      expect(output).not.toMatch(emojiRegex);
    });

    it('contains zero emojis in formatCommercialInvoiceForWhatsApp', () => {
      const ancillary: AncillaryIncome = {
        id: 'anc-1',
        type: 'cell_tower',
        tenantName: 'Vodacom Group Ltd',
        monthlyRentZAR: 15_000,
        vatApplicable: true,
        contractStartDate: '2024-01-01',
        contractEndDate: '2028-12-31',
        annualEscalationPercent: 8,
      };
      const output = formatCommercialInvoiceForWhatsApp({
        rental: sampleRental,
        selectedAncillary: ancillary,
        periodStr: 'April 2026',
        activePeriodMonth: '2026-04',
        baseRent: 15_000,
        commercialVatAmount: 2_250,
        currentGrandTotal: 17_250,
        investorProfile: profileWithBanking,
      });
      expect(output).not.toMatch(emojiRegex);
    });

    it('contains zero emojis in formatConsolidatedOverviewForWhatsApp', () => {
      const output = formatConsolidatedOverviewForWhatsApp({
        rental: sampleRental,
        periodStr: 'April 2026',
        currentGrandTotal: 10_220,
        currentTenantUtilities: 1_720,
        investorProfile: profileWithBanking,
      });
      expect(output).not.toMatch(emojiRegex);
    });

    it('renders full EFT banking details, payment reference, and due date when configured', () => {
      const output = formatTenantAccountStatementForWhatsApp(sampleRental, {
        month: '2026-04',
        investorProfile: profileWithBanking,
      });

      expect(output).toContain('BANKING & PAYMENT DETAILS');
      expect(output).toContain('• Bank: First National Bank (FNB)');
      expect(output).toContain('• Account Name: Apex Capital Properties (Pty) Ltd');
      expect(output).toContain('• Account Number: 62000000000');
      expect(output).toContain('• Branch Code: 250655');
      expect(output).toContain('• Account Type: Cheque / Current');
      expect(output).toContain('• SWIFT / BIC: FIRNZAJJ');
      expect(output).toContain('• Payment Reference: *UNIT1-MOKOENA*');
      expect(output).toContain('• Payment Due Date: *1st May 2026*');
      expect(output).toContain('• Proof of Payment: Send to deals@apexcapital.co.za');
      expect(output).toContain('• Instructions: Please email POP with unit reference.');
      expect(output).toContain('• Enquiries: +27 82 123 4567');
    });

    it('renders clean fallback notice when banking details are unconfigured', () => {
      const output = formatTenantAccountStatementForWhatsApp(sampleRental, {
        month: '2026-04',
        investorProfile: mockInvestorProfile,
      });

      expect(output).toContain('BANKING & PAYMENT DETAILS');
      expect(output).toContain('• Account Name: Apex Capital Properties');
      expect(output).toContain('• Payment Reference: *UNIT1-MOKOENA*');
      expect(output).toContain('• Payment Due Date: *1st May 2026*');
      expect(output).toContain('• Banking Details: Please contact landlord for account details.');
      expect(output).toContain('• Proof of Payment: Send to deals@apexcapital.co.za');
      expect(output).not.toContain('• Account Number:');
    });

    it('renders meter consumption units and reading intervals for utilities', () => {
      const output = formatTenantAccountStatementForWhatsApp(sampleRental, {
        month: '2026-04',
        investorProfile: profileWithBanking,
      });

      expect(output).toContain(`Electricity: ${formatZAR(850, { includeDecimals: true })} (Reading: 12450 -> 12650 = 200 kWh [Actual])`);
      expect(output).toContain(`Water: ${formatZAR(320, { includeDecimals: true })} (Reading: 410 -> 425 = 15 kL)`);
    });

    it('calculates statement due dates correctly with getStatementDueDate', () => {
      expect(getStatementDueDate('2026-04')).toBe('1st May 2026');
      expect(getStatementDueDate('2026-12')).toBe('1st January 2027');
      expect(getStatementDueDate('April 2026')).toBe('1st May 2026');
      expect(getStatementDueDate(undefined)).toBe('1st of the month');
    });
  });

  describe('Contractor Work Order Dispatch & Tenant Maintenance WhatsApp Formatting', () => {
    const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F1E6}-\u{1F1FF}]/u;

    it('formats contractor dispatch correctly and enforces zero emojis', () => {
      const dispatch = formatContractorDispatchForWhatsApp({
        propertyTitle: 'The Oval 204',
        propertyAddress: '15 West Road South',
        propertyCity: 'Morningside',
        unitName: 'Unit 204',
        tenantName: 'Thabo Khumalo',
        tenantPhone: '+27 82 555 1234',
        category: 'Plumbing',
        issueDescription: 'Geyser pressure valve leaking continuously',
        status: 'Open',
        dateLogged: '2026-11-01',
        costZAR: 0,
        invoiceRef: 'WO-8891',
        contractorName: 'Rapid Response Plumbing',
        landlordEntityName: 'Moremela Properties',
        landlordContact: '+27 82 000 9999',
      });

      expect(dispatch).toContain('*MAINTENANCE WORK ORDER DISPATCH*');
      expect(dispatch).toContain('• Contractor: Rapid Response Plumbing');
      expect(dispatch).toContain('• Property: The Oval 204 - Unit 204');
      expect(dispatch).toContain('• Address: 15 West Road South, Morningside');
      expect(dispatch).toContain('• Site Access Contact: Thabo Khumalo (+27 82 555 1234)');
      expect(dispatch).toContain('• Category: Plumbing');
      expect(dispatch).toContain('• Issue: Geyser pressure valve leaking continuously');
      expect(dispatch).toContain('• Ticket Status: Open');
      expect(dispatch).toContain('• Reference: WO-8891');
      expect(dispatch).toContain('• Budget: Please provide a written quote before commencing work');
      expect(dispatch).toContain('Issued by: Moremela Properties | +27 82 000 9999');
      expect(dispatch).not.toMatch(emojiRegex);
    });

    it('formats contractor dispatch with approved budget when costZAR > 0', () => {
      const dispatch = formatContractorDispatchForWhatsApp({
        propertyTitle: 'Sunset Heights 12',
        category: 'Electrical',
        issueDescription: 'Main breaker trip test',
        status: 'Resolved',
        costZAR: 1850,
      });

      expect(dispatch).toContain(`• Approved Budget: ${formatZAR(1850)}`);
      expect(dispatch).not.toContain('Please provide a written quote');
      expect(dispatch).not.toMatch(emojiRegex);
    });

    it('formats tenant maintenance request prompt correctly and enforces zero emojis', () => {
      const prompt = formatTenantMaintenanceRequestForWhatsApp({
        propertyTitle: 'Sunset Heights 12',
        unitName: 'Unit 3',
        tenantName: 'Lerato Ndlovu',
      });

      expect(prompt).toContain('*MAINTENANCE REQUEST*');
      expect(prompt).toContain('• Property: Sunset Heights 12');
      expect(prompt).toContain('• Unit: Unit 3');
      expect(prompt).toContain('• Tenant: Lerato Ndlovu');
      expect(prompt).toContain('*ISSUE DETAILS (please complete)*');
      expect(prompt).toContain('• Category (Plumbing / Electrical / Appliance / Structural / General Wear):');
      expect(prompt).not.toMatch(emojiRegex);
    });
  });

  describe('Open-Day Rental Applicant WhatsApp Formatting', () => {
    const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F1E6}-\u{1F1FF}]/u;

    it('formats applicant document request cleanly without emojis', () => {
      const msg = formatApplicantDocsRequestForWhatsApp({
        applicantName: 'Thabo Mokoena',
        propertyTitle: 'Ferndale Suites',
        unitName: 'Unit 2',
        monthlyRentZAR: 9500,
      });

      expect(msg).toContain('Hi Thabo Mokoena');
      expect(msg).toContain('*Ferndale Suites* (Unit 2)');
      expect(msg).toContain(formatZAR(9500));
      expect(msg).toContain('Copy of SA ID / Passport');
      expect(msg).toContain("Latest 3 months' payslips");
      expect(msg).toContain("Latest 3 months' bank statements");
      expect(msg).not.toMatch(emojiRegex);
    });

    it('formats applicant approval omitting Any / Waitlist unit label', () => {
      const msg = formatApplicantApprovalForWhatsApp({
        applicantName: 'Lerato',
        propertyTitle: 'Rosebank Loft',
        unitName: 'Any / Waitlist',
        monthlyRentZAR: 12000,
        depositZAR: 18000,
        moveInDate: '2026-12-01',
      });

      expect(msg).toContain('*Rosebank Loft* has been approved!');
      expect(msg).not.toContain('Any / Waitlist');
      expect(msg).toContain(formatZAR(12000));
      expect(msg).toContain(formatZAR(18000));
      expect(msg).toContain(formatDate('2026-12-01'));
      expect(msg).not.toMatch(emojiRegex);
    });

    it('formats polite applicant decline without emojis', () => {
      const msg = formatApplicantDeclineForWhatsApp({
        applicantName: 'Kagiso',
        propertyTitle: 'Rosebank Loft',
        unitName: 'Unit 1',
      });

      expect(msg).toContain('Hi Kagiso');
      expect(msg).toContain('*Rosebank Loft* (Unit 1)');
      expect(msg).toContain('selected another applicant');
      expect(msg).not.toMatch(emojiRegex);
    });
  });

  describe('Analyzer Pass 1B-2 — Development Strategy WhatsApp Formatting', () => {
    const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F1E6}-\u{1F1FF}]/u;

    it('formats Development feasibility, capital stack, POC, and retained rental summary without rental-card fallback or emojis', () => {
      const devDeal: OpportunityDeal = {
        ...baseFlipDeal,
        id: 'opp-dev-wa-1',
        title: 'Melville 8-Unit Infill',
        address: '42 Main Rd, Melville',
        strategy: 'Development',
        developmentType: 'Sectional Title Apartments',
        isVatRegisteredDeveloper: true,
        developmentExitMode: 'Split-Exit Hybrid',
        unitsRetainedCount: 2,
        numberOfUnits: 8,
        floorAreaSqm: 520,
        hardCostPerSqmZAR: 9_800,
        contingencyPercent: 7.5,
        softCostAllowancePercent: 15,
        preApprovalMonths: 6,
        constructionMonths: 10,
        monthlyPreApprovalBurnZAR: 15_000,
        monthlyConstructionBurnZAR: 22_000,
        seniorDebtLtcPercent: 65,
        sCurveUtilizationPercent: 55,
        purchasePrice: 1_800_000,
        openMarketValueZAR: 1_800_000,
        estimatedRehabCost: 0,
        targetExitPrice: 12_800_000,
        monthlyRentalEstimate: 11_000,
        monthlyLevies: 1_500,
        monthlyRatesTaxes: 1_200,
        interestRatePercent: 11.75,
        status: 'Screening',
      };

      const msg = formatOpportunityForWhatsApp(devDeal, mockInvestorProfile);

      expect(msg).toContain('*DEVELOPMENT FEASIBILITY OPPORTUNITY*');
      expect(msg).toContain('Strategy: Development (Split-Exit Hybrid)');
      expect(msg).toContain('*DEVELOPMENT CAPITAL STACK & FEASIBILITY (ZAR)*');
      expect(msg).toContain('Total Development Cost (TDC):');
      expect(msg).toContain('Senior Bank Facility (65% LTC):');
      expect(msg).toContain('Developer Equity Required (Day 1):');
      expect(msg).toContain('*GDV, PROFIT ON COST & DEBT WIPEOUT*');
      expect(msg).toContain('Gross Development Value (GDV):');
      expect(msg).toContain('Profit on Cost (POC):');
      expect(msg).toContain('Debt Wipeout Breakeven:');
      expect(msg).toContain('*RETAINED RENTAL & SECTION 13SEX SUMMARY*');
      expect(msg).not.toContain('BUY-AND-HOLD RENTAL OPPORTUNITY');
      expect(msg).not.toMatch(emojiRegex);
    });
  });
});
