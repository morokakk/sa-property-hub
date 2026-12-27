import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  INITIAL_FLIPS,
  INITIAL_FUNDING,
  INITIAL_DEVELOPMENTS,
  INITIAL_RENTALS,
  INITIAL_OPPORTUNITIES,
  INITIAL_INVESTOR_PROFILE,
} from '@/lib/store/initialData';
import {
  computeFundingFacilityBalances,
  isActiveSeniorDevFacility,
} from '@/lib/calculations/fundingBalances';
import {
  isFundingLinkedToFlip,
  isFundingLinkedToDevelopment,
} from '@/lib/calculations/entityLinks';
import {
  calculateLinkedSyndicateDebtMetrics,
  calculateFundingCampaignSummary,
} from '@/lib/calculations/flips';
import { computePortfolioSummary } from '@/lib/store/selectors/portfolioSummarySelector';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { FlipFundingCampaignCard } from '@/components/flips/FlipFundingCampaignCard';
import { FlipToRentalModal } from '@/components/flips/modals/FlipToRentalModal';
import type { DevelopmentProject, FlipProject, FundingSource, RentalProperty } from '@/types';

function cloneStoreSnapshot() {
  const s = usePortfolioStore.getState();
  return {
    rentals: structuredClone(s.rentals),
    flips: structuredClone(s.flips),
    developments: structuredClone(s.developments),
    funding: structuredClone(s.funding),
    opportunities: structuredClone(s.opportunities),
    tasks: structuredClone(s.tasks),
    liquidCapitalReserve: s.liquidCapitalReserve,
  };
}

function restoreStoreSnapshot(snap: ReturnType<typeof cloneStoreSnapshot>) {
  usePortfolioStore.setState(snap);
}

describe('Consolidation Batch C — Funding Balances & Cross-Module Entity Links', () => {
  describe('S1-08: Unified computeFundingFacilityBalances helper & consumers', () => {
    it('returns R 0 drawn/undrawn for Settled/Repaid, full undrawn for Standby, and honors drawnAmountZAR precedence', () => {
      const settled: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'f-settled-test',
        capitalAmountZAR: 1_000_000,
        drawnAmountZAR: 1_000_000,
        totalRepaidZAR: 1_000_000,
        status: 'Settled',
      };
      const sb = computeFundingFacilityBalances(settled);
      expect(sb.drawnZAR).toBe(0);
      expect(sb.undrawnZAR).toBe(0);
      expect(sb.outstandingBalanceZAR).toBe(0);
      expect(sb.isInterestBearingExternalDebt).toBe(false);

      const standby: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[2]),
        id: 'f-standby-test',
        capitalAmountZAR: 450_000,
        totalRepaidZAR: 0,
        status: 'Standby',
      };
      const st = computeFundingFacilityBalances(standby);
      expect(st.drawnZAR).toBe(0);
      expect(st.undrawnZAR).toBe(450_000);
      expect(st.isInterestBearingExternalDebt).toBe(false);

      // User Adjustment #1: explicit drawnAmountZAR takes precedence over tranches
      const tranchedWithManualDrawn: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'f-manual-drawn',
        capitalAmountZAR: 1_000_000,
        drawnAmountZAR: 750_000,
        totalRepaidZAR: 0,
        status: 'Active',
        tranches: [
          { id: 't1', name: 'T1', amountZAR: 500_000, isDisbursed: true },
          { id: 't2', name: 'T2', amountZAR: 500_000, isDisbursed: false },
        ],
      };
      const md = computeFundingFacilityBalances(tranchedWithManualDrawn);
      expect(md.drawnZAR).toBe(750_000);
      expect(md.undrawnZAR).toBe(250_000);
      expect(md.isInterestBearingExternalDebt).toBe(true);
    });

    it('excludes Bank Bond & Phased Own-Cash from interest while preserving Phased Own-Cash in campaign summary', () => {
      const bankBond: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'f-bank-bond',
        fundingType: 'Bank Bond',
        capitalAmountZAR: 2_000_000,
        drawnAmountZAR: 2_000_000,
        totalRepaidZAR: 0,
        returnRatePercent: 11.75,
        status: 'Active',
        tranches: undefined,
      };
      const ownCash: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'f-own-cash',
        fundingType: 'Phased Own-Cash (Brick-by-Brick)',
        capitalAmountZAR: 500_000,
        drawnAmountZAR: 300_000,
        totalRepaidZAR: 0,
        returnRatePercent: 10,
        status: 'Active',
        tranches: undefined,
      };
      expect(isActiveSeniorDevFacility(bankBond)).toBe(false);
      expect(isActiveSeniorDevFacility(ownCash)).toBe(false);

      const debtMetrics = calculateLinkedSyndicateDebtMetrics([bankBond, ownCash]);
      expect(debtMetrics.syndicateDebtDrawnPrincipalZAR).toBe(0);
      expect(debtMetrics.monthlySyndicateInterestZAR).toBe(0);

      // Campaign summary excludes Bank Bond, retains Phased Own-Cash, and honors drawnAmountZAR
      const campaign = calculateFundingCampaignSummary(
        { ...INITIAL_FLIPS[0], fundingRequiredZAR: 1_000_000, capitalRaisedZAR: undefined },
        [bankBond, ownCash],
        1_000_000
      );
      expect(campaign.activeFacilitiesCount).toBe(1);
      expect(campaign.totalCapitalCommittedZAR).toBe(500_000);
      expect(campaign.totalCapitalDisbursedZAR).toBe(300_000);
      expect(campaign.totalCapitalUndrawnZAR).toBe(200_000);
    });

    it('renders FlipFundingCampaignCard with R 0 disbursed for Standby and Settled lines', () => {
      const flip = INITIAL_FLIPS[0];
      const standby: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'f-card-standby',
        lenderName: 'Card Standby Lender',
        capitalAmountZAR: 500_000,
        status: 'Standby',
        tranches: undefined,
      };
      const html = renderToStaticMarkup(
        React.createElement(FlipFundingCampaignCard, {
          flip,
          fundingSummary: calculateFundingCampaignSummary(flip, [standby], 1_000_000),
          linkedFunding: [standby],
          onOpenFundingModal: () => {},
        })
      );
      expect(html).toContain('Card Standby Lender');
      expect(html).toMatch(/R[\s\u00a0]0/);
    });
  });

  describe('S2-01: Partial Flip graduation valuation & deleteRental cleanup', () => {
    it('pro-rates remaining flip targetExitPriceZAR when graduatedUnitsCount > 0 on multi-unit flips', () => {
      const btr = structuredClone(INITIAL_FLIPS.find((f) => f.id === 'flip-btr-tembisa')!);
      const fullSummary = computePortfolioSummary({
        rentals: [],
        flips: [btr],
        funding: [],
        developments: [],
        liquidCapitalReserve: 0,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });

      const halfGraduated: FlipProject = {
        ...btr,
        graduatedUnitsCount: Math.floor((btr.numberOfUnits || 8) / 2),
      };
      const halfSummary = computePortfolioSummary({
        rentals: [],
        flips: [halfGraduated],
        funding: [],
        developments: [],
        liquidCapitalReserve: 0,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });
      expect(halfSummary.totalFlipValue).toBe(Math.round(fullSummary.totalFlipValue / 2));

      // FlipToRentalModal renders cleanly on partial multi-unit project
      const modalHtml = renderToStaticMarkup(
        React.createElement(FlipToRentalModal, {
          isOpen: true,
          onClose: () => {},
          flip: { ...btr, numberOfUnits: 8, targetExitPriceZAR: 1_350_000, graduatedUnitsCount: 0 },
          totalAllInCostZAR: 1_040_500,
          onConverted: () => {},
        })
      );
      expect(modalHtml).toContain('Convert to Rental');
    });

    it('clears graduatedUnitsCount on deleteRental when no sibling graduated rentals remain', () => {
      const snap = cloneStoreSnapshot();
      try {
        const flipId = 'flip-grad-del-test';
        const rentalId = 'rental-grad-del-test';
        const flip: FlipProject = {
          ...structuredClone(INITIAL_FLIPS[0]),
          id: flipId,
          numberOfUnits: 8,
          graduatedUnitsCount: 4,
          linkedRentalPropertyId: rentalId,
          convertedToRentalId: rentalId,
        };
        const rental: RentalProperty = {
          ...structuredClone(INITIAL_RENTALS[0]),
          id: rentalId,
          numberOfUnits: 4,
          convertedFromFlipId: flipId,
        };
        usePortfolioStore.setState((s) => ({
          flips: [...s.flips, flip],
          rentals: [...s.rentals, rental],
        }));

        usePortfolioStore.getState().deleteRental(rentalId);
        const updatedFlip = usePortfolioStore.getState().flips.find((f) => f.id === flipId)!;
        expect(updatedFlip.linkedRentalPropertyId).toBeUndefined();
        expect(updatedFlip.convertedToRentalId).toBeUndefined();
        expect(updatedFlip.graduatedUnitsCount).toBeUndefined();
      } finally {
        restoreStoreSnapshot(snap);
      }
    });
  });

  describe('S2-02, S2-03 & S2-04: Graduated dev debt, zombie prevention & Standby guard', () => {
    it('does not resurrect zombie debt when a graduated rental is sold or paid off (S2-02)', () => {
      const dev: DevelopmentProject = {
        ...structuredClone(INITIAL_DEVELOPMENTS[1]),
        id: 'dev-zombie-test',
        linkedFundingSourceId: undefined,
        developmentFacilityDrawnZAR: 1_850_000,
        developmentFacilityRepaidZAR: 0,
        units: [
          {
            ...structuredClone(INITIAL_DEVELOPMENTS[1].units[0]),
            id: 'u1',
            status: 'Retained for Rental',
            graduatedRentalId: 'r-sold-grad',
          },
        ],
      };
      const soldGradRental: RentalProperty = {
        ...structuredClone(INITIAL_RENTALS[0]),
        id: 'r-sold-grad',
        status: 'Sold',
        convertedFromDevelopmentId: dev.id,
        outstandingBondBalanceZAR: 0,
      };
      const summary = computePortfolioSummary({
        rentals: [soldGradRental],
        flips: [],
        funding: [],
        developments: [dev],
        liquidCapitalReserve: 0,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });
      expect(summary.totalFundingLiabilities).toBe(0);
    });

    it('subtracts graduated bonds at most once per development across multi-facility links (S2-03) and keeps unsold unlinked debt', () => {
      const dev: DevelopmentProject = {
        ...structuredClone(INITIAL_DEVELOPMENTS[0]),
        id: 'dev-hybrid-multi',
        linkedFundingSourceId: 'f-sen-1',
        developmentFacilityDrawnZAR: 3_500_000,
        developmentFacilityRepaidZAR: 0,
        units: [
          { ...structuredClone(INITIAL_DEVELOPMENTS[0].units[0]), id: 'hu1', status: 'Available' },
          { ...structuredClone(INITIAL_DEVELOPMENTS[0].units[0]), id: 'hu2', status: 'Retained for Rental', graduatedRentalId: 'r-hyb-1' },
        ],
      };
      const gradRental: RentalProperty = {
        ...structuredClone(INITIAL_RENTALS[0]),
        id: 'r-hyb-1',
        convertedFromDevelopmentId: dev.id,
        outstandingBondBalanceZAR: 1_500_000,
      };
      // Two active facilities linked to the same dev (2.0M + 1.5M = 3.5M gross)
      const f1: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'f-sen-1',
        linkedDealId: dev.id,
        capitalAmountZAR: 2_000_000,
        drawnAmountZAR: 2_000_000,
        totalRepaidZAR: 0,
        status: 'Active',
        tranches: undefined,
      };
      const f2: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[0]),
        id: 'f-sen-2',
        linkedDealId: dev.id,
        capitalAmountZAR: 1_500_000,
        drawnAmountZAR: 1_500_000,
        totalRepaidZAR: 0,
        status: 'Active',
        tranches: undefined,
      };
      // True total liability = 3.5M (1.5M bond in rentals + 2.0M remaining across f1+f2), NOT 5.0M and NOT 2.0M over-subtracted
      const linkedSummary = computePortfolioSummary({
        rentals: [gradRental],
        flips: [],
        funding: [f1, f2],
        developments: [dev],
        liquidCapitalReserve: 0,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });
      expect(linkedSummary.totalBondLiabilities).toBe(1_500_000);
      expect(linkedSummary.totalPrivateFundingLiability).toBe(2_000_000);
      expect(linkedSummary.totalFundingLiabilities).toBe(3_500_000);

      // Unlinked partial graduation keeps unsold unit remaining debt (3.5M - 1.5M = 2.0M)
      const unlinkedSummary = computePortfolioSummary({
        rentals: [gradRental],
        flips: [],
        funding: [],
        developments: [{ ...dev, linkedFundingSourceId: undefined }],
        liquidCapitalReserve: 0,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });
      expect(unlinkedSummary.totalFundingLiabilities).toBe(3_500_000);
    });

    it('subtracts prior graduated bonds on multi-pass development graduation (S2-03)', () => {
      const snap = cloneStoreSnapshot();
      try {
        const dev: DevelopmentProject = {
          ...structuredClone(INITIAL_DEVELOPMENTS[1]),
          id: 'dev-multipass-test',
          linkedFundingSourceId: undefined,
          developmentFacilityDrawnZAR: 2_000_000,
          developmentFacilityRepaidZAR: 0,
          units: [
            { ...structuredClone(INITIAL_DEVELOPMENTS[1].units[0]), id: 'mp1', unitNumber: '1', status: 'Retained for Rental', graduatedRentalId: undefined },
            { ...structuredClone(INITIAL_DEVELOPMENTS[1].units[0]), id: 'mp2', unitNumber: '2', status: 'Retained for Rental', graduatedRentalId: undefined },
          ],
        };
        usePortfolioStore.setState((s) => ({
          developments: [...s.developments, dev],
        }));

        const firstRental = usePortfolioStore.getState().graduateRetainedUnitsToRental(dev.id);
        expect(firstRental.outstandingBondBalanceZAR).toBe(2_000_000);

        // Add another retained unit for pass 2 — residual debt must subtract prior 2,000,000 bond -> 0
        usePortfolioStore.setState((s) => ({
          developments: s.developments.map((d) =>
            d.id === dev.id
              ? {
                  ...d,
                  units: [
                    ...d.units,
                    { ...structuredClone(d.units[0]), id: 'mp3', unitNumber: '3', status: 'Retained for Rental' as const, graduatedRentalId: undefined },
                  ],
                }
              : d
          ),
        }));
        const secondRental = usePortfolioStore.getState().graduateRetainedUnitsToRental(dev.id);
        expect(secondRental.outstandingBondBalanceZAR).toBe(0);
      } finally {
        restoreStoreSnapshot(snap);
      }
    });

    it('does not let Standby or Phased Own-Cash wipe unlinked senior dev debt (S2-04)', () => {
      const dev: DevelopmentProject = {
        ...structuredClone(INITIAL_DEVELOPMENTS[0]),
        id: 'dev-standby-wipe-test',
        linkedFundingSourceId: undefined,
        developmentFacilityDrawnZAR: 3_000_000,
        developmentFacilityRepaidZAR: 0,
      };
      const standbyMezz: FundingSource = {
        ...structuredClone(INITIAL_FUNDING[2]),
        id: 'f-standby-mezz',
        linkedDealId: dev.id,
        capitalAmountZAR: 500_000,
        status: 'Standby',
      };
      const summary = computePortfolioSummary({
        rentals: [],
        flips: [],
        funding: [standbyMezz],
        developments: [dev],
        liquidCapitalReserve: 0,
        investorProfile: INITIAL_INVESTOR_PROFILE,
      });
      expect(summary.totalFundingLiabilities).toBe(3_000_000);
    });
  });

  describe('S2-05, S2-06 & S2-07: Bidirectional link sync, Standby activation & deleteOpportunity cleanup', () => {
    it('syncs flip.linkedFundingIds, dev.linkedFundingSourceId, drawnAmountZAR, and Standby->Active on updateFunding (S2-05)', () => {
      const snap = cloneStoreSnapshot();
      try {
        // Re-link fund-1 from flip-1 to flip-2
        usePortfolioStore.getState().updateFunding('fund-1', { linkedDealId: 'flip-2' });
        const f1After = usePortfolioStore.getState().flips.find((f) => f.id === 'flip-1')!;
        const f2After = usePortfolioStore.getState().flips.find((f) => f.id === 'flip-2')!;
        expect(f1After.linkedFundingIds || []).not.toContain('fund-1');
        expect(f2After.linkedFundingIds || []).toContain('fund-1');

        // Unlink fund-dev-ferndale from dev-1
        usePortfolioStore.getState().updateFunding('fund-dev-ferndale', {
          linkedDealId: undefined,
          linkedDealName: 'General Portfolio Liquidity',
        });
        const dev1After = usePortfolioStore.getState().developments.find((d) => d.id === 'dev-1')!;
        expect(dev1After.linkedFundingSourceId).toBeUndefined();

        // Edit tranches on fund-tuhf-kempton -> drawnAmountZAR recomputes to 2,450,000
        const tuhf = usePortfolioStore.getState().funding.find((f) => f.id === 'fund-tuhf-kempton')!;
        const allDisbursed = (tuhf.tranches || []).map((t) => ({ ...t, isDisbursed: true }));
        usePortfolioStore.getState().updateFunding('fund-tuhf-kempton', { tranches: allDisbursed });
        const tuhfAfter = usePortfolioStore.getState().funding.find((f) => f.id === 'fund-tuhf-kempton')!;
        expect(tuhfAfter.drawnAmountZAR).toBe(2_450_000);

        // Activate a Standby dev facility -> syncs linked dev drawn balance
        const newDev: DevelopmentProject = {
          ...structuredClone(INITIAL_DEVELOPMENTS[0]),
          id: 'dev-activate-test',
          linkedFundingSourceId: 'f-sb-dev',
          developmentFacilityLimitZAR: 1_000_000,
          developmentFacilityDrawnZAR: 0,
        };
        const sbDevFacility: FundingSource = {
          ...structuredClone(INITIAL_FUNDING[0]),
          id: 'f-sb-dev',
          linkedDealId: newDev.id,
          capitalAmountZAR: 1_000_000,
          drawnAmountZAR: 0,
          status: 'Standby',
          tranches: undefined,
        };
        usePortfolioStore.setState((s) => ({
          developments: [...s.developments, newDev],
          funding: [...s.funding, sbDevFacility],
        }));
        usePortfolioStore.getState().updateFunding('f-sb-dev', { status: 'Active' });
        const devActivated = usePortfolioStore.getState().developments.find((d) => d.id === newDev.id)!;
        expect(devActivated.developmentFacilityDrawnZAR).toBe(1_000_000);
      } finally {
        restoreStoreSnapshot(snap);
      }
    });

    it('matches flips via linkedFundingIds and devs via either side (S2-06 & S2-07)', () => {
      const flip = { id: 'flip-x', linkedFundingIds: ['fund-z'] };
      const f = { ...INITIAL_FUNDING[0], id: 'fund-z', linkedDealId: undefined };
      expect(isFundingLinkedToFlip(f, flip)).toBe(true);

      const dev = { id: 'dev-x', linkedFundingSourceId: 'fund-y' };
      const fd = { ...INITIAL_FUNDING[0], id: 'fund-y', linkedDealId: undefined };
      expect(isFundingLinkedToDevelopment(fd, dev)).toBe(true);
    });

    it('unlinks funding.linkedDealId and deletes linked tasks when deleteOpportunity runs (S2-07)', () => {
      const snap = cloneStoreSnapshot();
      try {
        const opp = structuredClone(INITIAL_OPPORTUNITIES[0]);
        opp.id = 'opp-del-cleanup';
        const linkedStandby: FundingSource = {
          ...structuredClone(INITIAL_FUNDING[2]),
          id: 'f-opp-standby',
          linkedDealId: opp.id,
          linkedDealName: opp.title,
          capitalAmountZAR: 500_000,
          status: 'Standby',
        };
        usePortfolioStore.setState((s) => ({
          opportunities: [...s.opportunities, opp],
          funding: [...s.funding, linkedStandby],
          tasks: [
            ...s.tasks,
            {
              id: 'task-opp-del',
              title: 'Follow up opp',
              dueDate: '2026-12-31',
              status: 'Pending' as const,
              priority: 'Medium' as const,
              linkedEntity: { type: 'opportunity' as const, id: opp.id, name: opp.title },
              createdAt: '2026-12-01',
            },
          ],
        }));

        usePortfolioStore.getState().deleteOpportunity(opp.id);
        const fAfter = usePortfolioStore.getState().funding.find((f) => f.id === 'f-opp-standby')!;
        expect(fAfter.linkedDealId).toBeUndefined();
        expect(fAfter.linkedDealName).toBeUndefined();
        expect(usePortfolioStore.getState().tasks.some((t) => t.id === 'task-opp-del')).toBe(false);

        const summary = computePortfolioSummary(usePortfolioStore.getState());
        expect(summary.unallocatedFundingReserve).toBeGreaterThanOrEqual(500_000);
      } finally {
        restoreStoreSnapshot(snap);
      }
    });
  });
});
