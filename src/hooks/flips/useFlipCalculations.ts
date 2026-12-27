import { useMemo } from 'react';
import { FlipProject, FundingSource } from '@/types';
import {
  calculateFlipFinancials,
  calculateFundingCampaignSummary,
  calculateMilestonePhaseTargets,
  FlipFinancialSummary,
  FundingCampaignSummary,
  MilestonePhaseTargets,
} from '@/lib/calculations/flips';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { DEFAULT_BOND_CANCELLATION_FEE_ZAR } from '@/lib/calculations/sarsTax';

export interface UseFlipCalculationsReturn {
  financials: FlipFinancialSummary | null;
  fundingSummary: FundingCampaignSummary | null;
  linkedFunding: FundingSource[];
  milestoneTargets: MilestonePhaseTargets;
}

export function useFlipCalculations(
  activeFlip: FlipProject | null,
  fundingProp?: FundingSource[]
): UseFlipCalculationsReturn {
  const storeFunding = usePortfolioStore((state) => state.funding);
  const defaultBondCancellationFeeZAR = usePortfolioStore(
    (state) => state.investorProfile?.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR
  );
  const funding = fundingProp ?? storeFunding;

  return useMemo(() => {
    if (!activeFlip) {
      return {
        financials: null,
        fundingSummary: null,
        linkedFunding: [],
        milestoneTargets: { deposit: 0, firstFix: 0, finishes: 0, retention: 0 },
      };
    }

    const linkedFunding = funding.filter(
      (f) => f.linkedDealId === activeFlip.id || (activeFlip.linkedFundingIds || []).includes(f.id)
    );

    const financials = calculateFlipFinancials(
      activeFlip,
      defaultBondCancellationFeeZAR,
      linkedFunding
    );

    const fundingSummary = calculateFundingCampaignSummary(
      activeFlip,
      linkedFunding,
      financials.totalCostBasisZAR
    );

    const milestoneTargets =
      financials.milestoneTargets ||
      calculateMilestonePhaseTargets(activeFlip.baselineRenovationBudgetZAR);

    return {
      financials,
      fundingSummary,
      linkedFunding,
      milestoneTargets,
    };
  }, [activeFlip, funding, defaultBondCancellationFeeZAR]);
}
