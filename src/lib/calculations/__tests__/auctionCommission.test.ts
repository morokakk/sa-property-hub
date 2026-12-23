import { describe, it, expect } from 'vitest';
import {
  calculateSheriffCommissionZAR,
  calculatePrivateAuctionCommissionZAR,
  calculateUnknownArrearsBufferZAR,
  calculateAuctionBidHeadroom,
} from '../sarsTax';
import { calculateFlipMao, calculateRentalMao } from '../maoSolver';
import { mapOpportunities } from '@/lib/db/migrateToCloud';
import { unmapOpportunities } from '@/lib/db/hydrateFromCloud';
import { INITIAL_OPPORTUNITIES } from '@/lib/store/initialData';

describe('Statutory SA Sheriff Commission Engine (Rule 68)', () => {
  it('returns all zeros for 0 or negative purchase price', () => {
    expect(calculateSheriffCommissionZAR(0, true)).toEqual({
      baseExVat: 0,
      vat: 0,
      total: 0,
      isFloorApplied: false,
      isCapped: false,
    });
    expect(calculateSheriffCommissionZAR(-500_000, true)).toEqual({
      baseExVat: 0,
      vat: 0,
      total: 0,
      isFloorApplied: false,
      isCapped: false,
    });
  });

  it('applies minimum floor of R 3,000 ex VAT (R 3,450 incl. VAT) at R 30,000', () => {
    expect(calculateSheriffCommissionZAR(30_000, true)).toEqual({
      baseExVat: 3_000,
      vat: 450,
      total: 3_450,
      isFloorApplied: true,
      isCapped: false,
    });
  });

  it('computes 6% on R 100,000 accurately', () => {
    expect(calculateSheriffCommissionZAR(100_000, true)).toEqual({
      baseExVat: 6_000,
      vat: 900,
      total: 6_900,
      isFloorApplied: false,
      isCapped: false,
    });
  });

  it('computes R 400,000 boundary (R 6,000 + R 10,500 = R 16,500 ex VAT)', () => {
    expect(calculateSheriffCommissionZAR(400_000, true)).toEqual({
      baseExVat: 16_500,
      vat: 2_475,
      total: 18_975,
      isFloorApplied: false,
      isCapped: false,
    });
  });

  it('computes Parkhurst R 1,750,000 Sale in Execution accurately', () => {
    expect(calculateSheriffCommissionZAR(1_750_000, true)).toEqual({
      baseExVat: 36_750,
      vat: 5_512.5,
      total: 42_262.5,
      isFloorApplied: false,
      isCapped: false,
    });
  });

  it('computes R 1,800,000 VAT-registered and non-VAT-registered accurately', () => {
    expect(calculateSheriffCommissionZAR(1_800_000, true)).toEqual({
      baseExVat: 37_500,
      vat: 5_625,
      total: 43_125,
      isFloorApplied: false,
      isCapped: false,
    });
    expect(calculateSheriffCommissionZAR(1_800_000, false)).toEqual({
      baseExVat: 37_500,
      vat: 0,
      total: 37_500,
      isFloorApplied: false,
      isCapped: false,
    });
  });

  it('caps base commission at R 40,000 ex VAT (R 46,000 incl. VAT) at R 2.5M and R 5.5M', () => {
    expect(calculateSheriffCommissionZAR(2_500_000, true)).toEqual({
      baseExVat: 40_000,
      vat: 6_000,
      total: 46_000,
      isFloorApplied: false,
      isCapped: true,
    });
    expect(calculateSheriffCommissionZAR(5_500_000, true)).toEqual({
      baseExVat: 40_000,
      vat: 6_000,
      total: 46_000,
      isFloorApplied: false,
      isCapped: true,
    });
  });
});

describe('Private Auction Commission & Unknown Arrears Buffer', () => {
  it('computes 0% and standard buyer premium percentages with and without VAT', () => {
    expect(calculatePrivateAuctionCommissionZAR(0, 10, true)).toEqual({
      baseExVat: 0,
      vat: 0,
      total: 0,
    });
    expect(calculatePrivateAuctionCommissionZAR(1_000_000, 5, true)).toEqual({
      baseExVat: 50_000,
      vat: 7_500,
      total: 57_500,
    });
    expect(calculatePrivateAuctionCommissionZAR(1_000_000, 7.5, true)).toEqual({
      baseExVat: 75_000,
      vat: 11_250,
      total: 86_250,
    });
    expect(calculatePrivateAuctionCommissionZAR(1_000_000, 10, false)).toEqual({
      baseExVat: 100_000,
      vat: 0,
      total: 100_000,
    });
  });

  it('computes conservative unknown arrears buffer from OMV', () => {
    expect(calculateUnknownArrearsBufferZAR(0)).toBe(0);
    expect(calculateUnknownArrearsBufferZAR(2_150_000)).toBe(215_000);
    expect(calculateUnknownArrearsBufferZAR(2_150_000, 12)).toBe(258_000);
  });
});

describe('Factual Auction Reserve vs. Bid Headroom (No Triage Bands)', () => {
  it('returns factual positive and negative headroom and Reserve/OMV % without triageBand', () => {
    const positive = calculateAuctionBidHeadroom({
      openMarketValueZAR: 2_500_000,
      reservePriceZAR: 1_200_000,
      maxBidZAR: 1_550_000,
    });
    expect(positive).toEqual({
      reserveToMarketPercent: 48,
      headroomZAR: 350_000,
      isNoReserve: false,
    });
    expect('triageBand' in positive).toBe(false);

    const negative = calculateAuctionBidHeadroom({
      openMarketValueZAR: 2_500_000,
      reservePriceZAR: 2_000_000,
      maxBidZAR: 1_700_000,
    });
    expect(negative).toEqual({
      reserveToMarketPercent: 80,
      headroomZAR: -300_000,
      isNoReserve: false,
    });
  });

  it('handles No Reserve flag, zero reserve price, and zero OMV', () => {
    expect(
      calculateAuctionBidHeadroom({
        openMarketValueZAR: 2_000_000,
        reservePriceZAR: 1_000_000,
        maxBidZAR: 1_400_000,
        isNoReserve: true,
      })
    ).toEqual({
      reserveToMarketPercent: null,
      headroomZAR: 1_400_000,
      isNoReserve: true,
    });

    expect(
      calculateAuctionBidHeadroom({
        openMarketValueZAR: 2_000_000,
        reservePriceZAR: 0,
        maxBidZAR: 1_400_000,
      })
    ).toEqual({
      reserveToMarketPercent: null,
      headroomZAR: 1_400_000,
      isNoReserve: true,
    });

    expect(
      calculateAuctionBidHeadroom({
        openMarketValueZAR: 0,
        reservePriceZAR: 900_000,
        maxBidZAR: 1_100_000,
      })
    ).toEqual({
      reserveToMarketPercent: null,
      headroomZAR: 200_000,
      isNoReserve: false,
    });
  });
});

describe('MAO Solver Auction Commission Parity', () => {
  it('yields a meaningfully higher Max Bid under Sheriff Auction (capped R 46,000) vs High-Street Auction (10%+VAT)', () => {
    const baseFlipParams = {
      targetExitPrice: 3_500_000,
      desiredRoiPercent: 18,
      rehabCost: 350_000,
      holdingCost: 60_000,
      holdingPeriodMonths: 6,
      estimatedAcquisitionCostRate: 0.05,
      exitCommissionPercent: 5.75,
      bondLtvPercent: 0,
      interestRatePercent: 11.75,
    };

    const sheriffFlip = calculateFlipMao({
      ...baseFlipParams,
      source: 'Sheriff Auction',
      sheriffVatRegistered: true,
    });
    const privateFlip = calculateFlipMao({
      ...baseFlipParams,
      source: 'High-Street Auction',
      privateAuctionCommissionPercent: 10,
    });

    expect(sheriffFlip.maxAllowableBid).toBeGreaterThan(1_966_667);
    expect(sheriffFlip.auctionCommissionAtMaoZAR).toBe(46_000);
    expect(sheriffFlip.maxAllowableBid).toBeGreaterThan(privateFlip.maxAllowableBid + 150_000);
    expect(privateFlip.auctionCommissionAtMaoZAR).toBeCloseTo(
      calculatePrivateAuctionCommissionZAR(privateFlip.maxAllowableBid, 10, true).total,
      1
    );
  });

  it('solves cashInvested Flip MAO and respects manual auction commission overrides', () => {
    const autoSheriff = calculateFlipMao({
      targetExitPrice: 3_200_000,
      desiredRoiPercent: 20,
      rehabCost: 250_000,
      holdingCost: 30_000,
      holdingPeriodMonths: 6,
      estimatedAcquisitionCostRate: 0.05,
      exitCommissionPercent: 5.75,
      bondLtvPercent: 80,
      interestRatePercent: 11.75,
      roiBasis: 'cashInvested',
      includeHoldingBondInterest: true,
      source: 'Sheriff Auction',
      sheriffVatRegistered: true,
    });

    const manualOverride = calculateFlipMao({
      targetExitPrice: 3_200_000,
      desiredRoiPercent: 20,
      rehabCost: 250_000,
      holdingCost: 30_000,
      holdingPeriodMonths: 6,
      estimatedAcquisitionCostRate: 0.05,
      exitCommissionPercent: 5.75,
      bondLtvPercent: 80,
      interestRatePercent: 11.75,
      roiBasis: 'cashInvested',
      includeHoldingBondInterest: true,
      source: 'Sheriff Auction',
      manualAuctionCommissionZAR: 100_000,
    });

    expect(manualOverride.auctionCommissionAtMaoZAR).toBe(100_000);
    expect(manualOverride.maxAllowableBid).toBeLessThan(autoSheriff.maxAllowableBid);
  });

  it('solves Rental MAO with Sheriff Auction cap and Section 118 municipal clearance parity', () => {
    const baseRentalParams = {
      monthlyRent: 28_000,
      vacancyRatePercent: 5,
      managementFeePercent: 8,
      agencyVatApplicable: true,
      monthlyLevies: 1_500,
      monthlyRates: 1_200,
      annualInsurance: 9_600,
      rehabCost: 150_000,
      estimatedAcquisitionCostRate: 0.05,
      targetNetYieldPercent: 8.5,
    };

    const sheriffRental = calculateRentalMao({
      ...baseRentalParams,
      source: 'Sheriff Auction',
      sheriffVatRegistered: true,
    });
    const privateRental = calculateRentalMao({
      ...baseRentalParams,
      source: 'High-Street Auction',
      privateAuctionCommissionPercent: 10,
    });
    const sheriffWithArrears = calculateRentalMao({
      ...baseRentalParams,
      source: 'Sheriff Auction',
      sheriffVatRegistered: true,
      municipalClearanceZAR: 105_000,
    });

    expect(sheriffRental.maxAllowablePrice).toBeGreaterThan(1_966_667);
    expect(sheriffRental.auctionCommissionAtMaoZAR).toBe(46_000);
    expect(sheriffRental.maxAllowablePrice).toBeGreaterThan(privateRental.maxAllowablePrice + 150_000);
    expect(sheriffWithArrears.maxAllowablePrice).toBeLessThan(sheriffRental.maxAllowablePrice);
    // Deducting R105,000 from acquisition budget reduces max bid by 105,000 / 1.05 = 100,000 (at capped flat fee)
    expect(sheriffRental.maxAllowablePrice - sheriffWithArrears.maxAllowablePrice).toBeCloseTo(
      100_000,
      -1
    );
  });
});

describe('Demo Data & Cloud Sync Round-Trip for Auction Fields', () => {
  it('seeds Parkhurst opp-1 as Sheriff Auction with statutory Rule 68 commission', () => {
    const parkhurst = INITIAL_OPPORTUNITIES.find((o) => o.id === 'opp-1')!;
    expect(parkhurst).toBeDefined();
    expect(parkhurst.source).toBe('Sheriff Auction');
    expect(parkhurst.sheriffVatRegistered).toBe(true);
    expect(parkhurst.sheriffOffice).toBe('Sheriff Johannesburg North');
    expect(parkhurst.auctioneerCommissionZAR).toBe(42_262.5);
  });

  it('round-trips all 8 auction metadata columns through mapOpportunities / unmapOpportunities', () => {
    const baseOpp = INITIAL_OPPORTUNITIES[0];
    const enrichedOpp = {
      ...baseOpp,
      auctionReservePriceZAR: 1_250_000,
      isNoReserveAuction: false,
      sheriffVatRegistered: true,
      privateAuctionCommissionPercent: 7.5,
      useUnknownArrearsBuffer: true,
      sheriffOffice: 'Sheriff Randburg South',
      auctionDate: '2027-02-15',
      auctionRegistrationFeeZAR: 50_000,
    };

    const mapped = mapOpportunities([enrichedOpp], 'user-123');
    expect(mapped[0].auction_reserve_price_zar).toBe(1_250_000);
    expect(mapped[0].is_no_reserve_auction).toBe(false);
    expect(mapped[0].sheriff_vat_registered).toBe(true);
    expect(mapped[0].private_auction_commission_percent).toBe(7.5);
    expect(mapped[0].use_unknown_arrears_buffer).toBe(true);
    expect(mapped[0].sheriff_office).toBe('Sheriff Randburg South');
    expect(mapped[0].auction_date).toBe('2027-02-15');
    expect(mapped[0].auction_registration_fee_zar).toBe(50_000);

    const unmapped = unmapOpportunities(mapped as any);
    expect(unmapped[0].auctionReservePriceZAR).toBe(1_250_000);
    expect(unmapped[0].isNoReserveAuction).toBe(false);
    expect(unmapped[0].sheriffVatRegistered).toBe(true);
    expect(unmapped[0].privateAuctionCommissionPercent).toBe(7.5);
    expect(unmapped[0].useUnknownArrearsBuffer).toBe(true);
    expect(unmapped[0].sheriffOffice).toBe('Sheriff Randburg South');
    expect(unmapped[0].auctionDate).toBe('2027-02-15');
    expect(unmapped[0].auctionRegistrationFeeZAR).toBe(50_000);
  });
});
