import type { PortfolioState } from '@/lib/store/types';
import { formatSastDateISO } from '@/lib/utils/saDate';

export type PortfolioBackupSource = Pick<
  PortfolioState,
  | 'rentals'
  | 'flips'
  | 'developments'
  | 'funding'
  | 'opportunities'
  | 'suppliers'
  | 'tasks'
  | 'municipalDirectory'
  | 'liquidCapitalReserve'
  | 'investorProfile'
  | 'proposalOverridesByDealId'
>;

export interface PortfolioBackupPayload {
  rentals: PortfolioState['rentals'];
  flips: PortfolioState['flips'];
  developments: PortfolioState['developments'];
  funding: PortfolioState['funding'];
  opportunities: PortfolioState['opportunities'];
  suppliers: PortfolioState['suppliers'];
  tasks: PortfolioState['tasks'];
  municipalDirectory: PortfolioState['municipalDirectory'];
  liquidCapitalReserve: PortfolioState['liquidCapitalReserve'];
  investorProfile: PortfolioState['investorProfile'];
  proposalOverridesByDealId: PortfolioState['proposalOverridesByDealId'];
  exportedAt: string;
}

/**
 * Builds the JSON backup payload for the user's owned portfolio & settings.
 * Intentionally excludes BYOK API keys (`aiSettings`) and cloud-only
 * `useManagedRentalsStore` data (delegated mandates & commission invoices).
 */
export function buildPortfolioBackupPayload(
  state: PortfolioBackupSource
): PortfolioBackupPayload {
  return {
    rentals: state.rentals,
    flips: state.flips,
    developments: state.developments,
    funding: state.funding,
    opportunities: state.opportunities,
    suppliers: state.suppliers,
    tasks: state.tasks,
    municipalDirectory: state.municipalDirectory,
    liquidCapitalReserve: state.liquidCapitalReserve,
    investorProfile: state.investorProfile,
    proposalOverridesByDealId: state.proposalOverridesByDealId ?? {},
    exportedAt: new Date().toISOString(),
  };
}

export function serializePortfolioBackupJSON(state: PortfolioBackupSource): string {
  return JSON.stringify(buildPortfolioBackupPayload(state), null, 2);
}

export function downloadPortfolioBackupJSON(
  state: PortfolioBackupSource,
  date: Date = new Date()
): void {
  const dataStr = serializePortfolioBackupJSON(state);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sa-property-portfolio-${formatSastDateISO(date)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
