import { StateCreator } from 'zustand';
import { PortfolioSummary } from '@/types';
import type { PortfolioStateSnapshot } from '@/lib/db/mergePortfolioState';
import { RootStoreState, SystemSlice } from '../types';
import { normalizeAiModel } from '@/lib/ai/modelConfig';
import { computePortfolioSummary } from '../selectors/portfolioSummarySelector';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_FUNDING,
  INITIAL_OPPORTUNITIES,
  INITIAL_SUPPLIERS,
  INITIAL_TASKS,
  INITIAL_MUNICIPAL_DIRECTORY,
  INITIAL_INVESTOR_PROFILE,
  INITIAL_ANALYZER_DRAFT,
  EMPTY_ANALYZER_DRAFT,
  DEFAULT_AI_SETTINGS,
  DEFAULT_ANALYZER_SECTION_ORDER,
  INITIAL_DEVELOPMENTS,
} from '../initialData';
import { sanitizePersistedDevelopments } from '../hydrationHelpers';
import {
  migratePersistedOpportunities,
  migratePersistedRental,
} from '../persistence/portfolioMigrations';
import { sanitizeProposalOverridesMap } from '@/lib/proposalCopy';

export const createSystemSlice: StateCreator<
  RootStoreState,
  [['zustand/persist', unknown]],
  [],
  SystemSlice
> = (set, get) => ({
  getSummary: (): PortfolioSummary => {
    return computePortfolioSummary(get());
  },

  hydrateFromCloudState: (snapshot: PortfolioStateSnapshot) =>
    set((state) => ({
      rentals: snapshot.rentals ?? state.rentals,
      flips: snapshot.flips ?? state.flips,
      funding: snapshot.funding ?? state.funding,
      opportunities: snapshot.opportunities ?? state.opportunities,
      developments: (snapshot as any).developments ?? state.developments,
      suppliers: snapshot.suppliers ?? state.suppliers,
      tasks: snapshot.tasks ?? state.tasks,
      municipalDirectory: (snapshot as any).municipalDirectory ?? state.municipalDirectory,
      investorProfile: snapshot.investorProfile ?? state.investorProfile,
      liquidCapitalReserve:
        snapshot.liquidCapitalReserve !== undefined
          ? snapshot.liquidCapitalReserve
          : state.liquidCapitalReserve,
      rentalForecastView: snapshot.rentalForecastView ?? state.rentalForecastView,
      aiSettings: snapshot.aiSettings
        ? {
            ...snapshot.aiSettings,
            model: normalizeAiModel(snapshot.aiSettings.model),
          }
        : state.aiSettings,
      analyzerDraft: snapshot.analyzerDraft ?? state.analyzerDraft,
      analyzerSectionOrder:
        snapshot.analyzerSectionOrder ?? state.analyzerSectionOrder,
      hiddenAnalyzerSections:
        snapshot.hiddenAnalyzerSections ?? state.hiddenAnalyzerSections,
      proposalOverridesByDealId:
        snapshot.proposalOverridesByDealId !== undefined
          ? sanitizeProposalOverridesMap(snapshot.proposalOverridesByDealId)
          : state.proposalOverridesByDealId,
    })),

  resetToDemoData: () => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem('cloud_sync_completed');
        window.localStorage.removeItem('cloud_sync_timestamp');
      } catch (e) {
        console.error('Failed to clear cloud sync localStorage keys', e);
      }
    }
    set({
      rentals: INITIAL_RENTALS,
      flips: INITIAL_FLIPS,
      funding: INITIAL_FUNDING,
      opportunities: INITIAL_OPPORTUNITIES,
      developments: INITIAL_DEVELOPMENTS,
      suppliers: INITIAL_SUPPLIERS,
      tasks: INITIAL_TASKS,
      municipalDirectory: INITIAL_MUNICIPAL_DIRECTORY,
      liquidCapitalReserve: 650_000,
      investorProfile: INITIAL_INVESTOR_PROFILE,
      analyzerDraft: INITIAL_ANALYZER_DRAFT,
      aiSettings: DEFAULT_AI_SETTINGS,
      rentalForecastView: 'wealth-only',
      analyzerSectionOrder: [...DEFAULT_ANALYZER_SECTION_ORDER],
      hiddenAnalyzerSections: [],
      completedGuideSteps: [],
      proposalOverridesByDealId: {},
    });
  },

  clearAllData: () =>
    set((state) => ({
      rentals: [],
      flips: [],
      funding: [],
      opportunities: [],
      developments: [],
      tasks: [],
      municipalDirectory: INITIAL_MUNICIPAL_DIRECTORY,
      liquidCapitalReserve: 0,
      analyzerDraft: EMPTY_ANALYZER_DRAFT,
      proposalOverridesByDealId: {},
      // Preserve South African trade suppliers directory for immediate BOQ contractor selection
      suppliers: state.suppliers.length > 0 ? state.suppliers : INITIAL_SUPPLIERS,
    })),

  importPortfolioJSON: (jsonString: string) => {
    try {
      const parsed = JSON.parse(jsonString);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }

      const record = parsed as Record<string, unknown>;
      const recognizedCollectionKeys = [
        'rentals',
        'flips',
        'developments',
        'opportunities',
        'funding',
      ] as const;
      if (!recognizedCollectionKeys.some((key) => key in record)) {
        return false;
      }

      const arrayKeys = [
        'rentals',
        'flips',
        'developments',
        'funding',
        'opportunities',
        'tasks',
        'suppliers',
        'municipalDirectory',
      ] as const;
      for (const key of arrayKeys) {
        if (record[key] !== undefined && !Array.isArray(record[key])) {
          return false;
        }
      }

      if (
        record.liquidCapitalReserve !== undefined &&
        (typeof record.liquidCapitalReserve !== 'number' ||
          !Number.isFinite(record.liquidCapitalReserve))
      ) {
        return false;
      }

      if (
        record.investorProfile !== undefined &&
        (!record.investorProfile ||
          typeof record.investorProfile !== 'object' ||
          Array.isArray(record.investorProfile))
      ) {
        return false;
      }

      const rawRentals = Array.isArray(record.rentals) ? record.rentals : [];
      const migratedRentals = rawRentals.map((rental: any) => {
        const defaultRental = INITIAL_RENTALS.find((r) => r && r.id === rental?.id);
        return migratePersistedRental(rental, defaultRental);
      });

      const rawOpportunities = Array.isArray(record.opportunities)
        ? record.opportunities
        : [];
      const migratedOpportunities = migratePersistedOpportunities(rawOpportunities);

      set({
        rentals: migratedRentals,
        flips: Array.isArray(record.flips) ? record.flips : [],
        funding: Array.isArray(record.funding) ? record.funding : [],
        opportunities: migratedOpportunities,
        developments: sanitizePersistedDevelopments(record.developments),
        suppliers: Array.isArray(record.suppliers) ? record.suppliers : INITIAL_SUPPLIERS,
        tasks: Array.isArray(record.tasks) ? record.tasks : [],
        municipalDirectory: Array.isArray(record.municipalDirectory)
          ? record.municipalDirectory
          : INITIAL_MUNICIPAL_DIRECTORY,
        liquidCapitalReserve:
          typeof record.liquidCapitalReserve === 'number' ? record.liquidCapitalReserve : 0,
        investorProfile: (record.investorProfile as any) || INITIAL_INVESTOR_PROFILE,
        proposalOverridesByDealId: sanitizeProposalOverridesMap(record.proposalOverridesByDealId),
      });
      return true;
    } catch (e) {
      console.error('Failed to parse portfolio JSON', e);
      return false;
    }
  },
});
