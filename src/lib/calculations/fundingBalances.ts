import type { FundingSource } from '@/types';

export interface FundingFacilityBalances {
  drawnZAR: number;
  undrawnZAR: number;
  outstandingBalanceZAR: number;
  isInterestBearingExternalDebt: boolean;
  isSettledOrRepaid: boolean;
  isStandby: boolean;
  hasTranches: boolean;
  drawnCount: number;
  totalTranches: number;
}

/**
 * Single source of truth for funding facility drawn/undrawn balances and external debt eligibility.
 *
 * Precedence for active facilities:
 * 1. Explicit `drawnAmountZAR` (number) when present — preserves manual drawdown updates
 *    on tranched facilities while `updateFunding` / tranche handlers keep `drawnAmountZAR` synced.
 * 2. Sum of disbursed `tranches` when `tranches.length > 0` and `drawnAmountZAR` is undefined.
 * 3. `capitalAmountZAR` when neither `drawnAmountZAR` nor `tranches` is set.
 *
 * Status rules:
 * - `Settled` / `Repaid`: drawn = 0, undrawn = 0, outstanding = 0.
 * - `Standby`: drawn = 0, undrawn = max(0, capitalAmountZAR - totalRepaidZAR), outstanding = 0.
 * - `isInterestBearingExternalDebt`: false for Settled, Repaid, Standby, `'Bank Bond'`,
 *   and `'Phased Own-Cash (Brick-by-Brick)'`.
 */
export function computeFundingFacilityBalances(f: FundingSource): FundingFacilityBalances {
  const statusStr = String(f.status || '');
  const isSettledOrRepaid = statusStr === 'Settled' || statusStr === 'Repaid';
  const isStandby = f.status === 'Standby';

  const tranches = f.tranches || [];
  const hasTranches = tranches.length > 0;
  const drawnCount = hasTranches ? tranches.filter((t) => t.isDisbursed).length : 0;
  const totalTranches = hasTranches ? tranches.length : 0;
  const tranchesTotal = hasTranches
    ? tranches.reduce((sum, t) => sum + (t.amountZAR || 0), 0)
    : 0;
  const capital = f.capitalAmountZAR || 0;
  const effectiveCap = Math.max(capital, tranchesTotal);
  const totalRepaid = f.totalRepaidZAR || 0;

  let drawnZAR = 0;
  let undrawnZAR = 0;
  let outstandingBalanceZAR = 0;

  if (isSettledOrRepaid) {
    drawnZAR = 0;
    undrawnZAR = 0;
    outstandingBalanceZAR = 0;
  } else if (isStandby) {
    drawnZAR = 0;
    undrawnZAR = Math.max(0, capital - totalRepaid);
    outstandingBalanceZAR = 0;
  } else {
    const rawDrawn =
      typeof f.drawnAmountZAR === 'number'
        ? Math.max(0, f.drawnAmountZAR)
        : hasTranches
        ? tranches.filter((t) => t.isDisbursed).reduce((sum, t) => sum + (t.amountZAR || 0), 0)
        : capital;

    drawnZAR = effectiveCap > 0 ? Math.min(Math.max(0, rawDrawn), effectiveCap) : Math.max(0, rawDrawn);
    undrawnZAR = Math.max(0, effectiveCap - drawnZAR);
    outstandingBalanceZAR = Math.max(0, drawnZAR - totalRepaid);
  }

  const isInterestBearingExternalDebt =
    !isSettledOrRepaid &&
    !isStandby &&
    f.fundingType !== 'Bank Bond' &&
    f.fundingType !== 'Phased Own-Cash (Brick-by-Brick)';

  return {
    drawnZAR,
    undrawnZAR,
    outstandingBalanceZAR,
    isInterestBearingExternalDebt,
    isSettledOrRepaid,
    isStandby,
    hasTranches,
    drawnCount,
    totalTranches,
  };
}

/**
 * Returns true when a facility represents active external senior debt (excludes Standby,
 * Settled, Repaid, Bank Bond, and Phased Own-Cash lines).
 */
export function isActiveSeniorDevFacility(f: FundingSource): boolean {
  return computeFundingFacilityBalances(f).isInterestBearingExternalDebt;
}
