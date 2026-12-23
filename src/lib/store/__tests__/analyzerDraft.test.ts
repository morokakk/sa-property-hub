import { describe, it, expect, beforeEach } from 'vitest';
import { usePortfolioStore } from '../usePortfolioStore';
import { DealSource } from '@/types';

describe('usePortfolioStore Analyzer Draft & Distressed Costs', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('initializes analyzerDraft with default source, zero auction outlays, and default vacancy/mgmt rates', () => {
    const draft = usePortfolioStore.getState().analyzerDraft;
    expect(draft.source).toBe('Private Agent');
    expect(draft.auctioneerCommission).toBe(0);
    expect(draft.municipalArrears).toBe(0);
    expect(draft.vacancyRatePercent).toBe(6.0);
    expect(draft.managementFeePercent).toBe(8.0);
  });

  it('updates analyzerDraft with custom vacancy and management fee rates', () => {
    usePortfolioStore.getState().updateAnalyzerDraft({
      vacancyRatePercent: 10.0,
      managementFeePercent: 12.0,
    });
    const draft = usePortfolioStore.getState().analyzerDraft;
    expect(draft.vacancyRatePercent).toBe(10.0);
    expect(draft.managementFeePercent).toBe(12.0);
  });

  it('updates analyzerDraft with distressed fees and source', () => {
    usePortfolioStore.getState().updateAnalyzerDraft({
      source: 'Distressed Sale / Repo',
      auctioneerCommission: 201250,
      municipalArrears: 45000,
    });

    const draft = usePortfolioStore.getState().analyzerDraft;
    expect(draft.source).toBe('Distressed Sale / Repo');
    expect(draft.auctioneerCommission).toBe(201250);
    expect(draft.municipalArrears).toBe(45000);
  });

  it('correctly resets auctioneerCommission and municipalArrears when transitioning to retail source', () => {
    // 1. Setup distressed state with costs
    usePortfolioStore.getState().updateAnalyzerDraft({
      source: 'High-Street Auction',
      auctioneerCommission: 150000,
      municipalArrears: 30000,
    });

    let draft = usePortfolioStore.getState().analyzerDraft;
    expect(draft.auctioneerCommission).toBe(150000);
    expect(draft.municipalArrears).toBe(30000);

    // 2. Perform reset side-effect when switching to retail
    const newSource: DealSource = 'Private Agent';
    usePortfolioStore.getState().updateAnalyzerDraft({
      source: newSource,
      auctioneerCommission: 0,
      municipalArrears: 0,
    });

    draft = usePortfolioStore.getState().analyzerDraft;
    expect(draft.source).toBe('Private Agent');
    expect(draft.auctioneerCommission).toBe(0);
    expect(draft.municipalArrears).toBe(0);
  });

  it('clears commission, arrears, unknown-arrears buffer, reserve price, and registration fee when switching from Sheriff Auction to Private Agent', () => {
    usePortfolioStore.getState().updateAnalyzerDraft({
      source: 'Sheriff Auction',
      auctioneerCommission: 42_262.5,
      municipalArrears: 215_000,
      useUnknownArrearsBuffer: true,
      auctionReservePriceZAR: 1_100_000,
      isNoReserveAuction: false,
      auctionRegistrationFeeZAR: 50_000,
      sheriffVatRegistered: true,
      sheriffOffice: 'Sheriff Johannesburg North',
      auctionDate: '2027-02-15',
    });

    let draft = usePortfolioStore.getState().analyzerDraft;
    expect(draft.source).toBe('Sheriff Auction');
    expect(draft.useUnknownArrearsBuffer).toBe(true);
    expect(draft.auctionReservePriceZAR).toBe(1_100_000);
    expect(draft.auctionRegistrationFeeZAR).toBe(50_000);

    usePortfolioStore.getState().updateAnalyzerDraft({
      source: 'Private Agent',
      auctioneerCommission: 0,
      municipalArrears: 0,
      useUnknownArrearsBuffer: false,
      auctionReservePriceZAR: undefined,
      isNoReserveAuction: false,
      auctionRegistrationFeeZAR: undefined,
      sheriffOffice: undefined,
      auctionDate: undefined,
    });

    draft = usePortfolioStore.getState().analyzerDraft;
    expect(draft.source).toBe('Private Agent');
    expect(draft.auctioneerCommission).toBe(0);
    expect(draft.municipalArrears).toBe(0);
    expect(draft.useUnknownArrearsBuffer).toBe(false);
    expect(draft.auctionReservePriceZAR).toBeUndefined();
    expect(draft.isNoReserveAuction).toBe(false);
    expect(draft.auctionRegistrationFeeZAR).toBeUndefined();
  });
});
